// End-to-end API tests. They need a freshly seeded database and a running server:
//   ophir server/seed.oph && ophir server/src/app.oph
//   node --test server/test/api.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'

const BASE = process.env.API ?? 'http://127.0.0.1:3000/api'
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Arcane-demo-2026'

function client() {
  let cookie = ''
  const call = async (method, path, body, headers) => {
    const h = { ...(headers ?? { 'x-arcane': '1' }) }
    if (cookie) h.cookie = cookie
    const form = body instanceof FormData
    if (body !== undefined && !form) h['content-type'] = 'application/json'
    const res = await fetch(BASE + path, { method, headers: h, body: form || body === undefined ? body : JSON.stringify(body) })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    const text = await res.text()
    let data = text
    try { data = JSON.parse(text) } catch {}
    return { status: res.status, data, headers: res.headers }
  }
  const api = (m, p, b, h) => call(m, p, b, h)
  api.ok = async (m, p, b) => {
    const r = await call(m, p, b)
    assert.ok(r.status < 300, `${m} ${p} -> ${r.status} ${JSON.stringify(r.data)}`)
    return r.data
  }
  return api
}

async function login(name, password = PASSWORD) {
  const c = client()
  await c.ok('POST', '/login', { email: `${name}@arcane.test`, password })
  return c
}

const as = {}
const ids = {}
const status = async (promise) => (await promise).status
const decide = async (who, module, id, action, body = {}) => {
  const seen = (await as[who].ok('GET', `/data/${module}`)).find((r) => r.id === id)
  return as[who]('POST', `/data/${module}/${id}/${action}`, { ...body, version: seen?._version })
}
const approve = async (who, module, id, body) => {
  const r = await decide(who, module, id, 'approve', body)
  assert.equal(r.status, 200, JSON.stringify(r.data))
}
const find = async (who, module, id) => (await as[who].ok('GET', `/data/${module}`)).find((r) => r.id === id)

test('sign in as every role', async () => {
  for (const name of ['exec', 'hr', 'finance', 'manager', 'employee', 'ben', 'admin']) {
    as[name] = await login(name)
    ids[name] = (await as[name].ok('GET', '/me')).user.employee_id
  }
})

test('unauthenticated, forged and cross-site requests are refused', async () => {
  const anon = client()
  assert.equal(await status(anon('GET', '/me')), 401)
  assert.equal(await status(anon('GET', '/data/leave')), 401)
  assert.equal(await status(anon('GET', '/me', undefined, { cookie: 'arcane=' + 'a'.repeat(64) })), 401)
  assert.equal(await status(as.employee('POST', '/clock', {}, {})), 403)
  assert.equal(await status(anon('POST', '/login', { email: "' OR 1=1 --", password: 'x' })), 401)
  assert.equal(await status(as.employee('GET', '/data/__proto__')), 404)
  assert.equal(await status(as.employee('GET', '/lookup/constructor')), 404)
  assert.equal(await status(as.employee('GET', '/nothing')), 404)
})

test('role boundaries', async () => {
  for (const path of ['/employees', '/analytics', '/audit', '/payroll/runs', '/admin/users', '/admin/export.json', '/export/employees.csv', '/data/candidates', '/data/invoices']) {
    const r = await as.employee('GET', path)
    assert.ok(r.status === 403 || (r.status === 200 && r.data.length === 0), `${path} -> ${r.status}`)
  }
  const directory = await as.employee.ok('GET', '/directory')
  assert.ok(directory.every((e) => !('salary' in e) && !('bank_account' in e) && !('address' in e)))
  const other = await as.employee.ok('GET', `/employees/${ids.ben}`)
  assert.ok(!('salary' in other) && !('phone' in other))
  const report = await as.manager.ok('GET', `/employees/${ids.ben}`)
  assert.ok('phone' in report && !('salary' in report) && !('bank_account' in report))
  assert.ok('salary' in (await as.hr.ok('GET', `/employees/${ids.ben}`)))
  assert.equal(await status(as.manager('POST', '/employees', {})), 403)
  assert.equal(await status(as.admin('PUT', `/admin/users/1`, { role: 'superuser' })), 400)
  assert.equal(await status(as.hr('GET', '/admin/users')), 403)
})

