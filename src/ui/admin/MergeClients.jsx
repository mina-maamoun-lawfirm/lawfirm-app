// «شكلهم متكررين»: clients (people or companies) that look like the same one, and merging them without losing anything.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin } from './AdminApp.jsx';
import { Icon, Modal, Combo, run, toast, SureButton } from '../kit.jsx';
import { findDuplicates } from '../../core/merge.js';
import { toArDigits } from '../format.js';

const pairKey = (a, b) => [a, b].sort().join('|');

/** How many records point at each client, to show what moves and to keep the busiest one by default. */
function useLinks() {
  const { rows = [], cases = [], fees = [], poas = [], requests = [] } = useAdmin();
  return useMemo(() => {
    const m = {};
    const add = (id, k) => { if (!id) return; (m[id] ||= { rows: 0, cases: 0, fees: 0, poas: 0, reqs: 0 })[k]++; };
    for (const r of rows) add(r.cc, 'rows');
    for (const c of cases) add(c.cc, 'cases');
    for (const f of fees) add(f.cc, 'fees');
    for (const p of poas) for (const id of p.ccs || []) add(id, 'poas');
    for (const r of requests) add(r.cc, 'reqs');
    return m;
  }, [rows, cases, fees, poas, requests]);
}
const total = (l) => (l ? l.rows + l.cases + l.fees + l.poas + l.reqs : 0);
const linkText = (l) => [['rows', 'حركة'], ['cases', 'قضية'], ['fees', 'أتعاب'], ['poas', 'توكيل'], ['reqs', 'طلب']].filter(([k]) => l?.[k]).map(([k, w]) => `${toArDigits(l[k])} ${w}`).join(' · ') || 'مفيش حاجة مربوطة';

/** The groups that look duplicated (not counting pairs he said are different). */
export function useDuplicates(kind) {
  const { lists, settings } = useAdmin();
  return useMemo(() => {
    const no = new Set(settings.notDupes || []);
    return findDuplicates(lists.entities, lists.officeCc)
      .filter((g) => kind === 'all' || (kind === 'company') === g.company)
      .map((g) => ({ ...g, items: g.items.filter((e, i, a) => a.some((o) => o !== e && !no.has(pairKey(e.id, o.id)))) }))
      .filter((g) => g.items.length > 1);
  }, [lists, settings.notDupes, kind]);
}

/** The button that opens it, with how many groups were found. */
export function DupesButton({ kind = 'all' }) {
  const { can, isOwner } = useAdmin();
  const groups = useDuplicates(kind);
  const [open, setOpen] = useState(false);
  if (!(isOwner || can('settings') || can('clients'))) return null;
  return (<>
    <button class={'btn' + (groups.length ? ' warn' : '')} onClick={() => setOpen(true)}><Icon name="combine" size={17} />{groups.length ? `شكلهم متكررين (${toArDigits(groups.length)})` : 'ادمج اسمين'}</button>
    {open && <MergeModal kind={kind} onClose={() => setOpen(false)} />}
  </>);
}

