import { websiteRouter } from './routes/websites.ts'
import type { Pool } from 'pg'
import { randomUUID } from 'node:crypto'
import { failure, health, readiness, systemStatus, type StatusData } from '@job/shared'
import express, { type ErrorRequestHandler } from 'express'
import helmet from 'helmet'
import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import { pinoHttp } from 'pino-http'
import { accessRouter, type ownerVerifier } from './access.ts'

export function createApp(
  ready: () => Promise<boolean>,
  origin: string,
  quiet = false,
  port?: number,
  verify?: ReturnType<typeof ownerVerifier>,
  status?: () => Promise<StatusData | null>,
  registryPool?: Pool
) {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  app.use(
    pinoHttp({
      quietReqLogger: true,
      autoLogging: false,
      level: quiet ? 'silent' : 'info',
      genReqId: () => randomUUID(),
      serializers: { req: () => undefined, res: () => undefined, err: () => undefined }
    })
  )
  app.use((req, res, next) => {
    const start = performance.now()
    res.set('X-Request-ID', String(req.id)).set('Cache-Control', 'no-store')
    res.on('finish', () =>
      req.log.info(
        {
          method: req.method,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - start)
        },
        'HTTP'
      )
    )
    if (
      req.headers.host !== '127.0.0.1:' + (port ?? req.socket.localPort) ||
      (req.headers.origin && req.headers.origin !== origin)
    )
      return next({ status: 403 })
    // Direct loopback only. No trusted forwarding proxy.
    delete req.headers['x-forwarded-for']
    delete req.headers.forwarded
    delete req.headers['x-forwarded-proto']
    next()
  })
  app.use(
    rateLimit({
      windowMs: 60000,
      limit: 120,
      legacyHeaders: false,
      standardHeaders: 'draft-8',
      handler: (_req, _res, next) => next({ status: 429 })
    })
  )
  app.use(
    cors({
      origin,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token']
    })
  )
  app.use(express.json({ limit: '16kb' }))
  app.get('/api/health', (_req, res) => {
    res.json(health.parse({ success: true, message: 'Running', data: { status: 'ok' } }))
  })
  app.get('/api/health/ready', async (_req, res, next) => {
    if (!(await ready().catch(() => false))) return next({ status: 503 })
    res.json(readiness.parse({ success: true, message: 'Ready', data: { status: 'ready' } }))
  })
  if (verify) app.use(accessRouter(origin, verify))
  else app.use((_req, _res, next) => next({ status: 401 }))
  if (registryPool) app.use('/api/websites', websiteRouter(registryPool))
  app.get('/api/system/status', async (_req, res, next) => {
    try {
      const data = await status?.()
      if (!data) return next({ status: 503 })
      res.json(systemStatus.parse({ success: true, message: 'System status', data }))
    } catch {
      next({ status: 503 })
    }
  })
  app.use((_req, _res, next) => next({ status: 404 }))
  const codes = new Map<number, string>([
    [400, 'VALIDATION_ERROR'],
    [401, 'UNAUTHORIZED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [429, 'RATE_LIMITED'],
    [503, 'NOT_READY']
  ])
  const handle: ErrorRequestHandler = (err, req, res, _next) => {
    const status = codes.has(err?.status) ? err.status : 500
    res.status(status).json(
      failure.parse({
        success: false,
        message: status === 503 ? 'Service unavailable' : 'Request failed',
        errorCode: ['DUPLICATE', 'STALE_REVISION', 'CONFIRM_ZERO', 'INVALID_CURSOR'].includes(
          err?.websiteCode
        )
          ? err.websiteCode
          : (codes.get(status) ?? 'INTERNAL_ERROR'),
        requestId: req.id
      })
    )
  }
  app.use(handle)
  return app
}
