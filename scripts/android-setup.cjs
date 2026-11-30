// Prepares the generated Capacitor Android project: version, launcher icon, release signing.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const pkg = require('../package.json');
const [ma, mi, pa] = pkg.version.split('.').map(Number);
const gradle = 'android/app/build.gradle';
let g = fs.readFileSync(gradle, 'utf8');
g = g.replace(/versionCode \d+/, `versionCode ${ma * 10000 + mi * 100 + pa}`).replace(/versionName "[^"]*"/, `versionName "${pkg.version}"`);

// release signing: a fixed key so every new APK installs over the old one
const ks = path.resolve('android/app/release.keystore');
if (process.env.KEYSTORE_B64) fs.writeFileSync(ks, Buffer.from(process.env.KEYSTORE_B64, 'base64'));
else { console.error('Missing secret ANDROID_KEYSTORE_B64 (Settings > Secrets and variables > Actions)'); process.exit(1); }
const pw = process.env.KEYSTORE_PASSWORD;
if (!pw) { console.error('Missing secret ANDROID_KEYSTORE_PASSWORD'); process.exit(1); }
g = g.replace(/android\s*\{/, `android {\n    signingConfigs { release { storeFile file("release.keystore"); storePassword "${pw}"; keyAlias "lawfirm"; keyPassword "${pw}" } }`);
g = g.replace(/buildTypes\s*\{\s*release\s*\{/, 'buildTypes {\n        release {\n            signingConfig signingConfigs.release');
// the live-update plugin asks for a newer WorkManager than Capacitor 6 (SDK 34) builds with; 2.9.1 works the same
if (!g.includes('androidx.work:work-runtime')) g += "\nconfigurations.all { resolutionStrategy { force 'androidx.work:work-runtime:2.9.1' } }\n";
fs.writeFileSync(gradle, g);

// launcher icon from build-res/icon.png
const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, s] of Object.entries(sizes)) {
  const dir = `android/app/src/main/res/mipmap-${d}`;
  if (!fs.existsSync(dir)) continue;
  for (const n of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
    try { execSync(`convert build-res/icon.png -resize ${n.includes('foreground') ? Math.round(s * 2.25) : s}x${n.includes('foreground') ? Math.round(s * 2.25) : s} ${dir}/${n}`); } catch (e) { console.warn('icon', e.message); }
  }
}
// use the plain icon instead of the adaptive one
for (const f of ['mipmap-anydpi-v26/ic_launcher.xml', 'mipmap-anydpi-v26/ic_launcher_round.xml']) { const p = `android/app/src/main/res/${f}`; if (fs.existsSync(p)) fs.unlinkSync(p); }
// app name
const strings = 'android/app/src/main/res/values/strings.xml';
if (fs.existsSync(strings)) fs.writeFileSync(strings, fs.readFileSync(strings, 'utf8').replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">MINA MAAMOUN LAWFIRM</string>').replace(/<string name="title_activity_main">[^<]*<\/string>/, '<string name="title_activity_main">MINA MAAMOUN LAWFIRM</string>'));
// notifications permission (Android 13+)
const man = 'android/app/src/main/AndroidManifest.xml';
let m = fs.readFileSync(man, 'utf8');
if (!m.includes('POST_NOTIFICATIONS')) m = m.replace('<application', '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n    <application');
for (const perm of ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION']) if (!m.includes(perm)) m = m.replace('<application', `<uses-permission android:name="android.permission.${perm}" />\n    <application`);
if (!m.includes('USE_BIOMETRIC')) m = m.replace('<application', '<uses-permission android:name="android.permission.USE_BIOMETRIC" />\n    <application');
fs.writeFileSync(man, m);
console.log('android ready', pkg.version);

// the live-update plugin needs Android 6+ (minSdk 23); every phone in the office is far newer
const vars = 'android/variables.gradle';
if (fs.existsSync(vars)) fs.writeFileSync(vars, fs.readFileSync(vars, 'utf8').replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 23'));
