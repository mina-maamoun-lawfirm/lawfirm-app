import { h } from 'preact';
import { SubNav } from '../IconSurface.jsx';
import { CaseLink, useOpenCase } from '../caseLink.jsx';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Modal, run, toast, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { loose } from '../../core/lists.js';
import { addDays, caseTitle, openDeadlines, courtSessions, workSessions } from '../../core/cases.js';
import { DecisionModal } from '../Decision.jsx';
import { CaseForm, emptyCase, WorkForm, emptyWork } from '../CaseForm.jsx';
import { legalLists, canonCourt, toRecord } from '../../core/legal.js';
import { SessionsDone } from '../SessionsDone.jsx';
import { ArchiveModal, fileFromCase } from '../ArchiveParts.jsx';
import { boxStats } from '../../core/archive.js';
import { indexEdits } from '../../core/edits.js';
import { casesByStatus, STATUS_ORDER, STATUS_LABEL, fileInfo } from '../../core/lawyerSessions.js';
import { CaseFile } from './CaseFile.jsx';
import { FileList, CaseTable, ViewToggle, useFileView } from '../FileViews.jsx';
import { SessionRow, dayName } from './SessionRow.jsx';
import { SessionsCalendar } from './SessionsCalendar.jsx';
import { TomorrowRoll } from './TomorrowRoll.jsx';

const ST_TAG = { open: '', reserved: 'amber', judged: 'green', struck: 'red', stopped: 'red', closed: '', work: '', pending: 'amber' };

/** Home card: sessions with no decision yet + today + tomorrow. */
export function SessionsCard({ sessions, cases, onExp, go }) {
  const { db, user, settings, can } = useApp();
  const [dec, setDec] = useState(null);
  const cIdx = useMemo(() => Object.fromEntries(cases.map((c) => [c.id, c])), [cases]);
  const t = today(), tm = addDays(t, 1);
  const rec = toRecord(sessions, t).length;
  const tod = sessions.filter((s) => s.d === t), tom = sessions.filter((s) => s.d === tm);
  if (!rec && !tod.length && !tom.length) return null;
  return (
    <div class="card">
      <div class="row" style={{ justifyContent: 'space-between' }}><b><Icon name="scale" /> جلساتي</b>{go && <button class="lnk" onClick={() => go('sess')}>الكل</button>}</div>
      {rec > 0 && <button class="alert red" style={{ width: '100%', textAlign: 'start', cursor: 'pointer', margin: '8px 0' }} onClick={() => go && go('sess')}><Icon name="gavel" /><b>ما تم بالجلسات: {toArDigits(rec)} جلسة مستنية قرارها</b> — دوس هنا وسجّلها</button>}
      {tod.length > 0 && <><div class="mute" style={{ fontSize: 13, marginTop: 6 }}>النهارده</div>{tod.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} onExp={onExp} />)}</>}
      {tom.length > 0 && <><div class="mute" style={{ fontSize: 13, marginTop: 6 }}>بكرة</div>{tom.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} />)}</>}
      {dec && <DecisionModal s={dec} caseDoc={cIdx[dec.caseId]} db={db} by={user.uid} settings={settings} canCases={can('cases')} onClose={() => setDec(null)} />}
    </div>
  );
}

/** Full page in three tabs, all of it the whole office's work (his own is on the home screen):
 *  the sessions (roll, what's missing, what's coming), the calendar, and the cases by status. */
