import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Field, Money, run, toast, Empty, SureButton, DateInput } from '../kit.jsx';
import { fmtDate, today, toArDigits, ymLabel, thisMonth } from '../format.js';
import { currentPosition, isElectron } from '../platform.js';
import { newId } from '../../data/db.js';
import { attendanceMonth, leaveTaken, workDaysBetween, expenseInfoOf, DEFAULT_WORKDAYS, DAY_SHORT, weekday } from '../../core/payroll.js';

export const ST = {
  present: ['حاضر', '#059669', 'check'], court: ['محكمة', '#2563eb', 'scale'], mission: ['مأمورية', '#7c3aed', 'briefcase'],
  exp: ['حاضر (بمصروف)', '#059669', 'receipt'], hol: ['إجازة رسمية', '#0891b2', 'flag'],
  leave: ['إجازة', '#d97706', 'tree-palm'], absent: ['غياب', '#dc2626', 'x'], off: ['راحة', '#64748b', 'minus'],
  missing: ['مش مسجل', '#6b7280', 'circle-question-mark'], future: ['', '#e5e7eb', 'dot'],
};
export const PLACES = { office: 'المكتب', court: 'محكمة', mission: 'مأمورية' };
const hhmm = (ms) => (ms ? new Date(ms).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '');
const ERR = { denied: 'لازم تسمح للبرنامج يعرف موقعك علشان تسجل الحضور (من إعدادات الموبايل ← التطبيقات ← البرنامج ← الأذونات ← الموقع).', off: 'افتح الموقع (GPS) من الموبايل وجرّب تاني.', timeout: 'الموبايل ماعرفش يحدد موقعك، اطلع مكان مفتوح شوية وجرّب تاني.', other: 'حصلت مشكلة في تحديد الموقع، جرّب تاني.' };

/** Today's attendance situation for the signed-in lawyer. */
export function useDayStatus(checks, leaves) {
  const { me, settings } = useApp();
  const t = today();
  const mine = checks.find((c) => c.d === t);
  const work = (me.workDays || DEFAULT_WORKDAYS).includes(weekday(t));
  const onLeave = leaves.some((l) => l.status === 'approved' && l.from <= t && t <= (l.to || l.from));
  const by = settings?.attendance?.by || '10:00';
  const now = new Date(), [hh, mm] = by.split(':').map(Number);
  const late = now.getHours() * 60 + now.getMinutes() > hh * 60 + (mm || 0);
  const holiday = (settings?.holidays || []).find((x) => x.d === t) || null; // official holiday: nothing to check in for
  const need = !mine && work && !onLeave && !holiday;
  return { mine, work, onLeave, holiday, need, late: need && late, by };
}

