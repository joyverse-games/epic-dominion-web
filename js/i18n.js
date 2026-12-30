/* Tiny i18n layer. Strings live in data/i18n/<locale>.json keyed by dot path;
   a missing key falls back to the key itself so nothing renders blank. */
const BASE = new URL('./data/i18n/', document.baseURI);
export const I18n = { locale: 'en', strings: {}, ready: false };

export async function loadStrings(locale = 'en') {
  try {
    const res = await fetch(new URL(locale + '.json', BASE), { cache: 'no-cache' });
    if (!res.ok) throw new Error('strings ' + res.status);
    const data = await res.json();
    I18n.locale = data.locale || locale;
    I18n.strings = data.strings || {};
    I18n.direction = data.direction || 'ltr';
    I18n.ready = true;
  } catch (err) {
    console.warn('i18n: falling back to inline copy', err);
  }
  return I18n;
}

export function t(key, fallback) {
  const v = I18n.strings[key];
  return v === undefined || v === null ? (fallback === undefined ? key : fallback) : v;
}
