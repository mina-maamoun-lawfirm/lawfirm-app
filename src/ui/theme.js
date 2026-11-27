// Theme: primary colour + mode (light / dark / auto). Mode is kept per device.
export const THEME_COLORS = ['#00463c', '#1e3a5f', '#4a1d3f', '#3b2a1a', '#123d2b', '#2b2d42', '#5b1f1f', '#0f4c5c'];
export function applyTheme(theme = {}) {
  window.__lfTheme = theme;
  const r = document.documentElement;
  const p = theme.primary || '#00463c';
  r.style.setProperty('--p', p);
  r.style.setProperty('--p-ink', theme.ink || '#e6f5c8');
  let mode = localStorage.getItem('lf.mode') || 'auto';
  if (mode === 'auto') mode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  r.dataset.mode = mode;
}
export function setMode(m) { localStorage.setItem('lf.mode', m); applyTheme(window.__lfTheme); }
