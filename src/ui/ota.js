// Phone updates without reinstalling the APK.
// Each release carries web-<version>-apk<min>.zip (the app screens) and latest.json.
// The phone downloads the zip (native HTTP, no browser limits), unpacks it into its own storage and tells
// Capacitor's built-in WebView to serve the app from there. Only after the new version started fine is it
// kept for the next launches, so a broken download can never leave the app unusable; installing a newer
// APK always resets back to the screens inside the APK.
import { appVersion, cmpVer, isAndroid } from './platform.js';
import { verifyOta, safeZipName } from '../core/otaVerify.js';
import { OTA_PUBKEY } from '../core/otaKey.js';

const REPO = 'mina-maamoun-lawfirm/lawfirm-updates';
const NEXT = 'lf.ota.next'; // {version, path} downloaded, waiting for the next start
const TRIES = 'lf.ota.tries';
const LOG = 'lf.ota.log';

const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
export const otaLog = () => get(LOG) || [];
/** A version downloaded earlier and waiting: {version, path} or null. */
export const pendingNext = () => get(NEXT);
function log(msg) { const l = otaLog(); l.unshift(new Date().toLocaleString('ar-EG') + ' — ' + msg); put(LOG, l.slice(0, 8)); }

async function core() { return import('@capacitor/core'); }
async function http(url, blob, text) {
  const { CapacitorHttp } = await core();
  const r = await CapacitorHttp.get({ url, responseType: blob ? 'blob' : text ? 'text' : 'json', headers: { 'Cache-Control': 'no-cache' } });
  if (r.status < 200 || r.status >= 300) throw new Error('HTTP ' + r.status);
  return r.data;
}
async function nativeVersion() { try { const { App } = await import('@capacitor/app'); return (await App.getInfo()).version; } catch { return '0'; } }

/** What the newest release offers this phone: {version, web?, apk?} or null. */
export async function findUpdate() {
  if (!isAndroid) return null;
  let rel;
  try {
    let j = await http(`https://github.com/${REPO}/releases/latest/download/latest.json`);
    if (typeof j === 'string') j = JSON.parse(j);
    rel = j;
  } catch {
    // older releases (before latest.json): read the release list instead
    const j = await http(`https://api.github.com/repos/${REPO}/releases/latest`);
    const assets = j.assets || [];
    const web = assets.find((a) => /^web-.*\.zip$/.test(a.name));
    rel = { version: (j.tag_name || '').replace(/^v/, ''), apk: assets.find((a) => a.name.endsWith('.apk'))?.browser_download_url,
      web: web?.browser_download_url, sig: web && assets.find((a) => a.name === web.name + '.sig')?.browser_download_url, apkMin: web && (web.name.match(/-apk([\d.]+)\.zip$/) || [])[1] };
  }
  if (!rel?.version || cmpVer(rel.version, appVersion) <= 0) return null;
  const native = await nativeVersion();
  const webOk = rel.web && rel.apkMin && cmpVer(native, rel.apkMin) >= 0;
  return { version: rel.version, web: webOk ? rel.web : null, sig: rel.sig || (rel.web ? rel.web + '.sig' : ''), apkMin: rel.apkMin, apk: rel.apk, native };
}

function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }

/** Download + unpack. Returns the folder path. */
export async function download(u, onStep = () => {}) {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { unzipSync } = await import('fflate');
  onStep('بينزّل…');
  const data = await http(u.web, true);
  const bin = Uint8Array.from(atob(String(data).replace(/^data:[^,]*,/, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  // nothing is unpacked unless the release key signed exactly this zip for this version
  let sig = '';
  try { sig = String(await http(u.sig, false, true)).trim(); } catch { /* no signature */ }
  if (!(await verifyOta({ zip: bin, version: u.version, apkMin: u.apkMin, sig, pubKey: OTA_PUBKEY }))) {
    log(`رفض النسخة ${u.version}: التوقيع مش سليم`);
    throw Object.assign(new Error('ملف التحديث مش موقّع من المكتب'), { code: 'ota-signature' });
  }
  const files = unzipSync(bin);
  if (!files['index.html']) throw new Error('الملف ناقص');
  const dir = 'ota/' + u.version;
  try { await Filesystem.rmdir({ path: dir, directory: Directory.Data, recursive: true }); } catch { /* new */ }
  const names = Object.keys(files).filter((n) => !n.endsWith('/'));
  if (names.some((n) => !safeZipName(n))) throw Object.assign(new Error('ملف التحديث فيه مسارات غريبة'), { code: 'ota-signature' });
  let i = 0;
  for (const n of names) {
    await Filesystem.writeFile({ path: `${dir}/${n}`, data: b64(files[n]), directory: Directory.Data, recursive: true });
    if (++i % 10 === 0) onStep(`بيجهّز ${Math.round((i / names.length) * 100)}٪`);
  }
  const { uri } = await Filesystem.getUri({ path: dir, directory: Directory.Data });
  const path = decodeURIComponent(uri.replace(/^file:\/\//, ''));
  put(NEXT, { version: u.version, path }); put(TRIES, 0);
  log(`نزّل النسخة ${u.version}`);
  return path;
}

async function serveFrom(path) { const { WebView } = await core(); await WebView.setServerBasePath({ path }); }

/** Very early on start: switch to a version downloaded last time (at most twice, in case it can't start). */
export async function applyPending() {
  if (!isAndroid) return false;
  const n = get(NEXT);
  if (!n) return false;
  if (cmpVer(n.version, appVersion) <= 0) { put(NEXT, null); return false; } // already running it (or newer APK)
  const t = (get(TRIES) || 0) + 1; put(TRIES, t);
  if (t > 2) { log(`النسخة ${n.version} ما اشتغلتش، رجعت للي قبلها`); put(NEXT, null); return false; }
  try { await serveFrom(n.path); return true; } catch (e) { log('ما قدرش يشغّل النسخة الجديدة: ' + (e?.message || e)); return false; }
}

/** The running version started fine: keep it for the next launches and remove older downloads. */
export async function markGood() {
  if (!isAndroid) return;
  try {
    const { WebView } = await core();
    const { path } = await WebView.getServerBasePath();
    const n = get(NEXT);
    if (n && cmpVer(n.version, appVersion) <= 0) put(NEXT, null);
    put(TRIES, 0);
    if (path && path.includes('/ota/')) {
      await WebView.persistServerBasePath();
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const keep = new Set([appVersion, get(NEXT)?.version].filter(Boolean));
      try {
        const { files } = await Filesystem.readdir({ path: 'ota', directory: Directory.Data });
        for (const f of files) { const name = typeof f === 'string' ? f : f.name; if (!keep.has(name)) await Filesystem.rmdir({ path: 'ota/' + name, directory: Directory.Data, recursive: true }).catch(() => {}); }
      } catch { /* no folder */ }
    }
  } catch (e) { log('markGood: ' + (e?.message || e)); }
}

/** Use the new version right now (the app reloads). */
export async function applyNow(path) { put(TRIES, 1); await serveFrom(path); }

/** Background check on each start; the update starts working the next time the app is opened. */
export async function autoUpdate() {
  if (!isAndroid) return;
  try {
    const u = await findUpdate();
    if (!u) return;
    if (!u.web) { log(`فيه نسخة ${u.version} محتاجة تسطيب APK (الجهاز عليه ${u.native})`); return; }
    if (get(NEXT)?.version === u.version) return;
    await download(u);
  } catch (e) { log('التحديث التلقائي: ' + (e?.message || e)); }
}
