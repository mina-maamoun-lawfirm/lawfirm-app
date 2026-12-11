// Entry of the clients' phone app (a second build of this project: client.html).
import { h, render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { installDigits } from '../ui/digits.js';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import './base.css';
import './client.css';
import { createAuth, createFirestore } from '../ui/auth.js';
import { createDb } from '../data/db.js';
import { appVersion } from '../ui/platform.js';
import { useInbox } from '../ui/Inbox.jsx';
import { applyFont } from '../ui/FontSize.jsx';
applyFont();
import { ClientView } from './ClientView.jsx';
import { ClientLogin } from './ClientLogin.jsx';
import { scheduleReminders, announceChanges } from './notify.js';
import { findClientUpdate } from './update.js';
installDigits();

const demo = new URLSearchParams(location.search).has('demo');
const Load = ({ children }) => <div class="cl-load">{children || 'جارٍ التحميل…'}</div>;

function Root() {
  const [svc, setSvc] = useState(null);
  const [user, setUser] = useState(undefined);
  const [me, setMe] = useState(undefined); // portalUsers/{uid}
  const [data, setData] = useState(undefined); // portal/{cc}
  const [brand, setBrand] = useState(null);
  const [update, setUpdate] = useState(null);

  useEffect(() => {
    (async () => {
      const [auth, { F, fs }] = await Promise.all([createAuth(demo), createFirestore(demo)]);
      const db = createDb(F, fs);
      if (demo) window.__demo = { db, fs };
      setSvc({ auth, db });
      auth.onChange((u) => setUser(u || null));
      db.watchLogin((l) => setBrand(l?.brand || null), () => {});
    })().catch((e) => { console.error(e); setUser(null); });
  }, []);

  useEffect(() => {
    if (!svc || !user) { setMe(undefined); return; }
    return svc.db.watchPortalMine(user.uid, (u) => setMe(u || null), () => setMe(null));
  }, [svc, user]);

  const inbox = useInbox(svc?.db, user && me && me.on !== false ? user.uid : '');
  const cc = me && me.on !== false ? me.cc : '';
  useEffect(() => {
    if (!svc || !cc) { setData(undefined); return; }
    return svc.db.watchPortal(cc, (d) => setData(d || null), () => setData(null));
  }, [svc, cc]);

  useEffect(() => { if (data) { announceChanges(data); scheduleReminders(data); } }, [data]);
  useEffect(() => { if (user) findClientUpdate().then(setUpdate); }, [!!user]);

  if (!svc || user === undefined) return <Load />;
  if (!user) return <ClientLogin auth={svc.auth} brand={brand} />;
  if (me === undefined) return <Load />;
  if (!me || me.on === false) {
    return (
      <div class="cl-login"><div class="brand"><h1>الحساب غير مفعّل</h1><div>تواصل مع المكتب لتفعيل حسابك.</div></div>
        <form onSubmit={(e) => { e.preventDefault(); svc.auth.signOut(); }}><button class="go">رجوع</button></form></div>
    );
  }
  if (data === undefined) return <Load />;
  return <ClientView inbox={inbox} data={data} name={me.name} logo={brand?.logo} update={update} version={appVersion} onCheckUpdate={() => findClientUpdate().then((u) => { setUpdate(u); return u; })}
    onSignOut={() => svc.auth.signOut()} onPassword={(o, n) => svc.auth.changePassword(o, n)} />;
}

render(<Root />, document.getElementById('app'));
