// Directory, org chart and personnel records.
import { component, signal, store, computed } from '../vendor/abyssal.js'
import { api, session, attempt, say } from '../api.js'
import { format } from '../format.js'

const LABELS = {
  emp_no: 'Employee number', first_name: 'First name', last_name: 'Last name', email: 'Email', department: 'Department',
  position: 'Position', manager: 'Manager', location: 'Location', status: 'Status', hire_date: 'Hired', end_date: 'Last day',
  phone: 'Phone', emergency_name: 'Emergency contact', emergency_phone: 'Emergency phone', emergency_relation: 'Relationship',
  address: 'Address', birth_date: 'Born', gender: 'Gender', salary: 'Monthly salary', allowance: 'Monthly allowance',
  bank_name: 'Bank', bank_account: 'Account number', tax_id: 'Tax ID', social_id: 'Social security ID',
}

function details(person) {
  return Object.entries(LABELS)
    .filter(([k]) => person[k] != null && person[k] !== '')
    .map(([k, label]) => ({
      label,
      value: ['salary', 'allowance'].includes(k) ? format.money(person[k]) : k.endsWith('date') ? format.date(person[k]) : person[k],
    }))
}

component('person-card', {
  props: ['person'],
  template: `<dl class="facts"><div a-for="d in rows" a-key="d.label"><dt>{{ d.label }}</dt><dd>{{ d.value }}</dd></div></dl>`,
  setup: (props) => ({ rows: computed(() => details(props.person() ?? {})) }),
})

component('directory-page', {
  template: `
    <div class="page-head">
      <h1>Directory</h1>
      <div class="tools">
        <input type="search" aria-label="Search people" placeholder="Search people" a-model="query">
        <button :aria-pressed="String(!chart)" @click="chart = false">List</button>
        <button :aria-pressed="String(chart)" @click="chart = true">Org chart</button>
      </div>
    </div>
    <div class="scroll" a-if="!chart">
      <table>
        <thead><tr><th>Name</th><th>Position</th><th>Department</th><th>Email</th><th>Location</th></tr></thead>
        <tbody>
          <tr a-for="p in found" a-key="p.id">
            <td><button class="link" @click="view(p.id)">{{ p.first_name }} {{ p.last_name }}</button></td>
            <td>{{ p.position }}</td><td>{{ p.department }}</td><td><a href="mailto:{{ p.email }}">{{ p.email }}</a></td><td>{{ p.location }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <ul class="tree" a-if="chart">
      <li a-for="p in tree" a-key="p.id" :style="{ marginLeft: p.depth * 1.75 + 'rem' }" :class="{ child: p.depth > 0 }">
        <button class="link" @click="view(p.id)">{{ p.first_name }} {{ p.last_name }}</button> <small>{{ p.position }}</small>
      </li>
    </ul>
    <div class="overlay" a-if="person" @click.self="person = null">
      <div class="dialog" role="dialog" aria-modal="true">
        <h2>{{ person.first_name }} {{ person.last_name }}</h2>
        <person-card :person="person"></person-card>
        <div class="actions">
          <button class="primary" a-if="mayConfirm" @click="confirmStatus()">{{ person.status === 'onboarding' ? 'Complete onboarding' : 'Pass probation' }}</button>
          <button @click="person = null">Close</button>
        </div>
      </div>
    </div>`,
  setup() {
    const all = signal([])
    const query = signal('')
    const chart = signal(false)
    const person = signal(null)
    const load = () => attempt(async () => all.set(await api('/directory')))
    load()
    const found = computed(() => {
      const q = query().trim().toLowerCase()
      return all().filter((p) => !q || `${p.first_name} ${p.last_name} ${p.position} ${p.department}`.toLowerCase().includes(q))
    })
    const tree = computed(() => {
      const list = all()
      const ids = new Set(list.map((p) => p.id))
      const out = []
      const seen = new Set()
      const walk = (parent, depth) => {
        for (const p of list) {
          const top = parent === null && !ids.has(p.manager_id)
          if (!seen.has(p.id) && (top || (parent !== null && p.manager_id === parent))) {
            seen.add(p.id)
            out.push({ ...p, depth })
            walk(p.id, depth + 1)
          }
        }
      }
      walk(null, 0)
      return out
    })
    const view = (id) => attempt(async () => person.set(await api(`/employees/${id}`)))
    // the server decides; this only hides a button that would never work
    const mayConfirm = computed(() => ['hr', 'manager', 'executive'].includes(session.user.role) &&
      ['onboarding', 'probation'].includes(person()?.status) && person()?.id !== session.user.employee_id)
    async function confirmStatus() {
      if (await attempt(() => api(`/employees/${person().id}/confirm`, { method: 'POST' }), 'Status updated')) {
        person.set(null)
        load()
      }
    }
    return { query, chart, person, found, tree, view, mayConfirm, confirmStatus }
  },
})

