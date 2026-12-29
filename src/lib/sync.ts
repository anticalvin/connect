import type { Edge, Kind, Link, LinkRelation, Me, Node, Op, Person, Relation, SignedEvent, Topic, Work } from './types'
import { addNodes, dropNodes, get, patchNode, set, toast, openSheet } from './store'
import { CloudError, rpc, sb } from './cloud'
import { eventsDb, nodesDb, opsDb } from './db'
import { readEvent, signNode } from './identity'
import { NEARBY, slug } from './words'

type Wire = Omit<Node, 'via'>
const fromCloud = (l: Wire[]) => l.map((n) => ({ ...n, via: 'cloud' as const }))
const quiet = (p: Promise<unknown>) => void p.catch(() => {})
export const myId = () => get().uid ?? 'key:' + get().pubkey
export const isMine = (n: Node) => n.author.id === get().uid || (!!n.key && n.key === get().pubkey) || n.author.id === 'key:' + get().pubkey
const author = (): Person => { const { me, uid, prefs, pubkey } = get(); return me && uid ? { id: uid, handle: me.handle, name: me.name || me.handle, avatar: me.avatar, verified: me.verified } : { id: uid ?? 'key:' + pubkey, handle: '', name: prefs.guestName || 'Guest' } }

/* ---------- outbox ---------- */
let seq = Date.now(), flushing = false, retry = 0, wait = 2000
export async function loadOps() { const ops = await opsDb.all(); seq = Math.max(seq, ...ops.map((o) => o.seq + 1)); set({ ops }) }
function queue(fn: string, args: Record<string, unknown>, ref?: string) {
  const op: Op = { seq: seq++, fn, args, owner: get().uid, ref }
  set((s) => ({ ops: [...s.ops, op] })); void opsDb.put([op]); void flush()
}
const dropOp = (op: Op) => { set((s) => ({ ops: s.ops.filter((o) => o.seq !== op.seq) })); void opsDb.del([op.seq]) }
export async function flush() {
  if (flushing || !get().uid) return
  flushing = true; clearTimeout(retry)
  try {
    for (;;) {
      const uid = get().uid, op = get().ops.find((o) => !o.failed && o.owner === uid)
      if (!op || !uid) { wait = 2000; break }
      try {
        const r = await rpc<Wire | Topic | null>(op.fn, op.args)
        if (op.fn === 'alive_post' && r) { const n = r as Wire; if (!get().ops.some((o) => o.ref === n.id && o.seq !== op.seq)) { addNodes(fromCloud([n])); patchNode(n.id, { ...n, via: 'cloud' }) } }
        if (op.fn === 'alive_start_topic' && r) { const t = r as Topic; set((s) => ({ topics: { ...s.topics, [t.key]: t } })) }
        dropOp(op)
      } catch (e) {
        if (e instanceof CloudError && e.kind !== 'refused') { wait = e.kind === 'slow' ? 20000 : Math.min(wait * 2, 60000); retry = window.setTimeout(flush, wait); break }
        const failed = { ...op, failed: (e as Error).message }
        set((s) => ({ ops: s.ops.map((o) => (o.seq === op.seq ? failed : o)) })); void opsDb.put([failed])
        toast(`Not sent. ${failed.failed}`)
      }
    }
  } finally { flushing = false }
}
export function retryOp(id: string) { set((s) => ({ ops: s.ops.map((o) => (o.ref === id ? { ...o, failed: undefined } : o)) })); void opsDb.put(get().ops.filter((o) => o.ref === id)); void flush() }
export function discard(id: string) { get().ops.filter((o) => o.ref === id).forEach(dropOp); dropNodes([id]); void dropEvents([id]) }
async function dropEvents(ids: string[]) { const gone = (await eventsDb.all()).filter((e) => ids.includes(e.tags.find((t) => t[0] === 'alive')?.[1] ?? '')); await eventsDb.del(gone.map((e) => e.id)) }
/** Things written before signing in belong to nobody until the person says they are theirs. */
export const guestOps = (ops: Op[]) => ops.filter((o) => o.owner === null)
export function claimGuest(send: boolean) {
  const mine = guestOps(get().ops), uid = get().uid
  if (!send) { mine.forEach((o) => { dropOp(o) }); return }
  const next = mine.map((o) => ({ ...o, owner: uid })); set((s) => ({ ops: s.ops.map((o) => next.find((x) => x.seq === o.seq) ?? o) })); void opsDb.put(next)
  const a = author(); next.forEach((o) => { if (o.ref) patchNode(o.ref, { author: a }) }); void flush()
}

