export type Rating = 'Happy' | 'Neutral' | 'Not happy'
export type Usage = {
  id:string; stage:string; model:string; version:string
  input:number|null; output:number|null; cost:number|null
}
export type Job = {
  title:string; company:string; location:string; url:string
  score?:number; matches:string[]; gaps:string[]; reason:string
}
export type Source = { section:string; title:string; excerpt:string }
export type Reply = {
  text:string; category:string; topic?:string; jobs?:Job[]; sources?:Source[]
  sample?:boolean; local?:boolean; skills?:string[]; retry?:boolean; role?:string; filters?:string[]
}
export type Turn = {
  gateway?:boolean
  id:string; thread:string; created:number; question:string; file?:string
  reply:Reply; usage:Usage[]; rating?:Rating; inferred?:Rating; inferenceUsage?:Usage[]
}
export const ratings:Rating[]=['Happy','Neutral','Not happy']
export const allUsage=(turn:Turn)=>[...turn.usage,...turn.inferenceUsage||[]]
export function totals(calls:Usage[]) {
  return {
    input:calls.reduce((a,b)=>a+(b.input??0),0),
    output:calls.reduce((a,b)=>a+(b.output??0),0),
    cost:calls.reduce((a,b)=>a+(b.cost??0),0),
    incomplete:calls.some(c=>c.cost===null)
  }
}
export const knowledgeURL='https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84'
