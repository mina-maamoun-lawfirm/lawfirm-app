// «الضرائب والأعمال الشهرية»: the office's VAT invoices, the quarterly return (with what was paid to the tax office),
// and the monthly chores (cards, rent, bills…) ticked month by month. The owner only (config/vat, config/monthly).
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import * as XLSX from 'xlsx';
import { useAdmin, Top } from './AdminApp.jsx';
import { Icon, Modal, Field, Combo, Empty, run, toast, SureButton, DateInput, Money, useLocal } from '../kit.jsx';
import { fmtDate, today, toArDigits, parseAmount } from '../format.js';
import { loose } from '../../core/lists.js';
import { VAT_DEFAULTS, invoiceFigures, quarters, quarterOf, nextInvoiceNo, MONTHS, MONTHLY_DEFAULTS, itemDate, monthOf } from '../../core/vat.js';

const num = (n) => toArDigits(n);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const LV = { late: 'red', red: 'red', amber: 'amber', done: 'green' };

export function Taxes() {
  const { isOwner } = useAdmin();
  const [tab, setTab] = useLocal('taxes.tab', 'inv');
  if (!isOwner) return <><Top title="الضرائب والأعمال الشهرية" /><div class="page"><Empty>الصفحة دي لصاحب المكتب بس</Empty></div></>;
  return (
    <>
      <Top title="الضرائب والأعمال الشهرية" />
      <div class="page">
        <div class="seg" style={{ marginBottom: 10 }}>
          <button aria-pressed={tab === 'inv'} onClick={() => setTab('inv')}>فواتير القيمة المضافة</button>
          <button aria-pressed={tab === 'ret'} onClick={() => setTab('ret')}>الإقرارات كل ٣ شهور</button>
          <button aria-pressed={tab === 'mon'} onClick={() => setTab('mon')}>الأعمال الشهرية</button>
        </div>
        {tab === 'inv' ? <Invoices /> : tab === 'ret' ? <Returns /> : <Monthly />}
      </div>
    </>
  );
}

const useVat = () => { const { vat, db } = useAdmin(); const v = vat || {}; return { v, ready: vat !== null && vat !== undefined, save: (next) => run(() => db.saveVat(next)) }; };

