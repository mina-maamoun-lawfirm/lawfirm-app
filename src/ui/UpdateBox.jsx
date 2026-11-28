import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './kit.jsx';
import { isElectron, isAndroid, updater, checkAndroidUpdate, openExternal, appVersion } from './platform.js';

const REPO = 'mina-maamoun-lawfirm/lawfirm-updates';

/** "Check for update" card for the phone (APK) and the desktop (EXE). */
export function UpdateBox() {
  const [status, setStatus] = useState('');
  const [apk, setApk] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { updater?.onStatus((s) => { setStatus(s); if (s !== 'بيدوّر على تحديث…' && !s.startsWith('بينزّل')) setBusy(false); }); }, []);
  if (!isElectron && !isAndroid) return null;
  const check = async () => {
    setBusy(true); setApk(null);
    if (isElectron) { setStatus('بيدوّر على تحديث…'); try { await updater.check(); } catch { setStatus('مش قادر يوصل لسيرفر التحديثات، اتأكد من النت'); setBusy(false); } return; }
    setStatus('بيدوّر على تحديث…');
    const u = await checkAndroidUpdate(REPO);
    setBusy(false);
    if (u) { setApk(u); setStatus(`فيه نسخة جديدة ${u.version}`); } else setStatus('عندك آخر نسخة (أو مفيش نت)');
  };
  return (
    <div class="card form">
      <h3><Icon name="refresh-cw" />التحديث</h3>
      <div class="mute" style={{ fontSize: 13 }}>النسخة اللي عندك: {appVersion}</div>
      <div class="row">
        <button class="btn fixed" onClick={check} disabled={busy}><Icon name="refresh-cw" />{busy ? 'لحظة…' : 'دوّر على تحديث'}</button>
        {apk && <button class="btn pri fixed" onClick={() => openExternal(apk.url)}><Icon name="download" />نزّل النسخة {apk.version}</button>}
        {isElectron && status === 'جاهز للتثبيت' && <button class="btn pri fixed" onClick={() => updater.install()}>ثبّت وأعد التشغيل</button>}
      </div>
      {status && <div class="mute" style={{ fontSize: 13 }}>{status}</div>}
      {apk && <div class="mute" style={{ fontSize: 12 }}>بعد ما الملف يتنزّل افتحه ودوس «تحديث»، وبياناتك هتفضل زي ما هي.</div>}
    </div>
  );
}