/* ---------- writing ---------- */
type Carrier = (e: SignedEvent, bridge: boolean) => void
const carriers: Carrier[] = []
export const onCarry = (c: Carrier) => { carriers.push(c) }
function ensureTopic(key: string) { const t = get().topics[key]; if (t?.local && key !== NEARBY && !get().ops.some((o) => o.fn === 'alive_start_topic' && o.ref === key)) queue('alive_start_topic', { p: { key, title: t.title, description: t.description, field: t.field } }, key) }

export function post(d: { topic: string; body: string; kind?: Kind; url?: string; parent?: string | null; relation?: Relation | null; post?: string | null }): Node {
  const now = new Date().toISOString(), room = d.topic === NEARBY
  const n: Node = { id: crypto.randomUUID(), topic: d.topic, kind: d.kind ?? 'say', body: d.body.trim(), url: d.url || null, parent: d.parent ?? null, relation: d.parent ? d.relation ?? 'reply' : null, post: d.post ?? null, at: now, written: now, author: author(), via: 'here', key: get().pubkey }
  addNodes([n])
  if (!room) { ensureTopic(d.topic); queue('alive_post', { p: { id: n.id, topic: n.topic, kind: n.kind, body: n.body, url: n.url, parent: n.parent, relation: n.relation, post: n.post, written: n.written } }, n.id) }
  const t = get().topics[d.topic], bridge = get().prefs.relay && !room, e = signNode(n, t?.title ?? d.topic, t?.field ?? 'other', bridge)
  void eventsDb.put([e]); carriers.forEach((c) => c(e, bridge))
  if (!room && get().uid && !get().follows[d.topic]) follow(d.topic, true)
  return n
}
/** A signed message that arrived from another device or a relay. Returns true if it was new. */
export async function receive(e: SignedEvent, via: 'nearby' | 'relay') {
  const r = readEvent(e); if (!r) return false
  const { node, title, field } = r, s = get()
  if (s.blocks[node.author.id] || (via === 'relay' && node.topic === NEARBY)) return false
  if (s.nodes[node.id]) return false
  if (!s.topics[node.topic]) set((x) => ({ topics: { ...x.topics, [node.topic]: { key: node.topic, title: slug(title) === node.topic ? title : node.topic, description: '', field: field || 'other', count: 0, followers: 0, last: node.at, local: true } } }))
  addNodes([{ ...node, via }]); await eventsDb.put([e])
  return true
}
export function startTopic(t: { title: string; description: string; field: string }, near: string[], url?: string) {
  const key = slug(t.title)
  if (!get().topics[key]) {
    set((s) => ({ topics: { ...s.topics, [key]: { ...t, title: t.title.trim(), key, count: 0, followers: 0, last: null, local: true, by: s.uid } } }))
    ensureTopic(key); near.forEach((k) => connect(key, k))
    if (url && get().uid) post({ topic: key, kind: 'source', url, body: `Background reading on ${t.title.trim()}` })
  }
  if (get().uid) follow(key, true)
  return key
}
export function connect(a: string, b: string, relation: 'related' | 'part_of' = 'related') {
  if (a === b || get().edges.some((e) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a))) return
  ensureTopic(a); ensureTopic(b); set((s) => ({ edges: [...s.edges, [a, b, relation, s.uid] as Edge] })); queue('alive_connect', { p_source: a, p_target: b, p_relation: relation })
}
export function disconnect(a: string, b: string) { set((s) => ({ edges: s.edges.filter((e) => !((e[0] === a && e[1] === b) || (e[0] === b && e[1] === a))) })); queue('alive_disconnect', { p_source: a, p_target: b }) }
export function linkIdeas(from: string, to: string, relation: LinkRelation) {
  const l: Link = { id: crypto.randomUUID(), from, to, relation, by: get().uid ?? undefined }
  set((s) => ({ links: { ...s.links, [l.id]: l } })); queue('alive_link', { p: { id: l.id, from, to, relation } })
}
export function unlink(id: string) { set((s) => { const links = { ...s.links }; delete links[id]; return { links } }); queue('alive_unlink', { p_id: id }) }
export function follow(key: string, on: boolean) {
  set((s) => { const follows = { ...s.follows }; if (on) follows[key] = { read: new Date().toISOString(), unread: 0 }; else delete follows[key]; return { follows } })
  ensureTopic(key); if (get().uid) queue('alive_follow', { p_key: key, p_on: on })
}
export function save(id: string, on: boolean) { set((s) => { const saves = { ...s.saves }; if (on) saves[id] = true; else delete saves[id]; return { saves } }); if (get().uid) queue('alive_save', { p_id: id, p_on: on }) }
export function edit(id: string, body: string) { patchNode(id, { body: body.trim(), edited: true }); queue('alive_edit', { p_id: id, p_body: body }, id) }
export function remove(id: string) {
  const pending = get().ops.some((o) => o.ref === id && o.fn === 'alive_post')
  if (pending) return discard(id)
  if (get().nodes[id]?.via === 'here') { dropNodes([id]); void dropEvents([id]); return }
  patchNode(id, { body: '', url: null, post: null, deleted: true }); void dropEvents([id]); queue('alive_delete', { p_id: id })
}
export function block(p: Person, on: boolean) {
  set((s) => { const blocks = { ...s.blocks }; if (on) blocks[p.id] = p.handle || p.name; else delete blocks[p.id]; return { blocks } })
  if (get().uid && !p.id.startsWith('key:')) queue('alive_block', { p_user: p.id, p_on: on })
}
export const report = (id: string, reason: string, note: string) => queue('alive_report', { p_node: id, p_topic: null, p_reason: reason, p_note: note })

