// "Séance" view: guides a circuit set by set, with a rest timer between sets.
// The timer stores an end timestamp (not a counter), so it stays right even
// if the phone locks the screen for a moment.

import * as store from '../storage.js';
import { planWeek } from '../planner.js';
import { todayISO } from '../dates.js';
import { esc, setTaskStatus, logSession, toast } from '../ui.js';
import { fmtTarget } from './library.js';
import { t } from '../i18n.js';

/** Duration in seconds for timed exercises ("30" s, "2" min, "25-35" min -> 25 min). */
export function durationOf(ex) {
  const n = parseInt(ex.reps, 10);
  if (Number.isNaN(n)) return 0;
  if (ex.unit === 's') return n;
  if (ex.unit === 'min') return n * 60;
  return 0;
}

const fmtClock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

let audio = null;
function beep() {
  try {
    audio ??= new AudioContext();
    [0, 0.25, 0.5].forEach((delay) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.3;
      osc.connect(gain).connect(audio.destination);
      osc.start(audio.currentTime + delay);
      osc.stop(audio.currentTime + delay + 0.15);
    });
  } catch { /* no sound available */ }
  navigator.vibrate?.([200, 100, 200]);
}

export function renderSession(el, { arg, query }) {
  const data = store.get();
  const circuit = data.circuits.find((c) => c.id === arg);
  if (!circuit) {
    el.innerHTML = `<p>${t('Séance introuvable.')}</p><a class="btn" href="#/seances">${t('Retour aux séances')}</a>`;
    return null;
  }

  // Optional link to a task of the week: "weekStart|date|taskId".
  const taskRef = query.get('t');
  const steps = circuit.exercises.flatMap((ex, exIndex) =>
    Array.from({ length: ex.sets }, (_, s) => ({ ex, exIndex, set: s + 1 })));

  let index = 0;
  let phase = 'work';     // work | rest | done
  let timer = null;       // { end: ms timestamp, onEnd }
  let wakeLock = null;

  navigator.wakeLock?.request('screen').then((lock) => { wakeLock = lock; }).catch(() => {});

  function startTimer(seconds, onEnd) {
    timer = { end: Date.now() + seconds * 1000, onEnd };
    tick();
  }

  function tick() {
    if (!timer) return;
    const left = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000));
    const display = el.querySelector('[data-clock]');
    if (display) display.textContent = fmtClock(left);
    if (left === 0) {
      const { onEnd } = timer;
      timer = null;
      beep();
      onEnd();
    }
  }
  const interval = setInterval(tick, 250);

  function next() {
    index += 1;
    timer = null;
    phase = index >= steps.length ? 'done' : 'work';
    draw();
  }

  function finishSet() {
    const isLast = index === steps.length - 1;
    if (isLast || !circuit.rest) { next(); return; }
    phase = 'rest';
    draw();
    startTimer(circuit.rest, next);
  }

  function skipExercise() {
    const current = steps[index].exIndex;
    while (index < steps.length - 1 && steps[index + 1].exIndex === current) index += 1;
    next();
  }

  function save(fatigue) {
    const date = todayISO();
    let type = 'workout';
    if (taskRef) {
      const [weekStart, taskDate, taskId] = taskRef.split('|');
      const task = planWeek(weekStart, data).find((d) => d.date === taskDate)?.tasks.find((x) => x.id === taskId);
      if (task) {
        setTaskStatus(weekStart, task, taskDate, 'done');
        type = task.type;
      }
    }
    logSession({ date, circuit: circuit.id, type, label: t(circuit.name), fatigue });
    toast(t('Séance enregistrée'));
    location.hash = taskRef ? '#/jour' : '#/seances';
  }

  function draw() {
    const step = steps[index];
    if (phase === 'done') {
      el.innerHTML = `
        <h1>${esc(t('{name} : terminé', { name: t(circuit.name) }))}</h1>
        <p>${t('Ta fatigue maintenant, de 1 (très facile) à 10 (épuisé) ?')}</p>
        <div class="choice-grid" style="--cols:5">
          ${Array.from({ length: 10 }, (_, i) => `<button class="btn ghost" data-fatigue="${i + 1}">${i + 1}</button>`).join('')}
        </div>
        <button class="btn ghost wide" data-fatigue="">${t('Enregistrer sans la fatigue')}</button>`;
      return;
    }

    const ex = step.ex;
    const exerciseCount = circuit.exercises.length;
    const header = `<p class="muted">${t('Exercice {ex} sur {exCount}, série {set} sur {sets}', {
      ex: step.exIndex + 1, exCount: exerciseCount, set: step.set, sets: ex.sets })}</p>`;

    if (phase === 'rest') {
      const upcoming = steps[index + 1];
      el.innerHTML = `
        ${header}
        <h1>${t('Repos')}</h1>
        <p class="clock num" data-clock>${fmtClock(circuit.rest)}</p>
        <p class="muted">${esc(t('Ensuite : {name}, série {set}', { name: t(upcoming.ex.name), set: upcoming.set }))}</p>
        <div class="button-row">
          <button class="btn ghost" data-act="more">+15 s</button>
          <button class="btn" data-act="next">${t('Passer le repos')}</button>
        </div>`;
      return;
    }

    const seconds = durationOf(ex);
    el.innerHTML = `
      ${header}
      <h1 class="exercise-name">${esc(t(ex.name))}</h1>
      <p class="target num">${esc(fmtTarget({ ...ex, sets: 1 }))}</p>
      ${ex.note ? `<p class="muted">${esc(t(ex.note))}</p>` : ''}
      ${seconds ? `
        <p class="clock num" data-clock>${fmtClock(seconds)}</p>
        <button class="btn ghost wide" data-act="chrono">${t('Lancer le chrono')}${ex.perSide ? ` ${t('(un côté)')}` : ''}</button>` : ''}
      <button class="btn big" data-act="set-done">${t('Série terminée')}</button>
      <div class="button-row">
        <button class="btn small ghost" data-act="skip">${t('Passer cet exercice')}</button>
        <a class="btn small ghost" href="#/seances">${t('Quitter')}</a>
      </div>`;
  }

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.fatigue !== undefined) { save(btn.dataset.fatigue ? Number(btn.dataset.fatigue) : null); return; }
    const act = btn.dataset.act;
    if (act === 'set-done') finishSet();
    if (act === 'next') next();
    if (act === 'skip') skipExercise();
    if (act === 'more' && timer) { timer.end += 15000; tick(); }
    if (act === 'chrono') {
      btn.disabled = true;
      startTimer(durationOf(steps[index].ex), () => { btn.disabled = false; });
    }
  });

  draw();
  return () => {
    clearInterval(interval);
    wakeLock?.release().catch(() => {});
  };
}
