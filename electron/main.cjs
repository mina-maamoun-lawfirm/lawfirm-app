// MINA MAAMOUN LAWFIRM — desktop shell (Electron)
const { app, BrowserWindow, ipcMain, shell, dialog, protocol, net, Menu, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const APP = 'MINA MAAMOUN LAWFIRM';
app.setAppUserModelId('com.minamaamoun.lawfirm');
if (!app.requestSingleInstanceLock()) { app.quit(); }
const { okExternal, inside } = require('./safe.cjs');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const docs = () => path.join(app.getPath('documents'), APP);
const cfgPath = () => path.join(app.getPath('userData'), 'local-settings.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch { return {}; } };
const writeCfg = (c) => fs.writeFileSync(cfgPath(), JSON.stringify(c, null, 2));
const safe = (n) => String(n).replace(/[\\/:*?"<>|]/g, '-');
function defaultBackupFolders() {
  const f = [path.join(docs(), 'نسخ احتياطية')];
  const od = process.env.OneDrive || process.env.OneDriveConsumer || process.env.OneDriveCommercial;
  if (od && fs.existsSync(od)) f.push(path.join(od, APP + ' - نسخ احتياطية'));
  return f;
}

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600, title: APP,
    icon: path.join(__dirname, '..', 'build-res', 'icon.png'),
    backgroundColor: '#00463c', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false },
  });
  Menu.setApplicationMenu(null);
  win.loadURL('app://lawfirm/index.html');
  win.webContents.setWindowOpenHandler(({ url }) => { if (okExternal(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://lawfirm/')) { e.preventDefault(); if (okExternal(url)) shell.openExternal(url); } });
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  win.webContents.on('before-input-event', (e, i) => { if (i.control && i.shift && i.key.toLowerCase() === 'i') win.webContents.toggleDevTools(); });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  const root = path.join(__dirname, '..', 'dist');
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname); if (p === '/' || !p) p = '/index.html';
    const file = path.normalize(path.join(root, p));
    if (u.host !== 'lawfirm' || !inside(root, file)) return new Response('no', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  setupUpdater();
});
app.on('window-all-closed', () => app.quit());

// ---------------- IPC
const hello = require('./hello.cjs');
ipcMain.on('appVersion', (e) => { e.returnValue = require('../package.json').version; });
ipcMain.handle('bioAvailable', () => hello.available());
ipcMain.handle('bioVerify', async (e, msg) => {
  const r = await hello.verify(String(msg || '').slice(0, 120));
  const w = BrowserWindow.fromWebContents(e.sender); if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
  return r;
});
ipcMain.handle('focusMe', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } });
ipcMain.handle('openExternal', (_e, url) => { if (okExternal(url)) return shell.openExternal(url); });
// only files the program wrote itself (its documents folder or a backup folder the person picked)
ipcMain.handle('reveal', (_e, p) => { const c = readCfg(); if (typeof p === 'string' && [docs(), ...(c.backupFolders || defaultBackupFolders())].some((r) => inside(r, p))) shell.showItemInFolder(p); });
ipcMain.handle('saveFile', async (_e, { name, data, folder }) => {
  const dir = path.join(docs(), safe(folder || 'تصدير')); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, safe(name)); fs.writeFileSync(file, Buffer.from(data)); return file;
});
ipcMain.handle('pdf', async (_e, { html, name, open = true, sub = '' }) => {
  const w = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const buf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'default' } });
  w.destroy();
  // optional one-level subfolder inside «كشوف» (e.g. a month's batch); never anything outside it
  const subName = safe(String(sub || '')).replace(/^\.+/, '').slice(0, 80);
  const dir = path.join(docs(), 'كشوف', subName); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, safe(name)); fs.writeFileSync(file, buf);
  if (open) shell.openPath(file);
  return file;
});
ipcMain.handle('backupFolders', () => readCfg().backupFolders || defaultBackupFolders());
// backup folders can only be ones the person picked in the folder dialog (or the defaults)
ipcMain.handle('setBackupFolders', (_e, f) => {
  const c = readCfg(); const allowed = new Set([...(c.pickedFolders || []), ...defaultBackupFolders()]);
  c.backupFolders = (Array.isArray(f) ? f : []).filter((x) => typeof x === 'string' && allowed.has(x)); writeCfg(c); return c.backupFolders;
});
ipcMain.handle('pickFolder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return null;
  const c = readCfg(); c.pickedFolders = [...new Set([...(c.pickedFolders || []), r.filePaths[0]])]; writeCfg(c); return r.filePaths[0];
});
ipcMain.handle('lastBackup', () => readCfg().lastBackup || '');
ipcMain.handle('writeBackup', (_e, { name, data }) => {
  const c = readCfg(); const folders = c.backupFolders || defaultBackupFolders(); const out = [];
  for (const dir of folders) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, safe(name)); fs.writeFileSync(file, Buffer.from(data)); out.push(file);
      // keep the latest 60 backups in each folder
      for (const [pre, ext] of [['نسخة حسابات المكتب', '.xlsx'], ['نسخة كاملة', '.json']]) {
        const old = fs.readdirSync(dir).filter((f) => f.startsWith(pre) && f.endsWith(ext)).sort();
        for (const f of old.slice(0, Math.max(0, old.length - 60))) fs.unlinkSync(path.join(dir, f));
      }
    } catch (err) { console.error('backup', dir, err); }
  }
  if (!String(name).startsWith('نسخة كاملة')) { const d = new Date(); c.lastBackup = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; writeCfg(c); }
  return out;
});

