import { h } from 'preact';
import { FontQuick } from './FontSize.jsx';
import { useState } from 'preact/hooks';
import { LangSeg } from './i18n.jsx';
import { useApp, run, errText, Field, Combo } from './kit.jsx';
import { parseAmount } from './format.js';
import { partnerEmail } from '../core/partners.js';
import { CLIENT_MAIL_DOMAIN } from '../data/firebaseConfig.js';

const APP_NAME = 'MINA MAAMOUN LAWFIRM';
function Brand() {
  const { login } = useApp();
  const b = login?.brand || {};
  return (
    <div class="head">
      {b.logo ? <img src={b.logo} alt="" /> : null}
      <h1>{APP_NAME}</h1>
      <div class="mute">{b.name || 'مكتب مينا للاستشارات القانونية'}</div>
    </div>
  );
}

export function Login() {
  const { auth, login } = useApp();
  const [tab, setTab] = useState((login?.lawyers || []).length ? 'lawyer' : 'admin');
  const [h_, setH] = useState(localStorage.getItem('lf.lastLawyer') || '');
  const [code, setCode] = useState('');
  const [email, setEmail] = useState(localStorage.getItem('lf.lastEmail') || '');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [remember, setRemember] = useState(localStorage.getItem('lf.remember') !== '0');
  const lawyers = (login?.lawyers || []).filter((x) => x.email).map((x) => ({ id: x.h, name: x.name, email: x.email }));

  const go = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (tab === 'lawyer') {
        const l = lawyers.find((x) => x.id === h_);
        if (!l) throw new Error('اختار اسمك من القايمة');
        const c = String(code).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
        if (!c) throw new Error('اكتب الكود السري');
        await auth.signIn(l.email, c, remember);
        localStorage.setItem('lf.lastLawyer', h_);
      } else if (tab === 'partner') {
        const c = String(code).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s/g, '');
        if (!/^\d{4,}$/.test(c)) throw new Error('اكتب كود الدخول (أرقام)');
        if (!pw) throw new Error('اكتب كلمة السر');
        await auth.signIn(partnerEmail(c, CLIENT_MAIL_DOMAIN), pw.trim(), remember);
        localStorage.setItem('lf.lastPartner', c);
      } else {
        await auth.signIn(email.trim(), pw, remember);
        localStorage.setItem('lf.lastEmail', email.trim());
      }
      localStorage.setItem('lf.remember', remember ? '1' : '0');
    } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return (
    <div class="login">
      <form class="box" onSubmit={go}>
        <div class="row" style={{ justifySelf: 'end', gap: 8 }}><FontQuick cls="btn sm" /><LangSeg /></div>
        <Brand />
        <div class="seg" style={{ justifySelf: 'center' }}>
          <button type="button" aria-pressed={tab === 'lawyer'} onClick={() => setTab('lawyer')}>محامي</button>
          <button type="button" aria-pressed={tab === 'admin'} onClick={() => setTab('admin')}>الإدارة</button>
          <button type="button" aria-pressed={tab === 'partner'} onClick={() => setTab('partner')}>مكتب متعاون</button>
        </div>
        {tab === 'partner' ? (<>
          <Field label="كود الدخول"><input inputmode="numeric" autocomplete="username" value={code} onInput={(e) => setCode(e.target.value)} dir="ltr" /></Field>
          <Field label="كلمة السر"><input type="password" autocomplete="current-password" value={pw} onInput={(e) => setPw(e.target.value)} dir="ltr" /></Field>
          <div class="mute" style={{ fontSize: 13 }}>الكود وكلمة السر بيوصلوك من مكتب الأستاذ مينا.</div>
        </>) : tab === 'lawyer' ? (<>
          <Field label="اسمك"><Combo value={h_} onChange={setH} options={lawyers} placeholder="اكتب أو اختار اسمك" /></Field>
          <Field label="الكود السري"><input type="password" inputmode="numeric" autocomplete="current-password" value={code} onInput={(e) => setCode(e.target.value)} /></Field>
          {!lawyers.length && <div class="mute" style={{ fontSize: 13 }}>لسه مفيش محامين متسجلين. الأستاذ مينا بيضيفهم من الإعدادات.</div>}
        </>) : (<>
          <Field label="الإيميل"><input type="email" autocomplete="username" value={email} onInput={(e) => setEmail(e.target.value)} dir="ltr" /></Field>
          <Field label="الباسورد"><input type="password" autocomplete="current-password" value={pw} onInput={(e) => setPw(e.target.value)} dir="ltr" /></Field>
        </>)}
        <label class="row" style={{ gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>افتكرني على الجهاز ده (مش هتحتاج تدخل تاني)</span></label>
        {err && <div class="alert red">{err}</div>}
        <button class="btn pri" disabled={busy} style={{ minHeight: 46 }}>{busy ? 'لحظة…' : 'دخول'}</button>
        {tab === 'admin' && <button type="button" class="lnk" onClick={() => email && run(() => auth.resetEmail(email.trim()), 'بعتنا لينك تغيير الباسورد على الإيميل')}>نسيت الباسورد</button>}
      </form>
    </div>
  );
}

/** First run: create the owner account (or claim ownership while signed in). */
export function Setup({ signedIn }) {
  const { auth, db, user } = useApp();
  const [name, setName] = useState('مينا مأمون جرجس');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault(); setErr('');
    if (!signedIn) {
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('اكتب إيميل صحيح');
      if (pw.length < 8) return setErr('الباسورد لازم يكون 8 حروف أو أرقام على الأقل');
      if (pw !== pw2) return setErr('الباسوردين مش زي بعض');
    }
    setBusy(true);
    try {
      const u = signedIn ? user : await auth.signUp(email.trim(), pw);
      await db.claimOwner(u.uid, name.trim(), u.email || email.trim());
    } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return (
    <div class="login">
      <form class="box" onSubmit={go}>
        <Brand />
        <h2 style={{ fontSize: 18 }}>أول تشغيل: حساب المدير</h2>
        <p class="mute" style={{ margin: 0, fontSize: 14 }}>الحساب ده هيبقى صاحب البرنامج وكل الصلاحيات. بعد كده تضيف المحامين والمحاسب من الإعدادات.</p>
        <Field label="الاسم"><input value={name} onInput={(e) => setName(e.target.value)} /></Field>
        {!signedIn && (<>
          <Field label="الإيميل (هتدخل بيه)"><input type="email" dir="ltr" value={email} onInput={(e) => setEmail(e.target.value)} /></Field>
          <Field label="الباسورد"><input type="password" dir="ltr" value={pw} onInput={(e) => setPw(e.target.value)} /></Field>
          <Field label="الباسورد تاني"><input type="password" dir="ltr" value={pw2} onInput={(e) => setPw2(e.target.value)} /></Field>
        </>)}
        {err && <div class="alert red">{err}</div>}
        <button class="btn pri" disabled={busy} style={{ minHeight: 46 }}>{busy ? 'لحظة…' : 'ابدأ'}</button>
        {signedIn && <button type="button" class="lnk" onClick={() => auth.signOut()}>خروج</button>}
      </form>
    </div>
  );
}
export { APP_NAME };
