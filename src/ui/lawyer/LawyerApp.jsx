import { h } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useApp, Money, Icon, Tile, Combo, Field, Modal, run, toast, Empty, SureButton, useLocal } from '../kit.jsx';
import { fmtDate, parseAmount, today, timeAgo, toArDigits, money, ymLabel } from '../format.js';
import { lawyerAnaOptions, lawyerDirFor } from '../../core/lists.js';
import { statement } from '../../core/calc.js';
import { frequentCombos, findDuplicates } from '../../core/habits.js';
import { Shortcuts, DupBox, usePins } from '../Shortcuts.jsx';
import { newId } from '../../data/db.js';
import { notify, checkAndroidUpdate, openExternal, appVersion } from '../platform.js';
import { APP_NAME } from '../Login.jsx';
import { UpdateBox } from '../UpdateBox.jsx';
import { CheckInCard, MyAttendance } from './Attendance.jsx';

export function LawyerApp() {
  const app = useApp();
  const { db, me, user, lists, idx, auth } = app;
  const [rows, setRows] = useState(null);
  const [reqs, setReqs] = useState([]);
  const [checks, setChecks] = useState([]), [fixes, setFixes] = useState([]), [leaves, setLeaves] = useState([]), [slips, setSlips] = useState([]);
  const [tab, setTab] = useLocal('lawTab', 'new');
  const [edit, setEdit] = useState(null);
  const [upd, setUpd] = useState(null);
  const prev = useRef(null);
  useEffect(() => {
    const offs = [db.watchStatement(me.h, setRows, () => setRows([])), db.watchRequests(setReqs, () => {}, { uid: user.uid }),
      db.watchChecks(setChecks, () => {}, { uid: user.uid }), db.watchFixes(setFixes, () => {}, { uid: user.uid }),
      db.watchLeaves(setLeaves, () => {}, { uid: user.uid }), db.watchPayslips(setSlips, () => {}, { uid: user.uid })];
    return () => offs.forEach((f) => f());
  }, [me.h, user.uid]);
  useEffect(() => { checkAndroidUpdate(app.settings?.updateRepo || 'mina-maamoun-lawfirm/lawfirm-updates').then(setUpd); }, []);
  // notify on status changes
  useEffect(() => {
    const st = Object.fromEntries(reqs.map((r) => [r.id, r.status]));
    if (prev.current) for (const r of reqs) {
      const was = prev.current[r.id];
      if (was === 'pending' && r.status !== 'pending') {
        const what = r.type === 'cust' ? 'طلب العهدة' : `مصروف ${money(r.amt)}`;
        notify(r.status === 'rejected' ? 'اترفض طلب' : r.status === 'paid' ? 'اتصرفتلك عهدة' : 'اتعتمد مصروف', r.status === 'rejected' ? `${what}: ${r.reason}` : what);
      }
    }
    prev.current = st;
  }, [reqs]);
  const prevL = useRef(null);
  useEffect(() => {
    if (prevL.current) for (const l of leaves) if (prevL.current[l.id] === 'pending' && l.status !== 'pending') notify(l.status === 'approved' ? 'اتوافق على إجازتك' : 'اترفضت الإجازة', `${l.from}${l.to !== l.from ? ' → ' + l.to : ''}${l.why ? ': ' + l.why : ''}`);
    prevL.current = Object.fromEntries(leaves.map((l) => [l.id, l.status]));
  }, [leaves]);

  const bal = useMemo(() => (rows ? rows.reduce((a, r) => a + (+r.i || 0) - (+r.o || 0), 0) : 0), [rows]);
  const pending = reqs.filter((r) => r.status === 'pending');
  const pendOut = pending.filter((r) => r.type === 'exp').reduce((a, r) => a + (+r.amt || 0), 0);
  const rejected = reqs.filter((r) => r.status === 'rejected');
  const logo = app.login?.brand?.logo;
  const TABS = [['new', 'مصروف جديد', 'circle-plus'], ['reqs', 'طلباتي', 'inbox', rejected.length], ['stmt', 'كشف حسابي', 'file-text'], ['more', 'المزيد', 'menu']];
  return (
    <div class="mob">
      <header>
        <div class="row" style={{ justifyContent: 'space-between' }}>
          <span class="fixed row" style={{ gap: 8 }}>{logo && <img src={logo} style={{ width: 32, height: 32, objectFit: 'contain' }} />}<b style={{ fontSize: 13, letterSpacing: .4 }}>{APP_NAME}</b></span>
          <span class="fixed" style={{ fontSize: 14 }}>{me.name}</span>
        </div>
        <div style={{ marginTop: 14, opacity: .85, fontSize: 14 }}>رصيد عهدتك</div>
        <div class="bal num">{rows ? money(bal) : '…'}</div>
        {pendOut > 0 && <div style={{ fontSize: 13, opacity: .9 }}>وبعد اعتماد اللي قيد المراجعة ({money(pendOut)}): {money(bal - pendOut)}</div>}
      </header>
      {upd && <div class="alert amber" style={{ margin: '12px 14px 0' }}><Icon name="download" />فيه نسخة جديدة ({upd.version}). <button class="lnk" onClick={() => openExternal(upd.url)}>نزّلها</button></div>}
      <div class="body">
        {tab === 'new' && <><CheckInCard checks={checks} /><NewExpense reqs={reqs} rows={rows} /></>}
        {tab === 'reqs' && <MyRequests reqs={reqs} onEdit={setEdit} />}
        {tab === 'stmt' && <MyStatement rows={rows} />}
        {tab === 'more' && <><MyAttendance checks={checks} fixes={fixes} leaves={leaves} slips={slips} /><More bal={bal} /></>}
      </div>
      <nav class="tabbar"><div>{TABS.map(([k, l, ic, b]) => <button key={k} aria-current={tab === k} onClick={() => setTab(k)}><Icon name={ic} />{l}{b ? <span class="badge">{toArDigits(b)}</span> : null}</button>)}</div></nav>
      {edit && <Modal title="تعديل الطلب" onClose={() => setEdit(null)}><NewExpense req={edit} reqs={reqs} rows={rows} onDone={() => setEdit(null)} /></Modal>}
    </div>
  );
}

