// "Suivi" view: weight (weekly), fatigue after sessions and matches,
// cardio sessions typed by hand (Apple Watch, exercise bike), week summary.

import * as store from '../storage.js';
import { weekSummary, nextWeekFocus, dailySeries } from '../stats.js';
import { todayISO, mondayOf, addDays, fmtShort, fmtDate } from '../dates.js';
import { esc, toast, newId } from '../ui.js';
import { lineChart } from '../chart.js';
import { t, fmtNum } from '../i18n.js';

const fmtKg = (kg) => fmtNum(kg, 1);

/** Weekly recap, with links to the previous and next weeks. */
function recapSection(data, weekStart, today) {
  const s = weekSummary(weekStart, data);
  const focus = nextWeekFocus(s);
  const isCurrent = weekStart === mondayOf(today);
  const range = t('du {from} au {to}', { from: fmtDate(weekStart, { day: 'numeric', month: 'short' }), to: fmtDate(addDays(weekStart, 6), { day: 'numeric', month: 'short' }) });
  return `
    <section class="recap">
      <div class="week-nav">
        <a class="btn small ghost" href="#/suivi?w=${addDays(weekStart, -7)}">${t('Précédente')}</a>
        <h2>${isCurrent ? t('Récap de la semaine en cours') : t('Récap {range}', { range })}</h2>
        ${weekStart < mondayOf(today) ? `<a class="btn small ghost" href="#/suivi?w=${addDays(weekStart, 7)}">${t('Suivante')}</a>` : '<span></span>'}
      </div>
      ${isCurrent ? `<p class="muted">${t('{range}, encore en cours.', { range })}</p>` : ''}
      <ul class="recap-list">${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      ${focus.length ? `<h3>${t('Pour la semaine suivante')}</h3><ul class="recap-list">${focus.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
    </section>`;
}

function eveningCharts(data, today) {
  const { fatigue, sleep } = dailySeries(data, today);
  const target = data.settings.sleep.targetHours ?? 7;
  return `
    <section>
      <h2>${t('Bilans du soir sur 30 jours')}</h2>
      <p class="muted">${t('Fatigue notée chaque soir, de 1 à 10.')}</p>
      ${lineChart(fatigue, { min: 0, max: 10 })}
      <h3>${t('Heures de sommeil')}</h3>
      ${lineChart(sleep, { band: [target, target + 2], unit: 'h' })}
    </section>`;
}

function weightSection(data, today) {
  const p = data.settings.profile;
  const weights = [...data.logs.weights].sort((a, b) => a.date.localeCompare(b.date));
  const last = weights.at(-1);
  const current = last?.kg ?? p.startWeightKg;
  const remaining = p.targetWeightMinKg - current;
  return `
    <section>
      <h2>${t('Poids')}</h2>
      <p>${last ? t('{kg} le {date}', { kg: `<strong class="num">${fmtKg(last.kg)} kg</strong>`, date: fmtShort(last.date) })
        : t('Départ : {kg} kg', { kg: fmtKg(p.startWeightKg) })}.
        ${t('Objectif {min} à {max} kg', { min: fmtKg(p.targetWeightMinKg), max: fmtKg(p.targetWeightMaxKg) })}${
          remaining > 0 ? t(', encore {kg} kg à prendre', { kg: fmtKg(remaining) }) : t(', objectif atteint')}.</p>
      ${lineChart(weights.map((w) => ({ date: w.date, value: w.kg })), { band: [p.targetWeightMinKg, p.targetWeightMaxKg] })}
      <form class="entry-form" data-form="weight">
        <label class="field">${t('Date')}<input type="date" name="date" value="${today}" required></label>
        <label class="field">${t('Poids (kg)')}<input type="text" name="kg" inputmode="decimal" placeholder="${t('67,5')}" required></label>
        <button class="btn">${t('Ajouter')}</button>
      </form>
      ${historyList(weights.slice(-5).reverse(), 'weights', (w) => `${fmtShort(w.date)} : ${fmtKg(w.kg)} kg`)}
    </section>`;
}

function fatigueSection(data, today) {
  const from = addDays(today, -29);
  const sessions = data.logs.sessions.filter((s) => s.fatigue && s.date >= from);
  return `
    <section>
      <h2>${t('Fatigue après les séances')}</h2>
      <p class="muted">${t('Notée après chaque séance ou match, de 1 à 10.')}</p>
      ${lineChart(sessions.map((s) => ({ date: s.date, value: s.fatigue })), { min: 0, max: 10 })}
      ${historyList(sessions.slice(-5).reverse(), 'sessions', (s) => `${fmtShort(s.date)} : ${t(s.label)}, ${s.fatigue}/10`)}
    </section>`;
}

function cardioSection(data, today) {
  // Saved in French (like the rest of the data), shown in the chosen language.
  const types = data.circuits.filter((c) => c.group === 'Cardio').map((c) => c.name).concat('Autre');
  const weekStart = mondayOf(today);
  const cardio = [...data.logs.cardio].sort((a, b) => a.date.localeCompare(b.date));
  const weekMinutes = cardio.filter((c) => c.date >= weekStart).reduce((sum, c) => sum + (c.minutes || 0), 0);
  return `
    <section>
      <h2>${t('Cardio')}</h2>
      <p>${t('{n} min cette semaine.', { n: weekMinutes })}</p>
      <form class="entry-form cardio-form" data-form="cardio">
        <label class="field">${t('Type')}<select name="type">${types.map((type) => `<option value="${esc(type)}">${esc(t(type))}</option>`).join('')}</select></label>
        <label class="field">${t('Date')}<input type="date" name="date" value="${today}" required></label>
        <label class="field">${t('Durée (min)')}<input type="number" name="minutes" inputmode="numeric" min="1" required></label>
        <label class="field">${t('BPM moyen')}<input type="number" name="bpm" inputmode="numeric" min="40" max="220"></label>
        <label class="field">${t('Kcal')}<input type="number" name="kcal" inputmode="numeric" min="0"></label>
        <button class="btn">${t('Ajouter')}</button>
      </form>
      ${historyList(cardio.slice(-5).reverse(), 'cardio', (c) => `${fmtShort(c.date)} : ${t(c.type)}, ${c.minutes} min`
        + `${c.bpm ? `, ${c.bpm} bpm` : ''}${c.kcal ? `, ${c.kcal} kcal` : ''}`)}
    </section>`;
}

function historyList(entries, logName, describe) {
  if (!entries.length) return '';
  return `<ul class="history">${entries.map((e) => `
    <li><span>${esc(describe(e))}</span>
      ${e.id ? `<button class="btn small ghost" data-delete="${logName}" data-id="${esc(e.id)}">${t('Suppr.')}</button>` : ''}</li>`).join('')}</ul>`;
}

export function renderTracking(el, { query, refresh }) {
  const data = store.get();
  const today = todayISO();

  el.innerHTML = `

    ${recapSection(data, mondayOf(query.get('w') || today), today)}
    ${eveningCharts(data, today)}
    ${weightSection(data, today)}
    ${fatigueSection(data, today)}
    ${cardioSection(data, today)}`;

  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const num = (name) => (form.get(name) ? Number(String(form.get(name)).replace(',', '.')) : undefined);
    if (e.target.dataset.form === 'weight') {
      const kg = num('kg');
      if (!kg || kg < 30 || kg > 200) { toast(t('Poids invalide')); return; }
      store.update((d) => d.logs.weights.push({ id: newId(), date: form.get('date'), kg }));
    } else {
      store.update((d) => d.logs.cardio.push({
        id: newId(), date: form.get('date'), type: form.get('type'),
        minutes: num('minutes'), bpm: num('bpm'), kcal: num('kcal'),
      }));
    }
    toast(t('Enregistré'));
    refresh();
  });

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-delete]');
    if (!btn || !confirm(t('Supprimer cette entrée ?'))) return;
    store.update((d) => {
      d.logs[btn.dataset.delete] = d.logs[btn.dataset.delete].filter((x) => x.id !== btn.dataset.id);
    });
    refresh();
  });
  return null;
}
