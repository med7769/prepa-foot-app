// Accounts and encrypted sync, through the Supabase project set in
// data/defaults.json (`server`). Plain fetch() calls to its REST API: no SDK.
//
// Accounts are created by the admin in Supabase (sign-ups are closed). The first
// time, a player signs in with the temporary password given by the admin (or
// opens the e-mail invitation link), then chooses their own password.
//
// One password does everything (see deriveAccount in crypto.js): Supabase only
// receives a derived secret, the AES key stays on the device. The server
// stores one row per user: { salt: "v2:<key fingerprint>", iv, data, updated_at },
// `data` being the whole app data, encrypted. Row Level Security: each user
// only reaches their own row.
//
// On the device only (never synced, never exported): the session and sync state
// (localStorage `foot-app-sync`), the AES key (non-extractable, IndexedDB).

import * as store from './storage.js';
import { deriveAccount, encryptJSON, decryptJSON, ITERATIONS, MIN_PASSWORD } from './crypto.js';
import { t } from './i18n.js';

const CONFIG_KEY = 'foot-app-sync';
const BACKUP_KEY = 'foot-app-backup';
const TABLE = 'vaults';
const SCHEME = 'v2';

let server = { url: '', publishableKey: '' };

// ---------- Pure rules (tested in tests/sync.test.js) ----------

/** Only a real Supabase project address is accepted, so the session is never sent elsewhere. */
export function isSupabaseUrl(url) {
  return /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url);
}

/** Role written inside an old-style key (a JWT): "anon" or "service_role". */
export function keyRole(key) {
  try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role; } catch { return null; }
}

/** The secret key must never be in the app: it bypasses every protection. */
export function isPublicKey(key) {
  if (/^sb_publishable_/.test(key)) return true;
  return /^eyJ/.test(key) && keyRole(key) === 'anon';
}

/**
 * What to do, from three timestamps (ms):
 * - local: last change on this device; remote: last change online (null if no row);
 * - synced: the version both sides had at the last sync on this device (0 if never).
 * When both sides changed, the most recent wins and the other one is kept as a backup.
 */
export function decide({ local = 0, remote = null, synced = 0 }) {
  if (remote === null) return 'push';
  if (!synced) return 'pull-first'; // new device: take what is online, keep a backup of this one
  const localChanged = local > synced;
  const remoteChanged = remote > synced;
  if (!localChanged && !remoteChanged) return 'none';
  if (localChanged && !remoteChanged) return 'push';
  if (!localChanged && remoteChanged) return 'pull';
  return local >= remote ? 'push-conflict' : 'pull-conflict';
}

// ---------- Config and backup (this device only) ----------

export function getConfig() {
  return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}');
}

function setConfig(changes) {
  const next = { ...getConfig(), ...changes };
  localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
  return next;
}

export function getBackup() {
  const raw = localStorage.getItem(BACKUP_KEY);
  return raw ? JSON.parse(raw) : null;
}

function saveBackup(data, why) {
  localStorage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: new Date().toISOString(), why, data }));
}

export function restoreBackup() {
  const backup = getBackup();
  if (!backup) return false;
  store.replace(backup.data);
  store.update(() => {}); // counts as a new local change, so the restored data is uploaded
  localStorage.removeItem(BACKUP_KEY);
  return true;
}

// ---------- AES key in IndexedDB (a CryptoKey cannot go in localStorage) ----------

function openKeyDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('prepa-foot-keys', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function keyDb(mode, action) {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const req = action(db.transaction('keys', mode).objectStore('keys'));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const loadKey = () => keyDb('readonly', (s) => s.get('main')).catch(() => null);
const storeKey = (value) => keyDb('readwrite', (s) => s.put(value, 'main'));
const forgetKey = () => keyDb('readwrite', (s) => s.delete('main')).catch(() => {});

// ---------- Supabase REST ----------

// In French; the screens show them with t().
const FRENCH_ERRORS = {
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  email_not_confirmed: 'Ce compte n\'est pas encore confirmé. Demande au responsable de l\'appli de vérifier ton compte.',
  user_banned: 'Ce compte est bloqué.',
  over_request_rate_limit: 'Trop d\'essais. Attends quelques minutes avant de réessayer.',
  over_email_send_rate_limit: 'Trop d\'e-mails envoyés. Réessaie dans une heure.',
  weak_password: 'Mot de passe trop faible.',
  reauthentication_needed: 'Reconnecte-toi, puis recommence.',
  session_not_found: 'Ta session a expiré : reconnecte-toi.',
};

async function call(path, { method = 'GET', body, headers = {}, auth = true } = {}) {
  if (!syncAvailable()) throw new Error('La synchro n\'est pas configurée.');
  if (auth) await freshSession();
  let res;
  try {
    res = await fetch(server.url + path, {
      method,
      headers: {
        apikey: server.publishableKey,
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: `Bearer ${getConfig().session.access_token}` } : {}),
        ...headers,
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Pas de réseau. Réessaie quand tu es connecté.');
  }
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const code = json?.error_code || json?.code;
    const err = new Error(FRENCH_ERRORS[code] || json?.msg || json?.message || json?.error_description || `Erreur ${res.status}`);
    err.status = res.status;
    err.code = code;
    throw err;
  }
  return json;
}

function keepSession(json, user = json.user) {
  setConfig({
    session: {
      access_token: json.access_token,
      refresh_token: json.refresh_token,
      expires_at: Number(json.expires_at) || Math.floor(Date.now() / 1000) + Number(json.expires_in),
      user_id: user.id,
      email: user.email,
    },
  });
}

/** Renews the access token a minute before it expires. */
async function freshSession() {
  const { session } = getConfig();
  if (!session) throw new Error('Pas connecté.');
  if (session.expires_at * 1000 - 60000 > Date.now()) return;
  try {
    const json = await call('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', body: { refresh_token: session.refresh_token }, auth: false,
    });
    keepSession(json);
  } catch (err) {
    if (err.status >= 400 && err.status < 500) await lockOut('Ta session a expiré : reconnecte-toi.');
    throw err;
  }
}

// ---------- Accounts ----------

export function initSync(config = {}) {
  const url = String(config.url || '').trim().toLowerCase().replace(/\/+$/, '');
  const key = String(config.publishableKey || '').trim();
  server = isSupabaseUrl(url) && isPublicKey(key) ? { url, publishableKey: key } : { url: '', publishableKey: '' };
  // Older version (address and key typed in Réglages, separate passphrase): sign in again.
  const cfg = getConfig();
  if (cfg.anonKey || (cfg.session && cfg.scheme !== SCHEME)) {
    localStorage.setItem(CONFIG_KEY, JSON.stringify({
      scheme: SCHEME, notice: 'La connexion a changé : connecte-toi avec ton e-mail et ton mot de passe.',
    }));
    forgetKey();
  }
}

export const syncAvailable = () => Boolean(server.url);

export function status() {
  const cfg = getConfig();
  return {
    available: syncAvailable(),
    signedIn: Boolean(cfg.session),
    email: cfg.session?.email,
    localOnly: Boolean(cfg.localOnly),
    lastSyncAt: cfg.lastSyncAt,
    lastError: cfg.lastError,
    notice: cfg.notice,
    pending: (store.get()?.updatedAt || 0) > (cfg.synced || 0),
  };
}

/** True when the app should open on the sign-in page. */
export async function needsSignIn() {
  if (!syncAvailable()) return false;
  const cfg = getConfig();
  if (cfg.localOnly && !cfg.session) return false;
  return !cfg.session || !(await loadKey());
}

/** Same, without waiting (checked at every screen change): no session and no "without account" choice. */
export function mustSignIn() {
  const cfg = getConfig();
  return syncAvailable() && !cfg.session && !cfg.localOnly;
}

export function continueWithoutAccount() {
  setConfig({ localOnly: true, notice: null });
}

/**
 * The data on this device belongs to the last person who signed in here.
 * If someone else signs in, their data must not mix with it: start empty.
 */
function switchOwner(userId) {
  const { ownerId } = getConfig();
  if (ownerId && ownerId !== userId) {
    store.reset(undefined, { asChange: false });
    localStorage.removeItem(BACKUP_KEY);
    setConfig({ synced: 0, lastSyncAt: null });
  }
  setConfig({ ownerId: userId, scheme: SCHEME, localOnly: false, notice: null, lastError: null });
}

const passwordLogin = (email, password) => call('/auth/v1/token?grant_type=password', {
  method: 'POST', body: { email, password }, auth: false,
});

/**
 * Signs in. Returns { needsNewPassword }: true on the first sign-in (temporary
 * password from the admin); the app then asks the player to choose their own.
 */
export async function signIn(email, password) {
  const cleanEmail = email.trim().toLowerCase();
  const account = await deriveAccount(cleanEmail, password);
  let json;
  let temporary = false;
  try {
    json = await passwordLogin(cleanEmail, account.authSecret);
  } catch (err) {
    if (err.code !== 'invalid_credentials') throw err;
    json = await passwordLogin(cleanEmail, password); // first sign-in, password set by the admin
    temporary = true;
  }
  switchOwner(json.user.id);
  keepSession(json);
  if (temporary || !json.user.user_metadata?.pf_ready) return { needsNewPassword: true };
  await storeKey({ key: account.key, keyId: account.keyId });
  await syncNow(); // the data of the account first, so a known player is not asked to create a prépa
  return { needsNewPassword: false };
}

/**
 * Sets the player's own password (first sign-in, invitation, forgotten password).
 * The online copy is then encrypted with the new key, from this device's data.
 */
export async function setNewPassword(password, consent) {
  if (password.length < MIN_PASSWORD) throw new Error(t('Au moins {n} caractères.', { n: MIN_PASSWORD }));
  const { session } = getConfig();
  if (!session) throw new Error('Ta session a expiré : reconnecte-toi.');
  const account = await deriveAccount(session.email, password);
  let samePassword = false;
  try {
    await call('/auth/v1/user', {
      method: 'PUT', body: { password: account.authSecret, data: { pf_ready: true, pf_consent: consent } },
    });
  } catch (err) {
    if (err.code !== 'same_password') throw err;
    samePassword = true; // same password as before: same key, the online copy still opens
    await call('/auth/v1/user', { method: 'PUT', body: { data: { pf_ready: true, pf_consent: consent } } });
  }
  await storeKey({ key: account.key, keyId: account.keyId });
  if (!samePassword) setConfig({ forcePush: true });
  return syncNow();
}

/** Changes the password from Réglages: checks the current one first. */
export async function changePassword(current, next) {
  const stored = await loadKey();
  const { session } = getConfig();
  const check = await deriveAccount(session.email, current);
  if (!stored || check.keyId !== stored.keyId) throw new Error('Mot de passe actuel incorrect.');
  const { pf_consent: consent } = (await call('/auth/v1/user')).user_metadata || {};
  return setNewPassword(next, consent || new Date().toISOString());
}

/** Sends the "forgotten password" e-mail. Same answer whether the account exists or not. */
export async function sendRecovery(email) {
  const back = encodeURIComponent(location.origin + location.pathname);
  await call(`/auth/v1/recover?redirect_to=${back}`, { method: 'POST', body: { email: email.trim().toLowerCase() }, auth: false });
}

/**
 * Invitation and "forgotten password" links come back to the app with the
 * session in the address (#access_token=...&type=recovery). We keep the session,
 * remove it from the address at once, and ask for a new password.
 */
export async function handleAuthRedirect() {
  const hash = location.hash.slice(1);
  if (!/(^|&)(access_token|error_description)=/.test(hash)) return null;
  const params = new URLSearchParams(hash);
  history.replaceState(null, '', `${location.pathname}${location.search}#/connexion`);
  if (params.get('error_description')) {
    const expired = params.get('error_code') === 'otp_expired';
    return { error: expired ? 'Ce lien a expiré ou a déjà servi. Demande-en un nouveau.' : params.get('error_description') };
  }
  const tokens = {
    access_token: params.get('access_token'),
    refresh_token: params.get('refresh_token'),
    expires_at: params.get('expires_at'),
    expires_in: params.get('expires_in') || 3600,
  };
  setConfig({ session: { ...tokens, expires_at: Number(tokens.expires_at) || Math.floor(Date.now() / 1000) + Number(tokens.expires_in) } });
  try {
    const user = await call('/auth/v1/user');
    switchOwner(user.id);
    keepSession(tokens, user);
    await forgetKey();
    return { type: params.get('type'), needsNewPassword: true };
  } catch (err) {
    setConfig({ session: null });
    return { error: err.message };
  }
}

/** Ends the session here. `wipe`: also remove this person's data from the device. */
export async function signOut({ wipe = false } = {}) {
  try { await call('/auth/v1/logout', { method: 'POST' }); } catch { /* offline: forget anyway */ }
  await forgetKey();
  setConfig({ session: null, forcePush: false, lastError: null });
  if (wipe) {
    store.reset(undefined, { asChange: false });
    localStorage.removeItem(BACKUP_KEY);
    setConfig({ ownerId: null, synced: 0, lastSyncAt: null });
  }
}

/** Deletes the account and its online copy (function delete_my_account, see supabase/schema.sql). */
export async function deleteAccount() {
  await call('/rest/v1/rpc/delete_my_account', { method: 'POST', body: {} });
  await forgetKey();
  setConfig({ session: null, ownerId: null, synced: 0, lastSyncAt: null, localOnly: true, forcePush: false });
}

let onLocked = () => {};

/** app.js passes what to do when the user must sign in again (go to the sign-in page). */
export function setOnLocked(fn) {
  onLocked = fn;
}

async function lockOut(message) {
  await forgetKey();
  setConfig({ session: null, lastError: null, notice: message });
  onLocked();
}

// ---------- Sync ----------

async function fetchVault() {
  const rows = await call(`/rest/v1/${TABLE}?select=salt,iv,data,updated_at`);
  return rows[0] || null;
}

async function pushVault(key, tag) {
  const local = store.get();
  if (!local.updatedAt) { local.updatedAt = Date.now(); store.save(); }
  const { iv, data } = await encryptJSON(local, key);
  await call(`/rest/v1/${TABLE}?on_conflict=user_id`, {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: {
      user_id: getConfig().session.user_id, salt: tag, iv, data, iterations: ITERATIONS, updated_at: local.updatedAt,
    },
  });
  return local.updatedAt;
}

let running = null;
let onPulled = () => {};

/** app.js passes a function that re-renders the screen after new data came in. */
export function setOnPulled(fn) {
  onPulled = fn;
}

export function syncNow() {
  running ??= doSync().finally(() => { running = null; });
  return running;
}

async function doSync() {
  const cfg = getConfig();
  if (!syncAvailable() || !cfg.session) return 'off';
  const stored = await loadKey();
  if (!stored) return 'locked';
  try {
    const vault = await fetchVault();
    const tag = `${SCHEME}:${stored.keyId}`;
    if (vault && vault.salt !== tag && !cfg.forcePush) {
      // Encrypted with another key: the password was changed on another device.
      await lockOut('Ton mot de passe a changé sur un autre appareil : reconnecte-toi avec le nouveau.');
      return 'locked';
    }
    const local = store.get();
    const action = cfg.forcePush ? 'push'
      : decide({ local: local.updatedAt || 0, remote: vault ? Number(vault.updated_at) : null, synced: cfg.synced || 0 });
    let { synced } = cfg;

    if (action.startsWith('pull')) {
      const remoteData = await decryptJSON(vault, stored.key);
      if (action !== 'pull') saveBackup(local, action === 'pull-first' ? 'avant la première synchro' : 'conflit');
      store.replace(remoteData);
      synced = Number(vault.updated_at);
      onPulled(action);
    } else if (action.startsWith('push')) {
      if (action === 'push-conflict') saveBackup(await decryptJSON(vault, stored.key), 'conflit');
      synced = await pushVault(stored.key, tag);
    }
    setConfig({ synced, forcePush: false, lastSyncAt: new Date().toISOString(), lastError: null });
    return action;
  } catch (err) {
    if (getConfig().session) setConfig({ lastError: navigator.onLine === false ? 'Hors ligne : la synchro reprendra plus tard.' : err.message });
    return 'error';
  }
}

let timer = null;

/** After a change, wait a few seconds (several ticks in a row = one upload). */
export function scheduleSync() {
  if (!getConfig().session) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, 4000);
}

/** Called once at start: sync now, after each change, and when the app comes back to the front. */
export function startSync() {
  store.setOnChange(scheduleSync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  window.addEventListener('online', syncNow);
  syncNow();
}
