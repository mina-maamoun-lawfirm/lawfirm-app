import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Empty, Modal, Field, Combo, run, toast } from '../kit.jsx';
import { CASE_KINDS, DEGREES } from '../../core/cases.js';
import { fmtDate, today, toArDigits } from '../format.js';
import { loose } from '../../core/lists.js';
import { addDays, missingDecisions, caseTitle, CASE_STATUS, caseStatus, openDeadlines } from '../../core/cases.js';
import { DecisionModal } from '../Decision.jsx';
import { CaseForm, emptyCase, WorkForm, emptyWork } from '../CaseForm.jsx';
import { legalLists, canonCourt, toRecord } from '../../core/legal.js';
import { SessionsDone } from '../SessionsDone.jsx';
import { ArchiveModal, fileFromCase } from '../ArchiveParts.jsx';
import { boxStats } from '../../core/archive.js';
import { indexEdits } from '../../core/edits.js';
import { CaseFile } from './CaseFile.jsx';

const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const dayName = (d) => DAYS[new Date(d + 'T12:00:00Z').getUTCDay()];

function SessionRow({ s, cIdx, onDec, onExp, showDate }) {
  const { idx } = useApp();
  const c = cIdx[s.caseId];
  const t = today();
  return (
    <div class="act" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div style={{ minWidth: 0, flex: '1 1 220px' }}>
        <b>{s.court}{s.circuit ? ` — دائرة ${s.circuit}` : ''}</b>
        <div>{caseTitle(c) || s.title} · {idx.ent[c?.cc || s.cc]?.name}{c?.opponent ? <span class="mute"> ضد {c.opponent}</span> : ''}</div>
        {showDate && <small class="mute">{dayName(s.d)} {fmtDate(s.d)}</small>}
        {s.status === 'done' && <small class="mute" style={{ display: 'block' }}>القرار: {s.decision}{s.note ? ` — ${s.note}` : ''}{s.next ? ` · الجاية ${fmtDate(s.next)}` : ''}</small>}
      </div>
      <span class="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        {s.pd && <span class="tag amber">القرار مستني اعتماد المكتب</span>}
        {s.d <= t && !s.pd && <button class={'btn sm' + (s.status === 'done' ? '' : ' pri')} onClick={() => onDec(s)}>{s.status === 'done' ? 'تعديل القرار' : 'سجّل القرار'}</button>}
        {onExp && s.d === t && <button class="btn sm" onClick={() => onExp(s)}>مصروف للجلسة</button>}
      </span>
    </div>
  );
}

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

