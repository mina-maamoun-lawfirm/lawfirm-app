// The partner office's own screens (مكتب متعاون): its clients' cases and administrative works, sessions and decisions,
// POAs and archive files, each client's expenses, and its account with our office. It reads ONLY the copy our office
// writes for it (partnerview/{pid} + parts) and changes nothing.
import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Modal, Empty, Money, DateInput, useLocal } from '../kit.jsx';
import { fmtDate, today, toArDigits, esc, money2 } from '../format.js';
import { loose } from '../../core/lists.js';
import { caseTitle, caseStatus, CASE_STATUS, addDays } from '../../core/cases.js';
import { partnerSheet } from '../../core/partners.js';
import { partnerStatementHtml } from '../admin/common.jsx';
import { htmlToPdf, setNotifyRoute } from '../platform.js';
import { useInbox, push, Bell } from '../Inbox.jsx';
import { KINDS, newDecisions, decisionMarks } from '../../core/inbox.js';
import { UpdateBanner } from '../updates.jsx';

const num = (n) => toArDigits(n);
const dayName = (d) => ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'][new Date(d + 'T12:00:00').getDay()];
const PAGES = [['home', 'الرئيسية', 'house'], ['cases', 'القضايا', 'scale'], ['works', 'الأعمال الإدارية', 'folder-open'], ['clients', 'الموكلين', 'users'], ['files', 'التوكيلات والحفظ', 'stamp'], ['acct', 'الحسابات', 'wallet']];

/** The copy: the view document and its parts put back together ({cases, sessions, rows, poas, files, fees}). */
function usePartnerData(db, pid) {
  const [view, setView] = useState(undefined), [parts, setParts] = useState(null);
  useEffect(() => { const a = db.watchPartnerView(pid, (v) => setView(v || null), () => setView(null)); const b = db.watchPartnerParts(pid, setParts, () => setParts({})); return () => { a && a(); b && b(); }; }, [db, pid]);
  return useMemo(() => {
    const all = { cases: [], sessions: [], rows: [], poas: [], files: [], fees: [] };
    for (const [k, list] of Object.entries(parts || {})) { const kind = k.replace(/-\d+$/, ''); if (all[kind]) all[kind] = all[kind].concat(list); }
    const byCase = {}; for (const s of all.sessions) (byCase[s.caseId] ||= []).push(s);
    const client = Object.fromEntries((view?.clients || []).map((c) => [c.id, c]));
    return { view, ready: view !== undefined && parts !== null, ...all, byCase, client, nameOf: (cc) => client[cc]?.name || '' };
  }, [view, parts]);
}

