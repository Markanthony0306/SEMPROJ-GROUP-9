import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'

function chartDocument() {
  const scripts = []
  globalThis.window = {}
  globalThis.document = {
    createElement: () => ({
      remove() {
        this.removed = true
      }
    }),
    head: { appendChild: (script) => scripts.push(script) }
  }
  return scripts
}

test('concurrent charts share one pinned CDN request and verified integrity', async () => {
  const scripts = chartDocument()
  const { loadChart, CHART_CDN_URL } = await import('../src/utils/chartLoader.js?success')
  const first = loadChart()
  const second = loadChart()
  assert.equal(first, second)
  assert.equal(scripts.length, 1)
  assert.equal(scripts[0].src, CHART_CDN_URL)
  assert.match(CHART_CDN_URL, /chart\.js@4\.5\.1\/dist\/chart\.umd\.min\.js$/)
  assert.match(scripts[0].integrity, /^sha384-/)
  window.Chart = class Chart {}
  scripts[0].onload()
  assert.equal(await first, window.Chart)
})

test('a failed CDN request is removed and can be retried', async () => {
  const scripts = chartDocument()
  const { loadChart } = await import('../src/utils/chartLoader.js?failure')
  const failed = loadChart()
  scripts[0].onerror()
  await assert.rejects(failed, /Chart\.js/)
  assert.equal(scripts[0].removed, true)
  const retry = loadChart()
  assert.equal(scripts.length, 2)
  window.Chart = class Chart {}
  scripts[1].onload()
  assert.equal(await retry, window.Chart)
})

test('a CDN response without the Chart constructor fails cleanly', async () => {
  const scripts = chartDocument()
  const { loadChart } = await import('../src/utils/chartLoader.js?invalid')
  const failed = loadChart()
  scripts[0].onload()
  await assert.rejects(failed, /Chart\.js/)
  assert.equal(scripts[0].removed, true)
})

test('backend quotes are sourced, unique, and stable during the same Manila day', async () => {
  const { dailyQuote, quotes } = await import('../server/services/motivation.js')
  assert.equal(quotes.length, 30)
  assert.equal(new Set(quotes.map((quote) => quote.text)).size, quotes.length)
  for (const quote of quotes) {
    assert.ok(quote.text && quote.author && quote.work)
    assert.match(quote.source, /^https:\/\//)
    assert.notEqual(quote.author, 'FitPulse')
  }
  assert.deepEqual(
    dailyQuote(new Date('2026-11-27T00:00:00+08:00')),
    dailyQuote(new Date('2026-11-27T23:59:59+08:00'))
  )
})

test('the backend quote changes at Manila midnight, including leap day', async () => {
  const { dailyQuote } = await import('../server/services/motivation.js')
  const before = dailyQuote(new Date('2024-02-29T15:59:59Z'))
  const after = dailyQuote(new Date('2024-02-29T16:00:00Z'))
  assert.equal(before.date, '2024-02-29')
  assert.equal(after.date, '2024-03-01')
  assert.notEqual(before.text, after.text)
  assert.notEqual(
    dailyQuote(new Date('2026-12-31T15:59:59Z')).text,
    dailyQuote(new Date('2026-12-31T16:00:00Z')).text
  )
})

test('the motivation endpoint requires a session and is available to members', async () => {
  const { motivationRoutes } = await import('../server/routes/motivation.js')
  const app = express()
  app.use(
    '/api',
    motivationRoutes({
      authenticate(req, res, next) {
        if (req.headers.authorization !== 'Bearer member-fixture') return res.sendStatus(401)
        req.user = { role: 'user' }
        next()
      }
    })
  )
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/motivation`
    assert.equal((await fetch(url)).status, 401)
    const response = await fetch(url, { headers: { Authorization: 'Bearer member-fixture' } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const quote = await response.json()
    assert.ok(quote.text && quote.author && quote.date && quote.source)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
