import { existsSync } from 'node:fs'
import path from 'node:path'

const filename = '.env.community-test.local'
// Used only by the explicit community-test Vite mode. Never writes environment files.
export function assertLocalTestConfiguration(directory, environment) {
  if (!existsSync(path.join(directory, filename))) {
    throw new Error(`Local testing has not been configured. Follow supabase/LOCAL-TESTING.md to create ${filename}; your normal settings have not been changed.`)
  }
  let url
  try { url = new URL(environment.VITE_SUPABASE_URL) } catch { /* Fixed message below; never echo values. */ }
  if (!url || url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)
    || url.port !== '54321' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('Local-test mode requires the local Supabase API on port 54321. A hosted or unexpected address was refused. Check the test file and terminal environment; no server was started.')
  }
  const key = environment.VITE_SUPABASE_PUBLISHABLE_KEY
  let anon = false
  if (typeof key === 'string' && /^[^.]+\.[^.]+\.[^.]+$/.test(key)) {
    try { anon = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role === 'anon' } catch { /* Not a public anonymous token. */ }
  }
  if (!(typeof key === 'string' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) && !anon) {
    throw new Error('Local-test mode needs the local publishable or anon key. Secret and service-role keys are not allowed. No key value was printed.')
  }
}
