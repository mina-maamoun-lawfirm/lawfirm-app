// The lawyer's administrative works: what is open, late, waiting for the office, and done. A tap opens the work's file.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Empty, useLocal } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { loose } from '../../core/lists.js';
import { legalLists, workProgress } from '../../core/legal.js';
import { inoLabel } from '../../core/works.js';
import { worksWatch } from '../../core/lawyerWork.js';
import { NewCaseModal } from './MySessions.jsx';

const STATE = { late: ['متأخر', 'red'], soon: ['قرّب', 'amber'], open: ['شغال', ''], pending: ['مستني اعتماد المكتب', 'amber'], done: ['خلص', 'green'] };

export function LawyerWorks({ cases, sessions, extraEnts = [], poas = [], onOpenCase }) {
  const { me, idx, settings } = useApp();
  const [f, setF] = useLocal('lworksFilter', 'open'), [q, setQ] = useState(''), [newWork, setNewWork] = useState(false);
  const t = today();
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const rows = useMemo(() => worksWatch(cases, sessions, me.h, t), [cases, sessions, me.h, t]);
  const n = (k) => rows.filter((r) => (k === 'open' ? ['late', 'soon', 'open'].includes(r.state) : r.state === k)).length;
  const list = rows.filter((r) => (f === 'all' || (f === 'open' ? ['late', 'soon', 'open', 'pending'].includes(r.state) : r.state === f))
    && (!q.trim() || loose([r.c.workType, r.c.subject, r.c.court, inoLabel(r.c), idx.ent[r.c.cc]?.name].join(' ')).includes(loose(q))));
  return (<>
    {n('late') > 0 && <div class="alert red"><Icon name="alarm-clock" /><b>{toArDigits(n('late'))}</b> عمل عدّى ميعاد متابعته ومحتاج منك قرار أو ميعاد جديد</div>}
    <div class="card row" style={{ gap: 8 }}>
      <button class="btn pri fixed" onClick={() => setNewWork(true)}><Icon name="plus" />عمل إداري جديد</button>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالنوع أو الموكل أو الجهة أو الرقم" style={{ flex: '2 1 200px' }} />
      <div class="seg fixed">
        <button aria-pressed={f === 'open'} onClick={() => setF('open')}>المفتوحة ({toArDigits(n('open') + n('pending'))})</button>
        <button aria-pressed={f === 'late'} onClick={() => setF('late')}>المتأخرة ({toArDigits(n('late'))})</button>
        <button aria-pressed={f === 'done'} onClick={() => setF('done')}>اللي خلصت</button>
      </div>
    </div>
    {!list.length ? <Empty>{rows.length ? 'مفيش أعمال بالشكل ده' : 'مفيش أعمال إدارية متعيّنة عليك. تقدر تسجّل عمل جديد، أو تدوّر في البحث على أي عمل في المكتب.'}</Empty> : (
      <div class="card">{list.map(({ c, state, next, lateDays }) => { const p = workProgress(c, sessions.filter((s) => s.caseId === c.id), L); const [label, tone] = STATE[state]; return (
        <div key={c.id} class="act click" style={{ cursor: 'pointer', alignItems: 'flex-start', flexWrap: 'wrap' }} onClick={() => onOpenCase(c.id)}>
          <span style={{ minWidth: 0, flex: '1 1 240px' }}>
            <b>{c.workType}{c.subject ? ` — ${c.subject}` : ''}</b>{inoLabel(c) && <small class="mute"> · {toArDigits(inoLabel(c))}</small>}
            <div class="mute" style={{ fontSize: 13 }}>{[idx.ent[c.cc]?.name, c.court].filter(Boolean).join(' · ')}</div>
            {p.steps.length > 0 && <div class="mute" style={{ fontSize: 13 }}>الخطوات {toArDigits(p.done.length)}/{toArDigits(p.steps.length)}{p.next && state !== 'done' ? ` · الجاية: ${p.next}` : ''}</div>}
          </span>
          <span class="fixed" style={{ textAlign: 'end' }}><span class={'tag ' + tone}>{label}</span>
            {next && state !== 'done' && <small class={state === 'late' ? 'bad' : 'mute'} style={{ display: 'block' }}>{state === 'late' ? `المتابعة كانت ${fmtDate(next)} (من ${toArDigits(lateDays)} يوم)` : `المتابعة ${fmtDate(next)}`}</small>}
            {!next && state === 'open' && <small class="mute" style={{ display: 'block' }}>من غير ميعاد متابعة</small>}
          </span>
        </div>); })}</div>)}
    {newWork && <NewCaseModal work all={sessions} extraEnts={extraEnts} poas={poas} onClose={() => setNewWork(false)} />}
  </>);
}
