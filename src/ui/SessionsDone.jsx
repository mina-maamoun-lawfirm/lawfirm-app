// «ما تم بالجلسات»: today's sessions and every past one with no decision, each recorded on its own line.
// Saving rolls the next session onto the agenda (same court, circuit and lawyer) and the line disappears.
import { h } from 'preact';
import { CaseLink } from './caseLink.jsx';
import { useState } from 'preact/hooks';
import { useApp, Icon, Empty, DateInput, useSortDir, SortToggle, byDir } from './kit.jsx';
import { fmtDate, today, toArDigits } from './format.js';
import { addDays, caseTitle, daysBetween } from '../core/cases.js';
import { legalLists, toRecord, TRANSFER, workChoices } from '../core/legal.js';
import { saveDecision, needsNext, nextLabel, CircuitPick, AttendPick } from './Decision.jsx';

const OTHER = '__other';
const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const dayName = (d) => DAYS[new Date(d + 'T12:00:00Z').getUTCDay()];

function Line({ s, c, L, showLawyer, canCases, all }) {
  const { db, user, settings, idx, me } = useApp();
  const [v, setV] = useState({ dec: '', next: '', note: '', outcome: '', circuit: '', summary: '', need: '', att: s.h || me?.h || '' });
  const [busy, setBusy] = useState(false), [other, setOther] = useState(false), [more, setMore] = useState(false);
  const choices = c?.work ? workChoices(c, all, L) : L.allDecisions;
  const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
  const t = today(), late = daysBetween(s.d, t);
  const save = async () => { setBusy(true); await saveDecision({ db, s, caseDoc: c, v, settings, by: user.uid, canCases, h: me?.h }); setBusy(false); };
  return (
    <div class="card" style={{ display: 'grid', gap: 8, borderInlineStart: `4px solid ${late > 0 ? '#e24b4a' : 'var(--p)'}` }}>
      <div class="row" style={{ justifyContent: 'space-between', gap: 6 }}>
        <div style={{ minWidth: 0 }}>
          {c?.work && <span class="tag" style={{ marginInlineEnd: 6 }}>عمل إداري</span>}<CaseLink id={c?.id}>{caseTitle(c) || s.title}</CaseLink> <small class="mute">· {s.court}{s.circuit ? ` — دائرة ${s.circuit}` : ''}</small>
          <div class="mute" style={{ fontSize: 13 }}>{idx.ent[c?.cc || s.cc]?.name}{c?.opponent ? ` ضد ${c.opponent}` : ''}{showLawyer ? ` · ${idx.hol[s.h]?.name?.split(' ')[0] || ''}` : ''}</div>
        </div>
        <span class={'tag fixed ' + (late > 0 ? 'red' : 'green')}>{late > 0 ? `${dayName(s.d)} ${fmtDate(s.d)} — من ${toArDigits(late)} يوم` : 'النهارده'}</span>
      </div>
      <div class="row" style={{ gap: 6, alignItems: 'flex-end' }}>
        <select value={other ? OTHER : v.dec} onChange={(e) => { const x = e.target.value; if (x === OTHER) { setOther(true); setV((o) => ({ ...o, dec: '' })); } else { setOther(false); setV((o) => ({ ...o, dec: x, next: needsNext(x) ? o.next : '' })); } }} style={{ flex: '1 1 180px' }}>
          <option value="">{c?.work ? 'اللي تم…' : 'القرار…'}</option>{choices.map((x) => <option>{x}</option>)}
          <option value={OTHER}>✎ {c?.work ? 'حاجة تانية (اكتبها)' : 'قرار تاني (اكتبه)'}</option>
        </select>
        {other && <input value={v.dec} onInput={(e) => set('dec')(e.target.value)} placeholder={c?.work ? 'اكتب اللي تم' : 'اكتب القرار زي ما اتقال في الجلسة'} style={{ flex: '2 1 260px' }} autofocus />}
        {v.dec === TRANSFER && <span style={{ flex: '1 1 140px' }}><CircuitPick s={s} settings={settings} value={v.circuit} onChange={set('circuit')} /></span>}
        {needsNext(v.dec) && <label style={{ flex: '1 1 160px', display: 'grid', gap: 2 }}><small class="mute">{nextLabel(v.dec, c?.work)}</small><DateInput value={v.next} min={addDays(s.d, 1)} onInput={(e) => set('next')(e.target.value)} /></label>}
        {v.dec === 'حكم' && <div class="seg">{['لصالحنا', 'ضدنا', 'جزئي'].map((x) => <button type="button" key={x} aria-pressed={v.outcome === x} onClick={() => set('outcome')(x)}>{x}</button>)}</div>}
      </div>
      {v.dec && !other && <input value={v.note} onInput={(e) => set('note')(e.target.value)} placeholder={v.dec === 'حكم' ? 'منطوق الحكم باختصار' : 'تفاصيل (اختياري)'} />}
      {other && v.dec && <input value={v.note} onInput={(e) => set('note')(e.target.value)} placeholder="تفاصيل زيادة (اختياري)" />}
      {v.dec && <div>{!more ? <button class="btn sm" onClick={() => setMore(true)}><Icon name="notebook-pen" size={15} />{c?.work ? 'ملاحظة المتابعة والمطلوب' : 'ملخص الجلسة والمطلوب للجاية ومين حضر'}</button> : <div style={{ display: 'grid', gap: 6 }}>
        <textarea rows={2} value={v.summary} onInput={(e) => set('summary')(e.target.value)} placeholder={c?.work ? 'ملاحظة المتابعة: اللي اتقال ومين كلّمته' : 'ملخص اللي حصل في الجلسة: أقوال، طلبات، رد الخصم'} />
        {needsNext(v.dec) && <input value={v.need} onInput={(e) => set('need')(e.target.value)} placeholder={c?.work ? 'المطلوب في المتابعة الجاية' : 'المطلوب للجلسة الجاية: مذكرة، حافظة، إعلان…'} />}
        <label style={{ display: 'grid', gap: 2 }}><small class="mute">مين حضر</small><AttendPick value={v.att} onChange={set('att')} /></label>
      </div>}</div>}
      {v.dec && <div><button class="btn pri sm" disabled={busy} onClick={save}><Icon name="check" />{busy ? 'لحظة…' : canCases ? 'حفظ وترحيل' : 'ابعت للاعتماد'}</button></div>}
    </div>
  );
}

