import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import {
  canonicalHost, canonicalPrefix, compilePolicy, normalizeResult, supportsScope
} from '../src/services/websitePolicy.ts'

const base = {
  searchDomains: [{ searchPrefix: 'Jobs.Lever.co/jobs' }],
  allowedUrlScopes: [{ hostname: 'jobs.lever.co', pathPrefix: '/jobs', allowSubdomains: false }],
  jobUrlPatterns: ['/jobs/[0-9]+'],
  excludeUrlPatterns: ['/private'],
  preservedQueryParams: ['jk','jl'],
  removableQueryParams: ['utm_source']
}

test('TEST-020 strict offline DNS and search grammar, canonical duplicates and host authority', () => {
  expect(canonicalPrefix('Jobs.Lever.co/Jobs')).toBe('jobs.lever.co/Jobs')
  for (const host of ['a', 'local.test', 'host.internal', '127.0.0.1', '127.1', '0177.0.0.1',
    '0x7f000001', '::1','com','co.in','bad..com','bad-.com','bücher.com','xn--bcher-kva.com',
    'evil.com.','localhost','example.com:8443','internal.local','1.2.3.4','[::1]']) {
    expect(()=>canonicalHost(host)).toThrow()
  }
  for (const value of ['https://jobs.lever.co','a@lever.co','lever.co/jobs?q=','lever.co#part',
    'lever.co/+test','site:lever.co','lever.co/../jobs','lever.co//jobs','lever.co OR test']) {
    expect(()=>canonicalPrefix(value)).toThrow()
  }
  expect(()=>compilePolicy({...base,searchDomains:[...base.searchDomains,{searchPrefix:'jobs.lever.co/jobs'}]})).toThrow()
  expect(()=>compilePolicy({...base,allowedUrlScopes:[{...base.allowedUrlScopes[0],hostname:'other.lever.co'}]})).toThrow()
  expect(()=>compilePolicy({...base,removableQueryParams:['jk']})).toThrow()
  expect(()=>compilePolicy({...base,allowedUrlScopes:[...base.allowedUrlScopes,...base.allowedUrlScopes]})).toThrow()
})

test('TEST-020 all 15 raw seed rules compile and match representative paths without external calls', () => {
  const paths = ['linkedin.com/jobs/view/41','indeed.com/viewjob','glassdoor.co.in/job-listing/41',
    'boards.greenhouse.io/a/jobs/41','jobs.lever.co/a/'+'a'.repeat(36),'jobs.ashbyhq.com/a/'+'a'.repeat(36),
    'myworkdayjobs.com/job/41','bamboohr.com/careers/41','teamtailor.com/jobs/41',
    'jobs.smartrecruiters.com/a/41','icims.com/jobs/41','naukri.com/job-listings-41',
    'internshala.com/internship/detail/41','wellfound.com/jobs/41','foundit.in/job/41']
  const sql=readFileSync(new URL('../migrations/003_registry_seed.sql',import.meta.url),'utf8')
  const rules=[...sql.matchAll(/, (?:true|false), \d+, '([^']+)'/g)]
  expect(rules).toHaveLength(15)
  paths.forEach((path,i)=>{
    const hostname=path.split('/')[0]
    const policy=compilePolicy({...base,searchDomains:[{searchPrefix:hostname}],
      allowedUrlScopes:[{hostname,pathPrefix:'/',allowSubdomains:false}],jobUrlPatterns:[rules[i][1]]})
    if (hostname==='wellfound.com') expect(policy.check('https://wellfound.com/job/41')).toBe('PATTERN')
    expect(policy.check('https://'+path),hostname).toBe('ACCEPTED')
  })
})

