import { h } from 'preact';
import { SubNav } from '../IconSurface.jsx';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, run, toast, Empty, Icon, Tile, SureButton, useLocal, DateInput, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { fmtDate, parseAmount, today, toArDigits, toEnDigits, money, ymLabel, thisMonth, timeAgo } from '../format.js';
import { TREASURY } from '../../core/calc.js';
import { anaOptions } from '../../core/lists.js';
import { attendanceMonth, leaveTaken, leaveOver, advanceDue, payLine, paidDays, expenseInfoOf, quietDays, knownPlace, parseLatLng, DEFAULT_WORKDAYS, DAY_NAMES, DAY_SHORT, weekday } from '../../core/payroll.js';
import { addMonths } from '../../core/recurring.js';
import { newId } from '../../data/db.js';
import { currentPosition, mapsLink, openExternal, htmlToPdf } from '../platform.js';
import { ST, PLACES, SlipBody, DayDet } from '../lawyer/Attendance.jsx';
import { esc } from '../format.js';

const hhmm = (ms) => (ms ? new Date(ms).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '');

/** Shared data for the page. */
function useStaffData(ym) {
  const { db } = useAdmin();
  const [staff, setStaff] = useState({}), [checks, setChecks] = useState([]), [fixes, setFixes] = useState([]);
  const [leaves, setLeaves] = useState([]), [advances, setAdvances] = useState([]), [payrolls, setPayrolls] = useState({}), [outs, setOuts] = useState([]);
  useEffect(() => { const o = [db.watchStaff(setStaff, () => {}), db.watchLeaves(setLeaves, () => {}), db.watchAdvances(setAdvances, () => {}), db.watchPayrolls(setPayrolls, () => {})]; return () => o.forEach((f) => f()); }, []);
  useEffect(() => { const o = [db.watchChecks((x) => setChecks(x.filter((c) => c.d.startsWith(ym))), () => {}, { ym }), db.watchFixes(setFixes, () => {}, { ym }), db.watchOuts((x) => setOuts(x.filter((c) => c.d.startsWith(ym))), () => {}, { ym })]; return () => o.forEach((f) => f()); }, [ym]);
  return { staff, checks, fixes, leaves, advances, payrolls, outs };
}

export function Staff() {
  const { calc } = useAdmin();
  const [tab, setTab] = useState(''); // '' = the icon surface
  const [ym, setYm] = useState(thisMonth());
  const data = useStaffData(ym);
  const pendL = data.leaves.filter((l) => l.status === 'pending').length;
  const months = Array.from({ length: 12 }, (_, i) => addMonths(thisMonth(), -i));
  const TABS = [['att', 'الحضور', 'calendar-check'], ['leave', 'الإجازات', 'tree-palm', pendL], ['pay', 'المرتبات', 'banknote'], ['adv', 'السلف', 'hand-coins'], ['emp', 'بيانات الموظفين', 'id-card'], ['hol', 'الإجازات الرسمية', 'flag'], ['places', 'الأماكن المعروفة', 'map-pin']];
  return (
    <>
      <Top title="الموظفين والمرتبات">
        {(tab === 'att' || tab === 'pay') && <select value={ym} onChange={(e) => setYm(e.target.value)} style={{ width: 'auto', flex: 'none' }}>{months.map((m) => <option value={m}>{ymLabel(m)}</option>)}</select>}
      </Top>
      <div class="page">
        <SubNav title="الموظفين والمرتبات" items={TABS} cur={tab} set={setTab} />
        {tab === 'att' && <AttendanceGrid ym={ym} {...data} />}
        {tab === 'leave' && <Leaves {...data} />}
        {tab === 'pay' && <Payroll ym={ym} {...data} />}
        {tab === 'adv' && <Advances {...data} />}
        {tab === 'emp' && <Employees {...data} />}
        {tab === 'hol' && <Holidays />}
        {tab === 'places' && <Places />}
      </div>
    </>
  );
}

/** a lawyer account (active user) on this holder: only people with one are in attendance and payroll */
const hasAcct = (users, h) => users.some((u) => u.h === h && u.active);
/** people on payroll, in holder order (with a lawyer account only) */
function useMembers(staff) {
  const { lists, users } = useAdmin();
  return lists.holders.filter((x) => x.id !== TREASURY && !x.off && staff[x.id]?.on && hasAcct(users, x.id)).map((x) => ({ h: x.id, name: x.name, color: x.color, st: staff[x.id], uid: staff[x.id]?.uid || users.find((u) => u.h === x.id && u.active)?.uid || '' }));
}
/** What the attendance month also needs: the expenses he recorded and the official holidays. */
/** Why a day carries the ⚑ mark (an expense that deserves a second look before it counts as a work day). */
const flagText = (x) => (x.flags || []).map((f) => f === 'off' ? `سجّل مصروف في يوم راحة (${DAY_NAMES[weekday(x.d)]}) مش من أيام شغله، فاليوم مش متحسب لحد ما توافق` : f === 'hol' ? 'سجّل مصروف في يوم إجازة رسمية، فاليوم مش متحسب شغل لحد ما توافق' : f === 'leave' ? 'سجّل مصروف وهو في إجازة موافَق عليها، فاليوم مش متحسب شغل لحد ما توافق' : `المصروف اتسجل متأخر ${toArDigits(x.lateBy)} يوم عن تاريخه (واليوم متحسب)`);
const FLAG_COLOR = '#d97706';
function useDayCtx() {
  const { requests, rows, settings } = useAdmin();
  return useMemo(() => ({ requests, rows, holidays: (settings.holidays || []).map((x) => x.d) }), [requests, rows, settings.holidays]);
}
function monthOf(m, ym, { checks, fixes, leaves, requests = [], rows = [], holidays = [] }) {
  const fx = fixes.find((f) => f.id === `${m.h}_${ym}`)?.days || {};
  const ck = checks.filter((c) => c.h === m.h);
  const lv = leaves.filter((l) => l.h === m.h && l.status === 'approved');
  return attendanceMonth({ ym, checks: ck, fixes: fx, leaves: lv, today: today(), workDays: m.st.workDays || DEFAULT_WORKDAYS, start: m.st.start, expenseDays: expenseInfoOf(requests, m.h, rows), holidays });
}

// ------------------------------------------------------------------ safety net: a work day nobody in the office recorded anything on
function QuietRow({ d }) {
  const { db, settings, can } = useAdmin();
  const [name, setName] = useState('');
  const mark = () => run(() => db.saveSettings({ holidays: [...(settings.holidays || []).filter((x) => x.d !== d), { d, name: name.trim() || 'إجازة رسمية' }] }), 'اتسجل إجازة رسمية');
  const normal = () => run(() => db.saveSettings({ notHoliday: [...new Set([...(settings.notHoliday || []), d])] }), 'تمام، يوم عادي');
  return (
    <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <b>{DAY_NAMES[weekday(d)]} {fmtDate(d)}</b>
      {can('settings') && <>
        <input value={name} onInput={(e) => setName(e.target.value)} placeholder="اسم الإجازة (اختياري)" style={{ width: 170 }} />
        <button class="btn sm" onClick={mark}><Icon name="flag" />إجازة رسمية</button>
        <button class="btn sm" onClick={normal}>يوم عادي</button>
      </>}
    </div>
  );
}
function QuietDays({ ym, members, checks, fixes, leaves }) {
  const { settings } = useAdmin();
  const ctx = useDayCtx();
  const days = quietDays(members.map((m) => monthOf(m, ym, { checks, fixes, leaves, ...ctx })), today(), settings.notHoliday || []);
  if (!days.length) return null;
  return (
    <div class="alert amber"><Icon name="flag" /><div style={{ display: 'grid', gap: 6 }}>
      <div>الأيام دي ماحدش من المكتب سجّل فيها حاجة (لا حضور ولا مصروف ولا إجازة). ممكن تكون إجازة رسمية لسه ماتضافتش؟</div>
      {days.slice(0, 5).map((d) => <QuietRow key={d} d={d} />)}
      {days.length > 5 && <div class="mute">{`+ ${toArDigits(days.length - 5)} أيام كمان بعد ما تحدد دول`}</div>}
    </div></div>
  );
}

