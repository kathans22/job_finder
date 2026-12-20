import { createHash, createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Router, type Request } from 'express'
import { rateLimit } from 'express-rate-limit'
import { accessSession, loginChallenge, loginInput, signedOut } from '@job/shared'

const derive = promisify(scrypt)
const lifetime = 8 * 60 * 60 * 1000
const challengeLife = 5 * 60 * 1000
const fresh = () => randomBytes(32).toString('base64url')
const digest = (value: string) => createHash('sha256').update(value).digest()
const equal = (a: string, b: string) => timingSafeEqual(digest(a), digest(b))

function cookie(req: Request, name: string) {
  const prefix = name + '='
  const matches = (req.headers.cookie ?? '')
    .split(';')
    .map((v) => v.trim())
    .filter((v) => v.startsWith(prefix))
  return matches.length === 1 ? matches[0].slice(prefix.length) : ''
}

export function ownerVerifier(value: string | undefined) {
  if (
    !value ||
    value.trim().length < 16 ||
    value.length > 256 ||
    Buffer.from(value).toString() !== value
  ) {
    throw Error('Invalid configuration: JOB_FINDER_PASSCODE')
  }
  const salt = randomBytes(16)
  const expected = scryptSync(value, salt, 32)
  return async (attempt: string) => {
    if (Buffer.from(attempt).toString() !== attempt) return false
    const actual = (await derive(attempt, salt, 32)) as Buffer
    try {
      return timingSafeEqual(actual, expected)
    } finally {
      actual.fill(0)
    }
  }
}

type Session = { id: Buffer; csrfToken: string; expiresAt: number }
export function accessRouter(origin: string, verify: ReturnType<typeof ownerVerifier>) {
  const router = Router()
  const key = randomBytes(32)
  const mac = (value: string) => createHmac('sha256', key).update(value).digest('base64url')
  const options = (req: Request) => ({
    path: '/',
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: req.secure || origin.startsWith('https:')
  })
  let session: Session | undefined
  const challenges = new Map<string, number>()
  let verifying = false
  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next({ status: 429 })
  })

  router.get('/api/auth/challenge', (req, res) => {
    const value = Date.now() + '.' + fresh()
    for (const [nonce, expiry] of challenges) {
      if (expiry <= Date.now() || challenges.size >= 64) challenges.delete(nonce)
    }
    challenges.set(value, Date.now() + challengeLife)
    res.cookie('jf_challenge', value, { ...options(req), maxAge: challengeLife })
    res.json(
      loginChallenge.parse({ success: true, message: 'Sign in', data: { csrfToken: mac(value) } })
    )
  })

  router.post(
    '/api/auth/login',
    (req, _res, next) => {
      const value = cookie(req, 'jf_challenge')
      const age = Date.now() - Number(value.split('.')[0])
      if (
        req.headers.origin !== origin ||
        !req.is('application/json') ||
        !value ||
        !Number.isFinite(age) ||
        age < 0 ||
        age >= challengeLife ||
        !challenges.has(value) ||
        !equal(req.get('X-CSRF-Token') ?? '', mac(value))
      )
        return next({ status: 403 })
      challenges.delete(value)
      next()
    },
    loginLimit,
    async (req, res, next) => {
      const parsed = loginInput.safeParse(req.body)
      req.body = undefined
      if (!parsed.success) return next({ status: 400 })
      res.clearCookie('jf_challenge', options(req))
      if (verifying) return next({ status: 409 })
      verifying = true
      try {
        if (!(await verify(parsed.data.passcode))) return next({ status: 401 })
      } finally {
        verifying = false
      }
      const id = fresh()
      const data = { csrfToken: fresh(), expiresAt: Date.now() + lifetime }
      session = { id: digest(id), ...data }
      res.cookie('jf_session', id, { ...options(req), maxAge: lifetime })
      res.json(accessSession.parse({ success: true, message: 'Signed in', data }))
    }
  )

  // All application routes, including future downloads, go after this boundary.
  router.use((req, res, next) => {
    if (session && Date.now() >= session.expiresAt) session = undefined
    const presented = cookie(req, 'jf_session')
    if (!session || !presented || !timingSafeEqual(session.id, digest(presented)))
      return next({ status: 401 })
    if (
      !['GET', 'HEAD'].includes(req.method) &&
      (req.headers.origin !== origin || !equal(req.get('X-CSRF-Token') ?? '', session.csrfToken))
    ) {
      return next({ status: 403 })
    }
    res.locals.owner = 'owner'
    next()
  })
  router.get('/api/auth/session', (_req, res, next) => {
    if (!session) return next({ status: 401 })
    const { csrfToken, expiresAt } = session
    res.json(
      accessSession.parse({ success: true, message: 'Signed in', data: { csrfToken, expiresAt } })
    )
  })
  router.post('/api/auth/logout', (req, res) => {
    session = undefined
    res.clearCookie('jf_session', options(req))
    res.json(signedOut.parse({ success: true, message: 'Signed out', data: { signedOut: true } }))
  })
  return router
}
