import { h } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, Icon, Empty, run, toast, SureButton, Tile, ICON_CHOICES, useLocal } from '../kit.jsx';
import { DIR_KINDS, SCOPES, ENT_TYPES, KIND_SIDE, loose } from '../../core/lists.js';
import { allBalances, TREASURY } from '../../core/calc.js';
import { parseAmount, toArDigits, today, fmtDate } from '../format.js';
import { THEME_COLORS, setMode } from '../theme.js';
import { backupApi, isElectron, updater, appVersion } from '../platform.js';
import { fullWorkbook, runDailyBackup } from './backup.js';
import { saveFile } from '../platform.js';
import { sheetFromAoA, saveWorkbook } from './common.jsx';
import { LAWYER_MAIL_DOMAIN } from '../../data/firebaseConfig.js';
import RULES from '../../../firestore.rules?raw';

export const PERMS = {
  ledger_view: 'يشوف الحركات والأرصدة والتقارير',
  ledger_edit: 'يضيف ويعدّل ويمسح الحركات',
  approve: 'يعتمد أو يرفض مصاريف المحامين',
  custody: 'يصرف عهد للمحامين',
  fees: 'الأتعاب',
  reports: 'يعدّل تليفونات الموكلين ويبعت كشوف',
  settings: 'الإعدادات والقوايم',
  users: 'المستخدمين والصلاحيات',
  close_year: 'قفل السنة',
};
export const ROLES = {
  partner: { name: 'شريك', perms: Object.keys(PERMS) },
  manager: { name: 'مدير', perms: ['ledger_view', 'ledger_edit', 'approve', 'custody', 'fees', 'reports', 'settings'] },
  accountant: { name: 'محاسب', perms: ['ledger_view', 'ledger_edit', 'approve', 'custody', 'fees', 'reports'] },
  lawyer: { name: 'محامي', perms: [] },
};
const PALETTE = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#0891b2', '#65a30d', '#ca8a04', '#dc2626', '#0d9488', '#4f46e5', '#9333ea', '#c2410c', '#0a7a55', '#b45309', '#64748b', '#00463c'];

export function Settings() {
  const { can, isOwner } = useAdmin();
  const tabs = [
    ['office', 'المكتب والشكل', can('settings')],
    ['lists', 'القوايم والتكويد', can('settings')],
    ['users', 'المستخدمين والصلاحيات', can('users')],
    ['data', 'البيانات والسنة', can('settings') || can('close_year') || isOwner],
  ].filter((t) => t[2]);
  const [tab, setTab] = useLocal('setTab', 'office');
  const cur = tabs.find((t) => t[0] === tab) ? tab : tabs[0]?.[0];
  return (
    <>
      <Top title="الإعدادات"><div class="seg">{tabs.map(([k, l]) => <button key={k} aria-pressed={cur === k} onClick={() => setTab(k)}>{l}</button>)}</div></Top>
      <div class="page">{cur === 'office' ? <Office /> : cur === 'lists' ? <Lists /> : cur === 'users' ? <Users /> : <Data />}</div>
    </>
  );
}

