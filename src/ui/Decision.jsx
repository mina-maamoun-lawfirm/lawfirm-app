import { h } from 'preact';
import { useState } from 'preact/hooks';
import { Modal, Field, run, toast, Icon } from './kit.jsx';
import { fmtDate, today, toArDigits } from './format.js';
import { DECISIONS, suggestDeadline, deadlineFor, deadlineTypes, addDays } from '../core/cases.js';

/** Record what happened at a session: decision, next session date, and for a judgment its result and appeal deadline. */
export function DecisionModal({ s, caseDoc, db, by, settings, onClose }) {
  const [dec, setDec] = useState(s.decision || '');
  const [note, setNote] = useState(s.note || '');
  const [next, setNext] = useState(s.next || '');
  const [outcome, setOutcome] = useState(s.judgment?.outcome || '');
  const [dl, setDl] = useState(() => s.deadline?.type || '');
  const isJudg = dec === 'حكم', ends = isJudg || dec === 'شطب';
  const needNext = !ends && dec !== 'وقف';
  const pick = (x) => { setDec(x); setDl(x === 'حكم' || x === 'شطب' ? suggestDeadline(caseDoc, x) : ''); if (x === 'حكم' || x === 'شطب') setNext(''); };
  const dlInfo = dl ? deadlineFor(dl, s.d, settings) : null;
  const save = async () => {
    if (!dec) return toast('اختار القرار');
    if (needNext && !next) return toast('اكتب ميعاد الجلسة الجاية');
    if (next && next <= s.d) return toast('الجلسة الجاية لازم تبقى بعد الجلسة دي');
    if (isJudg && !outcome) return toast('الحكم لصالحنا ولا ضدنا؟');
    const ok = await run(() => db.recordDecision(s, { decision: dec, note: note.trim(), next: needNext ? next : '', deadline: dlInfo, judgment: isJudg ? { outcome, d: s.d } : null }, by), 'اتسجل القرار');
    if (ok) onClose();
  };
  return (
    <Modal title={`قرار جلسة ${fmtDate(s.d)}`} onClose={onClose}>
      <div class="form">
        <div class="mute">{s.title} · {s.court}{s.circuit ? ` — دائرة ${s.circuit}` : ''}</div>
        <Field label="القرار"><div class="row" style={{ gap: 6 }}>{DECISIONS.map((x) => <button type="button" key={x} class={'btn sm fixed' + (dec === x ? ' pri' : '')} onClick={() => pick(x)}>{x}</button>)}</div></Field>
        <Field label="تفاصيل القرار" hint={isJudg ? 'اكتب منطوق الحكم باختصار' : 'مثلًا: للاطلاع والرد على المذكرة'}><textarea value={note} onInput={(e) => setNote(e.target.value)} /></Field>
        {needNext && <Field label="الجلسة الجاية"><div class="row" style={{ gap: 6 }}><input type="date" value={next} min={addDays(s.d, 1)} onInput={(e) => setNext(e.target.value)} style={{ maxWidth: 200 }} />{[7, 14, 21, 30].map((n) => <button type="button" key={n} class="btn sm fixed" onClick={() => setNext(addDays(s.d, n))}>بعد {toArDigits(n)} يوم</button>)}</div></Field>}
        {isJudg && <Field label="الحكم"><div class="seg">{['لصالحنا', 'ضدنا', 'جزئي'].map((x) => <button type="button" key={x} aria-pressed={outcome === x} onClick={() => setOutcome(x)}>{x}</button>)}</div></Field>}
        {ends && <Field label="ميعاد الطعن / التجديد" hint="البرنامج بيحسبه من تاريخ الجلسة. لو الميعاد بيبدأ من الإعلان، عدّل التاريخ بعدين من القضية.">
          <select value={dl} onChange={(e) => setDl(e.target.value)}><option value="">مفيش ميعاد</option>{deadlineTypes(settings).map((t) => <option value={t.id}>{t.name} — {toArDigits(t.days)} يوم</option>)}</select>
          {dlInfo && <div class="alert amber" style={{ marginTop: 6 }}><Icon name="alarm-clock" />آخر يوم: <b>{fmtDate(dlInfo.due)}</b></div>}
        </Field>}
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>حفظ القرار</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}