export function PartnerApp({ pid }) {
  const { db, auth, user } = useApp();
  const inbox = useInbox(db, user?.uid);
  const D = usePartnerData(db, pid);
  const [page, setPage] = useLocal('partner.page', 'home');
  const [openCase, setOpenCase] = useState(null), [openClient, setOpenClient] = useState(null);
  const desk = !matchMedia('(max-width: 700px)').matches;
  // notifications: a new decision on one of their cases, and tomorrow's sessions (once a day)
  useEffect(() => {
    if (!D.ready || !D.view) return;
    const key = 'lf.pv.dec.' + pid; let seen = null; try { seen = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* ignore */ }
    const title = (s) => caseTitle(D.cases.find((c) => c.id === s.caseId) || {}) || 'قضية';
    const fresh = newDecisions(seen, D.sessions);
    if (fresh.length) push('dec', fresh.map(({ s, key: k }) => ({ id: k, t: `قرار جديد: ${title(s)}`, b: String(s.decision), go: { case: s.caseId } })), { title: (n) => `${n} قرارات جديدة`, go: { page: 'cases' } });
    try { localStorage.setItem(key, JSON.stringify(decisionMarks(D.sessions))); } catch { /* ignore */ }
    const tk = 'lf.pv.tom.' + today();
    if (!localStorage.getItem(tk)) {
      const tom = D.sessions.filter((s) => s.d === addDays(today(), 1));
      if (tom.length) push('tom', tom.map((s) => ({ id: s.id, t: `جلسة بكرة: ${title(s)}`, b: [s.court, s.circuit && 'دائرة ' + s.circuit].filter(Boolean).join(' — '), go: { case: s.caseId } })), { title: (n) => `${n} جلسات بكرة`, go: { page: 'cases' } });
      try { localStorage.setItem(tk, '1'); } catch { /* ignore */ }
    }
  }, [D]);
  const openGo = (g) => { if (!g) return; if (g.case) { setOpenClient(null); setOpenCase(g.case); } else if (g.page) setPage(g.page); };
  useEffect(() => { setNotifyRoute(openGo); });
  if (!D.ready) return <div class="login"><div style={{ color: 'var(--p-ink)' }}>جاري التحميل…</div></div>;
  if (!D.view) return <div class="login"><div class="box" style={{ textAlign: 'center' }}><h2>لسه البيانات ماجهزتش</h2><p class="mute">مكتب الأستاذ مينا بيجهّز بيانات موكليكم، جرّب كمان شوية.</p><button class="btn" onClick={() => auth.signOut()}>خروج</button></div></div>;
  const P = { D, pid, onCase: setOpenCase, onClient: setOpenClient };
  const body = { home: <Home {...P} />, cases: <CaseList {...P} work={false} />, works: <CaseList {...P} work />, clients: <Clients {...P} />, files: <Files {...P} />, acct: <Account {...P} /> }[page] || <Home {...P} />;
  const modals = (<>
    {openCase && <CaseView c={D.cases.find((x) => x.id === openCase)} D={D} onClose={() => setOpenCase(null)} />}
    {openClient && <ClientView cc={openClient} D={D} onCase={(id) => { setOpenClient(null); setOpenCase(id); }} onClose={() => setOpenClient(null)} />}
  </>);
  const title = PAGES.find((x) => x[0] === page)?.[1] || '';
  if (desk) return (
    <div class="shell topnav lw">
      <header class="tn">
        <div class="tn-brand"><span class="logo">م</span><span><b>{D.view.name}</b></span></div>
        <nav class="tn-tabs">{PAGES.map(([k, l]) => <button key={k} aria-current={page === k} onClick={() => setPage(k)}>{l}</button>)}</nav>
        <div class="tn-end"><Bell inbox={inbox} kinds={KINDS.partner} onGo={openGo} /><button class="tn-ic" onClick={() => auth.signOut()} title="خروج" aria-label="خروج"><Icon name="log-out" size={19} /></button></div>
      </header>
      <main class="main">
        <div class="topbar"><h1>{title}</h1><div class="sp" /><small class="mute">آخر تحديث من مكتب الأستاذ مينا: {D.view.at ? fmtDate(new Date(D.view.at).toISOString().slice(0, 10)) : '—'}</small></div>
        <div class="page"><UpdateBanner />{body}</div>
      </main>
      {modals}
    </div>
  );
  const TABS = [['home', 'الرئيسية', 'house'], ['cases', 'القضايا', 'scale'], ['clients', 'الموكلين', 'users'], ['files', 'التوكيلات', 'stamp'], ['acct', 'الحسابات', 'wallet']];
  return (
    <div class="mob">
      <header style={{ paddingBottom: 14 }}><div class="row" style={{ justifyContent: 'space-between' }}><b style={{ fontSize: 17 }}>{page === 'home' ? D.view.name : title}</b><span class="fixed row" style={{ gap: 8 }}><Bell inbox={inbox} kinds={KINDS.partner} onGo={openGo} cls="tn-ic" /><button class="btn sm" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,.55)' }} onClick={() => auth.signOut()}><Icon name="log-out" size={15} />خروج</button></span></div></header>
      <div class="body">
        <UpdateBanner />
        {page === 'cases' || page === 'works' ? <div class="seg" style={{ marginBottom: 8 }}><button aria-pressed={page === 'cases'} onClick={() => setPage('cases')}>القضايا</button><button aria-pressed={page === 'works'} onClick={() => setPage('works')}>الأعمال الإدارية</button></div> : null}
        {body}
      </div>
      <nav class="tabbar"><div>{TABS.map(([k, l, ic]) => <button key={k} aria-current={page === k || (k === 'cases' && page === 'works')} onClick={() => setPage(k)}><Icon name={ic} />{l}</button>)}</div></nav>
      {modals}
    </div>
  );
}

