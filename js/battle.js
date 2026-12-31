/* Turn-based squad battle: speed queue with a NOW marker, turn cooldowns,
   target selection, power affinity, synergy tags, victory + rewards.
   Pure DOM, no framework, no external deps. */

import { Data, skillOf, originOf, affinityOf, affinityVs, affinityMultiplier } from './data.js';
import { State } from './state.js';
import { h, clear, $, fmt, pct, rand, pick, clamp, toast, haptic, sleep, svgIcon, ICON, prefersReducedMotion } from './ui.js';

const CRIT_CHANCE = 0.12;
const CRIT_MULT = 1.6;

const NEGATIVE = new Set(['mark', 'spd-down', 'acc-down', 'atk-down', 'burn', 'stun']);

function unitFromHero(id) {
  const base = Data.heroById.get(id);
  const st = State.heroState(id);
  const stats = State.statsOf(id);
  return {
    uid: 'h:' + id,
    side: 'ally',
    id,
    name: base.callsign || base.name,
    fullName: base.name,
    portrait: base.portrait,
    portraitSm: base.portraitSm || base.portrait,
    sprite: base.sprite,
    origin: base.origin,
    originColor: (originOf(base.origin) || {}).color || '#8aa0bb',
    affinity: base.affinity || 'neutral',
    tags: base.tags || [],
    stats,
    hp: stats.hp,
    maxHp: stats.hp,
    shield: 0,
    cd: {},
    buffs: [],
    alive: true,
    skills: (base.skills || []).map(skillOf).filter(Boolean),
    turnCount: 0,
    level: st.level
  };
}

function unitFromEnemy(def, index) {
  return {
    uid: 'e:' + def.id + ':' + index,
    side: 'enemy',
    id: def.id,
    name: def.name,
    portrait: def.portrait,
    portraitSm: def.portraitSm || def.portrait,
    sprite: def.sprite,
    origin: null,
    originColor: '#ff6b6b',
    affinity: def.affinity || 'neutral',
    tags: [],
    stats: Object.assign({}, def.stats),
    hp: def.stats.hp,
    maxHp: def.stats.hp,
    shield: 0,
    cd: {},
    buffs: [],
    alive: true,
    skills: (def.skills || []).map(skillOf).filter(Boolean),
    tier: def.tier
  };
}

function effStat(unit, key) {
  let v = unit.stats[key] || 0;
  for (const b of unit.buffs) {
    if (b.key === key + '-up') v *= 1 + b.value;
    else if (b.key === key + '-down') v *= 1 - b.value;
    else if (b.key === 'siege' && (key === 'atk' || key === 'def')) v *= 1 + b.value;
  }
  return v;
}

const hasBuff = (unit, key) => unit.buffs.some((b) => b.key === key);

export class Battle {
  constructor(root, opts = {}) {
    this.root = root;
    this.opts = opts;
    this.battle = Data.battleById.get(opts.battleId) || Data.battles[0];
    this.busy = false;
    this.over = false;
    this.phase = 'idle';
    this.round = 0;
    this.timers = [];
    this.buildUnits();
    this.mount();
    this.beginRound();
  }

  /* ---------- setup ---------- */
  buildUnits() {
    const squadIds = State.squad().slice(0, 3);
    this.allies = squadIds.map(unitFromHero);
    if (!this.allies.length) this.allies = Data.heroes.filter((x) => x.unlocked).slice(0, 3).map((x) => unitFromHero(x.id));
    const enemyIds = this.battle.enemies || [];
    this.enemies = enemyIds.map((eid, i) => {
      const def = Data.enemyById.get(eid);
      return def ? unitFromEnemy(def, i) : null;
    }).filter(Boolean);
    this.units = [...this.allies, ...this.enemies];
    this.log = [];
  }

  mount() {
    const root = this.root;
    root.innerHTML = '';
    const chapter = Data.chapterById && Data.chapterById.get(this.battle.chapter);
    this.roundEl = h('b', { class: 'turnq__round-v', text: '1' });
    this.headEl = h('div', { class: 'battle-head' }, [
      h('span', { class: 'battle-head__v', text: this.battle.name + (chapter ? ' \u00b7 ' + chapter.title : '') })
    ]);
    this.railEl = h('div', { class: 'turnrail', 'aria-label': 'Turn order' });
    this.topEl = h('div', { class: 'btop' }, [
      h('div', { class: 'turnq' }, [
        h('div', { class: 'turnq__round' }, [
          h('span', { class: 'turnq__round-k', text: 'Round' }),
          this.roundEl
        ]),
        this.railEl
      ]),
      this.headEl
    ]);

    this.bgEl = h('div', { class: 'bscene__bg' });
    this.floorEl = h('div', { class: 'bscene__floor' });
    this.slotsEl = h('div', { class: 'bscene__slots' });
    this.floatersEl = h('div', { class: 'bscene__fx' });
    this.bannerEl = h('div', { class: 'tbanner', 'aria-live': 'polite' }, [
      h('span', { class: 'tbanner__k', text: 'Target selected' }),
      h('span', { class: 'tbanner__n' }),
      h('span', { class: 'tbanner__v' })
    ]);
    this.sceneEl = h('div', { class: 'bscene' }, [
      this.bgEl,
      this.floorEl,
      h('div', { class: 'bscene__vignette' }),
      this.slotsEl,
      this.bannerEl,
      this.floatersEl
    ]);
    this.fieldEl = h('div', { class: 'field' }, this.sceneEl);
    this.logEl = h('div', { class: 'logline' });
    this.actEl = h('div', { class: 'dock__body' });
    this.dockEl = h('div', { class: 'dock' }, [this.affinityLegend(), this.actEl]);
    root.append(this.topEl, this.fieldEl, this.logEl, this.dockEl);
    this.buildStage();
    this.render();
  }

  /* Type 1 Solar -> Type 2 Void -> Type 3 Aether -> Type 1, read from the
     affinity data so the strip can never drift from the plates. */
  affinityLegend() {
    const order = ['solar', 'void', 'aether'];
    const items = [];
    const item = (id, loop) => {
      const a = affinityOf(id);
      return h('span', { class: 'affbar__t aff--' + id + (loop ? ' is-loop' : '') }, [
        h('span', { class: 'affbar__ico', text: a.glyph }),
        h('b', { class: 'affbar__k', text: 'TYPE ' + (a.type || (order.indexOf(id) + 1)) }),
        h('span', { class: 'affbar__n', text: loop ? a.name.toUpperCase() : a.name.toUpperCase() })
      ]);
    };
    order.forEach((id) => {
      items.push(item(id, false));
      items.push(h('span', { class: 'affbar__arrow', 'aria-hidden': 'true', text: '\u2192' }));
    });
    /* the chain closes on itself: a return glyph says that without repeating
       TYPE 1 SOLAR, which read as a duplicate entry */
    items.push(h('span', { class: 'affbar__loop', 'aria-hidden': 'true', text: '\u21ba' }));
    return h('div', { class: 'affbar', 'aria-label': 'Type affinity chain: solar beats void, void beats aether, aether beats solar' }, items);
  }

