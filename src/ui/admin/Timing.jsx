// «المُهَل والتنبيهات»: every number of days (or years) that the person types by hand and the program works from — one place in the settings.
// The values stay where the rest of the program already reads them (settings.alerts / settings.archive / settings.deadlines), only the editing is here.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { useAdmin } from './AdminApp.jsx';
import { Field, Icon, run, toast } from '../kit.jsx';
import { DeadlineSettings } from './Cases.jsx';
import { archSettings } from '../ArchiveParts.jsx';
import { parseAmount } from '../format.js';
import { bailiffOpts } from '../../core/bailiffs.js';

const whole = (v, min, max, dflt) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : dflt; };

export function Timing() {
  const { settings, db } = useAdmin();
  const bf = bailiffOpts(settings), A = archSettings(settings);
  const [al, setAl] = useState(() => ({ low: 500, staleDays: 5, feeDays: 3, safe: 0, ...(settings.alerts || {}) }));
  const [b, setB] = useState(() => ({ lead: String(bf.lead), late: String(bf.late) }));
  const [ar, setAr] = useState(() => ({ reviewYears: String(A.reviewYears), outDays: String(A.outDays) }));
  const save = async () => {
    const lead = parseInt(b.lead, 10);
    if (!(lead >= 1)) return toast('اكتب كام يوم قبل الجلسة لورق المحضرين (من ١ لـ ٣٠)');
    const alerts = {
      ...(settings.alerts || {}),
      low: parseAmount(al.low) || 0, staleDays: parseInt(al.staleDays) || 0, feeDays: parseInt(al.feeDays) || 0, safe: parseAmount(al.safe) || 0,
      bailiffLead: whole(b.lead, 1, 30, 3), bailiffLate: whole(b.late, 0, 365, 20),
    };
    const archive = { ...(settings.archive || {}), reviewYears: whole(ar.reviewYears, 0, 99, 0), outDays: whole(ar.outDays, 0, 365, 0) };
    await run(() => db.saveSettings({ alerts, archive }), 'اتحفظ');
  };
  return (
    <>
      <div class="mute" style={{ fontSize: 14 }}>كل الأيام والمُهَل اللي بتكتبها بإيدك في مكان واحد. البرنامج بينوّر ويفكّرك على أساس الأرقام دي.</div>
      <section class="card form">
        <h3><Icon name="mailbox" />ورق المحضرين</h3>
        <div class="f2">
          <Field label="نوّر القضية اللي ورقتها لسه عند المحضر قبل جلستها بكام يوم" hint="من ١ لـ ٣٠ يوم"><input value={b.lead} onInput={(e) => setB({ ...b, lead: e.target.value })} inputmode="numeric" /></Field>
          <Field label="نوّر أي ورقة (قضية أو إنذار) لسه ما رجعتش بعد كام يوم من تسليمها" hint="0 = من غير تنوير"><input value={b.late} onInput={(e) => setB({ ...b, late: e.target.value })} inputmode="numeric" /></Field>
        </div>
      </section>
      <section class="card form">
        <h3><Icon name="bell" />العهد والخزنة والأتعاب</h3>
        <div class="f2">
          <Field label="نبّهني لما عهدة المحامي تقل عن"><input value={al.low} onInput={(e) => setAl({ ...al, low: e.target.value })} inputmode="decimal" /></Field>
          <Field label="ولما يعدّي عليه أيام من غير تسوية"><input value={al.staleDays} onInput={(e) => setAl({ ...al, staleDays: e.target.value })} inputmode="numeric" /></Field>
          <Field label="حد أمان الخزنة" hint="تنبيه في الرئيسية لما رصيد الخزنة ينزل عن المبلغ ده. 0 = من غير تنبيه"><input value={al.safe} onInput={(e) => setAl({ ...al, safe: e.target.value })} inputmode="decimal" /></Field>
          <Field label="تنبيه قسط الأتعاب قبلها بكام يوم"><input value={al.feeDays} onInput={(e) => setAl({ ...al, feeDays: e.target.value })} inputmode="numeric" /></Field>
        </div>
      </section>
      <section class="card form">
        <h3><Icon name="archive" />أرشيف الملفات</h3>
        <div class="f2">
          <Field label="مراجعة الملف بعد كام سنة من الحفظ" hint="فاضي أو 0 = مفيش مراجعة"><input value={ar.reviewYears} onInput={(e) => setAr({ ...ar, reviewYears: e.target.value })} inputmode="numeric" /></Field>
          <Field label="المحامي يتفكّر يرجّع الملف بعد كام يوم" hint="0 = من غير تذكير"><input value={ar.outDays} onInput={(e) => setAr({ ...ar, outDays: e.target.value })} inputmode="numeric" /></Field>
        </div>
      </section>
      <div><button class="btn pri" onClick={save}>حفظ</button></div>
      <DeadlineSettings />
    </>
  );
}