function MergeModal({ kind, onClose }) {
  const { lists, settings, db } = useAdmin();
  const groups = useDuplicates(kind);
  const links = useLinks();
  const [busy, setBusy] = useState('');
  const [manual, setManual] = useState({ keep: '', from: '' });
  const merge = async (keep, froms, label) => {
    setBusy(label);
    const ok = await run(async () => {
      const failed = [];
      for (const f of froms) { const r = await db.mergeClients(keep, f, () => {}); failed.push(...(r?.failed || [])); }
      if (failed.length) toast('اتدمجوا، بس فيه حاجات ما اتنقلتش: ' + [...new Set(failed)].join('، '));
    }, 'اتدمجوا');
    setBusy('');
    return ok;
  };
  const notSame = (ids) => run(() => {
    const keys = []; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) keys.push(pairKey(ids[i], ids[j]));
    return db.saveSettings({ notDupes: [...new Set([...(settings.notDupes || []), ...keys])] });
  }, 'تمام، مش هيظهروا تاني');
  const opts = lists.entities.filter((e) => e.id !== lists.officeCc && !e.mergedInto && (kind === 'all' || (kind === 'company') === (e.type === 'company')));
  return (
    <Modal title={kind === 'company' ? 'شركات شكلها متكررة' : kind === 'person' ? 'أشخاص شكلهم متكررين' : 'موكلين شكلهم متكررين'} icon={<Icon name="combine" />} onClose={onClose} wide>
      <div class="alert"><Icon name="info" /><span>اختار الاسم اللي يفضل، والباقي يندمج فيه: القضايا والجلسات والأتعاب والطلبات والتوكيلات والأرشيف والمحضرين وحساب تطبيق الموكل والتليفون وملف الشركة بيتنقلوا عليه، وحركات الفلوس كلها (حتى السنين المقفولة) بتتحسب عليه. الاسم التاني بيفضل محفوظ كاسم قديم ليه، فمفيش حاجة بتضيع.</span></div>
      {!groups.length ? <div class="alert green"><Icon name="circle-check" />البرنامج ما لقاش أسامي شكلها متكررة. لو انت شايف اسمين لنفس الموكل، اختارهم تحت في «ادمج اسمين بإيدك».</div>
        : <div class="list">{groups.map((g) => <Group key={g.items.map((x) => x.id).join()} g={g} links={links} busy={busy} onMerge={merge} onNotSame={notSame} />)}</div>}
      <section class="card form" style={{ marginTop: 12 }}>
        <h3 class="sh"><Icon name="hand" />ادمج اسمين بإيدك</h3>
        <div class="mute" style={{ fontSize: 13 }}>لو فيه اسمين لنفس الموكل والبرنامج ما لقاهمش.</div>
        <div class="f2">
          <div><div class="mute" style={{ fontSize: 13, marginBottom: 4 }}>الاسم اللي يفضل</div><Combo value={manual.keep} onChange={(v) => setManual({ ...manual, keep: v })} options={opts.filter((e) => !e.off)} render={(e) => e.name} /></div>
          <div><div class="mute" style={{ fontSize: 13, marginBottom: 4 }}>الاسم اللي يندمج فيه</div><Combo value={manual.from} onChange={(v) => setManual({ ...manual, from: v })} options={opts.filter((e) => e.id !== manual.keep)} render={(e) => e.name} /></div>
        </div>
        {manual.keep && manual.from && <div class="mute" style={{ fontSize: 13 }}>«{lists.entities.find((e) => e.id === manual.from)?.name}»: {linkText(links[manual.from])} — هيتنقلوا على «{lists.entities.find((e) => e.id === manual.keep)?.name}».</div>}
        <div><SureButton cls="btn pri" armed="دوس تاني علشان يتدمجوا" onClick={async () => { if (!manual.keep || !manual.from || manual.keep === manual.from) return toast('اختار اسمين مختلفين'); if (await merge(manual.keep, [manual.from], 'manual')) setManual({ keep: '', from: '' }); }}>{busy === 'manual' ? 'بيدمج…' : 'ادمجهم'}</SureButton></div>
      </section>
      <div class="acts"><button class="btn" onClick={onClose}>قفل</button></div>
    </Modal>
  );
}

function Group({ g, links, busy, onMerge, onNotSame }) {
  const ids = g.items.map((x) => x.id);
  const best = [...g.items].sort((a, b) => total(links[b.id]) - total(links[a.id]) || b.name.length - a.name.length)[0].id;
  const [keep, setKeep] = useState(best);
  const [pick, setPick] = useState(() => new Set(ids.filter((x) => x !== best)));
  const label = ids.join();
  const froms = ids.filter((x) => x !== keep && pick.has(x));
  return (
    <section class="card" style={{ display: 'grid', gap: 8 }}>
      <b><Icon name={g.company ? 'building-2' : 'user-round'} size={17} /> {g.company ? 'شركة' : 'شخص'} — {toArDigits(g.items.length)} أسامي</b>
      {g.items.map((e) => (
        <div key={e.id} class="row" style={{ gap: 10, alignItems: 'flex-start', flexWrap: 'nowrap', padding: '6px 0', borderTop: '1px solid var(--line)' }}>
          <label class="row fixed" style={{ gap: 6 }} title="ده اللي يفضل"><input type="radio" name={'k' + label} checked={keep === e.id} onChange={() => setKeep(e.id)} style={{ width: 20, minHeight: 20 }} /><span class="mute" style={{ fontSize: 12 }}>يفضل</span></label>
          <span style={{ flex: 1, minWidth: 0 }}><b>{e.name}</b>{e.review && <span class="tag amber" style={{ marginInlineStart: 6 }}>مستني مراجعة</span>}<br /><small class="mute">{linkText(links[e.id])}</small></span>
          {keep !== e.id && <label class="row fixed" style={{ gap: 6 }}><input type="checkbox" checked={pick.has(e.id)} onChange={(ev) => { const n = new Set(pick); ev.target.checked ? n.add(e.id) : n.delete(e.id); setPick(n); }} style={{ width: 20, minHeight: 20 }} /><span style={{ fontSize: 13 }}>يندمج</span></label>}
        </div>
      ))}
      <div class="row" style={{ gap: 8 }}>
        <SureButton cls="btn pri" armed="دوس تاني علشان يتدمجوا" onClick={() => (froms.length ? onMerge(keep, froms, label) : toast('علّم على اللي يندمج'))}>{busy === label ? 'بيدمج…' : `ادمج ${toArDigits(froms.length)} في «${g.items.find((x) => x.id === keep)?.name}»`}</SureButton>
        <button class="btn" onClick={() => onNotSame(ids)}>دول مش نفس الشخص</button>
      </div>
    </section>
  );
}
