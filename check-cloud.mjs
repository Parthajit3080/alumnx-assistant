// Run with Node 24 and a deployed app URL. Uses two disposable guest sessions.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const url = new URL('/api/chat', process.argv[2])
async function guest() {
  const res = await fetch(url)
  assert.equal(res.status, 200)
  const state = await res.json()
  assert.ok(state.cloud && !state.browserHistory && !state.admin)
  const cookie = res.headers.getSetCookie().map(s => s.split(';')[0]).join('; ')
  assert.ok(cookie.includes('ax-access='))
  return async (fields, admin = false) => {
    const body = fields ? new FormData() : undefined
    if (fields) for (const [k,v] of Object.entries(fields)) body.set(k,v)
    const res = await fetch(admin ? url.href+'?admin=1' : url, {
      method: fields ? 'POST' : 'GET', headers: {cookie}, body
    })
    return {status:res.status, data:await res.json()}
  }
}
const a = await guest()
const b = await guest()
const id = randomUUID()
const message = {action:'chat', id, thread:randomUUID(), question:'When are AI FDE Accelerator live classes?'}
const first = await a(message)
assert.equal(first.status,200)
assert.ok(first.data.reply.sources?.length)
assert.ok(first.data.reply.text.includes('IST'))
assert.equal((await a(message)).data.id,id)
assert.equal((await a({action:'rate',id,rating:'Happy'})).status,200)
const {turns} = (await a()).data
assert.equal(turns.length,1)
assert.equal(turns[0].id,id)
assert.equal(turns[0].rating,'Happy')
assert.equal((await b()).data.turns.length,0)
assert.equal((await b(undefined,true)).status,403)
console.log('Cloud chat, cited answer, duplicate protection, reload, feedback and guest isolation passed.')
