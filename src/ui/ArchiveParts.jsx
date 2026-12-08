// Archive (الحفظ) and power of attorney (التوكيلات) pieces shared by the office and the lawyers.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { Modal, Field, Combo, run, toast, Icon, SureButton, Empty, DateInput, useSortDir, SortToggle, byDir } from './kit.jsx';
import { fmtDate, today, toArDigits, esc } from './format.js';
import { htmlToPdf } from './platform.js';
import { loose } from '../core/lists.js';
import { caseTitle, sessionsOf } from '../core/cases.js';
import { legalLists } from '../core/legal.js';
import { FILE_STATUS, FILE_TYPES, LAST_DONE, POA_STATUS, POA_ORIGIN, POA_CAPACITY, nextNo, noTaken, addYears, fileKey, poaText, poaTitle, poaKey } from '../core/archive.js';

const POA_PER_FILE = 50; // كل ملف/دفتر توكيلات يشيل 50 توكيل؛ الملف = ceil(الرقم الداخلي / 50)
const ST_TAG = { 'بالحفظ': 'green', 'خرج مؤقتا': 'amber', 'تم تسليمه للموكل': '', 'تم إعدامه': 'red' };
export const archSettings = (settings) => ({ reviewYears: settings?.archive?.reviewYears ?? 10, outDays: settings?.archive?.outDays ?? 7, types: settings?.archive?.types?.length ? settings.archive.types : FILE_TYPES, lastDone: settings?.archive?.lastDone?.length ? settings.archive.lastDone : LAST_DONE });
export const entName = (idx, f) => idx.ent[f.cc]?.name || f.client || '';

/** Prefill an archive file from a case and its last decision. */
export function fileFromCase(c, sessions = []) {
  const done = sessionsOf(sessions, c.id).filter((s) => s.status === 'done').sort((a, b) => (a.d < b.d ? 1 : -1))[0];
  return { caseId: c.id, cc: c.cc, opponent: c.work ? '' : (c.opponent || ''), caseNo: c.work ? '' : (c.no || ''), year: c.work ? '' : (c.year || ''), court: c.court || '', circuit: c.work ? '' : (c.circuit || ''), subject: c.subject || '', workType: c.work ? (c.workType || '') : '', type: c.work ? 'عمل إداري' : 'قضية',
    last: done ? (done.decision === 'حكم' ? (done.note || 'حكم') : done.decision) : '', poa: c.poa || '' };
}

// ---------------------------------------------------------------- printing
const PAGE = '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>body{font-family:Tahoma,Arial;padding:24px;font-size:13px}h1{font-size:20px;margin:0 0 8px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:6px;text-align:right}th{background:#f2f2f2}.big td{font-size:16px;padding:10px}.k{width:28%;background:#f7f7f7;font-weight:bold}</style></head><body>';
export function printCover(f, idx, office) {
  const r = (k, v) => `<tr><td class="k">${esc(k)}</td><td>${esc(v ?? '')}</td></tr>`;
  const html = `${PAGE}<h1>${esc(office?.name || '')} — ملف حفظ</h1><table class="big">${r('الصندوق', f.box)}${r('رقم الحفظ', f.no)}${r('الموكل', entName(idx, f))}${r('الخصم', f.opponent)}${r('رقم الدعوى', f.caseNo ? `${f.caseNo}${f.year ? ' لسنة ' + f.year : ''}` : '')}${r('المحكمة أو الجهة', f.court)}${r('الدائرة', f.circuit)}${r('الموضوع', f.subject)}${r('آخر ما تم', f.last)}${r('نوع الملف', f.type)}${r('تاريخ الحفظ', fmtDate(f.d))}${f.originals ? r('أصول داخل الملف', f.originalsNote || 'نعم') : ''}</table></body></html>`;
  return htmlToPdf(html, `غلاف ملف ${f.box} - ${f.no}.pdf`, { sub: 'الحفظ' });
}
export function printBox(box, files, idx, office) {
  const list = files.filter((f) => f.box === box.name && !f.pending).sort((a, b) => a.no - b.no);
  const html = `${PAGE}<h1>${esc(office?.name || '')} — كشف ${esc(box.name)}</h1><div>${esc([box.cabinet && 'الدولاب ' + box.cabinet, box.shelf && 'الرف ' + box.shelf, box.place].filter(Boolean).join(' · '))} — عدد الملفات: ${list.filter((f) => f.status !== 'تم إعدامه').length}</div><br><table><tr><th>م الحفظ</th><th>الموكل</th><th>الخصم</th><th>رقم الدعوى</th><th>الموضوع</th><th>آخر ما تم</th><th>الحالة</th></tr>${list.map((f) => `<tr><td>${esc(f.no)}</td><td>${esc(entName(idx, f))}</td><td>${esc(f.opponent)}</td><td>${esc(f.caseNo)}${f.year ? ' / ' + esc(f.year) : ''}</td><td>${esc(f.subject)}</td><td>${esc(f.last)}</td><td>${esc(f.status)}</td></tr>`).join('')}</table></body></html>`;
  return htmlToPdf(html, `كشف ${box.name}.pdf`, { sub: 'الحفظ' });
}

