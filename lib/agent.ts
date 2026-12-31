import {z} from 'zod'
import {generate} from './model'
import {profile} from './resume'
import {jobs} from './jobs'
import knowledge from './knowledge.json'
import {search} from './store'
import type {Turn,Reply,Usage} from './types'

const excerpts:Record<number,string>={
  0:knowledge[0].body.split('\n')[1],
  1:'Alumnx offers the AI FDE Accelerator, Personalised AI Mentorship, workshops and corporate AI training. It also runs a jobs board and an FDE Talent Hunt.',
  2:'Email support@alumnx.com or call +91 99490 14298. The office is at 5th Floor, CS Coworking Spaces, Whitefields, Kondapur, Hyderabad, Telangana 500084.',
  3:'Vijender Pochampally is the founder, CEO and primary instructor. He studied at IIT Guwahati and SIBM Pune and has over 20 years in technology.',
  4:'Alumnx offers two programs:\n\n• AI FDE Accelerator — Standard costs ₹20,060 including GST, or ₹25,000 with placement support.\n\n• Personalised AI Mentorship — one-on-one guidance for senior professionals at ₹1,25,000.',
  5:'The AI FDE Accelerator runs for six weeks, 18 January to 26 February 2027. It’s designed for engineers with 1–8 years of experience. You should be comfortable programming. No previous AI experience is required.',
  6:'AI FDE Accelerator live classes run Monday to Friday, 9–10 PM IST. Saturday project sessions run 11 AM–4 PM IST. Weekday assessment and interview prep is 7:30–8 PM IST.',
  14:'AI FDE Accelerator Standard costs ₹20,060 including GST. The ₹25,000 plan adds placement training, mock interviews and placement support for deserving candidates. Both include the six-week curriculum and referrals for the top 10 graduates. Jobs are not guaranteed.',
  15:'Personalised AI Mentorship is an application-only program for senior professionals. Each cohort has five leaders. The fee is ₹1,25,000 per participant and includes six months of priority support.',
  33:knowledge[33].body.split('\n').slice(1,6).join('\n'),
  34:'The FDE Talent Hunt is a free individual AI agent challenge. The submission deadline is 3 January 2027 at 23:59:59 IST.'
}
const missing='I couldn’t verify that detail in the Alumnx Knowledge Base.'
const routeInstruction=[
  'Resolve follow-ups from this chat to a standalone query. For Alumnx questions choose knowledge to search the Knowledge Base.',
  'Use clarify for an ambiguous reference. Use previous for an existing shortlist.',
  'For jobs, search_jobs_by_keyword needs a short role or skill. Leave role empty if unspecified.',
  'A file requests search_jobs_by_resume with a verified profile. Include the role for both searches if explicitly requested.',
  'Preserve required location or work constraints and optional preferences as separate keywords until removed. Never post jobs or invent links.'
].join(' ')
const answerInstruction=[
  'Answer briefly in plain text solely from the supplied Alumnx Knowledge Base passages. History resolves references only.',
  'Cite the supporting passage IDs in ids. Keep dates, times and fees tied to the correct cohort or plan, preserving exact values.',
  'Do not guess, use outside information or promise jobs. If evidence is missing or conflicting, set supported to false and answer: '+missing
].join(' ')
const routing=z.object({intent:z.enum(['knowledge','jobs','previous','clarify','greeting']),query:z.string(),role:z.string(),required:z.array(z.string()),preferred:z.array(z.string())})
const stop=new Set('in how what who when why about with this that does the you for and from can have give are tell please there what which they their your would could should want know more alumnx labs'.split(' '))
const unverified=/\b(?:refunds?|discounts?|scholarships?|emis?|instal+ments?|weather|salary guarantee|coupons?|visa|stipend|cancellation|accreditation)\b/i
async function retrieve(q:string,topic:string){
  const words=[...new Set(q.toLowerCase().match(/[a-z0-9]{3,}/g)||[])].filter(w=>!stop.has(w)).slice(0,15)
  const dbHits=await search(words)
  const first=[
    [/talent hunt|hackathon/i,/prize|reward|win|intern/i.test(q)?35:/submit|deliver/i.test(q)?37:34],
    [/\bfound(?:er|ed|ers)\b|vijender|instructor|ceo|teach(es)?\b/i,3],
    [/contact|email|phone|office|address|located/i,2],
    [/success stor|alumni|testimonial/i,33],
    [/placement|guarantee|standard plan/i,14],
    [/mentorship|senior leaders/i,/compare|both|versus| vs /i.test(q)?4:15],
    [/\b(?:fees?|prices?|costs?|how much|pricing)\b/i,/accelerator/i.test(q)||['5','6','14'].includes(topic)?14:topic==='15'?15:4],
    [/live (class|session)|what time|class time|schedule|timing|saturday|weekday/i,topic==='15'?-1:6],
    [/\b(?:cohorts?|duration|starts?|accelerator|eligible|eligibility|prerequisites?|how long)\b/i,topic==='15'&&!/accelerator/i.test(q)?15:5],
    [/courses?|programs?|offerings?|what .*offer/i,4],
    [/roadmap|learning path|become an? (ai|ml)/i,21],
    [/what .*fde|forward deployed/i,20],
    [/project/i,27],
    [/about alumnx|what is alumnx/i,0]
  ] as [RegExp,number][]
  const priority=first.find(([pattern])=>pattern.test(q))?.[1]
  const ranked=knowledge.map(k=>{
    const body=k.body.toLowerCase(),title=k.title.toLowerCase()
    const score=words.reduce((s,w)=>s+(title.includes(w)?5:body.includes(w)?1:0),0)
    return {k,score:score+(dbHits.includes(k.id)?2:0)+(priority===k.id?100:0)}
  }).filter(r=>r.score>0).sort((a,b)=>b.score-a.score)
  if(priority===-1)return []
  if(priority===undefined&&(!ranked.length||ranked[0].score<Math.min(3,words.length)||!words.length))return []
  return ranked.slice(0,5).map(x=>x.k)
}
// Never substitute a general excerpt for an unsupported detail when Gemini is unavailable.
function canUseExcerpt(question:string,answer:string,title:string){
  if(unverified.test(question))return false
  const evidence=(answer+' '+title).toLowerCase()
  const filler=/^(?:get|show|also|any|all|our|its|his|her|their|other|details?|into|for|like|just|much|here|both|compare|versus|between|difference|more|need|take|was|will|has|had|did|offer(?:s|ed|ings)?|programs?|courses?|plan|fees?|prices?|costs?|pricing|time|start|end|duration|long|when|classes|eligible|eligibility|prerequisites?|cohorts?|requirements?)$/
  const words=question.toLowerCase().match(/[a-z0-9]{3,}/g)||[]
  if(/\b(?:when|start|end|dates?|schedule|duration|how long)\b/i.test(question)&&!/\b(?:weeks?|months?|days?|jan\w*|feb\w*|ist)\b/i.test(answer))return false
  if(/\b(?:fees?|prices?|costs?|pricing|how much)\b/i.test(question)&&!/(?:₹|\bfree\b)/i.test(answer))return false
  const aliases=new Map<string,RegExp>([
    ['founded',/founder/],['date',/january|february/],['dates',/january|february/],
    ['next',/cohort|accelerator/],['daily',/weekday/],['timing',/ist/],['timings',/ist/],['amount',/₹/]
  ])
  return words.every(w=>stop.has(w)||filler.test(w)||evidence.includes(w.replace(/s$/,''))||aliases.get(w)?.test(evidence))
}