test('TEST-020 bounded linear policy, canonical URL scope, exclusions and identity', () => {
  const network=vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('unexpected fetch'))
  try {
    const policy=compilePolicy(base)
    expect(policy.check('https://jobs.lever.co/jobs/42')).toBe('ACCEPTED')
    expect(policy.check('https://jobs.lever.co/jobs/42/private')).toBe('EXCLUDED')
    expect(policy.check('https://jobs.lever.co/jobs/?q=/jobs/42')).toBe('PATTERN')
    for (const raw of ['https://x.jobs.lever.co/jobs/42','https://jobs.lever.co.evil.com/jobs/42',
      'https://eviljobs.lever.co/jobs/42','https://jobs.lever.co/jobs-fake/jobs/42',
      'http://user@jobs.lever.co/jobs/42','file:///jobs/42','https://jobs.lever.co:81/jobs/42',
      'https://jobs.lever.co./jobs/42','https://jobs.lever.co/../jobs/42','https://jobs.lever.co//jobs/42',
      'https://jobs.lever.co/%2e%2e/jobs/42','https://jobs.lever.co/jobs/42%252fprivate',
      'https://jobs.lever.co/jobs/42%5cprivate','https://jobs.lever.co/jobs/42%2Fprivate',
      'https://jobs.lever.co/jobs/42\\private','https://jobs.lever.co/jobs/42'+'x'.repeat(2048)]) {
      expect(policy.check(raw)).not.toBe('ACCEPTED')
    }
    const india={hostname:'glassdoor.co.in',pathPrefix:'/jobs',allowSubdomains:true}
    const explicit=compilePolicy({...base,allowedUrlScopes:[india]},['glassdoor.co.in'])
    expect(explicit.check('https://a.glassdoor.co.in/jobs/42')).toBe('ACCEPTED')
    expect(explicit.check('https://glassdoor.com/jobs/42')).toBe('SCOPE')
    expect(normalizeResult('HTTPS://JOBS.LEVER.CO:443/jobs/42?jk=X&ref=1&ref=2&utm_source=ad&jl=3#f',
      ['utm_source'])).toBe('https://jobs.lever.co/jobs/42?jk=X&ref=1&ref=2&jl=3')
    expect(normalizeResult('https://jobs.lever.co/jobs/42?jk=41',[])).not.toBe(
      normalizeResult('https://jobs.lever.co/jobs/42?jk=42',[]))
    for (const rule of ['(a+)+','(x|xx)*','(?=a)','(a)\\1','a{99999}','x'.repeat(257),'[','.*']) {
      expect(()=>compilePolicy({...base,jobUrlPatterns:[rule]})).toThrow()
    }
    expect(()=>compilePolicy({...base,jobUrlPatterns:Array(9).fill('/jobs/')})).toThrow()
    expect(network).not.toHaveBeenCalled()
  } finally { network.mockRestore() }
})

test('TEST-020 SP-003 compiled support cannot be widened or inferred',()=>{
  expect(supportsScope(false,true,true)).toBe(false)
  expect(supportsScope(true,undefined,true)).toBe(false)
  expect(supportsScope(true,true,false)).toBe(false)
  expect(supportsScope(true,true,true)).toBe(true)
})

test('TEST-020 preserve raw unapproved query entries and bound complex rules',()=>{
  const root='https://jobs.lever.co/jobs/41'
  const query='jk=1&jk=2&jk=&JK=3&%6Ak=5&src=a+b&src=a%20b&%75tm_source=x&UTM_SOURCE=y'
  expect(normalizeResult(root+'?utm_source=a&'+query+'&utm_source=b',['utm_source'])).toBe(root+'?'+query)
  const maximum='/jobs/41|'+ 'a'.repeat(247)
  expect(maximum.length).toBe(256)
  const policy=compilePolicy({...base,jobUrlPatterns:[maximum]})
  expect(policy.check(root)).toBe('ACCEPTED')
  for(const expression of ['(a{64}){64}','(a{64}|b{64})+','a{64}b{64}c{64}','(?=a)','('.repeat(120)+')'.repeat(120)]) {
    expect(()=>compilePolicy({...base,jobUrlPatterns:[expression]})).toThrow()
  }
  const complex=Array.from({length:8},(_,i)=>'/jobs/'+i+'|'+'x'.repeat(230))
  const full=compilePolicy({...base,jobUrlPatterns:complex,excludeUrlPatterns:complex})
  expect(full.check(root)).toBe('EXCLUDED')
})
