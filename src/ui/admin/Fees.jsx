import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, Icon, Empty, run, toast, SureButton } from '../kit.jsx';
import { fmtDate, parseAmount, today, toArDigits, money } from '../format.js';
import { feeStatus } from '../../core/calc.js';
import { newId } from '../../data/db.js';
import { sheetFromAoA, saveWorkbook } from './common.jsx';

const statusTag = (s) => (s === 'مسدد بالكامل' ? 'green' : s.includes('راجع') || s.includes('اكبر') ? 'red' : s === 'مسدد جزئيًا' ? 'amber' : '');

export function Fees() {
  const A = useAdmin();
  const { fees, rows, idx, calc, lists } = A;
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState('');
  const caseDir = (d) => calc?.caseDirs.has(d);
  const list = useMemo(() => fees.map((f) => ({ f, s: feeStatus(f, rows, caseDir, fees) })).filter(({ f }) => !q || (idx.ent[f.cc]?.name || '').includes(q) || (f.case || '').includes(q)).sort((a, b) => (b.f.d || '').localeCompare(a.f.d || '')), [fees, rows, q, calc]);
  const tot = list.reduce((a, { f, s }) => ({ amt: a.amt + (+f.amt || 0), ded: a.ded + s.ded, due: a.due + s.due, paid: a.paid + s.paid, rem: a.rem + s.rem }), { amt: 0, ded: 0, due: 0, paid: 0, rem: 0 });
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
        {calc?.feeAlerts.length > 0 && <div class="card list">{calc.feeAlerts.map((a, i) => <div key={i} class={'alert ' + (a.overdue ? 'red' : 'amber')} style={{ cursor: 'pointer' }} onClick={() => setOpen(a.fee)}><Icon name="calendar-clock" />قسط {money(a.inst.amt)} — {idx.ent[a.fee.cc]?.name} ({a.fee.case}) {a.overdue ? `متأخر ${toArDigits(-a.left)} يوم` : a.left === 0 ? 'مستحق النهارده' : `مستحق بعد ${toArDigits(a.left)} يوم`} ({fmtDate(a.inst.d)})</div>)}</div>}
        <input placeholder="دوّر بالموكل أو القضية" value={q} onInput={(e) => setQ(e.target.value)} />
        {!list.length ? <Empty>مفيش اتفاقات أتعاب</Empty> : (
          <div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>التاريخ</th><th>الموكل</th><th>القضية</th><th>النوع</th><th class="n">الأتعاب</th><th class="n">المخصوم</th><th class="n">المحصل</th><th class="n">المتبقي</th><th>الحالة</th></tr></thead>
            <tbody>{list.map(({ f, s }) => (
              <tr key={f.id} class="click" onClick={() => setOpen(f)}>
                <td class="num">{fmtDate(f.d)}</td><td>{idx.ent[f.cc]?.name}</td><td>{f.case}</td><td>{f.type === 'deduct' ? 'تخصم منها المصروفات' : 'صافية'}</td>
                <td class="n"><Money v={f.amt} /></td><td class="n"><Money v={s.ded} /></td><td class="n"><Money v={s.paid} cls="inc" /></td><td class="n"><b><Money v={s.rem} /></b></td>
                <td><span class={'tag ' + statusTag(s.status)}>{s.status}</span>{(f.inst || []).length ? <span class="tag" style={{ marginInlineStart: 4 }}>{toArDigits(s.inst.filter((x) => x.covered).length)}/{toArDigits(f.inst.length)} قسط</span> : ''}</td>
              </tr>))}
            </tbody>
          </table></div>
        )}
      </div>
      {open && <FeeModal fee={open.id ? open : null} onClose={() => setOpen(null)} />}
    </>
  );
}

