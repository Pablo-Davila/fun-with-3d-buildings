import * as THREE from 'three';
import { byId,CONTACT_RIGS,HUMANOID_ACTIONS,HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { INTERACTION_PROFILES } from '../../shared/interaction-profiles.js';
import { Subject } from './subject.js';
import { describeRig,retarget,RIGS } from './retarget.js';
import { createContactRig,placeContactRig,contactMetrics } from './contact-fit.js';
import { placementPasses } from '../../shared/contact-cases.js';

const V=()=>new THREE.Vector3(),UP=new THREE.Vector3(0,1,0);
// The end of the middle finger: one bone-length past the last joint this hand has.
// A hand whose fingers stop early (the witch has three, numbered from 1) still ends on that last joint.
function fingerTip(model, rig, side) {
  const names=RIGS[rig];
  if(!names)return null;
  const node=key=>names[key]?model.getObjectByName(names[key]):null;
  const hand=node(side+'Hand');
  const joints=['Proximal','Intermediate','Distal'];
  const chain=(['Middle','Index'].map(finger=>joints.map(joint=>node(side+finger+joint)).filter(Boolean)).find(bones=>bones.length))??[];
  const tip=chain.at(-1);
  if(!tip)return hand?.getWorldPosition(new THREE.Vector3())??null;
  const at=tip.getWorldPosition(new THREE.Vector3());
  const before=chain.at(-2)??hand;
  if(!before||before===tip)return at;
  const from=before.getWorldPosition(new THREE.Vector3());
  const along=at.clone().sub(from);
  if(along.lengthSq()>1e-6)at.add(along);
  return at;
}
// Interact reaches with the left hand. Swapping the two sides makes the other hand do it,
// which is the hand across from the giver when the two face each other.
function mirrorReach(clip, rig) {
  const names=RIGS[rig],swap={};
  for(const [canonical,name] of Object.entries(names)){
    if(canonical.startsWith('left'))swap[name]=names['right'+canonical.slice(4)];
    if(canonical.startsWith('right'))swap[name]=names['left'+canonical.slice(5)];
  }
  const tracks=clip.tracks.map(track=>{
    const dot=track.name.indexOf('.'),name=track.name.slice(0,dot),property=track.name.slice(dot+1);
    const other=swap[name];
    if(!other||property!=='quaternion')return track.clone();
    return new THREE.QuaternionKeyframeTrack(other+'.quaternion',track.times.slice(),track.values.slice());
  });
  const mirrored=new THREE.AnimationClip('give',clip.duration,tracks);
  return mirrored;
}
// The broadest upward patch between 20% and 98% of the seat's height (a chair's
// back top is excluded); a seat with nothing above it (stool, ottoman) is sat on
// its top, so when nothing lies below the top that is searched too.
export function inferSeat(target,top=.98,floor=.2) {
  target.updateWorldMatrix(true,true);
  const bounds=new THREE.Box3().setFromObject(target,true),height=bounds.max.y-bounds.min.y,bins=new Map(),toLocal=target.matrixWorld.clone().invert();
  target.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry,n=g.index?.count??g.attributes.position.count;
    const point=i=>mesh.getVertexPosition(g.index?g.index.getX(i):i,V()).applyMatrix4(mesh.matrixWorld);
    for(let i=0;i<n;i+=3){
      const a=point(i),b=point(i+1),c=point(i+2),normal=b.clone().sub(a).cross(c.clone().sub(a)),area=normal.length()/2;
      if(area<1e-10||normal.normalize().y<.8)continue;
      const p=a.clone().add(b).add(c).divideScalar(3);
      if(p.y<bounds.min.y+height*floor||p.y>bounds.min.y+height*top)continue;
      const key=Math.round((p.y-bounds.min.y)/.02),bin=bins.get(key)??{area:0,point:V(),left:Infinity,right:-Infinity};
      bin.area+=area;bin.point.addScaledVector(p,area);bins.set(key,bin);
      // Its extent across the seat (the seat's own x), so several can share it.
      for(const corner of [a,b,c]){const x=corner.clone().applyMatrix4(toLocal).x;bin.left=Math.min(bin.left,x);bin.right=Math.max(bin.right,x);}
    }
  });
  const best=[...bins.values()].sort((a,b)=>b.area-a.area)[0];
  if((!best||best.area<.005)&&top<1)return inferSeat(target,1.01);
  if(!best||best.area<.005)throw Error('No broad upward seat patch found.');
  return {point:best.point.divideScalar(best.area),area:best.area,left:best.left,right:best.right};
}

