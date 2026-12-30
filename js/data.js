/* Data layer. Every URL is resolved against the document base, so the same
   bundle works at /epic/ today and at a subdomain root later with no edits. */

const DATA_BASE = new URL('./data/', document.baseURI);

export const Data = {
  heroes: [], heroById: new Map(),
  skills: [], skillById: new Map(),
  enemies: [], enemyById: new Map(),
  origins: [], originById: new Map(),
  gearSlots: [], gearItems: [], gearById: new Map(),
  affinity: null, affinityById: new Map(),
  prologue: null, story: [], storyById: new Map(), battles: [], battleById: new Map(),
  chapters: [], chapterById: new Map(),
  loaded: false
};

async function getJSON(name) {
  const url = new URL(name, DATA_BASE);
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('Failed to load ' + name + ' (' + res.status + ')');
  return res.json();
}

function index(list, key = 'id') {
  const map = new Map();
  for (const item of list || []) map.set(item[key], item);
  return map;
}

export async function loadData() {
  const [origins, skills, heroes, enemies, gear, prologue, battles, affinity, story] = await Promise.all([
    getJSON('origins.json'), getJSON('skills.json'), getJSON('heroes.json'),
    getJSON('enemies.json'), getJSON('gear.json'), getJSON('prologue.json'), getJSON('battles.json'),
    getJSON('affinity.json'), getJSON('story.json')
  ]);

  Data.story = story.chapters || [];
  Data.storyById = index(Data.story);
  Data.affinity = affinity;
  Data.affinityById = index(affinity.types || []);
  Data.origins = origins.origins || [];
  Data.originById = index(Data.origins);
  Data.skills = skills.skills || [];
  Data.skillById = index(Data.skills);
  Data.heroes = heroes.heroes || [];
  Data.heroById = index(Data.heroes);
  Data.enemies = enemies.enemies || [];
  Data.enemyById = index(Data.enemies);
  Data.gearSlots = gear.slots || [];
  Data.gearItems = gear.items || [];
  Data.gearById = index(Data.gearItems);
  Data.prologue = prologue;
  Data.battles = battles.battles || [];
  Data.battleById = index(Data.battles);
  Data.chapters = battles.chapters || [];
  Data.chapterById = index(Data.chapters);
  Data.loaded = true;

  validate();
  return Data;
}

/* Fail loudly in dev (visible through ?diag=1) rather than rendering a hole. */
function validate() {
  const problems = [];
  for (const hero of Data.heroes) {
    if (!Data.originById.has(hero.origin)) problems.push('hero ' + hero.id + ' has unknown origin ' + hero.origin);
    for (const sid of hero.skills || []) if (!Data.skillById.has(sid)) problems.push('hero ' + hero.id + ' references missing skill ' + sid);
    for (const gid of Object.values(hero.gear || {})) if (gid && !Data.gearById.has(gid)) problems.push('hero ' + hero.id + ' references missing gear ' + gid);
  }
  for (const battle of Data.battles) {
    for (const eid of battle.enemies || []) if (!Data.enemyById.has(eid)) problems.push('battle ' + battle.id + ' references missing enemy ' + eid);
  }
  for (const enemy of Data.enemies) {
    for (const sid of enemy.skills || []) if (!Data.skillById.has(sid)) problems.push('enemy ' + enemy.id + ' references missing skill ' + sid);
  }
  if (problems.length) console.error('DATA INTEGRITY: ' + problems.join(' | '));
}

export const skillOf = (id) => Data.skillById.get(id);
export const originOf = (id) => Data.originById.get(id) || { id, name: id, color: '#93a3ba', blurb: '' };
export const gearOf = (id) => (id ? Data.gearById.get(id) : null);

/* ---------- Power Affinity ----------
   One triangle, one multiplier. Solar > Void > Aether > Solar; Neutral sits
   outside it. A skill can override the resisted case with affinityOverride. */
export function affinityOf(id) {
  return Data.affinityById.get(id) || Data.affinityById.get('neutral') || { id: 'neutral', name: 'Neutral', glyph: '\u25c7', color: '#9fb0c4' };
}

export function affinityVs(attackerType, defenderType) {
  const a = affinityOf(attackerType);
  const b = affinityOf(defenderType);
  const mult = (Data.affinity && Data.affinity.multiplier) || 1.4;
  const resisted = (Data.affinity && Data.affinity.resisted) || 0.85;
  if (a.beats && a.beats === b.id) return { kind: 'adv', mult, label: 'CRIT', glyph: '\u25b2' };
  if (b.beats && b.beats === a.id) return { kind: 'res', mult: resisted, label: 'RESIST', glyph: '\u25bc' };
  return { kind: 'neutral', mult: 1, label: 'NEUTRAL', glyph: '\u2013' };
}

export function affinityMultiplier(attackerType, defenderType, skill) {
  const vs = affinityVs(attackerType, defenderType);
  if (skill && skill.affinityOverride === 'ignore-resist' && vs.kind === 'res') {
    return Object.assign({}, vs, { mult: 1, overridden: true });
  }
  return vs;
}
