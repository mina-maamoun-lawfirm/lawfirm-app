import { h } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useApp, Money, Icon, Tile, Combo, Field, Modal, run, toast, Empty, SureButton, useLocal, DateInput } from '../kit.jsx';
import { fmtDate, parseAmount, today, timeAgo, toArDigits, money, ymLabel } from '../format.js';
import { lawyerAnaOptions, lawyerDirFor } from '../../core/lists.js';
import { statement } from '../../core/calc.js';
import { frequentCombos, findDuplicates } from '../../core/habits.js';
import { Shortcuts, DupBox, usePins } from '../Shortcuts.jsx';
import { newId } from '../../data/db.js';
import { notify, openExternal, appVersion, isElectron } from '../platform.js';
import { APP_NAME } from '../Login.jsx';
import { UpdateBox } from '../UpdateBox.jsx';
import { findUpdate } from '../ota.js';
import { BioBox } from '../LockGate.jsx';
import { CheckInCard, MyAttendance, useDayStatus } from './Attendance.jsx';
import { SessionsCard, MySessions } from './MySessions.jsx';
import { LawyerArchive, LawyerPoas } from './LawyerArchive.jsx';
import { overdueOut } from '../../core/archive.js';
import { archSettings } from '../ArchiveParts.jsx';
import { missingDecisions, addDays } from '../../core/cases.js';
import { markPending } from '../../core/edits.js';
import { TasksCard, RejectedCard, LowBalanceCard, MonthSummary, SettleCard, DisplayPrefs } from './Extras.jsx';
import { LawyerHome, BalanceRing, StatPills, QuickAdd, Recent, useLawyerStats, greeting, dateLine } from './LawyerHome.jsx';

