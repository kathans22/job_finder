// Live local browser smoke of the synthetic projections, separate from benchmark timing.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { pilot } from '../scripts/pilot.mjs'

await pilot(true, false, async ({ lanes }) => {
  const args = [fileURLToPath(new URL('pilot-browser.py', import.meta.url)),
    String(lanes.backend_builder.port), String(lanes.frontend_builder.port)]
  const { stdout } = await promisify(execFile)('python', args, { timeout: 45000 })
  if (stdout.trim() !== 'PASS') throw Error('Browser verification missing')
})
console.log('TEST-061 synthetic API to browser PASS')
