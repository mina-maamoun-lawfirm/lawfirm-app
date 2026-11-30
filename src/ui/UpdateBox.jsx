import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './kit.jsx';
import { isElectron, isAndroid, updater, openExternal, appVersion, bioAvailable, bioInfo } from './platform.js';
import { findUpdate, download, applyNow, otaLog } from './ota.js';

/** "Update" card for the phone (APK) and the desktop (EXE). */
export function UpdateBox() {
  const [status, setStatus] = useState('');
  const [apk, setApk] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { updater?.onStatus((s) => { setStatus(s); if (s !== 'Checking for updates…' && !s.startsWith('بينزّل')) setBusy(false); }); }, []);
  if (!isElectron && !isAndroid) return null;
  const check = async () => {
    setBusy(true); setApk(null);
    setStatus('Checking for updates…');
    if (isElectron) { try { await updater.check(); } catch { setStatus('مش قادر يوصل لسيرفر التحديثات، اتأكد من النت'); setBusy(false); } return; }
    try {
      const u = await findUpdate();
      if (!u) { setBusy(false); return setStatus('Updated'); }
      if (!u.web) { setApk(u); setBusy(false); return setStatus(`فيه نسخة جديدة ${u.version} محتاجة تتسطّب مرة واحدة`); }
      const path = await download(u, (s) => setStatus(`النسخة ${u.version}: ${s}`));
      setStatus('بيفتح على النسخة الجديدة…');
      await applyNow(path); // the screen reloads on the new version
    } catch (e) { setStatus('ما قدرش يحدّث: ' + (e?.message || e) + ' — اتأكد من النت وجرّب تاني'); setBusy(false); }
  };
  return (
    <div class="card form">
      <h3><Icon name="refresh-cw" />التحديث</h3>
      <div class="mute" style={{ fontSize: 13 }}>النسخة اللي عندك: {appVersion}</div>
      <div class="row">
        <button class="btn fixed" onClick={check} disabled={busy}><Icon name="refresh-cw" />{busy ? 'لحظة…' : 'Update'}</button>
        {apk?.apk && <button class="btn pri fixed" onClick={() => openExternal(apk.apk)}><Icon name="download" />نزّل النسخة {apk.version}</button>}
        {isElectron && status === 'جاهز للتثبيت' && <button class="btn pri fixed" onClick={() => updater.install()}>ثبّت وأعد التشغيل</button>}
      </div>
      {status && <div class="mute" style={{ fontSize: 13 }}>{status}</div>}
      {apk?.apk && <div class="mute" style={{ fontSize: 12 }}>بعد ما الملف يتنزّل افتحه ودوس «تحديث»، وبياناتك هتفضل زي ما هي. بعد كده التحديثات هتنزل لوحدها.</div>}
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
