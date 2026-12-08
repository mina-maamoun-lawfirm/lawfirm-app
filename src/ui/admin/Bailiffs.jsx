// «المحضرين»: the paper of what is handed to the bailiffs' offices — a case's announcement or a warning — until it comes back.
// Chosen when it comes back: «معلن» or «إجابة», then «تم الاستلام» is ticked.
// A case's paper that is still out lights up when its session is near (the lead days are set in the legal lists).
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Icon, Modal, Field, Combo, DateInput, Empty, run, toast, SureButton, useLocal, OrderSelect, orderBy } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { newId } from '../../data/db.js';
import { loose } from '../../core/lists.js';
import { isPhoneLayout } from '../platform.js';
import { legalLists } from '../../core/legal.js';
import { KINDS, STATUSES, paperLevel, sortPapers, paperTag, bailiffOpts } from '../../core/bailiffs.js';
import { PaperForm } from '../PaperForm.jsx';

const num = (n) => toArDigits(n);
const TAG = { late: 'red', red: 'red', amber: 'amber' };
const stop = (e) => e.stopPropagation();
// phone: the table has no room for 8 columns, so each paper becomes a card with its status + «تم الاستلام» in reach
const narrow = isPhoneLayout;
const strip = ({ id, ...doc }) => doc;

/** The page on a computer: one door of «القضايا والمهام». */
export function Bailiffs() { return <><Top title="المحضرين" /><div class="page"><BailiffsBody /></div></>; }

