/* Team Management modal + Hero Collection screen. */

import { Data, originOf, gearOf, skillOf, affinityOf } from './data.js';
import { State } from './state.js';
import { h, clear, fmt, toast, haptic, svgIcon, ICON, $ } from './ui.js';

const RARITY_STARS = { common: 2, rare: 3, epic: 4, legendary: 5 };

function stars(rarity) {
  const n = RARITY_STARS[rarity] || 3;
  return h('span', { class: 'hcard__rarity' }, Array.from({ length: 5 }, (_, i) =>
    h('span', { class: 'star' + (i < n ? '' : ' star--off') })));
}

function originBadge(hero) {
  const origin = originOf(hero.origin);
  return h('span', { class: 'badge badge--origin', style: { color: origin.color, borderColor: origin.color } }, [
    h('span', { class: 'origin-dot', style: { background: origin.color } }),
    origin.name
  ]);
}

export function heroCard(hero, { onOpen } = {}) {
  const unlocked = State.isUnlocked(hero.id);
  const shards = State.shardsFor(hero.id);
  const need = hero.shardsToUnlock || 40;
  const origin = originOf(hero.origin);

  const card = h('button', {
    class: 'hcard' + (unlocked ? '' : ' is-locked'),
    type: 'button',
    'aria-label': hero.name + (unlocked ? '' : ' (locked)'),
    onclick: () => onOpen && onOpen(hero.id)
  }, [
    h('div', { class: 'hcard__art' }, [
      h('img', { src: hero.portraitSm || hero.portrait, alt: '', loading: 'lazy', decoding: 'async' }),
      h('div', { class: 'hcard__fade' }),
      unlocked ? null : h('span', { class: 'lockbadge' }, svgIcon('lock')),
      h('span', {
        class: 'origin-dot',
        style: { position: 'absolute', top: '8px', left: '8px', width: '8px', height: '8px', background: origin.color, boxShadow: '0 0 8px ' + origin.color }
      }),
      h('span', {
        class: 'aff aff--' + (hero.affinity || 'neutral') + ' aff--corner',
        title: affinityOf(hero.affinity).name + ' affinity',
        text: affinityOf(hero.affinity).glyph
      })
    ]),
    h('div', { class: 'hcard__body' }, [
      h('div', { class: 'hcard__name', text: hero.callsign || hero.name }),
      h('div', { class: 'hcard__title', text: hero.title }),
      h('div', { class: 'hcard__foot' }, [
        stars(hero.rarity),
        h('span', { class: 'hcard__shards', text: unlocked ? 'READY' : shards + '/' + need })
      ])
    ])
  ]);
  return card;
}

/* ---------------- collection screen ---------------- */
export function renderCollection(root, { onOpenHero } = {}) {
  let filter = 'all';
  root.innerHTML = '';

  const total = Data.heroes.length;
  const owned = Data.heroes.filter((x) => State.isUnlocked(x.id)).length;

  const head = h('div', { class: 'section-title', style: { marginTop: '2px' } }, [
    h('h2', { text: 'Hero collection' }),
    h('span', { class: 'small muted', text: owned + ' / ' + total })
  ]);

  const filters = h('div', { class: 'filters', role: 'tablist' });
  const grid = h('div', { class: 'grid-heroes' });

  function buildFilters() {
    clear(filters);
    const all = h('button', {
      class: 'filter' + (filter === 'all' ? ' is-on' : ''), type: 'button',
      onclick: () => { filter = 'all'; buildFilters(); paint(); }
    }, 'All');
    filters.append(all);
    for (const origin of Data.origins) {
      filters.append(h('button', {
        class: 'filter' + (filter === origin.id ? ' is-on' : ''),
        type: 'button',
        style: filter === origin.id ? {} : { color: origin.color },
        onclick: () => { filter = origin.id; buildFilters(); paint(); }
      }, [
        h('span', { class: 'filter__dot', style: { background: origin.color } }),
        origin.name
      ]));
    }
  }

  function paint() {
    clear(grid);
    const list = Data.heroes.filter((hero) => filter === 'all' || hero.origin === filter);
    // unlocked first, then by rarity weight
    const weight = { legendary: 0, epic: 1, rare: 2, common: 3 };
    list.slice()
      .sort((a, b) => (State.isUnlocked(b.id) - State.isUnlocked(a.id)) || (weight[a.rarity] - weight[b.rarity]))
      .forEach((hero) => grid.append(heroCard(hero, { onOpen: onOpenHero })));
    if (!list.length) grid.append(h('p', { class: 'muted small', text: 'No heroes in this origin yet.' }));
  }

  const note = h('p', {
    class: 'tiny muted', style: { marginTop: '14px', lineHeight: '1.5' },
    text: 'Locked heroes show as monochrome plates. Collect Aether Shards in battles and chapter rewards to wake them.'
  });

  root.append(head, filters, grid, note);
  buildFilters();
  paint();
}