/** Full page: upcoming, recent and the lawyer's cases. */
export function MySessions({ sessions, cases, onExp, all = [], me, extraEnts = [], archive = [], boxes = [], poas = [], edits = [] }) {
  const [arch, setArch] = useState(null);
  const [scope, setScope] = useState('mine'), [openCase, setOpenCase] = useState(null), [limit, setLimit] = useState(40);
  const [newCase, setNewCase] = useState(false);
  const { db, user, settings, idx, can, lists } = useApp();
  const [dec, setDec] = useState(null), [q, setQ] = useState('');
  const cIdx = useMemo(() => Object.fromEntries(cases.map((c) => [c.id, c])), [cases]);
  const t = today();
  const miss = missingDecisions(sessions, t);
  const up = sessions.filter((s) => s.d > t && s.status !== 'done').sort((a, b) => (a.d < b.d ? -1 : 1));
  const past = sessions.filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 30);
  const byDay = {}; for (const s of up) (byDay[s.d] ||= []).push(s);
  const k = loose(q);
  // every case of the office is visible; «mine» are the ones he follows (assigned), the rest are found by search
  const mineAll = cases.filter((c) => (c.lawyers || []).includes(me.h));
  const matched = (scope === 'mine' ? mineAll : cases).filter((c) => !k || loose([c.no, c.year, c.opponent, c.subject, c.court, c.fileNo, idx.ent[c.cc]?.name].join(' ')).includes(k));
  const myCases = matched.slice(0, limit);
  const bySess = {}; for (const s of all) (bySess[s.caseId] ||= []).push(s);
  const pendOf = indexEdits(edits).pending.reduce((a, e) => { a[e.caseId] = (a[e.caseId] || 0) + 1; return a; }, {});
  const dls = openDeadlines(sessions, t).filter((x) => x.left <= 15);
  return (<>
    {dls.map((x) => <div key={x.session.id} class={'alert ' + (x.left <= 3 ? 'red' : 'amber')}><Icon name="gavel" />آخر ميعاد {x.name} في {x.session.title}: <b>{fmtDate(x.due)}</b></div>)}
    <div class="card" style={{ display: 'grid', gap: 8 }}><b><Icon name="gavel" /> ما تم بالجلسات</b><SessionsDone sessions={sessions} cases={cases} canCases={can('cases')} /></div>
    <div class="card"><b><Icon name="calendar-days" /> الجلسات الجاية</b>
      {!up.length && <div class="mute" style={{ padding: 8 }}>مفيش جلسات جاية متسجلة ليك.</div>}
      {Object.entries(byDay).map(([d, ss]) => <div key={d}><div class="mute" style={{ fontSize: 13, marginTop: 8 }}>{dayName(d)} {fmtDate(d)}{d === t ? ' — النهارده' : ''}</div>{ss.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} onExp={onExp} />)}</div>)}
    </div>
    <OfficeAgenda all={all} me={me} />
    {past.length > 0 && <div class="card"><b><Icon name="history" /> آخر القرارات</b>{past.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} showDate />)}</div>}
    <div class="row" style={{ gap: 8 }}><button class="btn pri" onClick={() => setNewCase('case')}><Icon name="file-plus" />سجّل دعوى جديدة</button><button class="btn" onClick={() => setNewCase('work')}><Icon name="landmark" />سجّل عمل إداري</button></div>
    {newCase && <NewCaseModal work={newCase === 'work'} all={all} extraEnts={extraEnts} poas={poas} onClose={() => setNewCase(false)} />}
    {arch && <ArchiveModal f0={arch} files={archive} boxes={boxStats(boxes, archive)} entities={lists.entities} settings={settings} db={db} by={user.uid} reqH={me.h} idx={idx} mode="request" onClose={() => setArch(null)} />}
    <div class="card"><div class="row" style={{ justifyContent: 'space-between' }}><b><Icon name="folder-open" /> ملفات القضايا</b>
      <div class="seg"><button aria-pressed={scope === 'mine'} onClick={() => { setScope('mine'); setLimit(40); }}>قضاياي ({toArDigits(mineAll.length)})</button><button aria-pressed={scope === 'all'} onClick={() => { setScope('all'); setLimit(40); }}>كل قضايا المكتب ({toArDigits(cases.length)})</button></div></div>
      <input value={q} onInput={(e) => { setQ(e.target.value); setLimit(40); }} placeholder="دوّر برقم الدعوى أو الموكل أو الخصم أو المحكمة" style={{ margin: '8px 0' }} />
      {!matched.length && <div class="mute" style={{ padding: 8 }}>{scope === 'mine' && !k ? 'مفيش قضايا متعيّن عليك. دوّر في «كل قضايا المكتب» وافتح أي ملف.' : 'مفيش نتيجة'}</div>}
      {myCases.map((c) => { const st = caseStatus(c, bySess[c.id] || []); const nx = (bySess[c.id] || []).filter((s) => s.status !== 'done' && s.d >= t).sort((a, b) => (a.d < b.d ? -1 : 1))[0]; return (
        <div key={c.id} class="act click" style={{ cursor: 'pointer' }} onClick={() => setOpenCase(c.id)}><div style={{ minWidth: 0 }}><b>{caseTitle(c)}</b> <small class="mute">{c.court}</small><div class="mute" style={{ fontSize: 13 }}>{idx.ent[c.cc]?.name}{c.clientRole ? ` (${c.clientRole})` : ''} ضد {c.opponent || '—'}{c.box ? ` · الملف: ${c.box}` : ''}{scope === 'all' && (c.lawyers || []).length ? ` · ${(c.lawyers || []).map((x) => idx.hol[x]?.name?.split(' ')[0]).filter(Boolean).join('، ')}` : ''}</div></div>
          <span class="fixed" style={{ textAlign: 'center' }}>{c.pending ? <span class="tag amber">مستنية اعتماد المكتب</span> : <span class="tag">{CASE_STATUS[st]}</span>}{pendOf[c.id] ? <small class="tag amber" style={{ display: 'block', marginTop: 4 }}>اقتراح مستني</small> : null}{nx && <small class="mute" style={{ display: 'block' }}>{fmtDate(nx.d)}</small>}
            {(() => { const fa = archive.find((f) => f.caseId === c.id); return fa ? <small class="mute" style={{ display: 'block' }}>{fa.pending ? 'طلب الحفظ مستني' : `محفوظ: ${fa.box}`}</small> : !c.pending && (st === 'closed' || st === 'judged') && (c.lawyers || []).includes(me.h) ? <button class="btn sm" style={{ marginTop: 4 }} onClick={(e) => { e.stopPropagation(); setArch(fileFromCase(c, all)); }}><Icon name="archive" size={15} />اطلب حفظ الملف</button> : null; })()}</span></div>); })}
      {matched.length > limit && <button class="btn" style={{ marginTop: 8 }} onClick={() => setLimit(limit + 60)}>اعرض أكتر ({toArDigits(matched.length - limit)} لسه)</button>}
    </div>
    {openCase && <CaseFile id={openCase} cases={cases} sessions={all} edits={edits} extraEnts={extraEnts} archive={archive} boxes={boxes} poas={poas} onClose={() => setOpenCase(null)} />}
    {dec && <DecisionModal s={dec} caseDoc={cIdx[dec.caseId]} db={db} by={user.uid} settings={settings} canCases={can('cases')} onClose={() => setDec(null)} />}
  </>);
}

