import { component, signal, computed } from '../vendor/abyssal.js'
import { api, session, attempt } from '../api.js'
import { format } from '../format.js'

const toMinutes = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5))

// Today drawn as a 24-hour strip, filled from clock in to clock out (or to now).
component('day-strip', {
  props: ['refresh'],
  template: `
    <section class="day" a-if="state">
      <div class="day-head">
        <p class="day-title">{{ sentence }}</p>
        <button class="primary" a-if="canClock" @click="punch()" :disabled="busy">{{ state.current ? 'Clock out' : 'Clock in' }}</button>
      </div>
      <div class="strip" role="img" :aria-label="sentence">
        <i class="worked" a-if="span" :style="span"></i>
        <i class="now" :style="{ left: nowAt }"></i>
      </div>
      <div class="ticks" aria-hidden="true"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
    </section>`,
  setup(props, ctx) {
    const state = signal(null)
    const busy = signal(false)
    const load = () => attempt(async () => state.set(await api('/clock')))
    load()
    const timer = setInterval(load, 60_000)
    ctx.onCleanup(() => clearInterval(timer))

    const percent = (minutes) => `${(minutes / 14.4).toFixed(2)}%`
    const nowAt = computed(() => (state() ? percent(toMinutes(state().now.slice(11))) : '0%'))
    const canClock = computed(() => !state()?.current?.clock_out)
    const span = computed(() => {
      const s = state()
      if (!s?.current) return null
      const today = s.now.slice(0, 10)
      // an overnight shift is drawn from midnight
      const start = s.current.work_date === today ? toMinutes(s.current.clock_in.slice(11)) : 0
      const end = toMinutes((s.current.clock_out ?? s.now).slice(11))
      return { left: percent(start), width: percent(Math.max(end - start, 4)) }
    })
    const sentence = computed(() => {
      const c = state()?.current
      if (!c) return 'You have not clocked in today.'
      if (!c.clock_out) return `Clocked in since ${c.clock_in.slice(11, 16)}.`
      return `You worked ${format.hours(c.minutes)} today.`
    })
    async function punch() {
      busy.set(true)
      if (await attempt(() => api('/clock', { method: 'POST' }))) {
        await load()
        ctx.emit('punched')
      }
      busy.set(false)
    }
    return { state, busy, span, nowAt, canClock, sentence, punch }
  },
})

component('home-page', {
  template: `
    <h1>{{ greeting }}, {{ first }}</h1>
    <day-strip></day-strip>
    <div class="columns" a-if="data">
      <section a-if="data.approvals.length">
        <h2>Waiting for you</h2>
        <ul class="list"><li a-for="a in data.approvals" a-key="a.label"><a href="{{ a.link }}">{{ a.label }}</a><b class="count">{{ a.count }}</b></li></ul>
      </section>
      <section a-if="data.team">
        <h2>Your team today</h2>
        <ul class="list">
          <li><span>People</span><b>{{ data.team.size }}</b></li>
          <li><span>Clocked in</span><b>{{ data.team.clocked_in }}</b></li>
          <li><span>On leave</span><b>{{ data.team.on_leave }}</b></li>
        </ul>
      </section>
      <section>
        <h2>Leave left</h2>
        <ul class="list"><li a-for="b in data.balances" a-key="b.type_id"><span>{{ b.name }}</span><b>{{ b.available }} days</b></li></ul>
        <p><a href="/m/leave">Request leave</a></p>
      </section>
      <section>
        <h2>Your tasks</h2>
        <p a-if="!data.tasks.length">You are all caught up.</p>
        <ul class="list"><li a-for="t in data.tasks" a-key="t.id"><a href="/m/tasks">{{ t.title }}</a><small>{{ fmt.date(t.due_date) }}</small></li></ul>
      </section>
      <section>
        <h2>Latest news</h2>
        <ul class="list"><li a-for="n in data.news" a-key="n.id"><a href="/news">{{ n.title }}</a><small>{{ fmt.date(n.published) }}</small></li></ul>
      </section>
    </div>`,
  setup() {
    const data = signal(null)
    attempt(async () => data.set(await api('/dashboard')))
    const hour = new Date().getHours()
    return {
      data, fmt: format,
      greeting: hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening',
      first: session.user.name.split(' ')[0],
    }
  },
})

component('clock-page', {
  template: `
    <h1>Time clock</h1>
    <day-strip @punched="load()"></day-strip>
    <h2>Recent days</h2>
    <p a-if="recent && !recent.length">No records yet.</p>
    <div class="scroll" a-if="recent && recent.length">
      <table>
        <thead><tr><th>Date</th><th>In</th><th>Out</th><th>Worked</th><th>Status</th></tr></thead>
        <tbody>
          <tr a-for="r in recent" a-key="r.id">
            <td>{{ fmt.date(r.work_date) }} <span class="badge bad" a-if="r.late">late</span></td>
            <td>{{ r.clock_in.slice(11, 16) }}</td>
            <td>{{ r.clock_out ? r.clock_out.slice(11, 16) : '' }}</td>
            <td>{{ fmt.hours(r.minutes) }}</td>
            <td><span class="badge {{ fmt.tone(r.status) }}">{{ r.status }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>`,
  setup() {
    const recent = signal(null)
    const load = () => attempt(async () => recent.set((await api('/clock')).recent))
    load()
    return { recent, load, fmt: format }
  },
})