/** sessions: the ones this person may record (all for the office, his own for a lawyer). */
export function SessionsDone({ sessions, cases, showLawyer, canCases, work }) {
  const { settings } = useApp();
  const [limit, setLimit] = useState(30);
  const [sdir, setSdir] = useSortDir('toRecord', 'asc');
  const L = legalLists(settings, cases);
  const cIdx = Object.fromEntries(cases.map((c) => [c.id, c]));
  const list = byDir(toRecord(sessions, today()), sdir, 'asc');
  if (!list.length) return <Empty>{work ? 'كله اتسجل — مفيش متابعات مستنية تسجيل' : 'كله اتسجل — مفيش جلسات مستنية قرار'}</Empty>;
  const late = list.filter((s) => s.d < today()).length;
  return (<>
    <div class="mute" style={{ fontSize: 13 }}>{work ? <>{late ? `فيه ${toArDigits(late)} متابعة عدّت من غير ما يتسجل اللي تم فيها، وفوقهم الأقدم. ` : ''}اكتب اللي تم وميعاد المتابعة الجاية واحفظ.</> : <>{late ? `فيه ${toArDigits(late)} جلسة عدّت من غير قرار، وفوقهم الأقدم. ` : ''}اختار القرار وميعاد الجلسة الجاية واحفظ، والجلسة الجاية هتترحّل على جدول الجلسات لوحدها.</>}</div>
    <div class="row" style={{ justifyContent: 'flex-end' }}><SortToggle value={sdir} onChange={setSdir} /></div>
    {list.slice(0, limit).map((s) => <Line key={s.id} s={s} c={cIdx[s.caseId]} L={L} showLawyer={showLawyer} canCases={canCases} all={sessions} />)}
    {list.length > limit && <button class="btn" onClick={() => setLimit(limit + 30)}>اعرض أكتر ({toArDigits(list.length - limit)} لسه)</button>}
  </>);
}

export const toRecordCount = (sessions) => toRecord(sessions, today()).length;
