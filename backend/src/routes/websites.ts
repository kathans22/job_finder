import { Router, type RequestHandler } from 'express'
import type { Pool } from 'pg'
import { websiteValidation, websiteFilters, websiteSource } from '@job/shared'
import { transaction } from '../db/transaction.ts'
import { RepositoryError } from '../db/errors.ts'
import { validateExamples } from '../services/websiteEvidence.ts'
import {
  BadCursor,
  ConfirmZero,
  MissingWebsite,
  listWebsites,
  mutateWebsite,
  websiteDetail,
  type commands
} from '../services/websites.ts'

function report(error: unknown) {
  if (error instanceof MissingWebsite) return { status: 404 }
  if (error instanceof ConfirmZero) return { status: 409, websiteCode: 'CONFIRM_ZERO' }
  if (error instanceof BadCursor) return { status: 400, websiteCode: 'INVALID_CURSOR' }
  if (error instanceof RepositoryError) {
    if (error.reason === 'INVALID') return { status: 400 }
    if (error.reason === 'STALE') return { status: 409, websiteCode: 'STALE_REVISION' }
    if (error.reason === 'DENIED') return { status: 403 }
    if (error.reason === 'CONFLICT') return { status: 409, websiteCode: 'DUPLICATE' }
  }
  return { status: 503 }
}
export function websiteRouter(pool: Pool) {
  const router = Router()
  router.use((req, _res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) && !req.is('application/json'))
      return next({ status: 400 })
    if ((req.path !== '/' || !['GET', 'HEAD'].includes(req.method)) && Object.keys(req.query).length)
      return next({ status: 400 })
    next()
  })
  router.get('/', async (req, res, next) => {
    const query = websiteFilters.safeParse(req.query)
    if (!query.success) return next({ status: 400 })
    try {
      const data = await listWebsites(pool, query.data)
      res.json({ success: true, message: 'Websites', data })
    } catch (error) {
      next(report(error))
    }
  })
  router.get('/:id', async (req, res, next) => {
    const id = websiteSource.shape.id.safeParse(req.params.id)
    if (!id.success) return next({ status: 400 })
    try {
      const data = await websiteDetail(pool, id.data)
      res.json({ success: true, message: 'Website', data })
    } catch (error) {
      next(report(error))
    }
  })
  router.post('/validate', (req, res, next) => {
    const input = websiteValidation.safeParse(req.body)
    if (!input.success) return next({ status: 400 })
    try {
      res.json({ success: true, message: 'Offline checks', data: validateExamples(input.data) })
    } catch (error) {
      next(report(error))
    }
  })
  function write(action: keyof typeof commands): RequestHandler {
    return async (req, res, next) => {
      const start = performance.now()
      const id = action === 'create' ? null : websiteSource.shape.id.safeParse(req.params.id).data
      if (id === undefined) return next({ status: 400 })
      try {
        const data = await transaction(pool, (c) => mutateWebsite(c, action, id, req.body))
        req.log.info(
          {
            requestId: req.id,
            sourceId: data.source.id,
            action,
            version: data.source.version,
            revision: data.revision,
            durationMs: Math.round(performance.now() - start),
            result: 'committed'
          },
          'Website'
        )
        res
          .status(action === 'create' ? 201 : 200)
          .json({ success: true, message: 'Website saved', data })
      } catch (error) {
        next(report(error))
      }
    }
  }
  router.post('/', write('create'))
  router.patch('/:id', write('edit'))
  router.patch('/:id/enabled', write('enabled'))
  router.post('/:id/verify', write('verify'))
  router.delete('/:id', write('archive'))
  router.post('/:id/restore', write('restore'))
  return router
}
