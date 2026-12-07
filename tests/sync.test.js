// Encryption and sync decisions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveKey, encryptJSON, decryptJSON, randomBytes, toB64, fromB64 } from '../js/crypto.js';
import { decide, isSupabaseUrl } from '../js/sync.js';

const FAST = 1000; // fewer PBKDF2 rounds, only to keep the tests quick

test('encrypt then decrypt gives the same data back, and the cipher text is unreadable', async () => {
  const salt = randomBytes(16);
  const key = await deriveKey('quatre mots au hasard', salt, FAST);
  const data = { logs: { pains: [{ zone: 'genou', intensity: 4 }] }, note: 'éèà ✓' };
  const box = await encryptJSON(data, key);
  assert.doesNotMatch(atob(box.data), /genou/);
  assert.deepEqual(await decryptJSON(box, key), data);
});

test('a wrong passphrase or a changed byte is refused', async () => {
  const salt = randomBytes(16);
  const box = await encryptJSON({ a: 1 }, await deriveKey('la bonne phrase ici', salt, FAST));
  const wrong = await deriveKey('une mauvaise phrase', salt, FAST);
  await assert.rejects(decryptJSON(box, wrong));

  const good = await deriveKey('la bonne phrase ici', salt, FAST);
  const bytes = fromB64(box.data);
  bytes[0] ^= 1;
  await assert.rejects(decryptJSON({ iv: box.iv, data: toB64(bytes) }, good));
});

test('each encryption uses a new IV', async () => {
  const key = await deriveKey('quatre mots au hasard', randomBytes(16), FAST);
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

test('the secret key is recognised and refused', async () => {
  const { keyRole } = await import('../js/sync.js');
  const jwt = (role) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.sig`;
  assert.equal(keyRole(jwt('anon')), 'anon');
  assert.equal(keyRole(jwt('service_role')), 'service_role');
  assert.equal(keyRole('sb_publishable_abc'), null);
});
