import { withDigits } from './digits.js';
// Bridges to the host: Electron (window.lawfirm from preload), Capacitor (Android), or a plain browser.
const E = typeof window !== 'undefined' ? window.lawfirm : null;
const Cap = typeof window !== 'undefined' ? window.Capacitor : null;
export const isElectron = !!E;
export const isAndroid = !!(Cap && Cap.getPlatform && Cap.getPlatform() === 'android');
/** The phone layout (same rule the admin shell uses to pick the phone screens). */
export const isPhoneLayout = () => isAndroid || (!isElectron && typeof matchMedia === 'function' && matchMedia('(max-width: 700px)').matches);
export const appVersion = (E && E.version) || (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev');

// where a tapped system notification leads: each app sets it (the notification carries a `go`, read by that app)
let route = null, pendingGo = null, lnHooked = false;
const goTo = (go) => { if (!go) return; try { window.focus(); E?.focusMe?.(); } catch { /* ignore */ } if (route) route(go); else pendingGo = go; };
export function setNotifyRoute(fn) {
  route = fn;
  if (fn && pendingGo) { const g = pendingGo; pendingGo = null; setTimeout(() => fn(g), 0); }
  if (isAndroid && !lnHooked) {
    lnHooked = true;
    import('@capacitor/local-notifications').then(({ LocalNotifications: LN }) => LN?.addListener?.('localNotificationActionPerformed', (a) => goTo(a?.notification?.extra?.go))).catch(() => {});
  }
}

export async function notify(title, body, go) {
  try {
    if (document.documentElement.lang === 'en') { const { tr } = await import('./i18n.jsx'); title = tr(title); body = tr(body); }
    if (isAndroid) {
      const { LocalNotifications: LN } = await import('@capacitor/local-notifications');
      if (LN) { await LN.requestPermissions?.(); await LN.schedule({ notifications: [{ id: Math.floor(Math.random() * 2e9), title, body, ...(go ? { extra: { go } } : {}) }] }); return; }
    }
    if ('Notification' in window) {
      if (Notification.permission === 'default') await Notification.requestPermission();
      if (Notification.permission === 'granted') { const n = new Notification(title, { body, dir: 'rtl', lang: 'ar' }); n.onclick = () => { n.close(); goTo(go); }; }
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
  html = withDigits(html);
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

export const updater = E ? { check: () => E.checkUpdate(), onStatus: (cb) => E.onUpdateStatus(cb), install: () => E.installUpdate(),
  // newer programs also say which version and whether it is already downloaded (older ones simply don't)
  onVersion: (cb) => E.onUpdateVersion?.(cb), state: () => (E.updateState ? E.updateState() : Promise.resolve(null)) } : null;

export function cmpVer(a, b) { const x = a.split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; }

// ---- Fingerprint / face unlock (Android biometrics, Windows Hello) ----
// The plugin object is a Capacitor proxy: returning it from an async function makes `await` call its "then",
// which the plugin doesn't have, so the await never finishes. Hand it back wrapped instead.
async function androidBio() { const m = await import('@aparajita/capacitor-biometric-auth'); return { B: m.BiometricAuth }; }
export let bioInfo = '';
export async function bioAvailable() {
  try {
    if (E && E.bioAvailable) return !!(await E.bioAvailable());
    if (isAndroid) {
      const { B } = await androidBio();
      const r = await Promise.race([B.checkBiometry(), new Promise((_, no) => setTimeout(() => no(new Error('no answer from fingerprint')), 6000))]);
      bioInfo = `isAvailable=${r.isAvailable} strong=${r.strongBiometryIsAvailable} type=${r.biometryType} code=${r.code || '-'} ${r.reason || ''}`;
      return !!r.isAvailable;
    }
  } catch (e) { bioInfo = 'error: ' + (e?.message || e); console.warn('bio', e); }
  return false;
}
/** Returns true only when the device confirmed the owner. */
export async function bioVerify(reason = 'افتح البرنامج') {
  try {
    if (E && E.bioVerify) return !!(await E.bioVerify(reason)).ok;
    if (isAndroid) {
      const { B } = await androidBio();
      await B.authenticate({ reason, androidTitle: 'MINA MAAMOUN LAWFIRM', androidSubtitle: reason, cancelTitle: 'اكتب الباسورد', allowDeviceCredential: false, androidConfirmationRequired: false });
      bioInfo = 'last: ok';
      return true;
    }
  } catch (e) { bioInfo = `last error: ${e?.code || ''} ${e?.message || e}`; console.warn('bio', e); }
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
