// Phone update signing with the APK release key (alias «lawfirm» in ANDROID_KEYSTORE_B64 / ANDROID_KEYSTORE_PASSWORD).
//   node scripts/ota-sign.cjs pubkey                      → writes src/core/otaKey.js (run before «vite build»)
//   node scripts/ota-sign.cjs sign <zip> <version> <min>  → writes <zip>.sig
// Fails (exit 1) if the key can't be read, so a release is never built without a working signature.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');

const otaMessage = (version, apkMin, sha) => `lawfirm-ota\n${version}\n${apkMin || ''}\n${sha}`;
function signZip(zipBytes, version, apkMin, privateKeyPem) {
  const sha = crypto.createHash('sha256').update(zipBytes).digest('hex');
  return crypto.sign('sha256', Buffer.from(otaMessage(version, apkMin, sha)), privateKeyPem).toString('base64');
}
const spkiB64 = (keyPem) => crypto.createPublicKey(keyPem).export({ type: 'spki', format: 'der' }).toString('base64');

/** private key PEM from the keystore (JKS or PKCS12) via keytool + openssl, in a temp folder that is removed after. */
function keyFromKeystore() {
  const b64 = process.env.KEYSTORE_B64 || process.env.ANDROID_KEYSTORE_B64, pw = process.env.KEYSTORE_PASSWORD || process.env.ANDROID_KEYSTORE_PASSWORD;
  if (!b64 || !pw) throw new Error('missing KEYSTORE_B64 / KEYSTORE_PASSWORD');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ota-'));
  try {
    const ks = path.join(dir, 'k.keystore'), p12 = path.join(dir, 'k.p12');
    fs.writeFileSync(ks, Buffer.from(b64, 'base64'), { mode: 0o600 });
    execFileSync('keytool', ['-importkeystore', '-noprompt', '-srckeystore', ks, '-srcstorepass', pw, '-srcalias', 'lawfirm', '-srckeypass', pw,
      '-destkeystore', p12, '-deststoretype', 'PKCS12', '-deststorepass', pw, '-destkeypass', pw], { stdio: 'pipe' });
    const pem = execFileSync('openssl', ['pkcs12', '-in', p12, '-nocerts', '-nodes', '-passin', 'env:OTA_PW'], { env: { ...process.env, OTA_PW: pw }, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
    const m = pem.match(/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----[\s\S]+?-----END (?:RSA |EC )?PRIVATE KEY-----/);
    if (!m) throw new Error('no private key in the keystore');
    return m[0];
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

if (require.main === module) {
  try {
    const [mode, zip, version, apkMin] = process.argv.slice(2);
    const key = keyFromKeystore();
    if (crypto.createPrivateKey(key).asymmetricKeyType !== 'rsa') throw new Error('the release key is not RSA');
    if (mode === 'pubkey') {
      fs.writeFileSync(process.env.OTA_KEY_OUT || path.join(__dirname, '..', 'src', 'core', 'otaKey.js'), `// written by scripts/ota-sign.cjs in the release build\nexport const OTA_PUBKEY = '${spkiB64(key)}';\n`);
      console.log('ota public key written');
    } else if (mode === 'sign') {
      if (!zip || !version) throw new Error('usage: sign <zip> <version> <apkMin>');
      fs.writeFileSync(zip + '.sig', signZip(fs.readFileSync(zip), version, apkMin, key));
      console.log('signed', path.basename(zip));
    } else throw new Error('mode: pubkey | sign');
  } catch (e) { console.error('ota-sign:', e.message); process.exit(1); }
}
module.exports = { otaMessage, signZip, spkiB64 };
