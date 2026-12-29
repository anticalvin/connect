import { createRoot } from 'react-dom/client'
import '@fontsource-variable/schibsted-grotesk/wght.css'
import '@fontsource/atkinson-hyperlegible/latin-400.css'
import '@fontsource/atkinson-hyperlegible/latin-700.css'
import './styles.css'
import { App } from './App'
import { hydrate, set, toast } from './lib/store'
import { loadKey } from './lib/identity'
import { loadOps, startSync } from './lib/sync'
import { startMesh } from './lib/mesh'
import { startRelay } from './lib/relay'

// Sign-in links come back with tokens or an error in the address. Read any error, then tidy up.
const back = new URLSearchParams(location.hash.replace(/^#\/?/, ''))
const linkError = back.get('error_description') ?? new URLSearchParams(location.search).get('error_description')
if (linkError) history.replaceState(null, '', location.pathname)

// What is on the device comes first; the network is an update, never a requirement.
await Promise.allSettled([hydrate(), loadKey(), loadOps()])
set({ ready: true })
createRoot(document.getElementById('root')!).render(<App />)
startSync(); startMesh(); void startRelay()
if (linkError) toast(`That link didn’t work: ${linkError}. Ask for a new one.`)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const had = !!navigator.serviceWorker.controller
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').then((r) => {
    const ready = (w: ServiceWorker | null) => { if (w && had) dispatchEvent(new CustomEvent('alive-update', { detail: () => w.postMessage('update') })) }
    ready(r.waiting); r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') ready(w) }) })
  }).catch(() => {})
  let once = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !once) { once = true; location.reload() } })
}
void navigator.storage?.persist?.().catch(() => {})
