// Optional PIN. It keeps a curious person from opening the app; it does not encrypt the records.
// Only the salted hash is kept, and never inside the backup: an old copy must not lock anyone out.

export const ITERATIONS = 310_000;
export const MAX_TRIES = 5;
export const WAIT_MS = 30_000;
export const PIN_RULE = 'Use de 4 a 8 números.';
export const isPin = text => /^\d{4,8}$/.test(text);

const toHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const fromHex = text => Uint8Array.from(text.match(/../g), pair => parseInt(pair, 16));

async function derive(pin, salt, iterations, { subtle }) {
  const key = await subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return toHex(new Uint8Array(bits));
}

export async function createPin(pin, crypto = globalThis.crypto, iterations = ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toHex(salt), hash: await derive(pin, salt, iterations, crypto), iterations, tries: 0, waitUntil: 0 };
}

/** Anything that is not a complete record means "no PIN": a damaged one could never be opened. */
export function parsePin(raw) {
  const valid =
    /^[0-9a-f]{32}$/.test(raw?.salt) &&
    /^[0-9a-f]{64}$/.test(raw?.hash) &&
    Number.isInteger(raw.iterations) &&
    raw.iterations > 0 &&
    raw.iterations <= 2_000_000;
  if (!valid) return null;
  const count = value => (Number.isSafeInteger(value) && value > 0 ? value : 0);
  return {
    salt: raw.salt,
    hash: raw.hash,
    iterations: raw.iterations,
    tries: count(raw.tries),
    waitUntil: count(raw.waitUntil),
  };
}

/** Milliseconds still to wait. Never more than one wait, even if the clock of the phone moved back. */
export const waitLeft = (record, now) => Math.min(WAIT_MS, Math.max(0, record.waitUntil - now));

/** Returns { open, record }: the record to store carries the count of wrong tries. */
export async function tryPin(pin, record, now, crypto = globalThis.crypto) {
  if (waitLeft(record, now)) return { open: false, record };
  const open = isPin(pin) && (await derive(pin, fromHex(record.salt), record.iterations, crypto)) === record.hash;
  if (open) return { open, record: { ...record, tries: 0, waitUntil: 0 } };
  const tries = record.tries + 1;
  return { open, record: { ...record, tries, waitUntil: tries % MAX_TRIES === 0 ? now + WAIT_MS : 0 } };
}
