// The built app, a Supabase-shaped API over the real SQL, and a tiny Nostr relay. All local.
import http from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { WebSocketServer } from 'ws'
import { makeDb, rpc, ADA, BEN, CY } from './db.mjs'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' }
const USERS = { 'ada@alive.test': ADA, 'ben@alive.test': BEN, 'cy@alive.test': CY }
const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const session = (id, email) => { const exp = Math.floor(Date.now() / 1000) + 3600, user = { id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }; return { access_token: `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ sub: id, exp, role: 'authenticated' })}.${b({ s: 1 })}`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r-' + id, user } }
export async function serve({ port, dir = 'dist-test' }) {
  const db = await makeDb(), state = { down: false, events: [], calls: [] }
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (s, o) => { r.writeHead(s, { 'content-type': 'application/json', ...cors }); r.end(JSON.stringify(o)) }
    if (q.method === 'OPTIONS') { r.writeHead(204, cors); return r.end() }
    let body = ''; for await (const c of q) body += c
    const data = body ? JSON.parse(body) : {}
    if (u.pathname.startsWith('/auth/v1/') || u.pathname.startsWith('/rest/v1/')) {
      if (state.down) return json(503, { message: 'down' })
      if (u.pathname === '/auth/v1/token') { const id = u.searchParams.get('grant_type') === 'password' ? (data.password === 'alive-test-pass' ? USERS[data.email] : null) : data.refresh_token?.slice(2); return id ? json(200, session(id, data.email ?? '')) : json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) }
      if (u.pathname === '/auth/v1/signup') return json(200, { id: crypto.randomUUID(), email: data.email, confirmation_sent_at: new Date().toISOString() })
      if (u.pathname.startsWith('/auth/v1/')) return json(200, {})
      const token = (q.headers.authorization ?? '').split(' ')[1] ?? '', part = token.split('.')[1]; let uid = null
      if (part) uid = JSON.parse(Buffer.from(part, 'base64url')).sub
      const fn = u.pathname.split('/').pop(); state.calls.push(fn)
      try { return json(200, await rpc(db, uid, fn, data)) } catch (e) { return json(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }) }
    }
    let f = join(dir, decodeURIComponent(u.pathname)); if (!existsSync(f) || u.pathname === '/') f = join(dir, 'index.html')
    r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }); r.end(extname(f) === '.js' ? readFileSync(f, 'utf8').replaceAll('alive-test.invalid', 'localhost:' + port) : readFileSync(f))
  })
  const wss = new WebSocketServer({ noServer: true }), subs = new Map()
  srv.on('upgrade', (q, s, h) => { if (q.url !== '/relay') return s.destroy(); wss.handleUpgrade(q, s, h, (w) => {
    w.on('message', (m) => { const d = JSON.parse(m); if (d[0] === 'REQ') { subs.set(w, d); state.events.filter((e) => e.tags.some((t) => t[0] === 'I' && d[2]['#I'].includes(t[1]))).forEach((e) => w.send(JSON.stringify(['EVENT', d[1], e]))) } if (d[0] === 'EVENT') { state.events.push(d[1]); w.send(JSON.stringify(['OK', d[1].id, true, ''])); subs.forEach((s2, o) => { if (o !== w && o.readyState === 1 && d[1].tags.some((t) => t[0] === 'I' && s2[2]['#I'].includes(t[1]))) o.send(JSON.stringify(['EVENT', s2[1], d[1]])) }) } })
    w.on('close', () => subs.delete(w)) }) })
  await new Promise((ok) => srv.listen(port, '127.0.0.1', ok))
  return { db, state, close: () => { srv.closeAllConnections(); srv.close() } }
}
if (process.argv[1]?.endsWith('server.mjs')) { const p = +process.argv[2] || 4300; await serve({ port: p }); console.log('http://localhost:' + p) }
