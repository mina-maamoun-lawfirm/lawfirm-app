import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Modal, Field, run, toast, Empty, Icon, SureButton, useLocal, DateInput, OrderSelect, orderBy } from '../kit.jsx';
import { fmtDate, today, toArDigits, timeAgo } from '../format.js';
import { TREASURY } from '../../core/calc.js';
import { sortTasks, taskLevel } from '../../core/tasks.js';
import { TaskTags } from '../lawyer/Extras.jsx';
import { TaskFields, checkTaskClient, OFFICE_TASK } from '../TaskFields.jsx';

/** Tasks the office assigns to lawyers; they tick them off from their phone. */
export function Tasks() {
  const { db, lists, user, idx, login, cases = [], sessions = [] } = useAdmin();
  const [tasks, setTasks] = useState([]);
  useEffect(() => db.watchTasks(setTasks, () => {}), []);
  const [f, setF] = useLocal('taskFilter', 'open');
  const [who, setWho] = useState('');
  const [ord, setOrd] = useLocal('sort.tasks', 'desc');
  const [edit, setEdit] = useState(null);
  const t = today();
  // lawyers who have a login (from the login list, so the deputy can assign too)
  const lawyers = (login?.lawyers || []).map((x) => ({ h: x.h, name: idx.hol[x.h]?.name || x.name })).filter((x) => x.h);
  const list = tasks.filter((x) => (f === 'all' || (f === 'open' ? x.status !== 'done' : x.status === 'done')) && (!who || x.h === who))
  const shown = orderBy(list, ord, (x) => +x.ts || 0, f === 'done' ? list.slice().sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)) : sortTasks(list, t));
  const cIdx = useMemo(() => Object.fromEntries(cases.map((c) => [c.id, c])), [cases]);
  const late = tasks.filter((x) => x.status !== 'done' && x.due && x.due < t).length;
  return (
    <>
      <Top title="المهام">
        <div class="seg"><button aria-pressed={f === 'open'} onClick={() => setF('open')}>مفتوحة</button><button aria-pressed={f === 'done'} onClick={() => setF('done')}>خلصت</button><button aria-pressed={f === 'all'} onClick={() => setF('all')}>الكل</button></div>
        <select value={who} onChange={(e) => setWho(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل المحامين</option>{lawyers.map((u) => <option value={u.h}>{u.name}</option>)}</select>
        <OrderSelect value={ord} onChange={setOrd} />
        <button class="btn pri" onClick={() => setEdit({})}><Icon name="plus" />مهمة جديدة</button>
      </Top>
      <div class="page">
        {late > 0 && <div class="alert red"><Icon name="alarm-clock" />فيه {toArDigits(late)} مهمة عدّى ميعادها ولسه ماخلصتش</div>}
        {!list.length ? <Empty>{f === 'open' ? 'مفيش مهام مفتوحة. كلّف محامي بمهمة وهتوصله إشعار على موبايله.' : 'مفيش حاجة هنا'}</Empty> : (
          <div class="list">{shown.map((x) => { const lt = taskLevel(x, t) === 'late'; const hol = idx.hol[x.h]; return (
            <div key={x.id} class="card" style={{ display: 'grid', gap: 6, borderInlineStart: `4px solid ${hol?.color || '#64748b'}` }}>
              <div class="row" style={{ justifyContent: 'space-between' }}>
                <span><b style={{ textDecoration: x.status === 'done' ? 'line-through' : 'none' }}>{x.title}</b><br /><small class="mute">{hol?.name || x.name} · {x.self ? 'مهمة شخصية' : 'اتكلف'} {timeAgo(x.ts)}</small></span>
                <span class="fixed">{x.status === 'done' ? <span class="tag green">خلصت {timeAgo(x.doneAt)}</span> : lt ? <span class="tag red">متأخرة ({fmtDate(x.due)})</span> : x.due ? <span class="tag">لحد {fmtDate(x.due)}</span> : <span class="tag">مفتوحة</span>}</span>
              </div>
              {x.note && <div>{x.note}</div>}
              <TaskTags x={x} cIdx={cIdx} sessions={sessions} />
              {(x.log || []).length > 0 && <small class="mute">اتعملت {toArDigits(x.log.length)} مرة، آخرها {timeAgo(x.log[x.log.length - 1].at)}</small>}
              {x.doneNote && <div class="mute">ملاحظة المحامي: {x.doneNote}</div>}
              <div class="row" style={{ justifyContent: 'flex-start', gap: 6 }}>
                <button class="btn sm" onClick={() => setEdit(x)}>تعديل</button>
                {x.status === 'done' && <button class="btn sm" onClick={() => run(() => db.setTaskDone(x.id, false), 'رجعت مفتوحة')}>رجّعها مفتوحة</button>}
                <SureButton cls="btn sm bad" onClick={() => run(() => db.deleteTask(x.id), 'اتمسحت')}>مسح</SureButton>
              </div>
            </div>); })}</div>
        )}
      </div>
      {edit && <TaskModal x={edit.id ? edit : null} lawyers={lawyers} cases={cases} onClose={() => setEdit(null)} />}
    </>
  );
}

function TaskModal({ x, lawyers, cases, onClose }) {
  const { db, user, idx, lists } = useAdmin();
  const clients = useMemo(() => lists.entities.filter((e) => e.type !== 'office' && !e.off), [lists]);
  const [f, setF] = useState(() => ({ title: x?.title || '', note: x?.note || '', due: x?.due || '', uids: x ? [x.h] : [], caseId: x?.caseId || '', cc: x?.cc || (x?.caseId && cases.find((c) => c.id === x.caseId)?.cc) || '', urgent: !!x?.urgent, repeat: x?.repeat || '' }));
  const tog = (u) => setF({ ...f, uids: f.uids.includes(u) ? f.uids.filter((y) => y !== u) : x ? [u] : [...f.uids, u] });
  const save = async () => {
    if (!f.title.trim()) return toast('اكتب المهمة'); if (!f.uids.length) return toast('اختار المحامي');
    if (checkTaskClient(f)) return toast(checkTaskClient(f));
    if (f.repeat && !f.due) return toast('المهمة المتكررة محتاجة ميعاد أول مرة');
    const ok = await run(async () => {
      for (const h_ of f.uids) { const u = lawyers.find((y) => y.h === h_); await db.saveTask({ ...(x || {}), id: x?.id, h: h_, name: u?.name || '', title: f.title.trim(), note: f.note.trim(), due: f.due, caseId: f.cc === OFFICE_TASK ? '' : f.caseId || '', cc: f.cc, urgent: !!f.urgent, repeat: f.repeat || '', by: user.uid, ts: x?.ts || Date.now(), status: x?.status || 'open', doneAt: x?.doneAt || 0, doneNote: x?.doneNote || '' }); }
    }, f.uids.length > 1 ? `اتبعتت لـ${toArDigits(f.uids.length)} محامين` : 'اتحفظت');
    if (ok) onClose();
  };
  return (
    <Modal title={x ? 'تعديل مهمة' : 'مهمة جديدة'} onClose={onClose}>
      <div class="form">
        <Field label="المهمة"><input value={f.title} onInput={(e) => setF({ ...f, title: e.target.value })} placeholder="مثلًا: استلام صورة حكم من محكمة شمال القاهرة" autofocus /></Field>
        <Field label="تفاصيل (اختياري)"><textarea value={f.note} onInput={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <Field label="لحد إمتى (اختياري)"><DateInput value={f.due} min={x ? undefined : today()} onInput={(e) => setF({ ...f, due: e.target.value })} /></Field>
        <TaskFields f={f} setF={setF} cases={cases} idx={idx} clients={clients} />
        <Field label={x ? 'المحامي' : 'لمين (تقدر تختار أكتر من واحد)'}><div class="row" style={{ gap: 6 }}>{lawyers.map((u) => <button type="button" key={u.h} class={'btn sm fixed' + (f.uids.includes(u.h) ? ' pri' : '')} onClick={() => tog(u.h)}>{u.name}</button>)}</div></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>{x ? 'حفظ' : 'ابعت المهمة'}</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}
