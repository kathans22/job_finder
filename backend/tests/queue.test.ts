import { randomUUID } from 'node:crypto'
import { test, expect } from 'vitest'
import { delivery, fixtureConfig, identity } from '../src/queue/contracts.ts'
test('TEST-018 validates identity, envelope, version and lane before claim', () => {
  const logical = randomUUID(),
    id = identity(logical, 1),
    data = { id: randomUUID(), generation: 1 }
  expect(delivery('search', 'v1-SUBMIT', id, data)).toEqual({ ...data, logical, action: 'SUBMIT' })
  for (const envelope of [
    null,
    {},
    { ...data, owner: logical },
    { ...data, generation: 2 },
    { ...data, generation: 0 }
  ])
    expect(delivery('search', 'v1-SUBMIT', id, envelope)).toBeNull()
  expect(delivery('maintenance', 'v1-SUBMIT', id, data)).toBeNull()
  expect(delivery('search', 'v2-SUBMIT', id, data)).toBeNull()
  expect(delivery('search', 'v1-SUBMIT', id + ':x', data)).toBeNull()
})
test('TEST-018 rejects nonfixture services and missing isolation', () => {
  const sample = {
    NODE_ENV: 'test',
    JF_QUEUE_NAMESPACE: 'jfcheck' + 'a'.repeat(16),
    JF_QUEUE_BINDING: randomUUID(),
    JF_FIXTURE_KEY: 'b'.repeat(64),
    DATABASE_URL: 'postgresql://job_runtime:' + 'c'.repeat(48) + '@127.0.0.1:5433/job_finder_test',
    REDIS_URL: 'redis://127.0.0.1:6380'
  }
  expect(fixtureConfig(sample).namespace).toBe(sample.JF_QUEUE_NAMESPACE)
  for (const change of [
    { NODE_ENV: 'production' },
    { DATABASE_URL: sample.DATABASE_URL.slice(0, -5) },
    { REDIS_URL: 'redis://127.0.0.1:6379' },
    { JF_QUEUE_BINDING: '' }
  ])
    expect(() => fixtureConfig({ ...sample, ...change })).toThrow(
      'Isolated worker configuration required'
    )
})
