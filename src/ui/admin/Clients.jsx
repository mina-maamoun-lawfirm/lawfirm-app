import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Icon, Empty, run, toast, Combo, SureButton } from '../kit.jsx';
import { ArchiveTable, ArchiveModal, PoaTable, PoaModal, archSettings } from '../ArchiveParts.jsx';
import { boxStats, clientIssues, suggestSame, officeLike, isCompany } from '../../core/archive.js';
import { caseStatus, caseTitle } from '../../core/cases.js';
import { money2, toArDigits, today } from '../format.js';
import { loose, ENT_TYPES } from '../../core/lists.js';
import { StatementModal } from './Holders.jsx';
import { ClientSheetPanel } from './Statements.jsx';
import { printStatement, sheetFromAoA, saveWorkbook } from './common.jsx';
import { openExternal, reveal, isAndroid } from '../platform.js';
import { statement } from '../../core/calc.js';

export function waPhone(p) {
  let d = String(p || '').replace(/[٠-٩]/g, (x) => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '20' + d.slice(1);
  if (d.length === 10 && d.startsWith('1')) d = '20' + d;
  return d;
}

export const statementMessage = (ent, st, period, settings) => {
  const bal = st.closing;
  return `السيد/ ${ent.name}\nتحية طيبة وبعد،\nمرفق كشف حساب المصروفات ${period}.\nإجمالي المصروفات: ${money2(st.totalOut)} جنيه\nإجمالي المسدد: ${money2(st.totalIn)} جنيه\n${bal < 0 ? 'المستحق للمكتب' : 'الرصيد لصالحكم'}: ${money2(Math.abs(bal))} جنيه\n\n${settings.office?.name || 'مكتب مينا للاستشارات القانونية'}`;
};
/** Makes the PDF (desktop), opens its folder and opens WhatsApp with the message (on the client's number if known). */
export async function sendStatementWa({ ent, phone, st, period, settings, idx, sub = '' }) {
  const p = waPhone(phone);
  const title = `كشف حساب ${ent.name}`;
  const file = isAndroid ? null : await printStatement({ office: { ...settings.office, color: settings.theme?.primary }, title, period, st, idx }, `${title} ${today()}.pdf`, { open: false, sub });
  const text = encodeURIComponent(statementMessage(ent, st, period, settings));
  // no phone saved: WhatsApp opens and lets you pick the client from your contacts
  const url = isAndroid ? `https://api.whatsapp.com/send?${p ? `phone=${p}&` : ''}text=${text}` : `whatsapp://send?${p ? `phone=${p}&` : ''}text=${text}`;
  if (file) reveal(file);
  openExternal(url);
  toast(p ? (file ? 'اتفتح واتساب على رقم الموكل، واسحب ملف الـPDF من الفولدر اللي اتفتح للشات' : 'اتفتح واتساب') : (file ? 'اختار الموكل من واتساب، وبعدين اسحب ملف الـPDF للشات' : 'اختار الموكل من واتساب'));
}

/** Opens WhatsApp with a ready message (on the client's number when known). */
export function openWhatsApp(phone, text) {
  const p = waPhone(phone), t = encodeURIComponent(text);
  openExternal(isAndroid ? `https://api.whatsapp.com/send?${p ? `phone=${p}&` : ''}text=${t}` : `whatsapp://send?${p ? `phone=${p}&` : ''}text=${t}`);
}

/** Missing data per client; «urgent» = clients with running cases/works. */
export function useClientIssues() {
  const { lists, phones = {}, poas = [], cases = [], sessions = [] } = useAdmin();
  return useMemo(() => {
    const ss = {}; for (const x of sessions) (ss[x.caseId] ||= []).push(x);
    const active = {};
    for (const c of cases) if (!c.pending && caseStatus(c, ss[c.id] || []) !== 'closed') (active[c.cc] ||= []).push({ title: caseTitle(c), poa: c.poa, poaId: c.poaId });
    const byId = {}; let urgent = 0;
    for (const e of lists.entities) {
      if (e.off) continue;
      const iss = clientIssues(e, { phone: phones[e.id], poas, active: active[e.id] || [] });
      if (iss.length) { byId[e.id] = iss; if (active[e.id]) urgent++; }
    }
    return { byId, active, urgent };
  }, [lists, phones, poas, cases, sessions]);
}

export function Clients() {
  const A = useAdmin();
  const { lists, calc, phones, can, db } = A;
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [neg, setNeg] = useState(false), [miss, setMiss] = useLocalMiss();
  const [open, setOpen] = useState(() => { try { const id = sessionStorage.getItem('lf.openClient'); sessionStorage.removeItem('lf.openClient'); return id || null; } catch { return null; } });
  const issues = useClientIssues();
  const [add, setAdd] = useState(false);
  const list = useMemo(() => {
    if (!calc) return [];
    const k = loose(q);
    return lists.entities.filter((e) => (!type || e.type === type) && (!k || loose(e.name).includes(k) || (phones[e.id] || '').includes(q)) && (!neg || (calc.b.ccs[e.id] || 0) < 0) && (!miss || (issues.byId[e.id] && (miss === 'all' || issues.active[e.id]))) && (!e.off || calc.b.ccs[e.id]))
      .map((e) => ({ e, bal: calc.b.ccs[e.id] || 0, out: calc.b.ccOut[e.id] || 0, inn: calc.b.ccIn[e.id] || 0 }))
      .sort((a, b) => a.bal - b.bal);
  }, [lists, calc, q, type, neg, phones, miss, issues]);
  if (!calc) return <><Top title="الموكلين" /><div class="page"><Empty>جاري التحميل…</Empty></div></>;
  const exportBalances = () => saveWorkbook([['أرصدة الموكلين', sheetFromAoA([['م', 'الموكل / الشركة', 'النوع', 'التليفون', 'إجمالي المصروفات', 'إجمالي السداد', 'الرصيد'], ...list.map((x, i) => [i + 1, x.e.name, ENT_TYPES[x.e.type], phones[x.e.id] || '', x.out, x.inn, x.bal])], [5, 40, 8, 14, 16, 16, 14])]], `أرصدة الموكلين ${today()}.xlsx`);
  return (
    <>
      <Top title="الموكلين والشركات">
        <button class="btn" onClick={exportBalances}><Icon name="file-spreadsheet" />أرصدة إكسيل</button>
        {can('settings') && <button class="btn pri" onClick={() => setAdd(true)}><Icon name="user-plus" />موكل جديد</button>}
      </Top>
      <div class="page">
        <PendingClients />
        <ReviewLinks />
        <div class="card row">
          <input placeholder="دوّر بالاسم أو التليفون" value={q} onInput={(e) => setQ(e.target.value)} style={{ flex: '2 1 240px' }} />
          <div class="seg fixed"><button aria-pressed={!type} onClick={() => setType('')}>الكل</button><button aria-pressed={type === 'person'} onClick={() => setType('person')}>أشخاص</button><button aria-pressed={type === 'company'} onClick={() => setType('company')}>شركات</button></div>
          <label class="fixed row" style={{ gap: 6 }}><input type="checkbox" checked={neg} onChange={(e) => setNeg(e.target.checked)} style={{ width: 20, minHeight: 20 }} />عليهم فلوس بس</label>
          <select class="fixed" value={miss} onChange={(e) => setMiss(e.target.value)} style={{ width: 'auto' }}><option value="">كل الموكلين</option><option value="active">بياناتهم ناقصة وعندهم قضايا شغالة ({toArDigits(issues.urgent)})</option><option value="all">كل اللي بياناتهم ناقصة</option></select>
        </div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>الموكل / الشركة</th><th>التليفون</th><th class="n">المصروفات</th><th class="n">المسدد</th><th class="n">الرصيد</th></tr></thead>
            <tbody>{list.map(({ e, bal, out, inn }) => (
              <tr key={e.id} class="click" onClick={() => setOpen(e.id)}>
                <td><span class="cell-main"><span class="tag">{ENT_TYPES[e.type]}</span>{e.name}{issues.byId[e.id] && <span title={issues.byId[e.id].join(' · ')} style={{ color: '#d97706', marginInlineStart: 6 }}><Icon name="triangle-alert" size={15} /></span>}</span>{miss && issues.byId[e.id] && <small class="mute" style={{ display: 'block' }}>{issues.byId[e.id].join(' · ')}</small>}</td>
                <td class="num">{phones[e.id] || <span class="mute">—</span>}</td>
                <td class="n"><Money v={out} /></td><td class="n"><Money v={inn} /></td>
                <td class="n"><b><Money v={bal} sign /></b></td>
              </tr>))}
            </tbody>
          </table>
        </div>
        <div class="mute" style={{ fontSize: 13 }}>الرصيد بالسالب = الموكل عليه فلوس للمكتب. بالموجب = ليه رصيد مدفوع مقدم.</div>
      </div>
      {open && <ClientStatement id={open} onClose={() => setOpen(null)} />}
      {add && <AddClient onClose={() => setAdd(false)} />}
    </>
  );
}

function ClientStatement({ id, onClose }) {
  const { idx, phones, db, can, poas = [], archive = [], boxes = [], cases = [], lists, settings, user } = useAdmin();
  const [phone, setPhone] = useState(phones[id] || '');
  const [tab, setTab] = useState('stmt');
  const [openP, setOpenP] = useState(null), [openF, setOpenF] = useState(null);
  const setType = (t) => run(() => db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === id ? { ...x, type: t } : x)) })), t === 'company' ? 'اتحول لشركة: مش مطلوب تليفون ولا اسم رباعي' : 'اتحول لشخص');
  const savePhone = () => run(() => db.savePhones({ ...phones, [id]: phone.trim() }), 'اتحفظ التليفون');
  const myPoas = poas.filter((p) => (p.ccs || []).includes(id));
  const myFiles = archive.filter((f) => f.cc === id);
  const stats = boxStats(boxes, archive);
  const iss = useClientIssues().byId[id] || [];
  return (
    <Modal title={idx.ent[id]?.name} onClose={onClose} wide>
      {iss.length > 0 && <div class="alert amber" style={{ marginBottom: 8 }}><Icon name="triangle-alert" /><span><b>بيانات ناقصة:</b> {iss.join(' · ')}</span></div>}
      <div class="row" style={{ gap: 8, marginBottom: 10, justifyContent: 'space-between' }}>
        <div class="seg" style={{ flex: 'none', flexWrap: 'nowrap' }}>{[['stmt', 'كشف الحساب'], ['poa', `التوكيلات (${toArDigits(myPoas.length)})`], ['arch', `ملفات الحفظ (${toArDigits(myFiles.length)})`]].map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
        {(can('clients') || can('settings')) && idx.ent[id] && idx.ent[id].type !== 'office' && <div class="seg" title="النوع" style={{ flex: 'none', flexWrap: 'nowrap' }}>{[['person', 'شخص'], ['company', 'شركة']].map(([t, l]) => <button key={t} aria-pressed={(isCompany(idx.ent[id]) ? 'company' : 'person') === t} onClick={() => setType(t)}>{l}</button>)}</div>}
        {(can('settings') || can('reports')) && <span class="row" style={{ gap: 6 }}><input value={phone} onInput={(e) => setPhone(e.target.value)} placeholder={isCompany(idx.ent[id]) ? 'تليفون (اختياري)' : 'تليفون الموكل (للواتساب)'} style={{ width: 170 }} inputmode="tel" /><button class="btn sm" onClick={savePhone}>حفظ</button></span>}
      </div>
      {tab === 'stmt' && <ClientSheetPanel cc={id} />}
      {tab === 'poa' && <>{(can('cases') || can('clients')) && <button class="btn sm" onClick={() => setOpenP({ ccs: [id] })}><Icon name="plus" />توكيل جديد</button>}<PoaTable poas={myPoas} idx={idx} onOpen={(can('cases') || can('clients')) ? setOpenP : null} /></>}
      {tab === 'arch' && <>{can('cases') && <button class="btn sm" onClick={() => setOpenF({ cc: id })}><Icon name="plus" />ملف حفظ جديد</button>}<ArchiveTable files={myFiles} idx={idx} onOpen={can('cases') ? setOpenF : null} /></>}
      {openP && <PoaModal p0={openP.id ? openP : { ...openP, id: undefined }} poas={poas} entities={lists.entities} cases={cases} settings={settings} db={db} by={user.uid} onClose={() => setOpenP(null)} />}
      {openF && <ArchiveModal f0={openF.id ? openF : { ...openF }} files={archive} boxes={stats} entities={lists.entities} settings={settings} db={db} by={user.uid} idx={idx} onClose={() => setOpenF(null)} />}
    </Modal>
  );
}

