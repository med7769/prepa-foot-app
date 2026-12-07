// Encrypted sync between the phone and the PC, through the user's own
// Supabase project (free). Plain fetch() calls to its REST API: no SDK.
//
// What the server stores: one row per user with { salt, iv, data, updated_at },
// where `data` is the whole app data encrypted on the device (crypto.js).
// Row Level Security on the table lets a signed-in user read only their own row.
//
// What stays on the device only: the passphrase (never stored), the AES key
// (non-extractable, in IndexedDB), the Supabase session (localStorage, key
// `foot-app-sync`, never synced nor exported).

import * as store from './storage.js';
import { deriveKey, encryptJSON, decryptJSON, randomBytes, toB64, fromB64, ITERATIONS, MIN_PASSPHRASE } from './crypto.js';

const CONFIG_KEY = 'foot-app-sync';
const BACKUP_KEY = 'foot-app-backup';
const TABLE = 'vaults';

// ---------- Pure rules (tested in tests/sync.test.js) ----------

/** Only a real Supabase project address is accepted, so the session is never sent elsewhere. */
export function isSupabaseUrl(url) {
  return /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url);
}

/** Role written inside an old-style key (a JWT): "anon" or "service_role". */
export function keyRole(key) {
  try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role; } catch { return null; }
}

/**
 * What to do, from three timestamps (ms):
 * - local: last change on this device; remote: last change in the cloud (null if no row yet);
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

const loadKey = () => keyDb('readonly', (s) => s.get('main'));
const storeKey = (value) => keyDb('readwrite', (s) => s.put(value, 'main'));
const forgetKey = () => keyDb('readwrite', (s) => s.delete('main'));

// ---------- Supabase REST ----------

const FRENCH_ERRORS = {
  'Invalid API key': 'Clé publique refusée : recopie-la avec le bouton Copy de Supabase (Project Settings, API Keys), et vérifie qu\'elle va avec l\'adresse du projet.',
  'Invalid login credentials': 'E-mail ou mot de passe incorrect.',
  'Email not confirmed': 'Ce compte n\'est pas confirmé : dans Supabase, recrée l\'utilisateur en cochant « Auto Confirm User ».',
};

async function call(path, { method = 'GET', body, headers = {}, auth = true } = {}) {
  const cfg = getConfig();
  if (!isSupabaseUrl(cfg.url)) throw new Error('Adresse du projet invalide.');
  if (auth) await freshSession();
  const res = await fetch(cfg.url + path, {
    method,
    headers: {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json',
      ...(auth ? { Authorization: `Bearer ${getConfig().session.access_token}` } : {}),
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const raw = json?.msg || json?.message || json?.error_description || `Erreur ${res.status}`;
    const err = new Error(FRENCH_ERRORS[raw] || raw);
    err.status = res.status;
    throw err;
  }
  return json;
}

function keepSession(json) {
  setConfig({
    session: {
      access_token: json.access_token,
      refresh_token: json.refresh_token,
      expires_at: json.expires_at || Math.floor(Date.now() / 1000) + json.expires_in,
      user_id: json.user.id,
    },
  });
}

/** Renews the access token a minute before it expires. */
async function freshSession() {
  const { session } = getConfig();
  if (!session) throw new Error('Pas connecté.');
  if (session.expires_at * 1000 - 60000 > Date.now()) return;
  try {
    keepSession(await call('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', body: { refresh_token: session.refresh_token }, auth: false,
    }));
  } catch (err) {
    if (err.status >= 400 && err.status < 500) setConfig({ session: null }); // revoked: sign in again
    throw err;
  }
}

/** The password goes to Supabase only; it is never stored by the app. */
export async function signIn({ url, anonKey, email, password }) {
  const cleanUrl = url.trim().toLowerCase().replace(/\/+$/, '');
  if (!isSupabaseUrl(cleanUrl)) throw new Error('L\'adresse doit ressembler à https://xxxx.supabase.co');
  const key = anonKey.replace(/\s+/g, ''); // spaces or line breaks picked up by the copy
  if (/^sb_secret_/.test(key) || keyRole(key) === 'service_role') {
    throw new Error('Ceci est la clé secrète : ne la mets jamais dans l\'appli. Prends la clé publishable (sb_publishable_…) ou anon.');
  }
  if (!/^(sb_publishable_|eyJ)/.test(key)) {
    throw new Error('La clé doit commencer par « sb_publishable_ » ou « eyJ », en minuscules. Vérifie que le téléphone n\'a pas mis de majuscule au début.');
  }
  setConfig({ url: cleanUrl, anonKey: key, email: email.trim() });
  keepSession(await call('/auth/v1/token?grant_type=password', {
    method: 'POST', body: { email: email.trim(), password }, auth: false,
  }));
}