// ---------------------------------------------------------------- one archive file
/** mode: 'office' (full), 'request' (a lawyer asks to archive his case file; the office gives the number). */
export function ArchiveModal({ f0, files, boxes, entities, settings, db, by, reqH, idx, mode = 'office', onClose }) {
  const A = archSettings(settings);
  const L = legalLists(settings);
  const isNew = !f0?.id;
  const [f, setF] = useState(() => { const base = { d: today(), status: 'بالحفظ', type: 'قضية', originals: false, box: '', no: '', cc: '', client: '', opponent: '', caseNo: '', year: '', court: '', circuit: '', subject: '', workType: '', last: '', originalsNote: '', path: '', notes: '', ...f0 }; if (base.cc && !base.box) { const e = entities.find((x) => x.id === base.cc); if (e && e.arch) base.box = e.name; } return base; });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const isWork = f.type === 'عمل إداري';
  const ownBoxOf = (id) => { const e = entities.find((x) => x.id === id); return e && e.arch ? e.name : ''; }; // a client with his own archive → his box is his name
  const setCc = (id) => setF((x) => { const own = ownBoxOf(id); return own ? { ...x, cc: id, box: own, no: mode === 'request' ? '' : nextNo(files.filter((y) => y.id !== x.id && !y.pending), own) } : { ...x, cc: id }; });
  const pickBox = (b) => setF((x) => ({ ...x, box: b, no: isNew || x.box !== b ? (mode === 'request' ? '' : nextNo(files.filter((y) => y.id !== x.id && !y.pending), b)) : x.no }));
  const bodies = [...L.courts.map((c) => c.name), ...(settings?.legal?.bodies || [])];
  const editingApproved = mode === 'request' && f0?.id && !f0.pending; // a lawyer proposing a change to an already-archived file
  const save = async () => {
    if (!f.cc && !f.client.trim()) return toast('اختار الموكل');
    if (!f.box) return toast('اختار الصندوق');
    if (mode === 'office') {
      if (!+f.no) return toast('اكتب رقم الحفظ');
      if (!f.editOf && noTaken(files.filter((y) => !y.pending), f.box, f.no, f.id)) return toast(`الرقم ${f.no} موجود قبل كده في ${f.box}`);
    }
    const out = { ...f, no: +f.no || 0, review: f.review || addYears(f.d, A.reviewYears), upd: Date.now(), by: f.by || by, ts: f.ts || Date.now() };
    if (mode === 'request') {
      if (editingApproved) { delete out.id; out.editOf = f0.id; }
      Object.assign(out, { pending: true, by, reqH });
    } else if (out.pending) {
      if (out.editOf) {
        const target = out.editOf, propId = out.id; const applied = { ...out, id: target, pending: false, approvedAt: Date.now() }; delete applied.editOf;
        if (await run(async () => { await db.saveArchive(applied); await db.deleteArchive(propId); }, 'اتعتمد التعديل')) onClose();
        return;
      }
      Object.assign(out, { pending: false, approvedAt: Date.now() });
    }
    const ok = await run(() => db.saveArchive(out), mode === 'request' ? (editingApproved ? 'اتبعت التعديل، والمكتب هيراجعه' : 'اتبعت طلب الحفظ، والمكتب هيراجعه') : 'اتحفظ الملف');
    if (ok) onClose();
  };
  const ro = mode === 'request' && !editingApproved; // when proposing an edit, let the lawyer change the fields
  return (
    <Modal title={editingApproved ? `تعديل ملف ${f.box} — ${toArDigits(f.no || '؟')}` : isNew ? (ro ? 'اطلب حفظ الملف' : 'ملف حفظ جديد') : `ملف ${f.box} — ${toArDigits(f.no || '؟')}`} onClose={onClose} wide>
      <div class="form">
        {editingApproved && <div class="alert amber"><Icon name="pencil" />تعديل هيتبعت للمكتب للاعتماد — الملف الأصلي مش هيتغير غير بعد الاعتماد.</div>}
        {f0?.pending && mode === 'office' && <div class="alert amber"><Icon name="inbox" />{f0.editOf ? 'تعديل على ملف موجود — راجعه واعتمده علشان يتطبق.' : `طلب حفظ من ${idx.hol[f0.reqH]?.name || 'محامي'} — راجع البيانات واختار رقم الحفظ واحفظ علشان يتعتمد.`}</div>}
        <div class="f2">
          <Field label="الموكل">{f.cc || !f.client ? <Combo value={f.cc} onChange={setCc} options={entities} /> : <input value={f.client} onInput={(e) => set('client')(e.target.value)} />}</Field>
          {isWork
            ? <Field label="الجهة"><input value={f.court} list="arch-bodies" onInput={(e) => set('court')(e.target.value)} /><datalist id="arch-bodies">{bodies.map((x) => <option value={x} />)}</datalist></Field>
            : <Field label="الخصم"><input value={f.opponent} onInput={(e) => set('opponent')(e.target.value)} /></Field>}
        </div>
        {!isWork && <div class="f2">
          <Field label="رقم الدعوى"><input value={f.caseNo} onInput={(e) => set('caseNo')(e.target.value)} /></Field>
          <Field label="السنة"><input value={f.year} onInput={(e) => set('year')(e.target.value)} /></Field>
          <Field label="المحكمة أو الجهة"><input value={f.court} list="arch-bodies" onInput={(e) => set('court')(e.target.value)} /><datalist id="arch-bodies">{bodies.map((x) => <option value={x} />)}</datalist></Field>
          <Field label="الدائرة"><input value={f.circuit} onInput={(e) => set('circuit')(e.target.value)} /></Field>
        </div>}
        <div class="f2">
          {isWork && <Field label="نوع العمل الإداري"><input value={f.workType} list="arch-worktypes" onInput={(e) => set('workType')(e.target.value)} /><datalist id="arch-worktypes">{(settings?.legal?.workTypes || L.workTypes || []).map((x) => <option value={typeof x === 'string' ? x : x.name} />)}</datalist></Field>}
          <Field label="الموضوع"><input value={f.subject} onInput={(e) => set('subject')(e.target.value)} /></Field>
          <Field label="نوع الملف"><select value={f.type} onChange={(e) => set('type')(e.target.value)}>{[...new Set([...A.types, 'عمل إداري', f.type].filter(Boolean))].map((x) => <option>{x}</option>)}</select></Field>
          <Field label="آخر ما تم"><input value={f.last} list="arch-last" onInput={(e) => set('last')(e.target.value)} /><datalist id="arch-last">{A.lastDone.map((x) => <option value={x} />)}</datalist></Field>
        </div>
        <div class="f2">
          <Field label="الصندوق"><select value={f.box} onChange={(e) => pickBox(e.target.value)}><option value="">اختار…</option>{(f.box && !boxes.some((b) => b.name === f.box) ? [...boxes, { name: f.box }] : boxes).map((b) => <option value={b.name}>{b.name}{b.free != null ? ` — فاضي ${b.free}` : ''}</option>)}</select></Field>
          {!ro && <Field label="رقم الحفظ" hint={f.box ? `الرقم التالي في الصندوق: ${toArDigits(nextNo(files.filter((y) => y.id !== f.id && !y.pending), f.box))}` : ''}><input value={f.no} onInput={(e) => set('no')(e.target.value)} inputmode="numeric" /></Field>}
          <Field label="تاريخ الحفظ"><DateInput value={f.d} onInput={(e) => set('d')(e.target.value)} /></Field>
        </div>
        <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={f.originals} onChange={(e) => set('originals')(e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} />فيه أصول داخل الملف</label>
        {f.originals && <Field label="بيان الأصول"><input value={f.originalsNote} onInput={(e) => set('originalsNote')(e.target.value)} placeholder="مثلًا: أصل التوكيل، أصل العقد" /></Field>}
        {!ro && !isNew && <div class="f2">
          <Field label="حالة الملف"><select value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value, moveDate: e.target.value === 'بالحفظ' ? '' : x.moveDate || today(), to: e.target.value === 'بالحفظ' ? '' : x.to }))}>{FILE_STATUS.map((x) => <option>{x}</option>)}</select></Field>
          {f.status !== 'بالحفظ' && <Field label="تاريخ الحركة"><DateInput value={f.moveDate || ''} onInput={(e) => set('moveDate')(e.target.value)} /></Field>}
          {f.status === 'خرج مؤقتا' && <Field label="المحامي المستلم"><select value={f.toH || ''} onChange={(e) => setF((x) => ({ ...x, toH: e.target.value, to: idx.hol[e.target.value]?.name || '' }))}><option value="">اختار…</option>{Object.values(idx.hol).filter((x) => !x.treasury && !x.off).map((x) => <option value={x.id}>{x.name}</option>)}</select></Field>}
          {f.status === 'تم تسليمه للموكل' && <Field label="المستلم"><input value={f.to || ''} onInput={(e) => set('to')(e.target.value)} /></Field>}
        </div>}
        {!isWork && <Field label="مكان النسخة الإلكترونية على الجهاز (اختياري)"><input value={f.path} onInput={(e) => set('path')(e.target.value)} dir="ltr" placeholder="D:\\الحفظ\\..." /></Field>}
        <Field label="ملاحظات"><input value={f.notes} onInput={(e) => set('notes')(e.target.value)} /></Field>
      </div>
      <div class="acts">
        <button class="btn pri" onClick={save}>{editingApproved ? 'ابعت التعديل للمكتب' : ro ? 'ابعت طلب الحفظ' : f0?.pending ? 'اعتمد واحفظ' : 'حفظ'}</button>
        <button class="btn" title="يغيّر نوع الملف مع الاحتفاظ بكل بياناته" onClick={() => setF((x) => ({ ...x, type: x.type === 'عمل إداري' ? (A.types[0] || 'قضية') : 'عمل إداري' }))}><Icon name="repeat" />{isWork ? 'حوّله لقضية' : 'حوّله لعمل إداري'}</button>
        {!isNew && !ro && !editingApproved && <button class="btn" onClick={() => printCover(f, idx, settings.office)}><Icon name="printer" />غلاف الملف</button>}
        {!isNew && !editingApproved && <SureButton cls="btn bad" onClick={() => run(() => db.deleteArchive(f.id), 'اتمسح').then(onClose)}>{f0?.pending ? 'رفض الطلب' : 'مسح'}</SureButton>}
        <button class="btn" onClick={onClose}>إلغاء</button>
      </div>
    </Modal>
  );
}

