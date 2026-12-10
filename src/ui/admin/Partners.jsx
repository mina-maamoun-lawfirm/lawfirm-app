// «المكاتب المتعاونة»: offices that work with us. Each has its clients; what they cost is counted on the office by the
// settlement options the owner ticks. The owner only (config/partners).
import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Icon, Modal, Field, Combo, Empty, run, toast, SureButton, DateInput, Money } from '../kit.jsx';
import { fmtDate, today, toArDigits, money2 } from '../format.js';
import { loose } from '../../core/lists.js';
import { caseTitle } from '../../core/cases.js';
import { clientSheet, carriedDirs } from '../../core/clientStmt.js';
import { PARTNER_OPTS, PARTNER_ENTRY, emptyPartner, partnerSheet, partnerOf, partnerEmail } from '../../core/partners.js';
import { genClientCode, genClientPassword } from '../../core/portal.js';
import { CLIENT_MAIL_DOMAIN } from '../../data/firebaseConfig.js';
import { syncPartners } from './partnerSync.js';
import { partnerStatementHtml, printClientStatement } from './common.jsx';
import { openWhatsApp } from './Clients.jsx';
import { htmlToPdf, reveal, isAndroid } from '../platform.js';

const num = (n) => toArDigits(n);
const yearStart = () => `${today().slice(0, 4)}-01-01`;

export function Partners() {
  const { db, lists, isOwner, partners: map = null } = useAdmin();
  const [add, setAdd] = useState(false);
  const [from, setFrom] = useState(yearStart()), [to, setTo] = useState(today());
  if (!isOwner) return <><Top title="المكاتب المتعاونة" /><div class="page"><Empty>الصفحة دي لصاحب المكتب بس</Empty></div></>;
  const save = (next) => run(() => db.savePartners(next));
  const ids = Object.keys(map || {}).filter((id) => lists.entities.some((e) => e.id === id && !e.off));
  return (
    <>
      <Top title="المكاتب المتعاونة"><button class="btn pri" onClick={() => setAdd(true)}><Icon name="plus" />مكتب جديد</button></Top>
      <div class="page">
        <div class="card row" style={{ gap: 8 }}>
          <span class="mute fixed">الفترة من</span><DateInput value={from} onInput={(e) => setFrom(e.target.value)} style={{ width: 170, flex: 'none' }} />
          <span class="mute fixed">لحد</span><DateInput value={to} onInput={(e) => setTo(e.target.value)} style={{ width: 170, flex: 'none' }} />
          <small class="mute">الرصيد السابق بيتحسب من كل اللي قبل أول الفترة.</small>
        </div>
        {map === null ? <Empty>لحظة…</Empty> : !ids.length ? <Empty>مفيش مكاتب متعاونة لسه. دوس «مكتب جديد» واختار المكتب من قايمة الموكلين أو اكتب اسمه.</Empty>
          : ids.map((id) => <PartnerCard key={id} id={id} p={{ ...emptyPartner(), ...map[id] }} map={map} save={save} from={from} to={to} />)}
      </div>
      {add && <NewPartner map={map || {}} save={save} onClose={() => setAdd(false)} />}
    </>
  );
}

