// Read canonical Markdown only. This narrow gate pins the pre-implementation state.
function rows(source, pattern) {
  return source.split(/\r?\n/).filter(line => line.startsWith('| '))
    .map(line => line.slice(1, -1).split('|').map(cell => cell.trim()))
    .filter(row => pattern.test(row[0]))
}

function requireGate(condition, reason) {
  if (!condition) throw Error(reason)
}

export function assess(plan, progress, decisions, handoff) {
  const tasks = source => rows(source, /^PH-\d{2}$/).filter(row => /^TASK-/.test(row[3]))
  const planned = tasks(plan)
  const records = tasks(progress)
  const evidence = rows(progress, /^TEST-\d+$/)
  requireGate(planned.length === 46 && records.length === 46, 'Invalid task count')
  requireGate(new Set(records.map(r => r[3])).size === 46, 'Duplicate task')
  requireGate(new Set(evidence.map(r => r[0])).size === evidence.length, 'Duplicate evidence')
  for (const [i, expected] of planned.entries()) {
    const actual = records.find(r => r[3] === expected[3])
    requireGate(actual?.length === 11 && expected.slice(0, 6).every((s, j) => actual[j] === s) &&
      actual[7] === 'Yes' && actual[9] === expected[7], 'Task or test mismatch')
    if (actual[8] === 'VERIFIED') {
      const entry = evidence.find(r => r[0] === actual[9])
      requireGate(entry?.length === 3 && entry[1] && /^PASS\b/.test(entry[2]), 'Mandatory evidence missing or failing')
    }
    requireGate(actual[8] === (i < 6 ? 'VERIFIED' : 'NOT_STARTED'), 'Unauthorized application advancement')
  }
  const phases = rows(progress, /^PH-\d{2}$/).filter(r => r.length === 8)
  const modules = rows(progress, /^MOD-\d+\.\d+$/)
  requireGate(phases.length === 18 && modules.length === 25, 'Invalid rollup count')
  for (const [column, groups] of [[0, phases], [1, modules]]) {
    requireGate(new Set(groups.map(r => r[0])).size === groups.length, 'Duplicate group')
    for (const row of groups) {
      const count = records.filter(r => r[column] === row[0]).length
      const done = row[0] === 'PH-00'
      requireGate(count && row[column ? 1 : 2] === (done ? count : 0) + '/' + count &&
        row[column ? 2 : 3] === (done ? '100%' : '0%') &&
        row[column ? 3 : 5] === (done ? 'PASSED' : 'NOT_PASSED'), 'Incorrect counts or gate')
      if (!column) {
        const id = Number(row[0].slice(3))
        requireGate(row[4] === 'GATE-' + String(id + 1).padStart(3, '0') &&
          row[1] === (done ? 'VERIFIED' : 'NOT_STARTED') &&
          (done || row[6] === 'Not approved'), 'Unapproved phase')
      }
    }
  }
  requireGate(progress.includes('Overall 6/46 (13.04%)') &&
    rows(progress, /^FUT-\d+$/).filter(r => r[2] === 'DEFERRED').length === 7, 'Baseline mismatch')
  for (const id of ['DEC-018', 'DEC-019']) {
    const found = rows(decisions, /^DEC-/).filter(r => r[0] === id)
    requireGate(found.length === 1 && found[0][2] === 'ACCEPTED', 'Missing workflow approval')
  }
  for (const [doc, n] of [[progress, 10], [decisions, 5], [handoff, 11]]) {
    const headings = Array.from(doc.matchAll(/^## (\d+)\. /gm), m => +m[1])
    requireGate(headings.length === n && headings.every((x, i) => x === i + 1), 'Missing tracking section')
  }
  const status = rows(progress, /^TASK-/)
  requireGate(status.length === 1 && status[0].length === 4 &&
    status[0][0] === 'TASK-047' && status[0][2] === 'GATE-019', 'Invalid workflow status')
  const verified = status[0][1] === 'VERIFIED'
  requireGate(['IMPLEMENTED', 'VERIFIED', 'BLOCKED', 'NEEDS_REVISION'].includes(status[0][1]) &&
    status[0][3] === (verified ? 'PASSED' : 'NOT_PASSED'), 'Workflow gate inconsistent')
  for (let i = 47; i <= 51; i++) {
    const result = evidence.find(row => row[0] === 'TEST-' + String(i).padStart(3, '0'))
    requireGate(result?.length === 3 && result[1] === 'PASS' && result[2].length > 0,
      'Workflow evidence missing or failing')
  }
  const session = progress.match(/SESSION-\d+/)?.[0]
  const next = records.find(r => r[8] === 'NOT_STARTED')[3]
  const task = 'TASK-047'
  const line = 'Resume ' + session + ' ' + task + ' next=' + next + ' approval=REQUIRED stage2=CLOSED'
  requireGate(session === 'SESSION-005' && handoff.match(/SESSION-\d+/)?.[0] === session &&
    handoff.split(/\r?\n/).filter(s => s.startsWith('Resume ')).join('\n') === line &&
    progress.includes('REV-001') && progress.includes(task), 'Stale handoff or missing approval boundary')
  return { session, task, next, approval: 'REQUIRED', stage2: 'CLOSED' }
}