// ------------------------------------------------------------------ attendance grid
function AttendanceGrid({ ym, staff, checks, fixes, leaves, outs = [] }) {
  const members = useMembers(staff);
  const [cell, setCell] = useState(null);
  const { settings } = useAdmin();
  const ctx = useDayCtx();
  if (!members.length) return <Empty>ضيف الموظفين الأول من «بيانات الموظفين»</Empty>;
  const days = monthOf(members[0], ym, { checks, fixes, leaves, ...ctx }).days.map((x) => x.d);
  return (<>
    <QuietDays ym={ym} members={members} checks={checks} fixes={fixes} leaves={leaves} />
    <div class="row" style={{ gap: 6 }}>{['present', 'exp', 'court', 'mission', 'leave', 'hol', 'absent', 'missing', 'off'].map((k) => <span key={k} class="tag fixed" style={{ background: ST[k][1] + '22', color: ST[k][1] }}>{ST[k][0]}</span>)}<span class="tag fixed" style={{ outline: '2px dashed #dc2626' }}>خارج الأماكن المعروفة أو من غير موقع</span><span class="tag fixed" style={{ background: FLAG_COLOR + '22', color: FLAG_COLOR }}>⚑ مصروف محتاج قرارك</span></div>
    <div class="tbl-wrap"><table class="tbl" style={{ fontSize: 12 }}>
      <thead><tr><th>الموظف</th>{days.map((d) => <th key={d} style={{ padding: '4px 2px', textAlign: 'center', minWidth: 26 }}>{toArDigits(+d.slice(8))}<br /><small class="mute">{DAY_SHORT[weekday(d)]}</small></th>)}<th>حاضر</th><th>غياب</th><th>إجازة</th><th>مش مسجل</th><th>⚑</th></tr></thead>
      <tbody>{members.map((m) => { const a = monthOf(m, ym, { checks, fixes, leaves, ...ctx }); return (
        <tr key={m.h}>
          <td style={{ whiteSpace: 'nowrap' }}><span class="dot" style={{ background: m.color, marginInlineEnd: 6 }} />{m.name}</td>
          {a.days.map((x) => { const [l, c0] = ST[x.st]; const ck = x.check; const held = x.held; const c = held ? FLAG_COLOR : c0; const away = ck && ck.lat != null && !knownPlace(settings.places, ck) && (settings.places || []).length > 0; const pc = ck && ck.dev === 'pc'; return (
            <td key={x.d} title={`${fmtDate(x.d)} — ${l}${ck ? ' ' + hhmm(ck.at) : ''}${x.flags.length ? '\n⚑ ' + flagText(x).join(' • ') : ''}`} onClick={() => setCell({ m, x })} style={{ cursor: 'pointer', padding: 2, textAlign: 'center', position: 'relative' }}>
              {x.flags.length > 0 && <b aria-hidden="true" style={{ position: 'absolute', top: -1, insetInlineEnd: 0, fontSize: 11, lineHeight: 1, color: FLAG_COLOR }}>⚑</b>}
              <span style={{ display: 'inline-grid', placeItems: 'center', width: 22, height: 22, borderRadius: 6, background: x.st === 'future' ? 'transparent' : c + '26', color: c, outline: away || pc ? '2px dashed #dc2626' : x.fix ? '1px solid ' + c : 'none' }}>{x.st === 'future' ? '' : held ? <Icon name="receipt" size={13} /> : x.st === 'off' ? '·' : <Icon name={ST[x.st][2]} size={13} />}</span>
            </td>); })}
          <td class="num">{toArDigits(a.present)}</td><td class="num bad">{toArDigits(a.absent)}</td><td class="num">{toArDigits(a.leave)}</td><td class="num">{a.missing ? <b class="bad">{toArDigits(a.missing)}</b> : '٠'}</td><td class="num">{a.flagged ? <b style={{ color: FLAG_COLOR }}>{toArDigits(a.flagged)}</b> : '٠'}</td>
        </tr>); })}</tbody>
    </table></div>
    <div class="mute" style={{ fontSize: 13 }}>دوس على أي يوم علشان تشوف التفاصيل والموقع، أو تعدّل الحالة. «مش مسجل» يعني يوم شغل عدّى من غير حضور ولا مصروف ولا إجازة: اللي مرتبه شهري بيتخصم منه غياب، واللي بالأيام مش بيتحسبله — لو كان جه ونسي يسجل دوس على اليوم واختار «حاضر». علامة ⚑ معناها مصروف اتسجل في يوم راحة أو إجازة رسمية أو إجازة (اليوم ده مش بيتحسب لحد ما تفتحه وتدوس «حاضر»)، أو اتسجل متأخر عن تاريخه (بيتحسب بس محتاج نظرة منك). بعد ما تحدد حالة اليوم العلامة بتشيل.</div>
    {cell && <DayModal {...cell} out={outs.find((o) => o.h === cell.m.h && o.d === cell.x.d)} ym={ym} onClose={() => setCell(null)} />}
  </>);
}

