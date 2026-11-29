import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Empty, Modal, Field, Combo, run, toast } from '../kit.jsx';
import { CASE_KINDS, DEGREES } from '../../core/cases.js';
import { fmtDate, today, toArDigits } from '../format.js';
import { loose } from '../../core/lists.js';
import { addDays, missingDecisions, caseTitle, CASE_STATUS, caseStatus, openDeadlines } from '../../core/cases.js';
import { DecisionModal } from '../Decision.jsx';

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
        {s.d <= t && <button class={'btn sm' + (s.status === 'done' ? '' : ' pri')} onClick={() => onDec(s)}>{s.status === 'done' ? 'تعديل القرار' : 'سجّل القرار'}</button>}
        {onExp && s.d === t && <button class="btn sm" onClick={() => onExp(s)}>مصروف للجلسة</button>}
      </span>
    </div>
  );
}

/** Home card: sessions with no decision yet + today + tomorrow. */
export function SessionsCard({ sessions, cases, onExp, go }) {
  const { db, user, settings } = useApp();
  const [dec, setDec] = useState(null);
  const cIdx = useMemo(() => Object.fromEntries(cases.map((c) => [c.id, c])), [cases]);
  const t = today(), tm = addDays(t, 1);
  const miss = missingDecisions(sessions, t);
  const tod = sessions.filter((s) => s.d === t), tom = sessions.filter((s) => s.d === tm);
  if (!miss.length && !tod.length && !tom.length) return null;
  return (
    <div class="card">
      <div class="row" style={{ justifyContent: 'space-between' }}><b><Icon name="scale" /> جلساتي</b>{go && <button class="lnk" onClick={() => go('sess')}>الكل</button>}</div>
      {miss.length > 0 && <div style={{ background: '#fcebeb', color: '#791f1f', borderRadius: 12, padding: '4px 10px', margin: '8px 0' }}>
        <b style={{ fontSize: 13 }}>لازم تسجل القرار ({toArDigits(miss.length)})</b>
        {miss.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} showDate />)}
      </div>}
      {tod.length > 0 && <><div class="mute" style={{ fontSize: 13, marginTop: 6 }}>النهارده</div>{tod.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} onExp={onExp} />)}</>}
      {tom.length > 0 && <><div class="mute" style={{ fontSize: 13, marginTop: 6 }}>بكرة</div>{tom.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} />)}</>}
      {dec && <DecisionModal s={dec} caseDoc={cIdx[dec.caseId]} db={db} by={user.uid} settings={settings} onClose={() => setDec(null)} />}
    </div>
  );
}

