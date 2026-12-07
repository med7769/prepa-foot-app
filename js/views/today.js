// "Jour" view: what the user opens in the bus. The top of the screen answers
// "what's my day?" in a few seconds; below are the things to tick.

import * as store from '../storage.js';
import { planWeek, checklistFor } from '../planner.js';
import { todayISO, mondayOf, addDays, fmtDate, fmtTime, daysBetween } from '../dates.js';
import { esc, fmtLitres, taskRow, bindTaskActions, toast, newId } from '../ui.js';
import { DAY_TYPE_LABELS } from './week.js';
import { painAlerts } from '../pain-rules.js';

function planFor(date, data) {
  return planWeek(mondayOf(date), data).find((d) => d.date === date);
}

function timeline(day, settings) {
  const sport = day.tasks.find((t) => ['football', 'match'].includes(t.type) && t.status !== 'skipped');
  const rows = [['Lever', settings.sleep.wake]];
  if (day.morningBus) rows.push(['Bus', day.morningBus]);
  if (day.transport) rows.push(['Retour', day.transport.home]);
  if (sport) rows.push([day.match ? 'Match' : 'Foot', sport.time]);
  for (const s of day.shifts) rows.push(['Taff', s.start]);
  rows.push(['Coucher', day.bedtime]);
  rows.sort((a, b) => a[1].localeCompare(b[1])); // "HH:MM" strings sort in time order
  return `<dl class="timeline">${rows.map(([label, time]) => `
    <div><dt>${label}</dt><dd class="num">${fmtTime(time)}</dd></div>`).join('')}</dl>`;
}

function checkRow(item, checked) {
  return `
    <li class="task" data-state="${checked ? 'done' : 'todo'}">
      <button class="check" data-check="${esc(item.id)}" aria-pressed="${checked}" aria-label="Fait : ${esc(item.label)}"></button>
      <div class="task-body"><span class="task-label">${esc(item.label)}</span>
        ${item.time ? `<span class="task-meta">${fmtTime(item.time)}</span>` : ''}</div>
    </li>`;
}

function weightReminder(data, date) {
  const last = data.logs.weights.map((w) => w.date).sort().at(-1);
  if (last && daysBetween(last, date) < 7) return '';
  return `
    <form class="inline-form" data-form="weight">
      <label class="field">Pesée de la semaine (kg)
        <input name="kg" type="text" inputmode="decimal" placeholder="67,5" required></label>
      <button class="btn">Enregistrer</button>
    </form>`;
}

export function renderToday(el, { refresh }) {
  const data = store.get();
  const date = todayISO();
  const weekStart = mondayOf(date);
  const day = planFor(date, data);
  const yesterday = planFor(addDays(date, -1), data);
  const log = data.days[date] || { waterMl: 0, checks: {} };
  const water = log.waterMl || 0;
  const percent = Math.min(100, Math.round((water / day.waterTargetMl) * 100));
  const glass = data.settings.water.glassMl;

  const items = checklistFor(day, data.settings);
  const groups = [...new Set(items.map((i) => i.group))];

  el.innerHTML = `
    <h1>${fmtDate(date)}</h1>
    <p class="day-summary"><span class="tag tag-${day.dayType}">${DAY_TYPE_LABELS[day.dayType]}</span>
      ${esc(day.summary)}${day.work ? ' <span class="tag tag-work">Taff</span>' : ''}</p>
    ${timeline(day, data.settings)}
    ${day.warnings.map((w) => `<p class="warning">${esc(w)}</p>`).join('')}
    ${painAlerts(data.logs.pains, date).map((a) => `<p class="warning">${esc(a.key)} : ${esc(a.reasons[0])}.
      <a href="#/douleurs">Voir les douleurs</a></p>`).join('')}
    ${day.matchTomorrow ?'<p class="banner">Match demain : prépare ton sac ce soir et couche-toi tôt.</p>' : ''}
    <a class="btn ghost wide pain-link" href="#/douleurs/nouvelle">Noter une douleur</a>
    ${weightReminder(data, date)}

    <section>
      <h2>À faire</h2>
      ${day.tasks.length ? `<ul class="tasks">${day.tasks.map((t) => taskRow(t, day, weekStart)).join('')}</ul>`
        : '<p class="muted">Rien de prévu.</p>'}
    </section>

    <section class="water">
      <h2>Eau</h2>
      <p><strong class="num">${fmtLitres(water)}</strong> sur ${fmtLitres(day.waterTargetMl)}
        ${day.active ? '<span class="muted">(jour de foot)</span>' : ''}</p>
      <div class="gauge" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100">
        <span style="width:${percent}%"></span></div>
      <div class="water-buttons">
        <button class="btn" data-water="${glass}">+${glass} ml</button>
        <button class="btn" data-water="500">+500 ml</button>
        <button class="btn ghost" data-water="-${glass}" aria-label="Retirer ${glass} ml">−${glass}</button>
      </div>
    </section>

    ${groups.map((g) => `
      <section>
        <h2>${esc(g)}</h2>
        <ul class="tasks">${items.filter((i) => i.group === g).map((i) => checkRow(i, Boolean(log.checks?.[i.id]))).join('')}</ul>
      </section>`).join('')}

    <section>
      <h2>Sommeil</h2>
      <div class="sleep-grid">
        <label class="field">Couché hier à
          <input type="time" data-sleep="bedtime" value="${esc(log.bedtime || '')}"></label>
        <label class="field">Réveil ce matin
          <input type="time" data-sleep="wake" value="${esc(log.wake || '')}"></label>
      </div>
      <p class="muted">Objectif hier soir : ${fmtTime(yesterday.bedtime)}. Ce soir : ${fmtTime(day.bedtime)}${data.settings.sleep.notBefore ? `, pas avant ${fmtTime(data.settings.sleep.notBefore)}` : ''}.</p>
    </section>`;

  el.addEventListener('click', (e) => {
    const waterBtn = e.target.closest('[data-water]');
    if (waterBtn) {
      store.update(() => {
        const d = store.day(date);
        d.waterMl = Math.max(0, (d.waterMl || 0) + Number(waterBtn.dataset.water));
      });
      refresh();
      return;
    }
    const checkBtn = e.target.closest('[data-check]');
    if (checkBtn) {
      store.update(() => {
        const d = store.day(date);
        d.checks ??= {};
        d.checks[checkBtn.dataset.check] = !d.checks[checkBtn.dataset.check];
      });
      refresh();
    }
  });

  el.addEventListener('change', (e) => {
    const field = e.target.dataset.sleep;
    if (!field) return;
    store.update(() => { store.day(date)[field] = e.target.value; });
    toast('Enregistré');
  });

  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const kg = Number(new FormData(e.target).get('kg').replace(',', '.'));
    if (!kg || kg < 30 || kg > 200) { toast('Poids invalide'); return; }
    store.update((d) => { d.logs.weights.push({ id: newId(), date, kg }); });
    toast('Pesée enregistrée');
    refresh();
  });

  const findTask = (taskDate, id) => (taskDate === date ? day : planFor(taskDate, data))
    ?.tasks.find((t) => t.id === id);
  bindTaskActions(el, findTask, refresh);
  return null;
}
