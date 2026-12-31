import { store } from './vendor/abyssal.js'

export const session = store({ user: null, company: '', currency: '', menu: [], unread: 0 })
export const toast = store({ message: '', error: false })

let timer = null
export function say(message, error = false) {
  toast.message = message
  toast.error = error
  clearTimeout(timer)
  timer = setTimeout(() => { toast.message = '' }, error ? 7000 : 3500)
}

export const hooks = { signedOut: () => {} }

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'x-arcane': '1' }
  const form = body instanceof FormData
  if (body !== undefined && !form) headers['content-type'] = 'application/json'
  let res
  try {
    res = await fetch(`/api${path}`, { method, headers, body: form || body === undefined ? body : JSON.stringify(body) })
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.')
  }
  const data = (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') {
      session.user = null
      hooks.signedOut()
    }
    const error = new Error(data?.error ?? 'The server is not responding. Try again.')
    error.data = data
    throw error
  }
  return data
}

export async function refreshSession() {
  try {
    const me = await api('/me')
    Object.assign(session, me)
  } catch {
    session.user = null
  }
}

// Runs a change, reports the outcome, and returns true when it worked.
export async function attempt(work, done) {
  try {
    await work()
    if (done) say(done)
    return true
  } catch (e) {
    say(e.message, true)
    return false
  }
}
