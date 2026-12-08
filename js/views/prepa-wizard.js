// "Ma prépa" questionnaire (#/creer-prepa): sport, the person, goals, club,
// weekly schedule, then a preview. js/prepa.js turns the answers into the
// settings, week template and exercises. Shown at the first use of the app,
// and from Réglages to start again (#/creer-prepa?refaire=1).

import * as store from '../storage.js';
import { DAY_KEYS, DAY_NAMES, fmtTime } from '../dates.js';
import { esc, toast } from '../ui.js';
import { parseICS } from '../work-ics.js';
import { t, tn, fmtNum } from '../i18n.js';
import { SPORTS, LEVELS, isTeam, goalsFor, sessionChoices, buildPrepa } from '../prepa.js';

// The answers being typed, kept on this device until the prépa is created
// (an iPhone may reload the app while the person looks at their timetable).
const DRAFT_KEY = 'foot-app-prepa-draft';

function loadDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (saved) return saved;
  } catch { /* start again */ }
  const previous = store.get().settings.prepa;
  return previous && !previous.skipped ? { ...previous } : { goals: [], week: {}, club: { trainings: [] } };
}
const saveDraft = (draft) => localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));

function stepsFor(draft) {
  return ['sport', 'toi', 'objectifs', ...(isTeam(draft.sport) ? ['club'] : []), 'semaine', 'recap'];
}

const pressed = (on) => `aria-pressed="${Boolean(on)}"`;
const dayName = (key) => t(DAY_NAMES[key]);

function daySelect(name, value, emptyLabel) {
  return `<select name="${name}">
    <option value="">${esc(emptyLabel)}</option>
    ${DAY_KEYS.map((k) => `<option value="${k}" ${k === value ? 'selected' : ''}>${dayName(k)}</option>`).join('')}
  </select>`;
}

// ---------- Steps ----------

function sportStep(d) {
  return `
    <h1>${t('Ta prépa')}</h1>
    <p class="login-lead">${t("Réponds à quelques questions : l'appli prépare ta semaine, tes séances et ton calendrier.")}</p>
    <h2>${t('Quel sport ?')}</h2>
    <div class="choice-list">
      ${SPORTS.map(([id, label]) => `<button type="button" class="btn ghost" data-set="sport" data-value="${id}" ${pressed(d.sport === id)}>${t(label)}</button>`).join('')}
    </div>
    ${d.sport === 'collectif' ? `<label class="field">${t('Lequel ?')}
      <input name="sportName" type="text" value="${esc(d.sportName || '')}" placeholder="${esc(t('Basket, hand, rugby...'))}" required></label>` : ''}`;
}

function youStep(d) {
  const year = new Date().getFullYear();
  return `
    <h1>${t('Toi')}</h1>
    <p class="muted">${t('Pour adapter les séances, l\'eau et le sommeil. Ça reste sur ton appareil (et chiffré si tu as un compte).')}</p>
    <label class="field">${t('Année de naissance')}
      <input name="birthYear" type="number" inputmode="numeric" min="${year - 90}" max="${year - 10}" value="${esc(d.birthYear || '')}" required></label>
    <div class="field-row">
      <label class="field">${t('Taille (cm)')}
        <input name="heightCm" type="number" inputmode="numeric" min="100" max="230" value="${esc(d.heightCm || '')}" required></label>
      <label class="field">${t('Poids (kg)')}
        <input name="weightKg" type="text" inputmode="decimal" value="${esc(d.weightKg || '')}" required></label>
    </div>
    <label class="field">${t('Poids visé (kg, facultatif)')}
      <input name="targetWeightKg" type="text" inputmode="decimal" value="${esc(d.targetWeightKg || '')}"></label>
    ${isTeam(d.sport) ? `<label class="field">${t('Poste (facultatif)')}
      <input name="position" type="text" value="${esc(d.position || '')}"></label>` : ''}
    <h2>${t('Ton niveau')}</h2>
    <div class="choice-grid" style="--cols:3">
      ${LEVELS.map(([id, label]) => `<button type="button" class="btn ghost" data-set="level" data-value="${id}" ${pressed(d.level === id)}>${t(label)}</button>`).join('')}
    </div>`;
}

