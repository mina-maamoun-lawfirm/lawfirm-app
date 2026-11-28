import { h } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useApp, Icon, useLocal, toast } from '../kit.jsx';
import { allBalances, treasuryCheck, holderAlerts, feeAlerts, TREASURY } from '../../core/calc.js';
import { today, toArDigits } from '../format.js';
import { notify, isElectron, isAndroid } from '../platform.js';
import { AdminMobile } from './AdminMobile.jsx';
import { Dashboard } from './Dashboard.jsx';
import { Requests } from './Requests.jsx';
import { Ledger } from './Ledger.jsx';
import { Holders } from './Holders.jsx';
import { Clients } from './Clients.jsx';
import { Fees } from './Fees.jsx';
import { Reports } from './Reports.jsx';
import { Books } from './Books.jsx';
import { Settings } from './Settings.jsx';
import { runDailyBackup } from './backup.js';
import { APP_NAME } from '../Login.jsx';

export const AdminCtx = { current: null };

export function AdminApp() {
  const app = useApp();
  const { db, can, isOwner, lists, settings, me, auth } = app;
  const [rows, setRows] = useState(null);
  const [requests, setRequests] = useState([]);
  const [fees, setFees] = useState([]);
  const [users, setUsers] = useState([]);
  const [phones, setPhones] = useState({});
  const [page, setPage] = useLocal('page', 'dash');
  const seenReq = useRef(null);

  db.setActor({ uid: app.user.uid, name: me?.name || '' });
  const seeLedger = can('ledger_view') || can('approve') || can('custody') || can('fees');
  useEffect(() => {
    const offs = [];
    if (seeLedger) offs.push(db.watchLedger(setRows, (e) => toast('مش قادر أقرا الحركات: ' + e.message)));
    if (can('approve') || can('custody')) offs.push(db.watchRequests(setRequests, () => {}));
    if (can('fees')) offs.push(db.watchFees(setFees, () => {}));
    if (can('users')) offs.push(db.watchUsers(setUsers, () => {}));
    if (seeLedger) offs.push(db.watchPhones(setPhones, () => {}));
    return () => offs.forEach((f) => f && f());
  }, [db, seeLedger, isOwner, me]);

  // notify on new pending requests
  useEffect(() => {
    const pend = requests.filter((r) => r.status === 'pending');
    const ids = new Set(pend.map((r) => r.id));
    if (seenReq.current) {
      const fresh = pend.filter((r) => !seenReq.current.has(r.id));
      if (fresh.length) {
        const hn = (x) => lists.holders.find((y) => y.id === x.h)?.name || 'محامي';
        notify(fresh.length === 1 ? `طلب جديد من ${hn(fresh[0])}` : `${fresh.length} طلبات جديدة`, fresh.map((r) => `${r.type === 'cust' ? 'طلب عهدة' : r.st || 'مصروف'} — ${r.amt}`).join('\n'));
      }
    }
    seenReq.current = ids;
  }, [requests]);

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
    return { b, check, holders, kinds, caseDirs, feeAlerts: fa };
  }, [rows, lists, fees, settings.alerts, officeCc]);

  // daily Excel backup (desktop only, people who can see the ledger)
  useEffect(() => {
    if (isElectron && rows && can('ledger_view')) runDailyBackup({ rows, lists, fees, settings, phones, db, isOwner }).catch((e) => console.warn('backup', e));
  }, [!!rows]);

  const pend = requests.filter((r) => r.status === 'pending');
  const ctx = { ...app, rows: rows || [], loaded: !!rows, requests, fees, users, phones, calc, closed, setPage };
  AdminCtx.current = ctx;

  const NAV = [
    ['dash', 'الرئيسية', 'layout-dashboard', true],
    ['req', 'طلبات المحامين', 'inbox', can('approve') || can('custody'), pend.length],
    ['ledger', 'الحركات', 'list', can('ledger_view')],
    ['holders', 'المحامين والعهد', 'users', can('ledger_view') || can('custody')],
    ['clients', 'الموكلين', 'briefcase', can('ledger_view')],
    ['fees', 'الأتعاب', 'hand-coins', can('fees'), calc?.feeAlerts.length || 0],
    ['reports', 'التقارير', 'chart-column', can('ledger_view')],
    ['books', 'دفاتري', 'wallet', isOwner],
    ['settings', 'الإعدادات', 'settings', can('settings') || can('users') || can('close_year') || isOwner],
  ].filter((x) => x[3]);
  const cur = NAV.find((x) => x[0] === page) ? page : 'dash';
  const P = { dash: Dashboard, req: Requests, ledger: Ledger, holders: Holders, clients: Clients, fees: Fees, reports: Reports, books: Books, settings: Settings }[cur];
  const logo = settings.office?.logo;
  if (isAndroid || (!isElectron && matchMedia('(max-width: 700px)').matches)) return <AdminProvider value={ctx}><AdminMobile pendCount={pend.length} /></AdminProvider>;

  return (
    <div class="shell">
      <aside class="side">
        <div class="brand">{logo ? <img src={logo} alt="" /> : <span class="logo">م</span>}<b>{APP_NAME}</b></div>
        <nav class="nav">
          {NAV.map(([k, label, icon, , badge]) => (
            <button key={k} aria-current={cur === k} onClick={() => setPage(k)}><Icon name={icon} />{label}{badge ? <span class="badge">{toArDigits(badge)}</span> : null}</button>
          ))}
        </nav>
        <div class="foot">
          <span>{me?.name || 'المدير'}</span>
          <button onClick={() => auth.signOut()}>خروج</button>
        </div>
      </aside>
      <main class="main">
        <AdminProvider value={ctx}><P /></AdminProvider>
      </main>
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
