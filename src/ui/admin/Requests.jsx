import { h } from 'preact';
import { useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, run, toast, Empty, Icon, Tile, DateInput, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { fmtDate, money, parseAmount, today, timeAgo, toArDigits } from '../format.js';
import { HolderName, DirChip } from './common.jsx';
import { newId } from '../../data/db.js';
import { lawyerAnaOptions, lawyerDirFor, travelTopUp } from '../../core/lists.js';
import { findDuplicates } from '../../core/habits.js';

export const treasuryAna = (lists) => lists.anas.find((a) => a.name === 'الخزينة العامة')?.id || lists.anas.find((a) => (a.groups || []).includes('الخزينة'))?.id || lists.anas[0]?.id;
export const custodyDir = (lists) => lists.dirs.find((d) => d.kind === 'lawyerCustody' && !d.off)?.id;

/** Approve an expense request (also used from the home screen). */
export function approveReq(A, r, over = {}) {
  const { lists, db, user, closed, settings } = A;
  const x = { ...r, ...over };
  if (closed.has(+x.d.slice(0, 4))) return toast('السنة دي مقفولة');
  const dir = x.dir || lawyerDirFor(lists, x.cc, x.ana);
  if (!dir) return toast('مش لاقي توجيه مناسب للبند ده، عدّل الطلب');
  const row = { id: newId(), d: x.d, dir, ana: x.ana, cc: x.cc, st: x.st, h: x.h, o: +x.amt };
  const top = travelTopUp(row, lists, settings.travel);
  return run(() => db.approveRequest(r, row, user.uid, 'approved', top ? [{ ...top, id: newId() }] : []), top ? `تم اعتماده، واتعمل استكمال انتقال ${money(top.o)}` : 'تم اعتماده وترحيله للحركات');
}

export function Requests() {
  const A = useAdmin();
  const { requests, idx, lists, calc, db, user, can, closed, settings, rows, newClients = [] } = A;
  const [open, setOpen] = useState(null);
  const dupOf = (r) => (r.type === 'exp' ? findDuplicates({ id: r.id, d: r.d, cc: r.cc, ana: r.ana, amt: r.amt }, { rows, reqs: requests, officeCc: lists.officeCc }) : { exact: [], soft: [] });
  const [tab, setTab] = useState('pending');
  const [rej, setRej] = useState(null);
  const [edit, setEdit] = useState(null);
  const [pay, setPay] = useState(null);
  const pend = requests.filter((r) => r.status === 'pending').sort((a, b) => a.ts - b.ts);
  const done = requests.filter((r) => r.status !== 'pending').sort((a, b) => (b.doneAt || b.ts) - (a.doneAt || a.ts)).slice(0, 150);
  const [sdir, setSdir] = useSortDir('requests');
  const list = tab === 'pending' ? byDir(pend, sdir, 'asc') : byDir(done, sdir);

  const approve = (r, over = {}) => approveReq(A, r, over);
  const approveAll = async () => {
    const ok = pend.filter((r) => r.type === 'exp' && idx.ent[r.cc] && !dupOf(r).exact.length), held = pend.filter((r) => r.type === 'exp').length - ok.length;
    for (const r of ok) await approve(r);
    if (held) toast(`فيه ${toArDigits(held)} طلب عليهم «تكرار محتمل» لم يتم اعتمادها، راجعها بنفسك`);
  };

  return (
    <>
      <Top title="طلبات المحامين">
        <div class="seg"><button aria-pressed={tab === 'pending'} onClick={() => setTab('pending')}>قيد المراجعة ({toArDigits(pend.length)})</button><button aria-pressed={tab === 'done'} onClick={() => setTab('done')}>اللي اتعالجت</button></div>
        {tab === 'pending' && can('approve') && pend.some((r) => r.type === 'exp') && <button class="btn" onClick={approveAll}>اعتمد كل المصاريف</button>}
        <SortToggle value={sdir} onChange={setSdir} />
      </Top>
      <div class="page">
        {!list.length && <Empty>{tab === 'pending' ? 'مفيش طلبات جديدة' : 'مفيش طلبات اتعالجت لسه'}</Empty>}
        <div class="list">
          {list.map((r) => {
            const hol = idx.hol[r.h], ana = idx.ana[r.ana], bal = calc?.b.holders[r.h] || 0;
            return (
              <div class="card" key={r.id} style={{ display: 'grid', gap: 8, borderInlineStart: `4px solid ${hol?.color || '#64748b'}` }}>
                <div class="row" style={{ justifyContent: 'space-between' }}>
                  <span class="row fixed" style={{ gap: 10 }}>
                    {r.type === 'cust' ? <span class="ico" style={{ background: '#b4530922', color: '#b45309' }}><Icon name="wallet" /></span> : r.type === 'settle' ? <span class="ico" style={{ background: '#534ab722', color: '#534ab7' }}><Icon name="clipboard-check" /></span> : <Tile icon={ana?.icon} color={ana?.color} />}
                    <span><b>{r.type === 'cust' ? 'طلب عهدة' : r.type === 'settle' ? 'طلب تسوية عهدة' : ana?.name || 'مصروف'}</b> {r.type === 'exp' && <span class="mute">— {idx.ent[r.cc]?.name || (newClients.find((x) => x.id === r.cc)?.name || '') + ' (موكل جديد)'}</span>}{r.type === 'settle' && <span class="mute">— من {fmtDate(r.from)} لـ {fmtDate(r.d)}</span>}<br /><small class="mute"><HolderName hol={hol} /> · {fmtDate(r.d)} · {timeAgo(r.upd || r.ts)}</small></span>
                  </span>
                  <b style={{ fontSize: 20 }}><Money v={r.amt} cls={r.type === 'cust' ? 'inc' : 'exp'} /></b>
                </div>
                {r.st && <div>{r.st}</div>}
                {r.type === 'settle' && <SettleList r={r} open={open === r.id} toggle={() => setOpen(open === r.id ? null : r.id)} />}
                {tab === 'pending' && r.type === 'exp' && (() => { const dd = dupOf(r); if (!dd.exact.length && !dd.soft.length) return null; const list = [...dd.exact, ...dd.soft]; return (
                  <div style={{ display: 'grid', gap: 6 }}>
                    <span class="row" style={{ justifyContent: 'flex-start', gap: 6 }}>
                      {dd.exact.length > 0 && <button type="button" class="tag red fixed" style={{ border: 0, cursor: 'pointer' }} onClick={() => setOpen(open === r.id ? null : r.id)}><Icon name="copy" size={14} /> تكرار محتمل</button>}
                      {dd.soft.length > 0 && <button type="button" class="tag fixed" style={{ border: 0, cursor: 'pointer' }} onClick={() => setOpen(open === r.id ? null : r.id)}>انتبه: نفس اليوم ونفس البند بمبلغ تاني</button>}
                    </span>
                    {open === r.id && <div class="card" style={{ background: 'var(--bg)', display: 'grid', gap: 4, fontSize: 14 }}>
                      {list.map((y) => <div key={y.id} class="row" style={{ justifyContent: 'space-between' }}><span>{y.kind === 'req' ? 'طلب قيد المراجعة' : 'حركة مسجلة'} · <HolderName hol={idx.hol[y.h]} />{y.st ? ' · ' + y.st : ''}{y.ts ? ' · ' + timeAgo(y.ts) : ''}</span><b><Money v={+(y.amt ?? y.o)} cls="exp" /></b></div>)}
                    </div>}
                  </div>); })()}
                {tab === 'pending' && r.type === 'exp' && (() => { const t = travelTopUp({ id: 'x', d: r.d, dir: r.dir, ana: r.ana, cc: r.cc, h: r.h, o: +r.amt }, lists, settings.travel); return t ? <div class="tag amber" style={{ justifySelf: 'start' }}>هيتعمل استكمال انتقال {money(t.o)} على {idx.hol[t.h]?.name}</div> : null; })()}
                {tab === 'pending' ? (
                  <div class="row" style={{ justifyContent: 'flex-start' }}>
                    {r.type === 'exp' && !idx.ent[r.cc] && <span class="tag amber fixed">الموكل جديد — اعتمده الأول من «الموكلين»</span>}
                    {r.type === 'exp' && can('approve') && idx.ent[r.cc] && <><button class="btn ok fixed" onClick={() => approve(r)}><Icon name="check" />اعتماد</button><button class="btn fixed" onClick={() => setEdit(r)}>تعديل واعتماد</button></>}
                    {r.type === 'cust' && can('custody') && <button class="btn ok fixed" onClick={() => setPay(r)}><Icon name="banknote" />صرف العهدة</button>}
                    {r.type === 'settle' && (can('custody') || can('approve')) && <button class="btn ok fixed" onClick={() => run(() => db.decideSettle(r.id, true, '', user.uid), 'تم اعتماد التسوية')}><Icon name="check" />اعتماد التسوية</button>}
                    <button class="btn bad fixed" onClick={() => setRej(r)}>رفض</button>
                    <span class="mute fixed" style={{ fontSize: 13 }}>رصيد عهدته دلوقتي: <Money v={bal} sign /></span>
                  </div>
                ) : (
                  <div class="row" style={{ justifyContent: 'flex-start' }}>
                    {r.status === 'rejected' ? <span class="tag red fixed">تم رفضه: {r.reason}</span> : <span class="tag green fixed">{r.type === 'cust' ? 'تم صرفها' : r.type === 'settle' ? 'تم اعتماد التسوية' : 'تم اعتماده'}</span>}
                    <span class="mute fixed" style={{ fontSize: 13 }}>{r.doneAt ? timeAgo(r.doneAt) : ''}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {rej && <RejectModal r={rej} onClose={() => setRej(null)} />}
      {edit && <EditApprove r={edit} onClose={() => setEdit(null)} onApprove={async (over) => { if (await approve(edit, over)) setEdit(null); }} />}
      {pay && <PayCustody r={pay} onClose={() => setPay(null)} />}
    </>
  );
}

/** Expenses of the lawyer in the settlement period, read from the ledger. */
function SettleList({ r, open, toggle }) {
  const { rows, idx } = useAdmin();
  const list = rows.filter((x) => x.h === r.h && +x.o > 0 && x.d > (r.from || '0000') && x.d <= r.d).sort((a, b) => (a.d < b.d ? -1 : 1));
  const tot = list.reduce((a, x) => a + (+x.o || 0), 0);
  const byAna = {}; for (const x of list) byAna[x.ana] = (byAna[x.ana] || 0) + (+x.o || 0);
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div class="row" style={{ gap: 6, justifyContent: 'flex-start' }}>{Object.entries(byAna).sort((a, b) => b[1] - a[1]).map(([a, v]) => <span key={a} class="tag fixed">{idx.ana[a]?.name}: {money(v)}</span>)}</div>
      {Math.abs(tot - r.amt) > 0.5 && <div class="alert amber">المجموع في الحسابات دلوقتي {money(tot)} — مختلف عن اللي في الطلب ({money(r.amt)})، يمكن فيه حركات اتعدلت.</div>}
      <button type="button" class="lnk" style={{ justifySelf: 'start' }} onClick={toggle}>{open ? 'اخفي التفاصيل' : `اعرض الـ${toArDigits(list.length)} مصروف`}</button>
      {open && <div class="tbl-wrap"><table class="tbl" style={{ fontSize: 14 }}><tbody>{list.map((x) => <tr key={x.id}><td class="num">{fmtDate(x.d)}</td><td>{idx.ana[x.ana]?.name}</td><td>{idx.ent[x.cc]?.name}</td><td>{x.st}</td><td class="n"><Money v={x.o} /></td></tr>)}</tbody></table></div>}
    </div>
  );
}

function RejectModal({ r, onClose }) {
  const { db, user } = useAdmin();
  const [reason, setReason] = useState('');
  return (
    <Modal title="رفض الطلب" onClose={onClose}>
      <Field label="سبب الرفض (المحامي هيشوفه)"><textarea value={reason} onInput={(e) => setReason(e.target.value)} autofocus /></Field>
      <div class="acts"><button class="btn pri" onClick={async () => { if (!reason.trim()) return toast('لازم تكتب سبب الرفض'); if (await run(() => db.rejectRequest(r.id, reason.trim(), user.uid), 'تم الرفض')) onClose(); }}>رفض</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

function EditApprove({ r, onClose, onApprove }) {
  const { lists } = useAdmin();
  const [cc, setCc] = useState(r.cc), [ana, setAna] = useState(r.ana), [st, setSt] = useState(r.st || ''), [amt, setAmt] = useState(String(r.amt)), [d, setD] = useState(r.d);
  const ccs = lists.entities.filter((e) => !e.off && !e.review);
  const anas = lawyerAnaOptions(lists, cc);
  return (
    <Modal title="تعديل واعتماد" onClose={onClose}>
      <div class="form">
        <div class="f2"><Field label="على حساب"><Combo value={cc} onChange={setCc} options={ccs} /></Field><Field label="البند"><Combo value={ana} onChange={setAna} options={anas} /></Field></div>
        <div class="f2"><Field label="المبلغ"><input value={amt} onInput={(e) => setAmt(e.target.value)} inputmode="decimal" /></Field><Field label="التاريخ"><DateInput value={d} onInput={(e) => setD(e.target.value)} /></Field></div>
        <Field label="البيان"><input value={st} onInput={(e) => setSt(e.target.value)} /></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={() => { const v = parseAmount(amt); if (!(v > 0)) return toast('مبلغ غلط'); if (!anas.some((a) => a.id === ana)) return toast('اختار بند مناسب'); onApprove({ cc, ana, st, amt: v, d, dir: lawyerDirFor(lists, cc, ana) }); }}>اعتماد</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

export function PayCustody({ r, holder, onClose }) {
  const { db, lists, user, idx, calc, closed } = useAdmin();
  const [h_, setH] = useState(r?.h || holder || '');
  const [amt, setAmt] = useState(r ? String(r.amt) : '');
  const [d, setD] = useState(today());
  const [st, setSt] = useState(r?.st || 'عهدة تحت حساب المصروفات');
  const hs = lists.holders.filter((x) => !x.treasury && !x.off);
  const go = async () => {
    const v = parseAmount(amt);
    if (!h_) return toast('اختار المحامي'); if (!(v > 0)) return toast('مبلغ غلط'); if (closed.has(+d.slice(0, 4))) return toast('السنة دي مقفولة');
    const dir = custodyDir(lists); if (!dir) return toast('مفيش توجيه «عهد محامين» في القوايم');
    const row = { id: newId(), d, dir, ana: treasuryAna(lists), cc: lists.officeCc, st, h: h_, i: v };
    const ok = r ? await run(() => db.approveRequest({ ...r, h: h_ }, row, user.uid, 'paid'), 'تم صرف العهدة') : await run(() => db.addRow({ ...row, by: user.uid, ts: Date.now() }), 'تم صرف العهدة');
    if (ok) onClose();
  };
  return (
    <Modal title="صرف عهدة لمحامي" onClose={onClose}>
      <div class="form">
        <Field label="المحامي"><Combo value={h_} onChange={setH} options={hs} disabled={!!r} /></Field>
        <div class="f2"><Field label="المبلغ" hint={r ? `طلب ${money(r.amt)}` : ''}><input value={amt} onInput={(e) => setAmt(e.target.value)} inputmode="decimal" autofocus /></Field><Field label="التاريخ"><DateInput value={d} onInput={(e) => setD(e.target.value)} /></Field></div>
        <Field label="البيان"><input value={st} onInput={(e) => setSt(e.target.value)} /></Field>
        {h_ && <div class="mute">رصيد عهدته دلوقتي: <Money v={calc?.b.holders[h_] || 0} sign /> · رصيد الخزنة: <Money v={calc?.b.treasury || 0} /></div>}
      </div>
      <div class="acts"><button class="btn pri" onClick={go}>صرف</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}
