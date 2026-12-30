import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {hasSkill,skillsOf,type Profile} from './resume'
import type {Job,Reply} from './types'

type Listing={title:string;company:string;location:string;description:string;url:string}
const samples:Listing[]=[
  ['AI Engineer','Orchid Labs','Remote','Python, SQL, Docker, AWS, 2 years'],
  ['Data Analyst','Fieldwork','Hyderabad','Python, SQL, Excel, Tableau, 1 year'],
  ['Machine Learning Engineer','Northstar','Bengaluru','Python, PyTorch, Machine Learning, AWS, 3 years'],
  ['Frontend Developer','Daybreak','Remote','React, JavaScript, TypeScript, CSS, 1 year'],
  ['Backend Engineer','Canopy','Remote','Node.js, PostgreSQL, Docker, 2 years'],
  ['Data Scientist','Orbit','Remote','Python, SQL, Machine Learning, Pandas, 2 years'],
  ['Forward Deployed Engineer','Harbor','Hyderabad','Python, RAG, LangChain, LLM, 2 years']
].map(([title,company,location,description])=>({title,company,location,description,url:''}))

// The portal returns numbered Markdown blocks for both search tools. A location
// itself may contain a pipe, so only split before a new named field.
function parseNumberedJobs(text:string):Listing[]{
  const listings:Listing[]=[]
  const blocks=text.split(/^\s*\d+[.)][ \t]+(?=\*\*)/m).slice(1)
  for(const block of blocks){
    const [heading,...lines]=block.trim().split(/\r?\n/)
    const match=heading.match(/^\*\*(.+?)\*\*(?:\s+at\s+(.+))?\s*$/i)
    if(!match)continue
    const fields=lines.map(s=>s.trim()).filter(Boolean)
    const url=fields.join('\n').match(/^Apply:\s*(https?:\/\/\S+)/im)?.[1]
    if(!url)continue
    const details=fields.filter(f=>!/^Apply:/i.test(f)).join(' | ')
    const location=details.split(/\s*\|\s*(?=[A-Za-z ]+:)/)
      .find(f=>/^Location:/i.test(f))?.replace(/^Location:\s*/i,'').trim()||''
    listings.push({title:match[1].trim(),company:match[2]?.trim()||'',location,description:details,url})
  }
  return listings
}

