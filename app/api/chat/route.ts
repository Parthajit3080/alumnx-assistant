import {NextRequest,NextResponse,after} from 'next/server'
import {z} from 'zod'
import {cloud,history,session,reserve,save,rate,logout} from '../../../lib/store'
import {respond} from '../../../lib/agent'
import {enabled,evaluateDue} from '../../../lib/model'
import {liveJobs} from '../../../lib/jobs'
import {ratings,type Turn,type Usage} from '../../../lib/types'

export const runtime='nodejs'
export const maxDuration=60
function failure(message:string,status=400){return NextResponse.json({error:message},{status})}
export async function GET(req:NextRequest){
  try{
    const user=await session()
    const admin=req.nextUrl.searchParams.has('admin')
    if(admin&&!user.admin)return failure('Administrator access required.',403)
    const turns=await history(admin?undefined:user.owner)
    if(enabled)after(async()=>{await evaluateDue(user.owner).catch(()=>{})})
    return NextResponse.json({turns,account:user.account,admin:user.admin,cloud:!!cloud,enabled,liveJobs},{headers:{'Cache-Control':'private, no-store'}})
  }catch{return failure('Unable to load this session. Check database access or sign in again.',503)}
}
export async function POST(req:NextRequest){
  const origin=req.headers.get('origin')
  if(origin&&new URL(origin).host!==req.headers.get('host'))return failure('Invalid origin.',403)
  if(Number(req.headers.get('content-length'))>4100000)return failure('Upload a file under 4 MB.',413)
  try{
    const form=await req.formData()
    const action=form.get('action')
    if(action==='logout'){await logout();return NextResponse.json({ok:true})}
    if(action==='login'){
      if(!cloud)return failure('Account login requires Supabase.')
      try{await session({email:String(form.get('email')),password:String(form.get('password'))})}
      catch{return failure('Check your email and password.',401)}
      return NextResponse.json({ok:true})
    }
    const {owner}=await session()
    const id=z.string().uuid().parse(form.get('id'))
    if(action==='rate'){
      await rate(owner,id,z.enum(ratings).parse(form.get('rating')))
      return NextResponse.json({ok:true})
    }
    const thread=z.string().uuid().parse(form.get('thread'))
    const file=form.get('file')
    const attachment=file instanceof File?file:null
    const question=String(form.get('question')||'').trim()
    if(!question&&!attachment||question.length>3000)return failure('Enter a message up to 3,000 characters.')
    if(attachment&&attachment.size>4000000)return failure('Choose a file up to 4 MB.')
    if (enabled && /[\w.+-]+@[\w.-]+\.\w+|(?:\d[\s()+.-]*){10}/.test(question))
      return failure('Please remove personal contact details from your message.')
    const recent=await history(owner)
    const turns=recent.filter(t=>t.thread===thread)
    const created=Date.now()
    if(recent.filter(t=>created-t.created<60000).length>=15)return failure('Please wait a minute before sending another message.',429)
    if(!await reserve(owner,id,thread,created)){
      const prior=turns.find(t=>t.id===id)
      return prior?NextResponse.json(prior):failure('This request is already processing. Refresh to see the result.',409)
    }
    const usage:Usage[]=[]
    let reply
    try{reply=await respond(question,attachment,turns,usage)}
    catch{reply={category:'Other',text:'I couldn’t complete that request. Please try again.',retry:true}}
    const turn:Turn={id,thread,created,question,file:attachment?'Résumé.'+attachment.name.split('.').pop()?.slice(0,5):undefined,reply,usage}
    await save(owner,turn)
    return NextResponse.json(turn)
  }catch(error){return failure(error instanceof z.ZodError?'Check your input.':'Could not save this request. Please try again.',503)}
}
