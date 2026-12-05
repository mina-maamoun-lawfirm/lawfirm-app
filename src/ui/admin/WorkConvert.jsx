import { h } from 'preact';
import { sessionsOf } from '../../core/cases.js';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin } from './AdminApp.jsx';
import { Modal, run, toast, Empty, Icon, SureButton } from '../kit.jsx';
import { toArDigits, fmtDate } from '../format.js';
import { legalLists } from '../../core/legal.js';
import { workCandidates, convertToWork, listsAfter } from '../../core/workConvert.js';
import { digitsOnly, suggestYear, checkTyped } from '../../core/works.js';
import { NoBoxes } from './WorkNumbers.jsx';

/** The strip on the cases / works pages: «N cases look like administrative works» → opens the review window. */
export function WorkConvertAlert() {
  const { cases = [], can } = useAdmin();
  const [open, setOpen] = useState(false);
  const n = useMemo(() => workCandidates(cases).reduce((a, g) => a + g.items.length, 0), [cases]);
  if (!can('cases') || !n) return null;
  return (<>
    <div class="alert amber"><Icon name="file-text" /><span style={{ flex: 1 }}><b>{toArDigits(n)}</b> قضية رقمها صغير (أقل من ١٠٠) مكان رقم القضية، وده شكل الأعمال الإدارية القديمة. راجعها وحوّل اللي عمل إداري فعلًا.</span><button class="btn sm" onClick={() => setOpen(true)}>راجعها</button></div>
    {open && <WorkConvert onClose={() => setOpen(false)} />}
  </>);
}