function parse(value:unknown):Listing[]{
  if(Array.isArray(value))return value.flatMap(parse)
  if(typeof value==='string'){
    try{return parse(JSON.parse(value))}catch{
      const numbered=parseNumberedJobs(value)
      if(numbered.length)return numbered
      return [...value.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)].map(m=>({title:m[1],url:m[2],company:'',location:'',description:''}))
    }
  }
  if(!value||typeof value!=='object')return []
  const obj=value as Record<string,unknown>
  const get=(...keys:string[])=>keys.map(k=>obj[k]).find(v=>typeof v==='string') as string||''
  const title=get('title','job_title','jobTitle','role','position')
  const url=get('url','job_url','jobUrl','job_link','jobLink','link','apply_url','applyUrl','application_url')
  if(!title||!url)return Object.values(obj).filter(o=>typeof o==='object').flatMap(parse)
  return [{title,url,company:get('company','company_name','companyName','organization'),location:get('location','job_location','city','workMode'),description:[get('description','job_description','jobDescription','summary'),obj.skills,obj.requirements,obj.experience,obj.work_mode].filter(Boolean).join(' ')}]
}
function validLink(link:string){
  try{const u=new URL(link);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!link.includes('/mcp/')}catch{return false}
}
const endpoint=process.env.ALUMNX_MCP_URL
export const liveJobs=!!endpoint
async function call(kind:'keyword'|'resume',text:string){
  const name='search_jobs_by_'+kind
  for(let attempt=0;attempt<2;attempt++){
    const client=new Client({name:'alumnx-career-assistant',version:'1.0.0'})
    try{
      const server=new URL(endpoint!)
      if(server.hostname!=='api.alumnx.com'||server.protocol!=='https:')throw Error()
      const transport=new StreamableHTTPClientTransport(server,{requestInit:{redirect:'error'}})
      await client.connect(transport,{timeout:8000})
      const tool=(await client.listTools(undefined,{timeout:8000})).tools.find(t=>t.name===name)
      if(!tool)throw Error('Search unavailable')
      const field=kind==='resume'?'resumeText':'keyword'
      if(!tool.inputSchema.properties?.[field])throw Error('Unexpected search input')
      const response=await client.callTool({name,arguments:{[field]:text}},undefined,{timeout:11000})
      if(response.isError)throw Error()
      const content=Array.isArray(response.content)?response.content.map(c=>c.text||''):[]
      const raw=response.structuredContent??content
      let jobs=parse(raw).filter(row=>validLink(row.url))
      if(!jobs.length&&raw!==content)jobs=parse(content).filter(row=>validLink(row.url))
      if(!jobs.length&&!/no (?:matching |relevant )?(?:jobs|results|matches)|\[\s*\]|"total":0/i.test(JSON.stringify(raw)))throw Error('Unrecognized response')
      return jobs
    }catch(error){
      if(attempt||(error as {code?:number}).code===401||(error as {code?:number}).code===403)throw Error('Search failed')
      await new Promise(resolve=>setTimeout(resolve,400))
    }finally{await client.close().catch(()=>{})}
  }
  throw Error()
}
function combineListings(rows:Listing[]){
  const unique=new Map<string,Listing>()
  for(const row of rows){
    const key=row.url||row.title
    const prior=unique.get(key)
    if(!prior){unique.set(key,{...row});continue}
    // Keyword hits can add work mode but omit résumé-match skills and company.
    prior.company ||= row.company
    prior.location ||= row.location
    if(row.description&&!prior.description.includes(row.description)){
      prior.description=[prior.description,row.description].filter(Boolean).join(' | ')
    }
  }
  return [...unique.values()]
}
function resumeText(p:Profile){
  return [
    p.skills.length&&'Skills: '+p.skills.join(', '),
    p.years!==undefined&&'Total experience: '+p.years+' years',
    p.experience.length&&'Roles: '+p.experience.join(', '),
    p.qualifications.length&&'Qualifications: '+p.qualifications.join(', ')
  ].filter(Boolean).join('\n')
}
function rank(job:Listing,p?:Profile,preferences:string[]=[]):Job{
  const body=job.title+' '+job.description
  // Prefer the portal's explicit skill list, including skills outside our local dictionary.
  const listed=job.description.match(/\bSkills:\s*([^|\n]+)/i)?.[1].split(/[,;]/)
    .map(s=>s.trim()).filter(s=>s.length>0&&s.length<80&&!/^(n\/a|none|not specified)$/i.test(s))||[]
  const terms=listed.length?listed:[...skillsOf(job.description),...(p?.skills||[]).filter(s=>hasSkill(job.description,s))]
  const required=[...new Map(terms.map(s=>[s.toLowerCase(),p?.skills.find(k=>k.toLowerCase()===s.toLowerCase())||s])).values()]
  const matches=required.filter(s=>p?.skills.some(k=>k.toLowerCase()===s.toLowerCase()))
  const gaps=p?required.filter(s=>!matches.includes(s)):[]
  const years=body.match(/(\d+)(?:\s*[-–]\s*\d+)?\+?\s*(?:years?|yrs?)/i)
  const factors:[number,number][]=[]
  const reasons:string[]=[]
  if(p&&required.length){
    factors.push([50,matches.length/required.length])
    reasons.push(matches.length?matches.join(', '):'No verified skill overlap')
  }
  if(years && +years[1]>0 && p?.years!==undefined){
    factors.push([30,Math.min(1,p.years/+years[1])])
    reasons.push(p.years+' of '+years[1]+' years')
  }
  if(preferences.length&&p){
    const hits=preferences.filter(f=>hasSkill(body+' '+job.location,f))
    factors.push([20,hits.length/preferences.length])
    if(hits.length)reasons.push('Prefers '+hits.join(', '))
  }
  const weight=factors.reduce((sum,[w])=>sum+w,0)
  const score=weight&&required.length?Math.round(10000*factors.reduce((sum,[w,v])=>sum+w*v,0)/weight)/100:undefined
  if(p&&!required.length)reasons.push('No skill requirements listed to score')
  return {title:job.title,company:job.company,location:job.location,url:job.url,matches,gaps,score,reason:reasons.join(' · ')}
}
export async function jobs(role:string,p:Profile|undefined,filters:string[],preferences:string[]):Promise<Reply>{
  const base={category:'Job search',role,filters,sample:!liveJobs,skills:p?.skills}
  const intro=p?'I found '+(p.skills.slice(0,9).join(', ')||p.experience.join(', ')||p.qualifications.join(', '))+' in your résumé. ':''
  if(!role&&!p)return {...base,text:'Which role or skill should I search for? You can also attach a PDF or Word résumé.'}
  const tasks=[]
  if(liveJobs&&p)tasks.push(call('resume',resumeText(p)))
  if(liveJobs&&role)tasks.push(call('keyword',role))
  const results=await Promise.allSettled(tasks)
  const successful=results.filter(r=>r.status==='fulfilled')
  if(liveJobs&&!successful.length)return {...base,retry:true,text:intro+'Alumnx Jobs didn’t respond with usable listings. Please retry the search.'}
  const words=role.toLowerCase().split(/\s+/).filter(w=>w.length>1)
  const relevance=(job:Listing)=>words.reduce((s,w)=>s+(hasSkill(job.title,w)?3:hasSkill(job.description,w)?1:0),0)
  const specific=words.filter(w=>!/^(engineers?|developers?|specialists?|analysts?|software|senior|junior)$/.test(w))
  const raw=liveJobs?successful.flatMap(r=>r.value):samples.filter(j=>p||
    (relevance(j)&&specific.every(w=>hasSkill(j.title+' '+j.description+' '+j.location,w))))
  const unique=combineListings(raw)
  const list=unique.filter(j=>filters.every(f=>hasSkill(j.location+' '+j.description+' '+j.title,f)))
    .sort((a,b)=>relevance(b)-relevance(a)).map(j=>rank(j,p,preferences))
    .filter(j=>liveJobs||!p||j.matches.length)
    .sort((a,b)=>{
      if(p&&role){
        const targeted=(j:Job)=>Number(j.matches.length>0&&words.every(w=>hasSkill(j.title,w)))
        if(targeted(a)!==targeted(b))return targeted(b)-targeted(a)
      }
      return (b.score??-1)-(a.score??-1)
    }).slice(0,5)
  const warning=liveJobs&&successful.length<tasks.length?'One search failed, so these results are partial. ':''
  return {...base,jobs:list,text:intro+warning+(list.length?'Here are the closest matches'+(role?' for '+role:'')+'.':'I couldn’t find a match. Try a broader role or relax a location filter.')}
}
