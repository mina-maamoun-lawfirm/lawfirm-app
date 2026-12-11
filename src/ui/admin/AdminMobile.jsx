import { Partners } from './Partners.jsx';
import { Taxes } from './Taxes.jsx';
import { h } from 'preact';
import { FontQuick } from '../FontSize.jsx';
import { FontSizePick } from '../FontSize.jsx';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useBack } from '../back.js';
import { useAdmin } from './AdminApp.jsx';
import { Money, Icon, Empty, useLocal } from '../kit.jsx';
import { money, toArDigits, fmtDate } from '../format.js';
import { TREASURY } from '../../core/calc.js';
import { openExternal } from '../platform.js';
import { setMode } from '../theme.js';
import { Requests } from './Requests.jsx';
import { EntryModal } from './Ledger.jsx';
import { TodayStrip, FlowChart, RecentOps, QuickActions } from './DashParts.jsx';
import { needsLink } from '../../core/dash.js';
import { casesWithoutNext } from '../../core/agenda.js';
import { Holders } from './Holders.jsx';
import { Clients } from './Clients.jsx';
import { Companies } from './Companies.jsx';
import { Books } from './Books.jsx';
import { Cases } from './CasePages.jsx';
import { HomeGrid } from './HomeGrid.jsx';
import { Tasks } from './Tasks.jsx';
import { Staff } from './Staff.jsx';
import { Statements } from './Statements.jsx';
import { missingDecisions, openDeadlines, courtSessions } from '../../core/cases.js';
import { today } from '../format.js';
import { HolderName } from './common.jsx';
import { APP_NAME } from '../Login.jsx';
import { UpdateButton, UpdateBanner } from '../updates.jsx';
import { BioBox } from '../LockGate.jsx';
import { LangSeg } from '../i18n.jsx';

