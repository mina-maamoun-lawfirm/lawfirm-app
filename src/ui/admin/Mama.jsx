// «مصاريف ماما» — a family book inside «دفاتري الخاصة» (owner only): every expense with who paid it, the pension taken
// off, and the settlement between the brothers by their shares. Stored under pbooks/mama (config) + meta/rows.
import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import * as XLSX from 'xlsx';
import { SubNav } from '../IconSurface.jsx';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Icon, Empty, run, toast, SureButton, DateInput } from '../kit.jsx';
import { fmtDate, parseAmount, today, ymLabel, toArDigits, money2, esc, fmtDateLong } from '../format.js';
import { newId } from '../../data/db.js';
import { MAMA_DEFAULTS, mamaSummary } from '../../core/mama.js';
import { htmlToPdf } from '../platform.js';
import { openWhatsApp } from './Clients.jsx';

const BOOK = 'mama';
const pct = (v) => `${toArDigits(Math.round((+v || 0) * 1000) / 10)}٪`;

export function MamaBook({ tabs }) {
  const { db, settings } = useAdmin();
  const [cfg, setCfg] = useState(undefined);
  const [rows, setRows] = useState([]);
  const [tab, setTab] = useState('sum');
  const [edit, setEdit] = useState(null);
  useEffect(() => { const offs = [db.watchPBook(BOOK, setCfg), db.watchPMeta(BOOK, 'rows', setRows)]; return () => offs.forEach((f) => f()); }, []);
  const C = cfg ? { ...MAMA_DEFAULTS, ...cfg } : MAMA_DEFAULTS;
  const s = useMemo(() => mamaSummary(rows, C), [rows, cfg]);
  const saveRows = (next, msg) => run(() => db.savePMeta(BOOK, 'rows', next), msg);

  if (cfg === undefined) return <><Top title="دفاتري الخاصة">{tabs}</Top><div class="page"><Empty>جاري التحميل…</Empty></div></>;
  if (cfg === null) return <><Top title="دفاتري الخاصة">{tabs}</Top><div class="page"><div class="card form" style={{ maxWidth: 560 }}>
    <h3>دفتر مصاريف ماما لسه ما اتجهزش</h3>
    <p class="mute">كل مصروف بمين دفعه، والمعاش بيتخصم، والصافي بيتقسم بينكم بالنسب، والبرنامج يقولك مين يحوّل لمين. الدفتر ده بتاعك لوحدك.</p>
    <div class="row"><button class="btn pri" onClick={() => run(() => db.savePBook(BOOK, MAMA_DEFAULTS))}>جهّز الدفتر</button>
      <button class="btn" onClick={() => importSheet(async (r) => { await db.savePBook(BOOK, MAMA_DEFAULTS); await db.savePMeta(BOOK, 'rows', r); })}><Icon name="file-up" />جهّزه وهات الحركات من الشيت القديم</button></div>
  </div></div></>;

  const office = settings.office || {};
  return (
    <>
      <Top title="دفاتري الخاصة">{tabs}{tab === 'tx' && <button class="btn pri" onClick={() => setEdit({})}><Icon name="plus" />مصروف</button>}</Top>
      <div class="page">
        <SubNav title="مصاريف ماما" items={[['sum', 'الملخص والتسوية', 'scale'], ['tx', 'الحركات', 'arrow-left-right'], ['months', 'الشهور', 'calendar'], ['set', 'إعدادات الدفتر', 'settings']]} cur={tab} set={setTab} />
        {tab === 'sum' && <Summary s={s} C={C} office={office} />}
        {tab === 'tx' && <Rows rows={rows} C={C} onEdit={setEdit} onImport={() => importSheet((r) => saveRows([...rows, ...r.filter((x) => !rows.some((y) => y.d === x.d && y.a === x.a && y.c === x.c && y.p === x.p))]), true)} />}
        {tab === 'months' && <Months s={s} C={C} />}
        {tab === 'set' && <Settings C={C} rows={rows} />}
      </div>
      {edit && <RowModal r={edit.id ? edit : null} C={C} onClose={() => setEdit(null)} onSave={async (nr) => { const next = edit.id ? rows.map((x) => (x.id === nr.id ? nr : x)) : [...rows, nr]; if (await saveRows(next, 'اتحفظ')) setEdit(null); }}
        onDel={async () => { if (await saveRows(rows.filter((x) => x.id !== edit.id), 'اتمسح')) setEdit(null); }} />}
    </>
  );
}

