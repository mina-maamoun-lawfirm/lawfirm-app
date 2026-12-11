import { OpenCaseCtx } from '../caseLink.jsx';
import { useSessionsFeed } from '../sessionsFeed.js';
import { h, Fragment } from 'preact';
import { QuotaBar } from '../QuotaBar.jsx';
import { UpdateBanner } from '../updates.jsx';
import { TopEnd } from '../TopBar.jsx';
const SHORT = { 'الموظفون والمرتبات': 'الموظفين', 'التقارير والإحصائيات': 'التقارير', 'الخزينة والحسابات': 'الحسابات', 'حساباتي الخاصة': 'حساباتي' }; // one-line names on the top bar
import { Partners } from './Partners.jsx';
import { Taxes } from './Taxes.jsx';
import { quarters, monthlyWatch, MONTHLY_DEFAULTS } from '../../core/vat.js';
import { setSeal } from './common.jsx';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { aliasMap, aliasRows } from '../../core/merge.js';
import { DoorSurface } from './HomeGrid.jsx';
import { useApp, Icon, useLocal, toast } from '../kit.jsx';
import { allBalances, treasuryCheck, holderAlerts, feeAlerts, TREASURY } from '../../core/calc.js';
import { billAlerts } from '../../core/recurring.js';
import { today, toArDigits, fmtDate, money } from '../format.js';
import { isElectron, isAndroid, setNotifyRoute } from '../platform.js';
import { useInbox, push, Bell } from '../Inbox.jsx';
import { KINDS, newDecisions, decisionMarks } from '../../core/inbox.js';
import { worksWatch } from '../../core/lawyerWork.js';
import { taskWatch } from '../../core/tasks.js';
import { AdminMobile } from './AdminMobile.jsx';
import { Dashboard } from './Dashboard.jsx';
import { Requests } from './Requests.jsx';
import { Ledger } from './Ledger.jsx';
import { Holders } from './Holders.jsx';
import { Clients } from './Clients.jsx';
import { Companies, dueText } from './Companies.jsx';
import { companyWatch } from '../../core/companies.js';
import { paperWatch, paperTag, bailiffOpts } from '../../core/bailiffs.js';
import { Bailiffs } from './Bailiffs.jsx';
import { Portal } from './Portal.jsx';
import { usePortalSync } from './portalSync.js';
import { usePartnerSync } from './partnerSync.js';
import { heldDecisions } from '../../core/portal.js';
import { Fees } from './Fees.jsx';
import { Reports } from './Reports.jsx';
import { Books } from './Books.jsx';
import { Bills } from './Bills.jsx';
import { Profit } from './Profit.jsx';
import { Monthly } from './Monthly.jsx';
import { Staff } from './Staff.jsx';
import { Tasks } from './Tasks.jsx';
import { clientMsgCount } from './Cases.jsx';
import { SessionsPage, DonePage, CasesPage, FollowPage, LawyersPage, WorksPage, CaseFilePage } from './CasePages.jsx';
import { caseCards } from '../../core/casecards.js';
import { Archive, Poas } from './Archive.jsx';
import { overdueOut } from '../../core/archive.js';
import { archSettings } from '../ArchiveParts.jsx';
import { Statements } from './Statements.jsx';
import { openDeadlines, caseTitle, addDays, courtSessions } from '../../core/cases.js';
import { toRecord } from '../../core/legal.js';
import { casesWithoutNext } from '../../core/agenda.js';
import { markPending } from '../../core/edits.js';
import { overLimit, lastStatement, unsnoozed } from '../../core/monthly.js';
import { SettingsPage, settingsPages, PastSessionsSwitch } from './Settings.jsx';
const SET_KEYS = ['office', 'lists', 'legal', 'timing', 'users', 'data', 'audit'];
// one stable component per settings page (made once, so a page keeps its state between renders)
const SET_P = Object.fromEntries(SET_KEYS.map((k) => ['set_' + k, () => <SettingsPage k={k} />]));
import { SearchPalette } from './SearchPalette.jsx';
import { runDailyBackup } from './backup.js';
import { APP_NAME } from '../Login.jsx';

