import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Icon, Empty } from '../kit.jsx';
import { fmtDate, toArDigits, today, monthStart, thisMonth } from '../format.js';
import { statement, TREASURY } from '../../core/calc.js';
import { StatementTable, statementAoA, sheetFromAoA, saveWorkbook, printStatement, HolderName } from './common.jsx';
import { PayCustody } from './Requests.jsx';
import { EntryModal } from './Ledger.jsx';

export function Holders() {
  const A = useAdmin();
  const { lists, calc, idx, can } = A;
  const [open, setOpen] = useState(null);
  const [pay, setPay] = useState(null);
  if (!calc) return <><Top title="المحامين والعهد" /><div class="page"><Empty>جاري التحميل…</Empty></div></>;
  const hs = lists.holders.filter((x) => !x.off);
  return (
    <>
      <Top title="المحامين والعهد">{can('custody') && <button class="btn pri" onClick={() => setPay({})}><Icon name="banknote" />صرف عهدة</button>}</Top>
      <div class="page">
        <div class="figs">
          <div class="fig hero"><span>رصيد الخزنة</span><b><Money v={calc.b.treasury} /></b></div>
          {hs.filter((x) => !x.treasury).map((x) => {
            const al = calc.holders.find((y) => y.h === x.id);
            return (
              <div class="fig" key={x.id} style={{ cursor: 'pointer', borderInlineStart: `4px solid ${x.color}` }} onClick={() => setOpen(x.id)}>
                <span>{x.name}</span><b><Money v={calc.b.holders[x.id] || 0} sign /></b>
                <small class="mute">آخر حركة {fmtDate(al ? (al.lastO > al.lastI ? al.lastO : al.lastI) : '') || '—'} {al?.stale ? <span class="tag amber">معلقة {toArDigits(al.days)} يوم</span> : al?.low ? <span class="tag amber">قربت تخلص</span> : ''}</small>
              </div>
            );
          })}
        </div>
        <div class="card"><button class="btn" onClick={() => setOpen(TREASURY)}><Icon name="vault" />كشف حركة الخزنة</button></div>
      </div>
      {open && <StatementModal kind="holder" id={open} onClose={() => setOpen(null)} onPay={can('custody') && open !== TREASURY ? () => setPay({ h: open }) : null} />}
      {pay && <PayCustody holder={pay.h} onClose={() => setPay(null)} />}
    </>
  );
}

/** Statement for a holder (كشف للمحامين) or a cost centre (كشف أشخاص وشركات). */
export function StatementModal({ kind, id, onClose, onPay, extra }) {
  const A = useAdmin();
  const { rows, idx, lists, settings } = A;
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today());
  const [edit, setEdit] = useState(null);
  const office = lists.officeCc;
  const pred = useMemo(() => {
    if (kind === 'holder') return id === TREASURY ? (r) => r.h === TREASURY || (r.cc === office && r.h && +r.i) : (r) => r.h === id;
    return id === office ? (r) => r.cc === office : (r) => r.cc === id;
  }, [kind, id, office]);
  const st = useMemo(() => {
    const s = statement(rows, pred, { from, to });
    if (kind === 'holder' && id === TREASURY) {
      // treasury: custody handed out (i on the office cc with a holder) is money OUT of the treasury
      let bal = 0; const fix = (r) => (r.h === TREASURY ? (+r.i || 0) - (+r.o || 0) : -(+r.i || 0));
      const sorted = rows.filter(pred);
      let open = 0; for (const r of sorted) if (r.d < from) open += fix(r);
      bal = open; let tin = 0, tout = 0;
      s.rows = s.rows.map((r) => { const v = fix(r); bal += v; v >= 0 ? (tin += v) : (tout -= v); return { ...r, o: v < 0 ? -v : 0, i: v > 0 ? v : 0, bal: Math.round(bal * 100) / 100 }; });
      Object.assign(s, { opening: Math.round(open * 100) / 100, totalIn: tin, totalOut: tout, closing: Math.round(bal * 100) / 100 });
    }
    return s;
  }, [rows, pred, from, to]);
  const title = kind === 'holder' ? (id === TREASURY ? 'كشف حركة الخزنة' : `كشف عهدة ${idx.hol[id]?.name}`) : `كشف حساب ${idx.ent[id]?.name}`;
  const period = `من ${fmtDate(from)} إلى ${fmtDate(to)}`;
  return (
    <Modal title={title} onClose={onClose} wide>
      <div class="row" style={{ marginBottom: 12 }}>
        <label class="f fixed"><span>من</span><input type="date" value={from} onInput={(e) => setFrom(e.target.value)} /></label>
        <label class="f fixed"><span>إلى</span><input type="date" value={to} onInput={(e) => setTo(e.target.value)} /></label>
        <div class="seg fixed"><button onClick={() => { setFrom(monthStart(thisMonth())); setTo(today()); }}>الشهر ده</button><button onClick={() => { setFrom(`${today().slice(0, 4)}-01-01`); setTo(today()); }}>السنة دي</button><button onClick={() => { setFrom('2000-01-01'); setTo(today()); }}>من الأول</button></div>
      </div>
      <div class="figs" style={{ marginBottom: 12 }}>
        <div class="fig"><span>رصيد أول المدة</span><b><Money v={st.opening} sign /></b></div>
        <div class="fig"><span>منصرف</span><b><Money v={st.totalOut} cls="exp" /></b></div>
        <div class="fig"><span>وارد</span><b><Money v={st.totalIn} cls="inc" /></b></div>
        <div class="fig hero"><span>الرصيد</span><b><Money v={st.closing} /></b></div>
      </div>
      <StatementTable st={st} idx={idx} showCc={kind === 'holder'} showHolder={kind !== 'holder'} onRow={(r) => setEdit(rows.find((x) => x.id === r.id))} />
      <div class="acts">
        {onPay && <button class="btn pri" onClick={onPay}><Icon name="banknote" />صرف عهدة</button>}
        {extra?.(st, period)}
        <button class="btn" onClick={() => saveWorkbook([['الكشف', sheetFromAoA(statementAoA(st, idx, `${title} — ${period}`), [11, 16, 20, 26, 40, 24, 12, 12, 12])]], `${title} ${to}.xlsx`)}><Icon name="file-spreadsheet" />إكسيل</button>
        <button class="btn" onClick={() => printStatement({ office: { ...settings.office, color: settings.theme?.primary }, title, period, st, idx, showHolder: kind !== 'holder' }, `${title} ${to}.pdf`)}><Icon name="printer" />PDF</button>
        <button class="btn" onClick={onClose}>إغلاق</button>
      </div>
      {edit && <EntryModal row={edit} onClose={() => setEdit(null)} />}
    </Modal>
  );
}
