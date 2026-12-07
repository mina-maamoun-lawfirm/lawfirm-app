// Phone updates (the web zip) are signed in the release build with the same private key that signs the APK.
// The app carries only the public key (otaKey.js, written by the build) and refuses any zip whose signature doesn't
// match — so whoever gets hold of the GitHub upload token still can't push his own code to the phones.
// The signed text binds the version and the minimum APK too, so an old zip can't be passed off as a new version.
export const otaMessage = (version, apkMin, sha256hex) => `lawfirm-ota\n${version}\n${apkMin || ''}\n${sha256hex}`;

const b64bytes = (s) => Uint8Array.from(atob(String(s).replace(/\s+/g, '')), (c) => c.charCodeAt(0));
export async function sha256hex(bytes) {
  const b = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** true only when sig (base64) is the release key's signature over this zip, version and apkMin. */
export async function verifyOta({ zip, version, apkMin, sig, pubKey }) {
  if (!pubKey || !sig || !zip?.length || !version) return false;
  try {
    const key = await crypto.subtle.importKey('spki', b64bytes(pubKey), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const msg = new TextEncoder().encode(otaMessage(version, apkMin, await sha256hex(zip)));
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64bytes(sig), msg);
  } catch { return false; }
}

/** File names inside the zip that are safe to write under the update folder (no «..», no absolute paths). */
export function safeZipName(n) {
  const s = String(n);
  if (!s || s.length > 300 || s.includes('\\') || s.includes('\0') || s.startsWith('/') || /^[a-z]:/i.test(s)) return false;
  return s.split('/').every((p) => p !== '..' && p !== '.');
}
