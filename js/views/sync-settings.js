// "Synchronisation chiffrée" block of the Réglages screen. Three states:
// not signed in -> signed in but no passphrase on this device -> active.

import * as sync from '../sync.js';
import { MIN_PASSPHRASE } from '../crypto.js';
import { esc, toast } from '../ui.js';
import { fmtDate } from '../dates.js';

const GUIDE = 'https://github.com/med7769/prepa-foot-app/blob/main/docs/synchro.md';

function when(iso) {
  const d = new Date(iso);
  return `${fmtDate(iso.slice(0, 10), { day: 'numeric', month: 'long' })} à ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
}

function loginForm(s) {
  return `
    <p>Pour retrouver tes données sur le téléphone et sur le PC. Elles sont chiffrées sur l'appareil avant
      d'être envoyées : sans ta phrase secrète, personne ne peut les lire, pas même le service qui les stocke.</p>
    <p class="muted">Avant, crée ton espace Supabase (gratuit, une seule fois) en suivant
      <a href="${GUIDE}" target="_blank" rel="noopener">le guide de mise en place</a>.</p>
    <form data-form="sync-login">
      <label class="field">Adresse du projet
        <input name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://xxxx.supabase.co" value="${esc(s.url || '')}" required></label>
      <label class="field">Clé publique du projet (anon ou publishable)
        <input name="anonKey" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
      <label class="field">E-mail du compte
        <input name="email" type="email" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(s.email || '')}" required></label>
      <label class="field">Mot de passe du compte
        <input name="password" type="password" autocomplete="current-password" required></label>
      <button class="btn wide">Se connecter</button>
    </form>`;
}

function passphraseForm(exists) {
  return `
    ${exists
    ? `<p>Une copie chiffrée existe déjà en ligne. Tape la même phrase secrète que sur ton autre appareil.</p>
       <p class="muted">Les données en ligne remplaceront celles de cet appareil. Une sauvegarde de cet appareil est gardée, tu pourras la restaurer.</p>`
    : `<p>Choisis une phrase secrète d'au moins ${MIN_PASSPHRASE} caractères, par exemple quatre ou cinq mots pris au hasard.
         Ne réutilise pas un mot de passe que tu as ailleurs.</p>
       <p class="muted">Elle n'est enregistrée nulle part. Si tu l'oublies, la copie en ligne est perdue,
         mais chaque appareil garde ses données. Note-la dans un gestionnaire de mots de passe.</p>`}
    <form data-form="sync-unlock">
      <label class="field">Phrase secrète
        <input name="passphrase" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="${exists ? 'current-password' : 'new-password'}" minlength="${MIN_PASSPHRASE}" required></label>
      ${exists ? '' : `<label class="field">Encore une fois
        <input name="confirm" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="new-password" minlength="${MIN_PASSPHRASE}" required></label>`}
      <button class="btn wide">${exists ? 'Déverrouiller' : 'Activer le chiffrement'}</button>
    </form>
    <button class="btn ghost" data-sync="signout">Se déconnecter</button>`;
}

function activeBlock(s) {
  const backup = sync.getBackup();
  return `
    <p>Activée avec ${esc(s.email)}. Tes changements partent quelques secondes après chaque saisie,
      et l'appli récupère ceux de l'autre appareil à chaque ouverture.</p>
    <p class="${s.lastError ? 'warning' : 'muted'}">${s.lastError ? esc(s.lastError)
      : s.lastSyncAt ? `Dernière synchro le ${when(s.lastSyncAt)}.` : 'Pas encore synchronisé.'}</p>
    <div class="button-row">
      <button class="btn" data-sync="now">Synchroniser maintenant</button>
      <button class="btn ghost" data-sync="signout">Se déconnecter de cet appareil</button>
    </div>
    ${backup ? `<p class="muted">Sauvegarde de cet appareil gardée le ${when(backup.savedAt)} (${esc(backup.why)}).</p>
      <button class="btn ghost" data-sync="restore">Restaurer cette sauvegarde</button>` : ''}`;
}

export async function renderSyncSection(box, refresh) {
  const s = sync.status();
  box.innerHTML = '<h2>Synchronisation chiffrée</h2><p class="muted">Chargement…</p>';
  let body;
  if (!s.signedIn) body = loginForm(s);
  else if (!(await sync.hasKey())) {
    try { body = passphraseForm(await sync.vaultExists()); } catch (err) {
      body = `<p class="warning">${esc(err.message)}</p><button class="btn ghost" data-sync="signout">Se déconnecter</button>`;
    }
  } else body = activeBlock(s);
  box.innerHTML = `<h2>Synchronisation chiffrée</h2>${body}`;

  const busy = async (btn, work) => {
    if (btn) btn.disabled = true;
    try { await work(); } catch (err) { alert(err.message); } finally { if (btn) btn.disabled = false; }
  };

  box.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const btn = e.target.querySelector('button');
    if (e.target.dataset.form === 'sync-login') {
      busy(btn, async () => {
        await sync.signIn(Object.fromEntries(form));
        toast('Connecté');
        refresh();
      });
    }
    if (e.target.dataset.form === 'sync-unlock') {
      const passphrase = form.get('passphrase');
      if (form.has('confirm') && form.get('confirm') !== passphrase) { alert('Les deux phrases ne sont pas identiques.'); return; }
      busy(btn, async () => {
        const result = await sync.unlock(passphrase);
        toast(result === 'error' ? 'Activé, mais la synchro a échoué' : 'Synchro activée');
        refresh();
      });
    }
  });

  box.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sync]');
    if (!btn) return;
    const action = btn.dataset.sync;
    if (action === 'now') {
      busy(btn, async () => {
        const result = await sync.syncNow();
        toast(result === 'error' ? 'Synchro impossible' : 'Synchronisé');
        refresh();
      });
    }
    if (action === 'signout' && confirm('Te déconnecter sur cet appareil ? Tes données y restent, mais ne se synchronisent plus.')) {
      busy(btn, async () => { await sync.signOut(); refresh(); });
    }
    if (action === 'restore' && confirm('Remplacer les données actuelles par la sauvegarde ? Elle sera aussi envoyée à l\'autre appareil.')) {
      sync.restoreBackup();
      toast('Sauvegarde restaurée');
      refresh();
    }
  });
}
