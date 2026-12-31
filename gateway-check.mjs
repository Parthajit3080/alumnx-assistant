// Explicit, paid-from-credit smoke check. Only synthetic inputs, no account or database reads.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
import {z} from 'zod'
const key=process.env.GEMINI_FDE_TALENT_HUNT_KEY
assert.ok(key,'Set GEMINI_FDE_TALENT_HUNT_KEY in .env.local')
const base='https://fde-talent-hunt-geminikeys.onrender.com'
async function balance(){
  const response=await fetch(base+'/v1/usage',{headers:{Authorization:'Bearer '+key},redirect:'error'})
  assert.equal(response.status,200)
  const {remaining_usd,requests}=await response.json()
  console.log({remaining_usd,requests})
}
await balance()
if(process.argv.includes('--usage'))process.exit(0)
registerHooks({resolve(name,context,next){
  if(name==='./store')return {shortCircuit:true,url:'data:text/javascript,export const claim=null,history=null,infer=null,search=async()=>[]'}
  if(name==='./knowledge.json')return {shortCircuit:true,url:'data:text/javascript,export default '+encodeURIComponent(JSON.stringify(knowledge))}
  if(/^\.\/(model|types|jobs|resume)$/.test(name))return next(name+'.ts',context)
  return next(name,context)
}})
import knowledge from './lib/knowledge.json' with {type:'json'}
const {respond}=await import('./lib/agent.ts')
const {estimateSentiment,generate}=await import('./lib/model.ts')
const followup=await respond('When are the live classes?',null,[{
  question:'Tell me about the AI FDE Accelerator',reply:{category:'Programs',text:'AI FDE Accelerator'}
}],[])
assert.ok(followup.sources?.[0].excerpt.includes('9 to 10 PM IST') && followup.text.includes('9 to 10 PM IST'))
const usage=[]
const question='When are the AI FDE Accelerator live classes?'
const reply=await respond(question,null,[],usage)
console.log(reply.text,usage.map(u=>[u.stage,u.input,u.output]))
assert.ok(!reply.local && reply.sources?.length && /9/.test(reply.text))
const turn={id:'demo',gateway:true,question,reply,usage}
const sentiment=await estimateSentiment(turn,[turn])
assert.ok(sentiment.inferred)
const profile=await generate(usage,'Résumé analysis','Extract the listed skills.',{resume:'Skills: Python, SQL'},z.object({skills:z.array(z.string())}))
assert.ok(profile?.skills.includes('Python'))
assert.ok([...usage,...sentiment.inferenceUsage].every(u=>u.input>0 && u.output>0 && u.cost!==null))
await balance()
