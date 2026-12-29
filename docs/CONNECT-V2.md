# CONNECT V2 — Living Atlas

## Product contract
Search any subject, resolve its canonical topic, discover real conversations, or explicitly establish a new topic. Never fabricate participants or activity. Atlas is optional navigation; accessible search and chronological chat are primary. Public reading without account; authenticated participation initially. Preserve legacy data and routes during migration.

## Interface
Graphite, warm white, restrained chartreuse for selection, meaningful transport status. Desktop: topic navigation, conversation, contextual related topics/resources. Mobile: search, topic list, conversation, back navigation. Keyboard navigation, reduced motion, accessible contrast and screen-reader labels. No engagement streaks or popularity-first ranking.

## Domain
Topic(id, canonical_key, title, description); TopicAlias(alias, topic_id); TopicEdge(source, target, relation); Room(id, topic_id, visibility); Message(id, room_id, author_id, body, reply_to, created_at); Subscription(user_id, topic_id); Report and Block. Canonical resolution must handle ambiguous names and multilingual aliases, not blindly merge similar strings. Explicit creation, unique keys, rate limits. Cursor pagination and indexed full-text search. Realtime events deduplicated by ID; reconnect fetches missed messages.

## Transport
Initial hosted public rooms on existing Supabase. Separate transport interface with publish, subscribe, history, delivery state. Later signed Nostr events and configurable relays, with provenance and deduplication. Native iOS/Android BLE mesh experiment informed by https://github.com/permissionlesstech/bitchat and its whitepaper. Browser offline outbox is not mesh. Private messaging deferred until reviewed standard cryptography and key recovery are implemented. Public messages are not confidential. No claim of anonymity.

## Security gates
Audit existing schema before deployment: owner profile update policy may allow changes to privileged columns if grants permit; restrict grants and test escalation. Review public email registration RPC for enumeration. Counter RPCs need idempotence and server-derived counts. Test RLS with multiple users, banned accounts, anonymous reads and unauthorized writes. Public room moderation, reporting, blocking, rate limits, retention and deletion semantics required. Relay replication may prevent guaranteed deletion. Location sharing opt-in and coarse by default.

## Delivery
1. Add topic schema and policies without destructive changes. Build searchable topic directory, topic creation, room chat, subscriptions and responsive shell.
2. Verify two independent sessions, reconnect, duplicate handling, pagination, moderation, keyboard and mobile behavior. Pilot a small technical community.
3. Add graph exploration and related-topic curation based on real activity.
4. Prototype relay transport and native mesh separately; test on real devices, commission security review before private messaging claims.

Success: time to first useful human reply, returning contributors, successful delivery, useful search-to-conversation conversion. No fake activity. No production migration until tests pass.
