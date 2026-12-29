// Relays: optional, off until someone turns them on. Public Nostr servers that nobody in
// particular owns, so a topic can carry on when Alive's own cloud is unreachable.
import type { SignedEvent } from './types'
import { kv } from './db'
import { get, set, useStore } from './store'
import { onCarry, receive } from './sync'
import { topicTag } from './identity'
import { setCourier } from './mesh'
import { NEARBY } from './words'

const RELAYS: string[] = (import.meta.env.VITE_ALIVE_RELAYS || 'wss://relay.damus.io,wss://nos.lol,wss://relay.primal.net').split(',')
const socks = new Map<string, WebSocket>(), again = new Map<string, number>()
let pending: SignedEvent[] = [], topic: string | null = null
const up = () => [...socks.values()].filter((w) => w.readyState === 1)
const status = () => set({ relay: !get().prefs.relay ? 'off' : up().length ? 'on' : [...socks.values()].some((w) => w.readyState === 0) ? 'connecting' : 'down' })
const ask = (w: WebSocket) => { if (w.readyState === 1 && topic && topic !== NEARBY) w.send(JSON.stringify(['REQ', 'topic', { kinds: [1111], '#I': [topicTag(topic)], limit: 100 }])) }
const keep = () => void kv.set('relay-pending', pending)
function dial(url: string, wait = 2000) {
  if (!get().prefs.relay || socks.has(url)) return
  let w: WebSocket; try { w = new WebSocket(url) } catch { return }
  socks.set(url, w); status()
  w.onopen = () => { wait = 2000; status(); ask(w); pending.forEach((e) => w.send(JSON.stringify(['EVENT', e]))) }
  w.onmessage = (m) => {
    if (typeof m.data !== 'string' || m.data.length > 60000) return
    try { const d = JSON.parse(m.data); if (d[0] === 'EVENT' && d[1] === 'topic') void receive(d[2], 'relay'); if (d[0] === 'OK' && d[2]) { pending = pending.filter((e) => e.id !== d[1]); keep() } } catch { /* not for us */ }
  }
  w.onclose = () => { if (socks.get(url) !== w) return; socks.delete(url); status(); if (get().prefs.relay) again.set(url, window.setTimeout(() => dial(url, Math.min(wait * 2, 60000)), wait)) }
}
const publish = (e: SignedEvent) => { if (pending.some((x) => x.id === e.id)) return; pending = [...pending, e].slice(-200); keep(); up().forEach((w) => w.send(JSON.stringify(['EVENT', e]))) }
function toggle(on: boolean) { if (on) RELAYS.forEach((u) => dial(u)); else { again.forEach((t) => clearTimeout(t)); again.clear(); const all = [...socks.values()]; socks.clear(); all.forEach((w) => w.close()); status() } }
export const listen = (key: string | null) => { topic = key; up().forEach((w) => { w.send(JSON.stringify(['CLOSE', 'topic'])); ask(w) }) }
export async function startRelay() {
  pending = (await kv.get<SignedEvent[]>('relay-pending')) ?? []
  onCarry((e, bridge) => { if (bridge && get().prefs.relay) publish(e) })
  setCourier((e) => { if (get().prefs.relay) publish(e) }) // carry a neighbour's words, only if they agreed
  useStore.subscribe((s, p) => { if (s.prefs.relay !== p.prefs.relay) toggle(s.prefs.relay) })
  toggle(get().prefs.relay); addEventListener('online', () => toggle(get().prefs.relay))
}
