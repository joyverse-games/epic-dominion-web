/* Epic Dominion - boot, routing, campaign hub. */

import { loadData, Data } from './data.js';
import { State } from './state.js';
import { renderPrologue } from './prologue.js';
import { Battle } from './battle.js';
import { renderCollection, openTeam } from './roster.js';
import { renderStory } from './story.js';
import { loadStrings } from './i18n.js';
import { h, clear, $, $$, fmt, paintIcons, toast, haptic, svgIcon, sleep } from './ui.js';

const BUILD = document.documentElement.dataset.build || '0.0.0';
const screens = {};
let current = 'home';
let battle = null;

/* ---------------- boot ---------------- */
async function boot() {
  try {
    await Promise.all([loadData(), loadStrings('en')]);
  } catch (err) {
    fatal(err);
    return;
  }
  State.load();
  if (!State.save.squad.length) { State.defaultSquad(); State.persist(); }
  paintIcons();
  wireNav();
  paintTopbar();
  paintHome();
  applyShell();

  const params = new URLSearchParams(location.search);
  const scene = params.get('scene') || 'home';
  if (scene === 'prologue') showPrologue(Number(params.get('panel') || 0) || 0);
  else if (scene === 'battle') startBattle(params.get('battle') || 'b1-first-contact');
  else if (scene === 'team') { show('home'); openTeam(params.get('hero') || undefined); }
  else if (scene === 'collection') showCollection();
  else show('home');

  registerSW();
}

function fatal(err) {
  const stage = $('#stage');
  clear(stage);
  stage.append(h('div', { class: 'card', style: { padding: '18px', margin: '20px auto', maxWidth: '420px' } }, [
    h('h2', { class: 'display', style: { fontSize: '15px', margin: '0 0 8px' }, text: 'Could not start' }),
    h('p', { class: 'small muted', style: { margin: '0 0 12px' }, text: 'The game data did not load. If you opened this file directly, serve the folder over http instead.' }),
    h('p', { class: 'tiny', style: { color: 'var(--danger)', fontFamily: 'var(--mono)' }, text: String(err && err.message || err) }),
    h('button', { class: 'btn btn--gold btn--block', type: 'button', style: { marginTop: '14px' }, onclick: () => location.reload() }, 'Retry')
  ]));
  console.error(err);
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:') return;                        // local http dev keeps no cache
  if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return;
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
    console.warn('service worker not registered', err);
  });
}

/* ---------------- chrome ---------------- */
function paintTopbar() {
  const p = State.save.player;
  $('#player-name').textContent = p.name || 'Commander';
  $('#player-level').textContent = 'LV ' + p.level;
  $('#cur-gold').textContent = fmt(p.gold);
  $('#cur-shards').textContent = fmt(p.shards);
}

function wireNav() {
  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const nav = tab.dataset.nav;
      haptic(8);
      if (nav === 'settings') { openSettings(); return; }
      if (nav === 'team') { openTeam(undefined, { onClose: () => { paintTopbar(); paintHome(); } }); return; }
      if (nav === 'collection') { showCollection(); return; }
      show('home');
    });
  });
}

/* Story mode hides the shell entirely; before Chapter III the shell is locked
   down to the campaign screen, and completing Chapter III reveals it for good. */
function applyShell() {
  const storyScreens = current === 'prologue' || current === 'story';
  const mode = storyScreens ? 'story' : (State.chromeUnlocked() ? 'full' : 'locked');
  document.body.dataset.shell = mode;
  const tabs = $$('.tab');
  tabs.forEach((t) => { t.hidden = mode !== 'full'; });
}

function show(name) {
  current = name;
  $$('.screen').forEach((el) => { el.hidden = el.dataset.screen !== name; });
  $$('.tab').forEach((tab) => tab.classList.toggle('is-active', tab.dataset.nav === name));
  if (name !== 'battle' && battle) { battle.destroy(); battle = null; }
  if (name === 'home') paintHome();
  applyShell();
  paintTopbar();
  const stage = $('#stage');
  if (stage) stage.scrollTop = 0;
}

