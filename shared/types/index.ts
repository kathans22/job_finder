import { z } from 'zod'
export type * from './websites.js'

export const revision = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/)
  .refine((s) => s.length < 19 || (s.length === 19 && s <= '9223372036854775807'))
const id = z.uuid()
const date = z.iso.datetime({ offset: true })
const order = z.int32()
const version = z.int32().positive()
const key = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/)
const decision = z.enum(['VERIFIED', 'REJECTED'])
const verification = z.enum(['PENDING', 'VERIFIED', 'REJECTED'])
const ref = z.string().regex(/^fixture-v1-[a-f0-9]{64}$/)
const evidence = {
  verificationStatus: verification,
  verifiedAt: date.nullable(),
  verificationEvidence: ref.nullable()
}
const domain = z.strictObject({
  id: id.optional(),
  searchPrefix: z.string().min(1).max(512),
  enabled: z.boolean(),
  sortOrder: order
})
const scope = z.strictObject({
  id: id.optional(),
  hostname: z.string().min(1).max(253),
  pathPrefix: z.string().min(1).max(512),
  allowSubdomains: z.boolean()
})
const patterns = z.array(z.string().min(1).max(256)).max(8)
const params = z.array(z.string().regex(/^[A-Za-z0-9_.~-]{1,80}$/)).max(32)
const limit = z.int().min(1).max(10).nullable()

export const websiteFields = z.strictObject({
  name: z.string().trim().min(1).max(120),
  sortOrder: order,
  searchDomains: z.array(domain).min(1).max(16),
  allowedUrlScopes: z.array(scope).min(1).max(16),
  jobUrlPatterns: patterns.min(1),
  excludeUrlPatterns: patterns,
  preservedQueryParams: params,
  removableQueryParams: params,
  maxQueries: limit,
  maxPages: limit
})
export const websiteDraft = websiteFields.extend({ key })
export const websiteCreate = websiteDraft.extend({ expectedRevision: revision })
const expected = z.strictObject({
  expectedRevision: revision,
  expectedVersion: version,
  confirmZero: z.boolean().optional()
})
export const websiteEdit = expected.extend({ changes: websiteFields.partial() })
export const websiteToggle = expected.extend({ enabled: z.boolean() })
export const websiteArchive = expected.extend({ confirmed: z.literal(true) })
export const websiteRestore = expected.omit({ confirmZero: true })
export const websiteReview = expected.extend({
  decision,
  reference: ref,
  prefixes: z
    .array(z.strictObject({ id, decision, reference: ref }))
    .min(1)
    .max(16)
})
export const websiteValidation = z.strictObject({
  draft: websiteDraft,
  examples: z.array(z.string().min(1).max(2048)).max(5).default([])
})
const flag = z.enum(['true', 'false'])
export const websiteFilters = z.strictObject({
  q: z.string().trim().max(120).optional(),
  enabled: flag.optional(),
  eligible: flag.optional(),
  verification: verification.optional(),
  includeArchived: flag.default('false'),
  limit: z
    .string()
    .regex(/^(?:[1-9]|[1-4]\d|50)$/)
    .default('25'),
  cursor: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,512}$/)
    .optional()
})
export const websiteSource = websiteDraft.extend({
  id,
  version,
  enabled: z.boolean(),
  archivedAt: date.nullable(),
  createdAt: date,
  updatedAt: date,
  ...evidence,
  searchDomains: z
    .array(domain.extend({ id, ...evidence }))
    .min(1)
    .max(16),
  allowedUrlScopes: z.array(scope.extend({ id })).min(1).max(16),
  eligible: z.boolean()
})
export const registrySetup = z.union([
  z.strictObject({ state: z.literal('unknown'), eligibleCount: z.null() }),
  z.strictObject({ state: z.literal('empty'), eligibleCount: z.literal(0) }),
  z.strictObject({ state: z.literal('ready'), eligibleCount: z.int().positive() })
])
const verdict = z.strictObject({
  index: z.int().min(0).max(4),
  reason: z.enum(['ACCEPTED', 'INVALID', 'SCOPE', 'EXCLUDED', 'PATTERN'])
})
export const websiteResult = z.strictObject({
  revision,
  source: websiteSource,
  review: z
    .strictObject({
      reference: ref,
      prefixes: z.array(z.strictObject({ id, reference: ref })).max(16),
      examples: z.array(verdict).max(5)
    })
    .nullable()
})
export const websitePage = z.strictObject({
  revision,
  setup: registrySetup,
  items: z.array(websiteSource).max(50),
  nextCursor: z.string().max(512).nullable()
})
export const validationResult = z.strictObject({
  examples: z.array(verdict).max(5),
  compatibility: z.enum(['NO_PROVIDER', 'MANDATORY_SCOPE_UNSUPPORTED'])
})

export const health = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.object({ status: z.literal('ok') })
})
export const readiness = health.extend({
  data: z.object({ status: z.literal('ready') })
})
export const failure = z.object({
  success: z.literal(false),
  message: z.string(),
  errorCode: z.string(),
  requestId: z.string().uuid().optional()
})

// Public response contracts. Never serialize a session cookie or a passcode.
const csrfToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
export const loginChallenge = health.extend({
  data: z.object({ csrfToken }).strict()
})
export const accessSession = health.extend({
  data: z.object({ csrfToken, expiresAt: z.number().int().positive() }).strict()
})
export const signedOut = health.extend({
  data: z.object({ signedOut: z.literal(true) }).strict()
})
export const loginInput = z.object({ passcode: z.string().min(1).max(256) }).strict()

const service = z.enum(['ready', 'unavailable', 'unknown'])
const activity = z.enum(['ready', 'stale', 'offline', 'draining', 'unknown'])
const observedAt = z.iso.datetime().nullable()
export const statusData = z.strictObject({
  registry: registrySetup.optional(),
  api: z.literal('online'),
  database: service,
  redis: service,
  worker: activity,
  maintenance: activity,
  workerHeartbeatAt: observedAt,
  maintenanceHeartbeatAt: observedAt,
  lastReconciledAt: observedAt,
  oldestDueLagMs: z.number().int().nonnegative().max(86400000).nullable(),
  queuedCount: z.number().int().min(0).max(1001).nullable(),
  degraded: z.boolean(),
  reasons: z
    .array(z.enum(['DATABASE', 'REDIS', 'WORKER', 'MAINTENANCE', 'OVERDUE', 'REPAIR', 'ORPHAN']))
    .max(7)
})
export const systemStatus = z.strictObject({
  success: z.literal(true),
  message: z.string().max(80),
  data: statusData
})
export type StatusData = z.infer<typeof statusData>
