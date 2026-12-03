import { h } from 'preact';
import { FontQuick } from '../ui/FontSize.jsx';
import { useState } from 'preact/hooks';
import { errText } from '../ui/kit.jsx';
import { toEnDigits } from '../ui/format.js';
import { clientEmail } from '../core/portal.js';
import { CLIENT_MAIL_DOMAIN } from '../data/firebaseConfig.js';

export function ClientLogin({ auth, brand }) {
  const [code, setCode] = useState(localStorage.getItem('cl.code') || '');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault(); setErr('');
    const c = toEnDigits(code).replace(/\s/g, '');
    if (!c || !pw) return setErr('اكتب كود الدخول وكلمة السر');
    setBusy(true);
    try { await auth.signIn(clientEmail(c, CLIENT_MAIL_DOMAIN), pw, true); try { localStorage.setItem('cl.code', c); } catch { /* ignore */ } }
    catch (x) { setErr(errText(x).replace('الكود أو الباسورد غلط', 'كود الدخول أو كلمة السر غير صحيحة')); }
    setBusy(false);
  };
  return (
    <div class="cl-login">
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}><FontQuick cls="cl-fq" /></div>
      <div class="brand">
        {brand?.logo ? <img src={brand.logo} alt="" /> : null}
        <h1>{brand?.name || 'مكتب مينا مأمون'}</h1>
        <div>تابع قضاياك وحسابك من هاتفك</div>
      </div>
      <form onSubmit={go}>
        <label>كود الدخول<input value={code} inputmode="numeric" autocomplete="username" onInput={(e) => setCode(e.target.value)} placeholder="000000" /></label>
        <label>كلمة السر<input type="password" value={pw} autocomplete="current-password" onInput={(e) => setPw(e.target.value)} /></label>
        {err && <div class="err">{err}</div>}
        <button class="go" disabled={busy}>{busy ? 'جارٍ الدخول…' : 'دخول'}</button>
      </form>
      <small>كود الدخول وكلمة السر يصلانك من المكتب</small>
    </div>
  );
}
