// A bar when Firebase stops answering because the day's free reads are used up (Spark plan).
// What's on screen is the last data that reached this device; it comes back when the quota resets (around 10 AM Cairo time).
import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './kit.jsx';

export function QuotaBar({ owner }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const f = () => setOn(true); addEventListener('lf-quota', f); return () => removeEventListener('lf-quota', f); }, []);
  if (!on) return null;
  return (
    <div class="alert red" role="alert" style={{ alignItems: 'flex-start', margin: '8px 0' }}>
      <Icon name="cloud-off" />
      <span style={{ flex: 1 }}>
        <b>خلصت القراءات المجانية النهارده من Firebase.</b> اللي قدامك آخر حاجة اتحمّلت على الجهاز ده، والجديد هيرجع يظهر لوحده حوالي الساعة ١٠ الصبح.
        {owner ? ' ولو مستعجل: حوّل المشروع لباقة Blaze من Firebase Console ← Usage and billing ← Modify plan، وبيرجع يشتغل في دقايق.' : ' بلّغ المكتب.'}
      </span>
      <button class="lnk" onClick={() => setOn(false)} aria-label="إخفاء">✕</button>
    </div>
  );
}
