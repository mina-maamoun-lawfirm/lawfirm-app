import { h } from 'preact';
import { newLawyerCode, randomFrom } from '../../core/secure.js';
import { FontSizePick } from '../FontSize.jsx';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { LangSeg } from '../i18n.jsx';
import { LegalLists } from './Legal.jsx';
import { Timing } from './Timing.jsx';
import { useAdmin, Top } from './AdminApp.jsx';
import { Money, Modal, Field, Combo, Icon, Empty, run, toast, SureButton, Tile, ICON_CHOICES, useLocal } from '../kit.jsx';
import { DIR_KINDS, SCOPES, ENT_TYPES, KIND_SIDE, loose, defaultTravel } from '../../core/lists.js';
import { allBalances, TREASURY } from '../../core/calc.js';
import { parseAmount, toArDigits, today, fmtDate, money } from '../format.js';
import { THEME_COLORS, setMode } from '../theme.js';
import { backupApi, isElectron, appVersion } from '../platform.js';
import { fullWorkbook, runDailyBackup, fullJson } from './backup.js';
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
  profit: 'يشوف ربحية الموكلين',
  payroll: 'المرتبات والحضور والإجازات',
  tasks: 'تكليف المحامين بمهام',
  cases: 'القضايا والجلسات',
  clients: 'إضافة واعتماد الموكلين',
};
export const ROLES = {
  partner: { name: 'شريك', perms: Object.keys(PERMS).filter((p) => p !== 'payroll') },
  manager: { name: 'مدير', perms: ['ledger_view', 'ledger_edit', 'approve', 'custody', 'fees', 'reports', 'settings'] },
  accountant: { name: 'محاسب', perms: ['ledger_view', 'ledger_edit', 'approve', 'custody', 'fees', 'reports'] },
  deputy: { name: 'نائب المدير', perms: ['ledger_view', 'approve', 'custody', 'cases', 'tasks', 'clients', 'reports'] },
  lawyer: { name: 'محامي', perms: [] },
};
const PALETTE = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#0891b2', '#65a30d', '#ca8a04', '#dc2626', '#0d9488', '#4f46e5', '#9333ea', '#c2410c', '#0a7a55', '#b45309', '#64748b', '#00463c'];

/** The settings pages, each its own icon on the «إدارة المكتب» surface: [key, label, icon, visible]. */
export function settingsPages(can, isOwner) {
  return [
    ['office', 'المكتب والشكل', 'building', can('settings')],
    ['lists', 'القوايم والتكويد', 'list-tree', can('settings')],
    ['legal', 'القوايم القانونية', 'gavel', can('settings')],
    ['timing', 'المُهَل والتنبيهات', 'alarm-clock', can('settings')],
    ['users', 'المستخدمين والصلاحيات', 'user-cog', can('users')],
    ['data', 'البيانات والسنة', 'database', can('settings') || can('close_year') || isOwner],
    ['audit', 'السجل وسلة المهملات', 'history', isOwner || can('ledger_edit') || can('settings')],
  ];
}

/** One settings page on its own (opened from its icon). */
export function SettingsPage({ k }) {
  const { settings, cases = [], can, isOwner } = useAdmin();
  const label = (settingsPages(can, isOwner).find((x) => x[0] === k) || [])[1];
  return <><Top title={label} /><div class="page">{k === 'office' ? <Office /> : k === 'lists' ? <Lists /> : k === 'legal' ? <LegalLists key={JSON.stringify(settings.legal || null) + (settings.legal ? '' : cases.length)} /> : k === 'timing' ? <Timing /> : k === 'users' ? <Users /> : k === 'audit' ? <Audit /> : <Data />}</div></>;
}

export function Settings() {
  const { can, isOwner, settings, cases = [] } = useAdmin();
  const tabs = [
    ['office', 'المكتب والشكل', can('settings')],
    ['lists', 'القوايم والتكويد', can('settings')],
    ['legal', 'القوايم القانونية', can('settings')],
    ['timing', 'المُهَل والتنبيهات', can('settings')],
    ['users', 'المستخدمين والصلاحيات', can('users')],
    ['data', 'البيانات والسنة', can('settings') || can('close_year') || isOwner],
    ['audit', 'السجل وسلة المهملات', isOwner || can('ledger_edit') || can('settings')],
  ].filter((t) => t[2]);
  const [tab, setTab] = useLocal('setTab', 'office');
  const cur = tabs.find((t) => t[0] === tab) ? tab : tabs[0]?.[0];
  return (
    <>
      <Top title="الإعدادات"><div class="seg">{tabs.map(([k, l]) => <button key={k} aria-pressed={cur === k} onClick={() => setTab(k)}>{l}</button>)}</div></Top>
      <div class="page">{cur === 'office' ? <Office /> : cur === 'lists' ? <Lists /> : cur === 'legal' ? <LegalLists key={JSON.stringify(settings.legal || null) + (settings.legal ? '' : cases.length)} /> : cur === 'timing' ? <Timing /> : cur === 'users' ? <Users /> : cur === 'audit' ? <Audit /> : <Data />}</div>
    </>
  );
}

