// Languages. The French text is written in the code as it is, inside t():
// t('Enregistrer') gives "Enregistrer" in French and "Save" in English.
// The English text of each French sentence is in js/lang-en.js. A sentence
// missing from there stays in French, so a forgotten one never breaks a screen.
// Values that change go between braces: t('{n} min cette semaine.', { n: 40 }).

import { EN } from './lang-en.js';

export const LANGS = [['fr', 'Français'], ['en', 'English']];

let lang = 'fr';

export function setLang(value) {
  lang = value === 'en' ? 'en' : 'fr';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    try { localStorage.setItem('foot-app-lang', lang); } catch { /* private mode */ }
  }
}

export const getLang = () => lang;

/** Locale for dates and numbers. */
export const locale = () => (lang === 'en' ? 'en-GB' : 'fr-FR');

export function t(french, vars) {
  let text = (lang === 'en' && EN[french]) || french;
  if (vars) text = text.replace(/\{(\w+)\}/g, (all, key) => (key in vars ? vars[key] : all));
  return text;
}

/**
 * Singular or plural: tn(n, '{n} séance', '{n} séances').
 * French uses the singular for 0 and 1, English only for 1.
 */
export function tn(n, singular, plural, vars = {}) {
  const many = lang === 'en' ? n !== 1 : n > 1;
  return t(many ? plural : singular, { n, ...vars });
}

/** Number with the decimal separator of the language ("67,5" or "67.5"). */
export const fmtNum = (n, digits = 1) => n.toLocaleString(locale(), { maximumFractionDigits: digits });