function goalsStep(d) {
  const team = isTeam(d.sport);
  const max = d.sport === 'salle' ? 1 : 2;
  return `
    <h1>${t('Tes objectifs')}</h1>
    <p class="muted">${max === 1 ? t('Choisis ton objectif principal.') : t("Choisis un ou deux objectifs : la semaine s'organise autour.")}</p>
    <div class="choice-list">
      ${goalsFor(d.sport).map(([id, label]) => `<button type="button" class="btn ghost" data-goal="${id}" data-max="${max}" ${pressed(d.goals?.includes(id))}>${t(label)}</button>`).join('')}
    </div>
    <h2>${team ? t("Séances en plus du club, par semaine") : t('Séances par semaine')}</h2>
    <div class="choice-grid" style="--cols:4">
      ${sessionChoices(d.sport).map((n) => `<button type="button" class="btn ghost" data-set="sessionsPerWeek" data-value="${n}" ${pressed(Number(d.sessionsPerWeek) === n)}>${n}</button>`).join('')}
    </div>
    ${d.sport !== 'salle' && d.sport !== 'course' ? `
      <h2>${t('Ton renforcement, tu le fais où ?')}</h2>
      <div class="choice-grid" style="--cols:2">
        <button type="button" class="btn ghost" data-set="place" data-value="maison" ${pressed(d.place !== 'salle')}>${t('À la maison')}</button>
        <button type="button" class="btn ghost" data-set="place" data-value="salle" ${pressed(d.place === 'salle')}>${t('En salle')}</button>
      </div>` : ''}`;
}

function clubStep(d) {
  const rows = [...(d.club?.trainings || [])];
  while (rows.length < 4) rows.push({});
  const match = d.club?.match || {};
  return `
    <h1>${t('Ton club')}</h1>
    <p class="muted">${t('Tes entraînements de chaque semaine. Laisse vide ce qui ne sert pas.')}</p>
    ${rows.map((r, i) => `
      <div class="slot-row">
        <span class="slot-label">${t('Entraînement {n}', { n: i + 1 })}</span>
        ${daySelect(`training-day-${i}`, r.day, t('Pas d\'entraînement'))}
        <input type="time" name="training-start-${i}" aria-label="${t('Début')}" value="${esc(r.start || '')}">
        <input type="time" name="training-end-${i}" aria-label="${t('Fin')}" value="${esc(r.end || '')}">
      </div>`).join('')}
    <h2>${t('Match')}</h2>
    <div class="slot-row">
      <span class="slot-label">${t('Le plus souvent')}</span>
      ${daySelect('match-day', match.day, t('Pas de match'))}
      <input type="time" name="match-start" aria-label="${t('Début')}" value="${esc(match.start || '')}">
      <input type="time" name="match-end" aria-label="${t('Fin')}" value="${esc(match.end || '')}">
    </div>
    <p class="muted">${t("Chaque semaine, tu pourras dire s'il y a match ou non, et changer l'heure.")}</p>
    <label class="field">${t('Trajet jusqu\'au club (minutes)')}
      <input name="clubTravelMin" type="number" inputmode="numeric" min="0" max="180" value="${esc(d.clubTravelMin ?? 20)}"></label>`;
}

function weekStep(d) {
  const week = d.week || {};
  const cell = (key, kind, edge) => `<input type="time" name="${key}-${kind}-${edge}" aria-label="${esc(`${dayName(key)}, ${t(kind === 'cours' ? 'Cours' : 'Travail')}, ${t(edge === 'start' ? 'Début' : 'Fin')}`)}" value="${esc(week[key]?.[kind]?.[edge] || '')}">`;
  return `
    <h1>${t('Ta semaine')}</h1>
    <p class="muted">${t("Tes cours et ton travail, pour placer les séances aux bons moments. Laisse vide les jours libres.")}</p>
    <div class="field-row">
      <label class="field">${t('Lever en semaine')}
        <input name="wake" type="time" value="${esc(d.wake || '07:00')}" required></label>
      <label class="field">${t('Trajet aller (minutes)')}
        <input name="travelMin" type="number" inputmode="numeric" min="0" max="180" value="${esc(d.travelMin ?? 30)}"></label>
    </div>
    <div class="timetable">
      <span></span><strong>${t('Cours')}</strong><strong>${t('Travail')}</strong>
      ${DAY_KEYS.map((key) => `
        <span class="timetable-day">${dayName(key)}</span>
        <span class="timetable-pair">${cell(key, 'cours', 'start')}${cell(key, 'cours', 'end')}</span>
        <span class="timetable-pair">${cell(key, 'travail', 'start')}${cell(key, 'travail', 'end')}</span>`).join('')}
    </div>
    <button type="button" class="btn ghost wide" data-copy-monday>${t('Copier les horaires du lundi sur mardi à vendredi')}</button>
    <h2>${t('Planning de travail qui change chaque semaine ?')}</h2>
    <p class="muted">${t("Importe-le en fichier .ics : les jours de travail s'ajoutent tout seuls et l'appli te prévient s'ils tombent sur une séance.")}</p>
    <label class="btn ghost wide file-btn">${d.shifts?.length ? tn(d.shifts.length, '{n} créneau importé', '{n} créneaux importés') : t('Importer un fichier .ics')}
      <input type="file" accept=".ics,text/calendar" data-ics hidden></label>`;
}

