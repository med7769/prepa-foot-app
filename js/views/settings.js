// "Réglages" view: a list of topics (#/reglages), each opening its own page
// (#/reglages/apparence, #/reglages/eau...). Every default value is editable
// here, nothing is hard-coded. Simple values get a form field; lists
// (transports, checklist, week template, exercises) are edited as JSON.

import * as store from '../storage.js';
import * as sync from '../sync.js';
import { todayISO, fmtDate, fmtTime } from '../dates.js';
import { esc, toast, downloadFile } from '../ui.js';
import { parseICS } from '../work-ics.js';
import { renderSyncSection } from './sync-settings.js';
import { MODES, BACKGROUNDS, DEFAULT_THEME, applyTheme } from '../theme.js';
import { t, tn, setLang, getLang, LANGS } from '../i18n.js';
import { SPORTS } from '../prepa.js';

/** Replaces the saved work shifts with those of an .ics file. Returns true if it worked. */
function importShifts(text) {
  const shifts = parseICS(text);
  if (!shifts.length) {
    alert(t("Aucun créneau trouvé dans ce fichier. Vérifie que c'est bien ton planning au format .ics."));
    return false;
  }
  store.update((d) => { d.work = { shifts, importedAt: new Date().toISOString() }; });
  toast(tn(shifts.length, '{n} créneau importé', '{n} créneaux importés'));
  return true;
}

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => o?.[k], obj);
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const parent = keys.reduce((o, k) => (o[k] ??= {}), obj);
  parent[last] = value;
}

// ---------- Pages ----------

/** Dark / light / like the phone, then the colours (background and buttons) of the mode(s) in use. */
function themePage(data) {
  const theme = { ...DEFAULT_THEME, ...data.settings.theme };
  const shown = theme.mode === 'auto' ? ['sombre', 'clair'] : [theme.mode];
  return `
    <div class="choice-grid" style="--cols:3">
      ${MODES.map(([value, label]) => `<button type="button" class="btn ghost" data-theme-mode="${value}"
        aria-pressed="${theme.mode === value}">${t(label)}</button>`).join('')}
    </div>
    ${shown.map((mode) => `
      <h2 class="swatch-title">${shown.length > 1 ? t(mode === 'sombre' ? 'Couleurs, mode sombre' : 'Couleurs, mode clair') : t('Couleurs')}</h2>
      <div class="swatches">
        ${Object.entries(BACKGROUNDS[mode]).map(([id, p]) => `
          <button type="button" class="swatch" data-theme-bg="${mode}:${id}" aria-pressed="${theme[mode] === id}">
            <span class="swatch-color" style="--swatch:${p.bg};--swatch-2:${p.accent}"></span>${t(p.label)}
          </button>`).join('')}
      </div>`).join('')}
    <p class="muted">${t('Le fond et la couleur des boutons changent ensemble. Ton choix suit ton compte sur tes autres appareils.')}</p>`;
}

function languagePage() {
  return `
    <div class="choice-grid" style="--cols:2">
      ${LANGS.map(([code, label]) => `<button type="button" class="btn ghost" data-lang="${code}" lang="${code}"
        aria-pressed="${getLang() === code}">${label}</button>`).join('')}
    </div>
    <p class="muted">${t("Les textes que tu as écrits toi-même (tâches, exercices, notes) restent comme tu les as tapés.")}</p>`;
}

// [label, path, input type]
const FIELDS = {
  profil: [
    ['Année de naissance', 'settings.profile.birthYear', 'number'],
    ['Taille (cm)', 'settings.profile.heightCm', 'number'],
    ['Poids de départ (kg)', 'settings.profile.startWeightKg', 'number'],
    ['Objectif poids mini (kg)', 'settings.profile.targetWeightMinKg', 'number'],
    ['Objectif poids maxi (kg)', 'settings.profile.targetWeightMaxKg', 'number'],
    ['Postes', 'settings.profile.positions', 'text'],
  ],
  eau: [
    ['Objectif de base (ml)', 'settings.water.baseMl', 'number'],
    ['En plus les jours de foot (ml)', 'settings.water.activeDayBonusMl', 'number'],
    ['Un verre ou une gorgée de gourde (ml)', 'settings.water.glassMl', 'number'],
  ],
  sommeil: [
    ['Réveil', 'settings.sleep.wake', 'time'],
    ["Coucher, soir d'entraînement", 'settings.sleep.bedtimeTraining', 'time'],
    ['Coucher, autres soirs', 'settings.sleep.bedtimeOther', 'time'],
    ['Coucher, veille de match', 'settings.sleep.bedtimeBeforeMatch', 'time'],
    ['Pas de coucher avant (facultatif)', 'settings.sleep.notBefore', 'time'],
  ],
  organisation: [
    ['Trajet maison vers le club (min)', 'settings.travelToClubMin', 'number'],
    ['Heure des séances le week-end', 'settings.weekendTaskTime', 'time'],
    ['Début du stage', 'settings.periods.0.start', 'date'],
    ['Fin du stage', 'settings.periods.0.end', 'date'],
  ],
};

