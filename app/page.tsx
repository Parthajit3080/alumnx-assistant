'use client'
import {useEffect,useState,useRef, type FormEvent} from 'react'
import {Plus,Search,MessageSquare,ChartColumn,BookOpen,Paperclip,ArrowUp,ArrowUpRight,FileText,X,Smile,Meh,Frown,PanelLeft,BriefcaseBusiness,GraduationCap,ChevronRight,Activity,LogOut,LogIn,CheckCheck,Sparkles,Compass,Brain,Lightbulb,Code2,Rocket,Heart,Star,Globe,Paperclip as Clip,MessageCircle,Atom,Layers,MousePointer2,Copy,Check,Info} from 'lucide-react'
import {type Turn,type Rating,ratings,knowledgeURL} from '../lib/types'
import {Analytics,UsageReport} from './analytics'

type Session={turns:Turn[];admin:boolean;cloud:boolean;enabled:boolean;liveJobs:boolean;account:string;browserHistory:boolean}
const prompts=[
 {Icon:GraduationCap,title:'Explore programs',message:'What programs does Alumnx offer?'},
 {Icon:BriefcaseBusiness,title:'Find jobs',message:'Find AI engineer jobs'},
 {Icon:FileText,title:'Match my résumé',message:''}
]
const time=(t:number)=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})
const title=(t:Turn)=>t.question||'Résumé review'
function Avatar(){return <div className="avatar"><Sparkles size={25} fill="currentColor" strokeWidth={1.5}/></div>}
function Pattern(){
 const icons=[Rocket,Star,MessageCircle,Layers,BookOpen,Brain,Lightbulb,Compass,Heart,Code2,Globe,Clip,MousePointer2,GraduationCap,Atom,BriefcaseBusiness]
 return <div aria-hidden className="pattern">{Array.from({length:420},(_,i)=>{
  const Icon=icons[(i*13+Math.floor(i/9))%icons.length]
  return <Icon key={i} size={16+i*31%23} strokeWidth={1.35} style={{transform:'translate('+(i*13%35-17)+'px,'+(i*53%37-18)+'px) rotate('+(i*17%70-35)+'deg)'}}/>
 })}</div>
}
let useBrowserHistory=false
type Envelope={id:string;token:string}
const historyKey='alumnx-encrypted-turns'
function stored():Envelope[]{
 try {return JSON.parse(localStorage.getItem(historyKey)||'[]')}catch{return []}
}
async function request(form?:FormData,admin=false):Promise<any>{
 if(form&&useBrowserHistory)form.set('history',JSON.stringify(stored().map(item=>item.token)))
 const res=await fetch('/api/chat'+(admin?'?admin=1':''),form?{method:'POST',body:form}:{cache:'no-store'})
 const body=await res.json().catch(()=>null)
 if(res.status===410&&useBrowserHistory){
   localStorage.removeItem(historyKey)
   if(form?.get('action')==='sync')return {turns:[]}
 }
 if(!res.ok||!body)throw Error(body?.error||'Couldn’t reach the assistant. Please try again.')
 if(!form){
   useBrowserHistory=body.browserHistory
   if(useBrowserHistory&&stored().length)body.turns=(await request(action('sync'))).turns
 }
 if(body.update){
   const items=stored()
   const index=items.findIndex(item=>item.id===body.update.id)
   if(index<0)items.push(body.update)
   else if(form?.get('action')!=='sync'||JSON.parse(String(form.get('history'))).includes(items[index].token))items[index]=body.update
   while(items.length>15||JSON.stringify(items).length>250000)items.shift()
   localStorage.setItem(historyKey,JSON.stringify(items))
   delete body.update
 }
 return body
}
function action(name:string,fields:Record<string,string>={}){
 const f=new FormData()
 f.set('action',name)
 Object.entries(fields).forEach(([k,v])=>f.set(k,v))
 return f
}
function Exchange({turn,rate,usage,retry}:{turn:Turn;rate:(id:string,r:Rating)=>void;usage:()=>void;retry:()=>void}){
 const r=turn.reply
 const [copied,setCopied]=useState(false)
 return <div className="exchange">
  <div className="out bubble">{turn.file&&<div className="doc"><FileText size={19}/>{turn.file}</div>}{turn.question}
    <span className="stamp">{time(turn.created)} <CheckCheck size={16}/></span></div>
  <div className="incoming"><Avatar/><div className="response"><div className="in bubble">
   {r.sample&&<div className="notice">Sample jobs · Offline preview</div>}
   <div className="copy">{r.text}</div>
   {r.jobs?.map(j=><div className="job" key={j.url||j.title}>
     <div><b>{j.title}</b>{j.score!==undefined&&<strong>{j.score}% fit</strong>}</div>
     <small>{[j.company,j.location].filter(Boolean).join(' · ')}</small>
     {j.reason&&<p>{j.reason}</p>}{j.gaps.length>0&&<p>Unverified · {j.gaps.join(', ')}</p>}
     {j.url&&<a href={j.url} target="_blank" rel="noreferrer">View job <ArrowUpRight size={15}/></a>}
   </div>)}
   {r.sources?.map(s=><details className="source" key={s.title}><summary><BookOpen size={15}/>§{s.section} · {s.title}<ChevronRight size={14}/></summary><p>{s.excerpt}</p><a href={knowledgeURL} target="_blank" rel="noreferrer">Open Knowledge Base ↗</a></details>)}
   {r.retry&&<button className="retry" onClick={retry}>{turn.file?'Attach again':'Retry search'}</button>}
   <div className="stamp">{r.local?'Knowledge Base · ':''}{time(turn.created)}</div>
  </div>
  <div className="reaction">{[Smile,Meh,Frown].map((Icon,i)=><button aria-label={ratings[i]} title={ratings[i]} aria-pressed={turn.rating===ratings[i]} key={i} onClick={()=>rate(turn.id,ratings[i])}><Icon size={17}/></button>)}
  <i/><button aria-label="Copy response" title="Copy response" onClick={async()=>{await navigator.clipboard.writeText([r.text,...(r.jobs||[]).map(j=>j.title+' '+j.url)].join('\n'));setCopied(true);setTimeout(()=>setCopied(false),1800)}}>{copied?<Check size={16}/>:<Copy size={15}/>}</button>
  <button title="Query usage" aria-label="Query usage" onClick={usage}><Activity size={16}/></button></div>
  </div></div>
 </div>
}