// ---------------- remembered login (encrypted with Windows DPAPI via safeStorage)
const loginPath = () => path.join(app.getPath('userData'), 'login.bin');
ipcMain.handle('saveLogin', (_e, { email, pw }) => {
  if (!safeStorage.isEncryptionAvailable()) return false;
  fs.writeFileSync(loginPath(), safeStorage.encryptString(JSON.stringify({ email, pw }))); return true;
});
ipcMain.handle('loadLogin', () => {
  try { if (!safeStorage.isEncryptionAvailable() || !fs.existsSync(loginPath())) return null; return JSON.parse(safeStorage.decryptString(fs.readFileSync(loginPath()))); } catch { return null; }
});
ipcMain.handle('clearLogin', () => { try { fs.unlinkSync(loginPath()); } catch { /* none */ } return true; });

// ---------------- auto update (GitHub releases)
let updateReady = false, updateVersion = '';
function setupUpdater() {
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch { return; }
  const send = (s) => win && win.webContents.send('updateStatus', s);
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // downloaded in the background, installs when the program is closed
  autoUpdater.on('checking-for-update', () => send('Checking for updates…'));
  const sendV = (v) => { if (v) { updateVersion = v; win && win.webContents.send('updateVersion', v); } };
  autoUpdater.on('update-available', (i) => sendV(i?.version));
  autoUpdater.on('update-not-available', () => send('Updated'));
  autoUpdater.on('download-progress', (p) => send(`بينزّل التحديث ${Math.round(p.percent)}٪`));
  autoUpdater.on('update-downloaded', (i) => { updateReady = true; sendV(i?.version); send('جاهز للتثبيت'); });
  autoUpdater.on('error', () => send('مش قادر يوصل لسيرفر التحديثات، اتأكد من النت'));
  ipcMain.handle('checkUpdate', () => (app.isPackaged ? autoUpdater.checkForUpdates() : send('التحديث بيشتغل في النسخة المتسطّبة بس')));
  ipcMain.handle('installUpdate', () => updateReady && autoUpdater.quitAndInstall());
  ipcMain.handle('updateState', () => ({ ready: updateReady, version: updateVersion }));
  if (app.isPackaged) { setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 8000); setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 3 * 3600e3); }
}
