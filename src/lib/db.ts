// Everything Alive knows is kept on the device first. If storage is blocked (some private
// windows), the app still runs for the session.
import type { Node, Op, SignedEvent } from './types'
type Store = 'kv' | 'nodes' | 'ops' | 'events'
let open: Promise<IDBDatabase> | null = null
const db = () => (open ??= new Promise((ok, no) => {
  const r = indexedDB.open('alive', 1)
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('nodes', { keyPath: 'id' }); d.createObjectStore('ops', { keyPath: 'seq' }); d.createObjectStore('events', { keyPath: 'id' }) }
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
}))
const run = async <T,>(s: Store, mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> => {
  try {
    const d = await db()
    return await new Promise((ok, no) => { const t = d.transaction(s, mode), r = f(t.objectStore(s)); t.oncomplete = () => ok(r ? (r.result as T) : undefined); t.onerror = t.onabort = () => no(t.error) })
  } catch { return undefined }
}
export const kv = { get: <T,>(k: string) => run<T>('kv', 'readonly', (o) => o.get(k)), set: (k: string, v: unknown) => run('kv', 'readwrite', (o) => { o.put(v, k) }) }
const table = <T,>(s: Store) => ({
  all: async () => (await run<T[]>(s, 'readonly', (o) => o.getAll())) ?? [],
  put: (rows: T[]) => rows.length ? run(s, 'readwrite', (o) => { rows.forEach((r) => o.put(r)) }) : Promise.resolve(undefined),
  del: (ids: IDBValidKey[]) => ids.length ? run(s, 'readwrite', (o) => { ids.forEach((i) => o.delete(i)) }) : Promise.resolve(undefined),
  clear: () => run(s, 'readwrite', (o) => { o.clear() }),
})
export const nodesDb = table<Node>('nodes'), opsDb = table<Op>('ops'), eventsDb = table<SignedEvent>('events')
