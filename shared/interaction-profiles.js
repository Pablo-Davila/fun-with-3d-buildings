// Profile-specific contact policies. These are lab components, not a complete
// language-to-story controller. Tolerances are development proxies, in metres.
export const INTERACTION_PROFILES = {
  strike: {label:'Strike · axe meets wood',action:'chop',phase:'Maximum forward downswing in a reachable height band.',contact:'Axe edge → wood surface',rootAxes:['x','z','yaw'],gapLimit:.05,
    checks:['Strike gap','Whole-cycle tip-depth proxy','Body/obstacle stance clearance'],limitations:'Existing chopping fitter; no independent impact label, second-hand grip or full axe-volume collision.'},
  grasp: {label:'Grasp · pick up fruit',action:'pick_up',phase:'Descending palm nearest prop height, between 20% and 60% of pickup clip.',contact:'Palm anchor proxy → prop centre',rootAxes:['x','z','yaw'],gapLimit:.03,
    phaseRange:[.2,.6],palmBlend:.5,soleOffsetRatio:.04,groundLimit:.08,gripSizeRatio:.12,
    checks:['Grasp gap','Hand-relative attachment drift','Foot/ground proxy'],limitations:'Palm anchor is a bone midpoint; fingers, whole-body collision and approach are not solved. Ground height is fixed.'},
  support: {label:'Support · sit with feet on the ground',action:'sit',phase:'Stable seated loop, sampled over its full duration.',contact:'Pelvis underside proxy → upward seat patch',rootAxes:['x','y','z','yaw'],gapLimit:.03,
    pelvisOffsetRatio:.06,soleOffsetRatio:.04,groundLimit:.08,footSupport:'ground',thighForwardMin:.6,thighDownMax:.7,sitterWidthRatio:.22,
    checks:['Seat gap over loop','Both feet on the floor or the seat\'s footrest','Thighs point forward, not down'],limitations:'Seat comes from an upward-triangle heuristic; pelvis/sole offsets are proportional proxies. Two-bone leg IK bends or stretches the clip\'s legs so the feet reach the floor, or the footrest a seat declares in the catalog; a seat too high for the legs still fails. No back collision or sit-down transition.'},
  kick: {label:'Kick · foot meets an object',action:'kick',phase:'The most extended frame whose foot is within reach of the object.',contact:'Right foot → a point on the object at that height',rootAxes:['x','z','yaw'],gapLimit:.12,
    soleOffsetRatio:.04,groundLimit:1.5,
    checks:['Foot gap at the reach'],limitations:'The object stays put. A kick whose foot cannot reach the object fails the fit. A person recoils.'},
  punch: {label:'Punch · fist meets someone',action:'punch',phase:'The most extended frame of the punch.',contact:'Fist → the person or object',rootAxes:['x','z','yaw'],gapLimit:.4,
    palmBlend:.5,soleOffsetRatio:.04,groundLimit:1.5,
    checks:['Hand gap, then a short slide'],limitations:'A person recoils. Anything else slides a short way.'},
  water: {label:'Water · hand aimed at a plant',action:'water_plants',phase:'The most extended frame whose hand is aimed at the object.',contact:'Palm → a point on the object at hand height',rootAxes:['x','z','yaw'],gapLimit:2,
    palmBlend:.5,soleOffsetRatio:.04,groundLimit:1.5,
    checks:['Hand aimed at the object'],limitations:'The object stays put. The hand aims at it even when the pour is above a short plant.'},
  push: {label:'Push · hand meets an object and it slides',action:'push',phase:'The most extended frame of the push.',contact:'Palm → the near face, then the object slides',rootAxes:['x','z','yaw'],gapLimit:.75,
    palmBlend:.5,soleOffsetRatio:.04,groundLimit:1.5,
    checks:['Hand gap, then a slide'],limitations:'The object slides along the push. It has no weight or collision.'},
  throw: {label:'Throw · object leaves the hand',action:'throw',phase:'The frame where the throwing hand reaches farthest forward.',contact:'Hand holds, then releases along the throw',rootAxes:['x','z','yaw'],gapLimit:2,
    palmBlend:.5,soleOffsetRatio:.04,groundLimit:1.5,
    checks:['Release along the throw'],limitations:'The object starts in the hand and travels forward. It does not bounce or land on a named surface.'},
  give: {label:'Give · object changes hands',action:'give',phase:'The giver walks to arm\'s length, the hands meet, and the receiver lowers the hand that took the object.',contact:'Left hand holds, then the object stays on the receiver\'s fingertips',rootAxes:['x','z','yaw'],gapLimit:2,
    palmBlend:.5,soleOffsetRatio:.04,groundLimit:1.5,
    checks:['The giver walks up','The object drops from the left hand into the receiver\'s hand'],limitations:'The giver walks until the other one is at arm\'s length. That person reaches out, takes the object on their fingertips, and lowers that hand. A model with no hand receives it at its middle. It does not show fingers closing.'},
  hug: {label:'Hug · two figures hold each other',action:'hug',phase:'The arms lift, the elbows bend, they fold inward, and they lean in.',contact:'Palm → the other figure',rootAxes:['x','z','yaw'],gapLimit:.4,
    palmBlend:.5,soleOffsetRatio:.04,groundLimit:1.5,
    checks:['The two face each other'],limitations:'Both turn an arm about 30°, bend the elbow about 30° more, then fold the forearms inward, and lean forward about 20° from the waist. They hold that for three seconds. They stand a short gap apart at whichever of the chest, the waist or the toes sticks out farthest. A model with no arms is held around its middle. There is no embrace clip.'},
  open: {label:'Open · hand meets a thing',action:'open',phase:'The most extended frame of the reach.',contact:'Palm → the thing being opened or closed',rootAxes:['x','z','yaw'],gapLimit:2,
    palmBlend:.5,soleOffsetRatio:.04,groundLimit:1.5,
    checks:['Hand aimed at the thing'],limitations:'The hand reaches it. A model opens only when it has its own open animation.'},
};