// ---------------------------------------------------------------- the day: what's coming for its clients
function Home({ D, onCase }) {
  const t = today();
  const cIdx = Object.fromEntries(D.cases.map((c) => [c.id, c]));
  const up = D.sessions.filter((s) => s.status !== 'done' && s.d >= t && s.d <= addDays(t, 14) && cIdx[s.caseId]).sort((a, b) => (a.d < b.d ? -1 : 1));
  const byDay = {}; for (const s of up) (byDay[s.d] ||= []).push(s);
  const recent = D.sessions.filter((s) => s.status === 'done' && s.d >= addDays(t, -7) && cIdx[s.caseId]).sort((a, b) => (a.d < b.d ? 1 : -1));
  const Row = ({ s }) => { const c = cIdx[s.caseId]; return (
    <button class="act" style={{ width: '100%', background: 'none', border: 0, textAlign: 'start', font: 'inherit', cursor: 'pointer' }} onClick={() => onCase(c.id)}>
      <span style={{ minWidth: 0 }}><b>{c.work ? 'عمل إداري: ' : ''}{caseTitle(c)}</b><div class="mute" style={{ fontSize: 13 }}>{D.nameOf(c.cc)}{c.opponent && !c.work ? ` ضد ${c.opponent}` : ''} · {s.court || c.court}{(s.circuit || c.circuit) && !c.work ? ` — دائرة ${s.circuit || c.circuit}` : ''}{s.who ? ` · ${s.who}` : ''}</div>
        {s.status === 'done' ? <span class="tag green" style={{ whiteSpace: 'normal' }}>{s.decision}{s.next ? ` ← ${fmtDate(s.next)}` : ''}</span> : s.need ? <span class="tag amber" style={{ whiteSpace: 'normal' }}>المطلوب: {s.need}</span> : null}</span>
    </button>); };
  return (<>
    <div class="kboxes" style={{ marginBottom: 10 }}>
      <div class="kbox"><small class="mute">موكليكم</small><b style={{ fontSize: 22 }}>{num(D.view.clients?.length || 0)}</b></div>
      <div class="kbox mid"><small class="mute">قضايا وأعمال شغالة</small><b style={{ fontSize: 22 }}>{num(D.cases.filter((c) => caseStatus(c, D.byCase[c.id] || []) !== 'closed' && !c.closed).length)}</b></div>
      <div class="kbox"><small class="mute">جلسات الأسبوعين الجايين</small><b style={{ fontSize: 22 }}>{num(up.length)}</b></div>
    </div>
    <section class="card"><h3><Icon name="calendar-days" /> الجلسات والمتابعات الجاية</h3>
      {!up.length && <div class="mute">مفيش جلسات في الأسبوعين الجايين.</div>}
      {Object.entries(byDay).map(([d, ss]) => <div key={d}><div class="mute" style={{ fontSize: 13, marginTop: 8 }}>{dayName(d)} {fmtDate(d)}{d === t ? ' — النهارده' : d === addDays(t, 1) ? ' — بكرة' : ''}</div>{ss.map((s) => <Row key={s.id} s={s} />)}</div>)}
    </section>
    {recent.length > 0 && <section class="card"><h3><Icon name="gavel" /> قرارات آخر أسبوع</h3>{recent.map((s) => <Row key={s.id} s={s} />)}</section>}
  </>);
}

