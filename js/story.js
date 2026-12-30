/* Fullscreen story cards: the shell hides its chrome for the whole sequence. */
import { h, clear, haptic, sleep } from './ui.js';

export function renderStory(root, { chapter, onDone, onSkip }) {
  let i = 0;
  const total = chapter.cards.length;
  root.innerHTML = '';

  const dots = h('div', { class: 'pl-dots' });
  const card = h('div', { class: 'story-card' });
  const controls = h('div', { class: 'pl-controls' });
  const wrap = h('div', { class: 'story' }, [card, controls]);
  root.append(wrap);

  function paint() {
    const c = chapter.cards[i];
    clear(card);
    card.append(
      h('p', { class: 'story__index', text: chapter.subtitle + ' - ' + chapter.title }),
      h('p', { class: 'story__kicker', text: c.kicker || '' }),
      h('h2', { class: 'story__title', text: c.title }),
      h('p', { class: 'story__body', text: c.body })
    );
    card.classList.remove('is-in');
    void 0;
    requestAnimationFrame(() => card.classList.add('is-in'));

    clear(dots);
    for (let d = 0; d < total; d++) dots.append(h('span', { class: 'pl-dot' + (d === i ? ' is-on' : '') }));

    clear(controls);
    controls.append(
      h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => { haptic(8); onSkip && onSkip(); } }, 'SKIP'),
      dots,
      h('span', { class: 'pl-count', text: (i + 1) + ' / ' + total }),
      h('button', {
        class: 'btn btn--gold btn--sm', type: 'button',
        onclick: async () => {
          haptic(10);
          if (i < total - 1) { i += 1; paint(); return; }
          card.classList.add('is-out');
          await sleep(220);
          onDone && onDone();
        }
      }, i < total - 1 ? 'NEXT' : 'CONTINUE')
    );
  }
  paint();
}