  /* Build the six real slots once; later renders update them in place so
     idle animation and hit reactions are not restarted. */
  buildStage() {
    clear(this.slotsEl);
    this.nodeByUid = new Map();
    const make = (unit, slot) => {
      const aff = affinityOf(unit.affinity);
      const node = h('div', {
        class: 'slot slot--' + unit.side + ' slot--' + slot,
        dataset: { uid: unit.uid }
      }, [
        h('div', { class: 'slot__ring', 'aria-hidden': 'true' }, [
          h('span', { class: 'slot__glyph', text: aff.glyph })
        ]),
        h('div', { class: 'slot__reticle', 'aria-hidden': 'true' }),
        h('div', { class: 'fighter' }, [
          h('div', { class: 'fighter__plate' }, [
            h('div', { class: 'plate__top' }, [
              h('span', {
                class: 'aff aff--' + (unit.affinity || 'neutral') + ' aff--plate',
                title: aff.name + ' affinity',
                text: aff.glyph
              }),
              h('span', { class: 'fighter__name', text: this.shortName(unit), title: unit.name }),
              unit.side === 'ally' ? h('span', { class: 'fighter__lvl', text: 'LV ' + (unit.level || 1) }) : null
            ]),
            h('div', { class: 'fighter__hprow' }, [
              h('div', { class: 'bar bar--hp' }, h('div', { class: 'bar__fill' })),
              h('span', { class: 'fighter__hpnum' }, [
                h('span', { class: 'fighter__hpcur', text: String(Math.round(unit.hp)) }),
                h('span', { class: 'fighter__hpmax', text: ' / ' + unit.maxHp })
              ])
            ])
          ]),
          h('img', {
            class: 'fighter__sprite', src: unit.sprite, alt: unit.name,
            draggable: 'false', decoding: 'async'
          })
        ]),
        h('span', { class: 'slot__aff' }),
        h('button', {
          class: 'slot__hit', type: 'button',
          'aria-label': unit.name + ', ' + Math.round(unit.hp) + ' of ' + unit.maxHp + ' HP',
          onclick: () => this.tapSlot(unit.uid)
        })
      ]);
      this.slotsEl.append(node);
      this.nodeByUid.set(unit.uid, node);
    };
    this.allies.forEach((u, i) => make(u, 'a' + (i + 1)));
    this.enemies.forEach((u, i) => make(u, 'e' + (i + 1)));
    for (let i = this.allies.length; i < 3; i++) {
      this.slotsEl.append(h('div', { class: 'slot slot--ally slot--a' + (i + 1) + ' slot--empty' }, [
        h('div', { class: 'slot__ring', 'aria-hidden': 'true' }),
        /* one state, one label: the placeholder is appended for every squad slot that
           has no hero in it, and there is no separate locked state in the data. The
           lock glyph and the second word described the same condition twice. */
        h('div', { class: 'empty__tag' }, [
          h('b', { class: 'empty__k', text: 'Empty slot' })
        ])
      ]));
    }
    this.slotsEl.append(
      h('span', { class: 'field__label field__label--ally', text: 'YOUR SQUAD' }),
      h('span', { class: 'field__label field__label--enemy', text: 'HOSTILES' })
    );
  }

  tapSlot(uid) {
    const unit = this.byUid(uid);
    if (!unit || !unit.alive) return;
    if (this.phase !== 'target' && unit.side === 'enemy') {
      this.previewUid = uid;
      this.render();
      return;
    }
    const targetable = this.phase === 'target' && this.pendingSkill &&
      ((this.pendingSkill.target === 'enemy' && unit.side === 'enemy') ||
       (this.pendingSkill.target === 'ally' && unit.side === 'ally'));
    if (targetable) this.pickTarget(uid);
  }

  byUid(uid) { return this.units.find((u) => u.uid === uid); }
  shortName(unit) {
    const parts = (unit.name || '').split(' ').filter((w) => !/^(dr\.?|mr\.?|ms\.?|the)$/i.test(w));
    return (parts[0] || unit.name || '');
  }
  aliveAllies() { return this.allies.filter((u) => u.alive); }
  aliveEnemies() { return this.enemies.filter((u) => u.alive); }
  current() { return this.queue ? this.byUid(this.queue[this.turnIndex]) : null; }

  /* ---------- turn flow ---------- */
  beginRound() {
    if (this.over) return;
    // cooldowns tick once, at the end of the round cycle: a skill used this
    // round shows its full cooldown until the round closes.
    if (this.round > 0) {
      for (const u of this.units) {
        if (!u.cd) continue;
        for (const k of Object.keys(u.cd)) {
          u.cd[k] = Math.max(0, u.cd[k] - 1);
          if (!u.cd[k]) delete u.cd[k];
        }
      }
    }
    this.round += 1;
    this.queue = this.units.filter((u) => u.alive)
      .slice()
      .sort((a, b) => effStat(b, 'spd') - effStat(a, 'spd') || (a.side === 'ally' ? -1 : 1))
      .map((u) => u.uid);
    this.turnIndex = -1;
    this.nextTurn();
  }

  nextTurn() {
    if (this.over) return;
    if (this.checkEnd()) return;
    this.turnIndex += 1;
    if (this.turnIndex >= (this.queue || []).length) { this.beginRound(); return; }
    const unit = this.current();
    if (!unit || !unit.alive) { this.nextTurn(); return; }
    this.active = unit;
    unit.turnCount = (unit.turnCount || 0) + 1;
    this.tickStart(unit);
    if (!unit.alive) { this.render(); this.checkEnd(); this.later(() => this.nextTurn(), 520); return; }
    if (hasBuff(unit, 'stun')) {
      unit.buffs = unit.buffs.filter((b) => b.key !== 'stun');
      this.pushLog('<b>' + unit.name + '</b> is stunned and loses the turn');
      this.render();
      this.later(() => this.nextTurn(), 720);
      return;
    }
    this.render();
    if (unit.side === 'ally') {
      this.phase = 'choose';
      this.renderAction();
    } else {
      this.phase = 'enemy';
      this.renderAction();
      this.later(() => this.enemyAct(unit), 780);
    }
  }

  tickStart(unit) {
    // damage over time
    const burn = unit.buffs.find((b) => b.key === 'burn');
    if (burn) {
      const dmg = Math.max(1, Math.round(unit.maxHp * burn.value));
      this.applyHp(unit, -dmg);
      this.floater(unit, '-' + dmg, 'dmg');
      this.pushLog('<b>' + unit.name + '</b> burns for ' + dmg);
    }
    // expire buffs at the start of the owner's turn
    unit.buffs = unit.buffs.filter((b) => {
      b.turns -= 1;
      return b.turns > 0;
    });
  }

  /* ---------- player actions ---------- */
  needsTarget(skill) { return skill.target === 'enemy' || skill.target === 'ally'; }

  chooseSkill(skillId) {
    if (this.phase !== 'choose' || this.busy || this.over) return;
    const skill = skillOf(skillId);
    const actor = this.active;
    if (!skill || !actor) return;
    if (skill.minTurn && (actor.turnCount || 0) < skill.minTurn) { toast(skill.name + ' unlocks on turn ' + skill.minTurn); return; }
    if ((actor.cd && actor.cd[skill.id]) > 0) { toast(skill.name + ' recharging'); return; }
    this.closeSheet();
    if (!this.needsTarget(skill)) {
      this.perform(actor, skill, this.resolveTargets(actor, skill, null));
      return;
    }
    this.pendingSkill = skill;
    this.phase = 'target';
    this.render();
    this.renderAction();
  }

  pickTarget(uid) {
    if (this.phase !== 'target' || !this.pendingSkill) return;
    const skill = this.pendingSkill;
    const actor = this.active;
    const target = this.byUid(uid);
    if (!target || !target.alive) return;
    if (skill.target === 'enemy' && target.side !== 'enemy') return;
    if (skill.target === 'ally' && target.side !== 'ally') return;
    this.pendingSkill = null;
    this.phase = 'choose';
    this.perform(actor, skill, [target]);
  }

  cancelTarget() {
    if (this.phase !== 'target') return;
    this.pendingSkill = null;
    this.phase = 'choose';
    this.render();
    this.renderAction();
  }

  guard() {
    if (this.phase !== 'choose' || this.busy) return;
    const actor = this.active;
    actor.buffs.push({ key: 'def-up', value: 0.35, turns: 1 });
    this.pushLog('<b>' + actor.name + '</b> braces (+35% DEF)');
    this.floater(actor, 'GUARD', 'heal');
    this.render();
    this.busy = true;
    this.later(() => { this.busy = false; this.nextTurn(); }, 620);
  }

