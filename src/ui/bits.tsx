import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type ButtonHTMLAttributes } from 'react'
import type { Kind, Person, Topic } from '../lib/types'
import { hap } from '../lib/feel'
import { mediaUrl } from '../lib/cloud'
import { ago, plural } from '../lib/words'
import { useStore } from '../lib/store'

/* ---------- routes live in the hash, so links work on any host and with no server ---------- */
const sub = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }
export const useRoute = () => useSyncExternalStore(sub, () => location.hash.replace(/^#/, '') || '/')
export const go = (to: string) => { if (location.hash !== '#' + to) location.hash = to }
export const back = (to = '/') => { if (history.length > 1 && sessionStorage.getItem('moved')) history.back(); else go(to) }
addEventListener('hashchange', () => { try { sessionStorage.setItem('moved', '1') } catch { /* private window */ } })
export const topicUrl = (k: string, tab = '') => `/t/${encodeURIComponent(k)}${tab ? '/' + tab : ''}`

const P: Record<string, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />, atlas: <><circle cx="6" cy="7" r="2.4" /><circle cx="18" cy="9" r="2.4" /><circle cx="10" cy="18" r="2.4" /><path d="m8.4 7.4 7.2 1.2M7 9.3l2.2 6.4M16.4 11l-4.8 5.2" /></>,
  plus: <path d="M12 5v14M5 12h14" />, nearby: <><circle cx="12" cy="12" r="1.8" /><path d="M8.3 15.7a5.2 5.2 0 0 1 0-7.4M15.7 8.3a5.2 5.2 0 0 1 0 7.4M5.5 18.5a9.2 9.2 0 0 1 0-13M18.5 5.5a9.2 9.2 0 0 1 0 13" /></>, you: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.6-3.6 3.4-5.5 7-5.5s6.400 1.900 7 5.500" /></>,
  search: <><circle cx="11" cy="11" r="6" /><path d="m15.500 15.500 4 4" /></>, back: <path d="m14.500 5.500-6.500 6.500 6.500 6.500" />, next: <path d="m9.500 5.500 6.500 6.500-6.500 6.500" />, close: <path d="m6.500 6.500 11 11m0-11-11 11" />, more: <g fill="currentColor" stroke="none"><circle cx="6" cy="12" r="1.600" /><circle cx="12" cy="12" r="1.600" /><circle cx="18" cy="12" r="1.600" /></g>,
  send: <path d="M12 19V5.500M6 11l6-6 6 6" />, share: <path d="M12 15V4.500M8 8l4-4 4 4M6 12v7h12v-7" />, reply: <path d="M9.500 7 5 11.500 9.500 16M5.500 11.500H14a5 5 0 0 1 5 5V18" />, link: <path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" />,
  save: <path d="M7 4.500h10V20l-5-3.800L7 20z" />, sound: <path d="M5 10v4h3l4 3.500v-11L8 10zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11" />, flag: <path d="M6 20V5h11l-2 3.500L17 12H6" />, hide: <><circle cx="12" cy="12" r="8" /><path d="m6.500 6.500 11 11" /></>, bin: <path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" />, pen: <path d="m5 19 1-4L16 5l3 3L9 18z" />, check: <path d="m5.500 12.500 4.500 4.500 8.500-10" />, clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.500V12l3 2" /></>, gear: <><circle cx="12" cy="12" r="3" /><path d="M12 4v2.500M12 17.500V20M4 12h2.500M17.500 12H20M6.300 6.300l1.800 1.800M15.900 15.900l1.800 1.800M17.700 6.300l-1.800 1.800M8.100 15.900l-1.800 1.800" /></>, list: <path d="M9 7h11M9 12h11M9 17h11M4.500 7h.1M4.500 12h.1M4.500 17h.1" />, scan: <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" />, copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>, warn: <path d="M12 4 2.800 20h18.400zM12 10v4.500M12 17.200v.1" />,
  question: <><path d="M12 3.500 20.500 12 12 20.500 3.500 12z" /><path d="M10 10.300c.2-1.200 1-1.800 2-1.800 1.200 0 2 .8 2 1.800 0 1.400-2 1.500-2 2.900M12 15.500v.1" /></>, idea: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="2.600" fill="currentColor" stroke="none" /></>, source: <path d="M6 4.500h9l3 3V19.500H6zM9 11h6M9 15h6" />, say: <path d="M4.500 6h15v10H11l-4 3.500V16H4.500z" />,
}
export const Icon = ({ n, s = 22 }: { n: string; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>
export const Mark = ({ s = 28 }: { s?: number }) => <svg width={s} height={s} viewBox="96 132 272 272" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="36" strokeLinecap="round"><circle cx="232" cy="268" r="112" /><path d="M344 156v224" /></g><circle cx="232" cy="268" r="40" fill="var(--live)" /></svg>

type B = ButtonHTMLAttributes<HTMLButtonElement> & { icon?: string; look?: 'solid' | 'line' | 'bare' | 'live' | 'danger' }
export const Btn = ({ icon, look = 'line', children, onClick, className = '', ...r }: B) => <button type="button" className={`btn ${look} ${className}`} onClick={(e) => { hap(); onClick?.(e) }} {...r}>{icon && <Icon n={icon} s={19} />}{children}</button>
export const IconBtn = ({ n, label, onClick, className = '', ...r }: { n: string; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className={`iconbtn ${className}`} aria-label={label} title={label} onClick={(e) => { hap(); onClick?.(e) }} {...r}><Icon n={n} /></button>
export const Avatar = ({ p, s = 36 }: { p: Person; s?: number }) => {
  const [bad, setBad] = useState(false), src = p.avatar && !bad ? mediaUrl(p.avatar) : ''
  return <span className="avatar" style={{ width: s, height: s, fontSize: s * 0.42 }} aria-hidden="true">{src ? <img src={src} alt="" loading="lazy" onError={() => setBad(true)} /> : [...(p.name || '?')][0]?.toUpperCase()}</span>
}
export const KindTag = ({ k }: { k: Kind }) => k === 'say' ? null : <span className={`kind k-${k}`}><Icon n={k} s={16} />{k === 'question' ? 'Question' : k === 'idea' ? 'Idea' : 'Source'}</span>
export function TopicRow({ t, note, onPick }: { t: Topic; note?: string; onPick?: () => void }) {
  const f = useStore((s) => s.follows[t.key])
  return <a className="topicrow" href={'#' + topicUrl(t.key)} onClick={(e) => { hap(); if (onPick) { e.preventDefault(); onPick() } }}>
    <span className={`orb ${f ? 'mine' : t.count ? 'on' : ''}`} aria-hidden="true" />
    <span className="grow"><b dir="auto">{t.title}</b><span className="dim" dir="auto">{note ?? (t.description || 'No description yet')}</span></span>
    {f?.unread ? <span className="unread" aria-label={plural(f.unread, 'new message')}>{f.unread > 99 ? '99+' : f.unread}</span> : t.last ? <time className="dim small" dateTime={t.last}>{ago(t.last)}</time> : null}
  </a>
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><h2>{title}</h2>{children}</div>

export function Segments<T extends string>({ items, value, onPick, label }: { items: [T, string][]; value: T; onPick: (v: T) => void; label: string }) {
  const key = (e: React.KeyboardEvent) => { const i = items.findIndex((x) => x[0] === value), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); const n = items[(i + d + items.length) % items.length][0]; onPick(n); (e.currentTarget.children[(i + d + items.length) % items.length] as HTMLElement).focus() }
  return <div className="segments" role="tablist" aria-label={label} onKeyDown={key}>{items.map(([v, n]) => <button key={v} type="button" role="tab" aria-selected={v === value} tabIndex={v === value ? 0 : -1} onClick={() => { hap(); onPick(v) }}>{n}</button>)}</div>
}

/** Every sheet: rises from the dock, closes by dragging down, Escape, the button or the backdrop. */
export function Sheet({ title, onClose, children, tall }: { title: string; onClose: () => void; children: ReactNode; tall?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), body = useRef<HTMLDivElement>(null), shut = useRef(false)
  const close = () => {
    if (shut.current) return; shut.current = true; const d = ref.current; hap()
    if (!d || matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.calm) return onClose()
    d.classList.add('out'); const y = d.style.translate || '0 0'
    const a = d.animate([{ translate: y, opacity: 1 }, { translate: '0 100%', opacity: 0.6 }], { duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }); a.onfinish = onClose; setTimeout(onClose, 260)
  }
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); if (!d.contains(document.activeElement) || document.activeElement?.closest('.sheethead')) d.querySelector<HTMLElement>('.sheethead h2')?.focus(); return () => { if (d.open) d.close() } }, [])
  useEffect(() => {
    const d = ref.current!, b = body.current!; let y0 = 0, x0 = 0, t0 = 0, mode = 0
    const down = (e: TouchEvent) => { const el = e.target as HTMLElement; mode = e.touches.length > 1 || el.closest('textarea,input,select,[data-nodrag],video') ? -1 : 0; y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t0 = e.timeStamp }
    const move = (e: TouchEvent) => {
      const dy = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0
      if (!mode) { if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return; mode = dy > Math.abs(dx) && b.scrollTop <= 0 ? 1 : -1; if (mode === 1) y0 = e.touches[0].clientY }
      if (mode === 1) { if (e.cancelable) e.preventDefault(); d.style.translate = `0 ${Math.max(0, e.touches[0].clientY - y0)}px` }
    }
    const up = (e: TouchEvent) => { if (mode !== 1) return; mode = 0; const dy = e.changedTouches[0].clientY - y0; if (dy > d.offsetHeight * 0.3 || dy / Math.max(1, e.timeStamp - t0) > 0.6) close(); else { const from = d.style.translate; d.style.translate = ''; d.animate([{ translate: from }, { translate: '0 0' }], { duration: 320, easing: 'cubic-bezier(.2,1.2,.4,1)' }) } }
    d.addEventListener('touchstart', down, { passive: true }); d.addEventListener('touchmove', move, { passive: false }); d.addEventListener('touchend', up); d.addEventListener('touchcancel', up)
    return () => { d.removeEventListener('touchstart', down); d.removeEventListener('touchmove', move); d.removeEventListener('touchend', up); d.removeEventListener('touchcancel', up) }
  })
  return <dialog ref={ref} className={`sheet ${tall ? 'tall' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); close() }} onClick={(e) => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right || e.clientY > r.bottom) close() } }}>
    <header className="sheethead"><h2 tabIndex={-1}>{title}</h2><IconBtn n="close" label="Close" onClick={close} /></header><div className="sheetbody" ref={body}>{children}</div>
  </dialog>
}
