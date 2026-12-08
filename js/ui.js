// Small UI helpers shared by the views: escaping, dialogs, task rows.

import * as store from './storage.js';
import { fmtTime } from './dates.js';
import { t, fmtNum } from './i18n.js';

/** Escapes text before putting it in innerHTML. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/** Short unique id for log entries (used to delete one). */
export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function fmtLitres(ml) {
  return `${fmtNum(ml / 1000, 2)} L`;
}

export function toast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.append(el);
  setTimeout(() => el.remove(), 2200);
}

/**
 * Modal with one big button per option. Resolves with the chosen value,
 * or null if cancelled. Used for fatigue (1-10) and skip reasons.
 */
export function choose(title, options, { columns = 2, text = '' } = {}) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = `
      <h2>${esc(title)}</h2>
      ${text ? `<p class="muted">${esc(text)}</p>` : ''}
      <div class="choice-grid" style="--cols:${columns}">
        ${options.map((o, i) => `<button class="btn" data-i="${i}">${esc(o.label)}</button>`).join('')}
      </div>
      <button class="btn ghost wide" data-cancel>${t('Annuler')}</button>`;
    const close = (value) => { dialog.close(); dialog.remove(); resolve(value); };
    dialog.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (btn?.dataset.i) close(options[Number(btn.dataset.i)].value);
      else if (btn?.hasAttribute('data-cancel') || e.target === dialog) close(null);
    });
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function askFatigue(label) {
  const options = Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));
  return choose(t('Fatigue après : {label}', { label }), options, {
    columns: 5, text: t('1 = très facile, 10 = épuisé.'),
  });
}

const SKIP_REASONS = [
  ['Fatigue', 'fatigue'], ['Transport', 'transport'], ['Douleur', 'douleur'], ['Taff ou cours', 'taff'], ['Autre', 'autre'],
];

// Task types after which we ask for the fatigue level.
const EFFORT_TYPES = ['football', 'match', 'strength', 'technique', 'prevention', 'cardio', 'gym', 'run'];

export async function downloadFile(filename, content, type) {
  // On the phone, a download does nothing in the installed app: open the share
  // sheet instead (Mail, WhatsApp, Fichiers, Calendrier...). On PC, a normal download.
  const file = new File([content], filename, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // the user closed the share sheet
    }
  }
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Records a session in the logs (fatigue charts, osteo summary). */
export function logSession(entry) {
  store.update((d) => { d.logs.sessions.push({ id: newId(), ...entry }); });
}

export function setTaskStatus(weekStart, task, date, state, reason) {
  store.update(() => {
    const week = store.week(weekStart);
    week.status ??= {};
    if (state === 'todo') delete week.status[task.id];
    else week.status[task.id] = { state, reason, type: task.type, date };
  });
}

/** One task line: big tick button, label, details, actions. */
export function taskRow(task, day, weekStart) {
  const ref = `${weekStart}|${day.date}|${task.id}`;
  const meta = [];
  if (task.time) meta.push(task.end ? t('{from} à {to}', { from: fmtTime(task.time), to: fmtTime(task.end) }) : fmtTime(task.time));
  if (task.note) meta.push(task.note);
  if (task.optional) meta.push(t('facultatif'));
  if (task.status === 'skipped') {
    const reason = SKIP_REASONS.find(([, value]) => value === task.reason)?.[0];
    meta.push(t('sautée ({reason})', { reason: reason ? t(reason).toLowerCase() : t('sans raison') }));
  }
  const launch = task.circuit && task.status === 'todo'
    ? `<a class="btn small" href="#/seance/${encodeURIComponent(task.circuit)}?t=${encodeURIComponent(ref)}">${t('Lancer')}</a>` : '';
  const skip = task.type === 'rest' ? ''
    : task.status === 'todo'
    ? `<button class="btn small ghost" data-act="skip" data-ref="${esc(ref)}">${t('Sauter')}</button>`
    : task.status === 'skipped'
      ? `<button class="btn small ghost" data-act="unskip" data-ref="${esc(ref)}">${t('Remettre')}</button>` : '';
  return `
    <li class="task" data-state="${task.status}" data-type="${esc(task.type)}">
      <button class="check" data-act="toggle" data-ref="${esc(ref)}"
        aria-pressed="${task.status === 'done'}" aria-label="${esc(t('Fait : {label}', { label: task.label }))}"></button>
      <div class="task-body">
        <span class="task-label">${esc(task.label)}</span>
        ${meta.length ? `<span class="task-meta">${esc(meta.join(', '))}</span>` : ''}
        ${task.detail ? `<span class="task-meta">${esc(task.detail)}</span>` : ''}
      </div>
      <div class="task-actions">${launch}${skip}</div>
    </li>`;
}

/**
 * Handles clicks on task rows inside `root`. `findTask(date, id)` returns the
 * planned task; `onChange` re-renders the view.
 */
export function bindTaskActions(root, findTask, onChange) {
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act][data-ref]');
    if (!btn) return;
    const [weekStart, date, id] = btn.dataset.ref.split('|');
    const task = findTask(date, id);
    if (!task) return;
    const act = btn.dataset.act;

    if (act === 'toggle') {
      if (task.status === 'done') {
        setTaskStatus(weekStart, task, date, 'todo');
      } else {
        setTaskStatus(weekStart, task, date, 'done');
        if (EFFORT_TYPES.includes(task.type)) {
          onChange();
          const fatigue = await askFatigue(task.label);
          if (fatigue) logSession({ date, taskId: id, type: task.type, label: task.label, fatigue });
        }
      }
    } else if (act === 'skip') {
      const options = SKIP_REASONS.map(([label, value]) => ({ label: t(label), value }));
      const reason = await choose(t('Sauter : {label}', { label: task.label }), options, {
        text: t('Aucune pénalité. Ça sert juste à garder une trace.'),
      });
      if (!reason) return;
      setTaskStatus(weekStart, task, date, 'skipped', reason);
    } else if (act === 'unskip') {
      setTaskStatus(weekStart, task, date, 'todo');
    }
    onChange();
  });
}
