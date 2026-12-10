import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { DupesButton } from './MergeClients.jsx';
import { Modal, Field, Icon, Empty, run, toast, Combo, SureButton, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { ArchiveTable, ArchiveModal, PoaTable, PoaModal, archSettings } from '../ArchiveParts.jsx';
import { boxStats, clientIssues, suggestSame, officeLike, isCompany, poasByClient } from '../../core/archive.js';
import { caseStatus, caseTitle } from '../../core/cases.js';
import { money2, toArDigits, today, fmtDate } from '../format.js';
import { loose, ENT_TYPES } from '../../core/lists.js';
import { printStatement } from './common.jsx';
import { openExternal, reveal, isAndroid } from '../platform.js';
import { ROLES, companiesOfPerson, poasOf } from '../../core/companies.js';
import { CompanyFile } from './Companies.jsx';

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
  const { lists, phones, can, cases = [], poas = [], archive = [] } = A;
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  // thousands of clients: show them a page at a time (search reaches all of them)
  const [lim, setLim] = useState(150);
  const [miss, setMiss] = useLocalMiss();
  const [open, setOpen] = useState(() => { try { const id = sessionStorage.getItem('lf.openClient'); sessionStorage.removeItem('lf.openClient'); return id || null; } catch { return null; } });
  const issues = useClientIssues();
  const [add, setAdd] = useState(false);
  // per client: running cases, powers of attorney, archive files (no accounts here — those are in «كشوف الحساب»)
  const counts = useMemo(() => {
    const o = {};
    const at = (id) => (o[id] ||= { cases: 0, poas: 0, files: 0 });
    for (const c of cases) if (!c.pending && !c.closed) at(c.cc).cases++;
    for (const p of poas) for (const id of new Set(p.ccs || [])) at(id).poas++;
    for (const f of archive) if (f.cc) at(f.cc).files++;
    return o;
  }, [cases, poas, archive]);
  const list = useMemo(() => {
    const k = loose(q);
    return lists.entities.filter((e) => e.type !== 'office' && !e.off && (!type || e.type === type) && (!k || loose(e.name).includes(k) || (phones[e.id] || '').includes(q)) && (!miss || (issues.byId[e.id] && (miss === 'all' || issues.active[e.id]))))
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [lists, q, type, phones, miss, issues]);
  return (
    <>
      <Top title="الموكلين والشركات">
        {can('settings') && <button class="btn pri" onClick={() => setAdd(true)}><Icon name="user-plus" />موكل جديد</button>}
        <DupesButton kind="all" />
      </Top>
      <div class="page">
        <PendingClients />
        <OfficeNames />
        <ReviewLinks />
        <div class="card row">
          <input placeholder="دوّر بالاسم أو التليفون" value={q} onInput={(e) => setQ(e.target.value)} style={{ flex: '2 1 240px' }} />
          <div class="seg fixed"><button aria-pressed={!type} onClick={() => setType('')}>الكل</button><button aria-pressed={type === 'person'} onClick={() => setType('person')}>أشخاص</button><button aria-pressed={type === 'company'} onClick={() => setType('company')}>شركات</button></div>
          <select class="fixed" value={miss} onChange={(e) => setMiss(e.target.value)} style={{ width: 'auto' }}><option value="">كل الموكلين</option><option value="active">بياناتهم ناقصة وعندهم قضايا شغالة ({toArDigits(issues.urgent)})</option><option value="all">كل اللي بياناتهم ناقصة</option></select>
        </div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>الموكل / الشركة</th><th>التليفون</th><th class="n">قضايا شغالة</th><th class="n">توكيلات</th><th class="n">ملفات حفظ</th></tr></thead>
            <tbody>{list.slice(0, lim).map((e) => { const n = counts[e.id] || {}; const dash = <span class="mute">—</span>; return (
              <tr key={e.id} class="click" onClick={() => setOpen(e.id)}>
                <td><span class="cell-main"><span class="tag">{ENT_TYPES[e.type]}</span>{e.name}{issues.byId[e.id] && <span title={issues.byId[e.id].join(' · ')} style={{ color: '#d97706', marginInlineStart: 6 }}><Icon name="triangle-alert" size={15} /></span>}</span>{miss && issues.byId[e.id] && <small class="mute" style={{ display: 'block' }}>{issues.byId[e.id].join(' · ')}</small>}</td>
                <td class="num">{phones[e.id] || dash}</td>
                <td class="n">{n.cases ? toArDigits(n.cases) : dash}</td><td class="n">{n.poas ? toArDigits(n.poas) : dash}</td><td class="n">{n.files ? toArDigits(n.files) : dash}</td>
              </tr>); })}
            </tbody>
          </table>
        </div>
        {list.length > lim && <button class="btn" style={{ marginTop: 8 }} onClick={() => setLim(lim + 200)}>اعرض أكتر ({toArDigits(list.length - lim)} لسه)</button>}
        {!list.length && <Empty>مفيش موكلين بالشكل ده</Empty>}
      </div>
      {open && <ClientModal id={open} onClose={() => setOpen(null)} />}
      {add && <AddClient onClose={() => setAdd(false)} />}
    </>
  );
}

export function ClientModal({ id, onClose }) {
  const { idx, phones, db, can, poas = [], archive = [], boxes = [], cases = [], lists, settings, user, openCase, companies = {} } = useAdmin();
  const [phone, setPhone] = useState(phones[id] || '');
  const [coId, setCoId] = useState(null); // the file of a company (this one, or one this person is in)
  const isCo = isCompany(idx.ent[id]);
  const inCos = isCo ? [] : companiesOfPerson(id, companies, today());
  const [tab, setTab] = useState('cases');
  const [sdir, setSdir] = useSortDir('clientCases');
  const [openP, setOpenP] = useState(null), [openF, setOpenF] = useState(null);
  const ent = idx.ent[id] || {};
  const canEdit = (can('clients') || can('settings')) && ent.type !== 'office';
  const [ed, setEd] = useState(null); // the edit form: {name, type, phone, note}
  const startEdit = () => setEd({ name: ent.name || '', type: isCompany(ent) ? 'company' : 'person', phone: phones[id] || '', note: ent.note || '' });
  const saveEdit = async () => {
    const n = ed.name.trim().replace(/\s+/g, ' '); if (n.length < 3) return toast('اكتب الاسم كامل');
    if (lists.entities.some((e) => e.id !== id && !e.off && loose(e.name) === loose(n))) return toast('فيه موكل تاني بنفس الاسم ده — ادمجهم من «ادمج اسمين»');
    const ok = await run(async () => {
      await db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === id ? (({ note, ...r }) => ({ ...r, name: n, type: ed.type, ...(ed.note.trim() ? { note: ed.note.trim() } : {}) }))(x) : x)) }));
      if ((phones[id] || '') !== ed.phone.trim()) { const m = { ...phones }; if (ed.phone.trim()) m[id] = ed.phone.trim(); else delete m[id]; await db.savePhones(m); }
    }, 'اتحفظت البيانات');
    if (ok) { setPhone(ed.phone.trim()); setEd(null); }
  };
  // a client can be deleted only when nothing is tied to him; otherwise he is merged into the right one
  const { rows = [], fees = [], requests = [] } = useAdmin();
  const links = cases.filter((c) => c.cc === id).length + poas.filter((p) => (p.ccs || []).includes(id)).length + archive.filter((f) => f.cc === id).length
    + rows.filter((r) => r.cc === id).length + fees.filter((f) => f.cc === id).length + requests.filter((r) => r.cc === id).length;
  const del = () => (links ? toast(`مربوط بيه ${toArDigits(links)} حاجة (قضايا أو توكيلات أو حركات) — مايتمسحش. لو مكرر ادمجه في الاسم الصح من «ادمج اسمين»`)
    : run(async () => { await db.updateLists((cur) => ({ ...cur, entities: cur.entities.filter((x) => x.id !== id) })); if (phones[id]) { const m = { ...phones }; delete m[id]; await db.savePhones(m); } if (companies[id]) await db.deleteCompany(id); }, 'اتمسح').then((ok) => ok !== false && onClose()));
  const officeId = lists.officeCc || lists.entities.find((x) => x.type === 'office')?.id;
  const toOffice = () => run(() => db.mergeClients(officeId, id), 'اتدمج في المكتب: كل حركاته بقت على المكتب').then(() => onClose());
  const setType = (t) => run(() => db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === id ? { ...x, type: t } : x)) })), t === 'company' ? 'اتحول لشركة: مش مطلوب تليفون ولا اسم رباعي' : 'اتحول لشخص');
  const savePhone = () => run(() => db.savePhones({ ...phones, [id]: phone.trim() }), 'اتحفظ التليفون');
  const myPoas = isCo ? poasOf(idx.ent[id], poas) : poas.filter((p) => (p.ccs || []).includes(id)); // a company: also the POAs issued on its behalf
  const myFiles = archive.filter((f) => f.cc === id);
  const myCases = cases.filter((c) => c.cc === id).sort((a, b) => (+b.ts || 0) - (+a.ts || 0));
  const stats = boxStats(boxes, archive);
  const iss = useClientIssues().byId[id] || [];
  return (
    <Modal title={idx.ent[id]?.name} onClose={onClose} wide>
      <section class="card" style={{ marginBottom: 10 }}>
        {!ed ? <>
          <div class="f2" style={{ fontSize: 15 }}>
            <div><span class="mute">الاسم: </span><b>{ent.name}</b></div>
            <div><span class="mute">النوع: </span>{ent.type === 'office' ? 'المكتب' : isCompany(ent) ? 'شركة' : 'شخص'}</div>
            <div><span class="mute">التليفون: </span><span class="num" dir="ltr">{phones[id] || '—'}</span></div>
            {ent.note && <div><span class="mute">ملاحظات: </span>{ent.note}</div>}
            {ent.aka?.length > 0 && <div><span class="mute">أسماء تانية اتدمجت فيه: </span>{ent.aka.join('، ')}</div>}
          </div>
          {canEdit && <div class="row" style={{ gap: 6, marginTop: 8, justifyContent: 'flex-start' }}>
            <button class="btn sm pri" onClick={startEdit}><Icon name="pencil" size={15} />تعديل البيانات</button>
            <SureButton cls="btn sm bad" onClick={del}>مسح الموكل</SureButton>
            {officeId && <SureButton cls="btn sm" armed="دوس تاني: كل حركاته هتبقى على المكتب" onClick={toOffice}><Icon name="building-2" size={15} />ده المكتب — ادمجه فيه</SureButton>}
          </div>}
        </> : <div class="form">
          <Field label="الاسم"><input value={ed.name} onInput={(e) => setEd({ ...ed, name: e.target.value })} autofocus /></Field>
          <div class="f2">
            <Field label="النوع"><div class="seg"><button type="button" aria-pressed={ed.type === 'person'} onClick={() => setEd({ ...ed, type: 'person' })}>شخص</button><button type="button" aria-pressed={ed.type === 'company'} onClick={() => setEd({ ...ed, type: 'company' })}>شركة</button></div></Field>
            <Field label="التليفون (للواتساب)"><input value={ed.phone} onInput={(e) => setEd({ ...ed, phone: e.target.value })} inputmode="tel" dir="ltr" /></Field>
          </div>
          <Field label="ملاحظات"><input value={ed.note} onInput={(e) => setEd({ ...ed, note: e.target.value })} /></Field>
          <div class="acts" style={{ justifyContent: 'flex-start' }}><button class="btn pri" onClick={saveEdit}>حفظ</button><button class="btn" onClick={() => setEd(null)}>إلغاء</button></div>
        </div>}
      </section>
      {iss.length > 0 && <div class="alert amber" style={{ marginBottom: 8 }}><Icon name="triangle-alert" /><span><b>بيانات ناقصة:</b> {iss.join(' · ')}</span></div>}
      {(isCo || inCos.length > 0) && <div class="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {isCo && <button class="btn sm fixed" onClick={() => setCoId(id)}><Icon name="building-2" size={15} />ملف الشركة: الممثل القانوني والمواعيد</button>}
        {inCos.length > 0 && <small class="mute fixed">عضو في:</small>}
        {inCos.map((x) => <button key={x.id + x.role} class="tag fixed" style={{ border: 0, cursor: 'pointer', opacity: x.active ? 1 : 0.55 }} onClick={() => setCoId(x.id)}>{idx.ent[x.id]?.name || ''}{' · '}{ROLES[x.role] || ''}{x.rep && ' (ممثل قانوني)'}{!x.active && ' (انتهت)'}</button>)}
      </div>}
      <div class="row" style={{ gap: 8, marginBottom: 10, justifyContent: 'space-between' }}>
        <div class="seg" style={{ flex: 'none', flexWrap: 'nowrap' }}>{[['cases', `القضايا (${toArDigits(myCases.length)})`], ['poa', `التوكيلات (${toArDigits(myPoas.length)})`], ['arch', `ملفات الحفظ (${toArDigits(myFiles.length)})`]].map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      </div>
      {tab === 'cases' && myCases.length > 1 && <div class="row" style={{ justifyContent: 'flex-end' }}><SortToggle value={sdir} onChange={setSdir} /></div>}
      {tab === 'cases' && (myCases.length ? <div class="list">{byDir(myCases, sdir).map((c) => <button key={c.id} class="act" style={{ width: '100%', background: 'none', border: 0, textAlign: 'start', font: 'inherit', cursor: 'pointer' }} onClick={() => { onClose(); openCase(c); }}><span><b>{caseTitle(c)}</b><br /><small class="mute">{c.work ? c.court : `${c.court || ''}${c.opponent ? ` · ضد ${c.opponent}` : ''}`}</small></span><span class={'tag' + (c.pending ? ' amber' : c.closed ? '' : ' green')}>{c.pending ? 'مستنية اعتماد' : c.closed ? 'منتهية' : 'مفتوحة'}</span></button>)}</div> : <Empty>مفيش قضايا للموكل ده</Empty>)}
      {tab === 'poa' && <>{(can('cases') || can('clients')) && <button class="btn sm" onClick={() => setOpenP({ ccs: [id] })}><Icon name="plus" />توكيل جديد</button>}<PoaTable poas={myPoas} idx={idx} onOpen={(can('cases') || can('clients')) ? setOpenP : null} /></>}
      {tab === 'arch' && <>
        <div class="row" style={{ gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
          {can('cases') && <button class="btn sm" onClick={() => setOpenF({ cc: id })}><Icon name="plus" />ملف حفظ جديد</button>}
          {(can('clients') || can('settings')) && idx.ent[id]?.type !== 'office' && <button class={'btn sm' + (idx.ent[id]?.arch ? ' ok' : '')} title="ملفاته تتحفظ في صندوق باسمه بترقيم خاص" onClick={() => run(() => db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === id ? { ...x, arch: !x.arch } : x)) })), idx.ent[id]?.arch ? 'اتلغى الحفظ الخاص' : 'بقى له حفظ خاص باسمه')}><Icon name="box" />{idx.ent[id]?.arch ? 'له حفظ خاص ✓' : 'اجعل له حفظ خاص'}</button>}
        </div>
        {idx.ent[id]?.arch && <div class="mute" style={{ fontSize: 13, marginBottom: 6 }}>ملفاته بتتحفظ في صندوق باسمه «{idx.ent[id]?.name}» بترقيم خاص بيه.</div>}
        <ArchiveTable files={myFiles} idx={idx} onOpen={can('cases') ? setOpenF : null} />
      </>}
      {coId && <CompanyFile id={coId} onClose={() => setCoId(null)} />}
      {openP && <PoaModal p0={openP.id ? openP : { ...openP, id: undefined }} poas={poas} entities={lists.entities} cases={cases} settings={settings} db={db} by={user.uid} onClose={() => setOpenP(null)} />}
      {openF && <ArchiveModal f0={openF.id ? openF : { ...openF }} files={archive} boxes={stats} entities={lists.entities} settings={settings} db={db} by={user.uid} idx={idx} onClose={() => setOpenF(null)} />}
    </Modal>
  );
}

