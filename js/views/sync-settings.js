// "Compte" block of the Réglages screen: who is signed in, sync status,
// change password, sign out, delete the account.

import * as sync from '../sync.js';
import { MIN_PASSWORD } from '../crypto.js';
import { esc, toast, choose } from '../ui.js';
import { fmtDate, fmtTime } from '../dates.js';
import { t } from '../i18n.js';

const NO_AUTO = 'autocapitalize="off" autocorrect="off" spellcheck="false"';

function when(iso) {
  const d = new Date(iso);
  const time = fmtTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  return t('{date} à {time}', { date: fmtDate(iso.slice(0, 10), { day: 'numeric', month: 'long' }), time });
}

function signedInBlock(s) {
  const backup = sync.getBackup();
  return `
    <p>${t("Connecté avec {email}. Tes données sont chiffrées sur l'appareil et synchronisées quelques secondes après chaque saisie, et à chaque ouverture de l'appli.", { email: `<strong>${esc(s.email)}</strong>` })}</p>
    <p class="${s.lastError ? 'warning' : 'muted'}">${s.lastError ? esc(t(s.lastError))
      : s.lastSyncAt ? t('Dernière synchro le {when}.', { when: when(s.lastSyncAt) }) : t('Pas encore synchronisé.')}</p>
    <div class="button-row">
      <button class="btn" data-account="sync">${t('Synchroniser maintenant')}</button>
      <button class="btn ghost" data-account="signout">${t('Se déconnecter')}</button>
    </div>
    <details class="json-block">
      <summary>${t('Changer de mot de passe')}</summary>
      <form data-form="change-password">
        <label class="field">${t('Mot de passe actuel')}
          <input name="current" type="password" autocomplete="current-password" ${NO_AUTO} required></label>
        <label class="field">${t('Nouveau mot de passe (au moins {n} caractères)', { n: MIN_PASSWORD })}
          <input name="next" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" ${NO_AUTO} required></label>
        <label class="field">${t('Encore une fois')}
          <input name="confirm" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" ${NO_AUTO} required></label>
        <button class="btn">${t('Changer')}</button>
      </form>
      <p class="muted">${t('Tes autres appareils te demanderont de te reconnecter avec le nouveau.')}</p>
    </details>
    ${backup ? `<p class="muted">${t('Sauvegarde de cet appareil gardée le {when} ({why}).', { when: when(backup.savedAt), why: esc(t(backup.why)) })}</p>
      <button class="btn ghost" data-account="restore">${t('Restaurer cette sauvegarde')}</button>` : ''}
    <p><a href="#/confidentialite">${t('Tes données et ta vie privée')}</a></p>
    <button class="btn danger" data-account="delete">${t('Supprimer mon compte')}</button>`;
}

export function renderSyncSection(box, refresh) {
  const s = sync.status();
  if (!s.available) { box.remove(); return; }
  box.innerHTML = s.signedIn ? signedInBlock(s) : `
    <p>${t("Tu utilises l'appli sans compte : tes données restent sur cet appareil. Avec un compte, tu les retrouves sur ton téléphone et ton ordinateur, chiffrées.")}</p>
    <a class="btn" href="#/connexion">${t('Se connecter')}</a>`;

  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(e.target);
    const btn = e.target.querySelector('button');
    if (data.get('next') !== data.get('confirm')) { alert(t('Les deux nouveaux mots de passe ne sont pas identiques.')); return; }
    btn.disabled = true;
    try {
      await sync.changePassword(data.get('current'), data.get('next'));
      toast(t('Mot de passe changé'));
      refresh();
    } catch (err) {
      alert(t(err.message));
      btn.disabled = false;
    }
  });

  box.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-account]');
    if (!btn) return;
    const action = btn.dataset.account;
    if (action === 'sync') {
      btn.disabled = true;
      const result = await sync.syncNow();
      toast(result === 'error' ? t('Synchro impossible') : t('Synchronisé'));
      refresh();
    }
    if (action === 'signout') {
      const { pending } = sync.status();
      const choice = await choose(t('Se déconnecter'), [
        { label: t('Effacer mes données de cet appareil'), value: 'wipe' },
        { label: t('Garder mes données ici'), value: 'keep' },
      ], {
        columns: 1,
        text: `${pending ? `${t('Attention : tes derniers changements ne sont pas encore envoyés.')} ` : ''}`
          + t('Sur un appareil partagé, efface tes données : elles restent dans ton compte.'),
      });
      if (!choice) return;
      await sync.signOut({ wipe: choice === 'wipe' });
      location.hash = '#/connexion';
    }
    if (action === 'restore' && confirm(t('Remplacer les données actuelles par la sauvegarde ? Elle sera aussi envoyée en ligne.'))) {
      sync.restoreBackup();
      toast(t('Sauvegarde restaurée'));
      refresh();
    }
    if (action === 'delete'
      && confirm(t('Supprimer ton compte ? La copie en ligne est effacée tout de suite et ne peut pas être récupérée. Les données de cet appareil restent.'))
      && confirm(t('Dernière confirmation : supprimer ton compte ?'))) {
      try {
        await sync.deleteAccount();
        toast(t('Compte supprimé'));
        refresh();
      } catch (err) {
        alert(t(err.message));
      }
    }
  });
}