// ---------------------------------------------------------------- stamp & signature
/** A photo of a stamp or a signature on white paper → the ink alone on a clear background, trimmed to its edges. */
function inkOnly(file, max = 520) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const r = Math.min(max / img.width, max / img.height, 1);
      const w = Math.max(1, Math.round(img.width * r)), hh = Math.max(1, Math.round(img.height * r));
      const c = document.createElement('canvas'); c.width = w; c.height = hh;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, hh);
      const im = x.getImageData(0, 0, w, hh), d = im.data;
      let x0 = w, y0 = hh, x1 = -1, y1 = -1;
      for (let i = 0; i < d.length; i += 4) {
        const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
        const a = lum >= 215 ? 0 : lum <= 150 ? 255 : Math.round(((215 - lum) / 65) * 255); // paper fades out, ink stays
        d[i + 3] = Math.min(d[i + 3], a);
        if (d[i + 3] > 40) { const p = i / 4, px = p % w, py = (p - px) / w; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
      }
      if (x1 < 0) return reject(new Error('مش لاقي حبر في الصورة'));
      x.putImageData(im, 0, 0);
      const pad = 4; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(hh - 1, y1 + pad);
      const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
      o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
      resolve(o.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('الصورة مش بتفتح'));
    img.src = URL.createObjectURL(file);
  });
}

/** The office stamp and signature printed on the client statements. Owner only; stored apart from the settings. */
function SealCard() {
  const { db } = useAdmin();
  const [seal, setSealS] = useState(null);
  useEffect(() => db.watchSeal((v) => setSealS(v), () => setSealS({})), [db]);
  if (!seal) return null;
  const put = (v) => run(() => db.saveSeal({ ...seal, ...v }), 'اتحفظ');
  const pick = (k) => async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { await put({ [k]: await inkOnly(f), on: seal.on ?? true }); } catch (er) { toast(er.message || 'الصورة مش نافعة'); }
  };
  const box = (k, label) => (
    <Field label={label}><div class="row" style={{ gap: 8 }}>
      {seal[k] && <img src={seal[k]} alt={label} style={{ height: 70, maxWidth: 160, objectFit: 'contain', flex: 'none', background: '#fff', border: '1px solid var(--line)', borderRadius: 8, padding: 4 }} />}
      <input type="file" accept="image/*" onChange={pick(k)} />
      {seal[k] && <button class="btn sm fixed" onClick={() => put({ [k]: '' })}>شيل</button>}
    </div></Field>
  );
  return (
    <section class="card form">
      <h3><Icon name="stamp" />الختم والتوقيع على كشوف الحساب</h3>
      <div class="mute" style={{ fontSize: 13 }}>صوّر الختم والتوقيع على ورقة بيضا في نور كويس. البرنامج بيشيل الخلفية البيضا لوحده، وبيحطهم مكان «توقيع» في آخر كشف حساب الموكل (PDF والواتساب). الصور دي مش بتوصل لأجهزة المحامين.</div>
      <div class="f2">{box('stamp', 'ختم المكتب')}{box('sign', 'التوقيع')}</div>
      <label class="row" style={{ gap: 8 }}><input type="checkbox" checked={!!seal.on} onChange={(e) => put({ on: e.target.checked })} style={{ width: 20, minHeight: 20, flex: 'none' }} /><span>اطبع الختم والتوقيع تلقائيًا على كشوف الحساب</span></label>
    </section>
  );
}

