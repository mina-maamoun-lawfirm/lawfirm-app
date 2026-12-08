import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, run, toast, Empty, Icon, SureButton, Tile, useLocal, DateInput, useSortDir, SortToggle, byDir } from '../kit.jsx';
import { fmtDate, parseAmount, today, toArDigits, money } from '../format.js';
import { DirChip, AnaCell, HolderName, ledgerAoA, sheetFromAoA, saveWorkbook } from './common.jsx';
import { ccOptions, anaOptions, loose, norm, KIND_SIDE, travelTopUp } from '../../core/lists.js';
import { frequentCombos, findDuplicates } from '../../core/habits.js';
import { Shortcuts, DupBox, usePins } from '../Shortcuts.jsx';
import { cmpRow, TREASURY } from '../../core/calc.js';
import { needsLink } from '../../core/dash.js';
import { newId } from '../../data/db.js';

export function Ledger() {
  const A = useAdmin();
  const { rows, idx, lists, can } = A;
  const [q, setQ] = useState('');
  const [sdir, setSdir] = useSortDir('ledger');
  const [f, setF] = useLocal('ledgerFilter', { dir: '', ana: '', cc: '', h: '', from: '', to: '' });
  const [limit, setLimit] = useState(300);
  const [edit, setEdit] = useState(null);
  const [only, setOnly] = useState(() => { try { const v = sessionStorage.getItem('lf.ledgerOnly'); sessionStorage.removeItem('lf.ledgerOnly'); return v || ''; } catch { return ''; } });
  const kinds = useMemo(() => Object.fromEntries(lists.dirs.map((d) => [d.id, d.kind])), [lists.dirs]);
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const list = useMemo(() => {
    const k = loose(q);
    return rows.filter((r) => (!f.dir || r.dir === f.dir) && (!f.ana || r.ana === f.ana) && (!f.cc || r.cc === f.cc) && (!f.h || r.h === f.h)
      && (!f.from || r.d >= f.from) && (!f.to || r.d <= f.to) && (only !== 'link' || needsLink(r, { kinds, ent: idx.ent, officeCc: lists.officeCc }))
      && (!k || loose([r.st, idx.ent[r.cc]?.name, idx.ana[r.ana]?.name, idx.hol[r.h]?.name, r.o, r.i].join(' ')).includes(k)))
      .sort((a, b) => -cmpRow(a, b));
  }, [rows, q, f, idx, only, kinds, lists.officeCc]);
  const tot = useMemo(() => list.reduce((a, r) => [a[0] + (+r.o || 0), a[1] + (+r.i || 0)], [0, 0]), [list]);
  const active = Object.values(f).some(Boolean) || q || only;

  return (
    <>
      <Top title="سجل الحركات">
        <button class="btn" onClick={() => saveWorkbook([['أجمالى الحركات', sheetFromAoA(ledgerAoA([...list].reverse(), idx), [6, 5, 11, 18, 20, 30, 40, 28, 12, 12])]], `الحركات ${today()}.xlsx`)}><Icon name="file-spreadsheet" />إكسيل</button>
        {can('ledger_edit') && <button class="btn pri" onClick={() => setEdit({})}><Icon name="plus" />حركة جديدة</button>}
      </Top>
      <div class="page">
        <div class="card" style={{ display: 'grid', gap: 10 }}>
          <div class="row">
            <input placeholder="دوّر في البيان والأسماء والمبالغ…" value={q} onInput={(e) => setQ(e.target.value)} style={{ flex: '2 1 260px' }} />
            <Combo value={f.cc} onChange={set('cc')} options={lists.entities} placeholder="مركز التكلفة" allowEmpty />
            <Combo value={f.h} onChange={set('h')} options={lists.holders.filter((x) => !x.off || x.id === f.h)} placeholder="صاحب العهدة" allowEmpty />
          </div>
          <div class="row">
            <Combo value={f.dir} onChange={set('dir')} options={lists.dirs} placeholder="التوجيه" allowEmpty />
            <Combo value={f.ana} onChange={set('ana')} options={lists.anas} placeholder="البند" allowEmpty render={(a) => <><Tile icon={a.icon} color={a.color} size={24} />{a.name}</>} />
            <label class="f fixed" style={{ flex: '0 1 160px' }}><span>من</span><DateInput value={f.from} onInput={(e) => set('from')(e.target.value)} /></label>
            <label class="f fixed" style={{ flex: '0 1 160px' }}><span>إلى</span><DateInput value={f.to} onInput={(e) => set('to')(e.target.value)} /></label>
            {active && <button class="btn fixed" onClick={() => { setQ(''); setOnly(''); setF({ dir: '', ana: '', cc: '', h: '', from: '', to: '' }); }}>مسح الفلاتر</button>}
          </div>
          {only === 'link' && <div class="alert amber"><Icon name="link" /><span>بتشوف بس المصروفات اللي محتاجة ربط: من غير موكل أو قضية، أو مسجلة على المكتب وهي مصروف قضية. افتح الحركة واختار مركز التكلفة الصح.</span></div>}
          <div class="row" style={{ justifyContent: 'space-between' }}><span class="mute" style={{ fontSize: 13 }}>{toArDigits(list.length)} حركة · منصرف <Money v={tot[0]} cls="exp" /> · وارد <Money v={tot[1]} cls="inc" /></span><SortToggle value={sdir} onChange={setSdir} /></div>
        </div>
        {!list.length ? <Empty>مفيش حركات مطابقة</Empty> : (
          <div class="tbl-wrap">
            <table class="tbl">
              <thead><tr><th>التاريخ</th><th>التوجيه</th><th>البند</th><th>مركز التكلفة</th><th>البيان</th><th>صاحب العهدة</th><th class="n">منصرف</th><th class="n">وارد</th></tr></thead>
              <tbody>
                {byDir(list, sdir).slice(0, limit).map((r) => (
                  <tr key={r.id} class="click" onClick={() => setEdit(r)}>
                    <td class="num">{fmtDate(r.d)}</td>
                    <td><DirChip dir={idx.dir[r.dir]} /></td>
                    <td><AnaCell ana={idx.ana[r.ana]} /></td>
                    <td>{idx.ent[r.cc]?.name || '—'}</td>
                    <td style={{ maxWidth: 320 }}>{r.st}{r.req && <span class="tag" style={{ marginInlineStart: 6 }}>من طلب</span>}</td>
                    <td><HolderName hol={idx.hol[r.h]} /></td>
                    <td class="n">{+r.o ? <Money v={r.o} cls="exp" /> : ''}</td>
                    <td class="n">{+r.i ? <Money v={r.i} cls="inc" /> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length > limit && <div style={{ padding: 12, textAlign: 'center' }}><button class="btn" onClick={() => setLimit(limit + 500)}>اعرض أكتر ({toArDigits(list.length - limit)} حركة)</button></div>}
          </div>
        )}
      </div>
      {edit && <EntryModal row={edit.id ? edit : null} onClose={() => setEdit(null)} />}
    </>
  );
}

/** Full entry form with the coding rules (التوجيه → مركز التكلفة / التحليلى). */
/** kinds: show only the directions of these kinds (quick actions from the home screen). noTreasury: the holder must be a lawyer. */
export function EntryModal({ row, onClose, preset = {}, onSaved, title, kinds, noTreasury }) {
  const { lists, idx, db, user, can, calc, closed, rows, settings, requests, isOwner } = useAdmin();
  const [pins, togglePin] = usePins('lf.apins.' + user.uid);
  const [ask, setAsk] = useState(false);
  const ro = !can('ledger_edit') || (row && closed.has(+row.d.slice(0, 4)));
  const init = row || { d: today(), ...preset };
  const [dir, setDir] = useState(init.dir || '');
  const D = idx.dir[dir];
  const [cc, setCc] = useState(init.cc || '');
  const [ana, setAna] = useState(init.ana || '');
  const [hh, setH] = useState(init.h ?? '');
  const [d, setD] = useState(init.d);
  const [st, setSt] = useState(init.st || '');
  const [side, setSide] = useState(row ? (+row.i ? 'i' : 'o') : '');
  const [amt, setAmt] = useState(row ? String(+row.o || +row.i) : preset.o ? String(preset.o) : '');
  const sideNow = side || D?.side || KIND_SIDE[D?.kind] || 'o';
  const companions = row ? rows.filter((r) => r.of === row.id) : [];
  const [topOn, setTopOn] = useState(() => (row ? companions.length > 0 : true));
  const preview = travelTopUp({ id: row?.id || 'new', d, dir, ana, cc, h: hh, [sideNow]: parseAmount(amt) || 0 }, lists, settings.travel);
  const ccs = ccOptions(lists, D, cc), anas = anaOptions(lists, D);
  const dd = sideNow === 'o' && !ro ? findDuplicates({ id: row?.id, req: row?.req, d, cc, ana, o: parseAmount(amt) || 0 }, { rows, reqs: requests, officeCc: lists.officeCc }) : { exact: [], soft: [] };
  const mineRows = useMemo(() => (row ? [] : rows.filter((r) => (r.by === user.uid || (!r.by && isOwner)) && +r.o > 0 && !r.of && !r.req)), [rows, row]);
  const combos = useMemo(() => frequentCombos(mineRows, { pins, today: today(), keyOf: (e) => e.dir + '|' + e.ana + '|' + norm(e.st || '') }), [mineRows, pins]);
  const last = useMemo(() => mineRows.reduce((a, r) => (!a || (r.ts || 0) > (a.ts || 0) ? r : a), null), [mineRows]);

  const pickDir = (id) => {
    setDir(id); const nd = idx.dir[id]; setSide('');
    if (!nd) return;
    if (!ccOptions(lists, nd).some((e) => e.id === cc)) setCc(nd.scope === 'office' || nd.kind === 'lawyerCustody' || nd.kind === 'ownerDeposit' ? lists.officeCc : '');
    if (!anaOptions(lists, nd).some((a) => a.id === ana)) { const o = anaOptions(lists, nd); setAna(o.length === 1 ? o[0].id : ''); }
    if (['clientDeposit', 'ownerDeposit', 'cashIn', 'cashOut'].includes(nd.kind)) setH(TREASURY);
    else if (nd.kind === 'lawyerCustody' && hh === TREASURY) setH('');
  };
  const dirOpts = useMemo(() => lists.dirs.filter((x) => (!kinds || kinds.includes(x.kind)) && (!x.off || x.id === dir)), [lists.dirs, kinds, dir]);
  useEffect(() => { if (!row && !init.dir && kinds && dirOpts.length === 1) pickDir(dirOpts[0].id); }, []);
  const useCombo = (c) => { pickDir(c.dir); setAna(c.ana); setSt(c.st); setAmt(String(c.amt)); setSide('o'); if (c.h) setH(c.h); setAsk(false); };
  const useLast = () => { pickDir(last.dir); setCc(last.cc); setAna(last.ana); setSt(last.st || ''); setAmt(String(+last.o)); setSide('o'); setH(last.h); setD(today()); setAsk(false); };
  const save = async (sure = false) => {
    const v = parseAmount(amt);
    if (!D) return toast('اختار التوجيه'); if (noTreasury && (!hh || hh === TREASURY)) return toast('اختار المحامي صاحب العهدة'); if (!cc) return toast('اختار مركز التكلفة'); if (!ana) return toast('اختار البند');
    if (!(v > 0)) return toast('اكتب مبلغ صحيح'); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return toast('اختار التاريخ');
    if (closed.has(+d.slice(0, 4))) return toast('السنة دي مقفولة، مينفعش تسجل فيها');
    if (D.kind === 'lawyerCustody' && (!hh || hh === TREASURY)) return toast('العهدة لازم تتصرف لمحامي، مش للخزنة');
    if ((D.kind === 'clientDeposit' || D.kind === 'ownerDeposit') && hh !== TREASURY) return toast('الإيداع لازم صاحب العهدة فيه يكون خزنة المكتب');
    if ((D.kind === 'case' || D.kind === 'expense') && !hh) return toast('اختار مين اللي صرف (صاحب العهدة)');
    if (!sure && dd.exact.length) return setAsk(true);
    const nr = { id: row?.id || newId(), d, dir, ana, cc, st: st.trim(), h: hh, [sideNow]: v, by: row?.by || user.uid, ts: row?.ts || Date.now(), req: row?.req, seq: row?.seq, of: row?.of };
    const top = topOn ? travelTopUp(nr, lists, settings.travel) : null;
    const add = [nr, ...(top ? [{ ...top, id: companions[0]?.id || newId(), by: user.uid, ts: nr.ts + 1 }] : [])];
    const ok = await run(() => db.applyRows({ del: row ? [row, ...companions] : [], add }), row ? 'اتعدّلت' : top ? `اتسجّلت ومعاها استكمال انتقال ${money(top.o)}` : 'اتسجّلت');
    if (ok) { if (onSaved) await onSaved(nr); onClose(); }
  };
  const del = async () => { if (await run(() => db.applyRows({ del: [row, ...companions] }), companions.length ? 'اتمسحت هي واستكمال الانتقال بتاعها' : 'اتمسحت')) onClose(); };
  const holders = lists.holders.filter((x) => (!x.off || x.id === hh) && !(noTreasury && x.id === TREASURY));

  return (
    <Modal title={title || (row ? (ro ? 'تفاصيل الحركة' : 'تعديل حركة') : 'حركة جديدة')} onClose={onClose} wide>
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }} class="form">
        {!row && !ro && !onSaved && !kinds && <Shortcuts combos={combos} idx={idx} onPick={useCombo} onPin={togglePin} last={last && { label: `${idx.ana[last.ana]?.name || ''} — ${idx.ent[last.cc]?.name || ''} — ${money(+last.o)}`, go: useLast }} />}
        <Field label="التوجيه">
          <div class="seg">{dirOpts.map((x) => <button type="button" key={x.id} aria-pressed={dir === x.id} onClick={() => pickDir(x.id)}><span class="dot" style={{ background: x.color, marginInlineEnd: 6 }} />{x.name}</button>)}</div>
        </Field>
        <div class="f2">
          <Field label="مركز التكلفة (الموكل / الشركة / المكتب)"><Combo value={cc} onChange={setCc} options={ccs} disabled={ro || !D} /></Field>
          <Field label="البند (التحليلى)"><Combo value={ana} onChange={setAna} options={anas} disabled={ro || !D} render={(a) => <><Tile icon={a.icon} color={a.color} size={24} />{a.name}</>} /></Field>
        </div>
        <div class="f2">
          <Field label="صاحب العهدة" hint={hh && calc ? `رصيده الحالي: ${money(calc.b.holders[hh] || 0)}` : ''}><Combo value={hh} onChange={setH} options={holders} disabled={ro || !D} render={(x) => <><span class="dot" style={{ background: x.color }} />{x.name}</>} /></Field>
          <Field label="التاريخ"><DateInput value={d} onInput={(e) => setD(e.target.value)} /></Field>
        </div>
        <div class="f2">
          <Field label="المبلغ"><input class="amt-in" style={{ fontSize: 20 }} value={amt} onInput={(e) => setAmt(e.target.value)} inputmode="decimal" placeholder="0" /></Field>
          <Field label="النوع">
            <div class="seg"><button type="button" aria-pressed={sideNow === 'o'} onClick={() => setSide('o')}>منصرف (تسوية عهدة)</button><button type="button" aria-pressed={sideNow === 'i'} onClick={() => setSide('i')}>وارد (عهدة مسلّمة)</button></div>
          </Field>
        </div>
        <Field label="البيان"><input value={st} onInput={(e) => setSt(e.target.value)} placeholder="مثلًا: محكمة شمال القاهرة حضور جلسة" /></Field>
        {(preview || companions.length > 0) && <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={topOn} onChange={(e) => setTopOn(e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} />
          <span>{preview ? <>استكمال الانتقال للحد الأدنى: سطر {money(preview.o)} على نفس الموكل يتحمله {idx.hol[preview.h]?.name}</> : 'شيل استكمال الانتقال المرتبط بالحركة دي'}</span></label>}
        {dd.exact.length > 0 && !ask && <div class="alert red"><Icon name="copy" /> فيه {dd.exact[0].kind === 'req' ? 'طلب قيد المراجعة' : 'حركة'} بنفس المبلغ لنفس الموكل ونفس البند في اليوم ده ({idx.hol[dd.exact[0].h]?.name || ''}).</div>}
        {!dd.exact.length && dd.soft.length > 0 && <div class="alert">انتبه: فيه {toArDigits(dd.soft.length)} مصروف تاني بنفس البند لنفس الموكل في اليوم ده بمبلغ مختلف.</div>}
        {row?.of && <div class="mute" style={{ fontSize: 13 }}>الحركة دي استكمال انتقال تلقائي لحركة تانية.</div>}
      </fieldset>
      {row?.req && <div class="mute" style={{ marginTop: 8, fontSize: 13 }}>الحركة دي اترحّلت من طلب محامي.</div>}
      <div class="acts">
        {ask && <DupBox dup={dd.exact[0] || {}} who="other" by={idx.hol[dd.exact[0]?.h]?.name} onYes={() => { setAsk(false); save(true); }} onNo={() => setAsk(false)} />}
        {!ro && !ask && <button class="btn pri" onClick={() => save()}>حفظ</button>}
        {!ro && row && <SureButton onClick={del}>مسح الحركة</SureButton>}
        <button class="btn" onClick={onClose}>{ro ? 'إغلاق' : 'إلغاء'}</button>
      </div>
    </Modal>
  );
}