/* ---------- reading ---------- */
export async function loadAtlas() {
  const a = await rpc<{ topics: Topic[]; edges: Edge[]; aliases: [string, string][] }>('alive_atlas')
  set((s) => {
    const local = Object.values(s.topics).filter((t) => t.local), keys = new Set(local.map((t) => t.key)), pairs = new Set(a.edges.map((e) => e.slice(0, 2).sort().join()))
    return { topics: { ...Object.fromEntries(local.map((t) => [t.key, t])), ...Object.fromEntries(a.topics.map((t) => [t.key, t])) }, aliases: a.aliases, edges: [...a.edges, ...s.edges.filter((e) => (keys.has(e[0]) || keys.has(e[1]) || s.ops.some((o) => o.fn === 'alive_connect' && o.args.p_source === e[0] && o.args.p_target === e[1])) && !pairs.has(e.slice(0, 2).sort().join()))] }
  })
}
export async function loadRecent() { const l = fromCloud(await rpc<Wire[]>('alive_recent')); addNodes(l); set({ recent: l.map((n) => n.id) }) }
export async function loadMe() {
  if (!get().uid) return
  const r = await rpc<{ profile: Me; follows: { key: string; read: string; unread: number }[]; saves: Wire[]; blocks: { id: string; handle: string }[]; replies: Wire[] } | null>('alive_me')
  if (!r) { openSheet({ name: 'welcome' }); return }
  addNodes(fromCloud([...r.saves, ...r.replies]))
  const busy = get().ops.length > 0 // do not undo taps that have not been sent yet
  set((s) => ({ me: r.profile, replies: r.replies.map((n) => n.id), ...(busy ? {} : {
    follows: Object.fromEntries(r.follows.map((f) => [f.key, { read: f.read, unread: f.key === open ? 0 : f.unread }])), saves: Object.fromEntries(r.saves.map((n) => [n.id, true as const])),
    blocks: { ...Object.fromEntries(Object.entries(s.blocks).filter(([k]) => k.startsWith('key:'))), ...Object.fromEntries(r.blocks.map((b) => [b.id, b.handle])) } }) }))
  if (!r.profile.welcomed && !get().sheet) openSheet({ name: 'welcome' })
}
const since: Record<string, string> = {}
export const more: Record<string, boolean> = {}
export async function loadTalk(key: string) {
  const r = await rpc<{ nodes: Wire[]; parents: Wire[]; more: boolean; now: string }>('alive_talk', { p_topic: key })
  since[key] = r.now; more[key] = r.more
  // anything cached in this stretch that the cloud no longer returns was hidden or removed
  const ids = new Set(r.nodes.map((n) => n.id)), from = r.more ? r.nodes[0]?.at ?? '' : ''
  dropNodes(Object.values(get().nodes).filter((n) => n.topic === key && n.via === 'cloud' && n.at >= from && n.at <= r.now && !ids.has(n.id)).map((n) => n.id))
  addNodes(fromCloud([...r.nodes, ...r.parents])); void loadWorks(r.nodes)
}
export async function loadOlder(key: string, before: Node) {
  const r = await rpc<{ nodes: Wire[]; parents: Wire[]; more: boolean }>('alive_talk', { p_topic: key, p_before: before.at, p_before_id: before.id })
  more[key] = r.more; addNodes(fromCloud([...r.nodes, ...r.parents])); void loadWorks(r.nodes)
}
export async function catchUp(key: string) {
  if (!since[key]) return loadTalk(key)
  const r = await rpc<{ nodes: Wire[]; now: string }>('alive_since', { p_topic: key, p_since: new Date(Date.parse(since[key]) - 10000).toISOString() })
  since[key] = r.now; addNodes(fromCloud(r.nodes)); void loadWorks(r.nodes)
}
export async function loadInfo(key: string) {
  const r = await rpc<{ topic: Topic; edges: Edge[]; near: Topic[]; aliases: string[]; people: Person[]; works: Work[] } | null>('alive_topic', { p_key: key })
  if (!r) return
  set((s) => ({ topics: { ...s.topics, ...Object.fromEntries(r.near.map((t) => [t.key, t])), [key]: r.topic }, info: { ...s.info, [key]: { people: r.people, works: r.works, aliases: r.aliases } }, works: { ...s.works, ...Object.fromEntries(r.works.map((w) => [w.id, w])) },
    edges: [...s.edges.filter((e) => e[0] !== key && e[1] !== key || s.ops.some((o) => o.fn === 'alive_connect' && o.args.p_source === e[0] && o.args.p_target === e[1])), ...r.edges] }))
}
const keepLinks = (l: Link[]) => { if (l.length) set((s) => ({ links: { ...s.links, ...Object.fromEntries(l.map((x) => [x.id, x])) } })) }
export async function loadIdeas(key: string) { const r = await rpc<{ nodes: Wire[]; links: Link[] }>('alive_ideas', { p_topic: key }); addNodes(fromCloud(r.nodes)); keepLinks(r.links) }
export async function loadIdea(id: string) { const r = await rpc<{ nodes: Wire[]; links: Link[] }>('alive_idea', { p_id: id }); addNodes(fromCloud(r.nodes)); keepLinks(r.links); void loadWorks(r.nodes); return r.nodes.some((n) => n.id === id) }
async function loadWorks(l: { post: string | null }[]) { const ids = [...new Set(l.map((n) => n.post).filter((p): p is string => !!p && !get().works[p]))]; if (ids.length) try { const w = await rpc<Work[]>('alive_works', { p_ids: ids }); set((s) => ({ works: { ...s.works, ...Object.fromEntries(w.map((x) => [x.id, x])) } })) } catch { /* shown without its picture until next time */ } }
export async function searchCloud(q: string) { const r = await rpc<{ topics: Topic[]; nodes: Wire[]; people: Person[] }>('alive_search', { p_q: q }); addNodes(fromCloud(r.nodes)); set((s) => ({ topics: { ...s.topics, ...Object.fromEntries(r.topics.map((t) => [t.key, t])) } })); return r }

