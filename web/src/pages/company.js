// Documents, news and policies, surveys.
import { component, signal, store } from '../vendor/abyssal.js'
import { api, session, attempt } from '../api.js'
import { format } from '../format.js'

component('documents-page', {
  template: `
    <h1>Documents</h1>
    <form class="grid" @submit.prevent="upload($event)">
      <label>File (PDF, image, TXT or DOCX, up to 8 MB) <input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.docx" required></label>
      <label>Title <input name="title" maxlength="160" placeholder="Uses the file name"></label>
      <label>Category <select name="category"><option a-for="c in categories" a-key="c" value="{{ c }}">{{ c }}</option></select></label>
      <label a-if="hr">Belongs to
        <select name="employee_id"><option value="">Myself</option><option value="company">Whole company</option><option a-for="e in employees" a-key="e.id" value="{{ e.id }}">{{ e.label }}</option></select>
      </label>
      <label class="check" a-if="hr"><input type="checkbox" name="needs_signature" value="true"> Ask them to sign it</label>
      <div class="actions"><button class="primary">Upload</button></div>
    </form>
    <p a-if="docs && !docs.length">No documents yet.</p>
    <div class="scroll" a-if="docs && docs.length">
      <table>
        <thead><tr><th>No.</th><th>Title</th><th>For</th><th>Category</th><th>Added</th><th>Signature</th><th></th></tr></thead>
        <tbody>
          <tr a-for="d in docs" a-key="d.id">
            <td>{{ d.id }}</td><td>{{ d.title }}</td><td>{{ d.employee_id ? d.employee : 'Everyone' }}</td><td>{{ d.category }}</td><td>{{ fmt.date(d.uploaded_at) }}</td>
            <td>
              <span a-if="d.signed_at">Signed by {{ d.signed_name }}, {{ fmt.date(d.signed_at) }}</span>
              <button a-if="d.needs_signature && !d.signed_at && d.employee_id === me" @click="signing = d">Sign</button>
              <span class="badge waiting" a-if="d.needs_signature && !d.signed_at && d.employee_id !== me">awaiting</span>
            </td>
            <td class="row-actions">
              <a href="/api/documents/{{ d.id }}/file" download>Download</a>
              <button class="link danger" a-if="!d.signed_at && (hr || d.employee_id === me)" @click="remove(d)">Delete</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="overlay" a-if="signing" @click.self="signing = null">
      <form class="dialog" role="dialog" aria-modal="true" @submit.prevent="sign()">
        <h2>Sign “{{ signing.title }}”</h2>
        <p>Download and read the document first. Typing your name records your signature, the time and a fingerprint of the file.</p>
        <label>Type your full name ({{ myName }}) <input a-model="typed" required></label>
        <div class="actions"><button class="primary">Sign document</button><button type="button" @click="signing = null">Cancel</button></div>
      </form>
    </div>`,
  setup() {
    const docs = signal(null)
    const employees = signal([])
    const signing = signal(null)
    const typed = signal('')
    const hr = session.user.role === 'hr'
    const load = () => attempt(async () => docs.set(await api('/documents')))
    load()
    if (hr) attempt(async () => employees.set(await api('/lookup/employees')))

    async function upload(event) {
      const form = event.target
      const body = new FormData()
      // text fields must come before the file
      for (const [k, v] of new FormData(form)) if (k !== 'file' && v !== '') body.append(k, v)
      body.append('file', form.elements.file.files[0])
      if (await attempt(() => api('/documents', { method: 'POST', body }), 'Uploaded')) {
        form.reset()
        load()
      }
    }
    async function sign() {
      if (await attempt(() => api(`/documents/${signing().id}/sign`, { method: 'POST', body: { name: typed() } }), 'Signed')) {
        signing.set(null)
        typed.set('')
        load()
      }
    }
    async function remove(doc) {
      if (!window.confirm(`Delete “${doc.title}”?`)) return
      if (await attempt(() => api(`/documents/${doc.id}`, { method: 'DELETE' }), 'Deleted')) load()
    }
    return {
      docs, employees, signing, typed, hr, upload, sign, remove, fmt: format,
      me: session.user.employee_id, myName: session.user.name,
      categories: ['other', 'contract', 'identification', 'receipt', 'certificate', 'policy'],
    }
  },
})

