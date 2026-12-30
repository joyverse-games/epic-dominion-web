import { t } from './i18n.js';
/* Chapter I prologue: four panels that fill the screen.
   The panel art bleeds edge to edge and dissolves into a scrim; the caption,
   SKIP, dots and NEXT sit over the lower third where a thumb reaches.
   Captions stay real text (not baked into the art) so they reflow at 390px. */

import { Data } from './data.js';
import { State } from './state.js';
import { h, haptic } from './ui.js';

export function renderPrologue(root, opts = {}) {
  const panels = Data.prologue.panels || [];
  const onDone = opts.onDone || (() => {});
  let index = Math.max(0, Math.min(panels.length - 1, opts.startAt || 0));

  root.innerHTML = '';

  // --- stage: bleeding art ------------------------------------------------
  const bleedImg = h('img', { alt: '', 'aria-hidden': 'true' });
  const bleed = h('div', { class: 'pl-bleed', 'aria-hidden': 'true' }, [bleedImg]);
  const img = h('img', { alt: '', decoding: 'async' });
  const art = h('div', { class: 'pl-art' }, [img, h('div', { class: 'pl-art__fade', 'aria-hidden': 'true' })]);
  const scrim = h('div', { class: 'pl-scrim', 'aria-hidden': 'true' });
  const stage = h('div', { class: 'pl-stage' }, [bleed, art, scrim]);

  // --- top chrome ---------------------------------------------------------
  const chapterKicker = h('span', { class: 'pl-chapter__k', text: 'Chapter ' + Data.prologue.chapter.index });
  const chapterTitle = h('span', { class: 'pl-chapter__t', text: Data.prologue.chapter.title });
  const count = h('span', { class: 'pl-count' });
  const top = h('div', { class: 'pl-top' }, [
    h('div', { class: 'pl-chapter' }, [chapterKicker, chapterTitle]),
    count
  ]);

  // --- caption ------------------------------------------------------------
  const kicker = h('p', { class: 'kicker pl-kicker' });
  const title = h('h1', { class: 'pl-title' });
  const caption = h('p', { class: 'pl-caption' });
  const speaker = h('span', { class: 'pl-speaker' });
  const body = h('div', { class: 'pl-body' }, [kicker, title, caption, speaker]);

  // --- controls -----------------------------------------------------------
  const dots = h('div', { class: 'pl-dots' });
  const skipBtn = h('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, 'Skip');
  const nextBtn = h('button', { class: 'btn btn--gold btn--sm', type: 'button' }, 'Next');
  const controls = h('div', { class: 'pl-controls' }, [skipBtn, dots, nextBtn]);

  const wrap = h('div', { class: 'prologue' }, [stage, top, body, controls]);
  root.append(wrap);

  // Preload so a panel swap never shows an empty frame.
  panels.forEach((p) => { const im = new Image(); im.src = p.image; });

  function paint() {
    const panel = panels[index];
    if (!panel) return;
    const S = (field) => t((panel.key || '') + '.' + field, panel[field] || '');
    const focus = panel.focus || '50% 50%';
    img.src = panel.image;
    img.alt = S('title') + ' - ' + S('kicker');
    img.style.objectPosition = focus;
    art.style.setProperty('--pl-fade', (panel.fade || 56) + '%');
    bleedImg.src = panel.image;
    bleedImg.style.objectPosition = focus;
    img.style.animation = 'none';
    void img.offsetWidth;              // restart the fade
    img.style.animation = '';
    count.textContent = (index + 1) + ' / ' + panels.length;
    kicker.textContent = S('kicker') || Data.prologue.chapter.subtitle;
    title.textContent = S('title');
    caption.textContent = S('body');
    speaker.textContent = S('attribution');
    speaker.style.display = panel.speaker ? '' : 'none';
    nextBtn.textContent = index === panels.length - 1 ? 'Engage Battle' : 'Next';
    wrap.dataset.panel = String(index + 1);
    dots.innerHTML = '';
    panels.forEach((_, i) => {
      const cls = i === index ? 'pl-dot is-on' : (i < index ? 'pl-dot is-done' : 'pl-dot');
      dots.append(h('span', { class: cls }));
    });
  }

  function finish() {
    State.save.prologueSeen = true;
    State.persist();
    onDone();
  }

  nextBtn.addEventListener('click', () => {
    haptic(10);
    if (index >= panels.length - 1) return finish();
    index += 1;
    paint();
  });

  skipBtn.addEventListener('click', () => { haptic(8); finish(); });

  // Keyboard: arrows + escape for desktop and testing.
  function onKey(e) {
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); nextBtn.click(); }
    else if (e.key === 'ArrowLeft' && index > 0) { index -= 1; paint(); }
    else if (e.key === 'Escape') skipBtn.click();
  }
  document.addEventListener('keydown', onKey);

  // Swipe left/right anywhere on the stage.
  let x0 = null;
  stage.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) < 40) return;
    if (dx < 0) nextBtn.click();
    else if (index > 0) { index -= 1; paint(); }
  });

  paint();

  return () => document.removeEventListener('keydown', onKey);
}
