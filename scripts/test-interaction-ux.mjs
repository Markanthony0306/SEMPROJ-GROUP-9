// Uses an existing Playwright installation; PLAYWRIGHT_MODULE can point to Codex's bundled copy.
// API responses are fixtures: this test never starts the backend or contacts Supabase.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { preview } from 'vite'
import { MEMBER_TERMS_VERSION } from '../shared/memberTerms.js'
import { CHART_SCRIPT_URL } from '../src/utils/chartLoader.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const output = resolve(process.env.UX_REVIEW_DIR || 'output/interaction-principles')
await mkdir(output, { recursive: true })
const chartScript = await readFile(new URL('../public' + CHART_SCRIPT_URL, import.meta.url), 'utf8')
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
  // The production dashboard uses independent API resources and local charts.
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
    if (url.origin === origin && url.pathname === CHART_SCRIPT_URL) return failCharts ? route.abort() : route.fulfill({ contentType: 'application/javascript', body: chartScript })
    if (url.pathname.startsWith('/api/')) {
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
  browser = await chromium.launch({ channel: 'msedge', headless: true, timeout: 15000, args: ['--no-proxy-server'] })
  const { context, page } = await fixture()
  await check('login artwork is behind and never intercepts the form', async () => {
    const background = page.locator('.login-doodle-background')
    assert.equal(await background.getAttribute('aria-hidden'), 'true')
    assert.equal(await background.evaluate((element) => getComputedStyle(element).pointerEvents), 'none')
    assert.equal(await background.evaluate((element) => getComputedStyle(element).zIndex), '-1')
  })
  await check('login buttons retain their original hover motion', async () => {
    const button = page.getByRole('button', { name: 'Log in', exact: true })
    await button.hover()
    await button.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)))
    assert.notEqual(await button.evaluate((element) => getComputedStyle(element).transform), 'none')
  })
  await check('invalid login focuses the first field needing correction', async () => {
    await page.getByRole('button', { name: 'Log in', exact: true }).click()
    assert.equal(await page.locator('input[name="email"]').evaluate((element) => element === document.activeElement), true)
  })
  await page.getByRole('button', { name: 'Forgot password?' }).click()
  await check('dialog close target is at least 44 by 44 px', async () => {
    await page.locator('.experience-dialog').evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)))
    const bounds = await page.getByRole('button', { name: 'Close dialog', exact: true }).boundingBox()
    assert.ok(bounds.width >= 44 && bounds.height >= 44, JSON.stringify(bounds))
  })
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('alex@example.test')
  await page.getByRole('button', { name: 'Send reset link', exact: true }).click()
  await check('reset keeps Cancel disabled while sending and announces progress', async () => {
    assert.equal(await page.getByRole('button', { name: 'Cancel', exact: true }).isDisabled(), true)
    assert.equal(await page.locator('dialog form').getAttribute('aria-busy'), 'true')
  })
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.screenshot({ path: resolve(output, 'login-desktop.png') })
  await context.close()

  for (const width of [1440, 1024, 768, 390]) {
    for (const role of ['admin', 'member']) {
      let finishLoading
      const keepLoading = new Promise((resolve) => { finishLoading = resolve })
      const { context, page, errors } = await fixture({ role, width, dark: width === 390, keepLoading })
      const landing = page.locator(role === 'admin' ? '.pulse-layout' : '.member-overview')
      await check(`${role} ${width}px opens without an intermediate animation`, async () => {
        assert.equal(await page.locator('.dashboard-placeholders,.dashboard-loading-status .spinner').count(), 0)
        if (role === 'admin') await landing.getByRole('img', { name: 'FOCUS — a classical athlete statue' }).waitFor()
      })
      finishLoading()
      await landing.waitFor()
      if (role === 'admin') {
        await check(`Dashboard CDN line and doughnut charts render at ${width}px`, async () => {
          await landing.locator('.pulse-week').waitFor()
          assert.equal(await landing.locator('.pulse-ring').count(), 2)
          assert.equal(await landing.locator('.pulse-growth').count(), 1)
          await page.waitForFunction(() => Object.values(window.Chart?.instances || {}).length === 3)
          assert.deepEqual(await page.evaluate(() => Object.values(window.Chart.instances).map(chart => chart.config.type).sort()), ['doughnut', 'doughnut', 'line'])
          if (width > 1024) assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), true)
        })
      }
      await landing.evaluate((element) =>
        Promise.all(element.getAnimations().map((animation) => animation.finished)))
      await page.screenshot({ path: resolve(output, `${role}-overview-${width}.png`) })
      await check(`${role} ${width}px has no page overflow or render errors`, async () => {
        assert.deepEqual(errors, [])
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      })
      if (width === 1440) {
        await check(`${role} opens profile details and changes theme from the sidebar`, async () => {
          assert.equal(await page.locator('.app > main > header').count(), 0)
          await page.locator('.sidebar-footer').getByRole('button', { name: 'Profile options' }).click()
          await page.getByRole('button', { name: 'Profile details', exact: true }).click()
          await page.getByRole('dialog', { name: 'Profile Details' }).waitFor()
          await page.keyboard.press('Escape')
          await page.getByRole('switch', { name: 'Dark mode', exact: true }).click()
          if (role === 'admin') {
            await check('sidebar and charts follow the dark theme', async () => {
              await page.waitForFunction(() => getComputedStyle(document.querySelector('#fitpulse-sidebar')).backgroundColor === 'rgb(17, 48, 74)')
              await page.waitForFunction(() => getComputedStyle(document.querySelector('#fitpulse-sidebar .nav:not(.on)')).color === 'rgb(243, 233, 216)')
              await page.waitForFunction(() => Object.values(window.Chart?.instances || {}).length === 3)
              await page.screenshot({ path: resolve(output, 'admin-dashboard-dark-1440.png') })
            })
          }
          await page.getByRole('switch', { name: 'Dark mode', exact: true }).click()
          if (role === 'admin') assert.equal(await page.locator('#fitpulse-sidebar').evaluate(sidebar => getComputedStyle(sidebar).backgroundColor), 'rgb(245, 248, 253)')
        })
        await check(`${role} sidebar tooltips are limited to the theme toggle`, async () => {
          await page.locator('#nav button svg').first().hover()
          assert.equal(await page.getByRole('tooltip').count(), 0)
          await page.getByRole('switch', { name: 'Dark mode', exact: true }).locator('svg').hover()
          await page.getByRole('tooltip').waitFor()
          assert.equal(await page.getByRole('tooltip').textContent(), 'Dark mode')
          await page.mouse.move(1, 1)
        })
        await page.getByRole('button', { name: 'Payments', exact: true }).click()
        await check(`${role} uses a native view transition`, async () => {
          await page.getByRole('heading', { name: 'Payments', exact: true }).waitFor()
          assert.equal(await page.evaluate(() => window.fitpulseTransitions), 1)
          await page.evaluate(() => window.fitpulseFinished)
        })
        await check(`${role} slash focuses search and is still typed inside search`, async () => {
          const search = page.getByRole('searchbox', { name: 'Search records' })
          await page.keyboard.press('/')
          assert.equal(await search.evaluate((element) => element === document.activeElement), true)
          await page.keyboard.press('/')
          assert.equal(await search.inputValue(), '/')
          await search.fill('')
        })
        await check(`${role} payment history has at most 10 rows and paginates with motion`, async () => {
          const table = page.locator('.data-table')
          const rows = table.locator('tbody tr')
          assert.equal(await rows.count(), 10)
          assert.match(await rows.first().innerText(), /25\/11\/2026/)
          assert.equal(await table.locator('.table-wrap').evaluate((wrap) => wrap.scrollWidth <= wrap.clientWidth + 1), true)
          if (role === 'admin') {
            const action = rows.first().getByRole('button', { name: /delete payment record/i })
            const actionBox = await action.boundingBox()
            const wrapBox = await table.locator('.table-wrap').boundingBox()
            assert.ok(actionBox.x + actionBox.width <= wrapBox.x + wrapBox.width)
            await rows.last().getByRole('button', { name: /delete payment record/i }).click({ trial: true })
          }
          await table.getByRole('button', { name: 'Next', exact: true }).click()
          await table.getByText('Page 2 of 2', { exact: false }).waitFor()
          assert.equal(await table.locator('tbody').getAttribute('data-page-direction'), 'next')
          assert.equal(await rows.count(), 2)
          assert.equal(await table.locator('tbody').evaluate((body) => getComputedStyle(body).animationName), 'record-page-in')
          const search = table.getByRole('searchbox')
          await search.fill('Receipt 12')
          assert.equal(await rows.count(), 1)
          assert.equal(await table.getByRole('button', { name: 'Next', exact: true }).count(), 0)
          await search.fill('')
          assert.equal(await rows.count(), 10)
        })
      }
      await page.screenshot({ path: resolve(output, `${role}-${width}.png`) })
      if (width === 1440) {
        const sections = role === 'admin'
          ? ['Dashboard', 'Members', 'Equipment', 'Attendance', 'Notifications', 'Reports', 'Settings']
          : ['Membership', 'My QR', 'Attendance', 'Notifications', 'Settings']
        for (const section of sections) {
          await page.locator('aside').getByRole('button', { name: section }).click()
          await page.getByRole('heading', { name: section, exact: true }).first().waitFor()
          await check(`${role} ${section} remains usable after shared control changes`, async () => {
            assert.deepEqual(errors, [])
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
          })
          if (role === 'admin' && ['Members', 'Equipment', 'Reports'].includes(section)) {
            await check(`${section} actions fit in one row with accessible names`, async () => {
              if (section === 'Reports') {
                assert.equal(await page.locator('.report-tabs button svg').count(), 6)
                await page.locator('.report-tabs').getByTitle('Payments', { exact: true }).click()
              }
              const actions = page.locator('.table-cell-actions').first()
              await actions.waitFor()
              const buttons = await actions.getByRole('button').all()
              assert.equal(buttons.length, 3)
              const bounds = await Promise.all(buttons.map((button) => button.boundingBox()))
              assert.ok(bounds.every((box) => Math.abs(box.y - bounds[0].y) < 2 && box.width >= 44))
              assert.equal(await actions.locator('button[aria-label] svg').count(), 3)
              assert.equal(await page.locator('.table-wrap').first().evaluate((wrap) => wrap.scrollWidth <= wrap.clientWidth + 1), true)
            })
          }
        }
      } else if (width === 390) {
        await page.addStyleTag({ content: ':root { --safe-top: 35px; --safe-bottom: 22px; --safe-left: 20px; --safe-right: 20px; }' })
        await check(`${role} content and bottom navigation respect simulated safe areas`, async () => {
          assert.equal(await page.locator('.fitpulse-mobile-scroll').evaluate((element) => getComputedStyle(element).paddingTop), '35px')
          assert.equal(await page.locator('.fitpulse-bottom-nav').evaluate((element) => getComputedStyle(element).paddingBottom), '22px')
        })
        if (role === 'admin') {
          await page.getByRole('button', { name: 'Create a new member' }).click()
          await check('member creation stays protected from swipe dismissal', async () => {
            const grip = page.locator('dialog[open] .fitpulse-sheet-grip')
            await grip.waitFor()
            assert.equal(await grip.getAttribute('data-swipe'), null)
            await swipe(page, grip, 0, 95)
            assert.equal(await page.locator('dialog[open]').count(), 1)
          })
          await check('creation separates ID consent from member details and normalizes benign input', async () => {
            const dialog = page.getByRole('dialog', { name: 'Create member account' })
            assert.notEqual(await dialog.locator('.experience-dialog').evaluate((panel) => getComputedStyle(panel).boxShadow), 'none')
            assert.equal(await dialog.locator('.experience-dialog').evaluate((panel) => getComputedStyle(panel).backgroundColor), 'rgb(17, 48, 74)')
            assert.equal(await dialog.locator('.fp-member-progress li').count(), 4)
            assert.equal(await dialog.locator('.fp-member-group').count(), 2)
            assert.equal(await dialog.locator('.fp-optional-details').getAttribute('open'), null)
            assert.equal(await dialog.getByLabel('ID type').count(), 0)
            assert.equal(await dialog.getByRole('button', { name: 'Continue to ID check' }).isDisabled(), true)
            await dialog.getByLabel('First name').fill('  Ana   María  ')
            await dialog.getByLabel('Last name').fill('  Dela   Cruz  ')
            await dialog.getByLabel('Email').fill('  ANA@EXAMPLE.TEST  ')
            assert.equal(await dialog.getByLabel('Email').evaluate((field) => getComputedStyle(field).webkitTextFillColor), 'rgb(243, 233, 216)')
            assert.equal(await dialog.getByRole('button', { name: 'Continue to ID check' }).isDisabled(), true)
            await dialog.getByLabel('Plan', { exact: false }).selectOption('Monthly')
            await dialog.getByRole('button', { name: 'Continue to ID check' }).click()
            assert.equal(await dialog.locator('.fp-consent-row').evaluate(panel => getComputedStyle(panel).backgroundColor), 'rgb(14, 42, 64)')
            await dialog.getByLabel('ID type').selectOption('passport')
            assert.equal(await dialog.getByRole('button', { name: 'Continue to capture' }).isDisabled(), true)
            assert.equal(await dialog.getByRole('button', { name: 'Live camera' }).count(), 0)
            await dialog.getByLabel('The member agrees to an ID and face check', { exact: false }).check()
            await dialog.getByRole('button', { name: 'Continue to capture' }).click()
            await dialog.getByRole('button', { name: 'Upload ID', exact: true }).click()
            assert.equal(await dialog.getByRole('button', { name: 'Verify ID and continue' }).isDisabled(), true)
            assert.equal(await dialog.locator('.fp-id-pdf-option summary').evaluate(panel => getComputedStyle(panel).color), 'rgb(243, 233, 216)')
            await page.screenshot({ path: resolve(output, 'create-member-id-390.png') })
            await dialog.getByRole('button', { name: 'Back', exact: true }).click()
            await dialog.getByRole('button', { name: 'Back', exact: true }).click()
            assert.equal(await dialog.getByLabel('First name').inputValue(), 'Ana María')
            assert.equal(await dialog.getByLabel('Last name').inputValue(), 'Dela Cruz')
            assert.equal(await dialog.getByLabel('Email').inputValue(), 'ana@example.test')
            await page.screenshot({ path: resolve(output, 'create-member-details-390.png') })
          })
          await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
        }
        await page.getByRole('button', { name: 'More', exact: true }).click()
        await page.getByRole('button', { name: 'Profile options' }).click()
        await page.getByRole('button', { name: 'Log out', exact: true }).click()
        await check(`${role} mobile log-out sheet supports Escape and returns focus`, async () => {
          await page.getByRole('dialog').waitFor()
          assert.equal(await page.locator('dialog[open] .experience-dialog').evaluate((panel) => getComputedStyle(panel).boxShadow), 'none')
          await page.screenshot({ path: resolve(output, `${role}-sheet-390.png`) })
          await page.keyboard.press('Escape')
          assert.equal(await page.locator('dialog').count(), 0)
          assert.equal(await page.getByRole('button', { name: 'Profile options' }).evaluate((element) => element === document.activeElement), true)
        })
        await page.getByRole('button', { name: 'Profile options' }).click()
        await page.getByRole('button', { name: 'Log out', exact: true }).click()
        await check(`${role} horizontal and short gestures keep the sheet open, downward swipe closes it`, async () => {
          const grip = page.locator('dialog[open] .fitpulse-sheet-grip')
          await grip.waitFor()
          await grip.evaluate((element) => Promise.all(element.parentElement.getAnimations().map((animation) => animation.finished)))
          assert.equal(await grip.getAttribute('data-swipe'), 'true')
          await swipe(page, grip, 90, 12)
          await swipe(page, grip, 0, 30)
          assert.equal(await page.locator('dialog[open]').count(), 1)
          await swipe(page, grip, 0, 95)
          await page.locator('dialog').waitFor({ state: 'detached' })
        })
        await page.locator('.fitpulse-more-list').getByRole('button', { name: 'Settings' }).click()
        await check(`${role} can hide Pulsy and undo the preference`, async () => {
          const preference = page.getByRole('checkbox', { name: 'Show Pulsy' })
          await preference.uncheck()
          const undo = page.getByRole('button', { name: 'Undo', exact: true })
          await undo.waitFor()
          assert.equal(await page.getByRole('button', { name: 'Open Pulsy notifications' }).count(), 0)
          await page.screenshot({ path: resolve(output, `${role}-undo-390.png`) })
          await undo.click()
          assert.equal(await preference.isChecked(), true)
          assert.equal(await undo.count(), 0)
        })
        await page.locator('.fitpulse-bottom-nav').getByRole('button', { name: 'Activities', exact: true }).click()
        await page.getByRole('button', { name: 'Payments', exact: true }).click()
        await check(`${role} phone payment table fits horizontally and advances to page 2`, async () => {
          const table = page.locator('.data-table').first()
          await table.locator('tbody tr').first().waitFor()
          assert.equal(await table.locator('tbody tr').count(), 10)
          assert.equal(await table.locator('.table-wrap').evaluate((wrap) => wrap.scrollWidth <= wrap.clientWidth + 1), true)
          await table.getByRole('button', { name: 'Next', exact: true }).click()
          await table.getByText('Page 2 of 2', { exact: false }).waitFor()
          assert.equal(await table.locator('tbody tr').count(), 2)
        })
      }
      await context.close()
    }
  }
  const reenrollment = await fixture({ role: 'admin', reducedMotion: 'reduce' })
  await check('Re-enrollment reuses identity checks without a plan or payment form', async () => {
    const page = reenrollment.page
    await page.locator('aside').getByRole('button', { name: 'Members', exact: true }).click()
    await page.getByRole('button', { name: 'View Alex Santos', exact: true }).click()
    await page.getByRole('button', { name: 'Re-enroll face', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Re-enroll member face' })
    await dialog.waitFor()
    assert.equal(await dialog.locator('.fp-member-progress li').count(), 4)
    assert.equal(await dialog.locator('select[name="plan"]').count(), 0)
    assert.equal(await dialog.getByText('Membership and payment', { exact: true }).count(), 0)
    assert.equal(await dialog.getByLabel('Email', { exact: false }).getAttribute('readonly'), '')
    await page.screenshot({ path: resolve(output, 'reenroll-member-desktop.png') })
  })
  await reenrollment.context.close()
  const smallPhone = await fixture({ role: 'admin', width: 390, height: 667, reducedMotion: 'reduce' })
  await check('The stacked dashboard scrolls vertically on a short phone', async () => {
    await smallPhone.page.locator('.pulse-growth').waitFor()
    await smallPhone.page.waitForFunction(() => Object.values(window.Chart?.instances || {}).length === 3)
    assert.equal(await smallPhone.page.locator('.fitpulse-mobile-scroll').evaluate(view =>
      view.scrollHeight > view.clientHeight && view.scrollWidth <= view.clientWidth + 1
    ), true)
  })
  await smallPhone.context.close()
  let releaseRecords
  const recordRequest = new Promise(resolve => { releaseRecords = resolve })
  const immediate = await fixture({ role: 'admin', keepLoading: recordRequest, reminderDays: 3, reducedMotion: 'reduce' })
  try {
    await immediate.page.locator('aside').getByRole('button', { name: 'Members', exact: true }).click()
    await check('Members opens immediately while its records are still pending', async () => {
      await immediate.page.getByRole('heading', { name: 'Member Records', exact: true }).waitFor()
      assert.equal(await immediate.page.getByText('Loading gym records…', { exact: true }).count(), 0)
      assert.equal(await immediate.page.locator('#view').getAttribute('aria-busy'), 'true')
      assert.equal(await immediate.page.getByText('No records yet.', { exact: true }).count(), 0)
    })
    await immediate.page.locator('aside').getByRole('button', { name: 'Reports', exact: true }).click()
    await check('Reports waits for real counts while the page stays visible', async () => {
      assert.equal(await immediate.page.locator('.report-tabs button span').allTextContents().then(counts => counts.every(count => count === '—')), true)
    })
    await immediate.page.locator('aside').getByRole('button', { name: 'Settings', exact: true }).click()
    await check('Settings mounts saved preferences only after the first successful read', async () => {
      assert.equal(await immediate.page.getByLabel('Expiry reminder').count(), 0)
      releaseRecords()
      await immediate.page.waitForFunction(() => document.querySelector('[name="remind"]')?.value === '3')
    })
  } finally { releaseRecords(); await immediate.context.close() }
  const unavailable = await fixture({ role: 'admin', failRecords: true, reducedMotion: 'reduce' })
  await check('A failed first read does not claim the member table is empty', async () => {
    await unavailable.page.locator('aside').getByRole('button', { name: 'Members', exact: true }).click()
    await unavailable.page.locator('.dashboard-feedback.is-error').waitFor()
    assert.match(await unavailable.page.locator('.dashboard-feedback.is-error').textContent(), /Fixture records unavailable/)
    await unavailable.page.getByText('Records unavailable.', { exact: true }).waitFor()
    assert.equal(await unavailable.page.getByText('No records yet.', { exact: true }).count(), 0)
  })
  await unavailable.context.close()
  const offlineCharts = await fixture({ role: 'admin', failCharts: true, reducedMotion: 'reduce' })
  await check('chart script failure preserves monthly values and ring summaries', async () => {
    await offlineCharts.page.locator('.pulse-growth + table').waitFor()
    assert.equal(await offlineCharts.page.locator('.pulse-growth + table tbody tr').count(), 6)
    assert.deepEqual(await offlineCharts.page.locator('.pulse-ring-value').allTextContents(), ['75%', '₱100'])
  })
  await offlineCharts.context.close()
  const tablet = await fixture({ role: 'member', width: 900, reducedMotion: 'reduce' })
  await check('tablet navigation reaches the relocated profile and theme controls', async () => {
    const menu = tablet.page.getByRole('button', { name: 'Open navigation' })
    const sidebar = tablet.page.locator('#fitpulse-sidebar')
    await menu.focus()
    await tablet.page.keyboard.press('Enter')
    assert.equal(await sidebar.locator('[aria-current="page"]').evaluate((item) => item === document.activeElement), true)
    await tablet.page.keyboard.press('Escape')
    assert.equal(await menu.evaluate((item) => item === document.activeElement), true)
    await menu.click()
    await sidebar.getByRole('button', { name: 'Profile options' }).click()
    await page.getByRole('button', { name: 'Profile details', exact: true }).click()
    await tablet.page.getByRole('dialog', { name: 'Profile Details' }).waitFor()
    await tablet.page.keyboard.press('Escape')
    await sidebar.getByRole('switch', { name: 'Dark mode' }).click()
    assert.equal(await sidebar.getByRole('switch', { name: 'Dark mode' }).getAttribute('aria-checked'), 'true')
    await sidebar.getByRole('button', { name: 'Attendance', exact: true }).click()
    await tablet.page.getByRole('heading', { name: 'Attendance', exact: true }).waitFor()
    assert.equal(await sidebar.isVisible(), false)
  })
  await tablet.context.close()
  for (const fallback of [{ reducedMotion: 'reduce' }, { noViewTransition: true }]) {
    const { context, page } = await fixture({ role: 'admin', ...fallback })
    await check(`${fallback.noViewTransition ? 'unsupported browser' : 'reduced motion'} still switches views`, async () => {
      await page.locator('aside').getByRole('button', { name: 'Payments', exact: true }).click()
      await page.getByRole('heading', { name: 'Payments', exact: true }).waitFor()
      assert.equal(await page.evaluate(() => window.fitpulseTransitions), 0)
    })
    await context.close()
  }
} finally {
  await browser?.close()
  await new Promise((done, reject) => server.httpServer.close((error) => error ? reject(error) : done()))
}
assert.equal(failures, 0, `${failures} interaction checks failed`)
console.log(`Screenshots: ${output}`)
