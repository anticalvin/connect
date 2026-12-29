import { create } from 'zustand'
import type { Edge, Link, Me, Node, Op, Peer, Person, Prefs, Topic, Work } from './types'
import { kv, nodesDb } from './db'
import { NEARBY } from './words'
import seed from './seed.json'

export interface TopicInfo { people: Person[]; works: Work[]; aliases: string[] }
export interface State {
  ready: boolean; topics: Record<string, Topic>; edges: Edge[]; aliases: [string, string][]; nodes: Record<string, Node>; links: Record<string, Link>
  follows: Record<string, { read: string; unread: number }>; saves: Record<string, true>; blocks: Record<string, string>; replies: string[]; recent: string[]
  info: Record<string, TopicInfo>; works: Record<string, Work>
  me: Me | null; uid: string | null; pubkey: string
  cloud: 'checking' | 'ok' | 'offline' | 'down'; live: boolean; here: number; ops: Op[]; peers: Peer[]; relay: 'off' | 'connecting' | 'on' | 'down'
  prefs: Prefs; toast: { text: string; n: number } | null; sheet: SheetName | null
}
export type SheetName =
  | { name: 'auth'; why?: string } | { name: 'password' } | { name: 'welcome' } | { name: 'profile' } | { name: 'settings' }
  | { name: 'create'; topic?: string; kind?: 'question' | 'idea' | 'source' } | { name: 'topic'; title: string; description?: string; url?: string } | { name: 'node'; id: string }
  | { name: 'link'; id: string } | { name: 'connect'; key: string } | { name: 'report'; id: string } | { name: 'work'; work: Work } | { name: 'edit'; id: string } | { name: 'follow-only' }

const nearbyRoom: Topic = { key: NEARBY, title: 'Nearby room', description: 'Only the devices connected to yours can read this. It never goes online.', field: 'other', count: 0, followers: 0, last: null, local: true }
const seedTopics = Object.fromEntries((seed.topics as string[][]).map(([key, title, field, description]) => [key, { key, title, field, description, count: 0, followers: 0, last: null }])) as Record<string, Topic>
export const defaultPrefs: Prefs = { theme: 'auto', text: 100, easyFont: false, contrast: false, calm: false, haptics: true, relay: false, wiki: true, guestName: '', seenIntro: false }

export const useStore = create<State>(() => ({
  ready: false, topics: { [NEARBY]: nearbyRoom, ...seedTopics }, edges: seed.edges as Edge[], aliases: seed.aliases as [string, string][], nodes: {}, links: {},
  follows: {}, saves: {}, blocks: {}, replies: [], recent: [], info: {}, works: {}, me: null, uid: null, pubkey: '',
  cloud: 'checking', live: false, here: 0, ops: [], peers: [], relay: 'off', prefs: defaultPrefs, toast: null, sheet: null,
}))
export const get = useStore.getState, set = useStore.setState
export const openSheet = (sheet: SheetName | null) => set({ sheet })
let tn = 0
export const toast = (text: string) => { const n = ++tn; set({ toast: { text, n } }); setTimeout(() => { if (get().toast?.n === n) set({ toast: null }) }, 4000) }

/* ---------- persistence: small things together, debounced ---------- */
const KEEP = ['topics', 'edges', 'aliases', 'links', 'follows', 'saves', 'blocks', 'replies', 'recent', 'info', 'works', 'me', 'uid', 'prefs'] as const
let t = 0
export const flushState = () => { clearTimeout(t); t = 0; const s = get(); if (s.ready) void kv.set('state', Object.fromEntries(KEEP.map((k) => [k, s[k]]))) }
useStore.subscribe((s, p) => { if (s.ready && !t && KEEP.some((k) => s[k] !== p[k])) t = window.setTimeout(flushState, 500) })
addEventListener('pagehide', flushState)

export const hydrate = async () => {
  const [saved, nodes] = await Promise.all([kv.get<Partial<State>>('state'), nodesDb.all()])
  set((s) => ({ ...saved, topics: { ...s.topics, ...saved?.topics }, prefs: { ...defaultPrefs, ...saved?.prefs }, nodes: { ...Object.fromEntries(nodes.map((n) => [n.id, n])), ...s.nodes } }))
}
export const setPrefs = (p: Partial<Prefs>) => set((s) => ({ prefs: { ...s.prefs, ...p } }))

/** Cloud copies win over copies that arrived another way; nothing else overwrites. */
export const addNodes = (list: Node[]) => {
  const now = get().nodes, fresh = list.filter((n) => { const o = now[n.id]; return !o || (n.via === 'cloud' && (o.via !== 'cloud' || o.updated !== n.updated || o.author.name !== n.author.name || o.author.avatar !== n.author.avatar)) })
  if (!fresh.length) return
  set((s) => ({ nodes: { ...s.nodes, ...Object.fromEntries(fresh.map((n) => [n.id, n])) } }))
  void nodesDb.put(fresh)
}
export const patchNode = (id: string, p: Partial<Node>) => { const n = get().nodes[id]; if (!n) return; const next = { ...n, ...p }; set((s) => ({ nodes: { ...s.nodes, [id]: next } })); void nodesDb.put([next]) }
export const dropNodes = (ids: string[]) => { if (!ids.length) return; set((s) => { const nodes = { ...s.nodes }; ids.forEach((i) => delete nodes[i]); return { nodes } }); void nodesDb.del(ids) }