export function LawyerApp() {
  const app = useApp();
  const { db, me, user, lists, idx, auth } = app;
  const [rows, setRows] = useState(null);
  const [reqs, setReqs] = useState([]);
  const [checks, setChecks] = useState([]), [fixes, setFixes] = useState([]), [leaves, setLeaves] = useState([]), [slips, setSlips] = useState([]);
  const [outs, setOuts] = useState([]), [tasks, setTasks] = useState([]);
  const [cases, setCases] = useState([]), [sessionsRaw, setSessions] = useState([]), [myClients, setMyClients] = useState([]), [edits, setEdits] = useState([]);
  const [archive, setArchive] = useState([]), [boxes, setBoxes] = useState([]), [poas, setPoas] = useState([]);
  const [tab, setTab] = useState('home');
  const [edit, setEdit] = useState(null);
  const [upd, setUpd] = useState(null);
  const prev = useRef(null);
  // every case of the office is visible to every lawyer; if the security rules in Firebase are not updated yet, fall back to the cases he is assigned to
  const watchAllCases = () => { let off = db.watchCases(setCases, () => { off(); off = db.watchCases(setCases, () => {}, { h: me.h }); }); return () => off(); };
  useEffect(() => {
    const offs = [db.watchStatement(me.h, setRows, () => setRows([])), db.watchRequests(setReqs, () => {}, { h: me.h }),
      db.watchChecks(setChecks, () => {}, { h: me.h }), db.watchFixes(setFixes, () => {}, { h: me.h }),
      db.watchLeaves(setLeaves, () => {}, { h: me.h }), db.watchPayslips(setSlips, () => {}, { h: me.h }),
      db.watchOuts(setOuts, () => {}, { h: me.h }), db.watchTasks(setTasks, () => {}, { h: me.h }),
      watchAllCases(), db.watchSessions(setSessions, () => {}), db.watchNewClients(setMyClients, () => {}, { h: me.h }), db.watchCaseEdits(setEdits, () => {}, { h: me.h }),
      db.watchArchive(setArchive, () => {}), db.watchBoxes(setBoxes, () => {}), db.watchPoas(setPoas, () => {})];
    return () => offs.forEach((f) => f());
  }, [me.h, user.uid]);
  useEffect(() => { findUpdate().then((u) => setUpd(u && !u.web && u.apk ? { version: u.version, url: u.apk } : null)).catch(() => {}); }, []);
  // notify on status changes
  useEffect(() => {
    const st = Object.fromEntries(reqs.map((r) => [r.id, r.status]));
    if (prev.current) for (const r of reqs) {
      const was = prev.current[r.id];
      if (was === 'pending' && r.status !== 'pending') {
        const what = r.type === 'cust' ? 'طلب العهدة' : `مصروف ${money(r.amt)}`;
        notify(r.status === 'rejected' ? 'تم رفض طلب' : r.status === 'paid' ? 'تم صرف عهدة ليك' : 'تم اعتماد مصروف', r.status === 'rejected' ? `${what}: ${r.reason}` : what);
      }
    }
    prev.current = st;
  }, [reqs]);
  const archOut = archive.filter((f) => f.status === 'خرج مؤقتا' && f.toH === me.h).length;
  const archLate = overdueOut(archive.filter((f) => f.toH === me.h), archSettings(app.settings).outDays, today()).length;
  useEffect(() => {
    if (!archLate) return;
    const k = 'lf.archNotified.' + today(); if (localStorage.getItem(k)) return;
    notify('رجّع ملفات الحفظ', archLate === 1 ? 'فيه ملف خرج معاك من الحفظ وعدّى ميعاد رجوعه' : `فيه ${archLate} ملفات خرجت معاك من الحفظ وعدّى ميعاد رجوعها`);
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, [archLate]);
  const sessions = useMemo(() => markPending(sessionsRaw, edits), [sessionsRaw, edits]); // a session whose decision waits for the office is marked
  const missN = missingDecisions(sessions.filter((x) => x.h === me.h), today()).length;
  useEffect(() => {
    if (!missN) return;
    const k = 'lf.missNotified.' + today(); if (localStorage.getItem(k)) return;
    notify('سجّل قرار الجلسة', missN === 1 ? 'فيه جلسة عدّت ومتسجلش قرارها' : `فيه ${missN} جلسات عدّت ومتسجلش قرارها`);
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, [missN]);
  // reminder of tomorrow's sessions (once a day)
  const tomN = sessions.filter((x) => x.h === me.h && x.d === addDays(today(), 1) && x.status !== 'done');
  useEffect(() => {
    if (!tomN.length) return;
    const k = 'lf.tomNotified.' + today(); if (localStorage.getItem(k)) return;
    notify(tomN.length === 1 ? 'عندك جلسة بكرة' : `عندك ${tomN.length} جلسات بكرة`, tomN.map((x) => `${x.court}${x.circuit ? ' — دائرة ' + x.circuit : ''}: ${x.title}`).join('\n'));
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, [tomN.length]);
  const prevT = useRef(null);
  useEffect(() => {
    if (prevT.current) { const fresh = tasks.filter((x) => !prevT.current.has(x.id) && x.status !== 'done'); if (fresh.length) notify(fresh.length === 1 ? 'مهمة جديدة' : `${fresh.length} مهام جديدة`, fresh.map((x) => x.title + (x.due ? ` (لحد ${fmtDate(x.due)})` : '')).join('\n')); }
    prevT.current = new Set(tasks.map((x) => x.id));
  }, [tasks]);
  const prevL = useRef(null);
  useEffect(() => {
    if (prevL.current) for (const l of leaves) if (prevL.current[l.id] === 'pending' && l.status !== 'pending') notify(l.status === 'approved' ? 'اتوافق على إجازتك' : 'تم رفض الإجازة', `${fmtDate(l.from)}${l.to !== l.from ? ' → ' + fmtDate(l.to) : ''}${l.why ? ': ' + l.why : ''}`);
    prevL.current = Object.fromEntries(leaves.map((l) => [l.id, l.status]));
  }, [leaves]);

  const [preset, setPreset] = useState(null);
  const [reqFilter, setReqFilter] = useState('all');
  const [desk, setDesk] = useState(() => isElectron || matchMedia('(min-width: 1000px)').matches);
  useEffect(() => { const m = matchMedia('(min-width: 1000px)'); const f = () => setDesk(isElectron || m.matches); m.addEventListener?.('change', f); return () => m.removeEventListener?.('change', f); }, []);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(t); }, []);
  const day = useDayStatus(checks, leaves);
  // once a day: system notification when the deadline passes without a check-in
  useEffect(() => {
    if (!day.late) return;
    const k = 'lf.lateNotified.' + today();
    if (localStorage.getItem(k)) return;
    notify('لسه ماسجلتش حضورك النهارده', `آخر ميعاد ${day.by} — افتح البرنامج ودوس «ابدأ يومك»`);
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, [day.late]);

  const bal = useMemo(() => (rows ? rows.reduce((a, r) => a + (+r.i || 0) - (+r.o || 0), 0) : 0), [rows]);
  const rejected = reqs.filter((r) => r.status === 'rejected');
  const logo = app.login?.brand?.logo;
  const go = (t, f) => { if (t === 'reqs') setReqFilter(f || 'all'); setTab(t); try { document.querySelector('.main')?.scrollTo(0, 0); scrollTo(0, 0); } catch { /* ignore */ } };
  const todayCourts = [...new Set(sessions.filter((x) => x.h === me.h && x.d === today()).map((x) => x.court).filter(Boolean))];
  const sessExp = (se) => { setPreset({ cc: se.cc, st: `${se.court}${se.circuit ? ' دائرة ' + se.circuit : ''} — جلسة ${se.title || ''}`.trim(), k: Date.now() }); go('new'); };
  const quick = (c) => { setPreset({ ...c, k: Date.now() }); if (!(desk && (tab === 'home' || !tab))) go('new'); };
  const lateBar = day.late && tab !== 'home' && <button class="alert red" style={{ width: '100%', border: 0, cursor: 'pointer', textAlign: 'start' }} onClick={() => go('home')}><Icon name="alarm-clock" />لسه ماسجلتش حضورك النهارده — دوس هنا وابدأ يومك</button>;
  const pendCust = reqs.some((r) => r.type === 'cust' && r.status === 'pending');
  const homeExtras = <>
    <RejectedCard reqs={reqs} onEdit={setEdit} />
    <LowBalanceCard bal={bal} loading={!rows} go={go} pendCust={pendCust} />
    <MonthSummary rows={rows} reqs={reqs} checks={checks} fixes={fixes} leaves={leaves} />
    <SessionsCard sessions={sessions.filter((x) => x.h === me.h)} cases={cases} onExp={sessExp} go={go} />
    <TasksCard tasks={tasks} />
  </>;
  const extraEnts = myClients.filter((x) => x.status === 'pending' && !lists.entities.some((e) => e.id === x.id)).map((x) => ({ id: x.id, name: x.name + ' (جديد)', type: x.type, pending: true }));
  const newForm = <NewExpense extraEnts={extraEnts} reqs={reqs} rows={rows} preset={preset} noShortcuts={desk && tab === 'home'} />;
  const pages = {
    home: null,
    new: newForm,
    reqs: <MyRequests key={reqFilter} initial={reqFilter} reqs={reqs} onEdit={setEdit} />,
    stmt: <MyStatement rows={rows} />,
    cust: <><CustodyForm bal={bal} /><SettleCard rows={rows} reqs={reqs} /></>,
    tasks: <TasksCard tasks={tasks} all />,
    sess: <MySessions extraEnts={extraEnts} sessions={sessions.filter((x) => x.h === me.h)} all={sessions} cases={cases} edits={edits} onExp={sessExp} me={me} archive={archive} boxes={boxes} poas={poas} />,
    arch: <LawyerArchive archive={archive} />,
    poas: <LawyerPoas poas={poas} cases={cases.filter((c) => (c.lawyers || []).includes(me.h))} />,
    att: <MyAttendance checks={checks} fixes={fixes} leaves={leaves} slips={slips} />,
    acct: <><DisplayPrefs /><Account /></>,
    me: <><button class="card row" style={{ justifyContent: 'space-between', cursor: 'pointer', border: '1px solid var(--line)', width: '100%' }} onClick={() => go('sess')}><span><Icon name="scale" /> القضايا والجلسات</span>{missN > 0 ? <span class="tag red">{toArDigits(missN)} من غير قرار</span> : <Icon name="chevron-left" />}</button><button class="card row" style={{ justifyContent: 'space-between', cursor: 'pointer', border: '1px solid var(--line)', width: '100%' }} onClick={() => go('arch')}><span><Icon name="archive" /> الحفظ</span>{archOut > 0 ? <span class="tag amber">{toArDigits(archOut)} ملف معاك</span> : <Icon name="chevron-left" />}</button><TasksCard tasks={tasks} all /><MyAttendance checks={checks} fixes={fixes} leaves={leaves} slips={slips} /><CustodyForm bal={bal} /><SettleCard rows={rows} reqs={reqs} /><DisplayPrefs /><Account /></>,
  };
  const editModal = edit && <Modal title="تعديل الطلب" onClose={() => setEdit(null)}><NewExpense req={edit} extraEnts={extraEnts} reqs={reqs} rows={rows} onDone={() => setEdit(null)} /></Modal>;
  const updBar = upd && <div class="alert amber"><Icon name="download" />فيه نسخة جديدة ({upd.version}). <button class="lnk" onClick={() => openExternal(upd.url)}>نزّلها</button></div>;

  if (desk) {
    const openTasks = tasks.filter((x) => x.status !== 'done').length;
    const NAV = [['home', 'الرئيسية', 'house'], ['new', 'مصروف جديد', 'circle-plus'], ['reqs', 'طلباتي', 'inbox', rejected.length], ['sess', 'القضايا والجلسات', 'scale', missN], ['tasks', 'مهامي', 'list-checks', openTasks], ['stmt', 'كشف حسابي', 'file-text'], ['poas', 'التوكيلات', 'stamp'], ['arch', 'الحفظ', 'archive', archOut], ['cust', 'العهدة والتسوية', 'wallet'], ['att', 'حضوري وإجازاتي', 'calendar-days', day.need ? 1 : 0], ['acct', 'حسابي', 'user-round']];
    const cur = NAV.some((x) => x[0] === tab) ? tab : 'home';
    return (
      <div class="shell law-desk">
        <aside class="side">
          <div class="brand">{logo ? <img src={logo} alt="" /> : <span class="logo">م</span>}<b>{APP_NAME}</b></div>
          <nav class="nav">{NAV.map(([k, l, ic, b]) => <button key={k} aria-current={cur === k} onClick={() => go(k)}><Icon name={ic} />{l}{b ? <span class="badge">{k === 'att' ? '!' : toArDigits(b)}</span> : null}</button>)}</nav>
          <div class="foot"><span>{me.name}</span>{app.deputy && <button onClick={() => app.switchView('admin')}>واجهة الإدارة</button>}<button onClick={() => auth.signOut()}>خروج</button></div>
        </aside>
        <main class="main">
          <div class="topbar"><h1>{cur === 'home' ? `${greeting()}، ${(me.name || '').split(' ')[0]}` : NAV.find((x) => x[0] === cur)[1]}</h1><div class="sp" /><span class="mute">{dateLine()}</span><span class="tag" style={{ fontSize: 14 }}>عهدتك <b class="num">{rows ? money(bal) : '…'}</b></span></div>
          <div class="page page-in" key={cur}>
            {updBar}{lateBar}
            {cur === 'home' ? <DeskHome rows={rows} reqs={reqs} checks={checks} leaves={leaves} outs={outs} go={go} newForm={newForm} onQuick={quick} extras={homeExtras} todayCourts={todayCourts} /> : pages[cur]}
          </div>
        </main>
        {editModal}
      </div>
    );
  }
  const TABS = [['home', 'الرئيسية', 'house'], ['reqs', 'طلباتي', 'inbox', rejected.length], ['new', '', 'plus'], ['stmt', 'كشفي', 'file-text'], ['me', 'أنا', 'user-round', day.need ? '!' : tasks.filter((x) => x.status !== 'done').length]];
  const cur = TABS.some((x) => x[0] === tab) || tab === 'sess' || tab === 'cust' || tab === 'arch' ? tab : 'home';
  return (
    <div class="mob">
      {cur === 'home' ? <LawyerHome rows={rows} reqs={reqs} checks={checks} leaves={leaves} outs={outs} go={go} onQuick={quick} extras={homeExtras} todayCourts={todayCourts} /> : (
        <header style={{ paddingBottom: 14 }}>
          <div class="row" style={{ justifyContent: 'space-between' }}>
            <b style={{ fontSize: 17 }}>{{ new: 'مصروف جديد', reqs: 'طلباتي', stmt: 'كشف حسابي', me: me.name, sess: 'القضايا والجلسات', arch: 'الحفظ', cust: 'العهدة والتسوية' }[cur]}</b>
            <span class="fixed" style={{ fontSize: 13, opacity: .9 }}>عهدتك <b class="num">{rows ? money(bal) : '…'}</b></span>
          </div>
        </header>
      )}
      {cur !== 'home' && <div class="body page-in" key={cur}>{updBar}{lateBar}{pages[cur]}</div>}
      {cur === 'home' && updBar && <div style={{ padding: '0 14px' }}>{updBar}</div>}
      <nav class="tabbar"><div>{TABS.map(([k, l, ic, b]) => k === 'new'
        ? <button key={k} class="plus" aria-label="مصروف جديد" aria-current={cur === k} onClick={() => go('new')}><span><Icon name="plus" /></span></button>
        : <button key={k} aria-current={cur === k} onClick={() => go(k)}><Icon name={ic} />{l}{b ? <span class="badge">{typeof b === 'string' ? b : toArDigits(b)}</span> : null}</button>)}</div></nav>
      {editModal}
    </div>
  );
}

function DeskHome({ rows, reqs, checks, leaves, outs, go, newForm, onQuick, extras, todayCourts }) {
  const s = useLawyerStats({ rows, reqs, leaves });
  return (<>
    <div class="law-top">
      <CheckInCard checks={checks} leaves={leaves} outs={outs} compact todayCourts={todayCourts} />
      <div class="card" style={{ display: 'grid', placeItems: 'center' }}><BalanceRing s={s} loading={!rows} /></div>
      <div class="card" style={{ display: 'grid', gap: 10, alignContent: 'center' }}>
        <div class="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}><span class="mute">استلمت الشهر ده</span><b class="num inc">{money(s.got)}</b></div>
        <div class="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}><span class="mute">صرفت الشهر ده</span><b class="num exp">{money(s.spent)}</b></div>
        {s.pendOut > 0 && <div class="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}><span class="mute">قيد المراجعة</span><b class="num">{money(s.pendOut)}</b></div>}
        <StatPills s={s} go={go} />
      </div>
    </div>
    <div class="law-grid" style={{ marginTop: 14 }}>
      {newForm}
      <div style={{ display: 'grid', gap: 14 }}>
        {extras}
        <div class="card"><QuickAdd reqs={reqs} onPick={onQuick} /></div>
        <div class="card"><div class="row" style={{ justifyContent: 'space-between' }}><b>آخر الطلبات</b><button class="lnk" onClick={() => go('reqs')}>الكل</button></div><Recent reqs={reqs} go={go} n={8} /></div>
      </div>
    </div>
  </>);
}

function NewExpense({ req, onDone, reqs = [], rows = [], preset, noShortcuts, extraEnts = [] }) {
  const { db, me, user, lists: L0, idx } = useApp();
  const lists = useMemo(() => (extraEnts.length ? { ...L0, entities: [...L0.entities, ...extraEnts] } : L0), [L0, extraEnts.map((x) => x.id).join()]);
  const [newCl, setNewCl] = useState(false);
  const [pins, togglePin] = usePins('lf.pins.' + user.uid);
  const [dup, setDup] = useState(null);
  const dKey = 'lf.draft.' + user.uid;
  const draft0 = useMemo(() => { if (req) return null; try { return JSON.parse(localStorage.getItem(dKey) || 'null'); } catch { return null; } }, []);
  const [cc, setCc] = useState(req?.cc || draft0?.cc || localStorage.getItem('lf.lastCc') || '');
  const [ana, setAna] = useState(req?.ana || draft0?.ana || '');
  const [st, setSt] = useState(req?.st || draft0?.st || '');
  const [amt, setAmt] = useState(req ? String(req.amt) : draft0?.amt || '');
  const [d, setD] = useState(req?.d || (draft0?.d && draft0.d <= today() ? draft0.d : today()));
  // keep what the lawyer is typing, so closing the app or losing the network loses nothing
  useEffect(() => { if (req) return; try { if (amt || st || ana) localStorage.setItem(dKey, JSON.stringify({ cc, ana, st, amt, d })); else localStorage.removeItem(dKey); } catch { /* ignore */ } }, [cc, ana, st, amt, d]);
  const hasDraft = !req && !!(draft0 && (draft0.amt || draft0.st || draft0.ana));
  const clearDraft = () => { setAna(''); setSt(''); setAmt(''); setD(today()); try { localStorage.removeItem(dKey); } catch { /* ignore */ } };
  const [busy, setBusy] = useState(false);
  const ccs = useMemo(() => [...lists.entities.filter((e) => e.type === 'office'), ...lists.entities.filter((e) => e.type !== 'office' && !e.off && !e.review)].map((e) => e.type === 'office' ? { ...e, name: 'مصاريف المكتب' } : e), [lists]);
  const anas = useMemo(() => lawyerAnaOptions(lists, cc), [lists, cc]);
  useEffect(() => { if (ana && !anas.some((a) => a.id === ana)) setAna(''); }, [cc]);
  const mine = useMemo(() => reqs.filter((r) => r.type === 'exp' && r.status !== 'rejected'), [reqs]);
  const combos = useMemo(() => (req ? [] : frequentCombos(mine, { pins, today: today() })), [mine, pins, req]);
  const last = useMemo(() => (req ? null : [...mine].sort((a, b) => (b.ts || 0) - (a.ts || 0))[0]), [mine, req]);
  const allowed = (a) => !cc || anas.some((x) => x.id === a);
  useEffect(() => { if (preset && !req) { if (preset.cc) setCc(preset.cc); if (preset.ana) setAna(preset.ana); setSt(preset.st || ''); setAmt(preset.amt ? String(preset.amt) : ''); } }, [preset?.k]);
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
    const ok = await run(() => db.saveRequest(req?.id || newId(), { uid: user.uid, h: me.h, type: 'exp', d, cc, ana, dir, st: st.trim(), amt: v, status: 'pending', ts: req?.ts }), req ? 'اتعدّل الطلب' : 'تم الإرسال للمراجعة');
    setBusy(false);
    if (ok) { localStorage.setItem('lf.lastCc', cc); try { localStorage.removeItem(dKey); } catch { /* ignore */ } if (onDone) onDone(); else { setAmt(''); setSt(''); setAna(''); } }
  };
  return (
    <form class="card form" onSubmit={save}>
      {!req && <h3><Icon name="receipt" />سجّل مصروف</h3>}
      {hasDraft && (amt || st || ana) && <div class="row mute" style={{ justifyContent: 'space-between', fontSize: 13 }}><span><Icon name="save" size={14} /> كمّلت من المسودة اللي كانت محفوظة</span><button type="button" class="lnk" onClick={clearDraft}>ابدأ من جديد</button></div>}
      {req?.status === 'rejected' && <div class="alert red">تم رفضه: {req.reason}</div>}
      {!req && !noShortcuts && <Shortcuts combos={combos} idx={idx} allowed={allowed} onPick={useCombo} onPin={togglePin} last={last && { label: `${idx.ana[last.ana]?.name || ''} — ${idx.ent[last.cc]?.type === 'office' ? 'المكتب' : idx.ent[last.cc]?.name || ''} — ${money(last.amt)}`, go: useLast }} />}
      <Field label="على حساب"><Combo value={cc} onChange={setCc} options={ccs} placeholder="اكتب اسم الموكل أو اختار مصاريف المكتب" /></Field>
      {!req && <button type="button" class="lnk" style={{ justifySelf: 'start', marginTop: -6 }} onClick={() => setNewCl(true)}>+ موكل جديد مش في القايمة</button>}
      {newCl && <NewClientModal onClose={() => setNewCl(false)} onDone={(id) => { setNewCl(false); setTimeout(() => setCc(id), 300); }} />}
      <Field label="نوع المصروف">
        {cc ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 8 }}>
          {anas.map((a) => <button type="button" key={a.id} onClick={() => setAna(a.id)} style={{ border: ana === a.id ? `2px solid ${a.color}` : '1px solid var(--line)', background: ana === a.id ? a.color + '18' : 'var(--card)', borderRadius: 12, padding: '10px 6px', display: 'grid', justifyItems: 'center', gap: 4, cursor: 'pointer', fontSize: 13 }}><Tile icon={a.icon} color={a.color} />{a.name}</button>)}
        </div> : <span class="mute">اختار الأول على حساب مين</span>}
      </Field>
      <Field label="المبلغ"><input class="amt-in" value={amt} onInput={(e) => setAmt(e.target.value)} inputmode="decimal" placeholder="0" /></Field>
      <Field label="البيان" hint="مثلًا: محكمة شمال القاهرة حضور جلسة"><input value={st} onInput={(e) => setSt(e.target.value)} /></Field>
      <Field label="التاريخ"><DateInput value={d} max={today()} onInput={(e) => setD(e.target.value)} /></Field>
      {dup && <DupBox dup={dup} who="إنت" onYes={() => save(null, true)} onNo={() => setDup(null)} />}
      {!dup && <button class="btn pri" disabled={busy} style={{ minHeight: 48, fontSize: 16 }}>{busy ? 'لحظة…' : req ? 'ابعت التعديل' : 'ابعت للمراجعة'}</button>}
    </form>
  );
}

