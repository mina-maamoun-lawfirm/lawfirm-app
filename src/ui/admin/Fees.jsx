import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, Icon, Empty, run, toast, SureButton, DateInput } from '../kit.jsx';
import { fmtDate, parseAmount, today, toArDigits, toEnDigits, money } from '../format.js';
import { feeStatus } from '../../core/calc.js';
import { newId } from '../../data/db.js';
import { caseTitle } from '../../core/cases.js';
import { sheetFromAoA, saveWorkbook } from './common.jsx';
import { ViewToggle, useFileView } from '../FileViews.jsx';
import { MoreBtn } from '../kit.jsx';

const statusTag = (s) => (s === 'مسدد بالكامل' || s === 'منتظم' || s === 'مدفوع مقدم' ? 'green' : s === 'عليه مستحقات' ? 'red' : s.includes('راجع') || s.includes('اكبر') ? 'red' : s === 'مسدد جزئيًا' ? 'amber' : '');

export function Fees() {
  const A = useAdmin();
  const { fees, rows, idx, calc, lists } = A;
  const [open, setOpen] = useState(null), [payFor, setPayFor] = useState(null);
  const [q, setQ] = useState('');
  const [view, setView] = useFileView('feesView', 'grid');
  const [lim, setLim] = useState(40);
  // the nearest unpaid installment of each agreement (late or due within the alert days)
  const alertOf = useMemo(() => { const m = new Map(); for (const a of calc?.feeAlerts || []) if (!m.has(a.fee.id)) m.set(a.fee.id, a); return m; }, [calc]);
  const caseDir = (d) => calc?.caseDirs.has(d);
  const list = useMemo(() => fees.map((f) => ({ f, s: feeStatus(f, rows, caseDir, fees) })).filter(({ f }) => !q || (idx.ent[f.cc]?.name || '').includes(q) || (f.case || '').includes(q)).sort((a, b) => rank(a, alertOf) - rank(b, alertOf) || (b.f.d || '').localeCompare(a.f.d || '')), [fees, rows, q, calc, alertOf]);
  const tot = list.reduce((a, { f, s }) => ({ amt: a.amt + (f.type === 'sub' ? s.due : +f.amt || 0), ded: a.ded + s.ded, due: a.due + s.due, paid: a.paid + s.paid, rem: a.rem + s.rem }), { amt: 0, ded: 0, due: 0, paid: 0, rem: 0 });
  const exportX = () => saveWorkbook([
    ['الأتعاب', sheetFromAoA([['م', 'تاريخ الاتفاق', 'الموكل', 'القضية', 'نوع الأتعاب', 'مبلغ الأتعاب', 'تخصم المصروفات من', 'حتى', 'المصروفات المخصومة', 'المستحق بعد الخصم', 'المحصل', 'المتبقي', 'الحالة'],
      ...list.map(({ f, s }, i) => [i + 1, f.d, idx.ent[f.cc]?.name, f.case, f.type === 'deduct' ? 'تخصم منها المصروفات' : 'صافية', f.amt, f.from || '', f.to || '', s.ded, s.due, s.paid, s.rem, s.status])], [4, 11, 30, 26, 16, 12, 12, 12, 12, 14, 12, 12, 20])],
    ['دفعات الأتعاب', sheetFromAoA([['التاريخ', 'الموكل', 'القضية', 'المبلغ', 'طريقة السداد', 'رقم الشيك أو التحويل', 'ملاحظات'], ...fees.flatMap((f) => (f.pays || []).map((p) => [p.d, idx.ent[f.cc]?.name, f.case, p.amt, p.method || '', p.ref || '', p.note || '']))], [11, 30, 26, 12, 16, 18, 26])],
  ], `الأتعاب ${today()}.xlsx`);
  return (
    <>
      <Top title="الأتعاب"><button class="btn" onClick={exportX}><Icon name="file-spreadsheet" />إكسيل</button><button class="btn pri" onClick={() => setOpen({})}><Icon name="plus" />اتفاق أتعاب جديد</button></Top>
      <div class="page">
        <div class="figs">
          <div class="fig"><span>إجمالي الأتعاب المتفق عليها</span><b><Money v={tot.amt} /></b></div>
          <div class="fig"><span>المصروفات المخصومة</span><b><Money v={tot.ded} /></b></div>
          <div class="fig"><span>المحصّل</span><b class="inc"><Money v={tot.paid} /></b></div>
          <div class="fig hero"><span>المتبقي</span><b><Money v={tot.rem} /></b></div>
        </div>
        {calc?.feeAlerts.length > 0 && <div class="card list">{calc.feeAlerts.map((a, i) => <div key={i} class={'alert ' + (a.overdue ? 'red' : 'amber')} style={{ cursor: 'pointer' }} onClick={() => setOpen(a.fee)}><Icon name="calendar-clock" />{a.fee.type === 'sub' ? `اشتراك ${toArDigits(a.inst.label)}` : 'قسط'} {money(a.inst.amt)} — {idx.ent[a.fee.cc]?.name} ({a.fee.case}) {a.overdue ? `متأخر ${toArDigits(-a.left)} يوم` : a.left === 0 ? 'مستحق النهارده' : `مستحق بعد ${toArDigits(a.left)} يوم`} ({fmtDate(a.inst.d)})</div>)}</div>}
        <div class="row" style={{ gap: 8 }}><input placeholder="دوّر بالموكل أو القضية" value={q} onInput={(e) => setQ(e.target.value)} /><ViewToggle value={view} onChange={setView} /></div>
        {!list.length ? <Empty>مفيش اتفاقات أتعاب</Empty> : view === 'grid' ? <>
          <div class="feecards">{list.slice(0, lim).map(({ f, s }) => <FeeCard key={f.id} f={f} s={s} a={alertOf.get(f.id)} name={idx.ent[f.cc]?.name} onOpen={() => setOpen(f)} onPay={() => setPayFor(f)} />)}</div>
          <MoreBtn total={list.length} shown={lim} onMore={() => setLim(lim + 80)} />
        </> : (
          <div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>التاريخ</th><th>الموكل</th><th>القضية</th><th>النوع</th><th class="n">الأتعاب</th><th class="n">المخصوم</th><th class="n">المحصل</th><th class="n">المتبقي</th><th>الحالة</th></tr></thead>
            <tbody>{list.map(({ f, s }) => (
              <tr key={f.id} class="click" onClick={() => setOpen(f)}>
                <td class="num">{fmtDate(f.d)}</td><td>{idx.ent[f.cc]?.name}</td><td>{f.case}</td><td>{typeLabel(f)}</td>
                <td class="n">{f.type === 'sub' ? <><Money v={s.due} /><br /><small class="mute">مستحق لحد النهارده</small></> : <Money v={f.amt} />}</td><td class="n"><Money v={s.ded} /></td><td class="n"><Money v={s.paid} cls="inc" /></td><td class="n"><b><Money v={s.rem} /></b></td>
                <td><span class={'tag ' + statusTag(s.status)}>{s.status}</span>{f.type !== 'sub' && (f.inst || []).length ? <span class="tag" style={{ marginInlineStart: 4 }}>{toArDigits(s.inst.filter((x) => x.covered).length)}/{toArDigits(f.inst.length)} قسط</span> : ''}</td>
              </tr>))}
            </tbody>
          </table></div>
        )}
      </div>
      {open && <FeeModal fee={open.id ? open : null} onClose={() => setOpen(null)} />}
      {payFor && <QuickPay fee={payFor} onClose={() => setPayFor(null)} />}
    </>
  );
}

