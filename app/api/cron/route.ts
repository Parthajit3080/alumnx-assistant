import {evaluateDue} from '../../../lib/model'
import {browserHistory} from '../../../lib/store'
export const maxDuration=60
export async function GET(request:Request){
  if(!process.env.CRON_SECRET||request.headers.get('authorization')!=='Bearer '+process.env.CRON_SECRET)return new Response(null,{status:403})
  if(!browserHistory)await evaluateDue()
  return Response.json({ok:true})
}
