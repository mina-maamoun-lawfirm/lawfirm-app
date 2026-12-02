// «تطبيق الموكلين»: the office side of the clients' phone app.
// The office opens a login (code + password) for a client, chooses which of his cases he may see, publishes the
// decisions held back (judgments, strike-outs…) once the lawyer has talked to him, and can preview what he sees.
import { h } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useAdmin, Top } from './AdminApp.jsx';
import { Icon, Modal, Field, Combo, Empty, run, toast, SureButton } from '../kit.jsx';
import { fmtDate, toArDigits } from '../format.js';
import { openWhatsApp } from './Clients.jsx';
import { syncPortal } from './portalSync.js';
import { ClientPreview } from '../../client/Preview.jsx';
import { CLIENT_MAIL_DOMAIN, CLIENT_APK_URL } from '../../data/firebaseConfig.js';
import { clientEmail, genClientCode, genClientPassword, loginMessage, portalCases, heldDecisions } from '../../core/portal.js';
import { caseTitle } from '../../core/cases.js';

const num = (n) => toArDigits(n);
const copy = (t, ok = 'اتنسخ') => { try { navigator.clipboard.writeText(t); toast(ok); } catch { toast('مقدرتش أنسخ'); } };

export function Portal() {
  const A = useAdmin();
  const { portalUsers = [], lists, cases, sessions } = A;
  const [add, setAdd] = useState(false);
  const [open, setOpen] = useState(null); // uid of the account being managed
  const [shown, setShown] = useState(null); // {name, code, password, phone} right after a login is made
  const ent = (id) => lists.entities.find((e) => e.id === id);
  const rows = useMemo(() => portalUsers.map((u) => ({
    u, e: ent(u.cc),
    vis: portalCases(ent(u.cc), cases).filter((c) => c.portal === true).length,
    held: heldDecisions({ id: u.cc }, cases, sessions).length,
  })).sort((a, b) => (b.u.on !== false) - (a.u.on !== false) || (a.e?.name || '').localeCompare(b.e?.name || '', 'ar')), [portalUsers, cases, sessions, lists.entities]);
  const link = CLIENT_APK_URL;

  return (
    <>
      <Top title="تطبيق الموكلين">
        <button class="btn pri fixed" onClick={() => setAdd(true)}><Icon name="user-plus" />فتح حساب لموكل</button>
      </Top>
      <div class="page">
        <div class="card">
          <div class="row" style={{ alignItems: 'center' }}>
            <div><b>رابط تحميل التطبيق للموكلين</b><div class="mute" style={{ fontSize: 13, direction: 'ltr', textAlign: 'right' }}>{link}</div></div>
            <button class="btn fixed" onClick={() => copy(link, 'اتنسخ الرابط')}><Icon name="copy" />نسخ الرابط</button>
          </div>
          <p class="mute" style={{ marginBottom: 0 }}>الموكل بيشوف بس القضايا اللي تعلّمها «ظاهرة»، وملاحظاتك الداخلية ما بتتبعتش خالص. الحكم والشطب والوقف بيتحجزوا لحد ما تنشرهم بإيدك.</p>
        </div>
        {!rows.length ? <Empty>لسه ما فتحتش حساب لأي موكل. دوس «فتح حساب لموكل».</Empty> : (
          <div class="card">
            {rows.map(({ u, e, vis, held }) => (
              <div key={u.uid} class="act" style={{ cursor: 'pointer' }} onClick={() => setOpen(u.uid)}>
                <div class="grow" style={{ flex: 1, minWidth: 0 }}>
                  <b>{e?.name || u.name || 'موكل محذوف'}</b>
                  <div class="mute" style={{ fontSize: 13 }}>كود الدخول {num(u.code)} · {num(vis)} قضية ظاهرة{u.at ? ` · آخر تحديث ${fmtDate(new Date(u.at).toISOString().slice(0, 10))}` : ''}</div>
                </div>
                {held > 0 && <span class="tag amber">{num(held)} قرار محجوز</span>}
                <span class={'tag ' + (u.on === false ? 'red' : 'green')}>{u.on === false ? 'موقوف' : 'شغال'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {add && <AddAccount onClose={() => setAdd(false)} onMade={(m) => { setAdd(false); setShown(m); }} />}
      {shown && <LoginCard m={shown} onClose={() => setShown(null)} />}
      {open && portalUsers.find((u) => u.uid === open) && <Manage uid={open} onClose={() => setOpen(null)} onNew={(m) => { setOpen(null); setShown(m); }} />}
    </>
  );
}

/** Opens a login for a client: a six-digit code and a short password; the old login of the same client stops. */
async function makeLogin(A, e, keep) {
  const { auth, db, portalUsers = [] } = A;
  let code = '', password = '', uid = '';
  for (let i = 0; i < 6 && !uid; i++) {
    code = genClientCode(); password = genClientPassword();
    try { uid = await auth.createOther(clientEmail(code, CLIENT_MAIL_DOMAIN), password); }
    catch (err) { if (!String(err?.code || '').includes('email-already-in-use')) throw err; }
  }
  if (!uid) throw new Error('مقدرتش أعمل كود جديد، جرّب تاني');
  const old = portalUsers.filter((x) => x.cc === e.id);
  await db.savePortalUser(uid, { cc: e.id, name: e.name, code, on: true, fin: keep?.fin ?? true, at: Date.now() });
  for (const x of old) await db.deletePortalUser(x.uid);
  await syncPortal({ ...A, portalUsers: [{ uid, cc: e.id, on: true, fin: keep?.fin ?? true }] }, { only: e.id, force: true }).catch(() => {});
  return { name: e.name, code, password, phone: A.phones?.[e.id] || '' };
}

function AddAccount({ onClose, onMade }) {
  const A = useAdmin();
  const { lists, portalUsers = [] } = A;
  const [cc, setCc] = useState('');
  const have = new Set(portalUsers.map((u) => u.cc));
  const opts = lists.entities.filter((e) => e.type !== 'office' && !e.off && !have.has(e.id));
  const go = async () => {
    const e = lists.entities.find((x) => x.id === cc); if (!e) return toast('اختار الموكل');
    const m = await run(() => makeLogin(A, e));
    if (m) onMade(m);
  };
  return (
    <Modal title="فتح حساب لموكل" onClose={onClose}>
      <Field label="الموكل" hint="الأفراد والشركات من قايمة الموكلين"><Combo value={cc} onChange={setCc} options={opts} placeholder="ابحث باسم الموكل" /></Field>
      <p class="mute">هيتعمل له كود دخول وكلمة سر، وتبعتهم له برسالة. القضايا ما بتظهرش له غير لما تعلّمها بعد كده.</p>
      <div class="row"><button class="btn pri" onClick={go}><Icon name="key-round" />افتح الحساب</button><button class="btn" onClick={onClose}>إلغاء</button></div>
    </Modal>
  );
}

function LoginCard({ m, onClose }) {
  const { settings } = useAdmin();
  const text = loginMessage({ name: m.name, code: m.code, password: m.password, office: settings.office?.name, link: CLIENT_APK_URL });
  return (
    <Modal title="بيانات دخول الموكل" onClose={onClose}>
      <p class="mute">كلمة السر بتظهر هنا مرة واحدة بس. ابعتها للموكل دلوقتى.</p>
      <pre class="card" style={{ whiteSpace: 'pre-wrap', direction: 'rtl', margin: 0 }}>{text}</pre>
      <div class="row" style={{ marginTop: 10 }}>
        <button class="btn pri" onClick={() => openWhatsApp(m.phone, text)}><Icon name="message-circle" />واتساب</button>
        <button class="btn" onClick={() => copy(text, 'اتنسخت الرسالة')}><Icon name="copy" />نسخ الرسالة</button>
        <button class="btn" onClick={onClose}>تمام</button>
      </div>
    </Modal>
  );
}

function Manage({ uid, onClose, onNew }) {
  const A = useAdmin();
  const { portalUsers = [], lists, cases, sessions, db } = A;
  const u = portalUsers.find((x) => x.uid === uid);
  const e = lists.entities.find((x) => x.id === u.cc) || { id: u.cc, name: u.name };
  const mine = portalCases(e, cases);
  const held = heldDecisions(e, cases, sessions);
  const [prev, setPrev] = useState(false);
  const flag = (c) => run(() => db.saveCase({ ...c, portal: c.portal !== true }));
  const decide = (s, pub) => run(() => db.saveSession({ ...s, pub }), pub ? 'اتنشر للموكل' : 'اتخفى عن الموكل');
  const upd = (v, msg) => run(() => db.savePortalUser(uid, v), msg);
  const sync = () => run(async () => { await syncPortal(A, { only: u.cc, force: true }); }, 'اتحدّثت نسخة الموكل');
  const fresh = async () => { const m = await run(() => makeLogin(A, e, u)); if (m) onNew(m); };
  const remove = () => run(async () => { await db.deletePortalUser(uid); await db.deletePortal(u.cc).catch(() => {}); onClose(); }, 'اتمسح حساب الموكل');
  return (
    <Modal title={e.name} onClose={onClose} wide>
      <div class="row" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span class="tag fixed">كود الدخول {num(u.code)}</span>
        <span class={'tag fixed ' + (u.on === false ? 'red' : 'green')}>{u.on === false ? 'موقوف' : 'شغال'}</span>
        <div style={{ flex: 1 }} />
        <button class="btn sm" onClick={() => setPrev(true)}><Icon name="eye" />إزاى بيشوف</button>
        <button class="btn sm" onClick={sync}><Icon name="refresh-cw" />تحديث نسخته دلوقتى</button>
      </div>

      {held.length > 0 && (
        <div class="card" style={{ marginTop: 12 }}>
          <b>قرارات محجوزة ما اتنشرتش للموكل</b>
          <p class="mute" style={{ margin: '4px 0 8px' }}>كلّم الموكل الأول، وبعدين انشر القرار. لحد وقتها هو بيشوف «سيتواصل معك المكتب بنتيجة الجلسة».</p>
          {held.map(({ c, s }) => (
            <div class="act" key={s.id}>
              <div class="grow" style={{ flex: 1, minWidth: 0 }}><b>{caseTitle(c)}</b><div class="mute" style={{ fontSize: 13 }}>جلسة {fmtDate(s.d)} · {s.decision}</div></div>
              <button class="btn sm pri" onClick={() => decide(s, true)}>انشر للموكل</button>
              <button class="btn sm" onClick={() => decide(s, false)}>اخفيه</button>
            </div>
          ))}
        </div>
      )}

      <div class="card" style={{ marginTop: 12 }}>
        <b>القضايا اللي يشوفها الموكل</b>
        {!mine.length ? <Empty>مفيش قضايا متسجلة على الموكل ده.</Empty> : mine.map((c) => (
          <label class="act" key={c.id} style={{ cursor: 'pointer', gap: 12 }}>
            <input type="checkbox" checked={c.portal === true} onChange={() => flag(c)} style={{ width: 20, minHeight: 20, flex: 'none' }} />
            <div class="grow" style={{ flex: 1, minWidth: 0 }}><b>{caseTitle(c)}</b><div class="mute" style={{ fontSize: 13 }}>{[c.court, c.opponent && 'ضد ' + c.opponent].filter(Boolean).join(' · ')}</div></div>
          </label>
        ))}
        <label class="act" style={{ cursor: 'pointer', gap: 12, borderTop: '1px solid var(--line)', marginTop: 6 }}>
          <input type="checkbox" style={{ width: 20, minHeight: 20, flex: 'none' }} checked={u.fin !== false} onChange={(ev) => upd({ fin: ev.target.checked }, ev.target.checked ? 'هيشوف حسابه المالي' : 'اتخفى الحساب المالي')} />
          <div class="grow" style={{ flex: 1, minWidth: 0 }}><b>يشوف حسابه المالي</b><div class="mute" style={{ fontSize: 13 }}>الأتعاب المتفق عليها والمسدد والمتبقي والأقساط</div></div>
        </label>
      </div>

      <div class="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
        <SureButton cls="btn" armed="متأكد؟ الكود القديم هيقف" onClick={fresh}><Icon name="key-round" />كود وكلمة سر جديدين</SureButton>
        <button class="btn" onClick={() => upd({ on: u.on === false }, u.on === false ? 'اتفعّل' : 'اتوقف')}>{u.on === false ? 'تشغيل الحساب' : 'إيقاف الحساب'}</button>
        <SureButton armed="متأكد؟ مسح نهائي" onClick={remove}>مسح الحساب</SureButton>
        <div style={{ flex: 1 }} />
        <button class="btn" onClick={onClose}>قفل</button>
      </div>
      {prev && <ClientPreview A={A} ent={e} u={u} onClose={() => setPrev(false)} />}
    </Modal>
  );
}