/** Names from the old data that mean the office itself («مصروف يتحمله المكتب»…) but were entered as clients: merged into the office
 *  (their money moves then count on the office), or marked «ده موكل فعلًا» so they stop showing here. */
function OfficeNames() {
  const { lists, db, can, isOwner, me } = useAdmin();
  const officeId = lists.officeCc || lists.entities.find((x) => x.type === 'office')?.id;
  const list = lists.entities.filter((e) => e.type !== 'office' && !e.off && !e.mergedInto && !e.notOffice && !e.partner && e.id !== officeId && officeLike(e.name, [me?.name].filter(Boolean)));
  if (!officeId || !list.length || !(isOwner || can('settings') || can('clients'))) return null;
  const merge = (e) => run(() => db.mergeClients(officeId, e.id), `«${e.name}» اتدمج في المكتب`);
  const notOffice = (e) => run(() => db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === e.id ? { ...x, notOffice: true } : x)) })), 'تمام، هيفضل موكل');
  return (
    <div class="card" style={{ border: '2px solid #ef9f27' }}>
      <b><Icon name="building-2" /> أسماء شكلها المكتب نفسه ومتسجلة كموكل ({toArDigits(list.length)})</b>
      <div class="mute" style={{ fontSize: 13, margin: '4px 0' }}>«ادمجه في المكتب» بينقل كل حركاته وقضاياه للمكتب ويشيله من قايمة الموكلين. لو هو موكل فعلًا دوس «ده موكل».</div>
      {list.map((e) => <div key={e.id} class="act"><b>{e.name}</b><span class="row fixed" style={{ gap: 6 }}>
        <SureButton cls="btn sm pri" onClick={() => merge(e)}>ادمجه في المكتب</SureButton>
        <button class="btn sm" onClick={() => notOffice(e)}>ده موكل</button></span></div>)}
    </div>
  );
}