function field([label, path, type], data) {
  const value = getPath(data, path) ?? '';
  return `<label class="field">${esc(t(label))}
    <input type="${type}" data-path="${path}" data-kind="${type}" value="${esc(value)}"
      ${type === 'number' ? 'inputmode="decimal" step="any"' : ''}></label>`;
}

function footballPage(data) {
  return Object.entries(data.settings.football).map(([slot, s]) => `
    <div class="field-pair">
      <span>${esc(t(s.label))}${s.note ? ` <span class="muted">(${esc(t(s.note))})</span>` : ''}</span>
      <input type="time" aria-label="${t('Début')}" data-path="settings.football.${slot}.start" data-kind="time" value="${esc(s.start)}">
      <input type="time" aria-label="${t('Fin')}" data-path="settings.football.${slot}.end" data-kind="time" value="${esc(s.end)}">
    </div>`).join('');
}

const JSON_BLOCKS = [
  ['Retours de cours par jour', 'settings.days', "Pour chaque jour : heure du bus du matin et options de retour (libellé + heure d'arrivée à la maison). Le premier retour de la liste est celui par défaut."],
  ['Checklist du jour', 'settings.checklist', "\"days\" limite à certains jours, \"when\": \"training\" aux jours d'entraînement, \"when\": \"active\" aux jours d'entraînement ou de match. \"time\" sert à l'export calendrier."],
  ['Semaine type', 'template', 'Conditions possibles dans "if" : u20Match, seniorsMatch, tuesdayTraining, seniorsMatchYesterday, stage. Un "!" devant veut dire "sauf si".'],
  ['Exercices et circuits', 'circuits', 'Séries, répétitions, unité, repos en secondes entre les séries.'],
];

function listsPage(data) {
  return `
    <p class="muted">${t("Pour aller plus loin. Les textes restent en français ici : c'est le format de sauvegarde.")}</p>
    ${JSON_BLOCKS.map(([title, path, help]) => `
      <details class="json-block">
        <summary>${t(title)}</summary>
        <p class="muted">${esc(t(help))}</p>
        <textarea data-json="${path}" spellcheck="false" rows="14">${esc(JSON.stringify(getPath(data, path), null, 2))}</textarea>
        <button class="btn" data-save-json="${path}">${t('Enregistrer')}</button>
        <p class="error" hidden></p>
      </details>`).join('')}`;
}

function workPage(data) {
  const { shifts = [], importedAt } = data.work || {};
  const today = todayISO();
  const upcoming = shifts.filter((s) => s.date >= today).slice(0, 6);
  return `
    <p>${t("Importe ton planning (fichier .ics) : les jours de taff se cochent tout seuls dans la semaine, et l'appli te prévient si un créneau tombe sur un entraînement ou un match.")}</p>
    <p class="muted">${t('Sur PC, depuis Google Agenda : Paramètres, « Importer et exporter », « Exporter ». Dans le fichier .zip téléchargé, prends celui de ton calendrier de travail.')}</p>
    <label class="btn wide file-btn">${t('Importer un fichier .ics')}
      <input type="file" accept=".ics,text/calendar" data-action="import-work" hidden></label>
    <label class="field">${t('Ou le lien du calendrier de travail (webcal:// ou https://)')}
      <input type="url" data-path="settings.workCalendarUrl" data-kind="text"
        value="${esc(data.settings.workCalendarUrl || '')}" placeholder="https://..."></label>
    <button class="btn ghost wide" data-action="fetch-work">${t('Mettre à jour depuis le lien')}</button>
    ${importedAt ? `
      <p>${t('{count} le {date}.', {
        count: tn(shifts.length, '{n} créneau importé', '{n} créneaux importés'),
        date: fmtDate(importedAt.slice(0, 10), { day: 'numeric', month: 'long' }) })}</p>
      ${upcoming.length ? `<ul class="history">${upcoming.map((s) => `
        <li><span>${fmtDate(s.date, { weekday: 'short', day: 'numeric', month: 'short' })} : ${t('{from} à {to}', { from: fmtTime(s.start), to: fmtTime(s.end) })}</span></li>`).join('')}</ul>`
        : `<p class="muted">${t('Aucun créneau à venir : réimporte quand ton nouveau planning sort.')}</p>`}
      <button class="btn danger" data-action="clear-work">${t('Effacer le planning importé')}</button>` : ''}`;
}

