// «الشركات»: the list of companies and the file of each one — the legal representative (picked from the client list), the people with their
// roles and terms, registry / tax / insurance data and the due dates the office is reminded of.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { DupesButton } from './MergeClients.jsx';
import { Icon, Modal, Field, Combo, DateInput, Empty, run, toast, SureButton } from '../kit.jsx';
import { fmtDate, today, toArDigits, MONTHS } from '../format.js';
import { newId } from '../../data/db.js';
import { loose } from '../../core/lists.js';
import { isCompany, poaTitle } from '../../core/archive.js';
import { caseTitle } from '../../core/cases.js';
import {
  FORMS, ROLES, ROLES_BY_FORM, REP_ROLES, SIGN_CHOICES, REPEATS, DUE_PRESETS, COMPANY_LEAD, REP_CHANGE_STEPS,
  emptyCompany, legalReps, repLine, companyDues, companyIssues, poasOf, markDone,
  regNext,
  regRenewals,
} from '../../core/companies.js';
import { ClientModal } from './Clients.jsx';

const num = (n) => toArDigits(n);
const TAG = { late: 'red', red: 'red', amber: 'amber', calm: '' };
/** «بعد ٣٠ يوم» / «متأخر ٥ يوم» / «النهارده». */
/** «بعد ١٢ يوم» when near; a far date (beyond 90 days) is written as the date itself, «يوم ٩/٥/٢٠٣١». */
export const dueText = (d) => (d.days < 0 ? `متأخر ${num(-d.days)} يوم` : d.days === 0 ? 'النهارده' : d.days > 90 ? `يوم ${fmtDate(d.date)}` : `بعد ${num(d.days)} يوم`);
const clone = (o) => JSON.parse(JSON.stringify(o));
const isAct = (p, d) => ((!p.from || p.from <= d) && (!p.to || p.to >= d) ? 1 : 0);
const useNameOf = () => { const { idx } = useAdmin(); return (id) => idx.ent[id]?.name || '؟'; };

