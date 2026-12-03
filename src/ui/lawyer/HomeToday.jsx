// The first things the lawyer sees when he opens the app: today's sessions and the ones that passed with no decision,
// then a strip of what needs him — tasks (overdue, today, urgent), works whose follow-up date passed, bailiffs' papers about to be late.
import { h } from 'preact';
import { CaseLink } from '../caseLink.jsx';
import { useMemo } from 'preact/hooks';
import { useApp, Icon, run } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { caseTitle, daysBetween, missingDecisions } from '../../core/cases.js';
import { taskLevel, taskWatch, REPEATS } from '../../core/tasks.js';
import { paperTag } from '../../core/bailiffs.js';
import { finishTask } from './Extras.jsx';
import { SessionInfo } from '../SessionInfo.jsx';

/** Today's sessions and the ones that passed without a decision (the oldest first). */
export function TodayLate({ mine, cIdx, onOpen, onDecide, onExp, go }) {
  const { idx } = useApp();
  const t = today();
  const late = useMemo(() => missingDecisions(mine, t).slice().sort((a, b) => (a.d < b.d ? -1 : 1)), [mine, t]);
  const tod = mine.filter((s) => s.d === t);
  const rows = [...late.map((s) => ({ s, late: true })), ...tod.filter((s) => !late.includes(s)).map((s) => ({ s, late: false }))];
  return (
    <div class="card">
      <div class="row" style={{ justifyContent: 'space-between' }}><b><Icon name="scale" /> النهارده والمتأخر</b><button class="lnk" onClick={() => go('sess')}>كل الجلسات</button></div>
      {!rows.length && <div class="mute" style={{ padding: '8px 0' }}><Icon name="circle-check" /> مفيش جلسات النهارده، ومفيش جلسة متأخرة من غير قرار.</div>}
      {rows.map(({ s, late: isLate }) => { const c = cIdx[s.caseId]; const n = isLate ? daysBetween(s.d, t) : 0; return (
        <div key={s.id} class="act" style={{ alignItems: 'flex-start', flexWrap: 'wrap', borderInlineStart: `4px solid ${isLate ? '#e24b4a' : '#d4a73a'}`, paddingInlineStart: 10 }}>
          <span style={{ minWidth: 0, flex: '1 1 220px' }}>
            <span class={'tag ' + (isLate ? 'red' : 'amber')}>{isLate ? `متأخرة ${toArDigits(n)} يوم · ${fmtDate(s.d)}` : s.status === 'done' ? 'النهارده · اتسجّل قرارها' : 'النهارده'}</span>
            <div><b>{s.court}{s.circuit ? ` — دائرة ${s.circuit}` : ''}</b></div>
            <div><CaseLink id={c?.id} strong={false}>{caseTitle(c) || s.title}</CaseLink>{idx.ent[c?.cc || s.cc]?.name ? <> · <b>{idx.ent[c?.cc || s.cc].name}</b></> : ''}{c?.opponent ? <span class="mute"> ضد {c.opponent}</span> : ''}</div>
            <SessionInfo s={s} />
          </span>
          <span class="row fixed" style={{ gap: 6, flexWrap: 'nowrap' }}>
            {s.pd ? <span class="tag amber">القرار عند المكتب</span> : s.status !== 'done' && <button class="btn sm pri" onClick={() => onDecide(s)}>سجّل القرار</button>}
            {c && <button class="btn sm" onClick={() => onOpen(c.id)}>الملف</button>}
            {!isLate && s.d === t && <button class="btn sm" onClick={() => onExp(s)}>مصروف</button>}
          </span>
        </div>); })}
    </div>
  );
}

