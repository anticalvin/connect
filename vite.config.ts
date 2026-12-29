import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
// Writes the service worker with the exact files of this build, so the whole app opens offline.
const offline = (): Plugin => ({
  name: 'offline', apply: 'build',
  generateBundle(_, bundle) {
    const files = [...Object.keys(bundle).filter((f) => !f.endsWith('.map') && !f.endsWith('.woff')), ...readdirSync('public').filter((f) => f !== 'og.png')]
    const hash = createHash('sha256').update(files.join() + JSON.stringify(Object.values(bundle).map((b) => ('code' in b ? b.code : String(b.source).length)))).digest('hex').slice(0, 10)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash).replace('__FILES__', JSON.stringify(files.filter((f) => f !== 'index.html'))) })
  },
})
export default defineConfig({ base: process.env.ALIVE_BASE || '/', plugins: [react(), offline()], build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 700 } })
