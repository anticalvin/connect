import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { get, openSheet, setPrefs, useStore } from './lib/store'
import { go, Icon, Mark, useRoute, topicUrl, Btn } from './ui/bits'
import { hap } from './lib/feel'
import { Home } from './views/Home'
import { TopicView } from './views/Topic'
import { IdeaView } from './views/Idea'
import { PersonView, You } from './views/You'
import { Sheets } from './views/Sheets'
import { plural } from './lib/words'
const Atlas = lazy(() => import('./views/Atlas')), Nearby = lazy(() => import('./views/Nearby'))

const TABS: [string, string, string][] = [['/', 'home', 'Home'], ['/atlas', 'atlas', 'Atlas'], ['+', 'plus', 'New'], ['/nearby', 'nearby', 'Nearby'], ['/you', 'you', 'You']]
function Dock({ at }: { at: string }) {
  const i = TABS.findIndex((t) => t[0] === at), [prev, setPrev] = useState([i, i])
  if (prev[1] !== i) setPrev([prev[1], i]) // the edge facing the way you are going moves first
  const waiting = useStore((s) => s.ops.length), peers = useStore((s) => s.peers.length), replies = useStore((s) => Object.values(s.follows).some((f) => f.unread))
  return <nav className="dock" aria-label="Main"><span className={`ind ${i < 0 ? 'none' : i > prev[0] ? 'right' : 'left'}`} style={{ left: `${Math.max(0, i) * 20}%`, right: `${(4 - Math.max(0, i)) * 20}%` }} aria-hidden="true" />
    {TABS.map(([to, icon, name]) => to === '+'
      ? <button key={to} type="button" className="new" aria-label="Start something new" onClick={() => { hap('m'); openSheet({ name: 'create' }) }}><Icon n="plus" s={26} /></button>
      : <a key={to} href={'#' + to} aria-current={to === at ? 'page' : undefined} onClick={() => hap()}><Icon n={icon} s={24} /><span>{name}</span>{((to === '/you' && waiting > 0) || (to === '/nearby' && peers > 0) || (to === '/' && replies)) && <i className="pip" role="img" aria-label={to === '/you' ? plural(waiting, 'item') + ' waiting to send' : to === '/nearby' ? plural(peers, 'device') + ' connected' : 'New messages'} />}</a>)}
  </nav>
}
function Side({ at }: { at: string }) {
  const follows = useStore((s) => s.follows), topics = useStore((s) => s.topics)
  return <aside className="side"><a className="brand" href="#/"><Mark s={30} />Alive</a>
    <a className="sidesearch" href="#/search"><Icon n="search" s={18} />Search<kbd>⌘K</kbd></a>
    <nav aria-label="Main">{TABS.filter((t) => t[0] !== '+').map(([to, icon, name]) => <a key={to} href={'#' + to} aria-current={to === at ? 'page' : undefined}><Icon n={icon} />{name}</a>)}</nav>
    <Btn look="live" icon="plus" onClick={() => openSheet({ name: 'create' })}>Start something</Btn>
    {Object.keys(follows).length > 0 && <nav aria-label="Topics you follow" className="sidetopics"><h2>Your topics</h2>{Object.entries(follows).filter(([k]) => topics[k]).map(([k, f]) => <a key={k} href={'#' + topicUrl(k)} aria-current={at === topicUrl(k) ? 'page' : undefined}><span className="grow" dir="auto">{topics[k].title}</span>{f.unread > 0 && <span className="unread">{f.unread}</span>}</a>)}</nav>}
  </aside>
}
/** One line, only when something about the connection matters. */
function Net() {
  const cloud = useStore((s) => s.cloud), peers = useStore((s) => s.peers.length), relay = useStore((s) => s.relay), n = useStore((s) => s.ops.length)
  if (cloud === 'ok' || cloud === 'checking') return null
  return <a className="net" href="#/nearby" role="status"><Icon n="clock" s={16} /><span>{cloud === 'offline' ? 'You’re offline.' : 'The cloud isn’t answering.'} {peers ? `Talking with ${peers} nearby.` : relay === 'on' ? 'Relays are carrying messages.' : n ? `${plural(n, 'item')} saved to send later.` : 'Everything you write is kept.'}</span><Icon n="next" s={16} /></a>
}
function Look() {
  const p = useStore((s) => s.prefs)
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: light)'), d = document.documentElement
    const f = () => { const t = p.theme === 'auto' ? (m.matches ? 'light' : 'dark') : p.theme; d.dataset.theme = t; d.style.fontSize = p.text + '%'; d.toggleAttribute('data-easy', p.easyFont); d.toggleAttribute('data-contrast', p.contrast); if (p.calm) d.dataset.calm = '1'; else delete d.dataset.calm; document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? (p.contrast ? '#000000' : '#141513') : p.contrast ? '#ffffff' : '#f8f7f2'); try { localStorage.setItem('alive-look', JSON.stringify({ t: p.theme === 'auto' ? '' : p.theme, s: p.text })) } catch { /* fine */ } }
    const g = () => { f(); dispatchEvent(new Event('alive-look')) }; g(); m.addEventListener('change', g); return () => m.removeEventListener('change', g)
  }, [p])
  return null
}
function Toasts() { const box = useRef<HTMLDivElement>(null), t = useStore((s) => s.toast), sheet = useStore((s) => s.sheet), [up, setUp] = useState<(() => void) | null>(null); useEffect(() => { const f = (e: Event) => setUp(() => (e as CustomEvent).detail); addEventListener('alive-update', f); return () => removeEventListener('alive-update', f) }, []); useEffect(() => { const b = box.current; if (!b?.showPopover) return; try { if (b.matches(':popover-open')) b.hidePopover(); if (t || up) b.showPopover() } catch { /* still shown, just not above sheets */ } }, [t, up, sheet]); return <div ref={box} popover="manual" className="toasts" role="status" aria-live="polite">{t && <div className="toast" key={t.n}>{t.text}</div>}{up && <button className="toast act" onClick={up}>A new version is ready. Update</button>}</div> }

