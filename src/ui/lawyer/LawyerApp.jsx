import { h } from 'preact';
import { WeakCodeGate } from '../WeakCode.jsx';
import { LAWYER_CODE_MIN, strongLawyerCode } from '../../core/secure.js';
import { QuotaBar } from '../QuotaBar.jsx';
import { FontQuick } from '../FontSize.jsx';
import { OpenCaseCtx } from '../caseLink.jsx';
import { useSessionsFeed } from '../sessionsFeed.js';
import { DoorSurface } from '../IconSurface.jsx';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { aliasMap, aliasRows } from '../../core/merge.js';
import { useBack } from '../back.js';
import { useApp, Money, Icon, Tile, Combo, Field, Modal, run, toast, Empty, SureButton, useLocal, DateInput, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { fmtDate, parseAmount, today, timeAgo, toArDigits, money, ymLabel } from '../format.js';
import { DEFAULT_WORKDAYS, DAY_NAMES, weekday } from '../../core/payroll.js';
import { lawyerAnaOptions, lawyerDirFor, loose, ENT_TYPES } from '../../core/lists.js';
import { legalReps } from '../../core/companies.js';
import { statement } from '../../core/calc.js';
import { frequentCombos, findDuplicates } from '../../core/habits.js';
import { Shortcuts, DupBox, usePins } from '../Shortcuts.jsx';
import { newId } from '../../data/db.js';
import { openExternal, appVersion, isElectron, setNotifyRoute } from '../platform.js';
import { useInbox, push, Bell } from '../Inbox.jsx';
import { KINDS } from '../../core/inbox.js';
import { APP_NAME } from '../Login.jsx';
import { UpdateButton, UpdateBanner } from '../updates.jsx';
import { TopEnd } from '../TopBar.jsx';
import { BioBox } from '../LockGate.jsx';
import { CheckInCard, MyAttendance, useDayStatus } from './Attendance.jsx';
import { MySessions } from './MySessions.jsx';
import { CaseFile } from './CaseFile.jsx';
import { DayHome } from './DayHome.jsx';
import { LawyerArchive, LawyerPoas } from './LawyerArchive.jsx';
import { overdueOut } from '../../core/archive.js';
import { archSettings } from '../ArchiveParts.jsx';
import { missingDecisions, addDays, courtSessions } from '../../core/cases.js';
import { markPending } from '../../core/edits.js';
import { TasksCard, SettleCard, DisplayPrefs, TaskForm } from './Extras.jsx';
import { caseTitle } from '../../core/cases.js';
import { SearchTrigger, SearchPalette, ClientCard, PoaCard, FileCard } from './LawyerSearch.jsx';
import { LawyerWorks } from './LawyerWorks.jsx';
import { LawyerBailiffs } from './LawyerBailiffs.jsx';
import { MyReport } from './LawyerReport.jsx';
import { worksWatch } from '../../core/lawyerWork.js';
import { paperWatch, bailiffOpts, paperTag } from '../../core/bailiffs.js';
import { taskWatch } from '../../core/tasks.js';

/** The doors, same on desktop (top bar) and phone (tab bar). Every page belongs to one door. */
const DOOR_OF = { home: 'الرئيسية', sess: 'القضايا', works: 'الإداري', tasks: 'الإداري', bf: 'الإداري', poas: 'الموكلين', arch: 'الموكلين', clients: 'الموكلين', companies: 'الموكلين', new: 'الحسابات', reqs: 'الحسابات', stmt: 'الحسابات', cust: 'الحسابات', att: 'الإعدادات', rep: 'الإعدادات', acct: 'الإعدادات' };
// same arrangement as the office program: الرئيسية، الموكلين، القضايا، الإداري (admin work, bailiffs, tasks)، الحسابات، الإعدادات
const DOOR_LIST = [['الرئيسية', 'house', ['home']], ['الموكلين', 'users', ['clients', 'companies', 'poas', 'arch']], ['القضايا', 'scale', ['sess']], ['الإداري', 'folder-open', ['works', 'bf', 'tasks']], ['الحسابات', 'wallet', ['new', 'reqs', 'stmt', 'cust']], ['الإعدادات', 'settings', ['att', 'rep', 'acct']]];
// like the office «المالية»: a door with many pages opens big group tiles first, each with its own pages
const DOOR_GROUPS = {
  'الحسابات': [['مصاريفي', ['new', 'reqs'], 'receipt'], ['حسابي والعهدة', ['stmt', 'cust'], 'wallet']],
};

export function LawyerApp() {
  return <><LawyerMain /><WeakCodeGate /></>;
}
function LawyerMain() {
  const app = useApp();
  const { db, me, user, lists, idx, auth } = app;
  const [rawRows, setRows] = useState(null);
  // money moves of a merged client count on the one it was merged into
  const alias = useMemo(() => aliasMap(lists?.entities), [lists]);
  const rows = useMemo(() => aliasRows(rawRows, alias), [rawRows, alias]);
  const [reqs, setReqs] = useState([]);
  const [checks, setChecks] = useState([]), [fixes, setFixes] = useState([]), [leaves, setLeaves] = useState([]), [slips, setSlips] = useState([]);
  const [outs, setOuts] = useState([]), [tasks, setTasks] = useState([]);
  const [cases, setCases] = useState([]), [sessionsRaw, setSessions] = useState([]), [myClients, setMyClients] = useState([]), [edits, setEdits] = useState([]);
  const [companies, setCompanies] = useState({});
  const [archiveAll, setArchive] = useState(null), [boxes, setBoxes] = useState([]), [poas, setPoas] = useState([]), [myFiles, setMyFiles] = useState([]);
  // archive, boxes and POAs are read only when a screen needs them (they're thousands of documents a lawyer rarely opens)
  const [needFiles, setNeedFiles] = useState(false);
  const archive = archiveAll || myFiles;
  const [phones, setPhones] = useState({}), [bailiffs, setBailiffs] = useState({}), [bfErr, setBfErr] = useState('');
  const [pal, setPal] = useState(false), [clientId, setClientId] = useState(null), [poaView, setPoaView] = useState(null), [fileView, setFileView] = useState(null);
  const [tab, setTab] = useState('home');
  const inbox = useInbox(db, app.user?.uid); // before any notification below, so each one is kept in the center
  const [doorLast, setDoorLast] = useState({}); // the page he was last on inside each door
  const [openCase, setOpenCase] = useState(null), [taskFor, setTaskFor] = useState(null);
  const [landing, setLanding] = useState(null); // name of the door whose icon surface is showing (instead of a page)
  const [edit, setEdit] = useState(null);
  const [addCl, setAddCl] = useState(false); // 'person' | 'company' while adding a client from the الموكلين/الشركات screens
  const prev = useRef(null);
  // every case of the office is visible to every lawyer; if the security rules in Firebase are not updated yet, fall back to the cases he is assigned to
  const watchAllCases = () => { let off = db.watchCases(setCases, () => { off(); off = db.watchCases(setCases, () => {}, { h: me.h }); }); return () => off(); };
  useEffect(() => {
    const offs = [db.watchStatement(me.h, setRows, () => setRows([])), db.watchRequests(setReqs, () => {}, { h: me.h }),
      db.watchChecks(setChecks, () => {}, { h: me.h }), db.watchFixes(setFixes, () => {}, { h: me.h }),
      db.watchLeaves(setLeaves, () => {}, { h: me.h }), db.watchPayslips(setSlips, () => {}, { h: me.h }),
      db.watchOuts(setOuts, () => {}, { h: me.h }), db.watchTasks(setTasks, () => {}, { h: me.h }),
      watchAllCases(), db.watchNewClients(setMyClients, () => {}, { h: me.h }), db.watchCaseEdits(setEdits, () => {}, { h: me.h }),
      // the files he borrowed (for the home reminder); the whole archive, boxes and POAs only once a screen needs them (below)
      db.watchArchive(setMyFiles, () => {}, { toH: me.h }),
      db.watchPhones(setPhones, () => {}), db.watchCompanies(setCompanies, () => {}),
      db.watchRecentBailiffs((m) => { setBailiffs(m); setBfErr(''); }, (e) => setBfErr(e?.code || 'error'), addDays(today(), -60))];
    return () => offs.forEach((f) => f());
  }, [me.h, user.uid]);
  // sessions: recent + upcoming + undecided (once the office has the case summaries), plus the whole history of the open case file
  const feed = useSessionsFeed(db, { on: !!app.settings?._ok, windowed: app.settings?.sessWindow === 1, full: [openCase] });
  useEffect(() => { if (feed) setSessions(feed); }, [feed]);
  useEffect(() => { if (['poas', 'arch'].includes(tab) || openCase || pal) setNeedFiles(true); }, [tab, openCase, pal]);
  useEffect(() => {
    if (!needFiles) return undefined;
    const offs = [db.watchArchive(setArchive, () => {}), db.watchBoxes(setBoxes, () => {}), db.watchPoas(setPoas, () => {})];
    return () => offs.forEach((f) => f());
  }, [needFiles, db]);
  const needF = () => setNeedFiles(true);
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') { e.preventDefault(); setPal(true); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  useEffect(() => { try { document.querySelector('.sub [aria-current=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch { /* ignore */ } }, [tab]); // keep the open page's tab in view on the phone
  // notify on status changes
  useEffect(() => {
    const st = Object.fromEntries(reqs.map((r) => [r.id, r.status]));
    if (prev.current) for (const r of reqs) {
      const was = prev.current[r.id];
      if (was === 'pending' && r.status !== 'pending') {
        const what = r.type === 'cust' ? 'طلب العهدة' : `مصروف ${money(r.amt)}`;
        push('req', [{ id: r.id + '_' + r.status, t: r.status === 'rejected' ? 'تم رفض طلب' : r.status === 'paid' ? 'تم صرف عهدة ليك' : 'تم اعتماد مصروف', b: r.status === 'rejected' ? `${what}: ${r.reason}` : what, go: { t: 'reqs', f: r.status === 'rejected' ? 'rejected' : 'all' } }]);
      }
    }
    prev.current = st;
  }, [reqs]);
  const archOut = myFiles.filter((f) => f.status === 'خرج مؤقتا').length;
  const archLate = overdueOut(myFiles, archSettings(app.settings).outDays, today()).length;
  useEffect(() => {
    if (!archLate) return;
    const k = 'lf.archNotified.' + today(); if (localStorage.getItem(k)) return;
    push('arch', [{ id: 'late', t: 'رجّع ملفات الحفظ', b: archLate === 1 ? 'فيه ملف خرج معاك من الحفظ وعدّى ميعاد رجوعه' : `فيه ${archLate} ملفات خرجت معاك من الحفظ وعدّى ميعاد رجوعها`, go: { t: 'arch' } }], { renew: true });
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, [archLate]);
  const sessions = useMemo(() => markPending(sessionsRaw, edits), [sessionsRaw, edits]); // a session whose decision waits for the office is marked
  const courtS = useMemo(() => courtSessions(sessions, cases), [sessions, cases]); // his court sessions; works' follow-ups are counted with the works
  const missN = missingDecisions(courtS.filter((x) => x.h === me.h), today()).length;
  useEffect(() => {
    if (!missN) return;
    const k = 'lf.missNotified.' + today(); if (localStorage.getItem(k)) return;
    push('miss', [{ id: 'miss', t: 'سجّل قرار الجلسة', b: missN === 1 ? 'فيه جلسة عدّت ومتسجلش قرارها' : `فيه ${missN} جلسات عدّت ومتسجلش قرارها`, go: { t: 'sess' } }], { renew: true });
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, [missN]);
  // reminder of tomorrow's sessions (once a day)
  const tomN = courtS.filter((x) => x.h === me.h && x.d === addDays(today(), 1) && x.status !== 'done');
  useEffect(() => {
    if (!tomN.length) return;
    const k = 'lf.tomNotified.' + today(); if (localStorage.getItem(k)) return;
    push('tom', tomN.map((x) => ({ id: x.id, t: `جلسة بكرة: ${x.title}`, b: `${x.court}${x.circuit ? ' — دائرة ' + x.circuit : ''}`, go: x.caseId ? { case: x.caseId } : { t: 'sess' } })), { title: (n) => `عندك ${n} جلسات بكرة`, go: { t: 'sess' } });
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, [tomN.length]);
  const prevT = useRef(null);
  useEffect(() => {
    if (prevT.current) { const fresh = tasks.filter((x) => !prevT.current.has(x.id) && x.status !== 'done'); if (fresh.length) push('task', fresh.map((x) => ({ id: x.id, t: `مهمة جديدة: ${x.title}`, b: x.due ? `لحد ${fmtDate(x.due)}` : '', go: { t: 'tasks' } })), { title: (n) => `${n} مهام جديدة`, go: { t: 'tasks' } }); }
    prevT.current = new Set(tasks.map((x) => x.id));
  }, [tasks]);
  const prevL = useRef(null);
  useEffect(() => {
    if (prevL.current) for (const l of leaves) if (prevL.current[l.id] === 'pending' && l.status !== 'pending') push('leave', [{ id: l.id + '_' + l.status, t: l.status === 'approved' ? 'اتوافق على إجازتك' : 'تم رفض الإجازة', b: toArDigits(`${fmtDate(l.from)}${l.to !== l.from ? ' → ' + fmtDate(l.to) : ''}${l.why ? ': ' + l.why : ''}`), go: { t: 'att' } }]);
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
    push('att', [{ id: 'late_' + today(), t: 'لسه ماسجلتش حضورك النهارده', b: `آخر ميعاد ${day.by} — افتح البرنامج ودوس «ابدأ يومك»`, go: { t: 'home' } }]);
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
  }, [day.late]);

  const bal = useMemo(() => (rows ? rows.reduce((a, r) => a + (+r.i || 0) - (+r.o || 0), 0) : 0), [rows]);
  const rejected = reqs.filter((r) => r.status === 'rejected');
  const logo = app.login?.brand?.logo;
  const go = (t, f) => {
    if (t === 'reqs') setReqFilter(f || 'all');
    if (t !== 'new') setDoorLast((m) => ({ ...m, [DOOR_OF[t]]: t }));
    setLanding(null);
    setTab(t);
    try { document.querySelector('.main')?.scrollTo(0, 0); scrollTo(0, 0); } catch { /* ignore */ }
  };
  // a tapped notification (in the center or the system one) opens its place
  const openGo = (g) => { if (!g) return; if (g.case) { setOpenCase(g.case); return; } if (g.t) go(g.t, g.f); };
  useEffect(() => { setNotifyRoute(openGo); });
  const bell = (cls) => <Bell inbox={inbox} kinds={KINDS.lawyer} onGo={openGo} cls={cls} />;
  const mine = useMemo(() => courtS.filter((x) => x.h === me.h), [courtS, me.h]);
  const todayCourts = [...new Set(mine.filter((x) => x.d === today()).map((x) => x.court).filter(Boolean))];
  const sessExp = (se) => { setPreset({ cc: se.cc, st: `${se.court}${se.circuit ? ' دائرة ' + se.circuit : ''} — جلسة ${se.title || ''}`.trim(), k: Date.now() }); go('new'); };
  const quick = (c) => { setPreset({ ...c, k: Date.now() }); go('new'); };
  const lateBar = day.late && tab !== 'home' && <button class="alert amber" style={{ width: '100%', border: 0, cursor: 'pointer', textAlign: 'start' }} onClick={() => go('home')}><Icon name="sun" />لسه ماسجلتش حضورك النهارده — دوس هنا وابدأ يومك</button>;
  const extraEnts = myClients.filter((x) => x.status === 'pending' && !lists.entities.some((e) => e.id === x.id)).map((x) => ({ id: x.id, name: x.name + ' (جديد)', type: x.type, pending: true }));
  const openTasks = tasks.filter((x) => x.status !== 'done').length;
  const worksRows = useMemo(() => worksWatch(cases, sessions, me.h, today()), [cases, sessions, me.h]);
  const lateWorks = worksRows.filter((x) => x.state === 'late').length;
  const bfOpts = useMemo(() => bailiffOpts(app.settings), [app.settings]);
  const myPapers = useMemo(() => Object.fromEntries(Object.entries(bailiffs).filter(([, p]) => p.h === me.h)), [bailiffs, me.h]);
  const bfWatch = useMemo(() => paperWatch(myPapers, today(), bfOpts), [myPapers, bfOpts]);
  // the center: a case or a work given to him, his proposals answered, late follow-ups and bailiffs' paper (once a day)
  const prevMine = useRef(null), prevEd = useRef(null);
  useEffect(() => {
    const mineIds = cases.filter((c) => !c.pending && (c.lawyers || []).includes(me.h));
    if (prevMine.current) { const n = mineIds.filter((c) => !prevMine.current.has(c.id));
      if (n.length) push('case', n.map((c) => ({ id: 'mine_' + c.id, t: `${c.work ? 'اتضافلك عمل إداري' : 'اتضافتلك قضية'}: ${caseTitle(c)}`, b: c.court || '', go: { case: c.id } })), { title: (k) => `اتضافلك ${k} قضايا وأعمال`, go: { t: 'sess' } }); }
    if (cases.length) prevMine.current = new Set(mineIds.map((c) => c.id));
  }, [cases]);
  useEffect(() => {
    const st = Object.fromEntries(edits.map((e) => [e.id, e.status]));
    if (prevEd.current) { const n = edits.filter((e) => prevEd.current[e.id] === 'pending' && e.status !== 'pending');
      if (n.length) push('edit', n.map((e) => { const c = cases.find((x) => x.id === e.caseId); return { id: e.id + '_' + e.status, t: e.status === 'approved' ? 'اتوافق على اقتراحك' : 'اتّرفض اقتراحك', b: [c ? caseTitle(c) : '', e.why].filter(Boolean).join(' — '), go: c ? { case: c.id } : { t: 'sess' } }; }), { title: (k) => `${k} اقتراحات اترد عليها` }); }
    prevEd.current = st;
  }, [edits]);
  useEffect(() => {
    if (!cases.length) return;
    const k = 'lf.lwDayNotified.' + today(); if (localStorage.getItem(k)) return;
    try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
    const late = worksRows.filter((x) => x.state === 'late');
    if (late.length) push('work', late.map((x) => ({ id: 'late_' + x.c.id, t: `متابعة متأخرة: ${caseTitle(x.c)}`, b: `متأخرة ${x.lateDays} يوم`, go: { case: x.c.id } })), { renew: true, title: (n) => `${n} أعمال إدارية متابعتها متأخرة`, go: { t: 'works' } });
    const hot = bfWatch.rows.filter((r) => r.level === 'late' || r.level === 'red' || r.why === 'age');
    if (hot.length) push('bf', hot.map((r) => ({ id: r.id, t: `ورقة محضرين: ${r.p.opp ? (r.p.kind === 'warn' ? 'إنذار إلى ' : 'ضد ') + r.p.opp : 'لسه ما رجعتش'}`, b: paperTag(r), go: { t: 'bf' } })), { renew: true, title: (n) => `${n} ورق محضرين لسه ما رجعش`, go: { t: 'bf' } });
  }, [cases.length > 0, worksRows.length]);
  const needTasks = taskWatch(tasks, today()).need.length;
  // page → [title, icon, badge]
  const homeN = (missN || 0) + lateWorks + (bfWatch.count || 0);
  const PAGES = { home: ['الرئيسية', 'house', homeN], sess: ['القضايا والجلسات', 'scale'], works: ['الأعمال الإدارية', 'landmark'], tasks: ['مهامي', 'list-checks', needTasks], bf: ['المحضرين', 'mailbox'], poas: ['التوكيلات', 'stamp'], arch: ['الحفظ', 'archive', archOut], clients: ['الموكلين', 'users'], companies: ['الشركات', 'building-2'],
    new: ['مصروف جديد', 'circle-plus'], reqs: ['طلباتي', 'inbox', rejected.length], stmt: ['كشف حسابي', 'file-text'], cust: ['العهدة والتسوية', 'hand-coins'], att: ['حضوري وإجازاتي', 'calendar-days'], rep: ['تقريري', 'chart-column'], acct: ['حسابي', 'user-round'] };
  const sumBadge = (keys) => { let n = 0; for (const k of keys) { const b = PAGES[k][2]; if (b === '!') return '!'; n += b || 0; } return n; };
  const DOORS = DOOR_LIST.map(([name, icon, keys]) => ({ name, icon, sections: DOOR_GROUPS[name], items: keys.filter((k) => desk || k !== 'new').map((k) => [k, ...PAGES[k]]), badge: sumBadge(keys) }));
  const cur = DOOR_OF[tab] ? tab : 'home';
  const pageDoor = DOORS.find((d) => d.name === DOOR_OF[cur]);
  const door = (landing && DOORS.find((d) => d.name === landing)) || pageDoor;
  // like the office app: a door with several pages opens an icon surface to pick from; «اليوم» goes straight home
  const openDoor = (d) => {
    if (d.name === 'الرئيسية') return go('home');
    if (d.items.length < 2) return go(d.items[0][0]);
    setLanding(d.name);
    try { document.querySelector('.main')?.scrollTo(0, 0); scrollTo(0, 0); } catch { /* ignore */ }
  };
  const RED = new Set(['tasks', 'reqs', 'sess', 'works']); // red dot: waiting for him; the rest green (for his information)
  const surface = landing && <DoorSurface door={door} open={go} red={RED} at={3} />;
  const homeDoors = DOORS.map((d) => ({ ...d, items: d.items.filter((x) => x[0] !== 'home') })).filter((d) => d.items.length);
  const badgeOf = (b) => (typeof b === 'string' ? b : toArDigits(b));
  const newForm = <NewExpense extraEnts={extraEnts} reqs={reqs} rows={rows} preset={preset} />;
  const pages = {
    clients: <LawyerClients phones={phones} myClients={myClients} cases={cases} poas={poas} archive={archive} onAdd={() => setAddCl('person')} onOpen={setClientId} onEdit={(ent) => setAddCl({ editEnt: ent })} />,
    companies: <LawyerCompanies companies={companies} phones={phones} myClients={myClients} cases={cases} onAdd={() => setAddCl('company')} onOpen={setClientId} onEdit={(ent) => setAddCl({ editEnt: ent })} />,
    home: <DayHome doors={homeDoors} desk={desk} red={RED} rows={rows} reqs={reqs} checks={checks} fixes={fixes} leaves={leaves} outs={outs} go={go} onQuick={quick} onEdit={setEdit} onOpenCase={setOpenCase} onExp={sessExp}
      mine={mine} allSessions={sessions} cases={cases} edits={edits} tasks={tasks} missN={missN} archLate={archLate} todayCourts={todayCourts} works={worksRows} papers={bfWatch} />,
    new: newForm,
    reqs: <MyRequests key={reqFilter} initial={reqFilter} reqs={reqs} onEdit={setEdit} />,
    stmt: <MyStatement rows={rows} />,
    cust: <><CustodyForm bal={bal} /><SettleCard rows={rows} reqs={reqs} /></>,
    tasks: <TasksCard tasks={tasks} all cases={cases} sessions={sessions} onOpenCase={setOpenCase} />,
    works: <LawyerWorks cases={cases} sessions={sessions} extraEnts={extraEnts} poas={poas} onOpenCase={setOpenCase} onNeedFiles={needF} />,
    bf: <LawyerBailiffs papers={bailiffs} err={bfErr} cases={cases} />,
    rep: <MyReport data={{ cases, sessions, reqs, rows: rows || [], checks, fixes, leaves }} />,
    sess: <MySessions extraEnts={extraEnts} sessions={sessions} all={sessions} cases={cases} edits={edits} onExp={sessExp} me={me} archive={archive} boxes={boxes} poas={poas} onNeedFiles={needF} />,
    arch: <LawyerArchive archive={archive} />,
    poas: <LawyerPoas poas={poas} cases={cases} />,
    att: <MyAttendance checks={checks} fixes={fixes} leaves={leaves} slips={slips} reqs={reqs} rows={rows} />,
    acct: <><DisplayPrefs /><Account /></>,
  };
  const editModal = edit && <Modal title="تعديل الطلب" onClose={() => setEdit(null)}><NewExpense req={edit} extraEnts={extraEnts} reqs={reqs} rows={rows} onDone={() => setEdit(null)} /></Modal>;
  const addClModal = addCl && <NewClientModal editEnt={(addCl && addCl.editEnt) || null} initType={addCl === 'company' ? 'company' : 'person'} onClose={() => setAddCl(false)} />;
  const palPages = ['home', 'sess', 'works', 'tasks', 'bf', 'poas', 'arch', 'reqs', 'stmt', 'cust', 'att', 'rep'].map((k) => [k, PAGES[k][0], PAGES[k][1]]);
  const palData = { cases, sessions, poas, archive, phones };
  const searchModals = (<>
    {pal && <SearchPalette data={palData} pages={palPages} go={go} onCase={setOpenCase} onClient={setClientId} onPoa={(id) => setPoaView(poas.find((x) => x.id === id) || null)} onFile={(id) => setFileView(archive.find((x) => x.id === id) || null)} onClose={() => setPal(false)} />}
    {clientId && <ClientCard id={clientId} data={palData} onCase={setOpenCase} onClose={() => setClientId(null)} onEdit={(cid) => { const en = idx.ent[cid]; setClientId(null); setAddCl({ editEnt: { id: cid, name: en?.name || '', type: en?.type || 'person', phone: phones[cid] || '', ...(en?.type === 'company' ? { company: companies[cid] || {} } : {}) } }); }} />}
    {poaView && <PoaCard p={poaView} onClose={() => setPoaView(null)} />}
    {fileView && <FileCard f={fileView} onClose={() => setFileView(null)} />}
  </>);
  // from any file: an expense on it (the form opens with the client and the file filled in) or a task tied to it
  const fileExpense = (c) => { setOpenCase(null); setPreset({ cc: c.cc, st: `${caseTitle(c)}${c.court ? ' — ' + c.court : ''}`, k: Date.now() }); go('new'); };
  const fileTask = (c) => { setOpenCase(null); setTaskFor(c.id); };
  const caseModal = (<>{openCase && <CaseFile id={openCase} cases={cases} sessions={sessions} edits={edits} extraEnts={extraEnts} archive={archive} boxes={boxes} poas={poas} onClose={() => setOpenCase(null)} onExpense={fileExpense} onTask={fileTask} />}
    {taskFor && <TaskForm x={null} preset={{ caseId: taskFor }} cases={cases} onClose={() => setTaskFor(null)} />}</>);
  const updBar = <UpdateBanner />;
  // on a page: a way back to its door's icons
  // the phone's back button: a page → its door's icons (or home when the door has one page); the icons → home
  useBack(!landing && cur !== 'home', () => (pageDoor.items.length > 1 ? openDoor(pageDoor) : go('home')));
  useBack(!!landing, () => go('home'));
  const subRow = !landing && cur !== 'home' && pageDoor.items.length > 1 && <div class="sub back"><button class="bk" onClick={() => openDoor(pageDoor)}><Icon name="arrow-right" size={16} />{pageDoor.name}</button><span class="crumb">{PAGES[cur][0]}</span></div>;

  if (desk) {
    return (<OpenCaseCtx.Provider value={setOpenCase}>
      <div class="shell topnav lw">
        <header class="tn">
          <div class="tn-brand">{logo ? <img src={logo} alt="" /> : <span class="logo">م</span>}<span><b>{APP_NAME}</b></span></div>
          <nav class="tn-tabs">
            {DOORS.map((d) => <button key={d.name} aria-current={d === door} onClick={() => openDoor(d)}>{d.name}{d.badge ? <span class="badge">{badgeOf(d.badge)}</span> : null}</button>)}
          </nav>
          <TopEnd bell={bell('tn-ic')} name={me.name} onSearch={() => setPal(true)} onSignOut={() => auth.signOut()} switchLabel="واجهة الإدارة" onSwitch={app.deputy ? () => app.switchView('admin') : null} />
        </header>
        {subRow}
        <main class="main">
          {cur !== 'home' && !landing && <div class="topbar"><h1>{PAGES[cur][0]}</h1><div class="sp" /><span class="tag" style={{ fontSize: 14 }}>عهدتك <b class="num">{rows ? money(bal) : '…'}</b></span></div>}
          <div class={'page page-in' + (['new', 'cust', 'acct'].includes(cur) ? ' narrow' : '')} key={landing || cur} style={cur === 'home' ? { paddingTop: 22 } : undefined}><QuotaBar />{updBar}{lateBar}{surface || pages[cur]}</div>
        </main>
        {editModal}{addClModal}{caseModal}{searchModals}
      </div>
    </OpenCaseCtx.Provider>);
  }
  // phone: الرئيسية / القضايا / + / الحسابات / أنا
  const TABS = [['home', 'الرئيسية', 'house'], ['sess', 'القضايا', 'scale', missN], ['new', '', 'plus'], ['reqs', 'الحسابات', 'wallet', rejected.length], ['att', 'الإعدادات', 'settings']];
  const on = (k) => (k === 'new' ? cur === 'new' && !landing : landing ? landing === DOOR_OF[k] : cur !== 'new' && DOOR_OF[cur] === DOOR_OF[k]);
  return (<OpenCaseCtx.Provider value={setOpenCase}>
    <div class="mob">
      <div class="msb" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><div style={{ flex: 1, minWidth: 0 }}><SearchTrigger onOpen={() => setPal(true)} /></div>{bell('icbtn')}<UpdateButton cls="icbtn" label={false} /><FontQuick /></div>
      {cur === 'home' || landing ? null : (
        <header style={{ paddingBottom: 14 }}>
          <div class="row" style={{ justifyContent: 'space-between' }}>
            <b style={{ fontSize: 17 }}>{PAGES[cur][0]}</b>
            <span class="fixed" style={{ fontSize: 13, opacity: .9 }}>عهدتك <b class="num">{rows ? money(bal) : '…'}</b></span>
          </div>
        </header>
      )}
      {subRow}
      <div class={'body page-in' + (cur === 'home' && !landing ? ' home' : '')} key={landing || cur}><QuotaBar />{updBar}{lateBar}{surface || pages[cur]}</div>
      <nav class="tabbar"><div>{TABS.map(([k, l, ic, b]) => k === 'new'
        ? <button key={k} class="plus" aria-label="مصروف جديد" aria-current={on(k)} onClick={() => go('new')}><span><Icon name="plus" /></span></button>
        : <button key={k} aria-current={on(k)} onClick={() => openDoor(DOORS.find((d) => d.name === DOOR_OF[k]))}><Icon name={ic} />{l}{b ? <span class="badge">{badgeOf(b)}</span> : null}</button>)}</div></nav>
      {editModal}{addClModal}{caseModal}{searchModals}
    </div>
  </OpenCaseCtx.Provider>);
}

/** Why the day chosen for an expense is not an ordinary work day for this lawyer (so it won't count as a work day on its own). */
function offWhy(d, me, settings) {
  const hol = (settings?.holidays || []).find((x) => x.d === d);
  const off = !(me.workDays || DEFAULT_WORKDAYS).includes(weekday(d));
  if (!hol && !off) return '';
  return `${hol ? `التاريخ ده إجازة رسمية (${hol.name})` : `التاريخ ده يوم ${DAY_NAMES[weekday(d)]}، مش من أيام شغلك`}. المصروف هيتسجل ويتراجع عادي، بس اليوم ماهيتحسبش يوم شغل إلا لو صاحب المكتب وافق عليه.`;
}
function NewExpense({ req, onDone, reqs = [], rows = [], preset, noShortcuts, extraEnts = [] }) {
  const { db, me, user, lists: L0, idx, settings } = useApp();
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
      {offWhy(d, me, settings) && <div class="alert amber"><Icon name="flag" />{offWhy(d, me, settings)}</div>}
      {dup && <DupBox dup={dup} who="إنت" onYes={() => save(null, true)} onNo={() => setDup(null)} />}
      {!dup && <button class="btn pri" disabled={busy} style={{ minHeight: 48, fontSize: 16 }}>{busy ? 'لحظة…' : req ? 'ابعت التعديل' : 'ابعت للمراجعة'}</button>}
    </form>
  );
}

function MyRequests({ reqs, onEdit, initial = 'all' }) {
  const { db, idx } = useApp();
  const [f, setF] = useState(initial);
  const [sdir, setSdir] = useSortDir('myRequests');
  const list = byDir(reqs.filter((r) => f === 'all' || r.status === f || (f === 'approved' && r.status === 'paid')).sort((a, b) => (b.upd || b.ts) - (a.upd || a.ts)).slice(0, 100), sdir);
  const label = { pending: ['قيد المراجعة', 'amber'], approved: ['تم اعتماده', 'green'], paid: ['تم صرفها', 'green'], rejected: ['تم رفضه', 'red'] };
  return (<>
    <div class="row" style={{ justifyContent: 'space-between' }}><div class="seg" style={{ justifySelf: 'start' }}>{[['all', 'الكل'], ['pending', 'قيد المراجعة'], ['approved', 'تم اعتمادها'], ['rejected', 'تم رفضها']].map(([k, l]) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}</div><SortToggle value={sdir} onChange={setSdir} /></div>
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
  const [sdir, setSdir] = useSortDir('myStatement');
  const st = useMemo(() => (rows ? statement(rows, () => true, { from, to: today() }) : null), [rows, from]);
  if (!st) return <Empty>جاري التحميل…</Empty>;
  const opening = <div class="row" style={{ padding: '10px 14px', justifyContent: 'space-between', borderTop: sdir === 'desc' ? '1px solid var(--line)' : 0 }}><span class="fixed mute">رصيد أول المدة</span><Money v={st.opening} sign /></div>;
  return (<>
    <div class="row" style={{ alignItems: 'flex-end' }}><label class="f"><span>من تاريخ</span><DateInput value={from} onInput={(e) => setFrom(e.target.value)} /></label><SortToggle value={sdir} onChange={setSdir} /></div>
    <div class="figs" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
      <div class="fig"><span>استلمت</span><b class="inc"><Money v={st.totalIn} /></b></div>
      <div class="fig"><span>صرفت</span><b class="exp"><Money v={st.totalOut} /></b></div>
    </div>
    <div class="card" style={{ padding: 0 }}>
      {sdir === 'asc' && opening}
      {byDir(st.rows, sdir, 'asc').map((r) => { const ana = idx.ana[r.ana]; return (
        <div key={r.id} class="row" style={{ padding: '10px 14px', borderTop: '1px solid var(--line)', justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <span class="fixed row" style={{ gap: 8, flexWrap: 'nowrap', minWidth: 0 }}><Tile icon={+r.i ? 'wallet' : ana?.icon} color={+r.i ? '#0a7a55' : ana?.color} size={28} /><span style={{ minWidth: 0 }}><b style={{ fontSize: 14 }}>{+r.i ? 'استلام عهدة' : ana?.name}</b><br /><small class="mute">{fmtDate(r.d)} · {idx.ent[r.cc]?.type === 'office' ? 'المكتب' : idx.ent[r.cc]?.name}{r.st ? ' · ' + r.st : ''}</small></span></span>
          <span class="fixed" style={{ textAlign: 'end' }}><b><Money v={+r.i ? r.i : -r.o} sign /></b><br /><small class="mute num">{money(r.bal)}</small></span>
        </div>); })}
      {sdir === 'desc' && opening}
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
    e.preventDefault(); if (!strongLawyerCode(n1)) return toast(`الكود الجديد لازم يكون ${LAWYER_CODE_MIN} أرقام على الأقل`); if (n1 !== n2) return toast('الكودين مش زي بعض');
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
    <div class="row"><button class="btn bad" onClick={() => auth.signOut()}>خروج</button></div>
  </>);
}

/** A lawyer proposes a client/company — a new one, or an EDIT of an existing one (editEnt). Either way it waits for the office to approve the data. */
export function NewClientModal({ onClose, onDone, initType = 'person', editEnt = null }) {
  const { db, me, user, lists } = useApp();
  const isEdit = !!editEnt;
  const co0 = editEnt?.company || {};
  const [name, setName] = useState(editEnt?.name || ''), [type, setType] = useState(editEnt?.type || initType);
  const [phone, setPhone] = useState(editEnt?.phone || ''), [note, setNote] = useState(co0.notes || '');
  const [regNo, setRegNo] = useState(co0.reg?.no || ''), [regOffice, setRegOffice] = useState(co0.reg?.office || ''), [regDate, setRegDate] = useState(co0.reg?.date || ''), [rep, setRep] = useState('');
  const save = async () => {
    const n = name.trim(); if (n.length < 3) return toast(type === 'company' ? 'اكتب اسم الشركة كامل' : 'اكتب اسم الموكل كامل');
    let id;
    if (isEdit) { id = editEnt.id; } else {
      const k = n.replace(/\s+/g, ' ');
      const same = lists.entities.find((e) => !e.off && !e.mergedInto && e.name.replace(/\s+/g, ' ') === k);
      if (same) { toast('الاسم ده موجود، اخترناه'); return onDone ? onDone(same.id) : onClose(); }
      id = 'e' + Date.now().toString(36);
    }
    const payload = { id, name: n, type, uid: user.uid, h: me.h, phone: phone.trim(), note: note.trim() };
    if (type === 'company') {
      const company = {};
      if (regNo.trim() || regOffice.trim() || regDate) company.reg = { no: regNo.trim(), office: regOffice.trim(), date: regDate || '' };
      const notes = [note.trim(), rep.trim() ? 'الممثل القانوني: ' + rep.trim() : ''].filter(Boolean).join('\n');
      if (notes) company.notes = notes;
      if (Object.keys(company).length) payload.company = company;
    }
    const okMsg = isEdit ? 'اتبعت التعديلات للمكتب للاعتماد' : 'اتضاف، وهيتراجع من المكتب';
    if (await run(() => db.proposeClient(payload), okMsg)) { onDone ? onDone(id) : onClose(); }
  };
  const noun = type === 'company' ? 'الشركة' : 'الموكل';
  return (
    <Modal title={isEdit ? `تعديل بيانات ${noun}` : (type === 'company' ? 'شركة جديدة' : 'موكل جديد')} onClose={onClose}>
      <div class="form">
        <Field label="الاسم بالكامل"><input value={name} onInput={(e) => setName(e.target.value)} autofocus /></Field>
        {!isEdit && <Field label="النوع"><div class="seg"><button type="button" aria-pressed={type === 'person'} onClick={() => setType('person')}>شخص</button><button type="button" aria-pressed={type === 'company'} onClick={() => setType('company')}>شركة</button></div></Field>}
        <Field label="تليفون"><input value={phone} inputmode="tel" onInput={(e) => setPhone(e.target.value)} /></Field>
        {type === 'company' && <>
          <Field label="رقم السجل التجاري"><input value={regNo} onInput={(e) => setRegNo(e.target.value)} /></Field>
          <Field label="مكتب السجل"><input value={regOffice} onInput={(e) => setRegOffice(e.target.value)} /></Field>
          <Field label="تاريخ القيد في السجل التجاري"><input type="date" value={regDate} onInput={(e) => setRegDate(e.target.value)} /></Field>
          <Field label="الممثل القانوني"><input value={rep} list="client-names" onInput={(e) => setRep(e.target.value)} placeholder={co0.notes ? 'موجود في الملاحظات' : 'اختر من الموكلين أو اكتب الاسم'} /></Field>
          <datalist id="client-names">{(lists.entities || []).filter((e) => e.type !== 'company' && e.type !== 'office' && !e.off && !e.mergedInto).map((e) => <option key={e.id} value={e.name} />)}</datalist>
        </>}
        <Field label="ملاحظات"><textarea value={note} onInput={(e) => setNote(e.target.value)} /></Field>
        <small class="mute">{isEdit ? 'التعديلات هتتبعت للمكتب للاعتماد.' : 'تقدر تسجل عليه مصاريف وقضايا على طول. المكتب هيراجع كل البيانات ويعتمدها.'}</small>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>{isEdit ? 'حفظ التعديل' : 'إضافة'}</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

/** Running cases / POAs / archive files per client — same counts the office screen shows. */
function clientCounts(cases = [], poas = [], archive = []) {
  const o = {}; const at = (id) => (o[id] ||= { cases: 0, poas: 0, files: 0 });
  for (const c of cases) if (!c.pending && !c.closed && c.cc) at(c.cc).cases++;
  for (const p of poas) for (const id of new Set(p.ccs || [])) at(id).poas++;
  for (const f of archive) if (f.cc) at(f.cc).files++;
  return o;
}
const dashCell = <span class="mute">—</span>;

/** The lawyer's الموكلين screen — same table formatting as the office, plus add-with-data (waits for the office). */
export function LawyerClients({ phones = {}, myClients = [], cases = [], poas = [], archive = [], onAdd, onOpen, onEdit }) {
  const { lists } = useApp();
  const [q, setQ] = useState(''); const [lim, setLim] = useState(150);
  const counts = useMemo(() => clientCounts(cases, poas, archive), [cases, poas, archive]);
  const pend = (myClients || []).filter((x) => x.status === 'pending' && x.type !== 'company');
  const list = useMemo(() => { const k = loose(q); return (lists.entities || []).filter((e) => (e.type !== 'company' || e.noFile || e.partner) && e.type !== 'office' && !e.off && !e.mergedInto && e.id !== lists.officeCc && (!k || loose(e.name).includes(k) || (phones[e.id] || '').includes(q))).sort((a, b) => a.name.localeCompare(b.name, 'ar')); }, [lists, q, phones]);
  return (
    <div class="page">
      {pend.length > 0 && <div class="card" style={{ border: '1px solid #ef9f27' }}><b><Icon name="clock" /> مستني اعتماد المكتب ({toArDigits(pend.length)})</b>{pend.map((x) => <div key={x.id} class="mute" style={{ fontSize: 13 }}>{x.name}</div>)}</div>}
      <div class="card row">
        <input placeholder="دوّر بالاسم أو التليفون" value={q} onInput={(e) => setQ(e.target.value)} style={{ flex: '2 1 240px' }} />
        <button class="btn pri fixed" onClick={onAdd}><Icon name="user-plus" />موكل جديد</button>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>الموكل</th><th>التليفون</th><th class="n">قضايا شغالة</th><th class="n">توكيلات</th><th class="n">ملفات حفظ</th><th></th></tr></thead>
          <tbody>{list.slice(0, lim).map((e) => { const n = counts[e.id] || {}; return (
            <tr key={e.id} class="click" onClick={() => onOpen && onOpen(e.id)}>
              <td><span class="cell-main"><span class="tag">{ENT_TYPES[e.type]}</span>{e.name}</span></td>
              <td class="num">{phones[e.id] || dashCell}</td>
              <td class="n">{n.cases ? toArDigits(n.cases) : dashCell}</td><td class="n">{n.poas ? toArDigits(n.poas) : dashCell}</td><td class="n">{n.files ? toArDigits(n.files) : dashCell}</td>
              <td class="fixed">{onEdit && <button class="btn sm" title="تعديل البيانات" onClick={(ev) => { ev.stopPropagation(); onEdit({ id: e.id, name: e.name, type: e.type, phone: phones[e.id] || '' }); }}><Icon name="pencil" />تعديل</button>}</td>
            </tr>); })}
          </tbody>
        </table>
      </div>
      {list.length > lim && <button class="btn" style={{ marginTop: 8 }} onClick={() => setLim(lim + 200)}>اعرض أكتر ({toArDigits(list.length - lim)} لسه)</button>}
      {!list.length && !pend.length && <Empty>مفيش موكلين</Empty>}
    </div>
  );
}

/** The lawyer's الشركات screen — same table formatting as the office, plus add-with-data (waits for the office). */
export function LawyerCompanies({ companies = {}, phones = {}, myClients = [], cases = [], onAdd, onOpen, onEdit }) {
  const { lists } = useApp();
  const [q, setQ] = useState(''); const [lim, setLim] = useState(150);
  const live = useMemo(() => { const o = {}; for (const c of cases) if (!c.pending && !c.closed && c.cc) o[c.cc] = (o[c.cc] || 0) + 1; return o; }, [cases]);
  const pend = (myClients || []).filter((x) => x.status === 'pending' && x.type === 'company');
  const list = useMemo(() => { const k = loose(q); return (lists.entities || []).filter((e) => e.type === 'company' && !e.noFile && !e.partner && !e.off && !e.mergedInto && (!k || loose(e.name).includes(k))).sort((a, b) => a.name.localeCompare(b.name, 'ar')); }, [lists, q]);
  return (
    <div class="page">
      {pend.length > 0 && <div class="card" style={{ border: '1px solid #ef9f27' }}><b><Icon name="clock" /> مستني اعتماد المكتب ({toArDigits(pend.length)})</b>{pend.map((x) => <div key={x.id} class="mute" style={{ fontSize: 13 }}>{x.name}</div>)}</div>}
      <div class="card row">
        <input placeholder="دوّر باسم الشركة" value={q} onInput={(e) => setQ(e.target.value)} style={{ flex: '2 1 240px' }} />
        <button class="btn pri fixed" onClick={onAdd}><Icon name="plus" />شركة جديدة</button>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>الشركة</th><th>الممثل القانوني</th><th>التليفون</th><th class="n">قضايا شغالة</th><th></th></tr></thead>
          <tbody>{list.slice(0, lim).map((e) => { const co = companies[e.id] || {}; const rep = legalReps(co, today())[0]; return (
            <tr key={e.id} class="click" onClick={() => onOpen && onOpen(e.id)}>
              <td><span class="cell-main"><span class="tag">{ENT_TYPES.company}</span>{e.name}</span></td>
              <td>{rep ? rep.name : dashCell}</td>
              <td class="num">{phones[e.id] || dashCell}</td>
              <td class="n">{live[e.id] ? toArDigits(live[e.id]) : dashCell}</td>
              <td class="fixed">{onEdit && <button class="btn sm" title="تعديل البيانات" onClick={(ev) => { ev.stopPropagation(); onEdit({ id: e.id, name: e.name, type: 'company', phone: phones[e.id] || '', company: co }); }}><Icon name="pencil" />تعديل</button>}</td>
            </tr>); })}
          </tbody>
        </table>
      </div>
      {list.length > lim && <button class="btn" style={{ marginTop: 8 }} onClick={() => setLim(lim + 200)}>اعرض أكتر ({toArDigits(list.length - lim)} لسه)</button>}
      {!list.length && !pend.length && <Empty>مفيش شركات</Empty>}
    </div>
  );
}
