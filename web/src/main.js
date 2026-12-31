import '@fontsource-variable/public-sans'
import '@fontsource-variable/bricolage-grotesque'
import './style.css'
import { mount, router, signal, effect } from './vendor/abyssal.js'
import { api, session, toast, hooks, refreshSession, attempt } from './api.js'
import './pages/account.js'
import './pages/home.js'
import './pages/module.js'
import './pages/pay.js'
import './pages/company.js'
import './pages/people.js'
import './pages/insight.js'

const page = (path, component, title) => ({ path, component, title })

await refreshSession()

const nav = router(
  [
    page('/login', 'login-page', 'Sign in'),
    page('/', 'home-page', 'Home'),
    page('/profile', 'profile-page', 'My profile'),
    page('/attendance', 'clock-page', 'Time clock'),
    page('/notifications', 'inbox-page', 'Inbox'),
    page('/m/:module', 'module-page', 'Records'),
    page('/payslips', 'payslips-page', 'Payslips'),
    page('/payroll', 'payroll-page', 'Payroll'),
    page('/documents', 'documents-page', 'Documents'),
    page('/news', 'news-page', 'News and policies'),
    page('/surveys', 'surveys-page', 'Surveys'),
    page('/directory', 'directory-page', 'Directory'),
    page('/people', 'people-page', 'Employee records'),
    page('/analytics', 'analytics-page', 'Analytics'),
    page('/admin', 'admin-page', 'Administration'),
    page('/audit', 'audit-page', 'Audit trail'),
    page('*', 'missing-page', 'Not found'),
  ],
  {
    title: (t) => `${t} · Arcane`,
    guard(to) {
      if (!session.user) return to.path === '/login' ? undefined : '/login'
      if (to.path === '/login') return '/'
      if (session.user.must_change && to.path !== '/profile') return '/profile'
    },
  },
)

hooks.signedOut = () => nav.navigate('/login')

const open = signal(false)
const path = signal(nav.route.peek().path)
effect(() => path.set(nav.route().path))

mount('#app', () => ({
  session,
  toast,
  open,
  path,
  async signOut() {
    await attempt(() => api('/logout', { method: 'POST' }))
    session.user = null
    session.menu = []
    nav.navigate('/login')
  },
}))