// ---------------------------------------------------------------- office & look
function Office() {
  const { settings, db, login, lists, isOwner } = useAdmin();
  const [tr, setTr] = useState(() => ({ ...defaultTravel(lists), ...(settings.travel || {}), min: String(settings.travel?.min ?? '') }));
  const [o, setO] = useState(() => ({ name: 'مكتب مينا للاستشارات القانونية', owner: 'الأستاذ مينا مأمون جرجس', title: 'المحامي بالاستئناف العالي ومجلس الدولة', address: '54 شارع عمار بن ياسر، مصر الجديدة', phone: '', ...(settings.office || {}) }));
  const [th, setTh] = useState(() => ({ primary: '#1B3E63', ink: '#ffffff', ...(settings.theme || {}) }));
  const [lockMin, setLockMin] = useState(String(settings.security?.lockMinutes ?? 15));
  const [mo, setMo] = useState(() => ({ company: String(settings.monthly?.company ?? ''), person: String(settings.monthly?.person ?? '') }));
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
    const lm = parseInt(lockMin); const security = { lockMinutes: Number.isFinite(lm) && lm >= 0 ? lm : 15 };
    const travel = { min: parseAmount(tr.min) || 0, ana: tr.ana || '', holder: tr.holder || '' };
    if (travel.min && (!travel.ana || !travel.holder)) return toast('في قاعدة الانتقالات اختار البند واللي يتحمّل الفرق');
    const monthly = { company: parseAmount(mo.company) || 0, person: parseAmount(mo.person) || 0 };
    if (await run(() => db.saveSettings({ office: o, theme: th, security, travel, monthly }), 'اتحفظ')) await run(() => db.saveLogin({ brand: { name: o.name, logo: o.logo || '' } }));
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
      {isOwner && <SealCard />}
      <section class="card form">
        <h3><Icon name="palette" />شكل البرنامج</h3>
        <Field label="اللون الأساسي">
          <div class="row" style={{ gap: 8 }}>{THEME_COLORS.map((c) => <button key={c} class="fixed" aria-label={c} onClick={() => setTh({ ...th, primary: c })} style={{ width: 36, height: 36, borderRadius: 10, background: c, border: th.primary === c ? '3px solid var(--ink)' : '1px solid var(--line)', cursor: 'pointer' }} />)}<input type="color" value={th.primary} onInput={(e) => setTh({ ...th, primary: e.target.value })} class="fixed" style={{ width: 50, padding: 2 }} /></div>
        </Field>
        <Field label="لون الكتابة على اللون الأساسي"><div class="row" style={{ gap: 8 }}>{['#e6f5c8', '#ffffff', '#fde68a', '#e0f2fe'].map((c) => <button key={c} class="fixed" onClick={() => setTh({ ...th, ink: c })} style={{ width: 36, height: 36, borderRadius: 10, background: c, border: th.ink === c ? '3px solid var(--ink)' : '1px solid var(--line)', cursor: 'pointer' }} />)}</div></Field>
        <Field label="الوضع (على الجهاز ده)"><div class="seg">{[['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'غامق']].map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => { setM(k); setMode(k); }}>{l}</button>)}</div></Field>
        <Field label="اللغة"><LangSeg /></Field>
        <Field label="حجم الخط (على الجهاز ده)"><FontSizePick /></Field>
        <div class="mute" style={{ fontSize: 13 }}>ألوان البنود وأيقوناتها وأنواع الحركات والمحامين بتتغيّر من «القوايم والتكويد».</div>
      </section>
      <section class="card form">
        <h3><Icon name="car" />قاعدة الانتقالات (الحد الأدنى للموكل)</h3>
        <p class="mute" style={{ margin: 0, fontSize: 14 }}>أي مصروف انتقال على موكل أقل من الحد ده، بيتعمل قصاده سطر تاني على نفس الموكل بالفرق، ويتحمّله صاحب العهدة اللي تختاره. كده الموكل يتحاسب على الحد الأدنى. ده بيحصل لما تعتمد مصروف محامي، ولما تسجّل حركة بنفسك. اكتب 0 علشان تلغيها.</p>
        <div class="f2">
          <Field label="الحد الأدنى للانتقال (جنيه)"><input value={tr.min} onInput={(e) => setTr({ ...tr, min: e.target.value })} inputmode="decimal" placeholder="مثلًا 100" /></Field>
          <Field label="البند"><Combo value={tr.ana} onChange={(v) => setTr({ ...tr, ana: v })} options={lists.anas.filter((a) => !a.off)} render={(a) => <><Tile icon={a.icon} color={a.color} size={24} />{a.name}</>} /></Field>
          <Field label="الفرق يتحمّله"><Combo value={tr.holder} onChange={(v) => setTr({ ...tr, holder: v })} options={lists.holders.filter((x) => !x.off && !x.treasury)} render={(x) => <><span class="dot" style={{ background: x.color }} />{x.name}</>} /></Field>
        </div>
      </section>
      <section class="card form">
        <h3><Icon name="calendar-check" />مطالبة الموكلين بالمصاريف عند تعدّي حد معين</h3>
        <p class="mute" style={{ margin: 0, fontSize: 14 }}>التنبيه بيجيلك أول ما المصاريف اللي اتصرفت على موكل من آخر كشف اتبعتله (أو من أول السنة لو ماتبعتلوش كشف) توصل للحد بتاع نوعه، وبعد ما تبعتله الكشف بيبدأ العدّ من صفر. الموكل اللي دفع كل مصاريفه (رصيده صفر أو لصالحه) مابيتنبهش عليه. اكتب 0 علشان تلغي النوع ده.</p>
        <div class="f2">
          <Field label="حد الشركات (جنيه)"><input value={mo.company} onInput={(e) => setMo({ ...mo, company: e.target.value })} inputmode="decimal" placeholder="مثلًا 5000" /></Field>
          <Field label="حد الأشخاص (جنيه)"><input value={mo.person} onInput={(e) => setMo({ ...mo, person: e.target.value })} inputmode="decimal" placeholder="مثلًا 1500" /></Field>
          
        </div>
      </section>
      <section class="card form">
        <h3><Icon name="lock" />القفل التلقائي</h3>
        <Field label="اقفل البرنامج بعد كام دقيقة من غير استخدام" hint="بيطلب نفس باسورد الدخول (المحامي: الكود بتاعه) أو البصمة. اكتب 0 علشان تلغي القفل."><input value={lockMin} onInput={(e) => setLockMin(e.target.value)} inputmode="numeric" style={{ maxWidth: 160 }} /></Field>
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
    if (await run(() => db.saveLists(L, L.rev || 0), 'اتحفظت القوايم')) setDirty(false);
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
const genCode = newLawyerCode;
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
    const code = genCode(); const email = `${h_}.${randomFrom('abcdefghijkmnpqrstuvwxyz23456789', 6)}@${LAWYER_MAIL_DOMAIN}`;
    return run(async () => {
      const uid = await auth.createOther(email, code);
      // the old login of the same lawyer is removed (his movements stay, they're tied to his name, not his login)
      for (const u of users.filter((x) => x.h === h_ && x.role === 'lawyer')) await db.deleteUser(u.uid);
      await db.saveUser(uid, { name: hol.name, email, role: 'lawyer', perms: {}, h: h_, active: true });
      await syncLogin(h_, hol.name, email);
      setShown({ name: hol.name, code });
    });
  };
  const list = [...users].sort((a, b) => (b.active === true) - (a.active === true));
  // stopped logins of a lawyer who has another active login are leftovers of «كود جديد»
  const dupes = users.filter((u) => !u.active && u.role !== 'owner' && u.h && users.some((v) => v.active && v.h === u.h && v.uid !== u.uid));
  const cleanDupes = () => run(async () => { for (const u of dupes) await db.deleteUser(u.uid); }, `اتمسح ${dupes.length} حساب مكرر`);
  return (
    <>
      <div class="row"><button class="btn pri fixed" onClick={() => setAdd('lawyer')}><Icon name="user-plus" />محامي جديد</button><button class="btn fixed" onClick={() => setAdd('staff')}><Icon name="shield" />شريك / مدير / محاسب</button></div>
      {dupes.length > 0 && <div class="alert amber" style={{ justifyContent: 'space-between' }}><span>فيه {toArDigits(dupes.length)} حساب موقوف مكرر لمحامين ليهم حساب شغّال (من «كود جديد» قبل كده).</span><SureButton cls="btn sm fixed" onClick={cleanDupes}>امسح المكرر</SureButton></div>}
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>الاسم</th><th>الدور</th><th>الدخول</th><th>صاحب العهدة</th><th>الحالة</th><th /></tr></thead>
        <tbody>{list.map((u) => <tr key={u.uid} style={{ opacity: u.active ? 1 : 0.5 }}>
          <td>{u.name}</td>
          <td>{u.role === 'owner' ? 'صاحب البرنامج' : u.role === 'lawyer' && Object.values(u.perms || {}).some(Boolean) ? 'محامي + نائب المدير' : ROLES[u.role]?.name || 'مخصص'}</td>
          <td class="num" style={{ fontSize: 12 }}>{u.role === 'lawyer' ? 'الاسم + الكود' : u.email}</td>
          <td>{u.h ? lists.holders.find((x) => x.id === u.h)?.name : '—'}</td>
          <td>{u.active ? <span class="tag green">شغّال</span> : <span class="tag red">موقوف</span>}</td>
          <td><span class="row" style={{ gap: 4 }}>
            {u.role !== 'owner' && u.uid !== user.uid && <>
              {u.role === 'lawyer' && u.active && <button class="btn sm" onClick={() => makeLawyer(u.h)}>كود جديد</button>}
              {u.role === 'lawyer' && u.active && (Object.values(u.perms || {}).some(Boolean)
                ? <button class="btn sm" onClick={() => run(() => db.saveUser(u.uid, { perms: {} }), 'اتشالت صلاحيات النائب')}>شيل «نائب المدير»</button>
                : <SureButton cls="btn sm" armed="دوس تاني للتأكيد" onClick={() => run(() => db.saveUser(u.uid, { perms: Object.fromEntries(ROLES.deputy.perms.map((p) => [p, true])) }), 'بقى نائب المدير')}>اعمله نائب المدير</SureButton>)}
              {u.role !== 'lawyer' && <button class="btn sm" onClick={() => setEdit(u)}>الصلاحيات</button>}
              {!u.active && <SureButton cls="btn sm bad" armed="متأكد؟ مسح نهائي" onClick={() => run(() => db.deleteUser(u.uid), 'اتمسح الحساب')}>مسح</SureButton>}
              <button class="btn sm" onClick={() => run(async () => {
                await db.saveUser(u.uid, { active: !u.active });
                if (u.role === 'lawyer') {
                  await syncLogin(u.h, u.name, u.active ? '' : u.email);
                  // a stopped lawyer disappears from every lawyer list (his past movements and balance stay in the accounts)
                  if (u.h) await db.updateLists((cur) => ({ ...cur, holders: (cur.holders || []).map((x) => (x.id === u.h ? { ...x, off: !!u.active } : x)) }));
                }
              }, u.active ? 'اتوقف، ومش هيظهر في قوايم المحامين' : 'اتفعّل ورجع للقوايم')}>{u.active ? 'إيقاف' : 'تفعيل'}</button>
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
    if (await run(() => db.updateLists((cur) => ({ ...cur, holders: [...(cur.holders || []), { id, name: n, color: PALETTE[((cur.holders || []).length * 3) % PALETTE.length] }] })))) setTimeout(() => onCreate(id), 400);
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
  const [unlock, setUnlock] = useState(false);
  const [confirm, setConfirm] = useState('');
  const hasData = rows.length > 0;
  const PHRASE = 'امسح واستورد';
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
    if (hasData && confirm.trim() !== PHRASE) return toast(`اكتب «${PHRASE}» الأول`);
    if (hasData) {
      setBusy('بيعمل نسخة احتياطية كاملة من البيانات الحالية قبل ما يمسحها…');
      const ok = await run(async () => saveFile(`نسخة كاملة قبل الاستيراد ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, (await fullJson(db, isOwner)).buffer, { folder: 'نسخ احتياطية' }));
      if (!ok) { setBusy(''); return toast('النسخة الاحتياطية ما اتعملتش، فالاستيراد اتلغى'); }
    }
    setBusy('بنقل البيانات…');
    const ok = await run(() => db.importAll(prev, (p) => setBusy('بنقل البيانات… ' + p)), 'خلص النقل');
    setBusy(''); if (ok) { setPrev(null); setUnlock(false); setConfirm(''); }
  };
  if (!isOwner) return null;
  if (hasData && !first && !unlock) return (
    <section class="card form">
      <h3><Icon name="lock" />استيراد شيت الحسابات (مقفول)</h3>
      <p class="mute" style={{ margin: 0 }}>البيانات اتنقلت خلاص. إعادة الاستيراد بتمسح كل الحركات والأتعاب اللي في البرنامج وترجّع بيانات الشيت، فهي مقفولة علشان محدش يدوس عليها بالغلط.</p>
      <div><button class="btn bad" onClick={() => setUnlock(true)}>عايز أستورد تاني</button></div>
    </section>
  );
  return (
    <section class="card form" style={first ? { maxWidth: 680 } : {}}>
      <h3><Icon name="file-up" />{first ? 'أهلًا بيك! أول خطوة: انقل حسابات المكتب من الشيت' : 'استيراد شيت الحسابات'}</h3>
      <p class="mute" style={{ margin: 0 }}>اختار ملف new_app_v28.xlsm (أو أي نسخة أحدث بنفس الشكل). البرنامج هينقل الحركات كلها، والتكويد، والموكلين، والمحامين، والأتعاب ودفعاتها، وحدود التنبيهات.</p>
      {!first && rows.length > 0 && <div class="alert amber"><Icon name="triangle-exclamation-point" />الاستيراد بيمسح الحركات والأتعاب اللي في البرنامج دلوقتي ويحط مكانها اللي في الشيت.</div>}
      <input type="file" accept=".xlsm,.xlsx" onChange={pick} disabled={!!busy} />
      {busy && <div class="mute">{busy}</div>}
      {prev && <div class="list">
        <div class="alert green"><Icon name="check" />لقيت {toArDigits(prev.report.counts.rows)} حركة، و{toArDigits(prev.report.counts.entities)} موكل وشركة، و{toArDigits(prev.report.counts.holders)} أصحاب عهد، و{toArDigits(prev.report.counts.anas)} بند، و{toArDigits(prev.report.counts.fees)} اتفاق أتعاب. رصيد الخزنة: <Money v={prev.check.treasury} /></div>
        {prev.report.warnings.map((w, i) => <div key={i} class="alert amber" style={{ fontSize: 13 }}>{w}</div>)}
        {hasData && <Field label={`للتأكيد اكتب: ${PHRASE}`} hint="قبل المسح هتتعمل نسخة احتياطية كاملة من البيانات الحالية في فولدر «نسخ احتياطية»"><input value={confirm} onInput={(e) => setConfirm(e.target.value)} /></Field>}
        <button class="btn pri" onClick={go} disabled={!!busy || (hasData && confirm.trim() !== PHRASE)}>انقل البيانات</button>
      </div>}
    </section>
  );
}

function Data() {
  const A = useAdmin();
  const { rows, lists, fees, settings, phones, db, can, isOwner, idx } = A;
  const [folders, setFolders] = useState([]);
  const [last, setLast] = useState('');
  useEffect(() => { backupApi?.folders().then(setFolders); backupApi?.lastRun().then(setLast); }, []);
  const closedYears = (settings.closedYears || []).map(Number).sort();
  const years = [...new Set(rows.map((r) => +r.d.slice(0, 4)))].sort().filter((y) => !closedYears.includes(y));
  const [year, setYear] = useState(years.find((y) => y < +today().slice(0, 4)) || years[0] || +today().slice(0, 4));
  const yb = useMemo(() => allBalances(rows.filter((r) => r.d <= `${year}-12-31`), lists.officeCc), [rows, year, lists.officeCc]);
  const closeYear = () => run(() => db.saveSettings({ closedYears: [...new Set([...closedYears, +year])] }), `اتقفلت سنة ${year}`);
  const exportCarry = () => saveWorkbook([['ترحيل', sheetFromAoA([[`ترحيل الأرصدة من سنة ${year} لسنة ${+year + 1}`], [], ['رصيد الخزنة الختامي', yb.treasury], [], ['صاحب العهدة', 'الرصيد'], ...lists.holders.filter((x) => !x.treasury && yb.holders[x.id]).map((x) => [x.name, yb.holders[x.id]]), [], ['الموكل / الشركة', 'الرصيد'], ...lists.entities.filter((e) => e.id !== lists.officeCc && yb.ccs[e.id]).map((e) => [e.name, yb.ccs[e.id]])], [40, 14])]], `ترحيل ${year}.xlsx`);
  return (
    <>
      {(isOwner || can('settings')) && <PastSessionsSwitch />}
      <ImportBox />
      <section class="card form">
        <h3><Icon name="hard-drive-download" />النسخ الاحتياطي</h3>
        {isElectron ? (<>
          <p class="mute" style={{ margin: 0 }}>كل يوم أول ما تفتح البرنامج، بيتحفظ ملف إكسيل فيه كل الحسابات في الفولدرات دي. آخر نسخة: {last ? fmtDate(last) : 'لسه'}</p>
          {folders.map((f, i) => <div key={f} class="row"><span class="num" style={{ flex: 1, direction: 'ltr', textAlign: 'left' }}>{f}</span><button class="btn sm fixed bad" onClick={async () => { const n = folders.filter((_, j) => j !== i); await backupApi.setFolders(n); setFolders(n); }}>شيل</button></div>)}
          <div class="row"><button class="btn fixed" onClick={async () => { const p = await backupApi.pick(); if (p) { const n = [...new Set([...folders, p])]; await backupApi.setFolders(n); setFolders(n); } }}>+ فولدر (مثلًا فولدر OneDrive)</button>
            <button class="btn pri fixed" onClick={() => run(async () => { await runDailyBackup({ rows, lists, fees, settings, phones, db, isOwner }, true); setLast(today()); }, 'اتعملت نسخة')}>اعمل نسخة دلوقتي</button></div>
        </>) : <p class="mute" style={{ margin: 0 }}>النسخ التلقائي بيشتغل من برنامج الكمبيوتر.</p>}
        <div><button class="btn" onClick={() => saveFile(`حسابات المكتب ${today()}.xlsx`, fullWorkbook({ rows, lists, fees, phones }))}><Icon name="file-spreadsheet" />نزّل كل الحسابات إكسيل</button></div>
      </section>

      {isOwner && <RestoreBox />}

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
        <div class="row"><span class="fixed">الإصدار {appVersion}</span><span class="mute">التحديث من زرار «تحديث» اللي في الشريط فوق.</span></div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- restore from a full backup
function RestoreBox() {
  const { db, isOwner } = useAdmin();
  const [bk, setBk] = useState(null);
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState('');
  const PHRASE = 'استرجع النسخة';
  const pick = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== 'MINA MAAMOUN LAWFIRM' || !Array.isArray(j.ledger)) throw new Error('الملف ده مش نسخة كاملة من البرنامج (اختار ملف «نسخة كاملة … .json»)');
      setBk(j);
    } catch (x) { toast(x.message || 'مش قادر أقرا الملف'); }
  };
  const go = async () => {
    if (confirm.trim() !== PHRASE) return toast(`اكتب «${PHRASE}» الأول`);
    setBusy('بيعمل نسخة من البيانات الحالية قبل الاسترجاع…');
    const saved = await run(async () => saveFile(`نسخة كاملة قبل الاسترجاع ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, (await fullJson(db, isOwner)).buffer, { folder: 'نسخ احتياطية', reveal: false }));
    if (!saved) { setBusy(''); return toast('النسخة الحالية ما اتحفظتش، فالاسترجاع اتلغى'); }
    const ok = await run(() => db.restoreAll(bk, setBusy), 'اترجعت النسخة');
    setBusy(''); if (ok) { setBk(null); setConfirm(''); }
  };
  const rowsN = bk ? bk.ledger.reduce((a, m) => a + (m.rows || []).length, 0) : 0;
  return (
    <section class="card form">
      <h3><Icon name="rotate-ccw-clock" />استرجاع من نسخة احتياطية كاملة</h3>
      <p class="mute" style={{ margin: 0 }}>لو حصلت مصيبة واتمسحت بيانات، اختار ملف «نسخة كاملة … .json» من فولدر النسخ الاحتياطية. البرنامج هيحفظ نسخة من الوضع الحالي الأول، وبعدين يرجّع كل حاجة زي ما كانت وقت النسخة.</p>
      <input type="file" accept=".json" onChange={pick} disabled={!!busy} />
      {bk && <div class="list">
        <div class="alert amber"><Icon name="triangle-exclamation-point" />النسخة دي اتعملت {fmtDate(bk.at.slice(0, 10))} الساعة {bk.at.slice(11, 16)}، وفيها {toArDigits(rowsN)} حركة و{toArDigits((bk.fees || []).length)} اتفاق أتعاب{bk.pbooks ? ' ودفاترك الشخصية' : ''}. أي حاجة اتسجلت بعد الوقت ده هتتمسح.</div>
        <Field label={`للتأكيد اكتب: ${PHRASE}`}><input value={confirm} onInput={(e) => setConfirm(e.target.value)} /></Field>
        <button class="btn pri" onClick={go} disabled={!!busy || confirm.trim() !== PHRASE}>استرجع</button>
      </div>}
      {busy && <div class="mute">{busy}</div>}
    </section>
  );
}

// ---------------------------------------------------------------- audit log & recycle bin
function Audit() {
  const { db, idx, closed, can, rows } = useAdmin();
  const [items, setItems] = useState(null);
  const [f, setF] = useState('delete');
  useEffect(() => db.watchAudit(setItems, () => setItems([])), []);
  if (!items) return <Empty>جاري التحميل…</Empty>;
  const list = items.filter((x) => f === 'all' || x.action === f);
  const rowText = (r) => r ? `${fmtDate(r.d)} · ${idx.ana[r.ana]?.name || ''} · ${idx.ent[r.cc]?.name || ''} · ${idx.hol[r.h]?.name || ''} · ${r.st || ''} · ${+r.o ? 'منصرف ' + money(r.o) : 'وارد ' + money(r.i)}` : '';
  const restore = (x) => {
    if (x.kind === 'fee') return run(() => db.restoreFee(x.id, x.old), 'اترجع الاتفاق');
    const r = x.old; if (closed.has(+r.d.slice(0, 4))) return toast('السنة دي مقفولة');
    const current = rows.find((y) => y.id === r.id);
    if (current && x.action === 'delete') return toast('الحركة دي موجودة بالفعل');
    return current ? run(() => db.editRow(current, r), 'رجعت للنسخة القديمة') : run(() => db.addRow(r), 'اترجعت الحركة');
  };
  return (<>
    <div class="row"><div class="seg fixed">{[['delete', 'اللي اتمسح (سلة المهملات)'], ['edit', 'اللي اتعدّل'], ['all', 'الكل']].map(([k, l]) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}</div>
      <span class="fixed mute" style={{ fontSize: 13 }}>آخر ٣٠٠ عملية. السجل ده محدش يقدر يمسحه أو يعدّله.</span></div>
    {!list.length ? <Empty>مفيش حاجة هنا</Empty> : <div class="list">{list.map((x) => (
      <div class="card" key={x.id} style={{ display: 'grid', gap: 6 }}>
        <div class="row" style={{ justifyContent: 'space-between' }}>
          <span class="fixed"><span class={'tag ' + (x.action === 'delete' ? 'red' : 'amber')}>{x.action === 'delete' ? 'اتمسح' : 'اتعدّل'}</span> <b>{x.kind === 'fee' ? 'اتفاق أتعاب' : 'حركة'}</b> · {x.byName || 'مستخدم'} · {fmtDate(new Date(x.at).toISOString().slice(0, 10))} {new Date(x.at).toTimeString().slice(0, 5)}</span>
          {(can('ledger_edit') || x.kind === 'fee') && <button class="btn sm fixed" onClick={() => restore(x)}>{x.action === 'delete' ? 'استرجاع' : 'ارجع للقديم'}</button>}
        </div>
        {x.kind === 'fee' ? <div class="mute">{idx.ent[x.old?.cc]?.name} — {x.old?.case} — {money(x.old?.amt)}</div> : <>
          <div class="mute" style={{ fontSize: 13 }}>{x.action === 'edit' ? 'قبل: ' : ''}{rowText(x.old)}</div>
          {x.action === 'edit' && <div style={{ fontSize: 13 }}>بعد: {rowText(x.now)}</div>}
        </>}
      </div>))}</div>}
  </>);
}

/** While the old work is being entered: lawyers may record sessions that already passed, straight into the case file. */
export function PastSessionsSwitch({ compact }) {
  const { settings, db } = useAdmin();
  const on = !!settings.pastSessions;
  // closing it: every case's summary (last session, status) is worked out again from all its sessions, old ones included
  const set = (v) => run(async () => { await db.saveSettings({ pastSessions: v }); if (!v) await db.backfillSummaries(); }, v ? 'اتفتح تسجيل الجلسات القديمة للمحامين' : 'اتقفل، واتحدّث آخر جلسة وحالة كل قضية');
  if (compact) return on ? <div class="alert amber" style={{ flexWrap: 'wrap' }}><Icon name="history" /><span style={{ flex: 1 }}>تسجيل الجلسات القديمة مفتوح للمحامين. اقفله لما تخلصوا تسجيل الشغل القديم.</span><button class="btn sm" onClick={() => set(false)}>اقفله</button></div> : null;
  return (
    <section class="card form">
      <h3><Icon name="history" />تسجيل الجلسات القديمة</h3>
      <p class="mute" style={{ margin: 0 }}>الشيت القديم كان فيه آخر جلسة بس لكل قضية. افتح ده لحد ما المحامين يسجلوا الجلسات اللي فاتت: هيلاقوا في ملف كل قضية زرار «+ جلسة قديمة» يكتبوا فيه التاريخ والقرار، وبتتسجل على طول من غير اعتماد. ولما تخلصوا اقفله: الوضع يرجع زي ما هو، وآخر جلسة وحالة كل قضية بتتحسب من جديد من كل الجلسات (مرة واحدة).</p>
      <div class="row" style={{ gap: 10 }}>
        <span class={'tag ' + (on ? 'amber' : '')}>{on ? 'مفتوح دلوقتي' : 'مقفول'}</span>
        {on ? <button class="btn" onClick={() => set(false)}><Icon name="lock" />اقفله</button> : <button class="btn pri" onClick={() => set(true)}><Icon name="lock-open" />افتحه للمحامين</button>}
      </div>
    </section>
  );
}
