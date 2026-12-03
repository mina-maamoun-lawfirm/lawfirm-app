// Settings → القوايم القانونية: courts and their circuits, capacities, case kinds, degrees, decisions.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin } from './AdminApp.jsx';
import { Modal, Icon, run, toast, SureButton } from '../kit.jsx';
import { toArDigits, fmtDate, today } from '../format.js';
import { loose } from '../../core/lists.js';
import { legalLists, pendingCourts, pendingBodies, pendingCircuits, currentCircuit, findCourt, withCourt, SPECIAL } from '../../core/legal.js';
import { caseStatus, caseTitle } from '../../core/cases.js';
import { stepLines, parseSteps } from '../../core/lawyerSessions.js';

/** Work types as the editor holds them: one text line per step, «step: paper، paper». */
const forEdit = (wts) => (wts || []).map((t) => ({ name: t.name, steps: stepLines(t) }));

const nid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/** A simple editable list of words (kinds, degrees, decisions). */
function Words({ items, onChange, fixed = [] }) {
  const [v, setV] = useState('');
  const add = () => { const n = v.trim(); if (!n) return; if (items.some((x) => loose(x) === loose(n)) || fixed.some((x) => loose(x) === loose(n))) return toast('موجودة قبل كده'); onChange([...items, n]); setV(''); };
  const move = (i, d) => { const a = [...items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange(a); };
  return (<>
    <div class="row" style={{ gap: 6 }}>
      {items.map((x, i) => <span key={x + i} class="tag" style={{ display: 'inline-flex', gap: 4, alignItems: 'center', padding: '4px 8px' }}>
        <button class="lnk" title="قبلها" onClick={() => move(i, -1)}>‹</button>{x}<button class="lnk" title="بعدها" onClick={() => move(i, 1)}>›</button>
        <button class="lnk bad" title="شيل" onClick={() => onChange(items.filter((_, j) => j !== i))}>×</button></span>)}
      {fixed.map((x) => <span key={x} class="tag green" title="ثابتة: البرنامج بيتصرف على أساسها">{x}</span>)}
    </div>
    <div class="row" style={{ gap: 6, marginTop: 6 }}><input value={v} onInput={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="اكتب واضغط إضافة" style={{ maxWidth: 320 }} /><button class="btn sm" onClick={add}>إضافة</button></div>
  </>);
}

export function LegalLists() {
  const { settings, db, cases = [], sessions = [], idx, can } = useAdmin();
  const L0 = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const [L, setL] = useState(() => JSON.parse(JSON.stringify({ courts: L0.courts, roles: L0.roles, kinds: L0.kinds, degrees: L0.degrees, decisions: L0.decisions, bodies: L0.bodies, workTypes: forEdit(L0.workTypes) })));
  const [open, setOpen] = useState(null), [show, setShow] = useState(null), [q, setQ] = useState('');
  const [nc, setNc] = useState('');
  const dirty = JSON.stringify(L) !== JSON.stringify({ courts: L0.courts, roles: L0.roles, kinds: L0.kinds, degrees: L0.degrees, decisions: L0.decisions, bodies: L0.bodies, workTypes: forEdit(L0.workTypes) }) || !L0.saved;
  const save = () => {
    const courts = L.courts.filter((c) => c.name.trim()).map((c) => ({ ...c, name: c.name.trim(), bailiffs: (c.bailiffs || []).filter((b) => b.name.trim()).map((b) => ({ ...b, name: b.name.trim() })), circuits: c.circuits.filter((d) => d.name.trim()).map((d) => ({ ...d, name: d.name.trim(), desc: (d.desc || '').trim() })) }));
    const names = courts.map((c) => loose(c.name)); if (new Set(names).size !== names.length) return toast('فيه محكمة مكتوبة مرتين');
    for (const c of courts) { const n = c.circuits.map((d) => loose(d.name)); if (new Set(n).size !== n.length) return toast(`فيه دايرة مكررة في ${c.name}`); }
    for (const c of courts) { const n = c.bailiffs.map((b) => loose(b.name)); if (new Set(n).size !== n.length) return toast(`فيه قلم محضرين مكرر في ${c.name}`); }
    return run(() => db.saveSettings({ legal: { ...L, courts, roles: L.roles.filter((r) => r.name.trim()), workTypes: L.workTypes.filter((t) => t.name.trim()).map((t) => { const { steps, docs } = parseSteps(t.steps || []); return { name: t.name.trim(), steps, ...(Object.keys(docs).length ? { docs } : {}) }; }) } }), 'اتحفظت القوايم القانونية');
  };

  // how many active cases sit in each court / circuit now
  const byCase = useMemo(() => { const m = {}; for (const s of sessions) (m[s.caseId] ||= []).push(s); return m; }, [sessions]);
  const active = useMemo(() => cases.filter((c) => !c.pending && caseStatus(c, byCase[c.id] || []) !== 'closed').map((c) => ({ c, cir: currentCircuit(c, byCase[c.id] || []) })), [cases, byCase]);
  const inCourt = (ct) => active.filter((x) => loose(x.c.court) === loose(ct.name));
  const inCircuit = (ct, d) => inCourt(ct).filter((x) => loose(x.cir) === loose(d.name));

  const pend = pendingCourts(L0, cases);
  const pendB = pendingBodies(L0, cases), pendC = pendingCircuits(L0, cases);
  const setCourt = (id, f) => setL((x) => ({ ...x, courts: x.courts.map((c) => (c.id === id ? f(c) : c)) }));
  const k = loose(q);
  const courts = L.courts.filter((c) => !k || loose(c.name).includes(k) || c.circuits.some((d) => loose(d.name + d.desc).includes(k)) || (c.bailiffs || []).some((b) => loose(b.name).includes(k)));

  return (<>
    {pend.length > 0 && <section class="card" style={{ border: '2px solid #ef9f27' }}>
      <h3><Icon name="landmark" />محاكم ضافها المحامين ومستنية اعتمادك</h3>
      {pend.map((p) => <PendingCourt key={p.name} p={p} courts={L0.courts} />)}
    </section>}

    {(pendB.length > 0 || pendC.length > 0) && <section class="card" style={{ border: '2px solid #ef9f27' }}>
      <h3><Icon name="inbox" />دوائر وجهات ضافها المحامين ومستنية اعتمادك</h3>
      {pendC.map((p) => <PendingCircuit key={p.court + p.name} p={p} />)}
      {pendB.map((p) => <PendingBody key={p.name} p={p} bodies={L0.bodies} />)}
    </section>}
    <section class="card form">
      <h3><Icon name="landmark" />المحاكم والدوائر</h3>
      <div class="row" style={{ gap: 8 }}>
        <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بمحكمة أو دايرة" style={{ flex: 1, minWidth: 200 }} />
        <input value={nc} onInput={(e) => setNc(e.target.value)} placeholder="محكمة جديدة" style={{ flex: 1, minWidth: 200 }} />
        <button class="btn" onClick={() => { const n = nc.trim(); if (!n) return; if (findCourt(L.courts, n)) return toast('المحكمة دي موجودة'); setL((x) => ({ ...x, courts: [...x.courts, { id: nid('c'), name: n, circuits: [] }] })); setNc(''); }}>+ محكمة</button>
      </div>
      {!courts.length && <div class="mute">مفيش محاكم لسه</div>}
      {courts.map((ct) => { const n = inCourt(ct).length; const isOpen = open === ct.id || !!k; return (
        <div key={ct.id} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 8 }}>
          <div class="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
            <button class="lnk fixed" onClick={() => setOpen(isOpen && !k ? null : ct.id)}><Icon name={isOpen ? 'chevron-down' : 'chevron-left'} /></button>
            <input value={ct.name} onInput={(e) => setCourt(ct.id, (c) => ({ ...c, name: e.target.value }))} style={{ fontWeight: 700 }} />
            <span class="mute fixed" style={{ fontSize: 13 }}>{toArDigits(ct.circuits.length)} دايرة{(ct.bailiffs || []).length > 0 && ` · ${toArDigits(ct.bailiffs.length)} قلم محضرين`}</span>
            <button class="btn sm fixed" disabled={!n} onClick={() => setShow({ title: ct.name, list: inCourt(ct) })}>{toArDigits(n)} قضية</button>
            <SureButton cls="btn sm bad fixed" onClick={() => setL((x) => ({ ...x, courts: x.courts.filter((c) => c.id !== ct.id) }))}>شيل</SureButton>
          </div>
          {isOpen && <div style={{ paddingInlineStart: 30, display: 'grid', gap: 6, marginTop: 6 }}>
            {ct.circuits.map((d) => { const m = inCircuit(ct, d).length; return (
              <div key={d.id} class="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <span class="mute fixed">دايرة</span>
                <input value={d.name} onInput={(e) => setCourt(ct.id, (c) => ({ ...c, circuits: c.circuits.map((y) => (y.id === d.id ? { ...y, name: e.target.value } : y)) }))} style={{ maxWidth: 110 }} />
                <input value={d.desc || ''} onInput={(e) => setCourt(ct.id, (c) => ({ ...c, circuits: c.circuits.map((y) => (y.id === d.id ? { ...y, desc: e.target.value } : y)) }))} placeholder="وصف (اختياري)، مثلًا: عمال" />
                <button class="btn sm fixed" disabled={!m} onClick={() => setShow({ title: `${ct.name} — دائرة ${d.name}`, list: inCircuit(ct, d) })}>{toArDigits(m)} قضية</button>
                <button class="btn sm bad fixed" onClick={() => setCourt(ct.id, (c) => ({ ...c, circuits: c.circuits.filter((y) => y.id !== d.id) }))}>×</button>
              </div>); })}
            <div><button class="btn sm" onClick={() => setCourt(ct.id, (c) => ({ ...c, circuits: [...c.circuits, { id: nid('d'), name: '', desc: '' }] }))}>+ دايرة</button></div>
            <div class="mute" style={{ fontSize: 13, marginTop: 6 }}>أقلام المحضرين اللي تابعة للمحكمة دي (بتظهر في «ورقة المحضرين» لما تختار المحكمة)</div>
            {(ct.bailiffs || []).map((b) => (
              <div key={b.id} class="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <span class="mute fixed">قلم</span>
                <input value={b.name} onInput={(e) => setCourt(ct.id, (c) => ({ ...c, bailiffs: (c.bailiffs || []).map((y) => (y.id === b.id ? { ...y, name: e.target.value } : y)) }))} placeholder="مثلًا: محضرين النزهة" />
                <button class="btn sm bad fixed" onClick={() => setCourt(ct.id, (c) => ({ ...c, bailiffs: (c.bailiffs || []).filter((y) => y.id !== b.id) }))}>×</button>
              </div>))}
            <div><button class="btn sm" onClick={() => setCourt(ct.id, (c) => ({ ...c, bailiffs: [...(c.bailiffs || []), { id: nid('b'), name: '' }] }))}>+ قلم محضرين</button></div>
          </div>}
        </div>); })}
    </section>

    <section class="card form">
      <h3><Icon name="users" />الصفات وعكسها</h3>
      <div class="mute" style={{ fontSize: 13 }}>لما تختار صفة الموكل، صفة الخصم بتتكتب لوحدها من العمود التاني (وتقدر تغيّرها في القضية).</div>
      {L.roles.map((r, i) => <div key={i} class="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        <input value={r.name} onInput={(e) => setL((x) => ({ ...x, roles: x.roles.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) }))} placeholder="صفة الموكل" />
        <span class="fixed">↔</span>
        <input value={r.opp} onInput={(e) => setL((x) => ({ ...x, roles: x.roles.map((y, j) => (j === i ? { ...y, opp: e.target.value } : y)) }))} placeholder="صفة الخصم" />
        <button class="btn sm bad fixed" onClick={() => setL((x) => ({ ...x, roles: x.roles.filter((_, j) => j !== i) }))}>×</button>
      </div>)}
      <div><button class="btn sm" onClick={() => setL((x) => ({ ...x, roles: [...x.roles, { name: '', opp: '' }] }))}>+ صفة</button></div>
    </section>

    <section class="card form"><h3><Icon name="building-2" />الجهات الإدارية</h3>
      <div class="mute" style={{ fontSize: 13 }}>الجهات اللي بيتعمل عندها شغل إداري (الشهر العقاري، السجل التجاري، الضرائب…).</div>
      <Words items={L.bodies} onChange={(v) => setL((x) => ({ ...x, bodies: v }))} />
    </section>
    <section class="card form"><h3><Icon name="list-checks" />أنواع الأعمال الإدارية وخطواتها</h3>
      <div class="mute" style={{ fontSize: 13 }}>كل نوع ليه خطوات ثابتة بالترتيب (كل خطوة في سطر). المحامي بيعلّم على الخطوة لما تخلص، فتعرف كل عمل واقف فين. ولو الخطوة محتاجة أوراق اكتبها بعد نقطتين بفاصلة، مثلًا: «تقديم الطلب: صورة البطاقة، عقد التأسيس» — والمحامي بيعلّم على كل ورقة اتسلّمت.</div>
      {L.workTypes.map((t, i) => <div key={i} class="row" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <input value={t.name} onInput={(e) => setL((x) => ({ ...x, workTypes: x.workTypes.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) }))} placeholder="نوع العمل" style={{ maxWidth: 280 }} />
        <textarea rows={Math.max(2, (t.steps || []).length)} value={(t.steps || []).join('\n')} onInput={(e) => setL((x) => ({ ...x, workTypes: x.workTypes.map((y, j) => (j === i ? { ...y, steps: e.target.value.split('\n') } : y)) }))} placeholder={"الخطوات، كل خطوة في سطر\nولو الخطوة ليها أوراق مطلوبة: الخطوة: ورقة، ورقة"} />
        <button class="btn sm bad fixed" onClick={() => setL((x) => ({ ...x, workTypes: x.workTypes.filter((_, j) => j !== i) }))}>×</button>
      </div>)}
      <div><button class="btn sm" onClick={() => setL((x) => ({ ...x, workTypes: [...x.workTypes, { name: '', steps: [] }] }))}>+ نوع عمل</button></div>
    </section>
    <section class="card form"><h3><Icon name="folder" />أنواع القضايا</h3><Words items={L.kinds} onChange={(v) => setL((x) => ({ ...x, kinds: v }))} /></section>
    <section class="card form"><h3><Icon name="layers" />درجات التقاضي</h3><Words items={L.degrees} onChange={(v) => setL((x) => ({ ...x, degrees: v }))} /></section>
    <section class="card form"><h3><Icon name="gavel" />قرارات الجلسات</h3>
      <div class="mute" style={{ fontSize: 13 }}>القرارات الخضرا ثابتة لأن البرنامج بيتصرف على أساسها (الحكم بيحسب ميعاد الطعن، والشطب ميعاد التجديد، والإحالة بتنقل القضية لدايرة تانية).</div>
      <Words items={L.decisions} fixed={SPECIAL} onChange={(v) => setL((x) => ({ ...x, decisions: v }))} />
    </section>

    {can('settings') && <div class="acts" style={{ position: 'sticky', bottom: 0, background: 'var(--bg)', padding: '8px 0' }}>
      <button class="btn pri" disabled={!dirty} onClick={save}>حفظ القوايم القانونية</button>
      {!L0.saved && <span class="mute" style={{ fontSize: 13 }}>دي المحاكم والدوائر اللي لقيتها في القضايا الموجودة. راجعها واحفظ.</span>}
    </div>}
    {show && <Modal title={show.title} onClose={() => setShow(null)} wide>
      {show.list.map(({ c, cir }) => <div key={c.id} class="act"><span><b>{caseTitle(c)}</b> · {idx.ent[c.cc]?.name} ضد {c.opponent || '—'}</span><small class="mute">دائرة {cir || '—'}</small></div>)}
    </Modal>}
  </>);
}