test('leave: balance, overlap, ownership, approval', async () => {
  const types = await as.employee.ok('GET', '/lookup/leave_types')
  const vacation = types.find((t) => t.label === 'Vacation').id
  const body = { leave_type_id: vacation, start_date: '2027-03-01', end_date: '2027-03-05', reason: 'trip' }
  const { id } = await as.employee.ok('POST', '/data/leave', { ...body, status: 'approved', days: 1 })
  let row = await find('employee', 'leave', id)
  assert.equal(row.status, 'pending')
  assert.equal(row.days, 5)
  assert.equal(await status(as.employee('POST', '/data/leave', body)), 409)
  assert.equal(await status(as.employee('POST', '/data/leave', { ...body, start_date: '2027-06-01', end_date: '2027-07-30' })), 400)
  assert.equal(await status(as.employee('POST', '/data/leave', { ...body, employee_id: ids.ben })), 403)
  assert.equal(await status(as.employee('POST', `/data/leave/${id}/approve`, {})), 403)
  assert.equal(await find('ben', 'leave', id), undefined)
  assert.equal(await status(as.ben('POST', `/data/leave/${id}/approve`, {})), 404)
  assert.equal(await status(as.ben('DELETE', `/data/leave/${id}`)), 404)
  assert.equal(await status(decide('manager', 'leave', id, 'reject')), 400)
  await approve('manager', 'leave', id, { note: 'enjoy' })
  assert.equal(await status(as.hr('POST', `/data/leave/${id}/approve`, {})), 403)
  assert.equal(await status(as.employee('PUT', `/data/leave/${id}`, { reason: 'changed' })), 403)
  row = await find('employee', 'leave', id)
  assert.equal(row.status, 'approved')
  const profile = await as.employee.ok('GET', '/profile')
  assert.equal(profile.balances.length, 3)
  const notes = await as.employee.ok('GET', '/notifications')
  assert.ok(notes.some((n) => n.message.includes('approved')))
})

test('nobody approves their own request', async () => {
  const { id } = await as.hr.ok('POST', '/data/leave', { leave_type_id: 1, start_date: '2027-04-01', end_date: '2027-04-02' })
  assert.equal(await status(as.hr('POST', `/data/leave/${id}/approve`, {})), 403)
})

test('time clock and timesheets', async () => {
  assert.equal((await as.employee.ok('POST', '/clock', {})).clocked, 'in')
  assert.equal((await as.employee.ok('POST', '/clock', {})).clocked, 'out')
  assert.equal(await status(as.employee('POST', '/clock', {})), 409)
  assert.equal(await status(as.employee('POST', '/data/timesheets', { week_start: '2027-01-05', hours: 40 })), 400)
  const { id } = await as.employee.ok('POST', '/data/timesheets', { week_start: '2027-01-04', hours: 40 })
  await approve('manager', 'timesheets', id)
})

test('documents: upload, access, signature', async () => {
  const form = (name, fields = {}) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(fields)) f.append(k, v)
    f.append('file', new Blob(['%PDF-1.4 test']), name)
    return f
  }
  assert.equal(await status(as.employee('POST', '/documents', form('x.html'))), 400)
  const own = (await as.employee.ok('POST', '/documents', form('receipt.pdf', { category: 'receipt', employee_id: String(ids.ben) }))).id
  const mine = (await as.employee.ok('GET', '/documents')).find((d) => d.id === own)
  assert.equal(mine.employee_id, ids.employee, 'only HR may file for others')
  assert.equal(await status(as.ben('GET', `/documents/${own}/file`)), 404)
  assert.equal(await status(as.manager('GET', `/documents/${own}/file`)), 404, 'not attached to a claim yet')
  const file = await as.employee('GET', `/documents/${own}/file`)
  assert.equal(file.data, '%PDF-1.4 test')
  assert.match(file.headers.get('content-disposition'), /^attachment/)

  assert.equal(await status(as.ben('POST', '/data/expenses', { category: 'Meals', amount: 10, expense_date: '2027-01-04', description: 'x', document_id: own })), 400)
  const claim = (await as.employee.ok('POST', '/data/expenses', { category: 'Travel', amount: '1234.50', expense_date: '2027-01-04', description: 'Taxi', document_id: own })).id
  ids.claim = claim
  assert.equal(await status(as.manager('GET', `/documents/${own}/file`)), 200)
  await approve('manager', 'expenses', claim)

  const contract = (await as.hr.ok('POST', '/documents', form('contract.pdf', { employee_id: String(ids.employee), needs_signature: 'true' }))).id
  assert.equal(await status(as.hr('POST', `/documents/${contract}/sign`, { name: 'Ana Lim' })), 403)
  assert.equal(await status(as.employee('POST', `/documents/${contract}/sign`, { name: 'Someone' })), 400)
  await as.employee.ok('POST', `/documents/${contract}/sign`, { name: 'Ana Lim' })
  assert.equal(await status(as.employee('POST', `/documents/${contract}/sign`, { name: 'Ana Lim' })), 409)
  assert.equal(await status(as.hr('DELETE', `/documents/${contract}`)), 409)
})

