// End-to-end encryption for the sync. The data is encrypted on the device,
// with a key made from a passphrase that never leaves it: the server only
// ever stores unreadable bytes. Only the browser's built-in Web Crypto is used.
//
// - Key: PBKDF2-SHA256 (600 000 rounds, OWASP 2023) from the passphrase + a random salt.
// - Cipher: AES-256-GCM, a new random 12-byte IV for each encryption.
//   GCM also detects any change to the bytes, and a wrong passphrase.

export const ITERATIONS = 600000;
export const MIN_PASSPHRASE = 12;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toB64(bytes) {
  const arr = new Uint8Array(bytes);
  let text = '';
  // Chunks, because String.fromCharCode(...hugeArray) overflows the call stack.
  for (let i = 0; i < arr.length; i += 0x8000) text += String.fromCharCode(...arr.subarray(i, i + 0x8000));
  return btoa(text);
}

export function fromB64(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** Passphrase + salt -> AES key. Not extractable: no script can read the key bytes. */
export async function deriveKey(passphrase, salt, iterations = ITERATIONS) {
  const base = await crypto.subtle.importKey(
    'raw', encoder.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function encryptJSON(value, key) {
  const iv = randomBytes(12);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(value)));
  return { iv: toB64(iv), data: toB64(cipher) };
}

/** Throws if the key is wrong or the bytes were changed. */
export async function decryptJSON({ iv, data }, key) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, key, fromB64(data));
  return JSON.parse(decoder.decode(plain));
}
