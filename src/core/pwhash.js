// The device keeps a hash of the sign-in password so the idle lock opens offline. A lawyer's password is a short
// numeric code, so a quick hash (one SHA-256) could be reversed in a second by anyone who copies it from the phone.
// PBKDF2 with many rounds makes each guess slow. Old records ({salt, hash}) still open once and are then replaced.
export const PBKDF2_ROUNDS = 310000;
const enc = (s) => new TextEncoder().encode(s);
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s) => Uint8Array.from(String(s).match(/../g) || [], (x) => parseInt(x, 16));

async function pbkdf2(pw, salt, rounds) {
  const key = await crypto.subtle.importKey('raw', enc(String(pw)), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256));
}
/** A new record for this password: {v: 2, salt, rounds, hash}. */
export async function localHash(pw, rounds = PBKDF2_ROUNDS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { v: 2, salt: hex(salt), rounds, hash: await pbkdf2(pw, salt, rounds) };
}
/** Same length compare that doesn't stop at the first different character. */
function same(a, b) { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; }
export async function checkLocalHash(rec, pw) {
  if (!rec?.hash) return false;
  if (rec.v === 2) return same(await pbkdf2(pw, unhex(rec.salt), +rec.rounds || PBKDF2_ROUNDS), rec.hash);
  // old one-round record
  return same(hex(await crypto.subtle.digest('SHA-256', enc(rec.salt + ':' + pw))), rec.hash);
}
