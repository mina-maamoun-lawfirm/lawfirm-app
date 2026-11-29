import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, run, toast, Empty, Icon, SureButton, useLocal } from '../kit.jsx';
import { fmtDate, today, toArDigits, timeAgo } from '../format.js';
import { loose } from '../../core/lists.js';
import { TREASURY } from '../../core/calc.js';
import { CASE_KINDS, DEGREES, CASE_STATUS, caseStatus, openDeadlines, missingDecisions, caseTitle, addDays, daysBetween, deadlineTypes, DEFAULT_DEADLINES } from '../../core/cases.js';
import { DecisionModal } from '../Decision.jsx';
import { htmlToPdf } from '../platform.js';
import { esc } from '../format.js';
import { HolderName } from './common.jsx';
import { openWhatsApp } from './Clients.jsx';

const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const dayName = (d) => DAYS[new Date(d + 'T12:00:00Z').getUTCDay()];
const ST_TAG = { open: '', reserved: 'amber', judged: 'green', struck: 'red', stopped: 'red', closed: '' };

export function useCaseIndex() {
  const { cases = [], sessions = [] } = useAdmin();
  return useMemo(() => {
    const byCase = {};
    for (const s of sessions) (byCase[s.caseId] ||= []).push(s);
    const cIdx = Object.fromEntries(cases.map((c) => [c.id, c]));
    return { byCase, cIdx };
  }, [cases, sessions]);
}

// ---------------------------------------------------------------- messages to clients
const RECENT = 14;
export function clientMessages(sessions, cases, t = today()) {
  const cIdx = Object.fromEntries(cases.map((c) => [c.id, c]));
  const tm = addDays(t, 1);
  const after = sessions.filter((s) => s.status === 'done' && s.decision && !s.msg && s.doneAt && (Date.now() - s.doneAt) < RECENT * 864e5 && cIdx[s.caseId] && !cIdx[s.caseId].pending);
  const remind = []; // reminders before a session go to the lawyers as app notifications only
  return { after, remind, cIdx };
}
export const clientMsgCount = (sessions, cases) => { const m = clientMessages(sessions, cases); return m.after.length + m.remind.length; };
function msgText(kind, s, c, client, office) {
  const no = caseTitle(c), court = `${s.court}${s.circuit ? ' — الدائرة ' + s.circuit : ''}`;
  const sign = `\n\n${office?.name || 'مكتب مينا مأمون للاستشارات القانونية'}`;
  if (kind === 'remind') return `السيد/ ${client}\nتحية طيبة وبعد،\nنذكّر سيادتكم بأن الدعوى رقم ${no} منظورة غدًا ${dayName(s.d)} الموافق ${fmtDate(s.d)} أمام ${court}.${sign}`;
  if (s.decision === 'حكم') return `السيد/ ${client}\nتحية طيبة وبعد،\nنحيط سيادتكم علمًا بأنه بجلسة ${fmtDate(s.d)} صدر الحكم في الدعوى رقم ${no} المنظورة أمام ${court}${s.note ? `، وكان منطوقه: ${s.note}` : ''}.${s.deadline?.due ? `\nوآخر ميعاد لـ${s.deadline.name} هو ${fmtDate(s.deadline.due)}.` : ''}\nوسنتواصل مع سيادتكم لبحث الخطوات القادمة.${sign}`;
  return `السيد/ ${client}\nتحية طيبة وبعد،\nنحيط سيادتكم علمًا بأنه بجلسة ${fmtDate(s.d)} في الدعوى رقم ${no} المنظورة أمام ${court}، قررت المحكمة: ${s.decision}${s.note ? ` (${s.note})` : ''}.${s.next ? `\nوموعد الجلسة القادمة ${dayName(s.next)} الموافق ${fmtDate(s.next)}.` : ''}${sign}`;
}
function ClientMessages() {
  const { sessions = [], cases = [], idx, phones = {}, db, settings } = useAdmin();
  const { after, remind, cIdx } = clientMessages(sessions, cases);
  const Row = ({ s, kind }) => { const c = cIdx[s.caseId]; const client = idx.ent[c?.cc || s.cc]?.name || ''; const text = msgText(kind, s, c, client, settings.office); const field = kind === 'remind' ? 'remind' : 'msg'; return (
    <div class="card" style={{ display: 'grid', gap: 6 }}>
      <div class="row" style={{ justifyContent: 'space-between' }}><b>{client}</b><small class="mute">{caseTitle(c)} · {fmtDate(s.d)}</small></div>
      <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, background: 'var(--bg)', borderRadius: 10, padding: 10 }}>{text}</div>
      <div class="row" style={{ gap: 6, justifyContent: 'flex-start' }}>
        <button class="btn sm ok" onClick={() => { openWhatsApp(phones[c?.cc || s.cc] || '', text); run(() => db.markSessionMsg(s, field)); }}><Icon name="message-circle" size={16} />واتساب{phones[c?.cc || s.cc] ? '' : ' (اختار الرقم)'}</button>
        <button class="btn sm" onClick={() => { navigator.clipboard.writeText(text); toast('اتنسخت'); }}>نسخ</button>
        <button class="btn sm" onClick={() => run(() => db.markSessionMsg(s, field), 'اتشالت من القايمة')}>مش محتاجة</button>
      </div>
    </div>); };
  return (<>
    <div class="mute" style={{ fontSize: 13 }}>بعد كل جلسة بتتجهز رسالة للموكل بالقرار والجلسة الجاية، أو بالحكم لما يصدر. «واتساب» بيفتح المحادثة والرسالة جاهزة، وبيشيلها من القايمة.</div>
    <h3>قرارات الجلسات ({toArDigits(after.length)})</h3>
    {!after.length ? <div class="mute">مفيش</div> : after.map((s) => <Row key={'a' + s.id} s={s} kind="after" />)}
  </>);
}

