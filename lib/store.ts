import { cookies } from 'next/headers'
import { createClient } from '@supabase/supabase-js'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import type { Turn, Rating, Usage } from './types'
import knowledge from './knowledge.json'

const url=process.env.SUPABASE_URL
const service=process.env.SUPABASE_SERVICE_ROLE_KEY
const options={auth:{persistSession:false,autoRefreshToken:false}}
// Knowledge search can go live before the project permits guest sign-in.
const knowledgeDb=url && service ? createClient(url,service,options) : null
const searchOnly=process.env.SUPABASE_SEARCH_ONLY==='true' && !!knowledgeDb
export const cloud=searchOnly?null:knowledgeDb
export const browserHistory=Boolean((searchOnly||(!url && !service)) && process.env.VERCEL && process.env.GUEST_HISTORY_SECRET)
let local:DatabaseSync
function db(){
  if(!local){
    if(process.env.VERCEL) throw Error('Set up Supabase before deploying.')
    mkdirSync('.local',{recursive:true})
    local=new DatabaseSync('.local/chat.db')
    local.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS turns (
        id TEXT PRIMARY KEY, owner TEXT, thread TEXT, created INTEGER,
        payload TEXT, rating TEXT, inferred TEXT, inference_usage TEXT, claimed INTEGER
      ); CREATE INDEX IF NOT EXISTS owner_index ON turns(owner,thread,created)`)
  }
  return local
}
const cookieOpts={httpOnly:true,sameSite:'lax' as const,secure:!!process.env.VERCEL,path:'/',maxAge:60*60*24*60}
export async function session(credentials?:{email:string,password:string}){
  const jar=await cookies()
  const refresh=jar.get('ax-refresh')?.value
  if(!cloud || (!credentials&&!refresh)){
    if(!cloud&&((process.env.VERCEL && !browserHistory) || (!searchOnly && (url || service)))) throw Error('Incomplete database configuration')
    let token=jar.get('local-session')?.value
    if(!token){
      token=randomBytes(32).toString('hex')
      jar.set('local-session',token,cookieOpts)
    }
    return {owner:createHash('sha256').update(token).digest('hex'),admin:false,account:'',browserHistory:!!cloud||browserHistory}
  }
  const auth=createClient(url!,process.env.SUPABASE_PUBLISHABLE_KEY!,options).auth
  const access=jar.get('ax-access')?.value
  if(access && refresh && !credentials){
    const {data,error}=await auth.getUser(access)
    if(data.user) return identity(data.user)
    if(error && error.status && error.status>=500) throw error
  }
  const {data,error}=credentials ? await auth.signInWithPassword(credentials)
    : await auth.refreshSession({refresh_token:refresh!})
  if(error || !data.session) throw Error('Session unavailable')
  jar.set('ax-access',data.session.access_token,cookieOpts)
  jar.set('ax-refresh',data.session.refresh_token,cookieOpts)
  return identity(data.session.user)
}
function identity(user:{id:string;email?:string;email_confirmed_at?:string}){
  return {owner:user.id,admin:!!user.email_confirmed_at && !!user.email && user.email===process.env.ADMIN_EMAIL,account:user.email||'',browserHistory:false}
}
export async function logout(){
  const jar=await cookies()
  for(const name of ['ax-access','ax-refresh']) jar.delete(name)
}
type Row={id:string;thread:string;owner:string;created:number;payload:Turn|null;rating?:Rating;inferred?:Rating;inference_usage?:Usage[]}
export async function history(owner?:string, thread?:string, due=false):Promise<Turn[]>{
  let rows:Row[]
  const before=Date.now()-300000
  if(cloud){
    let q=cloud.from('turns').select('*').not('payload','is',null)
    if(owner) q=q.eq('owner',owner)
    if(thread) q=q.eq('thread',thread)
    if(due) q=q.is('rating',null).is('inferred',null).lt('created',before)
    const {data,error}=await q.order('created',{ascending:false}).limit(due?10:1000)
    if(error) throw error
    rows=data as Row[]
  }else{
    const sql='SELECT * FROM turns WHERE payload IS NOT NULL'+(owner?' AND owner=?':'')+
      (thread?' AND thread=?':'')+(due?' AND rating IS NULL AND inferred IS NULL AND created<?':'')+
      ' ORDER BY created DESC LIMIT '+(due?10:1000)
    const args=[...owner?[owner]:[],...thread?[thread]:[],...due?[before]:[]]
    rows=db().prepare(sql).all(...args).map(r=>({...r,payload:JSON.parse(String(r.payload)),inference_usage:JSON.parse(String(r.inference_usage))}) as Row)
  }
  return rows.reverse().map(r=>({...r.payload!,rating:r.rating,inferred:r.inferred,inferenceUsage:r.inference_usage,...(due?{owner:r.owner}:{})}))
}
export async function reserve(owner:string,id:string,thread:string,created:number){
  if(cloud){
    const {error}=await cloud.from('turns').insert({owner,id,thread,created})
    if(error && error.code!=='23505') throw error
    return !error
  }
  return !!db().prepare('INSERT OR IGNORE INTO turns(owner,id,thread,created) VALUES (?,?,?,?)').run(owner,id,thread,created).changes
}
export async function save(owner:string,turn:Turn){
  if(cloud){
    const {error}=await cloud.from('turns').update({payload:turn}).eq('id',turn.id).eq('owner',owner)
    if(error)throw error
  }else db().prepare('UPDATE turns SET payload=? WHERE id=? AND owner=?').run(JSON.stringify(turn),turn.id,owner)
}
export async function rate(owner:string,id:string,rating:Rating){
  if(cloud){
    const {error}=await cloud.from('turns').update({rating}).eq('id',id).eq('owner',owner).select('id').single()
    if(error)throw error
  }else if(!db().prepare('UPDATE turns SET rating=? WHERE id=? AND owner=?').run(rating,id,owner).changes)throw Error('Unknown reply')
}
export async function claim(id:string){
  const now=Date.now(),stale=now-90000
  if(cloud){
    const {data,error}=await cloud.from('turns').update({claimed:now}).eq('id',id).is('inferred',null).is('rating',null).or('claimed.is.null,claimed.lt.'+stale).select('id')
    if(error)throw error
    return !!data.length
  }
  return !!db().prepare('UPDATE turns SET claimed=? WHERE id=? AND rating IS NULL AND inferred IS NULL AND (claimed IS NULL OR claimed<?)').run(now,id,stale).changes
}
export async function infer(id:string,inferred:Rating|null,usage:Usage[]){
  if(cloud){
    const {error}=await cloud.from('turns').update({inferred,inference_usage:usage}).eq('id',id)
    if(error)throw error
  }else db().prepare('UPDATE turns SET inferred=?,inference_usage=? WHERE id=?').run(inferred,JSON.stringify(usage),id)
}
let seeded=false
export async function search(words:string[]){
  if(!knowledgeDb || !words.length)return []
  if(!seeded){
    const {error}=await knowledgeDb.from('kb').upsert(knowledge.map(({id,title,body})=>({id,title,body})))
    if(error)throw error
    seeded=true
  }
  const {data,error}=await knowledgeDb.rpc('lookup_kb',{words:words.join(' OR ')})
  if(error) throw error
  return (data as {id:number}[]).map(r=>r.id)
}