/* ---------- the open conversation, live ---------- */
let open: string | null = null, channel: ReturnType<typeof sb.channel> | null = null, ping = 0
const seat = crypto.randomUUID()
export function enter(key: string) {
  open = key; markRead(key)
  if (key === NEARBY) return leave
  quiet(loadTalk(key)); quiet(loadInfo(key)); quiet(loadIdeas(key))
  const c = sb.channel(`alive:${key}`, { config: { presence: { key: seat } } }); channel = c
  const count = () => { if (channel === c) set({ here: Object.keys(c.presenceState()).length }) }
  c.on('postgres_changes', { event: '*', schema: 'public', table: 'alive_nodes', filter: `topic_key=eq.${key}` }, () => { clearTimeout(ping); ping = window.setTimeout(() => quiet(catchUp(key)), 120) })
    .on('presence', { event: 'sync' }, count)
    .subscribe((st) => { if (channel !== c) return; const live = st === 'SUBSCRIBED'; set({ live }); if (live) { void c.track({}); quiet(catchUp(key)) } })
  return leave
}
function leave() { if (open) markRead(open); open = null; if (channel) void sb.removeChannel(channel); channel = null; set({ live: false, here: 0 }) }
export function markRead(key: string) {
  const f = get().follows[key]; if (!f) return
  const at = new Date().toISOString(); set((s) => ({ follows: { ...s.follows, [key]: { read: at, unread: 0 } } }))
  if (get().uid) quiet(rpc('alive_read', { p_key: key, p_at: at }))
}