// Turns a bone so its world rotation becomes `world`, keeping its parent as is.
function setWorldQuaternion(bone,world) {
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
  bone.updateWorldMatrix(false,true);
}
// Two-bone leg IK: keeps the clip's hip and knee bend plane and the foot's world
// rotation, and moves each ankle to `targetOf(ankle)` (the ground or a footrest, plus
// the sole). A foot the leg cannot reach stays where the stretched leg leaves it, so
// the check still fails for a seat too high for the character.
export function reachGround(bone,targetOf) {
  for(const side of ['left','right']){
    const upper=bone(side+'UpperLeg'),lower=bone(side+'LowerLeg'),foot=bone(side+'Foot');
    // Only a plain chain: some rigs hang the foot off the root, and their meshes do
    // not follow a foot moved there, so those legs are left as the clip has them.
    if(!upper||!lower||!foot||lower.parent!==upper||foot.parent!==lower)continue;
    const H=upper.getWorldPosition(V()),K=lower.getWorldPosition(V()),F=foot.getWorldPosition(V()),footRotation=foot.getWorldQuaternion(new THREE.Quaternion());
    const a=K.distanceTo(H),b=F.distanceTo(K),target=targetOf(F),toTarget=target.clone().sub(H);
    const d=THREE.MathUtils.clamp(toTarget.length(),Math.abs(a-b)+1e-4,(a+b)*.999),dir=toTarget.normalize();
    // The knee stays on the side it bends to in the clip.
    const bend=K.clone().sub(H),side_=bend.clone().addScaledVector(dir,-bend.dot(dir));
    if(side_.lengthSq()<1e-10)continue;
    side_.normalize();
    const cosA=THREE.MathUtils.clamp((a*a+d*d-b*b)/(2*a*d),-1,1),knee=H.clone().addScaledVector(dir,a*cosA).addScaledVector(side_,a*Math.sqrt(1-cosA*cosA));
    const ankle=H.clone().addScaledVector(dir,d);
    const turn=(from,to,b_)=>setWorldQuaternion(b_,new THREE.Quaternion().setFromUnitVectors(from.normalize(),to.normalize()).multiply(b_.getWorldQuaternion(new THREE.Quaternion())));
    turn(K.clone().sub(H),knee.clone().sub(H),upper);
    const K2=lower.getWorldPosition(V());
    turn(foot.getWorldPosition(V()).sub(K2),ankle.clone().sub(K2),lower);
    setWorldQuaternion(foot,footRotation);
  }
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
  // Watering lives in the second library, which has no standing idle. The idle
  // comes from the first library when the action file does not include it.
  const idleFile=assets.idleAnimations??assets.animations;
  const idleSource=assets.idleAnimations?HUMANOID_SOURCES[HUMANOID_ACTIONS.idle.from]:source;
  const idleClip=idleFile.animations.find(a=>a.name===HUMANOID_ACTIONS.idle.clip);
  if(!idleClip)throw Error('The idle clip is missing for '+c.profile+'.');
  const idle=retarget(idleClip,describeRig(idleFile,idleSource.rig,idleSource.rest),describeRig(assets.actor,def.rig,def.rest));
  idle.name='idle';
  // A give walks up before the handoff. The walk clip lives in the same library as Interact.
  const approach=[];
  if(c.profile==='give'){
    const walkSpec=HUMANOID_ACTIONS.walk,walkSource=assets.animations.animations.find(a=>a.name===walkSpec.clip);
    if(walkSource){
      const walk=retarget(walkSource,describeRig(assets.animations,source.rig,source.rest),describeRig(assets.actor,def.rig,def.rest));
      walk.name='walk';
      approach.push(walk);
    }
  }
  const targetDef=byId.get(c.targetId);
  const personTarget=targetDef.actions==='humanoid'&&CONTACT_RIGS.includes(targetDef.rig);
  let borrowed=[];
  if((c.profile==='kick'||c.profile==='punch')&&personTarget){
    const spec=HUMANOID_ACTIONS.hit,animSource=HUMANOID_SOURCES[spec.from];
    const sourceClip=assets.animations.animations.find(a=>a.name===spec.clip);
    const hit=retarget(sourceClip,describeRig(assets.animations,animSource.rig,animSource.rest),describeRig(assets.target,targetDef.rig,targetDef.rest));
    hit.name='hit';
    borrowed=[hit];
  }
  const person=new Subject(def,assets.actor,[clip,idle,...approach]),prop=new Subject(targetDef,assets.target,borrowed);
  person.addInstance();prop.addInstance();
  const actor=person.instances[0],target=prop.instances[0].pivot,root=new THREE.Group();
  actor.actions[profile.action].setEffectiveWeight(1);root.add(person.root,prop.root);
  let pedestal;
  if(c.pedestal){pedestal=new Subject(byId.get(c.pedestal),assets.pedestal);pedestal.addInstance();root.add(pedestal.root);}
  const bone=k=>actor.model.getObjectByName(RIGS[def.rig][k]);
  // Interact reaches with the left hand. The other reaches use the right.
  const offer=c.profile==='give'?'left':'right';
  const palm=()=>{
    if(c.profile==='give'){const tip=fingerTip(actor.model,def.rig,'left');if(tip)return tip;}
    return bone(offer+'Hand').getWorldPosition(V()).lerp((bone(offer+'MiddleProximal')??bone(offer+'Hand')).getWorldPosition(V()),profile.palmBlend??.5);
  };
  const foot=()=>bone('rightFoot').getWorldPosition(V());
  const hips=()=>bone('hips').getWorldPosition(V()).addScaledVector(UP,-person.size.y*(c.actorScale??1)*(profile.pelvisOffsetRatio??.06));
  // Seated feet reach the floor whatever the seat height: the clip is made for one
  // seat height, and the legs bend or stretch from it.
  // A seat with a footrest (asset data: its height and how far in front of the seat's
  // centre the feet rest, at catalog size) takes the feet there; others, the floor.
  const sole=()=>person.size.y*actor.pivot.scale.y*(profile.soleOffsetRatio??0),footrest=byId.get(c.targetId)?.footrest;
  const footTarget=foot=>{
    const ground=root.getWorldPosition(V()).y;
    if(!footrest)return foot.clone().setY(ground+sole());
    const centre=target.getWorldPosition(V()),forward=new THREE.Vector3(0,0,1).applyQuaternion(target.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
    const side=new THREE.Vector3().crossVectors(UP,forward),lateral=foot.clone().sub(centre).dot(side),s=target.scale.y;
    return centre.addScaledVector(forward,footrest.reach*s).addScaledVector(side,lateral).setY(ground+footrest.height*s+sole());
  };
  const rawPose=time=>{
    actor.mixer.setTime(Math.max(0,Math.min(clip.duration-1e-6,time)));root.updateMatrixWorld(true);
    if(c.profile==='support'&&profile.footSupport==='ground'){reachGround(bone,footTarget);root.updateMatrixWorld(true);}
  };
  const recoil=prop.instances[0].actions.hit;
  if(recoil){recoil.setLoop(THREE.LoopOnce,1);recoil.clampWhenFinished=true;recoil.setEffectiveWeight(0);}
  const rig={root,actor,target,person,prop,pedestal,scenario:c,profile,duration:clip.duration,rawPose,palm,foot,hips,bone,pose:rawPose,footTarget,recoil,once:['kick','water','push','throw','give','punch'].includes(c.profile)};
  rig.effector=()=>c.profile==='kick'?foot():c.profile==='support'?hips():palm();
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
  }else if(c.profile==='kick'||c.profile==='water'||c.profile==='push'||c.profile==='throw'||c.profile==='hug'||c.profile==='open'||c.profile==='give'||c.profile==='punch'){
    // The limb is aimed at the object, and the body stays on the ground.
    // A kick or a push then slides the object. A throw releases it. A short plant is still aimed at.
    const sample=()=>c.profile==='kick'?rig.foot():rig.palm();
    let best;
    for(let n=1;n<120;n++){
      const phase=n/120;
      rig.rawPose(rig.duration*phase);
      const reached=sample();
      const y=THREE.MathUtils.clamp(reached.y,bounds.min.y,bounds.max.y);
      const miss=Math.abs(reached.y-y);
      const hits=miss<=rig.profile.gapLimit;
      const better=!best||hits&&(!best.hits||reached.z>best.z)||!hits&&!best.hits&&(miss<best.miss||miss===best.miss&&reached.z>best.z);
      if(better)best={phase,y:reached.y,z:reached.z,miss,hits};
    }
    if(!best)best={phase:.4,y:1,z:.2,miss:1,hits:false};
    phase=best.phase;
    const y=THREE.MathUtils.clamp(best.y,bounds.min.y,bounds.max.y);
    const center=bounds.getCenter(V());
    const forward=new THREE.Vector3(0,0,1).applyAxisAngle(UP,yaw);
    let near=Infinity;
    for(const x of [bounds.min.x,bounds.max.x])for(const z of [bounds.min.z,bounds.max.z])near=Math.min(near,forward.x*x+forward.z*z);
    point=new THREE.Vector3(center.x,y,center.z).addScaledVector(forward,near-(forward.x*center.x+forward.z*center.z));
  }else{
    const seat=inferSeat(rig.target);point=seat.point;
    // Several sitting on one seat: each takes an equal share of its width, in order.
    if(c.seatSlot?.count>1){
      const {index,count}=c.seatSlot,width=(seat.right-seat.left)*targetScale,share=width/count;
      if(share<rig.person.size.y*actorScale*rig.profile.sitterWidthRatio){
        rig.contactPoint=point;rig.eventPhase=0;
        return rig.result={status:'declined',reason:'seat_too_narrow',gapM:null,groundErrorM:null,attachmentDriftM:null,cycleDepthM:null,eventPhase:0,scope:`${count} sitters need ${count} shares of the seat width; each share is narrower than a sitter.`};
      }
      const across=new THREE.Vector3(1,0,0).applyQuaternion(rig.target.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
      const from=rig.target.worldToLocal(point.clone()).x,to=seat.left+(index+.5)*(seat.right-seat.left)/count;
      point=point.clone().addScaledVector(across,(to-from)*targetScale);
    }
  }
  rig.rawPose(rig.duration*phase);
  const local=rig.effector(),rotated=local.clone().applyAxisAngle(UP,yaw);
  rig.actor.pivot.rotation.y=yaw;
  if(method==='fit'){
    const position=point.clone().sub(rotated);
    if(c.profile!=='support')position.y=0;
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
  let maxGap=gap,groundError=0,drift=0,thighForward=1,thighDown=0;
  const facing=new THREE.Vector3(0,0,1).applyAxisAngle(UP,yaw);
  const footOffset=rig.person.size.y*actorScale*rig.profile.soleOffsetRatio;
  for(let n=0;n<120;n++){
    const time=rig.duration*n/120;rig.pose(time);
    // Seated feet are measured against where they rest (the floor or the seat's footrest).
    const feet=['leftFoot','rightFoot'].map(k=>{const f=rig.bone(k).getWorldPosition(V());return c.profile==='support'&&rig.footTarget?f.y-rig.footTarget(f).y:f.y-footOffset;});
    groundError=Math.max(groundError,c.profile==='support'?Math.max(...feet.map(Math.abs)):Math.abs(Math.min(...feet)));
    if(c.profile==='support'){
      maxGap=Math.max(maxGap,rig.effector().distanceTo(point));
      // A seated thigh runs forward from the hip. One hanging straight down is a
      // standing leg (a broken retarget), however well the feet and seat line up.
      for(const side of ['left','right']){
        const thigh=rig.bone(side+'LowerLeg').getWorldPosition(V()).sub(rig.bone(side+'UpperLeg').getWorldPosition(V())).normalize();
        thighForward=Math.min(thighForward,thigh.dot(facing));thighDown=Math.max(thighDown,-thigh.y);
      }
    }
    if(rig.held){
      const actual=hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
      drift=Math.max(drift,new THREE.Vector3().setFromMatrixPosition(actual).distanceTo(new THREE.Vector3().setFromMatrixPosition(heldLocal)));
    }
  }
  // A leg whose foot hangs off the root rather than the shin is not a chain the
  // skinned mesh follows, so the bone checks above say nothing about the picture.
  const chained=c.profile!=='support'||['left','right'].every(s=>rig.bone(s+'Foot')?.parent===rig.bone(s+'LowerLeg')&&rig.bone(s+'LowerLeg')?.parent===rig.bone(s+'UpperLeg'));
  const legPose=c.profile!=='support'||chained&&thighForward>=(rig.profile.thighForwardMin??-1)&&thighDown<=(rig.profile.thighDownMax??1);
  const met=maxGap<=rig.profile.gapLimit&&groundError<=rig.profile.groundLimit&&drift<=.03&&legPose;
  const loose=['kick','water','push','throw','give','hug','open','punch'].includes(c.profile);
  rig.result={status:met||loose?'pass':'fail',reason:legPose?null:chained?'leg_pose':'leg_rig',gapM:maxGap,groundErrorM:groundError,attachmentDriftM:c.profile==='grasp'&&allowed?drift:null,cycleDepthM:null,eventPhase:phase,scope:'Contact/attachment and ground proxies only. No full-interaction score.'};
  const reach=Number.isFinite(c.reach)&&c.reach>0?c.reach:1;
  const ordinary=c.profile==='kick'?2.6:c.profile==='push'?2:c.profile==='punch'?.8:2.5;
  // One rise, in metres, for every action that sends an object. It leaves the path and comes back down.
  const rise=({low:.12,level:.55,high:1.8}[c.height]??.55)*Math.max(.55,Math.sqrt(reach));
  let aim=null;
  const heading=from=>{
    if(aim){
      const toward=new THREE.Vector3(aim.x-from.x,0,aim.z-from.z);
      if(toward.lengthSq()>1e-6)return toward.normalize();
    }
    const dir=new THREE.Vector3(0,0,1).applyAxisAngle(UP,yaw);
    const turn=c.bearing==='left'?Math.PI/2:c.bearing==='right'?-Math.PI/2:c.bearing==='back'?Math.PI:0;
    if(turn)dir.applyAxisAngle(UP,turn);
    return dir;
  };
  // A named place sets the direction. Far goes to it; a short action only starts that way.
  const span=full=>!Number.isFinite(full)?ordinary*reach:reach>=2?full*.92:reach>=.9?full*.75:Math.min(full*.75,ordinary*reach);
  rig.placeDestination=(x,z)=>{aim={x,z};};
  if(c.profile==='kick'||c.profile==='push'||c.profile==='punch'){
    const base=rig.pose,home=rig.target.position.clone(),shove=maxGap<=Math.max(rig.profile.gapLimit,.45);
    rig.pose=time=>{
      base(time);
      rig.target.position.copy(home);
      const u=Math.min(1,Math.max(0,(time/rig.duration-.12)/.5));
      if(rig.recoil){
        rig.recoil.setEffectiveWeight(u>0?1:0);
        rig.recoil.play();
        rig.prop.instances[0].mixer.setTime(Math.min(u*rig.recoil.getClip().duration,rig.recoil.getClip().duration-1e-4));
      }
      if(!shove)return;
      const full=aim?Math.hypot(aim.x-home.x,aim.z-home.z):undefined;
      // Travel while the leg or the hands are out, not after the body has stood back up.
      rig.target.position.addScaledVector(heading(home),span(full)*u);
      rig.target.position.y=home.y+Math.sin(u*Math.PI)*rise;
    };
  }
  if(c.profile==='throw'){
    const hand=rig.bone('rightHand'),release=phase*rig.duration;
    rig.rawPose(Math.min(rig.duration*.15,Math.max(release,1e-3)));
    rig.root.updateMatrixWorld(true);
    rig.target.position.copy(rig.target.parent.worldToLocal(hand.getWorldPosition(V())));
    rig.target.quaternion.identity();
    rig.root.updateMatrixWorld(true);
    const heldLocal=hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
    let releaseFrom=null;
    rig.pose=time=>{
      rig.rawPose(Math.min(Math.max(time,0),rig.duration-1e-4));
      rig.root.updateMatrixWorld(true);
      if(time<=release){
        const local=rig.target.parent.matrixWorld.clone().invert().multiply(hand.matrixWorld).multiply(heldLocal);
        local.decompose(rig.target.position,rig.target.quaternion,rig.target.scale);
        releaseFrom=rig.target.position.clone();rig.held=true;return;
      }
      const from=releaseFrom??rig.target.position;
      const full=aim?Math.hypot(aim.x-from.x,aim.z-from.z):undefined;
      const u=Math.min(1,(time-release)/.6);
      rig.target.position.copy(from).addScaledVector(heading(from),span(full)*u);
      rig.target.position.y=from.y+Math.sin(u*Math.PI)*rise;rig.held=u<1;
    };
  }
  if(c.profile==='give'){
    const hand=rig.bone('leftHand'),clipDuration=rig.duration;
    const release=Math.min(Math.max(phase*clipDuration,.2),clipDuration*.85);
    const actorPivot=rig.actor.pivot,giveAction=rig.actor.actions.give,walkAction=rig.actor.actions.walk;
    const meet=actorPivot.position.clone(),facing=new THREE.Vector3(0,0,1).applyAxisAngle(UP,actorPivot.rotation.y);
    rig.rawPose(release);rig.root.updateMatrixWorld(true);
    const reached=(fingerTip(rig.actor.model,rig.person.def.rig,'left')??hand.getWorldPosition(V())).sub(actorPivot.getWorldPosition(V()));reached.y=0;
    const arm=THREE.MathUtils.clamp(reached.dot(facing),.45,1.2);
    // The extended hand stops short of the receiver, at the hand across from it.
    const gap=arm+.3;
    const scale=c.actorScale??1,stride=1.8*Math.max(scale,.5);
    const walkTime=walkAction?stride/Math.max(.4,HUMANOID_ACTIONS.walk.speed*scale):0;
    rig.approach=walkTime;rig.handoff=walkTime+release;rig.duration=walkTime+clipDuration;
    let releaseFrom=null;
    const holdAt=()=>fingerTip(rig.actor.model,rig.person.def.rig,'left')??hand.getWorldPosition(V());
    const receiveAt=()=>{
      const who=rig.receiver;if(!who)return null;
      const tip=fingerTip(who.instances[0].model,who.def.rig,'right');
      if(tip)return tip;
      const name=RIGS[who.def.rig]?.rightHand;
      const bone=name?who.instances[0].model.getObjectByName(name):null;
      return bone?bone.getWorldPosition(V()):who.instances[0].pivot.getWorldPosition(V());
    };
    const poseClip=time=>{
      if(walkAction)walkAction.setEffectiveWeight(time<walkTime?1:0);
      giveAction?.setEffectiveWeight(time<walkTime?0:1);
      rig.actor.actions.idle?.setEffectiveWeight(0);
      const shown=time<walkTime?time:Math.min(Math.max(time-walkTime,0),clipDuration-1e-4);
      rig.actor.mixer.setTime(shown);
      const other=rig.receiver?.instances[0],reach=other?.actions.give;
      if(reach){
        const arriving=time>=walkTime;
        reach.setEffectiveWeight(arriving?1:0);
        other.actions.idle?.setEffectiveWeight(arriving?0:1);
        // The reach goes out and comes back down. Play it through so the hand lowers after the object arrives.
        const out=arriving?Math.min(Math.max(time-walkTime,0),clipDuration-1e-4):0;
        other.mixer.setTime(out);
      }
      rig.root.updateMatrixWorld(true);
    };
    rig.pose=time=>{
      const dest=aim?new THREE.Vector3(aim.x,0,aim.z):meet.clone().addScaledVector(facing,gap);
      const line=dest.clone().sub(meet);line.y=0;
      if(line.lengthSq()<1e-6)line.copy(facing);else line.normalize();
      const stop=dest.clone().addScaledVector(line,-gap),start=stop.clone().addScaledVector(line,-stride);
      const walked=walkTime<=0?1:Math.min(1,Math.max(0,time)/walkTime);
      actorPivot.position.copy(start).lerp(stop,walked);
      actorPivot.rotation.y=Math.atan2(line.x,line.z);
      const who=rig.receiver?.instances[0]?.pivot;
      if(who){who.position.set(dest.x,0,dest.z);who.rotation.y=Math.atan2(stop.x-dest.x,stop.z-dest.z);}
      poseClip(time);
      const handed=time>=walkTime+release;
      if(!handed){
        const at=holdAt();
        rig.target.position.copy(rig.target.parent.worldToLocal(at));
        rig.target.quaternion.identity();
        releaseFrom=rig.target.position.clone();rig.held=true;return;
      }
      const from=releaseFrom??rig.target.position,u=Math.min(1,(time-(walkTime+release))/.28);
      const spot=receiveAt();
      // A short pass onto the open hand, then the object stays on those fingertips as the hand lowers.
      if(spot){
        const there=rig.target.parent.worldToLocal(spot);
        rig.target.position.lerpVectors(from,there,u);
        if(u<1)rig.target.position.y-=Math.sin(u*Math.PI)*.08;
        rig.held=u<1;return;
      }
      rig.target.position.copy(from).addScaledVector(heading(from),.35*u);
      rig.target.position.y-=Math.sin(u*Math.PI)*.12;rig.held=u<1;
    };
  }
  if(c.profile==='open'){
    const toggle=rig.prop.instances[0]?.toggle,base=rig.pose;
    if(toggle)rig.pose=time=>{base(time);toggle.time=Math.min(1,Math.max(0,time/rig.duration))*toggle.openTime;};
  }
  if(c.profile==='hug'){
    const base=rig.pose;
    const face=()=>{
      const here=rig.target.position,there=rig.actor.pivot.position;
      rig.target.rotation.y=Math.atan2(there.x-here.x,there.z-here.z);
    };
    rig.pose=time=>{base(time);face();};
    face();
  }
  rig.pose(phase*rig.duration);return rig.result;
}

// A give loads the receiver beside the handoff. Any model can receive; a person takes it in the hand.
export function createGiveRig(assets,intent){
  const rig=createProfileRig(assets,{...intent,profile:'give'});
  if(assets.receiver&&intent.destination){
    const def=byId.get(intent.destination);
    const borrowed=[];
    const idleClip=assets.animations?.animations.find(a=>a.name===HUMANOID_ACTIONS.idle.clip);
    const reachClip=assets.animations?.animations.find(a=>a.name===HUMANOID_ACTIONS.give.clip);
    if(def.actions==='humanoid'&&def.rig&&idleClip){
      const source=HUMANOID_SOURCES[HUMANOID_ACTIONS.idle.from];
      const described=describeRig(assets.animations,source.rig,source.rest),target=describeRig(assets.receiver,def.rig,def.rest);
      const idle=retarget(idleClip,described,target);
      idle.name='idle';
      borrowed.push(idle);
      if(reachClip){
        const reach=mirrorReach(retarget(reachClip,described,target),def.rig);
        reach.name='give';
        borrowed.push(reach);
      }
    }
    const receiver=new Subject(def,assets.receiver,borrowed);
    receiver.addInstance();
    const standing=receiver.instances[0];
    standing.actions.idle?.setEffectiveWeight(1);
    standing.mixer.setTime(0);
    rig.root.add(receiver.root);
    receiver.instances[0].pivot.position.set(0,0,1.1);
    receiver.instances[0].pivot.rotation.y=Math.PI;
    rig.receiver=receiver;
    const dispose=rig.dispose;
    rig.dispose=()=>{dispose();receiver.dispose();};
  }
  try{fitProfile(rig,'fit');return rig;}
  catch(error){rig.dispose();throw error;}
}
