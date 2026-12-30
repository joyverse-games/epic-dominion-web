/* Player state + persistence. One save slot, versioned key. */

import { Data, gearOf } from './data.js';

const KEY = 'epicDominion.save.v1';

const DEFAULT_SAVE = () => ({
  version: '0.3.0',
  player: { name: 'Commander', level: 12, xp: 340, gold: 2480, shards: 180 },
  heroes: {},          // id -> { level, xp, gear: {edge,plate,core,sigil} }
  squad: [],           // up to 3 hero ids
  prologueSeen: false,
  progress: { chapter: 1, hq: false },   // chapter = highest chapter unlocked
  nodes: {},           // chapter node id -> 'done' | 'open'
  stats: { battles: 0, wins: 0 }
});

export const State = {
  save: DEFAULT_SAVE(),

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.save = Object.assign(DEFAULT_SAVE(), parsed);
        this.save.player = Object.assign(DEFAULT_SAVE().player, parsed.player || {});
        this.save.stats = Object.assign({ battles: 0, wins: 0 }, parsed.stats || {});
      }
    } catch (err) {
      console.warn('save unreadable, starting fresh', err);
      this.save = DEFAULT_SAVE();
    }
    // a save written before the 0.2.0 roster can name heroes that no longer exist
    this.save.squad = (this.save.squad || []).filter((id) => Data.heroById.has(id));
    if (!this.save.squad.length) this.defaultSquad();
    return this.save;
  },

  persist() {
    try { localStorage.setItem(KEY, JSON.stringify(this.save)); }
    catch (err) { console.warn('could not persist save', err); }
  },

  reset() {
    try { localStorage.removeItem(KEY); } catch (_) {}
    this.save = DEFAULT_SAVE();
    this.defaultSquad();
    this.persist();
  },

  defaultSquad() {
    const unlocked = Data.heroes.filter((hero) => this.isUnlocked(hero.id)).map((hero) => hero.id);
    this.save.squad = unlocked.slice(0, 3);
  },

  /* ---- heroes ---- */
  heroState(id) {
    const base = Data.heroById.get(id);
    if (!base) return null;
    const saved = this.save.heroes[id] || {};
    const gear = Object.assign({ edge: null, plate: null, core: null, sigil: null }, base.gear || {}, saved.gear || {});
    return {
      id,
      level: saved.level || base.level || 5,
      xp: saved.xp || 0,
      gear
    };
  },

  isUnlocked(id) {
    const base = Data.heroById.get(id);
    if (!base) return false;
    const saved = this.save.heroes[id];
    if (saved && typeof saved.unlocked === 'boolean') return saved.unlocked;
    return Boolean(base.unlocked);
  },

  unlock(id) {
    const base = Data.heroById.get(id);
    if (!base) return false;
    const st = this.save.heroes[id] || {};
    st.unlocked = true;
    st.shards = 0;
    this.save.heroes[id] = st;
    this.persist();
    return true;
  },

  shardsFor(id) {
    const base = Data.heroById.get(id);
    const st = this.save.heroes[id] || {};
    return typeof st.shards === 'number' ? st.shards : (base ? base.shards || 0 : 0);
  },

  /* Effective stats: base + level growth + gear mods. */
  statsOf(id) {
    const base = Data.heroById.get(id);
    const st = this.heroState(id);
    if (!base || !st) return { hp: 1, atk: 1, def: 1, spd: 1 };
    const growth = 1 + Math.max(0, st.level - 1) * 0.035;
    const out = {
      hp: Math.round(base.stats.hp * growth),
      atk: Math.round(base.stats.atk * growth),
      def: Math.round(base.stats.def * growth),
      spd: Math.round(base.stats.spd * growth)
    };
    for (const gid of Object.values(st.gear)) {
      const item = gearOf(gid);
      if (!item) continue;
      for (const [k, v] of Object.entries(item.mods || {})) out[k] = (out[k] || 0) + v;
    }
    return out;
  },

  powerOf(id) {
    const s = this.statsOf(id);
    return Math.round(s.hp / 10 + s.atk * 2 + s.def * 1.5 + s.spd * 1.2);
  },

  equip(id, slot, gearId) {
    const st = this.save.heroes[id] || {};
    st.gear = Object.assign({ edge: null, plate: null, core: null, sigil: null }, st.gear || {});
    st.gear[slot] = gearId || null;
    this.save.heroes[id] = st;
    this.persist();
  },

  /* ---- progression ---- */
  progress() {
    const p = this.save.progress || {};
    return { chapter: p.chapter || 1, hq: Boolean(p.hq) };
  },

  chromeUnlocked() { return this.progress().hq; },

  /* Completing chapter n opens n+1; chapter III opens the Operations Room. */
  completeChapter(n) {
    const p = this.progress();
    p.chapter = Math.max(p.chapter, n + 1);
    if (n >= 3) p.hq = true;
    this.save.progress = p;
    this.persist();
    return p;
  },

  /* ---- squad ---- */
  squad() {
    return (this.save.squad || []).filter((id) => Data.heroById.has(id) && this.isUnlocked(id));
  },

  inSquad(id) { return this.squad().includes(id); },

  toggleSquad(id) {
    const current = this.squad();
    if (current.includes(id)) {
      this.save.squad = current.filter((x) => x !== id);
      this.persist();
      return { ok: true, added: false };
    }
    if (current.length >= 3) return { ok: false, reason: 'full' };
    this.save.squad = [...current, id];
    this.persist();
    return { ok: true, added: true };
  },

  /* ---- economy ---- */
  addCurrency({ gold = 0, shards = 0, xp = 0 } = {}) {
    this.save.player.gold = Math.max(0, (this.save.player.gold || 0) + gold);
    this.save.player.shards = Math.max(0, (this.save.player.shards || 0) + shards);
    if (xp) {
      this.save.player.xp = (this.save.player.xp || 0) + xp;
      const need = this.levelNeed(this.save.player.level);
      while (this.save.player.xp >= need) {
        this.save.player.xp -= need;
        this.save.player.level += 1;
      }
    }
    this.persist();
  },

  levelNeed(level) { return 200 + (level || 1) * 40; },

  addHeroXp(ids, amount) {
    for (const id of ids) {
      const st = this.save.heroes[id] || {};
      st.xp = (st.xp || 0) + amount;
      const need = 120 + (st.level || 5) * 30;
      if (st.xp >= need) { st.xp -= need; st.level = (st.level || 5) + 1; }
      this.save.heroes[id] = st;
    }
    this.persist();
  },

  markNode(nodeId, value = 'done') {
    this.save.nodes[nodeId] = value;
    this.persist();
  }
};
