// The lawyer's calendar: a month or a week, a colour per day (late, today, upcoming, done), and the day's sessions under it.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon } from '../kit.jsx';
import { fmtDate, today, toArDigits, ymLabel } from '../format.js';
import { addDays } from '../../core/cases.js';
import { monthGrid, shiftMonth, weekStart, dayMap, dayTone } from '../../core/lawyerSessions.js';
import { SessionRow, dayName } from './SessionRow.jsx';

const HEAD = ['السبت', 'الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة'];

export function SessionsCalendar({ mine, all, cIdx, onDec, onExp, onOpen }) {
  const { me } = useApp();
  const t = today();
  const [view, setView] = useState('month'), [scope, setScope] = useState('mine');
  const [ym, setYm] = useState(t.slice(0, 7)), [wk, setWk] = useState(weekStart(t)), [sel, setSel] = useState(t);
  const list = scope === 'mine' ? mine : all;
  const map = useMemo(() => dayMap(list, t), [list, t]);
  const weeks = useMemo(() => (view === 'month' ? monthGrid(ym) : [Array.from({ length: 7 }, (_, i) => ({ d: addDays(wk, i), inMonth: true }))]), [view, ym, wk]);
  const go = (n) => (view === 'month' ? setYm(shiftMonth(ym, n)) : setWk(addDays(wk, 7 * n)));
  const back = () => { setYm(t.slice(0, 7)); setWk(weekStart(t)); setSel(t); };
  const label = view === 'month' ? ymLabel(ym) : `${fmtDate(wk)} ← ${fmtDate(addDays(wk, 6))}`;
  const day = (map[sel]?.list || []).slice().sort((a, b) => ((a.court || '') + (a.circuit || '') < (b.court || '') + (b.circuit || '') ? -1 : 1));
  const inView = view === 'week' ? weeks[0].flatMap((x) => map[x.d]?.list || []) : [];
  return (
    <div class="card" style={{ display: 'grid', gap: 10 }}>
      <div class="row" style={{ justifyContent: 'space-between', gap: 8 }}>
        <b><Icon name="calendar-days" /> التقويم</b>
        <span class="row" style={{ gap: 6 }}>
          <span class="seg"><button aria-pressed={view === 'month'} onClick={() => setView('month')}>شهر</button><button aria-pressed={view === 'week'} onClick={() => { setView('week'); setWk(weekStart(sel)); }}>أسبوع</button></span>
          <span class="seg"><button aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>جلساتي</button><button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>المكتب كله</button></span>
        </span>
      </div>
      <div class="row" style={{ justifyContent: 'space-between' }}>
        <button class="btn sm" aria-label="قبل" onClick={() => go(-1)}><Icon name="chevron-right" /></button>
        <span style={{ textAlign: 'center' }}><b>{label}</b> <button class="lnk" onClick={back}>النهارده</button></span>
        <button class="btn sm" aria-label="بعد" onClick={() => go(1)}><Icon name="chevron-left" /></button>
      </div>
      <div class="cal" role="grid">
        {HEAD.map((x) => <small key={x} class="cal-h">{x}</small>)}
        {weeks.flat().map(({ d, inMonth }) => { const info = map[d]; const tone = dayTone(info, d, t); return (
          <button key={d} role="gridcell" class={`cal-d ${tone}${inMonth ? '' : ' out'}${d === t ? ' now' : ''}${d === sel ? ' sel' : ''}`} onClick={() => setSel(d)} aria-label={`${dayName(d)} ${fmtDate(d)}${info ? ` — ${info.n} جلسة` : ''}`}>
            <b>{toArDigits(+d.slice(8))}</b>{info ? <span>{toArDigits(info.n)}</span> : null}
          </button>); })}
      </div>
      <div class="row cal-key" style={{ gap: 10, flexWrap: 'wrap' }}><span><i class="dot late" />متأخرة من غير قرار</span><span><i class="dot today" />النهارده</span><span><i class="dot up" />جاية</span><span><i class="dot done" />اتسجّل قرارها</span></div>
      <div>
        <div class="mute" style={{ fontSize: 13 }}>{dayName(sel)} {fmtDate(sel)}{sel === t ? ' — النهارده' : ''}</div>
        {!day.length && <div class="mute" style={{ padding: 8 }}>مفيش جلسات في اليوم ده.</div>}
        {day.map((s) => <div key={s.id}>
          {scope === 'all' && s.h !== me?.h && <small class="tag" style={{ marginTop: 4 }}>{s.h ? <OwnerName id={s.h} /> : ''}</small>}
          <SessionRow s={s} cIdx={cIdx} onDec={s.h === me?.h ? onDec : null} onExp={s.h === me?.h ? onExp : null} onOpen={onOpen} />
        </div>)}
      </div>
      {view === 'week' && !day.length && inView.length > 0 && <div class="mute" style={{ fontSize: 13 }}>في الأسبوع ده {toArDigits(inView.length)} جلسة — دوس على اليوم اللي عليه رقم.</div>}
    </div>
  );
}

function OwnerName({ id }) { const { idx } = useApp(); return <>{idx.hol[id]?.name?.split(' ')[0] || ''}</>; }
