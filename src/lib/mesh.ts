// Nearby: phones talk straight to each other over the Wi-Fi or hotspot they share. No server,
// no internet. A browser cannot use Bluetooth the way Bitchat does, so two devices meet by
// showing each other a QR code (a hand-carried WebRTC handshake). After that the shape is the
// same as a mesh: signed messages, passed on from device to device, each kept and offered to
// whoever joins next. New arrivals are introduced to everyone else automatically.
import type { Peer, SignedEvent } from './types'
import { eventsDb } from './db'
import { get, set, toast } from './store'
import { onCarry, receive } from './sync'
import { hap } from './feel'

const ID = crypto.randomUUID().slice(0, 8), MAX = 8, HOPS = 6
interface Conn { id: string; pc: RTCPeerConnection; dc?: RTCDataChannel; ready: boolean; name: string }
type Frame =
  | { t: 'hello'; id: string; name: string; key: string } | { t: 'have'; ids: string[] } | { t: 'want'; ids: string[] } | { t: 'ev'; ev: SignedEvent; ttl: number }
  | { t: 'peers'; ids: string[] } | { t: 'sig'; to: string; from: string; code: string } | { t: 'ping' }
const conns = new Map<string, Conn>(), dialing = new Map<string, Conn>(), seen = new Set<string>()
const myName = () => get().me?.name || get().me?.handle || get().prefs.guestName || 'Guest'

/* ---------- handshake: a session description squeezed small enough for a QR code ---------- */
const b64 = (h: string) => btoa(String.fromCharCode(...h.split(':').map((x) => parseInt(x, 16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => [...atob(s.replace(/-/g, '+').replace(/_/g, '/'))].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()).join(':')
export function pack(type: 'offer' | 'answer', sdp: string) {
  const f = (r: RegExp) => sdp.match(r)?.[1] ?? '', cands = [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)].map((m) => `${m[1]}:${m[2]}`)
  return ['a1', type === 'offer' ? 'o' : 'r', ID, f(/a=ice-ufrag:(\S+)/), f(/a=ice-pwd:(\S+)/), b64(f(/a=fingerprint:sha-256 (\S+)/i)), [...new Set(cands)].slice(0, 5).join(',')].join('~')
}
export function unpack(code: string): { type: 'offer' | 'answer'; id: string; sdp: string } {
  const raw = decodeURIComponent(code.trim().replace(/^.*#\/join\//, '')), p = raw.split('~')
  if (p[0] !== 'a1' || p.length !== 7 || !/^[0-9a-f]{8}$/.test(p[2]) || !p.slice(3, 6).every((x) => /^[\w+/-]+$/.test(x)) || !/^[\w.:,-]*$/.test(p[6])) throw new Error('That isn’t an Alive code. Ask them to open Nearby and show theirs.')
  const cand = p[6].split(',').filter(Boolean).map((c, i) => { const j = c.lastIndexOf(':'); return `a=candidate:${i + 1} 1 udp ${2113937151 - i} ${c.slice(0, j)} ${+c.slice(j + 1)} typ host generation 0` })
  const offer = p[1] === 'o'
  return { type: offer ? 'offer' : 'answer', id: p[2], sdp: ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', ...cand, `a=ice-ufrag:${p[3]}`, `a=ice-pwd:${p[4]}`, `a=fingerprint:sha-256 ${unb64(p[5])}`, `a=setup:${offer ? 'actpass' : 'active'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', ''].join('\r\n') }
}
const gathered = (pc: RTCPeerConnection) => new Promise<void>((ok) => { if (pc.iceGatheringState === 'complete') return ok(); const t = setTimeout(ok, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok() } }) })
const newPc = () => { if (!('RTCPeerConnection' in window)) throw new Error('This browser can’t connect to nearby devices.'); return new RTCPeerConnection({ iceServers: [] }) } // no servers: the addresses never leave the room

async function makeOffer(id = '') {
  const pc = newPc(), c: Conn = { id, pc, ready: false, name: '' }
  wire(c, pc.createDataChannel('alive')); await pc.setLocalDescription(await pc.createOffer()); await gathered(pc)
  const code = pack('offer', pc.localDescription!.sdp)
  if (code.endsWith('~')) { pc.close(); throw new Error('No local network found. Join the same Wi-Fi, or turn on a hotspot, then try again.') }
  return { c, code }
}
async function takeAnswer(c: Conn, code: string) { const a = unpack(code); if (a.type !== 'answer') throw new Error('That’s a first code. Scan the reply code on their screen instead.'); c.id = a.id; await c.pc.setRemoteDescription(a) }
async function makeAnswer(code: string) {
  const o = unpack(code); if (o.type !== 'offer') throw new Error('That’s a reply code. It goes to the phone that showed the first one.')
  if (o.id === ID) throw new Error('That’s your own code. Scan it with the other phone.')
  const pc = newPc(), c: Conn = { id: o.id, pc, ready: false, name: '' }
  pc.ondatachannel = (e) => wire(c, e.channel); await pc.setRemoteDescription(o); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc)
  return { c, code: pack('answer', pc.localDescription!.sdp) }
}
const opened = (c: Conn, ms = 90000) => new Promise<void>((ok, no) => { const t = setInterval(() => { if (c.ready) { clearInterval(t); clearTimeout(k); ok() } else if (c.pc.connectionState === 'failed' || c.pc.connectionState === 'closed') { clearInterval(t); clearTimeout(k); no(new Error('They couldn’t reach each other. Check both phones are on the same Wi-Fi or hotspot. Some public Wi-Fi blocks this; a phone hotspot works.')) } }, 150), k = setTimeout(() => { clearInterval(t); c.pc.close(); no(new Error('That took too long. Start again with fresh codes.')) }, ms) })