export function App() {
  const route = useRoute(), [path] = route.split('?'), [, a = '', b = '', c = ''] = path.split('/').map((x) => { try { return decodeURIComponent(x) } catch { return x } })
  const intro = useStore((s) => !s.prefs.seenIntro)
  useEffect(() => {
    // Keep the app exactly as tall as the space above the keyboard.
    const v = window.visualViewport, d = document.documentElement.style, f = () => { d.setProperty('--vh', (v?.height ?? innerHeight) + 'px'); d.setProperty('--vt', (v?.offsetTop ?? 0) + 'px'); document.documentElement.toggleAttribute('data-kb', !!v && innerHeight - v.height > 120) }
    f(); v?.addEventListener('resize', f); v?.addEventListener('scroll', f); addEventListener('resize', f)
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSheet(null); go('/search') } else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName) && !get().sheet) { e.preventDefault(); go('/search') } }
    addEventListener('keydown', k); return () => { v?.removeEventListener('resize', f); v?.removeEventListener('scroll', f); removeEventListener('resize', f); removeEventListener('keydown', k) }
  }, [])
  const deep = a === 't' || a === 'i', at = a === 't' ? topicUrl(b) : a === 'p' ? '' : a === 'search' ? '/' : '/' + a
  const title = useStore((s) => (a === 't' ? s.topics[b]?.title : '') || ({ atlas: 'Atlas', nearby: 'Nearby', you: 'You', i: 'Idea', join: 'Nearby' } as Record<string, string>)[a] || '')
  useEffect(() => { document.title = title ? `${title} · Alive` : 'Alive' }, [title])
  return <div className={`app ${deep ? 'deep' : ''}`}><Look /><a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
    <Side at={at} />
    <div className="stage"><Net />
      <main id="main" tabIndex={-1} key={a + (deep || a === 'p' ? b : '')}>
        <Suspense fallback={null}>
          {a === 't' && b ? <TopicView k={b} tab={c} /> : a === 'i' ? <IdeaView id={b} /> : a === 'p' ? <PersonView handle={b} /> : a === 'atlas' ? <Atlas focus={b} /> : a === 'nearby' ? <Nearby /> : a === 'join' ? <Nearby code={path.slice(6)} /> : a === 'you' ? <You /> : <Home searching={a === 'search'} />}
        </Suspense>
      </main>
      {!deep && <Dock at={at} />}
    </div>
    <Sheets /><Toasts />
    {intro && a !== 'join' && <Intro />}
  </div>
}
function Intro() {
  return <div className="intro" role="dialog" aria-modal="true" aria-labelledby="hello"><div className="introin"><Mark s={72} /><h1 id="hello">Every subject has a living place to talk about it.</h1>
    <ul><li><Icon n="search" />Search for anything. If it isn’t here yet, start it.</li><li><Icon n="idea" />Ask, answer and challenge. Ideas connect to other ideas.</li><li><Icon n="nearby" />Works offline. Phones near each other can talk with no internet.</li></ul>
    <Btn look="live" autoFocus onClick={() => setPrefs({ seenIntro: true })}>Look around</Btn><p className="dim small">Conversations here are public. No account needed to read.</p></div></div>
}