export default function Page(){
 const [session,setSession]=useState<Session>()
 const [thread,setThread]=useState('')
 const [query,setQuery]=useState('')
 const [text,setText]=useState('')
 const [file,setFile]=useState<File>()
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [mobile,setMobile]=useState(false)
 const [hidden,setHidden]=useState(false)
 const [dialog,setDialog]=useState<'usage'|'login'|'status'|null>(null)
 const [usageTurn,setUsageTurn]=useState<Turn>()
 const [reports,setReports]=useState<Turn[]>()
 const input=useRef<HTMLInputElement>(null)
 const area=useRef<HTMLTextAreaElement>(null)
 const scroll=useRef<HTMLDivElement>(null)
 const initialized=useRef(false)
 const turns=session?.turns||[]
 const current=turns.filter(t=>t.thread===thread)
 const threads=[...new Set([...turns].reverse().map(t=>t.thread))]
 const first=async()=>{
   try{
    const data:Session=await request()
    setSession(data)
    const active=localStorage.getItem('thread')
    setThread(active&&data.turns.some(t=>t.thread===active)?active:crypto.randomUUID())
    setError('')
   }catch(e){setError((e as Error).message)}
 }
 useEffect(()=>{if(!initialized.current){initialized.current=true;void first()}},[])
 useEffect(()=>{if(thread)localStorage.setItem('thread',thread)},[thread])
 useEffect(()=>{if(scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight},[thread,current.length,busy])
 useEffect(()=>{
   if(!session?.enabled)return
   const timer=setInterval(async()=>{if(!busy&&document.visibilityState==='visible'){
    try{const data=await request();setSession(data);if(reports) setReports(session.admin?(await request(undefined,true)).turns:data.turns)}catch{}
   }},60000)
   return ()=>clearInterval(timer)
 },[session?.enabled,session?.admin,busy,reports])
 function choose(id:string){setThread(id);setMobile(false);setFile(undefined);setText('');setError('');setReports(undefined)}
 function upload(f?:File){
   if(f&&(f.size>4000000||!/\.(pdf|docx?)$/i.test(f.name))){setError('Choose a PDF, DOC or DOCX up to 4 MB.');return}
   setError('');setFile(f);area.current?.focus()
 }
 async function send(value=text,attachment=file){
   const q=value.trim()
   if(busy||!thread||(!q&&!attachment))return
   const data=action('chat',{thread,id:crypto.randomUUID(),question:q})
   if(attachment)data.set('file',attachment)
   setError('');setBusy(true);setText(q)
   try{
    const t:Turn=await request(data)
    setSession(s=>s&&({...s,turns:s.browserHistory?[...s.turns,t].slice(-15):[...s.turns,t]}))
    setText('');setFile(undefined)
    if(area.current)area.current.style.height='auto'
   }catch(e){setError((e as Error).message)}
   finally{setBusy(false);setTimeout(()=>area.current?.focus(),0)}
 }
 async function rate(id:string,rating:Rating){
   try{
    await request(action('rate',{id,rating}))
    setSession(s=>s&&({...s,turns:s.turns.map(t=>t.id===id?{...t,rating}:t)}))
   }catch(e){setError((e as Error).message)}
 }
 async function analytics(){
   try{setReports((await request(undefined,session?.admin)).turns);setMobile(false)}
   catch(e){setError((e as Error).message)}
 }
 async function auth(e:FormEvent<HTMLFormElement>){
   e.preventDefault()
   const data=new FormData(e.currentTarget)
   data.set('action',session?.account?'logout':'login')
   try{await request(data);location.reload()}catch(e){setError((e as Error).message)}
 }
 function usage(t?:Turn){setUsageTurn(t);setDialog('usage')}
 const ready=!!session&&!!thread
 const empty=!current.length&&!busy
 return <main className={(mobile?'mobileOpen ':'')+(hidden?'collapsed':'')}>
  {mobile&&<button className="shade" onClick={()=>setMobile(false)} aria-label="Close sidebar"/>}
  <aside>
   <div className="brand"><div className="logo">A</div>Alumnx<span>AI Labs</span></div>
   <button className="new" onClick={()=>choose(crypto.randomUUID())} disabled={busy||!ready}><Plus size={19}/>New chat</button>
   <label className="search"><Search size={17}/><input placeholder="Search chats" aria-label="Search chats" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <h4>Recent chats</h4>
   <div className="history">
   {!threads.length&&<div className="none"><MessageSquare size={23}/>Your conversations will appear here</div>}
   {threads.filter(id=>turns.some(t=>t.thread===id&&(title(t)+' '+t.reply.text).toLowerCase().includes(query.toLowerCase()))).map(id=>{
     const t=turns.find(t=>t.thread===id)!
     return <button className={id===thread&&!reports?'active':''} disabled={busy} key={id} onClick={()=>choose(id)}><MessageSquare size={17}/><span>{title(t)}</span></button>
   })}
   {query&&threads.length>0&&!turns.some(t=>(title(t)+' '+t.reply.text).toLowerCase().includes(query.toLowerCase()))&&<p>No matching chats</p>}
   </div>
   <div className="menu">
     <button onClick={analytics} disabled={!ready||busy} className={reports?'active':''}><ChartColumn/>{session?.admin?'Admin analytics':'My analytics'}</button>
     <a href={knowledgeURL} target="_blank" rel="noreferrer"><BookOpen/>Knowledge Base<ArrowUpRight size={15}/></a>
     <a href="/walkthrough.mp4" target="_blank" rel="noreferrer"><Compass/>Watch walkthrough<ArrowUpRight size={15}/></a>
   </div>
   <button className="account" onClick={()=>setDialog(session?.cloud?'login':'status')}><span className="initial">{(session?.account||'G')[0].toUpperCase()}</span><span>{session?.account||'Guest'}<small>{session?.cloud?session.account?'Signed in':'Sign in':session?.browserHistory?'On this browser':'Local workspace'}</small></span>{session?.cloud?(session.account?<LogOut size={17}/>:<LogIn size={17}/>):<Info size={17}/>}</button>
  </aside>
  {reports?<Analytics turns={reports} back={()=>setReports(undefined)} refresh={analytics} admin={!!session?.admin}/>:<section className="chat">
    <header><button className="toggle" aria-label="Toggle sidebar" onClick={()=>matchMedia('(max-width: 780px)').matches?setMobile(true):setHidden(!hidden)}><PanelLeft size={21}/></button><Avatar/>
      <div className="identity"><b>Alumnx Assistant</b><button onClick={()=>setDialog('status')}><i/>{ready?(session.enabled?'Online':'Local mode'):'Connecting…'}</button></div>
      <button className="usage" onClick={()=>usage()}><Activity size={17}/>Usage</button>
      <button className="mobileNew" disabled={busy||!ready} onClick={()=>choose(crypto.randomUUID())} aria-label="New chat"><Plus/></button>
    </header>
    <div className="wall"><Pattern/>
    <div className="messages" ref={scroll}>
    {empty?<div className="welcome"><Avatar/><h1>How can I help you today?</h1>
       <p>Explore Alumnx programs or find your next role.</p>
       <div className="suggestions">{prompts.map(({Icon,title,message})=><button key={title} disabled={!ready} onClick={()=>message?send(message):input.current?.click()}><span><Icon size={21}/></span>{title}<ArrowUpRight size={17}/></button>)}</div>
    </div>:<div className="thread">
      {current.map((t,i)=><div key={t.id}>{(!i||new Date(t.created).toDateString()!==new Date(current[i-1].created).toDateString())&&<div className="day">{new Date(t.created).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}</div>}
      <Exchange turn={t} rate={rate} usage={()=>usage(t)} retry={()=>t.file?input.current?.click():send(t.question)}/></div>)}
      {busy&&<div className="exchange"><div className="out bubble">{file?.name} {text}</div><div className="in bubble typing"><i/><i/><i/></div></div>}
    </div>}
    </div>
    <div className="composeWrap">
     {error&&!dialog&&<div className="error" role="alert">{error} {!session&&<button onClick={first}>Reconnect</button>}</div>}
     <div className="composer" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)upload(e.dataTransfer.files[0])}}>
      {file&&<div className="attachment"><FileText size={18}/><span>{file.name}</span><button disabled={busy} aria-label="Remove attachment" onClick={()=>upload()}><X size={17}/></button></div>}
      <div className="composeRow"><input type="file" hidden accept=".pdf,.doc,.docx" ref={input} onChange={e=>{upload(e.target.files?.[0]);e.target.value=''}}/>
      <button aria-label="Attach résumé" title="Attach résumé · PDF, DOC or DOCX" disabled={!ready||busy} onClick={()=>input.current?.click()}><Paperclip size={21}/></button>
      <textarea rows={1} ref={area} disabled={busy} placeholder="Message Alumnx Assistant…" aria-label="Message" value={busy?'':text} maxLength={3000} onChange={e=>{setText(e.target.value);e.target.style.height='auto';e.target.style.height=e.target.scrollHeight+'px'}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send()}}}/>
      <button className="send" aria-label="Send message" disabled={busy||!ready||(!text.trim()&&!file)} onClick={()=>send()}><ArrowUp size={22}/></button></div>
     </div>
     <small>{file?'Use a synthetic résumé only. Organizers can see filtered text and replies. Alumnx Jobs receives extracted skills.':session?.enabled?'18+ · Alumnx organizers log requests and replies. Do not share personal or confidential information.':'Alumnx Assistant can make mistakes. Verify important details.'}</small>
    </div></div>
  </section>}
  {dialog&&<div className="overlay" onClick={()=>setDialog(null)}><div className="modal" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
   <button className="close" onClick={()=>setDialog(null)} aria-label="Close"><X/></button>
   {dialog==='usage'?<><h2>{usageTurn?'Query':'Conversation'} usage</h2><UsageReport turns={usageTurn?[usageTurn]:current}/></>:dialog==='status'?<><h2>Assistant connections</h2>
   <p>Knowledge Base · Indexed</p><p>Gemini · {session?.enabled?'Configured':'Local retrieval only'}</p><p>Alumnx Jobs · {session?.liveJobs?'MCP configured':'Sample listings only'}</p><p>History · {session?.cloud?'Supabase':session?.browserHistory?'Up to 15 recent replies in this browser':'Local database'}</p></>:<form onSubmit={auth}><h2>{session?.account?'Account':'Sign in'}</h2>
   {!session?.account&&<><p>Guest chats stay in this browser. Sign in with an existing account to access your saved cloud conversations.</p><input required type="email" placeholder="Email" name="email"/><input required type="password" name="password" placeholder="Password"/></>}
   {error&&<p>{error}</p>}<button className="new">{session?.account?'Sign out':'Sign in'}</button></form>}
  </div></div>}
 </main>
}