function recapStep(d) {
  const plan = buildPrepa(d, window.appDefaults);
  return `
    <h1>${t('Ta semaine type')}</h1>
    <p class="muted">${t('Tu pourras tout changer ensuite dans Réglages, et cocher, sauter ou déplacer chaque séance dans la semaine.')}</p>
    <ul class="recap-week">
      ${DAY_KEYS.map((key) => {
        const tasks = plan.template[key].filter((task) => task.if !== '!match' && task.type !== 'sleep');
        return `<li><strong>${dayName(key)}</strong>
          <span>${tasks.map((task) => {
            const slot = task.slot && plan.settings.football[task.slot];
            const label = t(task.label || slot?.label || '');
            const time = task.time || slot?.start;
            return esc(time ? t('{label} à {time}', { label, time: fmtTime(time) }) : label)
              + (task.optional ? ` <span class="muted">${t('(facultatif)')}</span>` : '');
          }).join('<br>')}</span></li>`;
      }).join('')}
    </ul>
    <p>${t('Coucher visé : {time}. Eau : {litres} L par jour, un peu plus les jours de sport.', {
      time: fmtTime(plan.settings.sleep.bedtimeOther), litres: fmtNum(plan.settings.water.baseMl / 1000, 2) })}</p>
    <p class="muted small">${t("Programme général, pas un avis médical. Si tu as un problème de santé, une blessure ou une douleur, demande l'avis d'un médecin avant de commencer. Arrête un exercice qui fait mal.")}</p>`;
}

const STEPS = { sport: sportStep, toi: youStep, objectifs: goalsStep, club: clubStep, semaine: weekStep, recap: recapStep };

// ---------- Reading the answers ----------

/** Copies the fields of the current step into the draft. Returns an error message or ''. */
function readStep(step, form, d) {
  const data = new FormData(form);
  const num = (name) => Number(String(data.get(name) || '').replace(',', '.'));
  if (step === 'sport') {
    if (!d.sport) return t('Choisis un sport.');
    if (d.sport === 'collectif') d.sportName = String(data.get('sportName') || '').trim();
  }
  if (step === 'toi') {
    Object.assign(d, {
      birthYear: num('birthYear'), heightCm: num('heightCm'), weightKg: num('weightKg'),
      targetWeightKg: data.get('targetWeightKg') ? num('targetWeightKg') : '',
      position: String(data.get('position') || '').trim(),
    });
    if (!(d.weightKg >= 30 && d.weightKg <= 250)) return t('Poids invalide');
    if (!d.level) return t('Choisis ton niveau.');
  }
  if (step === 'objectifs') {
    d.goals = (d.goals || []).filter((g) => goalsFor(d.sport).some(([id]) => id === g));
    if (!d.goals.length) return t('Choisis au moins un objectif.');
    if (!sessionChoices(d.sport).includes(Number(d.sessionsPerWeek))) return t('Choisis le nombre de séances.');
  }
  if (step === 'club') {
    d.club = {
      trainings: [0, 1, 2, 3].map((i) => ({
        day: data.get(`training-day-${i}`), start: data.get(`training-start-${i}`), end: data.get(`training-end-${i}`),
      })).filter((s) => s.day && s.start && s.end),
      match: data.get('match-day') && data.get('match-start') && data.get('match-end')
        ? { day: data.get('match-day'), start: data.get('match-start'), end: data.get('match-end') } : null,
    };
    d.clubTravelMin = num('clubTravelMin');
  }
  if (step === 'semaine') {
    d.wake = data.get('wake') || '07:00';
    d.travelMin = num('travelMin');
    d.week = Object.fromEntries(DAY_KEYS.map((key) => [key, Object.fromEntries(['cours', 'travail'].map((kind) => {
      const start = data.get(`${key}-${kind}-start`);
      const end = data.get(`${key}-${kind}-end`);
      return [kind, start && end && start < end ? { start, end } : null];
    }))]));
  }
  return '';
}

