import * as THREE from 'three';
import {byId,HUMANOID_ACTIONS,HUMANOID_SOURCES} from '../../shared/catalog/index.js';
import {profileFiles} from '../../shared/interaction-profiles.js';
import {createProfileRig,fitProfile} from './profile-fit.js';
import {createCarryRig} from './carry-fit.js';
import {createTreeFall,treeStateFiles,createTreeStateRig} from './tree-state.js';

// Shared by the browser and offline evaluator: one actual execution adapter.
// Loaders differ (browser textures versus offline geometry), not the controller.
// Several sitting on one seat, or spread over several copies of it (`seats`): a fitted
// rig each, sitter i on seat i mod seats, sharing that seat's width with the others on
// it. Each seat is drawn once, side by side; it passes only if every fit does.
async function prepareSitters(intent,load){
  const sitters=[{actorId:intent.actorId,actorScale:intent.actorScale},...intent.companions];
  const seats=intent.seats??1,rigs=[];
  const onSeat=j=>sitters.filter((_,i)=>i%seats===j).length;
  try{
    for(const [i,sitter] of sitters.entries()){
      const {companions,seats:_,...one}=intent,seat=i%seats;
      rigs.push(await prepareWork({...one,...sitter,seatSlot:{index:Math.floor(i/seats),count:onSeat(seat)}},load));
    }
  }catch(error){for(const rig of rigs)rig.dispose();throw error;}
  const root=new THREE.Group(),spacing=rigs[0].prop.size.x*(intent.targetScale??1)+.4;
  rigs.forEach((rig,i)=>{
    const seat=i%seats;
    rig.root.position.x=(seat-(seats-1)/2)*spacing;
    rig.prop.root.visible=i<seats;
    root.add(rig.root);
  });
  const failed=rigs.find(rig=>rig.result?.status!=='pass');
  return {root,rigs,scenario:intent,profile:rigs[0].profile,duration:rigs[0].duration,result:failed?.result??rigs[0].result,held:false,
    pose(time){for(const rig of rigs)rig.pose(time);},dispose(){for(const rig of rigs)rig.dispose();}};
}

export async function prepareWork(intent,load){
  if(intent.profile==='support'&&intent.companions?.length)return prepareSitters(intent,load);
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
