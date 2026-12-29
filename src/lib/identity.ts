// Each device holds a portable signing key (secp256k1 / BIP-340, the scheme Nostr uses).
// It signs everything written here, so a message can travel phone to phone or through a
// relay and still be shown to come from the same key, with no server involved.
import { schnorr } from '@noble/curves/secp256k1.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex as hex, hexToBytes as bytes, utf8ToBytes } from '@noble/hashes/utils.js'
import type { Kind, Node, Relation, SignedEvent } from './types'
import { kv } from './db'
import { get, set } from './store'
import { NEARBY, slug } from './words'

const EVENT_KIND = 1111 // NIP-22: a comment on something outside Nostr; here, a topic
let secret: Uint8Array | null = null
export async function loadKey() {
  const saved = await kv.get<string>('key')
  secret = saved ? bytes(saved) : schnorr.utils.randomSecretKey()
  if (!saved) await kv.set('key', hex(secret))
  set({ pubkey: hex(schnorr.getPublicKey(secret)) })
}
export const exportKey = () => (secret ? hex(secret) : '')
export async function importKey(text: string) {
  const k = text.trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(k)) throw new Error('A recovery key is 64 letters and numbers. Check you copied all of it.')
  let pub: string
  try { pub = hex(schnorr.getPublicKey(bytes(k))) } catch { throw new Error('That is not a valid recovery key.') }
  secret = bytes(k); await kv.set('key', k); set({ pubkey: pub })
}
export const fingerprint = (k: string) => `${k.slice(0, 4)} ${k.slice(4, 8)}`

const digest = (e: Omit<SignedEvent, 'id' | 'sig'>) => sha256(utf8ToBytes(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])))
export const topicTag = (key: string) => `alive:topic:${key}`

export function signNode(n: Node, title: string, field: string, bridge: boolean): SignedEvent {
  const a = topicTag(n.topic)
  const tags = [['I', a], ['K', 'alive:topic'], ['i', a], ['k', 'alive:topic'], ['alive', n.id, n.kind, n.relation ?? '', n.parent ?? ''], ['title', title, field], ['name', n.author.name]]
  if (n.url) tags.push(['r', n.url])
  if (bridge) tags.push(['bridge']) // the author agreed to public relays, so anyone may carry it there
  const e = { pubkey: get().pubkey, created_at: Math.floor(Date.parse(n.written) / 1000), kind: EVENT_KIND, tags, content: n.body }
  const id = digest(e)
  return { ...e, id: hex(id), sig: hex(schnorr.sign(id, secret!)) }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const clean = (s: unknown, n: number) => String(s ?? '').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n)
/** Never trust what arrives: check shape, size, clock and signature before showing any of it. */
export function readEvent(e: SignedEvent): { node: Node; title: string; field: string; bridge: boolean } | null {
  try {
    if (e.kind !== EVENT_KIND || typeof e.content !== 'string' || !e.content.trim() || e.content.length > 4000 || !Array.isArray(e.tags) || e.tags.length > 20) return null
    if (!Number.isInteger(e.created_at) || e.created_at > Date.now() / 1000 + 600 || e.created_at < 1.7e9) return null
    if (!/^[0-9a-f]{64}$/.test(e.pubkey) || !/^[0-9a-f]{128}$/.test(e.sig)) return null
    const id = digest(e)
    if (hex(id) !== e.id || !schnorr.verify(bytes(e.sig), id, bytes(e.pubkey))) return null
    const tag = (k: string) => e.tags.find((t) => t[0] === k), a = tag('alive'), topic = tag('I')?.[1]?.replace(/^alive:topic:/, '') ?? ''
    if (!a || !UUID.test(a[1]) || (topic !== NEARBY && (!topic || slug(topic) !== topic))) return null
    const kind = (['say', 'question', 'idea', 'source'] as Kind[]).find((k) => k === a[2]); if (!kind) return null
    const relation = (['reply', 'answers', 'supports', 'challenges', 'builds_on'] as Relation[]).find((r) => r === a[3]) ?? null
    const url = tag('r')?.[1], at = new Date(e.created_at * 1000).toISOString()
    const node: Node = {
      id: a[1], topic, kind, body: e.content, url: url && url.length <= 2000 && /^https?:\/\//i.test(url) ? url : null, parent: UUID.test(a[4] ?? '') ? a[4] : null, relation, post: null,
      at, written: at, via: 'nearby', key: e.pubkey, author: { id: 'key:' + e.pubkey, handle: '', name: clean(tag('name')?.[1], 60) || 'Someone' },
    }
    return { node, title: clean(tag('title')?.[1], 80) || topic, field: clean(tag('title')?.[2], 20), bridge: !!tag('bridge') }
  } catch { return null }
}
