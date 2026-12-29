import type { Kind, LinkRelation, Relation } from './types'

/** The address of a subject. Must stay identical to supabase/build-seed.mjs. */
export const slug = (s: string) => s.normalize('NFKC').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80)
export const NEARBY = '~nearby' // no title can produce this key, so the room never leaves the devices in it

export const FIELDS: Record<string, string> = { science: 'Science', technology: 'Technology', mind: 'Mind', society: 'Society', arts: 'Arts', nature: 'Nature', health: 'Health', making: 'Making', places: 'Places', play: 'Play', other: 'Everything else' }
export const KIND: Record<Kind, { name: string; verb: string; hint: string }> = {
  say: { name: 'Message', verb: 'Say', hint: 'Say something' },
  question: { name: 'Question', verb: 'Ask', hint: 'Ask something you really want answered' },
  idea: { name: 'Idea', verb: 'Idea', hint: 'Put an idea forward' },
  source: { name: 'Source', verb: 'Source', hint: 'What does this source show?' },
}
export const RELATION: Record<Relation | LinkRelation, { name: string; act: string }> = {
  reply: { name: 'Replies to', act: 'Reply' }, answers: { name: 'Answers', act: 'Answer' }, supports: { name: 'Supports', act: 'Support' },
  challenges: { name: 'Challenges', act: 'Challenge' }, builds_on: { name: 'Builds on', act: 'Build on' }, relates: { name: 'Connected to', act: 'Connect' },
}
const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' })
export function ago(iso: string, now = Date.now()) {
  const s = (Date.parse(iso) - now) / 1000, a = Math.abs(s)
  if (a < 45) return 'now'
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  if (a < 604800) return rtf.format(Math.round(s / 86400), 'day')
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: a > 2.6e7 ? 'numeric' : undefined })
}
export const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`
export const short = (s: string, n = 90) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t }
export const safeUrl = (u: string | null | undefined) => { try { const x = new URL(u ?? ''); return /^https?:$/.test(x.protocol) ? x : null } catch { return null } }
