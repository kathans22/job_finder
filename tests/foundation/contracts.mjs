import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const read = file => JSON.parse(readFileSync(file,'utf8'))
assert.equal(readFileSync('.node-version','utf8').trim(),process.versions.node)
const lock = read('package-lock.json')
assert.equal(lock.packages['node_modules/@job/shared']?.resolved,'shared')
for (const dir of ['frontend','backend']) {
  const pkg = read(dir+'/package.json')
  assert.ok(pkg.dependencies['@job/shared'])
  const require = createRequire(new URL('../../'+dir+'/package.json',import.meta.url))
  const {health,readiness,failure} = await import(pathToFileURL(require.resolve('@job/shared')))
  assert.ok(health.safeParse({success:true,message:'Running',data:{status:'ok'}}).success)
  assert.ok(readiness.safeParse({success:true,message:'Ready',data:{status:'ready'}}).success)
  assert.ok(!failure.safeParse({success:true}).success)
}
console.log('Shared contract resolution passed')