export function refresh() { quiet(Promise.all([loadAtlas(), loadRecent(), loadMe()])); void flush(); if (open && open !== NEARBY) quiet(catchUp(open)) }
export function startSync() {
  sb.auth.onAuthStateChange((ev, session) => {
    const uid = session?.user.id ?? null, was = get().uid
    // Losing the network can end a refresh without ending the session, so only an explicit sign out clears you.
    if (!uid && ev !== 'SIGNED_OUT') return
    if (uid !== was) set({ uid, ...(uid ? {} : { me: null, follows: {}, saves: {}, replies: [], blocks: {} }), ...(was && uid ? { me: null, follows: {}, saves: {}, replies: [] } : {}) })
    if (ev === 'PASSWORD_RECOVERY') openSheet({ name: 'password' })
    if (uid && (ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION') && uid !== was) setTimeout(() => { quiet(loadMe().then(() => { if (guestOps(get().ops).length && !get().sheet) toast('You wrote things before signing in. Find them in You.') })); void flush() }, 0)
  })
  refresh()
  addEventListener('online', refresh)
  addEventListener('offline', () => set({ cloud: 'offline', live: false }))
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
  let n = 0
  setInterval(() => {
    if (document.hidden) return; n++
    const s = get()
    if (open && open !== NEARBY && !s.live) quiet(catchUp(open)) // realtime is a nicety, not a dependency
    if (n % 4 === 0) { quiet(loadMe()); quiet(loadRecent()) }
    if (s.cloud !== 'ok' && n % 2 === 0) refresh()
  }, 15000)
}
export async function clearDevice() {
  const keep = new Set([...get().ops.map((o) => o.ref), ...Object.values(get().nodes).filter((n) => n.via === 'here').map((n) => n.id)])
  const nodes = Object.fromEntries(Object.entries(get().nodes).filter(([k]) => keep.has(k))); set({ nodes, info: {}, works: {}, links: {}, recent: [] })
  await nodesDb.clear(); await nodesDb.put(Object.values(nodes)); const ev = (await eventsDb.all()).filter((e) => !keep.has(e.tags.find((t) => t[0] === 'alive')?.[1])); await eventsDb.del(ev.map((e) => e.id)); refresh()
}
