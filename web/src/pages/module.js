// One page for every list-and-form module. The server describes the fields, what
// this person may edit, and which actions each row offers.
import { component, signal, store, computed } from '../vendor/abyssal.js'
import { api, attempt, say } from '../api.js'
import { format } from '../format.js'

function show(row, f) {
  const v = row[f.name]
  if (f.ref) return row[`${f.name}_label`] ?? ''
  if (v == null) return ''
  if (f.type === 'money') return format.money(v)
  if (f.type === 'date') return format.date(v)
  if (f.type === 'bool') return v ? 'Yes' : 'No'
  return v
}

component('module-page', {
  template: `
    <div class="page-head">
      <h1>{{ meta ? meta.title : 'Loading' }}</h1>
      <div class="tools">
        <input type="search" placeholder="Search" aria-label="Search" a-model="query">
        <a class="button" href="/api/data/{{ key }}/export.csv" download>Export CSV</a>
        <a class="button" href="/api/calendar.ics" download a-if="key === 'shifts' || key === 'leave' || key === 'interviews'">Add to calendar</a>
        <button class="primary" a-if="meta && meta.canCreate" @click="startCreate()">New</button>
      </div>
    </div>

    <p a-if="meta && rows && !filtered.length">{{ query ? 'Nothing matches that search.' : 'There is nothing here yet.' }}</p>
    <div class="scroll" a-if="meta && filtered.length">
      <table>
        <thead><tr><th a-for="f in columns" a-key="f.name" :class="{ num: f.type === 'money' || f.type === 'int' || f.type === 'number' }">{{ f.label }}</th><th><span class="hidden-label">Actions</span></th></tr></thead>
        <tbody>
          <tr a-for="row in filtered" a-key="row.id">
            <td a-for="f in columns" a-key="f.name" :class="{ num: f.type === 'money' || f.type === 'int' || f.type === 'number' }">
              <span a-if="f.name === meta.status" class="badge {{ fmt.tone(row[f.name]) }}">{{ fmt.words(row[f.name]) }}</span>
              <span a-if="f.name !== meta.status">{{ show(row, f) }}</span>
            </td>
            <td class="row-actions">
              <button a-for="a in row._actions" a-key="a.name" @click="start(row, a)">{{ a.label }}</button>
              <button class="link" @click="viewing = row.id">View</button>
              <button class="link" a-if="row._edit.length" @click="startEdit(row)">Edit</button>
              <button class="link danger" a-if="row._delete" @click="remove(row)">Delete</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="overlay" a-if="editing" @click.self="editing = false" @keydown.esc="editing = false">
      <form class="dialog" role="dialog" aria-modal="true" @submit.prevent="submit()">
        <h2>{{ editingId ? 'Edit' : 'New' }} {{ noun }}</h2>
        <div class="field" a-for="f in formFields" a-key="f.name">
          <label for="field-{{ f.name }}">{{ f.label }}<span a-if="f.required"> (required)</span></label>
          <textarea id="field-{{ f.name }}" rows="4" a-if="f.type === 'long'" a-model="form[f.name]"></textarea>
          <select id="field-{{ f.name }}" a-if="f.type === 'select' || f.ref" a-model="form[f.name]">
            <option value="">{{ f.name === 'employee_id' ? 'Myself' : 'Choose' }}</option>
            <option a-for="o in options[f.name] || []" a-key="o.id" value="{{ o.id }}">{{ o.label }}</option>
          </select>
          <input id="field-{{ f.name }}" type="checkbox" a-if="f.type === 'bool'" a-model="form[f.name]">
          <input id="field-{{ f.name }}" a-if="plain(f)" :type="inputType(f)" :step="f.type === 'money' || f.type === 'number' ? 'any' : null" a-model.lazy="form[f.name]">
        </div>
        <p class="hint" a-if="key === 'expenses'">To attach a receipt, upload it under Documents first and enter its number here.</p>
        <p class="problem" role="alert" a-if="problem">{{ problem }}</p>
        <div class="actions"><button class="primary">Save</button><button type="button" @click="editing = false">Cancel</button></div>
      </form>
    </div>

    <div class="overlay" a-if="viewing" @click.self="viewing = 0">
      <div class="dialog" role="dialog" aria-modal="true">
        <h2>{{ noun }} #{{ viewing }}</h2>
        <dl><div a-for="f in meta.fields" a-key="f.name"><dt>{{ f.label }}</dt><dd class="prewrap">{{ selected ? show(selected, f) : '' }}</dd></div></dl>
        <div class="actions"><button @click="viewing = 0">Close</button></div>
      </div>
    </div>

    <div class="overlay" a-if="asking" @click.self="asking = null">
      <form class="dialog" role="dialog" aria-modal="true" @submit.prevent="confirm()">
        <h2>{{ asking.label }}</h2>
        <label>{{ asking.ask === 'resolution' ? 'Resolution' : 'Note' }} <textarea rows="3" a-model="note"></textarea></label>
        <p class="problem" role="alert" a-if="problem">{{ problem }}</p>
        <div class="actions"><button class="primary">{{ asking.label }}</button><button type="button" @click="asking = null">Cancel</button></div>
      </form>
    </div>`,
  setup(props, ctx) {
    const key = ctx.router.route.peek().params.module
    const base = `/data/${encodeURIComponent(key)}`
    const meta = signal(null)
    const rows = signal(null)
    const query = signal('')
    const editing = signal(false)
    const editingId = signal(0)
    const viewing = signal(0)
    const asking = signal(null)
    const note = signal('')
    const problem = signal('')
    const formFields = signal([])
    const options = store({})
    const form = store({})
    let actingOn = null

    const load = () => attempt(async () => rows.set(await api(base)))
    attempt(async () => {
      meta.set(await api(`/meta/${encodeURIComponent(key)}`))
      document.title = `${meta.peek().title} · Arcane`
      await load()
    })

    const columns = computed(() => (meta()?.fields ?? []).filter((f) => f.column))
    const filtered = computed(() => {
      const q = query().trim().toLowerCase()
      const all = rows() ?? []
      if (!q) return all
      return all.filter((r) => columns().some((f) => String(show(r, f)).toLowerCase().includes(q)))
    })
    const selected = computed(() => (rows() ?? []).find((r) => r.id === viewing()))
    const noun = computed(() => (meta()?.title ?? '').toLowerCase().replace(/ies$/, 'y').replace(/s$/, ''))

    async function open(fields, row) {
      problem.set('')
      await attempt(async () => {
        for (const f of fields.filter((f) => f.ref || f.type === 'select')) {
          options[f.name] = f.ref ? await api(`/lookup/${f.ref}`) : f.options.map((o) => ({ id: o, label: o }))
        }
        for (const f of fields) {
          let v = row?.[f.name]
          if (f.type === 'money' && v != null) v /= 100
          if (f.type === 'bool') v = row ? !!v : true
          form[f.name] = v ?? ''
        }
        formFields.set(fields)
        editingId.set(row?.id ?? 0)
        editing.set(true)
      })
    }
    const startCreate = () => open(meta().fields.filter((f) => f.create), null)
    const startEdit = (row) => open(meta().fields.filter((f) => row._edit.includes(f.name)), row)

    async function submit() {
      problem.set('')
      const body = {}
      for (const f of formFields()) body[f.name] = form[f.name] === '' ? null : form[f.name]
      const id = editingId()
      try {
        await api(id ? `${base}/${id}` : base, { method: id ? 'PUT' : 'POST', body })
        editing.set(false)
        say('Saved')
        await load()
      } catch (e) {
        problem.set(e.message)
      }
    }

    async function run(row, action, text) {
      await api(`${base}/${row.id}/${action.name}`, { method: 'POST', body: { note: text, version: row._version } })
      say(`${action.label}: done`)
      await load()
    }
    function start(row, action) {
      problem.set('')
      if (!action.ask) return attempt(() => run(row, action, ''))
      actingOn = row
      note.set('')
      asking.set(action)
    }
    async function confirm() {
      try {
        await run(actingOn, asking(), note())
        asking.set(null)
      } catch (e) {
        problem.set(e.message)
      }
    }
    async function remove(row) {
      if (!window.confirm('Delete this record? This cannot be undone.')) return
      if (await attempt(() => api(`${base}/${row.id}`, { method: 'DELETE' }), 'Deleted')) await load()
    }

    const plain = (f) => !f.ref && !['long', 'select', 'bool'].includes(f.type)
    const inputType = (f) => ({ date: 'date', time: 'time', int: 'number', number: 'number', money: 'number' })[f.type] ?? 'text'

    return {
      key, meta, rows, query, editing, editingId, viewing, asking, note, problem, formFields, options, form,
      columns, filtered, selected, noun, show, startCreate, startEdit, submit, start, confirm, remove, plain, inputType,
      fmt: format,
    }
  },
})
