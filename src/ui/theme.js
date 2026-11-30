// Theme: primary colour + mode (light / dark / auto). Mode is kept per device.
export const THEME_COLORS = ['#1B3E63', '#00463c', '#1e3a5f', '#4a1d3f', '#3b2a1a', '#123d2b', '#2b2d42', '#5b1f1f', '#0f4c5c'];
export function applyTheme(theme = {}) {
  window.__lfTheme = theme;
  const r = document.documentElement;
  // the old default green is replaced by the logo navy; any colour chosen on purpose stays
  const legacy = !theme.primary || theme.primary === '#00463c';
  const p = legacy ? '#1B3E63' : theme.primary;
  r.style.setProperty('--p', p);
  r.style.setProperty('--p-ink', legacy ? '#ffffff' : theme.ink || '#e6f5c8');
  let mode = localStorage.getItem('lf.mode') || 'auto';
  if (mode === 'auto') mode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  r.dataset.mode = mode;
  const z = +localStorage.getItem('lf.zoom') || 1;
  r.style.zoom = z === 1 ? '' : String(z);
}
export const getMode = () => localStorage.getItem('lf.mode') || 'auto';
export const getZoom = () => +localStorage.getItem('lf.zoom') || 1;
export function setZoom(z) { localStorage.setItem('lf.zoom', String(z)); applyTheme(window.__lfTheme); }
// follow the phone's setting live when on auto
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (getMode() === 'auto') applyTheme(window.__lfTheme); }); } catch { /* old webview */ }
export function setMode(m) { localStorage.setItem('lf.mode', m); applyTheme(window.__lfTheme); }