test('payroll: calculate, separate approval, pay, export', async () => {
  const period = '2027-01'
  assert.equal(await status(as.hr('POST', '/payroll/runs', { period })), 403)
  assert.equal(await status(as.finance('POST', '/payroll/runs', { period: '2027-13' })), 400)
  const { id } = await as.finance.ok('POST', '/payroll/runs', { period })
  assert.equal(await status(as.finance('POST', '/payroll/runs', { period })), 409)
  const run = await as.finance.ok('GET', `/payroll/runs/${id}`)
  assert.equal(run.slips.length, 7)
  const slip = run.slips.find((s) => s.employee_id === ids.employee)
  // 75,000 + 2,000 gross; 4.5% of at most 30,000 plus 2.5%; 25% above 60,000 plus 6,000
  assert.equal(slip.gross, 7_700_000)
  assert.equal(slip.contributions, 135_000 + 192_500)
  assert.equal(slip.tax, 600_000 + Math.round((7_700_000 - 327_500 - 6_000_000) * 0.25))
  assert.equal(slip.reimbursements, 123_450)
  assert.equal(slip.net, slip.gross - slip.contributions - slip.tax - slip.benefits + slip.reimbursements)
  assert.equal((await as.employee.ok('GET', '/payroll/mine')).length, 0, 'drafts are not visible')
  assert.equal(await status(as.finance('GET', `/payroll/runs/${id}/bank.csv`)), 409)
  assert.equal(await status(as.finance('POST', `/payroll/runs/${id}/approve`, {})), 403)
  assert.equal(await status(as.finance('POST', `/payroll/runs/${id}/pay`, {})), 409)
  await as.exec.ok('POST', `/payroll/runs/${id}/approve`, {})
  await as.finance.ok('POST', `/payroll/runs/${id}/pay`, {})
  assert.equal(await status(as.finance('DELETE', `/payroll/runs/${id}`)), 409)
  assert.equal((await as.employee.ok('GET', '/payroll/mine')).length, 1)
  assert.equal((await find('employee', 'expenses', ids.claim)).status, 'reimbursed')
  const journal = (await as.finance.ok('GET', `/payroll/runs/${id}/journal.csv`)).trim().split('\r\n').slice(1).map((l) => l.slice(1, -1).split('","'))
  const sum = (i) => journal.reduce((a, r) => a + Math.round(Number(r.at(i)) * 100), 0)
  assert.ok(sum(-2) > 0)
  assert.equal(sum(-2), sum(-1), 'journal balances')
  assert.ok((await as.finance.ok('GET', `/payroll/runs/${id}/bank.csv`)).includes('000-ana'))
})

test('performance review hides manager notes until complete', async () => {
  const { id } = await as.hr.ok('POST', '/data/cycles', { name: '2027 H1', start_date: '2027-01-01', end_date: '2027-06-30' })
  await as.hr.ok('POST', `/data/cycles/${id}/launch`, {})
  const review = (await as.employee.ok('GET', '/data/reviews')).find((r) => r.employee_id === ids.employee)
  assert.equal(await status(as.employee('POST', `/data/reviews/${review.id}/submit`, {})), 400)
  await as.employee.ok('PUT', `/data/reviews/${review.id}`, { self_assessment: 'Good half', self_rating: 4, rating: 5 })
  await as.employee.ok('POST', `/data/reviews/${review.id}/submit`, {})
  await as.manager.ok('PUT', `/data/reviews/${review.id}`, { feedback: 'Solid work', rating: 4 })
  const hidden = await find('employee', 'reviews', review.id)
  assert.ok(!('feedback' in hidden) && !('rating' in hidden))
  assert.equal(await status(as.employee('POST', `/data/reviews/${review.id}/complete`, {})), 403)
  await as.manager.ok('POST', `/data/reviews/${review.id}/complete`, {})
  assert.equal((await find('employee', 'reviews', review.id)).feedback, 'Solid work')
})

test('cases stay confidential', async () => {
  const { id } = await as.employee.ok('POST', '/data/cases', { kind: 'grievance', subject: 'Desk', details: 'Too loud' })
  assert.equal(await status(as.employee('POST', '/data/cases', { kind: 'disciplinary', subject: 'a', details: 'b' })), 403)
  assert.equal(await find('manager', 'cases', id), undefined)
  await as.hr.ok('PUT', `/data/cases/${id}`, { hr_notes: 'secret' })
  assert.ok(!('hr_notes' in (await find('employee', 'cases', id))))
})