function dataPage() {
  return `
    <p>${t("Sans la synchro, tes données restent sur cet appareil. Pour les passer à la main : « Exporter » ici, envoie-toi le fichier, puis « Importer » sur l'autre appareil. Attention, ce fichier n'est pas chiffré : supprime-le de ta messagerie après l'import.")}</p>
    <p class="muted">${t("L'import remplace tout ce qu'il y a sur l'appareil : exporte toujours depuis celui où tu as saisi en dernier.")}</p>
    <div class="button-row">
      <button class="btn" data-action="export">${t('Exporter (JSON)')}</button>
      <label class="btn ghost file-btn">${t('Importer')}<input type="file" accept="application/json,.json" data-action="import" hidden></label>
    </div>
    <p class="muted" id="persist-status"></p>
    <button class="btn danger" data-action="reset">${t('Tout effacer et revenir aux réglages de départ')}</button>`;
}

// ---------- The list ----------

function themeSummary(data) {
  const theme = { ...DEFAULT_THEME, ...data.settings.theme };
  if (theme.mode === 'auto') return t('Comme le téléphone');
  const palette = BACKGROUNDS[theme.mode][theme[theme.mode]];
  return `${t(theme.mode === 'clair' ? 'Clair' : 'Sombre')}, ${t(palette?.label || '')}`;
}

function prepaSummary(data) {
  const prepa = data.settings.prepa;
  if (!prepa || prepa.skipped) return t('Créer ta prépa à partir de ton sport et de ton emploi du temps');
  const sport = prepa.sport === 'collectif' && prepa.sportName ? prepa.sportName : t(SPORTS.find(([id]) => id === prepa.sport)?.[1] || '');
  return t('{sport}, recommencer avec de nouvelles réponses', { sport });
}

// id, title, summary of the current value (shown under the title in the list), page.
const PAGES = [
  { id: 'compte', title: 'Compte', group: 'app',
    summary: () => { const s = sync.status(); return s.signedIn ? s.email : t('Sans compte, données sur cet appareil'); },
    hidden: () => !sync.status().available },
  { id: 'apparence', title: 'Apparence', group: 'app', summary: themeSummary, page: themePage },
  { id: 'langue', title: 'Langue', group: 'app', summary: () => LANGS.find(([code]) => code === getLang())[1], page: languagePage },
  { id: 'prepa', title: 'Ma prépa', group: 'programme', link: '#/creer-prepa?refaire=1', summary: prepaSummary },
  { id: 'profil', title: 'Profil', group: 'programme', summary: (d) => t('{n} cm, postes : {positions}', { n: d.settings.profile.heightCm, positions: d.settings.profile.positions }) },
  { id: 'eau', title: 'Eau', group: 'programme', summary: (d) => t('Objectif {n} ml par jour', { n: d.settings.water.baseMl }) },
  { id: 'sommeil', title: 'Sommeil', group: 'programme', summary: (d) => t('Réveil {time}', { time: fmtTime(d.settings.sleep.wake) }) },
  { id: 'foot', title: 'Horaires du club', group: 'programme', summary: () => t('Entraînements et matchs'), page: footballPage,
    hidden: () => !Object.keys(store.get().settings.football || {}).length },
  { id: 'organisation', title: 'Organisation', group: 'programme', summary: () => t('Trajet, week-end, stage') },
  { id: 'travail', title: 'Planning de travail', group: 'programme', page: workPage,
    summary: (d) => (d.work?.shifts?.length ? tn(d.work.shifts.length, '{n} créneau importé', '{n} créneaux importés') : t('Aucun planning importé')) },
  { id: 'listes', title: 'Listes avancées', group: 'programme', summary: () => t('Semaine type, checklist, exercices'), page: listsPage },
  { id: 'donnees', title: 'Mes données', group: 'donnees', summary: () => t('Exporter, importer, tout effacer'), page: dataPage },
];

const GROUPS = [['app', "L'appli"], ['programme', 'Mon programme'], ['donnees', 'Données']];

