// Uses an existing Playwright installation; PLAYWRIGHT_MODULE can point to Codex's bundled copy.
// API responses are fixtures: this test never starts the backend or contacts Supabase.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { preview } from 'vite'
import { MEMBER_TERMS_VERSION } from '../shared/memberTerms.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const output = resolve(process.env.UX_REVIEW_DIR || 'output/interaction-principles')
await mkdir(output, { recursive: true })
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
async function fixture({ role, width = 1440, dark = false, reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion })
  const user = { id: 'fixture-user', name: 'Alex Santos', email: 'alex@example.test', role,
    status: 'active', plan: 'Monthly', membershipStart: '2026-11-01', membershipEnd: '2026-12-27',
    termsVersion: MEMBER_TERMS_VERSION, memberCode: 'FP-001' }
  await context.addInitScript(({ user, dark }) => {
    localStorage.setItem('fitpulse-theme', dark ? 'dark' : 'light')
    if (user.role) localStorage.setItem('fitpulse-session', JSON.stringify({ token: 'fixture-only', user }))
  }, { user, dark })
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname.endsWith('/auth/forgot-password')) await new Promise((done) => setTimeout(done, 700))
      const json = { user, members: [], membershipPlans: [], attendance: [], payments: [], equipment: [],
        maintenance: [], notifications: [], events: [], reminders: [], settings: { gym: 'FitPulse Gym', remind: 7 },
        message: 'If that email has an account, a reset link was sent' }
      return route.fulfill({ json })
    }
    if (url.origin !== origin) return route.abort()
    return route.continue()
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${origin}/?route=${role === 'admin' ? 'admin' : role ? 'user' : 'login'}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: role ? (width <= 768 ? 'Overview' : 'Dashboard') : 'Welcome back', exact: true }).waitFor()
  return { context, page, errors }
}
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true, timeout: 15000 })
  const { context, page } = await fixture()
  await check('invalid login focuses the first field needing correction', async () => {
    await page.getByRole('button', { name: 'Log in', exact: true }).click()
    assert.equal(await page.locator('input[name="email"]').evaluate((element) => element === document.activeElement), true)
  })
  await page.getByRole('button', { name: 'Forgot password?' }).click()
  await check('dialog close target is at least 44 by 44 px', async () => {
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

  for (const width of [1440, 768, 390]) {
    for (const role of ['admin', 'member']) {
      const { context, page, errors } = await fixture({ role, width, dark: width === 390 })
      await check(`${role} ${width}px has no page overflow or render errors`, async () => {
        assert.deepEqual(errors, [])
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      })
      if (width === 1440) {
        await page.getByRole('button', { name: 'Payments', exact: true }).click()
        await check(`${role} navigation avoids repeated stagger and moving targets`, async () => {
          const timings = await page.locator('.dashboard-content').evaluate((element) =>
            [element, ...element.children].flatMap((item) => item.getAnimations().map((animation) => animation.effect.getTiming())))
          assert.ok(timings.every(({ duration, delay }) => duration <= 200 && delay === 0), JSON.stringify(timings))
          const button = page.locator('aside .nav').first()
          await button.hover()
          await page.waitForTimeout(300)
          assert.equal(await button.evaluate((element) => getComputedStyle(element).transform), 'none')
        })
      }
      await page.screenshot({ path: resolve(output, `${role}-${width}.png`) })
      if (width === 1440) {
        const sections = role === 'admin'
          ? ['Members', 'Equipment', 'Attendance', 'Notifications', 'Reports', 'Settings']
          : ['My QR', 'Attendance', 'Notifications', 'Settings']
        for (const section of sections) {
          await page.locator('aside').getByRole('button', { name: section }).click()
          await page.getByRole('heading', { name: section, exact: true }).first().waitFor()
          await check(`${role} ${section} remains usable after shared control changes`, async () => {
            assert.deepEqual(errors, [])
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
          })
        }
      } else if (width === 390) {
        await page.getByRole('button', { name: 'More', exact: true }).click()
        await page.getByRole('button', { name: 'Sign out', exact: true }).click()
        await check(`${role} mobile sign-out sheet supports Escape and returns focus`, async () => {
          await page.getByRole('dialog').waitFor()
          await page.screenshot({ path: resolve(output, `${role}-sheet-390.png`) })
          await page.keyboard.press('Escape')
          assert.equal(await page.locator('dialog').count(), 0)
          assert.equal(await page.getByRole('button', { name: 'Sign out', exact: true }).evaluate((element) => element === document.activeElement), true)
        })
      }
      await context.close()
    }
  }
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const { context, page } = await fixture({ reducedMotion })
    await page.getByRole('button', { name: 'Forgot password?' }).click()
    await check(`${reducedMotion} dialog motion respects the 300ms budget`, async () => {
      assert.ok(motion.length > 0, 'Expected a captured dialog animation')
      assert.ok(motion.every(({ timing }) => timing.duration < 300 && timing.delay === 0))
      if (reducedMotion === 'reduce') assert.ok(motion.every(({ frames }) => frames.every((frame) => !frame.transform || frame.transform === 'none')))
    })
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('dialog').count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Forgot password?' }).evaluate((element) => element === document.activeElement), true)
    await context.close()
  }
} finally {
  await browser?.close()
  await new Promise((done, reject) => server.httpServer.close((error) => error ? reject(error) : done()))
}
assert.equal(failures, 0, `${failures} interaction checks failed`)
console.log(`Screenshots: ${output}`)
