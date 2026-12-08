// "Jour" view: what the user opens in the bus. The top of the screen answers
// "what's my day?" in a few seconds; below are the things to tick.

import * as store from '../storage.js';
import { planWeek, checklistFor } from '../planner.js';
import { todayISO, mondayOf, addDays, fmtDate, fmtTime, daysBetween } from '../dates.js';
import { esc, fmtLitres, taskRow, bindTaskActions, toast, newId } from '../ui.js';
import { DAY_TYPE_LABELS } from './week.js';
import { painAlerts } from '../pain-rules.js';
import { SORENESS_LABELS, MOOD_LABELS } from '../adapt.js';
import { t } from '../i18n.js';

function planFor(date, data) {
  return planWeek(mondayOf(date), data).find((d) => d.date === date);
}

/** The day as a list of timed events (like an agenda): time on the left, what on the right. */
function agenda(day, settings) {
  const sport = day.tasks.find((t) => ['football', 'match'].includes(t.type) && t.status !== 'skipped');
  const rows = [{ time: settings.sleep.wake, title: t('Lever') }];
  if (day.morningBus) rows.push({ time: day.morningBus, title: t(day.leaveLabel || 'Bus du matin') });
  for (const b of day.busy) {
    rows.push({ time: b.start, title: t(b.kind === 'travail' ? 'Travail' : 'Cours'), sub: t("jusqu'à {time}", { time: fmtTime(b.end) }), kind: b.kind === 'travail' ? 'work' : '' });
  }
  for (const s of day.shifts) rows.push({ time: s.start, title: t('Taff'), sub: t("jusqu'à {time}", { time: fmtTime(s.end) }), kind: 'work' });
  if (day.transport) rows.push({ time: day.transport.home, title: t('Retour à la maison'), sub: t(day.transport.label) });
  if (sport) {
    rows.push({ time: sport.time, title: sport.label, sub: sport.end ? t("jusqu'à {time}", { time: fmtTime(sport.end) }) : '', kind: day.match ? 'match' : 'training' });
  }
  // Sessions with a time (prépa made with the questionnaire).
  for (const task of day.tasks.filter((x) => x.time && x !== sport && x.status !== 'skipped' && !['football', 'match'].includes(x.type))) {
    rows.push({ time: task.time, title: task.label, sub: task.duration ? t('{n} min', { n: task.duration }) : '', kind: 'training' });
  }
  rows.push({ time: day.bedtime, title: t('Coucher'), sub: day.matchTomorrow ? t('match demain') : '' });
  rows.sort((a, b) => a.time.localeCompare(b.time)); // "HH:MM" strings sort in time order
  return `<ol class="agenda">${rows.map((r) => `
    <li class="agenda-row${r.kind ? ` is-${r.kind}` : ''}">
      <span class="agenda-time num">${fmtTime(r.time)}</span>
      <span class="agenda-what"><strong>${esc(r.title)}</strong>${r.sub ? `<span class="muted">${esc(r.sub)}</span>` : ''}</span>
    </li>`).join('')}</ol>`;
}

const PANELS = [['programme', 'Programme'], ['routine', 'Routine'], ['bilan', 'Bilan']]; // labels go through t()

function checkRow(item, checked) {
  return `
    <li class="task" data-state="${checked ? 'done' : 'todo'}">
      <button class="check" data-check="${esc(item.id)}" aria-pressed="${checked}" aria-label="${esc(t('Fait : {label}', { label: item.label }))}"></button>
      <div class="task-body"><span class="task-label">${esc(item.label)}</span>
        ${item.time ? `<span class="task-meta">${fmtTime(item.time)}</span>` : ''}</div>
    </li>`;
}

const nowHHMM = () => new Date().toTimeString().slice(0, 5);

function choiceRow(field, options, selected, columns) {
  return `
    <div class="pick">
      <div class="choice-grid" style="--cols:${columns}">
        ${options.map(([value, label]) => `<button type="button" class="btn ghost" data-evening="${field}" data-value="${value}"
          aria-pressed="${selected === value}">${esc(label)}</button>`).join('')}
      </div>
    </div>`;
}

function savedText(savedAt, what) {
  // Two sets of sentences, because "bilan" and "journée" do not agree the same way in French.
  const day = what === 'Journée';
  if (!savedAt) return t(day ? 'Journée pas encore enregistrée.' : 'Bilan pas encore enregistré.');
  if (savedAt === 'auto') return t(day ? 'Journée enregistrée automatiquement à minuit.' : 'Bilan enregistré automatiquement à minuit.');
  return t(day ? 'Journée enregistrée à {time}.' : 'Bilan enregistré à {time}.', { time: fmtTime(savedAt) });
}