/** Full page: upcoming, recent and the lawyer's cases. */
export function MySessions({ sessions, cases, onExp, all = [], me, extraEnts = [] }) {
  const [newCase, setNewCase] = useState(false);
  const { db, user, settings, idx } = useApp();
  const [dec, setDec] = useState(null), [q, setQ] = useState('');
  const cIdx = useMemo(() => Object.fromEntries(cases.map((c) => [c.id, c])), [cases]);
  const t = today();
  const miss = missingDecisions(sessions, t);
  const up = sessions.filter((s) => s.d >= t && s.status !== 'done').sort((a, b) => (a.d < b.d ? -1 : 1));
  const past = sessions.filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 30);
  const byDay = {}; for (const s of up) (byDay[s.d] ||= []).push(s);
  const k = loose(q);
  const myCases = cases.filter((c) => !k || loose([c.no, c.year, c.opponent, c.subject, c.court, idx.ent[c.cc]?.name].join(' ')).includes(k));
  const bySess = {}; for (const s of sessions) (bySess[s.caseId] ||= []).push(s);
  const dls = openDeadlines(sessions, t).filter((x) => x.left <= 15);
  return (<>
    {dls.map((x) => <div key={x.session.id} class={'alert ' + (x.left <= 3 ? 'red' : 'amber')}><Icon name="gavel" />آخر ميعاد {x.name} في {x.session.title}: <b>{fmtDate(x.due)}</b></div>)}
    {miss.length > 0 && <div class="card" style={{ border: '2px solid #e24b4a' }}><b class="bad">لازم تسجل القرار</b>{miss.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} showDate />)}</div>}
    <div class="card"><b><Icon name="calendar-days" /> الجلسات الجاية</b>
      {!up.length && <div class="mute" style={{ padding: 8 }}>مفيش جلسات جاية متسجلة ليك.</div>}
      {Object.entries(byDay).map(([d, ss]) => <div key={d}><div class="mute" style={{ fontSize: 13, marginTop: 8 }}>{dayName(d)} {fmtDate(d)}{d === t ? ' — النهارده' : ''}</div>{ss.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} onExp={onExp} />)}</div>)}
    </div>
    <OfficeAgenda all={all} me={me} />
    {past.length > 0 && <div class="card"><b><Icon name="history" /> آخر القرارات</b>{past.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} showDate />)}</div>}
    <button class="btn pri" onClick={() => setNewCase(true)}><Icon name="file-plus" />سجّل دعوى جديدة</button>
    {newCase && <NewCaseModal all={all} extraEnts={extraEnts} onClose={() => setNewCase(false)} />}
    <div class="card"><b><Icon name="folder-open" /> قضاياي ({toArDigits(cases.length)})</b>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر برقم الدعوى أو الموكل أو الخصم" style={{ margin: '8px 0' }} />
      {myCases.map((c) => { const st = caseStatus(c, bySess[c.id] || []); const nx = (bySess[c.id] || []).filter((s) => s.status !== 'done' && s.d >= t).sort((a, b) => (a.d < b.d ? -1 : 1))[0]; return (
        <div key={c.id} class="act"><div style={{ minWidth: 0 }}><b>{caseTitle(c)}</b> <small class="mute">{c.court}</small><div class="mute" style={{ fontSize: 13 }}>{idx.ent[c.cc]?.name} ({c.clientRole}) ضد {c.opponent || '—'}{c.box ? ` · الملف: ${c.box}` : ''}</div></div>
          <span class="fixed" style={{ textAlign: 'center' }}>{c.pending ? <span class="tag amber">مستنية اعتماد المكتب</span> : <span class="tag">{CASE_STATUS[st]}</span>}{nx && <small class="mute" style={{ display: 'block' }}>{fmtDate(nx.d)}</small>}</span></div>); })}
    </div>
    {dec && <DecisionModal s={dec} caseDoc={cIdx[dec.caseId]} db={db} by={user.uid} settings={settings} onClose={() => setDec(null)} />}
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
function NewCaseModal({ all, extraEnts, onClose }) {
  const { db, me, user, lists } = useApp();
  const [f, setF] = useState({ no: '', year: today().slice(0, 4), kind: 'مدني', degree: 'أول درجة', court: '', circuit: '', cc: '', clientRole: 'مدعي', opponent: '', subject: '', first: '' });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const [nc, setNc] = useState(false);
  const courts = [...new Set(all.map((x) => x.court).filter(Boolean))];
  const clients = [...lists.entities.filter((e) => e.type !== 'office' && !e.off), ...extraEnts];
  const save = async () => {
    if (!f.no.trim()) return toast('اكتب رقم الدعوى'); if (!f.cc) return toast('اختار الموكل'); if (!f.court.trim()) return toast('اكتب المحكمة'); if (!f.first) return toast('اكتب ميعاد أول جلسة');
    const { first, ...rest } = f;
    const c = { ...rest, no: f.no.trim(), court: f.court.trim(), circuit: f.circuit.trim(), lawyers: [me.h], pending: true, by: user.uid, ts: Date.now() };
    const ok = await run(async () => {
      const id = await db.saveCase(c);
      await db.saveSession({ caseId: id, d: first, h: me.h, court: c.court, circuit: c.circuit, cc: c.cc, title: caseTitle(c), status: 'upcoming', ts: Date.now(), by: user.uid });
    }, 'اتسجلت الدعوى، والمكتب هيراجعها');
    if (ok) onClose();
  };
  return (
    <Modal title="دعوى جديدة" onClose={onClose}>
      <div class="form">
        <div class="f2">
          <Field label="رقم الدعوى"><input value={f.no} onInput={(e) => set('no')(e.target.value)} inputmode="numeric" /></Field>
          <Field label="لسنة"><input value={f.year} onInput={(e) => set('year')(e.target.value)} inputmode="numeric" /></Field>
          <Field label="النوع"><select value={f.kind} onChange={(e) => set('kind')(e.target.value)}>{CASE_KINDS.map((x) => <option>{x}</option>)}</select></Field>
          <Field label="الدرجة"><select value={f.degree} onChange={(e) => set('degree')(e.target.value)}>{DEGREES.map((x) => <option>{x}</option>)}</select></Field>
        </div>
        <Field label="المحكمة"><input value={f.court} onInput={(e) => set('court')(e.target.value)} list="lcourts" /><datalist id="lcourts">{courts.map((x) => <option value={x} />)}</datalist></Field>
        <Field label="الدائرة"><input value={f.circuit} onInput={(e) => set('circuit')(e.target.value)} /></Field>
        <Field label="الموكل"><Combo value={f.cc} onChange={set('cc')} options={clients} /></Field>
        <Field label="صفته"><select value={f.clientRole} onChange={(e) => set('clientRole')(e.target.value)}>{['مدعي', 'مدعى عليه', 'مستأنف', 'مستأنف ضده', 'طاعن', 'مطعون ضده', 'متهم', 'مدعي بالحق المدني', 'مجني عليه'].map((x) => <option>{x}</option>)}</select></Field>
        <Field label="الخصم"><input value={f.opponent} onInput={(e) => set('opponent')(e.target.value)} /></Field>
        <Field label="الموضوع"><input value={f.subject} onInput={(e) => set('subject')(e.target.value)} /></Field>
        <Field label="ميعاد أول جلسة"><input type="date" value={f.first} min={today()} onInput={(e) => set('first')(e.target.value)} /></Field>
        <small class="mute">لو الموكل مش في القايمة، ضيفه الأول من «مصروف جديد» ← «+ موكل جديد».</small>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>تسجيل</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}