function NewExpense({ req, onDone, reqs = [], rows = [] }) {
  const { db, me, user, lists, idx } = useApp();
  const [pins, togglePin] = usePins('lf.pins.' + user.uid);
  const [dup, setDup] = useState(null);
  const [cc, setCc] = useState(req?.cc || localStorage.getItem('lf.lastCc') || '');
  const [ana, setAna] = useState(req?.ana || '');
  const [st, setSt] = useState(req?.st || '');
  const [amt, setAmt] = useState(req ? String(req.amt) : '');
  const [d, setD] = useState(req?.d || today());
  const [busy, setBusy] = useState(false);
  const ccs = useMemo(() => [...lists.entities.filter((e) => e.type === 'office'), ...lists.entities.filter((e) => e.type !== 'office' && !e.off)].map((e) => e.type === 'office' ? { ...e, name: 'مصاريف المكتب' } : e), [lists]);
  const anas = useMemo(() => lawyerAnaOptions(lists, cc), [lists, cc]);
  useEffect(() => { if (ana && !anas.some((a) => a.id === ana)) setAna(''); }, [cc]);
  const mine = useMemo(() => reqs.filter((r) => r.type === 'exp' && r.status !== 'rejected'), [reqs]);
  const combos = useMemo(() => (req ? [] : frequentCombos(mine, { pins, today: today() })), [mine, pins, req]);
  const last = useMemo(() => (req ? null : [...mine].sort((a, b) => (b.ts || 0) - (a.ts || 0))[0]), [mine, req]);
  const allowed = (a) => !cc || anas.some((x) => x.id === a);
  const useCombo = (c) => { if (!allowed(c.ana)) return toast('البند ده مش متاح للحساب اللي اخترته'); setAna(c.ana); setSt(c.st); setAmt(String(c.amt)); setDup(null); };
  const useLast = () => { setCc(last.cc); setAna(last.ana); setSt(last.st || ''); setAmt(String(last.amt)); setD(today()); setDup(null); };
  const save = async (e, sure = false) => {
    e?.preventDefault();
    const v = parseAmount(amt);
    if (!cc) return toast('اختار الموكل أو المكتب'); if (!ana) return toast('اختار نوع المصروف'); if (!(v > 0)) return toast('اكتب المبلغ');
    if (d > today()) return toast('التاريخ مينفعش يكون بعد النهارده');
    const dir = lawyerDirFor(lists, cc, ana); if (!dir) return toast('نوع المصروف ده مش متاح هنا');
    if (!sure) { const x = findDuplicates({ id: req?.id, d, cc, ana, amt: v }, { rows: rows || [], reqs }).exact[0]; if (x) return setDup(x); }
    setDup(null);
    setBusy(true);
    const ok = await run(() => db.saveRequest(req?.id || newId(), { uid: user.uid, h: me.h, type: 'exp', d, cc, ana, dir, st: st.trim(), amt: v, status: 'pending', ts: req?.ts }), req ? 'اتعدّل الطلب' : 'اتبعت للمراجعة');
    setBusy(false);
    if (ok) { localStorage.setItem('lf.lastCc', cc); if (onDone) onDone(); else { setAmt(''); setSt(''); setAna(''); } }
  };
  return (
    <form class="card form" onSubmit={save}>
      {!req && <h3><Icon name="receipt" />سجّل مصروف</h3>}
      {req?.status === 'rejected' && <div class="alert red">اترفض: {req.reason}</div>}
      {!req && <Shortcuts combos={combos} idx={idx} allowed={allowed} onPick={useCombo} onPin={togglePin} last={last && { label: `${idx.ana[last.ana]?.name || ''} — ${idx.ent[last.cc]?.type === 'office' ? 'المكتب' : idx.ent[last.cc]?.name || ''} — ${money(last.amt)}`, go: useLast }} />}
      <Field label="على حساب"><Combo value={cc} onChange={setCc} options={ccs} placeholder="اكتب اسم الموكل أو اختار مصاريف المكتب" /></Field>
      <Field label="نوع المصروف">
        {cc ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 8 }}>
          {anas.map((a) => <button type="button" key={a.id} onClick={() => setAna(a.id)} style={{ border: ana === a.id ? `2px solid ${a.color}` : '1px solid var(--line)', background: ana === a.id ? a.color + '18' : 'var(--card)', borderRadius: 12, padding: '10px 6px', display: 'grid', justifyItems: 'center', gap: 4, cursor: 'pointer', fontSize: 13 }}><Tile icon={a.icon} color={a.color} />{a.name}</button>)}
        </div> : <span class="mute">اختار الأول على حساب مين</span>}
      </Field>
      <Field label="المبلغ"><input class="amt-in" value={amt} onInput={(e) => setAmt(e.target.value)} inputmode="decimal" placeholder="0" /></Field>
      <Field label="البيان" hint="مثلًا: محكمة شمال القاهرة حضور جلسة"><input value={st} onInput={(e) => setSt(e.target.value)} /></Field>
      <Field label="التاريخ"><input type="date" value={d} max={today()} onInput={(e) => setD(e.target.value)} /></Field>
      {dup && <DupBox dup={dup} who="إنت" onYes={() => save(null, true)} onNo={() => setDup(null)} />}
      {!dup && <button class="btn pri" disabled={busy} style={{ minHeight: 48, fontSize: 16 }}>{busy ? 'لحظة…' : req ? 'ابعت التعديل' : 'ابعت للمراجعة'}</button>}
    </form>
  );
}

