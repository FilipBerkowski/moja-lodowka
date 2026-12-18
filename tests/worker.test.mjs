import test from 'node:test'
import assert from 'node:assert/strict'
import {createLocalD1} from '../scripts/local-d1.mjs'
import {slot} from '../worker/slot.js'
import worker from '../dist/server/index.js'
const DB=await createLocalD1(process.cwd()),env={DB,HOUSEHOLD:'["a@example.org","b@example.org"]'}
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date())
const date=n=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10)
async function call(path,body,uid='a',status=200){
 const headers={'content-type':'application/json'}
 if(uid){headers['oai-authenticated-user-id']=uid;headers['oai-authenticated-user-email']=uid+'@example.org'}
 const r=await worker.fetch(new Request('https://example.test/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body)}),env)
 assert.equal(r.status,status,path)
 return r.headers.get('content-type').includes('json')?r.json():r.arrayBuffer()
}
const save=(n,more={})=>call('api/save',{name:'Jogurt '+n,expiry_type:'use_by',expiry_date:date(n),...more})
const check=async dry=>(await call('mcp',{id:1,method:'tools/call',params:{name:'run_daily_check',arguments:{dry_run:dry}}})).result.structuredContent
test('private site, icons, app, scanner and SW',async()=>{
 await call('api/data',undefined,'',401)
 for(const path of ['','192.png','512.png','sw.js','app.js','scan.js','manifest.webmanifest'])await call(path)
})
test('Safari: anonymous landing, manifest, login and access restrictions',async()=>{
 const decode=b=>new TextDecoder().decode(b)
 const page=decode(await call('',undefined,''))
 assert.match(page,/href="\/signin-with-chatgpt\?return_to=%2F"/)
 assert.doesNotMatch(page,/app\.js/)
 assert.match(decode(await call('?due=1',undefined,'')),/return_to=%2F%3Fdue%3D1/)
 assert.match(decode(await call('index.html',undefined,'unknown')),/app\.js/)
 assert.match(decode(await call('',undefined,'b')),/app\.js/)
 await call('manifest.webmanifest',undefined,'')
 await call('180.png',undefined,'')
 const newUser='first-time'
 const other='second-user'
 const first=await call('api/data',undefined,newUser)
 assert.equal(first.shared,false)
 assert.deepEqual(first.products,[])
 await call('api/shop',{names:'Mleko'},newUser)
 await call('api/save',{name:'Jogurt',expiry_date:date(8),expiry_type:'use_by'},newUser)
 const stock=await call('api/data',undefined,newUser)
 assert.equal(stock.shopping[0].name,'Mleko')
 assert.equal(stock.products[0].name,'Jogurt')
 for(const user of [other,'a']){
  const separate=await call('api/data',undefined,user)
  assert.deepEqual(separate.shopping,[])
  assert.deepEqual(separate.products,[])
  assert.deepEqual(separate.catalog,[])
 }
 const noEmail=await worker.fetch(new Request('https://example.test/api/data',{headers:{'oai-authenticated-user-id':newUser}}),env)
 assert.equal((await noEmail.json()).products[0].name,'Jogurt')
 const admin=await call('mcp',{id:1,method:'tools/call',params:{name:'run_daily_check',arguments:{dry_run:true}}},newUser)
 assert.equal(admin.result.isError,true)
 await call('api/status',{id:stock.products[0].id,action:'delete'},newUser)
 await call('api/data',undefined,'',401)
})
test('invalid input',async()=>{
 await call('api/save',{name:'X',expiry_date:'2027-02-29',expiry_type:'use_by'},'a',400)
 await call('api/lookup/3017620422002',undefined,'a',400)
})
test('shared stock, personal rooms, dates, catalogue, thumbnails',async()=>{
 await save(7,{opened:day,days:1,code:'3017620422003',jpeg:'/9j/AAAA',quantity:'2 szt.'})
 for(const n of [3,0,2,-1])await save(n)
 const data=await call('api/data',undefined,'b')
 assert.deepEqual(data.products.map(p=>p.due),[-1,0,1,2,3].map(date))
 assert.equal((await call('api/data',undefined,'c')).products.length,0)
 const i=await call('api/lookup/3017620422003')
 assert.equal(i.source,'local')
 await call(i.image.slice(1))
 await call(i.image.slice(1),undefined,'c',404)
 const id=data.products[0].id
 await call('api/status',{id,action:'delete'},'c',400)
 await save(-1,{id,name:'Mleko'})
 await call('api/status',{id,action:'buy'})
 assert.equal((await call('api/data')).shopping[0].name,'Mleko')
 await call('api/status',{id,action:'restore'})
 await call('api/status',{id,action:'delete'})
 await call('api/shop',{names:'Masło\nJajka'})
 assert.equal((await call('api/data')).shopping.length,3)
 await call('api/favorite',{code:'3017620422003'})
 assert.equal((await call('api/data')).catalog[0].favorite,1)
 const prev=globalThis.fetch
 globalThis.fetch=async()=>Response.json({product:{product_name:'Example'}})
 try{assert.equal((await check(true)).matched,3)}finally{globalThis.fetch=prev}
})
test('encrypted push, daily deduplication, opt-out and no cross-room notifications',async()=>{
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
 const keys={auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),p256dh:Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url')}
 const endpoint='https://web.push.apple.com/test'
 await call('api/hour',{hour:slot().hour})
 await call('api/push',{endpoint,keys,action:'on'})
 await call('api/push',{endpoint:'https://fcm.googleapis.com/c',keys,action:'on'},'c')
 let sent=0
 const prev=globalThis.fetch
 globalThis.fetch=async(url,init)=>{
  if(String(url).includes('openfoodfacts.org'))return Response.json({product:{product_name:'Example'}})
  assert.equal(url,endpoint)
  assert.equal(init.redirect,'manual')
  assert.equal(new Headers(init.headers).get('urgency'),'high')
  assert.equal(new Headers(init.headers).get('content-encoding'),'aes128gcm')
  assert.ok(init.body.byteLength>100)
  sent++;return new Response('',{status:201})
 }
 try{
  assert.equal((await check(true)).pushCheck.prepared,true)
  assert.equal(sent,0)
  await call('api/push',{endpoint,action:'test'},'b',400)
  await call('api/push',{endpoint,action:'test',testId:crypto.randomUUID()})
  assert.equal(sent,1)
  assert.equal((await check(false)).push.sent,1)
  assert.equal((await check(false)).push.alreadySent,1)
  assert.equal(sent,2)
  for(const [status,pattern] of [[307,/307/],[429,/Za dużo/]]){
   globalThis.fetch=async()=>new Response(null,{status})
   assert.match((await call('api/push',{endpoint,action:'test'},'a',400)).error,pattern)
  }
  globalThis.fetch=async()=>{throw Error('offline')}
  assert.match((await call('api/push',{endpoint,action:'test'},'a',400)).error,/połączyć/)
  globalThis.fetch=async()=>new Response(null,{status:410})
  assert.match((await call('api/push',{endpoint,action:'test'},'a',400)).error,/wygasła/)
  assert.equal((await call('api/push',{endpoint,action:'state'})).expired,true)
  await call('api/push',{endpoint,action:'off'})
  assert.equal((await call('api/push',{endpoint,action:'state'})).active,false)
 }finally{globalThis.fetch=prev}
})
import {dashboard} from '../ui/stats.js'
import {workbook} from '../ui/excel.js'
import {localDay} from '../worker/stats.js'
import {suggest} from '../ui/labels.js'
const study=(uid,action,extra={},status=200)=>call('api/study',{action,...extra},uid,status)
const food=(uid,extra={})=>call('api/save',{name:'Prywatny produkt',expiry_date:date(0),expiry_type:'use_by',category:'Owoce',...extra},uid)
const stats=uid=>call('api/stats',undefined,uid)
const products=async uid=>(await call('api/data',undefined,uid)).products
test('local dates, private charts, price coverage, disposal, corrections, receipt, baseline and Excel',async()=>{
 for(const file of ['stats.js','labels.js','excel.js'])await call(file,undefined,'')
 assert.equal(localDay('2026-03-31T22:35:00Z'),'2026-04-01')
 assert.equal(suggest('Banan'),'Owoce')
 const u='solo'
 for(let i=0;i<2;i++)await study(u,'visit')
 await study(u,'baseline',{items:2,cents:420})
 await food(u,{price:'7,45'})
 const id=(await products(u))[0].id
 const change=(action,reason)=>call('api/status',{id,action,reason},u)
 await change('waste','Zepsuło się')
 await food(u)
 const other=(await products(u)).find(p=>p.id!==id)
 await call('api/status',{action:'waste',id:other.id},u)
 const r=await stats(u),v=r.total
 assert.deepEqual([v.days,v.added,v.waste,v.used,v.priced,v.cents],[1,2,2,0,1,745])
 assert.equal(v.categories.Owoce,2)
 assert.equal(v.reasons['Zepsuło się'],1)
 assert.equal(r.series[day.slice(0,7)].waste,2)
 assert.equal(r.comparison.after.cents,745)
 assert.equal((await stats('outsider')).total.added,0)
 const page=dashboard(r,await call('api/data',undefined,u),'')
 assert.match(page,/7,45/);assert.match(page,/Cena podana dla 1 z 2/)
 assert.ok((await workbook(r).arrayBuffer()).byteLength>1000)
 await change('restore')
 const key=crypto.randomUUID()
 await DB.prepare('INSERT INTO push_receipts(id,house,items,sent) VALUES(?,?,?,?)').bind(key,'user:'+u,JSON.stringify([id]),new Date().toISOString()).run()
 await call('api/receipt',{receipt:key},'outsider')
 assert.equal((await DB.prepare('SELECT shown FROM push_receipts WHERE id=?').bind(key).first()).shown,null)
 await call('api/receipt',{receipt:key},u)
 await change('used')
 const final=(await stats(u)).total
 assert.deepEqual([final.waste,final.used,final.onTime,final.afterPush,final.cents],[1,1,1,1,0])
 await change('restore');await change('used')
 assert.equal((await stats(u)).total.afterPush,0)
 await change('delete')
 assert.equal((await stats(u)).total.added,1)
 await study(u,'clearBaseline')
 assert.equal((await stats(u)).comparison,null)
})
test('administrator only, consent boundaries, withdrawal, survey and small groups',async()=>{
 env.STATS_OWNER='a@example.org'
 const group=()=>call('api/group')
 await call('api/group',undefined,'b',404)
 await call('api/group',undefined,'',401)
 await study('a','join')
 assert.equal((await call('api/data')).study.since,null)
 await study('b','join')
 assert.equal((await call('api/data')).study.since,day)
 await study('b','leave')
 for(const user of ['one','two','three']){
  await food(user)
  await DB.prepare('UPDATE products SET created_at=? WHERE house=?').bind('2024-01-01T12:00:00Z','user:'+user).run()
  await study(user,'join')
  await study(user,'rate',{rating:5},400)
  await DB.prepare('UPDATE study SET first_day=? WHERE house=?').bind(date(-30),'user:'+user).run()
  assert.equal((await call('api/data',undefined,user)).study.ask,true)
  await study(user,'rate',{rating:4})
  await food(user,{name:'Tajne',price:'12.20'})
  const id=(await products(user)).find(x=>x.name==='Tajne').id
  await call('api/status',{action:'waste',id,reason:user==='one'?'Za duży zakup':'Zepsuło się'},user)
  if(user!=='three')assert.equal((await group()).locked,true)
 }
 const r=await group()
 assert.equal(r.total.homes,3);assert.equal(r.total.added,3)
 assert.equal(r.total.cents,3660);assert.deepEqual(r.total.reasons,{})
 assert.deepEqual(r.total.categories,{Owoce:3})
 assert.deepEqual(r.survey,{n:3,mean:4})
 assert.doesNotMatch(JSON.stringify(r),/Tajne|example.org|user:|Prywatny/)
 await study('two','leave')
 assert.equal((await group()).locked,true)
 assert.equal((await stats('two')).total.waste,1)
 assert.equal((await call('api/data',undefined,'two')).study.rating,0)
})
import {inventory} from '../ui/inventory.js'
test('fridge groups by food category and matches only compatible quantities',async()=>{
 const entries=['500 g','1 kg','200 ml',null,'2 opak.'].map(quantity=>({name:'Jogurt',quantity,info:{}}))
 entries.push({name:'Chleb',quantity:'2',info:{place:'Zamrażarka'}},{name:'Masło',info:{},consumed_at:day})
 const shelf=inventory(entries,'Lodówka')
 assert.equal(shelf.length,1)
 assert.equal(shelf[0].cat,'Nabiał i jaja')
 assert.equal(shelf[0].rows[0].amount,'1,5 kg + 200 ml + 2 opak. + 1 bez ilości')
 assert.equal(inventory(entries,'Wszystko').length,2)
 assert.equal(inventory(entries,'Zamrażarka')[0].rows[0].amount,'2 szt.')
 await call('inventory.js',undefined,'')
})
test('multiple devices, refresh, temporary errors, expiry, no duplicate pushes',async()=>{
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
 const keys={auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),p256dh:Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url')}
 const urls=['https://web.push.apple.com/one','https://fcm.googleapis.com/two','https://web.push.apple.com/expired','https://web.push.apple.com/rotated']
 const device=crypto.randomUUID()
 const act=(i,action,uid='phones')=>call('api/push',{endpoint:urls[i],keys,action,device:i===1||i===2?null:device},uid)
 await food('phones')
 await call('api/hour',{hour:slot().hour},'phones')
 for(const i of [0,1,2])await act(i,'on')
 assert.equal((await act(3,'sync','other')).active,false)
 assert.equal((await act(3,'sync')).active,true)
 assert.equal((await act(0,'state')).active,false)
 const prev=globalThis.fetch,counts=[0,0,0,0]
 globalThis.fetch=async url=>{
  const n=urls.indexOf(url)
  counts[n]++
  return new Response(null,{status:n===2?410:n===1&&counts[n]===1?503:n===3&&counts[n]===1?429:201})
 }
 try{
  const first=(await check(false)).push
  assert.deepEqual([first.sent,first.failed,first.expired],[1,1,1])
  assert.equal((await act(2,'state')).expired,true)
  assert.equal((await act(1,'state')).last.status,201)
  const second=await check(false)
  assert.deepEqual([second.push.sent,second.push.alreadySent,second.push.failed],[1,1,0])
  assert.ok(second.checked)
  assert.deepEqual(counts,[0,2,1,2])
  await act(3,'off')
  assert.equal((await act(0,'sync')).active,false)
  assert.equal((await act(1,'state')).active,true)
 }finally{globalThis.fetch=prev}
})
const family=(uid,action,args={},status=200)=>call('api/family',{action,...args},uid,status)
const info=uid=>call('api/data',undefined,uid)
test('family invitation, guest access, switching and household consent',async()=>{
 const owner='host',guest='familyGuest'
 await food(owner,{name:'Mleko'})
 await food(guest,{name:'Chleb'})
 await study(owner,'join')
 const prior=await info(guest)
 const first=await family(owner,'create')
 await family(owner,'cancel')
 await family(guest,'accept',{code:first.code,alias:'Iga'},400)
 const {code}=await family(owner,'create')
 const accept={code,alias:'Iga'}
 await family(owner,'accept',accept,400)
 await family(guest,'accept',accept)
 await family('stranger','accept',accept,400)
 const host=await info(owner),g=await info(guest)
 assert.equal(host.family.count,2)
 assert.equal(host.study.since,null)
 assert.equal(g.family.active,true)
 assert.equal(g.products[0].name,'Mleko')
 assert.equal(g.products.length,1)
 assert.equal(g.study.joined,false)
 await study(guest,'join')
 assert.equal((await info(owner)).study.since,day)
 await family(guest,'create',{},400)
 await call('api/shop',{names:'Nie ten dom',scope:prior.scope},guest,409)
 await call('api/shop',{names:'Jajka',scope:g.scope},guest)
 const item=(await info(owner)).shopping[0]
 for(const who of [owner,guest])await call('api/shop',{id:item.id,done:true},who)
 assert.equal((await info(guest)).shopping[0].done,1)
 await family(guest,'switch',{active:false})
 assert.equal((await info(guest)).products[0].name,'Chleb')
 assert.equal((await info(guest)).shopping.length,0)
 await family(guest,'switch',{active:true})
 await family('stranger','remove',{ref:host.family.members[0].ref},400)
 await family(owner,'remove',{ref:host.family.members[0].ref})
 assert.equal((await info(guest)).family.linked,false)
 assert.equal((await info(guest)).products[0].name,'Chleb')
 await call('api/shop',{names:'Próba',scope:g.scope},guest,409)
 assert.equal((await info(owner)).family.count,1)
 const second=await family('a','create')
 await family(guest,'accept',{code:second.code,alias:'Iga'})
 assert.equal((await info(guest)).family.count,3)
 assert.equal((await info(guest)).study.admin,false)
 await family(guest,'leave')
 assert.equal((await info(guest)).family.active,false)
})
test('Warsaw hours, spring gap and autumn repeat',()=>{
 assert.equal(slot(Date.parse('2026-07-07T06:00:00Z')).hour,8)
 assert.equal(slot(Date.parse('2026-12-07T07:00:00Z')).hour,8)
 assert.deepEqual(slot(Date.parse('2026-03-29T01:00:00Z')).hours,[2,3])
 for(const z of ['00','01'])assert.equal(slot(Date.parse('2026-10-25T'+z+':00:00Z')).hour,2)
 assert.equal(slot(Date.parse('2026-12-07T22:58:00Z')).date,'2026-12-08')
})
test('separate hours per family member, notifications follow active house only',async()=>{
 const owner='clock-owner',guest='clock-guest'
 assert.equal((await info(owner)).hour,8)
 await call('api/hour',{hour:24},owner,400)
 const hour=slot().hour,later=(hour+4)%24
 await call('api/hour',{hour},owner)
 await call('api/hour',{hour:later},guest)
 await food(owner,{expiry_date:slot().date})
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
 const keys={auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),p256dh:Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url')}
 const urls=[owner,guest].map(u=>'https://web.push.apple.com/'+u)
 for(const [i,user] of [owner,guest].entries())await call('api/push',{endpoint:urls[i],keys,action:'on'},user)
 await family(guest,'accept',{code:(await family(owner,'create')).code,alias:'K'})
 assert.equal((await info(guest)).hour,later)
 assert.equal((await info(owner)).hour,hour)
 const prev=globalThis.fetch,requests=[]
 globalThis.fetch=async url=>{if(urls.includes(url))requests.push(url);return new Response(null,{status:201})}
 try{
  await check(false)
  assert.deepEqual(requests,[urls[0]])
  await call('api/hour',{hour},guest)
  await check(false);await check(false)
  assert.deepEqual(requests,urls)
  await family(guest,'leave')
  const state=await call('api/push',{endpoint:urls[1],action:'state'},guest)
  assert.equal(state.active,true)
  assert.equal(state.last,null)
 }finally{globalThis.fetch=prev}
})
test('admin access, chat preview, consent, single-device test, receipts and opt-out',async()=>{
 env.STATS_OWNER='a@example.org'
 const u='tester',endpoint='https://web.push.apple.com/admin-device'
 const command=async (uid,name,args={})=>(await call('mcp',{id:4,method:'tools/call',params:{name,arguments:args}},uid)).result
 await call('admin.js',undefined,'')
 await call('api/admin',undefined,'',401)
 await call('api/admin',undefined,'b',404)
 await call('api/admin',{confirm:true},u,404)
 assert.equal((await command('b','list_fridge_users')).isError,true)
 assert.equal((await command('b','send_fridge_test',{confirm:true})).isError,true)
 const prev=globalThis.fetch,requests=[]
 globalThis.fetch=async url=>{requests.push(url);return new Response(null,{status:201})}
 try{
  const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
  const keys={auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),p256dh:Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url')}
  for(const ep of [endpoint,'https://fcm.googleapis.com/admin-device'])await call('api/push',{endpoint:ep,keys,action:'on'},u)
  const account=(await info(u)).profile.code
  const get=async()=>((await command('a','list_fridge_users')).structuredContent.users).find(x=>x.code===account)
  assert.equal((await get()).last,null)
  await call('api/activity',{action:'visit'},u)
  const preview=await command('a','send_fridge_test',{account})
  assert.equal(preview.structuredContent.allowed,false)
  await call('api/admin',{account,confirm:true},'a',400)
  const profile=allow=>call('api/activity',{action:'profile',label:'Ada',allow},u)
  await profile(true)
  const user=await get()
  assert.equal(user.active,true)
  assert.equal(user.label,'Ada')
  assert.equal(user.days7,1)
  assert.equal(user.days30,1)
  assert.equal(user.devices.length,2)
  assert.doesNotMatch(JSON.stringify(user),/push.apple|googleapis|keys_json|example.org|user:|tester/)
  const device=user.devices.find(d=>d.service==='Apple').code
  const one=await command('a','send_fridge_test',{account,device})
  assert.equal(one.structuredContent.devices,1)
  assert.equal(requests.length,0)
  const sent=await command('a','send_fridge_test',{account,device,confirm:true})
  assert.equal(sent.structuredContent.accepted,1)
  assert.deepEqual(requests,[endpoint])
  await call('api/admin',{account,confirm:true},'a',400)
  const id=(await DB.prepare('SELECT id FROM admin_tests WHERE uid=?').bind(u).first()).id
  await call('api/test-shown',{id:crypto.randomUUID()},'')
  assert.equal((await get()).lastTest.shown,null)
  await call('api/test-shown',{id},'')
  assert.ok((await get()).lastTest.shown)
  await DB.prepare('UPDATE account_activity SET last_test=NULL WHERE uid=?').bind(u).run()
  const all=await call('api/admin',{account,confirm:true})
  assert.equal(all.accepted,2)
  await profile(false)
  const denied=await command('a','send_fridge_test',{account,confirm:true})
  assert.equal(denied.isError,true)
  assert.equal(requests.length,3)
  assert.equal((await get()).devices.length,2)
 }finally{globalThis.fetch=prev}
})
const listOf=async uid=>(await info(uid)).family.fridges
const currentOf=async uid=>(await listOf(uid)).find(f=>f.current)
test('several invited and owned fridges, separate names, history, cart, permissions and device selection',async()=>{
 const user='many',second='secondHost',third='thirdHost'
 await food(user,{name:'Moje mleko'})
 await family(user,'rename',{ref:'home',title:'Domowa'})
 await call('api/shop',{names:'Masło'},user)
 await food(second,{name:'Jajka'})
 await food(third,{name:'Ryż'})
 await DB.prepare('INSERT INTO push_subscriptions(id,endpoint,user_id,house,created_at,updated_at) VALUES(?,?,?,?,?,?)').bind('demo-3','https://web.push.apple.com/many',user,'user:'+user,day,day).run()
 const subscription=async()=> (await DB.prepare('SELECT house FROM push_subscriptions WHERE id=?').bind('demo-3').first()).house
 for(const [owner,title] of [[second,'U Kasi'],[third,'Dom rodzinny']]){
  const {code}=await family(owner,'create')
  await family(user,'accept',{code,title,alias:'Jan'})
  assert.equal((await currentOf(user)).title,title)
  assert.equal((await currentOf(user)).owned,false)
  assert.equal(await subscription(),'user:'+owner)
 }
 const list=await listOf(user)
 assert.equal(list.length,3);assert.equal(list.filter(f=>f.current).length,1)
 assert.equal((await products(user))[0].name,'Ryż')
 assert.equal((await info(user)).shopping.length,0)
 const bank=list.find(f=>f.title==='U Kasi')
 await family(user,'switch',{ref:bank.ref})
 assert.equal((await products(user))[0].name,'Jajka')
 await family(user,'rename',{ref:bank.ref,title:'U dziewczyny'})
 assert.equal((await currentOf(user)).title,'U dziewczyny')
 assert.doesNotMatch(JSON.stringify(await info(second)),/U dziewczyny/)
 await family('nobody','rename',{ref:bank.ref,title:'Próba'},400)
 await family('nobody','switch',{ref:bank.ref},400)
 const dup=await family(second,'create')
 await family(user,'accept',{code:dup.code,alias:'Jan'},400)
 assert.equal((await listOf(user)).length,3)
 await family(user,'new',{title:'Na działce'})
 const newOne=await currentOf(user)
 assert.equal(newOne.owned,true)
 assert.equal((await products(user)).length,0)
 assert.equal((await stats(user)).total.added,0)
 await food(user,{name:'Sok'})
 const code=(await family(user,'create')).code
 await family('friend','accept',{code,alias:'Ewa',title:'Wyjazdy'})
 assert.equal((await products('friend'))[0].name,'Sok')
 assert.equal((await currentOf(user)).title,'Na działce')
 await family('friend','create',{},400)
 await family(user,'switch',{ref:'home'})
 assert.equal((await products(user))[0].name,'Moje mleko')
 assert.equal((await info(user)).shopping[0].name,'Masło')
 assert.equal((await currentOf(user)).title,'Domowa')
 await family(second,'remove',{ref:bank.ref})
 assert.equal((await listOf(user)).length,3)
 assert.equal((await currentOf(user)).ref,'home')
 await family(user,'switch',{ref:bank.ref},400)
 await family(user,'switch',{ref:newOne.ref})
 assert.equal((await products(user))[0].name,'Sok')
 await family(user,'remove',{ref:(await info(user)).family.members[0].ref})
 assert.equal((await listOf('friend')).length,1)
 await family(user,'switch',{ref:list.find(f=>f.title==='Dom rodzinny').ref})
 await family(user,'leave')
 assert.equal(await subscription(),'user:'+user)
 assert.equal((await currentOf(user)).ref,'home')
 assert.equal((await listOf(user)).length,2)
})
test('old active access remains usable next to a second invitation',async()=>{
 const u='legacyMember',h='olderOwner'
 await food(h,{name:'Kapusta'})
 await DB.prepare('INSERT INTO families(house) VALUES(?)').bind('user:'+h).run()
 await DB.prepare('INSERT INTO relatives(uid,home,house,ref,alias,active) VALUES(?,?,?,?,?,1)').bind(u,'user:'+u,'user:'+h,'old-ref','Jan').run()
 assert.equal((await currentOf(u)).ref,'old-ref')
 const {code}=await family('newerOwner','create')
 await family(u,'accept',{code,alias:'Jan',title:'Nowa'})
 assert.equal((await listOf(u)).length,3)
 await family(u,'switch',{ref:'old-ref'})
 assert.equal((await products(u))[0].name,'Kapusta')
 await family(h,'remove',{ref:'old-ref'})
 assert.equal((await currentOf(u)).ref,'home')
 assert.equal((await listOf(u)).length,2)
})
test('several fridges under one owner cannot inflate study household count',async()=>{
 const u='housecount',before=(await call('api/group')).total?.homes||0
 await study(u,'join')
 const first=(await call('api/group')).total?.homes||0
 for(const title of ['Mieszkanie','Domek']){
  await family(u,'new',{title})
  await study(u,'join')
  await food(u)
 }
 assert.equal((await call('api/group')).total?.homes||0,first)
 assert.ok(first===0||first===before+1||first===3)
})
test.after(()=>DB.close())