// ---------------------------------------------------------------- office & look
function Office() {
  const { settings, db, login } = useAdmin();
  const [o, setO] = useState(() => ({ name: 'مكتب مينا للاستشارات القانونية', owner: 'الأستاذ مينا مأمون جرجس', title: 'المحامي بالاستئناف العالي ومجلس الدولة', address: '54 شارع عمار بن ياسر، مصر الجديدة', phone: '', ...(settings.office || {}) }));
  const [th, setTh] = useState(() => ({ primary: '#00463c', ink: '#e6f5c8', ...(settings.theme || {}) }));
  const [al, setAl] = useState(() => ({ low: 500, staleDays: 5, feeDays: 3, ...(settings.alerts || {}) }));
  const [mode, setM] = useState(localStorage.getItem('lf.mode') || 'auto');
  const set = (k) => (e) => setO({ ...o, [k]: e.target.value });
  const logo = (e) => {
    const f = e.target.files[0]; if (!f) return;
    const img = new Image(); img.onload = () => {
      const s = 320, c = document.createElement('canvas'); const r = Math.min(s / img.width, s / img.height, 1);
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      setO((x) => ({ ...x, logo: c.toDataURL('image/png') }));
    }; img.src = URL.createObjectURL(f);
  };
  const save = async () => {
    const alerts = { low: parseAmount(al.low) || 0, staleDays: parseInt(al.staleDays) || 0, feeDays: parseInt(al.feeDays) || 0 };
    if (await run(() => db.saveSettings({ office: o, theme: th, alerts }), 'اتحفظ')) await run(() => db.saveLogin({ brand: { name: o.name, logo: o.logo || '' } }));
  };
  return (
    <>
      <section class="card form">
        <h3><Icon name="building" />بيانات المكتب (رأسية الكشوف والتقارير)</h3>
        <div class="f2">
          <Field label="اسم المكتب"><input value={o.name} onInput={set('name')} /></Field>
          <Field label="اسم المحامي"><input value={o.owner} onInput={set('owner')} /></Field>
          <Field label="الصفة"><input value={o.title} onInput={set('title')} /></Field>
          <Field label="العنوان"><input value={o.address} onInput={set('address')} /></Field>
          <Field label="التليفون"><input value={o.phone} onInput={set('phone')} /></Field>
          <Field label="اللوجو"><div class="row">{o.logo && <img src={o.logo} style={{ width: 48, height: 48, objectFit: 'contain', flex: 'none' }} />}<input type="file" accept="image/*" onChange={logo} />{o.logo && <button class="btn sm fixed" onClick={() => setO({ ...o, logo: '' })}>شيل</button>}</div></Field>
        </div>
      </section>
      <section class="card form">
        <h3><Icon name="palette" />شكل البرنامج</h3>
        <Field label="اللون الأساسي">
          <div class="row" style={{ gap: 8 }}>{THEME_COLORS.map((c) => <button key={c} class="fixed" aria-label={c} onClick={() => setTh({ ...th, primary: c })} style={{ width: 36, height: 36, borderRadius: 10, background: c, border: th.primary === c ? '3px solid var(--ink)' : '1px solid var(--line)', cursor: 'pointer' }} />)}<input type="color" value={th.primary} onInput={(e) => setTh({ ...th, primary: e.target.value })} class="fixed" style={{ width: 50, padding: 2 }} /></div>
        </Field>
        <Field label="لون الكتابة على اللون الأساسي"><div class="row" style={{ gap: 8 }}>{['#e6f5c8', '#ffffff', '#fde68a', '#e0f2fe'].map((c) => <button key={c} class="fixed" onClick={() => setTh({ ...th, ink: c })} style={{ width: 36, height: 36, borderRadius: 10, background: c, border: th.ink === c ? '3px solid var(--ink)' : '1px solid var(--line)', cursor: 'pointer' }} />)}</div></Field>
        <Field label="الوضع (على الجهاز ده)"><div class="seg">{[['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'غامق']].map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => { setM(k); setMode(k); }}>{l}</button>)}</div></Field>
        <div class="mute" style={{ fontSize: 13 }}>ألوان البنود وأيقوناتها وأنواع الحركات والمحامين بتتغيّر من «القوايم والتكويد».</div>
      </section>
      <section class="card form">
        <h3><Icon name="bell" />التنبيهات</h3>
        <div class="f2">
          <Field label="نبّهني لما عهدة المحامي تقل عن"><input value={al.low} onInput={(e) => setAl({ ...al, low: e.target.value })} inputmode="decimal" /></Field>
          <Field label="ولما يعدّي عليه أيام من غير تسوية"><input value={al.staleDays} onInput={(e) => setAl({ ...al, staleDays: e.target.value })} inputmode="numeric" /></Field>
          <Field label="تنبيه قسط الأتعاب قبلها بكام يوم"><input value={al.feeDays} onInput={(e) => setAl({ ...al, feeDays: e.target.value })} inputmode="numeric" /></Field>
        </div>
      </section>
      <div><button class="btn pri" onClick={save}>حفظ الإعدادات</button></div>
    </>
  );
}

// ---------------------------------------------------------------- lists (التكويد)
function Lists() {
  const { lists, db, rows } = useAdmin();
  const [L, setL] = useState(() => JSON.parse(JSON.stringify(lists)));
  const [sub, setSub] = useLocal('listsSub', 'anas');
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (!dirty) setL(JSON.parse(JSON.stringify(lists))); }, [lists]);
  const used = useMemo(() => { const u = { dir: {}, ana: {}, cc: {}, h: {} }; for (const r of rows) { u.dir[r.dir] = (u.dir[r.dir] || 0) + 1; u.ana[r.ana] = (u.ana[r.ana] || 0) + 1; u.cc[r.cc] = (u.cc[r.cc] || 0) + 1; u.h[r.h] = (u.h[r.h] || 0) + 1; } return u; }, [rows]);
  const upd = (key, i, patch) => { setDirty(true); setL((x) => ({ ...x, [key]: x[key].map((y, j) => (j === i ? { ...y, ...patch } : y)) })); };
  const addTo = (key, item) => { setDirty(true); setL((x) => ({ ...x, [key]: [...x[key], item] })); };
  const remove = (key, i) => { setDirty(true); setL((x) => ({ ...x, [key]: x[key].filter((_, j) => j !== i) })); };
  const groups = useMemo(() => [...new Set([...L.dirs.map((d) => d.group), ...L.anas.flatMap((a) => a.groups || [])].filter(Boolean))], [L]);
  const save = async () => {
    for (const k of ['entities', 'dirs', 'anas', 'holders']) {
      const names = L[k].map((x) => loose(x.name)); if (names.some((n) => !n)) return toast('فيه عنصر من غير اسم');
      if (new Set(names).size !== names.length) return toast('فيه اسمين مكررين في نفس القايمة');
    }
    if (await run(() => db.saveLists(L), 'اتحفظت القوايم')) setDirty(false);
  };
  const UseTag = ({ n }) => (n ? <span class="tag">{toArDigits(n)} حركة</span> : null);
  const DelBtn = ({ k, i, n }) => (n ? <button class="btn sm" onClick={() => upd(k, i, { off: !L[k][i].off })}>{L[k][i].off ? 'تفعيل' : 'إيقاف'}</button> : <button class="btn sm bad" onClick={() => remove(k, i)}>مسح</button>);
  const ColorPick = ({ v, on }) => <input type="color" value={v || '#64748b'} onInput={(e) => on(e.target.value)} style={{ width: 44, padding: 2, flex: 'none' }} />;
  return (
    <>
      <div class="row" style={{ position: 'sticky', top: 64, zIndex: 3 }}>
        <div class="seg fixed">{[['anas', 'البنود (التحليلى)'], ['dirs', 'التوجيهات وقواعدها'], ['entities', 'الموكلين والشركات'], ['holders', 'أصحاب العهد']].map(([k, l]) => <button key={k} aria-pressed={sub === k} onClick={() => setSub(k)}>{l}</button>)}</div>
        {dirty && <><button class="btn pri fixed" onClick={save}>حفظ التعديلات</button><button class="btn fixed" onClick={() => { setL(JSON.parse(JSON.stringify(lists))); setDirty(false); }}>تجاهل</button></>}
      </div>

      {sub === 'anas' && <section class="card">
        <h3>البنود — لون وأيقونة لكل بند، والمجموعات اللي بيظهر فيها</h3>
        {L.anas.map((a, i) => (
          <div key={a.id} class="row" style={{ borderBottom: '1px solid var(--line)', padding: '8px 0', opacity: a.off ? 0.5 : 1 }}>
            <IconPick icon={a.icon} color={a.color} onIcon={(v) => upd('anas', i, { icon: v })} />
            <ColorPick v={a.color} on={(v) => upd('anas', i, { color: v })} />
            <input value={a.name} onInput={(e) => upd('anas', i, { name: e.target.value })} style={{ flex: '1 1 180px' }} />
            <div class="fixed" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flex: '2 1 260px' }}>
              {groups.map((g) => <button key={g} class="chip" style={{ border: 0, cursor: 'pointer', background: (a.groups || []).includes(g) ? 'var(--p)' : 'var(--soft)', color: (a.groups || []).includes(g) ? 'var(--p-ink)' : 'inherit' }} onClick={() => upd('anas', i, { groups: (a.groups || []).includes(g) ? a.groups.filter((x) => x !== g) : [...(a.groups || []), g] })}>{g}</button>)}
            </div>
            <span class="fixed"><UseTag n={used.ana[a.id]} /></span><span class="fixed"><DelBtn k="anas" i={i} n={used.ana[a.id]} /></span>
          </div>))}
        <button class="btn" style={{ marginTop: 10 }} onClick={() => addTo('anas', { id: 'a' + Date.now().toString(36), name: '', groups: [], icon: 'circle', color: PALETTE[L.anas.length % PALETTE.length] })}>+ بند جديد</button>
      </section>}

      {sub === 'dirs' && <section class="card">
        <h3>التوجيهات — كل توجيه بيحدد مراكز التكلفة والبنود اللي تظهر معاه</h3>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>اللون</th><th>التوجيه</th><th>نوعه</th><th>مركز التكلفة يفتح</th><th>البنود من مجموعة</th><th>المبلغ الافتراضي</th><th>يظهر للمحامين</th><th /></tr></thead><tbody>
          {L.dirs.map((d, i) => <tr key={d.id} style={{ opacity: d.off ? 0.5 : 1 }}>
            <td><ColorPick v={d.color} on={(v) => upd('dirs', i, { color: v })} /></td>
            <td><input value={d.name} onInput={(e) => upd('dirs', i, { name: e.target.value })} /></td>
            <td><select value={d.kind} onChange={(e) => upd('dirs', i, { kind: e.target.value, side: KIND_SIDE[e.target.value] })}>{Object.entries(DIR_KINDS).map(([k, l]) => <option value={k}>{l}</option>)}</select></td>
            <td><select value={d.scope} onChange={(e) => upd('dirs', i, { scope: e.target.value })}>{Object.entries(SCOPES).map(([k, l]) => <option value={k}>{l}</option>)}</select></td>
            <td><input list="grp" value={d.group} onInput={(e) => upd('dirs', i, { group: e.target.value })} /></td>
            <td><select value={d.side} onChange={(e) => upd('dirs', i, { side: e.target.value })}><option value="o">منصرف</option><option value="i">وارد</option></select></td>
            <td style={{ textAlign: 'center' }}>{d.kind === 'case' || d.kind === 'expense' ? <input type="checkbox" checked={d.lawyer !== false} onChange={(e) => upd('dirs', i, { lawyer: e.target.checked })} style={{ width: 20, minHeight: 20 }} /> : <span class="mute">—</span>}</td>
            <td><span class="row" style={{ gap: 4 }}><UseTag n={used.dir[d.id]} /><DelBtn k="dirs" i={i} n={used.dir[d.id]} /></span></td>
          </tr>)}
        </tbody></table></div>
        <datalist id="grp">{groups.map((g) => <option value={g} />)}</datalist>
        <button class="btn" style={{ marginTop: 10 }} onClick={() => addTo('dirs', { id: 'd' + Date.now().toString(36), name: '', kind: 'expense', scope: 'office', group: '', side: 'o', color: PALETTE[L.dirs.length % PALETTE.length], lawyer: true })}>+ توجيه جديد</button>
        <div class="mute" style={{ fontSize: 13, marginTop: 8 }}>«نوعه» بيحدد الحساب: مثلًا «عهدة لمحامي من الخزنة» بيطلع من الخزنة ويدخل عهدة المحامي، و«إيداع موكل» بيدخل الخزنة ويتسجل لحساب الموكل.</div>
      </section>}

      {sub === 'entities' && <section class="card">
        <h3>الموكلين والشركات (مراكز التكلفة)</h3>
        <EntityEditor L={L} upd={upd} addTo={addTo} used={used} DelBtn={DelBtn} UseTag={UseTag} />
      </section>}

      {sub === 'holders' && <section class="card">
        <h3>أصحاب العهد — لون لكل محامي</h3>
        {L.holders.map((x, i) => <div key={x.id} class="row" style={{ borderBottom: '1px solid var(--line)', padding: '8px 0', opacity: x.off ? 0.5 : 1 }}>
          <ColorPick v={x.color} on={(v) => upd('holders', i, { color: v })} />
          <input value={x.name} onInput={(e) => upd('holders', i, { name: e.target.value })} />
          {x.treasury ? <span class="tag fixed">الخزنة</span> : <><span class="fixed"><UseTag n={used.h[x.id]} /></span><span class="fixed"><DelBtn k="holders" i={i} n={used.h[x.id]} /></span></>}
        </div>)}
        <button class="btn" style={{ marginTop: 10 }} onClick={() => addTo('holders', { id: 'h' + Date.now().toString(36), name: '', color: PALETTE[(L.holders.length * 3) % PALETTE.length] })}>+ صاحب عهدة</button>
        <div class="mute" style={{ fontSize: 13, marginTop: 8 }}>علشان المحامي يدخل البرنامج، اعمله حساب من «المستخدمين والصلاحيات».</div>
      </section>}
    </>
  );
}
function EntityEditor({ L, upd, addTo, used, DelBtn, UseTag }) {
  const [q, setQ] = useState('');
  const k = loose(q);
  return (<>
    <input placeholder="دوّر…" value={q} onInput={(e) => setQ(e.target.value)} style={{ marginBottom: 8 }} />
    {L.entities.map((e, i) => (!k || loose(e.name).includes(k)) && <div key={e.id} class="row" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0', opacity: e.off ? 0.5 : 1 }}>
      <input value={e.name} onInput={(ev) => upd('entities', i, { name: ev.target.value })} style={{ flex: '3 1 240px' }} />
      <select value={e.type} onChange={(ev) => upd('entities', i, { type: ev.target.value })} style={{ flex: '0 1 110px' }}>{Object.entries(ENT_TYPES).map(([t, l]) => <option value={t}>{l}</option>)}</select>
      <span class="fixed"><UseTag n={used.cc[e.id]} /></span>{e.type !== 'office' && <span class="fixed"><DelBtn k="entities" i={i} n={used.cc[e.id]} /></span>}
    </div>)}
    <button class="btn" style={{ marginTop: 10 }} onClick={() => addTo('entities', { id: 'e' + Date.now().toString(36), name: q || '', type: 'person' })}>+ موكل أو شركة</button>
  </>);
}
function IconPick({ icon, color, onIcon }) {
  const [open, setOpen] = useState(false);
  return (<span class="fixed" style={{ position: 'relative' }}>
    <button class="btn sm" style={{ padding: 2 }} onClick={() => setOpen(!open)} aria-label="الأيقونة"><Tile icon={icon} color={color} /></button>
    {open && <div style={{ position: 'absolute', zIndex: 20, top: '110%', insetInlineStart: 0, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 8, display: 'grid', gridTemplateColumns: 'repeat(8, 36px)', gap: 4, boxShadow: '0 10px 30px rgba(0,0,0,.2)' }}>
      {ICON_CHOICES.map((n) => <button key={n} onClick={() => { onIcon(n); setOpen(false); }} style={{ border: n === icon ? '2px solid var(--p)' : '0', background: 'none', cursor: 'pointer', padding: 3, borderRadius: 8 }}><Tile icon={n} color={color} /></button>)}
    </div>}
  </span>);
}

