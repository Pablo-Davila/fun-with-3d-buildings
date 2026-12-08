import { subjects, byId } from '../shared/catalog/index.js';
import { STATE_TASK, PAGE_CHARS, PARTICLES, storyContext, withRoles, isCharacter, nameWords, characterQuestions, assignRoles, recentPages, sceneQuestions, samePlaceQuestion, categoryQuestions, castQuestions, detailQuestions, workQuestions, movementQuestions, placementQuestions, placeQuestions, mainQuestion, CAMERA_DIRECTED } from '../shared/questions.js';
import { selectSubjects, chooseSetting, wantedCategories, pickUnstated } from '../shared/interpret.js';
import { askJev } from './jev.js';
import {bindCharacterRoles} from '../shared/character-identity.js';
import { pageUntil } from '../shared/beats.js';

const details = (ids, options) => Object.assign({}, ...ids.map(id => detailQuestions(byId.get(id), options)));

/*
 * page: the text of the page being drawn. story: the earlier pages, oldest
 * first, sent to Jev as context. active: subject ids on stage in the browser.
 * setting: the place shown in the browser (null for none).
 * moment (optional): the part of the page this scene shows, when the page is drawn as several
 * moments (shared/beats.js); follows: true for every moment after the page's first. Jev reads the
 * page only up to the end of the moment, so what happens later can't appear in it.
 * 1. The scene questions, whether the page is about anything of each catalog category, the
 *    model questions of the categories already on stage, and the details of the subjects on
 *    stage (and which of them is the main one): steady typing costs this one round trip.
 * 2. The model questions of the other categories the page may be about, and what a newly
 *    chosen place is built from (how its land lies).
 * 3. The details of subjects newly cast.
 */
