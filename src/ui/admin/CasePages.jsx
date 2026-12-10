import { SubNav } from '../IconSurface.jsx';
import { useBack } from '../back.js';
// The owner's cases section: الجلسات · القضايا (cards) · المطلوب مني · توزيع القضايا · الأعمال الإدارية, and the case file page.
import { h, createContext } from 'preact';
import { FileList, CaseTable, ViewToggle, useFileView } from '../FileViews.jsx';
import { fileInfo } from '../../core/lawyerSessions.js';
import { useContext, useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Icon, Empty, run, toast, useLocal, SureButton, DateInput, MoreBtn } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { TREASURY } from '../../core/calc.js';
import { CASE_STATUS, caseTitle, daysBetween, openDeadlines, sessionsOf, caseStatus, courtSessions, workSessions } from '../../core/cases.js';
import { caseCard, caseCards, CARD_FILTERS, lawyerLoad, sessionCounts, URGENT_DAYS } from '../../core/casecards.js';
import { casesWithoutNext, sessionHolder } from '../../core/agenda.js';
import { legalLists, currentCircuit, toRecord, findCourt } from '../../core/legal.js';
import { loose } from '../../core/lists.js';
import { SessionsDone } from '../SessionsDone.jsx';
import { DecisionModal, NewDecision, judgmentDay } from '../Decision.jsx';
import { CaseEdits } from './CaseEdits.jsx';
import { CompanyFile, dueText } from './Companies.jsx';
import { ROLES } from '../../core/companies.js';
import { approveCase } from '../../core/works.js';
import { paperTag } from '../../core/bailiffs.js';
import { isPhoneLayout } from '../platform.js';
import { BailiffsBody } from './Bailiffs.jsx';
import { Agenda, WorkList, Deadlines, ClientMessages, PendingCases, EndedMine, CourtNamesFix, CaseBody, CaseModal, clientMsgCount } from './Cases.jsx';
import { WorkConvertAlert } from './WorkConvert.jsx';
import { LawyerReportModal } from '../lawyer/LawyerReport.jsx';

const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const dayName = (d) => DAYS[new Date(d + 'T12:00:00Z').getUTCDay()];
const ST_TAG = { open: '', reserved: 'amber', judged: 'green', struck: 'red', stopped: 'red', closed: '' };
const num = (n) => toArDigits(n);