function WorkConvert({ onClose }) {
  const { cases = [], sessions = [], idx, settings, db, can, openCase } = useAdmin();
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const groups = useMemo(() => workCandidates(cases), [cases]);
  // the sure ones start ticked; the ones that look like lawsuits too start empty
  const [sel, setSel] = useState(() => new Set(groups.flatMap((g) => g.items.filter((i) => i.sure).map((i) => i.c.id))));
  const [types, setTypes] = useState({});
  const [nums, setNums] = useState({});
  const [bad, setBad] = useState({});
  const numOf = (i) => nums[i.c.id] || { ino: '', iyr: suggestYear(i.c, sessions) };
  const all = groups.flatMap((g) => g.items);
  const picked = all.filter((i) => sel.has(i.c.id));
  const typeOf = (i) => types[i.c.id] || i.type;
  // what the office needs to tell a work from a lawsuit: who, against whom, where, which number, and what happened in it
  const details = (c) => {
    const ss = [...sessionsOf(sessions, c.id)].sort((a, b) => (a.d < b.d ? -1 : 1));
    const last = ss.filter((x) => x.status === 'done').pop(); const up = ss.find((x) => x.status !== 'done');
    const yr = c.year && c.year !== '1900' && c.year !== '0' ? c.year : '';
    return [
      [idx.ent[c.cc]?.name, c.opponent && `ضد ${c.opponent}`].filter(Boolean).join(' · '),
      [c.court || 'من غير محكمة', c.no && `الرقم ${toArDigits(c.no)}${yr ? ' / ' + toArDigits(yr) : ' (من غير سنة)'}`, c.fileNo && `ملف قديم ${toArDigits(c.fileNo)}`].filter(Boolean).join(' · '),
      [ss.length ? `${toArDigits(ss.length)} جلسة` : 'مفيش جلسات', last && `آخر قرار: ${[last.decision !== 'تم' && last.decision, last.note].filter(Boolean).join(' — ') || 'تم'} (${fmtDate(last.d)})`, up && `جلسة جاية ${fmtDate(up.d)}`].filter(Boolean).join(' · '),
    ].filter(Boolean);
  };
  const names = (i) => [...new Set([...L.workTypes.map((t) => t.name), i.type])];
  const toggle = (ids, on) => setSel((s) => { const n = new Set(s); for (const id of ids) on ? n.add(id) : n.delete(id); return n; });
  const go = async () => {
    if (!picked.length) return toast('أشّر على قضية واحدة على الأقل');
    // the old number of each work, typed by hand (empty = no number yet)
    const t = checkTyped(cases, picked.map((i) => ({ id: i.c.id, ...numOf(i) })));
    setBad(Object.fromEntries(t.bad.map((x) => [x.id, x.why])));
    if (t.bad.length) return toast('فيه رقم محتاج تصليح');
    const num = Object.fromEntries(t.ok.map((x) => [x.id, x]));
    const docs = []; const saves = [];
    // the whole history of each case moves with it (the app keeps only recent sessions in memory)
    for (const i of picked) { const all = await db.getCaseSessions(i.c.id).catch(() => sessions); const r = convertToWork(i.c, all, typeOf(i), num[i.c.id]); docs.push(r.doc); saves.push(r); }
    const ok = await run(async () => {
      // the new types and the courts-as-bodies go into the lists first, so the works open normally
      const add = can('settings') ? listsAfter(L, docs) : null;
      if (add) await db.saveSettings({ legal: { ...(settings.legal || {}), ...add } });
      for (const r of saves) { await db.saveCase(r.doc); for (const s of r.sessions) await db.saveSession(s, { quiet: true }); await db.refreshCaseSummary(r.doc.id); }
    }, `اتحوّلت ${toArDigits(docs.length)} قضية لأعمال إدارية`);
    if (ok) onClose();
  };
  const no = (c) => run(() => db.saveCase({ ...c, notWork: true }), 'تمام، مش هتظهر هنا تاني');
  const stateTag = (c) => <span class={'tag fixed ' + (c.closed ? '' : 'green')}>{c.closed ? 'خلصت' : 'شغالة'}</span>;
  return (
    <Modal title="قضايا ممكن تكون أعمال إدارية" icon={<Icon name="file-text" />} onClose={onClose} wide>
      <div class="form">
        <div class="mute" style={{ fontSize: 14 }}>
          لما تحوّل قضية لعمل إداري: بيانات القضية كلها بتفضل زي ما هي، والجلسات بتبقى متابعات وقرار كل جلسة بيتحفظ في ملاحظتها، والجهة هي المحكمة القديمة. الرقم الداخلي بتكتبه بإيدك جنب كل عمل (الرقم اللي على الفولدر وسنته)، ولو سيبته فاضي تكتبه بعدين من صفحة الأعمال. ولو غلطت تقدر ترجّعه قضية من صفحته.
        </div>
        {!groups.length && <Empty>مفيش قضايا ممكن تكون أعمال إدارية</Empty>}
        {groups.map((g) => {
          const ids = g.items.map((i) => i.c.id); const allOn = ids.every((id) => sel.has(id));
          return (
            <div class="card" key={g.id}>
              <label class="act" style={{ cursor: 'pointer', gap: 12 }}>
                <input type="checkbox" checked={allOn} onChange={(e) => toggle(ids, e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} />
                <div class="grow" style={{ flex: 1, minWidth: 0 }}><b>{g.title}</b> <span class="tag fixed">{toArDigits(g.items.length)}</span> <span class={'tag fixed ' + (g.sure ? 'green' : 'amber')}>{g.sure ? 'مش قضية' : 'راجعها واحدة واحدة'}</span><div class="mute" style={{ fontSize: 13 }}>{g.why}</div></div>
              </label>
              {g.items.map((i) => (
                <div class="act" key={i.c.id} style={{ gap: '8px 12px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input type="checkbox" aria-label={i.c.subject} checked={sel.has(i.c.id)} onChange={(e) => toggle([i.c.id], e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} />
                  <div class="grow" style={{ flex: '1 1 260px', minWidth: 0 }}>
                    <b>{i.c.subject}</b>
                    {details(i.c).map((l, k) => <div class="mute" style={{ fontSize: 13 }} key={k}>{l}</div>)}
                    {bad[i.c.id] && <div style={{ fontSize: 13, color: 'var(--bad, #b42318)' }}>{bad[i.c.id]}</div>}
                  </div>
                  <span class="row" style={{ gap: 8, flexWrap: 'wrap', flex: '0 1 auto', justifyContent: 'flex-start' }}>
                  {stateTag(i.c)}
                  <select value={typeOf(i)} onChange={(e) => setTypes((t) => ({ ...t, [i.c.id]: e.target.value }))} style={{ width: 'auto', flex: 'none', maxWidth: 190 }} aria-label="نوع العمل">{names(i).map((n) => <option key={n}>{n}</option>)}</select>
                  <button class="btn sm" title="افتح ملف القضية وكمّل الناقص فيها، وبعدين ارجع هنا من «الأعمال الإدارية»" onClick={() => { onClose(); openCase(i.c); }}><Icon name="folder-open" size={15} />افتح القضية</button>
                  <button class="btn sm" title="مش عمل إداري — ماتظهرش تاني" onClick={() => no(i.c)}>مش عمل</button>
                  </span>
                  {sel.has(i.c.id) && <NoBoxes value={numOf(i)} why={bad[i.c.id]} onChange={(x) => { setNums((o) => ({ ...o, [i.c.id]: x })); setBad((o) => { const n = { ...o }; delete n[i.c.id]; return n; }); }} />}
                </div>
              ))}
            </div>
          );
        })}
        <div class="acts" style={{ justifyContent: 'flex-start' }}>
          <SureButton cls="btn pri" onClick={go}>{`حوّل المحدد (${toArDigits(picked.length)})`}</SureButton>
          <button class="btn" onClick={onClose}>قفل</button>
        </div>
      </div>
    </Modal>
  );
}
