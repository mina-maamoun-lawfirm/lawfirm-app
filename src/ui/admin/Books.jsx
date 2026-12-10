import { h } from 'preact';
import { SubNav } from '../IconSurface.jsx';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, Icon, Empty, run, toast, SureButton, useLocal, DateInput, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { fmtDate, parseAmount, today, thisMonth, ymLabel, toArDigits, money } from '../format.js';
import { newId } from '../../data/db.js';
import { MamaBook } from './Mama.jsx';

const BOOKS = [['personal', 'شخصي'], ['home', 'البيت'], ['mama', 'مصاريف ماما']];
const DEFAULTS = {
  personal: { name: 'شخصي', wallets: [{ id: 'cash', name: 'كاش', open: 0 }, { id: 'bank', name: 'البنك', open: 0 }], ce: ['أكل وشرب', 'مواصلات وبنزين', 'فواتير', 'موبايل ونت', 'صحة وعلاج', 'لبس', 'مطاعم وخروجات', 'هدايا ومناسبات', 'عربية وصيانة', 'اشتراكات', 'متفرقات'], ci: ['مرتب', 'أتعاب', 'هدايا', 'عائد استثمار', 'أخرى'], bud: {} },
  home: { name: 'البيت', wallets: [{ id: 'cash', name: 'كاش البيت', open: 0 }], ce: ['سوبرماركت', 'خضار وفاكهة', 'لحوم وفراخ', 'فواتير (كهربا/مية/غاز)', 'نت وتليفون أرضي', 'إيجار أو أقساط', 'صيانة وتصليحات', 'مدارس ودروس', 'علاج', 'أدوات منزلية', 'خدمات وشغالة', 'متفرقات'], ci: ['مصروف البيت', 'أخرى'], bud: {} },
};
const FREQ = { d: 'يوميًا', w: 'أسبوعيًا', m: 'شهريًا', y: 'سنويًا' };
const shiftYm = (ym, k) => { let y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + k; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return `${y}-${String(m + 1).padStart(2, '0')}`; };
function addFreq(d, f, anchor) {
  const [y, m, dd] = d.split('-').map(Number); const an = anchor || dd; let dt;
  if (f === 'd') dt = new Date(Date.UTC(y, m - 1, dd + 1)); else if (f === 'w') dt = new Date(Date.UTC(y, m - 1, dd + 7));
  else if (f === 'm') { const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); dt = new Date(Date.UTC(y, m, Math.min(an, last))); }
  else { const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate(); dt = new Date(Date.UTC(y + 1, m - 1, Math.min(an, last))); }
  return dt.toISOString().slice(0, 10);
}

export function Books() {
  const [book, setBook] = useLocal('pbook', 'personal');
  return book === 'mama' ? <MamaBook tabs={<BookTabs book={book} setBook={setBook} />} /> : <WalletBook key={book} book={book} setBook={setBook} />;
}

