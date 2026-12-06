import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {byId,HUMANOID_ACTIONS,HUMANOID_SOURCES} from '../shared/catalog/index.js';
import {compileWorkPlan} from '../shared/work-plan.js';
import {profileFiles} from '../shared/interaction-profiles.js';
import {createProfileRig,fitProfile} from '../client/scene/profile-fit.js';
import {createStoryAgent} from '../client/scene/story-agent.js';
import {prepareWork} from '../client/scene/prepare-work.js';
import {loadModel} from './helpers/load-model.js';

const cache=new Map(),get=file=>{if(!cache.has(file))cache.set(file,loadModel(file));return cache.get(file);};
const entity=id=>({id,count:1,scale:1,pace:1});
const choice=choice=>({choice});
const plan=support=>compileWorkPlan({subjects:['farmer','apple','crate','coffee_table'].map(entity)},
  {'farmer.work':choice('pick_up'),'farmer.work_target':choice('apple'),'farmer.work_support':choice(support)});
async function prepare(intent){
  const assets=Object.fromEntries(await Promise.all(Object.entries(profileFiles(intent,byId,HUMANOID_ACTIONS,HUMANOID_SOURCES)).map(async([key,file])=>[key,await get(file)])));
  const rig=createProfileRig(assets,intent);fitProfile(rig,'fit');return rig;
}

test('a validated typed plan executes a real pickup once and preserves the held fruit through text updates',async()=>{
  let mounted,loads=0;const agent=createStoryAgent({prepare:async intent=>{loads++;return prepare(intent);},mount:rig=>{mounted=rig;}});
  const p=plan('coffee_table');
  await agent.apply(p,agent.invalidate());assert.equal(agent.state.phase,'acting');
  const before=mounted.target.getWorldPosition(new THREE.Vector3());
  for(let n=0;n<25;n++)agent.tick(.1);
  assert.equal(agent.state.phase,'completed');assert.equal(mounted.held,true);
  const after=mounted.target.getWorldPosition(new THREE.Vector3());assert.ok(after.y>before.y+.25);
  await agent.apply({...p,pace:1.2},agent.invalidate());agent.tick(.1);
  assert.equal(loads,1);assert.equal(agent.state.phase,'completed');
  assert.ok(mounted.target.getWorldPosition(new THREE.Vector3()).distanceTo(after)<1e-8);
  agent.clear();
});

test('a ground pickup the kneel falls short of still plays, the apple rising into the hand',async()=>{
  let mounted;const agent=createStoryAgent({prepare:intent=>prepareWork(intent,get),mount:rig=>{mounted=rig;}});
  await agent.apply(plan('ground'),agent.invalidate());
  assert.equal(agent.state.phase,'acting');assert.equal(mounted.held,false);
  assert.equal(mounted.actor.actions.pick_up.getEffectiveWeight(),1);
  const wrist=()=>mounted.bone('rightHand').getWorldPosition(new THREE.Vector3());
  const apple=()=>mounted.target.getWorldPosition(new THREE.Vector3());
  const start={hand:wrist(),apple:apple()};
  for(let n=0;n<25&&!mounted.held;n++)agent.tick(.1);
  assert.equal(mounted.held,true,'the apple reaches the hand');
  assert.ok(wrist().distanceTo(start.hand)>.1,'the body moves');
  assert.ok(apple().y>start.apple.y+.1,'the apple is lifted');
  assert.ok(apple().distanceTo(wrist())<.2);
  agent.clear();
});

test('a raised pickup the kneel cannot reach starts in the hand',async()=>{
  let mounted;
  const agent=createStoryAgent({prepare:intent=>prepareWork(intent,get),mount:rig=>{mounted=rig;}});
  const subjects=['mannequin','apple','crate'].map(entity);
  const typed={'mannequin.work':choice('pick_up'),'mannequin.work_target':choice('apple'),'mannequin.work_support':choice('crate')};
  await agent.apply(compileWorkPlan({subjects},typed),agent.invalidate());
  assert.equal(agent.state.phase,'acting');assert.equal(mounted.held,true);
  agent.clear();
});

test('the replacement crate is within reach of the farmer and mounts the pickup once',async()=>{
  let mounts=0;const agent=createStoryAgent({prepare,mount:()=>{mounts++;}});
  await agent.apply(plan('crate'),agent.invalidate());
  assert.equal(agent.state.phase,'acting');assert.equal(mounts,1);assert.ok(agent.state.result.gapM<=.03);
});

test('a sit eases down from standing into the seat before its seated loop',async()=>{
  let mounted;const agent=createStoryAgent({prepare:intent=>prepareWork(intent,get),mount:rig=>{mounted=rig;}});
  const typed={'mannequin.work':choice('sit'),'mannequin.work_target':choice('wooden_chair')};
  await agent.apply(compileWorkPlan({subjects:['mannequin','wooden_chair'].map(entity)},typed),agent.invalidate());
  assert.equal(agent.state.phase,'acting');assert.ok(mounted.lead>0);
  const hips=()=>mounted.rigs?mounted.rigs[0].hips():mounted.hips();
  const start=hips().y;
  for(let t=0;t<mounted.lead+.2;t+=.1)agent.tick(.1);
  assert.ok(start-hips().y>.15,'the hips come down into the seat');
  agent.clear();
});
