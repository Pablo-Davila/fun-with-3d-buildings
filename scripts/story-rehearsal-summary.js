import {gunzipSync} from 'node:zlib';
// Report goal evidence separately from adapter acceptance. No visual pass is inferred.
import {readFile,writeFile} from 'node:fs/promises';
const root=new URL('../eval/',import.meta.url),suite=JSON.parse(await readFile(new URL('frozen-story.json',root),'utf8'));
const reports=[];
for(const variant of ['original','candidate','short']){
 const run=JSON.parse(gunzipSync(await readFile(new URL(`traces/frozen-${variant}-results.json.gz`,root))).toString('utf8'));
 const results=run.results.map(r=>{
  const steps=r.steps??[],last=steps.at(-1)?.plan,has=action=>steps.some(s=>s.work.intent?.action===action&&s.execution!=='blocked'),clips=(s,id,name)=>(s.plan.subjects.find(p=>p.id===id)?.clips?.[name]??0),particle=name=>(last?.particles?.[name]??0)>.1;
  const spell=steps.findIndex(s=>s.plan.subjects.some(p=>(p.clips?.spell??0)>.5)),snowman=steps.findIndex(s=>s.plan.subjects.some(p=>p.id==='snowman'));
  const tests={
   1:{sitAdapter:has('sit'),pickupAdapter:has('pick_up'),standingPrerequisite:steps.some(s=>s.work.intent?.action==='stand'),heldApple:steps.at(-1)?.worldAfter?.holding?.apple!=null},
   2:{handoffAdapter:has('give'),throwAdapter:has('throw'),kickAdapter:has('kick'),singleKnownOwner:steps.filter(s=>s.work.intent?.action==='give'&&s.execution!=='blocked').some(s=>s.worldAfter?.holding?.apple===s.work.intent.destination)},
   3:{beachOrCoast:last?.setting==='coast',approachBoat:steps.some(s=>s.plan.subjects.some(p=>p.interaction?.target==='sailboat')),movingBoat:steps.some(s=>s.plan.subjects.some(p=>p.id==='sailboat'&&p.travel>.1)),night:(last?.lighting.sky.dark??0)>.5,storm:(last?.precipitation.rain??0)>.3},
   4:{spellAnimation:spell>=0&&steps[spell].execution!=='blocked',snowmanAfterSpell:spell>=0&&snowman>spell,heavySnow:(last?.precipitation.snow??0)>.5},
   5:{choppingAdapter:has('chop'),horse:steps.some(s=>s.plan.subjects.some(p=>p.id==='horse')),twoRiderMountAndRide:has('mount')&&has('ride')&&Object.values(steps.at(-1)?.worldAfter?.supported??{}).filter(id=>id==='horse').length>=2},
   6:{hugAdapter:has('hug'),beach:last?.setting==='coast',sunset:(last?.lighting.sky.sunset??0)>.5,petals:particle('petals'),fireflies:particle('fireflies')},
  }[r.page];
  return {page:r.page,checks:tests,blockingErrors:r.errors,variantChangesIntent:variant==='candidate'&&[1,5].includes(r.page),visual:'unverified',notes:suite.pages.find(c=>c.page===r.page).limits??[]};
 });reports.push({variant,at:run.at,results});
}
await writeFile(new URL('frozen-summary.json',root),JSON.stringify({scope:'Language decisions and actual asset adapters; scene-only movement, framing, physics and visual quality are not certified.',reports},null,2)+'\n');
for(const r of reports)for(const p of r.results)console.log(r.variant,p.page,JSON.stringify(p.checks),p.blockingErrors.length+' blocking errors');
