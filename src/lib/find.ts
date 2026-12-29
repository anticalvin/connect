import type { State } from './store'
import type { Node, Topic } from './types'
import { NEARBY, slug } from './words'
const norm = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim()
const near = (a: string, b: string) => { // small typos: edit distance, with an early way out
  if (Math.abs(a.length - b.length) > 2) return 9
  let p = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c }
  return p[b.length]
}
/** Search what this device already has. Instant, and it works with no connection. */
export function findTopics(s: Pick<State, 'topics' | 'aliases'>, text: string, max = 12): Topic[] {
  const q = norm(text); if (!q) return []
  const score = new Map<string, number>(), put = (k: string, v: number) => { if (v > (score.get(k) ?? 0)) score.set(k, v) }
  const rate = (name: string) => name === q ? 100 : name.startsWith(q) ? 60 : name.split(/[\s-]/).some((w) => w.startsWith(q)) ? 45 : q.length > 2 && name.includes(q) ? 30 : q.length > 4 && near(name, q) <= 2 ? 25 : 0
  for (const t of Object.values(s.topics)) { if (t.key === NEARBY) continue; put(t.key, rate(norm(t.title))); if (q.length > 3 && norm(t.description).includes(q)) put(t.key, 10) }
  for (const [a, k] of s.aliases) if (s.topics[k]) put(k, rate(norm(a)) * 0.95)
  return [...score].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1] || s.topics[b[0]].count - s.topics[a[0]].count).slice(0, max).map(([k]) => s.topics[k])
}
export function findNodes(s: Pick<State, 'nodes' | 'blocks'>, text: string, ideasOnly = false, max = 20): Node[] {
  const w = norm(text).split(/\s+/).filter(Boolean); if (!w.length) return []
  return Object.values(s.nodes).filter((n) => !n.deleted && !s.blocks[n.author.id] && n.topic !== NEARBY && (!ideasOnly || n.kind !== 'say') && w.every((x) => norm(n.body).includes(x))).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, max)
}
export const exact = (s: Pick<State, 'topics'>, text: string) => s.topics[slug(text)]

/** Real-world names for things, from Wikipedia. Only the search words are sent, and it can be turned off. */
export interface Subject { title: string; description: string; url: string }
export async function subjects(q: string, signal: AbortSignal): Promise<Subject[]> {
  const lang = /^[a-z]{2,3}$/.test(navigator.language.split('-')[0]) ? navigator.language.split('-')[0] : 'en'
  const p = new URLSearchParams({ action: 'query', generator: 'prefixsearch', gpssearch: q, gpslimit: '5', prop: 'description|info|pageprops', ppprop: 'disambiguation', inprop: 'url', redirects: '1', format: 'json', formatversion: '2', origin: '*' })
  const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?${p}`, { signal, referrerPolicy: 'no-referrer' }); if (!r.ok) return []
  type P = { title: string; description?: string; fullurl: string; index: number; pageprops?: { disambiguation?: string } }
  const d = (await r.json()) as { query?: { pages: P[] } }
  return (d.query?.pages ?? []).filter((x) => x.pageprops?.disambiguation === undefined).sort((a, b) => a.index - b.index).map((x) => ({ title: x.title, description: x.description ?? '', url: x.fullurl }))
}
