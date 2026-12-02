import assert from 'node:assert/strict'
import React, { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  envDir: false,
  cacheDir: 'node_modules/.vite-pagination-tests',
  optimizeDeps: { noDiscovery: true, include: [] },
  esbuild: { jsx: 'automatic' },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  logLevel: 'error'
})

try {
  const { default: RecordPagination, useRecordPage } = await vite.ssrLoadModule(
    '/src/components/RecordPagination.jsx'
  )
  const records = Array.from({ length: 25 }, (_, index) => index + 1)
  const renderPage = (steps) => {
    let pagination
    function Page() {
      const [step, setStep] = useState(0)
      const { records: current = records, filterKey = 'all', select } = steps[step]
      pagination = useRecordPage(current, filterKey)
      if (step < steps.length - 1) {
        if (select !== undefined) pagination.select(select)
        setStep(step + 1)
      }
      return React.createElement(RecordPagination, { label: 'Records', pagination })
    }
    const html = renderToStaticMarkup(React.createElement(Page))
    return { pagination, html }
  }

  const first = renderPage([{}])
  assert.equal(first.pagination.direction, null, 'Initial records should not slide')
  assert.deepEqual(first.pagination.items, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.match(first.html, /<button[^>]*disabled=""[^>]*>Previous<\/button>/)
  assert.doesNotMatch(first.html, /<button[^>]*disabled=""[^>]*>Next<\/button>/)

  const single = renderPage([{ records: records.slice(0, 5) }])
  assert.match(single.html, /Page 1 of 1/, 'Every record list must show its current page')
  assert.match(single.html, /<button[^>]*disabled=""[^>]*>Previous<\/button>/)
  assert.match(single.html, /<button[^>]*disabled=""[^>]*>Next<\/button>/)

  const next = renderPage([{ select: 2 }, {}]).pagination
  assert.equal(next.page, 2)
  assert.equal(next.direction, 'next')
  assert.deepEqual(next.items, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20])

  const previous = renderPage([{ select: 3 }, { select: 2 }, {}]).pagination
  assert.equal(previous.page, 2)
  assert.equal(previous.direction, 'previous')

  const last = renderPage([{ select: 3 }, {}])
  assert.deepEqual(last.pagination.items, [21, 22, 23, 24, 25])
  assert.equal(last.pagination.first, 21)
  assert.equal(last.pagination.last, 25)
  assert.match(last.html, /<button[^>]*disabled=""[^>]*>Next<\/button>/)
  assert.doesNotMatch(last.html, /<button[^>]*disabled=""[^>]*>Previous<\/button>/)

  for (const select of [0, 4, 1]) {
    const unchanged = renderPage([{ select }, {}]).pagination
    assert.equal(unchanged.page, 1)
    assert.equal(unchanged.direction, null, 'Invalid or current pages should not start a slide')
  }

  const filtered = renderPage([{ select: 3 }, { filterKey: 'active' }]).pagination
  assert.equal(filtered.page, 1)
  assert.equal(filtered.direction, null, 'Filtering should reset without directional motion')

  const refreshed = renderPage([{ select: 3 }, { records: records.slice(0, 12) }]).pagination
  assert.equal(refreshed.page, 2)
  assert.equal(refreshed.direction, null, 'A shorter refreshed list should clamp without a slide')
  assert.deepEqual(refreshed.items, [11, 12])

  const empty = renderPage([{ records: [] }]).pagination
  assert.equal(empty.page, 1)
  assert.equal(empty.pageCount, 1)
  assert.equal(empty.first, 0)
  assert.equal(empty.last, 0)
  assert.deepEqual(empty.items, [])
  console.log('PASS: Record pages preserve bounds, slices, direction, reset behavior, and native disabled controls.')
} finally {
  await vite.close()
}