/** «بكرة» / «بعد ٣ يوم» / «من ٢ يوم» */
export const rel = (d, t = today()) => { const n = daysBetween(t, d); return n === 0 ? 'النهارده' : n === 1 ? 'بكرة' : n === 2 ? 'بعد بكرة' : n > 0 ? `بعد ${num(n)} يوم` : `من ${num(-n)} يوم`; };
const shortName = (s) => String(s || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
const left = (n) => (n < 0 ? `فات من ${num(-n)} يوم` : n === 0 ? 'النهارده آخر يوم' : `فاضل ${num(n)} يوم`);

/** One need of a case, as a short chip text (card) */
export function needText(n) {
  switch (n.k) {
    case 'decision': return `قرار ناقص من ${num(n.late)} يوم`;
    case 'deadline': return `ميعاد ${shortName(n.name)}: ${left(n.left)}`;
    case 'pending': return 'مستنية اعتمادك';
    case 'nolawyer': return 'من غير محامي';
    case 'nonext': return 'من غير جلسة جاية';
    case 'review': return 'للمراجعة';
    default: return '';
  }
}

// On a phone all the pages are tabs of one screen: they switch tabs instead of pages.
const SubCtx = createContext(null);
const useGo = () => { const sub = useContext(SubCtx); const { setPage } = useAdmin(); return sub || setPage; };

const useLawyers = () => { const { lists } = useAdmin(); return useMemo(() => lists.holders.filter((x) => x.id !== TREASURY && !x.off), [lists]); };
const useCards = () => { const { cases = [], sessions = [] } = useAdmin(); const t = today(); return useMemo(() => caseCards(cases, sessions, t), [cases, sessions, t]); };
const firstName = (idx, id) => idx.hol[id]?.name?.split(' ')[0] || '';

// ---------------------------------------------------------------- sessions
export function SessionsBody() {
  const { sessions: allS = [], cases = [], can } = useAdmin();
  const sessions = courtSessions(allS, cases); // court sessions only: the works' follow-ups are under «الأعمال الإدارية»
  const t = today();
  const cnt = useMemo(() => sessionCounts(sessions, t), [sessions, t]);
  const nRec = toRecord(sessions, t).length;
  const [range, setRange] = useLocal('agRange', 'week');
  const onPhone = !!useContext(SubCtx);
  const go = useGo();
  const Cnt = ({ k, n, label, red }) => <button class={'cnt' + (red ? ' red' : '') + (n ? ' has' : '')} aria-pressed={!red && range === k} onClick={() => (red ? (onPhone ? document.getElementById('miss-sec')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : go('done')) : setRange(k))}><b class="num">{num(n)}</b><small>{label}</small></button>;
  return (<>
    <div class="cnts">
      <Cnt k="today" n={cnt.today} label="النهارده" />
      <Cnt k="tomorrow" n={cnt.tomorrow} label="بكرة" />
      <Cnt k="week" n={cnt.week} label="الأسبوع ده" />
      <Cnt red n={cnt.missing} label="قرارات ناقصة" />
    </div>
    {onPhone ? <div id="miss-sec"><DoneBody /></div>
      : nRec > 0 && <button class="alert red" style={{ width: '100%', textAlign: 'start', cursor: 'pointer', font: 'inherit', border: 0 }} onClick={() => go('done')}><Icon name="gavel" /><span>{`${num(nRec)} جلسة مستنية قرارها — سجّلها من «ما تم بالجلسات»`}</span></button>}
    <section class="sec">
      <h3 class="sh"><Icon name="calendar-days" />جدول الجلسات</h3>
      <Agenda range={range} setRange={setRange} />
    </section>
  </>);
}
/** «ما تم بالجلسات»: the sessions waiting for their decision, office-wide, on a page of its own. */
export function DoneBody() {
  const { sessions = [], cases = [], can } = useAdmin();
  const t = today();
  const court = courtSessions(sessions, cases);
  const nRec = toRecord(court, t).length;
  const nn = useMemo(() => casesWithoutNext(cases, sessions, t), [cases, sessions, t]);
  return (<>
    <section class="sec">
      <h3 class="sh red"><Icon name="gavel" />جلسات مستنية قرارها{nRec ? ` (${num(nRec)})` : ''}</h3>
      {nRec ? <SessionsDone sessions={court} cases={cases} showLawyer canCases={can('cases')} /> : <div class="alert green"><Icon name="circle-check" />كل الجلسات اللي عدّت اتسجل قرارها</div>}
    </section>
    <section class="sec">
      <h3 class="sh"><Icon name="calendar-x" />قضايا شغالة من غير جلسة جاية{nn.length ? ` (${num(nn.length)})` : ''}</h3>
      {nn.length ? <NoNextList nn={nn} /> : <div class="alert green"><Icon name="circle-check" />كل القضايا الشغالة ليها جلسة جاية</div>}
    </section>
  </>);
}
export function DonePage() { return <><Top title="ما تم بالجلسات" /><div class="page"><DoneBody /></div></>; }

/** Running cases whose last session has its decision but no next date: record the next session or the judgment (reserved ones). */
function NoNextList({ nn }) {
  const { sessions = [], idx, openCase, can, db, user, settings } = useAdmin();
  const [lim, setLim] = useState(30);
  return (<>
    <div class="mute" style={{ fontSize: 13 }}>سجّل الجلسة الجاية، أو الحكم للمحجوزة، أو افتح القضية واقفلها لو خلصت. الأقدم آخر جلسة فيهم في الأول.</div>
    <div class="card">{nn.slice(0, lim).map(({ c, last, status }) => <div key={c.id} class="act"><span style={{ minWidth: 0 }}><b>{caseTitle(c)}</b> <span class={'tag ' + (ST_TAG[status] || '')}>{CASE_STATUS[status]}</span><br /><small class="mute">{idx.ent[c.cc]?.name || '—'}{c.court ? ` · ${c.court}` : ''}{last ? ` · آخر جلسة ${fmtDate(last.d)}` : ''}</small></span>
      <span class="row fixed" style={{ gap: 6 }}>{can('cases') && <NewDecision c={c} db={db} by={user.uid} settings={settings} canCases label={status === 'reserved' ? 'سجّل الحكم' : 'سجّل قرار'} noDate={status === 'reserved'} initial={status === 'reserved' ? judgmentDay(sessionsOf(sessions, c.id)) : undefined} />}<button class="btn sm" onClick={() => openCase(c)}>افتح القضية</button></span></div>)}<MoreBtn total={nn.length} shown={lim} onMore={() => setLim(lim + 100)} /></div>
  </>);
}
export function SessionsPage() { return <><Top title="الجلسات" /><div class="page"><SessionsBody /></div></>; }

// ---------------------------------------------------------------- cases (cards)
function CaseCardView({ x, onOpen }) {
  const { idx } = useAdmin();
  const { c, ss, status, next, last, needs, tone } = x;
  const t = today();
  const circuit = currentCircuit(c, ss);
  const lawyers = (c.lawyers || []).map((id) => firstName(idx, id)).filter(Boolean).join('، ');
  return (
    <div class={'card ccard ' + tone} role="button" tabIndex={0} onClick={() => onOpen(c)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen(c))}>
      <div class="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap', gap: 6 }}>
        <b style={{ fontSize: 16 }}>{caseTitle(c)}</b>
        <span class="row fixed" style={{ gap: 4, flexWrap: 'nowrap' }}>{c.degree && c.degree !== 'أول درجة' && <span class="tag">{c.degree}</span>}{c.pending ? <span class="tag amber">مستنية اعتماد</span> : <span class={'tag ' + ST_TAG[status]}>{CASE_STATUS[status]}</span>}</span>
      </div>
      <div style={{ fontSize: 14 }}>{idx.ent[c.cc]?.name || '—'}{c.clientRole ? <small class="mute"> ({c.clientRole})</small> : ''} <span class="mute">ضد</span> {c.opponent || '—'}</div>
      <div class="mute" style={{ fontSize: 13 }}>{c.court}{circuit ? ` — دائرة ${circuit}` : ''}</div>
      <div class="ln"><i>الجلسة الجاية</i>{next ? <span><b>{dayName(next.d)} {fmtDate(next.d)}</b> <small class="mute">· {rel(next.d, t)}</small></span> : <span class="mute">—</span>}</div>
      <div class="ln"><i>آخر قرار</i>{last ? <span>{last.decision}{last.judgment ? ` (${last.judgment.outcome})` : ''} <small class="mute">· {fmtDate(last.d)}</small></span> : <span class="mute">لسه مفيش جلسة اتسجلت</span>}</div>
      <div class="ln"><i>المحامي</i>{lawyers ? <span>{lawyers}</span> : <span class="mute">—</span>}</div>
      {needs.length > 0 && <div class="row" style={{ gap: 4 }}>{needs.slice(0, 4).map((n, i) => <span key={i} class={'tag fixed ' + n.level}>{needText(n)}</span>)}</div>}
    </div>
  );
}

