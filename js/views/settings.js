// "Réglages" view: every default value is editable here, nothing is hard-coded.
// Simple values get a form field; lists (transports, checklist, week template,
// exercises) are edited as JSON, which keeps this screen short.

import * as store from '../storage.js';
import { todayISO, fmtDate, fmtTime } from '../dates.js';
import { esc, toast, downloadFile } from '../ui.js';
import { parseICS } from '../work-ics.js';
import { renderSyncSection } from './sync-settings.js';
import { MODES, BACKGROUNDS, DEFAULT_THEME, applyTheme } from '../theme.js';

/** Replaces the saved work shifts with those of an .ics file. Returns true if it worked. */
function importShifts(text) {
  const shifts = parseICS(text);
  if (!shifts.length) {
    alert('Aucun créneau trouvé dans ce fichier. Vérifie que c\'est bien ton planning au format .ics.');
    return false;
  }
  store.update((d) => { d.work = { shifts, importedAt: new Date().toISOString() }; });
  toast(`${shifts.length} créneaux importés`);
  return true;
}

/** Dark / light / like the phone, then the background colour of the mode(s) in use. */
function themeSection(data) {
  const theme = { ...DEFAULT_THEME, ...data.settings.theme };
  const shown = theme.mode === 'auto' ? ['sombre', 'clair'] : [theme.mode];
  return `
    <section class="settings-group">
      <h2>Apparence</h2>
      <div class="choice-grid" style="--cols:3">
        ${MODES.map(([value, label]) => `<button type="button" class="btn ghost" data-theme-mode="${value}"
          aria-pressed="${theme.mode === value}">${label}</button>`).join('')}
      </div>
      ${shown.map((mode) => `
        <h3 class="swatch-title">Couleur du fond${shown.length > 1 ? `, mode ${mode}` : ''}</h3>
        <div class="swatches">
          ${Object.entries(BACKGROUNDS[mode]).map(([id, p]) => `
            <button type="button" class="swatch" data-theme-bg="${mode}:${id}" aria-pressed="${theme[mode] === id}">
              <span class="swatch-color" style="--swatch:${p.bg};--swatch-2:${p.surface2}"></span>${p.label}
            </button>`).join('')}
        </div>`).join('')}
    </section>`;
}

