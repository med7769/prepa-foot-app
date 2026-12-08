// End-to-end encryption for the sync. The data is encrypted on the device,
// with a key made from the password, which never leaves it: the server only
// ever stores unreadable bytes. Only the browser's built-in Web Crypto is used.
//
// - Key: PBKDF2-SHA256 (600 000 rounds, OWASP 2023) from the password, salted with the e-mail.
// - Cipher: AES-256-GCM, a new random 12-byte IV for each encryption.
//   GCM also detects any change to the bytes, and a wrong key.

export const ITERATIONS = 600000;
export const MIN_PASSWORD = 10;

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

function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * One password for everything (same idea as password managers):
 * PBKDF2(password, salt = e-mail) gives 64 bytes, split in two.
 * - First half -> `authSecret`, sent to Supabase as the account password.
 *   Supabase never receives the real password, so it cannot rebuild the key.
 * - Second half -> the AES key that encrypts the data. Never leaves the device.
 * `keyId` is a short fingerprint of the key: it tells if the online copy was
 * encrypted with this key, without revealing anything about it.
 */
export async function deriveAccount(email, password, iterations = ITERATIONS) {
  const salt = encoder.encode(`prepa-foot|${email.trim().toLowerCase()}`);
  const base = await crypto.subtle.importKey('raw', encoder.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, 512));
  const keyBytes = bits.slice(32);
  // "Pf-" adds a capital letter and a symbol, in case the project requires them in passwords.
  const authSecret = `Pf-${toHex(bits.subarray(0, 32))}`;
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  const keyId = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', keyBytes))).slice(0, 16);
  bits.fill(0);
  keyBytes.fill(0);
  return { authSecret, key, keyId };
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