const QUICK = [['all', 'الكل'], ['soon', 'عليها جلسة قريبة'], ['decision', 'محتاجة قرار'], ['deadline', 'ميعاد طعن'], ['nolawyer', 'من غير محامي'], ['nonext', 'من غير جلسة جاية']];
const PAGE = 60;

export function CasesBody() {
  const { idx, lists, settings, cases = [], openCase } = useAdmin();
  const cards = useCards();
  const lawyers = useLawyers();
  const [q, setQ] = useState(''), [st, setSt] = useLocal('caseSt', 'active');
  const [who, setWho] = useState(() => { try { const v = sessionStorage.getItem('lf.caseWho'); sessionStorage.removeItem('lf.caseWho'); return v || ''; } catch { return ''; } });
  const [quick, setQuick] = useState(() => { try { const v = sessionStorage.getItem('lf.caseQuick'); sessionStorage.removeItem('lf.caseQuick'); return v || 'all'; } catch { return 'all'; } });
  const [court, setCourt] = useState(''), [cir, setCir] = useState('');
  const [lim, setLim] = useState(PAGE);
  const [nu, setNu] = useState(false);
  const [view, setView] = useFileView('casesView', 'table');
  const [ord, setOrd] = useLocal('sort.cases', 'desc'); // desc | asc | urgent
  useEffect(() => setLim(PAGE), [q, st, who, quick, court, cir]);
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const ct = findCourt(L.courts, court);
  const k = loose(q);
  const base = cards.filter((x) => {
    const { c, status } = x;
    return (st === 'all' || (st === 'active' ? status !== 'closed' : status === st))
      && (!who || (c.lawyers || []).includes(who))
      && (!court || loose(c.court) === loose(court)) && (!cir || loose(currentCircuit(c, x.ss)) === loose(cir))
      && (!k || loose([c.no, c.year, c.opponent, c.subject, c.court, currentCircuit(c, x.ss), c.poa, c.box, c.fileNo, idx.ent[c.cc]?.name].join(' ')).includes(k));
  });
  const count = (f) => base.filter(CARD_FILTERS[f]).length;
  const list0 = base.filter(CARD_FILTERS[quick] || CARD_FILTERS.all);
  const list = ord === 'urgent' ? list0 : list0.slice().sort((a, b) => ((+a.c.ts || 0) - (+b.c.ts || 0) || String(a.c.year || '').localeCompare(String(b.c.year || ''))) * (ord === 'asc' ? 1 : -1));
  return (<>
    <WorkConvertAlert />
    <div class="row" style={{ gap: 8 }}>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر برقم الدعوى أو الموكل أو الخصم أو رقم التوكيل أو الصندوق" style={{ flex: 1, minWidth: 240 }} />
      <select value={court} onChange={(e) => { setCourt(e.target.value); setCir(''); }} style={{ width: 'auto', flex: 'none' }}><option value="">كل المحاكم</option>{L.courts.map((x) => <option value={x.name}>{x.name}</option>)}</select>
      {ct && <select value={cir} onChange={(e) => setCir(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل الدوائر</option>{ct.circuits.map((d) => <option value={d.name}>دائرة {d.name}{d.desc ? ` (${d.desc})` : ''}</option>)}</select>}
      <select value={st} onChange={(e) => setSt(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="active">مفتوحة</option>{Object.entries(CASE_STATUS).map(([k2, l]) => <option value={k2}>{l}</option>)}<option value="all">الكل</option></select>
      <select value={who} onChange={(e) => setWho(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل المحامين</option>{lawyers.map((x) => <option value={x.id}>{x.name}</option>)}</select>
      <select value={ord} onChange={(e) => setOrd(e.target.value)} title="ترتيب العرض" style={{ width: 'auto', flex: 'none' }}><option value="desc">الأحدث أولًا</option><option value="asc">الأقدم أولًا</option><option value="urgent">حسب الأهمية</option></select>
      <ViewToggle value={view} onChange={setView} table />
      <button class="btn pri" onClick={() => setNu(true)}><Icon name="plus" />قضية جديدة</button>
    </div>
    <div class="qf">{QUICK.map(([f, l]) => { const n = count(f); return (f === 'all' || n > 0 || quick === f) ? <button key={f} aria-pressed={quick === f} onClick={() => setQuick(f)}>{l}<b class="num">{num(n)}</b></button> : null; })}</div>
    {cases.length > 0 && <div class="cstats"><div class="stat"><b class="num">{num(list.length)}</b><small>الإجمالي</small></div><div class="stat"><b class="num">{num(Math.min(lim, list.length))}</b><small>المعروض الآن</small></div></div>}
    {!list.length ? <Empty>{cases.length ? 'مفيش قضايا بالشكل ده' : 'ابدأ بإضافة أول قضية، ومعاها ميعاد أول جلسة'}</Empty> : (<>
      {view === 'table' ? <CaseTable items={list.slice(0, lim).map((x) => fileInfo(x.c, x.ss, L, today()))} onOpen={openCase} />
        : view === 'grid' ? <div class="cgrid">{list.slice(0, lim).map((x) => <CaseCardView key={x.c.id} x={x} onOpen={openCase} />)}</div>
        : <div class="card"><FileList items={list.slice(0, lim).map((x) => fileInfo(x.c, x.ss, L, today()))} mode="list" onOpen={openCase} /></div>}
      {list.length > lim && <div style={{ textAlign: 'center' }}><button class="btn" onClick={() => setLim(lim + PAGE)}>{`اعرض ${num(Math.min(PAGE, list.length - lim))} قضية كمان (باقي ${num(list.length - lim)})`}</button></div>}
    </>)}
    {nu && <CaseModal c={null} onClose={() => setNu(false)} />}
  </>);
}
export function CasesPage() { return <><Top title="القضايا" /><div class="page"><CasesBody /></div></>; }

// ---------------------------------------------------------------- follow-up
/** Running cases nobody is on: pick a lawyer, one tap. His upcoming sessions follow him. */
function Unassigned({ list }) {
  const { db, idx, openCase, can } = useAdmin();
  const lawyers = useLawyers();
  const [pick, setPick] = useState({});
  const assign = (x) => {
    const hh = pick[x.c.id]; if (!hh) return toast('اختار المحامي');
    return run(async () => {
      await db.saveCase({ ...x.c, lawyers: [hh] });
      for (const s of x.ss.filter((y) => y.status !== 'done')) { const sh = sessionHolder(s, [hh]); if (sh !== s.h) await db.saveSession({ ...s, h: sh }); }
    }, 'اتعيّن المحامي');
  };
  return (<div>{list.map((x) => (
    <div key={x.c.id} class="act" style={{ flexWrap: 'wrap' }}>
      <span style={{ minWidth: 0 }}><button class="lnk" onClick={() => openCase(x.c)}><b>{caseTitle(x.c)}</b></button><br /><small class="mute">{idx.ent[x.c.cc]?.name || '—'}{x.c.court ? ` · ${x.c.court}` : ''}{x.next ? ` · جلسة ${fmtDate(x.next.d)}` : ''}</small></span>
      {can('cases') && <span class="row fixed" style={{ gap: 6 }}>
        <select value={pick[x.c.id] || ''} onChange={(e) => setPick({ ...pick, [x.c.id]: e.target.value })} style={{ minHeight: 34, width: 'auto' }}><option value="">المحامي…</option>{lawyers.map((l) => <option value={l.id}>{l.name}</option>)}</select>
        <button class="btn sm" onClick={() => assign(x)}>عيّن</button>
      </span>}
    </div>))}</div>);
}

export function FollowBody() {
  const { sessions = [], cases = [], idx, openCase, edits = [], can, coWatch, bfWatch, taxWatch, db, user, settings } = useAdmin();
  const go = useGo();
  const tx = taxWatch || { rets: [], chores: [], count: 0 };
  const t = today();
  const cards = useCards();
  const [coOpen, setCoOpen] = useState(null);
  // long lists show their first part (a big office has thousands of rows here)
  const [coL, setCoL] = useState(30), [bfL, setBfL] = useState(30);
  const coRows = coWatch?.rows || [];
  const bfRows = bfWatch?.rows || [];
  const noLawyer = cards.filter((x) => x.needs.some((n) => n.k === 'nolawyer'));
  const dls = openDeadlines(sessions, t);
  const msgs = clientMsgCount(sessions, cases);
  const pend = cases.filter((c) => c.pending).length + edits.filter((e) => e.status === 'pending').length;
  const Sec = ({ icon, title, n, children, red }) => <section class="sec"><h3 class={'sh' + (red ? ' red' : '')}><Icon name={icon} />{title}{n ? ` (${num(n)})` : ''}</h3>{children}</section>;
  const none = !pend && !dls.length && !noLawyer.length && !msgs && !coRows.length && !bfRows.length && !tx.count;
  return (<>
    {none && <div class="alert green"><Icon name="circle-check" />مفيش حاجة محتاجة متابعة دلوقتي</div>}
    {pend > 0 && <Sec icon="inbox" title="مستنية اعتمادك" n={pend}><CaseEdits onOpen={openCase} /><PendingCases /><PendingCases work /></Sec>}
    {dls.length > 0 && <Sec icon="gavel" title="مواعيد الطعن" n={dls.length} red={dls.some((x) => x.left <= URGENT_DAYS)}><Deadlines editor={false} /></Sec>}
    {noLawyer.length > 0 && <Sec icon="user-x" title="قضايا من غير محامي" n={noLawyer.length}><div class="card"><Unassigned list={noLawyer} /></div></Sec>}
    {msgs > 0 && <Sec icon="message-circle" title="رسايل للموكلين" n={msgs}><ClientMessages /></Sec>}
    {tx.count > 0 && <Sec icon="receipt-text" title="الضرائب والأعمال الشهرية" n={tx.count} red={tx.rets.some((x) => x.level !== 'amber') || tx.chores.some((x) => x.level !== 'amber')}>
      <div class="card">
        {tx.rets.map((x) => <button key={x.q} class="act" style={{ width: '100%', background: 'none', border: 0, textAlign: 'start', font: 'inherit', cursor: 'pointer' }} onClick={() => { try { localStorage.setItem('lf.taxes.tab', JSON.stringify('ret')); } catch { /* ignore */ } go('taxes'); }}>
          <span><b>إقرار القيمة المضافة — {x.info.label}</b>{x.zero ? <small class="mute"> (صفري)</small> : <small class="mute"> · الضريبة {num(Math.round(x.tax))} جنيه</small>}</span>
          <span class={'tag ' + (x.level === 'amber' ? 'amber' : 'red')}>{x.days < 0 ? `متأخر ${num(-x.days)} يوم` : `لحد ${fmtDate(x.info.due)}`}</span></button>)}
        {tx.chores.map((x) => <div key={x.it.id + x.ym} class="act"><span><b>{x.it.name}</b> <small class="mute">· {fmtDate(x.date)}</small></span>
          <span class="row fixed" style={{ gap: 6 }}><span class={'tag ' + (x.level === 'amber' ? 'amber' : 'red')}>{x.days < 0 ? `عدّى من ${num(-x.days)} يوم` : x.days === 0 ? 'النهارده' : `بعد ${num(x.days)} يوم`}</span>
            <button class="btn sm" onClick={() => { const m = taxWatch.monthlyDoc || null; const base = m || { items: taxWatch.defaults, done: {}, start: today().slice(0, 7) }; const cur = base.done?.[x.ym] || []; run(() => db.saveMonthly({ ...base, done: { ...(base.done || {}), [x.ym]: [...cur, x.it.id] } }), 'اتعلّم إنه اتعمل'); }}>اتعمل</button></span></div>)}
      </div>
    </Sec>}
    {coRows.length > 0 && <Sec icon="building-2" title="مواعيد الشركات ونواقصها" n={coRows.length} red={coWatch.count > 0}>
      <div class="card">{coRows.slice(0, coL).map(({ ent, dues, issues }) => <button key={ent.id} class="act" style={{ width: '100%', background: 'none', border: 0, textAlign: 'start', font: 'inherit', cursor: 'pointer', flexWrap: 'wrap' }} onClick={() => setCoOpen(ent.id)}>
        <span style={{ minWidth: 0, flex: 1 }}><b>{ent.name}</b><br />
          {dues.slice(0, 3).map((d) => <span key={d.key} class={'tag ' + (d.level === 'amber' ? 'amber' : 'red')} style={{ marginInlineEnd: 4 }}>{toArDigits(`${d.label} · ${dueText(d)}`)}</span>)}
          {issues.slice(0, 2).map((i) => <span key={i.k + (i.poa?.id || '')} class={'tag ' + i.level} style={{ marginInlineEnd: 4 }}>{toArDigits(i.text)}</span>)}
        </span><Icon name="chevron-left" size={16} /></button>)}<MoreBtn total={coRows.length} shown={coL} onMore={() => setCoL(coL + 100)} /></div>
    </Sec>}
    {bfRows.length > 0 && <Sec icon="mailbox" title="ورق محضرين لسه ما رجعش" n={bfRows.length} red={bfRows.some((r) => r.level !== 'amber')}>
      <div class="card">{bfRows.slice(0, bfL).map((r) => { const { id, p, level } = r; return <div key={id} class="act"><span style={{ minWidth: 0 }}><b>{idx.ent[p.cc]?.name || '—'}</b>{p.opp ? (p.kind === 'warn' ? ` إنذار إلى ${p.opp}` : ` ضد ${p.opp}`) : ''}<br />
        <small class="mute">{p.court}{p.office ? ` · ${p.office}` : ''}{p.no ? ` · إعلان رقم ${p.no}` : ''}{` · سلّمته ${fmtDate(p.handed)}`}</small></span>
        <span class={'tag ' + (level === 'amber' ? 'amber' : 'red')}>{paperTag(r, num)}</span></div>; })}<MoreBtn total={bfRows.length} shown={bfL} onMore={() => setBfL(bfL + 100)} /></div>
    </Sec>}
    {coOpen && <CompanyFile id={coOpen} onClose={() => setCoOpen(null)} />}
    <CourtNamesFix />
    <EndedMine />
    {can('settings') && !isPhoneLayout() && <div class="mute" style={{ fontSize: 13 }}>مواعيد الطعن بالأيام وكل المُهَل التانية بتتظبط من <button class="btn sm" onClick={() => { try { localStorage.setItem('lf.setTab', JSON.stringify('timing')); } catch { /* ignore */ } go('settings'); }}>الإعدادات ← المُهَل والتنبيهات</button></div>}
  </>);
}
export function FollowPage() { return <><Top title="المطلوب مني" /><div class="page"><FollowBody /></div></>; }

// ---------------------------------------------------------------- lawyers' work
export function LawyersBody() {
  const { cases = [], sessions = [], idx } = useAdmin();
  const go = useGo();
  const t = today();
  const [rep, setRep] = useState(null);
  const lawyers = useLawyers();
  const { rows, unassigned } = useMemo(() => lawyerLoad(cases, sessions, lawyers.map((x) => x.id), t), [cases, sessions, lawyers, t]);
  const sorted = [...rows].sort((a, b) => (b.missing - a.missing) || (b.week - a.week) || (b.cases - a.cases));
  const open = (hh, to, key) => { try { sessionStorage.setItem(key, hh); } catch { /* ignore */ } go(to); };
  const Stat = ({ n, label, red }) => <div class={'stat' + (red && n ? ' red' : '') + (n ? '' : ' zero')}><b class="num">{num(n)}</b><small>{label}</small></div>;
  return (<>
    {unassigned.length > 0 && <section class="sec"><h3 class="sh"><Icon name="user-x" />{`قضايا من غير محامي (${num(unassigned.length)})`}</h3><div class="card"><Unassigned list={unassigned} /></div></section>}
    {!sorted.length ? <Empty>مفيش محامين مسجلين</Empty> : <div class="cgrid">{sorted.map((r) => (
      <div key={r.h} class="card lcard">
        <b style={{ fontSize: 16 }}>{idx.hol[r.h]?.name}</b>
        <div class="stats">
          <Stat n={r.cases} label="قضايا مفتوحة" /><Stat n={r.today} label="جلسات النهارده" /><Stat n={r.week} label="جلسات الأسبوع ده" />
          <Stat n={r.missing} label="قرارات ناقصة" red /><Stat n={r.deadlines} label="مواعيد طعن قريبة" red /><Stat n={r.needs} label="قضايا محتاجة حاجة" />
        </div>
        <div class="row" style={{ gap: 6 }}>
          <button class="btn sm" onClick={() => open(r.h, 'cases', 'lf.caseWho')}>قضاياه</button>
          <button class="btn sm" onClick={() => open(r.h, 'sess', 'lf.agWho')}>جلساته</button>
          <button class="btn sm" onClick={() => setRep(r.h)}>تقريره</button>
        </div>
      </div>))}</div>}
    {rep && <LawyerReportModal lawyer={rep} cases={cases} sessions={sessions} onClose={() => setRep(null)} />}
  </>);
}
export function LawyersPage() { return <><Top title="توزيع القضايا" /><div class="page"><LawyersBody /></div></>; }

export function WorksPage() {
  const { sessions = [], cases = [], can } = useAdmin();
  const ws = workSessions(sessions, cases);
  const n = toRecord(ws, today()).length;
  return <><Top title="الأعمال الإدارية" /><div class="page">
    {n > 0 && <section class="sec"><h3 class="sh"><Icon name="notebook-pen" />متابعات مستنية تسجيل ({num(n)})</h3><SessionsDone sessions={ws} cases={cases} showLawyer canCases={can('cases')} work /></section>}
    <WorkList />
  </div></>;
}

// ---------------------------------------------------------------- the case file
/** One thing the owner has to do for this case, with its button. */
function NeedRow({ n, c, ss }) {
  const { db, user, idx, settings, can, sessions = [], cases = [] } = useAdmin();
  const lawyers = useLawyers();
  const [v, setV] = useState('');
  const [dec, setDec] = useState(false);
  const t = today();
  const addSession = () => { if (!v) return toast('اختار التاريخ'); if (ss.some((x) => x.d === v)) return toast(c.work ? 'فيه متابعة في نفس اليوم ده' : 'فيه جلسة في نفس اليوم ده'); return run(() => db.saveSession({ caseId: c.id, d: v, h: (c.lawyers || [])[0], court: c.court, circuit: c.circuit || '', cc: c.cc, title: caseTitle(c), status: 'upcoming', ts: Date.now(), by: user.uid }), c.work ? 'اتضافت المتابعة' : 'اتضافت الجلسة'); };
  const mark = (how) => run(() => db.markDeadline(n.session, { how, by: user.uid, at: Date.now() }), 'اتعلّم');
  return (
    <div class="nrow">
      <span class={'dot ' + n.level} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {n.k === 'decision' && (c.work ? `المتابعة بتاريخ ${fmtDate(n.session.d)} عدّت من ${num(n.late)} يوم ومحدش سجّل اللي تم.` : `الجلسة بتاريخ ${fmtDate(n.session.d)} عدّت من ${num(n.late)} يوم ومفيش قرار متسجل.`)}
        {n.k === 'deadline' && <>{`${shortName(n.name)}: آخر يوم ${fmtDate(n.due)} —`} <span class={n.level === 'red' ? 'bad' : ''}>{left(n.left)}</span></>}
        {n.k === 'pending' && <>{c.work ? 'العمل الإداري سجله محامي ومستني اعتمادك' : 'القضية سجلها محامي ومستنية اعتمادك'}{!idx.ent[c.cc] ? ' — الموكل جديد، اعتمده من «الموكلين» الأول' : ''}.</>}
        {n.k === 'nolawyer' && <>{c.work ? 'مفيش محامي مسؤول عن العمل.' : 'مفيش محامي مسؤول عن القضية.'}</>}
        {n.k === 'nonext' && <>{c.work ? 'العمل شغال ومفيش متابعة جاية — سجّل اللي تم في آخر متابعة، أو حدد ميعاد المتابعة الجاية، أو اقفله لو خلص.' : caseStatus(c, ss) === 'reserved' ? 'القضية محجوزة للحكم ومفيش جلسة جاية — سجّل الحكم لما يصدر، أو ضيف الجلسة الجاية.' : 'القضية شغالة ومفيش جلسة جاية — سجّل قرار الجلسة اللي فاتت، أو ضيف الجلسة الجاية، أو اقفلها لو خلصت.'}</>}
        {n.k === 'review' && <>جت من البرنامج القديم وفيها حاجة تتراجع: {n.notes.join(' · ')}</>}
      </div>
      {can('cases') && <span class="row fixed" style={{ gap: 6 }}>
        {n.k === 'decision' && <button class="btn sm pri" onClick={() => setDec(true)}>{c.work ? 'سجّل اللي تم' : 'سجّل القرار'}</button>}
        {n.k === 'deadline' && <><button class="btn sm ok" onClick={() => mark('done')}>تم الطعن</button><button class="btn sm" onClick={() => mark('skip')}>مش هنطعن</button></>}
        {n.k === 'pending' && <button class="btn sm ok" disabled={!idx.ent[c.cc]} onClick={() => run(() => db.saveCase(approveCase(c, cases, today().slice(0, 4))), 'تم اعتماد القضية')}>اعتماد</button>}
        {n.k === 'nolawyer' && <><select value={v} onChange={(e) => setV(e.target.value)} style={{ minHeight: 34, width: 'auto' }}><option value="">المحامي…</option>{lawyers.map((l) => <option value={l.id}>{l.name}</option>)}</select><button class="btn sm" onClick={() => (v ? run(async () => { await db.saveCase({ ...c, lawyers: [v] }); for (const s of ss.filter((y) => y.status !== 'done')) { const sh = sessionHolder(s, [v]); if (sh !== s.h) await db.saveSession({ ...s, h: sh }); } }, 'اتعيّن المحامي') : toast('اختار المحامي'))}>عيّن</button></>}
        {n.k === 'nonext' && <><NewDecision c={c} db={db} by={user.uid} settings={settings} canCases label={c.work ? 'سجّل متابعة' : caseStatus(c, ss) === 'reserved' ? 'سجّل الحكم' : 'سجّل قرار'} noDate={caseStatus(c, ss) === 'reserved'} initial={caseStatus(c, ss) === 'reserved' ? judgmentDay(ss) : undefined} /><DateInput value={v} min={t} onInput={(e) => setV(e.target.value)} style={{ width: 160 }} /><button class="btn sm" onClick={addSession}>{c.work ? '+ متابعة' : '+ جلسة'}</button><SureButton cls="btn sm" onClick={() => run(() => db.saveCase({ ...c, closed: true }), c.work ? 'اتقفل العمل' : 'اتقفلت القضية')}>{c.work ? 'اقفله' : 'اقفلها'}</SureButton></>}
      </span>}
      {dec && <DecisionModal s={n.session} caseDoc={c} db={db} by={user.uid} settings={settings} canCases={can('cases')} onClose={() => setDec(false)} />}
    </div>
  );
}

/** Top of the case file: next session, last decision, and what the owner has to do. */
function CaseHero({ c }) {
  const { sessions = [], idx } = useAdmin();
  const t = today();
  const ss = useMemo(() => sessionsOf(sessions, c.id), [sessions, c.id]);
  const nonext = useMemo(() => casesWithoutNext([c], sessions, t).length > 0, [c, sessions, t]);
  const x = useMemo(() => caseCard(c, ss, t, { noNext: nonext }), [c, ss, t, nonext]);
  const { next, last, needs, tone } = x;
  const circuit = next?.circuit || currentCircuit(c, ss);
  const client = idx.ent[c.cc]?.name || '—';
  return (
    <>
      <div class="kboxes">
        <div class="kbox">
          <h4><Icon name="users-round" size={15} />{c.work ? 'الموكل' : 'الموكلين'}</h4>
          <b>{client}</b>{!c.work && c.clientRole ? <small class="mute">{c.clientRole}</small> : null}
        </div>
        <div class="kbox mid">
          <div><small class="mute">{c.work ? 'المتابعة الجاية' : 'الجلسة القادمة'}</small>{next ? <b>{dayName(next.d)} {fmtDate(next.d)}{next.court && next.court !== c.court ? '' : ''}{circuit ? <span class="mute"> — دائرة {circuit}</span> : ''}</b> : <b class="mute">مفيش حاجة جاية</b>}</div>
          <div><small class="mute">{c.work ? 'آخر ما تم' : 'آخر قرار'}</small>{last ? <b>{last.decision}{last.judgment ? ` (${last.judgment.outcome})` : ''} <span class="mute num">{fmtDate(last.d)}</span></b> : <b class="mute">لسه مفيش</b>}</div>
          {!c.work ? <div><small class="mute">رقم الدعوى</small><b class="num">{c.no || '—'}{c.year ? ' / ' + c.year : ''}</b></div>
            : c.no ? <div><small class="mute">رقم الطلب / الملف</small><b class="num">{c.no}{c.year ? ' / ' + c.year : ''}</b></div> : null}
        </div>
        <div class="kbox">
          <h4><Icon name={c.work ? 'landmark' : 'user-round-x'} size={15} />{c.work ? 'الجهة' : 'الخصوم'}</h4>
          <b>{c.work ? (c.court || '—') : (c.opponent || '—')}</b>{!c.work && c.oppRole ? <small class="mute">{c.oppRole}</small> : c.work ? <small class="mute">{c.workType && c.workType !== 'أخرى' ? c.workType : 'عمل إداري'}</small> : null}
        </div>
      </div>
      {needs.length > 0 && <div class={'kneed ' + tone}><div class="kneed-h"><Icon name="bell" size={15} />المطلوب مني</div>{needs.map((n, i) => <NeedRow key={n.k + i} n={n} c={c} ss={ss} />)}</div>}
    </>
  );
}

export function CaseFilePage() {
  const { caseFileId, closeCase, cases = [] } = useAdmin();
  useBack(true, closeCase);
  const c = cases.find((x) => x.id === caseFileId);
  const back = <button class="btn" onClick={closeCase}><Icon name="arrow-right" />رجوع</button>;
  if (!c) return <><Top title="الملف">{back}</Top><div class="page"><Empty>الملف ده مش موجود (يمكن اتمسح)</Empty></div></>;
  return <><Top title={caseTitle(c)}>{back}</Top><div class="page"><CaseBody c={c} onClose={closeCase} header={<CaseHero c={c} />} /></div></>;
}

// ---------------------------------------------------------------- phone: the pages as tabs
export function Cases() {
  const { caseFileId, sessions = [], cases = [], edits = [] } = useAdmin();
  const [tab, setTab] = useState(''); // '' = the icon surface
  useEffect(() => { try { const v = sessionStorage.getItem('lf.casesTab'); if (v) { sessionStorage.removeItem('lf.casesTab'); setTab(v); } } catch { /* ignore */ } }, []);
  if (caseFileId) return <CaseFilePage />;
  const t = today();
  const miss = courtSessions(sessions, cases).filter((s) => s.status !== 'done' && !s.pd && s.d < t).length;
  const follow = cases.filter((c) => c.pending).length + edits.filter((e) => e.status === 'pending').length + openDeadlines(sessions, t).filter((x) => x.left <= URGENT_DAYS).length + clientMsgCount(sessions, cases);
  const TABS = [['sess', 'الجلسات وما تم فيها', 'calendar-days', miss + casesWithoutNext(cases, sessions, t).length], ['cases', 'القضايا', 'scale'], ['follow', 'المطلوب مني', 'triangle-alert', follow], ['lawyers', 'توزيع القضايا', 'users'], ['works', 'الأعمال الإدارية', 'folder-open'], ['bailiffs', 'المحضرين', 'mailbox']];
  return (
    <SubCtx.Provider value={setTab}>
      <Top title="القضايا" />
      <div class="page">
        <SubNav title="القضايا" items={TABS} cur={tab} set={setTab} />
        {tab === 'sess' && <SessionsBody />}
        {tab === 'cases' && <CasesBody />}
        {tab === 'follow' && <FollowBody />}
        {tab === 'lawyers' && <LawyersBody />}
        {tab === 'works' && <WorkList />}
        {tab === 'bailiffs' && <BailiffsBody />}
      </div>
    </SubCtx.Provider>
  );
}
