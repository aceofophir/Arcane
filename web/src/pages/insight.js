// Analytics, administration and the audit trail.
import { component, signal, store, computed } from '../vendor/abyssal.js'
import { api, session, attempt, refreshSession } from '../api.js'
import { format } from '../format.js'

// Horizontal bars with the value written out, so colour is never the only cue.
component('bar-list', {
  props: ['items', 'money'],
  template: `
    <p class="hint" a-if="!rows.length">No data yet.</p>
    <ul class="bars"><li a-for="r in rows" a-key="r.label"><span>{{ r.label }}</span><span class="bar"><i :style="{ width: r.width }"></i></span><b>{{ r.text }}</b></li></ul>`,
  setup(props) {
    const rows = computed(() => {
      const list = props.items() ?? []
      const max = Math.max(1, ...list.map((i) => i.value))
      return list.map((i) => ({
        label: i.label, width: `${(i.value * 100) / max}%`,
        text: props.money() ? format.money(i.value) : String(i.value),
      }))
    })
    return { rows }
  },
})

component('analytics-page', {
  template: `
    <h1>Analytics</h1>
    <div a-if="data">
      <dl class="figures"><div a-for="h in data.headline" a-key="h.label"><dt>{{ h.label }}</dt><dd>{{ h.value }}</dd></div></dl>
      <h2>Headcount and salary budget by department</h2>
      <div class="scroll">
        <table>
          <thead><tr><th>Department</th><th class="num">People</th><th class="num">Planned</th><th class="num">Annual pay</th><th class="num">Budget</th><th class="num">Left</th></tr></thead>
          <tbody>
            <tr a-for="d in data.departments" a-key="d.name">
              <td>{{ d.name }}</td><td class="num">{{ d.actual }}</td><td class="num">{{ d.planned }}</td>
              <td class="num">{{ fmt.money(d.salary) }}</td><td class="num">{{ fmt.money(d.budget) }}</td>
              <td class="num" :class="{ over: d.budget - d.salary < 0 }">{{ fmt.money(d.budget - d.salary) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="columns">
        <section><h2>Payroll cost by month</h2><bar-list :items="data.payroll_cost" :money="true"></bar-list></section>
        <section><h2>Gender</h2><bar-list :items="data.gender"></bar-list></section>
        <section><h2>Recruitment pipeline</h2><bar-list :items="data.recruitment"></bar-list></section>
        <section><h2>Review ratings</h2><bar-list :items="data.ratings"></bar-list></section>
        <section><h2>Compliance</h2><ul class="list"><li a-for="c in data.compliance" a-key="c.label"><span>{{ c.label }}</span><b>{{ c.value }}</b></li></ul></section>
      </div>
    </div>`,
  setup() {
    const data = signal(null)
    attempt(async () => data.set(await api('/analytics')))
    return { data, fmt: format }
  },
})

component('admin-page', {
  template: `
    <h1>Administration</h1>
    <h2>Company</h2>
    <form class="grid" @submit.prevent="saveSettings()">
      <label>Company name <input a-model="settings.company" required></label>
      <label>Currency code <input a-model="settings.currency" maxlength="3" required></label>
      <label>Time zone, minutes from UTC <input type="number" a-model.lazy="settings.tz_offset" required></label>
      <label>Work starts at <input type="time" a-model="settings.work_start" required></label>
      <div class="actions"><button class="primary">Save settings</button><a class="button" href="/api/admin/export.json" download>Export data (JSON)</a></div>
    </form>
    <h2>Users and roles</h2>
    <p class="notice" a-if="temporary">{{ temporary }}</p>
    <div class="scroll">
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Two-step</th><th>Access</th><th></th></tr></thead>
        <tbody>
          <tr a-for="u in users" a-key="u.id">
            <td>{{ u.name }}</td><td>{{ u.email }}</td>
            <td>
              <select aria-label="Role for {{ u.name }}" :disabled="u.email === myEmail" @change="change(u, { role: $event.target.value })">
                <option a-for="r in roles" a-key="r" value="{{ r }}" :selected="r === u.role">{{ r }}</option>
              </select>
            </td>
            <td>{{ u.totp_enabled ? 'On' : 'Off' }}</td>
            <td><span class="badge {{ u.active ? 'good' : 'bad' }}">{{ u.active ? 'active' : 'disabled' }}</span></td>
            <td class="row-actions" a-if="u.email !== myEmail">
              <button class="link" @click="change(u, { active: !u.active })">{{ u.active ? 'Disable' : 'Enable' }}</button>
              <button class="link" @click="reset(u)">Reset password</button>
              <button class="link" @click="change(u, { unlock: true })">Unlock</button>
              <button class="link" a-if="u.totp_enabled" @click="change(u, { reset_mfa: true })">Reset two-step</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>`,
  setup() {
    const users = signal([])
    const temporary = signal('')
    const settings = store({ company: '', currency: '', tz_offset: '', work_start: '' })
    const load = () => attempt(async () => users.set(await api('/admin/users')))
    load()
    attempt(async () => Object.assign(settings, await api('/admin/settings')))
    async function saveSettings() {
      if (await attempt(() => api('/admin/settings', { method: 'PUT', body: { ...settings } }), 'Saved')) refreshSession()
    }
    async function change(user, body) {
      let result
      const ok = await attempt(async () => { result = await api(`/admin/users/${user.id}`, { method: 'PUT', body }) }, 'Updated')
      if (ok && result.temporary_password) temporary.set(`Temporary password for ${user.email}: ${result.temporary_password}. It is shown only now.`)
      load()
    }
    function reset(user) {
      if (window.confirm(`Reset the password for ${user.email}?`)) change(user, { reset_password: true })
    }
    return {
      users, temporary, settings, saveSettings, change, reset, myEmail: session.user.email, 
      roles: ['employee', 'manager', 'hr', 'finance', 'executive', 'admin'],
    }
  },
})

component('audit-page', {
  template: `
    <div class="page-head"><h1>Audit trail</h1><div class="tools"><input type="search" aria-label="Search" placeholder="Search" a-model="query"></div></div>
    <p class="hint">The latest 500 events. Times are UTC.</p>
    <div class="scroll">
      <table>
        <thead><tr><th>When</th><th>Who</th><th>What</th><th>Record</th><th>Detail</th></tr></thead>
        <tbody>
          <tr a-for="e in found" a-key="e.id"><td>{{ e.at }}</td><td>{{ e.user_email }}</td><td>{{ fmt.words(e.action) }}</td><td>{{ fmt.words(e.entity) }} {{ e.entity_id }}</td><td>{{ e.detail }}</td></tr>
        </tbody>
      </table>
    </div>`,
  setup() {
    const all = signal([])
    const query = signal('')
    attempt(async () => all.set(await api('/audit')))
    const found = computed(() => {
      const q = query().trim().toLowerCase()
      return all().filter((e) => !q || `${e.user_email} ${e.action} ${e.entity}`.toLowerCase().includes(q))
    })
    return { query, found, fmt: format }
  },
})