// ---------------------------------------------------------------- users & permissions
const genCode = () => String(Math.floor(100000 + Math.random() * 900000));
function Users() {
  const { users, lists, db, auth, login, isOwner, user } = useAdmin();
  const [add, setAdd] = useState(null);
  const [shown, setShown] = useState(null);
  const [edit, setEdit] = useState(null);
  const lawyersLogin = login?.lawyers || [];
  const syncLogin = async (h_, name, email) => {
    const rest = lawyersLogin.filter((x) => x.h !== h_);
    await db.saveLogin({ lawyers: email ? [...rest, { h: h_, name, email }] : rest });
  };
  const makeLawyer = async (h_) => {
    const hol = lists.holders.find((x) => x.id === h_); if (!hol) return toast('اختار صاحب العهدة');
    const code = genCode(); const email = `${h_}.${Math.random().toString(36).slice(2, 6)}@${LAWYER_MAIL_DOMAIN}`;
    return run(async () => {
      const uid = await auth.createOther(email, code);
      // deactivate any older account of the same lawyer
      for (const u of users.filter((x) => x.h === h_ && x.role === 'lawyer' && x.active)) await db.saveUser(u.uid, { active: false });
      await db.saveUser(uid, { name: hol.name, email, role: 'lawyer', perms: {}, h: h_, active: true });
      await syncLogin(h_, hol.name, email);
      setShown({ name: hol.name, code });
    });
  };
  const list = [...users].sort((a, b) => (b.active === true) - (a.active === true));
  return (
    <>
      <div class="row"><button class="btn pri fixed" onClick={() => setAdd('lawyer')}><Icon name="user-plus" />محامي جديد</button><button class="btn fixed" onClick={() => setAdd('staff')}><Icon name="shield" />شريك / مدير / محاسب</button></div>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>الاسم</th><th>الدور</th><th>الدخول</th><th>صاحب العهدة</th><th>الحالة</th><th /></tr></thead>
        <tbody>{list.map((u) => <tr key={u.uid} style={{ opacity: u.active ? 1 : 0.5 }}>
          <td>{u.name}</td>
          <td>{u.role === 'owner' ? 'صاحب البرنامج' : ROLES[u.role]?.name || 'مخصص'}</td>
          <td class="num" style={{ fontSize: 12 }}>{u.role === 'lawyer' ? 'الاسم + الكود' : u.email}</td>
          <td>{u.h ? lists.holders.find((x) => x.id === u.h)?.name : '—'}</td>
          <td>{u.active ? <span class="tag green">شغّال</span> : <span class="tag red">موقوف</span>}</td>
          <td><span class="row" style={{ gap: 4 }}>
            {u.role !== 'owner' && u.uid !== user.uid && <>
              {u.role === 'lawyer' && u.active && <button class="btn sm" onClick={() => makeLawyer(u.h)}>كود جديد</button>}
              {u.role !== 'lawyer' && <button class="btn sm" onClick={() => setEdit(u)}>الصلاحيات</button>}
              <button class="btn sm" onClick={() => run(async () => { await db.saveUser(u.uid, { active: !u.active }); if (u.role === 'lawyer') await syncLogin(u.h, u.name, u.active ? '' : u.email); }, u.active ? 'اتوقف' : 'اتفعّل')}>{u.active ? 'إيقاف' : 'تفعيل'}</button>
            </>}
          </span></td>
        </tr>)}</tbody>
      </table></div>
      <div class="mute" style={{ fontSize: 13 }}>«كود جديد» بيعمل للمحامي دخول جديد بكود جديد، والكود القديم بيبطل على طول. المحامي يقدر يغيّر الكود بنفسه من الموبايل.</div>
      {add === 'lawyer' && <NewLawyer onClose={() => setAdd(null)} onCreate={async (h_) => { if (await makeLawyer(h_)) setAdd(null); }} />}
      {add === 'staff' && <StaffModal onClose={() => setAdd(null)} />}
      {edit && <StaffModal u={edit} onClose={() => setEdit(null)} />}
      {shown && <Modal title="الكود السري" onClose={() => setShown(null)}>
        <p>الكود السري للمحامي <b>{shown.name}</b>:</p>
        <div style={{ font: '700 40px Readex Pro', letterSpacing: 8, textAlign: 'center', direction: 'ltr', padding: 12, background: 'var(--soft)', borderRadius: 14 }}>{shown.code}</div>
        <p class="mute">ادّيه الكود ده. هيدخل باسمه والكود من البرنامج على الكمبيوتر أو تطبيق الموبايل. الكود ده مش هيظهر تاني، ولو نسيه اعمله كود جديد.</p>
        <div class="acts"><button class="btn pri" onClick={() => setShown(null)}>تمام</button></div>
      </Modal>}
    </>
  );
}
function NewLawyer({ onClose, onCreate }) {
  const { lists, db, users } = useAdmin();
  const [h_, setH] = useState('');
  const [newName, setNewName] = useState('');
  const free = lists.holders.filter((x) => !x.treasury && !x.off);
  const go = async () => {
    if (h_) return onCreate(h_);
    const n = newName.trim(); if (!n) return toast('اختار المحامي أو اكتب اسم جديد');
    const id = 'h' + Date.now().toString(36);
    if (await run(() => db.saveLists({ ...lists, holders: [...lists.holders, { id, name: n, color: PALETTE[(lists.holders.length * 3) % PALETTE.length] }] }))) setTimeout(() => onCreate(id), 400);
  };
  return (
    <Modal title="محامي جديد" onClose={onClose}>
      <div class="form">
        <Field label="المحامي (من أصحاب العهد)"><Combo value={h_} onChange={setH} options={free} render={(x) => <><span class="dot" style={{ background: x.color }} />{x.name}{users.some((u) => u.h === x.id && u.active) ? <span class="tag">ليه حساب</span> : ''}</>} /></Field>
        {!h_ && <Field label="أو محامي جديد مش موجود" hint="هيتضاف لأصحاب العهد"><input value={newName} onInput={(e) => setNewName(e.target.value)} placeholder="الاسم رباعي" /></Field>}
      </div>
      <div class="acts"><button class="btn pri" onClick={go}>اعمل الحساب والكود</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}
function StaffModal({ u, onClose }) {
  const { db, auth, lists } = useAdmin();
  const [name, setName] = useState(u?.name || ''), [email, setEmail] = useState(u?.email || ''), [pw, setPw] = useState('');
  const [role, setRole] = useState(u?.role && u.role !== 'custom' ? u.role : 'accountant');
  const [perms, setPerms] = useState(() => u?.perms || Object.fromEntries(ROLES.accountant.perms.map((p) => [p, true])));
  const [h_, setH] = useState(u?.h || '');
  const pickRole = (r) => { setRole(r); setPerms(Object.fromEntries(ROLES[r].perms.map((p) => [p, true]))); };
  const save = async () => {
    if (!name.trim()) return toast('اكتب الاسم');
    const doc = { name: name.trim(), role, perms, h: h_, active: true };
    if (u) { if (await run(() => db.saveUser(u.uid, { ...doc, perms }), 'اتحفظ')) onClose(); return; }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return toast('اكتب إيميل صحيح'); if (pw.length < 8) return toast('الباسورد 8 حروف على الأقل');
    if (await run(async () => { const uid = await auth.createOther(email.trim(), pw); await db.saveUser(uid, { ...doc, email: email.trim() }); }, 'اتعمل الحساب')) onClose();
  };
  return (
    <Modal title={u ? `صلاحيات ${u.name}` : 'حساب شريك / مدير / محاسب'} onClose={onClose}>
      <div class="form">
        <div class="f2"><Field label="الاسم"><input value={name} onInput={(e) => setName(e.target.value)} /></Field>
          {!u && <><Field label="الإيميل (هيدخل بيه)"><input dir="ltr" value={email} onInput={(e) => setEmail(e.target.value)} /></Field><Field label="باسورد مبدئي" hint="ادّيهوله، وهو يغيّره بنسيت الباسورد"><input dir="ltr" value={pw} onInput={(e) => setPw(e.target.value)} /></Field></>}</div>
        <Field label="الدور"><div class="seg">{Object.entries(ROLES).filter(([k]) => k !== 'lawyer').map(([k, r]) => <button key={k} aria-pressed={role === k} onClick={() => pickRole(k)}>{r.name}</button>)}</div></Field>
        <Field label="الصلاحيات (تقدر تزوّد أو تشيل)">
          <div style={{ display: 'grid', gap: 6 }}>{Object.entries(PERMS).map(([k, l]) => <label key={k} class="row" style={{ gap: 8, color: 'var(--ink)' }}><input type="checkbox" checked={!!perms[k]} onChange={(e) => { setPerms({ ...perms, [k]: e.target.checked }); }} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>{l}</span></label>)}</div>
        </Field>
        <Field label="ليه عهدة؟ (اختياري)"><Combo value={h_} onChange={setH} options={lists.holders.filter((x) => !x.treasury)} allowEmpty placeholder="مالوش عهدة" /></Field>
        <div class="mute" style={{ fontSize: 13 }}>دفاترك الشخصي والبيت مش بتظهر لأي حد غيرك مهما كانت صلاحياته.</div>
      </div>
      <div class="acts"><button class="btn pri" onClick={save}>حفظ</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

// ---------------------------------------------------------------- data: import, backup, year close, rules
export function ImportBox({ first }) {
  const { db, isOwner, rows } = useAdmin();
  const [prev, setPrev] = useState(null);
  const [busy, setBusy] = useState('');
  const pick = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    setBusy('بقرا الشيت…');
    try {
      const XLSX = await import('xlsx'); const { importWorkbook } = await import('../../core/importSheet.js');
      const data = importWorkbook(XLSX, await f.arrayBuffer());
      data.check = allBalances(data.rows, data.lists.officeCc);
      setPrev(data);
    } catch (x) { toast(x.message); } finally { setBusy(''); e.target.value = ''; }
  };
  const go = async () => {
    setBusy('بنقل البيانات…');
    const ok = await run(() => db.importAll(prev, (p) => setBusy('بنقل البيانات… ' + p)), 'خلص النقل');
    setBusy(''); if (ok) setPrev(null);
  };
  if (!isOwner) return null;
  return (
    <section class="card form" style={first ? { maxWidth: 680 } : {}}>
      <h3><Icon name="file-up" />{first ? 'أهلًا بيك! أول خطوة: انقل حسابات المكتب من الشيت' : 'استيراد شيت الحسابات'}</h3>
      <p class="mute" style={{ margin: 0 }}>اختار ملف new_app_v28.xlsm (أو أي نسخة أحدث بنفس الشكل). البرنامج هينقل الحركات كلها، والتكويد، والموكلين، والمحامين، والأتعاب ودفعاتها، وحدود التنبيهات.</p>
      {!first && rows.length > 0 && <div class="alert amber"><Icon name="triangle-alert" />الاستيراد بيمسح الحركات والأتعاب اللي في البرنامج دلوقتي ويحط مكانها اللي في الشيت.</div>}
      <input type="file" accept=".xlsm,.xlsx" onChange={pick} disabled={!!busy} />
      {busy && <div class="mute">{busy}</div>}
      {prev && <div class="list">
        <div class="alert green"><Icon name="check" />لقيت {toArDigits(prev.report.counts.rows)} حركة، و{toArDigits(prev.report.counts.entities)} موكل وشركة، و{toArDigits(prev.report.counts.holders)} أصحاب عهد، و{toArDigits(prev.report.counts.anas)} بند، و{toArDigits(prev.report.counts.fees)} اتفاق أتعاب. رصيد الخزنة: <Money v={prev.check.treasury} /></div>
        {prev.report.warnings.map((w, i) => <div key={i} class="alert amber" style={{ fontSize: 13 }}>{w}</div>)}
        <button class="btn pri" onClick={go} disabled={!!busy}>انقل البيانات</button>
      </div>}
    </section>
  );
}

function Data() {
  const A = useAdmin();
  const { rows, lists, fees, settings, phones, db, can, isOwner, idx } = A;
  const [folders, setFolders] = useState([]);
  const [last, setLast] = useState('');
  const [upd, setUpd] = useState('');
  useEffect(() => { backupApi?.folders().then(setFolders); backupApi?.lastRun().then(setLast); updater?.onStatus((s) => setUpd(s)); }, []);
  const closedYears = (settings.closedYears || []).map(Number).sort();
  const years = [...new Set(rows.map((r) => +r.d.slice(0, 4)))].sort().filter((y) => !closedYears.includes(y));
  const [year, setYear] = useState(years.find((y) => y < +today().slice(0, 4)) || years[0] || +today().slice(0, 4));
  const yb = useMemo(() => allBalances(rows.filter((r) => r.d <= `${year}-12-31`), lists.officeCc), [rows, year, lists.officeCc]);
  const closeYear = () => run(() => db.saveSettings({ closedYears: [...new Set([...closedYears, +year])] }), `اتقفلت سنة ${year}`);
  const exportCarry = () => saveWorkbook([['ترحيل', sheetFromAoA([[`ترحيل الأرصدة من سنة ${year} لسنة ${+year + 1}`], [], ['رصيد الخزنة الختامي', yb.treasury], [], ['صاحب العهدة', 'الرصيد'], ...lists.holders.filter((x) => !x.treasury && yb.holders[x.id]).map((x) => [x.name, yb.holders[x.id]]), [], ['الموكل / الشركة', 'الرصيد'], ...lists.entities.filter((e) => e.id !== lists.officeCc && yb.ccs[e.id]).map((e) => [e.name, yb.ccs[e.id]])], [40, 14])]], `ترحيل ${year}.xlsx`);
  return (
    <>
      <ImportBox />
      <section class="card form">
        <h3><Icon name="hard-drive-download" />النسخ الاحتياطي</h3>
        {isElectron ? (<>
          <p class="mute" style={{ margin: 0 }}>كل يوم أول ما تفتح البرنامج، بيتحفظ ملف إكسيل فيه كل الحسابات في الفولدرات دي. آخر نسخة: {last ? fmtDate(last) : 'لسه'}</p>
          {folders.map((f, i) => <div key={f} class="row"><span class="num" style={{ flex: 1, direction: 'ltr', textAlign: 'left' }}>{f}</span><button class="btn sm fixed bad" onClick={async () => { const n = folders.filter((_, j) => j !== i); await backupApi.setFolders(n); setFolders(n); }}>شيل</button></div>)}
          <div class="row"><button class="btn fixed" onClick={async () => { const p = await backupApi.pick(); if (p) { const n = [...new Set([...folders, p])]; await backupApi.setFolders(n); setFolders(n); } }}>+ فولدر (مثلًا فولدر OneDrive)</button>
            <button class="btn pri fixed" onClick={() => run(async () => { await runDailyBackup({ rows, lists, fees, settings, phones }, true); setLast(today()); }, 'اتعملت نسخة')}>اعمل نسخة دلوقتي</button></div>
        </>) : <p class="mute" style={{ margin: 0 }}>النسخ التلقائي بيشتغل من برنامج الكمبيوتر.</p>}
        <div><button class="btn" onClick={() => saveFile(`حسابات المكتب ${today()}.xlsx`, fullWorkbook({ rows, lists, fees, phones }))}><Icon name="file-spreadsheet" />نزّل كل الحسابات إكسيل</button></div>
      </section>

      {(can('close_year') || isOwner) && <section class="card form">
        <h3><Icon name="lock" />قفل السنة وترحيل الأرصدة</h3>
        <p class="mute" style={{ margin: 0 }}>السنة المقفولة محدش يقدر يضيف أو يعدّل فيها حركات. الأرصدة بتترحّل للسنة الجديدة لوحدها، وكشوف السنة الجديدة بتبدأ برصيد أول المدة.</p>
        {years.length ? <div class="row">
          <select class="fixed" style={{ width: 110 }} value={year} onChange={(e) => setYear(+e.target.value)}>{years.map((y) => <option value={y}>{y}</option>)}</select>
          <span class="fixed">الخزنة آخر السنة: <Money v={yb.treasury} /></span>
          <button class="btn fixed" onClick={exportCarry}><Icon name="file-spreadsheet" />كشف الترحيل</button>
          <SureButton cls="btn pri fixed" onClick={closeYear} armed={`متأكد؟ اقفل ${year}`}>اقفل سنة {year}</SureButton>
        </div> : <div class="mute">مفيش سنين مفتوحة فيها حركات.</div>}
        {closedYears.length > 0 && <div class="row">{closedYears.map((y) => <span class="chip fixed" key={y}><Icon name="lock" size={14} />{y}{isOwner && <button class="lnk" onClick={() => run(() => db.saveSettings({ closedYears: closedYears.filter((x) => x !== y) }), `اتفتحت ${y}`)}>افتح</button>}</span>)}</div>}
      </section>}

      {isOwner && <section class="card form">
        <h3><Icon name="shield-check" />قواعد الأمان في Firebase</h3>
        <p class="mute" style={{ margin: 0 }}>انسخ النص ده وحطه في Firebase ← Firestore ← Rules ← Publish. القواعد دي هي اللي بتمنع المحامي إنه يشوف أرصدة الموكلين أو يعدّل في الحسابات.</p>
        <div><button class="btn" onClick={() => navigator.clipboard.writeText(RULES).then(() => toast('اتنسخت'))}><Icon name="copy" />انسخ القواعد</button></div>
      </section>}

      <section class="card">
        <h3><Icon name="info" />عن البرنامج</h3>
        <div class="row"><span class="fixed">الإصدار {appVersion}</span>{updater && <button class="btn sm fixed" onClick={() => updater.check()}>دوّر على تحديث</button>}{upd && <span class="fixed mute">{upd}</span>}{upd === 'جاهز للتثبيت' && <button class="btn sm pri fixed" onClick={() => updater.install()}>ثبّت وأعد التشغيل</button>}</div>
      </section>
    </>
  );
}
