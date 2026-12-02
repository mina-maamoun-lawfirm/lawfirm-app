// «المحضرين»: the paper of what is handed to the bailiffs' offices — a case's announcement or a warning — until it comes back.
// Chosen when it comes back: served (اتعلن) or no answer (ولا إجابة), then «تم الاستلام» is ticked.
// A case's paper that is still out lights up when its session is near (the lead days are set in the legal lists).
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Icon, Modal, Field, Combo, DateInput, Empty, run, toast, SureButton, useLocal } from '../kit.jsx';
import { fmtDate, today, toArDigits } from '../format.js';
import { newId } from '../../data/db.js';
import { loose } from '../../core/lists.js';
import { isPhoneLayout } from '../platform.js';
import { legalLists } from '../../core/legal.js';
import { KINDS, STATUSES, emptyPaper, officesOf, paperLevel, sortPapers, paperTag, bailiffOpts } from '../../core/bailiffs.js';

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
  const [q, setQ] = useState(''), [kind, setKind] = useState(''), [show, setShow] = useLocal('bfShow', 'out');
  const [open, setOpen] = useState(null); // {id} to edit, {kind} for a new one
  const t = today();
  const bfo = useMemo(() => bailiffOpts(settings), [settings]);
  const all = useMemo(() => Object.entries(bailiffs).map(([id, p]) => ({ ...p, id })), [bailiffs]);
  const out = all.filter((p) => !p.got).length;
  const rows = useMemo(() => {
    const k = loose(q);
    return sortPapers(all.filter((p) => (!kind || p.kind === kind) && (show === 'all' || (show === 'out' ? !p.got : !!p.got))
      && (!k || loose([idx.ent[p.cc]?.name, p.opp, p.court, p.office, p.no, p.note].join(' ')).includes(k))));
  }, [all, q, kind, show, idx]);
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
        </div>
        {rows.length > 0 && narrow() && <div class="card">{rows.map((p) => { const lv = paperLevel(p, t, bfo); return (
          <div key={p.id} class={'act bfc' + (lv.level ? ' hl-' + lv.level : '')} onClick={() => setOpen({ id: p.id })} style={{ cursor: 'pointer', alignItems: 'flex-start' }}>
            <span style={{ minWidth: 0 }}>
              <span class={'tag ' + (p.kind === 'warn' ? 'amber' : '')}>{KINDS[p.kind]}</span>{' '}<b>{idx.ent[p.cc]?.name || '—'}</b>{p.opp ? (p.kind === 'warn' ? ` إنذار إلى ${p.opp}` : ` ضد ${p.opp}`) : ''}<br />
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
            <tbody>{rows.map((p) => { const lv = paperLevel(p, t, bfo); return (
              <tr key={p.id} class={'click' + (lv.level ? ' hl-' + lv.level : '')} onClick={() => setOpen({ id: p.id })}>
                <td><span class={'tag ' + (p.kind === 'warn' ? 'amber' : '')}>{KINDS[p.kind]}</span></td>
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
        {!rows.length && <Empty>{all.length ? (show === 'out' ? 'مفيش ورق عند المحضرين دلوقتي' : 'مفيش حاجة بالشكل ده') : 'لسه مفيش حاجة متسجلة. دوس «تسجيل جديد» لما تسلّم إعلان أو إنذار لقلم المحضرين.'}</Empty>}
      </div>
      {open && <PaperEditor {...open} onClose={() => setOpen(null)} />}
    </>
  );
}

function PaperEditor({ id, kind, onClose }) {
  const { bailiffs = {}, lists, settings, cases = [], db } = useAdmin();
  const L = useMemo(() => legalLists(settings, cases), [settings, cases]);
  const [f, setF] = useState(() => (id ? { ...emptyPaper(bailiffs[id]?.kind, ''), ...JSON.parse(JSON.stringify(bailiffs[id] || {})) } : emptyPaper(kind, today())));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const clients = useMemo(() => lists.entities.filter((e) => e.type !== 'office' && !e.off).sort((a, b) => a.name.localeCompare(b.name, 'ar')), [lists]);
  const courts = useMemo(() => { const n = L.courts.map((c) => c.name); return f.court && !n.some((x) => loose(x) === loose(f.court)) ? [f.court, ...n] : n; }, [L, f.court]);
  const offices = officesOf(L.courts, f.court);
  const warn = f.kind === 'warn';
  const save = async () => {
    if (!f.court) return toast('اختار المحكمة');
    if (offices.length && !f.office) return toast('اختار قلم المحضرين');
    if (!f.cc) return toast('اختار الموكل');
    if (!f.handed) return toast('اكتب تاريخ التسليم');
    const out = { ...f, no: (f.no || '').trim(), opp: f.opp.trim(), note: (f.note || '').trim(), gotAt: f.got ? f.gotAt || today() : '' };
    if (warn) out.session = '';
    const ok = await run(() => db.saveBailiff(id || newId(), out), 'اتسجّل');
    if (ok) onClose();
  };
  const del = async () => { if (await run(() => db.deleteBailiff(id), 'اتمسح')) onClose(); };
  return (
    <Modal title={id ? 'تعديل' : 'تسجيل جديد'} onClose={onClose}>
      <div class="form">
        <div class="seg" style={{ alignSelf: 'start' }}>
          {Object.entries(KINDS).map(([k, l]) => <button key={k} aria-pressed={f.kind === k} onClick={() => set('kind')(k)}>{l}</button>)}
        </div>
        <div class="f2">
          <Field label="المحكمة">
            <select value={f.court} onChange={(e) => setF((x) => ({ ...x, court: e.target.value, office: officesOf(L.courts, e.target.value).includes(x.office) ? x.office : '' }))}>
              <option value="">اختار…</option>{courts.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="قلم المحضرين" hint={f.court && !offices.length ? 'ضيف أقلام المحضرين للمحكمة دي من الإعدادات ← القوايم القانونية، أو اكتبه هنا.' : ''}>
            {offices.length || !f.court
              ? <select value={f.office} onChange={(e) => set('office')(e.target.value)} disabled={!f.court}>
                <option value="">{f.court ? 'اختار…' : 'اختار المحكمة الأول'}</option>
                {(f.office && !offices.includes(f.office) ? [f.office, ...offices] : offices).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
              : <input value={f.office} onInput={(e) => set('office')(e.target.value)} />}
          </Field>
        </div>
        <Field label="رقم الإعلان" hint="الرقم اللي قلم المحضرين بيدهولك على الورقة"><input value={f.no || ''} onInput={(e) => set('no')(e.target.value)} /></Field>
        <Field label="الموكل"><Combo value={f.cc} onChange={set('cc')} options={clients} placeholder="دوّر بالاسم…" /></Field>
        <Field label={warn ? 'المنذر إليه' : 'اسم الخصم'}><input value={f.opp} onInput={(e) => set('opp')(e.target.value)} /></Field>
        <div class="f2">
          <Field label="تاريخ التسليم"><DateInput value={f.handed} onInput={(e) => set('handed')(e.target.value)} /></Field>
          {!warn && <Field label="تاريخ الجلسة" hint={f.session ? '' : 'من غيره مفيش تنبيه قبل الجلسة'}><DateInput value={f.session} onInput={(e) => set('session')(e.target.value)} /></Field>}
        </div>
        <div class="f2">
          <Field label="الحالة (لما تستلم)">
            <select value={f.status} onChange={(e) => set('status')(e.target.value)}>
              <option value="">لسه</option>{Object.entries(STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="تم الاستلام">
            <label class="row" style={{ gap: 8, flexWrap: 'nowrap' }}><input type="checkbox" checked={!!f.got} onChange={(e) => setF((x) => ({ ...x, got: e.target.checked, gotAt: e.target.checked ? x.gotAt || today() : '' }))} style={{ width: 22, height: 22, minHeight: 0 }} />
              <span>{f.got ? 'اتستلمت' : 'لسه عند المحضر'}</span></label>
          </Field>
        </div>
        {f.got && <Field label="تاريخ الاستلام"><DateInput value={f.gotAt} onInput={(e) => set('gotAt')(e.target.value)} /></Field>}
        <Field label="ملحوظة (اختياري)"><input value={f.note || ''} onInput={(e) => set('note')(e.target.value)} /></Field>
      </div>
      <div class="acts">
        <button class="btn pri" onClick={save}>حفظ</button>
        <button class="btn" onClick={onClose}>إلغاء</button>
        {id && <SureButton cls="btn bad" onClick={del}>امسح</SureButton>}
      </div>
    </Modal>
  );
}