/** "Start your day": big button + warning until the lawyer checks in. */
export function CheckInCard({ checks, leaves = [], outs = [], compact, todayCourts = [] }) {
  const { db, me, user } = useApp();
  const t = today();
  const s = useDayStatus(checks, leaves);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState(todayCourts.length ? 'court' : 'office'), [where, setWhere] = useState(todayCourts.join(' + ')), [busy, setBusy] = useState(false);
  useEffect(() => { if (todayCourts.length && !where) { setPlace('court'); setWhere(todayCourts.join(' + ')); } }, [todayCourts.join()]);
  const out = outs.find((o) => o.d === t);
  const [outBusy, setOutBusy] = useState(false);
  const endDay = async () => {
    setOutBusy(true);
    const pos = await currentPosition();
    const v = { uid: user.uid, h: me.h, d: t, dev: isElectron || pos.error === 'pc' ? 'pc' : 'phone' };
    if (!pos.error) Object.assign(v, { lat: pos.lat, lng: pos.lng, acc: pos.acc });
    await run(() => db.checkOut(v), 'تم تسجيل الانصراف، تصبح على خير');
    setOutBusy(false);
  };
  if (s.mine) {
    const hrs = out ? Math.max(0, (out.at - s.mine.at) / 36e5) : 0;
    return (
      <div class="ci ci-ok">
        <Icon name="circle-check" />
        <div style={{ flex: 1 }}><b>{out ? `اشتغلت ${toArDigits(Math.floor(hrs))} ساعة${hrs % 1 >= .25 ? ` و${toArDigits(Math.round((hrs % 1) * 60))} دقيقة` : ''}` : `حاضر من ${hhmm(s.mine.at)}`}</b>
          <small>{out ? `من ${hhmm(s.mine.at)} لحد ${hhmm(out.at)}` : PLACES[s.mine.place]}{!out && s.mine.where ? ` — ${s.mine.where}` : ''}</small></div>
        {!out && <SureLite busy={outBusy} onGo={endDay} />}
      </div>
    );
  }
  if (s.onLeave) return <div class="ci ci-off"><Icon name="tree-palm" /><div><b>إنت في إجازة النهارده</b><small>إجازة سعيدة</small></div></div>;
  if (s.holiday) return <div class="ci ci-off"><Icon name="flag" /><div><b>النهارده إجازة رسمية — {s.holiday.name}</b><small>مش محتاج تسجل حضور. ولو اشتغلت، أي مصروف تسجله النهارده بيتحسب يوم شغل</small></div></div>;
  const go = async () => {
    if (place !== 'office' && !where.trim()) return toast(place === 'court' ? 'اكتب اسم المحكمة' : 'اكتب المأمورية فين');
    setBusy(true);
    const pos = await currentPosition();
    if (pos.error && pos.error !== 'pc') { setBusy(false); return toast(ERR[pos.error] || ERR.other); }
    const v = { uid: user.uid, h: me.h, d: t, place, where: where.trim(), dev: isElectron || pos.error === 'pc' ? 'pc' : 'phone' };
    if (!pos.error) Object.assign(v, { lat: pos.lat, lng: pos.lng, acc: pos.acc });
    await run(() => db.checkIn(v), 'اتسجل حضورك، يوم موفق');
    setBusy(false);
  };
  const cls = s.work ? 'ci ci-due' : 'ci ci-off'; // a late check-in is a gentle reminder, not an alarm
  return (
    <div class={cls} style={{ display: 'grid', gap: 10 }}>
      <div class="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
        <Icon name="sun" />
        <div style={{ flex: 1 }}><b>{s.late ? 'لسه ماسجلتش حضورك النهارده' : s.work ? 'صباح الخير — ابدأ يومك' : 'النهارده مش يوم شغل'}</b>
          <small>{s.late ? `الميعاد كان ${toArDigits(s.by)} — سجّله دلوقتي علشان اليوم يتحسب حضور` : s.work ? `سجّل حضورك قبل الساعة ${toArDigits(s.by)}` : 'لو نازل شغل، سجّل حضورك عادي'}</small></div>
        {!open && <button class="btn ci-btn fixed" onClick={() => setOpen(true)}><Icon name="map-pin" />ابدأ يومك</button>}
      </div>
      {open && <>
        <div class="seg">{Object.entries(PLACES).map(([k, l]) => <button type="button" key={k} aria-pressed={place === k} onClick={() => setPlace(k)}>{l}</button>)}</div>
        {place !== 'office' && <input value={where} onInput={(e) => setWhere(e.target.value)} placeholder={place === 'court' ? 'اسم المحكمة' : 'المأمورية فين؟'} />}
        <button class="btn ci-btn" disabled={busy} onClick={go} style={{ minHeight: 48, fontSize: 16 }}><Icon name="map-pin" />{busy ? 'بيحدد موقعك…' : 'بدأت يومي'}</button>
        {!compact && <small style={{ opacity: .85 }}>الموبايل بياخد موقعك مرة واحدة بس وانت بتدوس، مش طول اليوم.</small>}
      </>}
    </div>
  );
}

function SureLite({ busy, onGo }) {
  const [a, setA] = useState(false);
  useEffect(() => { if (!a) return; const x = setTimeout(() => setA(false), 4000); return () => clearTimeout(x); }, [a]);
  return <button class="btn sm fixed" style={{ background: a ? '#085041' : 'transparent', color: a ? '#fff' : 'inherit', borderColor: 'currentColor' }} disabled={busy} onClick={() => (a ? (setA(false), onGo()) : setA(true))}><Icon name="log-out" size={16} />{busy ? 'لحظة…' : a ? 'متأكد؟ دوس تاني' : 'أنهيت يومي'}</button>;
}

