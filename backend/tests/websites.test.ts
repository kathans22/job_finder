import { expect,test,vi } from 'vitest'
import { lookup } from 'node:dns'
import dns from 'node:dns'
import { websiteDraft, websiteEdit, websiteFilters } from '@job/shared'
import { compilePolicy } from '../src/services/websitePolicy.ts'
import { fixtureChecks, validateExamples } from '../src/services/websiteEvidence.ts'

const draft = websiteDraft.parse({
  key:'custom',name:'Custom',sortOrder:0,maxQueries:null,maxPages:null,
  searchDomains:[{searchPrefix:'jobs.lever.co/jobs',enabled:true,sortOrder:0}],
  allowedUrlScopes:[{hostname:'jobs.lever.co',pathPrefix:'/jobs',allowSubdomains:false}],
  jobUrlPatterns:['/jobs/[0-9]+'],excludeUrlPatterns:[],preservedQueryParams:['id'],removableQueryParams:[]
})

test('TEST-020 positive and negative review, offline only, no capability inferred',()=>{
  const network=vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('unexpected fetch'))
  const resolver=vi.spyOn(dns,'lookup').mockImplementation((()=>{throw Error('unexpected DNS')}) as typeof lookup)
  try{
    expect(fixtureChecks(draft).passed).toBe(true)
    expect(fixtureChecks({...draft,jobUrlPatterns:['/other/']}).passed).toBe(false)
    expect(fixtureChecks({...draft,jobUrlPatterns:['https:']}).passed).toBe(false)
    expect(validateExamples({draft,examples:[]}).compatibility).toBe('MANDATORY_SCOPE_UNSUPPORTED')
    expect(()=>validateExamples({draft:{...draft,removableQueryParams:['jk']},examples:[]})).toThrow()
    expect(network).not.toHaveBeenCalled()
    expect(resolver).not.toHaveBeenCalled()
  }finally{vi.restoreAllMocks()}
})
test('TEST-020 reject unbounded input, extra fields and identity substitution',()=>{
  for(const changes of [{key:'other'},{verificationEvidence:'forged'},{maxPages:11},{searchDomains:[]}]){
    expect(websiteEdit.safeParse({expectedRevision:'1',expectedVersion:1,changes}).success).toBe(false)
  }
  expect(websiteFilters.safeParse({limit:'51'}).success).toBe(false)
  expect(websiteDraft.safeParse({...draft,name:' '.repeat(121)}).success).toBe(false)
})

test('TEST-020 match number 80 is allowed, 81 fails closed',()=>{
  const compiled=compilePolicy(draft)
  for(let n=1;n<=80;n++) expect(compiled.check('https://jobs.lever.co/jobs/41')).toBe('ACCEPTED')
  expect(compiled.exhausted()).toBe(false)
  expect(compiled.check('https://jobs.lever.co/jobs/41')).toBe('INVALID')
  expect(compiled.exhausted()).toBe(true)
})

test('TEST-020 fixture budget and prefix paths fail closed',()=>{
  const wrong={...draft,allowedUrlScopes:[{...draft.allowedUrlScopes[0],pathPrefix:'/'}],
    jobUrlPatterns:['/sample/'],searchDomains:[{...draft.searchDomains[0],searchPrefix:'jobs.lever.co/unrelated'}]}
  expect(fixtureChecks(wrong).supported).toEqual([false])
  const paths=Array.from({length:16},(_,i)=>({...draft.allowedUrlScopes[0],pathPrefix:'/jobs/'+i}))
  expect(fixtureChecks({...draft,allowedUrlScopes:paths,excludeUrlPatterns:Array(8).fill('zzz')}).passed).toBe(false)
})
