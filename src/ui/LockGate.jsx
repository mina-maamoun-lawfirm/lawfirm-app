import { h } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp, Icon } from './kit.jsx';
import { APP_NAME } from './Login.jsx';
import { bioAvailable, bioVerify, isElectron } from './platform.js';

// Idle lock: opens with the same password used to sign in (lawyers: their code), or the fingerprint.
const toDigits = (s) => String(s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const bioKey = (uid) => 'lf.bio.' + uid;
const bioOn = (uid) => { try { return localStorage.getItem(bioKey(uid)) === '1'; } catch { return false; } };
const setBio = (uid, on) => { try { on ? localStorage.setItem(bioKey(uid), '1') : localStorage.removeItem(bioKey(uid)); } catch { /* private mode */ } };
const bioName = () => (isElectron ? 'بصمة ويندوز (Windows Hello)' : 'البصمة');

export function LockGate({ children }) {
  const { user, settings, auth, demo, me } = useApp();
  const minutes = settings?.security?.lockMinutes ?? 15;
  const enabled = !demo && minutes > 0;
  // reopening the app (signed in from before) asks for the password; right after typing it at sign-in it doesn't
  const [locked, setLocked] = useState(() => { try { return !sessionStorage.getItem('lf.fresh'); } catch { return true; } });
  useEffect(() => { try { sessionStorage.setItem('lf.fresh', '1'); localStorage.removeItem('lf.pin.' + user.uid); } catch { /* ignore */ } }, []);
  const last = useRef(Date.now());

  useEffect(() => {
    if (!enabled) return;
    const touch = () => { last.current = Date.now(); };
    const evs = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'];
    evs.forEach((e) => addEventListener(e, touch, { passive: true }));
    const vis = () => { if (document.visibilityState === 'visible' && Date.now() - last.current > minutes * 60000) setLocked(true); };
    document.addEventListener('visibilitychange', vis);
    const t = setInterval(() => { if (Date.now() - last.current > minutes * 60000) setLocked(true); }, 15000);
    return () => { evs.forEach((e) => removeEventListener(e, touch)); document.removeEventListener('visibilitychange', vis); clearInterval(t); };
  }, [enabled, minutes]);

  if (!enabled) return children;
  if (locked) return <Unlock uid={user.uid} auth={auth} lawyer={me?.role === 'lawyer'} onOpen={() => { setLocked(false); last.current = Date.now(); }} />;
  return children;
}

function Shell({ children }) {
  const { login } = useApp();
  const logo = login?.brand?.logo;
  return (
    <div class="login"><div class="box">
      <div class="head">{logo && <img src={logo} alt="" />}<h1>{APP_NAME}</h1></div>
      {children}
    </div></div>
  );
}

function Unlock({ uid, auth, lawyer, onOpen }) {
  const [v, setV] = useState(''), [err, setErr] = useState('');
  const [avail, setAvail] = useState(false), [useBio, setUseBio] = useState(() => bioOn(uid)), [busy, setBusy] = useState(false);
  const askBio = async () => {
    if (busy) return; setBusy(true); setErr('');
    const ok = await bioVerify('افتح البرنامج'); setBusy(false);
    if (ok) { sessionStorage.removeItem('lf.tries'); return onOpen(); }
    setErr('البصمة ما اتأكدتش، اكتب الباسورد أو جرّب تاني');
  };
  useEffect(() => { bioAvailable().then((a) => { setAvail(a); if (a && bioOn(uid)) askBio(); }); }, []);
  const tries = useRef(+sessionStorage.getItem('lf.tries') || 0);
  const forget = async () => { setBio(uid, false); sessionStorage.removeItem('lf.tries'); try { localStorage.removeItem('lf.pw.' + uid); } catch { /* ignore */ } await auth.signOut(); };
  const go = async (e) => {
    e.preventDefault();
    if (!v) return;
    setBusy(true);
    let ok = false;
    try { ok = await auth.verifyPassword(lawyer ? toDigits(v).trim() : v); }
    catch { setBusy(false); return setErr('مفيش نت دلوقتي ومش قادر أتأكد من الباسورد. استخدم البصمة، أو جرّب لما النت يرجع.'); }
    setBusy(false);
    if (ok) { sessionStorage.removeItem('lf.tries'); if (avail) setBio(uid, useBio); return onOpen(); }
    tries.current += 1; sessionStorage.setItem('lf.tries', tries.current); setV('');
    if (tries.current >= 5) { setErr('محاولات غلط كتير، لازم تدخل بالباسورد تاني'); setTimeout(forget, 1500); return; }
    setErr(`${lawyer ? 'الكود' : 'الباسورد'} غلط (باقي ${5 - tries.current} محاولات)`);
  };
  return (
    <Shell><form class="form" onSubmit={go}>
      <div style={{ textAlign: 'center' }}><Icon name="lock" size={34} /></div>
      <h2 style={{ fontSize: 18, textAlign: 'center' }}>البرنامج مقفول</h2>
      <input type="password" inputmode={lawyer ? 'numeric' : 'text'} class={lawyer ? 'amt-in' : ''} value={v} onInput={(e) => setV(e.target.value)} placeholder={lawyer ? 'الكود بتاعك' : 'الباسورد اللي بتدخل بيه'} autofocus />
      {err && <div class="alert red">{err}</div>}
      <button class="btn pri" style={{ minHeight: 46 }} disabled={busy}>{busy ? 'لحظة…' : 'افتح'}</button>
      {avail && bioOn(uid) && <button type="button" class="btn" style={{ minHeight: 46 }} onClick={askBio} disabled={busy}><Icon name="fingerprint-pattern" size={20} /> {busy ? 'مستني البصمة…' : 'افتح بـ' + bioName()}</button>}
      {avail && <label class="row" style={{ gap: 8, cursor: 'pointer', fontSize: 14 }}><input type="checkbox" checked={useBio} onChange={(e) => setUseBio(e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span> افتح بـ{bioName()} على الجهاز ده (بيتحفظ بعد ما تكتب الباسورد صح)</span></label>}
      <button type="button" class="lnk" onClick={forget}>خروج وتسجيل دخول من جديد</button>
    </form></Shell>
  );
}
