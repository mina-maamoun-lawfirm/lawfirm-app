import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, run, toast, Empty, Icon, SureButton, useLocal, DateInput, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { fmtDate, today, toArDigits, timeAgo } from '../format.js';
import { loose } from '../../core/lists.js';
import { TREASURY } from '../../core/calc.js';
import { CASE_KINDS, DEGREES, CASE_STATUS, caseStatus, openDeadlines, missingDecisions, caseTitle, addDays, daysBetween, deadlineTypes, DEFAULT_DEADLINES, sessionsOf, courtSessions, workSessions, WORK_DONE } from '../../core/cases.js';
import { DecisionModal, NewDecision, judgmentDay } from '../Decision.jsx';
import { CaseForm, emptyCase, WorkForm, emptyWork } from '../CaseForm.jsx';
import { legalLists, canonCourt, findCourt, findCircuit, withCourt, currentCircuit, toRecord, workProgress, fixCourtName } from '../../core/legal.js';
import { SessionsDone } from '../SessionsDone.jsx';
import { ArchiveModal, fileFromCase } from '../ArchiveParts.jsx';
import { boxStats } from '../../core/archive.js';
import { matchArchive } from '../../core/casesImport.js';
import { htmlToPdf } from '../platform.js';
import { SessionInfo } from '../SessionInfo.jsx';
import { FileList, ViewToggle, useFileView } from '../FileViews.jsx';
import { fileInfo } from '../../core/lawyerSessions.js';
import { CaseEdits } from './CaseEdits.jsx';
import { esc } from '../format.js';
import { HolderName, sheetFromAoA, saveWorkbook } from './common.jsx';
import { dayStrip, casesWithoutNext, rollRows, rollText, sessionHolder } from '../../core/agenda.js';
import { openWhatsApp } from './Clients.jsx';
import { legalReps, ROLES } from '../../core/companies.js';
import { inoLabel, nextIno, inoTaken, approveCase } from '../../core/works.js';
import { revertToCase } from '../../core/workConvert.js';
import { WorkConvertAlert } from './WorkConvert.jsx';
import { WorkNumbersAlert } from './WorkNumbers.jsx';
import { ArchiveWorksAlert } from './ArchiveWorks.jsx';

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
export function msgText(kind, s, c, client, office) {
  const no = caseTitle(c), court = `${s.court}${s.circuit ? ' — الدائرة ' + s.circuit : ''}`;
  const sign = `\n\n${office?.name || 'مكتب مينا مأمون للاستشارات القانونية'}`;
  if (c?.work) return workMsg(s, c, client, sign);
  if (kind === 'remind') return `السيد/ ${client}\nتحية طيبة وبعد،\nنذكّر سيادتكم بأن الدعوى رقم ${no} منظورة غدًا ${dayName(s.d)} الموافق ${fmtDate(s.d)} أمام ${court}.${sign}`;
  if (s.decision === 'حكم') return `السيد/ ${client}\nتحية طيبة وبعد،\nنحيط سيادتكم علمًا بأنه بجلسة ${fmtDate(s.d)} صدر الحكم في الدعوى رقم ${no} المنظورة أمام ${court}${s.note ? `، وكان منطوقه: ${s.note}` : ''}.${s.deadline?.due ? `\nوآخر ميعاد لـ${s.deadline.name} هو ${fmtDate(s.deadline.due)}.` : ''}\nوسنتواصل مع سيادتكم لبحث الخطوات القادمة.${sign}`;
  return `السيد/ ${client}\nتحية طيبة وبعد،\nنحيط سيادتكم علمًا بأنه بجلسة ${fmtDate(s.d)} في الدعوى رقم ${no} المنظورة أمام ${court}، قررت المحكمة: ${s.decision}${s.note ? ` (${s.note})` : ''}.${s.next ? `\nوموعد الجلسة القادمة ${dayName(s.next)} الموافق ${fmtDate(s.next)}.` : ''}${sign}`;
}
/** An administrative work is not a case: no court, circuit or «قررت المحكمة» — what was done at the office (الجهة) and the next follow-up. */
function workMsg(s, c, client, sign) {
  const ty = c.workType && c.workType !== 'أخرى' ? c.workType : '';
  const what = ty ? `${ty}${c.subject ? ` (${c.subject})` : ''}` : (c.subject || 'العمل الإداري');
  const at = (s.court || c.court) ? ` لدى ${s.court || c.court}` : '';
  const ref = c.no ? `، رقم ${c.no}${c.year ? ' لسنة ' + c.year : ''}` : '';
  if (s.decision === WORK_DONE) return `السيد/ ${client}\nتحية طيبة وبعد،\nيسعدنا إحاطة سيادتكم علمًا بأنه تم الانتهاء من ${what}${at}${ref} بتاريخ ${fmtDate(s.d)}${s.note ? `، ${s.note}` : ''}.\nوسنتواصل مع سيادتكم لتسليم ما يخص سيادتكم.${sign}`;
  return `السيد/ ${client}\nتحية طيبة وبعد،\nنحيط سيادتكم علمًا بآخر ما تم في ${what}${at}${ref}:\nبتاريخ ${fmtDate(s.d)}: ${s.decision}${s.note ? ` — ${s.note}` : ''}.${s.next ? `\nوالمتابعة القادمة يوم ${dayName(s.next)} الموافق ${fmtDate(s.next)}.` : ''}\nوسنوافي سيادتكم بكل جديد.${sign}`;
}
export function ClientMessages() {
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
    <div class="mute" style={{ fontSize: 13 }}>بعد كل جلسة بتتجهز رسالة للموكل بالقرار والجلسة الجاية، أو بالحكم لما يصدر، وبعد كل متابعة عمل إداري رسالة باللي تم فيه والمتابعة الجاية. «واتساب» بيفتح المحادثة والرسالة جاهزة، وبيشيلها من القايمة.</div>
    <h3>الجلسات والمتابعات ({toArDigits(after.length)})</h3>
    {!after.length ? <div class="mute">مفيش</div> : after.map((s) => <Row key={'a' + s.id} s={s} kind="after" />)}
  </>);
}