/** Clients added by the sheet imports: keep them as they are, or merge into the right client.
 *  Next to each name: «maybe the same as …» with a one-tap merge. */
function ReviewLinks() {
  const { lists, db, can, poas = [], archive = [], cases = [], phones, calc, me } = useAdmin();
  const [to, setTo] = useState({}), [busy, setBusy] = useState(false);
  const list = lists.entities.filter((e) => e.review);
  const sugg = useMemo(() => Object.fromEntries(list.map((e) => [e.id, suggestSame(e, lists.entities)]).filter(([, x]) => x)), [lists]);
  if (!list.length || !(can('clients') || can('settings'))) return null;
  const used = (id) => calc?.b.ccs[id] || calc?.b.ccOut?.[id];
  const keep = (e) => run(() => db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === e.id ? (({ review, ...rest }) => rest)(x) : x)) })), 'تمام');
  /** Move everything of e onto target t and remove e; the fuller name of the two is kept. */
  const mergeOne = async (e, t) => {
    for (const p of poas.filter((x) => (x.ccs || []).includes(e.id))) await db.savePoa({ ...p, ccs: [...new Set(p.ccs.map((c) => (c === e.id ? t.id : c)))] });
    for (const f of archive.filter((x) => x.cc === e.id)) await db.saveArchive({ ...f, cc: t.id });
    if (can('cases')) for (const c of cases.filter((x) => x.cc === e.id)) await db.saveCase({ ...c, cc: t.id });
    if (phones[e.id] && !phones[t.id]) await db.savePhones({ ...phones, [t.id]: phones[e.id] });
    const fuller = String(e.name).trim().split(/\s+/).length > String(t.name).trim().split(/\s+/).length && t.type !== 'office' ? e.name : null;
    await db.updateLists((cur) => ({ ...cur, entities: cur.entities.filter((x) => x.id !== e.id).map((x) => (x.id === t.id ? { ...x, ...(fuller ? { name: fuller } : {}) } : x)) }));
  };
  const merge = (e, tid) => {
    const t = lists.entities.find((x) => x.id === tid); if (!t) return toast('اختار الموكل الصح');
    if (used(e.id)) return toast('الاسم ده عليه حركات في الحسابات، عدّلها الأول');
    return run(() => mergeOne(e, t), 'اتدمج');
  };
  const officeEnt = lists.entities.find((x) => x.type === 'office');
  const mine = officeEnt ? list.filter((e) => e.type !== 'office' && officeLike(e.name, [me?.name].filter(Boolean)) && !used(e.id)) : [];
  const toOffice = async () => { setBusy(true); await run(async () => { for (const e of mine) await mergeOne(e, officeEnt); }, `اتربط ${mine.length} اسم بالمكتب`); setBusy(false); };
  const pairs = list.filter((e) => sugg[e.id] && !used(e.id) && !mine.includes(e));
  const mergeAll = async () => { setBusy(true); await run(async () => { for (const e of pairs) await mergeOne(e, sugg[e.id]); }, `اتدمج ${pairs.length} اسم`); setBusy(false); };
  const plain = list.filter((e) => !sugg[e.id]);
  const keepAll = () => { const ids = new Set(plain.map((e) => e.id)); return run(() => db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (ids.has(x.id) ? (({ review, ...rest }) => rest)(x) : x)) })), `اتراجع ${plain.length} اسم`); };
  const others = lists.entities.filter((e) => !e.review);
  const sorted = [...list].sort((a, b) => (sugg[b.id] ? 1 : 0) - (sugg[a.id] ? 1 : 0));
  return (
    <details class="card" open>
      <summary><b><Icon name="link" /> راجع الربط ({toArDigits(list.length)})</b> <small class="mute">— أسماء جت من شيت الحفظ أو دفتر التوكيلات ومالقيتلهاش موكل بنفس الاسم بالظبط. مش بتظهر في اختيار الموكل في المصروفات لحد ما تراجعها.</small></summary>
      <div class="mute" style={{ fontSize: 13, margin: '6px 0' }}>اللي جنبه «ممكن يكون» غالبًا نفس الشخص مكتوب بشكل تاني (ثلاثي ورباعي، أو اختلاف في الكتابة): دوس «دمج»، فتوكيلاته وملفاته تتنقل، ويفضل الاسم الأكمل. الاسم الجديد الحقيقي دوس عليه «تمام».</div>
      {mine.length > 0 && <div class="alert amber" style={{ margin: '6px 0', flexWrap: 'wrap' }}>
        <Icon name="building-2" /><span style={{ flex: 1 }}><b>{toArDigits(mine.length)} اسم بيخص المكتب نفسه</b> وانضاف كأنه موكل: {mine.map((e) => e.name).join('، ')}</span>
        <SureButton cls="btn sm pri" onClick={toOffice}>{busy ? 'لحظة…' : 'اربطهم بالمكتب'}</SureButton></div>}
      <div class="row" style={{ gap: 8, margin: '6px 0' }}>
        {pairs.length > 1 && <SureButton cls="btn" onClick={mergeAll}>{busy ? 'لحظة…' : `ادمج كل المقترحات (${toArDigits(pairs.length)})`}</SureButton>}
        {plain.length > 1 && <SureButton cls="btn" onClick={keepAll}>{`كل اللي مالهمش اقتراح تمام (${toArDigits(plain.length)})`}</SureButton>}
        <small class="mute">راجع الأسماء تحت الأول</small>
      </div>
      {sorted.map((e) => { const sg = sugg[e.id]; return <div key={e.id} class="act" style={{ flexWrap: 'wrap', gap: 6, background: sg ? '#fef6d8' : '' }}>
        <span style={{ minWidth: 220 }}><b>{e.name}</b> <small class="mute">· {toArDigits(poas.filter((p) => (p.ccs || []).includes(e.id)).length)} توكيل · {toArDigits(archive.filter((f) => f.cc === e.id).length)} ملف</small>
          {sg && <div style={{ fontSize: 13 }}>ممكن يكون: <b>{sg.name}</b> <small class="mute">{sg.review ? '(جه من الاستيراد برضه)' : '(موكل في الحسابات)'}</small></div>}</span>
        <span class="row" style={{ gap: 6 }}>
          {sg && <button class="btn sm pri" onClick={() => merge(e, sg.id)}>دمج</button>}
          <button class="btn sm ok" onClick={() => keep(e)}>{sg ? 'لا، ده شخص تاني' : 'تمام'}</button>
          <select value={e.type} onChange={(ev) => run(() => db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === e.id ? { ...x, type: ev.target.value } : x)) })))} style={{ width: 'auto', minHeight: 34 }}><option value="person">شخص</option><option value="company">شركة</option><option value="office">المكتب</option></select>
          <span style={{ width: 210 }}><Combo value={to[e.id] || ''} onChange={(v) => setTo({ ...to, [e.id]: v })} options={others} placeholder="دمج مع موكل تاني…" /></span>
          {to[e.id] && <button class="btn sm" onClick={() => merge(e, to[e.id])}>دمج</button>}
        </span>
      </div>; })}
    </details>
  );
}

