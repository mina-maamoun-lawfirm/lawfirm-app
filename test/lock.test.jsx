// @vitest-environment jsdom
import { test, expect, vi, beforeEach } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';

let avail = true, verifyResult = true;
const verify = vi.fn(async () => verifyResult);
vi.mock('../src/ui/platform.js', () => ({ bioAvailable: async () => avail, bioVerify: (...a) => verify(...a), isElectron: false }));
const { Ctx } = await import('../src/ui/kit.jsx');
const { LockGate } = await import('../src/ui/LockGate.jsx');

const pw = vi.fn(async (p) => p === '123456');
const ctx = { user: { uid: 'u1' }, me: { role: 'lawyer' }, settings: { security: { lockMinutes: 15 } }, auth: { signOut: vi.fn(), verifyPassword: (...a) => pw(...a) }, demo: false, login: {} };
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const mount = async () => { const el = document.createElement('div'); document.body.innerHTML = ''; document.body.append(el);
  await act(async () => render(<Ctx.Provider value={ctx}><LockGate><div id="app">APP</div></LockGate></Ctx.Provider>, el)); await tick(); return el; };
const type = async (inp, v) => act(async () => { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); });
const submit = async (el) => { await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await tick(); await tick(); };

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); verify.mockClear(); pw.mockClear(); avail = true; verifyResult = true; });

test('right after signing in: no lock screen', async () => {
  sessionStorage.setItem('lf.fresh', '1');
  const el = await mount();
  expect(el.querySelector('#app')).toBeTruthy();
});

test('reopened app asks for the sign-in code (Arabic digits work); can turn on fingerprint', async () => {
  avail = true;
  let el = await mount();
  expect(el.querySelector('#app')).toBeFalsy();
  await type(el.querySelector('input[type=password]'), '١٢٣٤٥٦');
  await act(async () => { const c = el.querySelector('input[type=checkbox]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await submit(el);
  expect(pw).toHaveBeenCalledWith('123456');
  expect(el.querySelector('#app')).toBeTruthy();
  expect(localStorage.getItem('lf.bio.u1')).toBe('1');
});

test('wrong code stays locked; fingerprint opens next time', async () => {
  let el = await mount();
  await type(el.querySelector('input[type=password]'), '000000'); await submit(el);
  expect(el.querySelector('#app')).toBeFalsy();
  expect(el.textContent).toContain('غلط');
  localStorage.setItem('lf.bio.u1', '1'); sessionStorage.clear();
  el = await mount(); await tick();
  expect(verify).toHaveBeenCalled();
  expect(el.querySelector('#app')).toBeTruthy();
});
