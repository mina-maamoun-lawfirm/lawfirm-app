// The case file on the lawyer's side: everything about the case, and a way to add to it or change it.
// Nothing here is saved on the case itself: every change, new session and decision goes to the office as a proposal.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Modal, Field, run, toast, DateInput, SureButton } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { caseTitle, CASE_STATUS, caseStatus } from '../../core/cases.js';
import { inoLabel } from '../../core/works.js';
import { legalLists, currentCircuit, canonCourt, workProgress } from '../../core/legal.js';
import { CaseForm, WorkForm } from '../CaseForm.jsx';
import { DecisionModal } from '../Decision.jsx';
import { ArchiveModal, fileFromCase } from '../ArchiveParts.jsx';
import { boxStats } from '../../core/archive.js';
import { TREASURY } from '../../core/calc.js';
import { diffCase, KINDS, sessionProblem } from '../../core/edits.js';
import { editLines } from '../editText.js';

const ST_TAG = { open: '', reserved: 'amber', judged: 'green', struck: 'red', stopped: 'red', closed: '' };

export function CaseFile({ id, cases, sessions, edits = [], extraEnts = [], archive = [], boxes = [], poas = [], onClose }) {
  const { db, user, me, lists, settings, idx, can } = useApp();
  const c = cases.find((x) => x.id === id);
  const [mode, setMode] = useState('view'); // view | edit | session
  const [f, setF] = useState(null), [note, setNote] = useState('');
  const [add, setAdd] = useState(''), [addNote, setAddNote] = useState('');
  const [dec, setDec] = useState(null), [arch, setArch] = useState(null);
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  if (!c) return null;
  const ss = sessions.filter((s) => s.caseId === c.id).sort((a, b) => (a.d < b.d ? 1 : -1));
  const status = caseStatus(c, ss);
  const mine = edits.filter((e) => e.caseId === c.id).sort((a, b) => b.ts - a.ts);
  const waiting = mine.filter((e) => e.status === 'pending'), rejected = mine.filter((e) => e.status === 'rejected');
  const follows = (c.lawyers || []).includes(me.h);
  const lawyers = lists.holders.filter((x) => x.id !== TREASURY && (!x.off || (f?.lawyers || []).includes(x.id)));
  const clients = [...lists.entities.filter((e) => e.type !== 'office' && (!e.off || e.id === f?.cc)), ...extraEnts];
  const base = { idx, sessions };
  const startEdit = () => { setF({ oppRole: '', ...c }); setNote(''); setMode('edit'); };
  const propose = (v, msg) => run(() => db.proposeEdit({ caseId: c.id, h: me.h, by: user.uid, title: caseTitle(c), ...v }), msg);

  const sendEdit = async () => {
    const next = { ...f, no: String(f.no || '').trim(), court: f.work ? String(f.court || '').trim() : canonCourt(L.courts, f.court), circuit: String(f.circuit || '').trim(), opponent: String(f.opponent || '').trim() };
    if (!next.work && !next.no) return toast('اكتب رقم الدعوى');
    if (!next.cc) return toast('اختار الموكل');
    if (!next.court) return toast(next.work ? 'اكتب الجهة' : 'اكتب المحكمة');
    const changes = diffCase(c, next);
    if (!Object.keys(changes).length) return toast('مفيش تغيير تبعته');
    if (await propose({ kind: 'case', changes, ...(note.trim() ? { note: note.trim() } : {}) }, 'اتبعت للمكتب علشان يعتمده')) setMode('view');
  };
  const sendSession = async () => {
    const pr = sessionProblem(add, today()); if (pr) return toast(pr);
    if (ss.some((s) => s.d === add && s.status !== 'done') || waiting.some((e) => e.kind === 'session' && e.session?.d === add)) return toast('فيه جلسة في اليوم ده بالفعل');
    if (await propose({ kind: 'session', session: { d: add, ...(addNote.trim() ? { note: addNote.trim() } : {}) } }, 'اتبعت الجلسة للمكتب علشان يعتمدها')) { setAdd(''); setAddNote(''); setMode('view'); }
  };
  const Prop = ({ e }) => <div class={'alert ' + (e.status === 'rejected' ? 'red' : 'amber')} style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
    <Icon name={e.status === 'rejected' ? 'circle-x' : 'hourglass'} />
    <span style={{ flex: 1, minWidth: 200 }}><b>{e.status === 'rejected' ? `المكتب رفض ${KINDS[e.kind]}` : `${KINDS[e.kind]} — مستني اعتماد المكتب`}</b>{e.status === 'rejected' && e.why ? <> : {e.why}</> : null}
      {editLines(e, base).map((x) => <div key={x.k} style={{ fontSize: 13 }}><span class="mute">{x.label}: </span>{x.to}</div>)}{e.note ? <div class="mute" style={{ fontSize: 13 }}>ملاحظتك: {e.note}</div> : null}</span>
    <button class="btn sm" onClick={() => run(() => db.withdrawEdit(e.id), e.status === 'rejected' ? 'اتشال' : 'اتسحب')}>{e.status === 'rejected' ? 'شيله' : 'اسحبه'}</button>
  </div>;

  return (
    <Modal title={caseTitle(c)} onClose={onClose} wide>
      {mode === 'view' && <div class="form">
        <div class="row" style={{ gap: 6 }}>{c.pending ? <span class="tag amber">مستنية اعتماد المكتب</span> : <span class={'tag ' + ST_TAG[status]}>{CASE_STATUS[status]}</span>}{c.degree && <span class="tag">{c.degree}</span>}{!follows && <span class="tag">مش متعيّنة عليك</span>}</div>
        {[...waiting, ...rejected].map((e) => <Prop key={e.id} e={e} />)}
        {c.work && inoLabel(c) && <div style={{ fontSize: 15 }}><span class="mute">رقم الملف الداخلي: </span><b class="num">{toArDigits(inoLabel(c))}</b></div>}
        {c.work ? <div class="f2" style={{ fontSize: 15 }}>
          <div><span class="mute">الموكل: </span><b>{idx.ent[c.cc]?.name}</b></div><div><span class="mute">الجهة: </span>{c.court}</div>
          <div><span class="mute">النوع: </span>{c.workType}</div><div><span class="mute">رقم الطلب: </span>{c.no || '—'}{c.year ? ' / ' + c.year : ''}</div>
          <div><span class="mute">المحامين: </span>{(c.lawyers || []).map((x) => idx.hol[x]?.name).join('، ') || '—'}</div><div><span class="mute">التوكيل: </span>{c.poa || '—'} · <span class="mute">مكان الملف: </span>{c.box || '—'}</div>
        </div> : <div class="f2" style={{ fontSize: 15 }}>
          <div><span class="mute">الموكل: </span><b>{idx.ent[c.cc]?.name}</b>{c.clientRole ? ` (${c.clientRole})` : ''}</div><div><span class="mute">الخصم: </span><b>{c.opponent || '—'}</b>{c.oppRole ? ` (${c.oppRole})` : ''}</div>
          <div><span class="mute">المحكمة: </span>{c.court}{currentCircuit(c, ss) ? ` — دائرة ${currentCircuit(c, ss)}` : ''}</div><div><span class="mute">الموضوع: </span>{c.subject || '—'}</div>
          <div><span class="mute">المحامين: </span>{(c.lawyers || []).map((x) => idx.hol[x]?.name).join('، ') || '—'}</div><div><span class="mute">التوكيل: </span>{c.poa || '—'} · <span class="mute">مكان الملف: </span>{c.box || '—'}</div>
        </div>}
        {c.notes && <div class="card" style={{ background: 'var(--bg)' }}>{c.notes}</div>}
        {archive.filter((x) => x.caseId === c.id).map((x) => <div key={x.id} class="alert green"><Icon name="archive" />{x.pending ? 'فيه طلب حفظ للملف مستني الاعتماد' : `الملف محفوظ في ${x.box} — رقم ${toArDigits(x.no)} (${x.status})`}</div>)}
        {c.work && !c.pending && (() => {
          const p = workProgress(c, ss, L); if (!p.steps.length) return null;
          const stepWait = waiting.some((e) => e.kind === 'case' && 'stepsDone' in (e.changes || {}));
          const tick = (x) => {
            if (stepWait) return toast('فيه اقتراح خطوات مستني اعتماد المكتب');
            const mine = c.stepsDone || [], isMine = mine.includes(x);
            if (p.done.includes(x) && !isMine) return toast('الخطوة دي اتعلّمت من نتيجة متابعة');
            propose({ kind: 'case', changes: { stepsDone: isMine ? mine.filter((y) => y !== x) : [...mine, x] } }, isMine ? 'اتبعت للمكتب: الخطوة لسه ماخلصتش' : 'اتبعت للمكتب: الخطوة خلصت');
          };
          return <section class="card"><h3><Icon name="list-checks" />الخطوات ({toArDigits(p.done.length)} / {toArDigits(p.steps.length)})</h3>
            <div class="row" style={{ gap: 6 }}>{p.steps.map((x) => { const d = p.done.includes(x); return <button key={x} class={'btn sm fixed' + (d ? ' ok' : '')} aria-pressed={d} disabled={stepWait} onClick={() => tick(x)}>{d ? '✓ ' : ''}{x}</button>; })}</div>
            <div class="mute" style={{ fontSize: 13 }}>{stepWait ? 'فيه تعديل في الخطوات مستني اعتماد المكتب.' : 'دوس على الخطوة اللي خلصت، وهتتبعت للمكتب علشان يعتمدها.'}</div>
          </section>;
        })()}
        <section class="card"><h3><Icon name="history" />{c.work ? 'المتابعات' : 'الجلسات'}</h3>
          {!ss.length && <div class="mute">مفيش جلسات</div>}
          {ss.map((s) => <div key={s.id} class="act" style={{ flexWrap: 'wrap' }}>
            <span style={{ minWidth: 0, flex: '1 1 200px' }}><b class="num">{fmtDate(s.d)}</b>{' ← '}{s.status === 'done' ? <>{s.decision}{s.judgment ? <span class={'tag ' + (s.judgment.outcome === 'لصالحنا' ? 'green' : s.judgment.outcome === 'ضدنا' ? 'red' : 'amber')} style={{ marginInlineStart: 6 }}>{s.judgment.outcome}</span> : ''}{s.note ? <small class="mute"> — {s.note}</small> : ''}{s.next ? <>{' ← '}<span class="num">{fmtDate(s.next)}</span></> : ''}</> : <span class="mute">{s.d < today() ? 'عدّت من غير قرار' : 'جاية'}{idx.hol[s.h] ? ` · ${idx.hol[s.h].name.split(' ')[0]}` : ''}</span>}</span>
            <span class="row fixed" style={{ gap: 6 }}>{s.pd ? <span class="tag amber">القرار مستني اعتماد المكتب</span> : s.d <= today() && <button class={'btn sm' + (s.status === 'done' ? '' : ' pri')} onClick={() => setDec(s)}>{s.status === 'done' ? 'اقترح تعديل القرار' : 'سجّل القرار'}</button>}</span>
          </div>)}
        </section>
        <div class="acts" style={{ justifyContent: 'flex-start' }}>
          <button class="btn pri" onClick={startEdit}><Icon name="pencil" />{c.work ? 'اقترح تعديل بيانات العمل' : 'اقترح تعديل بيانات القضية'}</button>
          <button class="btn" onClick={() => { setAdd(''); setAddNote(''); setMode('session'); }}><Icon name="calendar-plus" />{c.work ? 'اقترح متابعة' : 'اقترح جلسة'}</button>
          {!c.pending && !waiting.some((e) => e.kind === 'case' && 'closed' in (e.changes || {})) && <SureButton cls="btn" onClick={() => propose({ kind: 'case', changes: { closed: !c.closed } }, c.closed ? 'اتبعت طلب فتح الملف تاني' : 'اتبعت طلب قفل الملف')}>{c.closed ? (c.work ? 'اقترح فتح العمل تاني' : 'اقترح فتح القضية تاني') : (c.work ? 'اقترح قفل العمل (خلص)' : 'اقترح قفل القضية (انتهت)')}</SureButton>}
          {follows && !c.pending && !archive.some((x) => x.caseId === c.id) && (status === 'closed' || status === 'judged') && <button class="btn" onClick={() => setArch(fileFromCase(c, sessions))}><Icon name="archive" />اطلب حفظ الملف</button>}
        </div>
        <div class="mute" style={{ fontSize: 13 }}>أي تعديل أو جلسة أو قرار بتبعته بيروح للمكتب، ومابيتغيّرش في الملف إلا بعد ما يعتمده.</div>
      </div>}
      {mode === 'edit' && f && <>
        {f.work ? <WorkForm f={f} setF={setF} L={L} poas={poas} clients={clients} lawyers={lawyers} clientHint="لو الموكل مش في القايمة، ضيفه الأول من «مصروف جديد» ← «+ موكل جديد»." />
          : <CaseForm f={f} setF={setF} L={L} poas={poas} clients={clients} lawyers={lawyers} canAddCircuit clientHint="لو الموكل مش في القايمة، ضيفه الأول من «مصروف جديد» ← «+ موكل جديد»." />}
        <Field label="ملاحظة للمكتب (اختياري)" hint="ليه التعديل ده؟ بتظهر للمكتب جنب التعديل."><textarea value={note} onInput={(e) => setNote(e.target.value)} rows={2} /></Field>
        <div class="acts"><button class="btn pri" onClick={sendEdit}>ابعت للاعتماد</button><button class="btn" onClick={() => setMode('view')}>إلغاء</button></div>
      </>}
      {mode === 'session' && <div class="form">
        <Field label={c.work ? 'ميعاد المتابعة' : 'ميعاد الجلسة'}><DateInput value={add} min={today()} onInput={(e) => setAdd(e.target.value)} style={{ maxWidth: 220 }} /></Field>
        <Field label="ملاحظة (اختياري)"><input value={addNote} onInput={(e) => setAddNote(e.target.value)} /></Field>
        <div class="acts"><button class="btn pri" onClick={sendSession}>ابعت للاعتماد</button><button class="btn" onClick={() => setMode('view')}>إلغاء</button></div>
      </div>}
      {dec && <DecisionModal s={dec} caseDoc={c} db={db} by={user.uid} settings={settings} canCases={can('cases')} onClose={() => setDec(null)} />}
      {arch && <ArchiveModal f0={arch} files={archive} boxes={boxStats(boxes, archive)} entities={lists.entities} settings={settings} db={db} by={user.uid} reqH={me.h} idx={idx} mode="request" onClose={() => setArch(null)} />}
    </Modal>
  );
}