test('profile changes to bank details need the password', async () => {
  assert.equal(await status(as.employee('PUT', '/profile', { bank_account: '999' })), 403)
  await as.employee.ok('PUT', '/profile', { bank_account: '999', password: PASSWORD, salary: 9e9, role: 'admin' })
  const profile = await as.employee.ok('GET', '/profile')
  assert.equal(profile.employee.bank_account, '999')
  assert.equal(profile.employee.salary, 7_500_000)
  assert.equal(await status(as.hr('PUT', `/employees/${ids.hr}`, { salary: 1_000_000 })), 403)
})

test('surveys are anonymous and hidden below three answers', async () => {
  const survey = (await as.employee.ok('GET', '/pulse')).open[0].id
  await as.employee.ok('POST', `/pulse/${survey}`, { rating: 4, comment: 'ok' })
  assert.equal(await status(as.employee('POST', `/pulse/${survey}`, { rating: 1 })), 409)
  let result = (await as.hr.ok('GET', '/pulse')).results.find((s) => s.id === survey)
  assert.equal(result.average, null)
  assert.deepEqual(result.comments, [])
  await as.ben.ok('POST', `/pulse/${survey}`, { rating: 5 })
  await as.manager.ok('POST', `/pulse/${survey}`, { rating: 3 })
  result = (await as.hr.ok('GET', '/pulse')).results.find((s) => s.id === survey)
  assert.equal(result.average, '4.0')
  assert.equal((await as.employee.ok('GET', '/pulse')).results, null)
})

test('posts, calendar and analytics', async () => {
  const policy = (await as.employee.ok('GET', '/posts')).find((p) => p.needs_ack === 1)
  await as.employee.ok('POST', `/posts/${policy.id}/ack`, {})
  assert.ok((await as.employee.ok('GET', '/calendar.ics')).includes('BEGIN:VCALENDAR'))
  const analytics = await as.exec.ok('GET', '/analytics')
  assert.ok(analytics.headline.length >= 5 && analytics.departments.length === 4)
  await as.employee.ok('GET', '/dashboard')
  await as.manager.ok('GET', '/dashboard')
  await as.hr.ok('GET', '/dashboard')
  await as.finance.ok('GET', '/dashboard')
})

function totp(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = [...secret].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const mac = createHmac('sha1', key).update(counter).digest()
  const at = mac[19] & 0x0f
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, '0')
}

test('hire, forced password change, MFA, offboarding', async () => {
  const hired = await as.hr.ok('POST', '/employees', { first_name: 'Nia', last_name: 'Go', email: 'nia@arcane.test', hire_date: '2027-02-01', salary: 50000, manager_id: ids.manager })
  assert.equal(await status(as.hr('POST', '/employees', { first_name: 'N', last_name: 'G', email: 'nia@arcane.test', hire_date: '2027-02-01' })), 409)
  assert.equal(await status(as.hr('PUT', `/employees/${ids.manager}`, { manager_id: hired.id })), 400, 'no reporting loops')
  const nia = await login('nia', hired.temporary_password)
  assert.equal(await status(nia('GET', '/dashboard')), 403)
  await nia.ok('POST', '/password', { password: hired.temporary_password, new_password: 'a much better one' })
  await nia.ok('GET', '/dashboard')
  const { secret } = await nia.ok('POST', '/mfa/setup', { password: 'a much better one' })
  await nia.ok('POST', '/mfa/enable', { code: totp(secret) })
  const second = client()
  const credentials = { email: 'nia@arcane.test', password: 'a much better one' }
  const challenge = await second('POST', '/login', credentials)
  assert.equal(challenge.status, 401)
  assert.equal(challenge.data.mfa, true)
  assert.equal(await status(second('POST', '/login', { ...credentials, code: '000000' })), 401)

  await as.hr.ok('POST', `/employees/${hired.id}/offboard`, { end_date: '2027-03-31' })
  await as.hr.ok('POST', `/employees/${hired.id}/terminate`, {})
  assert.equal(await status(nia('GET', '/me')), 401)
})

test('import and export', async () => {
  const result = await as.hr.ok('POST', '/import/employees', { csv: 'first_name,last_name,email,hire_date,location\n"Jo, Jr",Uy,jo@arcane.test,2027-01-04,=HYPERLINK(1)\nBad,Row,nope,2027-01-04,x\n' })
  assert.ok(result[0].id)
  assert.ok(result[1].error)
  const csv = await as.hr.ok('GET', '/export/employees.csv')
  assert.ok(csv.includes('"Jo, Jr"') && !csv.includes('"=HYPERLINK') && csv.includes("'=HYPERLINK"))
  assert.ok(!JSON.stringify(await as.admin.ok('GET', '/admin/export.json')).includes('pbkdf2'))
})

