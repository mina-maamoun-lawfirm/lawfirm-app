// Updates in one place, for both apps: a button on the top bar (always there) and a bar that shows by itself once a
// new version is ready. The desktop program downloads updates in the background (electron-updater); the phone
// downloads the new screens in the background (ota.js). Either way the bar offers «حدّث دلوقتي» when it is ready.
import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon, Modal } from './kit.jsx';
import { isElectron, isAndroid, updater, openExternal, appVersion, cmpVer, bioAvailable, bioInfo } from './platform.js';
import { findUpdate, download, applyNow, otaLog, pendingNext } from './ota.js';

export const canUpdate = isElectron || isAndroid;

// kind: '' | 'checking' | 'downloading' | 'none' | 'ready' | 'apk' | 'error'
let st = { kind: '', version: '', msg: '', path: '', url: '' };
const subs = new Set();
const set = (p) => { st = { ...st, ...p }; subs.forEach((f) => f(st)); };
export function useUpdate() {
  const [s, setS] = useState(st);
  useEffect(() => { subs.add(setS); setS(st); return () => { subs.delete(setS); }; }, []);
  return s;
}

/** Desktop: what the program's updater says, in our words. */
function fromDesktop(s) {
  if (s === 'Checking for updates…') return set({ kind: 'checking', msg: '' });
  if (s === 'Updated') return set({ kind: 'none', msg: '' });
  if (s === 'جاهز للتثبيت') return set({ kind: 'ready', msg: '' });
  if (String(s).startsWith('بينزّل')) return set({ kind: 'downloading', msg: s });
  set({ kind: 'error', msg: s });
}

/** Phone: look for a newer release; download the new screens in the background, or point to the new APK. */
async function phoneCheck() {
  set({ kind: 'checking', msg: '' });
  try {
    const u = await findUpdate();
    if (!u) return set({ kind: 'none', msg: '' });
    if (!u.web) return set({ kind: 'apk', version: u.version, url: u.apk || '', msg: '' });
    const n = pendingNext();
    if (n?.version === u.version) return set({ kind: 'ready', version: u.version, path: n.path, msg: '' });
    set({ kind: 'downloading', version: u.version, apk: u.apk || '', msg: 'بينزّل…' });
    const path = await download(u, (m) => set({ msg: m }));
    set({ kind: 'ready', version: u.version, path, msg: '' });
  } catch (e) {
    // an update that isn't signed by the office is never opened; the signed APK is offered instead
    if (e?.code === 'ota-signature') return set({ kind: 'apk', version: st.version, url: st.apk || '', msg: '' });
    set({ kind: 'error', msg: 'ما قدرش يدوّر على تحديث: ' + (e?.message || e) + ' — اتأكد من النت' });
  }
}

let started = false;
/** Once, after the app started fine (main.jsx). The desktop program checks by itself (on start and every 3 hours). */
export function startUpdates() {
  if (started) return; started = true;
  if (isElectron && updater) {
    updater.onStatus(fromDesktop);
    updater.onVersion?.((v) => v && set({ version: v }));
    updater.state?.().then((x) => { if (x?.ready) set({ kind: 'ready', version: x.version || st.version }); }).catch(() => {});
  }
  if (isAndroid) phoneCheck();
}

export function checkNow() {
  if (isElectron) { set({ kind: 'checking', msg: '' }); updater?.check().catch(() => set({ kind: 'error', msg: 'مش قادر يوصل لسيرفر التحديثات، اتأكد من النت' })); return; }
  if (isAndroid) phoneCheck();
}
export function installNow() {
  if (st.kind === 'apk') return st.url && openExternal(st.url);
  if (st.kind !== 'ready') return;
  if (isElectron) return updater.install(); // closes the program, installs and opens it again
  if (isAndroid && st.path) { set({ msg: 'بيفتح على النسخة الجديدة…' }); applyNow(st.path); }
}

const LATER = 'lf.updLater';
/** The bar on top of every screen once a new version is ready («بعدين» hides it until the program is opened again). */
export function UpdateBanner({ style }) {
  const s = useUpdate();
  const [later, setLater] = useState(() => { try { return sessionStorage.getItem(LATER) || ''; } catch { return ''; } });
  if (!canUpdate || (s.kind !== 'ready' && s.kind !== 'apk')) return null;
  const key = s.version || s.kind;
  if (later === key) return null;
  const hide = () => { try { sessionStorage.setItem(LATER, key); } catch { /* ignore */ } setLater(key); };
  return (
    <div class="updbar" style={style}>
      <Icon name="sparkles" size={18} />
      <span class="grow">{s.kind === 'apk' ? `نزلت نسخة جديدة${s.version ? ' ' + s.version : ''} محتاجة تتسطّب مرة واحدة` : `نزلت نسخة جديدة${s.version ? ' ' + s.version : ''}`}{s.msg ? ` — ${s.msg}` : ''}</span>
      <button class="btn sm ok fixed" onClick={installNow}>{s.kind === 'apk' ? 'نزّلها' : 'حدّث دلوقتي'}</button>
      <button class="lnk fixed" onClick={hide}>بعدين</button>
    </div>
  );
}

