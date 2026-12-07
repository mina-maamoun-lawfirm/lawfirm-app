// Auth wrapper: real Firebase Auth, or a tiny fake for the offline demo/tests.
import { firebaseConfig } from '../data/firebaseConfig.js';

// The idle lock asks for the same password used to sign in. A salted hash of it is kept on this device
// so the lock opens offline too; the password itself is never stored here.
// The hash is slow on purpose (PBKDF2, many rounds) so a copy of it can't be turned back into the code quickly.
import { localHash, checkLocalHash } from '../core/pwhash.js';
async function keepPw(uid, pw) { try { localStorage.setItem('lf.pw.' + uid, JSON.stringify(await localHash(pw))); } catch { /* ignore */ } }
async function checkLocal(uid, pw) {
  try {
    const v = JSON.parse(localStorage.getItem('lf.pw.' + uid) || 'null'); if (!v) return null;
    const ok = await checkLocalHash(v, pw);
    if (ok && !v.v) await keepPw(uid, pw); // an old quick hash: replace it with the slow one
    return ok;
  } catch { return null; }
}
// a lawyer still on an old short code is asked to change it before he goes on (see WeakCode.jsx)
import { weakKey } from '../core/secure.js';
function markWeak(uid, pw) { try { if (/^\d+$/.test(pw) && pw.length < 8) localStorage.setItem(weakKey(uid), '1'); else localStorage.removeItem(weakKey(uid)); } catch { /* ignore */ } }
const fresh = () => { try { sessionStorage.setItem('lf.fresh', '1'); } catch { /* ignore */ } };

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
    async signIn(email, pw, remember = true) {
      try { await A.setPersistence(auth, remember ? A.indexedDBLocalPersistence : A.browserSessionPersistence); } catch { /* keep default */ }
      const c = await A.signInWithEmailAndPassword(auth, email, pw);
      await keepPw(c.user.uid, pw); markWeak(c.user.uid, pw); fresh();
      const E = window.lawfirm;
      if (E?.saveLogin) { if (remember) await E.saveLogin({ email, pw }); else await E.clearLogin(); }
      return c;
    },
    /** desktop: sign in again with the encrypted login saved on this PC, if the session was lost */
    async autoSignIn() {
      const E = window.lawfirm; if (!E?.loadLogin) return false;
      const c = await E.loadLogin(); if (!c?.email || !c?.pw) return false;
      try { const r = await A.signInWithEmailAndPassword(auth, c.email, c.pw); await keepPw(r.user.uid, c.pw); return true; } catch { return false; }
    },
    signUp: (email, pw) => A.createUserWithEmailAndPassword(auth, email, pw).then((c) => c.user),
    signOut: async () => { try { await window.lawfirm?.clearLogin?.(); } catch { /* ignore */ } return A.signOut(auth); },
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
      await keepPw(u.uid, newPw); markWeak(u.uid, newPw);
    },
    /** idle lock: the sign-in password; checked on the device, or online if this device has no copy yet */
    async verifyPassword(pw) {
      const u = auth.currentUser; if (!u) return false;
      const local = await checkLocal(u.uid, pw);
      if (local !== null) { if (local) markWeak(u.uid, pw); return local; }
      try { await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, pw)); await keepPw(u.uid, pw); markWeak(u.uid, pw); return true; }
      catch (e) { if (e?.code === 'auth/network-request-failed') throw e; return false; }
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
    async autoSignIn() { return false; },
    async signIn(email, pw) { const u = users[email]; if (!u || u.pw !== pw) throw err('auth/invalid-credential'); cur = { uid: u.uid, email }; sessionStorage.setItem('demo.cur', email); markWeak(u.uid, pw); fresh(); emit(); },
    async verifyPassword(pw) { return !!cur && users[cur.email]?.pw === pw; },
    async signUp(email, pw) { if (users[email]) throw err('auth/email-already-in-use'); users[email] = { uid: 'u' + Math.random().toString(36).slice(2, 9), pw }; save(); await this.signIn(email, pw); return cur; },
    async signOut() { cur = null; sessionStorage.removeItem('demo.cur'); emit(); },
    async createOther(email, pw) { if (users[email]) throw err('auth/email-already-in-use'); users[email] = { uid: 'u' + Math.random().toString(36).slice(2, 9), pw }; save(); return users[email].uid; },
    async changePassword(o, n) { const u = users[cur.email]; if (u.pw !== o) throw err('auth/wrong-password'); u.pw = n; save(); markWeak(cur.uid, n); },
    async resetEmail() {},
  };
}

export async function createFirestore(demo) {
  if (demo) {
    const { createFakeFirestore } = await import('../data/fakeFirestore.js');
    const f = createFakeFirestore();
    // load tests hand a big data set in before the app starts (too big to keep in localStorage)
    if (window.__demoSeed) { for (const k in window.__demoSeed) f.fs.store.set(k, window.__demoSeed[k]); return f; }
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