function MyRequests({ reqs, onEdit }) {
  const { db, idx } = useApp();
  const [f, setF] = useState('all');
  const list = reqs.filter((r) => f === 'all' || r.status === f).sort((a, b) => (b.upd || b.ts) - (a.upd || a.ts)).slice(0, 100);
  const label = { pending: ['قيد المراجعة', 'amber'], approved: ['اتعتمد', 'green'], paid: ['اتصرفت', 'green'], rejected: ['اترفض', 'red'] };
  return (<>
    <div class="seg" style={{ justifySelf: 'start' }}>{[['all', 'الكل'], ['pending', 'قيد المراجعة'], ['rejected', 'اترفضت']].map(([k, l]) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}</div>
    {!list.length && <Empty>مفيش طلبات</Empty>}
    {list.map((r) => { const ana = idx.ana[r.ana]; const [l, c] = label[r.status] || ['', '']; return (
      <div class="card" key={r.id} style={{ display: 'grid', gap: 6 }}>
        <div class="row" style={{ justifyContent: 'space-between' }}>
          <span class="fixed row" style={{ gap: 8 }}>{r.type === 'cust' ? <span class="ico" style={{ background: '#b4530922', color: '#b45309' }}><Icon name="wallet" /></span> : <Tile icon={ana?.icon} color={ana?.color} />}<span><b>{r.type === 'cust' ? 'طلب عهدة' : ana?.name}</b><br /><small class="mute">{r.type === 'cust' ? '' : (idx.ent[r.cc]?.type === 'office' ? 'مصاريف المكتب' : idx.ent[r.cc]?.name) + ' · '}{fmtDate(r.d)}</small></span></span>
          <b class="fixed"><Money v={r.amt} /></b>
        </div>
        {r.st && <div class="mute">{r.st}</div>}
        <div class="row" style={{ justifyContent: 'flex-start' }}><span class={'tag fixed ' + c}>{l}</span>{r.status === 'rejected' && <span class="fixed">{r.reason}</span>}</div>
        {(r.status === 'pending' || r.status === 'rejected') && <div class="row" style={{ justifyContent: 'flex-start' }}>
          {r.type === 'exp' && <button class="btn sm fixed" onClick={() => onEdit(r)}>{r.status === 'rejected' ? 'صلّح وابعت تاني' : 'تعديل'}</button>}
          <SureButton cls="btn sm bad fixed" onClick={() => run(() => db.deleteRequest(r.id), 'اتمسح')}>مسح</SureButton>
        </div>}
      </div>); })}
  </>);
}

function MyStatement({ rows }) {
  const { idx } = useApp();
  const [from, setFrom] = useState(today().slice(0, 7) + '-01');
  const st = useMemo(() => (rows ? statement(rows, () => true, { from, to: today() }) : null), [rows, from]);
  if (!st) return <Empty>جاري التحميل…</Empty>;
  return (<>
    <div class="row"><label class="f"><span>من تاريخ</span><input type="date" value={from} onInput={(e) => setFrom(e.target.value)} /></label></div>
    <div class="figs" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
      <div class="fig"><span>استلمت</span><b class="inc"><Money v={st.totalIn} /></b></div>
      <div class="fig"><span>صرفت</span><b class="exp"><Money v={st.totalOut} /></b></div>
    </div>
    <div class="card" style={{ padding: 0 }}>
      <div class="row" style={{ padding: '10px 14px', justifyContent: 'space-between' }}><span class="fixed mute">رصيد أول المدة</span><Money v={st.opening} sign /></div>
      {[...st.rows].reverse().map((r) => { const ana = idx.ana[r.ana]; return (
        <div key={r.id} class="row" style={{ padding: '10px 14px', borderTop: '1px solid var(--line)', justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <span class="fixed row" style={{ gap: 8, flexWrap: 'nowrap', minWidth: 0 }}><Tile icon={+r.i ? 'wallet' : ana?.icon} color={+r.i ? '#0a7a55' : ana?.color} size={28} /><span style={{ minWidth: 0 }}><b style={{ fontSize: 14 }}>{+r.i ? 'استلام عهدة' : ana?.name}</b><br /><small class="mute">{fmtDate(r.d)} · {idx.ent[r.cc]?.type === 'office' ? 'المكتب' : idx.ent[r.cc]?.name}{r.st ? ' · ' + r.st : ''}</small></span></span>
          <span class="fixed" style={{ textAlign: 'end' }}><b><Money v={+r.i ? r.i : -r.o} sign /></b><br /><small class="mute num">{money(r.bal)}</small></span>
        </div>); })}
      {!st.rows.length && <Empty>مفيش حركات في الفترة دي</Empty>}
    </div>
  </>);
}

function More({ bal }) {
  const { db, me, user, auth } = useApp();
  const [amt, setAmt] = useState('');
  const [note, setNote] = useState('');
  const [old, setOld] = useState(''), [n1, setN1] = useState(''), [n2, setN2] = useState('');
  const askCustody = async (e) => {
    e.preventDefault(); const v = parseAmount(amt); if (!(v > 0)) return toast('اكتب المبلغ');
    if (await run(() => db.saveRequest(newId(), { uid: user.uid, h: me.h, type: 'cust', d: today(), st: note.trim(), amt: v, status: 'pending' }), 'اتبعت طلب العهدة')) { setAmt(''); setNote(''); }
  };
  const change = async (e) => {
    e.preventDefault(); if (!/^\d{6,}$/.test(n1)) return toast('الكود الجديد لازم يكون 6 أرقام على الأقل'); if (n1 !== n2) return toast('الكودين مش زي بعض');
    if (await run(() => auth.changePassword(old, n1), 'اتغيّر الكود')) { setOld(''); setN1(''); setN2(''); }
  };
  return (<>
    <form class="card form" onSubmit={askCustody}>
      <h3><Icon name="wallet" />طلب عهدة</h3>
      <div class="mute" style={{ fontSize: 13 }}>رصيدك دلوقتي {money(bal)}</div>
      <Field label="المبلغ المطلوب"><input class="amt-in" value={amt} onInput={(e) => setAmt(e.target.value)} inputmode="decimal" placeholder="0" /></Field>
      <Field label="ملاحظة (اختياري)"><input value={note} onInput={(e) => setNote(e.target.value)} placeholder="مثلًا: رسوم دعوى بكرة" /></Field>
      <button class="btn pri">ابعت الطلب</button>
    </form>
    <form class="card form" onSubmit={change}>
      <h3><Icon name="key" />غيّر الكود السري</h3>
      <Field label="الكود الحالي"><input type="password" inputmode="numeric" value={old} onInput={(e) => setOld(e.target.value)} /></Field>
      <Field label="الكود الجديد"><input type="password" inputmode="numeric" value={n1} onInput={(e) => setN1(e.target.value)} /></Field>
      <Field label="الكود الجديد تاني"><input type="password" inputmode="numeric" value={n2} onInput={(e) => setN2(e.target.value)} /></Field>
      <button class="btn">غيّر</button>
    </form>
    <UpdateBox />
    <div class="row"><button class="btn bad" onClick={() => auth.signOut()}>خروج</button></div>
  </>);
}
