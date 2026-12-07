// "Douleurs" view: quick entry (taps only, under 20 seconds), history with
// alerts, and a 30-day summary to copy for the osteopath or the doctor.

import * as store from '../storage.js';
import { todayISO, addDays, fmtShort } from '../dates.js';
import { esc, toast, newId } from '../ui.js';
import { ZONES, MOMENTS, painAlerts, painSummary, painKey } from '../pain-rules.js';

const DISCLAIMER = `L'appli ne fait aucun diagnostic. Si une douleur te fait boiter, gonfle,
  t'empêche de dormir ou de jouer, consulte sans attendre.`;

function choiceGroup(name, options, columns) {
  return `
    <fieldset class="pick" data-group="${name}">
      <div class="choice-grid" style="--cols:${columns}">
        ${options.map(([value, label]) => `<button type="button" class="btn ghost" data-value="${esc(value)}" aria-pressed="false">${esc(label)}</button>`).join('')}
      </div>
    </fieldset>`;
}

function renderForm(el) {
  const pick = { zone: null, side: null, moment: null, intensity: null };
  el.innerHTML = `
    <h1>Nouvelle douleur</h1>
    <h2>Où ?</h2>
    ${choiceGroup('zone', ZONES.map((z) => [z, z]), 3)}
    <h2>Quel côté ?</h2>
    ${choiceGroup('side', [['G', 'Gauche'], ['D', 'Droit'], ['GD', 'Les deux']], 3)}
    <h2>Quand ?</h2>
    ${choiceGroup('moment', [['debut', 'Début'], ['pendant', 'Pendant'], ['fin', 'Fin'], ['apres', 'Après']], 4)}
    <h2>Intensité, de 0 à 10</h2>
    ${choiceGroup('intensity', Array.from({ length: 11 }, (_, i) => [String(i), String(i)]), 6)}
    <label class="field">Note (facultatif)
      <textarea name="note" rows="2" placeholder="Ex. après les sprints, sur terrain synthétique"></textarea></label>
    <button class="btn big" data-save disabled>Enregistrer</button>
    <a class="btn ghost wide" href="#/douleurs">Annuler</a>`;

  const saveBtn = el.querySelector('[data-save]');
  el.addEventListener('click', (e) => {
    const option = e.target.closest('.pick button');
    if (option) {
      const group = option.closest('.pick');
      group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === option)));
      pick[group.dataset.group] = option.dataset.value;
      saveBtn.disabled = Object.values(pick).some((v) => v === null);
      return;
    }
    if (e.target === saveBtn) {
      const now = new Date();
      store.update((d) => d.logs.pains.push({
        id: newId(),
        date: todayISO(),
        time: now.toTimeString().slice(0, 5),
        zone: pick.zone,
        side: pick.side,
        moment: pick.moment,
        intensity: Number(pick.intensity),
        note: el.querySelector('textarea').value.trim(),
      }));
      toast('Douleur enregistrée');
      location.hash = '#/douleurs';
    }
  });
}

function renderSummary(el) {
  const text = painSummary(store.get(), todayISO());
  el.innerHTML = `
    <h1>Résumé pour l'ostéo ou le médecin</h1>
    <p class="muted">30 derniers jours. Copie-le et envoie-le, ou montre l'écran en consultation.</p>
    <textarea class="summary" readonly rows="18">${esc(text)}</textarea>
    <button class="btn big" data-copy>Copier le texte</button>
    <a class="btn ghost wide" href="#/douleurs">Retour</a>`;
  el.querySelector('[data-copy]').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast('Texte copié');
    } catch {
      const area = el.querySelector('textarea');
      area.select();
      toast('Sélectionné : copie-le avec le menu');
    }
  });
}

function renderList(el, refresh) {
  const data = store.get();
  const today = todayISO();
  const alerts = painAlerts(data.logs.pains, today);
  const recent = data.logs.pains
    .filter((p) => p.date >= addDays(today, -29))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

  el.innerHTML = `
    <h1>Douleurs</h1>
    <a class="btn big" href="#/douleurs/nouvelle">Noter une douleur</a>
    ${alerts.map((a) => `
      <div class="alert">
        <p><strong>${esc(a.key)}</strong> : ${esc(a.reasons.join(', '))}.</p>
        <p>Parles-en à ton ostéo ou à ton médecin. Le résumé ci-dessous peut l'aider.</p>
      </div>`).join('')}
    <section>
      <h2>30 derniers jours</h2>
      ${recent.length ? `<ul class="history">${recent.map((p) => `
        <li><span><strong>${esc(painKey(p))}</strong>, ${p.intensity}/10, ${esc(MOMENTS[p.moment])}
          <br><span class="muted">${fmtShort(p.date)}${p.note ? `, ${esc(p.note)}` : ''}</span></span>
          <button class="btn small ghost" data-delete="${esc(p.id)}">Suppr.</button></li>`).join('')}</ul>`
        : '<p class="muted">Aucune douleur notée. Tant mieux.</p>'}
    </section>
    <a class="btn ghost wide" href="#/douleurs/resume">Résumé pour l'ostéo ou le médecin</a>
    <p class="muted disclaimer">${DISCLAIMER}</p>`;

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-delete]');
    if (!btn || !confirm('Supprimer cette douleur ?')) return;
    store.update((d) => { d.logs.pains = d.logs.pains.filter((p) => p.id !== btn.dataset.delete); });
    refresh();
  });
}

export function renderPain(el, { arg, refresh }) {
  if (arg === 'nouvelle') renderForm(el);
  else if (arg === 'resume') renderSummary(el);
  else renderList(el, refresh);
  return null;
}

