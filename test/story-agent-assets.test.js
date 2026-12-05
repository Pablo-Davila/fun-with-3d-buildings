import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {byId,HUMANOID_ACTIONS,HUMANOID_SOURCES} from '../shared/catalog/index.js';
import {compileWorkPlan} from '../shared/work-plan.js';
import {profileFiles} from '../shared/interaction-profiles.js';
import {createProfileRig,fitProfile} from '../client/scene/profile-fit.js';
import {createStoryAgent} from '../client/scene/story-agent.js';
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

test('the real unreachable ground-apple fit is blocked before scene commit',async()=>{
  let mounts=0;const agent=createStoryAgent({prepare,mount:()=>{mounts++;}});
  await agent.apply(plan('ground'),agent.invalidate());
  assert.equal(agent.state.phase,'blocked');assert.equal(mounts,0);assert.ok(agent.state.result.gapM>.2);
});

test('the replacement crate is within reach of the farmer and mounts the pickup once',async()=>{
  let mounts=0;const agent=createStoryAgent({prepare,mount:()=>{mounts++;}});
  await agent.apply(plan('crate'),agent.invalidate());
  assert.equal(agent.state.phase,'acting');assert.equal(mounts,1);assert.ok(agent.state.result.gapM<=.03);
});
