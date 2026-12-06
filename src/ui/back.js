// «Back», one rule everywhere: the newest open thing closes first — a window, then a sub-page, then the page itself
// (back to its list or to home). The phone's own back button (Android) runs the same chain; at home it leaves the app
// in the background instead of closing it.
import { useEffect, useRef } from 'preact/hooks';
import { isAndroid } from './platform.js';

const stack = []; // newest last: {fn}

/** While `on` is true, a back press (phone button) calls fn. Newest registration wins. */
export function useBack(on, fn) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    if (!on) return undefined;
    const e = { fn: () => ref.current?.() };
    stack.push(e);
    return () => { const i = stack.indexOf(e); if (i >= 0) stack.splice(i, 1); };
  }, [on]);
}

/** Run the newest back step; false when there was none (we're home). */
export function goBack() {
  const e = stack[stack.length - 1];
  if (!e) return false;
  e.fn();
  return true;
}

let started = false;
/** Once at start: the Android back button. */
export async function startBack() {
  if (started || !isAndroid) return; started = true;
  try {
    const { App } = await import('@capacitor/app');
    App.addListener('backButton', () => { if (!goBack()) App.minimizeApp(); });
  } catch { /* old APK without the plugin: the system default stays */ }
}
