import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { SubNav } from '../IconSurface.jsx';
import { Money, Modal, Field, Combo, run, toast, Empty, Icon, Tile, SureButton, useLocal, DateInput, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { fmtDate, today, toArDigits, money2, esc } from '../format.js';
import { TREASURY } from '../../core/calc.js';
import { anaOptions } from '../../core/lists.js';
import { clientSheet, nextPeriodStart, carriedDirs, feeDetail } from '../../core/clientStmt.js';
import { StatementModal } from './Holders.jsx';
import { printClientStatement, sheetFromAoA, saveWorkbook } from './common.jsx';
import { openWhatsApp, waPhone } from './Clients.jsx';
import { htmlToPdf, reveal, isAndroid } from '../platform.js';

const yearStart = () => `${today().slice(0, 4)}-01-01`;

export function sheetMessage(client, sheet, period, settings) {
  const due = sheet.due;
  return `السيد/ ${client}\nتحية طيبة وبعد،\nمرفق كشف حساب المصروفات ${period}.\nإجمالي المصروفات: ${money2(sheet.total)} جنيه\nالعهدة المسلّمة: ${money2(sheet.dep)} جنيه${(sheet.prevLines || []).map((l) => `\n${l.label}: ${money2(l.amt)} جنيه ${l.owed ? '(مستحق للمكتب)' : '(لصالحكم)'}`).join('')}\n${due >= 0 ? 'الرصيد المستحق للمكتب' : 'الرصيد لصالحكم'}: ${money2(Math.abs(due))} جنيه\n\n${settings.office?.name || 'مكتب مينا مأمون للاستشارات القانونية'}`;
}

/** Makes the client PDF (desktop), shows its folder and opens WhatsApp with the message. */
export async function sendClientSheet({ ent, phone, sheet, period, settings, idx, sub = '', details = false }) {
  const office = { ...settings.office, color: settings.theme?.primary };
  const file = isAndroid ? null : await printClientStatement({ office, client: ent.name, period, sheet, idx, details }, `كشف حساب ${ent.name} ${today()}.pdf`, { open: false, sub });
  if (file) reveal(file);
  openWhatsApp(phone, sheetMessage(ent.name, sheet, period, settings));
  toast(waPhone(phone) ? (file ? 'اتفتح واتساب على رقم الموكل، واسحب ملف الـPDF من الفولدر اللي اتفتح للشات' : 'اتفتح واتساب') : 'اختار الموكل من واتساب، وبعدين اسحب ملف الـPDF للشات');
}

/** Client statement in the office layout, with closing of periods. Used in the statements page and from the client list. */
export function ClientSheetPanel({ cc }) {
  const { rows, idx, settings, phones = {}, db, can, lists } = useAdmin();
  const [closings, setClosings] = useState({});
  useEffect(() => db.watchClosings(setClosings, () => {}), []);
  const list = closings[cc] || [];
  const start = nextPeriodStart(list, yearStart());
  const [from, setFrom] = useState(start.from), [to, setTo] = useState(today());
  const [details, setDetails] = useLocal('stmtDetails', false);
  useEffect(() => { setFrom(nextPeriodStart(closings[cc] || [], yearStart()).from); }, [cc, (closings[cc] || []).length]);
  const ent = idx.ent[cc];
  const sheet = useMemo(() => clientSheet(rows, cc, { from, to, carried: carriedDirs(lists) }), [rows, cc, from, to, lists]);
  const period = `عن الفترة من ${fmtDate(from)} إلى ${fmtDate(to)}`;
  const office = { ...settings.office, color: settings.theme?.primary };
  if (!ent) return null;
  const pdf = () => printClientStatement({ office, client: ent.name, period, sheet, idx, details }, `كشف حساب ${ent.name} ${from} - ${to}.pdf`);
  const xl = () => saveWorkbook([['كشف الحساب', sheetFromAoA([['كشف حساب لبند المصروفات الخاص بـ', ent.name], [period], [], ['م', 'البيان', 'المبلغ'], ...sheet.items.map((x, i) => [i + 1, idx.ana[x.ana]?.name, x.amt]), ['', 'الإجمالي', sheet.total], [], ...sheet.prevLines.map((l) => ['', `${l.label} (${l.owed ? 'مستحق للمكتب' : 'لصالح الموكل'})`, l.owed ? l.amt : -l.amt]), ['', 'العهدة المسلّمة', sheet.dep], ['', 'الرصيد المستحق', sheet.due]], [6, 40, 16])]], `كشف حساب ${ent.name}.xlsx`);
  const close = () => run(() => db.closePeriod(cc, [...list, { from, to, due: sheet.due, at: Date.now() }]), `اتقفلت الفترة لحد ${to}، الكشف الجاي هيبدأ من بعدها`);
  const undo = () => run(() => db.closePeriod(cc, list.slice(0, -1)), 'اتلغى آخر قفل');
  return (
    <div class="form">
      <div class="row" style={{ gap: 8 }}>
        <label class="f fixed"><span>من</span><DateInput value={from} onInput={(e) => setFrom(e.target.value)} /></label>
        <label class="f fixed"><span>إلى</span><DateInput value={to} onInput={(e) => setTo(e.target.value)} /></label>
        {start.last && <span class="tag">آخر فترة اتقفلت لحد {fmtDate(start.last.to)}</span>}
      </div>
      <div class="card" style={{ padding: 0 }}><div class="tbl-wrap" style={{ border: 0 }}><table class="tbl">
        <thead><tr><th style={{ width: 50 }}>م</th><th>البيان</th><th class="n">المبلغ</th></tr></thead>
        <tbody>
          {!sheet.items.length && <tr><td></td><td class="mute">مفيش مصروفات في الفترة دي</td><td></td></tr>}
          {sheet.items.map((x, i) => <tr key={x.ana}><td class="num">{toArDigits(i + 1)}</td><td><span class="row" style={{ gap: 8, flexWrap: 'nowrap' }}><Tile icon={idx.ana[x.ana]?.icon} color={idx.ana[x.ana]?.color} size={24} />{idx.ana[x.ana]?.name}</span></td><td class="n"><Money v={x.amt} /></td></tr>)}
          <tr style={{ fontWeight: 700, background: 'var(--soft)' }}><td></td><td>الإجمالي</td><td class="n"><Money v={sheet.total} /></td></tr>
          {sheet.prevLines.map((l) => <tr key={l.key}><td></td><td>{l.label} ({l.owed ? 'مستحق للمكتب' : 'لصالح الموكل'})</td><td class="n"><Money v={l.amt} cls={l.owed ? '' : 'inc'} /></td></tr>)}
          <tr><td></td><td>العهدة المسلّمة</td><td class="n"><Money v={sheet.dep} cls="inc" /></td></tr>
          <tr style={{ fontWeight: 700, background: '#fff7e0', color: '#633806' }}><td></td><td>الرصيد المستحق {sheet.due > 0 ? '(مستحق للمكتب)' : sheet.due < 0 ? '(لصالح الموكل)' : ''}</td><td class="n"><Money v={Math.abs(sheet.due)} /></td></tr>
        </tbody>
      </table></div></div>
      <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>ضيف صفحة بتفاصيل بند الرسوم ({toArDigits(feeDetail(sheet.detail, (id) => idx.ana[id]?.name).length)} حركة)</span></label>
      <div class="row" style={{ gap: 8, justifyContent: 'flex-start' }}>
        <button class="btn pri" onClick={pdf}><Icon name="file-text" />PDF</button>
        {(can('settings') || can('reports') || can('ledger_view')) && <button class="btn ok" onClick={() => sendClientSheet({ ent, phone: phones[cc] || '', sheet, period, settings, idx, details })}><Icon name="message-circle" />واتساب</button>}
        <button class="btn" onClick={xl}><Icon name="file-spreadsheet" />إكسيل</button>
        {(can('reports') || can('ledger_edit')) && <SureButton cls="btn" armed={`دوس تاني: قفل لحد ${fmtDate(to)}`} onClick={close}><Icon name="lock" />قفل الفترة</SureButton>}
        {(can('reports') || can('ledger_edit')) && list.length > 0 && <SureButton cls="btn" onClick={undo}>إلغاء آخر قفل</SureButton>}
      </div>
      {list.length > 0 && <div class="mute" style={{ fontSize: 13 }}>الفترات المقفولة: {list.map((x) => `${fmtDate(x.from)} ← ${fmtDate(x.to)}`).join(' · ')}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- item / direction statement
function ItemStatement() {
  const { rows, lists, idx, settings } = useAdmin();
  const [by, setBy] = useLocal('itemBy', 'ana');
  const [sdir, setSdir] = useSortDir('itemStatement');
  const [id, setId] = useState('');
  const [from, setFrom] = useState(yearStart()), [to, setTo] = useState(today());
  const opts = by === 'ana' ? lists.anas : lists.dirs;
  const list = useMemo(() => (id ? rows.filter((r) => (by === 'ana' ? r.ana : r.dir) === id && r.d >= from && r.d <= to && (+r.o || +r.i)).sort((a, b) => (a.d < b.d ? -1 : 1)) : []), [rows, by, id, from, to]);
  const out = list.reduce((a, r) => a + (+r.o || 0), 0), inn = list.reduce((a, r) => a + (+r.i || 0), 0);
  const byClient = {}; for (const r of list) byClient[r.cc] = (byClient[r.cc] || 0) + (+r.o || 0);
  const name = (by === 'ana' ? idx.ana[id] : idx.dir[id])?.name || '';
  const period = `من ${fmtDate(from)} إلى ${fmtDate(to)}`;
  const pdf = () => {
    const o = settings.office || {};
    const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>@page{size:A4;margin:14mm}body{font-family:Tahoma,Arial;font-size:12.5px}h1{font-size:17px;margin:0}h2{font-size:15px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;padding:5px 7px;text-align:right}th{background:#eef3f1}.n{text-align:left;direction:ltr}tfoot td{font-weight:700}</style></head><body>
      <h1>${esc(o.name || '')}</h1><h2>كشف ${by === 'ana' ? 'بند' : 'توجيه'}: ${esc(name)} — ${esc(period)}</h2>
      <table><thead><tr><th>التاريخ</th><th>الموكل / المركز</th><th>صاحب العهدة</th><th>البيان</th><th class="n">مصروف</th><th class="n">وارد</th></tr></thead><tbody>
      ${list.map((r) => `<tr><td>${esc(fmtDate(r.d))}</td><td>${esc(idx.ent[r.cc]?.name || '')}</td><td>${esc(idx.hol[r.h]?.name || '')}</td><td>${esc(r.st || '')}</td><td class="n">${+r.o ? money2(r.o) : ''}</td><td class="n">${+r.i ? money2(r.i) : ''}</td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="4">الإجمالي</td><td class="n">${money2(out)}</td><td class="n">${money2(inn)}</td></tr></tfoot></table></body></html>`;
    return htmlToPdf(html, `كشف ${name} ${from} - ${to}.pdf`);
  };
  return (<div class="form">
    <div class="row" style={{ gap: 8 }}>
      <div class="seg"><button aria-pressed={by === 'ana'} onClick={() => { setBy('ana'); setId(''); }}>بند (التحليلى)</button><button aria-pressed={by === 'dir'} onClick={() => { setBy('dir'); setId(''); }}>توجيه</button></div>
      <div style={{ minWidth: 240, flex: 1 }}><Combo value={id} onChange={setId} options={opts} placeholder={by === 'ana' ? 'اختار البند' : 'اختار التوجيه'} /></div>
      <label class="f fixed"><span>من</span><DateInput value={from} onInput={(e) => setFrom(e.target.value)} /></label>
      <label class="f fixed"><span>إلى</span><DateInput value={to} onInput={(e) => setTo(e.target.value)} /></label>
    </div>
    {!id ? <Empty>اختار {by === 'ana' ? 'البند' : 'التوجيه'}</Empty> : <>
      <div class="figs"><div class="fig"><span>عدد الحركات</span><b>{toArDigits(list.length)}</b></div><div class="fig"><span>المصروف</span><b><Money v={out} cls="exp" /></b></div><div class="fig"><span>الوارد</span><b><Money v={inn} cls="inc" /></b></div></div>
      <div class="row" style={{ gap: 6 }}>{Object.entries(byClient).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c, v]) => <span key={c} class="tag fixed">{idx.ent[c]?.name}: {toArDigits(Math.round(v))}</span>)}</div>
      <div class="row" style={{ justifyContent: 'flex-end' }}><SortToggle value={sdir} onChange={setSdir} /></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>التاريخ</th><th>الموكل / المركز</th><th>صاحب العهدة</th><th>البيان</th><th class="n">مصروف</th><th class="n">وارد</th></tr></thead>
        <tbody>{byDir(list, sdir, 'asc').slice(0, 500).map((r) => <tr key={r.id}><td class="num">{fmtDate(r.d)}</td><td>{idx.ent[r.cc]?.name}</td><td>{idx.hol[r.h]?.name}</td><td>{r.st}</td><td class="n">{+r.o ? <Money v={r.o} /> : ''}</td><td class="n">{+r.i ? <Money v={r.i} /> : ''}</td></tr>)}</tbody></table></div>
      <div class="row" style={{ gap: 8 }}><button class="btn pri" onClick={pdf}><Icon name="file-text" />PDF</button><button class="btn" onClick={() => saveWorkbook([[name.slice(0, 28) || 'كشف', sheetFromAoA([['التاريخ', 'الموكل / المركز', 'صاحب العهدة', 'البيان', 'مصروف', 'وارد'], ...list.map((r) => [r.d, idx.ent[r.cc]?.name || '', idx.hol[r.h]?.name || '', r.st || '', +r.o || '', +r.i || '']), ['', '', '', 'الإجمالي', out, inn]], [12, 30, 24, 40, 12, 12])]], `كشف ${name}.xlsx`)}><Icon name="file-spreadsheet" />إكسيل</button></div>
    </>}
  </div>);
}

export function Statements() {
  const { lists, idx, can } = useAdmin();
  const [type, setType] = useState(''); // '' = the icon surface
  const [cc, setCc] = useState(''), [hol, setHol] = useState(null);
  const clients = lists.entities.filter((e) => e.type !== 'office' && !e.off);
  const holders = lists.holders.filter((x) => x.id !== TREASURY && !x.off);
  return (
    <>
      <Top title="كشوف الحساب" />
      <div class="page">
        <SubNav title="كشوف الحساب" items={[['client', 'كشف موكل', 'user-round'], ['holder', 'كشف عهدة محامي', 'briefcase'], ['treasury', 'كشف الخزنة', 'landmark'], ['item', 'كشف بند أو توجيه', 'list-tree']]} cur={type} set={(k) => { setType(k); if (k === 'treasury') setHol(TREASURY); }} />
        {type === 'client' && <>
          <div style={{ maxWidth: 460 }}><Combo value={cc} onChange={setCc} options={clients} placeholder="اختار الموكل أو الشركة" /></div>
          {cc ? <section class="card"><h3 style={{ marginTop: 0 }}>كشف حساب لبند المصروفات الخاص بـ {idx.ent[cc]?.name}</h3><ClientSheetPanel key={cc} cc={cc} /></section> : <Empty>اختار الموكل علشان يطلع الكشف بشكل الشيت: البنود اللي عليها مصروفات، والعهدة المسلّمة، والرصيد المستحق</Empty>}
        </>}
        {type === 'holder' && <div class="list">{holders.map((x) => <button key={x.id} class="card row" style={{ justifyContent: 'space-between', cursor: 'pointer', border: '1px solid var(--line)' }} onClick={() => setHol(x.id)}><span><span class="dot" style={{ background: x.color, marginInlineEnd: 8 }} />{x.name}</span><Icon name="chevron-left" /></button>)}</div>}
        {type === 'treasury' && <div><button class="btn pri" onClick={() => setHol(TREASURY)}><Icon name="landmark" />افتح كشف الخزنة</button></div>}
        {type === 'item' && <ItemStatement />}
      </div>
      {hol && <StatementModal kind="holder" id={hol} onClose={() => setHol(null)} />}
    </>
  );
}