/** A court a lawyer typed that isn't in the list: add it, or replace it on its cases with the right one. */
function PendingCourt({ p, courts }) {
  const { db, settings } = useAdmin();
  const [to, setTo] = useState('');
  const approve = () => run(async () => {
    const L = legalLists(settings);
    await db.saveSettings({ legal: { ...(settings.legal || {}), courts: [...L.courts, { id: nid('c'), name: p.name, circuits: [] }], roles: L.roles, kinds: L.kinds, degrees: L.degrees, decisions: L.decisions } });
  }, 'اتضافت للمحاكم');
  const replace = () => { if (!to) return toast('اختار المحكمة الصح'); return run(async () => { for (const c of p.cases) await db.saveCase({ ...c, court: to }); }, 'اتصلّحت في القضايا'); };
  return (
    <div class="act" style={{ flexWrap: 'wrap' }}>
      <span><b>{p.name}</b> <small class="mute">· {toArDigits(p.cases.length)} قضية</small></span>
      <span class="row" style={{ gap: 6 }}>
        <button class="btn sm ok" onClick={approve}>اعتمدها</button>
        <select value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 'auto', minHeight: 34 }}><option value="">أو استبدلها بـ…</option>{courts.map((c) => <option value={c.name}>{c.name}</option>)}</select>
        {to && <button class="btn sm" onClick={replace}>استبدل</button>}
      </span>
    </div>
  );
}

