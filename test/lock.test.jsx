// @vitest-environment jsdom
import { test, expect, vi, beforeEach } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';

let avail = true, verifyResult = true;
const verify = vi.fn(async () => verifyResult);
vi.mock('../src/ui/platform.js', () => ({ bioAvailable: async () => avail, bioVerify: (...a) => verify(...a), isElectron: false }));
const { Ctx } = await import('../src/ui/kit.jsx');
const { LockGate } = await import('../src/ui/LockGate.jsx');

const ctx = { user: { uid: 'u1' }, settings: { security: { lockMinutes: 15 } }, auth: { signOut: vi.fn() }, demo: false, login: {} };
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const mount = async () => { const el = document.createElement('div'); document.body.innerHTML = ''; document.body.append(el);
  await act(async () => render(<Ctx.Provider value={ctx}><LockGate><div id="app">APP</div></LockGate></Ctx.Provider>, el)); await tick(); return el; };
const type = async (inp, v) => act(async () => { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); verify.mockClear(); avail = true; verifyResult = true; });

test('set PIN with fingerprint, then fresh start opens with fingerprint', async () => {
  let el = await mount();
  const [a, b] = el.querySelectorAll('input[type=password]');
  expect(el.textContent).toContain('البصمة كمان');
  await type(a, '1234'); await type(b, '1234');
  await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await tick(); await tick();
  expect(verify).toHaveBeenCalledTimes(1);
  expect(el.querySelector('#app')).toBeTruthy();
  expect(localStorage.getItem('lf.bio.u1')).toBe('1');
  el = await mount(); await tick();
  expect(verify).toHaveBeenCalledTimes(2);
  expect(el.querySelector('#app')).toBeTruthy();
});

test('fingerprint fails → stays locked, PIN still works', async () => {
  localStorage.setItem('lf.bio.u1', '1');
  let el = await mount();
  const [a, b] = el.querySelectorAll('input[type=password]');
  verifyResult = true; await type(a, '4321'); await type(b, '4321');
  await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await tick(); await tick();
  verifyResult = false; el = await mount(); await tick();
  expect(el.querySelector('#app')).toBeFalsy();
  expect(el.textContent).toContain('البصمة ما اتأكدتش');
  await type(el.querySelector('input[type=password]'), '4321');
  await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); await tick(); await tick();
  expect(el.querySelector('#app')).toBeTruthy();
});

test('no fingerprint hardware → plain PIN, no checkbox', async () => {
  avail = false;
  const el = await mount();
  expect(el.textContent).not.toContain('البصمة');
  expect(verify).not.toHaveBeenCalled();
});