// ================================================================ the list
export function Companies() {
  const { lists, companies = {}, companiesErr, cases = [], poas = [], can, idx, db } = useAdmin();
  const [q, setQ] = useState(''), [form, setForm] = useState(''), [only, setOnly] = useState(false);
  const [open, setOpen] = useState(() => { try { const v = sessionStorage.getItem('lf.openCompany'); sessionStorage.removeItem('lf.openCompany'); return v || null; } catch { return null; } });
  const [add, setAdd] = useState(false);
  const t = today();
  const nameOf = (id) => idx.ent[id]?.name || '؟';
  const rows = useMemo(() => {
    const k = loose(q);
    return lists.entities.filter((e) => e.type !== 'office' && !e.off && !e.noFile && !e.partner && isCompany(e) && (!k || loose(e.name).includes(k)))
      .map((e) => {
        const co = companies[e.id] || null, dues = companyDues(co, t), issues = companyIssues(e, co, { poas, cases, today: t, nameOf });
        return { e, co, dues, issues, live: cases.filter((c) => c.cc === e.id && !c.pending && !c.closed).length, rep: legalReps(co, t)[0], warn: dues.some((d) => d.level !== 'calm') || issues.length > 0 };
      })
      .filter((r) => (!form || (r.co?.form || 'other') === form) && (!only || r.warn))
      .sort((a, b) => a.e.name.localeCompare(b.e.name, 'ar'));
  }, [lists, companies, cases, poas, q, form, only]);
  const forms = [...new Set(Object.values(companies).map((c) => c.form).filter(Boolean))];
  // companies he took off this screen («مش محتاجة ملف شركة»): clients only, listed folded at the bottom to bring one back
  const hidden = lists.entities.filter((e) => e.noFile && !e.partner && !e.off && isCompany(e)).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const unhide = (e) => run(() => db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === e.id ? (({ noFile, ...r }) => r)(x) : x)) })), 'رجعت لشاشة الشركات');
  return (
    <>
      <Top title="الشركات">
        {(can('clients') || can('settings')) && <button class="btn pri" onClick={() => setAdd(true)}><Icon name="building-2" />شركة جديدة</button>}
        <DupesButton kind="company" />
      </Top>
      <div class="page">
        {companiesErr && <div class="alert red"><Icon name="shield-alert" /><span>مش قادر أقرا ملفات الشركات. غالبًا لازم تنشر ملف <b>firestore.rules</b> الجديد من Firebase (Firestore ← Rules ← Publish).</span></div>}
        <div class="card row">
          <input placeholder="دوّر باسم الشركة" value={q} onInput={(e) => setQ(e.target.value)} style={{ flex: '2 1 220px' }} />
          <select class="fixed" value={form} onChange={(e) => setForm(e.target.value)} style={{ width: 'auto' }}>
            <option value="">كل الأنواع</option>
            {forms.map((f) => <option key={f} value={f}>{FORMS[f]}</option>)}
          </select>
          <div class="seg fixed"><button aria-pressed={!only} onClick={() => setOnly(false)}>الكل</button><button aria-pressed={only} onClick={() => setOnly(true)}>محتاجة متابعة</button></div>
        </div>
        {rows.length > 0 && <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>الشركة</th><th>الممثل القانوني</th><th>أقرب موعد</th><th class="n">قضايا شغالة</th></tr></thead>
            <tbody>{rows.map(({ e, co, dues, issues, live, rep }) => { const d = dues[0]; const red = issues.some((i) => i.level === 'red'); return (
              <tr key={e.id} class="click" onClick={() => setOpen(e.id)}>
                <td><span class="cell-main">{co?.form && <span class="tag">{FORMS[co.form]}</span>}{e.name}{issues.length > 0 && <span title={toArDigits(issues[0].text)} style={{ color: red ? 'var(--exp)' : '#d97706', marginInlineStart: 6 }}><Icon name="triangle-alert" size={15} /></span>}</span></td>
                <td>{rep ? <span>{nameOf(rep.cc)}<small class="mute" style={{ display: 'block' }}>{ROLES[rep.role] || ''}</small></span> : <span class="mute">{co ? 'مش متسجّل' : '—'}</span>}</td>
                <td>{d ? <span class={'tag ' + TAG[d.level]} title={fmtDate(d.date)}>{toArDigits(`${d.label} · ${dueText(d)}`)}</span> : <span class="mute">—</span>}</td>
                <td class="n">{live ? num(live) : <span class="mute">—</span>}</td>
              </tr>); })}
            </tbody>
          </table>
        </div>}
        {!rows.length && <Empty>{only ? 'مفيش شركة محتاجة متابعة دلوقتي' : 'مفيش شركات بالشكل ده. الشركة بتتضاف من «شركة جديدة»، أو من «موكل جديد» بنوع شركة.'}</Empty>}
        {hidden.length > 0 && <details class="card" style={{ marginTop: 10 }}><summary><b><Icon name="eye-off" /> شركات متشالة من الشاشة ({toArDigits(hidden.length)})</b> <small class="mute">— موكلين بس، مالهمش ملف شركة</small></summary>
          {hidden.map((e) => <div key={e.id} class="act"><span>{e.name}</span><span class="row fixed" style={{ gap: 6 }}><button class="btn sm" onClick={() => setOpen(e.id)}>افتح</button>{(can('clients') || can('settings')) && <button class="btn sm" onClick={() => unhide(e)}>رجّعها</button>}</span></div>)}
        </details>}
      </div>
      {open && <CompanyFile id={open} onClose={() => setOpen(null)} />}
      {add && <NewCompany onClose={() => setAdd(false)} onDone={(id) => { setAdd(false); setOpen(id); }} />}
    </>
  );
}

