import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, run, toast, Empty, Icon, Tile, SureButton } from '../kit.jsx';
import { fmtDate, parseAmount, today, toArDigits, toEnDigits, money } from '../format.js';
import { anaOptions, ccOptions } from '../../core/lists.js';
import { TREASURY } from '../../core/calc.js';
import { billPeriods } from '../../core/recurring.js';
import { EntryModal } from './Ledger.jsx';

const everyLabel = (n) => (+n || 1) === 1 ? 'كل شهر' : (+n === 12 ? 'كل سنة' : `كل ${toArDigits(+n)} شهور`);
const when = (p) => p.overdue || p.left < 0 ? `متأخر ${toArDigits(-p.left)} يوم` : p.left === 0 ? 'مستحق النهارده' : `مستحق بعد ${toArDigits(p.left)} يوم`;

/** Pay a period: opens a ready movement; when saved the period is marked paid with the new row id. */
export function usePayBill() {
  const { db, idx } = useAdmin();
  const [pay, setPay] = useState(null);
  const modal = pay && (
    <EntryModal title={`دفع ${pay.bill.name} — ${toArDigits(pay.label)}`}
      preset={{ d: today(), dir: pay.bill.dir, ana: pay.bill.ana, cc: pay.bill.cc, h: pay.bill.h || TREASURY, st: `${pay.bill.name} — ${toArDigits(pay.label)}`, o: pay.bill.amt || '' }}
      onSaved={(nr) => db.markBill(pay.bill, pay.ym, nr.id)} onClose={() => setPay(null)} />
  );
  return [setPay, modal];
}

export function Bills() {
  const { bills, calc, idx, can } = useAdmin();
  const [open, setOpen] = useState(null);
  const [startPay, payModal] = usePayBill();
  const t = today();
  const list = useMemo(() => [...bills].sort((a, b) => (a.off ? 1 : 0) - (b.off ? 1 : 0) || (a.name || '').localeCompare(b.name || '', 'ar')).map((b) => {
    const per = billPeriods(b, t);
    const unpaid = per.filter((p) => !p.done);
    const next = unpaid[0] || per[per.length - 1];
    return { b, per, unpaid, next };
  }), [bills]);
  const edit = can('ledger_edit');
  return (
    <>
      <Top title="المصاريف الثابتة">{edit && <button class="btn pri" onClick={() => setOpen({})}><Icon name="plus" />بند ثابت جديد</button>}</Top>
      <div class="page">
        {calc?.billAlerts.length > 0 && <div class="card list">
          {calc.billAlerts.map((a) => <div key={a.bill.id + a.ym} class={'alert ' + (a.overdue ? 'red' : 'amber')} style={{ justifyContent: 'space-between' }}>
            <span><Icon name="calendar-clock" /> <b>{a.bill.name}</b> — {toArDigits(a.label)} — {when(a)} ({fmtDate(a.due)}){a.bill.amt ? <> — <Money v={a.bill.amt} /></> : ''}</span>
            {edit && <button class="btn sm ok fixed" onClick={() => startPay(a)}>ادفع</button>}
          </div>)}
        </div>}
        {!list.length ? <Empty>مفيش بنود ثابتة لسه. ضيف الإيجار والكهربا والصيانة وفواتير المحمول والنت والأرضي، وكل واحد بيومه.</Empty> : (
          <div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>البند</th><th>كل قد إيه</th><th>يوم الاستحقاق</th><th class="n">المبلغ المعتاد</th><th>المدة الجاية</th><th>الحالة</th><th></th></tr></thead>
            <tbody>{list.map(({ b, unpaid, next }) => { const a = idx.ana[b.ana]; const late = unpaid.filter((p) => p.left < 0).length; return (
              <tr key={b.id} class="click" onClick={() => setOpen(b)} style={{ opacity: b.off ? .5 : 1 }}>
                <td><span class="row" style={{ gap: 8, flexWrap: 'nowrap' }}><Tile icon={a?.icon} color={a?.color} size={26} /><b>{b.name}</b></span></td>
                <td>{everyLabel(b.every)}</td><td class="num">{toArDigits(b.dueDay || 1)}</td>
                <td class="n">{b.amt ? <Money v={b.amt} /> : <span class="mute">بيتغير</span>}</td>
                <td>{next ? <>{toArDigits(next.label)}<br /><small class="mute">{fmtDate(next.due)}</small></> : ''}</td>
                <td>{b.off ? <span class="tag">موقوف</span> : late ? <span class="tag red">{toArDigits(late)} متأخر</span> : unpaid.some((p) => p.left <= 3) ? <span class="tag amber">قرّب</span> : <span class="tag green">منتظم</span>}</td>
                <td onClick={(e) => e.stopPropagation()}>{edit && !b.off && unpaid[0] && unpaid[0].left <= 3 && <button class="btn sm ok" onClick={() => startPay({ bill: b, ...unpaid[0] })}>ادفع</button>}</td>
              </tr>); })}</tbody>
          </table></div>
        )}
        <div class="mute" style={{ fontSize: 13 }}>البند الثابت مابيتسجلش لوحده: لما تدوس «ادفع» بتفتحلك الحركة جاهزة، تعدّل المبلغ لو اختلف وتحفظ، والمدة بتتعلّم إنها اتدفعت. التنبيه بيظهر قبل الميعاد بنفس عدد أيام تنبيه الأقساط (من الإعدادات).</div>
      </div>
      {open && <BillModal bill={open.id ? open : null} onClose={() => setOpen(null)} onPay={(p) => startPay(p)} />}
      {payModal}
    </>
  );
}

