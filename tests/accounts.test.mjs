import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeServer } from '../scripts/dev-server.mjs'

const password=randomUUID()
const email='demo@example.org'
async function local(t,file){
  const server=await makeServer(file)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const stop=async()=>{
    if(!server.listening)return
    const closed=once(server,'close')
    server.close()
    await closed
  }
  t.after(stop)
  function client(){
    let cookie=''
    return async (path,body,status=200)=>{
      const r=await fetch(origin+path,{
        method:body?'POST':'GET',headers:{origin,cookie,'content-type':'application/json'},
        body:JSON.stringify(body)
      })
      assert.equal(r.status,status,path)
      const value=r.headers.get('set-cookie')
      if(value){
        assert.match(value,/HttpOnly/)
        assert.match(value,/SameSite=Strict/)
        cookie=value.split(';')[0]
      }
      return r.headers.get('content-type').includes('json')?r.json():r.text()
    }
  }
  return {client,stop}
}
test('Public login form and registration validation',async t=>{
  const c=(await local(t)).client()
  const page=await c('/')
  assert.match(page,/authForm/)
  assert.doesNotMatch(page,/ChatGPT/i)
  await c('/api/data',undefined,401)
  await c('/auth/register',{email:'abc',password},400)
  await c('/auth/register',{email,password:'krótkie'},400)
})
test('Registration, normalized email, login, logout and no duplicate accounts',async t=>{
  const c=(await local(t)).client()
  await c('/auth/register',{email:email.toUpperCase(),password},201)
  const data=await c('/api/data')
  assert.equal(data.email,email)
  assert.equal(data.study.admin,false)
  await c('/auth/logout',{})
  await c('/api/data',undefined,401)
  await c('/auth/register',{email,password},409)
  await c('/auth/login',{email,password:'inna fraza testowa'},401)
  await c('/auth/login',{email,password})
  assert.equal((await c('/api/data')).scope,data.scope)
})
test('Private inventories and shopping lists, then shared by invitation',async t=>{
  const {client}=await local(t)
  const a=client(),b=client()
  await a('/auth/register',{email,password},201)
  await b('/auth/register',{email:'guest@example.org',password:randomUUID()},201)
  await a('/api/save',{name:'Kefir',expiry_date:'2030-10-10',expiry_type:'use_by'})
  await a('/api/shop',{names:'Masło'})
  const own=await b('/api/data')
  assert.deepEqual(own.products,[])
  assert.deepEqual(own.shopping,[])
  assert.deepEqual(own.catalog,[])
  const {code}=await a('/api/family',{action:'create'})
  await b('/api/family',{action:'accept',code,alias:'Gość'})
  const shared=await b('/api/data')
  assert.equal(shared.products[0].name,'Kefir')
  assert.equal(shared.shopping[0].name,'Masło')
  await b('/api/family',{action:'switch',ref:'home'})
  assert.deepEqual((await b('/api/data')).products,[])
})
test('Registration and private views never return password material',async t=>{
  const c=(await local(t)).client()
  const result=await c('/auth/register',{email,password},201)
  assert.deepEqual(result,{ok:true})
  for(const path of ['/','/api/data','/api/stats']){
    const body=JSON.stringify(await c(path))
    assert.ok(!body.includes(password))
    assert.doesNotMatch(body,/"(?:salt|password_hash|digest|password|local_sessions)"\s*:/i)
  }
})
test('Typed request fields, unique names and scoped writes preserve stored data',async t=>{
  const c=(await local(t)).client()
  await c('/auth/register',{email,password},201)
  const data=await c('/api/data')
  const entry={name:"Ser d'Auvergne",expiry_date:'2030-10-10',expiry_type:'use_by'}
  await c('/api/save',{...entry,scope:data.scope})
  await c('/api/save',{...entry,quantity:['2']},400)
  await c('/api/save',{...entry,price:'1.234'},400)
  await c('/api/save',{...entry,unexpected:'x'},400)
  await c('/api/hour',{hour:'10'},400)
  await c('/api/shop',{names:'Masło',scope:'0'.repeat(64)},409)
  const saved=await c('/api/data')
  assert.equal(saved.products.length,1)
  assert.equal(saved.products[0].name,entry.name)
  assert.equal(saved.shopping.length,0)
  const {readObject}=await import('../worker/input.js')
  assert.equal(await readObject({text:async()=>'{"hour":1,"hour":2}'}),null)
  const quoted={names:'Ser "Danie": 200 g'}
  assert.deepEqual(await readObject({text:async()=>JSON.stringify(quoted)}),quoted)
})
test('Signing out on all devices ends only this account’s sessions',async t=>{
  const {client}=await local(t)
  const first=client(),second=client(),other=client()
  await first('/auth/register',{email,password},201)
  await second('/auth/login',{email,password})
  await other('/auth/register',{email:'independent@example.org',password:randomUUID()},201)
  await first('/auth/logout-all',{})
  await first('/api/data',undefined,401)
  await second('/api/data',undefined,401)
  assert.equal((await other('/api/data')).email,'independent@example.org')
})
test('SQLite persists account and inventory across a server restart',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'lodowka-test-'))
  const file=join(dir,'test.sqlite')
  const first=await local(t,file)
  const a=first.client()
  await a('/auth/register',{email,password},201)
  await a('/api/save',{name:'Ser',expiry_date:'2030-11-11',expiry_type:'best_before'})
  await first.stop()
  const second=await local(t,file)
  const b=second.client()
  await b('/auth/login',{email,password})
  assert.equal((await b('/api/data')).products[0].name,'Ser')
  await second.stop()
  await rm(dir,{recursive:true})
})
