// A case or a work in a list, with everything that matters about it, shown as a row (list) or as a card (grid).
// The way of showing is chosen once and kept on the device. A tap anywhere opens the file.
import { h } from 'preact';
import { useApp, Icon, useLocal } from './kit.jsx';
import { fmtDate, today, toArDigits } from './format.js';
import { caseTitle, daysBetween } from '../core/cases.js';
import { inoLabel } from '../core/works.js';
import { FILE_STATUS, FILE_TONE } from '../core/lawyerSessions.js';

/** The list / cards switch and its saved value. */
export function useFileView(key = 'filesView', init = 'list') { return useLocal(key, init); }
export function ViewToggle({ value, onChange, table }) {
  return <span class="seg fixed" role="group" aria-label="طريقة العرض">
    {table && <button aria-pressed={value === 'table'} title="جدول" onClick={() => onChange('table')}><Icon name="table" size={16} /> جدول</button>}
    <button aria-pressed={value === 'list'} title="ليست" onClick={() => onChange('list')}><Icon name="list" size={16} /> ليست</button>
    <button aria-pressed={value === 'grid'} title="مربعات" onClick={() => onChange('grid')}><Icon name="layout-grid" size={16} /> مربعات</button>
  </span>;
}

const rel = (d, t) => { const n = daysBetween(t, d); return n === 0 ? 'النهارده' : n === 1 ? 'بكرة' : n > 0 ? `بعد ${toArDigits(n)} يوم` : `من ${toArDigits(-n)} يوم`; };

/** The facts of one file, as [label, value] pairs (empty ones left out). */
function facts(x, idx, me) {
  const { c, next, last, lateDays, p } = x;
  const who = (c.lawyers || []).length ? (c.lawyers || []).map((id) => (id === me?.h ? 'إنت' : idx.hol[id]?.name?.split(' ')[0])).filter(Boolean).join('، ') : 'من غير محامي';
  const t = today();
  const nextTxt = next ? `${fmtDate(next.d)} · ${lateDays ? `فاتت من ${toArDigits(lateDays)} يوم` : rel(next.d, t)}` : '';
  const lastTxt = last ? `${last.decision || ''}${last.judgment ? ` (${last.judgment.outcome})` : ''} · ${fmtDate(last.d)}` : '';
  if (c.work) return [
    ['الموكل', idx.ent[c.cc]?.name], ['الجهة', c.court], ['الموضوع', c.subject], ['رقم الطلب', c.no ? `${c.no}${c.year ? ' / ' + c.year : ''}` : ''],
    ['الخطوات', p?.steps.length ? `${toArDigits(p.done.length)} / ${toArDigits(p.steps.length)}${p.next ? ` · الجاية: ${p.next}` : ''}` : ''],
    ['المتابعة الجاية', nextTxt], ['المطلوب', next?.need], ['آخر متابعة', lastTxt], ['المحامي', who], ['مكان الملف', c.box],
  ].filter(([, v]) => v);
  return [
    ['الموكل', idx.ent[c.cc] ? `${idx.ent[c.cc].name}${c.clientRole ? ` (${c.clientRole})` : ''}` : ''], ['الخصم', c.opponent ? `${c.opponent}${c.oppRole ? ` (${c.oppRole})` : ''}` : ''],
    ['المحكمة', `${c.court || ''}${(next?.circuit || c.circuit) ? ` — دائرة ${next?.circuit || c.circuit}` : ''}`], ['النوع', [c.kind, c.degree].filter(Boolean).join(' · ')], ['الموضوع', c.subject],
    ['الجلسة الجاية', nextTxt], ['المطلوب', next?.need], ['آخر قرار', lastTxt], ['المحامي', who], ['التوكيل', c.poa], ['مكان الملف', c.box],
  ].filter(([, v]) => v && String(v).trim());
}

const titleOf = (c) => (c.work ? `${c.workType || 'عمل إداري'}${c.subject ? ` — ${c.subject}` : ''}` : caseTitle(c));

