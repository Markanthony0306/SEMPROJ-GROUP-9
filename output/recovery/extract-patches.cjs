const fs = require('node:fs')
const path = require('node:path')
const { parse } = require('@babel/parser')

const sessionRoot = 'C:/Users/geeze/.codex/sessions/2026/11'
const rootId = '01a2188d-6ec9-7b81-88b8-160e7996c242'
const patches = []
const otherEdits = []
let bindings = new Map()

function literal(node) {
  if (node?.type === 'StringLiteral') return node.value
  if (node?.type === 'Identifier') return bindings.get(node.name)
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked
  if (node?.type === 'TaggedTemplateExpression' && node.tag.object?.name === 'String' && node.tag.property?.name === 'raw') {
    return node.quasi.quasis[0].value.raw
  }
}

function visit(node, record) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') bindings.set(node.id.name, literal(node.init))
  if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' &&
      node.callee.object.name === 'tools') {
    const name = node.callee.property.name
    const argument = node.arguments[0]
    if (name === 'apply_patch') {
      const patch = literal(argument)
      if (patch) patches.push({ ...record, patch })
      else otherEdits.push({ ...record, command: 'Dynamic patch at ' + node.start })
    }
    if (name === 'exec_command') {
      const command = argument?.properties?.find((item) => item.key?.name === 'cmd')?.value
      const text = command?.value ?? command?.quasis?.[0]?.value?.cooked ?? ''
      if (/writeFile|write_text|WriteAll|Set-Content|Add-Content|replace\(|apply_patch|git (restore|checkout)/i.test(text)) {
        otherEdits.push({ ...record, command: text })
      }
    }
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => visit(child, record))
    else if (value && typeof value === 'object') visit(value, record)
  }
}

for (const day of ['26', '27']) {
  for (const name of fs.readdirSync(path.join(sessionRoot, day))) {
    if (!name.endsWith('.jsonl')) continue
    const records = fs.readFileSync(path.join(sessionRoot, day, name), 'utf8').trim().split('\n').map(JSON.parse)
    const metadata = records[0].payload
    if (metadata.id !== rootId && metadata.source?.subagent?.thread_spawn?.parent_thread_id !== rootId) continue
    for (const row of records) {
      const payload = row.payload
      if (row.timestamp >= '2026-11-29' || payload.type !== 'custom_tool_call' || payload.name !== 'exec') continue
      bindings = new Map()
      visit(parse(payload.input, { sourceType: 'module', allowAwaitOutsideFunction: true }), {
        timestamp: row.timestamp, session: name, callId: payload.call_id
      })
    }
  }
}
patches.sort((a, b) => a.timestamp.localeCompare(b.timestamp))
const seen = new Set()
const unique = patches.filter((record) => {
  const key = record.callId + ':' + record.patch
  if (seen.has(key)) return false
  seen.add(key)
  return true
})
fs.writeFileSync('output/recovery/patches.json', JSON.stringify(unique, null, 2))
fs.writeFileSync('output/recovery/other-edits.json', JSON.stringify(otherEdits, null, 2))
console.log(`Recovered ${unique.length} unique historical patches. Other edit commands to inspect: ${otherEdits.length}.`)
