// Uses an existing Playwright installation; PLAYWRIGHT_MODULE can point to Codex's bundled copy.
// API responses are fixtures: this test never starts the backend or contacts Supabase.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { preview } from 'vite'
import { MEMBER_TERMS_VERSION } from 'file:///C:/Users/geeze/Downloads/LANDING-PAGE/shared/memberTerms.js'
import { CHART_CDN_URL } from 'file:///C:/Users/geeze/Downloads/LANDING-PAGE/src/utils/chartLoader.js'
import { dailyQuote } from 'file:///C:/Users/geeze/Downloads/LANDING-PAGE/server/services/motivation.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const output = resolve(process.env.UX_REVIEW_DIR || 'output/interaction-principles')
await mkdir(output, { recursive: true })
const chartResponse = await fetch(CHART_CDN_URL, { signal: AbortSignal.timeout(15000) })
assert.ok(chartResponse.ok, 'The pinned Chart.js CDN file must be available')
const chartScript = await chartResponse.text()
const server = await preview({ configFile: false, envDir: false,
  preview: { host: '127.0.0.1', port: 5179, strictPort: true }, logLevel: 'error' })
const origin = 'http://127.0.0.1:5179'
console.log('Fixture server ready; opening isolated Edge browser.')
let browser
let failures = 0
async function check(name, action) {
  try {
    await action()
    console.log(`PASS: ${name}`)
  } catch (error) {
    failures++
    console.error(`FAIL: ${name}: ${error.message}`)
  }
}
async function fixture({ role, width = 1440, height = width === 390 ? 844 : 900, dark = false, reducedMotion = 'no-preference', keepLoading, noViewTransition = false, failCharts = false, failRecords = false, reminderDays = 7 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion, hasTouch: width <= 768 })
  const user = { id: 'fixture-user', name: 'Alex Santos', email: 'alex@example.test', role,
    status: 'active', plan: 'Monthly', membershipStart: '2026-11-01', membershipEnd: '2026-12-27',
    termsVersion: MEMBER_TERMS_VERSION, memberCode: 'FP-001' }
  const payments = Array.from({ length: 12 }, (_, index) => ({
    id: `payment-${index + 1}`, memberId: user.id, memberName: user.name,
    plan: user.plan, type: `Receipt ${index + 1}`, method: 'Cash',
    amount: 100 + index, date: new Date(Date.UTC(2026, 10, 25 - index)).toISOString()
  }))
  // The production dashboard uses independent API resources and CDN charts.
  const analytics = {
    attendance: { days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => ({ label, date: '2026-11-' + (16+i), count: i % 4 })), total: 9 },
    timeline: { events: [], warnings: [] },
    qr: { valid: 3, expired: 1, invalid: 0 },
    growth: { months: ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'].map((label, i) => ({ label, month: '2026-' + (i+6), newMembers: i, renewals: 1 })) },
    'monthly-payments': { totalAmount: 100, methods: [{ label: 'Cash', count: 1, amount: 100, percent: 100 }, { label: 'GCash', count: 0, amount: 0, percent: 0 }] }
  }
  await context.addInitScript(({ user, dark, noViewTransition }) => {
    localStorage.setItem('fitpulse-theme', dark ? 'dark' : 'light')
    if (user.role) localStorage.setItem('fitpulse-session', JSON.stringify({ token: 'fixture-only', user }))
    window.fitpulseTransitions = 0
    if (noViewTransition) document.startViewTransition = undefined
    if (document.startViewTransition) {
      const start = document.startViewTransition.bind(document)
      document.startViewTransition = (update) => {
        window.fitpulseTransitions++
        const transition = start(update)
        window.fitpulseFinished = transition.finished
        return transition
      }
    }
  }, { user, dark, noViewTransition })
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.href === CHART_CDN_URL) return failCharts ? route.abort() : route.fulfill({ contentType: 'application/javascript', body: chartScript })
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/motivation') return route.fulfill({ json: dailyQuote() })
      if (url.pathname.endsWith('/attendance') && keepLoading) await keepLoading
      if (url.pathname === '/api/attendance' && failRecords) return route.fulfill({ status: 503, json: { message: 'Fixture records unavailable.' } })
      if (url.pathname.endsWith('/auth/forgot-password')) await new Promise((done) => setTimeout(done, 700))
      if (url.pathname.startsWith('/api/analytics/')) return route.fulfill({ json: analytics[url.pathname.split('/').at(-1)] })
      const json = { user, members: [{ ...user, role: 'user' }], membershipPlans: [{ plan_id: 'monthly', plan_name: 'Monthly', price: 500 }], attendance: [], payments,
        equipment: [{ id: 'equipment-1', name: 'Bench press', condition: 'Good', category: 'Free Weights Section', lastInspected: '2026-11-22' }],
        maintenance: [], notifications: [], events: [], reminders: [], settings: { gym: 'FitPulse Gym', remind: reminderDays },
        message: 'If that email has an account, a reset link was sent' }
      return route.fulfill({ json })
    }
    if (url.origin !== origin) return route.abort()
    return route.continue()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${origin}/?route=${role === 'admin' ? 'admin' : role ? 'user' : 'login'}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: role === 'admin' ? 'Dashboard' : role ? 'Membership' : 'Welcome back', exact: true }).waitFor()
  return { context, page, errors }
}

async function swipe(page, grip, dx, dy) {
  const client = await page.context().newCDPSession(page)
  const box = await grip.boundingBox()
  const x = Math.round(box.x + box.width / 2)
  const y = Math.round(box.y + box.height / 2)
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] })
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } finally {
    await client.detach()
  }
}

try {
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--no-proxy-server'] })
  const { context, page } = await fixture({ role: 'admin', reducedMotion: 'reduce' })
  await page.waitForFunction(() => Object.values(window.Chart?.instances || {}).length === 3)
  await page.locator('.sidebar-footer').getByRole('button', { name: 'Use dark theme' }).click()
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#fitpulse-sidebar .nav:not(.on)')).color === 'rgb(243, 233, 216)')
  await page.waitForFunction(() => { const charts = Object.values(window.Chart?.instances || {}); const line = charts.find(c => c.config.type === 'line'); return charts.length === 3 && line?.data.datasets[0].borderColor === '#75acc8' && line.getDatasetMeta(0).data[0]?.x > 0 })
  await page.screenshot({ path: resolve(output, 'admin-dashboard-dark-1440.png') })
  await page.locator('.sidebar-footer').getByRole('button', { name: 'Use light theme' }).click()
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#fitpulse-sidebar .nav:not(.on)')).color === 'rgb(13, 43, 62)')
  await page.waitForFunction(() => { const charts = Object.values(window.Chart?.instances || {}); const line = charts.find(c => c.config.type === 'line'); return charts.length === 3 && line?.data.datasets[0].borderColor === '#003049' && line.getDatasetMeta(0).data[0]?.x > 0 })
  await page.screenshot({ path: resolve(output, 'admin-overview-1440.png') })
  console.log('PASS: Settled sidebar text and surfaces follow both themes.')
  await context.close()
} finally {
  await browser?.close()
  await new Promise(done => server.httpServer.close(done))
}