function PendingClients() {
  const { newClients = [], db, can, idx } = useAdmin();
  const [edit, setEdit] = useState({});
  const list = newClients.filter((x) => x.status === 'pending');
  if (!list.length || !can('clients')) return null;
  return (
    <div class="card" style={{ border: '2px solid #ef9f27' }}>
      <b><Icon name="user-plus" /> موكلين جداد ضافهم المحامين ({toArDigits(list.length)})</b>
      <div class="mute" style={{ fontSize: 13 }}>راجع الاسم والنوع واعتمده. المصاريف والقضايا اللي اتسجلت عليه مش هتتعتمد غير بعد اعتماده.</div>
      {list.map((x) => { const e = edit[x.id] || { name: x.name, type: x.type }; return (
        <div key={x.id} class="act" style={{ gap: 8 }}>
          <input value={e.name} onInput={(ev) => setEdit({ ...edit, [x.id]: { ...e, name: ev.target.value } })} />
          <select value={e.type} onChange={(ev) => setEdit({ ...edit, [x.id]: { ...e, type: ev.target.value } })} style={{ width: 'auto', flex: 'none' }}><option value="person">شخص</option><option value="company">شركة</option></select>
          <small class="mute fixed">{idx.hol[x.h]?.name?.split(' ')[0]}</small>
          <button class="btn sm ok fixed" onClick={() => run(() => db.approveClient(x, e), 'تم اعتماد الموكل')}>اعتماد</button>
          <button class="btn sm fixed" onClick={() => run(() => db.rejectClient(x.id), 'اتشال')}>رفض</button>
        </div>); })}
    </div>
  );
}