export function MySessions({ sessions: allS, cases: allC, onExp, all = [], me, extraEnts = [], archive = [], boxes = [], poas = [], edits = [], onNeedFiles }) {
  const [arch, setArch] = useState(null);
  const [tab, setTab] = useState(''); // '' = the icon surface
  const setOpenCase = useOpenCase() || (() => {});
  const [limit, setLimit] = useState(40), [st, setSt] = useState(''), [upDays, setUpDays] = useState(14);
  const [updir, setUpdir] = useSortDir('upcoming', 'asc'), [pdir, setPdir] = useSortDir('pastDecisions'), [cdir, setCdir] = useSortDir('casesList');
  const [newCase, setNewCase] = useState(false);
  // the cases list shows where each file is kept, and a new case picks its POA: they need the archive and the POAs
  useEffect(() => { if (tab === 'cases' || newCase) onNeedFiles?.(); }, [tab, newCase]);
  const { db, user, settings, idx, can, lists } = useApp();
  // court sessions and court cases only: the administrative works and their follow-ups have their own page (الأعمال الإدارية)
  const sessions = courtSessions(allS, allC);
  // the works' follow-ups of the day show under the roll (with their own heading), not mixed with the court sessions
  const worksS = useMemo(() => workSessions(allS, allC), [allS, allC]);
  const wIdx = useMemo(() => Object.fromEntries(allC.filter((c) => c.work).map((c) => [c.id, c])), [allC]);
  const cases = useMemo(() => allC.filter((c) => !c.work), [allC]);
  const [dec, setDec] = useState(null), [q, setQ] = useState('');
  const [view, setView] = useFileView();
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const cIdx = useMemo(() => Object.fromEntries(cases.map((c) => [c.id, c])), [cases]);
  const t = today();
  const mineS = useMemo(() => sessions.filter((s) => s.h === me.h), [sessions, me.h]);
  const upAll = useMemo(() => sessions.filter((s) => s.d > t && s.status !== 'done').sort((a, b) => (a.d + (a.court || '') < b.d + (b.court || '') ? -1 : 1)), [sessions, t]);
  const up = upAll.filter((s) => s.d <= addDays(t, upDays));
  // the 30 latest decisions without sorting thousands of sessions
  const past = useMemo(() => { const top = []; for (const s of sessions) { if (s.status !== 'done') continue; if (top.length < 30) { top.push(s); if (top.length === 30) top.sort((a, b) => (a.d < b.d ? 1 : -1)); } else if (s.d > top[29].d) { top[29] = s; top.sort((a, b) => (a.d < b.d ? 1 : -1)); } } return top.length < 30 ? top.sort((a, b) => (a.d < b.d ? 1 : -1)) : top; }, [sessions]);
  const byDay = {}; for (const s of up) (byDay[s.d] ||= []).push(s);
  const k = loose(q);
  // every case of the office; the lawyers on each one are shown, and his own say «إنت»
  const matched = cases.filter((c) => !k || loose([c.no, c.year, c.opponent, c.subject, c.court, c.fileNo, idx.ent[c.cc]?.name, ...(c.lawyers || []).map((x) => idx.hol[x]?.name)].join(' ')).includes(k));
  const { rows, counts } = useMemo(() => casesByStatus(matched, all, t), [matched, all, t]);
  const shown = rows.filter((r) => !st || r.st === st).sort((a, b) => (+b.c.ts || 0) - (+a.c.ts || 0) || String(b.c.year || '').localeCompare(String(a.c.year || '')));
  if (cdir === 'asc') shown.reverse();
  const myCases = shown.slice(0, limit);
  const pendOf = indexEdits(edits).pending.reduce((a, e) => { a[e.caseId] = (a[e.caseId] || 0) + 1; return a; }, {});
  const dls = openDeadlines(sessions, t).filter((x) => x.left <= 15);
  const TABS = [['sess', 'الجلسات', 'scale', toRecord(sessions, t).length], ['cal', 'التقويم', 'calendar-days'], ['cases', 'القضايا بحالتها', 'folder-open']];
  return (<>
    <SubNav title="القضايا والجلسات" items={TABS} cur={tab} set={setTab} />
    {tab === 'sess' && <>
      {dls.map((x) => <div key={x.session.id} class={'alert ' + (x.left <= 3 ? 'red' : 'amber')}><Icon name="gavel" />آخر ميعاد {x.name} في <CaseLink id={x.session.caseId} strong={false}>{x.session.title}</CaseLink>: <b>{fmtDate(x.due)}</b></div>)}
      <TomorrowRoll mine={mineS} all={sessions} cIdx={cIdx} onOpen={setOpenCase} works={worksS} wIdx={wIdx} />
      <div class="card" style={{ display: 'grid', gap: 8 }}><b><Icon name="gavel" /> ما تم بالجلسات — المكتب كله</b><SessionsDone sessions={sessions} cases={cases} canCases={can('cases')} showLawyer /></div>
      <div class="card"><span style={{ float: 'left' }}><SortToggle value={updir} onChange={setUpdir} labels={['الأبعد أولًا', 'الأقرب أولًا']} /></span><b><Icon name="calendar-days" /> الجلسات الجاية في المكتب</b> <small class="mute">({upDays === 14 ? 'الأسبوعين الجايين' : `الـ${toArDigits(upDays)} يوم الجايين`})</small>
        {!up.length && <div class="mute" style={{ padding: 8 }}>مفيش جلسات جاية متسجلة.</div>}
        {byDir(Object.entries(byDay), updir, 'asc').map(([d, ss]) => <div key={d}><div class="mute" style={{ fontSize: 13, marginTop: 8 }}>{dayName(d)} {fmtDate(d)}{d === t ? ' — النهارده' : ''}</div>{ss.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} onExp={onExp} onOpen={setOpenCase} />)}</div>)}
        {upAll.length > up.length && <button class="btn" style={{ marginTop: 8 }} onClick={() => setUpDays(upDays + 30)}>اعرض أبعد ({toArDigits(upAll.length - up.length)} جلسة بعد كده)</button>}
      </div>
      {past.length > 0 && <div class="card"><span style={{ float: 'left' }}><SortToggle value={pdir} onChange={setPdir} /></span><b><Icon name="history" /> آخر القرارات</b>{byDir(past, pdir).map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} onOpen={setOpenCase} showDate />)}</div>}
    </>}
    {tab === 'cal' && <SessionsCalendar mine={mineS} all={sessions} cIdx={cIdx} onDec={setDec} onExp={onExp} onOpen={setOpenCase} />}
    {tab === 'cases' && <>
      <div class="row" style={{ gap: 8 }}><button class="btn pri" onClick={() => setNewCase('case')}><Icon name="file-plus" />سجّل دعوى جديدة</button></div>
      <div class="card"><div class="row" style={{ justifyContent: 'space-between', gap: 8 }}><b><Icon name="folder-open" /> قضايا المكتب ({toArDigits(cases.length)})</b><span class="row" style={{ gap: 6 }}><SortToggle value={cdir} onChange={setCdir} /><ViewToggle value={view} onChange={setView} table /></span></div>
        <input value={q} onInput={(e) => { setQ(e.target.value); setLimit(40); }} placeholder="دوّر برقم الدعوى أو الموكل أو الخصم أو المحكمة أو المحامي" style={{ margin: '8px 0' }} />
        <div class="tags" role="group" aria-label="الحالة" style={{ marginBottom: 8 }}>
          <button class={'chip' + (!st ? ' on' : '')} aria-pressed={!st} onClick={() => { setSt(''); setLimit(40); }}>الكل <b>{toArDigits(counts.all)}</b></button>
          {['pending', ...STATUS_ORDER].filter((x) => counts[x] > 0).map((x) => <button key={x} class={'chip' + (st === x ? ' on' : '')} aria-pressed={st === x} onClick={() => { setSt(st === x ? '' : x); setLimit(40); }}>{STATUS_LABEL[x]} <b>{toArDigits(counts[x])}</b></button>)}
        </div>
        {!shown.length && <div class="mute" style={{ padding: 8 }}>مفيش نتيجة</div>}
        {view === 'table' ? <CaseTable items={myCases.map((r) => fileInfo(r.c, all, L, t))} onOpen={(c) => setOpenCase(c.id)} />
        : <FileList items={myCases.map((r) => fileInfo(r.c, all, L, t))} mode={view} onOpen={(c) => setOpenCase(c.id)}
          badgeOf={({ c }) => (pendOf[c.id] ? <small class="tag amber">اقتراح مستني</small> : null)}
          extraOf={({ c, st: cs }) => { const fa = archive.find((f) => f.caseId === c.id); return fa ? <small class="mute">{fa.pending ? 'طلب الحفظ مستني' : `محفوظ: ${fa.box}`}</small> : !c.pending && !c.work && (cs === 'closed' || cs === 'judged') && (c.lawyers || []).includes(me.h) ? <button class="btn sm" onClick={async () => { const ss = await db.getCaseSessions(c.id).catch(() => all); setArch(fileFromCase(c, ss)); }}><Icon name="archive" size={15} />اطلب حفظ الملف</button> : null; }} />}
        {shown.length > limit && <button class="btn" style={{ marginTop: 8 }} onClick={() => setLimit(limit + 60)}>اعرض أكتر ({toArDigits(shown.length - limit)} لسه)</button>}
      </div>
    </>}
    {newCase && <NewCaseModal work={newCase === 'work'} all={all} extraEnts={extraEnts} poas={poas} onClose={() => setNewCase(false)} />}
    {arch && <ArchiveModal f0={arch} files={archive} boxes={boxStats(boxes, archive)} entities={lists.entities} settings={settings} db={db} by={user.uid} reqH={me.h} idx={idx} mode="request" onClose={() => setArch(null)} />}
    {dec && <DecisionModal s={dec} caseDoc={cIdx[dec.caseId]} db={db} by={user.uid} settings={settings} canCases={can('cases')} onClose={() => setDec(null)} />}
  </>);
}