export const PROFILE_CASES = [
  {id:'strike-oak',profile:'strike',label:'Farmer chops oak',actorId:'farmer',targetId:'oak_tree'},
  {id:'strike-combined',profile:'strike',label:'Explorer + birch + sizes + rotation',actorId:'explorer',targetId:'birch_tree',actorScale:.85,targetScale:1.2,yaw:-Math.PI/3,x:-1.5,z:2.3660254037844384},
  {id:'grasp-ground',profile:'grasp',label:'Farmer picks up an apple on the ground',actorId:'farmer',targetId:'apple'},
  {id:'grasp-crate',profile:'grasp',label:'Farmer picks up an apple from a crate',actorId:'farmer',targetId:'apple',pedestal:'crate'},
  {id:'grasp-coffee-table',profile:'grasp',label:'Farmer picks up an apple from a coffee table',actorId:'farmer',targetId:'apple',pedestal:'coffee_table'},
  {id:'grasp-lemon',profile:'grasp',label:'Witch picks up a lemon from a crate',actorId:'witch',targetId:'lemon',pedestal:'crate'},
  {id:'grasp-rig',profile:'grasp',label:'Mixamo mannequin picks up an apple',actorId:'mannequin',targetId:'apple',pedestal:'crate'},
  {id:'grasp-small',profile:'grasp',label:'Smaller farmer picks up raised fruit',actorId:'farmer',targetId:'apple',pedestal:'crate',actorScale:.75},
  {id:'grasp-transformed',profile:'grasp',label:'Pickup after scene rotation and translation',actorId:'farmer',targetId:'apple',pedestal:'crate',yaw:Math.PI/3,x:2,z:-1},
  {id:'grasp-large',profile:'grasp',label:'Oversized apple exceeds one-hand grip proxy',actorId:'farmer',targetId:'apple',pedestal:'crate',targetScale:3,expected:'declined'},
  {id:'grasp-busy',profile:'grasp',label:'Occupied hands: decline pickup',actorId:'farmer',targetId:'apple',pedestal:'crate',blocked:'hands_busy',expected:'declined'},
  {id:'sit-chair',profile:'support',label:'Farmer sits on dining chair',actorId:'farmer',targetId:'wooden_chair'},
  {id:'sit-school',profile:'support',label:'Witch sits on school chair',actorId:'witch',targetId:'plain_chair'},
  {id:'sit-sofa',profile:'support',label:'Woman sits on sofa',actorId:'casual_woman',targetId:'sofa'},
  {id:'sit-stool',profile:'support',label:'Farmer sits on high stool (check feet)',actorId:'farmer',targetId:'bar_stool'},
  {id:'sit-rig',profile:'support',label:'Mixamo mannequin sits on dining chair',actorId:'mannequin',targetId:'wooden_chair'},
  {id:'sit-transformed',profile:'support',label:'Scaled actor, rotated and translated sofa',actorId:'farmer',targetId:'sofa',actorScale:.85,targetScale:1.2,yaw:-Math.PI/4,x:2,z:1},
  {id:'sit-occupied',profile:'support',label:'Occupied seat: decline sitting',actorId:'farmer',targetId:'wooden_chair',blocked:'seat_occupied',expected:'declined'},
];

export function profileFiles(c,byId,actions,sources) {
  const actor=byId.get(c.actorId),target=byId.get(c.targetId);
  if(c.profile==='carry'){
    const form=c.form??(target.forms?.summer?'summer':Object.keys(target.forms??{})[0]);
    return {actor:actor.file,target:target.forms?target.forms[form].file:target.file,
      animations:sources[actions.pick_up.from].file,carryAnimations:sources[actions.carry.from].file,
      ...(c.destination?{destination:byId.get(c.destination).file}:{}),...(c.pedestal?{pedestal:byId.get(c.pedestal).file}:{})};
  }
  const source=sources[actions[INTERACTION_PROFILES[c.profile].action].from];
  const form=c.form??(target.forms?.summer?'summer':Object.keys(target.forms??{})[0]);
  return {actor:actor.file,target:target.forms?target.forms[form].file:target.file,animations:source.file,
    ...(c.profile==='kick'&&target.actions==='humanoid'?{reactionAnimations:sources[actions.hit.from].file}:{}),
    ...(c.profile==='strike'?{axe:byId.get('axe').file,idleAnimations:sources[actions.idle.from].file}:{}),
    ...(c.profile==='water'||c.profile==='throw'?{idleAnimations:sources[actions.idle.from].file}:{}),
    ...(c.profile==='give'&&c.destination?{receiver:byId.get(c.destination).file}:{}),
    ...(c.pedestal?{pedestal:byId.get(c.pedestal).file}:{})};
}