const rank = ({ f, s }, alertOf) => { const a = alertOf.get(f.id); return a?.overdue ? 0 : a ? 1 : s.rem > 0 ? 2 : 3; };

/** One agreement as a card: who and what, how much of it is in (bar), and a quick payment. */
function FeeCard({ f, s, a, name, onOpen, onPay }) {
  const due = f.type === 'sub' ? s.due : Math.max(s.due, 0);
  const pct = due > 0 ? Math.min(100, Math.round((s.paid / due) * 100)) : s.paid > 0 ? 100 : 0;
  const tag = a ? (a.overdue ? ['red', `متأخر ${toArDigits(-a.left)} يوم`] : ['amber', a.left === 0 ? 'قسط النهارده' : `قسط بعد ${toArDigits(a.left)} يوم`])
    : s.rem <= 0 && due > 0 ? ['green', s.status] : s.status.includes('راجع') || s.status.includes('اكبر') ? ['red', s.status] : null;
  return (
    <div class={'feecard' + (a?.overdue ? ' late' : '')}>
      <div class="row" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <b class="fc-name" onClick={onOpen}>{name || '—'}</b>{tag && <span class={'tag ' + tag[0] + ' fixed'}>{tag[1]}</span>}
      </div>
      <div class="mute fc-sub">{f.case || 'من غير قضية'} · {typeLabel(f)}</div>
      <div class={'fc-bar' + (a?.overdue ? ' late' : '')}><i style={{ width: pct + '%' }} /></div>
      <div class="fc-nums"><span>اتدفع <b><Money v={s.paid} /></b></span><span>{f.type === 'sub' ? 'مستحق' : 'من'} <b><Money v={due} /></b></span><span>باقي <b><Money v={Math.max(s.rem, 0)} /></b></span></div>
      {s.ded > 0 && <div class="mute" style={{ fontSize: 12 }}>اتخصم منها مصروفات <Money v={s.ded} /></div>}
      <div class="row" style={{ gap: 6, marginTop: 4 }}><button class="btn sm pri" onClick={onPay}><Icon name="plus" size={15} />دفعة</button><button class="btn sm" onClick={onOpen}>افتح</button></div>
    </div>
  );
}

