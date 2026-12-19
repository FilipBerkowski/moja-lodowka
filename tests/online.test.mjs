import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createLocalD1} from '../scripts/local-d1.mjs'
import {authenticate} from '../scripts/auth.mjs'
test('Online email validation, signup and recovery use separate one-time codes and secure cookies',async t=>{
  const db=await createLocalD1(process.cwd())
  t.after(()=>db.close())
  const email='local-test@example.org'
  const password=randomUUID()
  const inbox=[]
  const options={online:true,sendCode:async(to,purpose,code)=>inbox.push({to,purpose,code})}
  async function submit(action,fields,status){
    const req=new Request('https://lodowka.filipberkowski.pl/auth/'+action,{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({email,...fields})})
    const res=await authenticate(req,db,action,options)
    assert.equal(res.status,status,action)
    if(res.ok)assert.deepEqual(await res.json(),{ok:true})
    return res
  }
  await submit('register',{password},400)
  await submit('code',{purpose:'register'},200)
  assert.equal(inbox.length,1)
  assert.equal(inbox[0].to,email)
  const code=inbox[0].code
  const created=await submit('register',{password,code},201)
  const flags=created.headers.get('set-cookie').split('; ').slice(1)
  for(const flag of ['Secure','HttpOnly','SameSite=Strict','Path=/'])assert.ok(flags.includes(flag))
  await submit('register',{password,code},400)
  const next=randomUUID()
  await submit('code',{purpose:'reset'},200)
  assert.equal(inbox[1].purpose,'reset')
  await submit('reset',{password:next,code:inbox[1].code},200)
  assert.equal((await db.prepare('select count(*) n from local_sessions').first()).n,0)
  await submit('login',{password:next},200)
  assert.equal((await db.prepare('select count(*) n from email_checks').first()).n,0)
})
