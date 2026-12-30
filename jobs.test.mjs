// Run with Node 24 using node --test jobs.test.mjs. No keys or network needed.
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {test} from 'node:test'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'

// Resolve the app's extensionless TS import without starting Next or loading a database.
const hooks=registerHooks({
  resolve(name,context,next){
    if(name==='./resume')return next('./resume.ts',context)
    if(name==='./model')return {shortCircuit:true,url:'data:text/javascript,export const generate=undefined'}
    return next(name,context)
  }
})
process.env.ALUMNX_MCP_URL='https://api.alumnx.com'
const {jobs}=await import('./lib/jobs.ts')
hooks.deregister()

const keyword=`Here are jobs matching "AI Engineer":

1. **AI Engineer Co-op (Spring 2027)**
   Mode: office | Location: San Francisco, United States | India | Experience: Fresher
   Apply: https://alumnx.com/jobs/cb42a442

2. **AI Engineer Intern (Summer 2027)**
   Mode: office | Location: San Francisco, United States | Experience: Fresher
   Apply: https://alumnx.com/jobs/e6004ce9`
const resume=`Here are jobs matching your resume's skills and experience:

1. **AI Engineer** at Orison InfoSystem
   Experience: 2-5 yrs | Location: India | Skills: Python, Machine Learning, LLM APIs, Rag, Vector Databases
   Apply: https://alumnx.com/jobs/57937cd2

2. **AI Automation Engineer** at DataBeat
   Experience: 0-3 yrs | Location: Hyderabad, India | India | Skills: Python, SQL, LangChain, FastAPI, LangGraph
   Apply: https://alumnx.com/jobs/7896e8d9`
const profile={skills:['Python','Machine Learning','RAG','Rag'],years:2,experience:['AI Engineer'],qualifications:['B.Tech']}
const textResponse=text=>({content:[{type:'text',text}]})
function stub(t,byKeyword=textResponse(keyword),byResume=textResponse(resume)){
  const calls=[]
  t.mock.method(Client.prototype,'connect',async()=>{})
  t.mock.method(Client.prototype,'listTools',async()=>({tools:[
    {name:'search_jobs_by_keyword',inputSchema:{properties:{keyword:{type:'string'}}}},
    {name:'search_jobs_by_resume',inputSchema:{properties:{resumeText:{type:'string'}}}}
  ]}))
  t.mock.method(Client.prototype,'callTool',async request=>{
    calls.push(request)
    return request.name==='search_jobs_by_keyword'?byKeyword:byResume
  })
  return calls
}

test('keyword response keeps the original job links and pipe-separated locations',async t=>{
  const calls=stub(t)
  const result=await jobs('AI Engineer',undefined,[],[])
  assert.deepEqual(calls,[{name:'search_jobs_by_keyword',arguments:{keyword:'AI Engineer'}}])
  assert.equal(result.jobs.length,2)
  assert.equal(result.jobs[0].location,'San Francisco, United States | India')
  assert.equal(result.jobs[1].title,'AI Engineer Intern (Summer 2027)')
  assert.equal(result.jobs[1].url,'https://alumnx.com/jobs/e6004ce9')
})

test('résumé response preserves skill evidence, experience and company',async t=>{
  const calls=stub(t)
  const result=await jobs('',profile,[],[])
  assert.equal(calls[0].name,'search_jobs_by_resume')
  assert.match(calls[0].arguments.resumeText,/^Skills: Python/)
  assert.match(calls[0].arguments.resumeText,/Total experience: 2 years/)
  const [first,second]=result.jobs
  assert.equal(first.company,'Orison InfoSystem')
  assert.deepEqual(first.matches,['Python','Machine Learning','RAG'])
  assert.deepEqual(first.gaps,['LLM APIs','Vector Databases'])
  assert.equal(first.score,75)
  assert.equal(second.location,'Hyderabad, India | India')
})

test('duplicate keyword hits add remote mode without losing résumé match evidence',async t=>{
  stub(t,textResponse('1. **AI Engineer**\r\n  Mode: remote | Location: India\r\n  Apply: https://alumnx.com/jobs/57937cd2'))
  const result=await jobs('AI Engineer',profile,['remote'],[])
  assert.equal(result.jobs.length,1)
  assert.equal(result.jobs[0].company,'Orison InfoSystem')
  assert.equal(result.jobs[0].score,75)
})

test('a matching experience minimum alone cannot give an unsupported 100% fit',async t=>{
  stub(t,textResponse('1. **AI Engineer**\n  Experience: 2+ yrs\n  Apply: https://alumnx.com/jobs/abc'))
  const result=await jobs('AI Engineer',profile,[],[])
  assert.equal(result.jobs[0].title,'AI Engineer')
  assert.equal(result.jobs.find(j=>j.url.endsWith('/abc')).score,undefined)
})

test('structured results reject credential-bearing links and preserve valid ones',async t=>{
  stub(t,{structuredContent:{jobs:[
    {title:'Engineer',url:'https://alumnx.com/jobs/a'},
    {title:'Bad',url:'https://example@example.org/jobs/b'},
    {title:'Bad',url:'javascript:alert(1)'}
  ]}})
  const result=await jobs('Engineer',undefined,[],[])
  assert.deepEqual(result.jobs.map(j=>j.title),['Engineer'])
})