/** "4 days worked + 1 leave + 1 official holiday × 50%" for a day-rate payslip (each piece is its own text so the English dictionary can match it). */
export function DayDet({ det }) {
  const parts = [`${toArDigits(det.worked)} يوم شغل`, det.leave ? `${toArDigits(det.leave)} يوم إجازة` : '', det.holiday ? `${toArDigits(det.holiday)} إجازة رسمية × ${toArDigits(Math.round((det.share ?? 1) * 100))}٪` : ''].filter(Boolean);
  return <small class="mute">{parts.map((t, i) => <span key={i}>{i ? ' + ' : ''}{t}</span>)}</small>;
}

/** Lawyer's own attendance, leave and payslips (in "المزيد"). */
export function MyAttendance({ checks, fixes, leaves, slips, reqs = [], rows = [] }) {
  const { db, me, user, settings } = useApp();
  const holidays = useMemo(() => (settings?.holidays || []).map((x) => x.d), [settings?.holidays]);
  const [ym, setYm] = useState(thisMonth());
  const t = today(), year = t.slice(0, 4);
  const fx = useMemo(() => Object.assign({}, ...fixes.map((f) => f.days || {})), [fixes]);
  const approved = leaves.filter((l) => l.status === 'approved');
  const a = attendanceMonth({ ym, checks, fixes: fx, leaves: approved, today: t, workDays: me.workDays || DEFAULT_WORKDAYS, expenseDays: expenseInfoOf(reqs, me.h, rows), holidays });
  const taken = leaveTaken({ year, leaves: approved, fixes: fx, workDays: me.workDays || DEFAULT_WORKDAYS, holidays });
  const allow = +me.leaveDays || 0;
  const [lf, setLf] = useState({ from: t, to: t, reason: '' });
  const [slip, setSlip] = useState(null);
  const ask = async (e) => {
    e.preventDefault(); if (!lf.from || lf.to < lf.from) return toast('راجع التاريخ'); if (!lf.reason.trim()) return toast('اكتب السبب');
    const days = workDaysBetween(lf.from, lf.to, me.workDays || DEFAULT_WORKDAYS, holidays);
    if (await run(() => db.requestLeave(newId(), { uid: user.uid, h: me.h, from: lf.from, to: lf.to, days, reason: lf.reason.trim() }), 'اتبعت طلب الإجازة')) setLf({ from: t, to: t, reason: '' });
  };
  const months = [...new Set([thisMonth(), ...checks.map((c) => c.d.slice(0, 7))])].sort().reverse().slice(0, 12);
  return (<>
    <div class="card form">
      <div class="row" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}><Icon name="calendar-days" />حضوري</h3>
        <select value={ym} onChange={(e) => setYm(e.target.value)} style={{ width: 'auto' }}>{months.map((m) => <option value={m}>{ymLabel(m)}</option>)}</select></div>
      <div class="row" style={{ gap: 6 }}>
        <span class="tag green fixed">حاضر {toArDigits(a.present)}</span>{a.exp > 0 && <span class="tag fixed">منهم بمصروف {toArDigits(a.exp)}</span>}{a.holiday > 0 && <span class="tag fixed">إجازة رسمية {toArDigits(a.holiday)}</span>}<span class="tag amber fixed">إجازة {toArDigits(a.leave)}</span><span class="tag red fixed">غياب {toArDigits(a.absent)}</span>
        {a.missing > 0 && <span class="tag fixed">مش مسجل {toArDigits(a.missing)}</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
        {[6, 0, 1, 2, 3, 4, 5].map((w) => <b key={'h' + w} style={{ textAlign: 'center', fontSize: 12 }} class="mute">{DAY_SHORT[w]}</b>)}
        {Array.from({ length: (weekday(a.days[0].d) + 1) % 7 }, (_, i) => <span key={'e' + i} />)}
        {a.days.map((x) => { const [l, c] = ST[x.st]; return <div key={x.d} title={l} style={{ textAlign: 'center', borderRadius: 8, padding: '4px 0', fontSize: 12, background: x.st === 'future' ? 'transparent' : c + '22', color: c, border: x.d === t ? '2px solid ' + c : '1px solid transparent' }}>{toArDigits(+x.d.slice(8))}<br /><b style={{ fontSize: 10 }}>{l}</b></div>; })}
      </div>
    </div>
    <form class="card form" onSubmit={ask}>
      <h3><Icon name="tree-palm" />الإجازات</h3>
      {allow > 0 && <div>رصيدك السنة دي: <b>{toArDigits(Math.max(0, allow - taken))}</b> يوم من {toArDigits(allow)} (خدت {toArDigits(taken)})</div>}
      <div class="f2"><Field label="من"><DateInput value={lf.from} onInput={(e) => setLf({ ...lf, from: e.target.value, to: lf.to < e.target.value ? e.target.value : lf.to })} /></Field><Field label="لحد"><DateInput value={lf.to} min={lf.from} onInput={(e) => setLf({ ...lf, to: e.target.value })} /></Field></div>
      <Field label="السبب"><input value={lf.reason} onInput={(e) => setLf({ ...lf, reason: e.target.value })} /></Field>
      <button class="btn">اطلب إجازة ({toArDigits(workDaysBetween(lf.from, lf.to >= lf.from ? lf.to : lf.from, me.workDays || DEFAULT_WORKDAYS, holidays))} يوم شغل)</button>
      {[...leaves].sort((x, y) => (y.ts || 0) - (x.ts || 0)).slice(0, 10).map((l) => <div key={l.id} class="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 6 }}>
        <span>{fmtDate(l.from)}{l.to !== l.from ? ' ← ' + fmtDate(l.to) : ''} · {l.reason}{l.status === 'rejected' && l.why ? <><br /><small class="bad">سبب الرفض: {l.why}</small></> : ''}</span>
        <span class="row" style={{ gap: 6 }}>{l.status === 'pending' ? <><span class="tag">مستني</span><SureButton cls="btn sm bad" onClick={() => run(() => db.deleteLeave(l.id), 'اتلغى')}>إلغاء</SureButton></> : l.status === 'approved' ? <span class="tag green">اتوافق</span> : <span class="tag red">تم رفضها</span>}</span>
      </div>)}
    </form>
    {slips.length > 0 && <div class="card form">
      <h3><Icon name="receipt" />قسايم المرتب</h3>
      {[...slips].sort((x, y) => (x.ym < y.ym ? 1 : -1)).map((s) => <div key={s.id}>
        <button type="button" class="row lnk" style={{ width: '100%', justifyContent: 'space-between' }} onClick={() => setSlip(slip === s.id ? null : s.id)}><span>{ymLabel(s.ym)}</span><b><Money v={s.net} /></b></button>
        {slip === s.id && <SlipBody s={s} />}
      </div>)}
    </div>}
  </>);
}