// ---------- Screen ----------

export function renderPrepaWizard(el, { query, refresh }) {
  const draft = loadDraft();
  const steps = stepsFor(draft);
  const step = steps.includes(query.get('etape')) ? query.get('etape') : steps[0];
  const index = steps.indexOf(step);
  const again = query.has('refaire');
  const go = (target) => { location.hash = `#/creer-prepa?etape=${target}${again ? '&refaire=1' : ''}`; };

  el.innerHTML = `
    <p class="muted small">${t('Étape {n} sur {total}', { n: index + 1, total: steps.length })}</p>
    <form data-step="${step}">
      ${STEPS[step](draft)}
      <p class="error" hidden></p>
      ${step === 'recap'
        ? `<button class="btn big" type="submit">${t('Créer ma prépa')}</button>`
        : `<button class="btn big" type="submit">${t('Continuer')}</button>`}
    </form>
    ${index > 0 ? `<button type="button" class="btn ghost wide" data-back>${t('Retour')}</button>` : ''}
    ${again ? `<a class="btn ghost wide" href="#/reglages" data-cancel>${t('Annuler')}</a>`
      : index === 0 ? `<button type="button" class="link-btn wide-link" data-later>${t("Plus tard : voir l'appli avec un programme d'exemple")}</button>` : ''}`;

  const form = el.querySelector('form');
  const error = el.querySelector('.error');
  const showError = (message) => { error.textContent = message; error.hidden = !message; };

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.set) {
      // Keep what is typed on this step before redrawing it.
      readStep(step, form, draft);
      draft[btn.dataset.set] = btn.dataset.value;
      if (btn.dataset.set === 'sport') draft.goals = [];
      saveDraft(draft);
      refresh();
    } else if (btn.dataset.goal) {
      readStep(step, form, draft);
      const goals = new Set(draft.goals || []);
      if (goals.has(btn.dataset.goal)) goals.delete(btn.dataset.goal);
      else {
        if (goals.size >= Number(btn.dataset.max)) goals.delete([...goals][0]);
        goals.add(btn.dataset.goal);
      }
      draft.goals = [...goals];
      saveDraft(draft);
      refresh();
    } else if (btn.hasAttribute('data-copy-monday')) {
      for (const kind of ['cours', 'travail']) {
        for (const edge of ['start', 'end']) {
          const value = form.elements[`mon-${kind}-${edge}`].value;
          for (const key of ['tue', 'wed', 'thu', 'fri']) form.elements[`${key}-${kind}-${edge}`].value = value;
        }
      }
    } else if (btn.hasAttribute('data-back')) {
      readStep(step, form, draft);
      saveDraft(draft);
      go(steps[index - 1]);
    } else if (btn.hasAttribute('data-later')) {
      store.update((d) => { d.settings.prepa = { skipped: true }; });
      localStorage.removeItem(DRAFT_KEY);
      location.hash = '#/jour';
    }
  });

  el.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-ics]') || !e.target.files[0]) return;
    const shifts = parseICS(await e.target.files[0].text());
    if (!shifts.length) { alert(t("Aucun créneau trouvé dans ce fichier. Vérifie que c'est bien ton planning au format .ics.")); return; }
    readStep(step, form, draft);
    draft.shifts = shifts;
    saveDraft(draft);
    refresh();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const message = readStep(step, form, draft);
    saveDraft(draft);
    if (message) { showError(message); return; }
    if (step !== 'recap') { go(steps[index + 1]); return; }
    if (again && !confirm(t('Ta semaine type, tes séances et tes horaires vont être remplacés. Ton suivi (poids, douleurs, bilans) est gardé. Continuer ?'))) return;

    const plan = buildPrepa(draft, window.appDefaults);
    const { shifts, ...answers } = draft;
    store.update((d) => {
      const keep = { theme: d.settings.theme, language: d.settings.language, workCalendarUrl: d.settings.workCalendarUrl || '' };
      d.settings = { ...plan.settings, ...keep, prepa: { ...answers, createdAt: new Date().toISOString() } };
      d.template = plan.template;
      d.circuits = plan.circuits;
      if (shifts?.length) d.work = { shifts, importedAt: new Date().toISOString() };
    });
    localStorage.removeItem(DRAFT_KEY);
    toast(t('Ta prépa est prête'));
    location.hash = '#/jour';
  });
  return null;
}
