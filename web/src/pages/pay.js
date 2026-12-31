import { component, signal, store, computed } from '../vendor/abyssal.js'
import { api, session, attempt } from '../api.js'
import { format } from '../format.js'

component('payslip-view', {
  props: ['slip'],
  template: `
    <article class="payslip">
      <header><h2>{{ slip.employee }}</h2><p>Payslip for {{ slip.period }}, paid {{ fmt.date(slip.pay_date) }}</p></header>
      <table>
        <tbody>
          <tr><th>Basic salary</th><td class="num">{{ fmt.money(slip.basic) }}</td></tr>
          <tr><th>Allowance</th><td class="num">{{ fmt.money(slip.allowance) }}</td></tr>
          <tr a-if="slip.unpaid_leave"><th>Unpaid leave</th><td class="num">−{{ fmt.money(slip.unpaid_leave) }}</td></tr>
          <tr class="sum"><th>Gross pay</th><td class="num">{{ fmt.money(slip.gross) }}</td></tr>
          <tr a-for="c in slip.lines.contributions" a-key="c.name"><th>{{ c.name }}</th><td class="num">−{{ fmt.money(c.employee) }}</td></tr>
          <tr><th>Income tax</th><td class="num">−{{ fmt.money(slip.tax) }}</td></tr>
          <tr a-for="b in slip.lines.benefits" a-key="b.name"><th>{{ b.name }}</th><td class="num">−{{ fmt.money(b.employee) }}</td></tr>
          <tr a-if="slip.reimbursements"><th>Expense reimbursements</th><td class="num">{{ fmt.money(slip.reimbursements) }}</td></tr>
          <tr class="sum"><th>Net pay</th><td class="num">{{ fmt.money(slip.net) }}</td></tr>
          <tr class="muted"><th>Total cost to company</th><td class="num">{{ fmt.money(slip.employer_cost) }}</td></tr>
        </tbody>
      </table>
    </article>`,
  setup: () => ({ fmt: format }),
})

component('payslips-page', {
  template: `
    <div class="page-head"><h1>Payslips</h1><div class="tools"><button a-if="current" @click="print()">Print</button></div></div>
    <p a-if="slips && !slips.length">Your payslips appear here once payroll has been paid.</p>
    <div class="periods" a-if="slips && slips.length">
      <button a-for="s in slips" a-key="s.id" :aria-pressed="String(current && current.id === s.id)" @click="current = s">{{ s.period }}<b>{{ fmt.money(s.net) }}</b></button>
    </div>
    <payslip-view a-for="s in shown" a-key="s.id" :slip="s"></payslip-view>`,
  setup() {
    const slips = signal(null)
    const current = signal(null)
    const shown = computed(() => (current() ? [current()] : []))
    attempt(async () => {
      const found = await api('/payroll/mine')
      slips.set(found)
      current.set(found[0] ?? null)
    })
    return {
      slips, current, shown, fmt: format, print: () => window.print(),
    }
  },
})

component('payroll-page', {
  template: `
    <h1>Payroll</h1>
    <p class="notice">Check the pay rules before paying anyone. The starting tax and contribution figures are samples, not real statutory rates.</p>
    <form class="inline" a-if="finance" @submit.prevent="create()">
      <label>Month <input type="month" a-model="form.period" required></label>
      <label>Pay date <input type="date" a-model="form.pay_date"></label>
      <button class="primary">Calculate payroll</button>
    </form>
    <p a-if="runs && !runs.length">No payroll runs yet.</p>
    <div class="scroll" a-if="runs && runs.length">
      <table>
        <thead><tr><th>Month</th><th>Pay date</th><th class="num">People</th><th class="num">Gross</th><th class="num">Net</th><th class="num">Company cost</th><th>Status</th><th></th></tr></thead>
        <tbody>
          <tr a-for="r in runs" a-key="r.id">
            <td>{{ r.period }}</td><td>{{ fmt.date(r.pay_date) }}</td><td class="num">{{ r.people }}</td>
            <td class="num">{{ fmt.money(r.gross) }}</td><td class="num">{{ fmt.money(r.net) }}</td><td class="num">{{ fmt.money(r.cost) }}</td>
            <td><span class="badge {{ fmt.tone(r.status) }}">{{ r.status }}</span></td>
            <td class="row-actions">
              <button class="link" @click="openRun(r.id)">Review</button>
              <button a-if="r.status === 'draft' && approver && r.created_by !== me" @click="step(r, 'approve')">Approve</button>
              <button a-if="r.status === 'approved' && finance" @click="step(r, 'pay')">Mark paid</button>
              <a a-if="r.status !== 'draft' && finance" href="/api/payroll/runs/{{ r.id }}/journal.csv" download>Journal</a>
              <a a-if="r.status !== 'draft' && finance" href="/api/payroll/runs/{{ r.id }}/bank.csv" download>Bank file</a>
              <button class="link danger" a-if="r.status === 'draft' && finance" @click="discard(r)">Delete</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <section a-if="detail">
      <h2>{{ detail.run.period }} by person</h2>
      <div class="scroll">
        <table>
          <thead><tr><th>Employee</th><th>Department</th><th class="num">Gross</th><th class="num">Contributions</th><th class="num">Tax</th><th class="num">Benefits</th><th class="num">Claims</th><th class="num">Net</th></tr></thead>
          <tbody>
            <tr a-for="s in detail.slips" a-key="s.id">
              <td><button class="link" @click="slip = s">{{ s.employee }}</button></td><td>{{ s.department }}</td>
              <td class="num">{{ fmt.money(s.gross) }}</td><td class="num">{{ fmt.money(s.contributions) }}</td><td class="num">{{ fmt.money(s.tax) }}</td>
              <td class="num">{{ fmt.money(s.benefits) }}</td><td class="num">{{ fmt.money(s.reimbursements) }}</td><td class="num">{{ fmt.money(s.net) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <div class="overlay" a-if="slip" @click.self="slip = null">
      <div class="dialog" role="dialog" aria-modal="true">
        <payslip-view :slip="slip"></payslip-view>
        <div class="actions"><button @click="slip = null">Close</button></div>
      </div>
    </div>`,
  setup() {
    const runs = signal(null)
    const detail = signal(null)
    const slip = signal(null)
    const form = store({ period: new Date().toLocaleDateString('en-CA').slice(0, 7), pay_date: '' })
    const role = session.user.role
    const load = () => attempt(async () => runs.set(await api('/payroll/runs')))
    load()

    const openRun = (id) => attempt(async () => detail.set(await api(`/payroll/runs/${id}`)))
    async function create() {
      let id
      const body = { period: form.period, pay_date: form.pay_date || null }
      if (await attempt(async () => { id = (await api('/payroll/runs', { method: 'POST', body })).id }, 'Calculated. Review it, then ask an approver.')) {
        await load()
        openRun(id)
      }
    }
    async function step(run, name) {
      if (name === 'pay' && !window.confirm(`Mark ${run.period} as paid? Employees will see their payslips.`)) return
      if (await attempt(() => api(`/payroll/runs/${run.id}/${name}`, { method: 'POST' }), name === 'pay' ? 'Marked paid' : 'Approved')) load()
    }
    async function discard(run) {
      if (!window.confirm(`Delete the draft for ${run.period}?`)) return
      if (await attempt(() => api(`/payroll/runs/${run.id}`, { method: 'DELETE' }), 'Draft deleted')) {
        detail.set(null)
        load()
      }
    }
    return {
      runs, detail, slip, form, create, step, discard, openRun, fmt: format,
      finance: role === 'finance', approver: role === 'finance' || role === 'executive', me: session.user.employee_id,
    }
  },
})
