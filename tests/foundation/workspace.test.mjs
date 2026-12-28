import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localEndpoint } from './local-docker.mjs'
test('reject nonlocal Docker before any fixture lifecycle action', () => {
  const pipe = 'npipe:////./pipe/dockerDesktopLinuxEngine'
  assert.equal(localEndpoint(undefined,()=>pipe),pipe)
  for (const remote of ['tcp://example.invalid:2375','ssh://example.invalid','npipe:////other/pipe/docker_engine']) {
    assert.throws(()=>localEndpoint(remote,()=>pipe))
    assert.throws(()=>localEndpoint(undefined,()=>remote))
  }
})
const read = path => JSON.parse(readFileSync(path,'utf8'))
test('TEST-007 Node and application workspaces are locked independently', () => {
  assert.match(process.versions.node, /^26\./)
  const lock = read('package-lock.json')
  for (const dir of ['frontend','backend']) {
    const pkg = read(dir+'/package.json')
    assert.equal(pkg.engines.node, '26.x')
    assert.equal(lock.packages['node_modules/'+pkg.name].resolved, dir)
    assert.deepEqual(lock.packages[dir].dependencies, pkg.dependencies)
    assert.ok(pkg.scripts.dev && pkg.scripts.build && pkg.scripts.typecheck)
  }
})