/** What needs him besides sessions. Shows nothing when everything is calm. */
export function AttentionStrip({ tasks, works, papers, cIdx, go, onOpenCase }) {
  const { db, idx } = useApp();
  const t = today();
  const tw = useMemo(() => taskWatch(tasks, t), [tasks, t]);
  const lateWorks = works.filter((w) => w.state === 'late');
  const bf = papers.rows;
  if (!tw.need.length && !lateWorks.length && !bf.length) return null;
  return (
    <div class="card" style={{ border: '2px solid var(--gold)' }}>
      <b><Icon name="bell-ring" /> محتاج منك دلوقتي</b>
      {tw.need.length > 0 && <div style={{ marginTop: 6 }}>
        <div class="row" style={{ justifyContent: 'space-between' }}><small class="mute">المهام ({toArDigits(tw.open)} مفتوحة{tw.late ? `، ${toArDigits(tw.late)} متأخرة` : ''})</small><button class="lnk" onClick={() => go('tasks')}>الكل</button></div>
        {tw.need.slice(0, 4).map((x) => { const lv = taskLevel(x, t); const c = cIdx[x.caseId]; return (
          <div key={x.id} class="act" style={{ alignItems: 'flex-start' }}>
            <button aria-label="خلصتها" onClick={() => run(() => finishTask(db, x), REPEATS[x.repeat] ? 'تمت، وعلى ميعادها الجاي' : 'برافو، تم')} style={{ width: 28, height: 28, borderRadius: 8, border: `2px solid ${lv === 'late' ? '#e24b4a' : 'var(--line)'}`, background: 'transparent', cursor: 'pointer', flex: 'none' }} />
            <span style={{ minWidth: 0, flex: 1 }}>
              <b>{x.title}</b> {x.urgent && <span class="tag red">عاجل</span>}
              <small class={lv === 'late' ? 'bad' : 'mute'} style={{ display: 'block' }}>{lv === 'late' ? `متأخرة — كانت ${fmtDate(x.due)}` : lv === 'today' ? 'النهارده' : x.due ? `لحد ${fmtDate(x.due)}` : ''}{c ? ` · ${caseTitle(c)}` : ''}</small>
            </span>
            {c && <button class="btn sm fixed" onClick={() => onOpenCase(c.id)}>الملف</button>}
          </div>); })}
      </div>}
      {lateWorks.length > 0 && <div style={{ marginTop: 6 }}>
        <div class="row" style={{ justifyContent: 'space-between' }}><small class="mute">أعمال إدارية عدّى ميعاد متابعتها ({toArDigits(lateWorks.length)})</small><button class="lnk" onClick={() => go('works')}>الكل</button></div>
        {lateWorks.slice(0, 3).map(({ c, next, lateDays }) => <div key={c.id} class="act click" style={{ cursor: 'pointer' }} onClick={() => onOpenCase(c.id)}>
          <span style={{ minWidth: 0 }}><b>{caseTitle(c)}</b><small class="mute" style={{ display: 'block' }}>{idx.ent[c.cc]?.name}</small></span>
          <small class="bad fixed">المتابعة كانت {fmtDate(next)} ({toArDigits(lateDays)} يوم)</small>
        </div>)}
      </div>}
      {bf.length > 0 && <div style={{ marginTop: 6 }}>
        <div class="row" style={{ justifyContent: 'space-between' }}><small class="mute">ورق عند المحضرين ({toArDigits(bf.length)})</small><button class="lnk" onClick={() => go('bf')}>الكل</button></div>
        {bf.slice(0, 3).map((x) => <div key={x.id} class="act click" style={{ cursor: 'pointer' }} onClick={() => go('bf')}>
          <span style={{ minWidth: 0 }}><b>{idx.ent[x.p.cc]?.name || '—'}</b>{x.p.opp ? <span class="mute"> {x.p.kind === 'warn' ? 'إنذار إلى' : 'ضد'} {x.p.opp}</span> : null}<small class="mute" style={{ display: 'block' }}>{x.p.court}{x.p.office ? ` · ${x.p.office}` : ''}</small></span>
          <span class={'tag fixed ' + (x.level === 'amber' ? 'amber' : 'red')}>{paperTag(x, toArDigits)}</span>
        </div>)}
      </div>}
    </div>
  );
}
