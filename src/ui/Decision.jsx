import { h } from 'preact';
import { useState } from 'preact/hooks';
import { Modal, Field, run, toast, Icon, DateInput, useApp } from './kit.jsx';
import { fmtDate, toArDigits } from './format.js';
import { suggestDeadline, deadlineFor, deadlineTypes, addDays, caseTitle } from '../core/cases.js';
import { legalLists, findCourt, TRANSFER, workTypeOf, FOLLOW, SPECIAL } from '../core/legal.js';
import { WORK_DONE } from '../core/cases.js';
import { TREASURY } from '../core/calc.js';

const NO_NEXT = ['حكم', 'شطب', 'وقف', 'انتهى العمل'];
export const needsNext = (dec) => !!dec && !NO_NEXT.includes(dec);
export const nextLabel = (dec, work) => (work ? 'ميعاد المتابعة الجاية' : dec === 'حجز للحكم' || dec === 'مد أجل الحكم' ? 'ميعاد النطق بالحكم' : 'الجلسة الجاية');

/** Check and save what happened at a session; returns true when saved. Shared by the single form and «ما تم بالجلسات». */
export async function saveDecision({ db, s, caseDoc, v, settings, by, canCases, h }) {
  const { note = '', next = '', outcome = '', circuit = '', summary = '', need = '', att = '' } = v;
  const dec = String(v.dec || '').trim();
  const work = !!caseDoc?.work;
  if (!dec) return toast(work ? 'اختار أو اكتب اللي تم' : 'اختار القرار'), false;
  if (needsNext(dec) && !next) return toast(`اكتب ${nextLabel(dec, caseDoc?.work)}`), false;
  if (next && next <= s.d) return toast(work ? 'المتابعة الجاية لازم تبقى بعد المتابعة دي' : 'الجلسة الجاية لازم تبقى بعد الجلسة دي'), false;
  if (dec === 'حكم' && !outcome) return toast('الحكم لصالحنا ولا ضدنا؟'), false;
  if (dec === TRANSFER && !circuit.trim()) return toast('اختار الدايرة الجديدة'), false;
  const dlType = v.dl !== undefined ? v.dl : (dec === 'حكم' || dec === 'شطب' ? suggestDeadline(caseDoc, dec) : '');
  const deadline = dlType ? deadlineFor(dlType, s.d, settings) : null;
  const payload = { decision: dec, note: note.trim(), next: needsNext(dec) ? next : '', deadline, judgment: dec === 'حكم' ? { outcome, d: s.d } : null, circuit: dec === TRANSFER ? circuit.trim() : '', summary: summary.trim(), att: att || '', ...(needsNext(dec) && need.trim() ? { need: need.trim() } : {}) };
  // a lawyer's decision is a proposal: it counts when the office approves it
  if (!canCases) return run(() => db.proposeEdit({ kind: 'decision', caseId: s.caseId, sessionId: s.id, h: h || s.h, by, title: s.title || '', decision: payload }), work ? 'اتبعت اللي تم للمكتب علشان يعتمده' : 'اتبعت القرار للمكتب علشان يعتمده');
  return run(async () => {
    await db.recordDecision(s, payload, by);
    if (dec === TRANSFER && canCases && caseDoc) await db.saveCase({ ...caseDoc, circuit: circuit.trim() });
  }, work ? 'اتسجلت المتابعة' : 'اتسجل القرار');
}

