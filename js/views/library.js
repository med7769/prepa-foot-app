// "Séances" view: the exercise library, grouped (strength, prevention, technique, cardio).

import * as store from '../storage.js';
import { fmtDate } from '../dates.js';
import { esc } from '../ui.js';

const UNIT_LABELS = { reps: '', s: 's', min: 'min' };

/** "3 × 30 s par côté", "100 passes", "3 × 12-15". */
export function fmtTarget(ex) {
  const unit = ex.unit in UNIT_LABELS ? UNIT_LABELS[ex.unit] : ex.unit;
  const amount = [ex.reps, unit].filter(Boolean).join(' ');
  const sets = ex.sets > 1 ? `${ex.sets} × ` : '';
  return `${sets}${amount}${ex.perSide ? ' par côté' : ''}`;
}

export function lastDone(circuitId, sessions) {
  const dates = sessions.filter((s) => s.circuit === circuitId).map((s) => s.date).sort();
  return dates.at(-1);
}

export function renderLibrary(el) {
  const data = store.get();
  const groups = [...new Set(data.circuits.map((c) => c.group))];

  el.innerHTML = `
    <h1>Séances</h1>
    <p class="muted">Sans salle ni poids : un tapis, un élastique, le jardin ou le parc.
      Repos indiqué entre chaque série.</p>
    ${groups.map((group) => `
      <section>
        <h2>${esc(group)}</h2>
        <ul class="circuit-list">
          ${data.circuits.filter((c) => c.group === group).map((c) => {
            const last = lastDone(c.id, data.logs.sessions);
            return `
            <li>
              <details>
                <summary>
                  <span class="task-label">${esc(c.name)}</span>
                  <span class="task-meta">${c.exercises.length} exercice${c.exercises.length > 1 ? 's' : ''}${c.rest ? `, repos ${c.rest} s` : ''}${last ? `, fait le ${fmtDate(last, { day: 'numeric', month: 'short' })}` : ''}</span>
                </summary>
                <ol class="exercise-list">
                  ${c.exercises.map((ex) => `
                    <li>
                      <strong>${esc(ex.name)}</strong> <span class="num">${esc(fmtTarget(ex))}</span>
                      ${ex.note ? `<br><span class="muted">${esc(ex.note)}</span>` : ''}
                      ${ex.progression ? `<br><span class="muted">Progression : ${esc(ex.progression)}</span>` : ''}
                    </li>`).join('')}
                </ol>
                <a class="btn wide" href="#/seance/${encodeURIComponent(c.id)}">Démarrer</a>
              </details>
            </li>`;
          }).join('')}
        </ul>
      </section>`).join('')}
    <p class="muted">Tu peux changer les séries, répétitions et temps de repos dans Réglages.</p>`;
  return null;
}
