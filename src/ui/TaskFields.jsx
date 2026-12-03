// The extra fields of a task, shared by the office's form and the lawyer's: the case or work it is about, urgent, and repeat.
import { h } from 'preact';
import { useMemo } from 'preact/hooks';
import { Field, Combo } from './kit.jsx';
import { caseTitle } from '../core/cases.js';
import { REPEATS } from '../core/tasks.js';

/** Options for the case picker: newest first, with the client's name so two cases of one number can be told apart. */
export const caseOptions = (cases, idx) => cases.filter((c) => !c.pending || c.by).slice().sort((a, b) => (b.ts || 0) - (a.ts || 0))
  .map((c) => ({ id: c.id, name: `${c.work ? 'عمل: ' : ''}${caseTitle(c)}${idx.ent[c.cc]?.name ? ' — ' + idx.ent[c.cc].name : ''}` }));

export function TaskFields({ f, setF, cases, idx }) {
  const opts = useMemo(() => caseOptions(cases, idx), [cases, idx]);
  return (<>
    <Field label="قضية أو عمل إداري (اختياري)" hint="بتفتح ملفه بضغطة من المهمة"><Combo value={f.caseId || ''} onChange={(v) => setF({ ...f, caseId: v })} options={opts} placeholder="دوّر برقم القضية أو الموكل…" allowEmpty /></Field>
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