/** The list itself — also a tab of the phone's cases screen. */
export function BailiffsBody() {
  const { bailiffs = {}, bailiffsErr, idx, settings, db } = useAdmin();
  const [q, setQ] = useState(''), [kind, setKind] = useState(''), [show, setShow] = useLocal('bfShow', 'out'); const [ord, setOrd] = useLocal('sort.bailiffs', 'desc');
  const [open, setOpen] = useState(null); // {id} to edit, {kind} for a new one
  const t = today();
  const bfo = useMemo(() => bailiffOpts(settings), [settings]);
  const all = useMemo(() => Object.entries(bailiffs).map(([id, p]) => ({ ...p, id })), [bailiffs]);
  const out = all.filter((p) => !p.got).length;
  const [lim, setLim] = useState(100);
  const rows = useMemo(() => {
    const k = loose(q);
    const fl = all.filter((p) => (!kind || p.kind === kind) && (show === 'all' || (show === 'out' ? !p.got : !!p.got))
      && (!k || loose([idx.ent[p.cc]?.name, p.opp, p.court, p.office, p.no, p.note].join(' ')).includes(k)));
    return orderBy(fl, ord, (p) => String(p.handed || p.session || ''), sortPapers(fl));
  }, [all, q, kind, show, idx, ord]);
  const patch = (p, v) => run(() => db.saveBailiff(p.id, { ...strip(p), ...v }));
  return (
    <>
      <div class="bf">
        {bailiffsErr && <div class="alert red"><Icon name="shield-alert" /><span>مش قادر أقرا ورق المحضرين. غالبًا لازم تنشر ملف <b>firestore.rules</b> الجديد من Firebase (Firestore ← Rules ← Publish).</span></div>}
        <div class="card row">
          <button class="btn pri fixed" onClick={() => setOpen({ kind: 'case' })}><Icon name="plus" />تسجيل جديد</button>
          <input placeholder="دوّر بالموكل أو الخصم أو المحكمة أو القلم أو رقم الإعلان" value={q} onInput={(e) => setQ(e.target.value)} style={{ flex: '2 1 220px' }} />
          <select class="fixed" value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: 'auto' }}>
            <option value="">قضايا وإنذارات</option><option value="case">القضايا بس</option><option value="warn">الإنذارات بس</option>
          </select>
          <div class="seg fixed">
            <button aria-pressed={show === 'out'} onClick={() => setShow('out')}>لسه ما رجعتش{out ? ` (${num(out)})` : ''}</button>
            <button aria-pressed={show === 'back'} onClick={() => setShow('back')}>رجعت</button>
            <button aria-pressed={show === 'all'} onClick={() => setShow('all')}>الكل</button>
          </div>
          <OrderSelect value={ord} onChange={setOrd} />
        </div>
        {rows.length > 0 && narrow() && <div class="card">{rows.slice(0, lim).map((p) => { const lv = paperLevel(p, t, bfo); return (
          <div key={p.id} class={'act bfc' + (lv.level ? ' hl-' + lv.level : '')} onClick={() => setOpen({ id: p.id })} style={{ cursor: 'pointer', alignItems: 'flex-start' }}>
            <span style={{ minWidth: 0 }}>
              <span class={'tag ' + (p.kind === 'warn' ? 'amber' : '')}>{KINDS[p.kind]}</span>{' '}{p.h && idx.hol[p.h] && <><span class="tag green">{idx.hol[p.h].name}</span>{' '}</>}<b>{idx.ent[p.cc]?.name || '—'}</b>{p.opp ? (p.kind === 'warn' ? ` إنذار إلى ${p.opp}` : ` ضد ${p.opp}`) : ''}<br />
              <small class="mute">{p.court}{p.office ? ` · ${p.office}` : ''}{p.no ? ` · إعلان رقم ${p.no}` : ''}{` · سلّمته ${fmtDate(p.handed)}`}</small>
              {(p.kind === 'case' && p.session || lv.level) && <small style={{ display: 'block' }}>{p.kind === 'case' && p.session ? fmtDate(p.session) : ''}{lv.level && <> <span class={'tag ' + TAG[lv.level]}>{paperTag(lv, num)}</span></>}</small>}
            </span>
            <span class="fixed" onClick={stop} style={{ display: 'grid', gap: 8, justifyItems: 'end' }}>
              <select value={p.status || ''} onChange={(e) => patch(p, { status: e.target.value })} style={{ width: 'auto', minHeight: 36 }}>
                <option value="">لسه</option>{Object.entries(STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <label class="row" style={{ gap: 6, flexWrap: 'nowrap', fontSize: 13, whiteSpace: 'nowrap' }}><span>تم الاستلام</span><input type="checkbox" checked={!!p.got} onChange={(e) => patch(p, { got: e.target.checked, gotAt: e.target.checked ? t : '' })} style={{ width: 24, height: 24, minHeight: 0 }} /></label>
            </span>
          </div>); })}</div>}
        {rows.length > 0 && !narrow() && <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>النوع</th><th>المحكمة / القلم</th><th>رقم الإعلان</th><th>الموكل</th><th>الخصم / المنذر إليه</th><th>التسليم</th><th>الجلسة</th><th>الحالة</th><th class="n">تم الاستلام</th></tr></thead>
            <tbody>{rows.slice(0, lim).map((p) => { const lv = paperLevel(p, t, bfo); return (
              <tr key={p.id} class={'click' + (lv.level ? ' hl-' + lv.level : '')} onClick={() => setOpen({ id: p.id })}>
                <td><span class={'tag ' + (p.kind === 'warn' ? 'amber' : '')}>{KINDS[p.kind]}</span>{p.h && idx.hol[p.h] && <small class="mute" style={{ display: 'block' }}>{idx.hol[p.h].name}</small>}</td>
                <td>{p.court}{p.office && <small class="mute" style={{ display: 'block' }}>{p.office}</small>}</td>
                <td>{p.no ? <b>{p.no}</b> : <span class="mute">—</span>}</td>
                <td>{idx.ent[p.cc]?.name || '—'}</td>
                <td>{p.opp || '—'}</td>
                <td>{fmtDate(p.handed)}{lv.why === 'age' && <small class={'tag ' + TAG[lv.level]} style={{ display: 'block', width: 'fit-content' }}>{paperTag(lv, num)}</small>}</td>
                <td>{p.kind === 'case' && p.session ? <span>{fmtDate(p.session)}{lv.why === 'session' && <small class={'tag ' + TAG[lv.level]} style={{ display: 'block', width: 'fit-content' }}>{paperTag(lv, num)}</small>}</span> : <span class="mute">—</span>}</td>
                <td onClick={stop}>
                  <select value={p.status || ''} onChange={(e) => patch(p, { status: e.target.value })} style={{ width: 'auto', minHeight: 34 }}>
                    <option value="">لسه</option>{Object.entries(STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </td>
                <td class="n" onClick={stop}><input type="checkbox" checked={!!p.got} onChange={(e) => patch(p, { got: e.target.checked, gotAt: e.target.checked ? t : '' })} aria-label="تم الاستلام" style={{ width: 22, height: 22, minHeight: 0 }} /></td>
              </tr>); })}
            </tbody>
          </table>
        </div>}
        {rows.length > lim && <button class="btn" style={{ marginTop: 8 }} onClick={() => setLim(lim + 150)}>اعرض أكتر ({toArDigits(rows.length - lim)} لسه)</button>}
        {!rows.length && <Empty>{all.length ? (show === 'out' ? 'مفيش ورق عند المحضرين دلوقتي' : 'مفيش حاجة بالشكل ده') : 'لسه مفيش حاجة متسجلة. دوس «تسجيل جديد» لما تسلّم إعلان أو إنذار لقلم المحضرين.'}</Empty>}
      </div>
      {open && <PaperEditor {...open} onClose={() => setOpen(null)} />}
    </>
  );
}

function PaperEditor(props) {
  const { bailiffs = {}, lists, settings, cases = [], db } = useAdmin();
  return <PaperForm {...props} bailiffs={bailiffs} lists={lists} settings={settings} cases={cases} db={db} />;
}
