// Encryption, accounts and sync decisions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveAccount, encryptJSON, decryptJSON, toB64, fromB64 } from '../js/crypto.js';
import { decide, isSupabaseUrl, keyRole, isPublicKey } from '../js/sync.js';

const FAST = 1000; // fewer PBKDF2 rounds, only to keep the tests quick
const derive = (email, password) => deriveAccount(email, password, FAST);

test('one password gives a server secret and a separate encryption key', async () => {
  const a = await derive('Joueur@Club.fr ', 'mon mot de passe');
  const b = await derive('joueur@club.fr', 'mon mot de passe');
  assert.equal(a.authSecret, b.authSecret);        // e-mail case and spaces do not matter
  assert.equal(a.keyId, b.keyId);
  assert.ok(!a.authSecret.includes('mon mot de passe'));
  assert.match(a.authSecret, /^Pf-[0-9a-f]{64}$/);
  const other = await derive('autre@club.fr', 'mon mot de passe');
  assert.notEqual(other.authSecret, a.authSecret);  // same password, other person: other secret
  assert.notEqual(other.keyId, a.keyId);
});

test('encrypt then decrypt gives the same data back, and the cipher text is unreadable', async () => {
  const { key } = await derive('a@b.fr', 'quatre mots au hasard');
  const data = { logs: { pains: [{ zone: 'genou', intensity: 4 }] }, note: 'éèà ✓' };
  const box = await encryptJSON(data, key);
  assert.doesNotMatch(atob(box.data), /genou/);
  assert.deepEqual(await decryptJSON(box, key), data);
});

test('a wrong password or a changed byte is refused', async () => {
  const good = (await derive('a@b.fr', 'le bon mot de passe')).key;
  const box = await encryptJSON({ a: 1 }, good);
  await assert.rejects(decryptJSON(box, (await derive('a@b.fr', 'un mauvais mot')).key));
  const bytes = fromB64(box.data);
  bytes[0] ^= 1;
  await assert.rejects(decryptJSON({ iv: box.iv, data: toB64(bytes) }, good));
});

test('each encryption uses a new IV', async () => {
  const { key } = await derive('a@b.fr', 'quatre mots au hasard');
  const a = await encryptJSON({ a: 1 }, key);
  const b = await encryptJSON({ a: 1 }, key);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
});

test('sync decision', () => {
  assert.equal(decide({ local: 5, remote: null, synced: 0 }), 'push');        // first device
  assert.equal(decide({ local: 5, remote: 9, synced: 0 }), 'pull-first');     // second device
  assert.equal(decide({ local: 9, remote: 9, synced: 9 }), 'none');
  assert.equal(decide({ local: 12, remote: 9, synced: 9 }), 'push');
  assert.equal(decide({ local: 9, remote: 15, synced: 9 }), 'pull');
  assert.equal(decide({ local: 20, remote: 15, synced: 9 }), 'push-conflict');
  assert.equal(decide({ local: 12, remote: 15, synced: 9 }), 'pull-conflict');
});

test('the session is only sent to a Supabase project address', () => {
  assert.ok(isSupabaseUrl('https://abcd1234.supabase.co'));
  assert.ok(!isSupabaseUrl('http://abcd1234.supabase.co'));
  assert.ok(!isSupabaseUrl('https://abcd.supabase.co.evil.com'));
  assert.ok(!isSupabaseUrl('https://evil.com/abcd.supabase.co'));
});

test('only a public key is accepted in the app', () => {
  const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.sig`;
  assert.equal(keyRole(jwt('anon')), 'anon');
  assert.ok(isPublicKey(jwt('anon')));
  assert.ok(isPublicKey('sb_publishable_abc'));
  assert.ok(!isPublicKey(jwt('service_role')));
  assert.ok(!isPublicKey('sb_secret_abc'));
});
