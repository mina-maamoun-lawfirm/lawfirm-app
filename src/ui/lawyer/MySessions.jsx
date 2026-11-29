import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Empty } from '../kit.jsx';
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
export function MySessions({ sessions, cases, onExp }) {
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
    {past.length > 0 && <div class="card"><b><Icon name="history" /> آخر القرارات</b>{past.map((s) => <SessionRow key={s.id} s={s} cIdx={cIdx} onDec={setDec} showDate />)}</div>}
    <div class="card"><b><Icon name="folder-open" /> قضاياي ({toArDigits(cases.length)})</b>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر برقم الدعوى أو الموكل أو الخصم" style={{ margin: '8px 0' }} />
      {myCases.map((c) => { const st = caseStatus(c, bySess[c.id] || []); const nx = (bySess[c.id] || []).filter((s) => s.status !== 'done' && s.d >= t).sort((a, b) => (a.d < b.d ? -1 : 1))[0]; return (
        <div key={c.id} class="act"><div style={{ minWidth: 0 }}><b>{caseTitle(c)}</b> <small class="mute">{c.court}</small><div class="mute" style={{ fontSize: 13 }}>{idx.ent[c.cc]?.name} ({c.clientRole}) ضد {c.opponent || '—'}{c.box ? ` · الملف: ${c.box}` : ''}</div></div>
          <span class="fixed" style={{ textAlign: 'center' }}><span class="tag">{CASE_STATUS[st]}</span>{nx && <small class="mute" style={{ display: 'block' }}>{fmtDate(nx.d)}</small>}</span></div>); })}
    </div>
    {dec && <DecisionModal s={dec} caseDoc={cIdx[dec.caseId]} db={db} by={user.uid} settings={settings} onClose={() => setDec(null)} />}
  </>);
}