function PendingCircuit({ p }) {
  const { db, settings } = useAdmin();
  const [to, setTo] = useState('');
  const L = legalLists(settings);
  const ct = findCourt(L.courts, p.court);
  const approve = () => run(() => db.saveSettings({ legal: { ...(settings.legal || {}), courts: withCourt(L.courts, p.court, p.name) } }), 'اتضافت للدوائر');
  const replace = () => { if (!to) return toast('اختار الدايرة الصح'); return run(async () => { for (const c of p.cases) await db.saveCase({ ...c, circuit: to }); }, 'اتصلّحت في القضايا'); };
  return (
    <div class="act" style={{ flexWrap: 'wrap' }}>
      <span>دائرة <b>{p.name}</b> — {p.court} <small class="mute">· {toArDigits(p.cases.length)} قضية</small></span>
      <span class="row" style={{ gap: 6 }}>
        <button class="btn sm ok" onClick={approve}>اعتمدها</button>
        <select value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 'auto', minHeight: 34 }}><option value="">أو استبدلها بـ…</option>{(ct?.circuits || []).map((d) => <option value={d.name}>{d.name}{d.desc ? ` (${d.desc})` : ''}</option>)}</select>
        {to && <button class="btn sm" onClick={replace}>استبدل</button>}
      </span>
    </div>
  );
}
function PendingBody({ p, bodies }) {
  const { db, settings } = useAdmin();
  const [to, setTo] = useState('');
  const approve = () => run(() => db.saveSettings({ legal: { ...(settings.legal || {}), bodies: [...legalLists(settings).bodies, p.name] } }), 'اتضافت للجهات');
  const replace = () => { if (!to) return toast('اختار الجهة الصح'); return run(async () => { for (const c of p.cases) await db.saveCase({ ...c, court: to }); }, 'اتصلّحت في الأعمال'); };
  return (
    <div class="act" style={{ flexWrap: 'wrap' }}>
      <span>جهة <b>{p.name}</b> <small class="mute">· {toArDigits(p.cases.length)} عمل</small></span>
      <span class="row" style={{ gap: 6 }}>
        <button class="btn sm ok" onClick={approve}>اعتمدها</button>
        <select value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 'auto', minHeight: 34 }}><option value="">أو استبدلها بـ…</option>{bodies.map((b) => <option value={b}>{b}</option>)}</select>
        {to && <button class="btn sm" onClick={replace}>استبدل</button>}
      </span>
    </div>
  );
}