/** Leaves the data on this device, forgets the session and the key. */
export async function signOut() {
  try { await call('/auth/v1/logout', { method: 'POST' }); } catch { /* offline: forget anyway */ }
  await forgetKey();
  setConfig({ session: null, synced: 0, lastSyncAt: null, lastError: null });
}

async function fetchVault() {
  const rows = await call(`/rest/v1/${TABLE}?select=salt,iv,data,updated_at,iterations`);
  return rows[0] || null;
}

async function pushVault(key, salt) {
  const local = store.get();
  if (!local.updatedAt) { local.updatedAt = Date.now(); store.save(); }
  const { iv, data } = await encryptJSON(local, key);
  await call(`/rest/v1/${TABLE}?on_conflict=user_id`, {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: {
      user_id: getConfig().session.user_id, salt, iv, data, iterations: ITERATIONS, updated_at: local.updatedAt,
    },
  });
  return local.updatedAt;
}

// ---------- Passphrase and sync ----------

export const status = () => {
  const cfg = getConfig();
  return {
    configured: Boolean(cfg.url),
    signedIn: Boolean(cfg.session),
    email: cfg.email,
    url: cfg.url,
    lastSyncAt: cfg.lastSyncAt,
    lastError: cfg.lastError,
  };
};

export async function hasKey() {
  return Boolean(await loadKey().catch(() => null));
}

/** Is there already an encrypted copy online? (Then the passphrase must match it.) */
export async function vaultExists() {
  return Boolean(await fetchVault());
}

/**
 * Turns the passphrase into the key. With a copy online, the key must open it
 * (otherwise: wrong passphrase). Without one, a new salt is made.
 */
export async function unlock(passphrase) {
  if (passphrase.length < MIN_PASSPHRASE) throw new Error(`Au moins ${MIN_PASSPHRASE} caractères.`);
  const vault = await fetchVault();
  const salt = vault ? fromB64(vault.salt) : randomBytes(16);
  const key = await deriveKey(passphrase, salt, vault?.iterations || ITERATIONS);
  if (vault) {
    try { await decryptJSON(vault, key); } catch { throw new Error('Phrase secrète incorrecte.'); }
  }
  await storeKey({ key, salt: toB64(salt) });
  setConfig({ synced: 0 });
  return syncNow();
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
  if (!cfg.session) return 'off';
  const stored = await loadKey().catch(() => null);
  if (!stored) return 'locked';
  try {
    const vault = await fetchVault();
    if (vault && vault.salt !== stored.salt) {
      // The online copy was made with another passphrase (reset from the other device).
      await forgetKey();
      setConfig({ lastError: 'La phrase secrète a changé sur l\'autre appareil : retape-la.' });
      return 'locked';
    }
    const local = store.get();
    const action = decide({ local: local.updatedAt || 0, remote: vault ? Number(vault.updated_at) : null, synced: cfg.synced || 0 });
    let synced = cfg.synced;

    if (action.startsWith('pull')) {
      const remoteData = await decryptJSON(vault, stored.key);
      if (action !== 'pull') saveBackup(local, action === 'pull-first' ? 'avant la première synchro' : 'conflit');
      store.replace(remoteData);
      synced = Number(vault.updated_at);
      onPulled(action);
    } else if (action.startsWith('push')) {
      if (action === 'push-conflict') saveBackup(await decryptJSON(vault, stored.key), 'conflit');
      synced = await pushVault(stored.key, stored.salt);
    }
    setConfig({ synced, lastSyncAt: new Date().toISOString(), lastError: null });
    return action;
  } catch (err) {
    setConfig({ lastError: navigator.onLine === false ? 'Hors ligne : la synchro reprendra plus tard.' : err.message });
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