/** A payment in a few taps, straight from the card. */
function QuickPay({ fee, onClose }) {
  const { db, idx } = useAdmin();
  const [p, setP] = useState({ d: today(), amt: '', method: 'نقدي', ref: '', note: '' });
  const save = async () => {
    const v = parseAmount(p.amt); if (!(v > 0)) return toast('اكتب مبلغ الدفعة');
    if (await run(() => db.saveFee({ ...fee, pays: [...(fee.pays || []), { id: newId(), ...p, amt: v }] }), 'الدفعة اتسجلت')) onClose();
  };
  return (
    <Modal title={`دفعة أتعاب — ${idx.ent[fee.cc]?.name || ''}`} icon={<Icon name="banknote" />} onClose={onClose}>
      <div class="form">
        {fee.case && <div class="mute">{fee.case}</div>}
        <div class="f2">
          <Field label="المبلغ"><input value={p.amt} inputmode="decimal" autoFocus onInput={(e) => setP({ ...p, amt: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} /></Field>
          <Field label="التاريخ"><DateInput value={p.d} onInput={(e) => setP({ ...p, d: e.target.value })} /></Field>
          <Field label="طريقة السداد"><select value={p.method} onChange={(e) => setP({ ...p, method: e.target.value })}>{['نقدي', 'تحويل بنكي', 'انستاباي / محفظة', 'شيك'].map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="رقم الشيك أو التحويل"><input value={p.ref} onInput={(e) => setP({ ...p, ref: e.target.value })} /></Field>
        </div>
        <Field label="ملاحظة"><input value={p.note} onInput={(e) => setP({ ...p, note: e.target.value })} /></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>سجّل الدفعة</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

const typeLabel = (f) => f.type === 'sub' ? `اشتراك ${f.mode === 'post' ? 'مؤخر' : 'مقدم'} كل ${(+f.every || 1) === 1 ? 'شهر' : toArDigits(+f.every) + ' شهور'}` : f.type === 'deduct' ? 'تخصم منها المصروفات' : 'صافية';

function FeeModal({ fee, onClose }) {
  const { db, lists, rows, calc, fees, idx, cases = [] } = useAdmin();
  const [f, setF] = useState(() => fee ? JSON.parse(JSON.stringify(fee)) : { d: today(), cc: '', case: '', type: 'net', amt: '', from: '', to: '', inst: [], pays: [] });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const caseOpts = useMemo(() => [...new Set(cases.filter((c) => c.cc && c.cc === f.cc).map((c) => caseTitle(c)))], [cases, f.cc]);
  const s = feeStatus({ ...f, amt: parseAmount(f.amt) || 0, monthly: parseAmount(f.monthly) || 0, every: +toEnDigits(f.every) || 1, dueDay: +toEnDigits(f.dueDay) || 1 }, rows, (d) => calc?.caseDirs.has(d), fees);
  const [pay, setPay] = useState({ d: today(), amt: '', method: 'نقدي', ref: '', note: '' });
  const [nInst, setNInst] = useState(3);
  const ccs = lists.entities.filter((e) => e.id !== lists.officeCc && (!e.off || e.id === f?.cc));
  const split = () => {
    const total = s.due > 0 ? s.due : parseAmount(f.amt) || 0; const n = Math.max(1, +nInst || 1); const each = Math.floor((total / n) * 100) / 100;
    const start = f.d || today(); const [y, m, d] = start.split('-').map(Number);
    set('inst')(Array.from({ length: n }, (_, i) => { const dt = new Date(Date.UTC(y, m - 1 + i, Math.min(d, 28))); return { d: dt.toISOString().slice(0, 10), amt: i === n - 1 ? Math.round((total - each * (n - 1)) * 100) / 100 : each }; }));
  };
  const addPay = () => { const v = parseAmount(pay.amt); if (!(v > 0)) return toast('مبلغ الدفعة غلط'); setF((x) => ({ ...x, pays: [...(x.pays || []), { id: newId(), ...pay, amt: v }] })); setPay({ ...pay, amt: '', ref: '', note: '' }); };
  const save = async () => {
    // a payment typed but not added with «+ دفعة» is saved too (it used to be dropped without a word)
    let pays = f.pays || [];
    if (String(pay.amt).trim()) { const v = parseAmount(pay.amt); if (!(v > 0)) return toast('مبلغ الدفعة غلط'); pays = [...pays, { id: newId(), ...pay, amt: v }]; }
    if (f.type === 'sub') {
      const monthly = parseAmount(f.monthly); if (!f.cc) return toast('اختار الموكل'); if (!(monthly > 0)) return toast('اكتب قيمة الاشتراك الشهري');
      if (!/^\d{4}-\d{2}$/.test(f.start || '')) return toast('اختار شهر البداية');
      const every = Math.max(1, Math.min(24, Math.round(+toEnDigits(String(f.every || 1)) || 1))), dueDay = Math.max(1, Math.min(31, Math.round(+toEnDigits(String(f.dueDay || 1)) || 1)));
      const out = { ...f, pays, monthly, every, dueDay, amt: monthly * every, inst: [], from: '', to: '', end: f.end || '' };
      if (await run(() => db.saveFee(out), 'اتحفظ')) onClose(); return;
    }
    const amt = parseAmount(f.amt); if (!f.cc) return toast('اختار الموكل'); if (!(amt > 0)) return toast('اكتب مبلغ الأتعاب');
    const inst = (f.inst || []).map((x) => ({ d: x.d, amt: parseAmount(x.amt) }));
    if (inst.some((x) => !x.d || !(x.amt > 0))) return toast('فيه قسط من غير تاريخ أو مبلغ — كمّله أو امسحه');
    const out = { ...f, pays, amt, inst };
    if (out.type === 'deduct' && !out.from && !out.to) { const y = (out.d || today()).slice(0, 4); out.from = `${y}-01-01`; out.to = `${y}-12-31`; }
    if (await run(() => db.saveFee(out), 'اتحفظ')) onClose();
  };
  return (
    <Modal title={fee ? 'اتفاق أتعاب' : 'اتفاق أتعاب جديد'} onClose={onClose} wide>
      <div class="form">
        <div class="f2">
          <Field label="الموكل"><Combo value={f.cc} onChange={set('cc')} options={ccs} /></Field>
          <Field label="القضية" hint="اختار من قضايا الموكل أو اكتب"><input value={f.case} list="fee-cases" onInput={(e) => set('case')(e.target.value)} /><datalist id="fee-cases">{caseOpts.map((t) => <option key={t} value={t} />)}</datalist></Field>
          <Field label="تاريخ الاتفاق"><DateInput value={f.d} onInput={(e) => set('d')(e.target.value)} /></Field>
          {f.type !== 'sub' && <Field label="مبلغ الأتعاب"><input value={f.amt} onInput={(e) => set('amt')(e.target.value)} inputmode="decimal" /></Field>}
        </div>
        <Field label="نوع الأتعاب"><div class="seg"><button aria-pressed={f.type === 'net'} onClick={() => set('type')('net')}>صافية</button><button aria-pressed={f.type === 'deduct'} onClick={() => set('type')('deduct')}>تخصم منها المصروفات</button><button aria-pressed={f.type === 'sub'} onClick={() => setF((x) => ({ ...x, type: 'sub', every: x.every || 1, mode: x.mode || 'pre', start: x.start || today().slice(0, 7), dueDay: x.dueDay || 1 }))}>اشتراك دوري (شركات)</button></div></Field>
        {f.type === 'sub' && <SubFields f={f} set={set} s={s} />}
        {f.type === 'deduct' && <div class="f2"><Field label="تخصم المصروفات من" hint="فاضي = أول السنة"><DateInput value={f.from} onInput={(e) => set('from')(e.target.value)} /></Field><Field label="حتى" hint="فاضي = آخر السنة"><DateInput value={f.to} onInput={(e) => set('to')(e.target.value)} /></Field></div>}
        <div class="figs">
          {f.type !== 'sub' && <div class="fig"><span>المصروفات المخصومة</span><b><Money v={s.ded} /></b></div>}
          <div class="fig"><span>{f.type === 'sub' ? 'المستحق لحد النهارده' : 'المستحق بعد الخصم'}</span><b><Money v={s.due} /></b></div>
          <div class="fig"><span>المحصّل</span><b class="inc"><Money v={s.paid} /></b></div>
          <div class="fig hero"><span>المتبقي — {s.status}</span><b><Money v={s.rem} /></b></div>
        </div>

        {f.type !== 'sub' && <section class="card"><h3><Icon name="calendar-clock" />الأقساط</h3>
          {(f.inst || []).map((x, i) => (
            <div class="row" key={i} style={{ marginBottom: 6 }}>
              <DateInput value={x.d} onInput={(e) => set('inst')(f.inst.map((y, j) => (j === i ? { ...y, d: e.target.value } : y)))} />
              <input value={x.amt} inputmode="decimal" onInput={(e) => set('inst')(f.inst.map((y, j) => (j === i ? { ...y, amt: e.target.value } : y)))} />
              <span class="fixed">{s.inst[i]?.covered ? <span class="tag green">اتدفع</span> : x.d < today() ? <span class="tag red">متأخر</span> : <span class="tag">لسه</span>}</span>
              <button class="btn sm bad" onClick={() => set('inst')(f.inst.filter((_, j) => j !== i))}>مسح</button>
            </div>))}
          <div class="row"><button class="btn sm fixed" onClick={() => set('inst')([...(f.inst || []), { d: today(), amt: '' }])}>+ قسط</button><span class="fixed mute">أو قسّم المستحق على</span><input class="fixed" style={{ width: 70 }} value={nInst} onInput={(e) => setNInst(e.target.value)} inputmode="numeric" /><span class="fixed mute">شهور</span><button class="btn sm fixed" onClick={split}>قسّم</button></div>
          <div class="mute" style={{ fontSize: 12, marginTop: 6 }}>القسط بيتعلّم «اتدفع» لما إجمالي الدفعات يغطيه. التنبيه بيظهر قبل الميعاد بأيام (من الإعدادات).</div>
        </section>}

        <section class="card"><h3><Icon name="banknote" />الدفعات</h3>
          {(f.pays || []).map((p) => <div key={p.id} class="row" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--line)', padding: '6px 0' }}><span class="fixed">{fmtDate(p.d)} · {p.method}{p.ref ? ` · ${p.ref}` : ''}{p.note ? ` · ${p.note}` : ''}</span><span class="fixed row" style={{ gap: 8 }}><Money v={p.amt} cls="inc" /><button class="btn sm bad" onClick={() => set('pays')(f.pays.filter((x) => x.id !== p.id))}>مسح</button></span></div>)}
          <div class="row" style={{ marginTop: 8 }}>
            <DateInput value={pay.d} onInput={(e) => setPay({ ...pay, d: e.target.value })} />
            <input placeholder="المبلغ" value={pay.amt} inputmode="decimal" onInput={(e) => setPay({ ...pay, amt: e.target.value })} />
            <select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{['نقدي', 'تحويل بنكي', 'انستاباي / محفظة', 'شيك'].map((m) => <option>{m}</option>)}</select>
            <input placeholder="رقم الشيك أو التحويل" value={pay.ref} onInput={(e) => setPay({ ...pay, ref: e.target.value })} />
            <button class="btn fixed" onClick={addPay}>+ دفعة</button>
          </div>
        </section>
        <Field label="ملاحظات"><input value={f.note || ''} onInput={(e) => set('note')(e.target.value)} /></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>حفظ</button>{fee && <SureButton onClick={async () => { if (await run(() => db.deleteFee(fee.id), 'اتمسح')) onClose(); }}>مسح الاتفاق</SureButton>}<button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

function SubFields({ f, set, s }) {
  const every = +toEnDigits(String(f.every || 1)) || 1, per = (parseAmount(f.monthly) || 0) * every;
  return (
    <section class="card form">
      <div class="f2">
        <Field label="قيمة الاشتراك الشهري"><input value={f.monthly ?? ''} onInput={(e) => set('monthly')(e.target.value)} inputmode="decimal" /></Field>
        <Field label="بيدفع كل كام شهر" hint={per ? `يعني ${money(per)} كل مرة` : ''}><input value={f.every ?? 1} onInput={(e) => set('every')(e.target.value)} inputmode="numeric" /></Field>
      </div>
      <Field label="طريقة الدفع"><div class="seg">
        <button aria-pressed={f.mode !== 'post'} onClick={() => set('mode')('pre')}>مقدم (أول المدة)</button>
        <button aria-pressed={f.mode === 'post'} onClick={() => set('mode')('post')}>مؤخر (بعد ما المدة تخلص)</button>
      </div></Field>
      <div class="f2">
        <Field label="أول شهر في الاشتراك"><input type="month" value={f.start || ''} onInput={(e) => set('start')(e.target.value)} /></Field>
        <Field label="يوم الاستحقاق في الشهر"><input value={f.dueDay ?? 1} onInput={(e) => set('dueDay')(e.target.value)} inputmode="numeric" /></Field>
        <Field label="آخر شهر (لو الاشتراك ليه نهاية)" hint="فاضي = مستمر"><input type="month" value={f.end || ''} onInput={(e) => set('end')(e.target.value)} /></Field>
      </div>
      {s.inst.length > 0 && <div style={{ display: 'grid', gap: 4 }}>
        <b style={{ fontSize: 14 }}>المدد</b>
        {[...s.inst].reverse().slice(0, 12).map((x) => <div key={x.ym} class="row" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--line)', padding: '4px 0' }}>
          <span class="fixed">{toArDigits(x.label)} · مستحق {fmtDate(x.d)}</span>
          <span class="fixed row" style={{ gap: 8 }}><Money v={x.amt} />{x.covered ? <span class="tag green">اتدفع</span> : x.d < today() ? <span class="tag red">متأخر</span> : <span class="tag">لسه</span>}</span>
        </div>)}
      </div>}
    </section>
  );
}
