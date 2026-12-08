// "Connexion" screen, shown before the app when the person is not signed in.
// Steps (?etape=): sign in (default), choose a password, forgotten password.

import * as sync from '../sync.js';
import { MIN_PASSWORD } from '../crypto.js';
import { esc, toast } from '../ui.js';

const NO_AUTO = 'autocapitalize="off" autocorrect="off" spellcheck="false"';

function signInStep(s, message) {
  return `
    <h1>Prépa foot</h1>
    <p class="login-lead">Connecte-toi pour retrouver ton programme et ton suivi sur ton téléphone et ton ordinateur.</p>
    ${message ? `<p class="warning">${esc(message)}</p>` : ''}
    <form data-form="signin">
      <label class="field">E-mail
        <input name="email" type="email" autocomplete="username" ${NO_AUTO} value="${esc(s.email || '')}" required></label>
      <label class="field">Mot de passe
        <input name="password" type="password" autocomplete="current-password" ${NO_AUTO} required></label>
      <button class="btn big">Se connecter</button>
    </form>
    <p><a href="#/connexion?etape=oubli">Mot de passe oublié ?</a></p>
    <p class="muted">Pas encore de compte ? Demande à la personne qui gère l'appli de t'en créer un :
      tu recevras un e-mail d'invitation ou un mot de passe provisoire.</p>
    <button class="btn ghost wide" data-local>Continuer sans compte</button>
    <p class="muted small">Sans compte, tes données restent sur cet appareil uniquement.
      <a href="#/confidentialite">Confidentialité</a></p>`;
}

function newPasswordStep(kind) {
  const title = kind === 'recovery' ? 'Choisis un nouveau mot de passe' : 'Choisis ton mot de passe';
  return `
    <h1>${title}</h1>
    <p>Ce mot de passe te connecte <strong>et</strong> verrouille tes données : elles sont chiffrées sur ton appareil
      avec lui, et personne d'autre ne peut les lire, pas même la personne qui gère l'appli.</p>
    <p class="muted">Au moins ${MIN_PASSWORD} caractères. Garde-le dans ton gestionnaire de mots de passe :
      s'il est perdu, la copie en ligne ne peut plus être ouverte. Les données de tes appareils, elles, restent.</p>
    ${kind === 'recovery' ? `<p class="warning">Avec un nouveau mot de passe, l'ancienne copie en ligne ne peut plus être ouverte :
      ce sont les données de cet appareil qui la remplacent. Fais-le de préférence sur l'appareil où tu as saisi en dernier.</p>` : ''}
    <form data-form="new-password">
      <label class="field">Mot de passe
        <input name="password" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" ${NO_AUTO} required></label>
      <label class="field">Encore une fois
        <input name="confirm" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" ${NO_AUTO} required></label>
      <label class="consent"><input type="checkbox" name="consent" required>
        <span>J'accepte que mes données de suivi, dont des données de santé (douleurs, fatigue, sommeil, poids),
          soient conservées en ligne, chiffrées, pour les retrouver sur mes appareils. Je peux supprimer mon compte
          à tout moment dans Réglages. <a href="#/confidentialite">En savoir plus</a></span></label>
      <label class="consent"><input type="checkbox" name="age" required>
        <span>J'ai 15 ans ou plus, ou mes parents sont d'accord.</span></label>
      <button class="btn big">Enregistrer mon mot de passe</button>
    </form>
    <button class="btn ghost wide" data-cancel-password>Annuler</button>`;
}

function forgotStep() {
  return `
    <h1>Mot de passe oublié</h1>
    <p>Tape ton e-mail : tu vas recevoir un lien pour choisir un nouveau mot de passe.</p>
    <p class="muted">Ton mot de passe sert aussi de clé à tes données : avec un nouveau, l'ancienne copie en ligne
      ne peut plus être ouverte, et ce sont les données de ton appareil qui la remplacent. Si tu retrouves l'ancien,
      utilise-le plutôt.</p>
    <form data-form="forgot">
      <label class="field">E-mail
        <input name="email" type="email" autocomplete="username" ${NO_AUTO} required></label>
      <button class="btn big">Recevoir le lien</button>
    </form>
    <p><a href="#/connexion">Retour à la connexion</a></p>`;
}

export function renderLogin(el, { query }) {
  const s = sync.status();
  const step = query.get('etape') || '';
  const kind = query.get('type') || '';

  if (!s.available) {
    el.innerHTML = `<h1>Prépa foot</h1><p>La connexion n'est pas encore configurée sur cette version.</p>
      <a class="btn big" href="#/jour">Ouvrir l'appli</a>`;
    return null;
  }
  // Signed in and nothing to finish here: go to the app.
  if (s.signedIn && step !== 'mot-de-passe') {
    sync.needsSignIn().then((needed) => {
      if (!needed) location.hash = '#/jour';
      else { el.innerHTML = newPasswordStep(kind); bind(); }
    });
    return null;
  }

  el.innerHTML = step === 'mot-de-passe' ? newPasswordStep(kind)
    : step === 'oubli' ? forgotStep()
      : signInStep(s, s.notice || s.lastError);
  bind();

  function bind() {
    el.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const data = new FormData(form);
      const btn = form.querySelector('button');
      const label = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Un instant…';
      try {
        if (form.dataset.form === 'signin') {
          const { needsNewPassword } = await sync.signIn(data.get('email'), data.get('password'));
          location.hash = needsNewPassword ? '#/connexion?etape=mot-de-passe' : '#/jour';
        }
        if (form.dataset.form === 'new-password') {
          if (data.get('password') !== data.get('confirm')) throw new Error('Les deux mots de passe ne sont pas identiques.');
          const result = await sync.setNewPassword(data.get('password'), new Date().toISOString());
          toast(result === 'error' ? 'Mot de passe enregistré, la synchro reprendra plus tard' : 'C\'est prêt');
          location.hash = '#/jour';
        }
        if (form.dataset.form === 'forgot') {
          await sync.sendRecovery(data.get('email'));
          el.innerHTML = `<h1>Regarde tes e-mails</h1>
            <p>Si un compte existe avec cette adresse, un e-mail vient de partir. Ouvre le lien sur l'appareil
              où tes données sont à jour. Pense à regarder dans les indésirables.</p>
            <p><a href="#/connexion">Retour à la connexion</a></p>`;
        }
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
        btn.textContent = label;
      }
    });

    el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-local]')) {
        sync.continueWithoutAccount();
        location.hash = '#/jour';
      }
      if (e.target.closest('[data-cancel-password]')) {
        await sync.signOut();
        location.hash = '#/connexion';
      }
    });
  }
  return null;
}