/** One file. mode: 'list' | 'grid'. extra: anything to add under it (a button, a tag). */
export function FileItem({ x, mode, onOpen, extra, badge }) {
  const { idx, me } = useApp();
  const { c, st, lateDays } = x;
  const fs = facts(x, idx, me);
  const tag = <span class={'tag ' + (FILE_TONE[st] || '')}>{FILE_STATUS[st] || st}</span>;
  const open = () => onOpen(c);
  const head = <>{c.work && <Icon name="landmark" size={15} />} <b>{titleOf(c)}</b>{c.work && inoLabel(c) ? <small class="mute"> · رقم {toArDigits(inoLabel(c))}</small> : null}</>;
  if (mode === 'grid') return (
    <div class={'card ccard ' + (lateDays || st === 'wlate' ? 'red' : st === 'pending' ? 'amber' : x.next ? 'soon' : 'calm')} role="button" tabIndex={0} onClick={open} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())}>
      <div class="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap', gap: 6, alignItems: 'flex-start' }}><span style={{ minWidth: 0, fontSize: 15.5 }}>{head}</span><span class="fixed tags">{tag}{badge}</span></div>
      {fs.map(([k, v]) => <div key={k} class="ln"><i>{k}</i><span class={k === 'المطلوب' ? 'tag amber' : ''} style={k === 'المطلوب' ? { whiteSpace: 'normal' } : undefined}>{v}</span></div>)}
      {extra && <div onClick={(e) => e.stopPropagation()}>{extra}</div>}
    </div>
  );
  return (
    <div class="act click frow" style={{ cursor: 'pointer', alignItems: 'flex-start', flexWrap: 'wrap', borderInlineStart: `4px solid ${lateDays || st === 'wlate' ? '#e24b4a' : st === 'pending' ? '#ef9f27' : 'transparent'}`, paddingInlineStart: 8 }} onClick={open}>
      <div style={{ minWidth: 0, flex: '1 1 300px' }}>
        <div>{head}</div>
        <div class="frow-facts">{fs.map(([k, v]) => <span key={k} class={k === 'المطلوب' ? 'tag amber' : ''}><i>{k}:</i> {v}</span>)}</div>
        {extra && <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 4 }}>{extra}</div>}
      </div>
      <span class="fixed tags" style={{ justifyContent: 'flex-end' }}>{tag}{badge}</span>
    </div>
  );
}

/** The files as a table, in the old-program «كل القضايا» style. `items` are fileInfo rows. A tap on a row opens it. */
export function CaseTable({ items, onOpen }) {
  const { idx } = useApp();
  return (
    <div class="card" style={{ padding: 0, overflowX: 'auto' }}>
      <table class="ktbl ktbl-cases">
        <thead><tr>
          <th>رقم الملف</th><th>العنوان</th><th>المحكمة</th><th>الموكل</th><th>الخصم</th><th>رقم الدعوى</th><th>السنة</th><th>أحدث جلسة</th><th>آخر قرار</th><th>الجلسة القادمة</th><th>الحالة</th>
        </tr></thead>
        <tbody>{items.map(({ c, st, next, last }) => { const circuit = next?.circuit || c.circuit; return (
          <tr key={c.id} role="button" tabIndex={0} onClick={() => onOpen(c)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen(c))}>
            <td class="num">{c.fileNo || '—'}</td>
            <td class="ttl">{c.subject || titleOf(c)}</td>
            <td>{c.court || '—'}{circuit ? <small class="mute"> — د {circuit}</small> : ''}</td>
            <td>{idx.ent[c.cc]?.name || '—'}</td>
            <td>{c.work ? '—' : (c.opponent || '—')}</td>
            <td class="num">{c.no || '—'}</td>
            <td class="num">{c.year || '—'}</td>
            <td class="num">{last ? fmtDate(last.d) : '—'}</td>
            <td class="dec">{last ? `${last.decision || ''}${last.judgment ? ` (${last.judgment.outcome})` : ''}` : '—'}</td>
            <td class="num">{next ? fmtDate(next.d) : '—'}</td>
            <td><span class={'tag fixed ' + (FILE_TONE[st] || '')}>{FILE_STATUS[st] || st}</span></td>
          </tr>); })}</tbody>
      </table>
    </div>
  );
}

/** A whole list in the chosen mode. */
export function FileList({ items, mode, onOpen, extraOf, badgeOf }) {
  const body = items.map((x) => <FileItem key={x.c.id} x={x} mode={mode} onOpen={onOpen} extra={extraOf?.(x)} badge={badgeOf?.(x)} />);
  return mode === 'grid' ? <div class="cgrid">{body}</div> : <div>{body}</div>;
}
