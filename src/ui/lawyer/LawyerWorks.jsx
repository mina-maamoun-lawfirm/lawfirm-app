// The office's administrative works (all of them — his own are on the home screen): open, late, waiting for the office, done. A tap opens the file.
import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Empty, useLocal, OrderSelect, orderBy } from '../kit.jsx';
import { today, toArDigits } from '../format.js';
import { loose } from '../../core/lists.js';
import { legalLists, toRecord } from '../../core/legal.js';
import { workSessions } from '../../core/cases.js';
import { SessionsDone } from '../SessionsDone.jsx';
import { inoLabel } from '../../core/works.js';
import { worksWatch } from '../../core/lawyerWork.js';
import { NewCaseModal } from './MySessions.jsx';
import { FileList, ViewToggle, useFileView } from '../FileViews.jsx';
import { fileInfo } from '../../core/lawyerSessions.js';

export function LawyerWorks({ cases, sessions, extraEnts = [], poas = [], onOpenCase, onNeedFiles }) {
  const { idx, settings, can } = useApp();
  const [ord, setOrd] = useLocal('sort.works', 'desc');
  const [f, setF] = useLocal('lworksFilter', 'open'), [q, setQ] = useState(''), [newWork, setNewWork] = useState(false);
  const [view, setView] = useFileView();
  useEffect(() => { if (newWork) onNeedFiles?.(); }, [newWork]);
  // a big office has hundreds of works: show them a page at a time
  const [limit, setLimit] = useState(40);
  useEffect(() => setLimit(40), [f, q]);
  const t = today();
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const rows = useMemo(() => worksWatch(cases, sessions, null, t), [cases, sessions, t]);
  const n = (k) => rows.filter((r) => (k === 'open' ? ['late', 'soon', 'open'].includes(r.state) : r.state === k)).length;
  const list0 = rows.filter((r) => (f === 'all' || (f === 'open' ? ['late', 'soon', 'open', 'pending'].includes(r.state) : r.state === f))
    && (!q.trim() || loose([r.c.workType, r.c.subject, r.c.court, inoLabel(r.c), idx.ent[r.c.cc]?.name, ...(r.c.lawyers || []).map((x) => idx.hol[x]?.name)].join(' ')).includes(loose(q))));
  const list = orderBy(list0, ord, (r) => +r.c.ts || 0, list0);
  // the works' follow-ups that passed with nothing recorded: recorded here, not with the court sessions
  const ws = workSessions(sessions, cases);
  const nRec = toRecord(ws, t).length;
  return (<>
    {nRec > 0 && <div class="card" style={{ display: 'grid', gap: 8 }}><b><Icon name="notebook-pen" /> متابعات مستنية تسجيل ({toArDigits(nRec)})</b><SessionsDone sessions={ws} cases={cases} canCases={can('cases')} showLawyer work /></div>}
    <div class="card row" style={{ gap: 8 }}>
      <button class="btn pri fixed" onClick={() => setNewWork(true)}><Icon name="plus" />عمل إداري جديد</button>
      <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالنوع أو الموكل أو الجهة أو الرقم أو المحامي" style={{ flex: '2 1 200px' }} />
      <ViewToggle value={view} onChange={setView} />
      <div class="seg fixed">
        <button aria-pressed={f === 'open'} onClick={() => setF('open')}>المفتوحة ({toArDigits(n('open') + n('pending'))})</button>
        <button aria-pressed={f === 'late'} onClick={() => setF('late')}>المتأخرة ({toArDigits(n('late'))})</button>
        <button aria-pressed={f === 'done'} onClick={() => setF('done')}>اللي خلصت</button>
      </div>
      <OrderSelect value={ord} onChange={setOrd} />
    </div>
    {!list.length ? <Empty>{rows.length ? 'مفيش أعمال بالشكل ده' : 'مفيش أعمال إدارية في المكتب لسه. تقدر تسجّل عمل جديد.'}</Empty>
      : <div class={view === 'grid' ? '' : 'card'}><FileList items={list.slice(0, limit).map((r) => fileInfo(r.c, sessions, L, t))} mode={view} onOpen={(c) => onOpenCase(c.id)} />
        {list.length > limit && <button class="btn" style={{ marginTop: 8 }} onClick={() => setLimit(limit + 60)}>اعرض أكتر ({toArDigits(list.length - limit)} لسه)</button>}</div>}
    {newWork && <NewCaseModal work all={sessions} extraEnts={extraEnts} poas={poas} onClose={() => setNewWork(false)} />}
  </>);
}
