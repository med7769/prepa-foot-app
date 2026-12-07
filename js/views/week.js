// "Semaine" view: the 7 days, the week switches and the tasks to tick.

import * as store from '../storage.js';
import { planWeek, weekToggles, progressOf } from '../planner.js';
import { addDays, mondayOf, todayISO, fmtDate, fmtTime } from '../dates.js';
import { esc, taskRow, bindTaskActions, downloadFile } from '../ui.js';
import { buildWeekICS } from '../ics.js';

export const DAY_TYPE_LABELS = {
  match: 'Match', training: 'Entraînement', recovery: 'Récup', rest: 'Repos',
};

function switchRow(name, label, checked) {
  return `
    <label class="switch">
      <input type="checkbox" role="switch" data-toggle="${name}" ${checked ? 'checked' : ''}>
      <span>${esc(label)}</span>
    </label>`;
}

function timeInput(slot, value) {
  return `<label class="inline-field">Heure
    <input type="time" data-time="${slot}" value="${esc(value)}"></label>`;
}

function dayBlock(day, weekStart, isToday) {
  const info = [];
  for (const s of day.shifts) info.push(`Taff ${fmtTime(s.start)} à ${fmtTime(s.end)}`);
  if (day.transport) info.push(`Retour ${fmtTime(day.transport.home)}`);
  info.push(`Coucher ${fmtTime(day.bedtime)}`);
  const transportSelect = day.transportOptions.length > 1 ? `
    <label class="inline-field">Retour
      <select data-transport="${day.key}">
        ${day.transportOptions.map((t, i) => `<option value="${i}" ${i === day.transportIndex ? 'selected' : ''}>
          ${esc(t.label)}, ${fmtTime(t.home)}</option>`).join('')}
      </select>
    </label>` : '';

  return `
    <li class="day${isToday ? ' is-today' : ''}" id="d-${day.date}">
      <div class="day-head">
        <h2>${day.name} <span class="muted">${fmtDate(day.date, { day: 'numeric', month: 'short' })}</span></h2>
        <span class="tag tag-${day.dayType}">${DAY_TYPE_LABELS[day.dayType]}</span>
        ${day.work ? '<span class="tag tag-work">Taff</span>' : ''}
      </div>
      <p class="day-info">${info.join('. ')}.</p>
      ${day.warnings.map((w) => `<p class="warning">${esc(w)}</p>`).join('')}
      ${transportSelect}
      <ul class="tasks">${day.tasks.map((t) => taskRow(t, day, weekStart)).join('')}</ul>
      <label class="switch small"><input type="checkbox" role="switch" data-work="${day.key}" ${day.work ? 'checked' : ''}>
        <span>Taff ce jour-là</span></label>
    </li>`;
}

export function renderWeek(el, { query, refresh }) {
  const data = store.get();
  const today = todayISO();
  const weekStart = mondayOf(query.get('w') || today);
  const days = planWeek(weekStart, data);
  const toggles = weekToggles(weekStart, data);
  const progress = progressOf(days);
  const times = data.weeks[weekStart]?.times || {};
  const football = data.settings.football;

  el.innerHTML = `
    <div class="week-nav">
      <a class="btn small ghost" href="#/semaine?w=${addDays(weekStart, -7)}">Précédente</a>
      <h1>Du ${fmtDate(weekStart, { day: 'numeric', month: 'short' })} au ${fmtDate(addDays(weekStart, 6), { day: 'numeric', month: 'short' })}</h1>
      <a class="btn small ghost" href="#/semaine?w=${addDays(weekStart, 7)}">Suivante</a>
    </div>
    ${toggles.stage ? '<p class="banner">Semaine de stage : le foot sera rare. Une séance sautée ne compte pas contre toi.</p>' : ''}
    <p class="muted">${progress.done} tâche${progress.done > 1 ? "s" : ""} faite${progress.done > 1 ? "s" : ""} sur ${progress.total}${progress.skipped ? `, ${progress.skipped} sautées` : ''}.</p>

    <div class="switches">
      ${switchRow('u20Match', 'Match U20 samedi', toggles.u20Match)}
      ${toggles.u20Match ? timeInput('match-u20', times['match-u20'] || football['match-u20']?.start) : ''}
      ${switchRow('seniorsMatch', 'Convoqué en seniors dimanche', toggles.seniorsMatch)}
      ${toggles.seniorsMatch ? timeInput('match-seniors', times['match-seniors'] || football['match-seniors']?.start) : ''}
      ${switchRow('tuesdayTraining', 'Entraînement mardi', toggles.tuesdayTraining)}
    </div>

    <ol class="days">
      ${days.map((d) => dayBlock(d, weekStart, d.date === today)).join('')}
    </ol>
    <section>
      <h2>Mettre la semaine dans le calendrier</h2>
      <p class="muted">Sur l'iPhone, ouvre le fichier : Calendrier propose d'ajouter les événements, avec des alarmes
        (1 h avant le foot, 30 min avant le coucher). Choisis un calendrier à part, nommé par exemple « Prépa foot » :
        tu pourras le vider facilement. Importe chaque semaine une seule fois, sinon tu auras des doublons.
        Si rien ne se passe dans l'appli installée, fais-le depuis Safari.</p>
      <button class="btn wide" data-ics>Exporter cette semaine (.ics)</button>
    </section>`;

  el.querySelector('[data-ics]').addEventListener('click', () => {
    downloadFile(`semaine-${weekStart}.ics`, buildWeekICS(days, data.settings), 'text/calendar');
  });

  el.addEventListener('change', (e) => {
    const t = e.target;
    store.update(() => {
      const week = store.week(weekStart);
      if (t.dataset.toggle) (week.toggles ??= {})[t.dataset.toggle] = t.checked;
      if (t.dataset.time) (week.times ??= {})[t.dataset.time] = t.value;
      if (t.dataset.transport) (week.transport ??= {})[t.dataset.transport] = Number(t.value);
      if (t.dataset.work) (week.work ??= {})[t.dataset.work] = t.checked;
    });
    refresh();
  });

  const findTask = (date, id) => days.find((d) => d.date === date)?.tasks.find((t) => t.id === id);
  bindTaskActions(el, findTask, refresh);
  return null;
}
