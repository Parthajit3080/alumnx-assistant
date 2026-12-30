import {useState} from 'react'
import {MessagesSquare,MessageCircle,Coins,ChartNoAxesCombined,ChevronDown,ArrowLeft,RefreshCw} from 'lucide-react'
import {type Turn,allUsage,totals,ratings} from '../lib/types'

const cost=(n:number)=>n?'$'+n.toFixed(6):'$0.00'
export function UsageReport({turns}:{turns:Turn[]}){
 const calls=turns.flatMap(allUsage)
 const summary=totals(calls)
 return <section className="report">
   <div className="summary"><span>{summary.input} input</span><span>{summary.output} output</span><strong>{cost(summary.cost)} estimated</strong></div>
   {calls.length?<div className="scroll"><table><thead><tr><th>Stage</th><th>Input</th><th>Output</th><th>Cost</th></tr></thead>
     <tbody>{calls.map(c=><tr key={c.id}><td>{c.stage}<small>{c.model}</small></td><td>{c.input??'—'}</td><td>{c.output??'—'}</td><td>{c.cost===null?'Unknown':cost(c.cost)}</td></tr>)}</tbody>
   </table></div>:<p>No model calls for this selection.</p>}
   {summary.incomplete&&<p>Some usage is unavailable. Totals include known charges only.</p>}
 </section>
}
function Bars({data}:{data:[string,number][]}){
 const sum=data.reduce((a,b)=>a+b[1],0)
 return <div className="bars">{data.map(([label,n])=><div key={label}><div className="barlabel">{label}<b>{n}</b></div><div className="track"><i style={{width:(sum?n/sum*100:0)+'%'}}/></div></div>)}</div>
}
export function Analytics({turns,back,refresh,admin}:{turns:Turn[];back:()=>void;refresh:()=>void;admin:boolean}){
 const [range,setRange]=useState(0)
 const [source,setSource]=useState('All sources')
 const filtered=turns.filter(t=>!range||Date.now()-t.created<range*86400000)
 const threads=[...new Set(filtered.map(t=>t.thread))].reverse()
 const [selected,setSelected]=useState('')
 const calls=filtered.flatMap(allUsage)
 const total=totals(calls)
 const rated=filtered.filter(t=>t.rating)
 const inferred=filtered.filter(t=>!t.rating&&t.inferred)
 const data=source==='All sources'?filtered:source==='Human'?rated:inferred
 const metrics=[
  {Icon:MessagesSquare,name:'Conversations',value:threads.length},
  {Icon:MessageCircle,name:'Questions',value:filtered.length},
  {Icon:ChartNoAxesCombined,name:'Tokens',value:(total.input+total.output).toLocaleString()},
  {Icon:Coins,name:'Est. cost',value:cost(total.cost)}
 ]
 return <div className="analytics">
  <header><button onClick={back} aria-label="Back to chat"><ArrowLeft/></button><h2>{admin?'Admin analytics':'My analytics'}</h2>
  <select value={range} aria-label="Time range" onChange={e=>setRange(+e.target.value)}><option value={0}>All time</option><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select>
  <button onClick={refresh} aria-label="Refresh analytics"><RefreshCw size={18}/></button></header>
  <div className="analyticsBody">
   <div className="metrics">{metrics.map(({name,value,Icon})=><article key={name}><Icon size={20}/><p>{name}</p><strong>{value}</strong></article>)}</div>
   {total.incomplete&&<p>Some calls have missing usage. Totals are partial.</p>}
   <div className="plots">
    <article><h3>Question types</h3>{!filtered.length&&<p>Send a message to see your first question.</p>}
     <Bars data={[...new Set(filtered.map(t=>t.reply.category))].map(c=>[c,filtered.filter(t=>t.reply.category===c).length])}/></article>
    <article><h3>Sentiment</h3><select aria-label="Filter sentiment by source" value={source} onChange={e=>setSource(e.target.value)}>{['All sources','Human','AI'].map(v=><option key={v}>{v}</option>)}</select>
     <Bars data={ratings.map(r=>[r,data.filter(t=>(t.rating||t.inferred)===r).length])}/></article>
    <article><h3>Feedback source</h3>
     <Bars data={[['Human',rated.length],['AI evaluated',inferred.length],['Pending',filtered.length-rated.length-inferred.length]]}/>
     <p>{rated.length?Math.round(rated.filter(t=>t.rating==='Happy').length*100/rated.length)+'% of human ratings are happy.':'Awaiting human ratings.'}</p></article>
   </div>
   <article><h3>Conversations</h3>
   {!threads.length&&<p>No conversations in this period.</p>}
   {threads.map(id=>{
    const rows=filtered.filter(t=>t.thread===id)
    const usage=totals(rows.flatMap(allUsage))
    return <section key={id} className="threadReport"><button onClick={()=>setSelected(selected===id?'':id)} aria-expanded={selected===id}><span>{rows[0].question||'Résumé review'}</span><small>{rows.length} {rows.length===1?'query':'queries'} · {usage.input+usage.output} tokens · {cost(usage.cost)}</small><ChevronDown size={16}/></button>
    {selected===id&&rows.map(t=><div key={t.id} className="detail"><b>{t.question||'Résumé upload'}</b><p>{t.reply.category} · {t.rating?'Human — '+t.rating:t.inferred?'AI evaluated — '+t.inferred:'Feedback pending'} · {new Date(t.created).toLocaleString()}</p><UsageReport turns={[t]}/></div>)}</section>
   })}
   </article>
  </div>
 </div>
}
