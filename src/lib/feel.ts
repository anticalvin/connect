import { get } from './store'
// One haptic function. Android vibrates; iOS Safari ticks when a switch input is toggled.
let label: HTMLLabelElement | null = null
export function hap(k: 'l' | 'm' | 'ok' | 'no' = 'l') {
  if (!get().prefs.haptics) return
  try {
    if (navigator.vibrate) { navigator.vibrate({ l: [7], m: [15], ok: [12, 50, 18], no: [30, 40, 30] }[k]); return }
    if (!label) { label = document.createElement('label'); label.setAttribute('aria-hidden', 'true'); label.style.cssText = 'position:fixed;left:-99px;opacity:0;pointer-events:none'; const i = document.createElement('input'); i.type = 'checkbox'; i.tabIndex = -1; i.setAttribute('switch', ''); label.append(i); document.body.append(label) }
    const was = document.activeElement as HTMLElement | null; label.click() // Safari moves focus to the switch; put it straight back
    if (document.activeElement !== was) { (document.activeElement as HTMLElement | null)?.blur(); if (was && was !== document.body) was.focus({ preventScroll: true }) }
  } catch { /* never let a buzz break a tap */ }
}
export const calm = () => get().prefs.calm || matchMedia('(prefers-reduced-motion: reduce)').matches
export async function share(title: string, hash: string): Promise<'shared' | 'copied' | 'no'> {
  const url = location.origin + location.pathname + hash
  try { if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title, url }); return 'shared' } await navigator.clipboard.writeText(url); return 'copied' } catch { return 'no' }
}
export function readAloud(text: string) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); speechSynthesis.speak(u) }
