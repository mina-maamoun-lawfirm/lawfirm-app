import { h } from 'preact';
import { FontSizePick } from '../FontSize.jsx';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Tile, Money, Field, Modal, run, toast, DateInput, useLocal, OrderSelect, orderBy } from '../kit.jsx';
import { fmtDate, today, toArDigits, money, timeAgo, ymLabel, thisMonth } from '../format.js';
import { newId } from '../../data/db.js';
import { addMonths } from '../../core/recurring.js';
import { attendanceMonth, expenseInfoOf, DEFAULT_WORKDAYS } from '../../core/payroll.js';
import { getMode, setMode } from '../theme.js';
import { LangSeg } from '../i18n.jsx';
import { caseTitle, sessionsOf, WORK_DONE } from '../../core/cases.js';
import { REPEATS, completion, taskLevel, sortTasks, selfTask } from '../../core/tasks.js';
import { TaskFields, checkTaskClient, taskClient, OFFICE_TASK } from '../TaskFields.jsx';

// ---------------------------------------------------------------- tasks
/** A task's tags: urgent, repeat, and the case it is about (a tap opens its file). */
export function TaskTags({ x, cIdx, onOpenCase, sessions = [] }) {
  const { idx } = useApp();
  const c = x.caseId && cIdx?.[x.caseId];
  const cc = taskClient(x, cIdx);
  const client = cc === OFFICE_TASK ? 'المكتب' : idx.ent[cc]?.name || '';
  // the case's next session and last decision (a work: next follow-up and what was done last)
  const t = today();
  const ss = c ? sessionsOf(sessions, c.id) : [];
  const next = ss.filter((s) => s.status !== 'done' && s.d >= t).sort((a, b) => (a.d < b.d ? -1 : 1))[0];
  const lastS = ss.filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1))[0] || (c?.sx?.last?.d ? c.sx.last : null);
  return (<>
    <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
      {client && <span class="tag" style={{ fontWeight: 700 }}><Icon name={cc === OFFICE_TASK ? 'building-2' : 'user-round'} size={13} /> {client}{c && !c.work && c.opponent ? ` ضد ${c.opponent}` : ''}</span>}
      {x.urgent && x.status !== 'done' && <span class="tag red">عاجل</span>}
      {REPEATS[x.repeat] && <span class="tag"><Icon name="repeat" size={13} /> {REPEATS[x.repeat]}</span>}
      {c && <button class="tag" style={{ border: 0, cursor: 'pointer' }} onClick={() => onOpenCase?.(c.id)}><Icon name={c.work ? 'landmark' : 'scale'} size={13} /> {c.work ? `عمل إداري: ${caseTitle(c)}` : caseTitle(c)}</button>}
    </span>
    {c && (next || lastS) && <small class="mute" style={{ display: 'block', marginTop: 2 }}>
      {next && <>{c.work ? 'المتابعة الجاية' : 'الجلسة الجاية'}: <b class="num">{fmtDate(next.d)}</b></>}
      {next && lastS && ' · '}
      {lastS && <>{c.work ? 'آخر ما تم' : 'آخر قرار'}: {lastS.decision === WORK_DONE ? 'انتهى العمل' : lastS.decision} <span class="num">({fmtDate(lastS.d)})</span></>}
    </small>}
  </>);
}

/** Complete (or reopen) a task: a repeating one moves to its next date. */
export const finishTask = (db, x, note = '') => (x.status === 'done'
  ? db.setTaskDone(x.id, false)
  : REPEATS[x.repeat] ? db.patchTask(x.id, completion(x, { today: today(), note })) : db.setTaskDone(x.id, true, note));