/** Search table of archived files. */
export function ArchiveTable({ files, idx, onOpen, q, limit = 300, kind = 'case' }) {
  const k = loose(q || '');
  const [dir, setDir] = useSortDir('archive');
  const sorted = useMemo(() => files.filter((f) => !k || k.split(/\s+/).every((w) => fileKey(f, entName(idx, f)).includes(w))).sort((a, b) => (a.d < b.d ? 1 : -1)), [files, k]);
  const list = byDir(sorted, dir);
  if (!list.length) return <Empty>مفيش ملفات</Empty>;
  const work = kind === 'work';
  return (<>
    <div class="row" style={{ justifyContent: 'space-between' }}><span class="mute" style={{ fontSize: 13 }}>{toArDigits(list.length)} ملف</span><SortToggle value={dir} onChange={setDir} /></div>
    <div class="tbl-wrap"><table class="tbl">
      <thead>{work
        ? <tr><th>الموكل</th><th>الجهة</th><th>نوع العمل</th><th>الموضوع / آخر ما تم</th><th>الصندوق</th><th>الحالة</th></tr>
        : <tr><th>الموكل</th><th>الخصم</th><th>الدعوى</th><th>الموضوع / آخر ما تم</th><th>الصندوق</th><th>الحالة</th></tr>}</thead>
      <tbody>{list.slice(0, limit).map((f) => (
        <tr key={f.id} class={(onOpen ? 'click' : '') + (f.status === 'خرج مؤقتا' ? ' hint-row' : '')} onClick={() => onOpen && onOpen(f)}>
          <td>{entName(idx, f)}{f.originals && <span class="tag green" style={{ marginInlineStart: 6 }}>أصول</span>}</td>
          {work
            ? <><td>{f.court || '—'}</td><td>{f.workType || '—'}</td></>
            : <><td>{f.opponent}</td><td class="num">{f.caseNo}{f.year ? ' / ' + f.year : ''}<br /><small class="mute">{f.court}{f.circuit ? ' — د' + f.circuit : ''}</small></td></>}
          <td>{f.subject}<br /><small class="mute">{f.last}</small></td>
          <td>{f.box}<br /><small class="mute">رقم {toArDigits(f.no || '؟')}</small></td>
          <td>{f.pending ? <span class="tag amber">مستني اعتماد</span> : <span class={'tag ' + (ST_TAG[f.status] || '')}>{f.status}</span>}{f.status === 'خرج مؤقتا' && f.to ? <><br /><small class="mute">مع {f.to.split(' ')[0]} من {fmtDate(f.moveDate)}</small></> : ''}</td>
        </tr>))}</tbody>
    </table></div>
    {list.length > limit && <div class="mute">ظاهر أول {toArDigits(limit)} من {toArDigits(list.length)} — دوّر علشان تضيّق</div>}
  </>);
}

