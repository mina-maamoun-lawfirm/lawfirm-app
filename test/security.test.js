// Security regression tests: secrets made by the app, the device password hash, HTML escaping, safe URLs/paths.
import { test, expect } from 'vitest';
import { randomFrom, randomDigits, newLawyerCode, strongLawyerCode, LAWYER_CODE_MIN } from '../src/core/secure.js';
import { genClientCode, genClientPassword } from '../src/core/portal.js';
import { localHash, checkLocalHash, PBKDF2_ROUNDS } from '../src/core/pwhash.js';

test('new lawyer codes are 8 random digits and short codes are refused', () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) { const c = newLawyerCode(); expect(c).toMatch(/^[1-9]\d{7}$/); seen.add(c); }
  expect(seen.size).toBeGreaterThan(1990); // no repeats to speak of
  expect(LAWYER_CODE_MIN).toBeGreaterThanOrEqual(8);
  for (const bad of ['123456', '1234567', '12a45678', '', null]) expect(strongLawyerCode(bad)).toBe(false);
  expect(strongLawyerCode('12345678')).toBe(true);
});

test('codes come from the secure random source, not Math.random', () => {
  const orig = Math.random; Math.random = () => 0; // a predictable Math.random must not change anything
  try {
    const a = new Set(Array.from({ length: 50 }, () => newLawyerCode()));
    const b = new Set(Array.from({ length: 50 }, () => genClientPassword()));
    expect(a.size).toBeGreaterThan(45); expect(b.size).toBeGreaterThan(45);
  } finally { Math.random = orig; }
});

test('client logins: 6-digit code, 8-character password from the safe alphabet', () => {
  for (let i = 0; i < 300; i++) {
    expect(genClientCode()).toMatch(/^[1-9]\d{5}$/);
    expect(genClientPassword()).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/);
  }
});

test('randomFrom has no visible bias', () => {
  const counts = {}; const s = randomFrom('0123456789', 50000);
  for (const ch of s) counts[ch] = (counts[ch] || 0) + 1;
  for (const k of Object.keys(counts)) expect(Math.abs(counts[k] - 5000)).toBeLessThan(400);
  expect(randomDigits(8)).toHaveLength(8);
});

test('device password hash: slow PBKDF2, random salt, checks right and wrong codes', async () => {
  const r = await localHash('12345678', 1000);
  expect(r.v).toBe(2); expect(r.hash).toMatch(/^[0-9a-f]{64}$/); expect(r.salt).toMatch(/^[0-9a-f]{32}$/);
  expect(await checkLocalHash(r, '12345678')).toBe(true);
  expect(await checkLocalHash(r, '12345679')).toBe(false);
  const r2 = await localHash('12345678', 1000); expect(r2.salt).not.toBe(r.salt); expect(r2.hash).not.toBe(r.hash);
  expect(PBKDF2_ROUNDS).toBeGreaterThanOrEqual(300000);
});

test('an old one-round record still opens (then the app replaces it)', async () => {
  const salt = 'abc'; const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':123456'));
  const hash = [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  expect(await checkLocalHash({ salt, hash }, '123456')).toBe(true);
  expect(await checkLocalHash({ salt, hash }, '654321')).toBe(false);
  expect(await checkLocalHash(null, '123456')).toBe(false);
});

// The release builds replace the npm copy of SheetJS (0.18.5: prototype pollution + ReDoS when reading a crafted
// Excel file) with the fixed 0.20.3 from SheetJS's own server; this fails the build if that step stops working.
import * as XLSX from 'xlsx';
test.skipIf(!process.env.CI)('release builds use a SheetJS without the known reading holes', () => {
  const [a, b, c] = XLSX.version.split('.').map(Number);
  expect(a * 10000 + b * 100 + c).toBeGreaterThanOrEqual(2003); // >= 0.20.3
});

// ---- desktop program: links handed to Windows and files it serves / reveals
import { createRequire } from 'node:module';
import path from 'node:path';
const { okExternal, inside } = createRequire(import.meta.url)('../electron/safe.cjs');
test('only web, WhatsApp, e-mail and phone links leave the program', () => {
  for (const ok of ['https://wa.me/201000', 'http://x.com', 'whatsapp://send?text=1', 'mailto:a@b.c', 'tel:0100']) expect(okExternal(ok)).toBe(true);
  for (const bad of ['file:///C:/Windows/system32/calc.exe', 'ms-msdt:/id PCWDiagnostic', 'search-ms:query=x', 'javascript:alert(1)', 'smb://evil/share', '\\\\evil\\share', 'app://lawfirm/x', '', null, 42])
    expect(okExternal(bad)).toBe(false);
});
test('a path counts as inside a folder only when it really is', () => {
  const root = path.resolve('/app/dist');
  expect(inside(root, path.join(root, 'index.html'))).toBe(true);
  expect(inside(root, path.join(root, 'assets', 'a.js'))).toBe(true);
  expect(inside(root, path.resolve('/app/dist-client/index.html'))).toBe(false); // same start, other folder
  expect(inside(root, path.join(root, '..', 'package.json'))).toBe(false);
  expect(inside(root, path.resolve('/etc/passwd'))).toBe(false);
});

// ---- printouts: names and notes typed by people must stay text, never become HTML
import { clientStatementHtml } from '../src/ui/admin/common.jsx';
const EVIL = '<img src=x onerror=alert(1)><script>alert(2)</script>"\'';
test('the client statement escapes every typed text', () => {
  const idx = { ana: { a1: { name: 'رسوم' + EVIL } }, ent: {}, dir: {}, hol: {} };
  const sheet = { items: [{ ana: 'a1', amt: 10 }], total: 10, dep: 0, prevDue: 5, prevLines: [{ key: 'prev', label: 'رصيد' + EVIL, amt: 5, owed: true }], due: 15,
    detail: [{ d: '2026-12-01', ana: 'a1', st: EVIL, o: 10 }] };
  const html = clientStatementHtml({ office: { name: EVIL, owner: EVIL, title: EVIL, logo: 'javascript:alert(1)', color: 'red;}</style><script>' }, client: EVIL, period: EVIL, sheet, idx, details: true });
  expect(html).not.toMatch(/<script|<img|javascript:|<\/style><script/i); // tags stay text (&lt;img …), bad logo/colour dropped
  expect(html).toContain('&lt;img');
});