  resolveTargets(actor, skill, chosen) {
    if (chosen) return [chosen];
    switch (skill.target) {
      case 'all-enemies': return this.aliveEnemies();
      case 'enemies-2-3': {
        const pool = this.aliveEnemies().slice();
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        const want = 2 + Math.floor(Math.random() * 2);   // 2 or 3
        return pool.slice(0, Math.max(1, Math.min(want, pool.length)));
      }
      case 'all-allies': return this.aliveAllies();
      case 'self': return [actor];
      case 'lowest-ally': {
        const pool = this.aliveAllies();
        return [pool.slice().sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0] || actor];
      }
      case 'ally': return [this.aliveAllies()[0] || actor];
      default: return [this.aliveEnemies()[0]];
    }
  }

  synergy(unit) {
    if (unit.side !== 'ally') return { mult: 1, tags: [] };
    const allies = this.aliveAllies().filter((u) => u.uid !== unit.uid);
    const shared = [];
    for (const tag of unit.tags || []) {
      if (allies.some((a) => (a.tags || []).includes(tag))) shared.push(tag);
    }
    return { mult: 1 + 0.08 * Math.min(2, shared.length), tags: shared };
  }

  async perform(actor, skill, targets) {
    if (this.over) return;
    this.busy = true;
    if (skill.cooldown) actor.cd[skill.id] = skill.cooldown;   // full value shows on the card at once
    this.pushLog('<b>' + actor.name + '</b> uses <b>' + skill.name + '</b>');
    this.render();

    const lead = targets[0];
    const anim = skill.anim || (skill.kind === 'damage' ? 'rush' : 'aura');
    this.frameMark();
    if (this._win) this._win.label = skill.name;

    let dealt = 0;
    if (anim === 'rush' && lead) {
      /* Flying lunge: the hero leaves its slot and travels on a stage-wide
         overlay, using the two measured centres. Damage lands at the impact
         frame, then the hero arcs home. */
      const flight = this.rushFlight(actor, lead);
      await flight.impact;
      dealt += this.applySkill(actor, skill, lead);
      await flight.home;
    } else if (anim === 'wave' && lead) {
      /* Cleave: hop + shockwave ring, then one crescent per target, 90ms apart. */
      const seq = this.cleaveSequence(actor, targets);
      await seq.ready;
      for (const target of targets) {
        if (!target || !target.alive) continue;
        dealt += this.applySkill(actor, skill, target);
        await seq.step(target);
      }
      await seq.done;
    } else if (anim === 'ultimate' && lead) {
      /* Finisher: dim the arena, charge, raise the column on the target's
         ground plane, then land the hit and the STUN badge. */
      const seq = this.ultimateSequence(actor, lead);
      await seq.charged;
      dealt += this.applySkill(actor, skill, lead);
      await seq.impact;
      await seq.done;
    } else if (anim === 'beam' && lead) {
      this.charge(actor);
      this.beam(actor, lead, skill);
      if (!prefersReducedMotion()) await sleep(230);
      for (const target of targets) {
        if (!target || !target.alive) continue;
        dealt += this.applySkill(actor, skill, target);
        await sleep(90);
      }
    } else if (anim === 'aura' && skill.fx === 'aegis') {
      /* the dome and its label belong to Aegis Ward and to nothing else */
      this.aura(actor);
      if (!prefersReducedMotion()) await sleep(240);
      for (const target of targets) {
        if (!target || !target.alive) continue;
        dealt += this.applySkill(actor, skill, target);
        await sleep(90);
      }
    } else {
      /* neutral cast: a spark on the caster, no dome, no borrowed label */
      this.castSpark(actor);
      if (actor.side === 'enemy') this.floater(actor, String(skill.name || '').toUpperCase(), 'cast', 0.24);
      if (!prefersReducedMotion()) await sleep(220);
      for (const target of targets) {
        if (!target || !target.alive) continue;
        dealt += this.applySkill(actor, skill, target);
        await sleep(90);
      }
    }
    this.frameMark(skill.name);

    if (skill.effect === 'drain' && dealt > 0) {
      const heal = Math.round(dealt * 0.25);
      this.applyHp(actor, heal);
      this.floater(actor, '+' + heal, 'heal');
    }
    if (skill.effect === 'reckless') {
      const self = Math.round(actor.maxHp * (skill.value || 0.1));
      this.applyHp(actor, -self);
      this.floater(actor, '-' + self, 'dmg');
    }

    this.render();
    await sleep(560);
    this.busy = false;
    if (this.checkEnd()) return;
    this.nextTurn();
  }

  applySkill(actor, skill, target) {
    const kind = skill.kind;
    let dealt = 0;

    if (kind === 'damage') {
      const hits = skill.hits || 1;
      for (let i = 0; i < hits; i++) {
        const res = this.strike(actor, target, skill);
        dealt += res;
      }
    } else if (kind === 'heal') {
      const amount = Math.round(skill.mult * effStat(actor, 'atk'));
      this.applyHp(target, amount);
      this.floater(target, '+' + amount, 'heal');
    } else if (kind === 'shield') {
      const amount = skill.absorb ? Math.round(skill.absorb) : Math.round((skill.value || 0.3) * target.maxHp);
      target.shield += amount;
      this.floater(target, '+' + amount + ' SHD', 'heal', 0.36);
      if (skill.dr) {
        target.buffs = target.buffs.filter((b) => b.key !== 'dr');
        target.buffs.push({ key: 'dr', value: skill.dr, turns: skill.drTurns || 2 });
        this.floater(target, '-' + Math.round(skill.dr * 100) + '% DMG', 'heal', 0.18);
      }
      if (skill.effect === 'cleanse') this.cleanse(target);
    } else if (kind === 'buff') {
      this.applyEffect(actor, target, skill);
    } else if (kind === 'debuff') {
      this.applyEffect(actor, target, skill);
    }

    // secondary effects that ride along with a damage skill
    if (kind === 'damage' && skill.effect && skill.effect !== 'drain' && skill.effect !== 'reckless') {
      if (skill.effect === 'stun' || skill.effect === 'burn') {
        if (target.alive) this.applyEffect(actor, target, skill);
      } else if (skill.effect === 'weaken') {
        if (target.alive && Math.random() < (skill.chance || 0.3)) this.applyEffect(actor, target, skill);
      }
    }
    if (skill.kind === 'damage' && skill.effect === 'stun' && !target.alive) {
      target.buffs = target.buffs.filter((b) => b.key !== 'stun');
    }
    this.render();
    return dealt;
  }

  applyEffect(actor, target, skill) {
    const turns = skill.turns || 2;
    switch (skill.effect) {
      case 'mark': target.buffs.push({ key: 'mark', turns }); this.floater(target, 'MARKED', 'crit'); break;
      case 'burn': target.buffs.push({ key: 'burn', value: skill.value || 0.07, turns }); break;
      case 'stun': target.buffs.push({ key: 'stun', turns: 1 }); this.floater(target, 'STUNNED', 'crit'); break;
      case 'slow': target.buffs.push({ key: 'spd-down', value: skill.value || 0.25, turns }); this.floater(target, 'SLOWED', 'miss'); break;
      case 'accuracy-down': target.buffs.push({ key: 'acc-down', value: skill.value || 0.35, turns }); this.floater(target, 'STATIC', 'miss'); break;
      case 'dodge-up': actor.buffs.push({ key: 'dodge-up', value: skill.value || 0.3, turns }); this.floater(actor, 'EVASIVE', 'heal'); break;
      case 'weaken': target.buffs.push({ key: 'atk-down', value: skill.value || 0.25, turns }); this.floater(target, 'WEAKENED', 'miss'); break;
      case 'atk-up': target.buffs.push({ key: 'atk-up', value: skill.value || 0.25, turns }); this.floater(target, 'ATK UP', 'heal'); break;
      case 'def-up': target.buffs.push({ key: 'def-up', value: skill.value || 0.3, turns }); this.floater(target, 'DEF UP', 'heal'); break;
      case 'spd-up': actor.buffs.push({ key: 'spd-up', value: skill.value || 0.35, turns }); this.floater(actor, 'SPD UP', 'heal'); break;
      case 'siege': actor.buffs.push({ key: 'siege', value: skill.value || 0.4, turns }); this.floater(actor, 'SIEGE', 'heal'); break;
      case 'cleanse': this.cleanse(target); break;
      default: break;
    }
  }

  cleanse(unit) {
    unit.buffs = unit.buffs.filter((b) => !NEGATIVE.has(b.key));
  }

  strike(actor, target, skill) {
    // accuracy checks
    const accDown = target.buffs.find((b) => b.key === 'acc-down');
    if (accDown && Math.random() < accDown.value) {
      this.floater(target, 'MISS', 'miss');
      return 0;
    }
    const dodge = actor.buffs.find((b) => b.key === 'dodge-up');
    if (dodge && Math.random() < dodge.value) {
      this.floater(target, 'MISS', 'miss');
      return 0;
    }

    const syn = this.synergy(actor);
    let crit = false;
    let dmg;
    if (skill.dmgMin || skill.dmgMax) {
      /* Fixed damage band: the numbers on the skill are the numbers dealt,
         so no stat scaling and no crit can push a hit outside the band. */
      const lo = skill.dmgMin || skill.dmgMax;
      const hi = skill.dmgMax || skill.dmgMin;
      dmg = Math.round(rand(lo, hi));
    } else {
      const pierce = skill.effect === 'pierce' ? 0.5 : 1;
      const atk = effStat(actor, 'atk') * syn.mult;
      const def = effStat(target, 'def') * pierce;
      const mitigation = 100 / (100 + def * 0.9);
      dmg = (skill.mult || 1) * atk * mitigation * rand(0.94, 1.06);
      if (hasBuff(target, 'mark')) dmg *= 1.2;
      if (Math.random() < CRIT_CHANCE) { dmg *= CRIT_MULT; crit = true; }
      dmg = Math.max(1, Math.round(dmg));
    }
    const aff = affinityMultiplier(actor.affinity, target.affinity, skill);
    dmg = Math.max(1, Math.round(dmg * aff.mult));
    const dr = target.buffs.find((b) => b.key === 'dr');
    if (dr) dmg = Math.max(1, Math.round(dmg * (1 - dr.value)));

    let absorbed = 0;
    if (target.shield > 0) {
      absorbed = Math.min(target.shield, dmg);
      target.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) this.applyHp(target, -dmg);
    const affMark = aff.kind === 'adv' ? ' \u25b2' : aff.kind === 'res' ? ' \u25bc' : '';
    this.floater(target, '-' + (dmg + absorbed) + (crit ? '!' : '') + affMark, aff.kind === 'adv' ? 'adv' : aff.kind === 'res' ? 'res' : (crit ? 'crit' : 'dmg'));
    if (aff.kind !== 'neutral') this.floater(target, aff.label, aff.kind === 'adv' ? 'adv' : 'res', 0.26);
    this.hitFlash(target);
    this.burst(target);
    if (syn.tags.length) this.lastSynergy = syn.tags;
    return dmg + absorbed;
  }

  applyHp(unit, delta) {
    unit.hp = clamp(unit.hp + delta, 0, unit.maxHp);
    if (unit.hp <= 0 && unit.alive) {
      unit.alive = false;
      unit.buffs = [];
      unit.shield = 0;
      this.pushLog('<b>' + unit.name + '</b> is down');
    }
  }

  /* ---------- enemy AI ---------- */
  enemyAct(unit) {
    if (this.over || !unit.alive) return;
    const ready = (unit.skills || []).filter((s) => s && !(unit.cd && unit.cd[s.id]));
    const options = ready.length ? ready : (unit.skills || []);
    let skill = options[0] || (unit.skills || [])[0];
    const specials = options.filter((s) => s.cooldown > 0);
    if (specials.length && Math.random() < 0.55) skill = pick(specials);
    if (!skill) { this.nextTurn(); return; }

    let targets;
    if (skill.target === 'all-enemies') targets = this.aliveAllies();
    else if (skill.target === 'self') targets = [unit];
    else {
      const pool = this.aliveAllies();
      if (!pool.length) return this.checkEnd();
      const lowest = pool.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      const target = Math.random() < 0.62 ? lowest : pick(pool);
      targets = [target];
    }
    this.perform(unit, skill, targets);
  }

  /* ---------- end states ---------- */
  checkEnd() {
    if (this.over) return true;
    if (!this.aliveEnemies().length) { this.finish(true); return true; }
    if (!this.aliveAllies().length) { this.finish(false); return true; }
    return false;
  }

  finish(win) {
    this.over = true;
    this.phase = 'over';
    State.save.stats.battles = (State.save.stats.battles || 0) + 1;
    if (win) State.save.stats.wins = (State.save.stats.wins || 0) + 1;
    State.persist();
    const rewards = (this.battle.rewards) || { gold: 0, shards: 0, xp: 0 };
    this.render();

    const overlay = h('div', { class: 'overlay overlay--center' });
    const panel = h('div', { class: 'card result' + (win ? '' : ' result--lose'), style: { padding: '22px 18px' } });
    panel.append(
      h('h2', { class: 'result__title', text: win ? 'Victory' : 'Defeat' }),
      h('p', { class: 'result__sub', text: win ? this.battle.name + ' cleared' : 'The line broke at ' + this.battle.name })
    );

    if (win) {
      const list = h('div', { class: 'rewards' });
      list.append(
        h('div', { class: 'reward reward--gold' }, [h('span', { text: 'Gold' }), h('b', { text: '+' + fmt(rewards.gold) })]),
        h('div', { class: 'reward reward--shards' }, [h('span', { text: 'Aether Shards' }), h('b', { text: '+' + fmt(rewards.shards) })]),
        h('div', { class: 'reward reward--xp' }, [h('span', { text: 'Commander XP' }), h('b', { text: '+' + fmt(rewards.xp) })]),
        h('div', { class: 'reward' }, [h('span', { text: 'Squad XP' }), h('b', { text: '+' + fmt(Math.round(rewards.xp * 0.6)) + ' each' })])
      );
      panel.append(list);
      panel.append(h('button', {
        class: 'btn btn--gold btn--block', type: 'button',
        onclick: () => {
          State.addCurrency({ gold: rewards.gold, shards: rewards.shards, xp: rewards.xp });
          State.addHeroXp(this.allies.map((a) => a.id), Math.round(rewards.xp * 0.6));
          State.markNode('n2-first-contact', 'done');
          State.markNode('n3-ch2', 'open');
          haptic(24);
          overlay.remove();
          this.opts.onWin && this.opts.onWin();
        }
      }, 'Continue'));
    } else {
      panel.append(
        h('p', { class: 'small muted', style: { margin: '0 0 16px' }, text: 'No rewards. Your squad keeps its levels and gear.' }),
        h('button', { class: 'btn btn--gold btn--block', type: 'button', style: { marginBottom: '8px' }, onclick: () => { overlay.remove(); this.opts.onRetry && this.opts.onRetry(); } }, 'Try again'),
        h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { overlay.remove(); this.opts.onExit && this.opts.onExit(); } }, 'Retreat')
      );
    }
    overlay.append(panel);
    document.getElementById('overlay-root').appendChild(overlay);
    this.resultOverlay = overlay;
  }

  /* ---------- rendering ---------- */
  render() {
    if (!this.fieldEl) return;
    if (this.roundEl) this.roundEl.textContent = String(Math.max(1, this.round));
    this.renderRail();
    this.renderField();
    if (this.phase === 'choose' || this.phase === 'target' || this.phase === 'enemy' || this.phase === 'over') this.renderAction();
    this.logEl.innerHTML = this.log.length ? this.log[this.log.length - 1] : '';
  }

  renderRail() {
    clear(this.railEl);
    const order = (this.queue || []).map((uid) => this.byUid(uid)).filter(Boolean);
    order.forEach((unit, i) => {
      const isNow = i === this.turnIndex;
      const chip = h('div', {
        class: 'tchip' + (isNow ? ' is-now' : '') + (unit.alive ? '' : ' is-dead'),
        title: unit.name
      }, [
        h('img', { src: unit.sprite || unit.portrait, alt: '' }),
        h('span', { class: 'tchip__side tchip__side--' + (unit.side === 'ally' ? 'ally' : 'enemy') }),
        /* the current unit is marked by the gold bar under the frame (CSS), not a word */
      ]);
      this.railEl.append(chip);
    });
    if (this.active) {
      const active = this.railEl.querySelector('.is-now');
      if (active && active.scrollIntoView) {
        try { active.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (_) {}
      }
    }
  }

  renderField() {
    if (!this.nodeByUid) return;
    for (const unit of this.units) {
      const node = this.nodeByUid.get(unit.uid);
      if (!node) continue;
      const hpPct = pct(unit.hp, unit.maxHp);
      const hpBar = node.querySelector('.bar--hp');
      if (hpBar) {
        hpBar.classList.toggle('is-low', hpPct < 30);
        hpBar.querySelector('.bar__fill').style.width = hpPct + '%';
      }
      node.classList.toggle('is-active', !!(this.active && this.active.uid === unit.uid));
      node.classList.toggle('is-dead', !unit.alive);
      const targetable = this.phase === 'target' && this.pendingSkill && unit.alive &&
        ((this.pendingSkill.target === 'enemy' && unit.side === 'enemy') ||
         (this.pendingSkill.target === 'ally' && unit.side === 'ally'));
      node.classList.toggle('is-targetable', !!targetable);
      const affEl = node.querySelector('.slot__aff');
      if (affEl) {
        const me = this.active || this.allies[0];
        const show = unit.alive && unit.side === 'enemy' && me &&
          ((this.phase === 'target') || unit.uid === this.previewUid);
        if (show) {
          const vs = affinityVs(me.affinity, unit.affinity);
          affEl.textContent = vs.kind === 'neutral' ? 'NEUTRAL' : vs.label;
          affEl.className = 'slot__aff is-on aff--' + vs.kind;
        } else {
          affEl.textContent = '';
          affEl.className = 'slot__aff';
        }
      }
      node.classList.toggle('is-preview', !!(unit.side === 'enemy' && this.previewUid === unit.uid && this.phase !== 'target'));
      const hpNum = node.querySelector('.fighter__hpnum');
      if (hpNum) {
        /* current and max are separate spans so the figure can outweigh the cap */
        const cur = hpNum.querySelector('.fighter__hpcur'), mx = hpNum.querySelector('.fighter__hpmax');
        if (cur && mx) { cur.textContent = String(Math.round(unit.hp)); mx.textContent = ' / ' + unit.maxHp; }
        else hpNum.textContent = Math.round(unit.hp) + ' / ' + unit.maxHp;
      }
      const hit = node.querySelector('.slot__hit');
      if (hit) hit.setAttribute('aria-label', unit.name + ', ' + Math.round(unit.hp) + ' of ' + unit.maxHp + ' HP');
    }
    if (this.sceneEl && this.active) {
      this.sceneEl.classList.toggle('is-ally-turn', this.active.side === 'ally');
      this.sceneEl.classList.toggle('is-enemy-turn', this.active.side === 'enemy');
    }
    /* reticle + the target banner, both driven by the live target and the
       affinity triangle rather than by a fixed string */
    const tgt = this.phase === 'over' ? null : this.previewTarget();
    const me = this.active || this.allies[0];
    const live = tgt && tgt.alive && me ? tgt : null;
    if (this.nodeByUid) {
      for (const unit of this.units) {
        const node = this.nodeByUid.get(unit.uid);
        if (node) node.classList.toggle('is-targeted', !!(live && live.uid === unit.uid && unit.alive));
      }
    }
    if (this.bannerEl) {
      if (live) {
        const vs = affinityVs(me.affinity, live.affinity);
        const word = vs.kind === 'adv' ? 'Critical advantage' : vs.kind === 'res' ? 'Resisted' : 'Neutral';
        this.bannerEl.className = 'tbanner is-on tbanner--' + vs.kind;
        this.bannerEl.querySelector('.tbanner__n').textContent = live.name || '';
        this.bannerEl.querySelector('.tbanner__v').textContent = word;
      } else {
        this.bannerEl.className = 'tbanner';
      }
    }
  }

  /* What this skill would do to the preview target, before it is fired. */
  expected(actor, skill, target) {
    if (!target) return null;
    const aff = affinityMultiplier(actor.affinity, target.affinity, skill);
    if (skill.kind !== 'damage') {
      if (skill.kind === 'shield') {
        const amt = skill.absorb ? Math.round(skill.absorb) : Math.round((skill.value || 0.3) * target.maxHp);
        return { text: '+' + amt + ' SHD', kind: 'neutral', aff: { glyph: '\u2013', kind: 'neutral' } };
      }
      return { text: skill.kind === 'heal' ? 'HEAL' : 'BUFF', kind: 'neutral', aff: { glyph: '\u2013', kind: 'neutral' } };
    }
    let base;
    if (skill.dmgMin || skill.dmgMax) {
      base = ((skill.dmgMin || skill.dmgMax) + (skill.dmgMax || skill.dmgMin)) / 2;
    } else {
      const def = effStat(target, 'def') * (skill.effect === 'pierce' ? 0.5 : 1);
      base = (skill.mult || 1) * effStat(actor, 'atk') * (100 / (100 + def * 0.9));
    }
    const per = Math.max(1, Math.round(base * aff.mult));
    const n = skill.target === 'enemies-2-3' ? ' \u00d72-3' : (skill.hits > 1 ? ' \u00d7' + skill.hits : '');
    return { text: '\u2248' + per + n, kind: aff.kind, aff };
  }

  previewTarget() {
    const pool = this.aliveEnemies();
    if (!pool.length) return null;
    return pool.find((u) => u.uid === this.previewUid) || pool[0];
  }

  /* One card per skill: icon, cost, cooldown, range type, live state. */
  skillCard(unit, skill) {
    const cd = (unit.cd && unit.cd[skill.id]) || 0;
    const early = !!(skill.minTurn && (unit.turnCount || 0) < skill.minTurn);
    const off = cd > 0 || early || this.busy || this.over;
    const type = this.skillType(skill);
    const meta = this.skillMeta(skill);
    const art = skill.iconArt
      ? h('img', { class: 'scard__art', src: skill.iconArt, alt: '', draggable: 'false' })
      : h('span', { class: 'scard__glyph' }, svgIcon(skill.icon || 'spark'));
    const exp = this.expected(unit, skill, this.previewTarget());
    return h('button', {
      class: 'scard scard--' + (skill.range || 'melee') + (off ? ' is-off' : '') + (cd ? ' is-cooling' : '') + (early ? ' is-locked' : ''),
      type: 'button',
      dataset: { skill: skill.id },
      'aria-label': skill.name + ', ' + type + ', ' + meta + (early ? ', locked until turn ' + skill.minTurn : cd ? ', recharging ' + cd + (cd > 1 ? ' turns' : ' turn') : ', ready'),
      onclick: () => {
        if (early) { toast(skill.name + ' unlocks on turn ' + skill.minTurn); return; }
        if (cd) { toast(skill.name + ' recharging - ' + cd + ' turn' + (cd > 1 ? 's' : '')); return; }
        if (this.busy || this.over) return;
        this.chooseSkill(skill.id);
      }
    }, [
      h('span', { class: 'scard__ico' }, [art]),
      h('span', { class: 'scard__txt' }, [
        h('span', { class: 'scard__name', text: skill.name }),
        h('span', { class: 'scard__meta', text: type + ' \u00b7 ' + (early
          ? 'LOCKED T' + skill.minTurn
          : (skill.cooldown ? skill.cooldown + 'T COOLDOWN' : '0T COOLDOWN')) }),
        h('span', { class: 'scard__dmg' + (exp ? ' scard__dmg--' + exp.kind : ''), text: meta })
      ]),
      cd ? h('span', { class: 'scard__veil', text: String(cd) }) : null
    ]);
  }

  /* Card type word, from the skill itself. */
  skillType(skill) {
    if (skill.range === 'ultimate') return 'ULTIMATE';
    if (skill.kind === 'shield') return 'SHIELD';
    if (skill.range === 'group' || /enemies/.test(skill.target || '')) return 'AOE';
    if (skill.range === 'self') return 'SELF';
    if (skill.range === 'support') return 'ALLY';
    if (skill.range === 'ranged') return 'RANGED';
    return 'MELEE';
  }

  /* The effect line, from the skill's own numbers. Nothing here is hand-written
     per skill, so a balance change moves the card with it. */
  skillMeta(skill) {
    if (skill.kind === 'shield') {
      const bits = [];
      if (skill.absorb) bits.push(skill.absorb + ' SHIELD');
      if (skill.dr) bits.push(Math.round(skill.dr * 100) + '% REDUCTION');
      return bits.join(' \u00b7 ') || 'SHIELD';
    }
    if (skill.kind !== 'damage') return (skill.kind || 'EFFECT').toUpperCase();
    const bits = [];
    if (skill.dmgMin || skill.dmgMax) {
      bits.push((skill.dmgMin || skill.dmgMax) + '\u2013' + (skill.dmgMax || skill.dmgMin) + ' DMG');
    }
    if (skill.target === 'enemies-2-3') bits.push('2\u20133 TARGETS');
    if (skill.hits > 1) bits.push('\u00d7' + skill.hits);
    if (skill.effect === 'stun') bits.push('STUN');
    if (skill.effect === 'weaken') bits.push('WEAKEN');
    return bits.join(' \u00b7 ');
  }

  renderAction() {
    clear(this.actEl);
    const unit = this.active;
    if (!unit) return;

    if (this.phase === 'target') {
      const skill = this.pendingSkill;
      this.actEl.append(
        h('div', { class: 'dock__head' }, [
          h('div', { class: 'dock__who' }, [
            h('span', { class: 'dock__name', text: skill.name }),
            h('span', { class: 'dock__hint', text: skill.target === 'enemy' ? 'Select a target' : 'Select an ally' })
          ]),
          h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => this.cancelTarget() }, 'Cancel')
        ])
      );
      return;
    }

    if (unit.side !== 'ally') {
      this.actEl.append(h('div', { class: 'dock__head' }, [
        h('div', { class: 'dock__who' }, [
          h('span', { class: 'dock__name', text: unit.name }),
          h('span', { class: 'dock__hint', text: this.phase === 'over' ? 'Battle over' : 'Acting' })
        ])
      ]));
      return;
    }

    const syn = this.synergy(unit);
    const skills = unit.skills;
    const prev = this.previewTarget();
    const vs = prev ? affinityVs(unit.affinity, prev.affinity) : null;

    const head = h('div', { class: 'dock__head' }, [
      h('div', { class: 'dock__who' }, [
        h('span', { class: 'dock__name', text: unit.name }),
        h('span', { class: 'dock__hint', text: 'Choose a skill' })
      ]),
      syn.tags.length ? h('span', { class: 'synergy' }, [
        h('span', { class: 'synergy__dot' }),
        'Synergy ' + syn.tags.join(' + ')
      ]) : null,
      prev && vs ? h('button', {
        class: 'dock__vs', type: 'button', title: 'Tap to cycle the previewed target',
        onclick: () => {
          const pool = this.aliveEnemies();
          const i = pool.findIndex((u) => u.uid === prev.uid);
          this.previewUid = pool[(i + 1) % pool.length].uid;
          this.render();
        }
      }, [
        h('span', { class: 'dock__vs-k', text: 'VS' }),
        h('span', { class: 'dock__vs-n', text: prev.name }),
        h('span', { class: 'dock__vs-v aff--' + vs.kind, text: vs.kind === 'adv' ? 'CRIT' : vs.kind === 'res' ? 'RESIST' : 'NEUTRAL' }),
        h('span', { class: 'dock__vs-cyc', 'aria-hidden': 'true', text: '\u2039 \u203a' })
      ]) : null
    ]);
    this.actEl.append(head);

    const row = h('div', { class: 'skillrow' }, skills.map((sk) => this.skillCard(unit, sk)));
    this.actEl.append(row);
  }

  openSkillSheet(skills) {
    if (this.phase !== 'choose' || this.busy) return;
    const root = document.getElementById('sheet-root');
    const unit = this.active;
    const items = skills.map((skill) => {
      return h('button', {
        class: 'sheet-item',
        type: 'button',
        onclick: () => this.chooseSkill(skill.id)
      }, [
        h('span', { class: 'sheet-item__ico' }, svgIcon(skill.icon || 'spark')),
        h('span', {}, [
          h('span', { class: 'sheet-item__n', text: skill.name }),
          h('span', { class: 'sheet-item__d', text: skill.desc || '' })
        ]),
        h('span', { class: 'cost', text: skill.cooldown ? skill.cooldown + 'T' : 'READY' })
      ]);
    });
    const sheet = h('div', { class: 'sheet' }, [
      h('div', { class: 'sheet__grab' }),
      h('h3', { class: 'sheet__title', text: unit.name + ' - skills' }),
      ...items
    ]);
    root.innerHTML = '';
    root.append(sheet);
    root.hidden = false;
    root.onclick = (e) => { if (e.target === root) this.closeSheet(); };
    this.sheetOpen = true;
  }

  closeSheet() {
    const root = document.getElementById('sheet-root');
    if (!root) return;
    root.hidden = true;
    root.innerHTML = '';
    root.onclick = null;
    this.sheetOpen = false;
  }

  anchor(unit, frac) {
    const node = this.nodeByUid && this.nodeByUid.get(unit.uid);
    if (!node || !this.floatersEl) return null;
    const fr = this.floatersEl.getBoundingClientRect();
    const r = node.getBoundingClientRect();
    return { x: r.left - fr.left + r.width / 2, y: r.top - fr.top + r.height * (frac === undefined ? 0.46 : frac) };
  }

  floater(unit, text, kind, frac) {
    const at = this.anchor(unit, frac);
    if (!at) return;
    const node = h('div', {
      class: 'floater floater--' + (kind || 'dmg'),
      text,
      style: { left: at.x + 'px', top: at.y + 'px' }
    });
    this.floatersEl.append(node);
    setTimeout(() => node.remove(), 1000);
  }

  lunge(actor) {
    const node = this.nodeByUid && this.nodeByUid.get(actor.uid);
    if (!node) return;
    const fighter = node.querySelector('.fighter');
    if (!fighter) return;
    fighter.classList.remove('is-lunging');
    void fighter.offsetWidth;
    fighter.classList.add('is-lunging');
    setTimeout(() => fighter.classList.remove('is-lunging'), 460);
  }

  beam(actor, target, skill) {
    if (prefersReducedMotion()) return;
    const a = this.anchor(actor, 0.34);
    const t = this.anchor(target);
    if (!a || !t) return;
    const dx = t.x - a.x;
    const dy = t.y - a.y;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx) * 180 / Math.PI;
    const kind = (skill && skill.iconArt && skill.anim === 'beam') ? ' vfx-beam--aether'
      : skill && skill.effect === 'burn' ? ' vfx-beam--ember'
      : skill && (skill.effect === 'pierce' || skill.effect === 'stun') ? ' vfx-beam--rift' : '';
    const line = h('div', {
      class: 'vfx-beam' + kind,
      style: { left: a.x + 'px', top: a.y + 'px', width: len + 'px', transform: 'rotate(' + ang + 'deg)' }
    });
    this.floatersEl.append(line);
    setTimeout(() => line.remove(), 520);
  }

  plate(src, at, cls, w, ht, ms) {
    if (prefersReducedMotion() || !at) return;
    const node = h('img', {
      class: 'vfx-plate ' + (cls || ''),
      src,
      alt: '',
      style: {
        left: at.x + 'px', top: at.y + 'px',
        width: (w || 120) + 'px', height: (ht || 120) + 'px'
      }
    });
    this.floatersEl.append(node);
    setTimeout(() => node.remove(), ms || 620);
  }

  slashArc(target) {
    const at = this.anchor(target, 0.44);
    this.plate('assets/vfx/slash-arc.webp', at, 'vfx-plate--slash', 152, 86, 520);
    this.plate('assets/vfx/slash-arc.webp', at && { x: at.x + 7, y: at.y - 5 }, 'vfx-plate--slash vfx-plate--cyan', 130, 72, 500);
  }

  /* Generic cast effect: anchored to the caster, says nothing about which skill. */
  castSpark(actor) {
    if (prefersReducedMotion()) return;
    const at = this.anchor(actor, 0.5);
    if (!at || !this.floatersEl) return;
    const ring = h('div', { class: 'fxcast', style: { left: at.x + 'px', top: at.y + 'px' } });
    const flash = h('div', { class: 'fxcast__flash', style: { left: at.x + 'px', top: at.y + 'px' } });
    this.floatersEl.append(ring, flash);
    setTimeout(() => { ring.remove(); flash.remove(); }, 520);
  }

  aura(actor) {
    const at = this.anchor(actor, 0.52);
    this.plate('assets/vfx/aegis-dome.webp', at, 'vfx-plate--aura', 158, 158, 900);
    this.floater(actor, 'AEGIS', 'heal', 0.56);
  }

  /* ---------- stage-wide attack animation ----------
     Everything below computes real coordinates from the live DOM at the moment
     of the swing, so a dash is a dash on the stage and not a transform inside
     the fighter's own box. */

  fxLayer() {
    if (!this.floatersEl) return null;
    if (!this.fxEl) {
      this.fxEl = h('div', { class: 'fxstage' });
      this.floatersEl.append(this.fxEl);
    }
    return this.fxEl;
  }

  centreOf(unit, frac) {
    const at = this.anchor(unit, frac === undefined ? 0.5 : frac);
    return at || null;
  }

  /* The ground point of a unit: the feet of its sprite, in fxstage coordinates. */
  groundOf(unit) {
    const node = this.nodeByUid && this.nodeByUid.get(unit.uid);
    if (!node || !this.floatersEl) return null;
    const fr = this.floatersEl.getBoundingClientRect();
    const sp = node.querySelector('.fighter__sprite');
    const r = (sp || node).getBoundingClientRect();
    return { x: r.left - fr.left + r.width / 2, y: r.top - fr.top + r.height, w: r.width, h: r.height };
  }

  /* The rig. A root anchored at the ground point (feet), a body layer whose
     pivot is the shoulder, and a shadow that stays on the floor so the eye is
     told when he is airborne. No scale is ever applied to the body: a size
     change reads as a distortion even when the matrix is honest. There is no
     solaris-parts.json, so this layered fallback is the product, not a stub. */
  rigOf(actor, at) {
    const layer = this.fxLayer();
    if (!layer || !at) return null;
    const root = h('div', { class: 'fxrig', style: { left: at.x + 'px', top: at.y + 'px', width: at.w + 'px' } });
    const body = h('div', { class: 'fxrig__body' });
    const img = h('img', { class: 'fxflyer__img', src: actor.sprite, alt: '', draggable: 'false' });
    body.append(img);
    root.append(body);
    const shadow = h('div', { class: 'fxrig__shadow', style: { left: at.x + 'px', top: (at.y + 7) + 'px', width: Math.round(at.w * 0.72) + 'px' } });
    const trail = h('div', { class: 'fxtrail', style: { left: at.x + 'px', top: at.y + 'px' } });
    layer.append(trail, shadow, root);
    return { root, body, img, shadow, trail, layer, at };
  }

  rushFlight(actor, target) {
    const from = this.groundOf(actor);
    const to = this.groundOf(target);
    const rec = { from, to, ms: 0, swingMs: 240, hitStopMs: 70, clamp: [-12, 18] };
    this.slotsEl && [...this.slotsEl.querySelectorAll('.slot.is-airborne')].forEach((n) => n.classList.remove('is-airborne'));
    window.__epicFlight = rec;
    if (prefersReducedMotion() || !from || !to) {
      this.slashArc(target);
      return { impact: Promise.resolve(), home: Promise.resolve() };
    }
    const rig = this.rigOf(actor, from);
    if (!rig) { this.slashArc(target); return { impact: Promise.resolve(), home: Promise.resolve() }; }
    const homeNode = this.nodeByUid.get(actor.uid);
    const homeFighter = homeNode && homeNode.querySelector('.fighter');
    if (homeFighter) homeFighter.classList.add('is-airborne');   // one hero, not two
    /* his name and health stay on the slot, so while he is off it they dim rather
       than float over an empty patch of floor - 0.45 and nothing else moves */
    if (homeNode) homeNode.classList.add('is-airborne');

    /* He stops at the target's near edge, not inside it: his own width sets how
       far short he lands, so his feet are on the floor beside the enemy instead
       of planted on its chest. */
    const dir = Math.sign(to.x - from.x) || 1;
    const nearEdge = to.x - dir * (to.w / 2);          // the target's edge facing him
    const dx = nearEdge - dir * (from.w / 2 - 6) - from.x;   // 6px of contact, no more
    const dy = to.y - from.y;
    const lift = Math.min(42, 16 + Math.abs(dx) * 0.14);
    const lean = (deg) => Math.max(-12, Math.min(18, deg));   // a hard clamp, not a target
    const base = 'translate(-50%,-100%)';
    const t0 = performance.now();

    const go = rig.root.animate([
      { transform: base + ' translate(0px, 0px)' },
      { transform: base + ' translate(' + (dx * 0.52) + 'px, ' + (-lift) + 'px)', offset: 0.5 },
      { transform: base + ' translate(' + dx + 'px, ' + dy + 'px)' }
    ], { duration: 230, easing: 'cubic-bezier(.3,.7,.35,1)', fill: 'forwards' });

    rig.body.animate([
      { transform: 'rotate(' + lean(-7) + 'deg)' },
      { transform: 'rotate(' + lean(-2) + 'deg)', offset: 0.55 },
      { transform: 'rotate(0deg)' }
    ], { duration: 230, easing: 'ease-out', fill: 'forwards' });

    /* the shadow stays on the floor and shrinks while he is up, so the four
       points always say which of the two states he is in: standing or airborne */
    rig.shadow.animate([
      { transform: 'translate(-50%,-50%) translateX(0px) scale(1)', opacity: 0.34 },
      { transform: 'translate(-50%,-50%) translateX(' + (dx * 0.52) + 'px) scale(0.58)', opacity: 0.13, offset: 0.5 },
      { transform: 'translate(-50%,-50%) translateX(' + dx + 'px) scale(1)', opacity: 0.34 }
    ], { duration: 230, easing: 'cubic-bezier(.3,.7,.35,1)', fill: 'forwards' });

    rig.trail.animate([
      { opacity: 0, transform: 'translate(-50%,-50%) scale(0.6)' },
      { opacity: 0.9, offset: 0.3 },
      { opacity: 0 }
    ], { duration: 300, easing: 'ease-out' });

    const impact = go.finished.then(async () => {
      rec.ms = Math.round(performance.now() - t0);
      /* The slash is the arc's job. The body leans into it and does nothing
         else: +18 at the strike, -6 on the recoil, back to 0. */
      const swing = rig.body.animate([
        { transform: 'rotate(0deg)' },
        { transform: 'rotate(' + lean(18) + 'deg)', offset: 0.32 },
        { transform: 'rotate(' + lean(-6) + 'deg)', offset: 0.66 },
        { transform: 'rotate(0deg)' }
      ], { duration: 240, easing: 'cubic-bezier(.3,0,.4,1)', fill: 'forwards' });
      this.slashArc(target);
      this.flinch(target, dir);
      await swing.finished;
      this.hitStop(70);
      this.shake(70);
      await sleep(70);
    });

    const home = impact.then(async () => {
      const back = rig.root.animate([
        { transform: base + ' translate(' + dx + 'px, ' + dy + 'px)' },
        { transform: base + ' translate(' + (dx * 0.48) + 'px, ' + (dy - lift * 0.8) + 'px)', offset: 0.5 },
        { transform: base + ' translate(0px, 0px)' }
      ], { duration: 210, easing: 'cubic-bezier(.4,.1,.6,1)', fill: 'forwards' });
      rig.shadow.animate([
        { transform: 'translate(-50%,-50%) translateX(' + dx + 'px) scale(1)', opacity: 0.34 },
        { transform: 'translate(-50%,-50%) translateX(' + (dx * 0.48) + 'px) scale(0.6)', opacity: 0.14, offset: 0.5 },
        { transform: 'translate(-50%,-50%) translateX(0px) scale(1)', opacity: 0.34 }
      ], { duration: 210, easing: 'cubic-bezier(.4,.1,.6,1)', fill: 'forwards' });
      await back.finished;
      rig.root.remove();
      rig.shadow.remove();
      rig.trail.remove();
      if (homeFighter) homeFighter.classList.remove('is-airborne');
      if (homeNode) homeNode.classList.remove('is-airborne');
    });
    return { impact, home };
  }

  /* The receiving end. The target is shoved away from the blow and rocks back,
     then settles. Driven by an animation rather than a timer so it resets on
     its own finish and cannot leave a moved node behind. A slash with no
     reaction on the other body reads as a sprite pasted over a sprite,
     however good the attacker's rig is. */
  flinch(unit, dir) {
    const node = this.nodeByUid && this.nodeByUid.get(unit.uid);
    const fighter = node && node.querySelector('.fighter');
    if (!fighter || prefersReducedMotion()) return;
    const away = 8 * (dir || 1);
    const anim = fighter.animate([
      { transform: 'translateX(0) rotate(0deg)' },
      { transform: 'translateX(' + away + 'px) rotate(' + (-1.6 * (dir || 1)) + 'deg)', offset: 0.22 },
      { transform: 'translateX(' + (-away * 0.35) + 'px) rotate(' + (0.8 * (dir || 1)) + 'deg)', offset: 0.58 },
      { transform: 'translateX(0) rotate(0deg)' }
    ], { duration: 300, easing: 'cubic-bezier(.2,.7,.3,1)' });
    if (anim && anim.finished) anim.finished.then(() => { fighter.style.transform = ''; }).catch(() => {});
  }

  /* Sun-Burst Cleave: lock-on reticles, a gem raised over the hand, then one
     bolt per target out of the gem with staggered impacts. */
  cleaveSequence(actor, targets) {
    const layer = this.fxLayer();
    const hand = this.centreOf(actor, 0.34);
    if (prefersReducedMotion() || !layer || !hand) {
      this.wave(actor);
      return { ready: Promise.resolve(), step: () => Promise.resolve(), done: Promise.resolve() };
    }
    const gemY = hand.y - 28;
    const live = targets.filter((t) => t && t.alive);
    live.forEach((t) => {
      const at = this.centreOf(t, 0.46);
      if (!at) return;
      const r = h('div', { class: 'fxreticle', style: { left: at.x + 'px', top: at.y + 'px' } });
      layer.append(r);
      setTimeout(() => r.remove(), 900);
    });
    const node = this.nodeByUid.get(actor.uid);
    const fighter = node && node.querySelector('.fighter');
    if (fighter) {
      fighter.animate([
        { transform: 'translateY(0)' }, { transform: 'translateY(-13px)', offset: 0.5 }, { transform: 'translateY(0)' }
      ], { duration: 260, easing: 'ease-out' });
    }
    const gem = h('div', { class: 'fxgem', style: { left: hand.x + 'px', top: gemY + 'px' } });
    layer.append(gem);
    setTimeout(() => gem.remove(), 1800);

    const ready = sleep(300);
    const step = async (target) => {
      const at = this.centreOf(target, 0.46);
      if (at) {
        const dx = at.x - hand.x;
        const dy = at.y - gemY;
        const len = Math.hypot(dx, dy);
        const bolt = h('div', {
          class: 'fxbolt',
          style: {
            left: hand.x + 'px', top: gemY + 'px', width: len + 'px',
            transform: 'rotate(' + (Math.atan2(dy, dx) * 180 / Math.PI) + 'deg)'
          }
        });
        const hit = h('div', { class: 'fxreticle fxreticle--hit', style: { left: at.x + 'px', top: at.y + 'px' } });
        layer.append(bolt, hit);
        setTimeout(() => { bolt.remove(); hit.remove(); }, 420);
        this.hitFlash(target);
      }
      await sleep(90);   // his stagger
    };
    const done = sleep(200);
    return { ready, step, done };
  }

  /* Judgment of Ra: charge with the sword up and an emitter ring overhead,
     then the column with scrolling glyph bands, then the impact. */
  ultimateSequence(actor, target) {
    const layer = this.fxLayer();
    const at = this.centreOf(target, 0.86);
    if (prefersReducedMotion() || !layer || !at) {
      this.skyBeam(target);
      return { charged: Promise.resolve(), impact: Promise.resolve(), done: Promise.resolve() };
    }
    /* the emitter is 96px wide and 34px tall: clamp it so a target in the top
       row or near a side edge still gets a whole ring inside the arena */
    const fr = (this.floatersEl && this.floatersEl.getBoundingClientRect()) || { width: 390, height: 520 };
    const ex = clamp(at.x, 52, Math.max(52, fr.width - 52));
    const top = clamp(at.y - 262, 26, Math.max(26, at.y - 130));
    const dim = h('div', { class: 'fxdim' });
    const flare = h('div', { class: 'fxflare', style: { left: (this.centreOf(actor, 0.4) || at).x + 'px', top: (this.centreOf(actor, 0.4) || at).y + 'px' } });
    const emitter = h('div', { class: 'fxemitter', style: { left: ex + 'px', top: top + 'px' } });
    const node = this.nodeByUid.get(actor.uid);
    const fighter = node && node.querySelector('.fighter');
    const raise = fighter ? fighter.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-9deg) translateY(-6px)' }],
      { duration: 220, easing: 'ease-out', fill: 'forwards' }
    ) : null;
    layer.append(dim, flare, emitter);
    const charged = sleep(250);

    const col = h('div', {
      class: 'fxcolumn',
      style: { left: ex + 'px', top: top + 'px', height: Math.max(80, at.y - top) + 'px' }
    });
    col.append(h('div', { class: 'fxglyphbands' }));
    const glyphs = h('div', { class: 'fxglyphring', style: { left: at.x + 'px', top: at.y + 'px' } });
    const crack = h('div', { class: 'fxcrack', style: { left: at.x + 'px', top: at.y + 'px' } });
    setTimeout(() => { layer.append(col, glyphs); }, 240);
    setTimeout(() => { dim.remove(); flare.remove(); }, 520);
    const impact = sleep(240).then(async () => {
      if (!target.alive) { col.remove(); glyphs.remove(); emitter.remove(); if (raise) raise.cancel(); return; }
      layer.append(crack);
      this.shake(120);
      this.floater(target, 'STUN', 'stun', 0.16);
      setTimeout(() => { col.remove(); glyphs.remove(); emitter.remove(); }, 620);
      setTimeout(() => { crack.remove(); if (raise) raise.cancel(); }, 700);
      await sleep(120);
    });
    return { charged, impact, done: impact.then(() => sleep(200)) };
  }

  /* 80ms of nothing moving, then the world continues: reads as a hit, not a stutter. */
  hitStop(ms) {
    if (!this.sceneEl) return;
    this.sceneEl.classList.add('is-hitstop');
    setTimeout(() => this.sceneEl && this.sceneEl.classList.remove('is-hitstop'), ms);
  }

  shake(ms) {
    if (!this.sceneEl || prefersReducedMotion()) return;
    this.sceneEl.classList.remove('is-shake');
    void this.sceneEl.offsetWidth;
    this.sceneEl.classList.add('is-shake');
    setTimeout(() => this.sceneEl && this.sceneEl.classList.remove('is-shake'), ms);
  }

  /* Frame budget: longest frame between two marks, for the build report. */
  /* Longest single frame while a skill plays: the rAF loop samples every frame
     and keeps the worst one for the window that is open. */
  frameMark(label) {
    if (!this.frameStats) { this.frameStats = {}; window.__epicFrames = this.frameStats; }
    if (label) {
      if (this._win) { this.frameStats[this._win.label || label] = this._win.max; this._win = null; }
      return;
    }
    this._win = { label: null, max: 0, at: performance.now() };
    if (!this._raf) {
      let last = performance.now();
      const tick = () => {
        const t = performance.now();
        const dt = t - last; last = t;
        if (this._win) {
          this._win.max = Math.max(this._win.max, Math.round(dt * 10) / 10);
          this._win.label = this._win.label || (this.active && this.active.side === 'ally' ? 'skill' : null);
        }
        this._raf = requestAnimationFrame(tick);
      };
      this._raf = requestAnimationFrame(tick);
    }
  }

  /* Judgment of Ra: the beam arrives from above the field, not from the hero. */
  skyBeam(target) {
    if (prefersReducedMotion()) return;
    const at = this.anchor(target, 0.30);
    if (!at || !this.floatersEl) return;
    const fr = this.floatersEl.getBoundingClientRect();
    const col = h('div', {
      class: 'vfx-skybeam',
      style: { left: at.x + 'px', top: '0px', height: Math.max(60, at.y) + 'px' }
    });
    const impact = h('div', { class: 'vfx-skybeam__impact', style: { left: at.x + 'px', top: at.y + 'px' } });
    const flash = h('div', { class: 'vfx-flash vfx-flash--solar' });
    this.floatersEl.append(col, impact, flash);
    setTimeout(() => { col.remove(); impact.remove(); }, 760);
    setTimeout(() => flash.remove(), 620);
    void fr;
  }

  charge(actor) {
    const at = this.anchor(actor, 0.40);
    const node = h('div', { class: 'vfx-charge', style: { left: at.x + 'px', top: at.y + 'px' } });
    this.floatersEl.append(node);
    setTimeout(() => node.remove(), 420);
  }

  wave(actor) {
    if (prefersReducedMotion()) return;
    const fr = this.floatersEl.getBoundingClientRect();
    const at = { x: fr.width * 0.62, y: fr.height * 0.46 };
    this.plate('assets/vfx/slash-arc.webp', at, 'vfx-plate--wave', Math.round(fr.width * 0.92), Math.round(fr.height * 0.15), 700);
    const flash = h('div', { class: 'vfx-flash' });
    this.floatersEl.append(flash);
    setTimeout(() => flash.remove(), 560);
  }

  burst(target) {
    if (prefersReducedMotion()) return;
    const t = this.anchor(target);
    if (!t) return;
    const node = h('div', { class: 'vfx-burst', style: { left: t.x + 'px', top: t.y + 'px' } });
    this.floatersEl.append(node);
    setTimeout(() => node.remove(), 460);
  }

  hitFlash(unit) {
    const node = this.nodeByUid && this.nodeByUid.get(unit.uid);
    if (!node) return;
    node.classList.add('is-hit');
    setTimeout(() => node.classList.remove('is-hit'), 320);
  }

  pushLog(html) {
    this.log.push(html);
    if (this.log.length > 40) this.log.shift();
    if (this.logEl) this.logEl.innerHTML = html;
  }

  later(fn, ms) {
    const id = setTimeout(() => { this.timers = this.timers.filter((t) => t !== id); fn(); }, ms);
    this.timers.push(id);
    return id;
  }

  destroy() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
    this.closeSheet();
    if (this.resultOverlay) { this.resultOverlay.remove(); this.resultOverlay = null; }
  }
}
