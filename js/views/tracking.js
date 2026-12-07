// "Suivi" view: weight (weekly), fatigue after sessions and matches,
// cardio sessions typed by hand (Apple Watch, exercise bike), week summary.

import * as store from '../storage.js';
import { planWeek, progressOf } from '../planner.js';
import { todayISO, mondayOf, addDays, fmtShort } from '../dates.js';
import { esc, toast, newId } from '../ui.js';
import { lineChart } from '../chart.js';

const SKIP_LABELS = { fatigue: 'fatigue', transport: 'transport', douleur: 'douleur', taff: 'taff ou cours', autre: 'autre' };

const fmtKg = (kg) => kg.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

function weekSection(data, today) {
  const days = planWeek(mondayOf(today), data);
  const progress = progressOf(days);
  const skipped = days.flatMap((d) => d.tasks).filter((t) => t.status === 'skipped');
  const reasons = skipped.map((t) => SKIP_LABELS[t.reason] || t.reason);
  return `
    <section>
      <h2>Cette semaine</h2>
      <p><strong class="num">${progress.done}</strong> tâche${progress.done > 1 ? "s" : ""} faite${progress.done > 1 ? "s" : ""} sur ${progress.total}.
        ${skipped.length ? `${skipped.length} sautée${skipped.length > 1 ? 's' : ''} (${esc(reasons.join(', '))}).` : ''}</p>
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
      <h2>Poids</h2>
      <p>${last ? `<strong class="num">${fmtKg(last.kg)} kg</strong> le ${fmtShort(last.date)}` : `Départ : ${fmtKg(p.startWeightKg)} kg`}.
        Objectif ${fmtKg(p.targetWeightMinKg)} à ${fmtKg(p.targetWeightMaxKg)} kg${remaining > 0 ? `, encore ${fmtKg(remaining)} kg à prendre` : ', objectif atteint'}.</p>
      ${lineChart(weights.map((w) => ({ date: w.date, value: w.kg })), { band: [p.targetWeightMinKg, p.targetWeightMaxKg] })}
      <form class="entry-form" data-form="weight">
        <label class="field">Date<input type="date" name="date" value="${today}" required></label>
        <label class="field">Poids (kg)<input type="text" name="kg" inputmode="decimal" placeholder="67,5" required></label>
        <button class="btn">Ajouter</button>
      </form>
      ${historyList(weights.slice(-5).reverse(), 'weights', (w) => `${fmtShort(w.date)} : ${fmtKg(w.kg)} kg`)}
    </section>`;
}

function fatigueSection(data, today) {
  const from = addDays(today, -29);
  const sessions = data.logs.sessions.filter((s) => s.fatigue && s.date >= from);
  return `
    <section>
      <h2>Fatigue sur 30 jours</h2>
      <p class="muted">Notée après chaque séance ou match, de 1 à 10.</p>
      ${lineChart(sessions.map((s) => ({ date: s.date, value: s.fatigue })), { min: 0, max: 10 })}
      ${historyList(sessions.slice(-5).reverse(), 'sessions', (s) => `${fmtShort(s.date)} : ${s.label}, ${s.fatigue}/10`)}
    </section>`;
}

function cardioSection(data, today) {
  const types = data.circuits.filter((c) => c.group === 'Cardio').map((c) => c.name).concat('Autre');
  const weekStart = mondayOf(today);
  const cardio = [...data.logs.cardio].sort((a, b) => a.date.localeCompare(b.date));
  const weekMinutes = cardio.filter((c) => c.date >= weekStart).reduce((sum, c) => sum + (c.minutes || 0), 0);
  return `
    <section>
      <h2>Cardio</h2>
      <p>${weekMinutes} min cette semaine.</p>
      <form class="entry-form cardio-form" data-form="cardio">
        <label class="field">Type<select name="type">${types.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label>
        <label class="field">Date<input type="date" name="date" value="${today}" required></label>
        <label class="field">Durée (min)<input type="number" name="minutes" inputmode="numeric" min="1" required></label>
        <label class="field">BPM moyen<input type="number" name="bpm" inputmode="numeric" min="40" max="220"></label>
        <label class="field">Kcal<input type="number" name="kcal" inputmode="numeric" min="0"></label>
        <button class="btn">Ajouter</button>
      </form>
      ${historyList(cardio.slice(-5).reverse(), 'cardio', (c) => `${fmtShort(c.date)} : ${c.type}, ${c.minutes} min`
        + `${c.bpm ? `, ${c.bpm} bpm` : ''}${c.kcal ? `, ${c.kcal} kcal` : ''}`)}
    </section>`;
}

function historyList(entries, logName, describe) {
  if (!entries.length) return '';
  return `<ul class="history">${entries.map((e) => `
    <li><span>${esc(describe(e))}</span>
      ${e.id ? `<button class="btn small ghost" data-delete="${logName}" data-id="${esc(e.id)}">Suppr.</button>` : ''}</li>`).join('')}</ul>`;
}

export function renderTracking(el, { refresh }) {
  const data = store.get();
  const today = todayISO();

  el.innerHTML = `
    <h1>Suivi</h1>
    ${weekSection(data, today)}
    ${weightSection(data, today)}
    ${fatigueSection(data, today)}
    ${cardioSection(data, today)}`;

  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const num = (name) => (form.get(name) ? Number(String(form.get(name)).replace(',', '.')) : undefined);
    if (e.target.dataset.form === 'weight') {
      const kg = num('kg');
      if (!kg || kg < 30 || kg > 200) { toast('Poids invalide'); return; }
      store.update((d) => d.logs.weights.push({ id: newId(), date: form.get('date'), kg }));
    } else {
      store.update((d) => d.logs.cardio.push({
        id: newId(), date: form.get('date'), type: form.get('type'),
        minutes: num('minutes'), bpm: num('bpm'), kcal: num('kcal'),
      }));
    }
    toast('Enregistré');
    refresh();
  });

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-delete]');
    if (!btn || !confirm('Supprimer cette entrée ?')) return;
    store.update((d) => {
      d.logs[btn.dataset.delete] = d.logs[btn.dataset.delete].filter((x) => x.id !== btn.dataset.id);
    });
    refresh();
  });
  return null;
}
