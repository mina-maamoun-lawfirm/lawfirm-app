import { h } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp, Icon } from './kit.jsx';
import { APP_NAME } from './Login.jsx';

// Idle lock with a short PIN, kept per user on this device (salted SHA-256 in localStorage).
const key = (uid) => 'lf.pin.' + uid;
const toDigits = (s) => String(s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
async function hash(pin, salt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const readPin = (uid) => { try { return JSON.parse(localStorage.getItem(key(uid)) || 'null'); } catch { return null; } };

export function LockGate({ children }) {
  const { user, settings, auth, demo } = useApp();
  const minutes = settings?.security?.lockMinutes ?? 15;
  const enabled = !demo && minutes > 0;
  const [pin, setPinState] = useState(() => readPin(user.uid));
  const [locked, setLocked] = useState(() => !!readPin(user.uid)); // a fresh start of the app asks for the PIN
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
  if (!pin) return <SetPin uid={user.uid} onDone={(p) => { setPinState(p); setLocked(false); last.current = Date.now(); }} />;
  if (locked) return <Unlock pin={pin} uid={user.uid} auth={auth} onOpen={() => { setLocked(false); last.current = Date.now(); }} />;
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

function SetPin({ uid, onDone }) {
  const [a, setA] = useState(''), [b, setB] = useState(''), [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault(); const p = toDigits(a);
    if (p.length < 4 || p.length > 8) return setErr('الرقم السري من 4 لـ 8 أرقام');
    if (p !== toDigits(b)) return setErr('الرقمين مش زي بعض');
    const salt = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const v = { salt, hash: await hash(p, salt) };
    localStorage.setItem(key(uid), JSON.stringify(v)); onDone(v);
  };
  return (
    <Shell><form class="form" onSubmit={go}>
      <h2 style={{ fontSize: 18, textAlign: 'center' }}>اختار رقم سري للقفل</h2>
      <p class="mute" style={{ margin: 0, fontSize: 14, textAlign: 'center' }}>البرنامج هيتقفل لوحده لو سبته من غير استخدام، وهيطلب الرقم ده علشان يفتح. الرقم ده محفوظ على الجهاز ده بس.</p>
      <label class="f"><span>الرقم السري (4 لـ 8 أرقام)</span><input type="password" inputmode="numeric" class="amt-in" value={a} onInput={(e) => setA(e.target.value)} autofocus /></label>
      <label class="f"><span>اكتبه تاني</span><input type="password" inputmode="numeric" class="amt-in" value={b} onInput={(e) => setB(e.target.value)} /></label>
      {err && <div class="alert red">{err}</div>}
      <button class="btn pri" style={{ minHeight: 46 }}>حفظ</button>
    </form></Shell>
  );
}

function Unlock({ pin, uid, auth, onOpen }) {
  const [v, setV] = useState(''), [err, setErr] = useState('');
  const tries = useRef(+sessionStorage.getItem('lf.tries') || 0);
  const forget = async () => { localStorage.removeItem(key(uid)); sessionStorage.removeItem('lf.tries'); await auth.signOut(); };
  const go = async (e) => {
    e.preventDefault();
    if ((await hash(toDigits(v), pin.salt)) === pin.hash) { sessionStorage.removeItem('lf.tries'); return onOpen(); }
    tries.current += 1; sessionStorage.setItem('lf.tries', tries.current); setV('');
    if (tries.current >= 5) { setErr('محاولات غلط كتير، لازم تدخل بالباسورد تاني'); setTimeout(forget, 1500); return; }
    setErr(`الرقم غلط (باقي ${5 - tries.current} محاولات)`);
  };
  return (
    <Shell><form class="form" onSubmit={go}>
      <div style={{ textAlign: 'center' }}><Icon name="lock" size={34} /></div>
      <h2 style={{ fontSize: 18, textAlign: 'center' }}>البرنامج مقفول</h2>
      <input type="password" inputmode="numeric" class="amt-in" value={v} onInput={(e) => setV(e.target.value)} placeholder="الرقم السري" autofocus />
      {err && <div class="alert red">{err}</div>}
      <button class="btn pri" style={{ minHeight: 46 }}>افتح</button>
      <button type="button" class="lnk" onClick={forget}>نسيت الرقم السري (هتدخل بالباسورد تاني)</button>
    </form></Shell>
  );
}