/** The button on the top bar: always there, with a green dot when a new version is waiting. */
export function UpdateButton({ cls = 'tn-link', label = true }) {
  const s = useUpdate();
  const [open, setOpen] = useState(false);
  if (!canUpdate) return null;
  const hot = s.kind === 'ready' || s.kind === 'apk';
  return (<>
    <button class={cls + ' updbtn'} onClick={() => setOpen(true)} title={hot ? 'فيه نسخة جديدة' : 'التحديث'} aria-label="التحديث">
      {hot && <i class="updot" />}<Icon name="refresh-cw" size={17} />{label && <span>تحديث</span>}
    </button>
    {/* outside the top bar: inside it the window would take the bar's white text */}
    {open && createPortal(<Modal title="التحديث" icon={<Icon name="refresh-cw" />} onClose={() => setOpen(false)}><UpdatePanel /></Modal>, document.body)}
  </>);
}

const LINE = { checking: 'بيدوّر على تحديث…', none: 'عندك آخر نسخة', downloading: 'بينزّل النسخة الجديدة في الخلفية…', ready: 'النسخة الجديدة جاهزة', apk: 'فيه نسخة جديدة محتاجة تتسطّب مرة واحدة' };
function UpdatePanel() {
  const s = useUpdate();
  const busy = s.kind === 'checking' || s.kind === 'downloading';
  return (
    <div class="form" style={{ display: 'grid', gap: 10 }}>
      <div>النسخة اللي عندك: <b class="num">{appVersion}</b>{s.version && cmpVer(s.version, appVersion) > 0 ? <> · الجديدة: <b class="num">{s.version}</b></> : null}</div>
      {(LINE[s.kind] || s.msg) && <div class={s.kind === 'error' ? 'alert red' : 'mute'} style={{ fontSize: 14 }}>{s.kind === 'error' ? s.msg : LINE[s.kind]}{s.kind !== 'error' && s.msg ? ` — ${s.msg}` : ''}</div>}
      <div class="row" style={{ gap: 8 }}>
        {(s.kind === 'ready' || s.kind === 'apk') && <button class="btn pri" onClick={installNow}><Icon name={s.kind === 'apk' ? 'download' : 'refresh-cw'} />{s.kind === 'apk' ? `نزّل النسخة ${s.version}` : 'حدّث دلوقتي'}</button>}
        <button class="btn" onClick={checkNow} disabled={busy}><Icon name="search" />{busy ? 'لحظة…' : 'دوّر على تحديث'}</button>
      </div>
      {s.kind === 'ready' && isElectron && <div class="mute" style={{ fontSize: 12 }}>البرنامج هيتقفل ويتسطّب ويفتح تاني لوحده. ولو ماحدّثتش دلوقتي، هيتسطّب لوحده لما تقفل البرنامج.</div>}
      {s.kind === 'apk' && <div class="mute" style={{ fontSize: 12 }}>بعد ما الملف يتنزّل افتحه ودوس «تحديث»، وبياناتك هتفضل زي ما هي. بعد كده التحديثات هتنزل لوحدها.</div>}
      {isAndroid && <TechInfo />}
    </div>
  );
}

/** Small technical details to send if something doesn't work. */
function TechInfo() {
  const [info, setInfo] = useState(null);
  const load = async () => {
    let apkV = '?'; try { const { App } = await import('@capacitor/app'); apkV = (await App.getInfo()).version; } catch { /* old */ }
    let base = ''; try { const { WebView } = await import('@capacitor/core'); base = (await WebView.getServerBasePath()).path || ''; } catch { /* ignore */ }
    await bioAvailable();
    setInfo({ apkV, base, bio: bioInfo, log: otaLog() });
  };
  return (
    <details onToggle={(e) => e.target.open && load()}>
      <summary class="mute" style={{ fontSize: 12, cursor: 'pointer' }}>تفاصيل فنية (لو فيه مشكلة صوّرها وابعتها)</summary>
      {info && <div class="mute" style={{ fontSize: 11, direction: 'ltr', textAlign: 'left', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
        {`APK ${info.apkV} · screens ${appVersion}\nfrom: ${info.base.includes('/ota/') ? 'downloaded update' : 'inside APK'}\nfingerprint: ${info.bio}\n` + info.log.join('\n')}
      </div>}
    </details>
  );
}