function WalletBook({ book, setBook }) {
  const { db } = useAdmin();
  const [B, setB] = useState(undefined);
  const [months, setMonths] = useState({});
  const [recs, setRecs] = useState([]);
  const [debts, setDebts] = useState([]);
  const [ym, setYm] = useState(thisMonth());
  const [tab, setTab] = useState(''); // '' = the icon surface
  const [edit, setEdit] = useState(null);
  useEffect(() => {
    setB(undefined);
    const offs = [db.watchPBook(book, setB), db.watchPMonths(book, setMonths), db.watchPMeta(book, 'recs', setRecs), db.watchPMeta(book, 'debts', setDebts)];
    return () => offs.forEach((f) => f());
  }, [book]);
  // recurring: add due occurrences once per open
  useEffect(() => {
    if (!B || !recs.length) return;
    const t = today(); const add = []; let changed = false;
    const next = recs.map((r) => { if (r.on === false || !r.next || r.next > t) return r; let d = r.next, k = 0; while (d <= t && k < 60) { add.push({ id: `r_${r.id}_${d}`, t: r.t, a: r.a, w: r.w, c: r.c, d, n: r.n, rec: r.id }); d = addFreq(d, r.f, r.day); k++; } changed = true; return { ...r, next: d }; });
    if (changed) run(async () => { await db.pChange(book, { add }); await db.savePMeta(book, 'recs', next); }).then(() => add.length && toast(`اتسجّلت ${toArDigits(add.length)} حركة متكررة`));
  }, [B, recs]);

  const all = useMemo(() => Object.values(months).flat(), [months]);
  const bal = useMemo(() => {
    const r = {}; for (const w of B?.wallets || []) r[w.id] = +w.open || 0;
    for (const t of all) { const a = +t.a || 0; if (t.t === 'exp' || t.t === 'dout') r[t.w] = (r[t.w] || 0) - a; else if (t.t === 'inc' || t.t === 'din') r[t.w] = (r[t.w] || 0) + a; else if (t.t === 'tr') { r[t.w] = (r[t.w] || 0) - a; r[t.w2] = (r[t.w2] || 0) + a; } }
    return r;
  }, [all, B]);
  const [sdir, setSdir] = useSortDir('books');
  const tx = byDir((months[ym] || []).slice().sort((a, b) => (a.d < b.d ? 1 : -1)), sdir);
  const m = useMemo(() => { const s = { inc: 0, exp: 0, e: {}, i: {} }; for (const t of tx) { if (t.t === 'exp') { s.exp += +t.a; s.e[t.c] = (s.e[t.c] || 0) + +t.a; } if (t.t === 'inc') { s.inc += +t.a; s.i[t.c] = (s.i[t.c] || 0) + +t.a; } } return s; }, [tx]);

  if (B === undefined) return <><Top title="دفاتري الخاصة" /><div class="page"><Empty>جاري التحميل…</Empty></div></>;
  if (B === null) return <><Top title="دفاتري الخاصة"><BookTabs book={book} setBook={setBook} /></Top><div class="page"><div class="card form" style={{ maxWidth: 520 }}><h3>دفتر {BOOKS.find((b) => b[0] === book)[1]} لسه ما اتجهزش</h3><p class="mute">الدفتر ده بتاعك لوحدك، ومحدش في المكتب يشوفه.</p><button class="btn pri" onClick={() => run(() => db.savePBook(book, DEFAULTS[book]))}>جهّز الدفتر</button></div></div></>;
  const ws = (B.wallets || []).filter((w) => !w.off);
  const total = ws.reduce((a, w) => a + (bal[w.id] || 0), 0);
  const bud = B.bud || {};
  return (
    <>
      <Top title="دفاتري الخاصة"><BookTabs book={book} setBook={setBook} />{tab === 'tx' && <button class="btn pri" onClick={() => setEdit({})}><Icon name="plus" />حركة</button>}</Top>
      <div class="page">
        <SubNav title="دفاتري الخاصة" items={[['tx', 'الحركات', 'arrow-left-right'], ['debts', 'الديون', 'handshake'], ['recs', 'المتكرر', 'repeat'], ['set', 'إعدادات الدفتر', 'settings']]} cur={tab} set={setTab} />
        {tab === 'tx' && <>
          <div class="row"><button class="btn fixed" onClick={() => setYm(shiftYm(ym, -1))}>›</button><b class="fixed" style={{ minWidth: 140, textAlign: 'center' }}>{ymLabel(ym)}</b><button class="btn fixed" onClick={() => setYm(shiftYm(ym, 1))}>‹</button><span style={{ flex: 1 }} /><SortToggle value={sdir} onChange={setSdir} /></div>
          <div class="figs"><div class="fig hero"><span>الرصيد الكلي</span><b><Money v={total} /></b></div><div class="fig"><span>دخل الشهر</span><b class="inc"><Money v={m.inc} /></b></div><div class="fig"><span>مصروف الشهر</span><b class="exp"><Money v={m.exp} /></b></div><div class="fig"><span>الصافي</span><b><Money v={m.inc - m.exp} sign /></b></div></div>
          <div class="figs">{ws.map((w) => <div class="fig" key={w.id}><span>{w.name}</span><b><Money v={bal[w.id] || 0} sign /></b></div>)}</div>
          {Object.keys(bud).some((k) => +bud[k] > 0) && <section class="card"><h3>الميزانية</h3>{Object.entries(bud).filter(([, v]) => +v > 0).map(([c, b]) => { const sp = m.e[c] || 0, pc = (sp / b) * 100; return <div key={c} style={{ margin: '8px 0' }}><div class="row" style={{ justifyContent: 'space-between' }}><span class="fixed">{c}</span><span class="fixed">{money(sp)} من {money(b)}{pc >= 100 ? ' — عدّيت' : pc >= 80 ? ' — قرّبت' : ''}</span></div><div class="bar"><i style={{ width: Math.min(pc, 100) + '%', background: pc >= 100 ? 'var(--exp)' : pc >= 80 ? 'var(--warn)' : 'var(--inc)' }} /></div></div>; })}</section>}
          {!tx.length ? <Empty>مفيش حركات في الشهر ده</Empty> : <div class="tbl-wrap"><table class="tbl"><thead><tr><th>التاريخ</th><th>البند</th><th>المحفظة</th><th>ملاحظة</th><th class="n">المبلغ</th></tr></thead><tbody>
            {tx.map((t) => <tr key={t.id} class="click" onClick={() => setEdit(t)}><td class="num">{fmtDate(t.d)}</td><td>{t.t === 'tr' ? 'تحويل' : t.c}{t.rec ? <span class="tag" style={{ marginInlineStart: 6 }}>متكرر</span> : ''}</td><td>{B.wallets.find((w) => w.id === t.w)?.name}{t.t === 'tr' ? ' ← ' + B.wallets.find((w) => w.id === t.w2)?.name : ''}</td><td>{[t.p, t.n].filter(Boolean).join(' · ')}</td><td class="n"><Money v={t.t === 'exp' || t.t === 'dout' ? -t.a : t.a} sign={t.t !== 'tr'} /></td></tr>)}
          </tbody></table></div>}
        </>}
        {tab === 'debts' && <Debts book={book} B={B} debts={debts} />}
        {tab === 'recs' && <Recs book={book} B={B} recs={recs} />}
        {tab === 'set' && <BookSettings book={book} B={B} />}
      </div>
      {edit && <PTx book={book} B={B} t={edit.id ? edit : null} onClose={() => setEdit(null)} />}
    </>
  );
}
export const BookTabs = ({ book, setBook }) => <div class="seg">{BOOKS.map(([k, l]) => <button key={k} aria-pressed={book === k} onClick={() => setBook(k)}>{l}</button>)}</div>;