function FeeModal({ fee, onClose }) {
  const { db, lists, rows, calc, fees, idx } = useAdmin();
  const [f, setF] = useState(() => fee ? JSON.parse(JSON.stringify(fee)) : { d: today(), cc: '', case: '', type: 'net', amt: '', from: '', to: '', inst: [], pays: [] });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const s = feeStatus({ ...f, amt: parseAmount(f.amt) || 0 }, rows, (d) => calc?.caseDirs.has(d), fees);
  const [pay, setPay] = useState({ d: today(), amt: '', method: 'نقدي', ref: '', note: '' });
  const [nInst, setNInst] = useState(3);
  const ccs = lists.entities.filter((e) => e.id !== lists.officeCc && !e.off);
  const split = () => {
    const total = s.due > 0 ? s.due : parseAmount(f.amt) || 0; const n = Math.max(1, +nInst || 1); const each = Math.floor((total / n) * 100) / 100;
    const start = f.d || today(); const [y, m, d] = start.split('-').map(Number);
    set('inst')(Array.from({ length: n }, (_, i) => { const dt = new Date(Date.UTC(y, m - 1 + i, Math.min(d, 28))); return { d: dt.toISOString().slice(0, 10), amt: i === n - 1 ? Math.round((total - each * (n - 1)) * 100) / 100 : each }; }));
  };
  const addPay = () => { const v = parseAmount(pay.amt); if (!(v > 0)) return toast('مبلغ الدفعة غلط'); setF((x) => ({ ...x, pays: [...(x.pays || []), { id: newId(), ...pay, amt: v }] })); setPay({ ...pay, amt: '', ref: '', note: '' }); };
  const save = async () => {
    const amt = parseAmount(f.amt); if (!f.cc) return toast('اختار الموكل'); if (!(amt > 0)) return toast('اكتب مبلغ الأتعاب');
    const out = { ...f, amt, inst: (f.inst || []).filter((x) => x.d && +x.amt > 0).map((x) => ({ d: x.d, amt: parseAmount(x.amt) })) };
    if (out.type === 'deduct' && !out.from && !out.to) { const y = (out.d || today()).slice(0, 4); out.from = `${y}-01-01`; out.to = `${y}-12-31`; }
    if (await run(() => db.saveFee(out), 'اتحفظ')) onClose();
  };
  return (
    <Modal title={fee ? 'اتفاق أتعاب' : 'اتفاق أتعاب جديد'} onClose={onClose} wide>
      <div class="form">
        <div class="f2">
          <Field label="الموكل"><Combo value={f.cc} onChange={set('cc')} options={ccs} /></Field>
          <Field label="القضية"><input value={f.case} onInput={(e) => set('case')(e.target.value)} /></Field>
          <Field label="تاريخ الاتفاق"><input type="date" value={f.d} onInput={(e) => set('d')(e.target.value)} /></Field>
          <Field label="مبلغ الأتعاب"><input value={f.amt} onInput={(e) => set('amt')(e.target.value)} inputmode="decimal" /></Field>
        </div>
        <Field label="نوع الأتعاب"><div class="seg"><button aria-pressed={f.type === 'net'} onClick={() => set('type')('net')}>صافية</button><button aria-pressed={f.type === 'deduct'} onClick={() => set('type')('deduct')}>تخصم منها المصروفات</button></div></Field>
        {f.type === 'deduct' && <div class="f2"><Field label="تخصم المصروفات من" hint="فاضي = أول السنة"><input type="date" value={f.from} onInput={(e) => set('from')(e.target.value)} /></Field><Field label="حتى" hint="فاضي = آخر السنة"><input type="date" value={f.to} onInput={(e) => set('to')(e.target.value)} /></Field></div>}
        <div class="figs">
          <div class="fig"><span>المصروفات المخصومة</span><b><Money v={s.ded} /></b></div>
          <div class="fig"><span>المستحق بعد الخصم</span><b><Money v={s.due} /></b></div>
          <div class="fig"><span>المحصّل</span><b class="inc"><Money v={s.paid} /></b></div>
          <div class="fig hero"><span>المتبقي — {s.status}</span><b><Money v={s.rem} /></b></div>
        </div>

        <section class="card"><h3><Icon name="calendar-clock" />الأقساط</h3>
          {(f.inst || []).map((x, i) => (
            <div class="row" key={i} style={{ marginBottom: 6 }}>
              <input type="date" value={x.d} onInput={(e) => set('inst')(f.inst.map((y, j) => (j === i ? { ...y, d: e.target.value } : y)))} />
              <input value={x.amt} inputmode="decimal" onInput={(e) => set('inst')(f.inst.map((y, j) => (j === i ? { ...y, amt: e.target.value } : y)))} />
              <span class="fixed">{s.inst[i]?.covered ? <span class="tag green">اتدفع</span> : x.d < today() ? <span class="tag red">متأخر</span> : <span class="tag">لسه</span>}</span>
              <button class="btn sm bad" onClick={() => set('inst')(f.inst.filter((_, j) => j !== i))}>مسح</button>
            </div>))}
          <div class="row"><button class="btn sm fixed" onClick={() => set('inst')([...(f.inst || []), { d: today(), amt: '' }])}>+ قسط</button><span class="fixed mute">أو قسّم المستحق على</span><input class="fixed" style={{ width: 70 }} value={nInst} onInput={(e) => setNInst(e.target.value)} inputmode="numeric" /><span class="fixed mute">شهور</span><button class="btn sm fixed" onClick={split}>قسّم</button></div>
          <div class="mute" style={{ fontSize: 12, marginTop: 6 }}>القسط بيتعلّم «اتدفع» لما إجمالي الدفعات يغطيه. التنبيه بيظهر قبل الميعاد بأيام (من الإعدادات).</div>
        </section>

        <section class="card"><h3><Icon name="banknote" />الدفعات</h3>
          {(f.pays || []).map((p) => <div key={p.id} class="row" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--line)', padding: '6px 0' }}><span class="fixed">{fmtDate(p.d)} · {p.method}{p.ref ? ` · ${p.ref}` : ''}{p.note ? ` · ${p.note}` : ''}</span><span class="fixed row" style={{ gap: 8 }}><Money v={p.amt} cls="inc" /><button class="btn sm bad" onClick={() => set('pays')(f.pays.filter((x) => x.id !== p.id))}>مسح</button></span></div>)}
          <div class="row" style={{ marginTop: 8 }}>
            <input type="date" value={pay.d} onInput={(e) => setPay({ ...pay, d: e.target.value })} />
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
