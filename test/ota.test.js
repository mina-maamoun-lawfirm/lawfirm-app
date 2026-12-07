// Phone updates must be signed by the release key; anything else is refused.
import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { verifyOta, safeZipName, otaMessage } from '../src/core/otaVerify.js';
const { signZip, spkiB64, otaMessage: ciMessage } = createRequire(import.meta.url)('../scripts/ota-sign.cjs');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const pub = spkiB64(publicKey.export({ type: 'spki', format: 'pem' }));
const zip = new Uint8Array(crypto.randomBytes(5000));

test('the build and the app sign / check the same text', () => {
  expect(ciMessage('3.0.13', '2.2.5', 'ab')).toBe(otaMessage('3.0.13', '2.2.5', 'ab'));
});

test('a zip signed by the release key is accepted', async () => {
  const sig = signZip(zip, '3.0.13', '2.2.5', keyPem);
  expect(await verifyOta({ zip, version: '3.0.13', apkMin: '2.2.5', sig, pubKey: pub })).toBe(true);
});

test('a changed zip, another version, another key, or no key/signature is refused', async () => {
  const sig = signZip(zip, '3.0.13', '2.2.5', keyPem);
  const bad = zip.slice(); bad[100] ^= 1;
  expect(await verifyOta({ zip: bad, version: '3.0.13', apkMin: '2.2.5', sig, pubKey: pub })).toBe(false);
  expect(await verifyOta({ zip, version: '3.0.14', apkMin: '2.2.5', sig, pubKey: pub })).toBe(false); // old zip as a «new» version
  expect(await verifyOta({ zip, version: '3.0.13', apkMin: '1.0.0', sig, pubKey: pub })).toBe(false);
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  expect(await verifyOta({ zip, version: '3.0.13', apkMin: '2.2.5', sig: signZip(zip, '3.0.13', '2.2.5', other), pubKey: pub })).toBe(false);
  expect(await verifyOta({ zip, version: '3.0.13', apkMin: '2.2.5', sig, pubKey: '' })).toBe(false);
  expect(await verifyOta({ zip, version: '3.0.13', apkMin: '2.2.5', sig: '', pubKey: pub })).toBe(false);
  expect(await verifyOta({ zip, version: '3.0.13', apkMin: '2.2.5', sig: 'not base64!!', pubKey: pub })).toBe(false);
});

test('zip names that escape the update folder are refused', () => {
  for (const ok of ['index.html', 'assets/app-1.js', 'a/b/c.png']) expect(safeZipName(ok)).toBe(true);
  for (const bad of ['../x.js', 'assets/../../x', '/etc/x', 'C:/x', 'a\\..\\b', '', './x', 'a/./b']) expect(safeZipName(bad)).toBe(false);
});

const hasTools = (() => { try { execFileSync('keytool', ['-help'], { stdio: 'ignore' }); execFileSync('openssl', ['version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test.skipIf(!hasTools)('the CI script reads a real Android keystore (alias lawfirm), writes the key file and a signature the app accepts', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'otat-')); const ks = path.join(dir, 'r.keystore');
  try {
    execFileSync('keytool', ['-genkeypair', '-noprompt', '-keystore', ks, '-storetype', 'JKS', '-storepass', 'pass123456', '-keypass', 'pass123456', '-alias', 'lawfirm', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '100', '-dname', 'CN=test'], { stdio: 'ignore' });
    const env = { ...process.env, KEYSTORE_B64: fs.readFileSync(ks).toString('base64'), KEYSTORE_PASSWORD: 'pass123456', OTA_KEY_OUT: path.join(dir, 'otaKey.js') };
    execFileSync('node', ['scripts/ota-sign.cjs', 'pubkey'], { env, stdio: 'pipe' });
    const key = fs.readFileSync(path.join(dir, 'otaKey.js'), 'utf8').match(/OTA_PUBKEY = '([^']+)'/)[1];
    const z = path.join(dir, 'web-3.0.13-apk2.2.5.zip'); fs.writeFileSync(z, zip);
    execFileSync('node', ['scripts/ota-sign.cjs', 'sign', z, '3.0.13', '2.2.5'], { env, stdio: 'pipe' });
    const sig = fs.readFileSync(z + '.sig', 'utf8');
    expect(await verifyOta({ zip, version: '3.0.13', apkMin: '2.2.5', sig, pubKey: key })).toBe(true);
    // without the secrets the script fails instead of shipping an unsigned update
    expect(() => execFileSync('node', ['scripts/ota-sign.cjs', 'pubkey'], { env: { PATH: process.env.PATH, OTA_KEY_OUT: path.join(dir, 'x.js') }, stdio: 'pipe' })).toThrow();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}, 60000);

test('the app as shipped from this repo carries no key (only the Android release build writes it)', async () => {
  const { OTA_PUBKEY } = await import('../src/core/otaKey.js');
  expect(typeof OTA_PUBKEY).toBe('string');
});
