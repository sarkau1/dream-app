import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import { StorageClient } from '@supabase/storage-js'

// Only used by the one-time import from an old online account (lib/cloudImport), which is
// loaded on demand, so none of this is in the app's main bundle. The app itself keeps
// everything on the device.

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

const url = new URL(supabaseUrl || 'https://placeholder.supabase.co')
const key = supabaseAnonKey || 'placeholder-anon-key'

const auth = new AuthClient({
  url: new URL('auth/v1', url).href,
  headers: { Authorization: `Bearer ${key}`, apikey: key },
  // The import signs in just long enough to copy the data, then signs out; nothing is kept.
  storageKey: 'dusk-and-dawn-import',
  autoRefreshToken: false,
  persistSession: false,
  detectSessionInUrl: false,
})

// Every request carries the signed-in user's JWT, which the old database's access rules check.
async function fetchWithAuth(input: RequestInfo | URL, init?: RequestInit) {
  const { data } = await auth.getSession()
  const headers = new Headers(init?.headers)
  if (!headers.has('apikey')) headers.set('apikey', key)
  if (!headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${data.session?.access_token ?? key}`)
  }
  return fetch(input, { ...init, headers })
}

const rest = new PostgrestClient(new URL('rest/v1', url).href, { fetch: fetchWithAuth })
const storage = new StorageClient(new URL('storage/v1', url).href, {}, fetchWithAuth)

export const supabase = {
  auth,
  from: (table: string) => rest.from(table),
  storage,
}