function PTx({ book, B, t, onClose }) {
  const { db } = useAdmin();
  const [ty, setTy] = useState(t?.t || 'exp');
  const [a, setA] = useState(t ? String(t.a) : ''); const [w, setW] = useState(t?.w || B.wallets.find((x) => !x.off)?.id); const [w2, setW2] = useState(t?.w2 || '');
  const [c, setC] = useState(t?.c || ''); const [d, setD] = useState(t?.d || today()); const [p, setP] = useState(t?.p || ''); const [n, setN] = useState(t?.n || '');
  const cats = ty === 'inc' ? B.ci : B.ce;
  const save = async () => {
    const v = parseAmount(a); if (!(v > 0)) return toast('اكتب مبلغ صحيح'); if (ty === 'tr' && (!w2 || w2 === w)) return toast('اختار محفظتين مختلفتين');
    const nt = { id: t?.id || newId(), t: ty, a: v, w, d, n, ...(ty === 'tr' ? { w2 } : { c: c || cats[0], p }) };
    if (await run(() => db.pChange(book, { del: t ? [t] : [], add: [nt] }), 'اتحفظت')) onClose();
  };
  return (
    <Modal title={t ? 'تعديل حركة' : 'حركة جديدة'} onClose={onClose}>
      <div class="form">
        <div class="seg">{[['exp', 'مصروف'], ['inc', 'دخل'], ['tr', 'تحويل']].map(([k, l]) => <button key={k} aria-pressed={ty === k} onClick={() => setTy(k)}>{l}</button>)}</div>
        <input class="amt-in" value={a} onInput={(e) => setA(e.target.value)} inputmode="decimal" placeholder="0" autofocus />
        <div class="f2"><Field label="المحفظة"><select value={w} onChange={(e) => setW(e.target.value)}>{B.wallets.filter((x) => !x.off || x.id === w).map((x) => <option value={x.id}>{x.name}</option>)}</select></Field>
          {ty === 'tr' ? <Field label="إلى"><select value={w2} onChange={(e) => setW2(e.target.value)}><option value="">—</option>{B.wallets.filter((x) => !x.off && x.id !== w).map((x) => <option value={x.id}>{x.name}</option>)}</select></Field>
            : <Field label="التصنيف"><select value={c} onChange={(e) => setC(e.target.value)}>{[...new Set([c, ...cats].filter(Boolean))].map((x) => <option>{x}</option>)}</select></Field>}</div>
        <div class="f2"><Field label="التاريخ"><DateInput value={d} onInput={(e) => setD(e.target.value)} /></Field>{ty !== 'tr' && <Field label="الشخص أو الجهة"><input value={p} onInput={(e) => setP(e.target.value)} /></Field>}</div>
        <Field label="ملاحظة"><input value={n} onInput={(e) => setN(e.target.value)} /></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>حفظ</button>{t && <SureButton onClick={async () => { if (await run(() => db.pChange(book, { del: [t] }), 'اتمسحت')) onClose(); }}>مسح</SureButton>}<button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

function Debts({ book, B, debts }) {
  const { db } = useAdmin();
  const [ed, setEd] = useState(null);
  const calc = (x) => { const paid = (x.pays || []).reduce((a, p) => a + +p.a, 0); return { ...x, paid, rem: +x.a - paid }; };
  const ds = debts.map(calc);
  const lent = ds.filter((x) => x.k === 'lent' && x.rem > 0).reduce((a, x) => a + x.rem, 0), bor = ds.filter((x) => x.k !== 'lent' && x.rem > 0).reduce((a, x) => a + x.rem, 0);
  const save = (items) => run(() => db.savePMeta(book, 'debts', items), 'اتحفظ');
  return (<>
    <div class="figs"><div class="fig"><span>ليك عند الناس</span><b class="inc"><Money v={lent} /></b></div><div class="fig"><span>عليك للناس</span><b class="exp"><Money v={bor} /></b></div></div>
    <div><button class="btn pri" onClick={() => setEd({ id: newId(), k: 'lent', p: '', a: '', d: today(), due: '', inst: '', note: '', pays: [] })}>+ دين أو قسط</button></div>
    {!ds.length ? <Empty>مفيش ديون</Empty> : <div class="grid2">{ds.map((x) => <div class="card" key={x.id} style={{ cursor: 'pointer' }} onClick={() => setEd(debts.find((y) => y.id === x.id))}>
      <h3>{x.p}<span class="tag">{x.k === 'lent' ? 'ليّا عنده' : 'عليّا له'}</span>{x.due && x.due < today() && x.rem > 0 ? <span class="tag red">متأخر</span> : ''}{x.rem <= 0 ? <span class="tag green">خلص</span> : ''}</h3>
      <div class="row" style={{ justifyContent: 'space-between' }}><span class="fixed">المبلغ <Money v={x.a} /></span><span class="fixed">الباقي <b><Money v={Math.max(x.rem, 0)} /></b></span></div>
      <div class="bar" style={{ marginTop: 6 }}><i style={{ width: Math.min((x.paid / x.a) * 100, 100) + '%' }} /></div>
      <small class="mute">{x.inst ? `${toArDigits(x.inst)} أقساط × ${money(x.a / x.inst)} · ` : ''}{x.due ? 'الاستحقاق ' + fmtDate(x.due) : ''}{x.note ? ' · ' + x.note : ''}</small>
    </div>)}</div>}
    {ed && <DebtModal x={ed} B={B} onClose={() => setEd(null)} onSave={async (v) => { if (await save([...debts.filter((y) => y.id !== v.id), v])) setEd(null); }} onDelete={async () => { if (await save(debts.filter((y) => y.id !== ed.id))) setEd(null); }} />}
  </>);
}
function DebtModal({ x, onClose, onSave, onDelete }) {
  const [v, setV] = useState(() => JSON.parse(JSON.stringify(x)));
  const [pa, setPa] = useState(''); const [pd, setPd] = useState(today());
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  return (
    <Modal title="دين أو قسط" onClose={onClose}>
      <div class="form">
        <div class="seg"><button aria-pressed={v.k === 'lent'} onClick={() => setV({ ...v, k: 'lent' })}>سلّفت حد</button><button aria-pressed={v.k !== 'lent'} onClick={() => setV({ ...v, k: 'borrowed' })}>عليّا (دين أو قسط)</button></div>
        <div class="f2"><Field label="الشخص أو الجهة"><input value={v.p} onInput={set('p')} /></Field><Field label="المبلغ"><input value={v.a} onInput={set('a')} inputmode="decimal" /></Field>
          <Field label="عدد الأقساط"><input value={v.inst} onInput={set('inst')} inputmode="numeric" /></Field><Field label="الاستحقاق"><DateInput value={v.due} onInput={set('due')} /></Field></div>
        <Field label="ملاحظة"><input value={v.note} onInput={set('note')} /></Field>
        <section class="card"><h3>الدفعات</h3>{(v.pays || []).map((p, i) => <div key={i} class="row" style={{ justifyContent: 'space-between' }}><span class="fixed">{fmtDate(p.d)}</span><span class="fixed"><Money v={p.a} /> <button class="lnk" onClick={() => setV({ ...v, pays: v.pays.filter((_, j) => j !== i) })}>مسح</button></span></div>)}
          <div class="row" style={{ marginTop: 6 }}><input value={pa} onInput={(e) => setPa(e.target.value)} placeholder="مبلغ" inputmode="decimal" /><DateInput value={pd} onInput={(e) => setPd(e.target.value)} /><button class="btn fixed" onClick={() => { const a = parseAmount(pa); if (a > 0) { setV({ ...v, pays: [...(v.pays || []), { d: pd, a }] }); setPa(''); } }}>+ دفعة</button></div></section>
      </div>
      <div class="acts"><button class="btn pri" onClick={() => { const a = parseAmount(v.a); if (!v.p || !(a > 0)) return toast('اكتب الاسم والمبلغ'); onSave({ ...v, a, inst: parseInt(v.inst) || '' }); }}>حفظ</button><SureButton onClick={onDelete}>مسح</SureButton><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

function Recs({ book, B, recs }) {
  const { db } = useAdmin();
  const [ed, setEd] = useState(null);
  const save = (items) => run(() => db.savePMeta(book, 'recs', items), 'اتحفظ');
  return (<>
    <div class="row"><button class="btn pri fixed" onClick={() => setEd({ id: newId(), t: 'exp', a: '', w: B.wallets[0]?.id, c: B.ce[0], f: 'm', next: today(), n: '', on: true })}>+ حركة متكررة</button><span class="mute fixed">المرتب والإيجار والفواتير بتتسجل لوحدها في ميعادها.</span></div>
    {!recs.length ? <Empty>مفيش حركات متكررة</Empty> : <div class="tbl-wrap"><table class="tbl"><thead><tr><th>البند</th><th>كل</th><th>المرة الجاية</th><th class="n">المبلغ</th></tr></thead><tbody>{recs.map((r) => <tr key={r.id} class="click" onClick={() => setEd(r)} style={{ opacity: r.on === false ? 0.5 : 1 }}><td>{r.c}{r.n ? ' · ' + r.n : ''}</td><td>{FREQ[r.f]}</td><td class="num">{fmtDate(r.next)}</td><td class="n"><Money v={r.t === 'exp' ? -r.a : r.a} sign /></td></tr>)}</tbody></table></div>}
    {ed && <Modal title="حركة متكررة" onClose={() => setEd(null)}>
      <div class="form">
        <div class="seg"><button aria-pressed={ed.t === 'exp'} onClick={() => setEd({ ...ed, t: 'exp', c: B.ce[0] })}>مصروف</button><button aria-pressed={ed.t === 'inc'} onClick={() => setEd({ ...ed, t: 'inc', c: B.ci[0] })}>دخل</button></div>
        <div class="f2"><Field label="المبلغ"><input value={ed.a} onInput={(e) => setEd({ ...ed, a: e.target.value })} inputmode="decimal" /></Field>
          <Field label="التصنيف"><select value={ed.c} onChange={(e) => setEd({ ...ed, c: e.target.value })}>{(ed.t === 'inc' ? B.ci : B.ce).map((x) => <option>{x}</option>)}</select></Field>
          <Field label="المحفظة"><select value={ed.w} onChange={(e) => setEd({ ...ed, w: e.target.value })}>{B.wallets.map((x) => <option value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="بتتكرر"><select value={ed.f} onChange={(e) => setEd({ ...ed, f: e.target.value })}>{Object.entries(FREQ).map(([k, l]) => <option value={k}>{l}</option>)}</select></Field>
          <Field label="المرة الجاية"><DateInput value={ed.next} onInput={(e) => setEd({ ...ed, next: e.target.value })} /></Field>
          <Field label="ملاحظة"><input value={ed.n} onInput={(e) => setEd({ ...ed, n: e.target.value })} /></Field></div>
        <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={ed.on !== false} onChange={(e) => setEd({ ...ed, on: e.target.checked })} style={{ width: 20, minHeight: 20, flex: 'none' }} />شغّالة</label>
      </div>
      <div class="acts"><button class="btn pri" onClick={async () => { const a = parseAmount(ed.a); if (!(a > 0)) return toast('مبلغ غلط'); if (await save([...recs.filter((x) => x.id !== ed.id), { ...ed, a, day: +ed.next.slice(8, 10) }])) setEd(null); }}>حفظ</button><SureButton onClick={async () => { if (await save(recs.filter((x) => x.id !== ed.id))) setEd(null); }}>مسح</SureButton><button class="btn" onClick={() => setEd(null)}>إلغاء</button></div>
    </Modal>}
  </>);
}

function BookSettings({ book, B }) {
  const { db } = useAdmin();
  const [v, setV] = useState(() => JSON.parse(JSON.stringify(B)));
  const [nce, setNce] = useState(''), [nci, setNci] = useState('');
  return (
    <section class="card form">
      <h3>المحافظ</h3>
      {v.wallets.map((w, i) => <div class="row" key={w.id}><input value={w.name} onInput={(e) => setV({ ...v, wallets: v.wallets.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /><Field label="الرصيد الافتتاحي"><input value={w.open} inputmode="decimal" onInput={(e) => setV({ ...v, wallets: v.wallets.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)) })} /></Field><button class="btn sm fixed" onClick={() => setV({ ...v, wallets: v.wallets.map((x, j) => (j === i ? { ...x, off: !x.off } : x)) })}>{w.off ? 'إظهار' : 'إخفاء'}</button></div>)}
      <div><button class="btn sm" onClick={() => setV({ ...v, wallets: [...v.wallets, { id: newId(), name: 'محفظة جديدة', open: 0 }] })}>+ محفظة</button></div>
      <h3>تصنيفات المصروف والميزانية الشهرية</h3>
      {v.ce.map((c, i) => <div class="row" key={c}><span style={{ flex: '2 1 160px' }}>{c}</span><input placeholder="الميزانية (اختياري)" value={v.bud?.[c] || ''} inputmode="decimal" onInput={(e) => setV({ ...v, bud: { ...(v.bud || {}), [c]: e.target.value } })} /><button class="btn sm bad fixed" onClick={() => setV({ ...v, ce: v.ce.filter((_, j) => j !== i) })}>مسح</button></div>)}
      <div class="row"><input value={nce} onInput={(e) => setNce(e.target.value)} placeholder="تصنيف مصروف جديد" /><button class="btn fixed" onClick={() => { if (nce.trim()) { setV({ ...v, ce: [...v.ce, nce.trim()] }); setNce(''); } }}>إضافة</button></div>
      <h3>تصنيفات الدخل</h3>
      <div class="row">{v.ci.map((c, i) => <span class="chip fixed" key={c}>{c}<button class="lnk" onClick={() => setV({ ...v, ci: v.ci.filter((_, j) => j !== i) })}>×</button></span>)}</div>
      <div class="row"><input value={nci} onInput={(e) => setNci(e.target.value)} placeholder="تصنيف دخل جديد" /><button class="btn fixed" onClick={() => { if (nci.trim()) { setV({ ...v, ci: [...v.ci, nci.trim()] }); setNci(''); } }}>إضافة</button></div>
      <div><button class="btn pri" onClick={() => { const out = { ...v, wallets: v.wallets.map((w) => ({ ...w, open: parseAmount(w.open) || 0 })), bud: Object.fromEntries(Object.entries(v.bud || {}).map(([k, x]) => [k, parseAmount(x) || 0]).filter(([, x]) => x > 0)) }; run(() => db.savePBook(book, out), 'اتحفظ'); }}>حفظ</button></div>
    </section>
  );
}