function BillModal({ bill, onClose, onPay }) {
  const { db, lists, idx, can } = useAdmin();
  const expDirs = lists.dirs.filter((d) => (d.kind === 'expense' || d.kind === 'case') && (!d.off || d.id === bill?.dir));
  const [b, setB] = useState(() => bill ? { ...bill } : { name: '', dir: (expDirs.find((d) => d.kind === 'expense' && /عموم/.test(d.name)) || expDirs.find((d) => d.kind === 'expense' && !/[أا]صول/.test(d.name)) || expDirs[0])?.id || '', ana: '', cc: lists.officeCc, h: TREASURY, amt: '', every: 1, dueDay: 1, start: today().slice(0, 7), paid: {} });
  const set = (k) => (v) => setB((x) => ({ ...x, [k]: v }));
  const D = idx.dir[b.dir];
  const anas = D ? anaOptions(lists, D) : [], ccs = D ? ccOptions(lists, D) : [];
  const holders = lists.holders.filter((x) => !x.off || x.id === b.h);
  const per = bill ? billPeriods(bill, today()) : [];
  const edit = can('ledger_edit');
  const save = async () => {
    if (!b.name.trim()) return toast('اكتب اسم البند'); if (!D) return toast('اختار التوجيه'); if (!b.ana) return toast('اختار البند (التحليلى)'); if (!b.cc) return toast('اختار مركز التكلفة');
    if (!/^\d{4}-\d{2}$/.test(b.start || '')) return toast('اختار أول شهر');
    const every = Math.max(1, Math.min(24, Math.round(+toEnDigits(b.every) || 1))), dueDay = Math.max(1, Math.min(31, Math.round(+toEnDigits(b.dueDay) || 1)));
    const out = { ...b, name: b.name.trim(), every, dueDay, amt: parseAmount(b.amt) || 0 };
    if (await run(() => db.saveBill(out), 'اتحفظ')) onClose();
  };
  return (
    <Modal title={bill ? b.name || 'بند ثابت' : 'بند ثابت جديد'} onClose={onClose} wide>
      <fieldset disabled={!edit} class="form" style={{ border: 0, padding: 0, margin: 0 }}>
        <div class="f2">
          <Field label="اسم البند" hint="مثلًا: كهربا المكتب، صيانة العمارة، فاتورة أورانج"><input value={b.name} onInput={(e) => set('name')(e.target.value)} /></Field>
          <Field label="المبلغ المعتاد" hint="لو بيتغير كل مرة سيبه فاضي وتكتبه وانت بتدفع"><input class="amt-in" value={b.amt || ''} onInput={(e) => set('amt')(e.target.value)} inputmode="decimal" /></Field>
        </div>
        <div class="f2">
          <Field label="بيتدفع كل كام شهر"><div class="row" style={{ gap: 6 }}>{[1, 2, 3, 6, 12].map((n) => <button type="button" key={n} class={'btn sm fixed' + ((+toEnDigits(b.every) || 1) === n ? ' pri' : '')} onClick={() => set('every')(n)}>{everyLabel(n)}</button>)}<input class="fixed" style={{ width: 70 }} value={b.every} onInput={(e) => set('every')(e.target.value)} inputmode="numeric" /></div></Field>
          <Field label="يوم الاستحقاق في الشهر"><input value={b.dueDay} onInput={(e) => set('dueDay')(e.target.value)} inputmode="numeric" /></Field>
        </div>
        <Field label="أول شهر يتدفع فيه" hint="البرنامج بيعد من هنا: لو كل ٣ شهور وأول شهر فبراير، يبقى فبراير ومايو وأغسطس ونوفمبر"><input type="month" value={b.start} onInput={(e) => set('start')(e.target.value)} /></Field>
        <Field label="التوجيه"><div class="seg">{expDirs.map((x) => <button type="button" key={x.id} aria-pressed={b.dir === x.id} onClick={() => setB((y) => ({ ...y, dir: x.id, ana: anaOptions(lists, x).some((a) => a.id === y.ana) ? y.ana : '', cc: ccOptions(lists, x).some((e) => e.id === y.cc) ? y.cc : lists.officeCc }))}><span class="dot" style={{ background: x.color, marginInlineEnd: 6 }} />{x.name}</button>)}</div></Field>
        <div class="f2">
          <Field label="البند (التحليلى)"><Combo value={b.ana} onChange={set('ana')} options={anas} render={(a) => <><Tile icon={a.icon} color={a.color} size={24} />{a.name}</>} /></Field>
          <Field label="مركز التكلفة"><Combo value={b.cc} onChange={set('cc')} options={ccs} /></Field>
          <Field label="بيتدفع من"><Combo value={b.h} onChange={set('h')} options={holders} render={(x) => <><span class="dot" style={{ background: x.color }} />{x.name}</>} /></Field>
        </div>
        <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={!!b.off} onChange={(e) => set('off')(e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>موقوف (مثلًا لغيت الخط) — مش هيطلع تنبيهات</span></label>
      </fieldset>
      {bill && per.length > 0 && <section class="card" style={{ marginTop: 12 }}><h3><Icon name="history" />المدد</h3>
        {[...per].reverse().slice(0, 24).map((p) => <div key={p.ym} class="row" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--line)', padding: '6px 0' }}>
          <span class="fixed">{toArDigits(p.label)} · {fmtDate(p.due)}</span>
          <span class="fixed row" style={{ gap: 6 }}>
            {p.done ? <span class="tag green">{p.skipped ? 'اتعلّمت مدفوعة' : 'اتدفعت'}</span> : p.left < 0 ? <span class="tag red">متأخر</span> : <span class="tag">لسه</span>}
            {edit && !p.done && <><button class="btn sm ok" onClick={() => { onClose(); onPay({ bill, ...p }); }}>ادفع</button><button class="btn sm" title="لو كنت دفعتها وسجلتها قبل كده" onClick={() => run(() => db.markBill(bill, p.ym, 'skip'), 'اتعلّمت مدفوعة')}>اتدفعت قبل كده</button></>}
            {edit && p.done && <button class="btn sm" onClick={() => run(() => db.markBill(bill, p.ym, null), 'رجعت مش مدفوعة')}>رجّعها</button>}
          </span>
        </div>)}
        <div class="mute" style={{ fontSize: 12, marginTop: 6 }}>«رجّعها» بتشيل علامة الدفع بس، الحركة نفسها بتفضل في الحركات (لو عايز تمسحها امسحها من هناك).</div>
      </section>}
      <div class="acts">{edit && <button class="btn pri" onClick={save}>حفظ</button>}{edit && bill && <SureButton onClick={async () => { if (await run(() => db.deleteBill(bill.id), 'اتمسح')) onClose(); }}>مسح البند</SureButton>}<button class="btn" onClick={onClose}>إغلاق</button></div>
    </Modal>
  );
}
