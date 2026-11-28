// Windows Hello (fingerprint / face / PIN of Windows) through PowerShell + WinRT UserConsentVerifier.
// No native modules; if anything is missing it simply reports "not available" and the app keeps the PIN.
const { execFile } = require('child_process');

const PS = `
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $m = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
  function Await($op, $t) { $task = $m.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
  $null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
  $U = [Windows.Security.Credentials.UI.UserConsentVerifier]
  $a = Await ($U::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])
  if ($env:LF_MODE -eq 'check') { Write-Output "$a"; exit 0 }
  if ("$a" -ne 'Available') { Write-Output "NA:$a"; exit 0 }
  $r = Await ($U::RequestVerificationAsync($env:LF_MSG)) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])
  Write-Output "$r"
} catch { Write-Output ("ERR:" + $_.Exception.Message) }
`;
const encoded = Buffer.from(PS, 'utf16le').toString('base64');

function run(mode, msg) {
  if (process.platform !== 'win32') return Promise.resolve('NA:platform');
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { env: { ...process.env, LF_MODE: mode, LF_MSG: msg || 'تأكيد الهوية' }, timeout: 120000, windowsHide: true },
      (err, out) => resolve(err ? 'ERR:' + err.message : String(out || '').trim().split(/\r?\n/).pop()));
  });
}

let cache = null;
exports.available = async () => { if (cache === null) cache = (await run('check')) === 'Available'; return cache; };
exports.verify = async (msg) => {
  const r = await run('verify', msg);
  return { ok: r === 'Verified', code: r };
};