// ---------------------------------------------------------------- cases / works
function CaseList({ D, onCase, work }) {
  const [q, setQ] = useState(''), [st, setSt] = useLocal(work ? 'partner.wst' : 'partner.cst', 'open');
  const t = today();
  const rows = D.cases.filter((c) => !!c.work === work).map((c) => {
    const ss = D.byCase[c.id] || [];
    const next = ss.filter((s) => s.status !== 'done' && s.d >= t).sort((a, b) => (a.d < b.d ? -1 : 1))[0];
    const last = ss.filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1))[0] || c.last;
    const status = c.closed ? 'closed' : caseStatus(c, ss);
    return { c, next, last, status };
  }).filter((r) => (st === 'all' || (st === 'open' ? r.status !== 'closed' : r.status === 'closed'))
    && (!q.trim() || loose([caseTitle(r.c), D.nameOf(r.c.cc), r.c.opponent, r.c.court, r.c.subject, r.c.no].join(' ')).includes(loose(q))))
    .sort((a, b) => (a.next?.d || '9') < (b.next?.d || '9') ? -1 : 1);
  return (<>
    <div class="card row" style={{ gap: 8 }}>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder={work ? 'دوّر بالموضوع أو الموكل أو الجهة' : 'دوّر برقم الدعوى أو الموكل أو الخصم'} style={{ flex: '2 1 220px' }} />
      <div class="seg fixed"><button aria-pressed={st === 'open'} onClick={() => setSt('open')}>الشغالة</button><button aria-pressed={st === 'closed'} onClick={() => setSt('closed')}>المنتهية</button><button aria-pressed={st === 'all'} onClick={() => setSt('all')}>الكل</button></div>
    </div>
    {!rows.length ? <Empty>{work ? 'مفيش أعمال إدارية' : 'مفيش قضايا'} بالشكل ده</Empty> : matchMedia('(max-width: 700px)').matches ? <div class="card">{rows.map(({ c, next, last, status }) => <button key={c.id} class="act" style={{ width: '100%', background: 'none', border: 0, textAlign: 'start', font: 'inherit', cursor: 'pointer', alignItems: 'flex-start' }} onClick={() => onCase(c.id)}>
      <span style={{ minWidth: 0 }}><b>{caseTitle(c)}</b>{status === 'closed' ? <span class="tag" style={{ marginInlineStart: 6 }}>{work ? 'خلص' : 'منتهية'}</span> : null}
        <div class="mute" style={{ fontSize: 13 }}>{D.nameOf(c.cc)}{!work && c.opponent ? ` ضد ${c.opponent}` : ''} · {c.court}</div>
        <div style={{ fontSize: 13 }}>{next ? <>{work ? 'المتابعة الجاية' : 'الجلسة الجاية'}: <b class="num">{fmtDate(next.d)}</b></> : null}{next && last ? ' · ' : ''}{last ? <span class="mute">{last.decision}</span> : null}</div></span>
    </button>)}</div> : <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>{work ? 'العمل' : 'الدعوى'}</th><th>الموكل</th><th>{work ? 'الجهة' : 'الخصم / المحكمة'}</th><th>{work ? 'المتابعة الجاية' : 'الجلسة الجاية'}</th><th>{work ? 'آخر ما تم' : 'آخر قرار'}</th></tr></thead>
      <tbody>{rows.map(({ c, next, last, status }) => <tr key={c.id} class="click" onClick={() => onCase(c.id)}>
        <td><b>{caseTitle(c)}</b>{!work && c.degree ? <><br /><small class="mute">{c.degree}</small></> : null}{status === 'closed' ? <span class="tag" style={{ marginInlineStart: 6 }}>{work ? 'خلص' : 'منتهية'}</span> : null}</td>
        <td>{D.nameOf(c.cc)}</td>
        <td>{work ? c.court : <>{c.opponent || '—'}<br /><small class="mute">{c.court}{c.circuit ? ` — دائرة ${c.circuit}` : ''}</small></>}</td>
        <td class="num">{next ? fmtDate(next.d) : <span class="mute">—</span>}</td>
        <td>{last ? <small>{last.decision} <span class="mute num">({fmtDate(last.d)})</span></small> : <span class="mute">—</span>}</td>
      </tr>)}</tbody>
    </table></div>}
  </>);
}

