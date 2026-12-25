export type Reason =
  'INVALID' | 'CONFLICT' | 'DENIED' | 'STALE' | 'CAPACITY' | 'UNAVAILABLE' | 'UNKNOWN_COMMIT'

export class RepositoryError extends Error {
  readonly reason: Reason
  constructor(reason: Reason) {
    super(reason)
    this.reason = reason
  }
}

export function sqlState(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code) ? code : undefined
}

export function failure(error: unknown, committing: boolean) {
  if (error instanceof RepositoryError) return error
  const code = sqlState(error)
  if (code === '23505') {
    const name = (error as { constraint?: string }).constraint
    return new RepositoryError(name === 'one_permit' ? 'CAPACITY' : 'CONFLICT')
  }
  if (code === '42501') return new RepositoryError('DENIED')
  if (code === 'JF001') return new RepositoryError('STALE')
  if (code === 'JF002') return new RepositoryError('CAPACITY')
  if (code?.startsWith('22') || code?.startsWith('23')) return new RepositoryError('INVALID')
  if (committing && code !== '40001' && code !== '40P01') return new RepositoryError('UNKNOWN_COMMIT')
  return new RepositoryError('UNAVAILABLE')
}