function AddClient({ onClose }) {
  const { lists, db, phones } = useAdmin();
  const [name, setName] = useState(''), [type, setType] = useState('person'), [phone, setPhone] = useState('');
  const save = async () => {
    const n = name.trim(); if (!n) return toast('اكتب الاسم');
    if (lists.entities.some((e) => loose(e.name) === loose(n))) return toast('الاسم ده موجود قبل كده');
    const id = 'e' + Date.now().toString(36);
    const ok = await run(() => db.updateLists((cur) => ({ ...cur, entities: [...(cur.entities || []), { id, name: n, type }] })));
    if (ok && phone.trim()) await run(() => db.savePhones({ ...phones, [id]: phone.trim() }));
    if (ok) { toast('اتضاف'); onClose(); }
  };
  return (
    <Modal title="موكل أو شركة جديدة" onClose={onClose}>
      <div class="form">
        <Field label="الاسم"><input value={name} onInput={(e) => setName(e.target.value)} autofocus /></Field>
        <div class="f2"><Field label="النوع"><div class="seg"><button aria-pressed={type === 'person'} onClick={() => setType('person')}>شخص</button><button aria-pressed={type === 'company'} onClick={() => setType('company')}>شركة</button></div></Field>
          <Field label="التليفون (للواتساب)"><input value={phone} onInput={(e) => setPhone(e.target.value)} inputmode="tel" /></Field></div>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>إضافة</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

function useLocalMiss() {
  const [v, setV] = useState(() => { try { return sessionStorage.getItem('lf.clientMiss') || ''; } catch { return ''; } });
  return [v, (x) => { try { sessionStorage.setItem('lf.clientMiss', x); } catch { /* ignore */ } setV(x); }];
}