/** Read-only agenda of the whole office for the next days, so a lawyer can cover for a colleague. */
function OfficeAgenda({ all, me }) {
  const { idx } = useApp();
  const t = today();
  const [days, setDays] = useState(7);
  const list = all.filter((s) => s.d >= t && s.d <= addDays(t, days - 1)).sort((a, b) => (a.d + (a.court || '') < b.d + (b.court || '') ? -1 : 1));
  const byDay = {}; for (const s of list) (byDay[s.d] ||= []).push(s);
  return (
    <div class="card">
      <div class="row" style={{ justifyContent: 'space-between' }}><b><Icon name="calendar-range" /> أجندة المكتب</b>
        <div class="seg">{[[1, 'النهارده'], [2, 'لحد بكرة'], [7, 'الأسبوع']].map(([n, l]) => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>{l}</button>)}</div></div>
      {!list.length && <div class="mute" style={{ padding: 8 }}>مفيش جلسات</div>}
      {Object.entries(byDay).map(([d, ss]) => <div key={d}>
        <div class="mute" style={{ fontSize: 13, marginTop: 8 }}>{dayName(d)} {fmtDate(d)}</div>
        {ss.map((s) => <div key={s.id} class="act" style={{ background: s.h === me?.h ? 'var(--soft)' : 'transparent', borderRadius: 8, paddingInline: 6 }}>
          <div style={{ minWidth: 0 }}><b>{s.court}{s.circuit ? ` — دائرة ${s.circuit}` : ''}</b><div class="mute" style={{ fontSize: 13 }}>{s.title} · {idx.ent[s.cc]?.name}</div></div>
          <span class="tag fixed" style={{ background: (idx.hol[s.h]?.color || '#64748b') + '22', color: idx.hol[s.h]?.color }}>{s.h === me?.h ? 'إنت' : idx.hol[s.h]?.name?.split(' ')[0]}</span>
        </div>)}
      </div>)}
    </div>
  );
}

/** A lawyer files a new case he's on; it waits for the office's approval. */
export function NewCaseModal({ all, extraEnts, onClose, poas = [], work }) {
  const { db, me, user, lists, settings } = useApp();
  const L = legalLists(settings, []);
  const [f, setF] = useState(() => (work ? emptyWork(L, today().slice(0, 4)) : emptyCase(L, today().slice(0, 4))));
  const clients = [...lists.entities.filter((e) => e.type !== 'office' && !e.off), ...extraEnts];
  const save = async () => {
    if (!work && !f.no.trim()) return toast('اكتب رقم الدعوى'); if (!f.cc) return toast('اختار الموكل'); if (!f.court.trim()) return toast(work ? 'اكتب الجهة' : 'اكتب المحكمة'); if (!f.first) return toast(work ? 'اكتب ميعاد أول متابعة' : 'اكتب ميعاد أول جلسة');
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
