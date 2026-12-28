import { fixtureConfig } from './queue/contracts.ts'
import { startWorker } from './queue/lifecycle.ts'

async function main() {
  const config = fixtureConfig(process.env)
  delete process.env.JF_FIXTURE_KEY
  const running = startWorker(config)
  let stopped = false
  function shutdown() {
    if (stopped) return
    stopped = true
    const hardLimit = setTimeout(() => process.exit(1), 20000)
    void running
      .then((worker) => worker.close())
      .then(
        () => clearTimeout(hardLimit),
        () => {
          process.exitCode = 1
        }
      )
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  process.once('disconnect', shutdown)
  await running
  console.info('Fixture worker initialized')
}
main().catch(() => {
  console.error('Worker unavailable')
  process.exitCode = 1
})