export const AdminCtx = { current: null };
export function AdminApp() {
  const app = useApp();
  const { db, can, isOwner, lists, settings, me, auth } = app;
  const [rawRows, setRows] = useState(null);
  // money moves of a merged client count on the one it was merged into
  const alias = useMemo(() => aliasMap(lists?.entities), [lists]);
  const rows = useMemo(() => aliasRows(rawRows, alias), [rawRows, alias]);
  const [requests, setRequests] = useState([]);
  const [bills, setBills] = useState([]);
  const [stMarks, setStMarks] = useState({}), [closings, setClosings] = useState({});
  const [leaves, setLeaves] = useState([]);
  const [tasks, setTasks] = useState(null); // for the notification center only
  const [cases, setCases] = useState([]), [sessionsRaw, setSessions] = useState([]), [newClients, setNewClients] = useState([]), [edits, setEdits] = useState([]);
  const sessions = useMemo(() => markPending(sessionsRaw, edits), [sessionsRaw, edits]); // a session whose decision waits for approval is not «missing a decision»
  const [archive, setArchive] = useState([]), [boxes, setBoxes] = useState([]), [poas, setPoas] = useState([]);
  const [fees, setFees] = useState([]);
  const [users, setUsers] = useState([]);
  const [phones, setPhones] = useState({});
  const [companies, setCompanies] = useState({}), [companiesErr, setCompaniesErr] = useState('');
  const [bailiffs, setBailiffs] = useState({}), [bailiffsErr, setBailiffsErr] = useState('');
  const [portalUsers, setPortalUsers] = useState([]);
  // partner offices (owner only): their settings, their logins, and the copies already written (fingerprints)
  // VAT invoices/returns and monthly chores (owner only): undefined while loading, monthly null = never saved
  const [vat, setVat] = useState(undefined), [monthly, setMonthly] = useState(undefined);
  const [partners, setPartners] = useState(null), [partnerUsers, setPartnerUsers] = useState([]), [partnerViews, setPartnerViews] = useState({});
  const [ld, setLd] = useState({}); // which collections have arrived at least once (an empty list before that must never be copied to a client)
  const got = (k, f) => (v) => { f(v); setLd((x) => (x[k] ? x : { ...x, [k]: 1 })); };
  const [page, setPage] = useLocal('page', 'dash');
  const [caseFileId, setCaseFileId] = useState(null);
  const [landing, setLanding] = useState(null); // name of the door whose icon surface is showing (instead of a page)
  const go = (p) => { setCaseFileId(null); setLanding(null); setPage(p); };
  const [stSnooze, setStSnooze] = useLocal('stmtSnooze', {}); // {client: the day his unsent spending started} — put off until he is sent a statement
  const seenReq = useRef(null);

  db.setActor({ uid: app.user.uid, name: me?.name || '' });
  const inbox = useInbox(db, app.user.uid); // before any notification below, so each one is kept in the center
  const [navKey, setNavKey] = useState(0);
  const seeLedger = can('ledger_view') || can('approve') || can('custody') || can('fees');
  useEffect(() => {
    const offs = [];
    if (seeLedger) offs.push(db.watchLedger(setRows, (e) => toast('مش قادر أقرا الحركات: ' + e.message)));
    // requests: every one still waiting + the last 4 months (older ones are already movements in the ledger)
    if (can('approve') || can('custody')) offs.push(db.watchRecentRequests(setRequests, () => {}, Date.now() - 120 * 864e5));
    if (can('fees')) offs.push(db.watchFees(got('fees', setFees), () => {}));
    if (can('ledger_view')) offs.push(db.watchBills(setBills, () => {}));
    if (can('ledger_view')) offs.push(db.watchAllStmtMarks(setStMarks, () => {}), db.watchClosings(setClosings, () => {}));
    if (can('payroll')) offs.push(db.watchLeaves(setLeaves, () => {}));
    if (can('tasks')) offs.push(db.watchTasks(setTasks, () => {}));
    if (can('cases')) offs.push(db.watchCases(got('cases', setCases), () => {}), db.watchCaseEdits(setEdits, () => {}));
    if (can('clients') || can('approve')) offs.push(db.watchNewClients(setNewClients, () => {}));
    if (can('cases')) offs.push(db.watchArchive(setArchive, () => {}), db.watchBoxes(setBoxes, () => {}));
    if (can('cases') || can('clients')) offs.push(db.watchPoas(setPoas, () => {}));
    if (can('clients') || can('cases') || can('settings') || can('reports')) offs.push(db.watchCompanies((m) => { setCompanies(m); setCompaniesErr(''); setLd((x) => (x.co ? x : { ...x, co: 1 })); }, (e) => setCompaniesErr(e?.code || 'error')));
    if (can('cases') || can('clients')) offs.push(db.watchPortalUsers(got('pu', setPortalUsers), () => {}));
    if (isOwner) offs.push(db.watchPartners(setPartners, () => setPartners({})), db.watchPartnerUsers(setPartnerUsers, () => {}), db.watchVat(setVat, () => setVat({})), db.watchMonthly(setMonthly, () => setMonthly(null)));
    // papers still with the bailiffs + those handed in the last 2 months
    if (can('cases')) offs.push(db.watchRecentBailiffs((m) => { setBailiffs(m); setBailiffsErr(''); }, (e) => setBailiffsErr(e?.code || 'error'), addDays(today(), -60)));
    if (can('users')) offs.push(db.watchUsers(setUsers, () => {}));
    if (seeLedger) offs.push(db.watchPhones(setPhones, () => {}));
    return () => offs.forEach((f) => f && f());
  }, [db, seeLedger, isOwner, me]);

  // sessions: recent + upcoming + undecided, plus the whole history of the open case file and of the cases clients follow
  const windowed = settings.sessWindow === 1;
  const portalCaseIds = useMemo(() => { const ccs = new Set(portalUsers.filter((u) => u.on !== false).map((u) => u.cc)); return cases.filter((c) => c.portal === true && ccs.has(c.cc)).map((c) => c.id); }, [portalUsers, cases]);
  // a partner office with a login follows its clients' cases: their whole history is read too
  const partnerCaseIds = useMemo(() => { if (!partners) return []; const ccs = new Set(Object.entries(partners).filter(([pid]) => partnerUsers.some((u) => u.pid === pid && u.on !== false)).flatMap(([, p]) => p.clients || [])); return ccs.size ? cases.filter((c) => ccs.has(c.cc) && !c.pending).map((c) => c.id) : []; }, [partners, partnerUsers, cases]);
  useEffect(() => { if (!isOwner || !partners) return; const ids = Object.keys(partners); const offs = ids.map((pid) => db.watchPartnerView(pid, (v) => setPartnerViews((x) => ({ ...x, [pid]: v || {} })), () => {})); return () => offs.forEach((f) => f && f()); }, [db, isOwner, Object.keys(partners || {}).join('|')]);
  const feed = useSessionsFeed(db, { on: can('cases') && !!settings._ok, windowed, full: [caseFileId, ...portalCaseIds, ...partnerCaseIds] });
  useEffect(() => { if (feed) got('sessions', setSessions)(feed); }, [feed]);
  // the stamp and signature for the client statements (read only by who prints them)
  useEffect(() => ((can('reports') || can('ledger_view') || can('settings')) ? db.watchSeal(setSeal, () => setSeal({})) : undefined), [db]);
  // once: give every case its summary from all sessions, then stop reading old sessions (only the owner does it)
  const backfill = useRef(false);
  useEffect(() => {
    if (windowed || backfill.current || !isOwner || !can('cases') || !ld.cases || !settings._ok) return;
    backfill.current = true;
    db.backfillSummaries().then((n) => console.info('case summaries', n)).catch((e) => { backfill.current = false; console.warn('summaries', e); });
  }, [windowed, isOwner, ld.cases, settings._ok]);

  // notify on new pending requests
  useEffect(() => {
    const pend = requests.filter((r) => r.status === 'pending');
    const ids = new Set(pend.map((r) => r.id));
    if (seenReq.current) {
      const fresh = pend.filter((r) => !seenReq.current.has(r.id));
      if (fresh.length) {
        const hn = (x) => lists.holders.find((y) => y.id === x.h)?.name || 'محامي';
        push('req', fresh.map((r) => ({ id: r.id, t: `طلب جديد من ${hn(r)}`, b: `${r.type === 'cust' ? 'طلب عهدة' : r.type === 'settle' ? 'طلب تسوية عهدة' : r.st || 'مصروف'} — ${toArDigits(money(r.amt))} جنيه`, go: { p: 'req' } })), { title: (n) => `${n} طلبات جديدة`, go: { p: 'req' } });
      }
    }
    seenReq.current = ids;
  }, [requests]);

  // lawyers stopped before this rule existed: hide them from the lawyer lists once
  useEffect(() => {
    if (!(isOwner || can('settings')) || !users.length) return;
    const stop = new Set(users.filter((u) => u.role === 'lawyer' && !u.active && u.h && !users.some((v) => v.h === u.h && v.active)).map((u) => u.h));
    if ([...stop].some((h_) => lists.holders.some((x) => x.id === h_ && !x.off))) db.updateLists((cur) => ({ ...cur, holders: (cur.holders || []).map((x) => (stop.has(x.id) ? { ...x, off: true } : x)) })).catch(() => {});
  }, [users.length, users.filter((u) => !u.active).length]);
  const seenLeave = useRef(null);
  useEffect(() => {
    const pend = leaves.filter((l) => l.status === 'pending');
    if (seenLeave.current) { const fresh = pend.filter((l) => !seenLeave.current.has(l.id)); if (fresh.length) push('leave', fresh.map((l) => ({ id: l.id, t: `طلب إجازة من ${lists.holders.find((x) => x.id === l.h)?.name || ''}`, b: `${fmtDate(l.from)}${l.to !== l.from ? ' → ' + fmtDate(l.to) : ''}`, go: { p: 'staff' } })), { title: (n) => `${n} طلبات إجازة جديدة`, go: { p: 'staff' } }); }
    seenLeave.current = new Set(pend.map((l) => l.id));
  }, [leaves]);

  const officeCc = lists.officeCc;
  const closed = useMemo(() => new Set((settings.closedYears || []).map(Number)), [settings.closedYears]);
  const calc = useMemo(() => {
    if (!rows) return null;
    const kinds = Object.fromEntries(lists.dirs.map((d) => [d.id, d.kind]));
    const b = allBalances(rows, officeCc);
    const check = treasuryCheck(rows, officeCc, kinds);
    const t = today();
    const al = settings.alerts || {};
    const holders = holderAlerts(rows, lists.holders.filter((x) => x.id !== TREASURY && !x.off).map((x) => x.id), { low: al.low ?? 500, staleDays: al.staleDays ?? 5, today: t });
    const caseDirs = new Set(lists.dirs.filter((d) => d.kind === 'case').map((d) => d.id));
    const fa = feeAlerts(fees, rows, (d) => caseDirs.has(d), { today: t, days: al.feeDays ?? 3 });
    const ba = billAlerts(bills, t, al.feeDays ?? 3);
    // clients whose spending since their last statement reached the limit; the reminder counts those not put off
    const mo = settings.monthly || {};
    const over = (+mo.company || +mo.person) ? overLimit(rows, lists, mo, lastStatement(stMarks, closings), { today: t, yearFrom: t.slice(0, 4) + '-01-01' }) : [];
    const monthly = unsnoozed(over, stSnooze).length;
    return { b, check, holders, kinds, caseDirs, feeAlerts: fa, billAlerts: ba, monthly, over };
  }, [rows, lists, fees, bills, settings.alerts, settings.monthly, stMarks, closings, officeCc, stSnooze]);

  // once a day: system notification for due / overdue bills and fee instalments
  useEffect(() => {
    if (!calc) return;
    const key = 'lf.dueNotified.' + today();
    let done; try { done = JSON.parse(localStorage.getItem(key) || '[]'); } catch { done = []; }
    const items = [
      ...calc.billAlerts.map((a) => ['b' + a.bill.id + a.ym, `${a.bill.name} (${a.label})`, { p: 'bills' }]),
      ...calc.feeAlerts.map((a) => ['f' + a.fee.id + a.inst.d, `${a.fee.type === 'sub' ? 'اشتراك' : 'قسط'} ${lists.entities.find((e) => e.id === a.fee.cc)?.name || ''} ${a.inst.amt}`, { p: 'fees' }]),
      ...openDeadlines(sessions, today()).filter((x) => x.left <= 3).map((x) => ['dl' + x.session.id, `آخر ميعاد ${x.name}: ${fmtDate(x.due)} — ${x.session.title || ''}`, x.session.caseId ? { case: x.session.caseId } : { p: 'follow' }]),
    ].filter(([k]) => !done.includes(k));
    if (!items.length) return;
    push('due', items.map(([id, t, g]) => ({ id, t, go: g })), { renew: true, title: (n) => `${n} مستحقات قرّبت أو اتأخرت` });
    try { localStorage.setItem(key, JSON.stringify([...done, ...items.map((x) => x[0])])); } catch { /* ignore */ }
  }, [calc, sessions]);

  // clients who just crossed the limit: one system notification each, never repeated until he is sent a statement
  useEffect(() => {
    if (!calc?.over?.length) return;
    let seen; try { seen = JSON.parse(localStorage.getItem('lf.stmtNotified') || '{}'); } catch { seen = {}; }
    const fresh = unsnoozed(calc.over, stSnooze).filter((x) => seen[x.cc] !== x.from);
    if (!fresh.length) return;
    push('over', fresh.map((x) => ({ id: x.cc + '_' + x.from, t: `مصاريف ${x.name} عدّت الحد`, b: `${toArDigits(money(x.spent))} جنيه`, go: { p: 'monthly' } })), { title: (n) => `${n} موكلين مصاريفهم عدّت الحد`, go: { p: 'monthly' } });
    try { localStorage.setItem('lf.stmtNotified', JSON.stringify({ ...seen, ...Object.fromEntries(fresh.map((x) => [x.cc, x.from])) })); } catch { /* ignore */ }
  }, [calc?.over, stSnooze]);

  // daily Excel backup (desktop only, people who can see the ledger)
  useEffect(() => {
    if (isElectron && rows && can('ledger_view')) runDailyBackup({ rows, lists, fees, settings, phones, db, isOwner }).catch((e) => console.warn('backup', e));
  }, [!!rows]);

  const pend = requests.filter((r) => r.status === 'pending');
  const portalReady = !!ld.pu && (!can('cases') || (ld.cases && ld.sessions && ld.co)) && (!(can('fees') && can('ledger_view')) || (ld.fees && !!rows));
  const ctx = { ...app, rows: rows || [], loaded: !!rows, requests, fees, bills, cases, sessions, edits, newClients, archive, boxes, poas, users, phones, companies, companiesErr, bailiffs, bailiffsErr, portalUsers, portalReady, partners, partnerUsers, partnerViews, partnerReady: isOwner && !!partners && !!ld.cases && !!ld.sessions && !!rows && (!can('fees') || !!ld.fees), calc, closed, setPage: go, caseFileId, openCase: (c) => { const id = c?.id || c || null; const doc = c?.id ? c : (cases || []).find((x) => x.id === id); setCaseFileId(id); setLanding(null); setPage(doc?.work ? 'works' : 'cases'); }, closeCase: () => setCaseFileId(null), stMarks, snoozeMonthly: () => setStSnooze(Object.fromEntries((calc?.over || []).map((x) => [x.cc, x.from]))) };
  AdminCtx.current = ctx;
  usePortalSync(ctx);
  usePartnerSync(ctx);
  const heldN = useMemo(() => portalUsers.filter((u) => u.on !== false).reduce((a, u) => a + heldDecisions({ id: u.cc }, cases, sessions).length, 0), [portalUsers, cases, sessions]);

  const pendClients = newClients.filter((x) => x.status === 'pending').length;
  const pendCases = cases.filter((x) => x.pending).length + edits.filter((e) => e.status === 'pending').length;
  const reviewEnts = can('clients') || can('settings') ? lists.entities.filter((e) => e.review).length : 0;
  const msgs = clientMsgCount(sessions, cases);
  // companies: due dates that came near and problems in the files (a legal representative missing, a power of attorney from someone whose capacity ended)
  const coWatch = useMemo(() => companyWatch(lists.entities, companies, { poas, cases, today: today(), officeCc: lists.officeCc, nameOf: (id) => lists.entities.find((e) => e.id === id)?.name || '؟' }), [lists.entities, companies, poas, cases]);
  ctx.coWatch = coWatch;
  // the quarterly VAT return due/late, and this month's chores coming or passed (owner only)
  const taxWatch = useMemo(() => { if (!isOwner) return { rets: [], chores: [], count: 0 }; const rets = vat ? quarters(vat, today()).filter((x) => x.level && x.level !== 'done') : []; const chores = monthly === undefined ? [] : monthlyWatch(monthly || { items: MONTHLY_DEFAULTS, done: {}, start: today().slice(0, 7) }, today()); return { rets, chores, count: rets.length + chores.length }; }, [isOwner, vat, monthly]);
  ctx.taxWatch = { ...taxWatch, monthlyDoc: monthly || null, defaults: MONTHLY_DEFAULTS }; ctx.vat = vat; ctx.monthly = monthly;
  useEffect(() => {
    const hot = [...taxWatch.rets.filter((x) => x.level !== 'amber').map((x) => ['vat' + x.q, `إقرار القيمة المضافة — ${x.info.label}: ${x.days < 0 ? 'متأخر' : 'آخر ميعاد ' + fmtDate(x.info.due)}`, { p: 'taxes', ls: { 'lf.taxes.tab': 'ret' } }]),
      ...taxWatch.chores.filter((x) => x.level !== 'amber').map((x) => ['mon' + x.it.id + x.ym, `${x.it.name} (${fmtDate(x.date)})`, { p: 'taxes', ls: { 'lf.taxes.tab': 'mon' } }])];
    if (!hot.length) return;
    const key = 'lf.taxNotified.' + today();
    let done; try { done = JSON.parse(localStorage.getItem(key) || '[]'); } catch { done = []; }
    const items = hot.filter(([k]) => !done.includes(k)); if (!items.length) return;
    push('tax', items.map(([id, t, g]) => ({ id, t: toArDigits(t), go: g })), { renew: true, title: (n) => `${n} مواعيد ضرايب وشغل شهري`, go: { p: 'taxes' } });
    try { localStorage.setItem(key, JSON.stringify([...done, ...items.map((x) => x[0])])); } catch { /* ignore */ }
  }, [taxWatch]);
  // once a day: a company's due date that is late or close (red) — system notification
  useEffect(() => {
    if (!coWatch.rows.length) return;
    const key = 'lf.coNotified.' + today();
    let done; try { done = JSON.parse(localStorage.getItem(key) || '[]'); } catch { done = []; }
    const items = coWatch.rows.flatMap(({ ent, dues }) => dues.filter((d) => d.level === 'late' || d.level === 'red').map((d) => ['co' + ent.id + d.key + d.date, toArDigits(`${ent.name}: ${d.label} (${dueText(d)})`), ent.id])).filter(([k]) => !done.includes(k));
    if (!items.length) return;
    push('co', items.map(([id, t, eid]) => ({ id, t, go: { p: 'companies', ss: { 'lf.openCompany': eid } } })), { renew: true, title: (n) => `${n} مواعيد شركات قرّبت أو اتأخرت`, go: { p: 'companies' } });
    try { localStorage.setItem(key, JSON.stringify([...done, ...items.map((x) => x[0])])); } catch { /* ignore */ }
  }, [coWatch]);
  // bailiffs' paper still out: lights up when a case's session is near (or passed), or when it has been out for the days typed in the settings;
  // once a day a system notification for the red ones and for the ones that just reached the days
  const bfOpts = useMemo(() => bailiffOpts(settings), [settings]);
  const bfWatch = useMemo(() => paperWatch(bailiffs, today(), bfOpts), [bailiffs, bfOpts]);
  ctx.bfWatch = bfWatch;
  useEffect(() => {
    const hot = bfWatch.rows.filter((r) => r.level === 'late' || r.level === 'red' || r.why === 'age'); if (!hot.length) return;
    const key = 'lf.bfNotified.' + today();
    let done; try { done = JSON.parse(localStorage.getItem(key) || '[]'); } catch { done = []; }
    const items = hot.map((r) => ['bf' + r.id + (r.why === 'age' ? 'age' : r.p.session), toArDigits(`${lists.entities.find((e) => e.id === r.p.cc)?.name || '؟'}${r.p.opp ? (r.p.kind === 'warn' ? ` إنذار إلى ${r.p.opp}` : ` ضد ${r.p.opp}`) : ''}: ${paperTag(r)} وورقة المحضرين لسه ما رجعتش`)]).filter(([k]) => !done.includes(k));
    if (!items.length) return;
    push('bf', items.map(([id, t]) => ({ id, t, go: { p: 'bailiffs' } })), { renew: true, title: (n) => `${n} ورق محضرين لسه ما رجعش`, go: { p: 'bailiffs' } });
    try { localStorage.setItem(key, JSON.stringify([...done, ...items.map((x) => x[0])])); } catch { /* ignore */ }
  }, [bfWatch]);
  const cardsAll = useMemo(() => caseCards(cases, sessions, today()), [cases, sessions]);
  // grouped navigation; each item: [key, label, icon, visible, badge]
  // «ما تم بالجلسات»: sessions waiting for their decision + running cases with no next session
  const recN = useMemo(() => toRecord(courtSessions(sessions, cases), today()).length + casesWithoutNext(cases, sessions, today()).length, [sessions, cases]);
  // ---- the cases, the administrative works and the rest: every one of them in the notification center too
  const hName = (h_) => lists.holders.find((x) => x.id === h_)?.name || 'محامي';
  const cName = (cc) => lists.entities.find((e) => e.id === cc)?.name || '';
  const caseById = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);
  const titleOf = (id) => { const c = caseById.get(id); return c ? caseTitle(c) : 'قضية'; };
  const prevSets = useRef({});
  // new things that came in while the program is open (proposals from the lawyers, a task finished)
  const fresh = (key, list) => { const was = prevSets.current[key]; prevSets.current[key] = new Set(list.map((x) => x.id)); return was ? list.filter((x) => !was.has(x.id)) : []; };
  useEffect(() => { if (!ld.cases || !can('cases')) return; const n = fresh('pcase', cases.filter((c) => c.pending));
    const cs = n.filter((c) => !c.work), ws = n.filter((c) => c.work);
    if (cs.length) push('case', cs.map((c) => ({ id: 'new_' + c.id, t: `قضية جديدة مقترحة: ${caseTitle(c)}`, b: [cName(c.cc), (c.lawyers || []).map(hName).join('، ')].filter(Boolean).join(' — '), go: { p: 'follow' } })), { title: (k) => `${k} قضايا جديدة مقترحة`, go: { p: 'follow' } });
    if (ws.length) push('work', ws.map((c) => ({ id: 'new_' + c.id, t: `عمل إداري جديد مقترح: ${caseTitle(c)}`, b: cName(c.cc), go: { p: 'works' } })), { title: (k) => `${k} أعمال إدارية جديدة مقترحة`, go: { p: 'works' } });
  }, [cases]);
  useEffect(() => { if (!can('cases')) return; const n = fresh('edit', edits.filter((e) => e.status === 'pending'));
    if (n.length) push('case', n.map((e) => ({ id: 'edit_' + e.id, t: `${hName(e.h)} اقترح تعديل`, b: titleOf(e.caseId), go: { p: 'follow' } })), { title: (k) => `${k} تعديلات مقترحة من المحامين`, go: { p: 'follow' } });
  }, [edits]);
  useEffect(() => { if (!(can('clients') || can('settings'))) return; const n = fresh('ncl', newClients.filter((x) => x.status === 'pending'));
    if (n.length) push('client', n.map((x) => ({ id: 'new_' + x.id, t: `موكل جديد مقترح: ${x.name || ''}`, b: x.h ? `من ${hName(x.h)}` : '', go: { p: 'clients' } })), { title: (k) => `${k} موكلين جداد مقترحين`, go: { p: 'clients' } });
  }, [newClients]);
  useEffect(() => { if (!can('cases')) return; const n = fresh('poa', poas.filter((x) => x.pending));
    if (n.length) push('files', n.map((x) => ({ id: 'poa_' + x.id, t: 'توكيل جديد مقترح', b: [x.no && 'رقم ' + x.no, cName(x.cc) || x.name].filter(Boolean).join(' — '), go: { p: 'poas' } })), { title: (k) => `${k} توكيلات جديدة مقترحة`, go: { p: 'poas' } });
  }, [poas]);
  useEffect(() => { if (!can('cases')) return; const n = fresh('arch', archive.filter((x) => x.pending));
    if (n.length) push('files', n.map((x) => ({ id: 'arch_' + x.id, t: 'ملف أرشيف جديد مقترح', b: x.name || cName(x.cc) || '', go: { p: 'archive' } })), { title: (k) => `${k} ملفات أرشيف مقترحة`, go: { p: 'archive' } });
  }, [archive]);
  useEffect(() => { if (!tasks) return; const doneNow = tasks.filter((x) => x.status === 'done'); const n = fresh('tdone', doneNow);
    if (n.length) push('task', n.filter((x) => x.by !== app.user.uid || x.h).map((x) => ({ id: 'done_' + x.id, t: `${x.name || hName(x.h)} خلّص مهمة`, b: x.title + (x.doneNote ? ` — ${x.doneNote}` : ''), go: { p: 'tasks' } })), { title: (k) => `${k} مهام خلصت`, go: { p: 'tasks' } });
  }, [tasks]);
  // decisions the lawyers recorded (not the ones he recorded himself); nothing the first time on a device
  useEffect(() => {
    if (!ld.sessions || !can('cases')) return;
    let seen = null; try { seen = JSON.parse(localStorage.getItem('lf.adm.dec') || 'null'); } catch { /* ignore */ }
    const n = newDecisions(seen, sessions).filter(({ s }) => s.doneBy && s.doneBy !== app.user.uid);
    try { localStorage.setItem('lf.adm.dec', JSON.stringify(decisionMarks(sessions))); } catch { /* ignore */ }
    if (n.length) push('dec', n.map(({ s, key }) => ({ id: key, t: `قرار جديد: ${titleOf(s.caseId)}`, b: `${String(s.decision)}${s.next ? ` — الجلسة الجاية ${fmtDate(s.next)}` : ''}${s.att || s.h ? ` (${hName(s.att || s.h)})` : ''}`, go: { case: s.caseId } })), { title: (k) => `${k} قرارات جديدة`, go: { p: 'done' } });
  }, [sessions]);
  // once a day: tomorrow's sessions, what waits for him in the cases, late works, late tasks, decisions held from the clients
  useEffect(() => {
    if (!ld.cases || !ld.sessions || !can('cases')) return;
    if (can('tasks') && !tasks) return; // wait for the tasks so they are counted the same day
    const key = 'lf.dayNotified.' + today(); if (localStorage.getItem(key)) return;
    try { localStorage.setItem(key, '1'); } catch { /* ignore */ }
    const t = today(), tm = addDays(t, 1);
    const cs = courtSessions(sessions, cases);
    const tom = cs.filter((x) => x.d === tm && x.status !== 'done');
    if (tom.length) push('sess', tom.map((x) => ({ id: x.id, t: `جلسة بكرة: ${titleOf(x.caseId)}`, b: [x.court, x.circuit && 'دائرة ' + x.circuit, hName(x.h)].filter(Boolean).join(' — '), go: { case: x.caseId } })), { title: (k) => `بكرة ${k} جلسات`, go: { p: 'sess' } });
    const rec = toRecord(cs, t).filter((x) => x.d < t).length, noNext = casesWithoutNext(cases, sessions, t).length;
    const noLaw = cardsAll.filter((x) => x.needs.some((n) => n.k === 'nolawyer')).length;
    push('case', [
      rec && { id: 'rec', t: `${rec} جلسة عدّت ومتسجلش قرارها`, go: { p: 'done' } },
      noNext && { id: 'nonext', t: `${noNext} قضية شغالة من غير جلسة جاية`, go: { p: 'done' } },
      noLaw && { id: 'nolaw', t: `${noLaw} قضية مالهاش محامي`, go: { p: 'follow' } },
      msgs && { id: 'msgs', t: `${msgs} رسالة لازم تتبعت للموكلين`, go: { p: 'follow' } },
      heldN && { id: 'held', t: `${heldN} قرار مستني تبعته لتطبيق الموكلين`, go: { p: 'portal' } },
    ], { renew: true, title: (k) => `${k} حاجات مستنياك في القضايا`, go: { p: 'follow' } });
    const lateW = worksWatch(cases, sessions, null, t).filter((x) => x.state === 'late');
    if (lateW.length) push('work', lateW.map((x) => ({ id: 'late_' + x.c.id, t: `متابعة متأخرة: ${caseTitle(x.c)}`, b: [`متأخرة ${x.lateDays} يوم`, (x.c.lawyers || []).map(hName).join('، ')].filter(Boolean).join(' — '), go: { case: x.c.id } })), { renew: true, title: (k) => `${k} أعمال إدارية متابعتها متأخرة`, go: { p: 'works' } });
    if (tasks) { const need = taskWatch(tasks, t).need; if (need.length) push('task', need.map((x) => ({ id: 'need_' + x.id, t: `مهمة ${x.due && x.due < t ? 'متأخرة' : 'النهارده'}: ${x.title}`, b: x.name || hName(x.h), go: { p: 'tasks' } })), { renew: true, title: (k) => `${k} مهام متأخرة أو النهارده`, go: { p: 'tasks' } }); }
    const lateOut = overdueOut(archive, archSettings(settings).outDays, t).length;
    if (lateOut) push('files', [{ id: 'archlate', t: `${lateOut} ملف خرج من الأرشيف وعدّى ميعاد رجوعه`, go: { p: 'archive' } }], { renew: true });
  }, [ld.cases, ld.sessions, tasks === null]);
  const GROUPS = [
    ['', [['dash', 'الرئيسية', 'layout-dashboard', true]]],
    ['الشؤون القانونية', [
      ['sess', 'الجلسات', 'calendar-days', can('cases')],
      ['done', 'ما تم بالجلسات', 'gavel', can('cases'), recN],
      ['cases', 'القضايا', 'scale', can('cases')],
      ['follow', 'المطلوب مني', 'triangle-alert', can('cases'), pendCases + openDeadlines(sessions, today()).filter((x) => x.left <= 7).length + cardsAll.filter((x) => x.needs.some((n) => n.k === 'nolawyer')).length + msgs],
      ['lawyers', 'توزيع القضايا', 'users', can('cases')],
      ['works', 'الأعمال الإدارية', 'folder-open', can('cases')],
      ['bailiffs', 'المحضرين', 'mailbox', can('cases'), bfWatch.count],
      ['tasks', 'المهام', 'list-checks', can('tasks')],
      ['clients', 'الموكلين', 'briefcase', can('ledger_view') || can('clients'), pendClients + reviewEnts],
      ['partners', 'المكاتب المتعاونة', 'handshake', isOwner],
      ['companies', 'الشركات', 'building-2', can('clients') || can('cases') || can('settings') || can('reports'), coWatch.count],
      ['portal', 'تطبيق الموكلين', 'smartphone', can('cases') || can('clients'), heldN],
      ['poas', 'دفتر التوكيلات', 'stamp', can('cases') || can('clients'), poas.filter((p) => p.pending).length],
      ['archive', 'أرشيف الملفات', 'archive', can('cases'), archive.filter((f) => f.pending).length + overdueOut(archive, archSettings(settings).outDays, today()).length],
    ]],
    ['الشؤون المالية', [
      ['req', 'طلبات المحامين', 'inbox', can('approve') || can('custody'), pend.length],
      ['ledger', 'سجل الحركات', 'list', can('ledger_view')],
      ['stmts', 'كشوف الحساب', 'file-text', can('ledger_view') || can('reports')],
      ['fees', 'الأتعاب', 'hand-coins', can('fees'), calc?.feeAlerts.length || 0],
      ['holders', 'عهد المحامين', 'users', can('ledger_view') || can('custody')],
      ['bills', 'المصاريف الثابتة', 'calendar-sync', can('ledger_view'), calc?.billAlerts.length || 0],
      ['monthly', 'مطالبة الموكلين بالمصاريف', 'calendar-check', can('ledger_view'), calc?.monthly || 0],
      ['taxes', 'الضرائب والأعمال الشهرية', 'receipt-text', isOwner, taxWatch.count],
    ]],
    ['الموارد البشرية', [['staff', 'الموظفين والمرتبات', 'id-card', can('payroll'), leaves.filter((l) => l.status === 'pending').length]]],
    ['التقارير', [
      ['reports', 'التقارير', 'chart-column', can('ledger_view')],
      ['profit', 'ربحية الموكلين', 'trending-up', isOwner || (can('profit') && can('ledger_view') && can('fees'))],
    ]],
    ['النظام', [
      ['books', 'دفاتري الخاصة', 'wallet', isOwner],
    ]],
    ['الإعدادات', settingsPages(can, isOwner).map(([k, l, ic, v]) => ['set_' + k, l, ic, v])],
  ].map(([g, items]) => [g, items.filter((x) => x[3])]).filter(([, items]) => items.length);
  const NAV = GROUPS.flatMap(([, items]) => items);
  // five doors instead of one long list; each door has its pages as a second row
  const DOORS = [
    ['الرئيسية', 'house', ['dash']],
    ['الموكلين', 'users', ['clients', 'companies', 'partners', 'portal', 'poas', 'archive']],
    ['القضايا', 'scale', ['sess', 'done', 'cases', 'follow', 'lawyers']],
    ['الإداري', 'folder-open', ['works', 'bailiffs', 'tasks']],
    ['الموظفون والمرتبات', 'id-card', ['staff']],
    ['التقارير والإحصائيات', 'chart-column', ['reports', 'profit']],
    ['الخزينة والحسابات', 'wallet', ['req', 'ledger', 'holders', 'fees', 'monthly', 'stmts', 'bills', 'taxes']],
    ['حساباتي الخاصة', 'book', ['books']],
    ['الإعدادات', 'settings', SET_KEYS.map((k) => 'set_' + k)],
  ].map(([name, icon, keys, sections]) => { const items = keys.map((k) => NAV.find((x) => x[0] === k)).filter(Boolean); return { name, icon, items, sections, badge: items.reduce((a, x) => a + (+x[4] || 0), 0) }; }).filter((d) => d.items.length);
  ctx.doors = DOORS;
  // the old single «الإعدادات» page (a saved page or an old link) opens the first settings page he can see
  const want = page === 'settings' ? (NAV.find((x) => x[0].startsWith('set_')) || [])[0] : page;
  const cur = NAV.find((x) => x[0] === want) ? want : 'dash';
  const pageDoor = DOORS.find((d) => d.items.some((x) => x[0] === cur)) || DOORS[0];
  const door = (landing && DOORS.find((d) => d.name === landing)) || pageDoor;
  // a door with several pages opens an icon surface to pick from; a door with one page goes straight to it
  const openDoor = (d) => { if (d.items.length < 2) return go(d.items[0][0]); setCaseFileId(null); setLanding(d.name); };
  const [pal, setPal] = useState(false);
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal(true); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const P = { stmts: Statements, dash: Dashboard, req: Requests, ledger: Ledger, holders: Holders, clients: Clients, companies: Companies, portal: Portal, bailiffs: Bailiffs, fees: Fees, reports: Reports, profit: Profit, bills: Bills, monthly: Monthly, staff: Staff, tasks: Tasks, sess: SessionsPage, done: DonePage, cases: CasesPage, follow: FollowPage, lawyers: LawyersPage, works: WorksPage, partners: Partners, taxes: Taxes, books: Books, ...SET_P, archive: Archive, poas: Poas }[cur];
  const logo = settings.office?.logo;
  const openById = (id) => ctx.openCase(id);
  // a tapped notification (in the center or the system one) opens its place
  const mRoute = useRef(null); ctx.mRoute = mRoute;
  const openGo = (g) => {
    if (!g) return;
    try { for (const k in g.ls || {}) localStorage.setItem(k, JSON.stringify(g.ls[k])); for (const k in g.ss || {}) sessionStorage.setItem(k, g.ss[k]); } catch { /* ignore */ }
    if (mRoute.current) return mRoute.current(g);
    if (g.case) ctx.openCase(g.case); else if (g.p) { go(g.p); setNavKey((k) => k + 1); }
  };
  useEffect(() => { setNotifyRoute(openGo); });
  ctx.bell = <Bell inbox={inbox} kinds={KINDS.admin} onGo={openGo} cls="icbtn" />;
  if (isAndroid || (!isElectron && matchMedia('(max-width: 700px)').matches)) return <AdminProvider value={ctx}><OpenCaseCtx.Provider value={openById}><div style={{ position: 'fixed', insetInline: 8, top: 'calc(8px + env(safe-area-inset-top))', zIndex: 70 }}><QuotaBar owner={isOwner} /></div><AdminMobile pendCount={pend.length} /></OpenCaseCtx.Provider></AdminProvider>;

  return (
    <div class="shell topnav">
      <header class="tn">
        <div class="tn-brand">{logo ? <img src={logo} alt="" /> : <span class="logo">م</span>}<span><b>{APP_NAME}</b></span></div>
        <nav class="tn-tabs">
          {DOORS.map((d) => <button key={d.name} aria-current={d === door} onClick={() => openDoor(d)}>{SHORT[d.name] || d.name}{d.badge ? <span class="badge">{toArDigits(d.badge)}</span> : null}</button>)}
        </nav>
        <TopEnd bell={<Bell inbox={inbox} kinds={KINDS.admin} onGo={openGo} />} name={me?.name || 'المدير'} onSearch={() => setPal(true)} onSignOut={() => auth.signOut()} switchLabel="واجهة المحامي" onSwitch={app.deputy ? () => app.switchView('lawyer') : null} />
      </header>
      {!landing && pageDoor.items.length > 1 && <div class="sub back"><button class="bk" onClick={() => openDoor(pageDoor)}><Icon name="arrow-right" size={16} />{pageDoor.name}</button><span class="crumb">{(NAV.find((x) => x[0] === cur) || [])[1]}</span></div>}
      <main class="main">
        <AdminProvider value={ctx}><OpenCaseCtx.Provider value={openById}><div style={{ padding: '0 24px' }}><QuotaBar owner={isOwner} /><UpdateBanner />{isOwner && <PastSessionsSwitch compact />}</div>{landing ? <DoorSurface door={door} open={go} /> : caseFileId ? <CaseFilePage /> : <P key={navKey} />}</OpenCaseCtx.Provider></AdminProvider>
      </main>
      {pal && <SearchPalette A={ctx} pages={NAV} go={go} onClose={() => setPal(false)} />}
    </div>
  );
}

import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
const ACtx = createContext(null);
const AdminProvider = ACtx.Provider;
export const useAdmin = () => useContext(ACtx);

export function Top({ title, children }) {
  return <div class="topbar"><h1>{title}</h1><div class="sp" />{children}</div>;
}