// ---------------------------------------------------------------- invoices
function Invoices() {
  const { idx, lists } = useAdmin();
  const { v, ready, save } = useVat();
  const [year, setYear] = useLocal('taxes.year', today().slice(0, 4));
  const [edit, setEdit] = useState(null), [pay, setPay] = useState(null), [opts, setOpts] = useState(false);
  if (!ready) return <Empty>لحظة…</Empty>;
  const inv = v.invoices || [];
  const years = [...new Set([today().slice(0, 4), ...inv.map((x) => x.d.slice(0, 4))])].sort().reverse();
  const list = inv.filter((x) => year === 'all' || x.d.startsWith(year)).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : (parseInt(b.no, 10) || 0) - (parseInt(a.no, 10) || 0)));
  const F = list.map((x) => ({ x, f: invoiceFigures(x, v) }));
  const sum = (k) => F.reduce((a, { f }) => a + f[k], 0);
  const owed = inv.filter((x) => !x.paid).reduce((a, x) => a + invoiceFigures(x, v).due, 0);
  const name = (x) => idx.ent[x.cc]?.name || x.client || '—';
  const put = (rec) => save({ ...v, invoices: inv.some((x) => x.id === rec.id) ? inv.map((x) => (x.id === rec.id ? rec : x)) : [...inv, rec] });
  return (<>
    <div class="kboxes" style={{ marginBottom: 10 }}>
      <div class="kbox"><small class="mute">فواتير {year === 'all' ? 'كل السنين' : num(year)}</small><b style={{ fontSize: 20 }}>{num(list.length)}</b><small class="mute">بمبلغ <Money v={sum('net')} /></small></div>
      <div class="kbox mid"><small class="mute">القيمة المضافة عليها</small><b style={{ fontSize: 20 }}><Money v={sum('tax')} /></b></div>
      <div class="kbox" style={{ background: owed ? '#fdecec' : undefined }}><small class="mute">لسه على الموكلين (كل الفواتير)</small><b style={{ fontSize: 20 }}><Money v={owed} /></b></div>
    </div>
    <div class="card row" style={{ gap: 8 }}>
      <button class="btn pri fixed" onClick={() => setEdit({ id: uid(), d: today(), no: nextInvoiceNo(v), cc: '', amt: '', wh: false, einv: false })}><Icon name="plus" />فاتورة جديدة</button>
      <select value={year} onChange={(e) => setYear(e.target.value)} style={{ width: 140, flex: 'none' }}><option value="all">كل السنين</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
      <div class="sp" />
      <ImportSheet v={v} save={save} lists={lists} />
      <button class="btn sm fixed" onClick={() => setOpts(!opts)}><Icon name="settings" size={15} />النسب</button>
    </div>
    {opts && <VatOptions v={v} save={save} />}
    {!list.length ? <Empty>مفيش فواتير {year === 'all' ? '' : 'في ' + num(year)}. دوس «فاتورة جديدة».</Empty> : <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>التاريخ</th><th class="n">رقم</th><th>الموكل</th><th class="n">المبلغ</th><th class="n">القيمة المضافة</th><th class="n">المطلوب من الموكل</th><th>الحالة</th><th /></tr></thead>
      <tbody>{F.map(({ x, f }) => <tr key={x.id}>
        <td class="num">{fmtDate(x.d)}</td><td class="n num">{num(x.no)}</td>
        <td>{name(x)}{x.einv ? <span class="tag" style={{ marginInlineStart: 6 }}>إلكترونية</span> : null}{!x.cc && x.client ? <span class="tag amber" style={{ marginInlineStart: 6 }} title="الاسم مش مربوط بقايمة الموكلين">مش مربوط</span> : null}</td>
        <td class="n"><Money v={f.net} /></td><td class="n"><Money v={f.tax} /></td>
        <td class="n"><Money v={f.due} />{f.wh ? <><br /><small class="mute">بعد خصم <Money v={f.wh} /> من المنبع</small></> : null}</td>
        <td>{x.paid ? <span class="tag green" title={x.paidD ? 'دفع ' + fmtDate(x.paidD) : ''}>دفع{x.paidD ? ' ' + fmtDate(x.paidD) : ''}</span> : <button class="btn sm" onClick={() => setPay({ ...x, paidD: today(), paidAmt: f.due })}>سجّل الدفع</button>}</td>
        <td><span class="row fixed" style={{ gap: 4 }}><button class="btn sm" onClick={() => setEdit({ ...x })}>تعديل</button><SureButton cls="btn sm bad" onClick={() => save({ ...v, invoices: inv.filter((y) => y.id !== x.id) })}>مسح</SureButton></span></td>
      </tr>)}</tbody>
    </table></div>}
    {edit && <InvoiceModal x={edit} v={v} onSave={(rec) => put(rec).then(() => setEdit(null))} onClose={() => setEdit(null)} />}
    {pay && <Modal title={`دفع فاتورة ${num(pay.no)}`} onClose={() => setPay(null)}>
      <div class="form"><div class="f2"><Field label="تاريخ الدفع"><DateInput value={pay.paidD} onInput={(e) => setPay({ ...pay, paidD: e.target.value })} /></Field>
        <Field label="المبلغ اللي دفعه"><input value={pay.paidAmt} onInput={(e) => setPay({ ...pay, paidAmt: e.target.value })} inputmode="decimal" /></Field></div></div>
      <div class="acts"><button class="btn pri" onClick={() => { const { paidAmt, ...rest } = pay; put({ ...rest, paid: true, paidAmt: parseAmount(paidAmt) || 0 }).then(() => setPay(null)); }}>حفظ</button><button class="btn" onClick={() => setPay(null)}>إلغاء</button></div>
    </Modal>}
  </>);
}

