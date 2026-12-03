import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin } from './AdminApp.jsx';
import { Modal, run, toast, Empty, Icon, SureButton } from '../kit.jsx';
import { toArDigits } from '../format.js';
import { legalLists } from '../../core/legal.js';
import { loose } from '../../core/lists.js';
import { caseTitle } from '../../core/cases.js';
import { digitsOnly, checkTyped } from '../../core/works.js';
import { listsAfter } from '../../core/workConvert.js';
import { adminFiles, planWorks, workFromFile } from '../../core/archiveWorks.js';
import { NoBoxes } from './WorkNumbers.jsx';
import { entName } from '../ArchiveParts.jsx';

/** The strip on the works page: administrative papers that are only archive files → the window that registers them as works. */
export function ArchiveWorksAlert() {
  const { archive = [], can } = useAdmin();
  const [open, setOpen] = useState(false);
  const n = useMemo(() => adminFiles(archive).length, [archive]);
  if (!can('cases') || !n) return null;
  return (<>
    <div class="alert amber"><Icon name="archive" /><span style={{ flex: 1 }}><b>{toArDigits(n)}</b> ملف إداري في الحفظ لسه ما اتسجلش عمل إداري. سجّلهم بنفس رقمك القديم.</span><button class="btn sm" onClick={() => setOpen(true)}>سجّلهم</button></div>
    {open && <ArchiveWorks onClose={() => setOpen(false)} />}
  </>);
}

function ArchiveWorks({ onClose }) {
  const { cases = [], archive = [], idx, settings, db, can } = useAdmin();
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const plans = useMemo(() => planWorks(adminFiles(archive), { cases, bodies: L.bodies }).sort((a, b) => String(a.year).localeCompare(String(b.year)) || (+a.ino || 1e9) - (+b.ino || 1e9) || (a.f.seq || 0) - (b.f.seq || 0)), [archive, cases, L]);
  // everything is ticked except a file that looks like it belongs to a case already in the app
  const [off, setOff] = useState(() => new Set());
  const [nums, setNums] = useState({});
  const [bad, setBad] = useState({});
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const on = (p) => (off.has(p.f.id) ? false : !p.ofCase || off.has('+' + p.f.id));
  const toggle = (p, v) => setOff((s) => { const n = new Set(s); if (p.ofCase) { v ? n.add('+' + p.f.id) : n.delete('+' + p.f.id); } else { v ? n.delete(p.f.id) : n.add(p.f.id); } return n; });
  const numOf = (p) => nums[p.f.id] || { ino: p.ino ? String(p.ino) : '', iyr: p.iyr || '' };
  const picked = plans.filter(on);
  const shown = plans.filter((p) => !q.trim() || loose([p.workType, p.court, p.party, p.f.caseNo, entName(idx, p.f)].join(' ')).includes(loose(q)));
  const go = async () => {
    if (busy) return;
    if (!picked.length) return toast('أشّر على ملف واحد على الأقل');
    const t = checkTyped(cases, picked.map((p) => ({ id: p.f.id, ...numOf(p) })));
    setBad(Object.fromEntries(t.bad.map((x) => [x.id, x.why])));
    if (t.bad.length) return toast('فيه أرقام محتاجة تصليح');
    const num = Object.fromEntries(t.ok.map((x) => [x.id, x]));
    const docs = picked.map((p) => workFromFile(p, num[p.f.id]));
    const ok = await run(async () => {
      const add = can('settings') ? listsAfter(L, docs) : null;
      if (add) await db.saveSettings({ legal: { ...(settings.legal || {}), ...add } });
      for (let i = 0; i < docs.length; i++) {
        setBusy(`بيسجّل ${toArDigits(i + 1)} من ${toArDigits(docs.length)}…`);
        const id = await db.saveCase(docs[i]);
        await db.saveArchive({ ...picked[i].f, caseId: id });
      }
    }, `اتسجّل ${toArDigits(docs.length)} عمل إداري`);
    setBusy('');
    if (ok) onClose();
  };
  return (
    <Modal title="أعمال إدارية قديمة من الحفظ" icon={<Icon name="archive" />} onClose={onClose} wide>
      <div class="form">
        <div class="mute" style={{ fontSize: 14 }}>
          كل ملف إداري في الحفظ بيتسجل عمل إداري منتهي، ونوع العمل هو الموضوع اللي كتبته، والرقم اللي في خانة رقم الدعوى (لو أقل من ١٠٠) هو رقمه الداخلي مع سنته. الرقم اللي ١٠٠ أو أكتر بيتسجل رقم طلب من غير رقم داخلي. اللي رقمه اتكرر بنسيبه من غير رقم، وتكتبه إنت. وكل ملف حفظ بيتربط بالعمل بتاعه.
        </div>
        <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالموكل أو الموضوع أو الجهة أو الرقم" />
        {!shown.length ? <Empty>مفيش ملفات</Empty> : <div class="card">{shown.map((p) => {
          const f = p.f; const v = numOf(p);
          return (
            <div class="act" key={f.id} style={{ gap: '8px 12px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="checkbox" aria-label={p.workType} checked={on(p)} onChange={(e) => toggle(p, e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} />
              <div class="grow" style={{ flex: '1 1 260px', minWidth: 0 }}>
                <b>{p.workType}</b>
                <div class="mute" style={{ fontSize: 13 }}>{[entName(idx, f), p.court].filter(Boolean).join(' · ')}{p.party && <>{entName(idx, f) || p.court ? ' · ' : ''}<span>الطرف الآخر:</span> {p.party}</>}</div>
                <div class="mute" style={{ fontSize: 13 }}><span>في الشيت:</span> {toArDigits(f.caseNo || '—')} / {toArDigits(f.year || '—')}{f.box ? ` · ${f.box} (${toArDigits(f.no || '')})` : ''}</div>
                {p.clash && <div style={{ fontSize: 13, color: 'var(--bad, #b42318)' }}><span>رقمه</span> {toArDigits(p.clash)} <span>اتكرر في ملف تاني، اكتب رقمه لو عارفه</span></div>}
                {p.ofCase && <div style={{ fontSize: 13, color: 'var(--bad, #b42318)' }}><span>ممكن يكون بتاع قضية:</span> {caseTitle(p.ofCase)} <span>— مش متأشّر</span></div>}
                {bad[f.id] && <div style={{ fontSize: 13, color: 'var(--bad, #b42318)' }}>{bad[f.id]}</div>}
              </div>
              {on(p) && <NoBoxes value={v} why={bad[f.id]} onChange={(x) => { setNums((o) => ({ ...o, [f.id]: x })); setBad((o) => { const n = { ...o }; delete n[f.id]; return n; }); }} />}
            </div>
          );
        })}</div>}
        {busy && <div class="mute">{busy}</div>}
        <div class="acts" style={{ justifyContent: 'flex-start' }}>
          <SureButton cls="btn pri" onClick={go}>{`سجّل المتأشّر (${toArDigits(picked.length)})`}</SureButton>
          <button class="btn" onClick={onClose}>قفل</button>
        </div>
      </div>
    </Modal>
  );
}
