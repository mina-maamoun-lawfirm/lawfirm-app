import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Tile, Money, Field, run, toast, DateInput } from '../kit.jsx';
import { fmtDate, today, toArDigits, money, timeAgo, ymLabel, thisMonth } from '../format.js';
import { newId } from '../../data/db.js';
import { addMonths } from '../../core/recurring.js';
import { attendanceMonth, expenseInfoOf, DEFAULT_WORKDAYS } from '../../core/payroll.js';
import { getMode, setMode, getZoom, setZoom } from '../theme.js';
import { LangSeg } from '../i18n.jsx';

// ---------------------------------------------------------------- tasks
export function TasksCard({ tasks, all }) {
  const { db, me, user } = useApp();
  const [nt, setNt] = useState({ title: '', due: '' });
  const addSelf = () => { if (!nt.title.trim()) return toast('اكتب المهمة'); run(() => db.saveTask({ h: me.h, name: me.name, self: true, title: nt.title.trim(), note: '', due: nt.due, by: user.uid, ts: Date.now(), status: 'open', doneAt: 0, doneNote: '' }), 'اتضافت').then((ok) => ok && setNt({ title: '', due: '' })); };
  const t = today();
  const open = tasks.filter((x) => x.status !== 'done').sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1);
  const done = tasks.filter((x) => x.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, all ? 20 : 0);
  const [note, setNote] = useState({});
  if (!open.length && !all) return null;
  const Row = ({ x }) => {
    const late = x.status !== 'done' && x.due && x.due < t, soon = x.status !== 'done' && x.due === t;
    return (
      <div class="act" style={{ alignItems: 'flex-start' }}>
        <button aria-label={x.status === 'done' ? 'رجّعها مش متعملة' : 'خلصتها'} onClick={() => run(() => db.setTaskDone(x.id, x.status !== 'done', note[x.id] || ''), x.status !== 'done' ? 'برافو، تم' : 'رجعت مفتوحة')}
          style={{ width: 28, height: 28, borderRadius: 8, border: `2px solid ${x.status === 'done' ? '#1d9e75' : late ? '#e24b4a' : 'var(--line)'}`, background: x.status === 'done' ? '#1d9e75' : 'transparent', color: '#fff', cursor: 'pointer', flex: 'none', display: 'grid', placeItems: 'center' }}>{x.status === 'done' && <Icon name="check" size={16} />}</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block', textDecoration: x.status === 'done' ? 'line-through' : 'none', opacity: x.status === 'done' ? .6 : 1 }}>{x.title}</b>
          {x.note && <div class="mute" style={{ fontSize: 13 }}>{x.note}</div>}
          {x.self && <small class="mute">مهمة شخصية {all && <button class="lnk" style={{ fontSize: 12 }} onClick={() => run(() => db.deleteTask(x.id), 'اتمسحت')}>مسح</button>}</small>}
          <small class={late ? 'bad' : soon ? '' : 'mute'} style={{ display: 'block', color: soon ? '#b45309' : undefined }}>{x.status === 'done' ? `تم ${timeAgo(x.doneAt)}` : x.due ? (late ? `متأخرة — كانت ${fmtDate(x.due)}` : soon ? 'النهارده' : `لحد ${fmtDate(x.due)}`) : ''}</small>
          {all && x.status !== 'done' && <input value={note[x.id] || ''} onInput={(e) => setNote({ ...note, [x.id]: e.target.value })} placeholder="ملاحظة وانت بتقفلها (اختياري)" style={{ marginTop: 6, minHeight: 36 }} />}
        </div>
      </div>
    );
  };
  return (
    <div class="card">
      <div class="row" style={{ justifyContent: 'space-between' }}><b><Icon name="list-checks" /> مهامي {open.length ? `(${toArDigits(open.length)})` : ''}</b></div>
      {all && <div class="row" style={{ gap: 6, flexWrap: 'nowrap', margin: '8px 0' }}><input value={nt.title} onInput={(e) => setNt({ ...nt, title: e.target.value })} placeholder="مهمة لنفسي…" onKeyDown={(e) => e.key === 'Enter' && addSelf()} /><DateInput value={nt.due} onInput={(e) => setNt({ ...nt, due: e.target.value })} style={{ width: 150, flex: 'none' }} /><button class="btn fixed" onClick={addSelf}>+</button></div>}
      {!open.length && <div class="mute" style={{ padding: 8 }}>مفيش مهام مفتوحة.</div>}
      {open.map((x) => <Row key={x.id} x={x} />)}
      {done.length > 0 && <><div class="mute" style={{ marginTop: 8, fontSize: 13 }}>اللي خلصت</div>{done.map((x) => <Row key={x.id} x={x} />)}</>}
    </div>
  );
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
    import('../platform.js').then(({ notify }) => notify('رصيد عهدتك قرّب يخلص', `رصيدك ${Math.round(bal)} جنيه — تقدر تطلب عهدة من البرنامج`));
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
  const [mode, setM] = useState(getMode()), [zoom, setZ] = useState(getZoom());
  return (
    <div class="card form">
      <h3><Icon name="sun-moon" />الشكل</h3>
      <Field label="الألوان"><div class="seg">{[['auto', 'زي الموبايل'], ['light', 'فاتح'], ['dark', 'ليلي']].map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => { setMode(k); setM(k); }}>{l}</button>)}</div></Field>
      <Field label="اللغة"><LangSeg /></Field>
      <Field label="حجم الخط"><div class="seg">{[[1, 'عادي'], [1.12, 'كبير'], [1.25, 'أكبر']].map(([k, l]) => <button key={k} aria-pressed={zoom === k} onClick={() => { setZoom(k); setZ(k); }}>{l}</button>)}</div></Field>
    </div>
  );
}