function DayModal({ m, x, ym, out, onClose }) {
  const { db, user, settings, can } = useAdmin();
  const ck = x.check, kp = ck && ck.lat != null ? knownPlace(settings.places, ck) : null;
  const [note, setNote] = useState(x.fix?.note || '');
  const set = (st) => run(() => db.setFix({ h: m.h, uid: m.uid, ym, d: x.d, val: st ? { st, note: note.trim() } : null, by: user.uid }), 'اتسجل').then((ok) => ok && onClose());
  return (
    <Modal title={`${m.name} — ${DAY_NAMES[weekday(x.d)]} ${fmtDate(x.d)}`} onClose={onClose}>
      <div class="form">
        <div>الحالة دلوقتي: <b style={{ color: ST[x.st][1] }}>{ST[x.st][0] || 'لسه'}</b>{x.fix ? <small class="mute"> (متعدّلة يدوي)</small> : ''}</div>
        {ck ? <div class="card" style={{ display: 'grid', gap: 4 }}>
          <span><Icon name="clock" /> سجل حضور الساعة <b>{hhmm(ck.at)}</b> — {PLACES[ck.place]}{ck.where ? ` (${ck.where})` : ''}</span>
          {ck.lat != null ? <>
            <span>{kp ? <><Icon name="map-pin" color="#059669" /> عند <b>{kp.name}</b> (على بعد {toArDigits(kp.dist)} متر)</> : <span class="bad"><Icon name="map-pin" /> خارج الأماكن المعروفة</span>}{ck.acc ? <small class="mute"> · دقة الموقع ±{toArDigits(ck.acc)} متر</small> : ''}</span>
            <button class="btn sm" style={{ justifySelf: 'start' }} onClick={() => openExternal(mapsLink(ck.lat, ck.lng))}><Icon name="map" />افتح على الخريطة</button>
          </> : <span class="bad">سجّل من {ck.dev === 'pc' ? 'الكمبيوتر' : 'جهاز'} من غير موقع</span>}
          {out ? <span><Icon name="log-out" /> انصرف الساعة <b>{hhmm(out.at)}</b> — اشتغل {toArDigits(Math.floor((out.at - ck.at) / 36e5))} ساعة و{toArDigits(Math.round(((out.at - ck.at) / 6e4) % 60))} دقيقة{out.lat != null && <> · <button class="lnk" onClick={() => openExternal(mapsLink(out.lat, out.lng))}>مكان الانصراف</button></>}</span> : <span class="mute">ماسجلش انصراف</span>}
        </div> : <div class="mute">مافيش تسجيل حضور في اليوم ده.</div>}
        {x.flags.length > 0 && <div class="alert amber"><Icon name="flag" /><span>{flagText(x).map((t, i) => <div key={i}>{t}</div>)}<div>لو وافقت اضغط «حاضر» (بيتحسب يوم شغل كامل)، ولو لأ سيبه أو اضغط «غياب» أو «راحة».</div></span></div>}
        {!ck && x.st === 'exp' && <div class="alert green"><Icon name="receipt" />اتحسب يوم شغل لأنه سجّل مصروف في اليوم ده.</div>}
        {x.st === 'hol' && <div class="alert"><Icon name="flag" />إجازة رسمية: مش بتتخصم ومش بتتحسب من رصيد الإجازات.</div>}
        <Field label="ملاحظة"><input value={note} onInput={(e) => setNote(e.target.value)} placeholder="اختياري" /></Field>
        {can('payroll') && <div class="row" style={{ gap: 6 }}>
          <button class="btn sm ok" onClick={() => set('present')}>حاضر / نسي يسجل</button>
          <button class="btn sm" onClick={() => set('court')}>محكمة</button>
          <button class="btn sm" onClick={() => set('mission')}>مأمورية</button>
          <button class="btn sm" onClick={() => set('leave')}>إجازة</button>
          <button class="btn sm bad" onClick={() => set('absent')}>غياب (يتخصم)</button>
          <button class="btn sm" onClick={() => set('off')}>راحة / إجازة رسمية</button>
          {x.fix && <button class="btn sm" onClick={() => set(null)}>شيل التعديل</button>}
        </div>}
        {can('payroll') && ck && <SureButton cls="btn sm bad" onClick={() => run(() => db.deleteCheck(ck.id), 'اتمسح التسجيل').then(onClose)}>امسح تسجيل الحضور ده</SureButton>}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ leave requests
function Leaves({ leaves, staff }) {
  const { db, user, idx, settings } = useAdmin();
  const holidays = (settings.holidays || []).map((x) => x.d);
  const [rej, setRej] = useState(null), [why, setWhy] = useState('');
  const pend = leaves.filter((l) => l.status === 'pending').sort((a, b) => a.ts - b.ts);
  const done = leaves.filter((l) => l.status !== 'pending').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 60);
  const year = today().slice(0, 4);
  const bal = (hh) => { const s = staff[hh] || {}; const taken = leaveTaken({ year, leaves: leaves.filter((l) => l.h === hh && l.status === 'approved'), workDays: s.workDays || DEFAULT_WORKDAYS, holidays }); return s.leaveDays ? `${toArDigits(Math.max(0, s.leaveDays - taken))} من ${toArDigits(s.leaveDays)}` : ''; };
  const Row = ({ l, act }) => (
    <div class="card" style={{ display: 'grid', gap: 6, borderInlineStart: `4px solid ${idx.hol[l.h]?.color || '#999'}` }}>
      <div class="row" style={{ justifyContent: 'space-between' }}><b>{idx.hol[l.h]?.name}</b><small class="mute">{timeAgo(l.ts)}</small></div>
      <div>{fmtDate(l.from)}{l.to !== l.from ? ` ← ${fmtDate(l.to)}` : ''} · <b>{toArDigits(l.days || 0)}</b> يوم شغل · {l.reason}</div>
      {bal(l.h) && <small class="mute">رصيده قبل الطلب ده: {bal(l.h)}</small>}
      {act ? <div class="row" style={{ justifyContent: 'flex-start' }}><button class="btn ok" onClick={() => run(() => db.decideLeave(l.id, 'approved', '', user.uid), 'اتوافق')}>موافقة</button><button class="btn bad" onClick={() => { setRej(l); setWhy(''); }}>رفض</button></div>
        : <span>{l.status === 'approved' ? <span class="tag green">اتوافق</span> : <span class="tag red">تم رفضها{l.why ? `: ${l.why}` : ''}</span>}</span>}
    </div>);
  return (<>
    {!pend.length ? <Empty>مفيش طلبات إجازة جديدة</Empty> : <div class="list">{pend.map((l) => <Row key={l.id} l={l} act />)}</div>}
    {done.length > 0 && <><h3>اللي اتعالجت</h3><div class="list">{done.map((l) => <Row key={l.id} l={l} />)}</div></>}
    {rej && <Modal title="سبب الرفض" onClose={() => setRej(null)}><div class="form"><input value={why} onInput={(e) => setWhy(e.target.value)} /><div class="acts"><button class="btn bad" onClick={async () => { if (!why.trim()) return toast('اكتب السبب'); if (await run(() => db.decideLeave(rej.id, 'rejected', why.trim(), user.uid), 'تم الرفض')) setRej(null); }}>رفض</button></div></div></Modal>}
  </>);
}

// ------------------------------------------------------------------ payroll
export function payAccount(lists, settings) {
  const p = settings.payroll || {};
  const dir = p.dir || (lists.dirs.find((d) => d.kind === 'expense' && /عموم/.test(d.name)) || lists.dirs.find((d) => d.kind === 'expense'))?.id;
  const ana = p.ana || lists.anas.find((a) => /أجور|اجور|مرتب/.test(a.name))?.id;
  return { dir, ana };
}
function advDeducted(payrolls, advId, beforeYm) {
  let s = 0; for (const k in payrolls) if (k < beforeYm && payrolls[k].status === 'paid') for (const hh in payrolls[k].lines || {}) s += +(payrolls[k].lines[hh].adv || {})[advId] || 0;
  return s;
}
function Payroll({ ym, staff, checks, fixes, leaves, advances, payrolls }) {
  const { db, user, lists, settings, idx, users = [] } = useAdmin();
  const members = useMembers(staff);
  const ctx = useDayCtx();
  const doc = payrolls[ym] || { status: 'draft', lines: {} };
  const paid = doc.status === 'paid';
  const [edit, setEdit] = useState(null), [emp, setEmp] = useState(null), [how, setHow] = useState(null);
  const acc = payAccount(lists, settings);
  // people nobody set up yet (no salary / day rate saved): they can't appear in the payroll until they are
  const unset = lists.holders.filter((x) => x.id !== TREASURY && !x.off && !staff[x.id] && hasAcct(users, x.id));
  const lines = members.map((m) => {
    // days he came: by check-in or by an expense recorded under his name that day (both count as attendance)
    const a = monthOf(m, ym, { checks, fixes, leaves, ...ctx });
    const perDayM = m.st.payBy === 'day';
    // leave days past his yearly balance are not paid (absence on a monthly salary, unpaid day when by the day)
    const fbm = Object.fromEntries(fixes.filter((f) => f.id.startsWith(m.h + '_')).map((f) => [f.id.slice(m.h.length + 1), f.days || {}]));
    const over = leaveOver({ ym, leaveDays: m.st.leaveDays ?? 21, leaves: leaves.filter((l) => l.h === m.h && l.status === 'approved'), fixesByMonth: fbm, workDays: m.st.workDays || DEFAULT_WORKDAYS, holidays: ctx.holidays, leaveInMonth: a.leave });
    // a day-rate lawyer who didn't come on one of his days just isn't paid for it: nothing to confirm
    const att = { all: a.present, check: a.present - a.exp, exp: a.exp, leave: a.leave, over, holiday: a.holiday, restLost: perDayM ? 0 : a.restLost, missing: perDayM ? 0 : a.missing, notCame: perDayM ? a.missing : 0, days: a.days };
    if (paid && doc.lines[m.h]?.final) return { m, ...doc.lines[m.h].final, att, extra: doc.lines[m.h] };
    const ex = doc.lines[m.h] || {};
    const perDay = m.st.payBy === 'day', share = m.st.holidayShare ?? 0.5;
    const adv = {}; let advTotal = 0, advLeft = 0;
    for (const v of advances.filter((x) => x.h === m.h)) {
      const before = advDeducted(payrolls, v.id, ym);
      const due = ex.advOver?.[v.id] != null ? +ex.advOver[v.id] : advanceDue(v, ym, before);
      if (due > 0) { adv[v.id] = due; advTotal += due; }
      advLeft += Math.max(0, (+v.amt || 0) - before - due);
    }
    // monthly pay: a past work day with nothing recorded (no check-in, expense, leave or holiday) is an absence too
    const pl = payLine({ salary: m.st.salary, allowance: m.st.allowance, absent: perDay ? 0 : a.absent + a.missing + a.restLost + over, bonus: ex.bonus || [], deduct: ex.deduct || [], advance: advTotal, perDay, days: perDay ? Math.max(0, paidDays(a, share) - over) : 0, preStart: a.preStart });
    const det = perDay ? { worked: a.present, exp: a.exp, leave: a.leave - over, over, holiday: a.holiday, share } : null;
    return { m, ...pl, startDay: a.startDay, det, att, bonus: ex.bonus || [], deduct: ex.deduct || [], adv, advLeft, missing: perDay ? 0 : a.missing, flagged: a.flagged, extra: ex };
  });
  const total = lines.reduce((s, x) => s + x.net, 0);
  const missing = lines.reduce((s, x) => s + (x.missing || 0), 0), flagged = lines.reduce((s, x) => s + (x.flagged || 0), 0);
  const saveLine = (hh, patch) => db.savePayroll(ym, { ...doc, lines: { ...doc.lines, [hh]: { ...(doc.lines[hh] || {}), ...patch } } });
  const pay = async () => {
    if (!acc.dir || !acc.ana) return toast('حدد بند المرتبات من «بيانات الموظفين»');
    const t = today();
    const rows = lines.filter((x) => x.net > 0).map((x) => ({ id: newId(), d: t, dir: acc.dir, ana: acc.ana, cc: lists.officeCc, h: TREASURY, o: x.net, st: `مرتب ${x.m.name} عن ${ymLabel(ym)}`, by: user.uid, ts: Date.now() }));
    const ok = await run(async () => {
      await db.applyRows({ add: rows });
      const out = { ...doc, status: 'paid', paidAt: Date.now(), paidBy: user.uid, rows: rows.map((r) => r.id), lines: {} };
      for (const x of lines) {
        const final = { perDay: x.perDay || false, days: x.days || 0, rate: x.dayRate, det: x.det || null, salary: x.salary, allowance: x.allowance, bonus: x.bonus, deduct: x.deduct, absent: x.absent, absentAmt: x.absentAmt, preStart: x.preStart || 0, preAmt: x.preAmt || 0, startDay: x.startDay || '', dayRate: x.dayRate, advance: x.advance, advLeft: x.advLeft, gross: x.gross, net: x.net, bonusTotal: x.bonusTotal, deductTotal: x.deductTotal };
        out.lines[x.m.h] = { ...(doc.lines[x.m.h] || {}), adv: x.adv, final };
        if (x.m.uid) await db.savePayslip(`${x.m.h}_${ym}`, { uid: x.m.uid, h: x.m.h, name: x.m.name, ym, ...final, at: Date.now() });
      }
      await db.savePayroll(ym, out);
    }, `تم صرف المرتبات (${money(total)}) واتسجلت في الحركات`);
    return ok;
  };
  return (<>
    <div class="figs">
      <div class="fig"><span>عدد الموظفين</span><b>{toArDigits(members.length)}</b></div>
      <div class="fig"><span>أيام محتاجة تأكيد</span><b class={missing ? 'bad' : ''}>{toArDigits(missing)}</b></div>
      <div class="fig hero"><span>صافي المرتبات {paid ? '— تم صرفها' : ''}</span><b><Money v={total} /></b></div>
    </div>
    {!paid && <QuietDays ym={ym} members={members} checks={checks} fixes={fixes} leaves={leaves} />}
    {!paid && flagged > 0 && <div class="alert amber"><Icon name="flag" />{`فيه ${toArDigits(flagged)} يوم عليه علامة ⚑: مصروف اتسجل في يوم راحة أو إجازة رسمية أو إجازة (مش متحسب شغل لحد ما توافق)، أو متأخر عن تاريخه (متحسب). راجعهم من «الحضور» قبل الصرف.`}</div>}
    {!paid && missing > 0 && <div class="alert amber"><Icon name="circle-question-mark" />فيه {toArDigits(missing)} يوم شغل عدّوا من غير حضور ولا مصروف ولا إجازة لأصحاب المرتب الشهري، وبيتخصموا غياب. لو حد منهم كان موجود ونسي يسجل، افتح «إزاي اتحسب» أو «الحضور» وعلّمه «حاضر» قبل الصرف.</div>}
    {!paid && ym === today().slice(0, 7) && <div class="alert amber"><Icon name="calendar-clock" /><span><b>الشهر ده لسه ماخلصش.</b> الأيام اللي عدّت متحسبة زي ما هي، لكن الأيام الجاية لسه محسوبة كأنه هيحضرها، فالمرتب الظاهر هو أقصى حاجة. اصرف بعد آخر يوم شغل في الشهر.</span></div>}
    {!paid && unset.length > 0 && <div class="alert amber" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}><Icon name="user-round-plus" />
      <span style={{ flex: '1 1 260px' }}><b>{unset.length === 1 ? 'فيه محامي لسه ماتحددلوش مرتب' : `فيه ${toArDigits(unset.length)} لسه ماتحددلهمش مرتب`}</b>، فمش ظاهرين في المرتبات ومش محسوب لهم مستحق. دوس على الاسم وحدد المرتب الشهري أو أجر اليوم (ولو حد مش بياخد مرتب، شيل علامة «في المرتبات» واحفظ).</span>
      <span class="tags" style={{ flex: '1 1 100%' }}>{unset.map((x) => <button key={x.id} class="btn sm" onClick={() => setEmp(x)}><Icon name="plus" size={15} />{x.name}</button>)}</span></div>}
    {!members.length ? <Empty>{unset.length ? 'حدد مرتب كل محامي من الأسماء اللي فوق، وهيظهر هنا المستحق له.' : 'ضيف الموظفين الأول من «بيانات الموظفين»'}</Empty> : (
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>الموظف</th><th class="n">أيام الحضور</th><th class="n">الأساسي</th><th class="n">بدلات</th><th class="n">مكافآت</th><th class="n">غياب</th><th class="n">خصومات</th><th class="n">قسط سلفة</th><th class="n">{ym === thisMonth() && !paid ? 'الصافي لحد النهارده' : 'الصافي'}</th><th></th></tr></thead>
        <tbody>{lines.map((x) => (
          <tr key={x.m.h}>
            <td><span class="dot" style={{ background: x.m.color, marginInlineEnd: 6 }} />{x.m.name}{!x.m.uid && <><br /><small class="mute">مالوش حساب على البرنامج</small></>}{x.flagged > 0 && <><br /><small style={{ color: FLAG_COLOR }}>{`⚑ ${toArDigits(x.flagged)} للمراجعة`}</small></>}</td>
            <td class="n"><b class="num" style={{ fontSize: 17 }}>{toArDigits(x.att.all)}</b> <small class="mute">يوم</small>
              <br /><small class="mute">{toArDigits(x.att.check)} بحضور + {toArDigits(x.att.exp)} بمصروف</small>
              {(x.att.leave > 0 || x.att.holiday > 0) && <><br /><small class="mute">{[x.att.leave ? `${toArDigits(x.att.leave)} إجازة` : '', x.att.holiday ? `${toArDigits(x.att.holiday)} رسمية` : ''].filter(Boolean).join(' · ')}</small></>}
              {x.att.missing > 0 && !paid && <><br /><small class="bad">{toArDigits(x.att.missing)} مش متسجل — بيتخصموا غياب</small></>}
              {x.att.notCame > 0 && <><br /><small class="mute">{toArDigits(x.att.notCame)} يوم من أيامه ماجاش (مش متحسبين)</small></>}</td>
            <td class="n"><Money v={x.salary} />{x.perDay && <><br /><small class="mute">{`${toArDigits(x.days)} يوم × ${money(x.rate ?? x.dayRate)}`}</small>{x.det && <><br /><DayDet det={x.det} /></>}</>}</td><td class="n"><Money v={x.allowance} /></td>
            <td class="n"><Money v={x.bonusTotal} cls="inc" /></td>
            <td class="n">{x.absent ? <><Money v={x.absentAmt} cls="exp" /><br /><small class="mute">{toArDigits(x.absent)} يوم × {money(x.dayRate)}</small></> : !x.preAmt ? '—' : ''}{x.preAmt > 0 && <>{x.absent ? <br /> : null}<Money v={x.preAmt} cls="exp" /><br /><small class="mute">{toArDigits(x.preStart)} يوم قبل ما يبدأ{x.startDay ? ` (بدأ ${fmtDate(x.startDay)})` : ''}</small></>}</td>
            <td class="n"><Money v={x.deductTotal} cls="exp" /></td><td class="n"><Money v={x.advance} cls="exp" /></td>
            <td class="n"><b><Money v={x.net} /></b></td>
            <td><span class="row" style={{ gap: 6, flexWrap: 'nowrap' }}><button class="btn sm pri" onClick={() => setHow(x)}><Icon name="calculator" size={15} />إزاي اتحسب</button>{!paid ? <button class="btn sm" onClick={() => setEdit(x)}>مكافأة / خصم</button> : <button class="btn sm" onClick={() => printSlip(x, ym, settings)}><Icon name="file-text" size={16} />القسيمة</button>}</span></td>
          </tr>))}</tbody>
      </table></div>
    )}
    <div class="acts" style={{ justifyContent: 'flex-start' }}>
      {!paid && members.length > 0 && <SureButton cls="btn pri" armed={`دوس تاني: هيتسجل صرف ${money(total)} من الخزنة`} onClick={pay}><Icon name="banknote" />اعتمد واصرف المرتبات</SureButton>}
      {paid && <span class="tag green">تم الصرف {fmtDate(new Date(doc.paidAt).toISOString().slice(0, 10))} — واتبعت القسايم للمحامين في البرنامج</span>}
    </div>
    <div class="mute" style={{ fontSize: 13 }}>المرتب الشهري: الأساسي ناقص (الأساسي ÷ ٣٠) عن كل يوم شغل عدّى من غير حضور ولا مصروف ولا إجازة. وفي أول شهر ليه بياخد من يوم ما بدأ بس (حسب «تاريخ البداية» في بيانات الموظفين). واللي مرتبه بالأيام بياخد أجر اليوم × (أيام اشتغلها بحضور أو بمصروف + إجازاته + نصيبه من الإجازات الرسمية اللي وقعت على أيام شغله). «اعتمد واصرف» بيسجل حركة صرف مرتب لكل موظف من الخزنة على بند {idx.ana[acc.ana]?.name || '؟'}، وبيبعت قسيمة لكل محامي تظهرله في البرنامج. لو حصل غلط بعد الصرف، امسح حركات المرتبات من «الحركات» وعدّل.</div>
    {edit && <LineModal x={edit} onClose={() => setEdit(null)} save={(p) => saveLine(edit.m.h, p)} advances={advances.filter((a) => a.h === edit.m.h)} />}
    {emp && <EmpModal x={emp} s={{}} onClose={() => setEmp(null)} />}
    {how && <HowModal x={lines.find((l) => l.m.h === how.m.h) || how} ym={ym} paid={paid} onClose={() => setHow(null)} />}
  </>);
}

