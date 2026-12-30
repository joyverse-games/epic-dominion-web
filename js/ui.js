/* Small DOM + formatting helpers, shared icons, toasts. */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  const list = Array.isArray(children) ? children : [children];
  for (const c of list) {
    if (c === null || c === undefined || c === false) continue;
    node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return node;
}

export const ICON = {
  coin: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.2" fill="currentColor" opacity=".16"/><circle cx="12" cy="12" r="8.2" stroke="currentColor" stroke-width="1.6"/><path d="M12 7.2v9.6M9.3 9.4h4.1a2.1 2.1 0 0 1 0 4.2H9.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  shard: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.8 18 9l-6 12.2L6 9z" fill="currentColor" opacity=".2"/><path d="M12 2.8 18 9l-6 12.2L6 9z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 9h12M12 2.8 9 9l3 12.2L15 9z" stroke="currentColor" stroke-width="1" opacity=".55"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none"><path d="M13.6 2.5 5.8 13.4h4.9l-1.3 8.1 8.4-11.3h-5z" fill="currentColor" opacity=".22"/><path d="M13.6 2.5 5.8 13.4h4.9l-1.3 8.1 8.4-11.3h-5z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none"><rect x="4.6" y="10.4" width="14.8" height="10" rx="2.2" stroke="currentColor" stroke-width="1.7"/><path d="M8.2 10.4V7.6a3.8 3.8 0 0 1 7.6 0v2.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  sword: '<svg viewBox="0 0 24 24" fill="none"><path d="M20.4 3.6 9.8 14.2l-1.9-1.9L18.5 1.7z" fill="currentColor" opacity=".18"/><path d="M20.4 3.6 9.8 14.2m0 0-1.4 4.4-4.4 1.4 1.4-4.4m4.4-1.4-1.9-1.9M6.2 17.8l-2.4 2.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.8 19.6 6v6.2c0 4.2-3.1 7.5-7.6 9-4.5-1.5-7.6-4.8-7.6-9V6z" fill="currentColor" opacity=".16"/><path d="M12 2.8 19.6 6v6.2c0 4.2-3.1 7.5-7.6 9-4.5-1.5-7.6-4.8-7.6-9V6z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  core: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.6 20 7.3v9.4L12 21.4 4 16.7V7.3z" fill="currentColor" opacity=".14"/><path d="M12 2.6 20 7.3v9.4L12 21.4 4 16.7V7.3z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.6" stroke="currentColor" stroke-width="1.4"/></svg>',
  sigil: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.4" stroke="currentColor" stroke-width="1.5"/><path d="M12 5.4v13.2M7.2 9.6h9.6M7.2 14.4h9.6" stroke="currentColor" stroke-width="1.2" opacity=".8"/></svg>',
  plate: '<svg viewBox="0 0 24 24" fill="none"><path d="M7 4.4h10l1.4 6.2c0 5-2.6 8.4-6.4 9.6-3.8-1.2-6.4-4.6-6.4-9.6z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 6.4v11" stroke="currentColor" stroke-width="1.1" opacity=".6"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 2.6 14.9 9l6.9.6-5.2 4.6 1.5 6.8L12 17.5 5.9 21l1.5-6.8L2.2 9.6 9.1 9z" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none"><path d="M9 5l7 7-7 7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.6 2.6M15.4 15.4 18 18M18 6l-2.6 2.6M8.6 15.4 6 18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  blade: '<svg viewBox="0 0 24 24" fill="none"><path d="M18.9 3.1 9.2 15.3l-1.7-1.6L17.4 2.2z" fill="currentColor" opacity=".22"/><path d="M19.6 2.6 9.2 15.3M9.2 15.3 7.6 19l-3.7 1.4 1.5-3.6 3.6-1.6M9.2 15.3l-1.7-1.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  quill: '<svg viewBox="0 0 24 24" fill="none"><path d="M20.2 3.4c-6.2.6-10 3-11.9 6.6-1 1.9-1.1 3.9-.6 5.6l7.1-7.1-5.2 8c1.5.7 3.4.7 5.2-.2 3.6-1.8 5.6-6.2 5.4-12.9z" fill="currentColor" opacity=".18"/><path d="M20.2 3.4c-6.2.6-10 3-11.9 6.6-1 1.9-1.1 3.9-.6 5.6M20.2 3.4c.2 6.7-1.8 11.1-5.4 12.9-1.8.9-3.7.9-5.2.2M7.7 15.6 4.2 20.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  rift: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.4c1.4 4.6.4 7.2-1.1 9.6-1.2 2-2 3.9-1.1 6.4.6 1.7 1.7 2.6 2.2 3.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12 2.4c-1.4 4.6-.4 7.2 1.1 9.6 1.2 2 2 3.9 1.1 6.4-.6 1.7-1.7 2.6-2.2 3.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity=".65"/><path d="M5.4 6.6c2.2 1.4 3.2 2.6 4 4.2M18.6 6.6c-2.2 1.4-3.2 2.6-4 4.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity=".55"/></svg>',
  void: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="4" fill="currentColor" opacity=".55"/><circle cx="12" cy="12" r="7.4" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.2 3"/><circle cx="12" cy="12" r="9.6" stroke="currentColor" stroke-width="1" opacity=".45"/></svg>',
  claw: '<svg viewBox="0 0 24 24" fill="none"><path d="M6.2 3.6c1.4 3.4 2.2 6.6 2.2 10.2 0 2.6-.5 4.9-1.4 6.6M11.6 2.8c1 3.6 1.6 7 1.6 10.8 0 2.8-.4 5.2-1.1 7.1M17.4 3.9c.6 3.4.9 6.5.9 9.9 0 2.7-.3 5-.9 6.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  gaze: '<svg viewBox="0 0 24 24" fill="none"><path d="M2.6 12S6 6.2 12 6.2 21.4 12 21.4 12 18 17.8 12 17.8 2.6 12 2.6 12z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.9" fill="currentColor" opacity=".55"/><circle cx="12" cy="12" r="2.9" stroke="currentColor" stroke-width="1.3"/></svg>',
  pulse: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="2.6" fill="currentColor" opacity=".6"/><circle cx="12" cy="12" r="6" stroke="currentColor" stroke-width="1.4" opacity=".85"/><circle cx="12" cy="12" r="9.4" stroke="currentColor" stroke-width="1.1" opacity=".5"/><path d="M12 2.6v2M12 19.4v2M2.6 12h2M19.4 12h2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none"><path d="M15.8 3.4a8.8 8.8 0 1 0 4.8 12.4 7 7 0 0 1-4.8-12.4z" fill="currentColor" opacity=".18"/><path d="M15.8 3.4a8.8 8.8 0 1 0 4.8 12.4 7 7 0 0 1-4.8-12.4z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  iron: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 17.4h16l-1.6-4.2H5.6z" fill="currentColor" opacity=".2"/><path d="M4 17.4h16l-1.6-4.2H5.6zM7.4 13.2V9.6c0-2 1.4-3.6 3.4-3.6h2.4c2 0 3.4 1.6 3.4 3.6v3.6M9.6 17.4v2.4M14.4 17.4v2.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  storm: '<svg viewBox="0 0 24 24" fill="none"><path d="M6.6 9.4A4 4 0 0 1 10.4 6c1.9 0 3.4 1.2 3.9 2.9h.7a3.1 3.1 0 0 1 0 6.2H7.8a3.4 3.4 0 0 1-1.2-5.7z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M13.2 12.2 10.4 16h2.6l-.8 3.4 3.4-4.6h-2.6z" fill="currentColor" opacity=".65"/></svg>',
  ash: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.8c2.6 3.2 4 5.6 4 8.2a4 4 0 0 1-8 0c0-1.5.5-2.6 1.4-3.9.7 1.2 1.3 1.8 2 2.1-.2-2.2.1-4.1.6-6.4z" fill="currentColor" opacity=".25"/><path d="M12 2.8c2.6 3.2 4 5.6 4 8.2a4 4 0 0 1-8 0c0-1.5.5-2.6 1.4-3.9.7 1.2 1.3 1.8 2 2.1-.2-2.2.1-4.1.6-6.4z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9.4 20.8h5.2M10.6 18.6h2.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity=".7"/></svg>',
  speed: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 18.4a8.6 8.6 0 1 1 16 0" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M12 18.4 16.6 10" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="18.4" r="1.5" fill="currentColor"/><path d="M4 18.4h1.8M18.2 18.4H20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".7"/></svg>',
  mark: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="4.4" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><path d="M12 2.6v4M12 17.4v4M2.6 12h4M17.4 12h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  heal: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 20.6S3.6 15.2 3.6 9.4A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 8.4 2.8c0 5.8-8.4 11.2-8.4 11.2z" fill="currentColor" opacity=".18"/><path d="M12 20.6S3.6 15.2 3.6 9.4A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 8.4 2.8c0 5.8-8.4 11.2-8.4 11.2z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 9.6v5.2M9.4 12.2h5.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
};

export function svgIcon(name, cls = '') {
  const span = document.createElement('span');
  span.className = cls;
  span.innerHTML = ICON[name] || '';
  const svg = span.firstElementChild;
  if (svg) { svg.setAttribute('aria-hidden', 'true'); svg.style.width = '100%'; svg.style.height = '100%'; svg.style.display = 'block'; }
  return span;
}

export function paintIcons(root = document) {
  $$('[data-icon]', root).forEach((node) => {
    const name = node.getAttribute('data-icon');
    if (!name || node.dataset.painted) return;
    node.innerHTML = ICON[name] || '';
    node.dataset.painted = '1';
  });
}

export const fmt = (n) => Number(n || 0).toLocaleString('en-US');
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function pct(v, max) { return clamp(max > 0 ? (v / max) * 100 : 0, 0, 100); }

export function toast(message, ms = 2200) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const node = h('div', { class: 'toast', text: message });
  root.appendChild(node);
  setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 320);
  }, ms);
}

export function haptic(ms = 12) {
  if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (_) {} }
}

export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

export function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

export const prefersReducedMotion = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