function PendingCases() {
  const { cases = [], idx, db } = useAdmin();
  const [open, setOpen] = useState(null);
  const list = cases.filter((c) => c.pending);
  if (!list.length) return null;
  return (
    <div class="card" style={{ border: '2px solid #ef9f27' }}>
      <b><Icon name="file-plus" /> قضايا سجلها المحامين ومستنية اعتمادك ({toArDigits(list.length)})</b>
      {list.map((c) => <div key={c.id} class="act"><span>{caseTitle(c)} · {c.court} · {idx.ent[c.cc]?.name || <span class="bad">موكل جديد — اعتمده من «الموكلين»</span>} · سجلها {(c.lawyers || []).map((x) => idx.hol[x]?.name).join('، ')}</span>
        <span class="row fixed" style={{ gap: 6 }}><button class="btn sm" onClick={() => setOpen(c)}>راجع</button><button class="btn sm ok" disabled={!idx.ent[c.cc]} onClick={() => run(() => db.saveCase({ ...c, pending: false, approvedAt: Date.now() }), 'تم اعتماد القضية')}>اعتماد</button></span></div>)}
      {open && <CaseModal c={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function Cases() {
  const { sessions = [], settings } = useAdmin();
  const [tab, setTab] = useLocal('casesTab', 'agenda');
  const t = today();
  const miss = missingDecisions(sessions, t).length;
  const dls = openDeadlines(sessions, t).filter((x) => x.left <= 7).length;
  const { cases = [] } = useAdmin();
  const msgs = clientMsgCount(sessions, cases);
  const TABS = [['agenda', `الأجندة${miss ? ` (${toArDigits(miss)} من غير قرار)` : ''}`], ['cases', 'القضايا'], ['dl', `مواعيد الطعن${dls ? ` (${toArDigits(dls)})` : ''}`], ['msg', `رسايل الموكلين${msgs ? ` (${toArDigits(msgs)})` : ''}`]];
  return (
    <>
      <Top title="القضايا والجلسات"><div class="seg">{TABS.map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div></Top>
      <div class="page">
        <PendingCases />
        {tab === 'agenda' && <Agenda />}
        {tab === 'msg' && <ClientMessages />}
        {tab === 'cases' && <CaseList />}
        {tab === 'dl' && <Deadlines />}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- agenda
function Agenda() {
  const { sessions = [], lists, idx, db, user, settings, can } = useAdmin();
  const { cIdx } = useCaseIndex();
  const t = today();
  const [range, setRange] = useLocal('agRange', 'week');
  const [from, setFrom] = useState(t);
  const [who, setWho] = useState(''), [court, setCourt] = useState('');
  const [dec, setDec] = useState(null), [openCase, setOpenCase] = useState(null);
  const R = { today: [t, t], tomorrow: [addDays(t, 1), addDays(t, 1)], week: [t, addDays(t, 6)], next: [addDays(t, 7), addDays(t, 13)], day: [from, from] }[range];
  const miss = missingDecisions(sessions, t);
  const courts = [...new Set(sessions.map((s) => s.court).filter(Boolean))].sort();
  const list = sessions.filter((s) => s.d >= R[0] && s.d <= R[1] && (!who || s.h === who) && (!court || s.court === court)).sort((a, b) => (a.d + a.court < b.d + b.court ? -1 : 1));
  const byDay = {}; for (const s of list) (byDay[s.d] ||= []).push(s);
  const lawyers = lists.holders.filter((x) => x.id !== TREASURY && !x.off);
  const prevOf = (s) => sessions.find((x) => x.id === s.prevId);
  const reassign = (s, h_) => run(() => db.saveSession({ ...s, h: h_ }), 'اتغيّر المحامي');
  const roll = (d, items) => {
    const groups = {}; for (const s of items) (groups[s.court || '—'] ||= []).push(s);
    const o = settings.office || {};
    const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>body{font-family:Tahoma,Arial;padding:24px;font-size:13px}h1{font-size:18px;margin:0}h2{font-size:15px;margin:18px 0 6px;background:#eee;padding:6px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:6px;text-align:right}th{background:#f4f4f4}</style></head><body>
      <h1>${esc(o.name || '')} — رول جلسات ${esc(dayName(d))} ${esc(d)}</h1>
      ${Object.entries(groups).map(([c, ss]) => `<h2>${esc(c)}</h2><table><tr><th>م</th><th>الدائرة</th><th>رقم الدعوى</th><th>الموكل</th><th>الخصم</th><th>آخر قرار</th><th>المحامي</th><th>القرار</th></tr>${ss.map((s, i) => { const cs = cIdx[s.caseId]; const p = prevOf(s); return `<tr><td>${i + 1}</td><td>${esc(s.circuit || cs?.circuit || '')}</td><td>${esc(caseTitle(cs) || s.title)}</td><td>${esc(idx.ent[cs?.cc || s.cc]?.name || '')}</td><td>${esc(cs?.opponent || '')}</td><td>${esc(p ? p.decision + (p.note ? ' — ' + p.note : '') : '')}</td><td>${esc(idx.hol[s.h]?.name || '')}</td><td style="width:22%"></td></tr>`; }).join('')}</table>`).join('')}
    </body></html>`;
    return htmlToPdf(html, `رول جلسات ${d}.pdf`, { sub: 'رول الجلسات' });
  };
  return (<>
    {miss.length > 0 && <div class="card" style={{ border: '2px solid #e24b4a' }}>
      <b class="bad"><Icon name="octagon-exclamation-point" /> جلسات عدّت ومفيش قرار متسجل ({toArDigits(miss.length)})</b>
      {miss.slice(0, 12).map((s) => <div key={s.id} class="act"><span>{fmtDate(s.d)} · {caseTitle(cIdx[s.caseId]) || s.title} · {idx.ent[cIdx[s.caseId]?.cc || s.cc]?.name} · <HolderName hol={idx.hol[s.h]} /></span><button class="btn sm fixed" onClick={() => setDec(s)}>سجّل القرار</button></div>)}
    </div>}
    <div class="row" style={{ gap: 8 }}>
      <div class="seg">{[['today', 'النهارده'], ['tomorrow', 'بكرة'], ['week', 'الأسبوع ده'], ['next', 'الأسبوع الجاي'], ['day', 'يوم معيّن']].map(([k, l]) => <button key={k} aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}</div>
      {range === 'day' && <input type="date" value={from} onInput={(e) => setFrom(e.target.value)} style={{ width: 170, flex: 'none' }} />}
      <select value={who} onChange={(e) => setWho(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل المحامين</option>{lawyers.map((x) => <option value={x.id}>{x.name}</option>)}</select>
      <select value={court} onChange={(e) => setCourt(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل المحاكم</option>{courts.map((x) => <option value={x}>{x}</option>)}</select>
    </div>
    {!list.length ? <Empty>مفيش جلسات في الفترة دي</Empty> : Object.entries(byDay).map(([d, items]) => (
      <section key={d} class="card">
        <div class="row" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>{dayName(d)} {fmtDate(d)} {d === t && <span class="tag green">النهارده</span>} <small class="mute">({toArDigits(items.length)} جلسة)</small></h3><button class="btn sm" onClick={() => roll(d, items)}><Icon name="printer" />رول اليوم</button></div>
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>المحكمة / الدائرة</th><th>الدعوى</th><th>الموكل</th><th>الخصم</th><th>آخر قرار</th><th>المحامي</th><th></th></tr></thead>
          <tbody>{items.map((s) => { const cs = cIdx[s.caseId]; const p = prevOf(s); return (
            <tr key={s.id}>
              <td>{s.court}{(s.circuit || cs?.circuit) ? <><br /><small class="mute">دائرة {s.circuit || cs?.circuit}</small></> : ''}</td>
              <td class="click" onClick={() => cs && setOpenCase(cs)}><b>{caseTitle(cs) || s.title}</b></td>
              <td>{idx.ent[cs?.cc || s.cc]?.name}</td><td>{cs?.opponent}</td>
              <td><small>{p ? `${p.decision}${p.note ? ' — ' + p.note : ''}` : 'أول جلسة'}</small></td>
              <td>{can('cases') ? <select value={s.h} onChange={(e) => reassign(s, e.target.value)} style={{ minHeight: 34 }}>{lawyers.map((x) => <option value={x.id}>{x.name}</option>)}</select> : idx.hol[s.h]?.name}</td>
              <td>{s.status === 'done' ? <span class="tag green" title={s.note}>{s.decision}</span> : <button class="btn sm" onClick={() => setDec(s)}>القرار</button>}</td>
            </tr>); })}</tbody>
        </table></div>
      </section>))}
    {dec && <DecisionModal s={dec} caseDoc={cIdx[dec.caseId]} db={db} by={user.uid} settings={settings} onClose={() => setDec(null)} />}
    {openCase && <CaseModal c={openCase} onClose={() => setOpenCase(null)} />}
  </>);
}

// ---------------------------------------------------------------- case list
function CaseList() {
  const { cases = [], idx, lists } = useAdmin();
  const { byCase } = useCaseIndex();
  const [q, setQ] = useState(''), [st, setSt] = useLocal('caseSt', 'active'), [who, setWho] = useState('');
  const [open, setOpen] = useState(null);
  const t = today();
  const rows = useMemo(() => cases.map((c) => { const ss = byCase[c.id] || []; const up = ss.filter((s) => s.status !== 'done' && s.d >= t).sort((a, b) => (a.d < b.d ? -1 : 1))[0]; return { c, ss, status: caseStatus(c, ss), next: up }; }), [cases, byCase]);
  const k = loose(q);
  const list = rows.filter(({ c, status }) => (st === 'all' || (st === 'active' ? status !== 'closed' : status === st)) && (!who || (c.lawyers || []).includes(who))
    && (!k || loose([c.no, c.year, c.opponent, c.subject, c.court, c.poa, c.box, idx.ent[c.cc]?.name].join(' ')).includes(k)))
    .sort((a, b) => ((a.next?.d || '9') < (b.next?.d || '9') ? -1 : 1));
  const lawyers = lists.holders.filter((x) => x.id !== TREASURY && !x.off);
  return (<>
    <div class="row" style={{ gap: 8 }}>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر برقم الدعوى أو الموكل أو الخصم أو رقم التوكيل أو الصندوق" style={{ flex: 1, minWidth: 240 }} />
      <select value={st} onChange={(e) => setSt(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="active">الشغالة</option>{Object.entries(CASE_STATUS).map(([k2, l]) => <option value={k2}>{l}</option>)}<option value="all">الكل</option></select>
      <select value={who} onChange={(e) => setWho(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل المحامين</option>{lawyers.map((x) => <option value={x.id}>{x.name}</option>)}</select>
      <button class="btn pri" onClick={() => setOpen({})}><Icon name="plus" />قضية جديدة</button>
    </div>
    {!list.length ? <Empty>{cases.length ? 'مفيش نتايج' : 'ابدأ بإضافة أول قضية، ومعاها ميعاد أول جلسة'}</Empty> : (
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>الدعوى</th><th>الموكل</th><th>الخصم</th><th>المحكمة</th><th>المحامي</th><th>الجلسة الجاية</th><th>الحالة</th></tr></thead>
        <tbody>{list.map(({ c, status, next }) => (
          <tr key={c.id} class="click" onClick={() => setOpen(c)}>
            <td><b>{caseTitle(c)}</b><br /><small class="mute">{c.degree}{c.subject ? ' · ' + c.subject : ''}</small></td>
            <td>{idx.ent[c.cc]?.name}<br /><small class="mute">{c.clientRole}</small></td><td>{c.opponent}</td>
            <td>{c.court}{c.circuit ? <><br /><small class="mute">دائرة {c.circuit}</small></> : ''}</td>
            <td>{(c.lawyers || []).map((x) => idx.hol[x]?.name?.split(' ')[0]).join('، ')}</td>
            <td class="num">{next ? <>{fmtDate(next.d)}<br /><small class="mute">بعد {toArDigits(daysBetween(t, next.d))} يوم</small></> : '—'}</td>
            <td>{c.pending ? <span class="tag amber">مستنية اعتماد</span> : <span class={'tag ' + ST_TAG[status]}>{CASE_STATUS[status]}</span>}</td>
          </tr>))}</tbody>
      </table></div>
    )}
    {open && <CaseModal c={open.id ? open : null} onClose={() => setOpen(null)} />}
  </>);
}

// ---------------------------------------------------------------- one case
export function CaseModal({ c: c0, onClose }) {
  const { db, lists, idx, user, settings, can, rows = [], fees = [] } = useAdmin();
  const { byCase, cIdx } = useCaseIndex();
  const [forked, setForked] = useState(false);
  const c = forked || !c0 ? null : cIdx[c0.id] || c0;
  const [f, setF] = useState(() => c0 ? { ...c0 } : { no: '', year: today().slice(0, 4), kind: 'مدني', degree: 'أول درجة', court: '', circuit: '', cc: '', clientRole: 'مدعي', opponent: '', subject: '', lawyers: [], poa: '', box: '', notes: '', first: '' });
  const [edit, setEdit] = useState(!c);
  const [dec, setDec] = useState(null);
  const [add, setAdd] = useState('');
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const ss = (c && byCase[c.id] || []).slice().sort((a, b) => (a.d < b.d ? 1 : -1));
  const lawyers = lists.holders.filter((x) => x.id !== TREASURY && (!x.off || (f.lawyers || []).includes(x.id)));
  const courts = useMemo(() => [...new Set(Object.values(cIdx).map((x) => x.court).filter(Boolean))], [cIdx]);
  const clients = lists.entities.filter((e) => e.type !== 'office' && (!e.off || e.id === f.cc));
  const status = c ? caseStatus(c, ss) : 'open';
  const spent = c ? rows.filter((r) => r.cc === c.cc).reduce((a, r) => a + (+r.o || 0), 0) : 0;
  const save = async () => {
    if (!f.no.trim()) return toast('اكتب رقم الدعوى'); if (!f.cc) return toast('اختار الموكل'); if (!f.court.trim()) return toast('اكتب المحكمة'); if (!f.lawyers.length) return toast('اختار المحامي المسؤول');
    const { first, ...rest } = f;
    const out = { ...rest, no: f.no.trim(), court: f.court.trim(), circuit: (f.circuit || '').trim(), ts: c?.ts || Date.now(), by: c?.by || user.uid, upd: Date.now() };
    const ok = await run(async () => {
      const id = await db.saveCase(out);
      if (!c && first) await db.saveSession({ caseId: id, d: first, h: f.lawyers[0], court: out.court, circuit: out.circuit, cc: out.cc, title: caseTitle(out), status: 'upcoming', ts: Date.now(), by: user.uid });
      // keep the copies on upcoming sessions in step with the case
      if (c) for (const s of ss.filter((x) => x.status !== 'done')) if (s.court !== out.court || s.circuit !== out.circuit || s.title !== caseTitle(out) || s.cc !== out.cc) await db.saveSession({ ...s, court: out.court, circuit: out.circuit, title: caseTitle(out), cc: out.cc });
    }, 'اتحفظت القضية');
    if (ok) { if (c) setEdit(false); else onClose(); }
  };
  const addSession = () => { if (!add) return toast('اختار التاريخ'); run(() => db.saveSession({ caseId: c.id, d: add, h: (c.lawyers || [])[0], court: c.court, circuit: c.circuit || '', cc: c.cc, title: caseTitle(c), status: 'upcoming', ts: Date.now(), by: user.uid }), 'اتضافت الجلسة').then(() => setAdd('')); };
  const newDegree = () => { const { id, closed, ts, by, upd, ...base } = c; setF({ ...base, parent: c.id, degree: c.degree === 'أول درجة' ? 'استئناف' : 'نقض', no: '', year: today().slice(0, 4), court: '', circuit: '', first: '', clientRole: /مدعى عليه|مستأنف ضده/.test(c.clientRole) ? 'مستأنف ضده' : 'مستأنف' }); setForked(true); setEdit(true); };
  return (
    <Modal title={c ? caseTitle(c) : 'قضية جديدة'} onClose={onClose} wide>
      {c && !edit && <div class="form">
        <div class="row" style={{ gap: 6 }}><span class={'tag ' + ST_TAG[status]}>{CASE_STATUS[status]}</span><span class="tag">{c.degree}</span>{c.parent && cIdx[c.parent] && <span class="tag">طعن على {caseTitle(cIdx[c.parent])}</span>}</div>
        <div class="f2" style={{ fontSize: 15 }}>
          <div><span class="mute">الموكل: </span><b>{idx.ent[c.cc]?.name}</b> ({c.clientRole})</div><div><span class="mute">الخصم: </span><b>{c.opponent || '—'}</b></div>
          <div><span class="mute">المحكمة: </span>{c.court}{c.circuit ? ` — دائرة ${c.circuit}` : ''}</div><div><span class="mute">الموضوع: </span>{c.subject || '—'}</div>
          <div><span class="mute">المحامين: </span>{(c.lawyers || []).map((x) => idx.hol[x]?.name).join('، ')}</div><div><span class="mute">التوكيل: </span>{c.poa || '—'} · <span class="mute">مكان الملف: </span>{c.box || '—'}</div>
          <div><span class="mute">مصاريف الموكل لحد دلوقتي: </span><Money v={spent} /></div>
        </div>
        {c.notes && <div class="card" style={{ background: 'var(--bg)' }}>{c.notes}</div>}
        <section class="card"><h3><Icon name="history" />الجلسات</h3>
          {can('cases') && <div class="row" style={{ gap: 6, justifyContent: 'flex-start' }}><input type="date" value={add} onInput={(e) => setAdd(e.target.value)} style={{ width: 170 }} /><button class="btn sm" onClick={addSession}>+ جلسة</button></div>}
          {!ss.length && <div class="mute">مفيش جلسات</div>}
          {ss.map((s) => <div key={s.id} class="act" style={{ alignItems: 'flex-start' }}>
            <div><b>{dayName(s.d)} {fmtDate(s.d)}</b> <small class="mute">· {idx.hol[s.h]?.name}</small><br />
              {s.status === 'done' ? <span>{s.decision}{s.note ? ` — ${s.note}` : ''}{s.judgment ? <span class={'tag ' + (s.judgment.outcome === 'لصالحنا' ? 'green' : s.judgment.outcome === 'ضدنا' ? 'red' : 'amber')} style={{ marginInlineStart: 6 }}>{s.judgment.outcome}</span> : ''}{s.deadline?.due ? <small class="mute"> · آخر ميعاد {s.deadline.name}: {fmtDate(s.deadline.due)}{s.deadline.done ? ' ✓' : ''}</small> : ''}</span> : s.d < today() ? <span class="bad">عدّت ومفيش قرار</span> : <span class="mute">جاية</span>}</div>
            <span class="row fixed" style={{ gap: 6 }}><button class="btn sm" onClick={() => setDec(s)}>{s.status === 'done' ? 'تعديل القرار' : 'القرار'}</button>{can('cases') && <SureButton cls="btn sm bad" onClick={() => run(() => db.deleteSession(s.id), 'اتمسحت')}>مسح</SureButton>}</span>
          </div>)}
        </section>
        {can('cases') && <div class="acts" style={{ justifyContent: 'flex-start' }}>
          <button class="btn" onClick={() => setEdit(true)}><Icon name="pencil" />تعديل بيانات القضية</button>
          {c.degree !== 'نقض' && <button class="btn" onClick={newDegree}><Icon name="git-branch-plus" />{c.degree === 'أول درجة' ? 'رفع استئناف' : 'طعن بالنقض'}</button>}
          <button class="btn" onClick={() => run(() => db.saveCase({ ...c, closed: !c.closed }), c.closed ? 'اتفتحت تاني' : 'اتقفلت القضية').then(onClose)}>{c.closed ? 'افتح القضية تاني' : 'اقفل القضية (انتهت)'}</button>
          <SureButton onClick={() => run(() => db.deleteCase(c.id), 'اتمسحت القضية وجلساتها').then(onClose)}>مسح القضية</SureButton>
        </div>}
      </div>}
      {edit && <>
        <div class="form">
          <div class="f2">
            <Field label="رقم الدعوى"><input value={f.no} onInput={(e) => set('no')(e.target.value)} inputmode="numeric" autofocus /></Field>
            <Field label="لسنة"><input value={f.year} onInput={(e) => set('year')(e.target.value)} inputmode="numeric" /></Field>
            <Field label="النوع"><select value={f.kind} onChange={(e) => set('kind')(e.target.value)}>{CASE_KINDS.map((x) => <option>{x}</option>)}</select></Field>
            <Field label="الدرجة"><select value={f.degree} onChange={(e) => set('degree')(e.target.value)}>{DEGREES.map((x) => <option>{x}</option>)}</select></Field>
          </div>
          <div class="f2">
            <Field label="المحكمة"><input value={f.court} onInput={(e) => set('court')(e.target.value)} list="courts" placeholder="مثلًا: محكمة شمال القاهرة الابتدائية" /><datalist id="courts">{courts.map((x) => <option value={x} />)}</datalist></Field>
            <Field label="الدائرة"><input value={f.circuit} onInput={(e) => set('circuit')(e.target.value)} /></Field>
          </div>
          <div class="f2">
            <Field label="الموكل" hint={can('settings') ? '' : 'لو الموكل مش موجود، اطلب من المدير يضيفه'}><Combo value={f.cc} onChange={set('cc')} options={clients} /></Field>
            <Field label="صفته"><select value={f.clientRole} onChange={(e) => set('clientRole')(e.target.value)}>{['مدعي', 'مدعى عليه', 'مستأنف', 'مستأنف ضده', 'طاعن', 'مطعون ضده', 'متهم', 'مدعي بالحق المدني', 'مجني عليه'].map((x) => <option>{x}</option>)}</select></Field>
            <Field label="الخصم"><input value={f.opponent} onInput={(e) => set('opponent')(e.target.value)} /></Field>
          </div>
          <Field label="موضوع الدعوى"><input value={f.subject} onInput={(e) => set('subject')(e.target.value)} placeholder="مثلًا: إنهاء خدمة تعسفي، صحة توقيع، طرد للغصب" /></Field>
          <Field label="المحامين المسؤولين" hint="أول واحد بتروحله الجلسات تلقائي، وتقدر تغيّر محامي أي جلسة من الأجندة"><div class="row" style={{ gap: 6 }}>{lawyers.map((x) => <button type="button" key={x.id} class={'btn sm fixed' + (f.lawyers.includes(x.id) ? ' pri' : '')} onClick={() => set('lawyers')(f.lawyers.includes(x.id) ? f.lawyers.filter((y) => y !== x.id) : [...f.lawyers, x.id])}>{x.name}</button>)}</div></Field>
          <div class="f2">
            <Field label="رقم التوكيل" hint="الرقم الداخلي زي ما هو في فهرس التوكيلات"><input value={f.poa} onInput={(e) => set('poa')(e.target.value)} /></Field>
            <Field label="مكان الملف" hint="مثلًا: صندوق ١٢"><input value={f.box} onInput={(e) => set('box')(e.target.value)} /></Field>
            {!c && <Field label="ميعاد أول جلسة"><input type="date" value={f.first} onInput={(e) => set('first')(e.target.value)} /></Field>}
          </div>
          <Field label="ملاحظات"><textarea value={f.notes} onInput={(e) => set('notes')(e.target.value)} /></Field>
        </div>
        <div class="acts"><button class="btn pri" onClick={save}>حفظ</button><button class="btn" onClick={() => (c ? setEdit(false) : onClose())}>إلغاء</button></div>
      </>}
      {dec && <DecisionModal s={dec} caseDoc={c} db={db} by={user.uid} settings={settings} onClose={() => setDec(null)} />}
    </Modal>
  );
}

// ---------------------------------------------------------------- deadlines
function Deadlines() {
  const { sessions = [], idx, db, user, settings, can } = useAdmin();
  const { cIdx } = useCaseIndex();
  const t = today();
  const list = openDeadlines(sessions, t);
  const [types, setTypes] = useState(() => deadlineTypes(settings).map((x) => ({ ...x })));
  const [open, setOpen] = useState(null);
  return (<>
    {!list.length ? <Empty>مفيش مواعيد طعن شغالة</Empty> : (
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>الدعوى</th><th>الموكل</th><th>الميعاد</th><th>الحكم / القرار</th><th>آخر يوم</th><th></th></tr></thead>
        <tbody>{list.map((x) => { const cs = cIdx[x.session.caseId]; return (
          <tr key={x.session.id}>
            <td class="click" onClick={() => cs && setOpen(cs)}><b>{caseTitle(cs) || x.session.title}</b></td><td>{idx.ent[cs?.cc]?.name}</td><td>{x.name}</td>
            <td>{x.session.decision}{x.session.judgment ? ` (${x.session.judgment.outcome})` : ''} — {fmtDate(x.session.d)}</td>
            <td><b class={x.left < 0 ? 'bad' : ''}>{fmtDate(x.due)}</b><br /><span class={'tag ' + (x.left < 0 ? 'red' : x.left <= 7 ? 'red' : x.left <= 15 ? 'amber' : '')}>{x.left < 0 ? `فات من ${toArDigits(-x.left)} يوم` : x.left === 0 ? 'النهارده آخر يوم' : `فاضل ${toArDigits(x.left)} يوم`}</span></td>
            <td>{can('cases') && <span class="row" style={{ gap: 6, flexWrap: 'nowrap' }}><button class="btn sm ok" onClick={() => run(() => db.markDeadline(x.session, { how: 'done', by: user.uid, at: Date.now() }), 'اتعلّم')}>تم الطعن</button><button class="btn sm" onClick={() => run(() => db.markDeadline(x.session, { how: 'skip', by: user.uid, at: Date.now() }), 'اتعلّم')}>مش هنطعن</button></span>}</td>
          </tr>); })}</tbody>
      </table></div>
    )}
    {can('settings') && <section class="card form">
      <h3><Icon name="settings" />المواعيد بالأيام</h3>
      <div class="mute" style={{ fontSize: 13 }}>دي القيم الافتراضية المعروفة في المرافعات والإجراءات الجنائية. راجعها وعدّلها لو فيه نص خاص بنوع قضاياك.</div>
      {types.map((x, i) => <div key={x.id} class="row" style={{ gap: 8, flexWrap: 'nowrap' }}><input value={x.name} onInput={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} /><input value={x.days} onInput={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, days: +e.target.value || 0 } : y)))} inputmode="numeric" style={{ width: 80, flex: 'none' }} /><span class="fixed">يوم</span></div>)}
      <div class="row" style={{ gap: 8 }}><button class="btn" onClick={() => setTypes([...types, { id: 'd' + Date.now().toString(36), name: '', days: 30 }])}>+ ميعاد</button><button class="btn" onClick={() => setTypes(DEFAULT_DEADLINES.map((x) => ({ ...x })))}>رجّع الافتراضي</button><button class="btn pri" onClick={() => run(() => db.saveSettings({ deadlines: types.filter((x) => x.name.trim()) }), 'اتحفظ')}>حفظ</button></div>
    </section>}
    {open && <CaseModal c={open} onClose={() => setOpen(null)} />}
  </>);
}
