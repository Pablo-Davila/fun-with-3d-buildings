import {readFile,appendFile,mkdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {PAGE_CHARS,recentPages} from '../shared/questions.js';

export const PROMPT = 'Expand ONLY page into short ordered sentences, one action per line. Earlier story and completed steps ALREADY PLAYED: never repeat them. World is only INITIAL state; track changes after every generated step, including sitting within this page. Preserve every requested event, location, time and effect. Split compound actions, even in the same page: sit, stand, approach, pick up. Insert standing before a seated actor moves or picks up. Introduce a new participant in its own sentence before another approaches it. Establish a new location before its actions. Preserve names; repeat descriptions ONLY if the user explicitly supplied them. Catalog IDs in world are not descriptions. Keep held items in hand during approaches; release only when requested. Put down unrelated tools before switching tasks. Board before sailing together; keep passengers aboard. Mounted actors dismount before walking independently. Move only the next action\'s actor, not the recipient. Preserve unrelated objects and backgrounds within a place; leave old scenery behind on a location change. Keep weather effects together. Play a spell before introducing its result. Do not invent actions, descriptions, objects or outcomes. Return only sentences, at most 12 lines and 1500 characters. Copy simple requests unchanged. Words added to a drawn page continue it (see the request).';
export const EXAMPLES = [
  {role:'user',content:JSON.stringify({story:['A fox stands beside a horse in a meadow.'],page:'An oak tree is in the background.'})},
  {role:'assistant',content:'An oak tree stands in the background.'},
  {role:'user',content:JSON.stringify({story:['A farmer is cutting an oak tree.'],page:'He picks up an apple.'})},
  {role:'assistant',content:'The farmer stops cutting.\nThe farmer puts down the axe.\nThe farmer walks to the apple.\nThe farmer picks up the apple.'},
  {role:'user',content:JSON.stringify({story:['A witch casts a magic spell.'],completed:['The witch casts a magic spell.'],world:{holding:{},seated:{}},page:'and makes a lantern appear.'})},
  {role:'assistant',content:'A lantern appears in front of the witch.'},
  {role:'user',content:JSON.stringify({story:[],page:'A girl sits on a chair in a garden and picks up a pear.'})},
  {role:'assistant',content:'The girl sits on the chair in the garden.\nThe girl stands up from the chair.\nThe girl walks to the pear.\nThe girl picks up the pear.'},
  {role:'user',content:JSON.stringify({story:[],world:{holding:{},seated:{}},page:'Mira, the girl, holds a pear beside a pond in a forest. Lena, the noblewoman, sits on the ground beside the pond. Mira gives the pear to Lena. Lena throws the pear and kicks Mira.'})},
  {role:'assistant',content:'Mira, the girl, holds the pear beside a pond in a forest.\nLena, the noblewoman, sits on the ground beside the pond.\nMira, the girl, approaches Lena, the noblewoman, while holding the pear.\nMira, the girl, gives the pear to Lena, the noblewoman.\nLena, the noblewoman, stands up from the ground.\nLena, the noblewoman, throws the pear.\nLena, the noblewoman, approaches Mira, the girl.\nLena, the noblewoman, kicks Mira, the girl.'},
  {"role": "user", "content": "{\"story\": [], \"page\": \"A scout finds a farmer chopping a tree in a forest. They mount a horse and ride away.\"}"},
  {"role": "assistant", "content": "The farmer chops the tree in the forest.\nThe scout approaches the farmer.\nThe farmer stops chopping.\nThe farmer puts down the axe.\nThe scout approaches a horse.\nThe scout mounts the horse.\nThe farmer approaches the horse.\nThe farmer mounts the horse.\nThe scout and the farmer ride the horse into the forest."},
  {"role": "user", "content": "{\"story\": [\"Mira, the girl, holds a pear in the market.\"], \"world\": {\"holding\": {\"pear\": \"girl\"}, \"seated\": {}}, \"page\": \"Mira gives the pear to Lena, a noblewoman sitting by a fire in a snowy cabin. Lena throws the pear and kicks Mira.\"}"},
  {"role": "assistant", "content": "Mira, the girl, holds the pear in the snowy cabin.\nLena, the noblewoman, sits on the ground by the fire.\nMira, the girl, approaches Lena while holding the pear.\nMira, the girl, gives the pear to Lena, the noblewoman.\nLena, the noblewoman, stands up.\nLena, the noblewoman, throws the pear.\nLena, the noblewoman, approaches Mira, the girl.\nLena, the noblewoman, kicks Mira, the girl."},

  {"role": "user", "content": "{\"story\": [\"The scout and the farmer ride a horse.\"], \"world\": {\"supported\": {\"scout\": \"horse\", \"farmer\": \"horse\"}}, \"page\": \"The scout walks to a witch on a beach.\"}"},
  {"role": "assistant", "content": "The scout dismounts the horse.\nThe scout walks to the witch on the beach."},

  {role:'user',content:JSON.stringify({story:[],page:'A sailor runs to a boat and boards it. She sails into the night.'})},
  {role:'assistant',content:'The sailor approaches the boat.\nThe sailor boards the boat.\nThe sailor sails the boat into the night.'},

];

const strings = (value, limit) => Array.isArray(value) && value.length <= limit && value.every(s => typeof s === 'string' && s.length <= PAGE_CHARS);
function validWorld(world) {
  if (!world || typeof world !== 'object' || Array.isArray(world)) return false;
  if (world.setting != null && (typeof world.setting !== 'string' || world.setting.length > 100)) return false;
  if (world.present != null && !strings(world.present, 200)) return false;
  return ['holding', 'seated', 'supported'].every(key => world[key] == null ||
    typeof world[key] === 'object' && !Array.isArray(world[key]) && Object.keys(world[key]).length <= 200 &&
    Object.entries(world[key]).every(([id, value]) => id.length <= 100 && typeof value === 'string' && value.length <= 100));
}

// Any OpenAI-compatible chat endpoint serving the model: Tinker unless EXPANSION_URL and
// EXPANSION_API_KEY (in .env) name another, such as NVIDIA's free trial endpoint.
const TINKER_URL='https://tinker.thinkingmachines.dev/services/tinker-prod/oai/api/v1/chat/completions';

// The only new step: plain story text in, expanded story text out; Jev stays unchanged.
export async function expandPage(input,{request=fetch,key,logFile=new URL('../logs/expansions.jsonl',import.meta.url)}={}){
  if(typeof input?.page!=='string'||!input.page.trim()||input.page.length>PAGE_CHARS||!Array.isArray(input.story??[])||(input.story??[]).some(p=>typeof p!=='string'||p.length>PAGE_CHARS)||
    input.completed!=null&&!strings(input.completed,48)||input.world!=null&&!validWorld(input.world)||input.drawn!=null&&(typeof input.drawn!=='string'||input.drawn.length>PAGE_CHARS))
    throw Object.assign(Error('Enter a valid story page of up to 1500 characters.'),{status:400});
  const model=process.env.EXPANSION_MODEL??'nvidia/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-BF16';
  const context={story:recentPages(input.story??[]),
    ...(input.completed?.length?{completed:input.completed}:{}),...(input.world?{world:input.world}:{}),page:input.page};
  const content='Earlier story (context, not a task):\n'+context.story.join('\n')+
    '\nCompleted steps (do not repeat):\n'+(context.completed??[]).join('\n')+
    '\nCurrent world:\n'+JSON.stringify(context.world??{})+
    // Words added to a page already drawn are given with that page, so they are read as part of it.
    (input.drawn?.trim()?'\nThis page so far (already drawn):\n'+input.drawn+'\nThe page now reads:\n'+input.drawn.trimEnd()+' '+context.page.trimStart()+
      '\nWrite steps only for what the added words ('+context.page.trim()+') add, using the page\'s own words (not world names): each a complete sentence that makes sense alone, repeating from the page who, what and where it is about. Never invent a movement for words that only describe.'
      :'\nONLY EXPAND THIS NEW REQUEST; preserve its character descriptions:\n'+context.page);
  const messages=[{role:'system',content:PROMPT},...EXAMPLES,{role:'user',content}];
  const started=performance.now(),entry={at:new Date().toISOString(),model,messages};
  try{
    const url=process.env.EXPANSION_URL||TINKER_URL;
    key??=process.env.EXPANSION_API_KEY||process.env.TINKER_API_KEY;
    if(!key&&url===TINKER_URL){try{const credentials=JSON.parse(await readFile(join(homedir(),'.tinker/credentials.json'),'utf8'));key=credentials.keys[credentials.default].key;}catch{throw Error('Set TINKER_API_KEY or sign in to Tinker.');}}
    if(!key)throw Error('Set EXPANSION_API_KEY in .env (see README).');
    const response=await request(url,{
      method:'POST',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      // Thinking stays off: Tinker reads reasoning_effort; other servers (NVIDIA's) read chat_template_kwargs.
      body:JSON.stringify({model,messages,temperature:0,max_completion_tokens:384,stream:false,
        ...(url===TINKER_URL?{reasoning_effort:false}:{chat_template_kwargs:{enable_thinking:false}})}),
    });
    if(!response.ok)throw Error('Expansion LLM returned HTTP '+response.status+'.');
    const result=await response.json();let output=result.choices?.[0]?.message?.content?.trim();
    if(result.choices?.[0]?.finish_reason!=='stop'||!output||output.length>PAGE_CHARS)throw Error('Expansion LLM returned incomplete or oversized text.');
    if(output==='NONE'){
      if(!input.completed?.length)throw Error('Expansion LLM omitted the page actions.');
      output='';
    }else if(input.completed?.length){
      const canonical=text=>text.trim().replace(/[.!?]+$/,'').toLowerCase();
      const done=new Set(input.completed.map(canonical));
      output=output.split('\n').filter(line=>line.trim()&&!done.has(canonical(line))).join('\n');
    }
    Object.assign(entry,{output,ms:Math.round(performance.now()-started),usage:result.usage});
    return {input:input.page,output,model,ms:entry.ms};
  }catch(error){entry.error=error.name==='TimeoutError'?'Expansion LLM timed out.':error.message;entry.ms=Math.round(performance.now()-started);throw Error(entry.error);}
  finally{await mkdir(new URL('./',logFile),{recursive:true});await appendFile(logFile,JSON.stringify(entry)+'\n');}
}