component('news-page', {
  template: `
    <h1>News and policies</h1>
    <details a-if="hr">
      <summary>Publish something</summary>
      <form class="grid" @submit.prevent="publish()">
        <label>Kind <select a-model="form.kind"><option value="announcement">Announcement</option><option value="policy">Policy</option><option value="handbook">Handbook</option></select></label>
        <label>Title <input a-model="form.title" maxlength="160" required></label>
        <label class="wide">Text <textarea rows="6" a-model="form.body" required></textarea></label>
        <label class="check"><input type="checkbox" a-model="form.needs_ack"> Staff must acknowledge it</label>
        <div class="actions"><button class="primary">Publish</button></div>
      </form>
    </details>
    <p a-if="posts && !posts.length">Nothing has been published yet.</p>
    <article class="post" a-for="p in posts || []" a-key="p.id">
      <h2>{{ p.title }}</h2>
      <p class="hint">{{ p.kind }}, {{ fmt.date(p.published) }}<span a-if="hr && p.needs_ack">, acknowledged by {{ p.ack_count }}</span></p>
      <p class="prewrap">{{ p.body }}</p>
      <button a-if="p.needs_ack && !p.acknowledged_at" class="primary" @click="ack(p)">I have read and understood this</button>
      <p class="hint" a-if="p.acknowledged_at">You acknowledged this on {{ fmt.date(p.acknowledged_at) }}.</p>
      <button class="link danger" a-if="hr" @click="remove(p)">Delete</button>
    </article>`,
  setup() {
    const posts = signal(null)
    const form = store({ kind: 'announcement', title: '', body: '', needs_ack: false })
    const load = () => attempt(async () => posts.set(await api('/posts')))
    load()
    async function publish() {
      if (await attempt(() => api('/posts', { method: 'POST', body: { ...form } }), 'Published')) {
        form.title = ''
        form.body = ''
        load()
      }
    }
    async function ack(post) {
      if (await attempt(() => api(`/posts/${post.id}/ack`, { method: 'POST' }), 'Recorded')) load()
    }
    async function remove(post) {
      if (!window.confirm(`Delete “${post.title}”?`)) return
      if (await attempt(() => api(`/posts/${post.id}`, { method: 'DELETE' }), 'Deleted')) load()
    }
    return { posts, form, publish, ack, remove, hr: session.user.role === 'hr', fmt: format }
  },
})

component('surveys-page', {
  template: `
    <h1>Surveys</h1>
    <p>Answers are stored without your name.</p>
    <p a-if="data && !data.open.length">You have answered every open survey.</p>
    <form class="survey" a-for="s in (data ? data.open : [])" a-key="s.id" @submit.prevent="answer(s.id)">
      <fieldset>
        <legend>{{ s.question }}</legend>
        <label class="check" a-for="n in [1, 2, 3, 4, 5]" a-key="n"><input type="radio" name="rating-{{ s.id }}" value="{{ n }}" @change="ratings[s.id] = n" required> {{ n }}</label>
      </fieldset>
      <p class="hint">1 is not at all, 5 is completely.</p>
      <label>Comment (optional) <textarea rows="2" @change="comments[s.id] = $event.target.value"></textarea></label>
      <button class="primary">Send answer</button>
    </form>
    <section a-if="data && data.results">
      <h2>Results</h2>
      <p class="hint">Averages and comments appear once three people have answered.</p>
      <article class="post" a-for="r in data.results" a-key="r.id">
        <h3>{{ r.question }}</h3>
        <p>{{ r.responses }} answers<span a-if="r.average">, average {{ r.average }} of 5</span></p>
        <ul><li a-for="c in r.comments">{{ c }}</li></ul>
      </article>
    </section>`,
  setup() {
    const data = signal(null)
    const ratings = {}
    const comments = {}
    const load = () => attempt(async () => data.set(await api('/pulse')))
    load()
    async function answer(id) {
      const body = { rating: ratings[id], comment: comments[id] ?? null }
      if (await attempt(() => api(`/pulse/${id}`, { method: 'POST', body }), 'Thank you')) load()
    }
    return { data, ratings, comments, answer }
  },
})