/* ---------------- campaign hub ---------------- */
function paintHome() {
  const root = $('#screen-home');
  if (!root || current !== 'home') return;
  clear(root);

  const prog = State.progress();
  const story2 = Data.storyById.get('ch2');
  const story3 = Data.storyById.get('ch3');
  const ch1 = Data.chapterById.get('ch1') || Data.chapters[0];
  const chapter = prog.chapter === 1 ? { index: ch1.index, title: ch1.title, summary: ch1.summary }
    : prog.chapter === 2 ? { index: story2.index, title: story2.title, summary: 'The tunnel is not empty. A second cartouche is answering the first.' }
    : { index: story3.index, title: story3.title, summary: 'A door sealed from the inside, and someone sitting against it.' };
  const seenPrologue = Boolean(State.save.prologueSeen);
  const node2Done = State.save.nodes['n2-first-contact'] === 'done';

  const art = h('div', { class: 'hero-card__art' }, [
    h('img', { src: 'assets/prologue/panel-4.jpg', alt: '', decoding: 'async' })
  ]);

  const ctaLabel = prog.chapter === 1 ? (node2Done ? 'Replay Chapter I' : 'Start Chapter I')
    : prog.chapter === 2 ? 'Continue Chapter II' : (prog.hq ? 'Replay the prologue' : 'Continue Chapter III');
  const cta = h('button', {
    class: 'btn ' + (prog.hq ? 'btn--ghost' : 'btn--gold') + ' btn--block btn--cta', type: 'button',
    onclick: () => {
      haptic(12);
      if (prog.hq || prog.chapter === 1) showPrologue(0);
      else if (prog.chapter === 2) showStory('ch2');
      else showStory('ch3');
    }
  }, ctaLabel);

  const card = h('div', { class: 'hero-card' }, [
    art,
    h('div', { class: 'hero-card__body' }, [
      h('p', { class: 'kicker', text: 'Chapter ' + chapter.index }),
      h('h1', { class: 'hero-card__title', text: chapter.title }),
      h('p', { class: 'hero-card__summary', text: chapter.summary }),
      h('p', { class: 'hero-card__step', text: prog.chapter === 1
        ? (node2Done ? 'Chapter I complete - replay it any time.' : (seenPrologue ? 'Next: First Contact. One hero against three.' : 'Starts with the four-panel prologue, then straight into First Contact.'))
        : (prog.hq ? 'Onboarding complete. The Operations Room is open.' : 'The onboarding arc: three chapters, then command.') }),
      cta
    ])
  ]);

  // mission nodes
  const nodeList = h('div', { class: 'node-list' });
  const nodes = [
    { id: 'n1-prologue', name: 'Prologue', sub: seenPrologue ? 'Viewed' : 'The Karnak Fracture', state: seenPrologue ? 'done' : 'open', action: () => showPrologue(0) },
    { id: 'n2-first-contact', name: 'First Contact', sub: node2Done ? 'Cleared' : (seenPrologue ? 'Battle - three warped entities' : 'Finish the prologue first'), state: node2Done ? 'done' : (seenPrologue ? 'open' : 'locked'), action: () => { if (!seenPrologue) { toast('The prologue comes first'); return; } startBattle('b1-first-contact'); } },
    { id: 'n3-ch2', name: 'Chapter II', sub: prog.chapter > 2 ? 'Viewed' : (prog.chapter === 2 ? 'Story - ' + story2.title : 'Locked'), state: prog.chapter > 2 ? 'done' : (prog.chapter === 2 ? 'open' : 'locked'), action: () => { if (prog.chapter < 2) { toast('Finish Chapter I first'); return; } showStory('ch2'); } },
    { id: 'n4-ch3', name: 'Chapter III', sub: prog.hq ? 'Viewed' : (prog.chapter === 3 ? 'Story - ' + story3.title : 'Locked'), state: prog.hq ? 'done' : (prog.chapter === 3 ? 'open' : 'locked'), action: () => { if (prog.chapter < 3) { toast('Chapter II comes first'); return; } showStory('ch3'); } }
  ];
  for (const node of nodes) {
    const mark = node.state === 'done' ? '✓' : (node.state === 'locked' ? '·' : '▶');
    nodeList.append(h('button', {
      class: 'node' + (node.state === 'locked' ? ' node--locked' : '') + (node.state === 'done' ? ' node--done' : ''),
      type: 'button',
      onclick: node.action
    }, [
      h('span', { class: 'node__mark', text: mark }),
      h('span', {}, [
        h('span', { class: 'node__name', text: node.name }),
        h('span', { class: 'node__sub', style: { display: 'block' }, text: node.sub })
      ]),
      h('span', { style: { width: '14px', height: '14px', color: 'var(--muted-2)' } }, svgIcon('chev'))
    ]));
  }

  // squad
  const squad = State.squad();
  const strip = h('div', { class: 'squad-strip' });
  for (let i = 0; i < 3; i++) {
    const id = squad[i];
    if (id) {
      const hero = Data.heroById.get(id);
      strip.append(h('button', {
        class: 'squad-slot', type: 'button', 'aria-label': hero.name,
        onclick: () => openTeam(id, { onClose: () => { paintTopbar(); paintHome(); } })
      }, [h('img', { src: hero.portrait, alt: '' }), h('span', { class: 'squad-slot__name', text: hero.name })]));
    } else {
      strip.append(h('button', {
        class: 'squad-slot squad-slot--empty', type: 'button', 'aria-label': 'Empty squad slot',
        onclick: () => openTeam(undefined, { onClose: () => { paintTopbar(); paintHome(); } })
      }));
    }
  }

  const missionNodes = h('div', { class: 'node-list' });
  const storyNodes = h('div', { class: 'node-list' });
  [...nodeList.children].forEach((el) => {
    const name = el.querySelector('.node__name');
    const isStory = name && /prologue|chapter/i.test(name.textContent);
    (isStory ? storyNodes : missionNodes).append(el);
  });

  /* Before the Operations Room opens, the opening screen is the card and
     nothing else: the page ends at the primary button, with no list under it
     and nothing below to scroll to. The lists belong inside the arc, so they
     appear with the unlocked shell. */
  if (!prog.hq) {
    root.classList.add('screen--home-bleed');
    /* Opening screen: the chapter art fills the screen edge to edge and the
       text sits over its lower part on the same scrim the story panels use.
       The page still ends at the button - there is nothing below it. */
    root.append(h('div', { class: 'bleed' }, [
      /* Same stage the story panels use: sharp art across the top, the same image
         mirrored and blurred underneath so the hand-over has no edge, then the
         panel scrim. The art is anchored to the figure, not centred, so his head
         survives the narrow crop at 390. */
      h('div', { class: 'pl-stage', 'aria-hidden': 'true' }, [
        h('div', { class: 'pl-bleed' }, [
          h('img', { src: 'assets/prologue/panel-4.jpg', alt: '', style: { objectPosition: '22% 0%' } })
        ]),
        h('div', { class: 'pl-art' }, [
          h('img', { src: 'assets/prologue/panel-4.jpg', alt: '', decoding: 'async', style: { objectPosition: '22% 0%' } }),
          h('div', { class: 'pl-art__fade' })
        ]),
        h('div', { class: 'pl-scrim' })
      ]),
      h('div', { class: 'bleed__body pl-body' }, [
        h('p', { class: 'kicker pl-kicker', text: 'Chapter ' + chapter.index }),
        h('h1', { class: 'pl-title', text: chapter.title }),
        h('p', { class: 'bleed__summary', text: chapter.summary }),
        h('p', { class: 'bleed__step', text: prog.chapter === 1
          ? (seenPrologue ? 'Next: First Contact. One hero against three.' : 'Starts with the four-panel prologue, then straight into First Contact.')
          : 'The onboarding arc: three chapters, then command.' }),
        cta
      ])
    ]));
    paintIcons(root);
    return;
  }

  root.append(card);

  root.classList.remove('screen--home-bleed');
  root.append(
    h('div', { class: 'section-title' }, [h('h2', { text: 'Missions' }), h('span', { class: 'tiny muted', text: node2Done ? '1 of 1 cleared' : '0 of 1 cleared' })]),
    missionNodes,
    h('div', { class: 'section-title' }, [h('h2', { text: 'Story' }), h('span', { class: 'tiny muted', text: 'Chapters I - III' })]),
    storyNodes,
    prog.hq ? h('div', { class: 'section-title' }, [
      h('h2', { text: 'Operations Room' }),
      h('span', { class: 'tiny muted', text: 'Unlocked' })
    ]) : null,
    prog.hq ? h('div', { class: 'hq-grid' }, [
      h('button', { class: 'hq-tile', type: 'button', onclick: () => { haptic(8); show('home'); } }, [h('b', { text: 'Campaign' }), h('span', { text: 'Missions and chapters' })]),
      h('button', { class: 'hq-tile', type: 'button', onclick: () => openTeam(undefined, { onClose: () => { paintTopbar(); paintHome(); } }) }, [h('b', { text: 'Team' }), h('span', { text: 'Squad, gear, skills' })]),
      h('button', { class: 'hq-tile', type: 'button', onclick: () => showCollection() }, [h('b', { text: 'Collection' }), h('span', { text: 'Every hero found' })]),
      h('button', { class: 'hq-tile', type: 'button', onclick: () => openSettings() }, [h('b', { text: 'Options' }), h('span', { text: 'Sound, save, build' })])
    ]) : null,
    prog.hq ? h('div', { class: 'section-title' }, [
      h('h2', { text: 'Your squad' }),
      h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => openTeam(undefined, { onClose: () => { paintTopbar(); paintHome(); } }) }, 'Manage')
    ]) : null,
    prog.hq ? strip : null,
    h('p', {
      class: 'tiny', style: { color: 'var(--muted-2)', marginTop: '20px', lineHeight: '1.6' },
      text: 'Epic Dominion ' + BUILD + ' - all characters, abilities and art direction are original to Joyverse Games.'
    })
  );
  paintIcons(root);
}

