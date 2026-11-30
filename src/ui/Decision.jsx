import { h } from 'preact';
import { useState } from 'preact/hooks';
import { Modal, Field, run, toast, Icon } from './kit.jsx';
import { fmtDate, toArDigits } from './format.js';
import { suggestDeadline, deadlineFor, deadlineTypes, addDays } from '../core/cases.js';
import { legalLists, findCourt, TRANSFER, workTypeOf, FOLLOW } from '../core/legal.js';
import { WORK_DONE } from '../core/cases.js';

const NO_NEXT = ['حكم', 'شطب', 'وقف', 'انتهى العمل'];
export const needsNext = (dec) => !!dec && !NO_NEXT.includes(dec);
export const nextLabel = (dec, work) => (work ? 'ميعاد المتابعة الجاية' : dec === 'حجز للحكم' || dec === 'مد أجل الحكم' ? 'ميعاد النطق بالحكم' : 'الجلسة الجاية');

/** Check and save what happened at a session; returns true when saved. Shared by the single form and «ما تم بالجلسات». */
export async function saveDecision({ db, s, caseDoc, v, settings, by, canCases }) {
  const { dec, note = '', next = '', outcome = '', circuit = '' } = v;
  if (!dec) return toast('اختار القرار'), false;
  if (needsNext(dec) && !next) return toast(`اكتب ${nextLabel(dec, caseDoc?.work)}`), false;
  if (next && next <= s.d) return toast('الجلسة الجاية لازم تبقى بعد الجلسة دي'), false;
  if (dec === 'حكم' && !outcome) return toast('الحكم لصالحنا ولا ضدنا؟'), false;
  if (dec === TRANSFER && !circuit.trim()) return toast('اختار الدايرة الجديدة'), false;
  const dlType = v.dl !== undefined ? v.dl : (dec === 'حكم' || dec === 'شطب' ? suggestDeadline(caseDoc, dec) : '');
  const deadline = dlType ? deadlineFor(dlType, s.d, settings) : null;
  return run(async () => {
    await db.recordDecision(s, { decision: dec, note: note.trim(), next: needsNext(dec) ? next : '', deadline, judgment: dec === 'حكم' ? { outcome, d: s.d } : null, circuit: dec === TRANSFER ? circuit.trim() : '' }, by);
    if (dec === TRANSFER && canCases && caseDoc) await db.saveCase({ ...caseDoc, circuit: circuit.trim() });
  }, 'اتسجل القرار');
}

/** Circuits of the case's court (for «إحالة لدائرة أخرى»); free text if the court has none listed. */
export function CircuitPick({ s, settings, value, onChange }) {
  const ct = findCourt(legalLists(settings).courts, s.court);
  const list = (ct?.circuits || []).filter((d) => d.name !== s.circuit);
  return list.length
    ? <select value={value} onChange={(e) => onChange(e.target.value)}><option value="">الدايرة الجديدة…</option>{list.map((d) => <option value={d.name}>{d.name}{d.desc ? ` (${d.desc})` : ''}</option>)}</select>
    : <input value={value} onInput={(e) => onChange(e.target.value)} placeholder="رقم الدايرة الجديدة" />;
}

/** Record what happened at one session: decision, next date, and for a judgment its result and appeal deadline. */
export function DecisionModal({ s, caseDoc, db, by, settings, onClose, canCases }) {
  const L = legalLists(settings);
  const [dec, setDec] = useState(s.decision || '');
  const [note, setNote] = useState(s.note || '');
  const [next, setNext] = useState(s.next || '');
  const [outcome, setOutcome] = useState(s.judgment?.outcome || '');
  const [circuit, setCircuit] = useState('');
  const [dl, setDl] = useState(() => s.deadline?.type || '');
  const isJudg = dec === 'حكم', ends = isJudg || dec === 'شطب';
  const pick = (x) => { setDec(x); setDl(x === 'حكم' || x === 'شطب' ? suggestDeadline(caseDoc, x) : ''); if (!needsNext(x)) setNext(''); };
  const dlInfo = dl ? deadlineFor(dl, s.d, settings) : null;
  const save = async () => { if (await saveDecision({ db, s, caseDoc, v: { dec, note, next, outcome, circuit, dl }, settings, by, canCases })) onClose(); };
  return (
    <Modal title={`قرار جلسة ${fmtDate(s.d)}`} onClose={onClose}>
      <div class="form">
        <div class="mute">{s.title} · {s.court}{s.circuit ? ` — دائرة ${s.circuit}` : ''}</div>
        <Field label={caseDoc?.work ? 'اللي تم' : 'القرار'}><div class="row" style={{ gap: 6 }}>{(caseDoc?.work ? [...(workTypeOf(L, caseDoc.workType).steps || []), FOLLOW, WORK_DONE] : L.allDecisions).map((x) => <button type="button" key={x} class={'btn sm fixed' + (dec === x ? ' pri' : '')} onClick={() => pick(x)}>{x}</button>)}</div></Field>
        {dec === TRANSFER && <Field label="الدايرة الجديدة"><CircuitPick s={s} settings={settings} value={circuit} onChange={setCircuit} /></Field>}
        {needsNext(dec) && <Field label={nextLabel(dec, caseDoc?.work)}><div class="row" style={{ gap: 6 }}><input type="date" value={next} min={addDays(s.d, 1)} onInput={(e) => setNext(e.target.value)} style={{ maxWidth: 200 }} />{[7, 14, 21, 30].map((n) => <button type="button" key={n} class="btn sm fixed" onClick={() => setNext(addDays(s.d, n))}>بعد {toArDigits(n)} يوم</button>)}</div></Field>}
        {isJudg && <Field label="الحكم"><div class="seg">{['لصالحنا', 'ضدنا', 'جزئي'].map((x) => <button type="button" key={x} aria-pressed={outcome === x} onClick={() => setOutcome(x)}>{x}</button>)}</div></Field>}
        <Field label={isJudg ? 'منطوق الحكم' : 'تفاصيل القرار (اختياري)'}><textarea value={note} onInput={(e) => setNote(e.target.value)} /></Field>
        {ends && <Field label="ميعاد الطعن / التجديد" hint="البرنامج بيحسبه من تاريخ الجلسة. لو الميعاد بيبدأ من الإعلان، عدّل التاريخ بعدين من القضية.">
          <select value={dl} onChange={(e) => setDl(e.target.value)}><option value="">مفيش ميعاد</option>{deadlineTypes(settings).map((t) => <option value={t.id}>{t.name} — {toArDigits(t.days)} يوم</option>)}</select>
          {dlInfo && <div class="alert amber" style={{ marginTop: 6 }}><Icon name="alarm-clock" />آخر يوم: <b>{fmtDate(dlInfo.due)}</b></div>}
        </Field>}
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>حفظ القرار</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}
