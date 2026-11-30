import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './kit.jsx';
import { isElectron, isAndroid, updater, checkAndroidUpdate, liveUpdate, liveUpdateReady, openExternal, appVersion } from './platform.js';

export const REPO = 'mina-maamoun-lawfirm/lawfirm-updates';
let pending = null; // a new version already downloaded in the background this session

/** Phone: on every start, quietly download a new version; it applies the next time the app is opened. */
export async function autoUpdateAndroid() {
  if (!isAndroid) return;
  await liveUpdateReady();
  const u = await checkAndroidUpdate(REPO);
  if (u?.web) { try { await liveUpdate(u); pending = u.version; } catch { /* try again next start */ } }
}

/** "Check for update" card for the phone (APK) and the desktop (EXE). */
export function UpdateBox() {
  const [status, setStatus] = useState(pending ? `النسخة ${pending} اتنزّلت وهتشتغل أول ما تقفل البرنامج وتفتحه` : '');
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { updater?.onStatus((s) => { setStatus(s); if (s !== 'Checking for updates…' && !s.startsWith('بينزّل')) setBusy(false); }); }, []);
  if (!isElectron && !isAndroid) return null;
  const check = async () => {
    setBusy(true); setFound(null);
    setStatus('Checking for updates…');
    if (isElectron) { try { await updater.check(); } catch { setStatus('مش قادر يوصل لسيرفر التحديثات، اتأكد من النت'); setBusy(false); } return; }
    const u = await checkAndroidUpdate(REPO);
    if (!u) { setBusy(false); return setStatus('Updated (أو مفيش نت)'); }
    if (u.web) {
      setStatus(`بينزّل النسخة ${u.version}…`);
      try { await liveUpdate(u, true); return; } // the app reloads on the new version
      catch { setStatus('التنزيل وقف، اتأكد من النت وجرّب تاني'); }
    } else { setFound(u); setStatus(`فيه نسخة جديدة ${u.version} محتاجة تتسطّب مرة واحدة`); }
    setBusy(false);
  };
  return (
    <div class="card form">
      <h3><Icon name="refresh-cw" />التحديث</h3>
      <div class="mute" style={{ fontSize: 13 }}>النسخة اللي عندك: {appVersion}</div>
      <div class="row">
        <button class="btn fixed" onClick={check} disabled={busy}><Icon name="refresh-cw" />{busy ? 'لحظة…' : 'Update'}</button>
        {found?.url && <button class="btn pri fixed" onClick={() => openExternal(found.url)}><Icon name="download" />نزّل النسخة {found.version}</button>}
        {isElectron && status === 'جاهز للتثبيت' && <button class="btn pri fixed" onClick={() => updater.install()}>ثبّت وأعد التشغيل</button>}
      </div>
      {status && <div class="mute" style={{ fontSize: 13 }}>{status}</div>}
      {found?.url && <div class="mute" style={{ fontSize: 12 }}>بعد ما الملف يتنزّل افتحه ودوس «تحديث»، وبياناتك هتفضل زي ما هي. بعد كده التحديثات هتنزل لوحدها.</div>}
    </div>
  );
}
