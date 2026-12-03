import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {byId,HUMANOID_ACTIONS,HUMANOID_SOURCES} from '../shared/catalog/index.js';
import {PROFILE_CASES,profileFiles} from '../shared/interaction-profiles.js';
import {createProfileRig,fitProfile,inferSeat} from '../client/scene/profile-fit.js';
import report from '../shared/profile-results.js';
import {loadModel} from './helpers/load-model.js';

const cache=new Map(),get=file=>{if(!cache.has(file))cache.set(file,loadModel(file));return cache.get(file);};
async function rigFor(c){
  if(typeof c==='string')c=PROFILE_CASES.find(s=>s.id===c);
  const assets=Object.fromEntries(await Promise.all(Object.entries(profileFiles(c,byId,HUMANOID_ACTIONS,HUMANOID_SOURCES)).map(async([key,file])=>[key,await get(file)])));
  return createProfileRig(assets,c);
}

for(const c of PROFILE_CASES)for(const method of ['default','fit'])test(`${c.profile} profile · ${c.id} · ${method}`,async()=>{
  const rig=await rigFor(c);
  try{
    const result=fitProfile(rig,method),saved=report.results.find(r=>r.caseId===c.id&&r.method===method);
    assert.notEqual(result.status,'error');assert.equal(result.status,saved.status);
    if(c.expected==='declined'){
      assert.equal(result.status,'declined');assert.equal(result.gapM,null);
      const initial=rig.target.position.clone();rig.pose(rig.duration*.9);
      assert.ok(rig.target.position.distanceTo(initial)<1e-9);assert.equal(rig.held,false);
      assert.equal(rig.actor.actions[rig.profile.action].getEffectiveWeight(),0);
    }else{
      assert.ok(Number.isFinite(result.gapM));assert.ok(result.eventPhase>=0&&result.eventPhase<1);
      assert.ok(Math.abs(result.gapM-saved.gapM)<1e-7);
      if(method==='default')assert.equal(result.status,'fail');
      // Failed quality outcomes are valid experiment results, not test errors.
      if(result.status==='pass')assert.ok(result.gapM<=rig.profile.gapLimit);
    }
  }finally{rig.dispose();}
});

test('pickup height changes the selected phase without lowering the character through the floor',async()=>{
  const ground=await rigFor('grasp-ground'),raised=await rigFor('grasp-coffee-table');
  try{
    const a=fitProfile(ground,'fit'),b=fitProfile(raised,'fit');
    assert.ok(a.eventPhase>b.eventPhase+.1);assert.ok(a.gapM>.2);assert.equal(a.status,'fail');
    assert.equal(b.status,'pass');assert.ok(b.gapM<.03);
    assert.equal(ground.actor.pivot.position.y,0);assert.equal(raised.actor.pivot.position.y,0);
    ground.pose(ground.duration*.9);assert.equal(ground.held,false,'an unreachable grasp must not attach the fruit');
  }finally{ground.dispose();raised.dispose();}
});

test('successful pickup preserves the prop transform at attachment and replays deterministically',async()=>{
  const rig=await rigFor('grasp-coffee-table');
  try{
    fitProfile(rig,'fit');const event=rig.eventPhase*rig.duration;
    rig.pose(event-1e-8);const before=rig.target.getWorldPosition(new THREE.Vector3());
    rig.pose(event);assert.equal(rig.held,true);assert.ok(rig.target.getWorldPosition(new THREE.Vector3()).distanceTo(before)<1e-7);
    const transforms=[];
    for(const phase of [.6,.7,.9]){rig.pose(rig.duration*phase);transforms.push(rig.bone('rightHand').matrixWorld.clone().invert().multiply(rig.target.matrixWorld));}
    assert.ok(transforms.every(m=>m.elements.every((v,i)=>Math.abs(v-transforms[0].elements[i])<1e-7)),'full relative transform, not only position, stays fixed');
    const end=rig.target.getWorldPosition(new THREE.Vector3());rig.pose(.1*rig.duration);assert.equal(rig.held,false);
    assert.ok(rig.target.getWorldPosition(new THREE.Vector3()).distanceTo(end)>.1);
    rig.pose(.9*rig.duration);assert.ok(rig.target.getWorldPosition(new THREE.Vector3()).distanceTo(end)<1e-8);
  }finally{rig.dispose();}
});

test('ground-supported seating rejects a stool fit with ungrounded feet',async()=>{
  const rig=await rigFor('sit-stool');
  try{const result=fitProfile(rig,'fit');assert.ok(result.gapM<1e-6);assert.ok(result.groundErrorM>.2);assert.equal(result.status,'fail');}
  finally{rig.dispose();}
});

test('root fitting is stable under repeated fits and rigid scene transformations',async()=>{
  const a=await rigFor('grasp-crate'),b=await rigFor('grasp-transformed');
  try{
    const first=fitProfile(a,'fit'),p=a.actor.pivot.position.clone(),again=fitProfile(a,'fit'),transformed=fitProfile(b,'fit');
    assert.ok(a.actor.pivot.position.distanceTo(p)<1e-8);assert.ok(Math.abs(first.gapM-again.gapM)<1e-8);
    assert.ok(Math.abs(first.gapM-transformed.gapM)<1e-8);assert.ok(Math.abs(first.eventPhase-transformed.eventPhase)<1e-8);
    assert.throws(()=>fitProfile(a,'invented'),/Unknown/);
    assert.throws(()=>inferSeat(new THREE.Group()),/seat patch/);
  }finally{a.dispose();b.dispose();}
});

test('profile report keeps unreachable pickup failures, negative cases and unmeasured full interactions',()=>{
  assert.equal(report.results.length,PROFILE_CASES.length*2);assert.equal(report.fullInteractionScore,'unmeasured');
  assert.equal(report.results.find(r=>r.caseId==='grasp-crate'&&r.method==='fit').status,'fail');
  for(const row of report.summary){const c=PROFILE_CASES.filter(c=>c.profile===row.profile&&c.expected!=='declined');assert.equal(row.positive,c.length);assert.equal(row.errors,0);}
});
