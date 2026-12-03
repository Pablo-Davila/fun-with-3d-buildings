import * as THREE from 'three';
import { byId,HUMANOID_ACTIONS,HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { INTERACTION_PROFILES } from '../../shared/interaction-profiles.js';
import { Subject } from './subject.js';
import { describeRig,retarget,RIGS } from './retarget.js';
import { createContactRig,placeContactRig,contactMetrics } from './contact-fit.js';
import { placementPasses } from '../../shared/contact-cases.js';

const V=()=>new THREE.Vector3(),UP=new THREE.Vector3(0,1,0);
export function inferSeat(target) {
  target.updateWorldMatrix(true,true);
  const bounds=new THREE.Box3().setFromObject(target,true),height=bounds.max.y-bounds.min.y,bins=new Map();
  target.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry,n=g.index?.count??g.attributes.position.count;
    const point=i=>mesh.getVertexPosition(g.index?g.index.getX(i):i,V()).applyMatrix4(mesh.matrixWorld);
    for(let i=0;i<n;i+=3){
      const a=point(i),b=point(i+1),c=point(i+2),normal=b.clone().sub(a).cross(c.clone().sub(a)),area=normal.length()/2;
      if(area<1e-10||normal.normalize().y<.8)continue;
      const p=a.clone().add(b).add(c).divideScalar(3);
      if(p.y<bounds.min.y+height*.2||p.y>bounds.min.y+height*.98)continue;
      const key=Math.round((p.y-bounds.min.y)/.02),bin=bins.get(key)??{area:0,point:V()};
      bin.area+=area;bin.point.addScaledVector(p,area);bins.set(key,bin);
    }
  });
  const best=[...bins.values()].sort((a,b)=>b.area-a.area)[0];
  if(!best||best.area<.005)throw Error('No broad upward seat patch found.');
  return {point:best.point.divideScalar(best.area),area:best.area};
}

export function createProfileRig(assets,c) {
  const profile=INTERACTION_PROFILES[c.profile];
  if(!profile)throw Error('Unsupported interaction profile.');
  if(c.profile==='strike'){
    const old=createContactRig({farmer:assets.actor,tree:assets.target,axe:assets.axe,animations:assets.animations},{actorId:c.actorId,targetId:c.targetId,form:c.form??'summer'});
    if(assets.idleAnimations){
      const def=byId.get(c.actorId),spec=HUMANOID_ACTIONS.idle,source=HUMANOID_SOURCES[spec.from];
      const idle=retarget(assets.idleAnimations.animations.find(a=>a.name===spec.clip),describeRig(assets.idleAnimations,source.rig,source.rest),describeRig(assets.actor,def.rig,def.rest));
      old.actor.actions.idle=old.actor.mixer.clipAction(idle).setEffectiveWeight(0).play();
    }
    return {...old,scenario:c,profile,legacy:old};
  }
  const def=byId.get(c.actorId),spec=HUMANOID_ACTIONS[profile.action],source=HUMANOID_SOURCES[spec.from];
  const clip=retarget(assets.animations.animations.find(a=>a.name===spec.clip),describeRig(assets.animations,source.rig,source.rest),describeRig(assets.actor,def.rig,def.rest));
  clip.name=profile.action;
  const idle=retarget(assets.animations.animations.find(a=>a.name==='Idle_Loop'),describeRig(assets.animations,source.rig,source.rest),describeRig(assets.actor,def.rig,def.rest));
  idle.name='idle';
  const person=new Subject(def,assets.actor,[clip,idle]),prop=new Subject(byId.get(c.targetId),assets.target);
  person.addInstance();prop.addInstance();
  const actor=person.instances[0],target=prop.instances[0].pivot,root=new THREE.Group();
  actor.actions[profile.action].setEffectiveWeight(1);root.add(person.root,prop.root);
  let pedestal;
  if(c.pedestal){pedestal=new Subject(byId.get(c.pedestal),assets.pedestal);pedestal.addInstance();root.add(pedestal.root);}
  const bone=k=>actor.model.getObjectByName(RIGS[def.rig][k]);
  const palm=()=>bone('rightHand').getWorldPosition(V()).lerp((bone('rightMiddleProximal')??bone('rightHand')).getWorldPosition(V()),profile.palmBlend??.5);
  const hips=()=>bone('hips').getWorldPosition(V()).addScaledVector(UP,-person.size.y*(c.actorScale??1)*(profile.pelvisOffsetRatio??.06));
  const rawPose=time=>{actor.mixer.setTime(Math.max(0,Math.min(clip.duration-1e-6,time)));root.updateMatrixWorld(true);};
  const rig={root,actor,target,person,prop,pedestal,scenario:c,profile,duration:clip.duration,rawPose,palm,hips,bone,pose:rawPose};
  rig.effector=()=>c.profile==='grasp'?palm():hips();
  rig.dispose=()=>{person.dispose();prop.dispose();pedestal?.dispose();};
  return rig;
}

