// The extra fields of a task, shared by the office's form and the lawyer's: the client (or the office itself), the case or work it is about, urgent, and repeat.
import { h } from 'preact';
import { useMemo } from 'preact/hooks';
import { Field, Combo } from './kit.jsx';
import { caseTitle } from '../core/cases.js';
import { REPEATS } from '../core/tasks.js';

/** A task about the office itself (buying supplies, renewing a card…): no client. */
export const OFFICE_TASK = '_office';

/** Options for the case picker: newest first, with the client's name so two cases of one number can be told apart. */
export const caseOptions = (cases, idx) => cases.filter((c) => !c.pending || c.by).slice().sort((a, b) => (b.ts || 0) - (a.ts || 0))
  .map((c) => ({ id: c.id, name: `${c.work ? 'عمل: ' : ''}${caseTitle(c)}${idx.ent[c.cc]?.name ? ' — ' + idx.ent[c.cc].name : ''}` }));

/** The client a task is about: its own (cc) or its case's. */
export const taskClient = (x, cIdx) => x.cc || (x.caseId && cIdx?.[x.caseId]?.cc) || '';

/** The client is required: picked from the clients list (or «المكتب»); a case picked fills the client in. */
export const checkTaskClient = (f) => (!f.cc ? 'اختار الموكل صاحب المهمة (أو «المكتب» لو مهمة داخلية)' : '');

export function TaskFields({ f, setF, cases, idx, clients }) {
  const cIdx = useMemo(() => Object.fromEntries(cases.map((c) => [c.id, c])), [cases]);
  const ents = clients || Object.values(idx.ent || {}).filter((e) => e && e.type !== 'office' && !e.off);
  const cOpts = useMemo(() => [{ id: OFFICE_TASK, name: 'المكتب (مهمة داخلية من غير موكل)' }, ...ents.map((e) => ({ id: e.id, name: e.name }))], [ents]);
  // with a client picked, only his cases and works are offered
  const opts = useMemo(() => caseOptions(f.cc && f.cc !== OFFICE_TASK ? cases.filter((c) => c.cc === f.cc) : cases, idx), [cases, idx, f.cc]);
  const pickCase = (v) => setF({ ...f, caseId: v, ...(v && cIdx[v]?.cc ? { cc: cIdx[v].cc } : {}) });
  const pickClient = (v) => setF({ ...f, cc: v, ...(f.caseId && cIdx[f.caseId]?.cc !== v ? { caseId: '' } : {}) });
  return (<>
    <Field label="الموكل صاحب المهمة" hint="من قايمة الموكلين. لو المهمة للمكتب نفسه اختار «المكتب»."><Combo value={f.cc || ''} onChange={pickClient} options={cOpts} placeholder="دوّر باسم الموكل…" /></Field>
    {f.cc !== OFFICE_TASK && <Field label="قضية أو عمل إداري (اختياري)" hint={f.cc ? 'قضايا وأعمال الموكل ده بس' : 'بتفتح ملفه بضغطة من المهمة'}><Combo value={f.caseId || ''} onChange={pickCase} options={opts} placeholder="دوّر برقم القضية أو الموكل…" allowEmpty /></Field>}
    <div class="f2">
      <Field label="التكرار">
        <select value={f.repeat || ''} onChange={(e) => setF({ ...f, repeat: e.target.value })}>
          <option value="">مرة واحدة</option>{Object.entries(REPEATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="عاجل">
        <label class="row" style={{ gap: 8, flexWrap: 'nowrap', minHeight: 44 }}><input type="checkbox" checked={!!f.urgent} onChange={(e) => setF({ ...f, urgent: e.target.checked })} style={{ width: 22, height: 22, minHeight: 0, flex: 'none' }} /><span>{f.urgent ? 'عاجلة، بتطلع فوق' : 'عادية'}</span></label>
      </Field>
    </div>
    {f.repeat && <div class="mute" style={{ fontSize: 13 }}>لما تعلّمها «تمت» بتتنقل لميعادها الجاي لوحدها، ومابتتقفلش.</div>}
  </>);
}
