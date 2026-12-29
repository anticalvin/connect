import { createClient } from '@supabase/supabase-js'
import { get, set } from './store'
// The Frenzy (vzn) project. This is the publishable key: safe in a browser, limited by row level security.
const env = import.meta.env
export const URL_ = env.VITE_ALIVE_URL || 'https://cjtcuiouulnqcxjfhncs.supabase.co'
const KEY = env.VITE_ALIVE_KEY || 'sb_publishable_-gIBv8RPKjEXrxljzAgU5w_fSjLRf_-'
export const FRENZY = 'https://anticalvin.github.io/FRENZY/'
export const sb = createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
export const mediaUrl = (path: string) => (/^https?:/.test(path) ? path : `${URL_}/storage/v1/object/public/media/${path.split('/').map(encodeURIComponent).join('/')}`)

export class CloudError extends Error { constructor(message: string, public kind: 'network' | 'slow' | 'auth' | 'refused') { super(message) } }
/** Every trip to the cloud goes through here, so connection state is always what really happened last. */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  let r
  try { r = await sb.rpc(fn, args).abortSignal(AbortSignal.timeout(12000)) } catch (e) { r = { data: null, status: 0, error: { message: String(e), code: '' } } }
  const { data, error, status } = r
  if (!error) { if (get().cloud !== 'ok') set({ cloud: 'ok' }); return data as T }
  // no answer, a gateway error, a paused database, or one not set up yet: all mean "keep it and try later"
  if (!status || status >= 500 || /^PGRST(00|202)/.test(error.code ?? '')) { set({ cloud: navigator.onLine ? 'down' : 'offline', live: false }); throw new CloudError('Can’t reach the cloud right now.', 'network') }
  set({ cloud: 'ok' })
  if (error.code === 'P0429' || status === 429) throw new CloudError(error.message, 'slow')
  if (status === 401 || error.code === 'PGRST301') throw new CloudError('Sign in again to keep sending.', 'auth')
  throw new CloudError(error.message, 'refused')
}