function showCollection() {
  show('collection');
  renderCollection($('#screen-collection'), {
    onOpenHero: (id) => openTeam(id, { onClose: () => { paintTopbar(); paintHome(); } })
  });
}

/* ---------------- story chapters ---------------- */
function showStory(chapterId, { from = 'home' } = {}) {
  const chapter = Data.storyById.get(chapterId);
  if (!chapter) { show('home'); return; }
  show('story');
  renderStory($('#screen-story'), {
    chapter,
    onSkip: () => finishStory(chapter),
    onDone: () => finishStory(chapter)
  });
}

function finishStory(chapter) {
  const n = chapter.id === 'ch2' ? 2 : chapter.id === 'ch3' ? 3 : 1;
  if (chapter.unlocks && !State.isUnlocked(chapter.unlocks)) State.unlock(chapter.unlocks);
  const before = State.chromeUnlocked();
  const p = State.completeChapter(n);
  if (p.hq && !before) { unlockOperationsRoom(); return; }
  haptic(14);
  show('home');
}

function unlockOperationsRoom() {
  const root = document.getElementById('overlay-root');
  const overlay = h('div', { class: 'overlay overlay--center' });
  const panel = h('div', { class: 'card unlock-card' }, [
    h('p', { class: 'unlock-card__kicker', text: 'Karnak, above the fracture' }),
    h('h2', { class: 'unlock-card__title', text: 'Operations Room' }),
    h('p', { class: 'unlock-card__body', text: 'The trio holds the door. Command opens the Operations Room: campaign, team, collection and options are yours from here.' }),
    h('button', {
      class: 'btn btn--gold btn--block', type: 'button',
      onclick: () => { overlay.remove(); haptic(20); show('home'); }
    }, 'Enter the Operations Room')
  ]);
  overlay.append(panel);
  root.append(overlay);
}

