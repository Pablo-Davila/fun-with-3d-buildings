import * as THREE from 'three';
import {byId,HUMANOID_ACTIONS,HUMANOID_SOURCES} from '../../shared/catalog/index.js';
import {profileFiles} from '../../shared/interaction-profiles.js';
import {createGiveRig,createProfileRig,fitProfile} from './profile-fit.js';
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
    lead:rigs.every(rig=>rig.lead)?rigs[0].lead:0,enter(k){for(const rig of rigs)rig.enter(k);},
    pose(time){for(const rig of rigs)rig.pose(time);},dispose(){for(const rig of rigs)rig.dispose();}};
}

function feetOnFurniture(rig){
  const pivot=rig.pedestal?.instances?.[0]?.pivot;
  if(!pivot)return false;
  rig.root.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(pivot,true);
  return ['leftFoot','rightFoot'].some(name=>{
    const foot=rig.bone(name).getWorldPosition(new THREE.Vector3());
    return foot.x>box.min.x+.08&&foot.x<box.max.x-.08&&foot.z>box.min.z+.08&&foot.z<box.max.z-.08;
  });
}

// A kneel that misses, an object larger than the hand, or a stance that would put the
// feet on the furniture still plays the pickup. The object rests where it started, meets
// the hand as the hand comes down, and goes back when the clip starts over.
function holdMissedPickup(rig){
  const c=rig.scenario,hand=rig.bone('rightHand');
  const action=rig.actor.actions[rig.profile.action];
  rig.target.position.set(c.x??0,rig.pedestal?.size.y??0,c.z??0);
  rig.target.rotation.set(0,c.yaw??0,0);
  rig.target.scale.setScalar(c.targetScale??1);
  const start={p:rig.target.position.clone(),q:rig.target.quaternion.clone(),s:rig.target.scale.clone()};
  const phase=rig.eventPhase>0?rig.eventPhase:.4;
  rig.eventPhase=phase;
  action.setEffectiveWeight(1);
  rig.actor.actions.idle.setEffectiveWeight(0);
  rig.rawPose(phase*rig.duration);
  rig.root.updateMatrixWorld(true);
  rig.target.position.copy(rig.target.parent.worldToLocal(hand.getWorldPosition(new THREE.Vector3())));
  rig.target.quaternion.identity();
  rig.root.updateMatrixWorld(true);
  const heldLocal=hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
  rig.pose=time=>{
    action.setEffectiveWeight(1);
    rig.actor.actions.idle.setEffectiveWeight(0);
    rig.rawPose(time);
    rig.held=time+1e-4>=phase*rig.duration;
    if(rig.held){
      const local=rig.target.parent.matrixWorld.clone().invert().multiply(hand.matrixWorld).multiply(heldLocal);
      local.decompose(rig.target.position,rig.target.quaternion,rig.target.scale);
    }else{
      rig.target.position.copy(start.p);rig.target.quaternion.copy(start.q);rig.target.scale.copy(start.s);
    }
  };
  rig.once=true;
  rig.result={...rig.result,status:'pass',scope:'The kneel could not reach the object, so it meets the hand as the hand comes down, and the pickup plays again.'};
  rig.pose(0);
}

// A ground pickup the clip's reach falls short of still plays: the clip reaches down, and the
// object rises the rest of the way into the hand as the palm comes lowest (the fitted phase),
// then stays held. Holding it from the start (holdMissedPickup) would leave the scene still.
const RISE=.15;   // the share of the clip over which the object rises to the hand
function reachMissedPickup(rig){
  const hand=rig.bone('rightHand'),at=rig.eventPhase*rig.duration,from=Math.max(0,at-RISE*rig.duration);
  const rest={p:rig.target.position.clone(),q:rig.target.quaternion.clone(),s:rig.target.scale.clone()};
  rig.rawPose(at);rig.root.updateMatrixWorld(true);
  rig.target.position.copy(rig.target.parent.worldToLocal(hand.getWorldPosition(new THREE.Vector3())));
  rig.target.quaternion.identity();
  rig.root.updateMatrixWorld(true);
  const heldLocal=hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
  const held={p:new THREE.Vector3(),q:new THREE.Quaternion(),s:new THREE.Vector3()};
  rig.pose=time=>{
    rig.rawPose(time);rig.root.updateMatrixWorld(true);
    const k=time>=at?1:time<=from?0:THREE.MathUtils.smoothstep(time,from,at);
    rig.target.parent.matrixWorld.clone().invert().multiply(hand.matrixWorld).multiply(heldLocal).decompose(held.p,held.q,held.s);
    rig.target.position.copy(rest.p).lerp(held.p,k);
    rig.target.quaternion.copy(rest.q).slerp(held.q,k);
    rig.target.scale.copy(rest.s).lerp(held.s,k);
    rig.root.updateMatrixWorld(true);
    rig.held=k>=1;
  };
  rig.once=true;
  rig.result={...rig.result,status:'pass',scope:'The kneel falls short of the object, so it rises to the hand as the hand reaches down.'};
  rig.pose(0);
}

// Sitting is drawn from standing: the clip set has only a seated loop, so a sit first eases
// over LEAD seconds from the standing idle, a step in front of the seat, into the fitted seated
// pose, then plays the loop. The agent plays rig.enter(0…1) for rig.lead seconds before rig.pose.
const LEAD=1.2,STEP=.25;   // seconds; the step in front of the seat, as a share of the sitter's height
function sitDown(rig){
  const pivot=rig.actor.pivot,seated=pivot.position.clone(),yaw=pivot.rotation.y;
  const sit=rig.actor.actions[rig.profile.action],idle=rig.actor.actions.idle,pose=rig.pose;
  const standing=seated.clone().addScaledVector(new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw)),rig.person.size.y*pivot.scale.y*STEP).setY(0);
  const blend=k=>{sit.setEffectiveWeight(k);idle.setEffectiveWeight(1-k);pivot.position.lerpVectors(standing,seated,k);};
  rig.lead=LEAD;
  rig.enter=k=>{blend(THREE.MathUtils.smoothstep(k,0,1));pose(0);};
  rig.pose=time=>{blend(1);pose(time);};
}

export async function prepareWork(intent,load){
  if(intent.profile==='support'&&intent.companions?.length)return prepareSitters(intent,load);
  const files=intent.profile==='world'?treeStateFiles(intent):profileFiles(intent,byId,HUMANOID_ACTIONS,HUMANOID_SOURCES);
  const assets=Object.fromEntries(await Promise.all(Object.entries(files).map(async([key,file])=>[key,await load(file)])));
  if(intent.profile==='world')return createTreeStateRig(assets,intent);
  if(intent.profile==='carry')return createCarryRig(assets,intent);
  if(intent.profile==='give')return createGiveRig(assets,intent);
  const rig=createProfileRig(assets,intent);
  try{
    fitProfile(rig,'fit');
    const short=rig.result?.status==='fail'&&!rig.pedestal;
    const missed=rig.result?.status==='fail'||rig.result?.reason==='object_too_large'||rig.result?.status==='pass'&&feetOnFurniture(rig);
    if(intent.profile==='grasp'&&short)reachMissedPickup(rig);
    else if(intent.profile==='grasp'&&missed)holdMissedPickup(rig);
    if(intent.profile==='support'&&rig.result?.status==='pass')sitDown(rig);
    if(intent.profile==='strike')rig.fall=createTreeFall(rig.target,{actorPosition:rig.actor.pivot.getWorldPosition(new THREE.Vector3())});
    return rig;
  }catch(error){rig.dispose();throw error;}
}
