export type Kind = 'say' | 'question' | 'idea' | 'source'
export type Relation = 'reply' | 'answers' | 'supports' | 'challenges' | 'builds_on'
export type LinkRelation = 'relates' | 'supports' | 'challenges' | 'builds_on'
export type Via = 'cloud' | 'nearby' | 'relay' | 'here'
export interface Topic { key: string; title: string; description: string; field: string; count: number; followers: number; last: string | null; by?: string | null; local?: boolean }
export interface Person { id: string; handle: string; name: string; avatar?: string | null; verified?: boolean; bio?: string; last?: string }
export interface Node {
  id: string; topic: string; kind: Kind; body: string; url: string | null; parent: string | null; relation: Relation | null; post: string | null
  at: string; written: string; updated?: string; edited?: boolean; deleted?: boolean; author: Person; via: Via; key?: string
}
export interface Link { id: string; from: string; to: string; relation: LinkRelation; by?: string }
export type Edge = [source: string, target: string, relation: 'related' | 'part_of', by?: string | null]
export interface Work { id: string; title: string | null; caption: string | null; ar: number; handle: string; name: string; kind: string | null; path: string | null; body: string | null }
export interface Me extends Person { bio: string; welcomed: boolean }
/** One thing waiting to reach the cloud. Every op is safe to send twice. */
export interface Op { seq: number; fn: string; args: Record<string, unknown>; owner: string | null; ref?: string; failed?: string }
export interface SignedEvent { id: string; pubkey: string; created_at: number; kind: number; tags: string[][]; content: string; sig: string }
export interface Peer { id: string; name: string; key: string }
export interface Prefs { theme: 'auto' | 'dark' | 'light'; text: number; easyFont: boolean; contrast: boolean; calm: boolean; haptics: boolean; relay: boolean; wiki: boolean; guestName: string; seenIntro: boolean }