function eveningSection(evening = {}) {
  return `
    <section id="bilan" class="evening">
      <h2>${t('Bilan du soir')}</h2>
      <p class="muted">${t("Deux secondes avant de dormir : demain s'adapte à ta réponse.")}</p>
      <h3>${t('Fatigue')}</h3>
      ${choiceRow('fatigue', Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]), evening.fatigue, 5)}
      <h3>${t('Courbatures')}</h3>
      ${choiceRow('soreness', SORENESS_LABELS.map((l, i) => [i, t(l)]), evening.soreness, 4)}
      <h3>${t('Moral')}</h3>
      ${choiceRow('mood', Object.entries(MOOD_LABELS).map(([v, l]) => [Number(v), t(l)]), evening.mood, 3)}
      <label class="field">${t('Note (facultatif)')}
        <textarea data-evening-note rows="2" placeholder="${esc(t('Ex. jambes lourdes après le bus'))}">${esc(evening.note || '')}</textarea></label>
      <button class="btn big" data-save-evening ${evening.fatigue ? '' : 'disabled'}>${t('Enregistrer mon bilan')}</button>
      <p class="muted save-status">${savedText(evening.savedAt, 'Bilan')}</p>
    </section>`;
}

function weightReminder(data, date) {
  const last = data.logs.weights.map((w) => w.date).sort().at(-1);
  if (last && daysBetween(last, date) < 7) return '';
  return `
    <form class="inline-form" data-form="weight">
      <label class="field">${t('Pesée de la semaine (kg)')}
        <input name="kg" type="text" inputmode="decimal" placeholder="${t('67,5')}" required></label>
      <button class="btn">${t('Enregistrer')}</button>
    </form>`;
}