/** A lawyer files a new case he's on; it waits for the office's approval. */
export function NewCaseModal({ all, extraEnts, onClose, poas = [], work }) {
  const { db, me, user, lists, settings } = useApp();
  const L = legalLists(settings, []);
  const [f, setF] = useState(() => (work ? emptyWork(L, today().slice(0, 4)) : emptyCase(L, today().slice(0, 4))));
  const clients = [...lists.entities.filter((e) => e.type !== 'office' && !e.off), ...extraEnts];
  const save = async () => {
    if (!work && !f.no.trim()) return toast('اكتب رقم الدعوى'); if (!f.cc) return toast('اختار الموكل'); if (!f.court.trim()) return toast(work ? 'اكتب الجهة' : 'اكتب المحكمة'); if (work && !String(f.workType || '').trim()) return toast('اختار أو اكتب نوع العمل'); if (!f.first) return toast(work ? 'اكتب ميعاد أول متابعة' : 'اكتب ميعاد أول جلسة');
    const { first, ...rest } = f;
    const c = { ...rest, no: f.no.trim(), court: work ? (L.bodies.find((b) => loose(b) === loose(f.court)) || f.court.trim()) : canonCourt(L.courts, f.court), circuit: (f.circuit || '').trim(), opponent: (f.opponent || '').trim(), lawyers: [me.h], pending: true, by: user.uid, ts: Date.now() };
    const ok = await run(async () => {
      const id = await db.saveCase(c);
      await db.saveSession({ caseId: id, d: first, h: me.h, court: c.court, circuit: c.circuit, cc: c.cc, title: caseTitle(c), status: 'upcoming', ts: Date.now(), by: user.uid });
    }, work ? 'اتسجل العمل، والمكتب هيراجعه' : 'اتسجلت الدعوى، والمكتب هيراجعها');
    if (ok) onClose();
  };
  return (
    <Modal title={work ? 'عمل إداري جديد' : 'دعوى جديدة'} onClose={onClose}>
      {work ? <WorkForm f={f} setF={setF} L={L} poas={poas} clients={clients} isNew clientHint="لو الموكل مش في القايمة، ضيفه الأول من «مصروف جديد» ← «+ موكل جديد»." />
        : <CaseForm f={f} setF={setF} L={L} poas={poas} clients={clients} isNew canAddCircuit clientHint="لو الموكل مش في القايمة، ضيفه الأول من «مصروف جديد» ← «+ موكل جديد»." />}
      <div class="acts"><button class="btn pri" onClick={save}>تسجيل</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}
