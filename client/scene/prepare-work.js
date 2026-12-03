import * as THREE from 'three';
import {byId,HUMANOID_ACTIONS,HUMANOID_SOURCES} from '../../shared/catalog/index.js';
import {profileFiles} from '../../shared/interaction-profiles.js';
import {createProfileRig,fitProfile} from './profile-fit.js';
import {createCarryRig} from './carry-fit.js';
import {createTreeFall,treeStateFiles,createTreeStateRig} from './tree-state.js';

// Shared by the browser and offline evaluator: one actual execution adapter.
// Loaders differ (browser textures versus offline geometry), not the controller.
export async function prepareWork(intent,load){
  const files=intent.profile==='world'?treeStateFiles(intent):profileFiles(intent,byId,HUMANOID_ACTIONS,HUMANOID_SOURCES);
  const assets=Object.fromEntries(await Promise.all(Object.entries(files).map(async([key,file])=>[key,await load(file)])));
  if(intent.profile==='world')return createTreeStateRig(assets,intent);
  if(intent.profile==='carry')return createCarryRig(assets,intent);
  const rig=createProfileRig(assets,intent);
  try{
    fitProfile(rig,'fit');
    if(intent.profile==='strike')rig.fall=createTreeFall(rig.target,{actorPosition:rig.actor.pivot.getWorldPosition(new THREE.Vector3())});
    return rig;
  }catch(error){rig.dispose();throw error;}
}