/** Simplified admin app for phones: approvals, balances & alerts, quick entry, personal books. */
export function AdminMobile({ pendCount }) {
  const A = useAdmin();
  const { calc, can, isOwner, settings, me, auth } = A;
  const [tab, setTab] = useLocal('mTab', 'home');
  const [sub, setSub] = useState(null); // 'holders' | 'clients' inside المزيد
  const [subFrom, setSubFrom] = useState('more'); // where its back goes: «المزيد» or home (opened from a home icon)
  const [entry, setEntry] = useState(false);
  const TABS = [
    ['home', 'الرئيسية', 'layout-dashboard', true],
    ['cases', 'القضايا', 'scale', can('cases'), missingDecisions(courtSessions(A.sessions || [], A.cases || []), today()).length + openDeadlines(A.sessions || [], today()).filter((x) => x.left <= 3).length + (A.edits || []).filter((e) => e.status === 'pending').length],
    ['req', 'الطلبات', 'inbox', can('approve') || can('custody'), pendCount],
    ['add', 'حركة', 'circle-plus', can('ledger_edit')],
    ['books', 'دفاتري', 'wallet', isOwner],
    ['more', 'المزيد', 'menu', true],
  ].filter((t) => t[3]);
  const go = (k) => { if (k === 'add') return setEntry(true); setSub(null); A.closeCase?.(); setTab(k); };
  // an icon on the home screen: the cases pages are tabs of one screen, a few others live under «المزيد»
  const open = (k) => {
    if (['sess', 'cases', 'follow', 'lawyers', 'works', 'bailiffs'].includes(k)) { try { sessionStorage.setItem('lf.casesTab', k); } catch { /* ignore */ } return go('cases'); }
    if (k === 'req' || k === 'books') return go(k);
    A.closeCase?.(); setTab('more'); setSub(k); setSubFrom('home');
  };
  const SUBS = { holders: 'عهد المحامين', clients: 'الموكلين', companies: 'الشركات', partners: 'المكاتب المتعاونة', taxes: 'الضرائب والأعمال الشهرية', tasks: 'المهام', staff: 'الحضور والإجازات والمرتبات', stmts: 'كشوف الحساب' };
  const subBack = () => (subFrom === 'home' ? go('home') : setSub(null));
  // a tapped notification: its page on the phone
  if (A.mRoute) A.mRoute.current = (g) => {
    if (g.case) { go('cases'); setTimeout(() => A.openCase(g.case), 0); return; }
    const k = { monthly: 'stmts', bills: 'stmts', fees: 'stmts', done: 'sess', portal: 'follow', poas: 'clients', archive: 'clients' }[g.p] || g.p;
    if (k === 'req' || k === 'books' || SUBS[k] || ['sess', 'cases', 'follow', 'lawyers', 'works', 'bailiffs'].includes(k)) { setTab('home'); setTimeout(() => open(k), 0); }
  };
  useEffect(() => () => { if (A.mRoute) A.mRoute.current = null; }, []);
  // the phone's back button: a page under «المزيد» → back where it came from; any other tab → home
  useBack(tab === 'more' && !!sub, subBack);
  useBack(tab !== 'home' && !(tab === 'more' && sub), () => go('home'));
  const logo = settings.office?.logo;
  const todaySess = courtSessions(A.sessions || [], A.cases || []).filter((x) => x.d === today()).length;
  return (
    <div class="mob mob-admin">
      <header>
        <div class="row" style={{ justifyContent: 'space-between' }}>
          <span class="fixed row" style={{ gap: 10 }}>{logo ? <img class="mh-logo" src={logo} /> : <span class="mh-logo">م</span>}<b style={{ fontSize: 13, letterSpacing: 0.4 }}>{APP_NAME}</b></span>
          <span class="fixed row" style={{ gap: 8 }}>{A.bell}<UpdateButton cls="icbtn" label={false} /><FontQuick /><span class="mh-user">{me?.name || 'المدير'}</span></span>
        </div>
        <div class="mh-k">رصيد الخزنة {calc && !calc.check.ok ? '— فيه فرق في الفحص' : ''}</div>
        <div class="bal num">{calc ? money(calc.b.treasury) : '…'}</div>
        {(pendCount > 0 || todaySess > 0) && <div class="hchips">
          {pendCount > 0 && (can('approve') || can('custody')) && <button class="hc c1" onClick={() => go('req')}><Icon name="inbox" size={16} /><b>{toArDigits(pendCount)}</b> طلب مستني</button>}
          {todaySess > 0 && can('cases') && <button class="hc c2" onClick={() => { try { sessionStorage.setItem('lf.casesTab', 'sess'); } catch { /* ignore */ } go('cases'); }}><Icon name="scale" size={16} /><b>{toArDigits(todaySess)}</b> جلسة النهارده</button>}
        </div>}
      </header>
      <UpdateBanner style={{ margin: '12px 14px 0' }} />
      <div class="mob-page">
        {tab === 'home' && <MobileHome go={go} open={open} />}
        {tab === 'req' && <Requests />}
        {tab === 'cases' && <Cases />}
        {tab === 'books' && <Books />}
        {tab === 'more' && sub && <div class="mback"><button class="btn" onClick={subBack}><Icon name="arrow-right" size={18} />{subFrom === 'home' ? 'الرئيسية' : 'المزيد'}</button><b class="mute">{SUBS[sub] || ''}</b></div>}
        {tab === 'more' && (sub === 'holders' ? <Holders /> : sub === 'clients' ? <Clients /> : sub === 'companies' ? <Companies /> : sub === 'partners' ? <Partners /> : sub === 'taxes' ? <Taxes /> : sub === 'tasks' ? <Tasks /> : sub === 'staff' ? <Staff /> : sub === 'stmts' ? <Statements /> : <More setSub={(k) => { setSub(k); setSubFrom('more'); }} />)}
      </div>
      <nav class="tabbar"><div>{TABS.map(([k, l, ic, , b]) => <button key={k} aria-current={tab === k && k !== 'add'} onClick={() => go(k)}><Icon name={ic} />{l}{b ? <span class="badge">{toArDigits(b)}</span> : null}</button>)}</div></nav>
      {entry && <EntryModal onClose={() => setEntry(false)} />}
    </div>
  );
}

