// Firestore security rules, run against the Firestore emulator (CI job «Security rules»):
//   npx firebase emulators:exec --only firestore --project demo-lawfirm "npx vitest run -c vitest.rules.config.js"
import { test, beforeAll, afterAll, beforeEach, describe } from 'vitest';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, collection, getDocs } from 'firebase/firestore';

let env;
const cairo = (ms = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + ms));
const DAY = 86400000;

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lawfirm', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') } });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore(); const put = (p, v) => setDoc(doc(db, p), v);
    await put('config/owner', { uid: 'owner' });
    await put('users/owner', { role: 'owner', active: true, h: 'h0' });
    await put('users/law1', { role: 'lawyer', active: true, h: 'h1', perms: {} });
    await put('users/law2', { role: 'lawyer', active: true, h: 'h2', perms: {} });
    await put('users/gone', { role: 'lawyer', active: false, h: 'h3', perms: {} });
    await put('config/settings', { closedYears: [2025] });
    await put('config/lists', { entities: [] });
    await put('public/login', { lawyers: [] });
    await put('ledger/2026-01', { rows: [] });
    await put('fees/f1', { cc: 'c1' });
    await put('staff/h1', { salary: 5000 });
    await put('companies/co1', { name: 'x' });
    await put('cases/k1', { cc: 'c1', lawyers: ['h1'] });
    await put('sessions/s1', { caseId: 'k1', h: 'h1', d: '2026-12-01', status: 'upcoming' });
    await put('requests/r2', { uid: 'law2', h: 'h2', type: 'exp', status: 'pending', amt: 10, d: '2026-12-01', cc: 'c1', ana: 'a', dir: 'd' });
    await put('requests/r1done', { uid: 'law1', h: 'h1', type: 'exp', status: 'approved', amt: 10, d: '2026-12-01', cc: 'c1', ana: 'a', dir: 'd' });
    await put('audit/a1', { by: 'owner' });
    await put('portalUsers/cli1', { cc: 'c1', on: true });
    await put('portalUsers/cliOff', { cc: 'c2', on: false });
    await put('portal/c1', { cases: [] });
    await put('portal/c2', { cases: [] });
  });
});

const as = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const req = (o = {}) => ({ uid: 'law1', h: 'h1', type: 'exp', d: '2026-12-01', cc: 'c1', ana: 'a', dir: 'd', st: 'x', amt: 100, status: 'pending', ts: 1, ...o });

describe('people who are not signed in, or signed in without a profile', () => {
  test('see only the sign-in data', async () => {
    for (const uid of [null, 'stranger']) {
      const db = as(uid);
      await assertSucceeds(getDoc(doc(db, 'public/login')));
      for (const p of ['ledger/2026-01', 'cases/k1', 'config/lists', 'users/law1', 'fees/f1', 'portal/c1', 'requests/r2', 'config/settings', 'staff/h1'])
        await assertFails(getDoc(doc(db, p)));
    }
  });
  test('cannot make themselves the owner or a lawyer', async () => {
    const db = as('stranger');
    await assertFails(setDoc(doc(db, 'config/owner'), { uid: 'stranger' }));
    await assertFails(setDoc(doc(db, 'users/stranger'), { role: 'owner', active: true, h: 'hx', perms: { users: true } }));
  });
});