export function TaskForm({ x, cases, onClose, preset }) {
  const { db, me, user, idx, lists } = useApp();
  const clients = useMemo(() => lists.entities.filter((e) => e.type !== 'office' && !e.off), [lists]);
  const [f, setF] = useState(() => ({ title: x?.title || '', note: x?.note || '', due: x?.due || '', caseId: x?.caseId || preset?.caseId || '', cc: x?.cc || cases.find((c) => c.id === (x?.caseId || preset?.caseId))?.cc || '', urgent: !!x?.urgent, repeat: x?.repeat || '' }));
  const save = async () => {
    if (!f.title.trim()) return toast('اكتب المهمة');
    if (checkTaskClient(f)) return toast(checkTaskClient(f));
    if (f.repeat && !f.due) return toast('المهمة المتكررة محتاجة ميعاد أول مرة');
    const base = x ? { ...x } : selfTask({ me, uid: user.uid, title: f.title });
    const doc = { ...base, title: f.title.trim(), note: f.note.trim(), due: f.due, caseId: f.cc === OFFICE_TASK ? '' : f.caseId || '', cc: f.cc, urgent: !!f.urgent, repeat: REPEATS[f.repeat] ? f.repeat : '' };
    for (const k of ['caseId', 'repeat']) if (!doc[k]) delete doc[k];
    if (!doc.urgent) delete doc.urgent;
    if (!(await run(() => db.saveTask(doc), x ? 'اتحفظت' : 'اتضافت'))) return;
    onClose();
  };
  return (
    <Modal title={x ? 'تعديل المهمة' : 'مهمة لنفسي'} onClose={onClose}>
      <div class="form">
        <Field label="المهمة"><input value={f.title} onInput={(e) => setF({ ...f, title: e.target.value })} placeholder="مثلًا: أراجع ملف الصورة التنفيذية" autofocus /></Field>
        <Field label="تفاصيل (اختياري)"><textarea value={f.note} onInput={(e) => setF({ ...f, note: e.target.value })} rows={2} /></Field>
        <Field label="لحد إمتى (اختياري)"><DateInput value={f.due} onInput={(e) => setF({ ...f, due: e.target.value })} style={{ maxWidth: 220 }} /></Field>
        <TaskFields f={f} setF={setF} cases={cases} idx={idx} clients={clients} />
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>{x ? 'حفظ' : 'أضف'}</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

export function TasksCard({ tasks, all, cases = [], sessions = [], onOpenCase }) {
  const { db } = useApp();
  const [form, setForm] = useState(null);
  const t = today();
  const cIdx = useMemo(() => Object.fromEntries(cases.map((c) => [c.id, c])), [cases]);
  const [ord, setOrd] = useLocal('sort.tasks', 'desc');
  const list0 = useMemo(() => sortTasks(tasks, t), [tasks, t]);
  const list = all ? orderBy(list0, ord, (x) => +x.ts || 0, list0) : list0; // the home card keeps «what needs you first»
  const open = list.filter((x) => x.status !== 'done');
  const done = list.filter((x) => x.status === 'done').slice(0, all ? 20 : 0);
  const [note, setNote] = useState({});
  if (!open.length && !all) return null;
  const Row = ({ x }) => {
    const lv = taskLevel(x, t), late = lv === 'late', soon = lv === 'today';
    return (
      <div class="act" style={{ alignItems: 'flex-start' }}>
        <button aria-label={x.status === 'done' ? 'رجّعها مش متعملة' : 'خلصتها'} onClick={() => run(() => finishTask(db, x, note[x.id] || ''), x.status === 'done' ? 'رجعت مفتوحة' : REPEATS[x.repeat] ? 'تمت، وعلى ميعادها الجاي' : 'برافو، تم')}
          style={{ width: 28, height: 28, borderRadius: 8, border: `2px solid ${x.status === 'done' ? '#1d9e75' : late ? '#e24b4a' : 'var(--line)'}`, background: x.status === 'done' ? '#1d9e75' : 'transparent', color: '#fff', cursor: 'pointer', flex: 'none', display: 'grid', placeItems: 'center' }}>{x.status === 'done' && <Icon name="check" size={16} />}</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block', textDecoration: x.status === 'done' ? 'line-through' : 'none', opacity: x.status === 'done' ? .6 : 1 }}>{x.title}</b>
          {x.note && <div class="mute" style={{ fontSize: 13 }}>{x.note}</div>}
          <TaskTags x={x} cIdx={cIdx} sessions={sessions} onOpenCase={onOpenCase} />
          {x.self && <small class="mute" style={{ display: 'block' }}>مهمة شخصية {all && x.status !== 'done' && <button class="lnk" style={{ fontSize: 12 }} onClick={() => setForm(x)}>تعديل</button>} {all && <button class="lnk" style={{ fontSize: 12 }} onClick={() => run(() => db.deleteTask(x.id), 'اتمسحت')}>مسح</button>}</small>}
          <small class={late ? 'bad' : soon ? '' : 'mute'} style={{ display: 'block', color: soon ? '#b45309' : undefined }}>{x.status === 'done' ? `تم ${timeAgo(x.doneAt)}` : x.due ? (late ? `متأخرة — كانت ${fmtDate(x.due)}` : soon ? 'النهارده' : `لحد ${fmtDate(x.due)}`) : ''}</small>
          {all && x.status !== 'done' && <input value={note[x.id] || ''} onInput={(e) => setNote({ ...note, [x.id]: e.target.value })} placeholder="ملاحظة وانت بتقفلها (اختياري)" style={{ marginTop: 6, minHeight: 36 }} />}
        </div>
      </div>
    );
  };
  return (<>
    <div class="card">
      <div class="row" style={{ justifyContent: 'space-between' }}><b><Icon name="list-checks" /> مهامي {open.length ? `(${toArDigits(open.length)})` : ''}</b>{all && <OrderSelect value={ord} onChange={setOrd} />}{all && <button class="btn sm pri" onClick={() => setForm({})}><Icon name="plus" size={16} />مهمة لنفسي</button>}</div>
      {!open.length && <div class="mute" style={{ padding: 8 }}>مفيش مهام مفتوحة.</div>}
      {open.map((x) => <Row key={x.id} x={x} />)}
      {done.length > 0 && <><div class="mute" style={{ marginTop: 8, fontSize: 13 }}>اللي خلصت</div>{done.map((x) => <Row key={x.id} x={x} />)}</>}
    </div>
    {form && <TaskForm x={form.id ? form : null} cases={cases} onClose={() => setForm(null)} />}
  </>);
}

// ---------------------------------------------------------------- rejected requests on top
export function RejectedCard({ reqs, onEdit }) {
  const { idx } = useApp();
  const rej = reqs.filter((r) => r.status === 'rejected' && r.type === 'exp').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 3);
  if (!rej.length) return null;
  return (
    <div class="card" style={{ border: '2px solid #e24b4a', background: '#fcebeb', color: '#791f1f' }}>
      <b><Icon name="circle-x" /> {rej.length === 1 ? 'طلب تم رفضه — محتاج تعديل' : `${toArDigits(rej.length)} طلبات تم رفضها — محتاجة تعديل`}</b>
      {rej.map((r) => (
        <div key={r.id} class="act" style={{ borderColor: '#f09595' }}>
          <div style={{ minWidth: 0 }}><div>{idx.ana[r.ana]?.name} · {idx.ent[r.cc]?.name} · <b>{money(r.amt)}</b></div><small>السبب: {r.reason}</small></div>
          <button class="btn sm fixed" style={{ background: '#a32d2d', color: '#fff', border: 0 }} onClick={() => onEdit(r)}>عدّل وابعت تاني</button>
        </div>))}
    </div>
  );
}

// ---------------------------------------------------------------- low custody
export function LowBalanceCard({ bal, loading, go, pendCust }) {
  const { settings } = useApp();
  const low = +settings?.alerts?.low || 500;
  useEffect(() => {
    if (loading || bal >= low || pendCust) return;
    const k = 'lf.lowNotified.' + today(); if (localStorage.getItem(k)) return;
    import('../Inbox.jsx').then(({ push }) => push('req', [{ id: 'low_' + today(), t: 'رصيد عهدتك قرّب يخلص', b: `رصيدك ${toArDigits(money(bal))} جنيه — تقدر تطلب عهدة من البرنامج`, go: { t: 'cust' } }]));
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, [loading, bal < low]);
  if (loading || bal >= low) return null;
  return (
    <div class="ci ci-due" style={{ display: 'flex' }}>
      <Icon name="wallet" />
      <div style={{ flex: 1 }}><b>{bal < 0 ? 'إنت صارف من جيبك' : 'رصيد عهدتك قرّب يخلص'}</b><small>{pendCust ? 'طلب العهدة بتاعك مستني الصرف' : `رصيدك ${money(bal)} — اطلب عهدة قبل ما تحتاجها`}</small></div>
      {!pendCust && <button class="btn ci-btn fixed" onClick={() => go('cust')}>اطلب عهدة</button>}
    </div>
  );
}

// ---------------------------------------------------------------- last month summary (first 7 days of the month)
export function MonthSummary({ rows, reqs, checks, fixes, leaves }) {
  const { me, settings } = useApp();
  const t = today();
  const ym = addMonths(thisMonth(), -1);
  const key = 'lf.sumSeen.' + ym;
  const [hide, setHide] = useState(() => !!localStorage.getItem(key));
  const s = useMemo(() => {
    const r = (rows || []).filter((x) => x.d.startsWith(ym) && +x.o > 0);
    const spent = r.reduce((a, x) => a + (+x.o || 0), 0), clients = new Set(r.map((x) => x.cc)).size;
    const q = reqs.filter((x) => x.type === 'exp' && (x.d || '').startsWith(ym));
    const ok = q.filter((x) => x.status === 'approved').length, rej = q.filter((x) => x.status === 'rejected').length;
    const fx = Object.assign({}, ...fixes.map((f) => (f.id || '').endsWith(ym) ? f.days || {} : {}));
    const a = attendanceMonth({ ym, checks, fixes: fx, leaves: leaves.filter((l) => l.status === 'approved'), today: t, workDays: me.workDays || DEFAULT_WORKDAYS, expenseDays: expenseInfoOf(reqs, me.h, rows), holidays: (settings?.holidays || []).map((x) => x.d) });
    return { spent, clients, n: r.length, ok, rej, rate: ok + rej ? Math.round((ok / (ok + rej)) * 100) : null, present: a.present };
  }, [rows, reqs, checks, fixes, leaves]);
  if (hide || +t.slice(8, 10) > 7 || (!s.n && !s.present)) return null;
  return (
    <div class="card" style={{ background: 'var(--p)', color: 'var(--p-ink)', border: 0 }}>
      <div class="row" style={{ justifyContent: 'space-between' }}><b><Icon name="sparkles" /> شهر {ymLabel(ym)} بتاعك</b><button class="lnk" style={{ color: 'inherit' }} onClick={() => { localStorage.setItem(key, '1'); setHide(true); }}>تمام</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10, marginTop: 10 }}>
        <div><small style={{ opacity: .8 }}>صرفت</small><div style={{ font: "700 20px 'Readex Pro'" }}>{money(s.spent)}</div><small style={{ opacity: .8 }}>على {toArDigits(s.clients)} موكل</small></div>
        <div><small style={{ opacity: .8 }}>حضرت</small><div style={{ font: "700 20px 'Readex Pro'" }}>{toArDigits(s.present)} يوم</div></div>
        <div><small style={{ opacity: .8 }}>مصاريف تم اعتمادها</small><div style={{ font: "700 20px 'Readex Pro'" }}>{toArDigits(s.ok)}</div></div>
        {s.rate != null && <div><small style={{ opacity: .8 }}>نسبة الاعتماد</small><div style={{ font: "700 20px 'Readex Pro'" }}>{toArDigits(s.rate)}٪</div></div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- custody settlement
export function SettleCard({ rows, reqs }) {
  const { db, me, user, idx } = useApp();
  const last = reqs.filter((r) => r.type === 'settle' && r.status === 'approved').sort((a, b) => (a.d < b.d ? 1 : -1))[0];
  const pend = reqs.find((r) => r.type === 'settle' && r.status === 'pending');
  // first settlement ever: count from the start of this year (older history was settled on paper)
  const from = last?.d || `${+today().slice(0, 4) - 1}-12-31`;
  const t = today();
  const list = (rows || []).filter((x) => +x.o > 0 && x.d > from && x.d <= t);
  const tot = list.reduce((a, x) => a + (+x.o || 0), 0);
  const byAna = {}; for (const x of list) byAna[x.ana] = (byAna[x.ana] || 0) + (+x.o || 0);
  const send = () => run(() => db.saveRequest(newId(), { uid: user.uid, h: me.h, type: 'settle', d: t, from, amt: Math.round(tot * 100) / 100, st: `${list.length} مصروف${last ? ` من بعد تسوية ${fmtDate(last.d)}` : ''}`, status: 'pending' }), 'تم إرسال طلب التسوية');
  return (
    <div class="card form">
      <h3><Icon name="clipboard-check" />تسوية العهدة</h3>
      <div class="mute" style={{ fontSize: 13 }}>{last ? `آخر تسوية تم اعتمادها: ${fmtDate(last.d)}` : 'لسه مفيش تسوية قبل كده'}</div>
      <div class="row" style={{ justifyContent: 'space-between' }}><span>صرفت من {last ? 'بعدها' : 'أول السنة'}: {toArDigits(list.length)} مصروف</span><b><Money v={tot} /></b></div>
      <div class="row" style={{ gap: 6 }}>{Object.entries(byAna).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([a, v]) => <span key={a} class="tag fixed"><Tile icon={idx.ana[a]?.icon} color={idx.ana[a]?.color} size={18} /> {idx.ana[a]?.name} {money(v)}</span>)}</div>
      {pend ? <div class="tag amber" style={{ justifySelf: 'start' }}>طلب التسوية مستني المراجعة ({timeAgo(pend.ts)})</div>
        : <button class="btn pri" disabled={!list.length} onClick={send}>ابعت طلب تسوية</button>}
    </div>
  );
}

// ---------------------------------------------------------------- display preferences
export function DisplayPrefs() {
  const [mode, setM] = useState(getMode());
  return (
    <div class="card form">
      <h3><Icon name="sun-moon" />الشكل</h3>
      <Field label="الألوان"><div class="seg">{[['auto', 'زي الموبايل'], ['light', 'فاتح'], ['dark', 'ليلي']].map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => { setMode(k); setM(k); }}>{l}</button>)}</div></Field>
      <Field label="اللغة"><LangSeg /></Field>
      <Field label="حجم الخط"><FontSizePick /></Field>
    </div>
  );
}