test('account lockout after repeated failures', async () => {
  const c = client()
  for (let i = 0; i < 5; i++) assert.equal(await status(c('POST', '/login', { email: 'ben@arcane.test', password: 'wrong' })), 401)
  assert.equal(await status(c('POST', '/login', { email: 'ben@arcane.test', password: PASSWORD })), 401)
  await as.admin.ok('PUT', `/admin/users/${(await as.admin.ok('GET', '/admin/users')).find((u) => u.email === 'ben@arcane.test').id}`, { unlock: true })
  as.ben = await login('ben')
})

test('a record can never be moved to someone else', async () => {
  const { id } = await as.employee.ok('POST', '/data/goals', { title: 'Mine' })
  await as.employee.ok('PUT', `/data/goals/${id}`, { employee_id: ids.ben, title: 'Still mine' })
  assert.equal((await find('employee', 'goals', id)).employee_id, ids.employee)
  assert.equal(await find('ben', 'goals', id), undefined)
})

test('approval applies to what the approver saw', async () => {
  const claim = { category: 'Meals', amount: 1, expense_date: '2027-02-01', description: 'Snack' }
  const { id } = await as.employee.ok('POST', '/data/expenses', claim)
  const seen = await find('manager', 'expenses', id)
  await as.employee.ok('PUT', `/data/expenses/${id}`, { amount: 50000 })
  assert.equal(await status(as.manager('POST', `/data/expenses/${id}/approve`, { version: seen._version })), 409)
  assert.equal(await status(as.manager('POST', `/data/expenses/${id}/approve`, {})), 409)
  await approve('manager', 'expenses', id)
  assert.equal(await status(as.employee('PUT', `/data/expenses/${id}`, { amount: 90000 })), 403)
})

test('parallel requests cannot overdraw leave', async () => {
  const body = { leave_type_id: 1, start_date: '2027-08-02', end_date: '2027-08-13' }
  const results = await Promise.all([1, 2, 3, 4, 5, 6].map(() => as.ben('POST', '/data/leave', body)))
  assert.equal(results.filter((r) => r.status === 201).length, 1)
})

test('bank details are fixed when payroll is calculated', async () => {
  const { id } = await as.finance.ok('POST', '/payroll/runs', { period: '2027-02' })
  await as.exec.ok('POST', `/payroll/runs/${id}/approve`, {})
  await as.hr.ok('PUT', `/employees/${ids.ben}`, { bank_account: '999-CHANGED' })
  const bank = await as.finance.ok('GET', `/payroll/runs/${id}/bank.csv`)
  assert.ok(bank.includes('000-ben') && !bank.includes('999-CHANGED'))
  const viewed = await as.exec.ok('GET', `/payroll/runs/${id}`)
  assert.ok(viewed.slips.every((s) => !('bank_account' in s)))
  assert.ok((await as.ben.ok('GET', '/notifications')).some((n) => n.message.startsWith('HR changed')))
})

test('HR cannot lock out the administrator', async () => {
  assert.equal(await status(as.hr('PUT', `/employees/${ids.admin}`, { email: 'gone@arcane.test' })), 403)
  assert.equal(await status(as.hr('POST', `/employees/${ids.admin}/offboard`, { end_date: '2027-05-01' })), 403)
})

test('malformed input is rejected, not crashed on', async () => {
  for (const body of [5, 'abc', []]) assert.equal(await status(as.employee('POST', '/data/goals', body)), 400)
  assert.equal(await status(as.hr('POST', '/import/employees', { csv: 5 })), 400)
  assert.equal(await status(client()('POST', '/login', { email: 'x'.repeat(300), password: 'y' })), 400)
})

test('export for IT carries no pay or identity numbers', async () => {
  const data = await as.admin.ok('GET', '/admin/export.json')
  assert.ok(data.employees.every((e) => !('salary' in e) && !('bank_account' in e)) && !data.payslips)
})

test('parallel password guesses still lock the account', async () => {
  // Workers do not handle requests in the order sent, so the right password is only tried
  // once enough wrong ones have been answered, while the rest are still in flight.
  let answered = 0
  let enough
  const six = new Promise((resolve) => { enough = resolve })
  const wrong = Array.from({ length: 20 }, () =>
    client()('POST', '/login', { email: 'exec@arcane.test', password: 'wrong' })
      .then((r) => { if (++answered === 6) enough(); return r.status }))
  await six
  assert.equal(await status(client()('POST', '/login', { email: 'exec@arcane.test', password: PASSWORD })), 401)
  assert.ok((await Promise.all(wrong)).every((s) => s === 401))
})