function VatOptions({ v, save }) {
  const [f, setF] = useState({ rate: v.rate ?? VAT_DEFAULTS.rate, whRate: v.whRate ?? VAT_DEFAULTS.whRate, lead: v.lead ?? VAT_DEFAULTS.lead });
  return (
    <div class="card form">
      <div class="f2">
        <Field label="نسبة القيمة المضافة ٪"><input value={f.rate} onInput={(e) => setF({ ...f, rate: e.target.value })} inputmode="decimal" /></Field>
        <Field label="نسبة الخصم من المنبع ٪ (لما تعلّم عليه في الفاتورة)"><input value={f.whRate} onInput={(e) => setF({ ...f, whRate: e.target.value })} inputmode="decimal" /></Field>
        <Field label="ابدأ تنبيه الإقرار قبل ميعاده بكام يوم"><input value={f.lead} onInput={(e) => setF({ ...f, lead: e.target.value })} inputmode="numeric" /></Field>
      </div>
      <small class="mute">النسبة الجديدة بتتطبق على الفواتير الجديدة بس؛ القديمة محفوظ معاها نسبتها.</small>
      <div class="acts" style={{ justifyContent: 'flex-start' }}><button class="btn pri sm" onClick={() => save({ ...v, rate: parseAmount(f.rate) || VAT_DEFAULTS.rate, whRate: parseAmount(f.whRate) || VAT_DEFAULTS.whRate, lead: parseInt(f.lead, 10) || VAT_DEFAULTS.lead }).then(() => toast('اتحفظت'))}>حفظ النسب</button></div>
    </div>
  );
}

