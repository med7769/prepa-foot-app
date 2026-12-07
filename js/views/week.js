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

function dayBlock(day, weekStart, isToday, isOpen) {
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

  const real = day.tasks.filter((t) => t.type !== 'rest');
  const done = real.filter((t) => t.status === 'done').length;
  const sport = day.tasks.find((t) => ['football', 'match'].includes(t.type));
  const title = sport ? `${sport.label}${sport.time ? ` à ${fmtTime(sport.time)}` : ''}`
    : real.length ? 'Jour sans foot' : DAY_TYPE_LABELS[day.dayType];

  // A row like a team-app event: date block, title, one line of details.
  // Tapping it opens the day (tasks, transport, Taff switch). Today is open by default.
  return `
    <li class="day-row is-${day.dayType}${isToday ? ' is-today' : ''}" id="d-${day.date}">
      <details data-day="${day.date}" ${isOpen ? 'open' : ''}>
        <summary>
          <span class="date-block"><span>${fmtDate(day.date, { weekday: 'short' }).replace('.', '')}</span>
            <strong class="num">${fmtDate(day.date, { day: 'numeric' })}</strong></span>
          <span class="day-row-text">
            <strong>${esc(title)}</strong>
            <span class="muted">${esc(info.join(', '))}</span>
            ${day.warnings.length ? `<span class="warning">${day.warnings.length} alerte${day.warnings.length > 1 ? 's' : ''}</span>` : ''}
          </span>
          <span class="day-row-count num${real.length && done === real.length ? ' is-done' : ''}">${real.length ? `${done}/${real.length}` : ''}</span>
        </summary>
        <div class="day-row-body">
          ${day.warnings.map((w) => `<p class="warning">${esc(w)}</p>`).join('')}
          ${transportSelect}
          <ul class="tasks">${day.tasks.map((t) => taskRow(t, day, weekStart)).join('')}</ul>
          <label class="switch small"><input type="checkbox" role="switch" data-work="${day.key}" ${day.work ? 'checked' : ''}>
            <span>Taff ce jour-là</span></label>
        </div>
      </details>
    </li>`;
}

// Which days are unfolded, kept while the screen re-renders after a tick.
const openDays = {};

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
      <a class="round" href="#/semaine?w=${addDays(weekStart, -7)}" aria-label="Semaine précédente"><svg class="icon"><use href="#i-prev"/></svg></a>
      <div>
        <h1>Du ${fmtDate(weekStart, { day: 'numeric', month: 'short' })} au ${fmtDate(addDays(weekStart, 6), { day: 'numeric', month: 'short' })}</h1>
        <p class="muted">${progress.done} tâche${progress.done > 1 ? 's' : ''} faite${progress.done > 1 ? 's' : ''} sur ${progress.total}${progress.skipped ? `, ${progress.skipped} sautée${progress.skipped > 1 ? 's' : ''}` : ''}</p>
      </div>
      <a class="round" href="#/semaine?w=${addDays(weekStart, 7)}" aria-label="Semaine suivante"><svg class="icon"><use href="#i-next"/></svg></a>
    </div>
    ${weekStart !== mondayOf(today) ? `<a class="btn small ghost back-today" href="#/semaine">Revenir à cette semaine</a>` : ''}
    ${toggles.stage ? '<p class="banner">Semaine de stage : le foot sera rare. Une séance sautée ne compte pas contre toi.</p>' : ''}

    <details class="switches" data-day="switches" ${openDays.switches ? 'open' : ''}>
      <summary>Matchs et entraînements de la semaine</summary>
      ${switchRow('u20Match', 'Match U20 samedi', toggles.u20Match)}
      ${toggles.u20Match ? timeInput('match-u20', times['match-u20'] || football['match-u20']?.start) : ''}
      ${switchRow('seniorsMatch', 'Convoqué en seniors dimanche', toggles.seniorsMatch)}
      ${toggles.seniorsMatch ? timeInput('match-seniors', times['match-seniors'] || football['match-seniors']?.start) : ''}
      ${switchRow('tuesdayTraining', 'Entraînement mardi', toggles.tuesdayTraining)}
    </details>

    <ol class="days">
      ${days.map((d) => dayBlock(d, weekStart, d.date === today, openDays[d.date] ?? d.date === today)).join('')}
    </ol>
    <section>
      <h2>Mettre la semaine dans le calendrier</h2>
      <p class="muted">Sur l'iPhone, le menu de partage s'ouvre : choisis Calendrier (ou enregistre dans Fichiers puis ouvre le fichier). Calendrier propose d'ajouter les événements, avec des alarmes
        (1 h avant le foot, 30 min avant le coucher). Choisis un calendrier à part, nommé par exemple « Prépa foot » :
        tu pourras le vider facilement. Importe chaque semaine une seule fois, sinon tu auras des doublons.
</p>
      <button class="btn wide" data-ics>Exporter cette semaine (.ics)</button>
    </section>`;

  el.querySelector('[data-ics]').addEventListener('click', () => {
    downloadFile(`semaine-${weekStart}.ics`, buildWeekICS(days, data.settings), 'text/calendar');
  });

  // 'toggle' does not bubble, so listen in the capture phase.
  el.addEventListener('toggle', (e) => {
    if (e.target.dataset.day) openDays[e.target.dataset.day] = e.target.open;
  }, true);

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