export function SlipBody({ s }) {
  const R = ({ l, v, neg }) => (+v ? <div class="row" style={{ justifyContent: 'space-between' }}><span>{l}</span><span>{neg ? '− ' : ''}<Money v={v} /></span></div> : null);
  return (
    <div style={{ display: 'grid', gap: 4, padding: '8px 0', fontSize: 14 }}>
      <R l={s.perDay ? `أجر ${toArDigits(s.days || 0)} يوم × ${toArDigits(s.rate || 0)}` : 'المرتب الأساسي'} v={s.salary} /><R l="البدلات" v={s.allowance} />
      {s.perDay && s.det && <DayDet det={s.det} />}
      {(s.bonus || []).map((b, i) => <R key={'b' + i} l={`مكافأة: ${b.why || ''}`} v={b.amt} />)}
      <R l={`غياب ${toArDigits(s.absent || 0)} يوم`} v={s.absentAmt} neg />
      <R l={`أيام قبل بداية العمل ${toArDigits(s.preStart || 0)} يوم`} v={s.preAmt} neg />
      {(s.deduct || []).map((b, i) => <R key={'d' + i} l={`خصم: ${b.why || ''}`} v={b.amt} neg />)}
      <R l="قسط سلفة" v={s.advance} neg />
      <div class="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 4 }}><b>الصافي</b><b><Money v={s.net} /></b></div>
      {s.advLeft > 0 && <small class="mute">باقي من السلفة: {toArDigits(Math.round(s.advLeft))} جنيه</small>}
    </div>
  );
}