/** «إزاي اتحسب»: one lawyer's month, every day in its group with its date, then the sum step by step.
 *  From here the owner settles the days in one go: unrecorded days → absent, expenses on days off → approved as work. */
function HowModal({ x, ym, paid, onClose }) {
  const { db, user } = useAdmin();
  const days = x.att.days || [];
  const of = (...st) => days.filter((d) => st.includes(d.st));
  const held = days.filter((d) => d.held);
  const dl = (list) => list.map((d) => `${DAY_SHORT[weekday(d.d)]} ${toArDigits(+d.d.slice(8))}`).join('، ');
  const share = x.det?.share ?? 0.5;
  const fix = (list, st, msg) => run(async () => { for (const d of list) await db.setFix({ h: x.m.h, uid: x.m.uid, ym, d: d.d, val: { st, note: '' }, by: user.uid }); }, msg).then((ok) => ok && onClose());
  const Line = ({ label, list, extra, tone }) => (list.length ? <div class="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'nowrap' }}>
    <span style={{ minWidth: 0 }}><b style={tone ? { color: tone } : undefined}>{label}: {toArDigits(list.length)}</b><br /><small class="mute">{dl(list)}</small></span>{extra}</div> : null);
  const step = (l, v, sign = '') => <div class="row" style={{ justifyContent: 'space-between' }}><span>{l}</span><b class="num">{sign}{money(v)}</b></div>;
  return (
    <Modal title={`${x.m.name} — مرتب ${ymLabel(ym)}`} onClose={onClose}>
      <div class="form">
        <div class="alert">{x.perDay
          ? <span><b>بالأيام:</b> بياخد أجر اليوم ({money(x.rate ?? x.dayRate)}) عن كل يوم جه فيه (بحضور أو بمصروف)، وعن إجازاته المتوافق عليها، وعن الإجازات الرسمية اللي وقعت على أيام شغله بنسبة {toArDigits(Math.round(share * 100))}٪. اليوم اللي ماجاش فيه مش متحسب ومش محتاج تعمل فيه حاجة.</span>
          : <span><b>مرتب شهري:</b> المرتب ({money(x.salary)}) ناقص كل يوم غياب: المرتب ÷ ٣٠ = {money(x.dayRate)} لليوم{x.allowance > 0 ? `، والبدلات ÷ ٣٠ كمان` : ''}. يوم الغياب هو يوم من أيام شغله عدّى ومافيهوش حضور ولا مصروف ولا إجازة — ولو كان جه ونسي يسجل، علّمه «حاضر». ويوم الراحة (الجمعة مثلًا) بيتخصم لو غاب اليوم اللي قبله واليوم اللي بعده.</span>}</div>
        <section class="card" style={{ display: 'grid', gap: 10 }}>
          <h3><Icon name="calendar-days" />أيام الشهر</h3>
          <Line label="جه بتسجيل حضور" list={of('present', 'court', 'mission')} tone="#059669" />
          <Line label="جه وسجّل مصروف (من غير تسجيل حضور)" list={of('exp')} tone="#059669" />
          <Line label="إجازة متوافق عليها" list={of('leave')} />
          {x.att.over > 0 && <div class="alert red" style={{ margin: 0 }}><Icon name="calendar-x" /><span>{`منهم ${toArDigits(x.att.over)} يوم فوق رصيد إجازاته السنوي، ف${x.perDay ? 'مش مدفوعين' : 'بيتخصموا غياب'}.`}</span></div>}
          <Line label="إجازة رسمية على يوم من أيام شغله" list={of('hol')} />
          <Line label="غياب مؤكد" list={of('absent')} tone="#dc2626" />
          {!x.perDay && <Line label="يوم راحة اتخصم (غاب قبله وبعده)" list={days.filter((d) => d.lost)} tone="#dc2626" />}
          {!paid && <Line label={x.perDay ? 'من أيام شغله وماجاش (مش متحسبين)' : 'مش متسجل فيهم حاجة (بيتخصموا غياب)'} list={days.filter((d) => d.st === 'missing' && d.d < today())} tone={x.perDay ? undefined : '#dc2626'}
            extra={!x.perDay && <SureButton cls="btn sm ok fixed" armed="دوس تاني: يتحسبوا حضور" onClick={() => fix(days.filter((d) => d.st === 'missing' && d.d < today()), 'present', 'اتحسبوا حضور')}>كان موجود (نسي يسجل)</SureButton>} />}
          {!paid && <Line label="مصروف في يوم راحة أو إجازة (مستني موافقتك علشان يتحسب)" list={held} tone={FLAG_COLOR}
            extra={<button class="btn sm ok fixed" onClick={() => fix(held, 'present', 'اتحسبوا أيام شغل')}>وافق عليهم</button>} />}
          <small class="mute">تقدر تغيّر أي يوم لوحده من تبويب «الحضور» (دوس على اليوم).</small>
        </section>
        <section class="card" style={{ display: 'grid', gap: 6 }}>
          <h3><Icon name="calculator" />الحساب</h3>
          {x.perDay ? <>
            <div class="mute" style={{ fontSize: 13 }}>
              {toArDigits(x.det?.worked ?? 0)} يوم جه{x.det?.leave ? ` + ${toArDigits(x.det.leave)} إجازة` : ''}{x.det?.holiday ? ` + ${toArDigits(x.det.holiday)} رسمية × ${toArDigits(Math.round(share * 100))}٪` : ''} = <b>{toArDigits(x.days)} يوم</b> × {money(x.rate ?? x.dayRate)}
            </div>
            {step('أجر الأيام', x.salary)}
          </> : <>
            {step('المرتب الأساسي', x.salary)}
            {x.absent > 0 && step(`غياب ${toArDigits(x.absent)} يوم × ${money(x.dayRate)}${x.allowance > 0 ? ` + البدلات ÷ ٣٠` : ''}`, x.absentAmt, '− ')}
            {x.preAmt > 0 && step(`أول شهر ليه: ${toArDigits(x.preStart)} يوم قبل ما يبدأ${x.startDay ? ` (بدأ ${fmtDate(x.startDay)})` : ''} — مرتب وبدلات ÷ ٣٠`, x.preAmt, '− ')}
            {x.absent > 0 && <small class="mute">الغياب = {toArDigits(x.absent - (x.att.missing || 0) - (x.att.restLost || 0) - (x.att.over || 0))} مؤكد + {toArDigits(x.att.missing || 0)} يوم مش متسجل فيه حاجة{x.att.restLost ? ` + ${toArDigits(x.att.restLost)} يوم راحة اتخصم` : ''}{x.att.over ? ` + ${toArDigits(x.att.over)} إجازة فوق الرصيد` : ''}</small>}
          </>}
          {x.allowance > 0 && step('بدلات', x.allowance, '+ ')}
          {(x.bonus || []).map((b, i) => <div key={'b' + i}>{step(`مكافأة: ${b.why}`, b.amt, '+ ')}</div>)}
          {(x.deduct || []).map((b, i) => <div key={'d' + i}>{step(`خصم: ${b.why}`, b.amt, '− ')}</div>)}
          {x.advance > 0 && step('قسط سلفة', x.advance, '− ')}
          <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '4px 0' }} />
          <div class="row" style={{ justifyContent: 'space-between', fontSize: 17 }}><b>الصافي</b><b class="num"><Money v={x.net} /></b></div>
        </section>
      </div>
      <div class="acts"><button class="btn" onClick={onClose}>قفل</button></div>
    </Modal>
  );
}

