// Office archive (الحفظ) and the power of attorney book (دفتر التوكيلات), plus the one-time import of both sheets.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import * as XLSX from 'xlsx';
import { useAdmin, Top } from './AdminApp.jsx';
import { Modal, Field, run, toast, Icon, Empty, SureButton, useLocal } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { boxStats, overdueOut, dueForReview, readArchiveSheet, readPoaSheet, ensureEntities, addYears } from '../../core/archive.js';
import { ArchiveModal, ArchiveTable, PoaModal, PoaTable, archSettings, printBox, entName } from '../ArchiveParts.jsx';
import { sheetFromAoA, saveWorkbook } from './common.jsx';

const eid = () => 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function Archive() {
  const { archive = [], boxes = [], idx, lists, db, user, settings, can } = useAdmin();
  const [tab, setTab] = useLocal('archTab', 'files');
  const [q, setQ] = useState(''), [st, setSt] = useState('');
  const [open, setOpen] = useState(null);
  const A = archSettings(settings);
  const t = today();
  const stats = useMemo(() => boxStats(boxes, archive), [boxes, archive]);
  const pend = archive.filter((f) => f.pending);
  const out = overdueOut(archive, A.outDays, t);
  const review = dueForReview(archive, t);
  const shown = archive.filter((f) => !f.pending && (!st || f.status === st));
  const ents = lists.entities.filter((e) => !e.off || e.id === open?.cc);
  const exportX = () => saveWorkbook([['الحفظ', sheetFromAoA([['تاريخ الحفظ', 'الموكل', 'الخصم', 'رقم الدعوى', 'السنة', 'المحكمة أو الجهة', 'الدائرة', 'الصندوق', 'م الحفظ', 'الموضوع', 'نوع الملف', 'آخر ما تم', 'أصول', 'بيان الأصول', 'حالة الملف', 'تاريخ الحركة', 'المستلم', 'تاريخ المراجعة', 'المسار'],
    ...archive.filter((f) => !f.pending).sort((a, b) => (a.box + String(a.no).padStart(5, '0') < b.box + String(b.no).padStart(5, '0') ? -1 : 1)).map((f) => [f.d, entName(idx, f), f.opponent, f.caseNo, f.year, f.court, f.circuit, f.box, f.no, f.subject, f.type, f.last, f.originals ? 'نعم' : '', f.originalsNote, f.status, f.moveDate, f.to, f.review, f.path])], [12, 30, 26, 10, 8, 24, 8, 22, 8, 24, 14, 18, 6, 20, 14, 12, 18, 12, 20])]], `الحفظ ${t}.xlsx`);
  const TABS = [['files', 'الملفات'], ['boxes', 'الصناديق'], ['set', 'الإعدادات والاستيراد']];
  return (<>
    <Top title="الحفظ">
      <div class="seg">{TABS.map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      <button class="btn" onClick={exportX}><Icon name="file-spreadsheet" />إكسيل</button>
      {can('cases') && <button class="btn pri" onClick={() => setOpen({})}><Icon name="plus" />ملف حفظ جديد</button>}
    </Top>
    <div class="page">
      {pend.length > 0 && <section class="card" style={{ border: '2px solid #ef9f27' }}>
        <b><Icon name="inbox" /> طلبات حفظ من المحامين ({toArDigits(pend.length)})</b>
        {pend.map((f) => <div key={f.id} class="act"><span>{entName(idx, f)} · {f.caseNo}{f.year ? ' / ' + f.year : ''} · {f.box} · <small class="mute">{idx.hol[f.reqH]?.name}</small></span><button class="btn sm fixed" onClick={() => setOpen(f)}>راجع واعتمد</button></div>)}
      </section>}
      {out.length > 0 && <div class="alert amber"><Icon name="folder-output" />{toArDigits(out.length)} ملف خرجوا من الحفظ من أكتر من {toArDigits(A.outDays)} يوم: {out.slice(0, 6).map((f) => `${entName(idx, f).split(' ').slice(0, 2).join(' ')} (مع ${(f.to || '').split(' ')[0]})`).join('، ')}</div>}
      {review.length > 0 && <div class="alert"><Icon name="calendar-clock" />{toArDigits(review.length)} ملف جه ميعاد مراجعتهم. <button class="lnk" onClick={() => { setTab('files'); setQ(''); setSt('بالحفظ'); }}>اعرضهم</button></div>}

      {tab === 'files' && <>
        <div class="row" style={{ gap: 8 }}>
          <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالموكل أو الخصم أو رقم الدعوى أو الموضوع أو الصندوق — ممكن أكتر من كلمة" style={{ flex: 1, minWidth: 260 }} />
          <select value={st} onChange={(e) => setSt(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل الحالات</option>{['بالحفظ', 'خرج مؤقتا', 'تم تسليمه للموكل', 'تم إعدامه'].map((x) => <option>{x}</option>)}</select>
        </div>
        <ArchiveTable files={shown} idx={idx} q={q} onOpen={can('cases') ? setOpen : null} />
      </>}
      {tab === 'boxes' && <Boxes stats={stats} />}
      {tab === 'set' && <ArchiveSettings />}
    </div>
    {open && <ArchiveModal f0={open.id ? open : null} files={archive} boxes={stats} entities={ents} settings={settings} db={db} by={user.uid} idx={idx} onClose={() => setOpen(null)} />}
  </>);
}

function Boxes({ stats }) {
  const { archive = [], db, idx, settings, can } = useAdmin();
  const [ed, setEd] = useState(null);
  return (<>
    {can('cases') && <div><button class="btn" onClick={() => setEd({ name: '', cabinet: '', shelf: '', capacity: 30, place: '' })}><Icon name="plus" />صندوق جديد</button></div>}
    {!stats.length ? <Empty>مفيش صناديق لسه</Empty> : <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>الصندوق</th><th>الدولاب / الرف</th><th class="n">السعة</th><th class="n">الملفات</th><th class="n">المتاح</th><th class="n">الرقم التالي</th><th class="n">خارج</th><th></th></tr></thead>
      <tbody>{stats.map((b) => <tr key={b.id}>
        <td><b>{b.name}</b>{b.place ? <><br /><small class="mute">{b.place}</small></> : ''}</td><td>{[b.cabinet, b.shelf].filter(Boolean).join(' / ') || '—'}</td>
        <td class="n">{b.capacity || '—'}</td><td class="n">{b.count}</td><td class="n">{b.free == null ? '—' : <span class={b.free <= 2 ? 'bad' : ''}>{b.free}</span>}</td><td class="n">{b.next}</td><td class="n">{b.out || ''}</td>
        <td><span class="row" style={{ gap: 6, flexWrap: 'nowrap' }}><button class="btn sm" onClick={() => printBox(b, archive, idx, settings.office)}><Icon name="printer" size={15} />كشف الصندوق</button>{can('cases') && <button class="btn sm" onClick={() => setEd(b)}>تعديل</button>}</span></td>
      </tr>)}</tbody>
    </table></div>}
    {ed && <BoxModal b={ed} onClose={() => setEd(null)} />}
  </>);
}

function BoxModal({ b, onClose }) {
  const { boxes = [], archive = [], db } = useAdmin();
  const [f, setF] = useState({ ...b });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const used = archive.some((x) => x.box === b.name);
  const save = async () => {
    const n = f.name.trim(); if (!n) return toast('اكتب اسم الصندوق');
    if (boxes.some((x) => x.id !== f.id && x.name === n)) return toast('الاسم ده موجود');
    const ok = await run(async () => {
      await db.saveBox({ ...f, name: n, capacity: +f.capacity || 0 });
      if (b.id && b.name !== n) for (const x of archive.filter((y) => y.box === b.name)) await db.saveArchive({ ...x, box: n });
    }, 'اتحفظ الصندوق');
    if (ok) onClose();
  };
  return (
    <Modal title={b.id ? b.name : 'صندوق جديد'} onClose={onClose}>
      <div class="form">
        <Field label="اسم الصندوق"><input value={f.name} onInput={set('name')} placeholder="مثلًا: صندوق رقم (26)" /></Field>
        <div class="f2"><Field label="الدولاب"><input value={f.cabinet} onInput={set('cabinet')} /></Field><Field label="الرف"><input value={f.shelf} onInput={set('shelf')} /></Field><Field label="السعة"><input value={f.capacity} onInput={set('capacity')} inputmode="numeric" /></Field></div>
        <Field label="المكان"><input value={f.place} onInput={set('place')} /></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>حفظ</button>{b.id && !used && <SureButton cls="btn bad" onClick={() => run(() => db.deleteBox(b.id), 'اتمسح').then(onClose)}>مسح</SureButton>}<button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

function ArchiveSettings() {
  const { settings, db, can } = useAdmin();
  const A = archSettings(settings);
  const [f, setF] = useState({ reviewYears: A.reviewYears, outDays: A.outDays, types: A.types.join('\n'), lastDone: A.lastDone.join('\n') });
  const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  return (<>
    {can('settings') && <section class="card form">
      <h3><Icon name="settings" />إعدادات الحفظ</h3>
      <div class="f2">
        <Field label="مراجعة الملف بعد كام سنة من الحفظ" hint="فاضي أو 0 = مفيش مراجعة"><input value={f.reviewYears} onInput={(e) => setF({ ...f, reviewYears: e.target.value })} inputmode="numeric" /></Field>
        <Field label="المحامي يتفكّر يرجّع الملف بعد كام يوم" hint="0 = من غير تذكير"><input value={f.outDays} onInput={(e) => setF({ ...f, outDays: e.target.value })} inputmode="numeric" /></Field>
      </div>
      <div class="f2">
        <Field label="أنواع الملفات (كل نوع في سطر)"><textarea rows={6} value={f.types} onInput={(e) => setF({ ...f, types: e.target.value })} /></Field>
        <Field label="آخر ما تم (كل اختيار في سطر)"><textarea rows={6} value={f.lastDone} onInput={(e) => setF({ ...f, lastDone: e.target.value })} /></Field>
      </div>
      <div><button class="btn pri" onClick={() => run(() => db.saveSettings({ archive: { reviewYears: +f.reviewYears || 0, outDays: +f.outDays || 0, types: lines(f.types), lastDone: lines(f.lastDone) } }), 'اتحفظ')}>حفظ</button></div>
    </section>}
    {can('settings') && <ImportSheets />}
  </>);
}

/** One-time import of the archive sheet and the POA book; new names become clients marked for review. */
export function ImportSheets() {
  const { lists, db, settings, archive = [], poas = [], me } = useAdmin();
  const [plan, setPlan] = useState(null), [busy, setBusy] = useState('');
  const read = async (file, kind) => {
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
      const r = kind === 'arch' ? readArchiveSheet(XLSX, wb) : readPoaSheet(XLSX, wb);
      const names = kind === 'arch' ? r.files.map((f) => f.client) : r.poas.flatMap((p) => p.names);
      const owners = [me?.name].filter(Boolean);
      const { entities, ids } = ensureEntities(lists.entities, names, eid, owners);
      const added = entities.length - lists.entities.length;
      const office = lists.entities.find((e) => e.type === 'office');
      const toOffice = [...new Set(names.map((n) => String(n).replace(/\s+/g, ' ').trim()))].filter((n) => office && ids[n] === office.id);
      setPlan({ kind, r, entities, ids, added, toOffice });
    } catch (e) { toast(e.message || String(e)); }
  };
  const go = async () => {
    const { kind, r, entities, ids } = plan; setBusy('…');
    const ok = await run(async () => {
      if (entities.length !== lists.entities.length) { setBusy('بيضيف الموكلين الجداد…'); const add = entities.slice(lists.entities.length); await db.updateLists((cur) => ({ ...cur, entities: [...(cur.entities || []), ...add.filter((e) => !(cur.entities || []).some((x) => x.id === e.id))] })); }
      if (kind === 'arch') {
        const A = archSettings(settings);
        const files = r.files.map(({ client, ...f }) => ({ ...f, cc: ids[client.replace(/\s+/g, ' ').trim()] || '', client, review: f.review || addYears(f.d, r.reviewYears || A.reviewYears), ts: Date.now() }));
        await db.importArchivePoa({ files, boxes: r.boxes }, setBusy);
        const legal = settings.legal || {}; const bodies = [...new Set([...(legal.bodies || []), ...r.bodies])];
        await db.saveSettings({ archive: { ...(settings.archive || {}), reviewYears: r.reviewYears || A.reviewYears, outDays: A.outDays, types: [...new Set([...A.types, ...r.types])], lastDone: [...new Set([...r.lastDone, ...A.lastDone])] }, legal: { ...legal, bodies } });
      } else {
        const out = r.poas.map((p) => ({ ...p, ccs: [...new Set(p.names.map((n) => ids[n.replace(/\s+/g, ' ').trim()]).filter(Boolean))], ts: Date.now() }));
        await db.importArchivePoa({ poas: out }, setBusy);
      }
    }, 'خلص النقل');
    setBusy(''); if (ok) setPlan(null);
  };
  return (
    <section class="card form">
      <h3><Icon name="file-up" />نقل الشيتات للبرنامج (مرة واحدة)</h3>
      <div class="mute" style={{ fontSize: 13 }}>بعد النقل البرنامج بيبقى هو المكان الوحيد للتسجيل. الأسماء اللي مالهاش مقابل في الموكلين بتتضاف موكلين جداد وبتظهرلك في «الموكلين» ← «راجع الربط».</div>
      <div class="f2">
        <Field label={`شيت الحفظ${archive.length ? ` (فيه دلوقتي ${toArDigits(archive.length)} ملف)` : ''}`}><input type="file" accept=".xlsx,.xlsm" onChange={(e) => e.target.files[0] && read(e.target.files[0], 'arch')} /></Field>
        <Field label={`دفتر التوكيلات${poas.length ? ` (فيه دلوقتي ${toArDigits(poas.length)} توكيل)` : ''}`}><input type="file" accept=".xlsx,.xlsm" onChange={(e) => e.target.files[0] && read(e.target.files[0], 'poa')} /></Field>
      </div>
      {plan && <div class="card" style={{ background: 'var(--bg)' }}>
        {plan.kind === 'arch'
          ? <div>لقيت <b>{toArDigits(plan.r.files.length)}</b> ملف في <b>{toArDigits(plan.r.boxes.length)}</b> صندوق، و{toArDigits(plan.r.bodies.length)} جهة إدارية.</div>
          : <div>لقيت <b>{toArDigits(plan.r.poas.length)}</b> توكيل.</div>}
        <div>موكلين اتربطوا بالموجودين: <b>{toArDigits(Object.keys(plan.ids).length - plan.added)}</b> — موكلين جداد هيتضافوا للمراجعة: <b>{toArDigits(plan.added)}</b></div>
        {plan.toOffice?.length > 0 && <div class="alert" style={{ marginTop: 6 }}><Icon name="building-2" /><span>أسماء بتخص المكتب نفسه وهتتربط بـ«المكتب» مش بموكل جديد: <b>{plan.toOffice.join('، ')}</b></span></div>}
        {(plan.kind === 'arch' ? archive.length : poas.length) > 0 && <div class="alert amber" style={{ marginTop: 6 }}>اللي موجود دلوقتي في البرنامج هيتمسح ويتحط مكانه اللي في الشيت.</div>}
        <div class="row" style={{ gap: 8, marginTop: 8 }}><SureButton cls="btn pri" onClick={go}>{busy || 'انقل'}</SureButton><button class="btn" onClick={() => setPlan(null)}>إلغاء</button></div>
      </div>}
    </section>
  );
}

// ---------------------------------------------------------------- POA book page
export function Poas() {
  const { poas = [], cases = [], idx, lists, db, user, settings, can } = useAdmin();
  const [q, setQ] = useState(''), [st, setSt] = useState(''), [open, setOpen] = useState(null);
  const pend = poas.filter((p) => p.pending);
  const shown = poas.filter((p) => !p.pending && (!st || p.status === st));
  const edit = can('cases') || can('clients');
  return (<>
    <Top title="دفتر التوكيلات">{edit && <button class="btn pri" onClick={() => setOpen({})}><Icon name="plus" />توكيل جديد</button>}</Top>
    <div class="page">
      {pend.length > 0 && <section class="card" style={{ border: '2px solid #ef9f27' }}>
        <b><Icon name="inbox" /> توكيلات ضافها المحامين ({toArDigits(pend.length)})</b>
        {pend.map((p) => <div key={p.id} class="act"><span>{p.names?.join('، ')} · {p.no} / {p.year} · <small class="mute">{idx.hol[p.reqH]?.name}</small></span><button class="btn sm fixed" onClick={() => setOpen(p)}>راجع واعتمد</button></div>)}
      </section>}
      <div class="row" style={{ gap: 8 }}>
        <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="دوّر بالموكل أو رقم التوكيل أو مكتب التوثيق أو الوكيل أو الرقم الداخلي" style={{ flex: 1, minWidth: 260 }} />
        <select value={st} onChange={(e) => setSt(e.target.value)} style={{ width: 'auto', flex: 'none' }}><option value="">كل الحالات</option>{['ساري', 'ملغي', 'منتهي'].map((x) => <option>{x}</option>)}</select>
      </div>
      <PoaTable poas={shown} idx={idx} q={q} onOpen={edit ? setOpen : null} />
    </div>
    {open && <PoaModal p0={open.id ? open : null} poas={poas} entities={lists.entities} cases={cases} settings={settings} db={db} by={user.uid} onClose={() => setOpen(null)} />}
  </>);
}
