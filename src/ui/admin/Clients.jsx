import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Icon, Empty, run, toast } from '../kit.jsx';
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

export function Clients() {
  const A = useAdmin();
  const { lists, calc, phones, can, db } = A;
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [neg, setNeg] = useState(false);
  const [open, setOpen] = useState(null);
  const [add, setAdd] = useState(false);
  const list = useMemo(() => {
    if (!calc) return [];
    const k = loose(q);
    return lists.entities.filter((e) => (!type || e.type === type) && (!k || loose(e.name).includes(k) || (phones[e.id] || '').includes(q)) && (!neg || (calc.b.ccs[e.id] || 0) < 0) && (!e.off || calc.b.ccs[e.id]))
      .map((e) => ({ e, bal: calc.b.ccs[e.id] || 0, out: calc.b.ccOut[e.id] || 0, inn: calc.b.ccIn[e.id] || 0 }))
      .sort((a, b) => a.bal - b.bal);
  }, [lists, calc, q, type, neg, phones]);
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
        <div class="card row">
          <input placeholder="دوّر بالاسم أو التليفون" value={q} onInput={(e) => setQ(e.target.value)} style={{ flex: '2 1 240px' }} />
          <div class="seg fixed"><button aria-pressed={!type} onClick={() => setType('')}>الكل</button><button aria-pressed={type === 'person'} onClick={() => setType('person')}>أشخاص</button><button aria-pressed={type === 'company'} onClick={() => setType('company')}>شركات</button></div>
          <label class="fixed row" style={{ gap: 6 }}><input type="checkbox" checked={neg} onChange={(e) => setNeg(e.target.checked)} style={{ width: 20, minHeight: 20 }} />عليهم فلوس بس</label>
        </div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>الموكل / الشركة</th><th>التليفون</th><th class="n">المصروفات</th><th class="n">المسدد</th><th class="n">الرصيد</th></tr></thead>
            <tbody>{list.map(({ e, bal, out, inn }) => (
              <tr key={e.id} class="click" onClick={() => setOpen(e.id)}>
                <td><span class="cell-main"><span class="tag">{ENT_TYPES[e.type]}</span>{e.name}</span></td>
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
  const { idx, phones, db, can } = useAdmin();
  const [phone, setPhone] = useState(phones[id] || '');
  const savePhone = () => run(() => db.savePhones({ ...phones, [id]: phone.trim() }), 'اتحفظ التليفون');
  return (
    <Modal title={`كشف حساب ${idx.ent[id]?.name}`} onClose={onClose} wide>
      {(can('settings') || can('reports')) && <div class="row" style={{ gap: 6, marginBottom: 10 }}><input value={phone} onInput={(e) => setPhone(e.target.value)} placeholder="تليفون الموكل (للواتساب)" style={{ width: 200 }} inputmode="tel" /><button class="btn sm" onClick={savePhone}>حفظ التليفون</button></div>}
      <ClientSheetPanel cc={id} />
    </Modal>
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