function InvoiceModal({ x, v, onSave, onClose }) {
  const { lists } = useAdmin();
  const [f, setF] = useState(x);
  const opts = useMemo(() => lists.entities.filter((e) => e.type !== 'office' && !e.off).map((e) => ({ id: e.id, name: e.name })), [lists]);
  const fig = invoiceFigures({ ...f, amt: parseAmount(f.amt) || 0, rate: f.rate ?? v.rate ?? VAT_DEFAULTS.rate }, v);
  const save = () => {
    if (!f.d) return toast('اختار التاريخ'); if (!String(f.no).trim()) return toast('اكتب رقم الفاتورة');
    if (!f.cc && !f.client) return toast('اختار الموكل');
    const amt = parseAmount(f.amt); if (!(amt > 0)) return toast('اكتب مبلغ الفاتورة');
    if ((v.invoices || []).some((y) => y.id !== f.id && String(y.no) === String(f.no).trim())) return toast('فيه فاتورة تانية بنفس الرقم');
    onSave({ ...f, no: String(f.no).trim(), amt, rate: f.rate ?? v.rate ?? VAT_DEFAULTS.rate, ...(f.wh ? { whRate: f.whRate ?? v.whRate ?? VAT_DEFAULTS.whRate } : {}) });
  };
  return (
    <Modal title={x.amt ? `فاتورة ${num(x.no)}` : 'فاتورة جديدة'} onClose={onClose}>
      <div class="form">
        <div class="f2"><Field label="التاريخ"><DateInput value={f.d} onInput={(e) => setF({ ...f, d: e.target.value })} /></Field>
          <Field label="رقم الفاتورة"><input value={f.no} onInput={(e) => setF({ ...f, no: e.target.value })} inputmode="numeric" /></Field></div>
        <Field label="الموكل أو الشركة">{f.client && !f.cc ? <div class="mute" style={{ fontSize: 13, marginBottom: 4 }}>الاسم في الشيت: {f.client} — اختاره من القايمة علشان يتربط</div> : null}<Combo value={f.cc || ''} onChange={(cc) => setF({ ...f, cc })} options={opts} placeholder="دوّر بالاسم…" /></Field>
        <Field label="مبلغ الفاتورة (قبل الضريبة)"><input value={f.amt} onInput={(e) => setF({ ...f, amt: e.target.value })} inputmode="decimal" /></Field>
        <label class="row" style={{ gap: 8, flexWrap: 'nowrap', justifyContent: 'flex-start', cursor: 'pointer' }}><input type="checkbox" checked={!!f.wh} onChange={(e) => setF({ ...f, wh: e.target.checked })} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>الموكل بيخصم من المنبع ({num(f.whRate ?? v.whRate ?? VAT_DEFAULTS.whRate)}٪)</span></label>
        <label class="row" style={{ gap: 8, flexWrap: 'nowrap', justifyContent: 'flex-start', cursor: 'pointer' }}><input type="checkbox" checked={!!f.einv} onChange={(e) => setF({ ...f, einv: e.target.checked })} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>اتعملت فاتورة إلكترونية على منظومة الضرائب</span></label>
        <div class="card" style={{ background: 'var(--soft)', display: 'grid', gap: 4 }}>
          <div class="row" style={{ justifyContent: 'space-between' }}><span>المبلغ</span><Money v={fig.net} /></div>
          <div class="row" style={{ justifyContent: 'space-between' }}><span>+ القيمة المضافة {num(fig.rate)}٪</span><Money v={fig.tax} /></div>
          {fig.wh ? <div class="row" style={{ justifyContent: 'space-between' }}><span>− الخصم من المنبع</span><Money v={fig.wh} /></div> : null}
          <div class="row" style={{ justifyContent: 'space-between', fontWeight: 700 }}><span>المطلوب من الموكل</span><Money v={fig.due} /></div>
        </div>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>حفظ</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

/** Brings the invoices from the old sheet («فواتير القيمه المضافه.xlsx», page «الفواتير الالكترونيه»). */
function ImportSheet({ v, save, lists }) {
  const pick = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.xlsm,.xls';
    inp.onchange = async () => {
      const file = inp.files?.[0]; if (!file) return;
      await run(async () => {
        const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
        const ws = wb.Sheets[wb.SheetNames.find((n) => /الفواتير/.test(n)) || wb.SheetNames.find((n) => /فواتير/.test(n)) || ''];
        if (!ws) throw new Error('مالقيتش صفحة «الفواتير الالكترونيه» في الملف');
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
        const head = (rows[0] || []).map((x) => String(x || ''));
        const col = (re) => head.findIndex((x) => re.test(x));
        const cD = col(/التاريخ/), cN = col(/الموكل|الشرك/), cNo = col(/رقم/), cA = col(/صافى|صافي|مبلغ/), cE = col(/الكترون|إلكترون/), cW = col(/المنبع/);
        const have = new Set((v.invoices || []).map((x) => String(x.no)));
        const ents = lists.entities.filter((e) => e.type !== 'office' && !e.off);
        const find = (n) => { const k = loose(n); return ents.find((e) => loose(e.name) === k) || ents.find((e) => k.length > 4 && (loose(e.name).includes(k) || k.includes(loose(e.name)))); };
        const add = [];
        for (const r of rows.slice(1)) {
          const amt = +r[cA] || 0, no = String(r[cNo] ?? '').trim(), nm = String(r[cN] || '').trim();
          if (!amt || !no || no === '0' || !nm || /لا يوجد|الإجمالي|الاجمالي|إجمالي/.test(nm) || have.has(no)) continue;
          const dd = r[cD] instanceof Date ? r[cD] : typeof r[cD] === 'number' ? new Date(Math.round((r[cD] - 25569) * 86400000)) : null;
          if (!dd || isNaN(dd) || dd.getFullYear() < 2000) continue;
          const d = new Date(dd.getTime() - dd.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
          const e = find(nm);
          add.push({ id: uid(), d, no, amt, rate: v.rate ?? VAT_DEFAULTS.rate, wh: false, einv: cE >= 0 ? !!r[cE] : false, ...(e ? { cc: e.id } : { client: nm }), imported: true });
          have.add(no);
        }
        if (!add.length) throw new Error('مفيش فواتير جديدة في الملف (اللي فيه متسجّل قبل كده)');
        await save({ ...v, invoices: [...(v.invoices || []), ...add] });
        const miss = add.filter((x) => !x.cc).length;
        toast(`اتنقلت ${num(add.length)} فاتورة${miss ? ` — ${num(miss)} منهم الاسم مش مربوط، افتحها واختار الموكل` : ''}`);
      });
    };
    inp.click();
  };
  return <button class="btn sm fixed" onClick={pick}><Icon name="file-spreadsheet" size={15} />انقل من الشيت القديم</button>;
}

// ---------------------------------------------------------------- quarterly returns
function Returns() {
  const { idx } = useAdmin();
  const { v, ready, save } = useVat();
  const [open, setOpen] = useState(null), [file, setFile] = useState(null);
  if (!ready) return <Empty>لحظة…</Empty>;
  const qs = quarters(v, today());
  if (!qs.length) return <Empty>لسه مفيش فواتير. أول ما تسجّل فاتورة، الأرباع وإقراراتها بتظهر هنا.</Empty>;
  const setRet = (q, r) => save({ ...v, returns: { ...(v.returns || {}), [q]: r } });
  return (<>
    {qs.filter((x) => x.level === 'late').length > 1 && <div class="alert amber" style={{ marginBottom: 8 }}><Icon name="info" /><span style={{ flex: 1 }}>فيه {num(qs.filter((x) => x.level === 'late').length)} إقرارات قديمة مش متعلّم إنها اتقدّمت. لو كنت قدّمتها قبل البرنامج علّمها مرة واحدة (والمدفوع = الضريبة المستحقة)، وعدّل أي واحد بعدين.</span>
      <SureButton cls="btn sm" armed="دوس تاني للتأكيد" onClick={() => save({ ...v, returns: { ...(v.returns || {}), ...Object.fromEntries(qs.filter((x) => x.level === 'late').map((x) => [x.q, { filed: true, d: x.info.due, paid: x.tax, note: 'اتقدّم قبل البرنامج' }])) } })}>علّمهم كلهم اتقدّموا</SureButton></div>}
    <div class="mute" style={{ fontSize: 13, marginBottom: 8 }}>آخر ميعاد لكل إقرار: آخر يوم في الشهر اللي بعد الربع. الإقرار اللي ماتعلّمش «اتقدّم» بيفضل ظاهر في «المطلوب مني» لحد ما تسجّله.</div>
    {qs.map((x) => <section key={x.q} class="card" style={{ display: 'grid', gap: 6, borderInlineStart: x.level && x.level !== 'done' ? `4px solid ${x.level === 'amber' ? 'var(--warn)' : 'var(--exp)'}` : undefined }}>
      <div class="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 16 }}>{x.info.label}</b><small class="mute">({x.info.months.join(' · ')})</small>
        <div class="sp" />
        {x.ret.filed ? <span class="tag green">اتقدّم {x.ret.d ? fmtDate(x.ret.d) : ''}{x.zero ? ' — صفري' : ''}</span>
          : !x.ended ? <span class="tag">الربع لسه شغال — الإقرار لحد {fmtDate(x.info.due)}</span>
          : <span class={'tag ' + (LV[x.level] || '')}>{x.days < 0 ? `متأخر ${num(-x.days)} يوم` : x.days === 0 ? 'آخر يوم النهارده' : `فاضل ${num(x.days)} يوم (لحد ${fmtDate(x.info.due)})`}{x.zero ? ' — إقرار صفري' : ''}</span>}
      </div>
      <div class="row" style={{ gap: 16, flexWrap: 'wrap' }}>
        <span>الفواتير: <b>{num(x.list.length)}</b></span>
        <span>المبلغ: <b><Money v={x.net} /></b></span>
        <span>الضريبة المستحقة: <b><Money v={x.tax} /></b></span>
        {x.ret.filed && <span>اللي اتدفع: <b><Money v={x.paid} /></b>{x.ret.receipt ? <small class="mute"> · إيصال {x.ret.receipt}</small> : null}</span>}
        {x.ret.filed && x.diff !== 0 && <span class={x.diff > 0 ? 'bad' : ''}>{x.diff > 0 ? 'ناقص' : 'زيادة'} <Money v={Math.abs(x.diff)} /></span>}
      </div>
      <div class="row" style={{ gap: 6, justifyContent: 'flex-start', flexWrap: 'wrap' }}>
        {x.ended && <button class={'btn sm ' + (x.ret.filed ? '' : 'pri')} onClick={() => setFile({ q: x.q, label: x.info.label, tax: x.tax, zero: x.zero, d: x.ret.d || today(), paid: x.ret.filed ? x.ret.paid ?? '' : x.tax, receipt: x.ret.receipt || '', note: x.ret.note || '' })}>{x.ret.filed ? 'تعديل بيانات التقديم' : x.zero ? 'سجّل تقديم الإقرار الصفري' : 'سجّل تقديم الإقرار والدفع'}</button>}
        {x.ret.filed && <SureButton cls="btn sm" onClick={() => setRet(x.q, {})}>إلغاء التقديم</SureButton>}
        {x.list.length > 0 && <button class="lnk" onClick={() => setOpen(open === x.q ? null : x.q)}>{open === x.q ? 'اخفي الفواتير' : 'الفواتير'}</button>}
      </div>
      {open === x.q && <div class="list">{x.list.map((i) => { const f = invoiceFigures(i, v); return <div key={i.id} class="act"><span><b class="num">{num(i.no)}</b> · {fmtDate(i.d)} · {idx.ent[i.cc]?.name || i.client}</span><span><Money v={f.net} /> + <Money v={f.tax} /></span></div>; })}</div>}
    </section>)}
    {file && <Modal title={`تقديم إقرار ${file.label}`} onClose={() => setFile(null)}>
      <div class="form">
        <div class="mute">الضريبة المستحقة على الربع: <b><Money v={file.tax} /></b>{file.zero ? ' (إقرار صفري — مفيش فواتير)' : ''}</div>
        <div class="f2"><Field label="تاريخ التقديم"><DateInput value={file.d} onInput={(e) => setFile({ ...file, d: e.target.value })} /></Field>
          <Field label="المبلغ اللي اتدفع للضرائب"><input value={file.paid} onInput={(e) => setFile({ ...file, paid: e.target.value })} inputmode="decimal" /></Field></div>
        <Field label="رقم الإيصال / الإقرار (اختياري)"><input value={file.receipt} onInput={(e) => setFile({ ...file, receipt: e.target.value })} /></Field>
        <Field label="ملاحظة (اختياري)"><input value={file.note} onInput={(e) => setFile({ ...file, note: e.target.value })} /></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={() => { if (!file.d) return toast('اختار تاريخ التقديم'); setRet(file.q, { filed: true, d: file.d, paid: parseAmount(file.paid) || 0, receipt: file.receipt.trim(), note: file.note.trim() }).then(() => setFile(null)); }}>حفظ</button><button class="btn" onClick={() => setFile(null)}>إلغاء</button></div>
    </Modal>}
  </>);
}

// ---------------------------------------------------------------- monthly chores
function Monthly() {
  const { monthly, db } = useAdmin();
  const [year, setYear] = useState(today().slice(0, 4));
  const [edit, setEdit] = useState(null);
  if (monthly === undefined) return <Empty>لحظة…</Empty>;
  const m = monthly || { items: MONTHLY_DEFAULTS, done: {}, start: monthOf(today()) };
  const save = (next) => run(() => db.saveMonthly(next));
  const items = (m.items || []).filter((x) => !x.off);
  const t = today(), ym = monthOf(t);
  const isDone = (it, k) => (m.done?.[k] || []).includes(it.id);
  const toggle = (it, k) => { const cur = m.done?.[k] || []; save({ ...m, done: { ...(m.done || {}), [k]: cur.includes(it.id) ? cur.filter((x) => x !== it.id) : [...cur, it.id] } }); };
  return (<>
    {!monthly && <div class="alert amber"><Icon name="info" /><span>دي بنودك من الشيت. أول ما تعلّم على أي حاجة بتتحفظ، وتقدر تعدّل البنود ومواعيدها.</span></div>}
    <div class="card row" style={{ gap: 8 }}>
      <button class="btn pri fixed" onClick={() => setEdit({ id: 'm' + uid(), name: '', day: 1 })}><Icon name="plus" />بند جديد</button>
      <select value={year} onChange={(e) => setYear(e.target.value)} style={{ width: 120, flex: 'none' }}>{[+t.slice(0, 4) - 1, +t.slice(0, 4), +t.slice(0, 4) + 1].map((y) => <option key={y} value={String(y)}>{y}</option>)}</select>
      <small class="mute">البند اللي ميعاده قرّب (٣ أيام) أو عدّى من غير ما يتعلّم بيظهر في «المطلوب مني».</small>
    </div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>البند</th><th class="n">يوم</th>{MONTHS.map((n, i) => <th key={i} class="c" style={{ background: `${year}-${String(i + 1).padStart(2, '0')}` === ym ? 'var(--soft)' : undefined }}>{n}</th>)}<th /></tr></thead>
      <tbody>{items.map((it) => <tr key={it.id}>
        <td><b>{it.name}</b></td><td class="n num">{num(it.day)}</td>
        {MONTHS.map((_, i) => { const k = `${year}-${String(i + 1).padStart(2, '0')}`; const d = isDone(it, k); const late = !d && k <= ym && itemDate(it, k) < t && k >= (m.start || ''); return (
          <td key={i} class="c" style={{ background: k === ym ? 'var(--soft)' : undefined }}><input type="checkbox" checked={d} onChange={() => toggle(it, k)} title={late ? 'عدّى ميعاده ومتعلّمش' : ''} style={{ width: 20, minHeight: 20, outline: late ? '2px solid var(--exp)' : undefined }} /></td>); })}
        <td><span class="row fixed" style={{ gap: 4 }}><button class="btn sm" onClick={() => setEdit({ ...it })}>تعديل</button></span></td>
      </tr>)}</tbody>
    </table></div>
    {edit && <Modal title={edit.name ? 'تعديل البند' : 'بند جديد'} onClose={() => setEdit(null)}>
      <div class="form">
        <Field label="البند"><input value={edit.name} onInput={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="مثلًا: سداد قسط العربية" /></Field>
        <Field label="يوم كام في الشهر"><input value={edit.day} onInput={(e) => setEdit({ ...edit, day: e.target.value })} inputmode="numeric" style={{ maxWidth: 120 }} /></Field>
      </div>
      <div class="acts">
        <button class="btn pri" onClick={() => { const name = edit.name.trim(); const day = Math.min(31, Math.max(1, parseInt(String(edit.day).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)), 10) || 1)); if (!name) return toast('اكتب البند'); const list = m.items || []; save({ ...m, start: m.start || ym, items: list.some((x) => x.id === edit.id) ? list.map((x) => (x.id === edit.id ? { ...x, name, day } : x)) : [...list, { id: edit.id, name, day }] }).then(() => setEdit(null)); }}>حفظ</button>
        {(m.items || []).some((x) => x.id === edit.id) && <SureButton cls="btn bad" onClick={() => save({ ...m, items: (m.items || []).map((x) => (x.id === edit.id ? { ...x, off: true } : x)) }).then(() => setEdit(null))}>شيل البند</SureButton>}
        <button class="btn" onClick={() => setEdit(null)}>إلغاء</button>
      </div>
    </Modal>}
  </>);
}
