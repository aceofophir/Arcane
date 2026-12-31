import { component, signal, store } from '../vendor/abyssal.js'
import { api, session, attempt, refreshSession } from '../api.js'
import { format } from '../format.js'

component('login-page', {
  template: `
    <div class="signin">
      <h1>Arcane</h1>
      <p class="lede">Leave, pay, time and people in one place.</p>
      <form @submit.prevent="signIn()">
        <label>Work email <input type="email" autocomplete="username" a-model="form.email" required></label>
        <label>Password <input type="password" autocomplete="current-password" a-model="form.password" required></label>
        <label a-if="mfa">One-time code <input inputmode="numeric" autocomplete="one-time-code" a-model="form.code"></label>
        <p class="problem" role="alert" a-if="problem">{{ problem }}</p>
        <button class="primary" :disabled="busy">Sign in</button>
      </form>
    </div>`,
  setup(props, ctx) {
    const form = store({ email: '', password: '', code: '' })
    const mfa = signal(false)
    const problem = signal('')
    const busy = signal(false)
    async function signIn() {
      busy.set(true)
      problem.set('')
      try {
        await api('/login', { method: 'POST', body: { ...form } })
        await refreshSession()
        ctx.router.navigate('/')
      } catch (e) {
        if (e.data?.mfa) mfa.set(true)
        problem.set(e.message)
      }
      busy.set(false)
    }
    return { form, mfa, problem, busy, signIn }
  },
})

const CONTACT = [
  ['phone', 'Phone'], ['address', 'Address'], ['emergency_name', 'Emergency contact'],
  ['emergency_phone', 'Emergency phone'], ['emergency_relation', 'Relationship'],
]
const BANK = [['bank_name', 'Bank'], ['bank_account', 'Account number'], ['tax_id', 'Tax ID'], ['social_id', 'Social security ID']]