export async function decideScene(input = {}, key, request = fetch, legacyRequest = fetch, legacyOptions = {}) {
  // Compatibility for the original interaction labs; normal story pages use the object API.
  if (typeof input === 'string') {
    input = { page: input, active: key, work: legacyOptions.work === true };
    key = request; request = legacyRequest;
  }
  const { page = input?.draft, story = [], active = [], setting = null, built = true, work = false, moment = null, follows = false, roles: given = {} } = input ?? {};
  if (typeof page !== 'string' || !page.trim() || page.length > PAGE_CHARS) return [400, { error: `Enter 1–${PAGE_CHARS.toLocaleString('en')} characters.` }];
  if (moment != null && (typeof moment !== 'string' || !moment.trim() || moment.length > page.length)) return [400, { error: 'Invalid moment.' }];
  if (!Array.isArray(story) || !story.every(p => typeof p === 'string' && p.length <= PAGE_CHARS)) return [400, { error: 'Invalid story pages.' }];
  if (!key) return [503, { error: 'Add TYPESAFE_API_KEY to .env to enable live scenes.' }];
  const oldStage=(Array.isArray(active)?active:[]).filter(id=>subjects.some(s=>s.id===id));
  const onStage=input.sceneBreak===true?[]:oldStage;
  const context = storyContext(story.map(p => p.trim()).filter(Boolean));
  // Who each character model on stage plays, carried over from the moment or page before.
  const roles = Object.fromEntries(Object.entries(given && typeof given === 'object' ? given : {})
    .filter(([id, word]) => isCharacter(id) && typeof word === 'string' && /^\p{L}[\p{L}'’-]{0,29}$/u.test(word)));
  const state = { task: STATE_TASK, ...(context && { story: context }), page: moment ? pageUntil(page, moment) : page, ...(moment && { moment }) };
  if(input.sequence===true){
    state.task+=' This is one step in a sequence. ONLY page is happening now; earlier story actions have finished. Preserve unrelated participants and surroundings. Never resume an earlier action. World records achieved object ownership: use its catalog IDs to resolve held objects. Walking alone is not a carry interaction; if carrying a held item, that item is the work target.';
    const facts=Object.fromEntries(['holding','seated','supported'].map(k=>[k,Object.fromEntries(Object.entries(input.world?.[k]??{}).filter(([item,owner])=>byId.has(item)&&byId.has(owner)))]));
    state.world={...facts,setting,present:onStage};
    state.pageStart=input.pageStart===true;
    state.sceneBreak=input.sceneBreak===true;
    if(state.sceneBreak)state.task+=' The author explicitly requested a NEW SCENE. Cast only its current participants and props; old scene bystanders and props do not carry over.';

  }
  state.roles=roles;state.previousRoles={...roles};
  state.task+=' Role bindings identify existing people: keep each named person in their assigned model. Do not add a second model for another description of the same person.';
  const calls = [];
  const ask = async questions => {
    const result = await askJev(state, questions, key, request);
    if (result[0] === 200) calls.push({ questions: Object.keys(questions).length, tokens: result[1].tokens, ms: result[1].ms });
    return result;
  };
  const shown = [...new Set(onStage.map(id => byId.get(id).category))];
  const actorQuestions=ids=>input.sequence===true&&work&&ids.some(id=>byId.get(id).actions==='humanoid')?{'sequence.actor':{type:'choice',
    instructions:'Who INITIATES the action in ONLY this step? Choose the giver, thrower, kicker or moving participant, never the recipient or person being hit. Sitting down on furniture is an initiating action: choose its sitter. None only for scenery or an idle stationary introduction.',
    criteria:{none:'No initiating participant',...Object.fromEntries(ids.filter(id=>byId.get(id).actions==='humanoid').map(id=>[id,byId.get(id).label]))}}}:{};
  const continuation=input.sequence===true?{
    ...(input.pageStart===true?{'sequence.scene':{type:'choice',instructions:'Does this authored page open a separate scene, or continue the current scene? A cut can switch to another character group elsewhere in the SAME biome. Leave old scene props behind. Adding an object or continuing the same participants means continue. Judge only the current step against world.present and the preceding scene.',criteria:{continue:'Continue the established scene',cut:'Start a separate scene with its own cast and layout'}}}:{}),
    'sequence.location':{type:'noul',instructions:'Compared with world.setting, does ONLY this step request a different physical location? A new named setting counts even without a travel verb. A new beach, city, room or forest means yes. Weather, time, camera, a new object, or movement within the current place means no. Earlier story locations are context, not current locations.'},
    'sequence.environment':{type:'noul',instructions:'Does this current step explicitly change the existing background, weather, lighting, camera or atmospheric particles (petals, fireflies, sparkles)? A participant action alone means no.'},
    'sequence.lighting':{type:'noul',instructions:'Does ONLY this step explicitly change time of day, sky lighting, light direction or a light source? Adding fireflies, petals or another object alone does not change the established time or lighting.'},
    ...Object.fromEntries(Object.keys(PARTICLES).map(name=>['sequence.particles.'+name,{type:'noul',instructions:'Does ONLY this step explicitly add, remove or change the atmospheric '+name+' effect? Unmentioned existing effects stay unchanged.'}])),
    ...CAMERA_DIRECTED&&{'sequence.camera':{type:'noul',instructions:'Does ONLY this step explicitly request a different camera position, angle, lens or camera movement? Character actions, introductions, scenery and weather alone mean no.'}},
    ...Object.fromEntries(oldStage.map(id=>['sequence.keep.'+id,{type:'noul',instructions:(input.sceneBreak===true?'The author requested a NEW SCENE. Is the previous scene’s '+byId.get(id).label+' explicitly included in ONLY the current page step? Earlier story mentions do not count. Do not keep an unnamed bystander or prop. Otherwise answer no.':'At a scene cut or location change, is the existing '+byId.get(id).label+' present at the destination? Keep everyone named in this step as actor, recipient, target or companion, and items they hold; an approached target must be present before the approach. Do not bring old furniture or bystanders along. A separate vignette leaves previous bystanders and props behind even in the same biome. On a continuous update, answer yes.')}])),
    ...Object.fromEntries(onStage.map(id=>['sequence.change.'+id,{type:'noul',instructions:'Does ONLY the current step change the action, state or appearance of the existing '+byId.get(id).label+'? Unrelated or merely present means no.'}])),
  }:{};
  const first = await ask(withRoles(roles, () => ({ ...sceneQuestions(), ...(moment && follows === true ? samePlaceQuestion(true) : context && samePlaceQuestion()), ...categoryQuestions(), ...castQuestions(shown), ...details(onStage, {work: work === true, cast: onStage}), ...mainQuestion(onStage),...continuation,...actorQuestions(onStage) })));
  if (first[0] !== 200) return first;
  const answers = { ...first[1].answers, ...pickUnstated(first[1].answers, new Set(onStage)) };
  if(input.sceneBreak===true)answers['sequence.scene']={type:'choice',choice:'cut',probabilities:{cut:1}};
  const place = chooseSetting(answers, ((answers['sequence.location']?.noul??0)>=.5||answers['sequence.scene']?.choice==='cut')?null:typeof setting === 'string' ? setting : null);
  // A new place is built; so is one not built yet.
  const build = place && (place !== setting || !built) ? placeQuestions(place) : {};
  const wanted = wantedCategories(answers).filter(category => !shown.includes(category));
  if (wanted.length || Object.keys(build).length) {
    const second = await ask({ ...castQuestions(wanted), ...build });
    if (second[0] !== 200) return second;
    Object.assign(answers, second[1].answers);
  }
  let cast = [...selectSubjects(answers, new Set(input.sceneBreak===true?[]:onStage))];
  let arriving = cast.filter(id => !onStage.includes(id));
  // With two or more characters of one kind (people, or animals), "the girl" could be any of them,
  // so Jev names who every character plays before their questions are asked (questions.js
  // characterQuestions). Roles are asked afresh each time; one on stage whose role changed, or
  // who had none, is asked its questions again with it.
  const kind = id => byId.get(id).category.split('/')[0];
  let aliases={};
  const characters = [...new Set([...cast,...(input.sequence===true?onStage:[])])].filter(isCharacter);
  if (input.sequence===true&&characters.some(id=>!roles[id])||characters.some(id => characters.some(other => other !== id && kind(other) === kind(id)))) {
    const words = nameWords([state.page, ...recentPages(story.map(p => p.trim()).filter(Boolean)).reverse()]);
    const questions = characterQuestions(characters, words, roles);
    const named = Object.keys(questions).length ? await ask(questions) : [200, { answers: {} }];
    if (named[0] !== 200) return named;
    Object.assign(answers, named[1].answers);
    const fresh = assignRoles(characters, named[1].answers);
    if(input.sequence===true){
      const bound=bindCharacterRoles(roles,characters,named[1].answers);aliases=bound.aliases;
      for(const [id,canonical] of Object.entries(aliases)){answers[id+'.present']={type:'noul',noul:0};answers[canonical+'.present']={type:'noul',noul:1};}
      cast=[...new Set(cast.map(id=>aliases[id]??id))];
      Object.assign(roles,bound.roles);
      arriving=cast.filter(id=>!onStage.includes(id));
    }else{
      const changed = onStage.filter(id => fresh[id] && fresh[id] !== roles[id]);
      for (const id of Object.keys(roles)) delete roles[id];
      Object.assign(roles, fresh);
      arriving = [...new Set([...arriving, ...changed])];
    }
  }
  if (arriving.length) {
    // A new arrival may be the main subject, so the choice is asked again over the whole cast.
    // Interaction targets and placements are chosen among the whole cast, so those already
    // on stage are asked again (the first answers could not name the arrivals).
    const third = await ask(withRoles(roles, () => {
      const retarget = Object.assign({}, ...onStage.filter(id => cast.includes(id)&&!arriving.includes(id)).map(id => ({ ...(work === true && workQuestions(byId.get(id), cast)), ...placementQuestions(byId.get(id), cast),...movementQuestions(byId.get(id),cast) })));
      return { ...details(arriving, {work: work === true, cast}), ...retarget, ...mainQuestion(cast),...actorQuestions(cast) };
    }));
    if (third[0] !== 200) return third;
    Object.assign(answers, third[1].answers);
  }
  return [200, { answers, aliases, roles: input.sequence===true?roles:Object.fromEntries(cast.filter(id => roles[id]).map(id => [id, roles[id]])), model: first[1].model, calls, inputTokens: calls.reduce((sum, call) => sum + call.tokens, 0) }];
}
