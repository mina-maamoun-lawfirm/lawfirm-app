import { h, render } from 'preact';
import { WeakCodeGate } from './ui/WeakCode.jsx';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { installDigits } from './ui/digits.js';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource/amiri/400.css';
import '@fontsource/amiri/700.css';
import '@fontsource/readex-pro/500.css';
import '@fontsource/readex-pro/700.css';
import './ui/styles.css';
import { createAuth, createFirestore } from './ui/auth.js';
import { createDb } from './data/db.js';
import { Ctx, toast } from './ui/kit.jsx';
import { makeIndex } from './core/lists.js';
import { Login, Setup } from './ui/Login.jsx';
import { AdminApp } from './ui/admin/AdminApp.jsx';
import { LawyerApp } from './ui/lawyer/LawyerApp.jsx';
import { PartnerApp } from './ui/partner/PartnerApp.jsx';
import { applyTheme } from './ui/theme.js';
import { LockGate } from './ui/LockGate.jsx';
import { applyPending, markGood } from './ui/ota.js';
import { startUpdates } from './ui/updates.jsx';
import { startBack } from './ui/back.js';
startBack();
import { getLang, startEnglish } from './ui/i18n.jsx';
installDigits();

const demo = new URLSearchParams(location.search).has('demo');

function Root() {
  const [svc, setSvc] = useState(null);
  const [user, setUser] = useState(undefined);
  const [owner, setOwner] = useState(undefined);
  const [me, setMe] = useState(undefined);
  const [partnerMe, setPartnerMe] = useState(undefined); // a partner office's login (partnerUsers/{uid}), else null
  const [lists, setLists] = useState(null);
  const [settings, setSettings] = useState({});
  const [login, setLogin] = useState({ lawyers: [] });

  useEffect(() => {
    (async () => {
      const [auth, { F, fs }] = await Promise.all([createAuth(demo), createFirestore(demo)]);
      const db = createDb(F, fs);
      if (demo) window.__demo = { db, fs }; // offline demo only: lets tests seed data
      setSvc({ auth, db, F, fs });
      let tried = false;
      auth.onChange(async (u) => {
        if (!u && !tried) { tried = true; if (await auth.autoSignIn()) return; }
        setUser(u || null);
      });
      db.watchOwner(setOwner, () => setOwner(null));
      db.watchLogin(setLogin, () => {});
    })().catch((e) => { console.error(e); toast('مش قادر أشغّل البرنامج: ' + e.message); });
  }, []);

  // per-user subscriptions
  useEffect(() => {
    if (!svc || !user) { setMe(user === null ? null : undefined); setPartnerMe(user === null ? null : undefined); return; }
    const offs = [
      svc.db.watchUser(user.uid, (u) => setMe(u || null), () => setMe(null)),
      svc.db.watchPartnerMine(user.uid, (u) => setPartnerMe(u || null), () => setPartnerMe(null)),
      svc.db.watchLists((l) => setLists(l), () => {}),
      // _ok: the settings arrived (screens that must not guess before then — which sessions to read — wait for it)
      svc.db.watchSettings((s) => setSettings({ ...(s || {}), _ok: true }), () => setSettings((x) => ({ ...x, _ok: true }))),
    ];
    return () => offs.forEach((f) => f && f());
  }, [svc, user]);

  useEffect(() => applyTheme(settings.theme), [settings.theme]);
  const [view, setViewS] = useState(() => localStorage.getItem('lf.view') || 'lawyer');
  const switchView = (v) => { try { localStorage.setItem('lf.view', v); } catch { /* ignore */ } setViewS(v); };

  const isOwner = !!(user && owner && owner.uid === user.uid);
  const can = useMemo(() => (p) => isOwner || !!(me?.active && me?.perms?.[p]), [isOwner, me]);
  const idx = useMemo(() => makeIndex(lists || {}), [lists]);
  const ctx = svc && { ...svc, demo, user, me, owner, isOwner, can, switchView, lists: lists || { entities: [], dirs: [], anas: [], holders: [], officeCc: '' }, idx, settings, login };

  if (!svc || user === undefined || owner === undefined) return <div class="login"><div style={{ color: 'var(--p-ink)' }}>جاري التحميل…</div></div>;
  if (!owner && !user) return <Ctx.Provider value={ctx}><Setup /></Ctx.Provider>;
  if (!user) return <Ctx.Provider value={ctx}><Login /></Ctx.Provider>;
  if (!owner) return <Ctx.Provider value={ctx}><Setup signedIn /></Ctx.Provider>;
  if (me === undefined) return <div class="login"><div style={{ color: 'var(--p-ink)' }}>جاري التحميل…</div></div>;
  const staff = isOwner || (me?.active && Object.values(me.perms || {}).some(Boolean));
  // a lawyer who is also the deputy works in his lawyer screens and can switch to the office screens
  const deputy = !isOwner && me?.role === 'lawyer' && me.h && staff;
  if (deputy && view !== 'admin') return <Ctx.Provider value={{ ...ctx, deputy: true }}><LockGate><LawyerApp /></LockGate></Ctx.Provider>;
  if (staff) return <Ctx.Provider value={{ ...ctx, deputy }}><LockGate><AdminApp />{deputy && <WeakCodeGate />}</LockGate></Ctx.Provider>;
  if (me?.active && me.h) return <Ctx.Provider value={ctx}><LockGate><LawyerApp /></LockGate></Ctx.Provider>;
  // a partner office: its own screens, reading only the copy the office writes for it
  if (!me && partnerMe === undefined) return <div class="login"><div style={{ color: 'var(--p-ink)' }}>جاري التحميل…</div></div>;
  if (!me && partnerMe?.on !== false && partnerMe?.pid) return <Ctx.Provider value={ctx}><PartnerApp pid={partnerMe.pid} /></Ctx.Provider>;
  return (
    <div class="login"><div class="box" style={{ textAlign: 'center' }}>
      <h2>الحساب ده موقوف أو مالوش صلاحيات</h2>
      <p class="mute">كلّم الأستاذ مينا علشان يفعّله.</p>
      <button class="btn" onClick={() => svc.auth.signOut()}>خروج</button>
    </div></div>
  );
}

// phone: if a newer version was downloaded last time, switch to it before drawing anything
(getLang() === 'en' ? startEnglish().catch(() => {}) : Promise.resolve()).then(applyPending).then((switched) => {
  if (switched) return; // the screen reloads from the new version
  render(<Root />, document.getElementById('app'));
  setTimeout(() => markGood().catch(() => {}).then(startUpdates), 5000);
}).catch(() => render(<Root />, document.getElementById('app')));