component('profile-page', {
  template: `
    <h1>My profile</h1>
    <p class="notice" a-if="session.user.must_change">You signed in with a temporary password. Choose your own to continue.</p>
    <div a-if="me && !session.user.must_change">
      <p class="lede">{{ me.first_name }} {{ me.last_name }}, {{ me.position || 'no position set' }}<span a-if="me.department"> in {{ me.department }}</span></p>
      <dl class="facts">
        <div><dt>Employee number</dt><dd>{{ me.emp_no }}</dd></div>
        <div><dt>Email</dt><dd>{{ me.email }}</dd></div>
        <div><dt>Manager</dt><dd>{{ me.manager || 'None' }}</dd></div>
        <div><dt>Hired</dt><dd>{{ fmt.date(me.hire_date) }}</dd></div>
        <div><dt>Status</dt><dd><span class="badge {{ fmt.tone(me.status) }}">{{ me.status }}</span></dd></div>
        <div><dt>Monthly salary</dt><dd>{{ fmt.money(me.salary) }}</dd></div>
        <div><dt>Monthly allowance</dt><dd>{{ fmt.money(me.allowance) }}</dd></div>
      </dl>

      <h2>Leave this year</h2>
      <table>
        <thead><tr><th>Type</th><th class="num">Allowance</th><th class="num">Taken</th><th class="num">Waiting</th><th class="num">Left</th></tr></thead>
        <tbody><tr a-for="b in balances" a-key="b.type_id"><td>{{ b.name }}</td><td class="num">{{ b.allowance }}</td><td class="num">{{ b.taken }}</td><td class="num">{{ b.pending }}</td><td class="num">{{ b.available }}</td></tr></tbody>
      </table>

      <h2>Contact and emergency details</h2>
      <form class="grid" @submit.prevent="save(contact, false)">
        <label a-for="f in contact" a-key="f[0]">{{ f[1] }} <input a-model="form[f[0]]"></label>
        <div class="actions"><button class="primary">Save contact details</button></div>
      </form>

      <h2>Bank and tax details</h2>
      <form class="grid" @submit.prevent="save(bank, true)">
        <label a-for="f in bank" a-key="f[0]">{{ f[1] }} <input a-model="form[f[0]]" autocomplete="off"></label>
        <label>Your password, to confirm <input type="password" autocomplete="current-password" a-model="form.password"></label>
        <div class="actions"><button class="primary">Save bank details</button></div>
      </form>
    </div>

    <h2>Password</h2>
    <form class="grid" @submit.prevent="changePassword()">
      <label>Current password <input type="password" autocomplete="current-password" a-model="pw.password" required></label>
      <label>New password (10 characters or more) <input type="password" autocomplete="new-password" a-model="pw.new_password" minlength="10" required></label>
      <div class="actions"><button class="primary">Change password</button></div>
    </form>

    <div a-if="!session.user.must_change">
      <h2>Two-step sign in</h2>
      <div a-if="session.user.mfa">
        <p>On. You need a one-time code from your authenticator app to sign in.</p>
        <form class="grid" @submit.prevent="disableMfa()">
          <label>Your password <input type="password" a-model="pw.mfa" required></label>
          <div class="actions"><button>Turn off</button></div>
        </form>
      </div>
      <div a-if="!session.user.mfa">
        <p>Off. Add an authenticator app to protect your account.</p>
        <form class="grid" a-if="!secret" @submit.prevent="setupMfa()">
          <label>Your password <input type="password" autocomplete="current-password" a-model="pw.setup" required></label>
          <div class="actions"><button>Set up</button></div>
        </form>
        <form class="grid" a-if="secret" @submit.prevent="enableMfa()">
          <p class="wide">Add this key to your authenticator app, then enter the code it shows: <code>{{ secret }}</code></p>
          <label>Code <input inputmode="numeric" a-model="pw.code" required></label>
          <div class="actions"><button class="primary">Turn on</button></div>
        </form>
      </div>
    </div>`,
  setup(props, ctx) {
    const me = signal(null)
    const balances = signal([])
    const form = store(Object.fromEntries([...CONTACT, ...BANK, ['password']].map(([k]) => [k, ''])))
    const pw = store({ password: '', new_password: '', mfa: '', setup: '', code: '' })
    const secret = signal('')

    async function load() {
      if (session.user.must_change) return
      await attempt(async () => {
        const data = await api('/profile')
        for (const [k] of [...CONTACT, ...BANK]) form[k] = data.employee[k] ?? ''
        me.set(data.employee)
        balances.set(data.balances)
      })
    }
    load()

    async function save(fields, secure) {
      const body = Object.fromEntries(fields.map(([k]) => [k, form[k]]))
      if (secure) body.password = form.password
      if (await attempt(() => api('/profile', { method: 'PUT', body }), 'Saved')) {
        form.password = ''
        load()
      }
    }
    async function changePassword() {
      const forced = session.user.must_change
      const body = { password: pw.password, new_password: pw.new_password }
      if (await attempt(() => api('/password', { method: 'POST', body }), 'Password changed')) {
        pw.password = ''
        pw.new_password = ''
        await refreshSession()
        if (forced) ctx.router.navigate('/')
      }
    }
    async function setupMfa() {
      await attempt(async () => secret.set((await api('/mfa/setup', { method: 'POST', body: { password: pw.setup } })).secret))
    }
    async function enableMfa() {
      if (await attempt(() => api('/mfa/enable', { method: 'POST', body: { code: pw.code } }), 'Two-step sign in is on')) {
        secret.set('')
        await refreshSession()
      }
    }
    async function disableMfa() {
      if (await attempt(() => api('/mfa/disable', { method: 'POST', body: { password: pw.mfa } }), 'Two-step sign in is off')) {
        pw.mfa = ''
        await refreshSession()
      }
    }
    return { session, me, balances, form, pw, secret, contact: CONTACT, bank: BANK, save, changePassword, setupMfa, enableMfa, disableMfa, fmt: format }
  },
})

component('inbox-page', {
  template: `
    <h1>Inbox</h1>
    <p a-if="items && !items.length">Nothing yet. Approvals and reminders will show up here.</p>
    <ul class="list">
      <li a-for="n in items || []" a-key="n.id" :class="{ unread: !n.seen }">
        <a href="{{ n.link }}">{{ n.message }}</a> <small>{{ n.at }}</small>
      </li>
    </ul>`,
  setup() {
    const items = signal(null)
    attempt(async () => {
      items.set(await api('/notifications'))
      await api('/notifications/read', { method: 'POST' })
      session.unread = 0
    })
    return { items }
  },
})

component('missing-page', {
  template: `<h1>Page not found</h1><p><a href="/">Go to the home page</a></p>`,
})