export function fitProfile(rig,method) {
  if(!['default','fit'].includes(method))throw Error('Unknown profile placement method.');
  const c=rig.scenario;
  if(rig.legacy){
    const placement=placeContactRig(rig.legacy,method,{actorScale:c.actorScale??1,treeScale:c.targetScale??1,treeYaw:c.yaw??0,treeX:c.x??0,treeZ:c.z??0});
    rig.pose=rig.legacy.pose;rig.effector=()=>rig.tip.getWorldPosition(V());rig.contactPoint=placement.contact;
    rig.eventPhase=placement.strike.time/rig.duration;rig.placement=placement;
    const m=contactMetrics(rig.legacy,placement);
    return rig.result={status:placementPasses(m)?'pass':'fail',gapM:m.strikeError,cycleDepthM:m.maxCycleTipPenetration,groundErrorM:null,attachmentDriftM:null,eventPhase:rig.eventPhase,scope:'Strike placement and penetration proxies only.'};
  }
  const actorScale=c.actorScale??1,targetScale=c.targetScale??1,yaw=c.yaw??0;
  if(![actorScale,targetScale,yaw,c.x??0,c.z??0].every(Number.isFinite)||actorScale<=0||targetScale<=0)throw Error('Transforms must be finite and scales positive.');
  rig.actor.pivot.position.set(0,0,0);rig.actor.pivot.rotation.set(0,0,0);rig.actor.pivot.scale.setScalar(actorScale);
  rig.actor.actions[rig.profile.action].setEffectiveWeight(1);rig.actor.actions.idle.setEffectiveWeight(0);
  rig.target.position.set(c.x??0,rig.pedestal?.size.y??0,c.z??0);rig.target.rotation.y=yaw;rig.target.scale.setScalar(targetScale);
  if(rig.pedestal){rig.pedestal.instances[0].pivot.position.set(c.x??0,0,c.z??0);rig.pedestal.instances[0].pivot.rotation.y=yaw;}
  rig.rawPose(0);
  const initial={p:rig.target.position.clone(),q:rig.target.quaternion.clone(),s:rig.target.scale.clone()};
  const resetProp=()=>{rig.target.position.copy(initial.p);rig.target.quaternion.copy(initial.q);rig.target.scale.copy(initial.s);};
  rig.pose=time=>{resetProp();rig.rawPose(time);rig.held=false;};
  const bounds=new THREE.Box3().setFromObject(rig.target,true);
  const fitsHand=c.profile!=='grasp'||Math.max(...rig.prop.size.toArray())*targetScale<=rig.person.size.y*actorScale*rig.profile.gripSizeRatio;
  const blocked=c.blocked??(c.profile==='grasp'&&!fitsHand?'object_too_large':null);
  if(blocked){
    rig.actor.pivot.position.set((c.x??0)-2.5,0,c.z??0);
    rig.actor.actions[rig.profile.action].setEffectiveWeight(0);rig.actor.actions.idle.setEffectiveWeight(1);
    rig.pose=()=>{resetProp();rig.rawPose(0);rig.held=false;};rig.pose();
    rig.contactPoint=c.profile==='support'?inferSeat(rig.target).point:bounds.getCenter(V());rig.eventPhase=0;
    return rig.result={status:'declined',reason:blocked,gapM:null,groundErrorM:null,attachmentDriftM:null,cycleDepthM:null,eventPhase:0,scope:'Explicit fixture-state feasibility policy; no target or ownership change.'};
  }
  let point,phase=0;
  if(c.profile==='grasp'){
    point=bounds.getCenter(V());
    let best;
    for(let n=1;n<120;n++){
      const phase=n/120;if(phase<rig.profile.phaseRange[0]||phase>rig.profile.phaseRange[1])continue;
      rig.rawPose(rig.duration*(n-1)/120);const previous=rig.palm();
      rig.rawPose(rig.duration*phase);const hand=rig.palm();
      if(hand.y>=previous.y||hand.z<.08)continue;
      const error=Math.abs(hand.y-point.y);
      if(!best||error<best.error)best={phase,error};
    }
    if(!best)throw Error('No descending reach phase found.');
    phase=best.phase;
  }else point=inferSeat(rig.target).point;
  rig.rawPose(rig.duration*phase);
  const local=rig.effector(),rotated=local.clone().applyAxisAngle(UP,yaw);
  rig.actor.pivot.rotation.y=yaw;
  if(method==='fit'){
    const position=point.clone().sub(rotated);
    if(c.profile==='grasp')position.y=0;
    rig.actor.pivot.position.copy(position);
  }else rig.actor.pivot.position.set((c.x??0)-2.5,0,c.z??0);
  rig.rawPose(rig.duration*phase);
  const gap=rig.effector().distanceTo(point),hand=rig.bone('rightHand');
  const allowed=gap<=rig.profile.gapLimit;
  let heldLocal;
  if(c.profile==='grasp'&&allowed){
    heldLocal=hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
    rig.pose=time=>{
      resetProp();rig.rawPose(time);rig.held=time>=phase*rig.duration;
      if(rig.held){
        const local=rig.target.parent.matrixWorld.clone().invert().multiply(hand.matrixWorld).multiply(heldLocal);
        local.decompose(rig.target.position,rig.target.quaternion,rig.target.scale);rig.root.updateMatrixWorld(true);
      }
    };
  }
  rig.contactPoint=point;rig.eventPhase=phase;
  let maxGap=gap,groundError=0,drift=0;
  const footOffset=rig.person.size.y*actorScale*rig.profile.soleOffsetRatio;
  for(let n=0;n<120;n++){
    const time=rig.duration*n/120;rig.pose(time);
    const feet=['leftFoot','rightFoot'].map(k=>rig.bone(k).getWorldPosition(V()).y-footOffset);
    groundError=Math.max(groundError,c.profile==='support'?Math.max(...feet.map(Math.abs)):Math.abs(Math.min(...feet)));
    if(c.profile==='support')maxGap=Math.max(maxGap,rig.effector().distanceTo(point));
    if(rig.held){
      const actual=hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
      drift=Math.max(drift,new THREE.Vector3().setFromMatrixPosition(actual).distanceTo(new THREE.Vector3().setFromMatrixPosition(heldLocal)));
    }
  }
  const status=maxGap<=rig.profile.gapLimit&&groundError<=rig.profile.groundLimit&&drift<=.03?'pass':'fail';
  rig.result={status,reason:null,gapM:maxGap,groundErrorM:groundError,attachmentDriftM:c.profile==='grasp'&&allowed?drift:null,cycleDepthM:null,eventPhase:phase,scope:'Contact/attachment and ground proxies only. No full-interaction score.'};
  rig.pose(phase*rig.duration);return rig.result;
}