describe('a lawyer', () => {
  test('cannot give himself permissions or change his profile', async () => {
    const db = as('law1');
    await assertFails(updateDoc(doc(db, 'users/law1'), { perms: { ledger_view: true } }));
    await assertFails(updateDoc(doc(db, 'users/law1'), { h: 'h2' }));
    await assertFails(setDoc(doc(db, 'users/law9'), { role: 'lawyer', active: true, h: 'h9' }));
    await assertFails(setDoc(doc(db, 'public/login'), { lawyers: [{ h: 'h1', email: 'evil@x' }] }));
  });
  test('cannot read the office\'s money, salaries, companies or audit', async () => {
    const db = as('law1');
    for (const p of ['ledger/2026-01', 'fees/f1', 'staff/h1', 'companies/co1', 'audit/a1', 'requests/r2', 'portal/c1', 'users/law2'])
      await assertFails(getDoc(doc(db, p)));
    await assertFails(setDoc(doc(db, 'ledger/2026-02'), { rows: [] }));
  });
  test('reads cases (all lawyers do) but changes nothing in them', async () => {
    const db = as('law1');
    await assertSucceeds(getDoc(doc(db, 'cases/k1')));
    await assertFails(updateDoc(doc(db, 'cases/k1'), { cc: 'c2' }));
    await assertFails(updateDoc(doc(db, 'sessions/s1'), { caseId: 'k2' }));
    await assertSucceeds(updateDoc(doc(db, 'sessions/s1'), { decision: 'تأجيل', status: 'done' }));
    await assertFails(deleteDoc(doc(db, 'sessions/s1')));
  });
  test('money requests: only his own, pending, sane amount, known fields', async () => {
    const db = as('law1');
    await assertSucceeds(setDoc(doc(db, 'requests/ok'), req()));
    await assertFails(setDoc(doc(db, 'requests/a'), req({ status: 'approved' })));
    await assertFails(setDoc(doc(db, 'requests/b'), req({ h: 'h2' })));
    await assertFails(setDoc(doc(db, 'requests/c'), req({ uid: 'law2' })));
    await assertFails(setDoc(doc(db, 'requests/d'), req({ amt: -5 })));
    await assertFails(setDoc(doc(db, 'requests/e'), req({ amt: 5000000 })));
    await assertFails(setDoc(doc(db, 'requests/f'), req({ approvedBy: 'owner' })));
    await assertFails(updateDoc(doc(db, 'requests/r1done'), { amt: 999 })); // approved: no more changes
    await assertFails(deleteDoc(doc(db, 'requests/r1done')));
  });
  test('attendance only for today (Cairo), with the server\'s time', async () => {
    const db = as('law1'); const d = cairo();
    const ci = (day, extra = {}) => setDoc(doc(db, `att/law1_${day}`), { uid: 'law1', h: 'h1', d: day, at: serverTimestamp(), place: 'office', ...extra });
    await assertFails(ci(cairo(-3 * DAY))); // a day that passed
    await assertFails(ci(cairo(2 * DAY))); // a day that hasn't come
    await assertFails(ci('2026-13-45'));
    await assertFails(setDoc(doc(db, `att/law1_${d}`), { uid: 'law1', h: 'h1', d, at: new Date(Date.now() - 5 * 3600000) })); // own clock
    await assertFails(setDoc(doc(db, `att/law2_${d}`), { uid: 'law2', h: 'h2', d, at: serverTimestamp() })); // for a colleague
    await assertSucceeds(ci(d));
    await assertFails(updateDoc(doc(db, `att/law1_${d}`), { place: 'court' })); // once written, only payroll changes it
    const co = (day) => setDoc(doc(db, `attout/law1_${day}`), { uid: 'law1', h: 'h1', d: day, at: serverTimestamp() });
    await assertFails(co(cairo(-2 * DAY)));
    await assertSucceeds(co(d));
  });
  test('a stopped lawyer reads nothing of the office', async () => {
    const db = as('gone');
    for (const p of ['cases/k1', 'config/lists', 'sessions/s1']) await assertFails(getDoc(doc(db, p)));
  });
});

describe('the owner', () => {
  test('writes the ledger of an open year, not of a closed one', async () => {
    const db = as('owner');
    await assertSucceeds(setDoc(doc(db, 'ledger/2026-02'), { rows: [] }));
    await assertFails(setDoc(doc(db, 'ledger/2025-12'), { rows: [] }));
  });
  test('cannot change or delete the audit log', async () => {
    const db = as('owner');
    await assertFails(updateDoc(doc(db, 'audit/a1'), { by: 'x' }));
    await assertFails(deleteDoc(doc(db, 'audit/a1')));
  });
});

describe('a client (phone app)', () => {
  test('sees only his own portal copy', async () => {
    const db = as('cli1');
    await assertSucceeds(getDoc(doc(db, 'portal/c1')));
    await assertFails(getDoc(doc(db, 'portal/c2')));
    for (const p of ['cases/k1', 'config/lists', 'ledger/2026-01', 'sessions/s1']) await assertFails(getDoc(doc(db, p)));
    await assertFails(getDocs(collection(db, 'portal')));
  });
  test('cannot point his login to another client or switch it back on', async () => {
    await assertFails(updateDoc(doc(as('cli1'), 'portalUsers/cli1'), { cc: 'c2' }));
    await assertFails(updateDoc(doc(as('cliOff'), 'portalUsers/cliOff'), { on: true }));
    await assertFails(getDoc(doc(as('cliOff'), 'portal/c2'))); // stopped login
  });
});
