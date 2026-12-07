import {gzipSync} from 'node:zlib';
// Paid live language checks + the same real geometry/animation adapter as the UI.
// node scripts/story-rehearsal.js [--candidate] [--page N]
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {expandPage} from '../server/expand-page.js';
import {decideScene} from '../server/scene-decision.js';
import {interpret,remember} from '../shared/interpret.js';
import {applyTransport} from '../shared/transport.js';
import {compileWorkPlan} from '../shared/work-plan.js';
import {createSequenceState} from '../shared/sequence-state.js';
import {sentences,continueScene,currentStepAnswers,settleReactions,sceneCut} from '../client/scene/sentence-loop.js';
import {prepareWork} from '../client/scene/prepare-work.js';
import {createStoryAgent} from '../client/scene/story-agent.js';
import {storySceneBody} from '../client/scene/story-work.js';
import {loadModel} from '../test/helpers/load-model.js';

const root=new URL('../',import.meta.url),suite=JSON.parse(await readFile(new URL('eval/frozen-story.json',root),'utf8'));
const env=parseEnv(await readFile(new URL('.env',root),'utf8'));for(const [k,v] of Object.entries(env))process.env[k]??=v;
const short=process.argv.includes('--short'),candidate=process.argv.includes('--candidate'),only=Number(process.argv[process.argv.indexOf('--page')+1])||null;
const cache=new Map(),load=file=>{if(!cache.has(file))cache.set(file,loadModel(file));return cache.get(file);};
const state=createSequenceState(),story=[],results=[];let plan=null,rig;
const agent=createStoryAgent({prepare:intent=>prepareWork(intent,load),mount:next=>{rig=next;}});
const out=new URL(`eval/traces/frozen-${short?'short':candidate?'candidate':'original'}${only?'-page'+only:''}-results.json.gz`,root);
const save=()=>writeFile(out,gzipSync(JSON.stringify({at:new Date().toISOString(),candidate,visual:'not measured',notes:['Execution continues diagnostically after a blocked step to cover later actions; the UI stops at its first blocking error.','Scene-only beats require browser movement and visual checks; their plan is not a passing rendered animation.'],results},null,2)+'\n'));
try{
 for(const c of suite.pages.filter(c=>!only||c.page===only)){
  const text=short?c.short:candidate?c.candidate:c.text,r={page:c.page,text,goals:c.goals,limits:c.limits??[],steps:[],errors:[]};results.push(r);
  console.log(`Page ${c.page}: ${text}`);
  try{
   const expansion=await expandPage({page:text,story,completed:state.completed,world:state.snapshot(plan)});
   r.expansion=expansion;r.expansionMs=expansion.ms;
   for(const [index,sentence] of sentences(expansion.output).entries()){
    const start=performance.now(),previous=remember(plan??interpret({}));
    const [status,body]=await decideScene({...storySceneBody({text:sentence,story:[...story,...state.completed].slice(-8)},previous),sequence:true,sceneBreak:Boolean(c.sceneBreak&&index===0),pageStart:index===0,pageRequest:text,world:state.snapshot(plan)},process.env.TYPESAFE_API_KEY);
    if(status!==200)throw Error(body.error);
    const answers=currentStepAnswers(plan,body.answers),location=sceneCut(body.answers);
    let next=continueScene(plan,interpret(body.answers,location?{...previous,setting:null}:previous),body.answers,{holding:state.holding,aliases:body.aliases});next.roles=body.roles??next.roles;
    let work={...compileWorkPlan(next,answers,{holding:state.holding}),repeat:false};
    if(work.intent?.profile==='carry'&&!work.intent.destination&&next.subjects.find(p=>p.id===work.intent.actorId)?.interaction&&state.holding[work.intent.targetId]===work.intent.actorId)work={status:'none',reason:'The movement controller carries the already-held item.'};
    next=applyTransport(next,work);
    const step={sentence,afterEarlierFailure:r.errors.length>0,jevMs:Math.round(performance.now()-start),answers,plan:next,work,worldBefore:state.snapshot(plan),execution:'unmeasured'};r.steps.push(step);
    try{
     if(work.status==='blocked')throw Error(work.reason);
     state.validate(work);state.establishHolding(next,answers,work);
     if(work.status==='ready'){
      await agent.apply(work,agent.invalidate());step.geometry=agent.state.result;
      if(agent.state.phase==='blocked')throw Error(agent.state.message);
      for(let n=0;n<1200&&!agent.progress.completed&&agent.progress.elapsed<agent.progress.duration+(rig.lead??0);n++)agent.tick(.1);
      step.execution=agent.progress.completed?'finite action completed':'one animation cycle sampled';
      step.held=rig.held;step.adapterScope=rig.result?.scope;
     }else step.execution=work.status==='control'?'typed control (browser execution required)':'scene plan (browser movement required)';
     state.complete(work,sentence,next);
    }catch(error){step.execution='blocked';step.error=error.message;r.errors.push({sentence,error:error.message});}
    plan=settleReactions(next);step.worldAfter=state.snapshot(plan);
    console.log(`  ${step.execution}: ${sentence}${step.error?' — '+step.error:''}`);await save();
   }
  }catch(error){r.errors.push({error:error.message});console.log('  ERROR: '+error.message);}
  r.observed={assets:plan?.subjects.map(p=>p.id),roles:plan?.roles,setting:plan?.setting,lighting:plan?.lighting,precipitation:plan?.precipitation,particles:plan?.particles,world:state.snapshot(plan)};
  // Story context is the author's text; achieved facts remain only the steps that actually succeeded.
  story.push(text);await save();
 }
}finally{agent.clear();}
console.log('Saved '+out.pathname);
