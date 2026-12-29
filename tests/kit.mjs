import { chromium, webkit, devices } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import { serve } from './server.mjs'
export const SHOTS = process.env.SHOTS || 'test-results'; mkdirSync(SHOTS, { recursive: true })
export async function kit(port) {
  if (process.env.ENGINE === 'webkit') port += 50
  const s = await serve({ port }), browsers = [], errors = [], url = `http://localhost:${port}/`
  const launch = async (engine) => { const b = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' }); browsers.push(b); return b }
  const person = async (b, { device = 'iPhone 13', theme = 'dark', intro = false, ...o } = {}) => {
    const { defaultBrowserType, ...d } = device ? devices[device] : { viewport: { width: 1360, height: 860 } }; void defaultBrowserType
    const c = await b.newContext({ ...d, colorScheme: theme, ...o }), p = await c.newPage(); p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket|ERR_|access control|network connection/i.test(m.text())) errors.push(m.text()) })
    await c.route(/wikipedia\.org/, (r) => r.fulfill({ json: { query: { pages: [{ title: 'Lichen', description: 'Symbiosis of fungi with algae or cyanobacteria', fullurl: 'https://en.wikipedia.org/wiki/Lichen', index: 1 }] } }, headers: { 'access-control-allow-origin': '*' } }))
    await p.goto(url); if (!intro) await p.getByRole('button', { name: 'Look around' }).click()
    return p
  }
  const signIn = async (p, who) => { await go(p, '/you'); await p.getByRole('button', { name: 'Sign in or join' }).click(); await p.getByLabel('Email').fill(who + '@alive.test'); await p.getByLabel('Password').fill('alive-test-pass'); await p.locator('dialog form').getByRole('button', { name: 'Sign in' }).click(); await p.getByRole('dialog', { name: 'Sign in' }).waitFor({ state: 'detached' }); await p.waitForTimeout(250) }
  const go = async (p, r) => { await p.evaluate((x) => { location.hash = x }, r); await p.waitForTimeout(150) }
  return { ...s, url, launch, person, signIn, go, errors, end: async () => { await Promise.all(browsers.map((b) => b.close())); s.close() } }
}
export const hasWebkit = () => { try { return existsSync(webkit.executablePath()) } catch { return false } }
