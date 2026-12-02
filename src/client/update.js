// A newer client app is announced in the app (the phone downloads the APK from the same fixed link).
import { isAndroid, cmpVer, appVersion } from '../ui/platform.js';

const URL = 'https://github.com/mina-maamoun-lawfirm/lawfirm-updates/releases/download/client-latest/client.json';
export async function findClientUpdate() {
  if (!isAndroid) return null;
  try {
    const { CapacitorHttp } = await import('@capacitor/core');
    const r = await CapacitorHttp.get({ url: URL, headers: { 'Cache-Control': 'no-cache' } });
    let j = r.data; if (typeof j === 'string') j = JSON.parse(j);
    return j?.version && j?.apk && cmpVer(j.version, appVersion) > 0 ? j : null;
  } catch { return null; }
}