const FORM = [
  ['first_name', 'First name', 'text'], ['last_name', 'Last name', 'text'], ['email', 'Work email', 'email'],
  ['hire_date', 'Hire date', 'date'], ['department_id', 'Department', 'departments'], ['position_id', 'Position', 'positions'],
  ['manager_id', 'Manager', 'employees'], ['location', 'Location', 'text'], ['salary', 'Monthly salary', 'number'],
  ['allowance', 'Monthly allowance', 'number'], ['gender', 'Gender', 'genders'], ['birth_date', 'Birth date', 'date'],
  ['phone', 'Phone', 'text'], ['address', 'Address', 'text'],
]

component('people-page', {
  template: `
    <div class="page-head">
      <h1>Employee records</h1>
      <div class="tools">
        <input type="search" aria-label="Search" placeholder="Search" a-model="query">
        <a class="button" href="/api/export/employees.csv" download a-if="hr">Export CSV</a>
        <button class="primary" a-if="hr" @click="edit(null)">Add employee</button>
      </div>
    </div>
    <details a-if="hr">
      <summary>Import from CSV</summary>
      <p class="hint">Header row: first_name, last_name, email, hire_date, and optionally gender, location, salary, allowance. Up to 100 rows.</p>
      <form @submit.prevent="importCsv()"><label>CSV text <textarea rows="4" a-model="csvText" required></textarea></label><button>Import</button></form>
    </details>
    <div class="notice" a-if="passwords.length">
      <p>Give each person their temporary password privately. It is shown only now.</p>
      <ul><li a-for="p in passwords" a-key="p.key">{{ p.text }}</li></ul>
    </div>
    <div class="scroll">
      <table>
        <thead><tr><th>No.</th><th>Name</th><th>Position</th><th>Department</th><th class="num">Salary</th><th>Status</th><th></th></tr></thead>
        <tbody>
          <tr a-for="p in found" a-key="p.id">
            <td>{{ p.emp_no }}</td><td>{{ p.first_name }} {{ p.last_name }}</td><td>{{ p.position }}</td><td>{{ p.department }}</td>
            <td class="num">{{ fmt.money(p.salary) }}</td><td><span class="badge {{ fmt.tone(p.status) }}">{{ p.status }}</span></td>
            <td class="row-actions">
              <button class="link" @click="viewing = p">View</button>
              <button class="link" a-if="hr" @click="edit(p)">Edit</button>
              <button a-if="hr && (p.status === 'onboarding' || p.status === 'probation')" @click="act(p, 'confirm')">Confirm</button>
              <button class="link danger" a-if="hr && p.status !== 'offboarding' && p.status !== 'terminated'" @click="leaving = p">Offboard</button>
              <button class="link danger" a-if="hr && p.status === 'offboarding'" @click="terminate(p)">End employment</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="overlay" a-if="viewing" @click.self="viewing = null">
      <div class="dialog" role="dialog" aria-modal="true">
        <h2>{{ viewing.first_name }} {{ viewing.last_name }}</h2>
        <person-card :person="viewing"></person-card>
        <p class="hint">Their files are under Documents.</p>
        <div class="actions"><button @click="viewing = null">Close</button></div>
      </div>
    </div>
    <div class="overlay" a-if="leaving" @click.self="leaving = null">
      <form class="dialog" role="dialog" aria-modal="true" @submit.prevent="offboard()">
        <h2>Offboard {{ leaving.first_name }} {{ leaving.last_name }}</h2>
        <label>Last working day <input type="date" a-model="endDate" required></label>
        <div class="actions"><button class="primary">Start offboarding</button><button type="button" @click="leaving = null">Cancel</button></div>
      </form>
    </div>
    <div class="overlay" a-if="editing" @click.self="editing = false">
      <form class="dialog" role="dialog" aria-modal="true" @submit.prevent="save()">
        <h2>{{ editingId ? 'Edit employee' : 'Add employee' }}</h2>
        <div class="field" a-for="f in fields" a-key="f[0]">
          <label for="p-{{ f[0] }}">{{ f[1] }}</label>
          <select id="p-{{ f[0] }}" a-if="options[f[2]]" a-model="form[f[0]]">
            <option value="">Not set</option><option a-for="o in options[f[2]]" a-key="o.id" value="{{ o.id }}">{{ o.label }}</option>
          </select>
          <input id="p-{{ f[0] }}" a-if="!options[f[2]]" :type="f[2]" :step="f[2] === 'number' ? 'any' : null" a-model.lazy="form[f[0]]">
        </div>
        <p class="problem" role="alert" a-if="problem">{{ problem }}</p>
        <div class="actions"><button class="primary">Save</button><button type="button" @click="editing = false">Cancel</button></div>
      </form>
    </div>`,
  setup() {
    const all = signal([])
    const query = signal('')
    const viewing = signal(null)
    const leaving = signal(null)
    const endDate = signal('')
    const editing = signal(false)
    const editingId = signal(0)
    const problem = signal('')
    const passwords = signal([])
    const csvText = signal('')
    const options = store({ genders: ['female', 'male', 'non-binary', 'undisclosed'].map((g) => ({ id: g, label: g })) })
    const form = store(Object.fromEntries(FORM.map(([k]) => [k, ''])))
    const load = () => attempt(async () => all.set(await api('/employees')))
    load()
    const found = computed(() => {
      const q = query().trim().toLowerCase()
      return all().filter((p) => !q || `${p.emp_no} ${p.first_name} ${p.last_name} ${p.position} ${p.department}`.toLowerCase().includes(q))
    })

    async function edit(person) {
      problem.set('')
      await attempt(async () => {
        for (const name of ['departments', 'positions', 'employees']) options[name] = await api(`/lookup/${name}`)
        for (const [k] of FORM) {
          const v = person?.[k]
          form[k] = v == null ? '' : ['salary', 'allowance'].includes(k) ? v / 100 : v
        }
        editingId.set(person?.id ?? 0)
        editing.set(true)
      })
    }
    async function save() {
      const id = editingId()
      const body = {}
      for (const [k] of FORM) if (form[k] !== '' && form[k] != null) body[k] = form[k]; else if (id) body[k] = null
      if (id) for (const k of ['salary', 'allowance']) if (body[k] === null) body[k] = 0
      try {
        const result = await api(id ? `/employees/${id}` : '/employees', { method: id ? 'PUT' : 'POST', body })
        if (!id) passwords.set([...passwords(), { key: result.id, text: `${result.email}: ${result.temporary_password}` }])
        editing.set(false)
        say('Saved')
        load()
      } catch (e) {
        problem.set(e.message)
      }
    }
    async function importCsv() {
      await attempt(async () => {
        const results = await api('/import/employees', { method: 'POST', body: { csv: csvText() } })
        passwords.set(results.map((r) => ({
          key: r.line, text: r.error ? `Line ${r.line} was not imported: ${r.error}` : `${r.email}: ${r.temporary_password}`,
        })))
        csvText.set('')
        load()
      })
    }
    const act = async (p, name) => {
      if (await attempt(() => api(`/employees/${p.id}/${name}`, { method: 'POST' }), 'Updated')) load()
    }
    function terminate(p) {
      if (window.confirm(`End ${p.first_name}'s employment? Their sign-in stops working now.`)) act(p, 'terminate')
    }
    async function offboard() {
      if (await attempt(() => api(`/employees/${leaving().id}/offboard`, { method: 'POST', body: { end_date: endDate() } }), 'Offboarding started')) {
        leaving.set(null)
        load()
      }
    }
    return {
      query, viewing, leaving, endDate, editing, editingId, problem, passwords, csvText, options, form, fields: FORM,
      found, edit, save, importCsv, act, terminate, offboard, fmt: format, hr: session.user.role === 'hr',
    }
  },
})