/** Who attended: any lawyer of the office (a colleague may cover for him). */
export function AttendPick({ value, onChange }) {
  const { lists } = useApp();
  const list = lists.holders.filter((x) => x.id !== TREASURY && (!x.off || x.id === value));
  return <select value={value} onChange={(e) => onChange(e.target.value)}>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>;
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
  const { me } = useApp();
  const L = legalLists(settings);
  const [dec, setDec] = useState(s.decision || s.preset || '');
  const [note, setNote] = useState(s.note || '');
  const [next, setNext] = useState(s.next || '');
  const [outcome, setOutcome] = useState(s.judgment?.outcome || '');
  const [circuit, setCircuit] = useState('');
  const [summary, setSummary] = useState(s.summary || ''), [need, setNeed] = useState(''), [att, setAtt] = useState(s.att || s.h || me?.h || '');
  const [dl, setDl] = useState(() => s.deadline?.type || '');
  const choices = caseDoc?.work ? [...(workTypeOf(L, caseDoc.workType).steps || []), FOLLOW, WORK_DONE] : L.allDecisions;
  const [other, setOther] = useState(() => !!s.decision && !choices.includes(s.decision));
  const isJudg = dec === 'حكم', ends = isJudg || dec === 'شطب';
  const pick = (x) => { setDec(x); setDl(x === 'حكم' || x === 'شطب' ? suggestDeadline(caseDoc, x) : ''); if (!needsNext(x)) setNext(''); };
  const dlInfo = dl ? deadlineFor(dl, s.d, settings) : null;
  const save = async () => { if (await saveDecision({ db, s, caseDoc, v: { dec, note, next, outcome, circuit, dl, summary, need, att }, settings, by, canCases, h: me?.h })) onClose(); };
  return (
    <Modal title={caseDoc?.work ? `متابعة ${fmtDate(s.d)}` : `قرار جلسة ${fmtDate(s.d)}`} onClose={onClose}>
      <div class="form">
        <div class="mute">{caseDoc?.work ? <><span class="tag">عمل إداري</span> {caseTitle(caseDoc)} · {caseDoc.court || s.court}</> : <>{s.title} · {s.court}{s.circuit ? ` — دائرة ${s.circuit}` : ''}</>}</div>
        <Field label={caseDoc?.work ? 'اللي تم' : 'القرار'} hint={caseDoc?.work ? '' : 'القرارات الخضرا البرنامج بيتصرف على أساسها (ميعاد الطعن، التجديد، النقل لدايرة تانية). أي قرار تاني اكتبه بإيدك من «قرار تاني».'}>
          <div class="row" style={{ gap: 6 }}>
            {choices.map((x) => <button type="button" key={x} class={'btn sm fixed' + (dec === x && !other ? ' pri' : SPECIAL.includes(x) ? ' ok' : '')} onClick={() => { setOther(false); pick(x); }}>{x}</button>)}
            <button type="button" class={'btn sm fixed' + (other ? ' pri' : '')} onClick={() => { setOther(true); setDec(choices.includes(dec) ? '' : dec); setDl(''); }}>✎ {caseDoc?.work ? 'حاجة تانية' : 'قرار تاني'}</button>
          </div>
          {other && <textarea value={dec} onInput={(e) => setDec(e.target.value)} placeholder={caseDoc?.work ? 'اكتب اللي تم' : 'اكتب القرار زي ما اتقال في الجلسة، بكل تفاصيله'} rows={2} style={{ marginTop: 6 }} autofocus />}
        </Field>
        {dec === TRANSFER && <Field label="الدايرة الجديدة"><CircuitPick s={s} settings={settings} value={circuit} onChange={setCircuit} /></Field>}
        {needsNext(dec) && <Field label={nextLabel(dec, caseDoc?.work)}><div class="row" style={{ gap: 6 }}><DateInput value={next} min={addDays(s.d, 1)} onInput={(e) => setNext(e.target.value)} style={{ maxWidth: 200 }} />{[7, 14, 21, 30].map((n) => <button type="button" key={n} class="btn sm fixed" onClick={() => setNext(addDays(s.d, n))}>بعد {toArDigits(n)} يوم</button>)}</div></Field>}
        {isJudg && <Field label="الحكم"><div class="seg">{['لصالحنا', 'ضدنا', 'جزئي'].map((x) => <button type="button" key={x} aria-pressed={outcome === x} onClick={() => setOutcome(x)}>{x}</button>)}</div></Field>}
        <Field label={isJudg ? 'منطوق الحكم' : other ? 'تفاصيل زيادة (اختياري)' : caseDoc?.work ? 'تفاصيل اللي تم (اختياري)' : 'تفاصيل القرار (اختياري)'}><textarea value={note} onInput={(e) => setNote(e.target.value)} /></Field>
        <Field label={caseDoc?.work ? 'ملاحظة المتابعة (اختياري)' : 'ملخص اللي حصل في الجلسة (اختياري)'} hint={caseDoc?.work ? 'اللي اتقال في الجهة، ومين كلّمته، وأي حاجة تفتكرها بعدين.' : 'أقوال، طلبات، رد الخصم، تفاصيل أكتر من القرار.'}><textarea value={summary} onInput={(e) => setSummary(e.target.value)} rows={3} /></Field>
        {needsNext(dec) && <Field label={caseDoc?.work ? 'المطلوب في المتابعة الجاية (اختياري)' : 'المطلوب للجلسة الجاية (اختياري)'} hint="بيظهر على الجلسة الجاية في أجندتك وفي جدول يوم الجلسة."><input value={need} onInput={(e) => setNeed(e.target.value)} placeholder={caseDoc?.work ? 'مثلًا: صورة البطاقة الضريبية' : 'مثلًا: مذكرة بالرد + حافظة مستندات'} /></Field>}
        <Field label={caseDoc?.work ? 'مين راح المتابعة' : 'مين حضر الجلسة'}><AttendPick value={att} onChange={setAtt} /></Field>
        {ends && <Field label="ميعاد الطعن / التجديد" hint="البرنامج بيحسبه من تاريخ الجلسة. لو الميعاد بيبدأ من الإعلان، عدّل التاريخ بعدين من القضية.">
          <select value={dl} onChange={(e) => setDl(e.target.value)}><option value="">مفيش ميعاد</option>{deadlineTypes(settings).map((t) => <option value={t.id}>{t.name} — {toArDigits(t.days)} يوم</option>)}</select>
          {dlInfo && <div class="alert amber" style={{ marginTop: 6 }}><Icon name="alarm-clock" />آخر يوم: <b>{fmtDate(dlInfo.due)}</b></div>}
        </Field>}
      </div>
      {!canCases && <div class="mute" style={{ fontSize: 13 }}>{caseDoc?.work ? 'اللي تم بيتبعت للمكتب، ويتسجل في الملف بعد ما يعتمده.' : 'القرار بيتبعت للمكتب، ويتسجل في الأجندة بعد ما يعتمده.'}</div>}
      <div class="acts"><button class="btn pri" onClick={save}>{caseDoc?.work ? (canCases ? 'حفظ المتابعة' : 'ابعت المتابعة للاعتماد') : canCases ? 'حفظ القرار' : 'ابعت القرار للاعتماد'}</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

/** «سجّل قرار جلسة» in one step: the date of the session (today by default), then the decision form for it.
 *  For a case with no session written for that day (a judgment pronounced on a reserved case, a session nobody added). */
export function NewDecision({ c, db, by, settings, canCases, label, cls = 'btn sm pri', initial, noDate }) {
  const [step, setStep] = useState(0), [d, setD] = useState(''), [s, setS] = useState(null);
  const t = new Date(); const pad = (n) => String(n).padStart(2, '0');
  const todayStr = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  // noDate: a case reserved for judgment — the judgment is just written down, no date is asked
  // (it goes on the day set for the judgment when that was written, otherwise today)
  const open = () => { const x = initial && initial <= todayStr ? initial : todayStr; if (noDate) go(x); else { setD(x); setStep(1); } };
  const go = async (dd = d) => {
    if (!dd) return;
    const d = dd;
    // a session the decision is written on: same court/circuit/lawyer as the case
    const id = newSessionId();
    const ses = { id, caseId: c.id, d, h: (c.lawyers || [])[0] || '', court: c.court || '', circuit: c.circuit || '', cc: c.cc || '', title: c.no ? `${c.no}${c.year ? ' لسنة ' + c.year : ''}` : (c.subject || ''), status: 'upcoming', ts: Date.now(), by };
    await db.saveSession(ses);
    setS(noDate ? { ...ses, preset: 'حكم' } : ses); setStep(2);
  };
  // closed without saving a decision: the session made for it goes away (no empty session left «missing a decision»)
  const close = async () => {
    const id = s?.id; setStep(0); setS(null);
    try { const now = (await db.getCaseSessions(c.id)).find((x) => x.id === id); if (now && now.status !== 'done') await db.deleteSession(id); } catch { /* keep it: the office can delete it */ }
  };
  return <>
    <button class={cls} onClick={open}><Icon name={c.work ? 'notebook-pen' : 'gavel'} size={15} />{label || (c.work ? 'سجّل متابعة' : 'سجّل قرار جلسة')}</button>
    {step === 1 && <Modal title={label || (c.work ? 'سجّل متابعة' : 'سجّل قرار جلسة')} onClose={() => setStep(0)}>
      <div class="form">
        <Field label={c.work ? 'تاريخ المتابعة' : 'تاريخ الجلسة'} hint={c.work ? 'اليوم اللي اتعملت فيه المتابعة. بعد كده هتكتب اللي تم.' : 'اليوم اللي اتنظرت فيه الجلسة (أو اتنطق فيه الحكم). بعد كده هتختار القرار.'}><DateInput value={d} max={todayStr} onInput={(e) => setD(e.target.value)} style={{ maxWidth: 220 }} /></Field>
        <div class="acts"><button class="btn pri" onClick={() => go()} disabled={!d}>{c.work ? 'التالي: اللي تم' : 'التالي: القرار'}</button><button class="btn" onClick={() => setStep(0)}>إلغاء</button></div>
      </div>
    </Modal>}
    {step === 2 && s && <DecisionModal s={s} caseDoc={c} db={db} by={by} settings={settings} canCases={canCases} onClose={close} />}
  </>;
}
const newSessionId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** The day a reserved case was set for judgment (the «next» date written with «حجز للحكم»), if any. */
export const judgmentDay = (ss) => [...ss].filter((s) => s.status === 'done' && s.next).sort((a, b) => (a.d < b.d ? 1 : -1))[0]?.next || '';
