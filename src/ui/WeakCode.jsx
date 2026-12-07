// A lawyer who signed in with an old short code (6 digits) changes it here before he goes on:
// the list of lawyers on the sign-in screen is public, so a short numeric code can be guessed.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { useApp, Icon, toast, run, Field } from './kit.jsx';
import { LAWYER_CODE_MIN, strongLawyerCode, weakKey } from '../core/secure.js';

const toDigits = (s) => String(s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
export const isWeak = (uid) => { try { return localStorage.getItem(weakKey(uid)) === '1'; } catch { return false; } };

export function WeakCodeGate() {
  const { user, auth } = useApp();
  const [weak, setWeak] = useState(() => isWeak(user?.uid));
  const [old, setOld] = useState(''), [n1, setN1] = useState(''), [n2, setN2] = useState('');
  if (!weak) return null;
  const go = async (e) => {
    e.preventDefault();
    const a = toDigits(old), b = toDigits(n1), c = toDigits(n2);
    if (!strongLawyerCode(b)) return toast(`الكود الجديد لازم يكون ${LAWYER_CODE_MIN} أرقام على الأقل`);
    if (b !== c) return toast('الكودين مش زي بعض');
    if (b === a) return toast('اختار كود غير القديم');
    if (await run(() => auth.changePassword(a, b), 'اتغيّر الكود')) setWeak(isWeak(user.uid));
  };
  return (
    <div class="ov" style={{ zIndex: 90 }}>
      <form class="md form" role="dialog" aria-modal="true" onSubmit={go} style={{ width: 'min(440px, 100%)' }}>
        <h2><Icon name="shield-alert" />غيّر الكود السري</h2>
        <p class="mute">الكود بتاعك أقل من {LAWYER_CODE_MIN} أرقام. علشان حماية بيانات المكتب والموكلين لازم تختار كود جديد من {LAWYER_CODE_MIN} أرقام على الأقل قبل ما تكمّل.</p>
        <Field label="الكود الحالي"><input type="password" inputmode="numeric" autocomplete="current-password" value={old} onInput={(e) => setOld(e.target.value)} /></Field>
        <Field label={`الكود الجديد (${LAWYER_CODE_MIN} أرقام أو أكتر)`}><input type="password" inputmode="numeric" autocomplete="new-password" value={n1} onInput={(e) => setN1(e.target.value)} /></Field>
        <Field label="اكتب الكود الجديد تاني"><input type="password" inputmode="numeric" autocomplete="new-password" value={n2} onInput={(e) => setN2(e.target.value)} /></Field>
        <div class="row"><button class="btn pri"><Icon name="key-round" />غيّر الكود</button><button type="button" class="btn" onClick={() => auth.signOut()}>خروج</button></div>
      </form>
    </div>
  );
}