// ---------------------------------------------------------------- power of attorney
export function PoaModal({ p0, poas, entities, cases = [], settings, db, by, reqH, mode = 'office', onClose }) {
  const isNew = !p0?.id;
  const nextSeq = Math.max(0, ...poas.map((x) => +x.seq || 0)) + 1;
  const fileOf = (seq) => (+seq > 0 ? String(Math.ceil(+seq / POA_PER_FILE)) : ''); // كل ملف يشيل 50 توكيل
  const [p, setP] = useState(() => ({ seq: nextSeq, binder: fileOf(nextSeq), ccs: [], names: [], capacity: 'عن نفسه', onBehalf: '', no: '', letter: '', year: today().slice(0, 4), office: '', type: 'توكيل رسمي عام في القضايا', date: '', agents: [], status: 'ساري', revokedBy: '', origin: 'بالمكتب', path: '', notes: '', ...p0 }));
  const set = (k) => (v) => setP((x) => ({ ...x, [k]: v }));
  const [ag, setAg] = useState('');
  const uniq = (k) => [...new Set(poas.flatMap((x) => (Array.isArray(x[k]) ? x[k] : [x[k]])).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const linked = cases.filter((c) => c.poaId === p.id || (p.seq && String(c.poa) === String(p.seq)));
  const editingApproved = mode === 'request' && p0?.id && !p0.pending; // a lawyer proposing a change to an already-approved POA
  const save = async () => {
    if (!p.ccs.length) return toast('اختار الموكل');
    if (!String(p.no).trim()) return toast('اكتب رقم التوكيل');
    if (!editingApproved && !p.editOf && poas.some((x) => x.id !== p.id && +x.seq === +p.seq)) return toast(`الرقم الداخلي ${p.seq} مستخدم قبل كده`);
    const out = { ...p, seq: +p.seq, names: p.ccs.map((id) => entities.find((e) => e.id === id)?.name || ''), upd: Date.now(), by: p.by || by, ts: p.ts || Date.now() };
    if (mode === 'request') {
      if (editingApproved) { delete out.id; out.editOf = p0.id; } // a separate pending proposal — the original stays untouched
      Object.assign(out, { pending: true, by, reqH });
    } else if (out.pending) {
      if (out.editOf) { // office approving a lawyer's edit → apply onto the original and drop the proposal
        const target = out.editOf, propId = out.id; const applied = { ...out, id: target, pending: false, approvedAt: Date.now() }; delete applied.editOf;
        if (await run(async () => { await db.savePoa(applied); await db.deletePoa(propId); }, 'اتعتمد التعديل')) onClose();
        return;
      }
      Object.assign(out, { pending: false, approvedAt: Date.now() });
    }
    if (await run(() => db.savePoa(out), mode === 'request' ? (editingApproved ? 'اتبعت التعديل، والمكتب هيراجعه' : 'اتبعت التوكيل، والمكتب هيراجعه') : 'اتحفظ التوكيل')) onClose();
  };
  return (
    <Modal title={editingApproved ? `تعديل توكيل ${poaTitle(p)}` : isNew ? 'توكيل جديد' : `توكيل ${poaTitle(p)}`} onClose={onClose} wide>
      <div class="form">
        {editingApproved && <div class="alert amber"><Icon name="pencil" />تعديل هيتبعت للمكتب للاعتماد — التوكيل الأصلي مش هيتغير غير بعد الاعتماد.</div>}
        {p0?.pending && mode === 'office' && <div class="alert amber"><Icon name="inbox" />{p0.editOf ? 'تعديل على توكيل موجود — راجعه واعتمده علشان يتطبق.' : 'توكيل ضافه محامي — راجعه واحفظ علشان يتعتمد.'}</div>}
        <Field label="الموكلين في التوكيل">
          <div class="row" style={{ gap: 6 }}>{p.ccs.map((id) => <span key={id} class="tag">{entities.find((e) => e.id === id)?.name || id} <button class="lnk bad" onClick={() => set('ccs')(p.ccs.filter((x) => x !== id))}>×</button></span>)}</div>
          <Combo value="" onChange={(id) => id && !p.ccs.includes(id) && set('ccs')([...p.ccs, id])} options={entities} placeholder="+ ضيف موكل" />
        </Field>
        <div class="f2">
          <Field label="صفة الموكل"><select value={p.capacity} onChange={(e) => set('capacity')(e.target.value)}>{POA_CAPACITY.map((x) => <option>{x}</option>)}</select></Field>
          {p.capacity !== 'عن نفسه' && <Field label="بالصفة عن (الشركة / الأصيل)"><input value={p.onBehalf} list="poa-beh" onInput={(e) => set('onBehalf')(e.target.value)} /><datalist id="poa-beh">{uniq('onBehalf').map((x) => <option value={x} />)}</datalist></Field>}
        </div>
        <div class="f2">
          <Field label="رقم التوكيل"><input value={p.no} onInput={(e) => set('no')(e.target.value)} inputmode="numeric" /></Field>
          <Field label="الحرف"><input value={p.letter} onInput={(e) => set('letter')(e.target.value)} style={{ maxWidth: 90 }} /></Field>
          <Field label="السنة"><input value={p.year} onInput={(e) => set('year')(e.target.value)} inputmode="numeric" /></Field>
          <Field label="تاريخ التوكيل"><DateInput value={p.date} onInput={(e) => set('date')(e.target.value)} /></Field>
        </div>
        <div class="f2">
          <Field label="مكتب التوثيق"><input value={p.office} list="poa-off" onInput={(e) => set('office')(e.target.value)} /><datalist id="poa-off">{uniq('office').map((x) => <option value={x} />)}</datalist></Field>
          <Field label="نوع التوكيل"><input value={p.type} list="poa-type" onInput={(e) => set('type')(e.target.value)} /><datalist id="poa-type">{uniq('type').map((x) => <option value={x} />)}</datalist></Field>
        </div>
        <Field label="المحامين / الوكلاء">
          <div class="row" style={{ gap: 6 }}>{p.agents.map((a) => <span key={a} class="tag">{a} <button class="lnk bad" onClick={() => set('agents')(p.agents.filter((x) => x !== a))}>×</button></span>)}</div>
          <div class="row" style={{ gap: 6 }}><input value={ag} list="poa-ag" onInput={(e) => setAg(e.target.value)} placeholder="اسم الوكيل" style={{ maxWidth: 320 }} /><datalist id="poa-ag">{uniq('agents').map((x) => <option value={x} />)}</datalist><button class="btn sm" onClick={() => { const a = ag.trim(); if (a && !p.agents.includes(a)) set('agents')([...p.agents, a]); setAg(''); }}>إضافة</button></div>
        </Field>
        <div class="f2">
          <Field label="الحالة"><select value={p.status} onChange={(e) => set('status')(e.target.value)}>{POA_STATUS.map((x) => <option>{x}</option>)}</select></Field>
          {p.status === 'ملغي' && <Field label="اتلغى بالإقرار رقم (الرقم الداخلي)"><input value={p.revokedBy} onInput={(e) => set('revokedBy')(e.target.value)} /></Field>}
          <Field label="مكان أصل التوكيل"><select value={p.origin} onChange={(e) => set('origin')(e.target.value)}><option value="">—</option>{POA_ORIGIN.map((x) => <option>{x}</option>)}</select></Field>
        </div>
        <div class="f2">
          <Field label="الرقم الداخلي (م)" hint="الرقم المكتوب على التوكيل في المكتب"><input value={p.seq} onInput={(e) => { const v = e.target.value; setP((x) => ({ ...x, seq: v, binder: fileOf(v) })); }} inputmode="numeric" /></Field>
          <Field label="الملف / الدفتر" hint={`كل ملف ${toArDigits(POA_PER_FILE)} توكيل — بيتحسب من الرقم الداخلي`}><input value={p.binder} onInput={(e) => set('binder')(e.target.value)} inputmode="numeric" /></Field>
          <Field label="مكان صورة التوكيل على الجهاز"><input value={p.path} onInput={(e) => set('path')(e.target.value)} dir="ltr" /></Field>
        </div>
        <Field label="ملاحظات"><input value={p.notes} onInput={(e) => set('notes')(e.target.value)} /></Field>
        <div class="card" style={{ background: 'var(--bg)' }}><small class="mute">صيغة التوكيل:</small><div>{poaText(p)}</div><button class="btn sm" onClick={() => { navigator.clipboard.writeText(poaText(p)); toast('اتنسخت'); }}><Icon name="copy" />نسخ</button></div>
        {linked.length > 0 && <div class="mute" style={{ fontSize: 13 }}>مربوط بـ {toArDigits(linked.length)} قضية: {linked.map((c) => caseTitle(c)).join('، ')}</div>}
      </div>
      <div class="acts">
        <button class="btn pri" onClick={save}>{mode === 'request' ? 'ابعت للمكتب' : p0?.pending ? 'اعتمد واحفظ' : 'حفظ'}</button>
        {!isNew && mode === 'office' && <SureButton cls="btn bad" onClick={() => run(() => db.deletePoa(p.id), 'اتمسح').then(onClose)}>{p0?.pending ? 'رفض' : 'مسح'}</SureButton>}
        <button class="btn" onClick={onClose}>إلغاء</button>
      </div>
    </Modal>
  );
}

export function PoaTable({ poas, idx, onOpen, q, limit = 300 }) {
  const k = loose(q || '');
  const [dir, setDir] = useSortDir('poas');
  const sorted = useMemo(() => poas.filter((p) => !k || k.split(/\s+/).every((w) => poaKey(p).includes(w))).sort((a, b) => (+b.seq || 0) - (+a.seq || 0)), [poas, k]);
  const list = byDir(sorted, dir);
  if (!list.length) return <Empty>مفيش توكيلات</Empty>;
  return (<>
    <div class="row" style={{ justifyContent: 'space-between' }}><span class="mute" style={{ fontSize: 13 }}>{toArDigits(list.length)} توكيل</span><SortToggle value={dir} onChange={setDir} /></div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>م</th><th>الموكل</th><th>التوكيل</th><th>مكتب التوثيق / النوع</th><th>الحالة</th><th></th></tr></thead>
      <tbody>{list.slice(0, limit).map((p) => (
        <tr key={p.id} class={onOpen ? 'click' : ''} onClick={() => onOpen && onOpen(p)}>
          <td class="num">{p.seq}</td>
          <td>{(p.ccs || []).map((id) => idx.ent[id]?.name).filter(Boolean).join('، ') || p.names?.join('، ')}{p.onBehalf ? <><br /><small class="mute">{p.capacity} عن {p.onBehalf}</small></> : ''}</td>
          <td class="num"><b>{poaTitle(p)}</b>{p.date ? <><br /><small class="mute">{fmtDate(p.date)}</small></> : ''}</td>
          <td>{p.office}<br /><small class="mute">{p.type}</small></td>
          <td>{p.pending ? <span class="tag amber">مستني اعتماد</span> : <span class={'tag ' + (p.status === 'ساري' ? 'green' : 'red')}>{p.status}</span>}</td>
          <td><button class="btn sm" onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(poaText(p)); toast('اتنسخت صيغة التوكيل'); }}><Icon name="copy" size={15} /></button></td>
        </tr>))}</tbody>
    </table></div>
    {list.length > limit && <div class="mute">ظاهر أول {toArDigits(limit)} من {toArDigits(list.length)}</div>}
  </>);
}