/** Files the lawyers recorded, waiting for the owner: the cases in one card, the administrative works in their own (`work`). */
export function PendingCases({ work = false }) {
  const { cases = [], sessions = [], idx, db } = useAdmin();
  const [open, setOpen] = useState(null);
  const list = cases.filter((c) => c.pending && !!c.work === work);
  if (!list.length) return null;
  const by = (c) => (c.lawyers || []).map((x) => idx.hol[x]?.name).filter(Boolean).join('، ');
  const client = (c) => idx.ent[c.cc]?.name || <span class="bad">موكل جديد — اعتمده من «الموكلين»</span>;
  const firstOf = (c) => sessionsOf(sessions, c.id).filter((s) => s.status !== 'done').sort((a, b) => (a.d < b.d ? -1 : 1))[0]?.d || '';
  const approve = (c) => run(() => db.saveCase(approveCase(c, cases, today().slice(0, 4))), work ? 'تم اعتماد العمل الإداري' : 'تم اعتماد القضية');
  return (
    <div class="card" style={{ border: '2px solid #ef9f27' }}>
      <b><Icon name={work ? 'folder-open' : 'file-plus'} /> {work ? 'أعمال إدارية سجلها المحامين ومستنية اعتمادك' : 'قضايا سجلها المحامين ومستنية اعتمادك'} ({toArDigits(list.length)})</b>
      {list.map((c) => { const f = work ? firstOf(c) : ''; return <div key={c.id} class="act"><span>{work
        ? <><b>{caseTitle(c)}</b> · {c.court || '—'} · {client(c)}{c.no ? <> · رقم <span class="num">{c.no}{c.year ? ' / ' + c.year : ''}</span></> : null} · {f ? <>أول متابعة <b class="num">{fmtDate(f)}</b></> : <span class="bad">من غير ميعاد متابعة</span>} · سجله {by(c)}</>
        : <>{caseTitle(c)} · {c.court} · {client(c)} · سجلها {by(c)}</>}</span>
        <span class="row fixed" style={{ gap: 6 }}><button class="btn sm" onClick={() => setOpen(c)}>راجع</button><button class="btn sm ok" disabled={!idx.ent[c.cc]} onClick={() => approve(c)}>اعتماد</button></span></div>; })}
      {open && <CaseModal c={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Puts the owner's name as a lawyer on every ended case (one tap), so he can pick them by his name and send them to the archive. */
export function EndedMine() {
  const { cases = [], sessions = [], lists, db, can } = useAdmin();
  const [hide, setHide] = useLocal('endedMineHide', false);
  const holders = lists.holders.filter((x) => x.id !== TREASURY && !x.off);
  const [h, setH] = useState(() => holders.find((x) => /مينا مأمون/.test(x.name))?.id || '');
  const ended = useMemo(() => cases.filter((c) => !c.pending && caseStatus(c, sessionsOf(sessions, c.id)) === 'closed'), [cases, sessions]);
  const todo = h ? ended.filter((c) => !(c.lawyers || []).includes(h)) : ended;
  if (hide || !can('cases') || !ended.length || (h && !todo.length)) return null;
  const go = () => run(async () => { for (let i = 0; i < todo.length; i += 20) await Promise.all(todo.slice(i, i + 20).map((c) => db.saveCase({ ...c, lawyers: [...(c.lawyers || []), h] }))); }, `اتضاف اسمك على ${toArDigits(todo.length)} قضية منتهية`);
  return (
    <div class="card">
      <b><Icon name="user-check" /> ضيف اسمك كمحامي على القضايا المنتهية</b>
      <div class="mute" style={{ fontSize: 14 }}>فيه <b>{toArDigits(todo.length)}</b> قضية منتهية مفيهاش اسمك. بعد ما يتضاف، اختار اسمك في فلتر المحامين مع «منتهية» من صفحة «القضايا» وابعتهم للحفظ. الأسماء اللي عليها دلوقتي مش بتتشال.</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
        <select value={h} onChange={(e) => setH(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">اختار اسمك من المحامين</option>{holders.map((x) => <option value={x.id}>{x.name}</option>)}</select>
        {h ? <SureButton cls="btn pri" armed="دوس تاني للتأكيد" onClick={go}>ضيف اسمي على الكل ({toArDigits(todo.length)})</SureButton> : <span class="mute" style={{ fontSize: 13 }}>لو اسمك مش في القايمة، ضيفه الأول من «المحامين والعهد».</span>}
        <button class="lnk" onClick={() => setHide(true)}>مش محتاجها</button>
      </div>
    </div>
  );
}

/** Shown only when a doubled court name («محكمة محكمه X») is in the app: one tap fixes it on cases, sessions and the courts list. */
export function CourtNamesFix() {
  const { cases = [], sessions = [], settings, db, can } = useAdmin();
  const L = legalLists(settings, cases);
  const badC = cases.filter((c) => c.court && fixCourtName(c.court) !== c.court);
  const badS = sessions.filter((s) => s.court && fixCourtName(s.court) !== s.court);
  const badL = L.saved ? L.courts.filter((x) => fixCourtName(x.name) !== x.name) : [];
  if (!can('cases') || !(badC.length || badS.length || badL.length)) return null;
  const go = () => run(async () => {
    for (const c of badC) await db.saveCase({ ...c, court: fixCourtName(c.court) });
    for (const s of badS) await db.saveSession({ ...s, court: fixCourtName(s.court) });
    if (badL.length && can('settings')) {
      const out = [];
      for (const x of L.courts) { const n = fixCourtName(x.name); const dup = out.find((y) => loose(y.name) === loose(n)); if (!dup) out.push({ ...x, name: n }); else for (const ci of x.circuits || []) if (!(dup.circuits || []).some((z) => loose(z.name) === loose(ci.name))) dup.circuits = [...(dup.circuits || []), ci]; }
      await db.saveSettings({ legal: { ...(settings.legal || {}), courts: out } });
    }
  }, 'اتصلّحت أسماء المحاكم');
  return <div class="alert amber"><Icon name="triangle-exclamation-point" /><span>فيه {toArDigits(badC.length)} قضية و{toArDigits(badS.length)} جلسة اسم محكمتها متكرر (محكمة محكمه …){badL.length ? ` وفي قايمة المحاكم ${toArDigits(badL.length)}` : ''}.</span> <button class="btn sm" onClick={go}>صلّحها</button></div>;
}

// ---------------------------------------------------------------- agenda
export function Agenda({ range, setRange }) {
  const { sessions: allS = [], cases = [], lists, idx, db, user, settings, can, openCase } = useAdmin();
  const sessions = courtSessions(allS, cases); // the works' follow-ups are under «الأعمال الإدارية», not in the sessions roll
  const wsAll = useMemo(() => workSessions(allS, cases), [allS, cases]); // …but each day also lists its works' follow-ups, under the sessions
  const { cIdx } = useCaseIndex();
  const t = today();
  const [from, setFrom] = useState(t);
  const [who, setWho] = useState(() => { try { const v = sessionStorage.getItem('lf.agWho'); sessionStorage.removeItem('lf.agWho'); return v || ''; } catch { return ''; } }), [court, setCourt] = useState(''), [cir, setCir] = useState('');
  const [dec, setDec] = useState(null);
  const [sdir, setSdir] = useSortDir('agenda', 'asc');
  const [stripFrom, setStripFrom] = useState(() => addDays(t, -3));
  const R = { today: [t, t], tomorrow: [addDays(t, 1), addDays(t, 1)], week: [t, addDays(t, 6)], next: [addDays(t, 7), addDays(t, 13)], day: [from, from] }[range];
  const courts = [...new Set(sessions.map((s) => s.court).filter(Boolean))].sort();
  const circuits = court ? [...new Set(sessions.filter((s) => s.court === court).map((s) => s.circuit).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar', { numeric: true })) : [];
  const list = sessions.filter((s) => s.d >= R[0] && s.d <= R[1] && (!who || s.h === who) && (!court || s.court === court) && (!cir || s.circuit === cir)).sort((a, b) => (a.d + a.court < b.d + b.court ? -1 : 1));
  const byDay = {}; for (const s of list) (byDay[s.d] ||= []).push(s);
  const wbyDay = {}; if (!court) for (const s of wsAll) if (s.d >= R[0] && s.d <= R[1] && (!who || s.h === who)) { (wbyDay[s.d] ||= []).push(s); byDay[s.d] ||= []; }
  const days = Object.entries(byDay).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const wLine = (s) => { const cs = cIdx[s.caseId]; return { title: caseTitle(cs) || s.title, body: cs?.court || s.court || '', client: idx.ent[cs?.cc || s.cc]?.name || '', lawyer: idx.hol[s.h]?.name || '', last: (() => { const p = s.prevId && wsAll.find((y) => y.id === s.prevId); return p ? p.decision : 'أول متابعة'; })() }; };
  const lawyers = lists.holders.filter((x) => x.id !== TREASURY && !x.off);
  const prevOf = (s) => sessions.find((x) => x.id === s.prevId);
  const strip = useMemo(() => dayStrip(sessions, stripFrom, 8, (s) => (!who || s.h === who) && (!court || s.court === court) && (!cir || s.circuit === cir), t), [sessions, stripFrom, who, court, cir, t]);
  const rctx = { cIdx, ent: idx.ent, hol: idx.hol, prevOf };
  const xl = (d, items) => saveWorkbook([[`رول ${d}`, sheetFromAoA(rollRows(items, rctx), [12, 24, 10, 26, 26, 26, 30, 18])]], `رول جلسات ${d}.xlsx`);
  const wa = (d, items) => {
    const ws = wbyDay[d] || [];
    const text = (items.length ? rollText(`${dayName(d)} ${fmtDate(d)}`, items, rctx, settings.office?.name || '') : `*${dayName(d)} ${fmtDate(d)}*`) + (ws.length ? `\n\n*متابعات الأعمال الإدارية*\n${ws.map((s, i) => { const x = wLine(s); return `${i + 1}) ${x.title} — ${x.body}${x.client ? `\n   الموكل: ${x.client}` : ''}${x.lawyer ? `\n   المحامي: ${x.lawyer}` : ''}`; }).join('\n')}` : '');
    if (encodeURIComponent(text).length > 6000) { try { navigator.clipboard.writeText(text); toast('الرول طويل، اتنسخ: الصقه في واتساب'); } catch { toast('الرول طويل على واتساب، استخدم الإكسيل'); } return; }
    openWhatsApp('', text);
  };
  const reassign = (s, h_) => run(() => db.saveSession({ ...s, h: h_ }), 'اتغيّر المحامي');
  const roll = (d, items) => {
    const groups = {}; for (const s of items) (groups[s.court || '—'] ||= []).push(s);
    const o = settings.office || {};
    const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>body{font-family:Tahoma,Arial;padding:24px;font-size:13px}h1{font-size:18px;margin:0}h2{font-size:15px;margin:18px 0 6px;background:#eee;padding:6px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:6px;text-align:right}th{background:#f4f4f4}</style></head><body>
      <h1>${esc(o.name || '')} — رول جلسات ${esc(dayName(d))} ${esc(d)}</h1>
      ${Object.entries(groups).map(([c, ss]) => `<h2>${esc(c)}</h2><table><tr><th>م</th><th>الدائرة</th><th>رقم الدعوى</th><th>الموكل</th><th>الخصم</th><th>آخر قرار</th><th>المحامي</th><th>القرار</th></tr>${ss.map((s, i) => { const cs = cIdx[s.caseId]; const p = prevOf(s); return `<tr><td>${i + 1}</td><td>${esc(s.circuit || cs?.circuit || '')}</td><td>${esc(caseTitle(cs) || s.title)}</td><td>${esc(idx.ent[cs?.cc || s.cc]?.name || '')}</td><td>${esc(cs?.opponent || '')}</td><td>${esc(p ? p.decision + (p.note ? ' — ' + p.note : '') : '')}</td><td>${esc(idx.hol[s.h]?.name || '')}</td><td style="width:22%"></td></tr>`; }).join('')}</table>`).join('')}
      ${(wbyDay[d] || []).length ? `<h2>متابعات الأعمال الإدارية</h2><table><tr><th>م</th><th>العمل</th><th>الجهة</th><th>الموكل</th><th>آخر ما تم</th><th>المحامي</th><th>اللي تم</th></tr>${wbyDay[d].map((s, i) => { const x = wLine(s); return `<tr><td>${i + 1}</td><td>${esc(x.title)}</td><td>${esc(x.body)}</td><td>${esc(x.client)}</td><td>${esc(x.last)}</td><td>${esc(x.lawyer)}</td><td style="width:22%"></td></tr>`; }).join('')}</table>` : ''}
    </body></html>`;
    return htmlToPdf(html, `رول جلسات ${d}.pdf`, { sub: 'رول الجلسات' });
  };
  return (<>
    <div class="dstrip">
      <button class="dnav" aria-label="الأسبوع اللي قبله" title="الأسبوع اللي قبله" onClick={() => setStripFrom(addDays(stripFrom, -7))}><Icon name="chevron-right" /></button>
      <div class="dchips">{strip.map((x) => <button key={x.d} class={'dchip' + (x.n ? ' has' : '') + (x.miss ? ' miss' : '') + (x.d === t ? ' today' : '') + (range === 'day' && from === x.d ? ' sel' : '')} onClick={() => { setFrom(x.d); setRange('day'); }} title={x.miss ? 'فيه جلسة عدّت من غير قرار' : ''}>
        <small>{dayName(x.d)}</small><b class="num">{toArDigits(+x.d.slice(8))}</b><span class="num">{x.n ? toArDigits(x.n) : '—'}{x.n ? <i class="u">{x.n === 1 ? ' جلسة' : ' جلسات'}</i> : ''}</span></button>)}</div>
      <button class="dnav" aria-label="الأسبوع اللي بعده" title="الأسبوع اللي بعده" onClick={() => setStripFrom(addDays(stripFrom, 7))}><Icon name="chevron-left" /></button>
    </div>
    <div class="mute" style={{ fontSize: 12.5, marginTop: -6 }}>{fmtDate(strip[0].d)} ← {fmtDate(strip[strip.length - 1].d)} · الرقم تحت كل يوم هو عدد الجلسات{(who || court || cir) ? ' (بحسب الفلاتر)' : ''}. <button class="lnk" onClick={() => setStripFrom(addDays(t, -3))}>الرجوع للنهارده</button></div>
    <div class="row" style={{ gap: 8 }}>
      <div class="seg">{[['today', 'النهارده'], ['tomorrow', 'بكرة'], ['week', 'الأسبوع ده'], ['next', 'الأسبوع الجاي'], ['day', 'يوم معيّن']].map(([k, l]) => <button key={k} aria-pressed={range === k} onClick={() => { setRange(k); if (k === 'today') setStripFrom(addDays(t, -3)); }}>{l}</button>)}</div>
      {range === 'day' && <DateInput value={from} onInput={(e) => setFrom(e.target.value)} style={{ width: 170, flex: 'none' }} />}
      <select value={who} onChange={(e) => setWho(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل المحامين</option>{lawyers.map((x) => <option value={x.id}>{x.name}</option>)}</select>
      <select value={court} onChange={(e) => { setCourt(e.target.value); setCir(''); }} style={{ width: 'auto', flex: 'none' }}><option value="">كل المحاكم</option>{courts.map((x) => <option value={x}>{x}</option>)}</select>
      {court && <select value={cir} onChange={(e) => setCir(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل الدوائر</option>{circuits.map((x) => <option value={x}>دائرة {x}</option>)}</select>}
      <SortToggle value={sdir} onChange={setSdir} labels={['الأبعد أولًا', 'الأقرب أولًا']} />
    </div>
    {!days.length ? <Empty>مفيش جلسات ولا متابعات في الفترة دي</Empty> : byDir(days, sdir, 'asc').map(([d, items]) => (
      <section key={d} class="card">
        <div class="row" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>{dayName(d)} {fmtDate(d)} {d === t && <span class="tag green">النهارده</span>} <small class="mute">({toArDigits(items.length)} جلسة{wbyDay[d]?.length ? ` + ${toArDigits(wbyDay[d].length)} متابعة` : ''})</small></h3><span class="row fixed" style={{ gap: 6 }}><button class="btn sm" onClick={() => roll(d, items)}><Icon name="printer" />رول اليوم</button>{items.length > 0 && <button class="btn sm" onClick={() => xl(d, items)}><Icon name="file-spreadsheet" />إكسيل</button>}<button class="btn sm" onClick={() => wa(d, items)}><Icon name="message-circle" />واتساب</button></span></div>
        {items.length > 0 && <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>المحكمة / الدائرة</th><th>الدعوى</th><th>الموكل</th><th>الخصم</th><th>آخر قرار</th><th>المحامي</th><th></th></tr></thead>
          <tbody>{items.map((s) => { const cs = cIdx[s.caseId]; const p = prevOf(s); return (
            <tr key={s.id}>
              <td>{s.court}{(s.circuit || cs?.circuit) ? <><br /><small class="mute">دائرة {s.circuit || cs?.circuit}</small></> : ''}</td>
              <td class="click" onClick={() => cs && openCase(cs)}><b>{caseTitle(cs) || s.title}</b><SessionInfo s={s} /></td>
              <td>{idx.ent[cs?.cc || s.cc]?.name}</td><td>{cs?.opponent}</td>
              <td><small>{p ? `${p.decision}${p.note ? ' — ' + p.note : ''}` : 'أول جلسة'}</small></td>
              <td>{can('cases') ? <select value={s.h} onChange={(e) => reassign(s, e.target.value)} style={{ minHeight: 34 }}>{lawyers.map((x) => <option value={x.id}>{x.name}</option>)}</select> : idx.hol[s.h]?.name}</td>
              <td>{s.status === 'done' ? <span class="tag green" title={s.note}>{s.decision}</span> : <button class="btn sm" onClick={() => setDec(s)}>القرار</button>}</td>
            </tr>); })}</tbody>
        </table></div>}
        {wbyDay[d]?.length > 0 && <div class="tbl-wrap" style={{ marginTop: items.length ? 10 : 0 }}><div style={{ fontWeight: 700, margin: '4px 0' }}><span class="tag">عمل إداري</span> متابعات الأعمال الإدارية</div><table class="tbl">
          <thead><tr><th>الجهة</th><th>العمل</th><th>الموكل</th><th>آخر ما تم</th><th>المحامي</th><th></th></tr></thead>
          <tbody>{wbyDay[d].map((s) => { const cs = cIdx[s.caseId]; const x = wLine(s); return (
            <tr key={s.id}>
              <td>{x.body}</td>
              <td class="click" onClick={() => cs && openCase(cs)}><b>{x.title}</b><SessionInfo s={s} /></td>
              <td>{x.client}</td><td><small>{x.last}</small></td>
              <td>{can('cases') ? <select value={s.h} onChange={(e) => reassign(s, e.target.value)} style={{ minHeight: 34 }}>{lawyers.map((y) => <option value={y.id}>{y.name}</option>)}</select> : x.lawyer}</td>
              <td>{s.status === 'done' ? <span class="tag green" title={s.note}>{s.decision}</span> : <button class="btn sm" onClick={() => setDec(s)}>اللي تم</button>}</td>
            </tr>); })}</tbody>
        </table></div>}
      </section>))}
    {dec && <DecisionModal s={dec} caseDoc={cIdx[dec.caseId]} db={db} by={user.uid} settings={settings} canCases={can('cases')} onClose={() => setDec(null)} />}
  </>);
}

// ---------------------------------------------------------------- administrative works
export function WorkList() {
  const { cases = [], idx, settings, openCase, db, can } = useAdmin();
  const { byCase } = useCaseIndex();
  const [q, setQ] = useState(''), [st, setSt] = useLocal('workSt', 'active'), [type, setType] = useState(''), [by, setBy] = useLocal('workBy', 'desc');
  const [open, setOpen] = useState(null);
  const [view, setView] = useFileView('worksView');
  const [lim, setLim] = useState(60);
  const t = today();
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const k = loose(q);
  const rows = cases.filter((c) => c.work).map((c) => { const ss = byCase[c.id] || []; return { c, status: caseStatus(c, ss), next: ss.filter((s) => s.status !== 'done').sort((a, b) => (a.d < b.d ? -1 : 1))[0], p: workProgress(c, ss, L) }; })
    .filter(({ c, status }) => (st === 'all' || (st === 'active' ? status !== 'closed' : status === 'closed')) && (!type || c.workType === type) && (!k || loose([c.workType, c.subject, c.court, c.no, inoLabel(c), idx.ent[c.cc]?.name].join(' ')).includes(k)))
    .sort(by === 'desc' ? (a, b) => (+b.c.ts || 0) - (+a.c.ts || 0) : by === 'asc' ? (a, b) => (+a.c.ts || 0) - (+b.c.ts || 0) : by === 'ino' ? (a, b) => (String(b.c.iyr || '') < String(a.c.iyr || '') ? -1 : String(b.c.iyr || '') > String(a.c.iyr || '') ? 1 : (+b.c.ino || 0) - (+a.c.ino || 0)) : (a, b) => ((a.next?.d || '9') < (b.next?.d || '9') ? -1 : 1));
  return (<>
    <WorkConvertAlert />
    <PendingCases work />
    <div class="row" style={{ gap: 8 }}>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالموكل أو الجهة أو الموضوع" style={{ flex: 1, minWidth: 220 }} />
      <select value={type} onChange={(e) => setType(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل الأنواع</option>{L.workTypes.map((x) => <option>{x.name}</option>)}</select>
      <select value={st} onChange={(e) => setSt(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="active">مفتوحة</option><option value="closed">منتهية</option><option value="all">الكل</option></select>
      <select value={by} onChange={(e) => setBy(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="desc">الأحدث أولًا</option><option value="asc">الأقدم أولًا</option><option value="next">رتّب بالمتابعة الجاية</option><option value="ino">رتّب بالرقم الداخلي (الأحدث فوق)</option></select>
      <ViewToggle value={view} onChange={setView} />
      <button class="btn pri" onClick={() => setOpen('new')}><Icon name="plus" />عمل إداري جديد</button>
    </div>
    <ArchiveWorksAlert />
    <WorkNumbersAlert />
    {!rows.length ? <Empty>مفيش أعمال إدارية</Empty> : view === 'grid' ? <FileList items={rows.slice(0, lim).map(({ c }) => fileInfo(c, byCase[c.id] || [], L, t))} mode="grid" onOpen={openCase} /> : <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>رقم الملف</th><th>العمل</th><th>الموكل / الجهة</th><th>آخر ما تم</th><th>المتابعة الجاية</th><th>الحالة</th></tr></thead>
      <tbody>{rows.slice(0, lim).map(({ c, status, next, p }) => <tr key={c.id} class="click" onClick={() => openCase(c)}>
        <td class="num"><b>{toArDigits(inoLabel(c)) || '—'}</b></td>
        <td><b>{caseTitle(c).split(' — ')[0]}</b>{c.subject && caseTitle(c) !== c.subject ? <><br /><small class="mute">{c.subject}</small></> : ''}</td>
        <td>{idx.ent[c.cc]?.name}<br /><small class="mute">{c.court}</small></td>
        <td>{c.sx?.last ? <>{c.sx.last.decision}<br /><small class="mute num">{fmtDate(c.sx.last.d)}</small></> : (() => { const l = (byCase[c.id] || []).filter((x) => x.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1))[0]; return l ? <>{l.decision}<br /><small class="mute num">{fmtDate(l.d)}</small></> : '—'; })()}</td>
        <td class="num">{next ? <>{fmtDate(next.d)}<br /><small class="mute">{idx.hol[next.h]?.name?.split(' ')[0]}</small></> : '—'}</td>
        <td>{c.pending ? <span class="tag amber">مستني اعتماد</span> : status === 'closed' ? <span class="tag">خلص</span> : <span class="tag green">شغال</span>}</td>
      </tr>)}</tbody>
    </table></div>}
    {rows.length > lim && <button class="btn" style={{ marginTop: 8 }} onClick={() => setLim(lim + 100)}>اعرض أكتر ({toArDigits(rows.length - lim)} لسه)</button>}
    {open && <CaseModal c={open === 'new' ? null : open} newWork={open === 'new'} onClose={() => setOpen(null)} />}
  </>);
}

// ---------------------------------------------------------------- one case
function CaseBody({ c: c0, onClose, newWork, header }) {
  const { db, lists, idx, user, settings, can, rows = [], fees = [], archive = [], boxes = [], sessions = [], poas = [], companies = {} } = useAdmin();
  const { byCase, cIdx } = useCaseIndex();
  const [arch, setArch] = useState(null);
  const [forked, setForked] = useState(false);
  const c = forked || !c0 ? null : cIdx[c0.id] || c0;
  const maybeArch = useMemo(() => (c && !archive.some((f) => f.caseId === c.id) ? matchArchive(c, archive) : []), [c, archive]);
  const { cases = [] } = useAdmin();
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const [f, setF] = useState(() => c0 ? { oppRole: '', ...c0 } : newWork ? emptyWork(L, today().slice(0, 4)) : emptyCase(L, today().slice(0, 4)));
  const [edit, setEdit] = useState(!c);
  const [dec, setDec] = useState(null);
  const [add, setAdd] = useState('');
  const [sdir, setSdir] = useSortDir('caseSessions');
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const ss = (c && byCase[c.id] || []).slice().sort((a, b) => (a.d < b.d ? 1 : -1));
  const lawyers = lists.holders.filter((x) => x.id !== TREASURY && (!x.off || (f.lawyers || []).includes(x.id)));
  const clients = lists.entities.filter((e) => e.type !== 'office' && (!e.off || e.id === f.cc));
  const status = c ? caseStatus(c, ss) : 'open';
  const spent = c ? rows.filter((r) => r.cc === c.cc).reduce((a, r) => a + (+r.o || 0), 0) : 0;
  // the hint under the internal-number field: a new work takes the next number by itself
  const numYear = String(f.iyr || c?.iyr || today().slice(0, 4));
  const numbering = f.work ? { year: numYear, auto: !c && !f.pending ? nextIno(cases, numYear) : 0, hint: !c && !f.pending ? 'بيتكتب لوحده (١ و٢ و٣…) ويبدأ من ١ كل سنة. سيبه فاضي أو اكتب رقم إنت.' : f.pending ? 'هياخد رقمه لما تعتمده.' : 'سيبه فاضي لو العمل من غير رقم، أو اكتب رقمه.' } : null;
  const save = async () => {
    if (!f.work && !f.no.trim()) return toast('اكتب رقم الدعوى'); if (!f.cc) return toast('اختار الموكل'); if (!f.court.trim()) return toast(f.work ? 'اكتب الجهة' : 'اكتب المحكمة'); if (!f.lawyers.length) return toast('اختار المحامي المسؤول'); if (f.work && !String(f.subject || '').trim()) return toast('اكتب الموضوع'); if (!c && f.work && !f.first) return toast('اكتب ميعاد أول متابعة');
    const { first, ino: inoTxt, iyr: iyrTxt, ...rest } = f;
    // the internal serial of a work: what he typed, else (new work) the next one of this year
    const yr = String(iyrTxt || c?.iyr || today().slice(0, 4));
    let num = {};
    if (f.work) {
      if (+inoTxt > 0) { if (inoTaken(cases, inoTxt, yr, c?.id)) return toast(`الرقم ${toArDigits(+inoTxt)}/${toArDigits(yr)} متاخد لعمل تاني`); num = { ino: +inoTxt, iyr: yr }; }
      else if (!c && !f.pending) num = { ino: nextIno(cases, yr), iyr: yr };
    }
    const out = { ...rest, ...num, no: f.no.trim(), court: f.work ? (L.bodies.find((b) => loose(b) === loose(f.court)) || f.court.trim()) : canonCourt(L.courts, f.court), circuit: (f.circuit || '').trim(), opponent: (f.opponent || '').trim(), ts: c?.ts || Date.now(), by: c?.by || user.uid, upd: Date.now() };
    const ok = await run(async () => {
      // a court / circuit the office typed goes straight into the legal lists
      const ct = findCourt(L.courts, out.court);
      if (out.work && can('settings') && !L.bodies.some((b) => loose(b) === loose(out.court))) await db.saveSettings({ legal: { ...(settings.legal || {}), bodies: [...L.bodies, out.court] } });
      if (!out.work && L.saved && can('settings') && (!ct || (out.circuit && !findCircuit(ct, out.circuit)))) await db.saveSettings({ legal: { ...(settings.legal || {}), courts: withCourt(L.courts, out.court, out.circuit), roles: L.roles, kinds: L.kinds, degrees: L.degrees, decisions: L.decisions } });
      const id = await db.saveCase(out);
      if (!c && first) await db.saveSession({ caseId: id, d: first, h: f.lawyers[0], court: out.court, circuit: out.circuit, cc: out.cc, title: caseTitle(out), status: 'upcoming', ts: Date.now(), by: user.uid });
      // keep the copies on upcoming sessions in step with the case
      // and an upcoming session with no lawyer (e.g. from the old-program import) or with one who left the case goes to the case's first lawyer, so it shows in his agenda
      if (c) for (const s of ss.filter((x) => x.status !== 'done')) {
        const h = sessionHolder(s, out.lawyers || []);
        if (s.court !== out.court || s.circuit !== out.circuit || s.title !== caseTitle(out) || s.cc !== out.cc || h !== s.h) await db.saveSession({ ...s, court: out.court, circuit: out.circuit, title: caseTitle(out), cc: out.cc, ...(h ? { h } : {}) });
      }
    }, 'اتحفظت القضية');
    if (ok) { if (c) setEdit(false); else onClose(); }
  };
  const addSession = () => { if (!add) return toast('اختار التاريخ'); if (ss.some((x) => x.d === add)) return toast(c.work ? 'فيه متابعة في نفس اليوم ده' : 'فيه جلسة في نفس اليوم ده'); run(() => db.saveSession({ caseId: c.id, d: add, h: (c.lawyers || [])[0], court: c.court, circuit: c.circuit || '', cc: c.cc, title: caseTitle(c), status: 'upcoming', ts: Date.now(), by: user.uid }), c.work ? 'اتضافت المتابعة' : 'اتضافت الجلسة').then(() => setAdd('')); };
  const newDegree = () => { const { id, closed, ts, by, upd, ...base } = c; setF({ ...base, parent: c.id, degree: c.degree === 'أول درجة' ? 'استئناف' : 'نقض', no: '', year: today().slice(0, 4), court: '', circuit: '', first: '', clientRole: /مدعى عليه|مستأنف ضده/.test(c.clientRole) ? 'مستأنف ضده' : 'مستأنف', oppRole: /مدعى عليه|مستأنف ضده/.test(c.clientRole) ? 'مستأنف' : 'مستأنف ضده' }); setForked(true); setEdit(true); };
  return (
    <>
      {c && !edit && <div class="form">
        {header}
        <div class="row" style={{ gap: 6 }}><span class={'tag fixed ' + ST_TAG[status]}>{c.work ? (status === 'closed' ? 'خلص' : 'شغال') : CASE_STATUS[status]}</span>{!c.work && c.degree && <span class="tag fixed">{c.degree}</span>}{c.work && <span class="tag fixed">عمل إداري</span>}{c.parent && cIdx[c.parent] && <span class="tag fixed">طعن على {caseTitle(cIdx[c.parent])}</span>}</div>
        {c.imp?.length > 0 && <div class="alert amber" style={{ flexWrap: 'wrap' }}><Icon name="triangle-alert" /><span style={{ flex: 1 }}><b>جت من البرنامج القديم وفيها حاجة تتراجع:</b> {c.imp.join(' · ')}</span>{can('cases') && <button class="btn sm" onClick={() => run(() => db.saveCase({ ...c, imp: [] }), 'تمام')}>راجعتها</button>}</div>}
        {c.fileNo && <div class="mute" style={{ fontSize: 13 }}>رقم الملف في البرنامج القديم: <b>{c.fileNo}</b></div>}
        {(() => { const r = legalReps(companies[c.cc], today())[0]; return r ? <div style={{ fontSize: 14 }}><span class="mute">الممثل القانوني للموكل: </span><b>{idx.ent[r.cc]?.name}</b>{r.role && <span class="mute">{' · '}{ROLES[r.role]}</span>}</div> : null; })()}
        {c.work && inoLabel(c) && <div style={{ fontSize: 15 }}><span class="mute">رقم الملف الداخلي: </span><b class="num">{toArDigits(inoLabel(c))}</b></div>}
        {c.work ? <div class="f2" style={{ fontSize: 15 }}>
          {c.workType && c.workType !== 'أخرى' && <div><span class="mute">النوع: </span>{c.workType}</div>}<div><span class="mute">الموضوع: </span>{c.subject || '—'}</div>
          <div><span class="mute">المحامين: </span>{(c.lawyers || []).map((x) => idx.hol[x]?.name).join('، ')}</div><div><span class="mute">التوكيل: </span>{c.poa || '—'} · <span class="mute">مكان الملف: </span>{c.box || '—'}</div>
          <div><span class="mute">مصاريف الموكل لحد دلوقتي: </span><Money v={spent} /></div>
        </div> : <div class="f2" style={{ fontSize: 15 }}>
          <div><span class="mute">الموكل: </span><b>{idx.ent[c.cc]?.name}</b>{c.clientRole ? ` (${c.clientRole})` : ''}</div><div><span class="mute">الخصم: </span><b>{c.opponent || '—'}</b>{c.oppRole ? ` (${c.oppRole})` : ''}</div>
          <div><span class="mute">المحكمة: </span>{c.court}{currentCircuit(c, ss) ? ` — دائرة ${currentCircuit(c, ss)}` : ''}</div><div><span class="mute">الموضوع: </span>{c.subject || '—'}</div>
          <div><span class="mute">المحامين: </span>{(c.lawyers || []).map((x) => idx.hol[x]?.name).join('، ')}</div><div><span class="mute">التوكيل: </span>{c.poa || '—'} · <span class="mute">مكان الملف: </span>{c.box || '—'}</div>
          <div><span class="mute">مصاريف الموكل لحد دلوقتي: </span><Money v={spent} /></div>
        </div>}
        {c.notes && <div class="card" style={{ background: 'var(--bg)' }}>{c.notes}</div>}
        {archive.filter((f) => f.caseId === c.id).map((f) => <div key={f.id} class="alert green"><Icon name="archive" />{f.pending ? 'فيه طلب حفظ للملف مستني الاعتماد' : `الملف محفوظ في ${f.box} — رقم ${toArDigits(f.no)} (${f.status})`}</div>)}
        {maybeArch.map((f) => <div key={f.id} class="alert amber" style={{ flexWrap: 'wrap' }}><Icon name="archive" /><span style={{ flex: 1 }}>فيه ملف حفظ بنفس رقم الدعوى وغير مربوط بالقضية دي: <b>{f.box}</b> — رقم {toArDigits(f.no)} ({f.status}). اتأكد إنه نفس الملف قبل الربط.</span>{can('cases') && <button class="btn sm" onClick={() => run(() => db.saveArchive({ ...f, caseId: c.id }), 'اتربط الملف بالقضية')}>ده نفس الملف: اربطه</button>}</div>)}
        <section class="card"><div class="row" style={{ justifyContent: 'space-between' }}><h3><Icon name="history" />{c.work ? 'المتابعات' : 'الجلسات والقرارات'}</h3><SortToggle value={sdir} onChange={setSdir} /></div>
          {can('cases') && <div class="row" style={{ gap: 8, justifyContent: 'flex-start', flexWrap: 'wrap' }}>
            <NewDecision c={c} db={db} by={user.uid} settings={settings} canCases label={c.work ? 'سجّل نتيجة متابعة' : status === 'reserved' ? 'سجّل الحكم' : 'سجّل قرار جلسة'} noDate={status === 'reserved'} initial={status === 'reserved' ? judgmentDay(ss) : ss.find((x) => x.status !== 'done' && x.d <= today())?.d} />
            <span class="row" style={{ gap: 6 }}><small class="mute">{c.work ? 'متابعة جاية:' : 'جلسة جاية:'}</small><DateInput value={add} onInput={(e) => setAdd(e.target.value)} style={{ width: 170 }} /><button class="btn sm" onClick={addSession}>{c.work ? '+ متابعة' : '+ جلسة'}</button></span></div>}
          {!ss.length && <div class="mute">{c.work ? 'مفيش متابعات' : 'مفيش جلسات'}</div>}
          <div class="tlist">{byDir(ss, sdir).map((s) => <div key={s.id} class={'act tli ' + (s.status === 'done' ? 'done' : s.d < today() ? 'late' : 'next')}>
            <span style={{ minWidth: 0 }}><b class="num">{fmtDate(s.d)}</b>{' ← '}{s.status === 'done' ? <>{s.decision}{s.judgment ? <span class={'tag ' + (s.judgment.outcome === 'لصالحنا' ? 'green' : s.judgment.outcome === 'ضدنا' ? 'red' : 'amber')} style={{ marginInlineStart: 6 }}>{s.judgment.outcome}</span> : ''}{s.next ? <>{' ← '}<span class="num">{fmtDate(s.next)}</span></> : ''}{s.deadline?.due && !s.deadline.done ? <small class="mute"> · آخر ميعاد {s.deadline.name}: {fmtDate(s.deadline.due)}</small> : ''}{s.note ? <small class="mute" style={{ display: 'block' }}>{s.note}</small> : ''}</> : s.d < today() ? <span class="bad">{c.work ? 'عدّت ومحدش سجّل اللي تم' : 'عدّت ومفيش قرار'}</span> : <span class="mute">جاية · {idx.hol[s.h]?.name?.split(' ')[0]}</span>}<SessionInfo s={s} /></span>
            <span class="row fixed" style={{ gap: 6 }}><button class={'btn sm' + (s.status === 'done' ? '' : ' pri')} onClick={() => setDec(s)}>{c.work ? (s.status === 'done' ? 'تعديل اللي تم' : 'سجّل اللي تم') : s.status === 'done' ? 'تعديل القرار' : 'سجّل القرار'}</button>{can('cases') && <SureButton cls="btn sm bad" onClick={() => run(() => db.deleteSession(s.id, s.caseId), 'اتمسحت')}>مسح</SureButton>}</span>
          </div>)}</div>
        </section>
        {can('cases') && <div class="acts" style={{ justifyContent: 'flex-start' }}>
          <button class="btn" onClick={() => setEdit(true)}><Icon name="pencil" />{c.work ? 'تعديل بيانات العمل' : 'تعديل بيانات القضية'}</button>
          {!c.work && c.degree !== 'نقض' && <button class="btn" onClick={newDegree}><Icon name="git-branch-plus" />{c.degree === 'أول درجة' ? 'رفع استئناف' : 'طعن بالنقض'}</button>}
          <button class="btn" onClick={() => run(() => db.saveCase(c.closed ? (({ closedAt, ...r }) => ({ ...r, closed: false }))(c) : { ...c, closed: true, closedAt: Date.now() }), c.closed ? 'اتفتحت تاني' : 'اتقفل — تقدر تحفظ الملف دلوقتي')}>{c.closed ? (c.work ? 'افتح العمل تاني' : 'افتح القضية تاني') : (c.work ? 'اقفل العمل (خلص)' : 'اقفل القضية (انتهت)')}</button>
          {!archive.some((f) => f.caseId === c.id) && !maybeArch.length && <button class={'btn' + (c.closed ? ' pri' : '')} onClick={() => setArch(fileFromCase(c, sessions))}><Icon name="archive" />حفظ الملف</button>}
          {c.work && c.wasCase && <SureButton cls="btn" onClick={() => run(async () => { const r = revertToCase(c, ss); await db.saveCase(r.doc); for (const x of r.sessions) await db.saveSession(x, { quiet: true }); await db.refreshCaseSummary(c.id); }, 'رجعت قضية').then(onClose)}>رجّعها قضية</SureButton>}
          <SureButton onClick={() => run(() => db.deleteCase(c.id), 'اتمسحت').then(onClose)}>{c.work ? 'مسح العمل' : 'مسح القضية'}</SureButton>
        </div>}
      </div>}
      {edit && <>
        {f.work ? <WorkForm f={f} setF={setF} L={L} poas={poas} clients={clients} lawyers={lawyers} isNew={!c} numbering={numbering} clientHint={can('settings') ? '' : 'لو الموكل مش موجود، اطلب من المدير يضيفه'} /> : <CaseForm f={f} setF={setF} L={L} poas={poas} clients={clients} lawyers={lawyers} isNew={!c} canAddCircuit={can('settings')} clientHint={can('settings') ? '' : 'لو الموكل مش موجود، اطلب من المدير يضيفه'} />}
        <div class="acts"><button class="btn pri" onClick={save}>حفظ</button><button class="btn" onClick={() => (c ? setEdit(false) : onClose())}>إلغاء</button></div>
      </>}
      {arch && <ArchiveModal f0={arch} files={archive} boxes={boxStats(boxes, archive)} entities={lists.entities} settings={settings} db={db} by={user.uid} idx={idx} onClose={() => setArch(null)} />}
      {dec && <DecisionModal s={dec} caseDoc={c} db={db} by={user.uid} settings={settings} canCases={can('cases')} onClose={() => setDec(null)} />}
    </>
  );
}
export { CaseBody };

/** New case / new work in a window; an existing case opens on its own page (the case file). */
export function CaseModal({ c, onClose, newWork }) {
  const { openCase } = useAdmin();
  useEffect(() => { if (c) { openCase(c); onClose?.(); } }, []);
  if (c) return null;
  return <Modal title={newWork ? 'عمل إداري جديد' : 'قضية جديدة'} onClose={onClose} wide><CaseBody c={null} newWork={newWork} onClose={onClose} /></Modal>;
}

// ---------------------------------------------------------------- deadlines
export function Deadlines({ editor = true, listOnly = false }) {
  const { sessions = [], idx, db, user, settings, can, openCase } = useAdmin();
  const { cIdx } = useCaseIndex();
  const t = today();
  const list = openDeadlines(sessions, t);
  const [types, setTypes] = useState(() => deadlineTypes(settings).map((x) => ({ ...x })));
  return (<>
    {listOnly ? null : !list.length ? <Empty>مفيش مواعيد طعن شغالة</Empty> : (
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>الدعوى</th><th>الموكل</th><th>الميعاد</th><th>الحكم / القرار</th><th>آخر يوم</th><th></th></tr></thead>
        <tbody>{list.map((x) => { const cs = cIdx[x.session.caseId]; return (
          <tr key={x.session.id}>
            <td class="click" onClick={() => cs && openCase(cs)}><b>{caseTitle(cs) || x.session.title}</b></td><td>{idx.ent[cs?.cc]?.name}</td><td>{x.name}</td>
            <td>{x.session.decision}{x.session.judgment ? ` (${x.session.judgment.outcome})` : ''} — {fmtDate(x.session.d)}</td>
            <td><b class={x.left < 0 ? 'bad' : ''}>{fmtDate(x.due)}</b><br /><span class={'tag ' + (x.left < 0 ? 'red' : x.left <= 7 ? 'red' : x.left <= 15 ? 'amber' : '')}>{x.left < 0 ? `فات من ${toArDigits(-x.left)} يوم` : x.left === 0 ? 'النهارده آخر يوم' : `فاضل ${toArDigits(x.left)} يوم`}</span></td>
            <td>{can('cases') && <span class="row" style={{ gap: 6, flexWrap: 'nowrap' }}><button class="btn sm ok" onClick={() => run(() => db.markDeadline(x.session, { how: 'done', by: user.uid, at: Date.now() }), 'اتعلّم')}>تم الطعن</button><button class="btn sm" onClick={() => run(() => db.markDeadline(x.session, { how: 'skip', by: user.uid, at: Date.now() }), 'اتعلّم')}>مش هنطعن</button></span>}</td>
          </tr>); })}</tbody>
      </table></div>
    )}
    {editor && can('settings') && <section class="card form">
      <h3><Icon name="settings" />المواعيد بالأيام</h3>
      <div class="mute" style={{ fontSize: 13 }}>دي القيم الافتراضية المعروفة في المرافعات والإجراءات الجنائية. راجعها وعدّلها لو فيه نص خاص بنوع قضاياك.</div>
      {types.map((x, i) => <div key={x.id} class="row" style={{ gap: 8, flexWrap: 'nowrap' }}><input value={x.name} onInput={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} /><input value={x.days} onInput={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, days: +e.target.value || 0 } : y)))} inputmode="numeric" style={{ width: 80, flex: 'none' }} /><span class="fixed">يوم</span></div>)}
      <div class="row" style={{ gap: 8 }}><button class="btn" onClick={() => setTypes([...types, { id: 'd' + Date.now().toString(36), name: '', days: 30 }])}>+ ميعاد</button><button class="btn" onClick={() => setTypes(DEFAULT_DEADLINES.map((x) => ({ ...x })))}>رجّع الافتراضي</button><button class="btn pri" onClick={() => run(() => db.saveSettings({ deadlines: types.filter((x) => x.name.trim()) }), 'اتحفظ')}>حفظ</button></div>
    </section>}
  </>);
}

/** Days of each appeal deadline (owner only). */
export function DeadlineSettings() { return <Deadlines editor listOnly />; }

/** Steps of an administrative work: the office can tick them; results recorded on follow-ups tick them too. */
export function WorkSteps({ c, ss, L }) {
  const { db, can } = useAdmin();
  const p = workProgress(c, ss, L);
  if (!p.steps.length) return null;
  const toggle = (x) => can('cases') && run(() => db.saveCase({ ...c, stepsDone: (c.stepsDone || []).includes(x) ? c.stepsDone.filter((y) => y !== x) : [...(c.stepsDone || []), x] }));
  return (
    <div class="card" style={{ background: 'var(--bg)' }}>
      <b><Icon name="list-checks" /> الخطوات ({toArDigits(p.done.length)} / {toArDigits(p.steps.length)})</b>
      <div class="row" style={{ gap: 6, marginTop: 6 }}>{p.steps.map((x, i) => { const d = p.done.includes(x); return <button key={x} class={'btn sm fixed' + (d ? ' ok' : '')} onClick={() => toggle(x)} title={can('cases') ? 'دوس علشان تعلّم أو تشيل العلامة' : ''}>{d ? '✓ ' : `${toArDigits(i + 1)}. `}{x}</button>; })}</div>
    </div>
  );
}
