// The case file on the lawyer's side: everything about the case, and a way to add to it or change it.
// Nothing here is saved on the case itself: every change, new session and decision goes to the office as a proposal.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, Icon, Modal, Field, run, toast, DateInput, SureButton, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { caseTitle, CASE_STATUS, caseStatus, sessionsOf, addDays } from '../../core/cases.js';
import { inoLabel } from '../../core/works.js';
import { legalLists, currentCircuit, canonCourt } from '../../core/legal.js';
import { CaseForm, WorkForm } from '../CaseForm.jsx';
import { DecisionModal } from '../Decision.jsx';
import { ArchiveModal, fileFromCase } from '../ArchiveParts.jsx';
import { boxStats } from '../../core/archive.js';
import { TREASURY } from '../../core/calc.js';
import { diffCase, KINDS, sessionProblem } from '../../core/edits.js';
import { editLines } from '../editText.js';
import { SessionInfo } from '../SessionInfo.jsx';
import { caseTimeline, stepRows } from '../../core/lawyerSessions.js';

const ST_TAG = { open: '', reserved: 'amber', judged: 'green', struck: 'red', stopped: 'red', closed: '' };

export function CaseFile({ id, cases, sessions, edits = [], extraEnts = [], archive = [], boxes = [], poas = [], onClose, onExpense, onTask }) {
  const { db, user, me, lists, settings, idx, can } = useApp();
  const c = cases.find((x) => x.id === id);
  const [mode, setMode] = useState('view'); // view | edit | session | note | resched
  const [text, setText] = useState(''), [rs, setRs] = useState(null), [to, setTo] = useState(''), [why, setWhy] = useState('');
  const [f, setF] = useState(null), [note, setNote] = useState('');
  const [add, setAdd] = useState(''), [addNote, setAddNote] = useState('');
  const [dec, setDec] = useState(null), [arch, setArch] = useState(null);
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const [sdir, setSdir] = useSortDir('caseSessions');
  if (!c) return null;
  const ss = [...sessionsOf(sessions, c.id)].sort((a, b) => (a.d < b.d ? 1 : -1));
  const tl = caseTimeline(c, sessions);
  const status = caseStatus(c, ss);
  const lastS = ss.find((s) => s.status === 'done');
  const upc = ss.filter((s) => s.status !== 'done').sort((a, b) => (a.d < b.d ? -1 : 1));
  const nextS = upc.find((s) => s.d >= today()) || upc[0];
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
  // the office opened recording the old work (settings.pastSessions): a session that passed goes straight into the file
  const [past, setPast] = useState(null);
  const savePast = async () => {
    if (!past.d || past.d >= today()) return toast('اختار تاريخ فات');
    if (!past.decision.trim()) return toast(c.work ? 'اكتب اللي تم' : 'اكتب القرار');
    if (sessions.some((x) => x.caseId === c.id && x.d === past.d)) return toast(`فيه ${c.work ? 'متابعة' : 'جلسة'} في نفس اليوم ده`);
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const ok = await run(async () => {
      await db.saveSession({ id, caseId: c.id, d: past.d, h: me.h, court: c.court || '', circuit: c.circuit || '', cc: c.cc || '', title: caseTitle(c), status: 'upcoming', ts: Date.now(), by: user.uid });
      await db.patchSession(id, { decision: past.decision.trim(), note: past.note.trim(), status: 'done', doneAt: Date.now(), doneBy: user.uid });
    }, `${c.work ? 'المتابعة' : 'الجلسة'} اتسجلت — سجّل اللي قبلها أو دوس «خلصت»`);
    if (ok) setPast({ d: '', decision: '', note: '' });
  };
  const sendSession = async () => {
    const pr = sessionProblem(add, today()); if (pr) return toast(pr);
    if (ss.some((s) => s.d === add && s.status !== 'done') || waiting.some((e) => e.kind === 'session' && e.session?.d === add)) return toast('فيه جلسة في اليوم ده بالفعل');
    if (await propose({ kind: 'session', session: { d: add, ...(addNote.trim() ? { note: addNote.trim() } : {}) } }, 'اتبعت الجلسة للمكتب علشان يعتمدها')) { setAdd(''); setAddNote(''); setMode('view'); }
  };
  const sendNote = async () => {
    if (!text.trim()) return toast('اكتب الملاحظة');
    if (await propose({ kind: 'note', text: text.trim() }, 'اتبعت الملاحظة للمكتب علشان يعتمدها')) { setText(''); setMode('view'); }
  };
  const sendResched = async () => {
    const pr = sessionProblem(to, today()); if (pr) return toast(pr);
    if (to === rs.d) return toast('ده نفس الميعاد الحالي');
    if (ss.some((x) => x.id !== rs.id && x.d === to && x.status !== 'done')) return toast('فيه متابعة في اليوم ده بالفعل');
    if (await propose({ kind: 'resched', sessionId: rs.id, to, ...(why.trim() ? { note: why.trim() } : {}) }, 'اتبعت طلب تغيير الميعاد للمكتب')) { setRs(null); setTo(''); setWhy(''); setMode('view'); }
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
        {!c.work && <div class="kboxes">
          <div class="kbox"><h4><Icon name="users-round" size={15} />الموكلين</h4><b>{idx.ent[c.cc]?.name || '—'}</b>{c.clientRole ? <small class="mute">{c.clientRole}</small> : null}</div>
          <div class="kbox mid">
            <div><small class="mute">الجلسة القادمة</small>{nextS ? <b>{fmtDate(nextS.d)}{currentCircuit(c, ss) ? <span class="mute"> — دائرة {currentCircuit(c, ss)}</span> : ''}</b> : <b class="mute">مفيش حاجة جاية</b>}</div>
            <div><small class="mute">آخر قرار</small>{lastS ? <b>{lastS.decision}{lastS.judgment ? ` (${lastS.judgment.outcome})` : ''} <span class="mute num">{fmtDate(lastS.d)}</span></b> : <b class="mute">لسه مفيش</b>}</div>
            <div><small class="mute">رقم الدعوى</small><b class="num">{c.no || '—'}{c.year ? ' / ' + c.year : ''}</b></div>
          </div>
          <div class="kbox"><h4><Icon name="user-round-x" size={15} />الخصوم</h4><b>{c.opponent || '—'}</b>{c.oppRole ? <small class="mute">{c.oppRole}</small> : null}</div>
        </div>}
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
          const rows = stepRows(c, ss, L); if (!rows.length) return null;
          const nDone = rows.filter((r) => r.done).length, nextStep = rows.find((r) => !r.done)?.step;
          const wait = (step, doc) => waiting.some((e) => e.kind === 'step' && e.step === step && (e.doc || '') === (doc || ''));
          const stepWait = waiting.some((e) => e.kind === 'case' && 'stepsDone' in (e.changes || {}));
          const tick = (r) => {
            if (stepWait || wait(r.step)) return toast('فيه اقتراح للخطوة دي مستني اعتماد المكتب');
            if (r.via === 'follow') return toast('الخطوة دي اتعلّمت من نتيجة متابعة');
            propose({ kind: 'step', step: r.step, on: !r.done, d: today() }, r.done ? 'اتبعت للمكتب: الخطوة لسه ماخلصتش' : 'اتبعت للمكتب: الخطوة خلصت');
          };
          const tickDoc_ = (r, doc) => {
            if (wait(r.step, doc)) return toast('فيه اقتراح للورقة دي مستني اعتماد المكتب');
            propose({ kind: 'step', step: r.step, doc, on: !r.docsDone.includes(doc) }, r.docsDone.includes(doc) ? 'اتبعت للمكتب: الورقة لسه' : 'اتبعت للمكتب: الورقة اتسلّمت');
          };
          return <section class="card"><h3><Icon name="list-checks" />الخطوات ({toArDigits(nDone)} / {toArDigits(rows.length)})</h3>
            {rows.map((r) => <div key={r.step} class="act" style={{ alignItems: 'flex-start', flexWrap: 'wrap', background: r.step === nextStep ? 'var(--soft)' : undefined, borderRadius: 8, paddingInline: 6 }}>
              <span style={{ minWidth: 0, flex: '1 1 220px' }}>
                <b>{r.done ? '✓ ' : ''}{r.step}</b>{r.step === nextStep && <span class="tag amber" style={{ marginInlineStart: 6 }}>الخطوة الجاية</span>}
                {r.done && (r.d || r.h) && <small class="mute" style={{ display: 'block' }}>{r.d ? `اتعملت يوم ${fmtDate(r.d)}` : 'اتعملت'}{idx.hol[r.h] ? ` — ${idx.hol[r.h].name}` : ''}</small>}
                {r.docs.length > 0 && <div class="tags" style={{ marginTop: 4 }}>{r.docs.map((x) => { const on = r.docsDone.includes(x); return <button key={x} class={'chip' + (on ? ' on' : '')} aria-pressed={on} disabled={wait(r.step, x)} onClick={() => tickDoc_(r, x)} title={on ? 'اتسلّمت' : 'لسه مااتسلّمتش'}>{on ? '✓ ' : ''}{x}</button>; })}</div>}
              </span>
              <button class={'btn sm fixed' + (r.done ? ' ok' : '')} aria-pressed={r.done} disabled={stepWait || wait(r.step) || r.via === 'follow'} onClick={() => tick(r)}>{wait(r.step) ? 'مستني الاعتماد' : r.done ? 'اتعمل' : 'علّم إنها خلصت'}</button>
            </div>)}
            <div class="mute" style={{ fontSize: 13 }}>{stepWait ? 'فيه تعديل في الخطوات مستني اعتماد المكتب.' : 'أي خطوة أو ورقة بتعلّم عليها بتتبعت للمكتب علشان يعتمدها، وبيتسجّل تاريخها واسمك.'}</div>
          </section>;
        })()}
        <section class="card"><div class="row" style={{ justifyContent: 'space-between' }}><h3><Icon name="history" />{c.work ? 'المتابعات والملاحظات' : 'الخط الزمني للقضية'}</h3><SortToggle value={sdir} onChange={setSdir} /></div>
          {!tl.length && <div class="mute">مفيش جلسات</div>}
          {byDir(tl, sdir).map((ev) => ev.kind === 'note' ? <div key={'n' + ev.d + ev.i} class="act" style={{ alignItems: 'flex-start', borderInlineStart: '3px solid var(--line)', paddingInlineStart: 8 }}>
            <span style={{ minWidth: 0 }}><Icon name="notebook-pen" size={15} /> <b class="num">{fmtDate(ev.d)}</b>{' — '}<span style={{ whiteSpace: 'pre-line' }}>{ev.n.t}</span>{idx.hol[ev.n.h] ? <small class="mute"> · {idx.hol[ev.n.h].name.split(' ')[0]}</small> : ''}</span>
          </div> : (() => { const s = ev.s; const rw = waiting.find((e) => e.kind === 'resched' && e.sessionId === s.id); return <div key={s.id} class="act" style={{ flexWrap: 'wrap', alignItems: 'flex-start', borderInlineStart: `3px solid ${s.status === 'done' ? 'var(--inc)' : s.d < today() ? 'var(--exp)' : 'var(--info)'}`, paddingInlineStart: 8 }}>
            <span style={{ minWidth: 0, flex: '1 1 200px' }}><b class="num">{fmtDate(s.d)}</b>{' ← '}{s.status === 'done' ? <>{s.decision}{s.judgment ? <span class={'tag ' + (s.judgment.outcome === 'لصالحنا' ? 'green' : s.judgment.outcome === 'ضدنا' ? 'red' : 'amber')} style={{ marginInlineStart: 6 }}>{s.judgment.outcome}</span> : ''}{s.note ? <small class="mute"> — {s.note}</small> : ''}{s.next ? <>{' ← '}<span class="num">{fmtDate(s.next)}</span></> : ''}</> : <span class="mute">{s.d < today() ? 'عدّت من غير قرار' : 'جاية'}{idx.hol[s.h] ? ` · ${idx.hol[s.h].name.split(' ')[0]}` : ''}</span>}
              {s.moved?.from && s.status !== 'done' && <small class="mute" style={{ display: 'block' }}>اتأجّلت من {fmtDate(s.moved.from)}{s.moved.why ? ` — ${s.moved.why}` : ''}</small>}
              <SessionInfo s={s} /></span>
            <span class="row fixed" style={{ gap: 6 }}>{rw ? <span class="tag amber">تغيير الميعاد مستني اعتماد</span> : null}{s.pd ? <span class="tag amber">القرار مستني اعتماد المكتب</span> : s.d <= today() && <button class={'btn sm' + (s.status === 'done' ? '' : ' pri')} onClick={() => setDec(s)}>{s.status === 'done' ? 'اقترح تعديل القرار' : 'سجّل القرار'}</button>}
              {c.work && s.status !== 'done' && !s.pd && !rw && <button class="btn sm" onClick={() => { setRs(s); setTo(''); setWhy(''); setMode('resched'); }}><Icon name="calendar-clock" size={15} />غيّر الميعاد</button>}</span>
          </div>; })())}
        </section>
        <div class="acts" style={{ justifyContent: 'flex-start' }}>
          <button class="btn pri" onClick={startEdit}><Icon name="pencil" />{c.work ? 'اقترح تعديل بيانات العمل' : 'اقترح تعديل بيانات القضية'}</button>
          <button class="btn" onClick={() => { setAdd(''); setAddNote(''); setMode('session'); }}><Icon name="calendar-plus" />{c.work ? 'اقترح متابعة' : 'اقترح جلسة'}</button>
          {settings.pastSessions && !c.pending && <button class="btn" onClick={() => { setPast({ d: '', decision: '', note: '' }); setMode('past'); }}><Icon name="history" />{c.work ? '+ متابعة قديمة' : '+ جلسة قديمة'}</button>}
          <button class="btn" onClick={() => { setText(''); setMode('note'); }}><Icon name="notebook-pen" />اقترح ملاحظة</button>
          {onExpense && <button class="btn" onClick={() => onExpense(c)}><Icon name="receipt" />مصروف على الملف</button>}
          {onTask && <button class="btn" onClick={() => onTask(c)}><Icon name="list-checks" />مهمة على الملف</button>}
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
      {mode === 'past' && past && <div class="form">
        <div class="alert amber" style={{ margin: 0 }}><Icon name="history" /><span>{c.work ? 'متابعة' : 'جلسة'} فاتت ومش متسجلة في الملف: بتتسجل على طول باسمك (المكتب فاتح تسجيل الشغل القديم دلوقتي).</span></div>
        <div class="f2">
          <Field label={c.work ? 'تاريخ المتابعة' : 'تاريخ الجلسة'}><DateInput value={past.d} max={addDays(today(), -1)} onInput={(e) => setPast({ ...past, d: e.target.value })} /></Field>
          <Field label={c.work ? 'اللي تم' : 'القرار'}><input value={past.decision} list="past-dec" onInput={(e) => setPast({ ...past, decision: e.target.value })} placeholder={c.work ? 'مثلًا: تقديم الطلب' : 'مثلًا: تأجيل للاطلاع'} /><datalist id="past-dec">{(c.work ? [] : L.allDecisions || []).map((x) => <option key={x} value={x} />)}</datalist></Field>
        </div>
        <Field label="ملاحظة (اختياري)"><input value={past.note} onInput={(e) => setPast({ ...past, note: e.target.value })} /></Field>
        {past.d && sessions.some((x) => x.caseId === c.id && x.d === past.d) && <div class="alert red" style={{ margin: 0 }}><Icon name="copy" />فيه {c.work ? 'متابعة' : 'جلسة'} متسجلة في نفس اليوم ده في الملف.</div>}
        <div class="acts"><button class="btn pri" onClick={savePast}>سجّلها</button><button class="btn" onClick={() => setMode('view')}>خلصت</button></div>
      </div>}
      {mode === 'note' && <div class="form">
        <Field label={c.work ? 'ملاحظة المتابعة' : 'ملاحظة على الملف'} hint="بتتسجّل في الخط الزمني للملف بتاريخ النهارده واسمك بعد ما المكتب يعتمدها."><textarea value={text} onInput={(e) => setText(e.target.value)} rows={4} autofocus /></Field>
        <div class="acts"><button class="btn pri" onClick={sendNote}>ابعت للاعتماد</button><button class="btn" onClick={() => setMode('view')}>إلغاء</button></div>
      </div>}
      {mode === 'resched' && rs && <div class="form">
        <div>غيّر ميعاد المتابعة اللي في <b class="num">{fmtDate(rs.d)}</b></div>
        <Field label="الميعاد الجديد"><DateInput value={to} min={today()} onInput={(e) => setTo(e.target.value)} style={{ maxWidth: 220 }} /></Field>
        <Field label="السبب (اختياري)"><input value={why} onInput={(e) => setWhy(e.target.value)} placeholder="مثلًا: الجهة مقفولة، مستني ورقة" /></Field>
        <div class="acts"><button class="btn pri" onClick={sendResched}>ابعت للاعتماد</button><button class="btn" onClick={() => setMode('view')}>إلغاء</button></div>
      </div>}
      {dec && <DecisionModal s={dec} caseDoc={c} db={db} by={user.uid} settings={settings} canCases={can('cases')} onClose={() => setDec(null)} />}
      {arch && <ArchiveModal f0={arch} files={archive} boxes={boxStats(boxes, archive)} entities={lists.entities} settings={settings} db={db} by={user.uid} reqH={me.h} idx={idx} mode="request" onClose={() => setArch(null)} />}
    </Modal>
  );
}
