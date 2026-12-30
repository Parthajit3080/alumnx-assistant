import {evaluateDue} from '../../../lib/model'
export const maxDuration=60
export async function GET(request:Request){
  if(!process.env.CRON_SECRET||request.headers.get('authorization')!=='Bearer '+process.env.CRON_SECRET)return new Response(null,{status:403})
  await evaluateDue()
  return Response.json({ok:true})
}
