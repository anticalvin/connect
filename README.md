# Alive

**Every subject has a living place to talk about it.** Search for anything. If it is here, join the conversation. If it is not, start it.

Alive replaces CONNECT. The unit is a subject, not a post. It shares accounts and its database with [Frenzy (vzn)](https://github.com/anticalvin/FRENZY).

## What is in it

- **Topics** with four views: Talk (live, in order), Ideas, Library (sources, saved, Frenzy work) and About (people, connections).
- **Ideas that connect.** A question, idea or source can be answered, supported, challenged or built on, and linked to an idea in any other topic.
- **Atlas**, a map of every topic. A list view holds the same thing. Nobody has to use the map to reach a conversation.
- **Works offline.** The app, the topics and what you have read open with no connection. What you write is kept and sent once, later.
- **Nearby.** Phones on the same Wi-Fi or hotspot talk directly, with no internet. Pair by QR code.
- **Public relays**, off by default, so topics can carry on through Nostr if the cloud is down.
- **Accessible.** WCAG 2.2 AA checks on every screen, text to 160%, easier letter shapes, higher contrast, less motion, read aloud, full keyboard use, 44px targets.

## How a message travels

Everything written is saved on the device and signed with the device's own key (secp256k1, the scheme Nostr uses). The same signed message can then go by any route, and copies are recognised by id.

| Route | Needs | Notes |
| --- | --- | --- |
| Cloud | Internet and an account | Supabase. Row level security decides everything |
| Nearby | Same local network | WebRTC with no servers. Messages hop up to 6 devices, and newcomers catch up |
| Relays | Internet, opted in | Public and permanent. Signatures are checked before anything is shown |

Being straight about limits:

- **Bluetooth is not possible in a web app.** Bitchat's Bluetooth mesh needs a native app. Nearby is the browser equivalent and needs a shared Wi-Fi or hotspot.
- Conversations are **public**. There are no private messages here, and nothing claims to be anonymous.
- The app has to have been opened online once before it can start offline.

## Run

```bash
npm install
npm run dev      # uses the live Frenzy project
npm test         # real SQL on a local Postgres, plus phones and desktop in a browser
ENGINE=webkit npm test   # the same in Safari's engine (npx playwright install webkit)
```

Browser tests use installed Google Chrome by default. No environment variables are needed. `VITE_ALIVE_URL`, `VITE_ALIVE_KEY` and `VITE_ALIVE_RELAYS` override the defaults.

## Database

`supabase/migrations/0007_alive.sql` then `0008_alive_starter_topics.sql`. They only add `alive_*` objects. `node tests/fingerprint.mjs` prints a hash to compare a live database with this repo. Starter topics come from `supabase/topics.txt` (`npm run seed`). They are places to talk, with no invented people or messages.

Moderating, in the Supabase Table Editor:

- Reports arrive in `alive_reports`.
- Set `hidden_at` on a row in `alive_nodes` or `alive_topics` to hide it.
- Add a `user_id` to `alive_bans` to stop someone posting.

## Before a big launch

- Add the site's address to Supabase, Authentication, URL Configuration, Redirect URLs, or email links will open Frenzy.
- Set up custom SMTP. The built-in sender allows only a few emails an hour.
- Free Supabase projects pause when idle.
