// Secrets made by the app (lawyer codes, client logins): from the system's secure random source, never Math.random.
// The lawyer list on the sign-in screen is public, so the code is the only thing that stands between a stranger and
// the office's data: 8 digits = 90,000,000 tries instead of 900,000 with the old 6.
export const LAWYER_CODE_MIN = 8;

const rnd = () => {
  const c = globalThis.crypto;
  if (!c?.getRandomValues) throw new Error('secure random is not available');
  return c;
};
/** n random picks from alphabet, without modulo bias. */
export function randomFrom(alphabet, n) {
  const A = String(alphabet), lim = 256 - (256 % A.length), out = [];
  const buf = new Uint8Array(Math.min(n * 2 + 16, 65536));
  while (out.length < n) {
    rnd().getRandomValues(buf);
    for (const b of buf) { if (b < lim && out.length < n) out.push(A[b % A.length]); }
  }
  return out.join('');
}
/** n digits, first one never 0 (so it doesn't get lost in a spreadsheet / phone). */
export const randomDigits = (n) => randomFrom('123456789', 1) + randomFrom('0123456789', n - 1);
export const newLawyerCode = () => randomDigits(LAWYER_CODE_MIN);
/** A lawyer code is accepted only as digits and at least LAWYER_CODE_MIN long. */
export const strongLawyerCode = (c) => new RegExp(`^\\d{${LAWYER_CODE_MIN},}$`).test(String(c || ''));
/** device flag: this login signed in with a code shorter than LAWYER_CODE_MIN */
export const weakKey = (uid) => 'lf.weak.' + uid;