function workSection(data) {
  const { shifts = [], importedAt } = data.work || {};
  const today = todayISO();
  const upcoming = shifts.filter((s) => s.date >= today).slice(0, 6);
  return `
    <section class="settings-group">
      <h2>Planning de travail</h2>
      <p>Importe ton planning (fichier .ics) : les jours de taff se cochent tout seuls dans la semaine,
        et l'appli te prévient si un créneau tombe sur un entraînement ou un match.</p>
      <p class="muted">Sur PC, depuis Google Agenda : Paramètres, « Importer et exporter », « Exporter ».
        Dans le fichier .zip téléchargé, prends celui de ton calendrier de travail.</p>
      <label class="btn wide file-btn">Importer un fichier .ics
        <input type="file" accept=".ics,text/calendar" data-action="import-work" hidden></label>
      <label class="field">Ou le lien du calendrier de travail (webcal:// ou https://)
        <input type="url" data-path="settings.workCalendarUrl" data-kind="text"
          value="${esc(data.settings.workCalendarUrl || '')}" placeholder="https://..."></label>
      <button class="btn ghost wide" data-action="fetch-work">Mettre à jour depuis le lien</button>
      ${importedAt ? `
        <p>${shifts.length} créneaux importés le ${fmtDate(importedAt.slice(0, 10), { day: 'numeric', month: 'long' })}.</p>
        ${upcoming.length ? `<ul class="history">${upcoming.map((s) => `
          <li><span>${fmtDate(s.date, { weekday: 'short', day: 'numeric', month: 'short' })} : ${fmtTime(s.start)} à ${fmtTime(s.end)}</span></li>`).join('')}</ul>`
          : '<p class="muted">Aucun créneau à venir : réimporte quand ton nouveau planning sort.</p>'}
        <button class="btn danger" data-action="clear-work">Effacer le planning importé</button>` : ''}
    </section>`;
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

// [label, path, input type]
const SECTIONS = [
  ['Profil', [
    ['Année de naissance', 'settings.profile.birthYear', 'number'],
    ['Taille (cm)', 'settings.profile.heightCm', 'number'],
    ['Poids de départ (kg)', 'settings.profile.startWeightKg', 'number'],
    ['Objectif poids mini (kg)', 'settings.profile.targetWeightMinKg', 'number'],
    ['Objectif poids maxi (kg)', 'settings.profile.targetWeightMaxKg', 'number'],
    ['Postes', 'settings.profile.positions', 'text'],
  ]],
  ['Eau', [
    ['Objectif de base (ml)', 'settings.water.baseMl', 'number'],
    ['En plus les jours de foot (ml)', 'settings.water.activeDayBonusMl', 'number'],
    ['Un verre ou une gorgée de gourde (ml)', 'settings.water.glassMl', 'number'],
  ]],
  ['Sommeil', [
    ['Réveil', 'settings.sleep.wake', 'time'],
    ['Coucher, soir d\'entraînement', 'settings.sleep.bedtimeTraining', 'time'],
    ['Coucher, autres soirs', 'settings.sleep.bedtimeOther', 'time'],
    ['Coucher, veille de match', 'settings.sleep.bedtimeBeforeMatch', 'time'],
    ['Pas de coucher avant (facultatif)', 'settings.sleep.notBefore', 'time'],
  ]],
  ['Organisation', [
    ['Trajet maison vers le club (min)', 'settings.travelToClubMin', 'number'],
    ['Heure des séances le week-end', 'settings.weekendTaskTime', 'time'],
    ['Début du stage', 'settings.periods.0.start', 'date'],
    ['Fin du stage', 'settings.periods.0.end', 'date'],
  ]],
];

const JSON_BLOCKS = [
  ['Retours de cours par jour', 'settings.days', 'Pour chaque jour : heure du bus du matin et options de retour (libellé + heure d\'arrivée à la maison). Le premier retour de la liste est celui par défaut.'],
  ['Checklist du jour', 'settings.checklist', '"days" limite à certains jours, "when": "training" aux jours d\'entraînement, "when": "active" aux jours d\'entraînement ou de match. "time" sert à l\'export calendrier.'],
  ['Semaine type', 'template', 'Conditions possibles dans "if" : u20Match, seniorsMatch, tuesdayTraining, seniorsMatchYesterday, stage. Un "!" devant veut dire "sauf si".'],
  ['Exercices et circuits', 'circuits', 'Séries, répétitions, unité, repos en secondes entre les séries.'],
];

function field([label, path, type], data) {
  const value = getPath(data, path) ?? '';
  return `<label class="field">${esc(label)}
    <input type="${type}" data-path="${path}" data-kind="${type}" value="${esc(value)}"
      ${type === 'number' ? 'inputmode="decimal" step="any"' : ''}></label>`;
}

function footballFields(data) {
  return Object.entries(data.settings.football).map(([slot, s]) => `
    <div class="field-pair">
      <span>${esc(s.label)}${s.note ? ` <span class="muted">(${esc(s.note)})</span>` : ''}</span>
      <input type="time" aria-label="Début" data-path="settings.football.${slot}.start" data-kind="time" value="${esc(s.start)}">
      <input type="time" aria-label="Fin" data-path="settings.football.${slot}.end" data-kind="time" value="${esc(s.end)}">
    </div>`).join('');
}

export function renderSettings(el, { refresh }) {
  const data = store.get();

  el.innerHTML = `

    <section class="settings-group" id="sync"></section>
    ${themeSection(data)}
    ${SECTIONS.map(([title, fields]) => `
      <section class="settings-group"><h2>${title}</h2>${fields.map((f) => field(f, data)).join('')}</section>`).join('')}

    <section class="settings-group">
      <h2>Horaires de foot</h2>
      ${footballFields(data)}
    </section>

    <section class="settings-group">
      <h2>Listes avancées</h2>
      ${JSON_BLOCKS.map(([title, path, help]) => `
        <details class="json-block">
          <summary>${title}</summary>
          <p class="muted">${esc(help)}</p>
          <textarea data-json="${path}" spellcheck="false" rows="14">${esc(JSON.stringify(getPath(data, path), null, 2))}</textarea>
          <button class="btn" data-save-json="${path}">Enregistrer</button>
          <p class="error" hidden></p>
        </details>`).join('')}
    </section>

    ${workSection(data)}

    <section class="settings-group">
      <h2>Mes données</h2>
      <p>Sans la synchro, tes données restent sur cet appareil. Pour les passer à la main : « Exporter » ici,
        envoie-toi le fichier, puis « Importer » sur l'autre appareil. Attention, ce fichier n'est pas chiffré :
        supprime-le de ta messagerie après l'import.</p>
      <p class="muted">L'import remplace tout ce qu'il y a sur l'appareil : exporte toujours depuis celui où tu as saisi en dernier.</p>
      <div class="button-row">
        <button class="btn" data-action="export">Exporter (JSON)</button>
        <label class="btn ghost file-btn">Importer<input type="file" accept="application/json,.json" data-action="import" hidden></label>
      </div>
      <p class="muted" id="persist-status"></p>
      <button class="btn danger" data-action="reset">Tout effacer et revenir aux réglages de départ</button>
    </section>`;

  renderSyncSection(el.querySelector('#sync'), refresh);

  navigator.storage?.persisted?.().then((ok) => {
    el.querySelector('#persist-status').textContent = ok
      ? 'Le navigateur garde tes données de façon durable.'
      : 'Le navigateur peut effacer les données si la place manque : exporte de temps en temps.';
  });

  el.addEventListener('change', async (e) => {
    const input = e.target;
    if (input.dataset.path) {
      let value = input.value;
      if (input.dataset.kind === 'number') value = Number(value.replace(',', '.'));
      store.update((d) => setPath(d, input.dataset.path, value));
      toast('Enregistré');
    }
    if (input.dataset.action === 'import-work' && input.files[0]) {
      if (importShifts(await input.files[0].text())) refresh();
    }
    if (input.dataset.action === 'import' && input.files[0]) {
      if (!confirm('Remplacer toutes les données de cet appareil par ce fichier ?')) return;
      try {
        store.importJSON(await input.files[0].text());
        toast('Import réussi');
        refresh();
      } catch (err) {
        alert(`Import impossible : ${err.message}`);
      }
    }
  });

  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (btn?.dataset.themeMode || btn?.dataset.themeBg) {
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
    if (!btn) return;
    if (btn.dataset.action === 'fetch-work') {
      const url = el.querySelector('[data-path="settings.workCalendarUrl"]').value.trim()
        .replace(/^webcal:/i, 'https:');
      if (!url) { toast('Colle d\'abord le lien'); return; }
      btn.disabled = true;
      try {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error(`erreur ${response.status}`);
        if (importShifts(await response.text())) refresh();
      } catch {
        alert('Le navigateur n\'a pas le droit de lire ce lien directement (le site du calendrier le bloque). '
          + 'Télécharge le fichier .ics sur ton PC, puis utilise « Importer un fichier ».');
      } finally {
        btn.disabled = false;
      }
    }
    if (btn.dataset.action === 'clear-work' && confirm('Effacer le planning de travail importé ?')) {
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
        toast('Enregistré');
      } catch (err) {
        error.textContent = `JSON invalide : ${err.message}`;
        error.hidden = false;
      }
    }
    if (btn.dataset.action === 'export') {
      downloadFile(`prepa-foot-${todayISO()}.json`, store.exportJSON(), 'application/json');
    }
    if (btn.dataset.action === 'reset') {
      if (confirm('Effacer toutes tes données (suivi, douleurs, cases cochées) ? Exporte avant si tu veux les garder.')
        && confirm('Dernière confirmation : tout effacer ?')) {
        store.reset(window.appDefaults);
        refresh();
      }
    }
  });
  return null;
}