const MOBILE_PAGES = new Set(['sess', 'cases', 'follow', 'lawyers', 'works', 'bailiffs', 'tasks', 'clients', 'companies', 'partners', 'taxes', 'req', 'holders', 'stmts', 'staff', 'books']);
function MobileHome({ go, open }) {
  const { calc, lists, idx, requests, loaded, settings, rows, can, cases, sessions, edits } = useAdmin();
  const unlinked = useMemo(() => { if (!calc) return 0; const ctx = { kinds: calc.kinds, ent: idx.ent, officeCc: lists.officeCc }; let c = 0; for (const r of rows || []) if (needsLink(r, ctx)) c++; return c; }, [rows, calc, idx, lists.officeCc]);
  const noNext = useMemo(() => casesWithoutNext(cases || [], sessions || [], today()).length, [cases, sessions]);
  const pendEdits = (edits || []).filter((e) => e.status === 'pending').length;
  if (!loaded || !calc) return <Empty>جاري تحميل الحسابات…</Empty>;
  const safe = +settings.alerts?.safe || 0, belowSafe = safe > 0 && calc.b.treasury < safe, seeMoney = can('ledger_view');
  const pend = requests.filter((r) => r.status === 'pending');
  const custody = Object.entries(calc.b.holders).filter(([k]) => k !== TREASURY).reduce((a, [, v]) => a + v, 0);
  const neg = lists.entities.filter((e) => e.id !== lists.officeCc && (calc.b.ccs[e.id] || 0) < 0);
  const negSum = neg.reduce((a, e) => a + calc.b.ccs[e.id], 0);
  const lowH = calc.holders.filter((x) => x.low), staleH = calc.holders.filter((x) => x.stale);
  return (
    <div class="body">
      <HomeGrid open={open} only={MOBILE_PAGES} />
      {pend.length > 0 && <button class="alert amber" style={{ border: 0, textAlign: 'start', cursor: 'pointer', font: 'inherit' }} onClick={() => go('req')}><Icon name="inbox" /><span><b>{toArDigits(pend.length)} طلب</b> مستني موافقتك بإجمالي {money(pend.reduce((a, r) => a + (+r.amt || 0), 0))}</span></button>}
      {seeMoney && <TodayStrip />}
      {can('ledger_edit') && <QuickActions />}
      <div class="figs" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
        <div class="fig"><span>العهد عند المحامين</span><b><Money v={custody} /></b></div>
        <div class="fig"><span>على الموكلين</span><b class="exp"><Money v={-negSum} /></b></div>
      </div>
      <section class="card">
        <h3><Icon name="bell" />التنبيهات</h3>
        <div class="list">
          {belowSafe && <div class="alert red"><Icon name="vault" /><span>الخزنة <b><Money v={calc.b.treasury} /></b> أقل من حد الأمان (<Money v={safe} />)</span></div>}
          {pendEdits > 0 && can('cases') && <button class="alert amber" style={{ border: 0, textAlign: 'start', cursor: 'pointer', font: 'inherit' }} onClick={() => { try { sessionStorage.setItem('lf.casesTab', 'follow'); } catch { /* ignore */ } go('cases'); }}><Icon name="inbox" /><span><b>{toArDigits(pendEdits)}</b> اقتراح من المحامين مستني اعتمادك</span></button>}
          {noNext > 0 && can('cases') && <button class="alert amber" style={{ border: 0, textAlign: 'start', cursor: 'pointer', font: 'inherit' }} onClick={() => { try { sessionStorage.setItem('lf.casesTab', 'sess'); } catch { /* ignore */ } go('cases'); }}><Icon name="calendar-x" /><span><b>{toArDigits(noNext)}</b> قضية شغالة من غير جلسة جاية</span></button>}
          {unlinked > 0 && <div class="alert amber"><Icon name="link" /><span><b>{toArDigits(unlinked)}</b> مصروف محتاج ربط بموكل أو قضية (من الكمبيوتر: الحركات)</span></div>}
          {!calc.check.ok && <div class="alert red"><Icon name="triangle-exclamation-point" />فحص الخزنة: {calc.check.diff ? `فرق ${money(calc.check.diff)}` : ''} {calc.check.bad.length ? `${toArDigits(calc.check.bad.length)} حركة فيها خطأ` : ''}</div>}
          {lowH.map((x) => <div class="alert amber" key={'l' + x.h}><Icon name="battery-low" /><span>عهدة <b>{idx.hol[x.h]?.name}</b> قربت تخلص: <Money v={x.bal} /></span></div>)}
          {staleH.map((x) => <div class="alert amber" key={'s' + x.h}><Icon name="clock" /><span><b>{idx.hol[x.h]?.name}</b> معاه <Money v={x.bal} /> ومسوّاش من {toArDigits(x.days)} يوم</span></div>)}
          {calc.feeAlerts.map((f, i) => <div class={'alert ' + (f.overdue ? 'red' : 'amber')} key={'f' + i}><Icon name="hand-coins" /><span>{f.fee.type === 'sub' ? 'اشتراك' : 'قسط'} {money(f.inst.amt)} — {idx.ent[f.fee.cc]?.name} {f.overdue ? `متأخر ${toArDigits(-f.left)} يوم` : f.left === 0 ? 'النهارده' : `بعد ${toArDigits(f.left)} يوم`}</span></div>)}
          {(calc.billAlerts || []).map((a) => <div class={'alert ' + (a.overdue ? 'red' : 'amber')} key={'b' + a.bill.id + a.ym}><Icon name="calendar-sync" /><span>{a.bill.name} ({toArDigits(a.label)}) {a.overdue ? `متأخر ${toArDigits(-a.left)} يوم` : a.left === 0 ? 'النهارده' : `بعد ${toArDigits(a.left)} يوم`}</span></div>)}
          {calc.check.ok && !belowSafe && !unlinked && !(noNext > 0 && can('cases')) && !(pendEdits > 0 && can('cases')) && !lowH.length && !staleH.length && !calc.feeAlerts.length && !(calc.billAlerts || []).length && <div class="alert green"><Icon name="circle-check" />مفيش تنبيهات</div>}
        </div>
      </section>
      {seeMoney && <section class="card"><h3><Icon name="chart-column" />حركة آخر ٧ أيام</h3><FlowChart /></section>}
      {seeMoney && <section class="card"><h3><Icon name="history" />آخر العمليات</h3><RecentOps n={5} /></section>}
      <section class="card" style={{ padding: 0 }}>
        <h3 style={{ padding: '14px 14px 4px' }}><Icon name="users" />عهد المحامين</h3>
        {calc.holders.map((x) => (
          <div key={x.h} class="row" style={{ padding: '10px 14px', borderTop: '1px solid var(--line)', justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <span class="fixed" style={{ minWidth: 0 }}><HolderName hol={idx.hol[x.h]} /><small class="mute" style={{ display: 'block', marginInlineStart: 18 }}>آخر حركة {fmtDate(x.lastO > x.lastI ? x.lastO : x.lastI) || '—'}</small></span>
            <b class="fixed"><Money v={x.bal} sign /></b>
          </div>
        ))}
      </section>
    </div>
  );
}

function More({ setSub }) {
  const A = useAdmin();
  const { auth, can, isOwner } = A;
  const [mode, setM] = useState(localStorage.getItem('lf.mode') || 'auto');
  const Item = ({ icon, label, onClick }) => <button class="card row" style={{ border: '1px solid var(--line)', cursor: 'pointer', font: 'inherit', textAlign: 'start', justifyContent: 'space-between' }} onClick={onClick}><span class="fixed row" style={{ gap: 10 }}><Icon name={icon} />{label}</span><Icon name="chevron-left" /></button>;
  return (
    <div class="body">
      {(can('ledger_view') || can('custody')) && <Item icon="users" label="عهد المحامين (الكشوف وصرف العهد)" onClick={() => setSub('holders')} />}
      {can('ledger_view') && <Item icon="briefcase" label="الموكلين" onClick={() => setSub('clients')} />}
      {(can('clients') || can('cases') || can('settings') || can('reports')) && <Item icon="building-2" label="الشركات" onClick={() => setSub('companies')} />}
      {isOwner && <Item icon="handshake" label="المكاتب المتعاونة" onClick={() => setSub('partners')} />}
      {isOwner && <Item icon="receipt-text" label="الضرائب والأعمال الشهرية" onClick={() => setSub('taxes')} />}
      {can('tasks') && <Item icon="list-checks" label="المهام" onClick={() => setSub('tasks')} />}
      {can('payroll') && <Item icon="id-card" label="الحضور والإجازات والمرتبات" onClick={() => setSub('staff')} />}
      {(can('ledger_view') || can('reports')) && <Item icon="file-text" label="كشوف الحساب" onClick={() => setSub('stmts')} />}
      <div class="card form">
        <h3><Icon name="palette" />الوضع</h3>
        <div class="seg">{[['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'غامق']].map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => { setM(k); setMode(k); }}>{l}</button>)}</div>
      </div>
      <div class="card form"><h3><Icon name="languages" />اللغة</h3><LangSeg /></div>
      <div class="card form"><h3><Icon name="a-large-small" />حجم الخط</h3><FontSizePick /></div>
      <BioBox />
      {A.deputy && <button class="btn" onClick={() => A.switchView('lawyer')}>واجهة المحامي</button>}
      <div class="mute" style={{ fontSize: 13 }}>الحركات والتقارير والأتعاب والإعدادات من برنامج الكمبيوتر.</div>
      <button class="btn bad" onClick={() => auth.signOut()}>خروج</button>
    </div>
  );
}
