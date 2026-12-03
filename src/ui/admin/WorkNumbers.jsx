import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin } from './AdminApp.jsx';
import { Modal, run, toast, Empty, Icon } from '../kit.jsx';
import { toArDigits } from '../format.js';
import { caseStatus } from '../../core/cases.js';
import { digitsOnly, suggestYear, checkTyped } from '../../core/works.js';
import { loose } from '../../core/lists.js';

/** Number + year boxes of one work: the old number the office wrote on the folder, typed by hand. */
export function NoBoxes({ value, onChange, why }) {
  const set = (k) => (e) => onChange({ ...value, [k]: digitsOnly(e.target.value).slice(0, k === 'iyr' ? 4 : 6) });
  return (
    <span class="row" style={{ gap: 6, flex: 'none', alignItems: 'center', flexWrap: 'nowrap' }}>
      <input value={value.ino || ''} onInput={set('ino')} inputmode="numeric" placeholder="الرقم" aria-label="الرقم الداخلي" style={{ width: 84, flex: '0 0 84px' }} class={why ? 'bad' : ''} />
      <span class="mute" style={{ flex: '0 0 auto' }}>/</span>
      <input value={value.iyr || ''} onInput={set('iyr')} inputmode="numeric" placeholder="السنة" aria-label="سنة الرقم" style={{ width: 84, flex: '0 0 84px' }} class={why ? 'bad' : ''} />
    </span>
  );
}

/** The strip on the works page: works with no internal number → the window where the old numbers are typed. */
export function WorkNumbersAlert() {
  const { cases = [], can } = useAdmin();
  const [open, setOpen] = useState(false);
  const n = useMemo(() => cases.filter((c) => c.work && !(+c.ino > 0) && !c.pending).length, [cases]);
  if (!can('cases') || !n) return null;
  return (<>
    <div class="alert amber"><Icon name="hash" /><span style={{ flex: 1 }}><b>{toArDigits(n)}</b> عمل من غير رقم داخلي. الأعمال القديمة اللي واخدة رقم عندك اكتب رقمها بإيدك، والبرنامج مش هيرقّمها لوحده.</span><button class="btn sm" onClick={() => setOpen(true)}>اكتب الأرقام</button></div>
    {open && <WorkNumbers onClose={() => setOpen(false)} />}
  </>);
}

function WorkNumbers({ onClose }) {
  const { cases = [], sessions = [], idx, db } = useAdmin();
  const works = useMemo(() => cases.filter((c) => c.work && !(+c.ino > 0) && !c.pending).sort((a, b) => String(idx.ent[a.cc]?.name || '').localeCompare(String(idx.ent[b.cc]?.name || ''), 'ar')), [cases, idx]);
  const [v, setV] = useState({});
  const [q, setQ] = useState('');
  const [bad, setBad] = useState({});
  const val = (c) => v[c.id] || { ino: '', iyr: suggestYear(c, sessions) };
  const shown = works.filter((c) => !q.trim() || loose([c.workType, c.subject, c.court, idx.ent[c.cc]?.name].join(' ')).includes(loose(q)));
  const typed = works.filter((c) => digitsOnly(val(c).ino));
  const save = async () => {
    const r = checkTyped(cases, typed.map((c) => ({ id: c.id, ...val(c) })));
    setBad(Object.fromEntries(r.bad.map((x) => [x.id, x.why])));
    if (r.bad.length) return toast('فيه أرقام محتاجة تصليح');
    if (!r.ok.length) return toast('اكتب رقم واحد على الأقل');
    const ok = await run(async () => { for (const x of r.ok) { const c = cases.find((y) => y.id === x.id); await db.saveCase({ ...c, ino: x.ino, iyr: x.iyr }); } }, `اتحفظ ${toArDigits(r.ok.length)} رقم`);
    if (ok) { setV((o) => Object.fromEntries(Object.entries(o).filter(([id]) => !r.ok.some((x) => x.id === id)))); if (r.ok.length === works.length) onClose(); }
  };
  return (
    <Modal title="أرقام الأعمال القديمة" icon={<Icon name="hash" />} onClose={onClose} wide>
      <div class="form">
        <div class="mute" style={{ fontSize: 14 }}>
          اكتب الرقم اللي مكتوب على فولدر كل عمل قديم وسنته (زي ٣٧ / ٢٠٢٥). اللي تسيبه فاضي هيفضل من غير رقم. الأعمال الجديدة بتاخد رقمها لوحدها بعد أكبر رقم اتكتب في سنتها، فاكتب القديم كله قبل ما تفتح أعمال جديدة.
        </div>
        <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالموكل أو الجهة أو الموضوع" />
        {!shown.length ? <Empty>مفيش أعمال من غير رقم</Empty> : <div class="card">{shown.map((c) => (
          <div class="act" key={c.id} style={{ gap: '8px 12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div class="grow" style={{ flex: '1 1 260px', minWidth: 0 }}>
              <b>{c.workType}</b>{c.subject ? <> — {c.subject}</> : ''}
              <div class="mute" style={{ fontSize: 13 }}>{[idx.ent[c.cc]?.name, c.court].filter(Boolean).join(' · ')}</div>
              {bad[c.id] && <div style={{ fontSize: 13, color: 'var(--bad, #b42318)' }}>{bad[c.id]}</div>}
            </div>
            <span class="tag fixed">{caseStatus(c, sessions.filter((s) => s.caseId === c.id)) === 'closed' ? 'خلص' : 'شغال'}</span>
            <NoBoxes value={val(c)} why={bad[c.id]} onChange={(x) => { setV((o) => ({ ...o, [c.id]: x })); setBad((o) => { const n = { ...o }; delete n[c.id]; return n; }); }} />
          </div>
        ))}</div>}
        <div class="acts" style={{ justifyContent: 'flex-start' }}>
          <button class="btn pri" onClick={save}>{`احفظ الأرقام (${toArDigits(typed.length)})`}</button>
          <button class="btn" onClick={onClose}>قفل</button>
        </div>
      </div>
    </Modal>
  );
}