function menu(data) {
  return `${GROUPS.map(([group, title]) => `
    <h2 class="settings-heading">${t(title)}</h2>
    <ul class="settings-list">
      ${PAGES.filter((p) => p.group === group && !p.hidden?.()).map((p) => `
        <li><a class="settings-row" href="${p.link || `#/reglages/${p.id}`}">
          <span class="settings-row-text"><strong>${t(p.title)}</strong><span class="muted">${esc(p.summary(data))}</span></span>
          <svg class="icon"><use href="#i-next"/></svg></a></li>`).join('')}
      ${group === 'donnees' ? `
        <li><a class="settings-row" href="#/confidentialite">
          <span class="settings-row-text"><strong>${t('Confidentialité')}</strong><span class="muted">${t('Ce qui est stocké et qui peut le lire')}</span></span>
          <svg class="icon"><use href="#i-next"/></svg></a></li>` : ''}
    </ul>`).join('')}`;
}

export function renderSettings(el, { arg, refresh }) {
  const data = store.get();
  const page = PAGES.find((p) => p.id === arg && !p.hidden?.());

  if (!page) {
    el.innerHTML = menu(data);
    return null;
  }
  if (page.link) { location.hash = page.link; return null; }

  el.dataset.title = t(page.title); // shown in the top bar instead of "Réglages"
  el.innerHTML = `
    <a class="back-link" href="#/reglages"><svg class="icon"><use href="#i-prev"/></svg>${t('Réglages')}</a>
    <div class="settings-page">
      ${page.id === 'compte' ? '<div id="sync"></div>'
        : page.page ? page.page(data)
          : FIELDS[page.id].map((f) => field(f, data)).join('')}
    </div>`;

  if (page.id === 'compte') renderSyncSection(el.querySelector('#sync'), refresh);

  navigator.storage?.persisted?.().then((ok) => {
    const status = el.querySelector('#persist-status');
    if (status) {
      status.textContent = ok ? t('Le navigateur garde tes données de façon durable.')
        : t("Le navigateur peut effacer les données si la place manque : exporte de temps en temps.");
    }
  });

  el.addEventListener('change', async (e) => {
    const input = e.target;
    if (input.dataset.path) {
      let value = input.value;
      if (input.dataset.kind === 'number') value = Number(value.replace(',', '.'));
      store.update((d) => setPath(d, input.dataset.path, value));
      toast(t('Enregistré'));
    }
    if (input.dataset.action === 'import-work' && input.files[0]) {
      if (importShifts(await input.files[0].text())) refresh();
    }
    if (input.dataset.action === 'import' && input.files[0]) {
      if (!confirm(t('Remplacer toutes les données de cet appareil par ce fichier ?'))) return;
      try {
        store.importJSON(await input.files[0].text());
        toast(t('Import réussi'));
        refresh();
      } catch (err) {
        alert(t('Import impossible : {reason}', { reason: t(err.message) }));
      }
    }
  });

  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.themeMode || btn.dataset.themeBg) {
      store.update((d) => {
        const theme = { ...DEFAULT_THEME, ...d.settings.theme };
        if (btn.dataset.themeMode) theme.mode = btn.dataset.themeMode;
        if (btn.dataset.themeBg) {
          const [mode, id] = btn.dataset.themeBg.split(':');
          theme[mode] = id;
        }
        d.settings.theme = theme;
      });
      applyTheme(store.get().settings.theme);
      refresh();
      return;
    }
    if (btn.dataset.lang) {
      store.update((d) => { d.settings.language = btn.dataset.lang; });
      setLang(btn.dataset.lang);
      refresh(); // route() also translates the tab bar
      return;
    }
    if (btn.dataset.action === 'fetch-work') {
      const url = el.querySelector('[data-path="settings.workCalendarUrl"]').value.trim()
        .replace(/^webcal:/i, 'https:');
      if (!url) { toast(t("Colle d'abord le lien")); return; }
      btn.disabled = true;
      try {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error(`erreur ${response.status}`);
        if (importShifts(await response.text())) refresh();
      } catch {
        alert(t("Le navigateur n'a pas le droit de lire ce lien directement (le site du calendrier le bloque). Télécharge le fichier .ics sur ton PC, puis utilise « Importer un fichier »."));
      } finally {
        btn.disabled = false;
      }
    }
    if (btn.dataset.action === 'clear-work' && confirm(t('Effacer le planning de travail importé ?'))) {
      store.update((d) => { d.work = { shifts: [], importedAt: null }; });
      refresh();
    }
    if (btn.dataset.saveJson) {
      const path = btn.dataset.saveJson;
      const area = el.querySelector(`textarea[data-json="${path}"]`);
      const error = btn.nextElementSibling;
      try {
        const value = JSON.parse(area.value);
        store.update((d) => setPath(d, path, value));
        error.hidden = true;
        toast(t('Enregistré'));
      } catch (err) {
        error.textContent = t('JSON invalide : {reason}', { reason: err.message });
        error.hidden = false;
      }
    }
    if (btn.dataset.action === 'export') {
      downloadFile(`prepa-foot-${todayISO()}.json`, store.exportJSON(), 'application/json');
    }
    if (btn.dataset.action === 'reset') {
      if (confirm(t('Effacer toutes tes données (suivi, douleurs, cases cochées) ? Exporte avant si tu veux les garder.'))
        && confirm(t('Dernière confirmation : tout effacer ?'))) {
        store.reset(window.appDefaults);
        refresh();
      }
    }
  });
  return null;
}