/** Clients added by the sheet imports: keep them as they are, or merge into the right client.
 *  Next to each name: «maybe the same as …» with a one-tap merge. */
function ReviewLinks() {
  const { lists, db, can, poas = [], archive = [], cases = [], phones, calc, me, companies = {} } = useAdmin();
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
    // companies: people in other companies' files, and this entity's own company file
    for (const [cid, co] of Object.entries(companies)) if (cid !== e.id && (co.people || []).some((p) => p.cc === e.id)) await db.saveCompany(cid, { ...co, people: co.people.map((p) => (p.cc === e.id ? { ...p, cc: t.id } : p)) });
    if (companies[e.id]) { if (!companies[t.id]) await db.saveCompany(t.id, companies[e.id]); await db.deleteCompany(e.id); }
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
      {sorted.map((e) => { const sg = sugg[e.id]; return <div key={e.id} class={'act' + (sg ? ' hint-row' : '')} style={{ flexWrap: 'wrap', gap: 6 }}>
        <span style={{ minWidth: 220 }}><b>{e.name}</b> <small class="mute">· {toArDigits((poasByClient(poas).get(e.id) || []).length)} توكيل · {toArDigits(archive.filter((f) => f.cc === e.id).length)} ملف</small>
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
  const { newClients = [], db, can, idx, lists } = useAdmin();
  const [edit, setEdit] = useState({});
  const list = newClients.filter((x) => x.status === 'pending');
  if (!list.length || !can('clients')) return null;
  const has = (id) => (lists?.entities || []).some((en) => en.id === id);
  return (
    <div class="card" style={{ border: '2px solid #ef9f27' }}>
      <b><Icon name="user-plus" /> بيانات من المحامين تستنى الاعتماد ({toArDigits(list.length)})</b>
      <div class="mute" style={{ fontSize: 13 }}>راجع الاسم والنوع والبيانات واعتمدها. «تعديل» معناه تحديث لبيانات موكل موجود.</div>
      {list.map((x) => { const e = edit[x.id] || { name: x.name, type: x.type }; const co = x.company || {}; const isEdit = has(x.id); const extra = [x.phone && ('تليفون: ' + x.phone), co.reg?.no && ('سجل تجاري: ' + co.reg.no), co.reg?.office && ('مكتب السجل: ' + co.reg.office), co.reg?.date && ('تاريخ القيد: ' + fmtDate(co.reg.date)), co.reg?.last && ('آخر تجديد: ' + fmtDate(co.reg.last)), co.notes].filter(Boolean); return (
        <div key={x.id} style={{ borderBottom: '1px solid #eee', padding: '6px 0' }}>
          <div class="act" style={{ gap: 8 }}>
            <span class={'tag fixed ' + (isEdit ? 'amber' : 'ok')}>{isEdit ? 'تعديل' : 'جديد'}</span>
            <input value={e.name} onInput={(ev) => setEdit({ ...edit, [x.id]: { ...e, name: ev.target.value } })} />
            <select value={e.type} onChange={(ev) => setEdit({ ...edit, [x.id]: { ...e, type: ev.target.value } })} style={{ width: 'auto', flex: 'none' }}><option value="person">شخص</option><option value="company">شركة</option></select>
            <small class="mute fixed">{idx.hol[x.h]?.name?.split(' ')[0]}</small>
            <button class="btn sm ok fixed" onClick={() => run(() => db.approveClient(x, e), isEdit ? 'تم اعتماد التعديل' : 'تم اعتماد الموكل')}>اعتماد</button>
            <button class="btn sm fixed" onClick={() => run(() => db.rejectClient(x.id), 'اتشال')}>رفض</button>
          </div>
          {extra.length > 0 && <div class="mute" style={{ fontSize: 12, whiteSpace: 'pre-line', marginTop: 2 }}>{extra.join(' · ')}</div>}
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