function NewCompany({ onClose, onDone }) {
  const { lists, db } = useAdmin();
  const [name, setName] = useState(''), [form, setForm] = useState('sa');
  const save = async () => {
    const n = name.replace(/\s+/g, ' ').trim(); if (!n) return toast('اكتب اسم الشركة');
    const dup = lists.entities.find((e) => loose(e.name) === loose(n));
    if (dup) return toast('الاسم ده موجود في قايمة الموكلين');
    const id = newId();
    const ok = await run(async () => { await db.updateLists((cur) => ({ ...cur, entities: [...(cur.entities || []), { id, name: n, type: 'company' }] })); await db.saveCompany(id, emptyCompany(form)); }, 'اتضافت');
    if (ok) onDone(id);
  };
  return (
    <Modal title="شركة جديدة" onClose={onClose}>
      <div class="form">
        <Field label="اسم الشركة"><input value={name} onInput={(e) => setName(e.target.value)} autofocus /></Field>
        <Field label="نوع الشركة"><select value={form} onChange={(e) => setForm(e.target.value)}>{Object.entries(FORMS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>ضيف</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

// ================================================================ the file of one company
export function CompanyFile({ id, onClose }) {
  const { idx, lists, companies = {}, db, can, cases = [], poas = [], openCase, login, user, rows = [], fees = [], requests = [], archive = [] } = useAdmin();
  const nameOf = useNameOf();
  const ent = idx.ent[id];
  const edit = can('clients') || can('settings');
  const t = today();
  const saved = companies[id] || null;
  const [co, setCo] = useState(() => clone(saved || emptyCompany('other')));
  const [base, setBase] = useState(() => JSON.stringify(saved || emptyCompany('other')));
  const [pe, setPe] = useState(null), [due, setDue] = useState(null), [client, setClient] = useState(null), [tasks, setTasks] = useState(false);
  const [board, setBoard] = useState({ from: '', to: '' }), [warned, setWarned] = useState(false);
  const dirty = JSON.stringify(co) !== base;
  const up = (k, v) => setCo((c) => ({ ...c, [k]: v }));
  const upIn = (k, f, v) => setCo((c) => ({ ...c, [k]: { ...(c[k] || {}), [f]: v } }));
  const inp = (k, f, props = {}) => <input value={co[k]?.[f] || ''} onInput={(e) => upIn(k, f, e.target.value)} disabled={!edit} {...props} />;
  const date = (k, f) => <DateInput value={co[k]?.[f] || ''} onInput={(e) => upIn(k, f, e.target.value)} disabled={!edit} />;
  const form = co.form || 'other';
  const dues = companyDues(co, t);
  const issues = companyIssues(ent, co, { poas, cases, today: t, nameOf });
  const reps = legalReps(co, t);
  const line = repLine(ent?.name || '', co, t, nameOf);
  const myCases = cases.filter((c) => c.cc === id && !c.pending).sort((a, b) => (+b.ts || 0) - (+a.ts || 0));
  const myPoas = poasOf(ent, poas);
  const people = [...(co.people || [])].sort((a, b) => (isAct(b, t) - isAct(a, t)) || (b.rep ? 1 : 0) - (a.rep ? 1 : 0));
  const anyTerm = people.some((p) => p.from || p.to); // terms are kept only for a board (مدة المجلس); otherwise the column is hidden
  const save = async () => { const ok = await run(() => db.saveCompany(id, co), 'اتحفظ ملف الشركة'); if (ok) setBase(JSON.stringify(co)); };
  const copyLine = async () => { try { await navigator.clipboard.writeText(line); toast('اتنسخت صيغة الصفة'); } catch { toast('مقدرتش أنسخ. حدد الجملة وانسخها بإيدك'); } };
  const savePerson = (p) => setCo((c) => ({ ...c, people: (c.people || []).some((x) => x.id === p.id) ? c.people.map((x) => (x.id === p.id ? p : x)) : [...(c.people || []), p] }));
  const delPerson = (pid) => setCo((c) => ({ ...c, people: c.people.filter((x) => x.id !== pid) }));
  const applyBoard = () => {
    if (!board.from && !board.to) return toast('اكتب بداية المجلس أو نهايته');
    setCo((c) => ({ ...c, people: (c.people || []).map((p) => (['chair', 'vice', 'md', 'member'].includes(p.role) ? { ...p, ...(board.from ? { from: board.from } : {}), ...(board.to ? { to: board.to } : {}) } : p)) }));
    toast('اتطبقت على أعضاء المجلس. دوس حفظ');
  };
  const saveDue = (it) => setCo((c) => ({ ...c, custom: (c.custom || []).some((x) => x.id === it.id) ? c.custom.map((x) => (x.id === it.id ? it : x)) : [...(c.custom || []), it] }));
  const lawyers = (login?.lawyers || []).map((x) => ({ h: x.h, name: idx.hol[x.h]?.name || x.name })).filter((x) => x.h);
  if (!ent) return null;
  const close = () => { if (dirty && !warned) { setWarned(true); return toast('فيه تعديلات ما اتحفظتش. دوس تاني علشان تقفل من غير حفظ'); } onClose(); };
  return (
    <Modal title={ent.name} onClose={close} wide>
      <div class="row" style={{ gap: 8, marginBottom: 10, justifyContent: 'space-between' }}>
        <label class="row fixed" style={{ gap: 8 }}><span class="mute">نوع الشركة</span>
          <select value={form} onChange={(e) => up('form', e.target.value)} disabled={!edit} style={{ width: 'auto' }}>{Object.entries(FORMS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <span class="row" style={{ gap: 6 }}>
          <button class="btn sm" onClick={() => setClient(id)}><Icon name="briefcase" size={15} />ملف الموكل</button>
          {edit && <button class="btn sm" title={ent.noFile ? 'ترجع تظهر في شاشة الشركات وتنبيهاتها' : 'تتشال من شاشة الشركات وتنبيهاتها، وتفضل موكل عادي'} onClick={() => run(() => db.updateLists((cur) => ({ ...cur, entities: cur.entities.map((x) => (x.id === id ? (({ noFile, ...r }) => (ent.noFile ? r : { ...r, noFile: true }))(x) : x)) })), ent.noFile ? 'رجعت لشاشة الشركات' : 'اتشالت من شاشة الشركات — هتفضل موكل').then(() => !ent.noFile && onClose())}><Icon name={ent.noFile ? 'eye' : 'eye-off'} size={15} />{ent.noFile ? 'رجّعها لشاشة الشركات' : 'مش محتاجة ملف شركة'}</button>}
          {edit && <button class="btn pri sm" onClick={save}><Icon name="save" size={15} />{dirty ? 'احفظ التعديلات' : 'محفوظ'}</button>}
        </span>
      </div>

      {ent.noFile && <div class="alert amber" style={{ marginBottom: 10 }}><Icon name="eye-off" /><span>الشركة دي متشالة من شاشة الشركات وتنبيهاتها (موكل بس). لو عايزها ترجع دوس «رجّعها لشاشة الشركات».</span></div>}
      {issues.length > 0 && <div class="list" style={{ marginBottom: 10 }}>{issues.map((i, n) => <div key={n} class={'alert ' + i.level}><Icon name="triangle-alert" /><span>{toArDigits(i.text)}</span></div>)}</div>}

      <section class="card" style={{ marginBottom: 10 }}>
        <h3 class="sh"><Icon name="user-check" />الممثل القانوني</h3>
        {reps.length ? <div class="list">{reps.map((p) => (
          <div key={p.id} class="row" style={{ justifyContent: 'space-between', gap: 8 }}>
            <span><b>{nameOf(p.cc)}</b><br /><small class="mute">{ROLES[p.role] || ''}{p.sign && <>{' · التوقيع '}{p.sign}</>}{p.to && <>{' · لحد '}{fmtDate(p.to)}</>}</small></span>
            <button class="btn sm fixed" onClick={() => setClient(p.cc)}>افتح ملفه</button>
          </div>))}</div> : <div class="mute">مفيش ممثل قانوني ساري.</div>}
        {edit && <div style={{ marginTop: 10 }}><button class={'btn ' + (reps.length ? 'sm' : 'pri')} onClick={() => { const r = (ROLES_BY_FORM[form] || []).find((x) => REP_ROLES.has(x)) || 'manager'; setPe({ id: newId(), cc: '', role: r, rep: true }); }}><Icon name="user-plus" size={17} />{reps.length ? 'ضيف ممثل قانوني تاني' : 'ضيف الممثل القانوني'}</button></div>}
        {line && <div class="row" style={{ gap: 8, marginTop: 8, alignItems: 'stretch' }}>
          <div data-noi18n style={{ flex: 1, padding: '8px 10px', borderRadius: 10, background: 'var(--soft)', userSelect: 'all' }}>{line}</div>
          <button class="btn sm fixed" onClick={copyLine}><Icon name="copy" size={15} />انسخ صيغة الصفة</button>
        </div>}
        {edit && (reps.length > 0 || (co.people || []).some((p) => p.rep)) && lawyers.length > 0 && <div style={{ marginTop: 8 }}><button class="btn sm" onClick={() => setTasks(true)}><Icon name="list-checks" size={15} />الممثل اتغيّر؟ اعمل مهام التحديث</button></div>}
      </section>

      <section class="card" style={{ marginBottom: 10 }}>
        <div class="row" style={{ justifyContent: 'space-between' }}>
          <h3 class="sh"><Icon name="users-round" />الأشخاص والصفات</h3>
          {edit && <button class="btn sm" onClick={() => { const r = (ROLES_BY_FORM[form] || [])[0] || 'manager'; setPe({ id: newId(), cc: '', role: r, rep: REP_ROLES.has(r) }); }}><Icon name="plus" size={15} />ضيف شخص</button>}
        </div>
        {form === 'sa' && edit && <div class="row" style={{ gap: 8, margin: '6px 0', alignItems: 'end' }}>
          <Field label="بداية المجلس"><DateInput value={board.from} onInput={(e) => setBoard({ ...board, from: e.target.value })} /></Field>
          <Field label="نهاية المجلس (مدته غالبًا 3 سنين حسب النظام الأساسي)"><DateInput value={board.to} onInput={(e) => setBoard({ ...board, to: e.target.value })} /></Field>
          <button class="btn sm fixed" onClick={applyBoard}>طبّقها على أعضاء المجلس</button>
        </div>}
        {people.length ? <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>الشخص</th><th>الصفة</th>{anyTerm && <th>المدة</th>}<th /></tr></thead>
          <tbody>{people.map((p) => { const on = isAct(p, t); return (
            <tr key={p.id} style={{ opacity: on ? 1 : 0.55 }}>
              <td><b>{nameOf(p.cc)}</b>{p.rep && <span class="tag green" style={{ marginInlineStart: 6 }}>ممثل قانوني</span>}</td>
              <td>{ROLES[p.role] || p.role}{p.sign && <small class="mute" style={{ display: 'block' }}>{'التوقيع '}{p.sign}</small>}</td>
              {anyTerm && <td>{p.from || p.to ? <small>{p.from && <>{'من '}{fmtDate(p.from)}</>}{p.from && p.to && ' '}{p.to && <>{'إلى '}{fmtDate(p.to)}</>}{!on && <span class="tag" style={{ marginInlineStart: 6 }}>انتهت</span>}</small> : <span class="mute">—</span>}</td>}
              <td class="fixed">{edit && <button class="btn sm" onClick={() => setPe(p)}>تعديل</button>}</td>
            </tr>); })}</tbody>
        </table></div> : <div class="mute">لسه مفيش أشخاص. الأشخاص بيتاخدوا من قايمة الموكلين.</div>}
      </section>

      <section class="card form" style={{ marginBottom: 10 }}>
        <h3 class="sh"><Icon name="file-badge" />السجل التجاري</h3>
        <div class="f2"><Field label="رقم السجل">{inp('reg', 'no', { inputmode: 'numeric' })}</Field><Field label="مكتب السجل">{inp('reg', 'office')}</Field></div>
        <div class="f2" style={{ alignItems: 'end' }}>
          <Field label="تاريخ القيد (الإيداع) في السجل التجاري" hint="التجديدات بتتحسب منه لوحدها: كل مدة ٥ سنين إلا يوم">{date('reg', 'date')}</Field>
          {regNext(co) ? <div class={'alert ' + (regNext(co) < today() ? 'red' : 'amber')} style={{ margin: 0 }}><Icon name="calendar-clock" /><span>التجديد الجاي: <b>{fmtDate(regNext(co))}</b>{!co.reg?.date ? ' (محسوب من آخر تجديد قديم — اكتب تاريخ القيد)' : ''}</span></div> : <div class="mute" style={{ fontSize: 13 }}>اكتب تاريخ القيد، والبرنامج يحسب التجديدات وينبّهك قبل كل واحد.</div>}
        </div>
        <Field label="ابدأ التنبيه قبل ميعاد التجديد بـ" hint="بيظهر في «مواعيد الشركات» وفي المطلوب مني، وبيحمر لما يقرب (آخر شهر أو أقل)"><select value={co.reg?.lead || COMPANY_LEAD} onChange={(e) => upIn('reg', 'lead', +e.target.value)} disabled={!edit} style={{ maxWidth: 220 }}>{[[30, 'شهر'], [60, 'شهرين'], [90, '٣ شهور'], [120, '٤ شهور'], [180, '٦ شهور']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        {co.reg?.date && (() => { const nx = regNext(co); const past = regRenewals(co.reg.date, today()).filter((d) => d < nx); return <div class="mute" style={{ fontSize: 13 }}>التجديدات: {[...past.map((d) => fmtDate(d)), nx ? `${fmtDate(nx)} (الجاي)` : ''].filter(Boolean).join(' ← ') || '—'}</div>; })()}
      </section>

      {form === 'sa' && <section class="card form" style={{ marginBottom: 10 }}>
        <h3 class="sh"><Icon name="calendar-clock" />الجمعية العامة</h3>
        <div class="f2">
          <Field label="نهاية السنة المالية" hint="منها بيتحسب ميعاد الجمعية العامة"><select value={co.fyEnd || ''} onChange={(e) => up('fyEnd', +e.target.value || '')} disabled={!edit}><option value="">مش محددة</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{'آخر '}{m}</option>)}</select></Field>
          <Field label="آخر جمعية عامة اتعقدت" hint="لازم تتعقد خلال ٦ شهور من نهاية السنة المالية">{date('ga', 'last')}</Field>
        </div>
      </section>}

      <section class="card" style={{ marginBottom: 10 }}>
        <div class="row" style={{ justifyContent: 'space-between' }}>
          <h3 class="sh"><Icon name="bell" />المواعيد</h3>
          {edit && <button class="btn sm" onClick={() => setDue({ id: newId(), title: '', date: '', repeat: 'none', lead: COMPANY_LEAD })}><Icon name="plus" size={15} />موعد جديد</button>}
        </div>
        {dues.length ? <div class="list">{dues.map((d) => (
          <div key={d.key} class="row" style={{ gap: 8, justifyContent: 'space-between' }}>
            <span class="row" style={{ gap: 8 }}><span class={'tag fixed ' + TAG[d.level]} style={{ minWidth: 86, textAlign: 'center' }}>{dueText(d)}</span><span>{toArDigits(d.label)}{d.repeat && d.repeat !== 'none' && <small class="mute">{' · '}{REPEATS[d.repeat]}</small>}</span></span>
            <span class="row fixed" style={{ gap: 6 }}><small class="mute">{fmtDate(d.date)}</small>
              {edit && d.src === 'reg' && <button class="btn sm" title="يتعلّم إن التجديد ده اتعمل، والجاي بعد ٥ سنين إلا يوم" onClick={() => setCo((c) => ({ ...c, reg: c.reg?.date ? { ...c.reg, done: regNext(c, t) } : { ...(c.reg || {}), last: t, renew: '' } }))}><Icon name="check" size={15} />اتجدد</button>}
              {edit && d.src === 'custom' && <><button class="btn sm" onClick={() => setCo((c) => ({ ...c, custom: c.custom.map((x) => (x.id === d.itemId ? markDone(x, t) : x)) }))}><Icon name="check" size={15} />تم</button><button class="btn sm" onClick={() => setDue(co.custom.find((x) => x.id === d.itemId))}>تعديل</button></>}
            </span>
          </div>))}</div> : <div class="mute">مفيش مواعيد. تاريخ تجديد السجل ومدة المجلس والجمعية العامة بتظهر هنا لما تتسجل، وتقدر تضيف أي موعد تاني (رخصة، إقرار، عقد…).</div>}
        {edit && <div class="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}><small class="mute fixed">اقتراحات سريعة:</small>{DUE_PRESETS.map((p) => <button key={p.title} class="btn sm fixed" onClick={() => setDue({ id: newId(), title: p.title, date: '', repeat: p.repeat, lead: p.lead })}>{p.title}</button>)}</div>}
        {(co.custom || []).some((x) => x.done) && <details style={{ marginTop: 8 }}><summary class="mute">{`مواعيد خلصت (${num(co.custom.filter((x) => x.done).length)})`}</summary><div class="list">{co.custom.filter((x) => x.done).map((x) => <div key={x.id} class="row" style={{ justifyContent: 'space-between' }}><span>{x.title}</span><small class="mute">{x.doneAt ? fmtDate(x.doneAt) : ''}</small>{edit && <button class="btn sm" onClick={() => setCo((c) => ({ ...c, custom: c.custom.map((y) => (y.id === x.id ? { ...y, done: false } : y)) }))}>رجّعه</button>}</div>)}</div></details>}
      </section>

      <section class="card" style={{ marginBottom: 10 }}>
        <h3 class="sh"><Icon name="scale" />القضايا والتوكيلات</h3>
        <div class="f2" style={{ alignItems: 'start' }}>
          <div>
            <b>{`القضايا (${num(myCases.length)})`}</b>
            {myCases.length ? <div class="list">{myCases.slice(0, 8).map((c) => <button key={c.id} class="act" style={{ width: '100%', background: 'none', border: 0, textAlign: 'start', font: 'inherit', cursor: 'pointer' }} onClick={() => { onClose(); openCase(c); }}><span>{caseTitle(c)}{c.closed && <small class="mute"> · مقفولة</small>}</span></button>)}{myCases.length > 8 && <small class="mute">{`و${num(myCases.length - 8)} كمان`}</small>}</div> : <div class="mute">مفيش</div>}
          </div>
          <div>
            <b>{`التوكيلات (${num(myPoas.length)})`}</b>
            {myPoas.length ? <div class="list">{myPoas.map((p) => <div key={p.id} class="row" style={{ justifyContent: 'space-between' }}><span>{`${poaTitle(p)}${p.capacity ? ' · ' + p.capacity : ''}`}<small class="mute" style={{ display: 'block' }}>{(p.names || []).join('، ')}</small></span><span class={'tag fixed ' + (p.status === 'ساري' ? 'green' : 'red')}>{p.status}</span></div>)}</div> : <div class="mute">مفيش</div>}
          </div>
        </div>
      </section>

      <Field label="ملاحظات"><textarea value={co.notes || ''} onInput={(e) => up('notes', e.target.value)} disabled={!edit} /></Field>
      {pe && <PersonEditor p0={pe} form={form} onSave={(p) => { savePerson(p); setPe(null); }} onDelete={(pid) => { delPerson(pid); setPe(null); }} onClose={() => setPe(null)} canDelete={(co.people || []).some((x) => x.id === pe.id)} />}
      {due && <DueEditor it0={due} onSave={(it) => { saveDue(it); setDue(null); }} onDelete={(did) => { setCo((c) => ({ ...c, custom: c.custom.filter((x) => x.id !== did) })); setDue(null); }} onClose={() => setDue(null)} isOld={(co.custom || []).some((x) => x.id === due.id)} />}
      {client && <ClientModal id={client} onClose={() => setClient(null)} />}
      {tasks && <RepTasks name={ent.name} lawyers={lawyers} db={db} by={user.uid} onClose={() => setTasks(false)} />}
      {edit && <DeleteCompany id={id} name={ent.name} links={{ rows: rows.filter((r) => r.cc === id).length, cases: cases.filter((c) => c.cc === id).length, fees: fees.filter((f) => f.cc === id).length, poas: myPoas.length, reqs: requests.filter((r) => r.cc === id).length, files: archive.filter((f) => f.cc === id || (f.ccs || []).includes(id)).length }} onDone={onClose} />}
    </Modal>
  );
}

// ---------------------------------------------------------------- one person in the company
function PersonEditor({ p0, form, onSave, onDelete, onClose, canDelete }) {
  const { lists, db } = useAdmin();
  const [p, setP] = useState(() => ({ ...p0, touched: !!p0.cc })); // an existing person keeps his «ممثل قانوني» box when the role changes
  const [mk, setMk] = useState(false), [nn, setNn] = useState('');
  const roles = ROLES_BY_FORM[form] || ROLES_BY_FORM.other;
  const persons = useMemo(() => lists.entities.filter((e) => e.type !== 'office' && !e.off && !isCompany(e)).sort((a, b) => a.name.localeCompare(b.name, 'ar')), [lists]);
  const set = (k, v) => setP((x) => ({ ...x, [k]: v }));
  const role = (r) => setP((x) => ({ ...x, role: r, rep: x.touched ? x.rep : REP_ROLES.has(r) }));
  const create = async () => {
    const n = nn.replace(/\s+/g, ' ').trim(); if (!n) return toast('اكتب اسم الشخص');
    const dup = lists.entities.find((e) => loose(e.name) === loose(n)); if (dup) { set('cc', dup.id); setMk(false); return toast('الاسم موجود في القايمة واتختار'); }
    const id = newId();
    const ok = await run(() => db.updateLists((cur) => ({ ...cur, entities: [...(cur.entities || []), { id, name: n, type: 'person' }] })), 'اتضاف للموكلين');
    if (ok) { set('cc', id); setMk(false); setNn(''); }
  };
  const ok = () => { if (!p.cc) return toast('اختار الشخص'); onSave({ ...p, touched: undefined }); };
  return (
    <Modal title="شخص في الشركة" onClose={onClose}>
      <div class="form">
        <Field label="الشخص (من قايمة الموكلين)"><Combo value={p.cc} onChange={(v) => set('cc', v)} options={persons} placeholder="دوّر بالاسم…" /></Field>
        {!mk ? <button class="lnk" type="button" onClick={() => setMk(true)}>الشخص مش في القايمة؟ ضيفه</button> : <div class="row" style={{ gap: 6 }}><input value={nn} onInput={(e) => setNn(e.target.value)} placeholder="الاسم (يفضل رباعي)" /><button class="btn sm fixed" onClick={create}>ضيف</button></div>}
        <div class="f2">
          <Field label="الصفة"><select value={p.role} onChange={(e) => role(e.target.value)}>{roles.map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}</select></Field>
          <Field label="حق التوقيع"><select value={p.sign || ''} onChange={(e) => set('sign', e.target.value)}><option value="">مش محدد</option>{SIGN_CHOICES.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
        </div>
        <div class="row" style={{ gap: 16, flexWrap: 'wrap' }}>
          <label class="row" style={{ gap: 6 }}><input type="checkbox" checked={!!p.rep} onChange={(e) => setP({ ...p, rep: e.target.checked, touched: true })} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>ممثل قانوني للشركة</span></label>
          <label class="row" style={{ gap: 6 }}><input type="checkbox" checked={!!p.fem} onChange={(e) => set('fem', e.target.checked)} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>سيدة (للصيغة)</span></label>
        </div>
        <Field label="ملاحظة"><input value={p.note || ''} onInput={(e) => set('note', e.target.value)} /></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={ok}>تمام</button><button class="btn" onClick={onClose}>إلغاء</button>{canDelete && <SureButton onClick={() => onDelete(p.id)}>شيله من الشركة</SureButton>}</div>
    </Modal>
  );
}

// ---------------------------------------------------------------- one custom due date
function DueEditor({ it0, onSave, onDelete, onClose, isOld }) {
  const [it, setIt] = useState(it0);
  const set = (k, v) => setIt((x) => ({ ...x, [k]: v }));
  const ok = () => {
    if (!it.title.trim()) return toast('اكتب اسم الموعد'); if (!it.date) return toast('اكتب التاريخ');
    let x = { ...it, title: it.title.trim(), lead: +it.lead || COMPANY_LEAD };
    if (x.repeat !== 'none' && x.date < today()) { const { lastDone, ...r } = markDone(x, today()); x = r; } // a repeating one that started in the past: its next date
    onSave(x);
  };
  return (
    <Modal title={isOld ? 'تعديل موعد' : 'موعد جديد'} onClose={onClose}>
      <div class="form">
        <Field label="الموعد"><input value={it.title} onInput={(e) => set('title', e.target.value)} placeholder="مثلًا: تجديد رخصة التشغيل" autofocus /></Field>
        <div class="f2">
          <Field label="التاريخ"><DateInput value={it.date} onInput={(e) => set('date', e.target.value)} /></Field>
          <Field label="بيتكرر"><select value={it.repeat} onChange={(e) => set('repeat', e.target.value)}>{Object.entries(REPEATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        <Field label="ابدأ نبّهني قبلها بـ (يوم)" hint="بيبقى أصفر من اليوم ده، وأحمر في نص المدة (30 يوم على الأكتر)."><input value={it.lead} onInput={(e) => set('lead', e.target.value)} inputmode="numeric" /></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={ok}>تمام</button><button class="btn" onClick={onClose}>إلغاء</button>{isOld && <SureButton onClick={() => onDelete(it.id)}>مسح</SureButton>}</div>
    </Modal>
  );
}

// ---------------------------------------------------------------- when the legal representative changes: the steps as tasks for a lawyer
function RepTasks({ name, lawyers, db, by, onClose }) {
  const [h_, setH] = useState('');
  const go = async () => {
    const u = lawyers.find((y) => y.h === h_); if (!u) return toast('اختار المحامي');
    const ok = await run(async () => { for (const s of REP_CHANGE_STEPS) await db.saveTask({ h: u.h, name: u.name, title: `${s} — ${name}`, note: 'تغيير الممثل القانوني للشركة', due: '', by, ts: Date.now(), status: 'open', doneAt: 0 }); }, `اتبعتت ${num(REP_CHANGE_STEPS.length)} مهام`);
    if (ok) onClose();
  };
  return (
    <Modal title="مهام تغيير الممثل القانوني" onClose={onClose}>
      <div class="form">
        <div class="list">{REP_CHANGE_STEPS.map((s) => <div key={s} class="row" style={{ gap: 8 }}><Icon name="check" size={15} /><span>{s}</span></div>)}</div>
        <Field label="هتتكلّف بيها مين؟"><div class="row" style={{ gap: 6 }}>{lawyers.map((u) => <button type="button" key={u.h} class={'btn sm fixed' + (h_ === u.h ? ' pri' : '')} onClick={() => setH(u.h)}>{u.name}</button>)}</div></Field>
      </div>
      <div class="acts"><button class="btn pri" onClick={go}>ابعت المهام</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

/**
 * Removing a company. With nothing linked to it, it goes for good (the client and its company file). With money moves,
 * cases, fees or POAs on it, it can't be deleted without breaking those records: it is closed instead — gone from every
 * list, its history kept — and can be opened again from «القوايم والتكويد» (تفعيل).
 */
function DeleteCompany({ id, name, links, onDone }) {
  const { db } = useAdmin();
  const L = [['rows', 'حركة فلوس'], ['cases', 'قضية أو عمل إداري'], ['fees', 'اتفاق أتعاب'], ['poas', 'توكيل'], ['reqs', 'طلب محامي'], ['files', 'ملف في الأرشيف']].filter(([k]) => links[k] > 0);
  const del = () => run(async () => {
    await db.updateLists((cur) => ({ ...cur, entities: (cur.entities || []).filter((e) => e.id !== id) }));
    await db.deleteCompany(id).catch(() => {});
  }, `اتمسحت «${name}»`).then((ok) => ok && onDone());
  const off = () => run(() => db.updateLists((cur) => ({ ...cur, entities: (cur.entities || []).map((e) => (e.id === id ? { ...e, off: true } : e)) })), `اتقفلت «${name}»`).then((ok) => ok && onDone());
  return (
    <section class="card" style={{ marginTop: 10, borderColor: 'color-mix(in srgb, var(--exp) 40%, var(--line))' }}>
      <h3 class="sh"><Icon name="trash-2" />مسح الشركة</h3>
      {L.length ? <>
        <div class="mute" style={{ fontSize: 14 }}>مربوط بالشركة دي: {L.map(([k, l]) => `${toArDigits(links[k])} ${l}`).join('، ')}. مسحها خالص هيبوّظ الحسابات والقضايا دي، فبدل المسح تقدر تقفلها: بتختفي من كل القوايم وتاريخها بيفضل محفوظ. ولو احتجتها تاني ترجّعها من «الإدارة ← القوايم والتكويد» (تفعيل).</div>
        <div style={{ marginTop: 10 }}><SureButton cls="btn bad" armed="دوس تاني علشان تتقفل" onClick={off}><Icon name="archive-x" size={16} />اقفل الشركة</SureButton></div>
      </> : <>
        <div class="mute" style={{ fontSize: 14 }}>مفيش أي حاجة مربوطة بالشركة دي، فتقدر تمسحها خالص هي وملفها.</div>
        <div style={{ marginTop: 10 }}><SureButton cls="btn bad" armed="دوس تاني علشان تتمسح خالص" onClick={del}><Icon name="trash-2" size={16} />امسح الشركة خالص</SureButton></div>
      </>}
    </section>
  );
}
