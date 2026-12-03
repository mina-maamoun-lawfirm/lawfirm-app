// What the lawyers send for approval: a change to a case, a new session, a decision.
// Nothing reaches the case, the agenda or the client messages until it is approved here.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import { useAdmin } from './AdminApp.jsx';
import { run, Icon } from '../kit.jsx';
import { fmtDate, toArDigits, timeAgo } from '../format.js';
import { caseTitle } from '../../core/cases.js';
import { applyEdit } from '../../core/applyEdit.js';
import { KINDS } from '../../core/edits.js';
import { editLines } from '../editText.js';

const TAG = { case: 'amber', session: '', decision: 'green', note: '', step: 'green', resched: 'amber' };

export function CaseEdits({ onOpen }) {
  const A = useAdmin();
  const { edits = [], cases = [], sessions = [], idx, db, user, settings, can } = A;
  const [rej, setRej] = useState(null), [why, setWhy] = useState('');
  const [hist, setHist] = useState(false);
  const pending = edits.filter((e) => e.status === 'pending').sort((a, b) => a.ts - b.ts);
  const decided = edits.filter((e) => e.status !== 'pending').sort((a, b) => (b.decidedAt || b.ts) - (a.decidedAt || a.ts)).slice(0, 20);
  if (!can('cases') || (!pending.length && !decided.length)) return null;
  const cIdx = Object.fromEntries(cases.map((c) => [c.id, c]));
  const env = { db, cases, sessions, settings, can, user };
  const approve = (e) => run(() => applyEdit(e, env), 'تم الاعتماد');
  // each approval builds on the case as the one before it left it (the screen's copy is only refreshed later)
  const approveAll = () => run(async () => { let cur = cases; for (const e of pending) if (cur.some((x) => x.id === e.caseId)) { const r = await applyEdit(e, { ...env, cases: cur }); if (r?.c) cur = cur.map((x) => (x.id === r.c.id ? r.c : x)); } }, 'تم اعتماد الكل');
  const reject = (e) => run(() => db.decideEdit(e.id, false, user.uid, why.trim()), 'اترفض').then(() => { setRej(null); setWhy(''); });
  const Lines = ({ e, c }) => {
    const now = e.kind === 'case' ? Object.fromEntries(editLines({ kind: 'case', changes: Object.fromEntries(Object.keys(e.changes || {}).map((k) => [k, c?.[k]])) }, { idx, sessions }).map((x) => [x.k, x.to])) : {};
    return editLines(e, { idx, sessions }).map((x) => <div key={x.k} style={{ fontSize: 14 }}><span class="mute">{x.label}: </span>{e.kind === 'case' ? <><span class="mute" style={{ textDecoration: 'line-through' }}>{now[x.k] ?? '—'}</span>{' ← '}<b>{x.to}</b></> : <b>{x.to}</b>}</div>);
  };
  return (
    <div class="card" style={{ border: pending.length ? '2px solid #ef9f27' : undefined }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <b><Icon name="inbox" /> اقتراحات المحامين{pending.length ? ` مستنية اعتمادك (${toArDigits(pending.length)})` : ''}</b>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>{pending.length > 1 && <button class="btn sm ok" onClick={approveAll}>اعتمد الكل</button>}{decided.length > 0 && <button class="btn sm" onClick={() => setHist(!hist)}>{hist ? 'اخفي آخر القرارات' : 'آخر اللي اتقرر فيه'}</button>}</span>
      </div>
      {!pending.length && <div class="mute" style={{ padding: 8 }}>مفيش اقتراحات مستنية.</div>}
      {pending.map((e) => { const c = cIdx[e.caseId]; const s = e.kind === 'decision' ? sessions.find((x) => x.id === e.sessionId) : null; return (
        <div key={e.id} class="act" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><span class={'tag ' + TAG[e.kind]}>{KINDS[e.kind]}</span><b>{caseTitle(c) || e.title}</b>{c && <button class="lnk" onClick={() => onOpen(c)}>افتح الملف</button>}</div>
            <div class="mute" style={{ fontSize: 13 }}>{idx.hol[e.h]?.name} · {timeAgo(e.ts)}{c?.court ? ` · ${c.court}` : ''}</div>
            <Lines e={e} c={c} />
            {e.note && <div class="mute" style={{ fontSize: 13 }}>ملاحظته: {e.note}</div>}
            {s?.status === 'done' && <div class="alert amber" style={{ marginTop: 4 }}><Icon name="triangle-alert" />الجلسة دي اتسجل لها قرار قبل كده: <b>{s.decision}</b> — الاعتماد هيستبدله.</div>}
            {!c && <div class="alert red" style={{ marginTop: 4 }}><Icon name="triangle-alert" />القضية دي اتمسحت — ارفض الاقتراح.</div>}
            {rej === e.id && <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}><input value={why} onInput={(x) => setWhy(x.target.value)} placeholder="سبب الرفض (بيوصل للمحامي)" style={{ flex: '1 1 200px' }} autofocus /><button class="btn sm bad" onClick={() => reject(e)}>أكّد الرفض</button><button class="btn sm" onClick={() => { setRej(null); setWhy(''); }}>إلغاء</button></div>}
          </div>
          <span class="fixed" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><button class="btn sm ok" disabled={!c} onClick={() => approve(e)}>اعتمد</button>{rej !== e.id && <button class="btn sm" onClick={() => { setRej(e.id); setWhy(''); }}>ارفض</button>}</span>
        </div>); })}
      {hist && decided.map((e) => <div key={e.id} class="act" style={{ fontSize: 13 }}>
        <span style={{ minWidth: 0 }}><span class={'tag ' + (e.status === 'approved' ? 'green' : 'red')}>{e.status === 'approved' ? 'اتعمد' : 'اترفض'}</span> {KINDS[e.kind]} — {caseTitle(cIdx[e.caseId]) || e.title} · {idx.hol[e.h]?.name?.split(' ')[0]}{e.why ? ` · ${e.why}` : ''}</span>
        <span class="mute fixed">{fmtDate(new Date(e.decidedAt || e.ts).toISOString().slice(0, 10))}</span>
      </div>)}
    </div>
  );
}
