import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  envDir: false,
  cacheDir: 'node_modules/.vite-enrollment-tests',
  optimizeDeps: { noDiscovery: true, include: [] },
  esbuild: { jsx: 'automatic' },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  logLevel: 'error'
})

try {
  const { default: CreateMemberSheet, isMemberDetailsReady } = await vite.ssrLoadModule('/src/components/mobile/CreateMemberSheet.jsx')
  const plans = [{ plan_id: 1, plan_name: 'Monthly', price: 800 }]
  const props = { plans, planOptionLabel: plan => plan.plan_name, onClose: () => {} }
  const render = overrides => renderToStaticMarkup(React.createElement(CreateMemberSheet, { ...props, ...overrides }))
  const detailsAction = html => html.match(/<button\b[^>]*>Continue to ID check<\/button>/)?.[0]

  assert.match(detailsAction(render()), /\sdisabled=""/, 'An empty create form must have a natively disabled Continue button')
  assert.doesNotMatch(render().match(/<button\b[^>]*>Cancel<\/button>/)?.[0], /\sdisabled/, 'Cancel must remain usable while details are incomplete')

  const details = { firstName: 'Mia', lastName: 'Cruz', email: 'mia@example.test', plan: 'Monthly' }
  assert.equal(isMemberDetailsReady(details, plans), true)
  for (const invalid of [
    { firstName: '' },
    { firstName: '   ' },
    { lastName: '\t ' },
    { firstName: 'A'.repeat(50), lastName: 'B'.repeat(50) },
    { email: '' },
    { email: 'mia' },
    { email: 'mia@example' },
    { email: 'mia cruz@example.test' },
    { email: 'mia<@example.test' },
    { email: 'mia@example..test' },
    { email: 'mia@-example.test' },
    { email: 'mia@example_test.test' },
    { plan: '' },
    { plan: 'Removed plan' }
  ]) {
    assert.equal(isMemberDetailsReady({ ...details, ...invalid }, plans), false, `Incomplete or invalid details must block Continue: ${JSON.stringify(invalid)}`)
  }
  assert.equal(isMemberDetailsReady({ ...details, firstName: 'A'.repeat(49), lastName: 'B'.repeat(50) }, plans), true, 'The normalized full name may total exactly 100 characters')
  assert.equal(isMemberDetailsReady({ ...details, firstName: '  Ana   María ', lastName: ' Dela  Cruz ', email: 'ANA@EXAMPLE.TEST' }, plans), true, 'Benign name spacing and uppercase email must remain accepted')
  assert.equal(isMemberDetailsReady(details, []), false, 'An unavailable plan must block new member enrollment')
  assert.equal(isMemberDetailsReady({ ...details, plan: '' }, [{ plan_name: '' }]), false, 'A blank plan option must not satisfy the required selection')
  assert.equal(isMemberDetailsReady({ ...details, plan: '' }, [], true), true, 'Face re-enrollment must not require a new plan or payment')

  const member = { firstName: 'Mia', lastName: 'Cruz', email: 'mia@example.test' }
  assert.doesNotMatch(detailsAction(render({ member, plans: [] })), /\sdisabled/, 'Existing valid member details must enable Continue')
  assert.match(detailsAction(render({ member, pending: true })), /\sdisabled=""/, 'Pending work must disable Continue even when details are valid')
  assert.match(detailsAction(render({ member: { ...member, lastName: ' ' } })), /\sdisabled=""/, 'Missing re-enrollment details must still block Continue')
  console.log('PASS: Member enrollment details gate native Continue without blocking Cancel or valid face re-enrollment.')
} finally {
  await vite.close()
}