function Summary({ s, C, office }) {
  const wa = () => openWhatsApp('', settleText(s, C));
  return <>
    <div class="figs">
      <div class="fig"><span>إجمالي المصاريف</span><b><Money v={s.exp} /></b></div>
      <div class="fig"><span>{C.pension} (بيتخصم)</span><b class="inc"><Money v={s.pension} /></b></div>
      <div class="fig hero"><span>الصافي على الإخوات</span><b><Money v={s.net} /></b></div>
      <div class="fig"><span>متوسط الشهر</span><b><Money v={s.avg} /></b></div>
    </div>
    {s.missing.n > 0 && <div class="card" style={{ background: '#fff7d6' }}><b>{toArDigits(s.missing.n)} حركة من غير اسم الدافع</b> — مش داخلة في التسوية لحد ما تكمّلها من «الحركات».</div>}
    {s.shareSum !== 1 && <div class="card" style={{ background: '#ffe3e0' }}>مجموع النسب {pct(s.shareSum)} — لازم يبقى ١٠٠٪ من «إعدادات الدفتر».</div>}
    <section class="card">
      <h3>التسوية بين الإخوات</h3>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>الاسم</th><th class="n">النسبة</th><th class="n">دفع (بعد المعاش)</th><th class="n">نصيبه</th><th class="n">الفرق</th></tr></thead><tbody>
        {s.people.map((x) => <tr key={x.name}><td>{x.name}</td><td class="n num">{pct(x.share)}</td><td class="n"><Money v={x.paid} /></td><td class="n"><Money v={x.due} /></td>
          <td class="n"><b class={x.diff > 0.5 ? 'inc' : x.diff < -0.5 ? 'exp' : ''}>{Math.abs(x.diff) < 0.5 ? 'متساوي' : <><Money v={Math.abs(x.diff)} /> {x.diff > 0 ? 'له' : 'عليه'}</>}</b></td></tr>)}
      </tbody></table></div>
      <h3 style={{ marginTop: 14 }}>التحويلات المطلوبة</h3>
      {!s.transfers.length ? <Empty>مفيش تحويلات — كله دافع نصيبه</Empty> : s.transfers.map((t, i) => <div key={i} class="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}><b>{t.from}</b><span class="mute">يحوّل لـ</span><b>{t.to}</b><b style={{ marginInlineStart: 'auto' }}><Money v={t.amt} /></b></div>)}
      <div class="row" style={{ marginTop: 12 }}>
        <button class="btn" onClick={() => htmlToPdf(mamaHtml(s, C, office), `مصاريف ماما ${today()}.pdf`)}><Icon name="printer" size={15} />PDF</button>
        <button class="btn" onClick={wa}><Icon name="message-circle" size={15} />ابعت الملخص واتساب</button>
      </div>
    </section>
  </>;
}

function Months({ s, C }) {
  if (!s.months.length) return <Empty>لسه مفيش حركات</Empty>;
  const cats = [...new Set([...C.cats, ...s.months.flatMap((m) => Object.keys(m.byCat))])];
  return <section class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>الشهر</th>{cats.map((c) => <th class="n" key={c}>{c}</th>)}<th class="n">الإجمالي</th><th class="n">{C.pension}</th><th class="n">الصافي</th><th class="n">التغيير</th></tr></thead><tbody>
    {s.months.map((m, i) => { const prev = s.months[i - 1]; const ch = prev && prev.net ? (m.net - prev.net) / Math.abs(prev.net) : null;
      return <tr key={m.ym}><td>{ymLabel(m.ym)}</td>{cats.map((c) => <td class="n" key={c}>{m.byCat[c] ? <Money v={m.byCat[c]} /> : '—'}</td>)}<td class="n"><b><Money v={m.exp} /></b></td><td class="n">{m.pension ? <Money v={m.pension} /> : '—'}</td><td class="n"><b><Money v={m.net} /></b></td>
        <td class="n num">{ch == null ? '—' : <span class={ch > 0 ? 'exp' : 'inc'}>{ch > 0 ? '▲' : '▼'} {pct(Math.abs(ch))}</span>}</td></tr>; })}
    <tr style={{ fontWeight: 700 }}><td>الإجمالي</td>{cats.map((c) => <td class="n" key={c}><Money v={s.months.reduce((a, m) => a + (m.byCat[c] || 0), 0)} /></td>)}<td class="n"><Money v={s.exp} /></td><td class="n"><Money v={s.pension} /></td><td class="n"><Money v={s.net} /></td><td></td></tr>
  </tbody></table></div></section>;
}

function Rows({ rows, C, onEdit, onImport }) {
  const [p, setP] = useState(''); const [c, setC] = useState(''); const [ym, setYm] = useState('');
  const yms = [...new Set(rows.map((r) => r.d?.slice(0, 7)).filter(Boolean))].sort().reverse();
  const list = rows.filter((r) => (!p || (p === '_none' ? !r.p : r.p === p)) && (!c || r.c === c) && (!ym || r.d?.startsWith(ym))).sort((a, b) => (a.d < b.d ? 1 : -1));
  const tot = list.reduce((a, r) => a + (r.c === C.pension ? -(+r.a || 0) : +r.a || 0), 0);
  return <>
    <div class="row">
      <select value={ym} onChange={(e) => setYm(e.target.value)}><option value="">كل الشهور</option>{yms.map((y) => <option value={y}>{ymLabel(y)}</option>)}</select>
      <select value={c} onChange={(e) => setC(e.target.value)}><option value="">كل البنود</option>{[...C.cats, C.pension].map((x) => <option>{x}</option>)}</select>
      <select value={p} onChange={(e) => setP(e.target.value)}><option value="">كل الدافعين</option>{C.payers.map((x) => <option>{x.name}</option>)}<option value="_none">من غير دافع</option></select>
      <span class="mute" style={{ marginInlineStart: 'auto' }}>الصافي: <b><Money v={tot} /></b></span>
      <button class="btn sm" onClick={onImport}><Icon name="file-up" size={15} />هات من الشيت القديم</button>
    </div>
    {!list.length ? <Empty>مفيش حركات</Empty> : <div class="tbl-wrap"><table class="tbl"><thead><tr><th>التاريخ</th><th>البند</th><th>البيان</th><th>الدافع</th><th class="n">المبلغ</th></tr></thead><tbody>
      {list.map((r) => <tr key={r.id} class="click" onClick={() => onEdit(r)}><td class="num">{fmtDate(r.d)}</td><td>{r.c === C.pension ? <span class="tag">{r.c} − خصم</span> : r.c}</td><td>{r.n}{r.note ? <small class="mute"> — {r.note}</small> : ''}</td>
        <td>{r.p || <span class="tag" style={{ background: '#fff2b3' }}>ناقص الدافع</span>}</td><td class="n"><b class={r.c === C.pension ? 'inc' : ''}><Money v={+r.a} /></b></td></tr>)}
    </tbody></table></div>}
  </>;
}

function RowModal({ r, C, onClose, onSave, onDel }) {
  const [d, setD] = useState(r?.d || today()); const [c, setC] = useState(r?.c || C.cats[0]); const [n, setN] = useState(r?.n || '');
  const [a, setA] = useState(r ? String(r.a) : ''); const [p, setP] = useState(r?.p || ''); const [note, setNote] = useState(r?.note || '');
  const save = () => { const v = parseAmount(a); if (!(v > 0)) return toast('اكتب مبلغ صحيح'); if (!d) return toast('اكتب التاريخ'); if (!p) return toast('اختار مين دفع');
    onSave({ id: r?.id || newId(), d, c, n: n.trim(), a: v, p, note: note.trim() }); };
  return <Modal title={r ? 'تعديل حركة' : 'مصروف جديد'} onClose={onClose}>
    <div class="form">
      <input class="amt-in" value={a} onInput={(e) => setA(e.target.value)} inputmode="decimal" placeholder="0" autofocus />
      <div class="f2"><Field label="البند"><select value={c} onChange={(e) => setC(e.target.value)}>{[...new Set([...C.cats, C.pension, c])].map((x) => <option>{x}</option>)}</select></Field>
        <Field label={c === C.pension ? 'اتخصم من دفع' : 'مين دفع'}><select value={p} onChange={(e) => setP(e.target.value)}><option value="">اختار…</option>{C.payers.map((x) => <option>{x.name}</option>)}</select></Field></div>
      {c === C.pension && <div class="mute">المعاش بيتخصم من المصاريف، وبيتحسب كأنه دخل للي استلمه.</div>}
      <div class="f2"><Field label="التاريخ"><DateInput value={d} onInput={(e) => setD(e.target.value)} /></Field><Field label="البيان"><input value={n} onInput={(e) => setN(e.target.value)} /></Field></div>
      <Field label="ملاحظات"><input value={note} onInput={(e) => setNote(e.target.value)} /></Field>
    </div>
    <div class="acts"><button class="btn pri" onClick={save}>حفظ</button>{r && <SureButton onClick={onDel}>مسح</SureButton>}<button class="btn" onClick={onClose}>إلغاء</button></div>
  </Modal>;
}

function Settings({ C, rows }) {
  const { db } = useAdmin();
  const [payers, setPayers] = useState(C.payers.map((x) => ({ ...x, pc: String(Math.round(x.share * 100000) / 1000) })));
  const [cats, setCats] = useState(C.cats.join('\n')); const [pension, setPension] = useState(C.pension);
  const sum = payers.reduce((a, x) => a + (parseAmount(x.pc) || 0), 0);
  const equal = () => setPayers(payers.map((x) => ({ ...x, pc: String(Math.round(100000 / payers.length) / 1000) })));
  const save = () => {
    const live = payers.filter((x) => x.name.trim()); const tot = live.reduce((a, x) => a + (parseAmount(x.pc) || 0), 0);
    if (!live.length) return toast('اكتب اسم واحد على الأقل');
    if (Math.abs(tot - 100) > 0.1) return toast('مجموع النسب لازم يبقى ١٠٠٪');
    const ps = live.map((x) => ({ name: x.name.trim(), share: (parseAmount(x.pc) || 0) / tot })); // 33.333 × 3 → exact thirds
    const used = new Set(rows.map((r) => r.p).filter(Boolean)); const gone = [...used].filter((u) => !ps.some((x) => x.name === u));
    if (gone.length) return toast(`في حركات باسم ${gone.join('، ')} — غيّرها الأول`);
    run(() => db.savePBook(BOOK, { payers: ps, cats: cats.split('\n').map((x) => x.trim()).filter(Boolean), pension: pension.trim() || MAMA_DEFAULTS.pension }), 'اتحفظت');
  };
  return <section class="card form" style={{ maxWidth: 620 }}>
    <h3>الإخوات والنسب</h3>
    {payers.map((x, i) => <div class="row" key={i}><input value={x.name} onInput={(e) => setPayers(payers.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} style={{ flex: 2 }} />
      <input value={x.pc} onInput={(e) => setPayers(payers.map((y, j) => (j === i ? { ...y, pc: e.target.value } : y)))} inputmode="decimal" style={{ width: 90, flex: 'none' }} /><span>٪</span>
      <button class="btn sm" onClick={() => setPayers(payers.filter((_, j) => j !== i))}>شيل</button></div>)}
    <div class="row"><button class="btn sm" onClick={() => setPayers([...payers, { name: '', pc: '0' }])}><Icon name="plus" size={15} />اسم</button><button class="btn sm" onClick={equal}>قسّم بالتساوي</button>
      <span class={Math.abs(sum - 100) <= 0.1 ? 'inc' : 'exp'} style={{ marginInlineStart: 'auto' }}>المجموع {toArDigits(Math.abs(sum - 100) <= 0.1 ? 100 : Math.round(sum * 100) / 100)}٪</span></div>
    <Field label="البنود (كل بند في سطر)"><textarea rows={7} value={cats} onInput={(e) => setCats(e.target.value)} /></Field>
    <Field label="البند اللي بيتخصم (المعاش)"><input value={pension} onInput={(e) => setPension(e.target.value)} /></Field>
    <div class="acts"><button class="btn pri" onClick={save}>حفظ</button></div>
  </section>;
}

/** Reads the old «Mama_Expenses» workbook, page «الحركات»: التاريخ، الشهر، البند، البيان، المبلغ، القائم بالدفع، ملاحظات. */
function importSheet(put, merge) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.xlsm,.xls';
  inp.onchange = async () => {
    const file = inp.files?.[0]; if (!file) return;
    await run(async () => {
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
      const ws = wb.Sheets['الحركات'] || wb.Sheets[wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
      const iso = (v) => (v instanceof Date ? new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');
      const out = aoa.slice(1).filter((r) => +r[4] > 0 && iso(r[0])).map((r) => ({ id: newId(), d: iso(r[0]), c: String(r[2] || '').trim() || MAMA_DEFAULTS.cats[0], n: String(r[3] || '').trim(), a: +r[4], p: String(r[5] || '').trim(), note: String(r[6] || '').trim() }));
      if (!out.length) throw new Error('مفيش حركات في الشيت');
      await put(out);
      toast(`اتنقلت ${toArDigits(out.length)} حركة${merge ? ' (المكرر اتساب)' : ''}`);
    });
  };
  inp.click();
}

function settleText(s, C) {
  const L = [`مصاريف ماما — لحد ${fmtDate(today())}`, `إجمالي المصاريف: ${money2(s.exp)} جنيه`, `${C.pension} (خصم): ${money2(s.pension)} جنيه`, `الصافي: ${money2(s.net)} جنيه`, ''];
  for (const x of s.people) L.push(`${x.name}: دفع ${money2(x.paid)} — نصيبه ${money2(x.due)} — ${Math.abs(x.diff) < 0.5 ? 'متساوي' : `${x.diff > 0 ? 'له' : 'عليه'} ${money2(Math.abs(x.diff))}`}`);
  if (s.transfers.length) { L.push('', 'التحويلات:'); for (const t of s.transfers) L.push(`${t.from} ← يحوّل لـ ${t.to}: ${money2(t.amt)} جنيه`); }
  return L.join('\n');
}

function mamaHtml(s, C, office) {
  const color = /^#[0-9a-fA-F]{3,8}$/.test(office.color || '') ? office.color : '#1B3E63';
  const cats = [...new Set([...C.cats, ...s.months.flatMap((m) => Object.keys(m.byCat))])];
  const m2 = (v) => (v ? money2(v) : '—');
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>مصاريف ماما</title><style>
  @page{size:A4 landscape;margin:12mm}body{font-family:'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif;color:#111;font-size:12.5px;margin:0}
  h1{font-size:19px;text-align:center;margin:0 0 4px;color:${color}}.meta{text-align:center;color:#444;margin-bottom:12px}h2{font-size:15px;margin:14px 0 6px;color:${color}}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #b8c4d0;padding:6px 8px;text-align:right}th{background:${color};color:#fff}td.n{text-align:left;direction:ltr;white-space:nowrap}
  tr.t td{font-weight:700;background:#eef2f7}.figs{display:flex;gap:10px}.figs div{flex:1;border:1px solid #b8c4d0;border-radius:6px;padding:8px;text-align:center}.figs b{display:block;font-size:16px;margin-top:3px}
  </style></head><body><h1>مصاريف ماما</h1><div class="meta">حتى ${esc(fmtDateLong(today()))}</div>
  <div class="figs"><div>إجمالي المصاريف<b>${money2(s.exp)}</b></div><div>${esc(C.pension)} (خصم)<b>${money2(s.pension)}</b></div><div>الصافي<b>${money2(s.net)}</b></div><div>متوسط الشهر<b>${money2(s.avg)}</b></div></div>
  <h2>التسوية</h2><table><thead><tr><th>الاسم</th><th>النسبة</th><th class="n">دفع (بعد المعاش)</th><th class="n">نصيبه</th><th class="n">الفرق</th></tr></thead><tbody>
  ${s.people.map((x) => `<tr><td>${esc(x.name)}</td><td>${pct(x.share)}</td><td class="n">${money2(x.paid)}</td><td class="n">${money2(x.due)}</td><td class="n">${Math.abs(x.diff) < 0.5 ? 'متساوي' : `${money2(Math.abs(x.diff))} ${x.diff > 0 ? 'له' : 'عليه'}`}</td></tr>`).join('')}</tbody></table>
  ${s.transfers.length ? `<h2>التحويلات المطلوبة</h2><table><tbody>${s.transfers.map((t) => `<tr><td>${esc(t.from)} يحوّل لـ ${esc(t.to)}</td><td class="n">${money2(t.amt)}</td></tr>`).join('')}</tbody></table>` : ''}
  <h2>الشهور</h2><table><thead><tr><th>الشهر</th>${cats.map((c) => `<th class="n">${esc(c)}</th>`).join('')}<th class="n">الإجمالي</th><th class="n">${esc(C.pension)}</th><th class="n">الصافي</th></tr></thead><tbody>
  ${s.months.map((m) => `<tr><td>${esc(ymLabel(m.ym))}</td>${cats.map((c) => `<td class="n">${m2(m.byCat[c])}</td>`).join('')}<td class="n">${money2(m.exp)}</td><td class="n">${m2(m.pension)}</td><td class="n">${money2(m.net)}</td></tr>`).join('')}
  <tr class="t"><td>الإجمالي</td>${cats.map((c) => `<td class="n">${m2(s.months.reduce((a, m) => a + (m.byCat[c] || 0), 0))}</td>`).join('')}<td class="n">${money2(s.exp)}</td><td class="n">${money2(s.pension)}</td><td class="n">${money2(s.net)}</td></tr></tbody></table>
  </body></html>`;
}