/* ---------------- team management modal ---------------- */
export function openTeam(initialId, { onClose } = {}) {
  const root = document.getElementById('overlay-root');
  let selected = initialId || State.squad()[0] || Data.heroes[0].id;
  let tab = 'stats';

  const overlay = h('div', { class: 'overlay' });
  const shell = h('div', { class: 'team' });
  const head = h('div', { class: 'team__head' });
  const body = h('div', { class: 'team__body' });
  shell.append(head, body);
  overlay.append(shell);
  root.innerHTML = '';
  root.append(overlay);

  function close() {
    overlay.remove();
    root.innerHTML = '';
    onClose && onClose();
  }

  function paintHead() {
    clear(head);
    const squad = State.squad();
    head.append(h('h2', { class: 'team__title', text: 'Team management' }));
    const chips = h('div', { class: 'team__squad' });
    for (let i = 0; i < 3; i++) {
      const id = squad[i];
      if (id) {
        const hero = Data.heroById.get(id);
        chips.append(h('button', {
          class: 'sq-chip', type: 'button', title: hero.name + ' - tap to remove',
          onclick: () => { State.toggleSquad(id); haptic(8); paintAll(); }
        }, h('img', { src: hero.portraitSm || hero.portrait, alt: hero.name })));
      } else {
        chips.append(h('span', { class: 'sq-chip sq-chip--empty', text: '+' }));
      }
    }
    head.append(chips);
    head.append(h('button', {
      class: 'btn btn--ghost btn--sm', type: 'button', 'aria-label': 'Close', onclick: close
    }, [h('span', { style: { width: '14px', height: '14px', display: 'block' } }, svgIcon('close'))]));
  }

  function paintBody() {
    clear(body);
    const hero = Data.heroById.get(selected);
    const unlocked = State.isUnlocked(hero.id);
    const stats = State.statsOf(hero.id);
    const origin = originOf(hero.origin);
    const power = State.powerOf(hero.id);

    // --- showcase
    const showcase = h('div', { class: 'showcase' }, [
      h('div', { class: 'showcase__art' }, h('img', { src: hero.portrait, alt: hero.name })),
      h('div', { class: 'power' }, ['Power', h('b', { text: fmt(power) })]),
      h('div', { class: 'showcase__info' }, [
        h('div', { class: 'showcase__title', text: hero.title }),
        h('h3', { class: 'showcase__name', text: hero.name }),
        h('div', { class: 'showcase__badges' }, [
          h('span', { class: 'aff aff--' + (hero.affinity || 'neutral'), title: affinityOf(hero.affinity).desc },
            [h('b', { text: affinityOf(hero.affinity).glyph }), affinityOf(hero.affinity).name]),
          originBadge(hero),
          h('span', { class: 'badge badge--rarity', text: hero.rarity }),
          ...(hero.tags || []).map((t) => h('span', { class: 'tag tag--' + t, text: t }))
        ])
      ])
    ]);

    // --- roster
    const roster = h('div', { class: 'roster' });
    Data.heroes.forEach((candidate) => {
      const isSel = candidate.id === selected;
      const inSquad = State.inSquad(candidate.id);
      const locked = !State.isUnlocked(candidate.id);
      roster.append(h('button', {
        class: 'rtile' + (isSel ? ' is-selected' : '') + (locked ? ' is-locked' : ''),
        type: 'button',
        'aria-label': candidate.name,
        onclick: () => { selected = candidate.id; paintAll(); }
      }, [
        h('img', { src: candidate.portrait, alt: '', loading: 'lazy' }),
        inSquad ? h('span', { class: 'rtile__in', text: '✓' }) : null,
        h('span', { class: 'rtile__name', text: candidate.name })
      ]));
    });

    // --- detail panel
    const tabs = h('div', { class: 'tabs' });
    [['stats', 'Stats'], ['gear', 'Gear'], ['bio', 'Bio']].forEach(([key, label]) => {
      tabs.append(h('button', {
        class: 'tabbtn' + (tab === key ? ' is-on' : ''), type: 'button',
        onclick: () => { tab = key; paintBody(); }
      }, label));
    });

    const detailContent = h('div', { class: 'tabpanel' });
    if (tab === 'stats') {
      const maxes = { hp: 2000, atk: 170, def: 150, spd: 140 };
      [['HP', 'hp'], ['ATK', 'atk'], ['DEF', 'def'], ['SPD', 'spd']].forEach(([label, key]) => {
        detailContent.append(h('div', { class: 'statrow' }, [
          h('span', { class: 'statrow__k', text: label }),
          h('div', { class: 'statbar' }, h('div', { class: 'statbar__f', style: { width: Math.min(100, (stats[key] / maxes[key]) * 100) + '%' } })),
          h('span', { class: 'statrow__v', text: fmt(stats[key]) })
        ]));
      });
      detailContent.append(h('p', { class: 'tiny muted', style: { marginTop: '8px' },
        text: 'Level ' + State.heroState(hero.id).level + ' - stats include equipped Aether Shards.' }));
    } else if (tab === 'gear') {
      const grid = h('div', { class: 'gear-grid' });
      const st = State.heroState(hero.id);
      const icons = { edge: 'sword', plate: 'plate', core: 'core', sigil: 'sigil' };
      for (const slot of Data.gearSlots) {
        const item = gearOf(st.gear[slot.id]);
        grid.append(h('button', {
          class: 'gearslot' + (item ? '' : ' gearslot--empty'),
          type: 'button',
          onclick: () => openGearSheet(slot, () => paintBody())
        }, [
          h('span', { class: 'gearslot__ico' }, svgIcon(icons[slot.id] || 'core')),
          h('span', { style: { minWidth: 0 } }, [
            h('span', { class: 'gearslot__k', text: slot.name }),
            h('span', { class: 'gearslot__v', text: item ? item.name : 'Empty slot' })
          ])
        ]));
      }
      detailContent.append(grid);
      detailContent.append(h('p', { class: 'tiny muted', style: { marginTop: '10px' }, text: 'Tap a slot to fit an Aether Shard.' }));
    } else {
      detailContent.append(h('p', { class: 'bio-text', text: hero.bio }));
      detailContent.append(h('p', { class: 'quote', text: '"' + hero.quote + '"' }));
      detailContent.append(h('p', { class: 'tiny', style: { color: origin.color, marginTop: '10px' }, text: origin.name + ' - ' + origin.blurb }));
    }

    // --- four skill slots
    const skills = h('div', { class: 'skills' });
    (hero.skills || []).forEach((sid) => {
      const skill = skillOf(sid);
      if (!skill) return;
      skills.append(h('button', {
        class: 'skill', type: 'button', 'aria-label': skill.name,
        onclick: () => openSkillSheet(skill)
      }, [
        h('span', { class: 'skill__c', text: skill.cost }),
        skill.iconArt
          ? h('img', { class: 'skill__art', src: skill.iconArt, alt: '' })
          : h('span', { class: 'skill__ico' }, svgIcon(skill.icon || 'spark')),
        h('span', { class: 'skill__n', text: skill.name })
      ]));
    });

    const inSquad = State.inSquad(hero.id);
    const squadBtn = h('button', {
      class: 'btn ' + (inSquad ? 'btn--ghost' : 'btn--gold') + ' btn--block',
      type: 'button',
      style: { marginTop: '12px' },
      onclick: () => {
        const res = State.toggleSquad(hero.id);
        if (!res.ok) { toast('Squad is full - remove a hero first'); return; }
        haptic(10);
        paintAll();
      }
    }, inSquad ? 'Remove from squad' : (unlocked ? 'Add to squad' : 'Locked'));

    if (!unlocked) {
      squadBtn.disabled = true;
      squadBtn.textContent = 'Locked - ' + State.shardsFor(hero.id) + '/' + (hero.shardsToUnlock || 40) + ' shards';
    }

    const detail = h('div', { class: 'detail-col' }, [tabs, detailContent, skills, squadBtn]);

    body.append(
      h('div', { class: 'team__cols' }, [
        h('div', { class: 'col col--show', style: { order: 1 } }, showcase),
        h('div', { class: 'col col--detail', style: { order: 2 } }, detail),
        h('div', { class: 'col col--roster', style: { order: 3 } }, [
          h('p', { class: 'tiny muted', style: { margin: '0 0 8px', letterSpacing: '.14em', textTransform: 'uppercase' }, text: 'Roster' }),
          roster
        ])
      ])
    );
  }

  function paintAll() { paintHead(); paintBody(); }

  function openSkillSheet(skill) {
    const sheetRoot = document.getElementById('sheet-root');
    const sheet = h('div', { class: 'sheet' }, [
      h('div', { class: 'sheet__grab' }),
      h('h3', { class: 'sheet__title', text: skill.name }),
      h('p', { class: 'bio-text', text: skill.desc }),
      h('p', { class: 'tiny muted', style: { marginTop: '10px' }, text: (skill.cooldown ? skill.cooldown + ' turn cooldown' : 'No cooldown') + ' - targets ' + skill.target.replace(/-/g, ' ') })
    ]);
    sheetRoot.innerHTML = '';
    sheetRoot.append(sheet);
    sheetRoot.hidden = false;
    sheetRoot.onclick = (e) => { if (e.target === sheetRoot) { sheetRoot.hidden = true; sheetRoot.innerHTML = ''; } };
  }

  function openGearSheet(slot, after) {
    const sheetRoot = document.getElementById('sheet-root');
    const st = State.heroState(selected);
    const items = Data.gearItems.filter((item) => item.slot === slot.id);
    const list = h('div', {}, [
      h('div', { class: 'sheet__grab' }),
      h('h3', { class: 'sheet__title', text: slot.name + ' slot' }),
      h('p', { class: 'tiny muted', style: { margin: '0 0 10px' }, text: slot.blurb })
    ]);
    for (const item of items) {
      const equipped = st.gear[slot.id] === item.id;
      list.append(h('button', {
        class: 'sheet-item' + (equipped ? ' is-off' : ''),
        type: 'button',
        onclick: () => {
          State.equip(selected, slot.id, equipped ? null : item.id);
          sheetRoot.hidden = true; sheetRoot.innerHTML = '';
          haptic(8);
          after && after();
        }
      }, [
        h('span', { class: 'gearslot__ico' }, svgIcon('core')),
        h('span', {}, [
          h('span', { class: 'sheet-item__n', text: item.name }),
          h('span', { class: 'sheet-item__d', text: item.desc + ' ' + Object.entries(item.mods).map(([k, v]) => '+' + v + ' ' + k.toUpperCase()).join(', ') })
        ]),
        h('span', { class: 'cost', text: equipped ? 'REMOVE' : 'FIT' })
      ]));
    }
    sheetRoot.innerHTML = '';
    sheetRoot.append(list);
    sheetRoot.hidden = false;
    sheetRoot.onclick = (e) => { if (e.target === sheetRoot) { sheetRoot.hidden = true; sheetRoot.innerHTML = ''; } };
  }

  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  paintAll();
  return { close };
}