function LineModal({ x, onClose, save, advances }) {
  const [bonus, setBonus] = useState(x.bonus || []), [deduct, setDeduct] = useState(x.deduct || []);
  const [advOver, setAdvOver] = useState(() => ({ ...(x.extra?.advOver || {}) }));
  const [f, setF] = useState({ kind: 'bonus', amt: '', why: '' });
  const add = () => { const v = parseAmount(f.amt); if (!(v > 0)) return toast('اكتب المبلغ'); if (!f.why.trim()) return toast('اكتب السبب'); (f.kind === 'bonus' ? setBonus : setDeduct)((l) => [...l, { amt: v, why: f.why.trim() }]); setF({ ...f, amt: '', why: '' }); };
  const List = ({ l, set, label }) => l.map((b, i) => <div key={i} class="row" style={{ justifyContent: 'space-between' }}><span>{label}: {b.why}</span><span class="row" style={{ gap: 6 }}><Money v={b.amt} /><button class="btn sm bad" onClick={() => set(l.filter((_, j) => j !== i))}>مسح</button></span></div>);
  return (
    <Modal title={`${x.m.name} — مكافآت وخصومات`} onClose={onClose}>
      <div class="form">
        <List l={bonus} set={setBonus} label="مكافأة" /><List l={deduct} set={setDeduct} label="خصم" />
        <div class="seg"><button aria-pressed={f.kind === 'bonus'} onClick={() => setF({ ...f, kind: 'bonus' })}>مكافأة</button><button aria-pressed={f.kind === 'deduct'} onClick={() => setF({ ...f, kind: 'deduct' })}>خصم</button></div>
        <div class="f2"><Field label="المبلغ"><input value={f.amt} onInput={(e) => setF({ ...f, amt: e.target.value })} inputmode="decimal" /></Field><Field label="السبب"><input value={f.why} onInput={(e) => setF({ ...f, why: e.target.value })} placeholder={f.kind === 'bonus' ? 'مثلًا: كسب قضية' : 'مثلًا: تأخير'} /></Field></div>
        <button class="btn" onClick={add}>+ ضيف</button>
        {advances.length > 0 && <section class="card"><h3>قسط السلفة الشهر ده</h3>{advances.map((a) => <Field key={a.id} label={`سلفة ${money(a.amt)} (${fmtDate(a.d)})`} hint="فاضي = القسط العادي، ٠ = أجّل القسط الشهر ده"><input value={advOver[a.id] ?? ''} placeholder={money(x.adv?.[a.id] || 0)} onInput={(e) => setAdvOver({ ...advOver, [a.id]: e.target.value === '' ? undefined : parseAmount(e.target.value) || 0 })} inputmode="decimal" /></Field>)}</section>}
      </div>
      <div class="acts"><button class="btn pri" onClick={async () => { const ao = Object.fromEntries(Object.entries(advOver).filter(([, v]) => v !== undefined)); if (await run(() => save({ bonus, deduct, advOver: ao }), 'اتحفظ')) onClose(); }}>حفظ</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

function printSlip(x, ym, settings) {
  const o = settings.office || {};
  const row = (l, v, neg) => (+v ? `<tr><td>${esc(l)}</td><td style="text-align:left">${neg ? '− ' : ''}${money(v)}</td></tr>` : '');
  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>body{font-family:Tahoma,Arial;padding:28px;color:#111}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin-top:16px}td{border-bottom:1px solid #ddd;padding:8px}tfoot td{font-weight:bold;border-top:2px solid #111}</style></head><body>
    <h1>${esc(o.name || '')}</h1><div>${esc(o.address || '')}</div><h2 style="font-size:17px;margin-top:18px">قسيمة مرتب — ${esc(x.m.name)} — ${esc(ymLabel(ym))}</h2>
    <table>${row(x.perDay ? `أجر ${x.days || 0} يوم × ${x.rate ?? x.dayRate}${x.det ? ` (${x.det.worked} يوم شغل${x.det.leave ? ` + ${x.det.leave} إجازة` : ''}${x.det.holiday ? ` + ${x.det.holiday} إجازة رسمية × ${Math.round((x.det.share ?? 1) * 100)}٪` : ''})` : ''}` : 'المرتب الأساسي', x.salary)}${row('البدلات', x.allowance)}${(x.bonus || []).map((b) => row('مكافأة: ' + b.why, b.amt)).join('')}${row(`غياب ${x.absent || 0} يوم`, x.absentAmt, true)}${row(`أيام قبل بداية العمل (${x.preStart || 0} يوم)`, x.preAmt, true)}${(x.deduct || []).map((b) => row('خصم: ' + b.why, b.amt, true)).join('')}${row('قسط سلفة', x.advance, true)}
    <tfoot><tr><td>الصافي</td><td style="text-align:left">${money(x.net)}</td></tr></tfoot></table>
    <p style="margin-top:40px">توقيع المستلم: ..............................</p></body></html>`;
  return htmlToPdf(html, `قسيمة مرتب ${x.m.name} ${ym}.pdf`, { sub: `مرتبات ${ymLabel(ym)}` });
}

// ------------------------------------------------------------------ advances
function Advances({ advances, staff, payrolls }) {
  const { db, user, lists, settings, idx } = useAdmin();
  const members = useMembers(staff);
  const [f, setF] = useState({ h: '', amt: '', months: '3', start: addMonths(thisMonth(), 1), note: '', now: true });
  const [sdir, setSdir] = useSortDir('advances');
  const acc = payAccount(lists, settings);
  const add = async () => {
    const v = parseAmount(f.amt), months = Math.max(1, parseInt(toEnDigits(f.months)) || 1);
    if (!f.h) return toast('اختار الموظف'); if (!(v > 0)) return toast('اكتب المبلغ');
    const id = newId(), name = idx.hol[f.h]?.name || '';
    const ok = await run(async () => {
      if (f.now) { if (!acc.dir || !acc.ana) throw new Error('حدد بند المرتبات من «بيانات الموظفين»'); await db.applyRows({ add: [{ id: newId(), d: today(), dir: acc.dir, ana: acc.ana, cc: lists.officeCc, h: TREASURY, o: v, st: `سلفة ${name}${f.note ? ' — ' + f.note : ''}`, by: user.uid, ts: Date.now() }] }); }
      await db.saveAdvance({ id, h: f.h, amt: v, months, start: f.start, note: f.note.trim(), d: today() });
    }, f.now ? 'اتسجلت السلفة وتم صرفها من الخزنة' : 'اتسجلت السلفة');
    if (ok) setF({ ...f, amt: '', note: '' });
  };
  return (<>
    <section class="card form">
      <h3><Icon name="hand-coins" />سلفة جديدة</h3>
      <div class="f2">
        <Field label="الموظف"><Combo value={f.h} onChange={(v) => setF({ ...f, h: v })} options={members.map((m) => ({ id: m.h, name: m.name }))} /></Field>
        <Field label="المبلغ"><input class="amt-in" value={f.amt} onInput={(e) => setF({ ...f, amt: e.target.value })} inputmode="decimal" /></Field>
        <Field label="تتقسط على كام شهر"><input value={f.months} onInput={(e) => setF({ ...f, months: e.target.value })} inputmode="numeric" /></Field>
        <Field label="أول شهر يتخصم منه"><input type="month" value={f.start} onInput={(e) => setF({ ...f, start: e.target.value })} /></Field>
      </div>
      <Field label="ملاحظة"><input value={f.note} onInput={(e) => setF({ ...f, note: e.target.value })} /></Field>
      <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={f.now} onChange={(e) => setF({ ...f, now: e.target.checked })} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>تم صرفها من الخزنة دلوقتي (تتسجل حركة صرف)</span></label>
      <button class="btn pri" onClick={add}>سجّل السلفة</button>
    </section>
    {advances.length > 0 && <div class="row" style={{ justifyContent: 'flex-end' }}><SortToggle value={sdir} onChange={setSdir} /></div>}
    {!advances.length ? <Empty>مفيش سلف</Empty> : <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>الموظف</th><th>التاريخ</th><th class="n">المبلغ</th><th>الأقساط</th><th class="n">اتخصم</th><th class="n">الباقي</th><th></th></tr></thead>
      <tbody>{byDir([...advances].sort((a, b) => (b.d || '').localeCompare(a.d || '')), sdir).map((a) => { const ded = advDeducted(payrolls, a.id, '9999-99'); return (
        <tr key={a.id}><td>{idx.hol[a.h]?.name}</td><td class="num">{fmtDate(a.d)}</td><td class="n"><Money v={a.amt} /></td><td>{toArDigits(a.months)} شهور من {ymLabel(a.start)}</td><td class="n"><Money v={ded} /></td><td class="n"><b><Money v={Math.max(0, a.amt - ded)} /></b></td>
          <td>{ded === 0 && <SureButton cls="btn sm bad" onClick={() => run(() => db.deleteAdvance(a.id), 'اتمسحت')}>مسح</SureButton>}</td></tr>); })}</tbody>
    </table></div>}
    <div class="mute" style={{ fontSize: 13 }}>القسط بيتخصم لوحده من المرتب كل شهر لحد ما السلفة تخلص. تقدر تأجل قسط شهر معين من «المرتبات» ← «مكافأة / خصم».</div>
  </>);
}

// ------------------------------------------------------------------ employees
function Employees({ staff }) {
  const { db, lists, users, can, settings, idx } = useAdmin();
  const hs = lists.holders.filter((x) => x.id !== TREASURY && !x.off);
  const [open, setOpen] = useState(null);
  const acc = payAccount(lists, settings);
  const [pa, setPa] = useState(acc);
  const D = idx.dir[pa.dir];
  return (<>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>الاسم</th><th>في المرتبات</th><th>طريقة الحساب</th><th class="n">المرتب / أجر اليوم</th><th class="n">بدلات</th><th>الإجازات السنوية</th><th>أيام الشغل</th><th></th></tr></thead>
      <tbody>{hs.map((x) => { const s = staff[x.id] || {}; return (
        <tr key={x.id} class="click" onClick={() => setOpen(x)}><td><span class="dot" style={{ background: x.color, marginInlineEnd: 6 }} />{x.name}</td><td>{s.on ? <span class="tag green">أيوه</span> : <span class="tag">لأ</span>}</td><td>{s.on ? (s.payBy === 'day' ? <><span class="tag amber">بالأيام</span><br /><small class="mute">{`الإجازة الرسمية ${toArDigits(Math.round((s.holidayShare ?? 0.5) * 100))}٪`}</small></> : <span class="tag">شهري</span>) : ''}</td>
          <td class="n">{s.on ? <Money v={s.salary} /> : ''}{s.on && s.payBy === 'day' ? <small class="mute"> / يوم</small> : s.on ? <small class="mute"> / شهر</small> : ''}</td><td class="n">{s.on ? <Money v={s.allowance} /> : ''}</td><td>{s.on ? toArDigits(s.leaveDays || 0) + ' يوم' : ''}</td><td>{s.on ? (s.workDays || DEFAULT_WORKDAYS).map((d) => DAY_NAMES[d]).join('، ') : ''}</td><td><button class="btn sm">تعديل</button></td></tr>); })}</tbody>
    </table></div>
    <AttendanceDeadline />
    <section class="card form">
      <h3><Icon name="landmark" />المرتبات بتتسجل في الحسابات على</h3>
      <div class="f2">
        <Field label="التوجيه"><Combo value={pa.dir} onChange={(v) => setPa({ ...pa, dir: v })} options={lists.dirs.filter((d) => d.kind === 'expense' && !d.off)} /></Field>
        <Field label="البند"><Combo value={pa.ana} onChange={(v) => setPa({ ...pa, ana: v })} options={D ? anaOptions(lists, D) : lists.anas} render={(a) => <><Tile icon={a.icon} color={a.color} size={24} />{a.name}</>} /></Field>
      </div>
      <button class="btn" onClick={() => run(() => db.saveSettings({ payroll: pa }), 'اتحفظ')}>حفظ</button>
    </section>
    {open && <EmpModal x={open} s={staff[open.id] || {}} onClose={() => setOpen(null)} />}
  </>);
}
function EmpModal({ x, s, onClose }) {
  const { db, users, can } = useAdmin();
  const acct = users.find((u) => u.h === x.id && u.role === 'lawyer' && u.active);
  const [f, setF] = useState({ on: s.on ?? true, salary: String(s.salary ?? ''), allowance: String(s.allowance ?? ''), leaveDays: String(s.leaveDays ?? 21), workDays: s.workDays || DEFAULT_WORKDAYS, start: s.start || '', payBy: s.payBy || 'month', share: String(Math.round((s.holidayShare ?? 0.5) * 100)) });
  const tog = (d) => setF({ ...f, workDays: f.workDays.includes(d) ? f.workDays.filter((y) => y !== d) : [...f.workDays, d] });
  const save = async () => {
    const v = { on: !!f.on, salary: parseAmount(f.salary) || 0, allowance: parseAmount(f.allowance) || 0, leaveDays: parseInt(toEnDigits(f.leaveDays)) || 0, workDays: f.workDays, start: f.start || '', payBy: f.payBy, holidayShare: Math.min(1, Math.max(0, (parseInt(toEnDigits(f.share)) || 0) / 100)), uid: acct?.uid || s.uid || '' };
    const ok = await run(async () => { await db.saveStaff(x.id, v); if (acct && can('users')) await db.saveUser(acct.uid, { leaveDays: v.leaveDays, workDays: v.workDays }); }, 'اتحفظ');
    if (ok) onClose();
  };
  return (
    <Modal title={x.name} onClose={onClose}>
      <div class="form">
        <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={f.on} onChange={(e) => setF({ ...f, on: e.target.checked })} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>في المرتبات والحضور</span></label>
        <div class="f2">
          <Field label="طريقة الحساب"><div class="seg"><button type="button" aria-pressed={f.payBy !== 'day'} onClick={() => setF({ ...f, payBy: 'month' })}>مرتب شهري</button><button type="button" aria-pressed={f.payBy === 'day'} onClick={() => setF({ ...f, payBy: 'day' })}>بالأيام</button></div></Field>
          <Field label={f.payBy === 'day' ? 'أجر اليوم' : 'المرتب الأساسي'} hint={f.payBy === 'day' ? 'بياخد أجر اليوم × أيام شغله (بحضور أو بمصروف) + إجازاته + نصيبه من الإجازات الرسمية' : 'أي يوم من أيام شغله عدّى من غير حضور ولا مصروف ولا إجازة بيتخصم غياب: الأساسي ÷ ٣٠ لكل يوم'}><input class="amt-in" value={f.salary} onInput={(e) => setF({ ...f, salary: e.target.value })} inputmode="decimal" /></Field>
          {f.payBy === 'day' && <Field label="نصيبه من الإجازة الرسمية (٪)" hint="لو الإجازة الرسمية وقعت على يوم من أيام شغله. ١٠٠ = يوم كامل عليك، ٥٠ = نص يوم عليك ونصه عليه"><input value={f.share} onInput={(e) => setF({ ...f, share: e.target.value })} inputmode="numeric" /></Field>}
          <Field label="بدلات ثابتة شهريًا" hint="مثلًا بدل انتقال"><input value={f.allowance} onInput={(e) => setF({ ...f, allowance: e.target.value })} inputmode="decimal" /></Field>
          <Field label="رصيد الإجازات السنوي (يوم)"><input value={f.leaveDays} onInput={(e) => setF({ ...f, leaveDays: e.target.value })} inputmode="numeric" /></Field>
          <Field label="بدأ الشغل من" hint="في أول شهر بياخد من التاريخ ده بس"><DateInput value={f.start} onInput={(e) => setF({ ...f, start: e.target.value })} /></Field>
        </div>
        <Field label="أيام الشغل"><div class="row" style={{ gap: 6 }}>{[6, 0, 1, 2, 3, 4, 5].map((d) => <button type="button" key={d} class={'btn sm fixed' + (f.workDays.includes(d) ? ' pri' : '')} onClick={() => tog(d)}>{DAY_NAMES[d]}</button>)}</div></Field>
        {!acct && <div class="alert amber">مالوش حساب محامي على البرنامج، فمش هيقدر يسجل حضور ولا يشوف قسايمه. تقدر تعمله حساب من الإعدادات ← المستخدمين.</div>}
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>حفظ</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

// ------------------------------------------------------------------ official holidays
const FIXED_HOLIDAYS = [['01-07', 'عيد الميلاد المجيد'], ['01-25', 'عيد الشرطة وثورة ٢٥ يناير'], ['04-25', 'عيد تحرير سيناء'], ['05-01', 'عيد العمال'], ['06-30', 'ثورة ٣٠ يونيو'], ['07-23', 'ثورة ٢٣ يوليو'], ['10-06', 'عيد القوات المسلحة']];
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
function Holidays() {
  const { db, settings, can } = useAdmin();
  const canEdit = can('settings');
  const [list, setList] = useState(() => [...(settings.holidays || [])].sort((a, b) => (a.d < b.d ? -1 : 1)));
  const [year, setYear] = useState(today().slice(0, 4));
  const [f, setF] = useState({ from: '', to: '', name: '' });
  const years = [+today().slice(0, 4) - 1, +today().slice(0, 4), +today().slice(0, 4) + 1].map(String);
  const put = (items) => setList((l) => { const m = new Map(l.map((x) => [x.d, x])); for (const it of items) m.set(it.d, it); return [...m.values()].sort((a, b) => (a.d < b.d ? -1 : 1)); });
  const add = () => {
    if (!f.from) return toast('اختار تاريخ الإجازة'); if (!f.name.trim()) return toast('اكتب اسم الإجازة');
    const to = f.to && f.to >= f.from ? f.to : f.from, items = [];
    for (let d = f.from, i = 0; d <= to && i < 31; d = addDays(d, 1), i++) items.push({ d, name: f.name.trim() });
    put(items); setF({ from: '', to: '', name: '' });
  };
  const fixed = () => put(FIXED_HOLIDAYS.map(([md, name]) => ({ d: `${year}-${md}`, name })));
  const shown = list.filter((x) => x.d.startsWith(year));
  return (<>
    {canEdit && <section class="card form">
      <h3><Icon name="flag" />إجازة رسمية جديدة</h3>
      <div class="f2">
        <Field label="من"><DateInput value={f.from} onInput={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <Field label="إلى" hint="لو إجازة أيام متتالية زي العيد. سيبه فاضي لو يوم واحد"><DateInput value={f.to} onInput={(e) => setF({ ...f, to: e.target.value })} /></Field>
        <Field label="الاسم"><input value={f.name} onInput={(e) => setF({ ...f, name: e.target.value })} placeholder="مثلًا: عيد الفطر" /></Field>
      </div>
      <div class="row" style={{ gap: 8 }}><button class="btn" onClick={add}>+ ضيف الإجازة</button><button class="btn" onClick={fixed}>{`ضيف الإجازات الثابتة لسنة ${toArDigits(year)}`}</button></div>
    </section>}
    <div class="seg">{years.map((y) => <button key={y} aria-pressed={year === y} onClick={() => setYear(y)}>{toArDigits(y)}</button>)}</div>
    {shown.length === 0 ? <Empty>{`مفيش إجازات رسمية متسجلة لسنة ${toArDigits(year)}`}</Empty> : (
      <div class="card list">{shown.map((x) => <div key={x.d} class="row" style={{ justifyContent: 'space-between' }}><span><Icon name="flag" /> <b>{x.name}</b> <small class="mute">{DAY_NAMES[weekday(x.d)]} {fmtDate(x.d)}</small></span>{canEdit && <button class="btn sm bad" onClick={() => setList((l) => l.filter((y) => y.d !== x.d))}>مسح</button>}</div>)}</div>
    )}
    {canEdit ? <button class="btn pri" onClick={() => run(() => db.saveSettings({ holidays: list }), 'اتحفظت الإجازات الرسمية')}>حفظ الإجازات الرسمية</button> : <div class="mute">تعديل الإجازات الرسمية من صلاحية «الإعدادات».</div>}
    <div class="mute" style={{ fontSize: 13 }}>الإجازة الرسمية اللي بتقع على يوم شغل الموظف: مابتتخصمش، ومابتتحسبش من رصيد إجازاته. اللي مرتبه بالأيام بياخد عنها النسبة اللي حددتها في بيانات الموظف. الأعياد اللي بتتغير كل سنة (الفطر والأضحى وشم النسيم والمولد) ضيفها بنفسك أول ما تتعلن، وبعد ما تدوس «حفظ» بتظهر عند المحامين.</div>
  </>);
}

// ------------------------------------------------------------------ known places
function Places() {
  const { db, settings } = useAdmin();
  const [list, setList] = useState(() => settings.places || []);
  const [f, setF] = useState({ name: '', link: '', r: '300' });
  const [busy, setBusy] = useState(false);
  const here = async () => { setBusy(true); const p = await currentPosition(); setBusy(false); if (p.error) return toast(p.error === 'pc' ? 'الكمبيوتر مايعرفش موقعه. افتح المكان على خرايط جوجل وانسخ الرابط والصقه هنا، أو سجّله من الموبايل.' : 'مش قادر أحدد الموقع، اتأكد إن الـGPS مفتوح'); setF({ ...f, link: `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}` }); };
  const add = () => { const p = parseLatLng(f.link); if (!f.name.trim()) return toast('اكتب اسم المكان'); if (!p) return toast('الصق رابط خرايط جوجل أو الإحداثيات (مثلًا 30.0913, 31.3226)'); setList([...list, { id: newId(), name: f.name.trim(), ...p, r: parseInt(toEnDigits(f.r)) || 300 }]); setF({ name: '', link: '', r: '300' }); };
  return (<>
    <section class="card form">
      <h3><Icon name="map-pin" />مكان جديد</h3>
      <div class="f2">
        <Field label="الاسم"><input value={f.name} onInput={(e) => setF({ ...f, name: e.target.value })} placeholder="مثلًا: المكتب، محكمة مصر الجديدة" /></Field>
        <Field label="الموقع" hint="الصق رابط المكان من خرايط جوجل، أو الإحداثيات، أو دوس «موقعي الحالي» وانت واقف هناك بالموبايل"><div class="row" style={{ gap: 6, flexWrap: 'nowrap' }}><input value={f.link} onInput={(e) => setF({ ...f, link: e.target.value })} /><button class="btn fixed" disabled={busy} onClick={here}>{busy ? '…' : 'موقعي الحالي'}</button></div></Field>
        <Field label="نص القطر (متر)"><input value={f.r} onInput={(e) => setF({ ...f, r: e.target.value })} inputmode="numeric" /></Field>
      </div>
      <button class="btn" onClick={add}>+ ضيف</button>
    </section>
    {list.length > 0 && <div class="card list">{list.map((p) => <div key={p.id} class="row" style={{ justifyContent: 'space-between' }}><span><Icon name="map-pin" /> <b>{p.name}</b> <small class="mute">({toArDigits(p.r)} متر)</small></span><span class="row" style={{ gap: 6 }}><button class="btn sm" onClick={() => openExternal(mapsLink(p.lat, p.lng))}>الخريطة</button><button class="btn sm bad" onClick={() => setList(list.filter((y) => y.id !== p.id))}>مسح</button></span></div>)}</div>}
    <button class="btn pri" onClick={() => run(() => db.saveSettings({ places: list }), 'اتحفظت الأماكن')}>حفظ الأماكن</button>
    <div class="mute" style={{ fontSize: 13 }}>لما المحامي يسجل حضور، لو كان جوه دايرة أي مكان هنا، اسم المكان بيظهر جنب حضوره. لو برّا، اليوم بيتعلّم بخط أحمر متقطع وتقدر تفتح موقعه على الخريطة.</div>
  </>);
}

function AttendanceDeadline() {
  const { db, settings } = useAdmin();
  const [by, setBy] = useState(settings.attendance?.by || '10:00');
  return (
    <section class="card form">
      <h3><Icon name="alarm-clock" />آخر ميعاد لتسجيل الحضور</h3>
      <div class="row" style={{ gap: 8, justifyContent: 'flex-start' }}><input type="time" value={by} onInput={(e) => setBy(e.target.value)} style={{ width: 140 }} /><button class="btn" onClick={() => run(() => db.saveSettings({ attendance: { ...(settings.attendance || {}), by } }), 'اتحفظ')}>حفظ</button></div>
      <small class="mute">قبل الميعاد ده المحامي بيشوف «ابدأ يومك» باللون الأصفر، وبعده بيتحول لتحذير أحمر ويجيله إشعار على الموبايل أو الكمبيوتر لو لسه ماسجلش.</small>
    </section>
  );
}