function MyRequests({ reqs, onEdit, initial = 'all' }) {
  const { db, idx } = useApp();
  const [f, setF] = useState(initial);
  const list = reqs.filter((r) => f === 'all' || r.status === f || (f === 'approved' && r.status === 'paid')).sort((a, b) => (b.upd || b.ts) - (a.upd || a.ts)).slice(0, 100);
  const label = { pending: ['قيد المراجعة', 'amber'], approved: ['تم اعتماده', 'green'], paid: ['تم صرفها', 'green'], rejected: ['تم رفضه', 'red'] };
  return (<>
    <div class="seg" style={{ justifySelf: 'start' }}>{[['all', 'الكل'], ['pending', 'قيد المراجعة'], ['approved', 'تم اعتمادها'], ['rejected', 'تم رفضها']].map(([k, l]) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}</div>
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
    <div class="row"><label class="f"><span>من تاريخ</span><DateInput value={from} onInput={(e) => setFrom(e.target.value)} /></label></div>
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

function CustodyForm({ bal }) {
  const { db, me, user } = useApp();
  const [amt, setAmt] = useState('');
  const [note, setNote] = useState('');
  const askCustody = async (e) => {
    e.preventDefault(); const v = parseAmount(amt); if (!(v > 0)) return toast('اكتب المبلغ');
    if (await run(() => db.saveRequest(newId(), { uid: user.uid, h: me.h, type: 'cust', d: today(), st: note.trim(), amt: v, status: 'pending' }), 'اتبعت طلب العهدة')) { setAmt(''); setNote(''); }
  };
  return (
    <form class="card form" onSubmit={askCustody}>
      <h3><Icon name="wallet" />طلب عهدة</h3>
      <div class="mute" style={{ fontSize: 13 }}>رصيدك دلوقتي {money(bal)}</div>
      <Field label="المبلغ المطلوب"><input class="amt-in" value={amt} onInput={(e) => setAmt(e.target.value)} inputmode="decimal" placeholder="0" /></Field>
      <Field label="ملاحظة (اختياري)"><input value={note} onInput={(e) => setNote(e.target.value)} placeholder="مثلًا: رسوم دعوى بكرة" /></Field>
      <button class="btn pri">ابعت الطلب</button>
    </form>
  );
}

function Account() {
  const { auth, deputy, switchView } = useApp();
  const [old, setOld] = useState(''), [n1, setN1] = useState(''), [n2, setN2] = useState('');
  const change = async (e) => {
    e.preventDefault(); if (!/^\d{6,}$/.test(n1)) return toast('الكود الجديد لازم يكون 6 أرقام على الأقل'); if (n1 !== n2) return toast('الكودين مش زي بعض');
    if (await run(() => auth.changePassword(old, n1), 'اتغيّر الكود')) { setOld(''); setN1(''); setN2(''); }
  };
  return (<>
    {deputy && <button class="btn pri" onClick={() => switchView('admin')}><Icon name="shield" />واجهة الإدارة (نائب المدير)</button>}
    <form class="card form" onSubmit={change}>
      <h3><Icon name="key" />غيّر الكود السري</h3>
      <Field label="الكود الحالي"><input type="password" inputmode="numeric" value={old} onInput={(e) => setOld(e.target.value)} /></Field>
      <Field label="الكود الجديد"><input type="password" inputmode="numeric" value={n1} onInput={(e) => setN1(e.target.value)} /></Field>
      <Field label="الكود الجديد تاني"><input type="password" inputmode="numeric" value={n2} onInput={(e) => setN2(e.target.value)} /></Field>
      <button class="btn">غيّر</button>
    </form>
    <BioBox />
    <UpdateBox />
    <div class="row"><button class="btn bad" onClick={() => auth.signOut()}>خروج</button></div>
  </>);
}

/** A lawyer proposes a new client; it can be used right away and the office approves the name later. */
export function NewClientModal({ onClose, onDone }) {
  const { db, me, user, lists } = useApp();
  const [name, setName] = useState(''), [type, setType] = useState('person');
  const save = async () => {
    const n = name.trim(); if (n.length < 3) return toast('اكتب اسم الموكل كامل');
    const k = n.replace(/\s+/g, ' ');
    const same = lists.entities.find((e) => e.name.replace(/\s+/g, ' ') === k);
    if (same) { toast('الاسم ده موجود، اخترناه'); return onDone(same.id); }
    const id = 'e' + Date.now().toString(36);
    if (await run(() => db.proposeClient({ id, name: n, type, uid: user.uid, h: me.h }), 'اتضاف، وهيتراجع من المكتب')) onDone(id);
  };
  return (
    <Modal title="موكل جديد" onClose={onClose}>
      <div class="form">
        <Field label="الاسم بالكامل"><input value={name} onInput={(e) => setName(e.target.value)} autofocus /></Field>
        <Field label="النوع"><div class="seg"><button type="button" aria-pressed={type === 'person'} onClick={() => setType('person')}>شخص</button><button type="button" aria-pressed={type === 'company'} onClick={() => setType('company')}>شركة</button></div></Field>
        <small class="mute">تقدر تسجل عليه مصاريف وقضايا على طول. المكتب هيراجع الاسم ويعتمده.</small>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>إضافة</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}