function NewPartner({ map, save, onClose }) {
  const { lists, db } = useAdmin();
  const [cc, setCc] = useState(''), [name, setName] = useState('');
  const opts = lists.entities.filter((e) => e.type !== 'office' && !e.off && !map[e.id]).map((e) => ({ id: e.id, name: e.name }));
  const go = async () => {
    let id = cc;
    const ok = await run(async () => {
      if (!id) {
        const n = name.replace(/\s+/g, ' ').trim(); if (n.length < 3) throw new Error('اختار المكتب من القايمة أو اكتب اسمه');
        const same = lists.entities.find((e) => !e.off && loose(e.name) === loose(n));
        id = same?.id || 'e' + Date.now().toString(36);
        if (!same) await db.updateLists((cur) => ({ ...cur, entities: [...(cur.entities || []), { id, name: n, type: 'company', partner: true }] }));
      }
      // the office leaves the companies screen; it stays a client (old money on its name keeps counting)
      await db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === id ? { ...x, partner: true } : x)) }));
      await db.savePartners({ ...map, [id]: { ...emptyPartner(), ...(map[id] || {}) } });
    }, 'اتضاف المكتب');
    if (ok) onClose();
  };
  return (
    <Modal title="مكتب متعاون جديد" onClose={onClose}>
      <div class="form">
        <Field label="المكتب (من قايمة الموكلين)" hint="لو متسجّل قبل كده كموكل أو شركة اختاره علشان حساباته القديمة تفضل معاه"><Combo value={cc} onChange={setCc} options={opts} placeholder="دوّر بالاسم…" allowEmpty /></Field>
        {!cc && <Field label="أو اكتب اسم مكتب جديد"><input value={name} onInput={(e) => setName(e.target.value)} placeholder="مثلًا: مكتب الأستاذ فلان للمحاماة" /></Field>}
      </div>
      <div class="acts"><button class="btn pri" onClick={go}>ضيف</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

function PartnerCard({ id, p, map, save, from, to }) {
  const { idx, lists, db, rows = [], cases = [], sessions = [], fees = [], phones = {}, settings, openCase } = useAdmin();
  const ent = idx.ent[id] || {};
  const [opts, setOpts] = useState(p.opts || {});
  useEffect(() => setOpts(p.opts || {}), [JSON.stringify(p.opts || {})]);
  const dirty = JSON.stringify(opts) !== JSON.stringify(p.opts || {});
  const [addCl, setAddCl] = useState(''), [entry, setEntry] = useState(null), [showCases, setShowCases] = useState(false), [showEntries, setShowEntries] = useState(false);
  const sheet = useMemo(() => partnerSheet({ id, p, rows, cases, sessions, fees, from, to }), [id, p, rows, cases, sessions, fees, from, to]);
  const name = (cc) => idx.ent[cc]?.name || '؟';
  const put = (patch) => save({ ...map, [id]: { ...p, ...patch } });
  const period = `عن الفترة من ${fmtDate(from)} إلى ${fmtDate(to)}`;
  const office = { ...settings.office, color: settings.theme?.primary };
  const carried = carriedDirs(lists);
  const members = p.clients || [];
  const memberCases = cases.filter((c) => members.includes(c.cc) && !c.pending).sort((a, b) => (+b.ts || 0) - (+a.ts || 0));
  const candidates = lists.entities.filter((e) => e.type !== 'office' && !e.off && e.id !== id && !members.includes(e.id) && !map[e.id]).map((e) => ({ id: e.id, name: e.name + (partnerOf(map, e.id) ? ` (تبع ${idx.ent[partnerOf(map, e.id)]?.name || 'مكتب تاني'})` : '') }));
  const addClient = () => {
    if (!addCl) return toast('اختار الموكل');
    const other = partnerOf(map, addCl);
    const next = { ...map, [id]: { ...p, clients: [...members, addCl] } };
    if (other && other !== id) next[other] = { ...map[other], clients: (map[other].clients || []).filter((x) => x !== addCl) };
    save(next).then(() => setAddCl(''));
  };
  const pdf = () => { const html = partnerStatementHtml({ office, name: ent.name, period, sheet, clientName: name }); return htmlToPdf(html, `كشف حساب ${ent.name} ${today()}.pdf`, { sub: 'كشوف المكاتب' }); };
  const wa = async () => {
    const file = isAndroid ? null : await htmlToPdf(partnerStatementHtml({ office, name: ent.name, period, sheet, clientName: name }), `كشف حساب ${ent.name} ${today()}.pdf`, { open: false, sub: 'كشوف المكاتب' });
    if (file) reveal(file);
    openWhatsApp(phones[id] || '', `السادة/ ${ent.name}\nتحية طيبة وبعد،\nمرفق كشف الحساب ${period}.\n${sheet.lines.map((x) => `${x.label}: ${money2(x.amt)} جنيه`).join('\n')}\nالرصيد المستحق: ${money2(Math.abs(sheet.due))} جنيه ${sheet.due > 0 ? '(مستحق لنا)' : sheet.due < 0 ? '(لصالحكم)' : ''}\nوتفضلوا بقبول فائق الاحترام،\n${settings.office?.name || ''}`);
  };
  const clientPdf = (cc) => printClientStatement({ office, client: name(cc), period, sheet: clientSheet(rows, cc, { from, to, carried }), idx }, `كشف حساب ${name(cc)} ${today()}.pdf`, { sub: 'كشوف الموكلين' });
  const { partnerUsers = [] } = useAdmin();
  const remove = () => run(async () => {
    for (const u of partnerUsers.filter((x) => x.pid === id)) await db.deletePartnerUser(u.uid);
    const { [id]: _, ...rest } = map; await db.savePartners(rest);
    await db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === id ? (({ partner, ...r }) => r)(x) : x)) }));
  }, 'اتشال المكتب — موكلينه رجعوا موكلين عاديين');
  const setOpt = (k, patch) => setOpts((o) => ({ ...o, [k]: { ...(o[k] || {}), ...patch } }));
  return (
    <section class="card" style={{ display: 'grid', gap: 12, marginBottom: 12 }}>
      <div class="row" style={{ gap: 10, alignItems: 'center' }}>
        <span class="fixed" style={{ width: 42, height: 42, borderRadius: '50%', background: 'var(--soft)', display: 'grid', placeItems: 'center', fontWeight: 700 }}>{(ent.name || '؟').replace(/^مكتب\s+(الأستاذ\s+|الاستاذ\s+)?/, '').charAt(0)}</span>
        <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>{ent.name}</b><br /><small class="mute">{phones[id] ? <span class="num" dir="ltr">{phones[id]}</span> : 'مفيش تليفون — ضيفه من صفحة الموكل'}</small></span>
        <SureButton cls="btn sm" armed="دوس تاني: المكتب هيتشال وموكلينه يرجعوا عاديين" onClick={remove}>شيل المكتب</SureButton>
      </div>
      <div class="tiles" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        <div class="kbox"><small class="mute">الموكلين التابعين</small><b style={{ fontSize: 20 }}>{num(members.length)}</b></div>
        <div class="kbox"><small class="mute">قضايا وأعمال موكليه</small><b style={{ fontSize: 20 }}>{num(memberCases.length)}</b></div>
        <div class="kbox"><small class="mute">مصاريف الفترة</small><b style={{ fontSize: 20 }}><Money v={sheet.lines.find((x) => x.k === 'exp')?.amt || 0} /></b></div>
        <div class="kbox" style={{ background: sheet.due > 0 ? '#fdecec' : '#e8f6ef' }}><small class="mute">{sheet.due > 0 ? 'عليه لينا' : sheet.due < 0 ? 'ليه عندنا' : 'الرصيد'}</small><b style={{ fontSize: 20 }}><Money v={Math.abs(sheet.due)} /></b></div>
      </div>

      <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <b>طريقة التسوية</b> <small class="mute">— علّم على اللي ينطبق، واللي تعلّم عليه بس هو اللي بيتحسب</small>
        <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          {PARTNER_OPTS.map((x) => <div key={x.k} class="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label class="row fixed" style={{ gap: 8, flexWrap: 'nowrap', cursor: 'pointer' }}><input type="checkbox" checked={!!opts[x.k]?.on} onChange={(e) => setOpt(x.k, { on: e.target.checked })} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>{x.label}</span></label>
            {x.kind !== 'flag' && opts[x.k]?.on && <input value={opts[x.k]?.v ?? ''} onInput={(e) => setOpt(x.k, { v: e.target.value.replace(/[^\d.٠-٩]/g, '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)) })} inputmode="decimal" placeholder={x.kind === 'pct' ? '٪' : 'المبلغ'} style={{ width: 110, flex: 'none' }} />}
            <small class="mute" style={{ flex: '1 1 260px' }}>{x.hint}</small>
          </div>)}
        </div>
        {dirty && <div class="row" style={{ gap: 6, marginTop: 8, justifyContent: 'flex-start' }}><button class="btn pri sm" onClick={() => put({ opts }).then(() => toast('اتحفظت طريقة التسوية'))}>احفظ طريقة التسوية</button><button class="btn sm" onClick={() => setOpts(p.opts || {})}>رجّعها</button></div>}
      </div>

      <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <b>الحساب في الفترة</b>
        <div class="tbl-wrap" style={{ marginTop: 6 }}><table class="tbl">
          <tbody>
            {sheet.prevDue !== 0 && <tr><td>رصيد سابق ({sheet.prevDue > 0 ? 'عليه' : 'ليه'})</td><td class="n"><Money v={Math.abs(sheet.prevDue)} /></td></tr>}
            {sheet.lines.map((x) => <tr key={x.k}><td>{x.label}{x.count ? <small class="mute"> — {num(x.count)}</small> : ''}</td><td class="n"><Money v={Math.abs(x.amt)} />{x.amt < 0 ? <small class="mute"> (ليه)</small> : ''}</td></tr>)}
            {!sheet.lines.length && <tr><td class="mute" colspan={2}>مفيش حركات في الفترة دي</td></tr>}
            <tr style={{ fontWeight: 700 }}><td>الرصيد {sheet.due > 0 ? '(عليه لينا)' : sheet.due < 0 ? '(ليه عندنا)' : ''}</td><td class="n"><Money v={Math.abs(sheet.due)} /></td></tr>
          </tbody>
        </table></div>
        <div class="row" style={{ gap: 6, marginTop: 8, justifyContent: 'flex-start', flexWrap: 'wrap' }}>
          <button class="btn sm pri" onClick={pdf}><Icon name="printer" size={15} />كشف حساب المكتب PDF</button>
          <button class="btn sm" onClick={wa}><Icon name="message-circle" size={15} />ابعته واتساب</button>
          <button class="btn sm" onClick={() => setEntry({ kind: 'pay', d: today(), amt: '', note: '' })}><Icon name="plus" size={15} />سجّل حركة (دفعة / مبلغ / أتعاب حصّلها)</button>
          {(p.entries || []).length > 0 && <button class="lnk" onClick={() => setShowEntries(!showEntries)}>{showEntries ? 'اخفي الحركات اليدوية' : `الحركات اليدوية (${num((p.entries || []).length)})`}</button>}
        </div>
        {showEntries && <div class="list" style={{ marginTop: 6 }}>{[...(p.entries || [])].sort((a, b) => (a.d < b.d ? 1 : -1)).map((e) => <div key={e.id} class="act"><span><b class="num">{fmtDate(e.d)}</b> · {PARTNER_ENTRY[e.kind]?.label} · <Money v={e.amt} />{e.note ? <small class="mute"> — {e.note}</small> : ''}</span>
          <SureButton cls="btn sm bad" onClick={() => put({ entries: (p.entries || []).filter((x) => x.id !== e.id) })}>مسح</SureButton></div>)}</div>}
        <small class="mute" style={{ display: 'block', marginTop: 6 }}>الفلوس اللي دفعها وسجّلتها في «سجل الحركات» على اسم المكتب بتتحسب لوحدها — ماتسجّلهاش هنا تاني.</small>
      </div>

      <PartnerLogin id={id} name={ent.name} />

      <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <b>الموكلين التابعين ({num(members.length)})</b>
        <div class="row" style={{ gap: 6, margin: '6px 0' }}><div style={{ flex: '1 1 260px' }}><Combo value={addCl} onChange={setAddCl} options={candidates} placeholder="دوّر بالموكل اللي هتضيفه…" allowEmpty /></div><button class="btn sm pri fixed" onClick={addClient}><Icon name="user-plus" size={15} />ضيفه للمكتب</button></div>
        {!members.length ? <div class="mute">لسه مفيش موكلين. أول ما تضيف موكل، أي مصروف المحامين يحملوه عليه بيتحسب على المكتب لوحده.</div>
          : <div class="list">{members.map((cc) => { const b = sheet.byClient.find((x) => x.cc === cc) || {}; return <div key={cc} class="act">
            <span style={{ minWidth: 0 }}><b>{name(cc)}</b><small class="mute"> · {num(b.cases || 0)} قضية/عمل · {b.exp ? <>مصاريف الفترة <Money v={b.exp} /></> : 'مفيش مصاريف عليه في الفترة'}</small></span>
            <span class="row fixed" style={{ gap: 6 }}><button class="btn sm" onClick={() => clientPdf(cc)}><Icon name="file-text" size={15} />كشف الموكل</button>
              <SureButton cls="btn sm" onClick={() => put({ clients: members.filter((x) => x !== cc) })}>شيله من المكتب</SureButton></span></div>; })}</div>}
      </div>

      {memberCases.length > 0 && <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <button class="lnk" onClick={() => setShowCases(!showCases)}>{showCases ? 'اخفي قضايا وأعمال موكليه' : `قضايا وأعمال موكليه (${num(memberCases.length)})`}</button>
        {showCases && <div class="list" style={{ marginTop: 6 }}>{memberCases.map((c) => <button key={c.id} class="act" style={{ width: '100%', background: 'none', border: 0, textAlign: 'start', font: 'inherit', cursor: 'pointer' }} onClick={() => openCase(c)}>
          <span><b>{c.work ? 'عمل إداري: ' : ''}{caseTitle(c)}</b><small class="mute"> · {name(c.cc)} · {c.court}</small></span></button>)}</div>}
      </div>}

      {entry && <Modal title="حركة على حساب المكتب" onClose={() => setEntry(null)}>
        <div class="form">
          <Field label="النوع"><div class="seg">{Object.entries(PARTNER_ENTRY).map(([k, v]) => <button type="button" key={k} aria-pressed={entry.kind === k} onClick={() => setEntry({ ...entry, kind: k })}>{v.label}</button>)}</div></Field>
          {entry.kind === 'collected' && <div class="mute" style={{ fontSize: 13 }}>اكتب الأتعاب اللي حصّلها هو من موكل، والبرنامج بيحسب نسبتنا منها لو «نسبة لينا» متعلّم عليها.</div>}
          <div class="f2"><Field label="التاريخ"><DateInput value={entry.d} onInput={(e) => setEntry({ ...entry, d: e.target.value })} /></Field>
            <Field label="المبلغ"><input value={entry.amt} onInput={(e) => setEntry({ ...entry, amt: e.target.value })} inputmode="decimal" /></Field></div>
          <Field label="بيان (اختياري)"><input value={entry.note} onInput={(e) => setEntry({ ...entry, note: e.target.value })} /></Field>
        </div>
        <div class="acts"><button class="btn pri" onClick={() => { const amt = +String(entry.amt).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)); if (!entry.d) return toast('اختار التاريخ'); if (!(amt > 0)) return toast('اكتب المبلغ'); put({ entries: [...(p.entries || []), { id: Date.now().toString(36), kind: entry.kind, d: entry.d, amt, note: entry.note.trim() }] }).then(() => setEntry(null)); }}>حفظ</button><button class="btn" onClick={() => setEntry(null)}>إلغاء</button></div>
      </Modal>}
    </section>
  );
}

/** The download page of the office program (the same program; a partner's login opens his own screens). */
export const APP_PAGE = 'https://github.com/mina-maamoun-lawfirm/lawfirm-updates/releases/latest';
export const partnerLoginMessage = ({ name, code, password, office }) => `أهلًا ${name || ''}\nتم فتح حساب لمكتبكم على برنامج ${office || 'المكتب'} لمتابعة قضايا موكليكم وجلساتهم ومصاريفهم وكشف الحساب.\nنزّل البرنامج (نسخة الكمبيوتر Setup.exe أو الموبايل .apk) من هنا:\n${APP_PAGE}\nوعند الدخول اختار «مكتب متعاون» واكتب:\nكود الدخول: ${code}\nكلمة السر: ${password}`;

/** The partner's login to his own app: open it, give a new password, stop or resume it. */
function PartnerLogin({ id, name }) {
  const A = useAdmin();
  const { db, auth, partnerUsers = [], partnerViews = {}, phones = {}, settings } = A;
  const mine = partnerUsers.filter((u) => u.pid === id);
  const u = mine[0];
  const [shown, setShown] = useState(null);
  const make = () => run(async () => {
    let code = '', password = '', uid = '';
    for (let i = 0; i < 6 && !uid; i++) {
      code = genClientCode(); password = genClientPassword();
      try { uid = await auth.createOther(partnerEmail(code, CLIENT_MAIL_DOMAIN), password); }
      catch (err) { if (!String(err?.code || '').includes('email-already-in-use')) throw err; }
    }
    if (!uid) throw new Error('مقدرتش أعمل كود جديد، جرّب تاني');
    await db.savePartnerUser(uid, { pid: id, name, code, on: true, at: Date.now() });
    for (const x of mine) await db.deletePartnerUser(x.uid);
    await syncPartners({ ...A, partnerUsers: [{ uid, pid: id, on: true }] }, { only: id, force: true }).catch((e) => console.warn(e));
    setShown({ code, password });
  });
  const v = partnerViews[id];
  return (
    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
      <b>حسابه على البرنامج</b> <small class="mute">— بيشوف قضايا وجلسات ومصاريف موكليه وكشف حسابه بس، من غير ما يعدّل حاجة</small>
      <div class="row" style={{ gap: 8, marginTop: 6, justifyContent: 'flex-start', flexWrap: 'wrap', alignItems: 'center' }}>
        {u ? <>
          <span class={'tag ' + (u.on !== false ? 'green' : '')}>{u.on !== false ? 'شغال' : 'موقوف'}</span>
          <span>كود الدخول: <b class="num">{u.code}</b></span>
          {v?.at && <small class="mute">آخر تحديث لبياناته: {fmtDate(new Date(v.at).toISOString().slice(0, 10))}</small>}
          <button class="btn sm" onClick={() => run(() => db.savePartnerUser(u.uid, { on: u.on === false }), u.on === false ? 'الحساب رجع يشتغل' : 'الحساب اتوقف')}>{u.on === false ? 'شغّل الحساب' : 'أوقف الحساب'}</button>
          <SureButton cls="btn sm" armed="دوس تاني: الكود القديم هيبطل" onClick={make}>كود وكلمة سر جديدة</SureButton>
          <button class="btn sm" onClick={() => run(() => syncPartners(A, { only: id, force: true }), 'اتحدّثت بياناته')}>حدّث بياناته دلوقتي</button>
        </> : <button class="btn sm pri" onClick={make}><Icon name="key-round" size={15} />افتح له حساب</button>}
      </div>
      {shown && <Modal title="بيانات دخول المكتب" onClose={() => setShown(null)}>
        <p class="mute">كلمة السر بتظهر هنا مرة واحدة بس. ابعتها له دلوقتي.</p>
        <div class="form"><div>كود الدخول: <b class="num" style={{ fontSize: 18 }}>{shown.code}</b></div><div>كلمة السر: <b class="num" dir="ltr" style={{ fontSize: 18 }}>{shown.password}</b></div></div>
        <div class="acts">
          <button class="btn pri" onClick={() => openWhatsApp(phones[id] || '', partnerLoginMessage({ name, code: shown.code, password: shown.password, office: settings.office?.name }))}><Icon name="message-circle" />ابعتها واتساب</button>
          <button class="btn" onClick={() => { try { navigator.clipboard.writeText(partnerLoginMessage({ name, code: shown.code, password: shown.password, office: settings.office?.name })); toast('اتنسخت'); } catch { toast('مقدرتش أنسخ'); } }}>نسخ الرسالة</button>
        </div>
      </Modal>}
    </div>
  );
}