function supportedNumbers(answer:string,body:string){
  // Keep numeric boundaries intact: 250 is not evidence for 25, or vice versa.
  const normalize=(s:string)=>s.toLowerCase().replace(/(\d),(?=\d)/g,'$1')
    .replace(/\b(january|february|march|april|june|july|august|september|october|november|december)\b/g,m=>m.slice(0,3))
  const facts=(s:string)=>normalize(s).match(/\b\d+(?:[.:]\d+)*(?:\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|am|pm)\b)?/g)||[]
  const allowed=new Set(facts(body))
  if(!facts(answer).every(f=>allowed.has(f)))return false
  // Numbers can occur in the same comparison table but belong to different plans.
  const plans=['standard','placement support','mentorship']
  const prices=normalize(knowledge[4].body).match(/₹\d+ incl|₹\d+\n\(/g)?.map(s=>s.slice(1).match(/\d+/)?.[0])
  for(const clause of normalize(answer).split(/[.!?\n]|,\s+|\s+(?:and|while|whereas)\s+/)){
    const labels=plans.filter(plan=>clause.includes(plan))
    if(labels.length!==1)continue
    const amounts=clause.match(/\b\d{5,}\b/g)||[]
    if(amounts.some(n=>prices?.includes(n)&&n!==prices[plans.indexOf(labels[0])]))return false
  }
  return true
}
function localRole(q:string){
  return q.replace(/^(please |can you |could you |i want (?:to )?|i am looking for |i'm looking for |find |me |show |suggest |recommend |search |for |some |a |an )+/i,'')
    .replace(/\b(jobs?|roles?|positions?|openings?|opportunities|please|remote|only|matching|my|resume|résumé)\b|[?.!]/gi,'').replace(/\s+in\s+.+/,'').trim()
}
export async function respond(question:string,file:File|null,history:Turn[],usage:Usage[]):Promise<Reply>{
  const prev=history.at(-1)?.reply
  const topic=prev?.topic||''
  const q=question.trim()
  if(!file&&/^(hello|hi|hey|help|hey there|thanks|thank you)[. !]*$/i.test(q))return {text:'Hi! I can compare Alumnx programs, answer cohort questions or help you find jobs. What would you like to explore?',category:'Conversation',topic}
  const context=history.slice(-5).map(t=>[t.question,t.reply.text.slice(0,500)])
  const lastQuestion=history.at(-1)?.question||''
  const scheduleFollowup=prev?.category==='Programs'&&/accelerator/i.test(lastQuestion)
    &&!/mentorship/i.test(lastQuestion)&&/^(?:when|what time) (?:are|do) (?:the )?live (?:classes|sessions)(?: start)?[?.!]*$/i.test(q)
  // Preserve the source's exact time range instead of asking a model to reformat it.
  if(scheduleFollowup&&!file){
    const schedule=knowledge.find(k=>k.title==='Accelerator schedule')
    const time=schedule?.body.match(/^([^\n]+ IST)\nLive session with /m)?.[1]
    if(schedule&&time)return {category:'Programs',topic:String(schedule.id),local:true,
      text:'AI FDE Accelerator live classes: '+time+'.',
      sources:[{section:schedule.section,title:schedule.title,excerpt:schedule.body}]}
  }
  const route=await generate(usage,'Routing',routeInstruction,{context,question:q,attachment:!!file},routing)
  const lastList=history.findLast(t=>t.reply.jobs?.length)?.reply
  const ordinal=q.match(/\b(first|second|third|fourth|fifth|[1-5])\b/i)
  if(!file&&lastList&&(route?.intent==='previous'||(ordinal&&prev?.jobs?.length))){
    const value=ordinal?.[1].toLowerCase()||'first'
    const index=Number(value)?Number(value)-1:['first','second','third','fourth','fifth'].indexOf(value)
    const job=lastList.jobs?.[index]
    return {...lastList,jobs:job?[job]:[],text:job?job.title+' at '+job.company+'. '+(job.reason||'See the original listing for the requirements.'):'That position isn’t in the last shortlist.'}
  }
  const wantsJobs=route?route.intent==='jobs':/\b(?:roles?|positions?|engineer|developer|analyst|scientist|openings|jobs?|vacancies|resume|hiring)\b|résumé/i.test(q)&&!/courses?|program|placement|guarantee|founder|alumnx offer|schedule|cohort|roadmap|how (?:do|can) i become|what (?:is|does)/i.test(q)
  if(file||wantsJobs||(!route&&prev?.category==='Job search'&&/remote|only|instead|developer|engineer|analyst|scientist/i.test(q))){
    let p
    if(file){
      try{p=await profile(file,usage)}catch{
        return {category:'Résumé',text:'I couldn’t read that attachment. Please use an unlocked PDF, DOCX or DOC with selectable text, under 4 MB and up to 25 PDF pages.'}
      }
      if(!p.skills.length&&!p.qualifications.length&&!p.experience.length)return {category:'Résumé',text:'I couldn’t verify any skills or qualifications. What role should I look for?'}
    }
    const filters=route?.required||q.match(/\b(remote|hyderabad|bengaluru|mumbai|delhi|pune|chennai|hybrid)\b/gi)||[]
    const role=route ? route.role : file ? '' : localRole(q)||prev?.role||''
    return jobs(role,p,filters,route?.preferred||[])
  }
  if(route?.intent==='clarify'||(!route&&topic==='4'&&/^(it|that|when|what about|how long|tell me more)/i.test(q)&&!/fee|cost|price|accelerator|mentor/i.test(q)))return {category:'Clarification',topic,text:topic==='4'?'Do you mean the AI FDE Accelerator or Personalised AI Mentorship?':'Which program, cohort or role do you mean?'}
  const docs=await retrieve(route?.query||q,topic)
  const first=docs[0]
  if(!first)return {category:'Other',text:missing,topic}
  const result=await generate(usage,'Answer',answerInstruction,{context,question:q,passages:docs},z.object({supported:z.boolean(),answer:z.string(),ids:z.array(z.number().int())}))
  const used=result?docs.filter(d=>result.ids.includes(d.id)):[first]
  const body=used.map(d=>d.body).join(' ')
  if(result&&(!result.supported||!used.length||used.length!==new Set(result.ids).size||!result.answer.trim()||!supportedNumbers(result.answer,body)))return {category:'Other',text:missing,topic}
  const text=result?.answer||excerpts[first.id]||first.body.split('\n').slice(0,8).join('\n').slice(0,1100)
  if(!result&&!canUseExcerpt(q,text,first.title))return {category:'Other',text:missing,topic}
  const sources=used.map(d=>({section:d.section,title:d.title,excerpt:d.body}))
  return {category:first.id<4?'About Alumnx':first.id<18?'Programs':first.id<27?'Careers':first.id<34?'Projects':'Talent Hunt',topic:String(used[0].id),text,sources,local:!result}
}
