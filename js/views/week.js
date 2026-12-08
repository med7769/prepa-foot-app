// "Semaine" view: the 7 days, the week switches and the tasks to tick.

import * as store from '../storage.js';
import { planWeek, weekToggles, progressOf, switchesOf } from '../planner.js';
import { addDays, mondayOf, todayISO, fmtDate, fmtTime, DAY_NAMES } from '../dates.js';
import { esc, taskRow, bindTaskActions, downloadFile } from '../ui.js';
import { buildWeekICS } from '../ics.js';
import { t, tn } from '../i18n.js';

// In French; shown with t().
export const DAY_TYPE_LABELS = {
  match: 'Match', training: 'Entraînement', recovery: 'Récup', rest: 'Repos',
};

function switchRow(name, label, checked) {
  return `
    <label class="switch">
      <input type="checkbox" role="switch" data-toggle="${name}" ${checked ? 'checked' : ''}>
      <span>${esc(t(label))}</span>
    </label>`;
}

function timeInput(slot, value) {
  return `<label class="inline-field">${t('Heure')}
    <input type="time" data-time="${slot}" value="${esc(value)}"></label>`;
}

function dayBlock(day, weekStart, isToday, isOpen) {
  const info = [];
  for (const b of day.busy) {
    info.push(t(b.kind === 'travail' ? 'Travail {from} à {to}' : 'Cours {from} à {to}', { from: fmtTime(b.start), to: fmtTime(b.end) }));
  }
  for (const s of day.shifts) info.push(t('Taff {from} à {to}', { from: fmtTime(s.start), to: fmtTime(s.end) }));
  if (day.transport) info.push(t('Retour {time}', { time: fmtTime(day.transport.home) }));
  info.push(t('Coucher {time}', { time: fmtTime(day.bedtime) }));
  const transportSelect = day.transportOptions.length > 1 ? `
    <label class="inline-field">${t('Retour')}
      <select data-transport="${day.key}">
        ${day.transportOptions.map((option, i) => `<option value="${i}" ${i === day.transportIndex ? 'selected' : ''}>
          ${esc(t(option.label))}, ${fmtTime(option.home)}</option>`).join('')}
      </select>
    </label>` : '';

  const real = day.tasks.filter((task) => task.type !== 'rest');
  const done = real.filter((task) => task.status === 'done').length;
  // Title: the club slot, else the session of the day, else the first task with a time.
  const sport = day.tasks.find((task) => ['football', 'match'].includes(task.type)) || day.session
    || real.find((task) => task.time && task.status !== 'skipped');
  const hasClub = Object.keys(store.get().settings.football || {}).length > 0;
  const title = sport ? (sport.time ? t('{label} à {time}', { label: t(sport.label), time: fmtTime(sport.time) }) : t(sport.label))
    : t(real.length && hasClub ? 'Jour sans foot' : DAY_TYPE_LABELS[day.dayType]);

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
            ${day.warnings.length ? `<span class="warning">${tn(day.warnings.length, '{n} alerte', '{n} alertes')}</span>` : ''}
          </span>
          <span class="day-row-count num${real.length && done === real.length ? ' is-done' : ''}">${real.length ? `${done}/${real.length}` : ''}</span>
        </summary>
        <div class="day-row-body">
          ${day.warnings.map((w) => `<p class="warning">${esc(w)}</p>`).join('')}
          ${transportSelect}
          <ul class="tasks">${day.tasks.map((task) => taskRow(task, day, weekStart)).join('')}</ul>
          <label class="switch small"><input type="checkbox" role="switch" data-work="${day.key}" ${day.work ? 'checked' : ''}>
            <span>${t('Taff ce jour-là')}</span></label>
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
  const football = data.settings.football || {};
  const switches = switchesOf(data.settings);

  el.innerHTML = `
    <div class="week-nav">
      <a class="round" href="#/semaine?w=${addDays(weekStart, -7)}" aria-label="${t('Semaine précédente')}"><svg class="icon"><use href="#i-prev"/></svg></a>
      <div>
        <h1>${t('Du {from} au {to}', { from: fmtDate(weekStart, { day: 'numeric', month: 'short' }), to: fmtDate(addDays(weekStart, 6), { day: 'numeric', month: 'short' }) })}</h1>
        <p class="muted">${t('{done} sur {total}', { done: tn(progress.done, '{n} tâche faite', '{n} tâches faites'), total: progress.total })}${
          progress.skipped ? `, ${tn(progress.skipped, '{n} sautée', '{n} sautées')}` : ''}</p>
      </div>
      <a class="round" href="#/semaine?w=${addDays(weekStart, 7)}" aria-label="${t('Semaine suivante')}"><svg class="icon"><use href="#i-next"/></svg></a>
    </div>
    ${weekStart !== mondayOf(today) ? `<a class="btn small ghost back-today" href="#/semaine">${t('Revenir à cette semaine')}</a>` : ''}
    ${toggles.stage ? `<p class="banner">${t('Semaine de stage : le foot sera rare. Une séance sautée ne compte pas contre toi.')}</p>` : ''}

    ${switches.length ? `<details class="switches" data-day="switches" ${openDays.switches ? 'open' : ''}>
      <summary>${t('Matchs et entraînements de la semaine')}</summary>
      ${switches.map((s) => `
        ${switchRow(s.id, s.day ? `${t(s.label)}, ${t(DAY_NAMES[s.day]).toLowerCase()}` : s.label, toggles[s.id])}
        ${s.slot && toggles[s.id] ? timeInput(s.slot, times[s.slot] || football[s.slot]?.start) : ''}`).join('')}
    </details>` : ''}

    <ol class="days">
      ${days.map((d) => dayBlock(d, weekStart, d.date === today, openDays[d.date] ?? d.date === today)).join('')}
    </ol>
    <section>
      <h2>${t('Mettre la semaine dans le calendrier')}</h2>
      <p class="muted">${t("Sur l'iPhone, le menu de partage s'ouvre : choisis Calendrier (ou enregistre dans Fichiers puis ouvre le fichier). Calendrier propose d'ajouter les événements, avec des alarmes (1 h avant le foot, 30 min avant le coucher). Choisis un calendrier à part, nommé par exemple « Prépa foot » : tu pourras le vider facilement. Importe chaque semaine une seule fois, sinon tu auras des doublons.")}</p>
      <button class="btn wide" data-ics>${t('Exporter cette semaine (.ics)')}</button>
    </section>`;

  el.querySelector('[data-ics]').addEventListener('click', () => {
    downloadFile(`semaine-${weekStart}.ics`, buildWeekICS(days, data.settings), 'text/calendar');
  });

  // 'toggle' does not bubble, so listen in the capture phase.
  el.addEventListener('toggle', (e) => {
    if (e.target.dataset.day) openDays[e.target.dataset.day] = e.target.open;
  }, true);

  el.addEventListener('change', (e) => {
    const input = e.target;
    store.update(() => {
      const week = store.week(weekStart);
      if (input.dataset.toggle) (week.toggles ??= {})[input.dataset.toggle] = input.checked;
      if (input.dataset.time) (week.times ??= {})[input.dataset.time] = input.value;
      if (input.dataset.transport) (week.transport ??= {})[input.dataset.transport] = Number(input.value);
      if (input.dataset.work) (week.work ??= {})[input.dataset.work] = input.checked;
    });
    refresh();
  });

  const findTask = (date, id) => days.find((d) => d.date === date)?.tasks.find((task) => task.id === id);
  bindTaskActions(el, findTask, refresh);
  return null;
}
