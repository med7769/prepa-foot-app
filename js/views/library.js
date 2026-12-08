// "Séances" view: the exercise library, grouped (strength, prevention, technique, cardio).

import * as store from '../storage.js';
import { fmtDate } from '../dates.js';
import { esc } from '../ui.js';
import { t, tn } from '../i18n.js';

const UNIT_LABELS = { reps: '', s: 's', min: 'min' };

/** "3 × 30 s par côté", "100 passes", "3 × 12-15". */
export function fmtTarget(ex) {
  const unit = ex.unit in UNIT_LABELS ? UNIT_LABELS[ex.unit] : ex.unit;
  const amount = [ex.reps, unit].filter(Boolean).join(' ');
  const sets = ex.sets > 1 ? `${ex.sets} × ` : '';
  return `${sets}${amount}${ex.perSide ? ` ${t('par côté')}` : ''}`;
}

export function lastDone(circuitId, sessions) {
  const dates = sessions.filter((s) => s.circuit === circuitId).map((s) => s.date).sort();
  return dates.at(-1);
}

export function renderLibrary(el) {
  const data = store.get();
  const groups = [...new Set(data.circuits.map((c) => c.group))];

  el.innerHTML = `

    <p class="muted">${groups.includes('Salle')
    ? t('Les séances de salle et celles à faire chez toi ou dehors. Repos indiqué entre chaque série.')
    : t('Sans salle ni poids : un tapis, un élastique, le jardin ou le parc. Repos indiqué entre chaque série.')}</p>
    ${groups.map((group) => `
      <section>
        <h2>${esc(t(group))}</h2>
        <ul class="circuit-list">
          ${data.circuits.filter((c) => c.group === group).map((c) => {
            const last = lastDone(c.id, data.logs.sessions);
            return `
            <li>
              <details>
                <summary>
                  <span class="task-label">${esc(t(c.name))}</span>
                  <span class="task-meta">${tn(c.exercises.length, '{n} exercice', '{n} exercices')}${
                    c.rest ? t(', repos {n} s', { n: c.rest }) : ''}${
                    last ? t(', fait le {date}', { date: fmtDate(last, { day: 'numeric', month: 'short' }) }) : ''}</span>
                </summary>
                <ol class="exercise-list">
                  ${c.exercises.map((ex) => `
                    <li>
                      <strong>${esc(t(ex.name))}</strong> <span class="num">${esc(fmtTarget(ex))}</span>
                      ${ex.note ? `<br><span class="muted">${esc(t(ex.note))}</span>` : ''}
                      ${ex.progression ? `<br><span class="muted">${esc(t('Progression : {text}', { text: t(ex.progression) }))}</span>` : ''}
                    </li>`).join('')}
                </ol>
                <a class="btn wide" href="#/seance/${encodeURIComponent(c.id)}">${t('Démarrer')}</a>
              </details>
            </li>`;
          }).join('')}
        </ul>
      </section>`).join('')}
    <p class="muted">${t('Tu peux changer les séries, répétitions et temps de repos dans Réglages.')}</p>`;
  return null;
}