export function renderToday(el, { query, refresh }) {
  const data = store.get();
  const date = todayISO();
  const weekStart = mondayOf(date);
  const day = planFor(date, data);
  const yesterday = planFor(addDays(date, -1), data);
  const log = data.days[date] || { waterMl: 0, checks: {} };
  const water = log.waterMl || 0;
  const percent = Math.min(100, Math.round((water / day.waterTargetMl) * 100));
  const glass = data.settings.water.glassMl;

  // After 20:00, remind the evening check-in until it is saved.
  const eveningDue = nowHHMM() >= '20:00' && !log.evening?.savedAt;
  const items = checklistFor(day, data.settings);
  const groups = [...new Set(items.map((i) => i.group))];

  // Counts shown on the segment buttons, like the unread count in a team app.
  const tasksLeft = day.tasks.filter((t) => t.status === 'todo' && t.type !== 'rest').length;
  const checksLeft = items.filter((i) => !log.checks?.[i.id]).length;
  const counts = { programme: tasksLeft, routine: checksLeft, bilan: log.evening?.savedAt ? 0 : '' };
  const active = PANELS.some(([id]) => id === query.get('v')) ? query.get('v') : 'programme';
  const panel = (id, html) => `<div class="panel${id === active ? ' is-active' : ''}" data-panel="${id}">${html}</div>`;

  el.innerHTML = `
    <div class="day-head-today">
      <h1>${fmtDate(date)}</h1>
      <p class="day-summary"><span class="tag tag-${day.dayType}">${t(DAY_TYPE_LABELS[day.dayType])}</span>
        ${esc(day.summary)}${day.work ? ` <span class="tag tag-work">${t('Taff')}</span>` : ''}</p>
    </div>

    <nav class="segments" aria-label="${t('Parties de la journée')}">
      ${PANELS.map(([id, label]) => `<a href="#/jour?v=${id}" ${id === active ? 'aria-current="page"' : ''}>${t(label)}${
        counts[id] ? ` <span class="badge">${counts[id]}</span>` : ''}</a>`).join('')}
    </nav>

    <div class="panels">
    ${panel('programme', `
      ${day.warnings.map((w) => `<p class="warning">${esc(w)}</p>`).join('')}
      ${painAlerts(data.logs.pains, date).map((a) => `<p class="warning">${esc(a.key)} : ${esc(a.reasons[0])}.
        <a href="#/douleurs">${t('Voir les douleurs')}</a></p>`).join('')}
      ${eveningDue ? `<a class="btn ghost wide reminder" href="#/jour?v=bilan">${t("Ton bilan du soir n'est pas encore enregistré")}</a>` : ''}
      ${agenda(day, data.settings)}
      ${day.adaptation.notes.length ? `<div class="banner adapt"><strong>${t("Adapté selon ton bilan d'hier")}</strong>
        ${day.adaptation.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
      ${day.matchTomorrow ? `<p class="banner">${t('Match demain : prépare ton sac ce soir et couche-toi tôt.')}</p>` : ''}
      ${day.key === 'mon' ? `<a class="btn ghost wide" href="#/suivi?w=${addDays(weekStart, -7)}">${t('Récap de la semaine dernière')}</a>` : ''}

      <section>
        <h2>${t('À faire')}</h2>
        ${day.tasks.length ? `<ul class="tasks">${day.tasks.map((task) => taskRow(task, day, weekStart)).join('')}</ul>`
          : `<p class="muted">${t('Rien de prévu.')}</p>`}
      </section>`)}

    ${panel('routine', `
    <section class="water">
      <h2>${t('Eau')}</h2>
      <p>${t('{now} sur {target}', { now: `<strong class="num">${fmtLitres(water)}</strong>`, target: fmtLitres(day.waterTargetMl) })}
        ${day.active ? `<span class="muted">${t('(jour de foot)')}</span>` : ''}</p>
      <div class="gauge" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100">
        <span style="width:${percent}%"></span></div>
      <div class="water-buttons">
        <button class="btn" data-water="${glass}">+${glass} ml</button>
        <button class="btn" data-water="500">+500 ml</button>
        <button class="btn ghost" data-water="-${glass}" aria-label="${t('Retirer {n} ml', { n: glass })}">−${glass}</button>
      </div>
    </section>

    ${groups.map((g) => `
      <section>
        <h2>${esc(g)}</h2>
        <ul class="tasks">${items.filter((i) => i.group === g).map((i) => checkRow(i, Boolean(log.checks?.[i.id]))).join('')}</ul>
      </section>`).join('')}

    <section>
      <h2>${t('Sommeil')}</h2>
      <div class="sleep-grid">
        <label class="field">${t('Couché hier à')}
          <input type="time" data-sleep="bedtime" value="${esc(log.bedtime || '')}"></label>
        <label class="field">${t('Réveil ce matin')}
          <input type="time" data-sleep="wake" value="${esc(log.wake || '')}"></label>
      </div>
      <p class="muted">${t('Objectif hier soir : {last}. Ce soir : {tonight}', { last: fmtTime(yesterday.bedtime), tonight: fmtTime(day.bedtime) })}${
        data.settings.sleep.notBefore ? t(', pas avant {time}', { time: fmtTime(data.settings.sleep.notBefore) }) : ''}.</p>
    </section>
    ${weightReminder(data, date) ? `<section><h2>${t('Pesée')}</h2>${weightReminder(data, date)}</section>` : ''}`)}

    ${panel('bilan', `
    ${eveningSection(log.evening)}`)}
    </div>

    <!-- Outside the panels: the save button is under every tab, on phone and PC. -->
    <section class="save-day">
      <button class="btn big" data-save-day>${t('Enregistrer ma journée')}</button>
      <p class="muted save-status">${savedText(log.savedAt, 'Journée')}
        ${t("Tout ce que tu coches est déjà gardé au fur et à mesure ; ce bouton valide aussi ce qui est en cours de saisie. À minuit, la journée est enregistrée toute seule et l'appli passe au lendemain.")}</p>
    </section>`;

  /** Saves what is typed but not yet validated (time fields, note, weight). */
  function flushInputs() {
    store.update((d) => {
      const dayLog = store.day(date);
      el.querySelectorAll('[data-sleep]').forEach((input) => {
        if (input.value) dayLog[input.dataset.sleep] = input.value;
      });
      const note = el.querySelector('[data-evening-note]')?.value.trim();
      if (note !== undefined && (note || dayLog.evening)) (dayLog.evening ??= {}).note = note;
      const kgInput = el.querySelector('[data-form="weight"] input[name="kg"]');
      const kg = kgInput && Number(kgInput.value.replace(',', '.'));
      if (kg >= 30 && kg <= 200) d.logs.weights.push({ id: newId(), date, kg });
    });
  }

  el.addEventListener('click', (e) => {
    const choice = e.target.closest('[data-evening]');
    if (choice) {
      store.update(() => {
        const evening = (store.day(date).evening ??= {});
        evening[choice.dataset.evening] = Number(choice.dataset.value);
        evening.note = el.querySelector('[data-evening-note]').value.trim();
        evening.savedAt = null; // changed since the last save
      });
      refresh();
      return;
    }
    if (e.target.closest('[data-save-evening]')) {
      flushInputs();
      store.update(() => { store.day(date).evening.savedAt = nowHHMM(); });
      toast(t('Bilan enregistré. Bonne nuit'));
      refresh();
      return;
    }
    if (e.target.closest('[data-save-day]')) {
      flushInputs();
      store.update(() => { store.day(date).savedAt = nowHHMM(); });
      toast(t('Journée enregistrée à {time}.', { time: fmtTime(nowHHMM()) }));
      refresh();
      return;
    }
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
    toast(t('Enregistré'));
  });

  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const kg = Number(new FormData(e.target).get('kg').replace(',', '.'));
    if (!kg || kg < 30 || kg > 200) { toast(t('Poids invalide')); return; }
    store.update((d) => { d.logs.weights.push({ id: newId(), date, kg }); });
    toast(t('Pesée enregistrée'));
    refresh();
  });

  const findTask = (taskDate, id) => (taskDate === date ? day : planFor(taskDate, data))
    ?.tasks.find((task) => task.id === id);
  bindTaskActions(el, findTask, refresh);
  return null;
}
