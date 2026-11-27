// Auth wrapper: real Firebase Auth, or a tiny fake for the offline demo/tests.
import { firebaseConfig } from '../data/firebaseConfig.js';

export async function createAuth(demo) {
  if (demo) return fakeAuth();
  const { initializeApp, getApps } = await import('firebase/app');
  const A = await import('firebase/auth');
  const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  try { await A.setPersistence(auth, A.indexedDBLocalPersistence); } catch { /* fallback to default */ }
  return {
    app,
    onChange: (cb) => A.onAuthStateChanged(auth, cb),
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    signUp: (email, pw) => A.createUserWithEmailAndPassword(auth, email, pw).then((c) => c.user),
    signOut: () => A.signOut(auth),
    /** create another account without signing the current user out */
    async createOther(email, pw) {
      const sec = getApps().find((a) => a.name === 'secondary') || initializeApp(firebaseConfig, 'secondary');
      const a2 = A.getAuth(sec);
      const c = await A.createUserWithEmailAndPassword(a2, email, pw);
      const uid = c.user.uid; await A.signOut(a2); return uid;
    },
    async changePassword(oldPw, newPw) {
      const u = auth.currentUser;
      await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, oldPw));
      await A.updatePassword(u, newPw);
    },
    resetEmail: (email) => A.sendPasswordResetEmail(auth, email),
  };
}

function fakeAuth() {
  const users = JSON.parse(localStorage.getItem('demo.users') || '{}');
  let cur = null; const subs = new Set();
  const save = () => localStorage.setItem('demo.users', JSON.stringify(users));
  const emit = () => subs.forEach((f) => f(cur));
  const err = (code) => Object.assign(new Error(code), { code });
  const sess = sessionStorage.getItem('demo.cur'); if (sess && users[sess]) cur = { uid: users[sess].uid, email: sess };
  return {
    onChange: (cb) => { subs.add(cb); setTimeout(() => cb(cur)); return () => subs.delete(cb); },
    async signIn(email, pw) { const u = users[email]; if (!u || u.pw !== pw) throw err('auth/invalid-credential'); cur = { uid: u.uid, email }; sessionStorage.setItem('demo.cur', email); emit(); },
    async signUp(email, pw) { if (users[email]) throw err('auth/email-already-in-use'); users[email] = { uid: 'u' + Math.random().toString(36).slice(2, 9), pw }; save(); await this.signIn(email, pw); return cur; },
    async signOut() { cur = null; sessionStorage.removeItem('demo.cur'); emit(); },
    async createOther(email, pw) { if (users[email]) throw err('auth/email-already-in-use'); users[email] = { uid: 'u' + Math.random().toString(36).slice(2, 9), pw }; save(); return users[email].uid; },
    async changePassword(o, n) { const u = users[cur.email]; if (u.pw !== o) throw err('auth/wrong-password'); u.pw = n; save(); },
    async resetEmail() {},
  };
}

export async function createFirestore(demo) {
  if (demo) {
    const { createFakeFirestore } = await import('../data/fakeFirestore.js');
    const f = createFakeFirestore();
    // persist demo data across reloads
    try { const s = JSON.parse(localStorage.getItem('demo.store') || '{}'); for (const k in s) f.fs.store.set(k, s[k]); } catch { /* ignore */ }
    setInterval(() => { try { localStorage.setItem('demo.store', JSON.stringify(Object.fromEntries(f.fs.store))); } catch { /* quota */ } }, 2000);
    return f;
  }
  const { initializeApp, getApps } = await import('firebase/app');
  const F = await import('firebase/firestore');
  const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
  let fs;
  try { fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch { fs = F.getFirestore(app); }
  return { F, fs };
}