function CaseView({ c, D, onClose }) {
  if (!c) return null;
  const ss = [...(D.byCase[c.id] || [])].sort((a, b) => (a.d < b.d ? 1 : -1));
  const t = today();
  const next = ss.filter((s) => s.status !== 'done' && s.d >= t).sort((a, b) => (a.d < b.d ? -1 : 1))[0];
  const last = ss.find((s) => s.status === 'done') || c.last;
  const status = c.closed ? 'closed' : caseStatus(c, ss);
  const poas = D.poas.filter((p) => (p.ccs || []).includes(c.cc));
  const files = D.files.filter((f) => f.cc === c.cc && (!c.no || String(f.caseNo || '') === String(c.no)));
  return (
    <Modal title={(c.work ? 'عمل إداري: ' : '') + caseTitle(c)} onClose={onClose} wide>
      <div class="form">
        <div class="kboxes">
          <div class="kbox"><h4><Icon name="users-round" size={15} />الموكل</h4><b>{D.nameOf(c.cc)}</b>{c.clientRole && !c.work ? <small class="mute">{c.clientRole}</small> : null}</div>
          <div class="kbox mid">
            <div><small class="mute">{c.work ? 'المتابعة الجاية' : 'الجلسة القادمة'}</small>{next ? <b>{dayName(next.d)} {fmtDate(next.d)}</b> : <b class="mute">مفيش حاجة جاية</b>}</div>
            <div><small class="mute">{c.work ? 'آخر ما تم' : 'آخر قرار'}</small>{last ? <b>{last.decision} <span class="mute num">{fmtDate(last.d)}</span></b> : <b class="mute">لسه مفيش</b>}</div>
            {c.no ? <div><small class="mute">{c.work ? 'رقم الطلب / الملف' : 'رقم الدعوى'}</small><b class="num">{c.no}{c.year ? ' / ' + c.year : ''}</b></div> : null}
          </div>
          <div class="kbox"><h4><Icon name={c.work ? 'landmark' : 'user-round-x'} size={15} />{c.work ? 'الجهة' : 'الخصوم'}</h4><b>{c.work ? c.court : (c.opponent || '—')}</b>{!c.work && c.oppRole ? <small class="mute">{c.oppRole}</small> : null}</div>
        </div>
        <div class="row" style={{ gap: 6 }}><span class="tag">{c.work ? (status === 'closed' ? 'خلص' : 'شغال') : CASE_STATUS[status]}</span>{c.degree && !c.work && <span class="tag">{c.degree}</span>}</div>
        <div class="f2" style={{ fontSize: 15 }}>
          {!c.work && <div><span class="mute">المحكمة: </span>{c.court}{c.circuit ? ` — دائرة ${c.circuit}` : ''}</div>}
          <div><span class="mute">الموضوع: </span>{c.subject || '—'}</div>
          <div><span class="mute">المحامين: </span>{(c.lawyers || []).join('، ') || '—'}</div>
          <div><span class="mute">التوكيل: </span>{c.poa || '—'}{c.box ? <> · <span class="mute">مكان الملف: </span>{c.box}</> : null}</div>
        </div>
        {c.notes && <div class="card" style={{ background: 'var(--bg)' }}>{c.notes}</div>}
        <section class="card"><h3><Icon name="history" />{c.work ? 'المتابعات' : 'الجلسات والقرارات'}</h3>
          {!ss.length && <div class="mute">{c.work ? 'مفيش متابعات' : 'مفيش جلسات'}</div>}
          <div class="tlist">{ss.map((s) => <div key={s.id} class={'act tli ' + (s.status === 'done' ? 'done' : s.d < t ? 'late' : 'next')}>
            <span style={{ minWidth: 0 }}><b class="num">{fmtDate(s.d)}</b>{' ← '}{s.status === 'done' ? <>{s.decision}{s.judgment ? <span class="tag" style={{ marginInlineStart: 6 }}>{s.judgment.outcome}</span> : ''}{s.next ? <>{' ← '}<span class="num">{fmtDate(s.next)}</span></> : ''}{s.note ? <small class="mute" style={{ display: 'block' }}>{s.note}</small> : ''}{s.summary ? <small class="mute" style={{ display: 'block' }}>{s.summary}</small> : ''}</> : s.d < t ? <span class="bad">عدّت ومستنية القرار</span> : <span class="mute">جاية</span>}{s.who ? <small class="mute"> · {s.who}</small> : ''}{s.need && s.status !== 'done' ? <small class="mute" style={{ display: 'block' }}>المطلوب: {s.need}</small> : ''}</span>
          </div>)}</div>
        </section>
        {(poas.length > 0 || files.length > 0) && <section class="card"><h3><Icon name="stamp" />توكيلات الموكل وملفات الحفظ</h3>
          {poas.map((p) => <div key={p.id} class="act"><span>توكيل <b class="num">{p.seq}</b> — {p.no ? `${p.no}${p.letter ? ' ' + p.letter : ''} لسنة ${p.year || ''}` : ''} {p.office || ''}{p.capacity && p.capacity !== 'عن نفسه' ? ` · ${p.capacity} عن ${p.onBehalf}` : ''}</span><span class="tag fixed">{p.status}</span></div>)}
          {files.map((f) => <div key={f.id} class="act"><span>ملف حفظ: {f.box} — رقم <b class="num">{f.no}</b></span><span class="tag fixed">{f.status}</span></div>)}
        </section>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- clients and their expenses
function Clients({ D, onClient }) {
  const [q, setQ] = useState('');
  const y = today().slice(0, 4);
  const exp = {}; for (const r of D.rows) if (+r.o && String(r.d).startsWith(y)) exp[r.cc] = (exp[r.cc] || 0) + +r.o;
  const list = (D.view.clients || []).filter((c) => !q.trim() || loose(c.name + ' ' + (c.phone || '')).includes(loose(q))).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return (<>
    <div class="card row"><input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالاسم أو التليفون" style={{ flex: 1 }} /></div>
    {!list.length ? <Empty>مفيش موكلين</Empty> : <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>الموكل</th><th>التليفون</th><th class="n">قضايا وأعمال</th><th class="n">مصاريف {num(y)}</th></tr></thead>
      <tbody>{list.map((c) => <tr key={c.id} class="click" onClick={() => onClient(c.id)}>
        <td><b>{c.name}</b></td><td class="num" dir="ltr">{c.phone || '—'}</td>
        <td class="n">{num(D.cases.filter((x) => x.cc === c.id).length)}</td><td class="n"><Money v={exp[c.id] || 0} /></td>
      </tr>)}</tbody>
    </table></div>}
  </>);
}

function ClientView({ cc, D, onCase, onClose }) {
  const c = D.client[cc] || {};
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`), [to, setTo] = useState(today());
  const mine = D.cases.filter((x) => x.cc === cc).sort((a, b) => (+b.ts || 0) - (+a.ts || 0));
  const rows = D.rows.filter((r) => r.cc === cc && r.d >= from && r.d <= to).sort((a, b) => (a.d < b.d ? -1 : 1));
  const tot = rows.reduce((a, r) => a + (+r.o || 0), 0), dep = rows.reduce((a, r) => a + (+r.i || 0), 0);
  const print = () => htmlToPdf(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>body{font-family:Tahoma,Arial;padding:24px;font-size:13px}h1{font-size:18px;margin:0 0 4px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px;text-align:right}th{background:#eee}td.n{text-align:left}</style></head><body>
    <h1>مصاريف ${esc(c.name || '')}</h1><div>من ${esc(fmtDate(from))} إلى ${esc(fmtDate(to))}</div><br>
    <table><tr><th>التاريخ</th><th>البند</th><th>البيان</th><th>مصروفات</th><th>مسدد</th></tr>${rows.map((r) => `<tr><td>${esc(fmtDate(r.d))}</td><td>${esc(r.an)}</td><td>${esc(r.st)}</td><td class="n">${r.o ? money2(r.o) : ''}</td><td class="n">${r.i ? money2(r.i) : ''}</td></tr>`).join('')}
    <tr><th colspan="3">الإجمالي</th><th>${money2(tot)}</th><th>${money2(dep)}</th></tr></table></body></html>`, `مصاريف ${c.name || ''}.pdf`, { sub: 'مصاريف الموكلين' });
  return (
    <Modal title={c.name || 'موكل'} onClose={onClose} wide>
      <div class="form">
        {c.phone && <div>التليفون: <b class="num" dir="ltr">{c.phone}</b></div>}
        <section class="card"><h3><Icon name="folder-open" />قضاياه وأعماله ({num(mine.length)})</h3>
          {!mine.length && <div class="mute">مفيش</div>}
          {mine.map((x) => <button key={x.id} class="act" style={{ width: '100%', background: 'none', border: 0, textAlign: 'start', font: 'inherit', cursor: 'pointer' }} onClick={() => onCase(x.id)}><span><b>{x.work ? 'عمل إداري: ' : ''}{caseTitle(x)}</b><small class="mute"> · {x.court}</small></span></button>)}
        </section>
        <section class="card"><div class="row" style={{ justifyContent: 'space-between', gap: 8 }}><h3 style={{ margin: 0 }}><Icon name="receipt" />المصاريف بالتفصيل</h3><button class="btn sm" onClick={print}><Icon name="printer" size={15} />اطبع / PDF</button></div>
          <div class="row" style={{ gap: 8, margin: '8px 0' }}><span class="mute fixed">من</span><DateInput value={from} onInput={(e) => setFrom(e.target.value)} style={{ width: 160, flex: 'none' }} /><span class="mute fixed">لحد</span><DateInput value={to} onInput={(e) => setTo(e.target.value)} style={{ width: 160, flex: 'none' }} /></div>
          {!rows.length ? <div class="mute">مفيش مصاريف في الفترة دي</div> : <div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>التاريخ</th><th>البند</th><th>البيان</th><th class="n">مصروفات</th><th class="n">مسدد</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id}><td class="num">{fmtDate(r.d)}</td><td>{r.an}</td><td>{r.st}</td><td class="n">{r.o ? <Money v={r.o} /> : ''}</td><td class="n">{r.i ? <Money v={r.i} /> : ''}</td></tr>)}
              <tr style={{ fontWeight: 700 }}><td colspan={3}>الإجمالي</td><td class="n"><Money v={tot} /></td><td class="n"><Money v={dep} /></td></tr></tbody>
          </table></div>}
        </section>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- POAs and archive files
function Files({ D }) {
  const [q, setQ] = useState('');
  const k = loose(q);
  const poas = D.poas.filter((p) => !k || loose([p.seq, p.no, p.year, ...(p.ccs || []).map(D.nameOf), ...(p.names || []), p.onBehalf].join(' ')).includes(k)).sort((a, b) => (+b.seq || 0) - (+a.seq || 0));
  const files = D.files.filter((f) => !k || loose([f.box, f.no, D.nameOf(f.cc), f.client, f.opponent, f.caseNo, f.subject].join(' ')).includes(k));
  return (<>
    <div class="card row"><input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر برقم التوكيل أو اسم الموكل أو الصندوق" style={{ flex: 1 }} /></div>
    <section class="card"><h3><Icon name="stamp" />التوكيلات ({num(poas.length)})</h3>
      {!poas.length ? <div class="mute">مفيش</div> : <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th class="n">مسلسل</th><th>الموكل</th><th>رقم التوكيل</th><th>المكتب</th><th>الحالة</th></tr></thead>
        <tbody>{poas.map((p) => <tr key={p.id}><td class="n num">{p.seq}</td><td>{(p.ccs || []).map(D.nameOf).filter(Boolean).join('، ') || (p.names || []).join('، ')}{p.onBehalf ? <><br /><small class="mute">{p.capacity} عن {p.onBehalf}</small></> : null}</td><td class="num">{p.no}{p.letter ? ' ' + p.letter : ''}{p.year ? ' لسنة ' + p.year : ''}</td><td>{p.office || '—'}</td><td><span class="tag">{p.status}</span></td></tr>)}</tbody>
      </table></div>}
    </section>
    <section class="card"><h3><Icon name="archive" />ملفات الحفظ ({num(files.length)})</h3>
      {!files.length ? <div class="mute">مفيش</div> : <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>الموكل</th><th>الموضوع / الدعوى</th><th>الصندوق</th><th class="n">رقم</th><th>الحالة</th></tr></thead>
        <tbody>{files.map((f) => <tr key={f.id}><td>{D.nameOf(f.cc) || f.client}</td><td>{f.caseNo ? `${f.caseNo}${f.year ? ' لسنة ' + f.year : ''}` : f.subject || f.workType || '—'}{f.court ? <><br /><small class="mute">{f.court}</small></> : null}</td><td>{f.box}</td><td class="n num">{f.no}</td><td><span class="tag">{f.status}</span></td></tr>)}</tbody>
      </table></div>}
    </section>
  </>);
}

// ---------------------------------------------------------------- its account with our office
function Account({ D, pid, onClient }) {
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`), [to, setTo] = useState(today());
  const p = { clients: (D.view.clients || []).map((c) => c.id), opts: D.view.opts || {}, entries: D.view.entries || [] };
  const s = useMemo(() => partnerSheet({ id: pid, p, rows: D.rows, cases: D.cases, sessions: D.sessions, fees: D.fees, from, to }), [D, pid, from, to]);
  const period = `عن الفترة من ${fmtDate(from)} إلى ${fmtDate(to)}`;
  const pdf = () => htmlToPdf(partnerStatementHtml({ office: D.view.office || {}, name: D.view.name, period, sheet: s, clientName: D.nameOf }), `كشف حساب ${D.view.name} ${today()}.pdf`, { sub: 'كشوف الحساب' });
  return (<>
    <div class="card row" style={{ gap: 8 }}>
      <span class="mute fixed">الفترة من</span><DateInput value={from} onInput={(e) => setFrom(e.target.value)} style={{ width: 165, flex: 'none' }} />
      <span class="mute fixed">لحد</span><DateInput value={to} onInput={(e) => setTo(e.target.value)} style={{ width: 165, flex: 'none' }} />
      <button class="btn sm pri fixed" onClick={pdf}><Icon name="printer" size={15} />كشف الحساب PDF</button>
    </div>
    <div class="kboxes" style={{ marginBottom: 10 }}>
      <div class="kbox"><small class="mute">مصاريف الموكلين في الفترة</small><b style={{ fontSize: 20 }}><Money v={s.lines.find((x) => x.k === 'exp')?.amt || 0} /></b></div>
      <div class="kbox mid" style={{ background: s.due > 0 ? '#fdecec' : '#e8f6ef' }}><small class="mute">{s.due > 0 ? 'المستحق لمكتب الأستاذ مينا' : s.due < 0 ? 'الرصيد لصالحكم' : 'الرصيد'}</small><b style={{ fontSize: 22 }}><Money v={Math.abs(s.due)} /></b></div>
    </div>
    <section class="card"><h3><Icon name="file-text" />الحساب</h3>
      <div class="tbl-wrap"><table class="tbl"><tbody>
        {s.prevDue !== 0 && <tr><td>رصيد سابق ({s.prevDue > 0 ? 'مستحق' : 'لصالحكم'})</td><td class="n"><Money v={Math.abs(s.prevDue)} /></td></tr>}
        {s.lines.map((x) => <tr key={x.k}><td>{x.label}{x.count ? <small class="mute"> — {num(x.count)}</small> : ''}</td><td class="n"><Money v={Math.abs(x.amt)} />{x.amt < 0 ? <small class="mute"> (لصالحكم)</small> : ''}</td></tr>)}
        <tr style={{ fontWeight: 700 }}><td>الرصيد</td><td class="n"><Money v={Math.abs(s.due)} /></td></tr>
      </tbody></table></div>
    </section>
    <section class="card"><h3><Icon name="users" />مصاريف كل موكل في الفترة</h3>
      {!s.byClient.length ? <div class="mute">مفيش</div> : s.byClient.map((x) => <button key={x.cc} class="act" style={{ width: '100%', background: 'none', border: 0, textAlign: 'start', font: 'inherit', cursor: 'pointer' }} onClick={() => onClient(x.cc)}><span>{D.nameOf(x.cc)}</span><b><Money v={x.exp} /></b></button>)}
    </section>
  </>);
}