/** First phone: show `code`, then feed back what the other phone shows. */
export async function host() { const { c, code } = await makeOffer(); return { code, accept: async (reply: string) => { await takeAnswer(c, reply); await opened(c, 20000) }, cancel: () => { if (!c.ready) c.pc.close() } } }
/** Second phone: give it the first code, show the reply it returns. */
export async function join(offer: string) { const { c, code } = await makeAnswer(offer); return { code, done: opened(c, 180000), cancel: () => { if (!c.ready) c.pc.close() } } }

/* ---------- links ---------- */
const send = (c: Conn, f: Frame) => { try { if (c.dc?.readyState === 'open') c.dc.send(JSON.stringify(f)) } catch { /* the close handler tidies up */ } }
const show = () => set({ peers: [...conns.values()].map((c): Peer => ({ id: c.id, name: c.name || 'Connecting', key: c.id })) })
function wire(c: Conn, dc: RTCDataChannel) {
  c.dc = dc
  const start = () => { send(c, { t: 'hello', id: ID, name: myName(), key: get().pubkey }) }
  if (dc.readyState === 'open') start(); else dc.onopen = start
  dc.onmessage = (e) => { if (typeof e.data === 'string' && e.data.length < 200000) void take(c, e.data) }
  const end = () => { if (conns.get(c.id) === c) { conns.delete(c.id); show(); if (c.name) toast(`${c.name} left`) } c.pc.close() }
  dc.onclose = end; c.pc.addEventListener('connectionstatechange', () => { if (c.pc.connectionState === 'failed') end() })
}
async function take(c: Conn, raw: string) {
  let f: Frame; try { f = JSON.parse(raw) } catch { return }
  const ids = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string').slice(0, 1000) : [])
  if (f.t === 'hello' && !c.ready) {
    if (conns.has(f.id)) { c.pc.close(); return }
    c.id = String(f.id).slice(0, 8); c.name = String(f.name).slice(0, 60) || 'Someone'; c.ready = true; conns.set(c.id, c); dialing.delete(c.id); show(); hap('ok'); toast(`Connected to ${c.name}`)
    send(c, { t: 'have', ids: (await eventsDb.all()).sort((a, b) => b.created_at - a.created_at).slice(0, 1000).map((e) => e.id) })
    conns.forEach((o) => send(o, { t: 'peers', ids: [...conns.keys()] }))
  }
  if (!c.ready) return
  if (f.t === 'have') { const mine = new Set((await eventsDb.all()).map((e) => e.id)), miss = ids(f.ids).filter((i) => !mine.has(i)); if (miss.length) send(c, { t: 'want', ids: miss }) }
  if (f.t === 'want') { const w = new Set(ids(f.ids)); for (const ev of await eventsDb.all()) if (w.has(ev.id)) send(c, { t: 'ev', ev, ttl: HOPS }) }
  if (f.t === 'ev' && f.ev && !seen.has(f.ev.id)) {
    seen.add(f.ev.id); if (seen.size > 5000) seen.clear()
    if (await receive(f.ev, 'nearby')) { const ttl = Math.min(HOPS, +f.ttl || 0) - 1; if (ttl > 0) conns.forEach((o) => { if (o !== c) send(o, { t: 'ev', ev: f.ev, ttl }) }); if (f.ev.tags.some((t) => t[0] === 'bridge')) courier?.(f.ev) }
  }
  if (f.t === 'peers') for (const id of ids(f.ids)) if (/^[0-9a-f]{8}$/.test(id) && ID < id && !conns.has(id) && !dialing.has(id) && conns.size + dialing.size < MAX) void introduce(id, c)
  if (f.t === 'sig' && /^[0-9a-f]{8}$/.test(f.from)) {
    if (f.to !== ID) { const o = conns.get(f.to); if (o && conns.get(f.from) === c) send(o, f); return }
    try {
      const d = dialing.get(f.from)
      if (unpack(f.code).type === 'answer') { if (d) await takeAnswer(d, f.code) }
      else if (!conns.has(f.from) && conns.size < MAX) { const a = await makeAnswer(f.code); send(c, { t: 'sig', to: f.from, from: ID, code: a.code }) }
    } catch { /* an introduction that fails costs nothing: messages still hop through the middle */ }
  }
}
async function introduce(id: string, via: Conn) {
  dialing.set(id, { id, pc: null as never, ready: false, name: '' })
  try { const { c, code } = await makeOffer(id); dialing.set(id, c); send(via, { t: 'sig', to: id, from: ID, code }); await opened(c, 20000) } catch { /* see above */ } finally { dialing.delete(id) }
}
export const hangUp = () => { conns.forEach((c) => c.pc.close()); conns.clear(); show() }
let courier: ((e: SignedEvent) => void) | null = null
export const setCourier = (f: typeof courier) => { courier = f }
export function startMesh() { onCarry((ev) => { seen.add(ev.id); conns.forEach((c) => send(c, { t: 'ev', ev, ttl: HOPS })) }); setInterval(() => conns.forEach((c) => send(c, { t: 'ping' })), 10000) }
