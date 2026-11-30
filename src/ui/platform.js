// Bridges to the host: Electron (window.lawfirm from preload), Capacitor (Android), or a plain browser.
const E = typeof window !== 'undefined' ? window.lawfirm : null;
const Cap = typeof window !== 'undefined' ? window.Capacitor : null;
export const isElectron = !!E;
export const isAndroid = !!(Cap && Cap.getPlatform && Cap.getPlatform() === 'android');
export const appVersion = (E && E.version) || (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev');

export async function notify(title, body) {
  try {
    if (isAndroid) {
      const { LocalNotifications: LN } = await import('@capacitor/local-notifications');
      if (LN) { await LN.requestPermissions?.(); await LN.schedule({ notifications: [{ id: Math.floor(Math.random() * 2e9), title, body }] }); return; }
    }
    if ('Notification' in window) {
      if (Notification.permission === 'default') await Notification.requestPermission();
      if (Notification.permission === 'granted') new Notification(title, { body, dir: 'rtl', lang: 'ar' });
    }
  } catch (e) { console.warn('notify', e); }
}

export function openExternal(url) {
  if (E) return E.openExternal(url);
  if (isAndroid) { window.location.href = url; return; } // Capacitor hands non-app links to the phone's browser
  const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.click();
}

/** Save bytes to a file. Electron: real folder (returns path). Browser: download. */
export async function saveFile(name, data, { folder = 'تصدير', reveal = true } = {}) {
  if (E) { const p = await E.saveFile({ name, data: data instanceof ArrayBuffer ? new Uint8Array(data) : data, folder }); if (reveal) E.reveal(p); return p; }
  const blob = data instanceof Blob ? data : new Blob([data]);
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return name;
}

/** Render an HTML document to PDF (Electron) or open the print dialog (browser). */
export async function htmlToPdf(html, name, { open = true, sub = '' } = {}) {
  if (E) { const p = await E.pdf({ html, name, open, sub }); return p; }
  const w = window.open('', '_blank'); if (!w) return null;
  w.document.write(html); w.document.close(); setTimeout(() => w.print(), 400); return null;
}
export const reveal = (p) => E && E.reveal(p);

export const backupApi = E ? {
  folders: () => E.backupFolders(),
  setFolders: (f) => E.setBackupFolders(f),
  pick: () => E.pickFolder(),
  write: (name, data) => E.writeBackup({ name, data: data instanceof Uint8Array ? data : new Uint8Array(data) }),
  lastRun: () => E.lastBackup(),
} : null;

export const updater = E ? { check: () => E.checkUpdate(), onStatus: (cb) => E.onUpdateStatus(cb), install: () => E.installUpdate() } : null;

/** Android: look at the latest GitHub release.
 *  web: a zip of the app screens that installs by itself (no APK) when this phone's APK is new enough.
 *  apk: a full APK, only needed when the release changed the native part (or the phone's APK is too old). */
export async function checkAndroidUpdate(repo) {
  if (!isAndroid || !repo) return null;
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    const latest = (j.tag_name || '').replace(/^v/, '');
    if (!latest || cmpVer(latest, appVersion) <= 0) return null;
    const assets = j.assets || [];
    const apk = assets.find((a) => a.name.endsWith('.apk'));
    const web = assets.find((a) => /^web-.*\.zip$/.test(a.name));
    const need = web && (web.name.match(/-apk([\d.]+)\.zip$/) || [])[1];
    let native = '0';
    try { const { App } = await import('@capacitor/app'); native = (await App.getInfo()).version; } catch { /* old */ }
    const webOk = !!(web && need && cmpVer(native, need) >= 0 && hasLiveUpdate());
    return { version: latest, url: apk?.browser_download_url, web: webOk ? web.browser_download_url : null };
  } catch { /* offline */ }
  return null;
}
const hasLiveUpdate = () => !!(Cap && Cap.isPluginAvailable && Cap.isPluginAvailable('CapacitorUpdater'));
async function updaterPlugin() { const m = await import('@capgo/capacitor-updater'); return m.CapacitorUpdater; }
/** Tell the updater this version started fine (otherwise it goes back to the previous one). */
export async function liveUpdateReady() { if (isAndroid && hasLiveUpdate()) { try { await (await updaterPlugin()).notifyAppReady(); } catch { /* ignore */ } } }
/** Download the new screens; they apply the next time the app is closed and opened (or now, if asked). */
export async function liveUpdate(u, now = false) {
  const U = await updaterPlugin();
  const b = await U.download({ url: u.web, version: u.version });
  if (now) await U.set({ id: b.id }); else await U.next({ id: b.id });
  return true;
}
export function cmpVer(a, b) { const x = a.split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; }

// ---- Fingerprint / face unlock (Android biometrics, Windows Hello) ----
async function androidBio() { const m = await import('@aparajita/capacitor-biometric-auth'); return m.BiometricAuth; }
export async function bioAvailable() {
  try {
    if (E && E.bioAvailable) return !!(await E.bioAvailable());
    if (isAndroid) { const B = await androidBio(); const r = await B.checkBiometry(); return !!r.isAvailable; }
  } catch (e) { console.warn('bio', e); }
  return false;
}
/** Returns true only when the device confirmed the owner. */
export async function bioVerify(reason = 'افتح البرنامج') {
  try {
    if (E && E.bioVerify) return !!(await E.bioVerify(reason)).ok;
    if (isAndroid) {
      const B = await androidBio();
      await B.authenticate({ reason, androidTitle: 'MINA MAAMOUN LAWFIRM', androidSubtitle: reason, cancelTitle: 'استخدم الرقم السري', allowDeviceCredential: false });
      return true;
    }
  } catch (e) { console.warn('bio', e); }
  return false;
}

// ---- current position for attendance (taken once, never tracked) ----
/** Returns {lat, lng, acc} or {error: 'denied'|'off'|'pc'|'timeout'|'other'} */
export async function currentPosition() {
  try {
    if (isAndroid) {
      const { Geolocation: G } = await import('@capacitor/geolocation');
      try { const p = await G.checkPermissions(); if (p.location !== 'granted') { const r = await G.requestPermissions({ permissions: ['location'] }); if (r.location !== 'granted') return { error: 'denied' }; } }
      catch (e) { if (/disabled|not enabled|location services/i.test(String(e?.message))) return { error: 'off' }; }
      const pos = await G.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
      return { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy || 0) };
    }
    if (E) return { error: 'pc' };
    if (!navigator.geolocation) return { error: 'pc' };
    return await new Promise((res) => navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0) }),
      (e) => res({ error: e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'other' }), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }));
  } catch (e) {
    const m = String(e?.message || e);
    return { error: /denied|permission/i.test(m) ? 'denied' : /disabled|not enabled|services/i.test(m) ? 'off' : /timeout/i.test(m) ? 'timeout' : 'other' };
  }
}
export const mapsLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;
