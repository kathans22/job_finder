import { monitorEventLoopDelay } from 'node:perf_hooks'
import { parseEnv } from './config/env.ts'
import { createApp } from './app.ts'
import { dependencies } from './services/readiness.ts'
import { ownerVerifier } from './access.ts'

function start() {
  const env = parseEnv(process.env)
  if (new URL(env.DATABASE_URL).username !== 'job_runtime') {
    throw new Error('Invalid configuration: DATABASE_URL requires job_runtime')
  }
  const verify = ownerVerifier(process.env.JOB_FINDER_PASSCODE)
  delete process.env.JOB_FINDER_PASSCODE
  const clients = dependencies(env.DATABASE_URL, env.REDIS_URL, true)
  const app = createApp(
    clients.ready,
    env.ALLOWED_ORIGIN,
    false,
    env.PORT,
    verify,
    clients.status,
    clients.pool
  )
  const lag = monitorEventLoopDelay({ resolution: 10 })
  lag.enable()
  const interval = setInterval(() => {
    console.info(
      JSON.stringify({
        lagP95Ms: lag.percentile(95) / 1e6,
        lagP99Ms: lag.percentile(99) / 1e6,
        samples: lag.count,
        rss: process.memoryUsage().rss,
        cpu: process.cpuUsage()
      })
    )
    lag.reset()
  }, 30000)
  interval.unref()
  const server = app.listen(env.PORT, '127.0.0.1')
  server.once('listening', () => console.info('API listening on loopback'))
  server.on('error', () => {
    console.error('API listener failed')
    process.exitCode = 1
  })
  function stop() {
    clearInterval(interval)
    lag.disable()
    server.close(() => void clients.close())
    setTimeout(() => server.closeAllConnections(), 5000).unref()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
try {
  start()
} catch (error) {
  console.error(
    error instanceof Error && error.message.startsWith('Invalid configuration:')
      ? error.message
      : 'API startup failed'
  )
  process.exitCode = 1
}