/* ---------------- prologue + battle ---------------- */
function showPrologue(startAt = 0) {
  show('prologue');
  renderPrologue($('#screen-prologue'), {
    startAt,
    onDone: () => {
      haptic(16);
      startBattle('b1-first-contact');
    }
  });
}

function startBattle(battleId) {
  show('battle');
  const root = $('#screen-battle');
  clear(root);
  battle = new Battle(root, {
    battleId,
    onExit: () => { show('home'); },
    onRetry: () => { startBattle(battleId); },
    onWin: () => {
      paintTopbar();
      State.completeChapter(1);
      toast('First Contact cleared');
      showStory('ch2');
    }
  });
}

/* ---------------- settings ---------------- */
function openSettings() {
  const sheetRoot = document.getElementById('sheet-root');
  const p = State.save.player;
  const sheet = h('div', { class: 'sheet' }, [
    h('div', { class: 'sheet__grab' }),
    h('h3', { class: 'sheet__title', text: 'Options' }),
    h('div', { class: 'sheet-item', style: { gridTemplateColumns: '1fr auto' } }, [
      h('span', {}, [h('span', { class: 'sheet-item__n', text: p.name }), h('span', { class: 'sheet-item__d', text: 'Commander level ' + p.level + ' - ' + State.save.stats.wins + ' battles won' })]),
      h('span', { class: 'cost', text: 'LV ' + p.level })
    ]),
    h('button', { class: 'sheet-item', type: 'button', onclick: () => { sheetRoot.hidden = true; showPrologue(0); } }, [
      h('span', { class: 'gearslot__ico' }, svgIcon('sigil')),
      h('span', {}, [h('span', { class: 'sheet-item__n', text: 'Replay prologue' }), h('span', { class: 'sheet-item__d', text: 'Chapter I: The Karnak Fracture' })]),
      h('span', { class: 'cost', text: '4 PANELS' })
    ]),
    h('button', {
      class: 'sheet-item', type: 'button',
      onclick: () => {
        if (!window.confirm('Reset local progress? Gold, levels and unlocks go back to the start.')) return;
        State.reset();
        sheetRoot.hidden = true; sheetRoot.innerHTML = '';
        paintTopbar(); paintHome(); toast('Progress reset');
      }
    }, [
      h('span', { class: 'gearslot__ico', style: { color: 'var(--danger)' } }, svgIcon('close')),
      h('span', {}, [h('span', { class: 'sheet-item__n', text: 'Reset progress' }), h('span', { class: 'sheet-item__d', text: 'Clears the local save on this device' })]),
      h('span', { class: 'cost', text: 'RESET' })
    ]),
    h('p', { class: 'tiny muted', style: { margin: '12px 0 0', lineHeight: '1.6' },
      text: 'Build ' + BUILD + '. Runs offline once loaded. Same build ships to Android and iOS through Capacitor.' })
  ]);
  sheetRoot.innerHTML = '';
  sheetRoot.append(sheet);
  sheetRoot.hidden = false;
  sheetRoot.onclick = (e) => { if (e.target === sheetRoot) { sheetRoot.hidden = true; sheetRoot.innerHTML = ''; } };
}

window.addEventListener('DOMContentLoaded', boot);
