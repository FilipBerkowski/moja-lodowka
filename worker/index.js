import {account,registerVisit,adminList,testAccount,adminTools,markShown,cleanActivity} from './admin.js'
import {context,familyData,manage} from './family.js'
import {slot} from './slot.js'
import {identity,prefs,study,report} from './stats.js'
import {categories,reasons} from '../ui/labels.js'
import {buildPushPayload} from '@block65/webcrypto-web-push'
const origin='https://moja-lodowka.example.org'
const assets=ASSETS
const headers={'cache-control':'private,no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'self'; connect-src 'self' https://world.openfoodfacts.org; img-src 'self' data: blob: https://images.openfoodfacts.org; media-src 'self' blob:; base-uri 'none'; object-src 'none'; form-action 'self'"}
function serve(body,type,status=200){return new Response(body,{status,headers:{...headers,'content-type':type}})}
function json(data,status=200){return serve(JSON.stringify(data),'application/json; charset=utf-8',status)}
class Invalid extends Error{}
const check=(condition,msg='Sprawdź dane produktu.')=>{if(!condition)throw new Invalid(msg)}
const clean=(v,n=120)=>String(v??'').trim().slice(0,n)
const stamp=()=>new Date().toISOString()
const uuid=()=>crypto.randomUUID()
const delta=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000)
const codeOK=c=>/^(?:\d{8}|\d{12,14})$/.test(c)&&[...c].reverse().reduce((s,d,i)=>s+d*(i%2?3:1),0)%10===0
const isImage=url=>/^https:\/\/images\.openfoodfacts\.org\/images\/products\/[\w./-]+$/.test(url)
const safePush=v=>{try{const u=new URL(v);return !u.username&&!u.password&&!u.port&&u.protocol==='https:'&&/^(fcm\.googleapis\.com|(?:[\w-]+\.)*push\.apple\.com|(?:[\w-]+\.)*push\.services\.mozilla\.com|(?:[\w-]+\.)*notify\.windows\.com)$/.test(u.hostname)}catch{return false}}
function validDate(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||""))return false;const[y,m,d]=value.split("-").map(Number),dt=new Date(Date.UTC(y,m-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d}
function todayWarsaw(){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Warsaw",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()),pick=type=>parts.find(x=>x.type===type).value;return`${pick("year")}-${pick("month")}-${pick("day")}`}
function addCalendarDays(iso,days){const[y,m,d]=iso.split("-").map(Number),date=new Date(Date.UTC(y,m-1,d+days));return date.toISOString().slice(0,10)}
function b64url(input){const bytes=typeof input==="string"?new TextEncoder().encode(input):new Uint8Array(input);let value="";for(const byte of bytes)value+=String.fromCharCode(byte);return btoa(value).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"")}
async function getVapidKeys(env){const stored=await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'vapid_keypair' LIMIT 1").first();if(stored?.value)return JSON.parse(stored.value);const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]),privateJwk=await crypto.subtle.exportKey("jwk",pair.privateKey),publicJwk=await crypto.subtle.exportKey("jwk",pair.publicKey),decode=value=>{let base64=value.replace(/-/g,"+").replace(/_/g,"/");while(base64.length%4)base64+="=";const text=atob(base64),bytes=new Uint8Array(text.length);for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);return bytes},x=decode(publicJwk.x),y=decode(publicJwk.y),raw=new Uint8Array(65);raw[0]=4;raw.set(x,1);raw.set(y,33);const keys={privateJwk,publicKey:b64url(raw)};await env.DB.prepare("INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES ('vapid_keypair', ?, ?)").bind(JSON.stringify(keys),new Date().toISOString()).run();const persisted=await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'vapid_keypair' LIMIT 1").first();return JSON.parse(persisted.value)}
async function timedFetch(url,options,ms=8000){
 const controller=new AbortController()
 const timer=setTimeout(()=>controller.abort(),ms)
 try{return await fetch(url,{...options,signal:controller.signal})}finally{clearTimeout(timer)}
}
async function lookup(code,query){
 check(codeOK(code),'Sprawdź cyfry kodu kreskowego.')
 const saved=await query('SELECT data FROM catalogue WHERE house=? AND code=?',code).first()
 if(saved)return {...JSON.parse(saved.data),source:'local'}
 try{
  const res=await timedFetch('https://world.openfoodfacts.org/api/v3/product/'+code+'?fields=product_name_pl,product_name,brands,quantity,image_front_small_url,image_url&lc=pl',{headers:{'User-Agent':'MojaLodowka/2.0 ('+origin+')',Accept:'application/json'},redirect:'manual'},3500)
  if(res.status===404)return {source:'missing'}
  if(!res.ok)return {source:'offline',reason:res.status}
  const p=(await res.json()).product
  if(!p)return {source:'missing'}
  const image=p.image_front_small_url||p.image_url
  return {name:clean(p.product_name_pl||p.product_name),brand:clean(p.brands,75),size:clean(p.quantity,40),image:isImage(image)?image:'',source:'off',off:true}
 }catch(e){return {source:'offline',reason:e.name}}
}
async function preparePush(sub,env,data){
 const k=await getVapidKeys(env)
 const init=await buildPushPayload({data:JSON.stringify(data),options:{ttl:data.tag==='test'?120:43200,urgency:'high'}}, {endpoint:sub.endpoint,keys:JSON.parse(sub.keys_json),expirationTime:null},{subject:origin,publicKey:k.publicKey,privateKey:k.privateJwk.d})
 // Workers computes the length and supports only manual or follow. Never forward a signed push.
 delete init.headers['content-length']
 return {...init,redirect:'manual'}
}
async function send(sub,env,data){
 if(!safePush(sub.endpoint)||!sub.keys_json)return 410
 let init
 try{init=await preparePush(sub,env,data)}
 catch{throw new Invalid('Nie można przygotować powiadomienia. Wybierz „Odnów połączenie”.')}
 // Repeat temporary provider errors only. A timeout may already have reached the device.
 for(let attempt=0;attempt<2;attempt++){
  let r
  try{r=await timedFetch(sub.endpoint,init)}
  catch{throw new Invalid('Nie udało się połączyć z usługą powiadomień. Ponów test za chwilę.')}
  if(attempt||![500,502,503,504].includes(r.status)||r.headers.has('retry-after'))return r.status
  await new Promise(resolve=>setTimeout(resolve,500))
 }
}
async function rememberPush(db,sub,status,receipt=null){
 const expired=[404,410].includes(status)
 const result=JSON.stringify({time:stamp(),status,receipt})
 await db.prepare('UPDATE push_subscriptions SET last_result=?,keys_json=CASE WHEN ? THEN NULL ELSE keys_json END WHERE id=? AND endpoint=? AND user_id=? AND updated_at=?').bind(result,Number(expired),sub.id,sub.endpoint,sub.user_id,sub.updated_at).run()
}
async function checkPush(env){
 const sub=await env.DB.prepare('SELECT endpoint,keys_json FROM push_subscriptions WHERE keys_json IS NOT NULL ORDER BY updated_at DESC LIMIT 1').first()
 if(!sub)return {prepared:false,reason:'no_subscription'}
 try{
  const init=await preparePush(sub,env,{body:'Test',tag:'test'})
  const req=new Request(sub.endpoint,init)
  return {prepared:req.method==='POST'&&req.redirect==='manual'&&req.headers.has('authorization')&&req.headers.get('content-encoding')==='aes128gcm'&&!!req.body}
 }catch{return {prepared:false,reason:'prepare'}}
}
async function daily(env,dry){
 const {date,hour,hours}=slot(),db=env.DB,sql=(s,...a)=>db.prepare(s).bind(...a)
 const rows=(await sql('SELECT id,name,house,coalesce(due,expiry_date) AS deadline FROM products WHERE consumed_at IS NULL AND coalesce(due,expiry_date) BETWEEN ? AND ? ORDER BY deadline',date,addCalendarDays(date,3)).all()).results
 const due=rows.filter(p=>[0,1,3].includes(delta(p.deadline,date)))
 const subs=(await db.prepare("SELECT s.*,coalesce(h.hour,8) AS preferred FROM push_subscriptions s LEFT JOIN notification_hours h ON h.uid=s.user_id WHERE s.keys_json IS NOT NULL").all()).results
 const targets=subs.filter(s=>hours.includes(s.preferred)&&due.some(p=>p.house===s.house))
 let sent=0,failed=0,alreadySent=0,expired=0
 if(!dry){
  if(hour===8)await cleanActivity(db)
  await sql('DELETE FROM push_receipts WHERE sent<?',new Date(Date.now()-2*86400000).toISOString()).run()
  if(due.length)await sql(`INSERT OR IGNORE INTO reminder_events(product_id,reminder_date,days_before,created_at)
   SELECT id,?,CAST(julianday(coalesce(due,expiry_date))-julianday(?) AS INTEGER),? FROM products
   WHERE consumed_at IS NULL AND coalesce(due,expiry_date) IN (?,?,?)`,date,date,stamp(),date,addCalendarDays(date,1),addCalendarDays(date,3)).run()
  for(const sub of targets){
   const live=await sql('SELECT id FROM push_subscriptions WHERE id=? AND house=? AND user_id=? AND updated_at=?',sub.id,sub.house,sub.user_id,sub.updated_at).first()
   if(!live)continue
   const list=due.filter(p=>p.house===sub.house)
   if(!list.length)continue
   const id=uuid()
   const lock=await sql('INSERT OR IGNORE INTO push_deliveries(id,subscription_id,reminder_date,created_at) VALUES(?,?,?,?)',id,sub.id,date,stamp()).run()
   if(!lock.meta.changes){alreadySent++;continue}
   try{
    const body=list.slice(0,4).map(p=>p.name.slice(0,40)+' – '+({0:'dziś',1:'jutro',3:'za 3 dni'})[delta(p.deadline,date)]).join(' • ')+(list.length>4?' • i '+(list.length-4)+' więcej':'')
    const receipt=uuid()
    try{await sql('INSERT INTO push_receipts(id,house,items,sent) VALUES(?,?,?,?)',receipt,sub.house,JSON.stringify(list.slice(0,4).map(p=>p.id)),stamp()).run()}catch{}
    let status=0
    try{status=await send(sub,env,{body,receipt,badge:rows.filter(p=>p.house===sub.house).length,tag:'terms-'+date})}catch{}
    try{await rememberPush(db,sub,status,receipt)}catch{}
    if(status===410||status===404){expired++;continue}
    if(status<200||status>=300)throw Error()
    sent++
   }catch{failed++;await sql('DELETE FROM push_deliveries WHERE id=?',id).run()}
  }
  await sql('INSERT INTO checks(day,checked,matched,sent,failed) VALUES(?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET checked=excluded.checked,matched=excluded.matched,sent=checks.sent+excluded.sent,failed=excluded.failed',date,stamp(),due.length,sent,failed).run()
 }
 return {date,hour,matched:due.length,push:{registered:subs.length,eligible:targets.length,sent,expired,failed,alreadySent,skipped:dry||!targets.length}}
}
async function mcp(req,env,uid,owner){
 const b=await req.json(),reply=result=>json({jsonrpc:'2.0',id:b.id??null,result})
 const answer=(value,isError=false)=>reply({content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value,isError})
 if(b.method==='server/discover')return reply({supportedVersions:['2026-07-28'],capabilities:{tools:{}}})
 if(b.method==='tools/list')return reply({tools:[{name:'run_daily_check',description:'Sprawdza terminy przypomnień. dry_run wyłącznie sprawdza stan.',inputSchema:{type:'object',properties:{dry_run:{type:'boolean'}},additionalProperties:false}},...adminTools]})
 if(b.method==='tools/call'&&owner){
  if(b.params?.name==='list_fridge_users')return answer(await adminList(env.DB))
  if(b.params?.name==='send_fridge_test'){
   try{
    const out=await testAccount(env,b.params.arguments||{},check,send)
    return answer(out,!!out.failed)
   }catch(e){return answer({error:e instanceof Invalid?e.message:'Błąd testu. Sprawdź status w panelu.'},true)}
  }
 }
 if(!uid||b.method!=='tools/call'||b.params?.name!=='run_daily_check')return reply({isError:true,content:[{type:'text',text:'Brak dostępu.'}]})
 const dry=b.params.arguments?.dry_run===true
 const out=await daily(env,dry)
 if(b.params.arguments?.dry_run!==true){
  const confirmed=await env.DB.prepare('SELECT checked FROM checks WHERE day=?').bind(out.date).first()
  out.checked=confirmed?.checked
 }
 if(b.params.arguments?.dry_run===true){
  const sample=await lookup('3017620422003',()=>({first:async()=>null}))
  out.statsCheck=!!(await report(env.DB,identity(env,uid,'','user:'+uid),false)).total&&!!env.STATS_OWNER
  if(owner){
   const {total,push,ready}=await adminList(env.DB)
   out.adminCheck={total,push,ready}
  }
  out.pushCheck=await checkPush(env)
  out.catalogCheck={source:sample.source,reason:sample.reason,name:!!sample.name,image:!!sample.image}
 }
 return reply({content:[{type:'text',text:JSON.stringify(out)}],structuredContent:out,isError:out.push.failed>0})
}

async function api(req,env,path,uid,email){
 const db=env.DB,home=email&&JSON.parse(env.HOUSEHOLD||'[]').includes(email.toLowerCase())?'main':'user:'+uid
 const ctx=await context(db,home,uid),house=ctx.house
 const q=(s,...a)=>db.prepare(s).bind(house,...a)
 const who=identity(env,uid,email,house)
 if(ctx.guest)who.member='guest:'+ctx.guest.ref
 if(path==='/admin'&&!who.admin)return json({},404)
 if(req.method==='GET'){
  if(path==='/admin')return json(await adminList(db))
  if(path==='/stats'||path==='/group'){
   if(path==='/group'&&!who.admin)return json({},404)
   return json(await report(db,who,path==='/group'))
  }
  if(path==='/data'){
   const [profile,family,hour,studyPrefs,products,shop,catalog]=await Promise.all([account(db,uid),
    familyData(db,ctx,who),db.prepare('SELECT hour FROM notification_hours WHERE uid=?').bind(uid).first(),prefs(db,who),
    q('SELECT id,name,quantity,expiry_date,expiry_type,consumed_at,info,coalesce(due,expiry_date) AS due FROM products WHERE house=? ORDER BY consumed_at IS NOT NULL,due,name').all(),
    q('SELECT id,name,done FROM shopping WHERE house=? ORDER BY done,rowid DESC').all(),
    q('SELECT data,favorite FROM catalogue WHERE house=? ORDER BY favorite DESC,updated DESC LIMIT 150').all()])
   return json({profile,family,scope:ctx.scope,hour:hour?.hour??8,deviceScope:b64url(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(uid+'|'+home))),study:studyPrefs,shared:family.count>1,products:products.results.map(p=>({...p,info:JSON.parse(p.info)})),shopping:shop.results,catalog:catalog.results.map(c=>({...JSON.parse(c.data),favorite:c.favorite}))})
  }
  if(path.startsWith('/lookup/'))return json(await lookup(path.slice(8),q))
  if(path.startsWith('/photo/')){
   const row=await q('SELECT jpeg FROM thumbnails WHERE house=? AND id=?',path.slice(7)).first()
   return row?serve(bytes(row.jpeg),'image/jpeg'):json({},404)
  }
  if(path==='/key')return json({key:(await getVapidKeys(env)).publicKey})
  return json({},404)
 }
 check(req.method==='POST'&&req.headers.get('content-type')?.startsWith('application/json')&&(!req.headers.get('origin')||req.headers.get('origin')===new URL(req.url).origin))
 const b=await req.json(),id=clean(b.id,60)
 if(b.scope&&b.scope!==ctx.scope)return json({error:'Zmieniono aktywną lodówkę. Odśwież widok przed zapisem.'},409)
 if(path==='/admin')return json(await testAccount(env,b,check,send))
 if(path==='/activity')return json(await registerVisit(db,uid,b,check))
 if(path==='/family')return json(await manage(db,ctx,b,check))
 if(path==='/hour'){
  check(Number.isInteger(b.hour)&&b.hour>=0&&b.hour<24,'Wybierz pełną godzinę.')
  await db.prepare('INSERT INTO notification_hours(uid,hour) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET hour=excluded.hour').bind(uid,b.hour).run()
  return json({hour:b.hour})
 }
 if(path==='/study')return json(await study(db,who,b,check))
 if(path==='/receipt'){
  const token=clean(b.receipt,36),now=stamp()
  const receipt=await q('SELECT items,sent FROM push_receipts WHERE house=? AND id=? AND shown IS NULL',token).first()
  if(receipt&&Date.parse(now)-Date.parse(receipt.sent)<86400000){
   const actions=[db.prepare('UPDATE push_receipts SET shown=? WHERE house=? AND id=? AND shown IS NULL').bind(now,house,token)]
   for(const item of JSON.parse(receipt.items))actions.push(db.prepare('UPDATE products SET notified=? WHERE house=? AND id=? AND consumed_at IS NULL AND updated_at<=?').bind(now,house,item,receipt.sent))
   await db.batch(actions)
  }
  return json({ok:true})
 }
 if(path==='/save'){
  const name=clean(b.name),quantity=clean(b.quantity,60)||null,date=b.expiry_date,type=b.expiry_type,code=clean(b.code,16)
  check(name&&validDate(date)&&['use_by','best_before'].includes(type),'Podaj nazwę, rodzaj i datę z etykiety.')
  check(!code||codeOK(code),'Sprawdź numer kodu kreskowego.')
  const old=id?await q('SELECT info FROM products WHERE house=? AND id=?',id).first():null
  check(!id||old,'Produkt został usunięty. Odśwież listę.')
  const opened=b.opened||'',days=Number(b.days||0),place=clean(b.place||'Lodówka',20)
  check(['Lodówka','Zamrażarka','Spiżarnia'].includes(place))
  check(!opened||(validDate(opened)&&opened<=todayWarsaw()&&Number.isInteger(days)&&days>0&&days<=3650),'Sprawdź datę otwarcia i liczbę dni.')
  const limit=opened?addCalendarDays(opened,days):date,due=limit<date?limit:date
  const actions=[]
  let image=clean(b.image,400)
  if(b.jpeg){
   check(/^\/9j\/[a-zA-Z0-9+/=]+$/.test(b.jpeg)&&b.jpeg.length<85000,'Wybierz mniejsze zdjęcie.')
   image='/api/photo/'+uuid()
   actions.push(q('INSERT INTO thumbnails(house,id,jpeg) VALUES(?,?,?)',image.slice(11),b.jpeg))
  }else if(image&&!isImage(image)){
   check(/^\/api\/photo\/[\da-f-]+$/.test(image)&&await q('SELECT id FROM thumbnails WHERE house=? AND id=?',image.slice(11)).first())
  }
  const previous=old?JSON.parse(old.info):{}
  const category=b.category||previous.category||categories[0]
  check(categories.includes(category))
  const base={category,name,code,image,brand:clean(b.brand,75),size:clean(b.size,40),off:Boolean(b.off),expiry_type:type,place}
  const priceKnown=b.price!=null&&b.price!=='',price=Number(String(b.price||0).replace(',','.'))
  check(Number.isFinite(price)&&price>=0&&price<100000&&Math.abs(price*100-Math.round(price*100))<0.00001,'Sprawdź cenę w złotych i groszach.')
  const reason=previous.waste?(b.reason||previous.reason||reasons[0]):reasons[0]
  check(reasons.includes(reason))
  const info=JSON.stringify({...base,opened,days,price,priceKnown,waste:!!previous.waste,reason})
  const now=stamp()
  actions.push(id?db.prepare('UPDATE products SET name=?,quantity=?,expiry_date=?,expiry_type=?,info=?,due=?,updated_at=? WHERE house=? AND id=?').bind(name,quantity,date,type,info,due,now,house,id):
   q('INSERT INTO products(house,id,name,quantity,expiry_date,expiry_type,info,due,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',uuid(),name,quantity,date,type,info,due,now,now))
  actions.push(q('INSERT INTO catalogue(house,code,data,updated) VALUES(?,?,?,?) ON CONFLICT(house,code) DO UPDATE SET data=excluded.data,updated=excluded.updated',code||'name:'+name.toLowerCase(),JSON.stringify(base),now))
  if(b.shopId)actions.push(q('DELETE FROM shopping WHERE house=? AND id=?',clean(b.shopId)))
  await db.batch(actions)
  return json({ok:true})
 }
 if(path==='/status'){
  const p=await q('SELECT name,info FROM products WHERE house=? AND id=?',id).first()
  check(p,'Ten produkt jest już poza listą.')
  check(['used','waste','restore','delete','buy'].includes(b.action))
  const actions=[]
  if(b.action==='delete')actions.push(q('DELETE FROM products WHERE house=? AND id=?',id))
  else{
   const waste=b.action==='waste',restore=b.action==='restore',reason=waste?(b.reason||reasons[0]):reasons[0]
   check(reasons.includes(reason))
   actions.push(db.prepare('UPDATE products SET info=?,consumed_at=?,updated_at=?,notified=CASE WHEN ? THEN NULL ELSE notified END WHERE house=? AND id=?').bind(JSON.stringify({...JSON.parse(p.info),waste,reason}),restore?null:stamp(),stamp(),Number(restore),house,id))
  }
  if(b.action==='buy')actions.push(add(p.name))
  await db.batch(actions)
  return json({ok:true})
 }
 function add(name){return q('INSERT INTO shopping(house,id,name) VALUES(?,?,?) ON CONFLICT(house,name) DO UPDATE SET done=0',uuid(),name)}
 if(path==='/favorite'){
  await q('UPDATE catalogue SET favorite=1-favorite WHERE house=? AND code=?',clean(b.code,130)).run()
  return json({ok:true})
 }
 if(path==='/shop'){
  if(id)await q(b.remove?'DELETE FROM shopping WHERE house=? AND id=?':(b.done===true?'UPDATE shopping SET done=1 WHERE house=? AND id=?':b.done===false?'UPDATE shopping SET done=0 WHERE house=? AND id=?':'UPDATE shopping SET done=1-done WHERE house=? AND id=?'),id).run()
  else{
   const names=String(b.names||'').split('\n').map(n=>clean(n.replace(/^[-•]\s*/,''))).filter(Boolean)
   check(names.length&&names.length<=60,'Wklej od 1 do 60 pozycji, każdą w osobnym wierszu.')
   await db.batch(names.map(add))
  }
  return json({ok:true})
 }
 if(path==='/push'){
  const ep=b.endpoint
  check(safePush(ep)&&ep.length<2048,'Ta usługa powiadomień nie jest obsługiwana.')
  const device=/^[a-f0-9-]{36}$/.test(b.device)?b.device:null
  const row=await q('SELECT * FROM push_subscriptions WHERE house=? AND user_id=? AND endpoint=?',uid,ep).first()
  const validKeys=/^[\w-]{87}$/.test(b.keys?.p256dh)&&/^[\w-]{22}$/.test(b.keys?.auth)
  const keys=validKeys?JSON.stringify({p256dh:b.keys.p256dh,auth:b.keys.auth}):null
  if(b.action==='state'||b.action==='sync'){
   const sync=b.action==='sync'
   let current=row
   if(sync){
    check(validKeys&&device)
    if(!row){
     // Only move a registered installation of this account to an unclaimed endpoint.
     const previous=await q('SELECT id FROM push_subscriptions WHERE house=? AND user_id=? AND device=?',uid,device).first()
     if(previous){
      const changed=await db.prepare('UPDATE OR IGNORE push_subscriptions SET endpoint=?,keys_json=?,updated_at=?,last_result=NULL WHERE house=? AND id=? AND user_id=? AND device=?').bind(ep,keys,stamp(),house,previous.id,uid,device).run()
      if(changed.meta.changes)current={keys_json:keys}
     }
    }else if(row.keys_json&&(row.device!==device||row.keys_json!==keys)){
     await db.prepare('UPDATE push_subscriptions SET device=?,keys_json=?,updated_at=? WHERE house=? AND user_id=? AND endpoint=? AND keys_json IS NOT NULL').bind(device,keys,stamp(),house,uid,ep).run()
    }
   }
   const last=current?.last_result?JSON.parse(current.last_result):null
   const shown=last?.receipt?await q('SELECT shown FROM push_receipts WHERE house=? AND id=?',last.receipt).first():null
   const checkTime=await db.prepare('SELECT checked FROM checks ORDER BY checked DESC LIMIT 1').first()
   return json({active:!!current?.keys_json,expired:!!current&&!current.keys_json,checked:checkTime?.checked,last:last?{status:last.status,time:last.time,shown:shown?.shown||null}:null})
  }
  if(b.action==='off'){
   await q('DELETE FROM push_subscriptions WHERE house=? AND user_id=? AND (endpoint=? OR device=?)',uid,ep,device).run()
  }else if(b.action==='test'){
   check(row?.keys_json,'Rejestracja urządzenia wygasła. Wybierz „Odnów połączenie”.')
   const testId=/^[a-f0-9-]{36}$/.test(b.testId)?b.testId:uuid()
   const status=await send(row,env,{body:'Test udany! Tu pojawią się przypomnienia o produktach.',tag:'test',testId})
   if(status===404||status===410){
    await rememberPush(db,row,status)
    throw new Invalid('Rejestracja urządzenia wygasła. Wybierz „Odnów połączenie”.')
   }
   check(status!==429,'Za dużo prób. Odczekaj kilka minut przed następnym testem.')
   check(status>=200&&status<300,'Usługa powiadomień odrzuciła test (kod '+status+').')
  }else{
   check(b.action==='on'&&validKeys)
   const actions=[]
   if(device)actions.push(q('DELETE FROM push_subscriptions WHERE house=? AND user_id=? AND device=? AND endpoint<>?',uid,device,ep))
   actions.push(q(`INSERT INTO push_subscriptions(house,id,endpoint,user_id,created_at,updated_at,keys_json,device) VALUES(?,?,?,?,?,?,?,?)
     ON CONFLICT(endpoint) DO UPDATE SET house=excluded.house,user_id=excluded.user_id,keys_json=excluded.keys_json,updated_at=excluded.updated_at,device=excluded.device,last_result=NULL`,uuid(),ep,uid,stamp(),stamp(),keys,device))
   await db.batch(actions)
  }
  return json({ok:true})
 }
 return json({},404)
}
function bytes(s){return Uint8Array.from(atob(s),x=>x.charCodeAt(0))}
function entry(returnTo){
 const link='/signin-with-chatgpt?return_to='+encodeURIComponent(returnTo)
 return serve(`<!doctype html><html lang="pl"><head>
 <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
 <title>Moja lodówka</title><link rel="icon" href="/icon.svg"><link rel="apple-touch-icon" href="/180.png">
 <link rel="manifest" href="/manifest.webmanifest"><link rel="stylesheet" href="/style.css"></head>
 <body><main class="welcome"><section class="card"><img src="/icon.svg" width="82" height="82" alt="">
 <h1>Moja lodówka</h1>
 <p>Zaloguj się dowolnym kontem ChatGPT. Nie potrzebujesz zaproszenia.</p>
 <a class="login primary" href="${link}" target="_top">Zaloguj się przez ChatGPT</a>
 <small>Nowe konto otrzyma własną, pustą lodówkę. Administrator widzi kod konta, aktywność w aplikacji i stan powiadomień. Zgodą na testy zarządzasz w Opcjach.</small>
 </section></main></body></html>`,'text/html; charset=utf-8')
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname,uid=req.headers.get('oai-authenticated-user-id')
 try{
  const email=req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase()
  if(path==='/mcp'&&req.method==='POST'){
   const scheduler=uid&&email&&JSON.parse(env.HOUSEHOLD||'[]').includes(email)
   return await mcp(req,env,scheduler?uid:null,!!uid&&!!email&&email===env.STATS_OWNER?.toLowerCase())
  }
  if(!uid&&(path==='/'||path==='/index.html')){
   return entry(new URL(req.url).searchParams.get('due')==='1'?'/?due=1':'/')
  }
  if(path==='/api/test-shown'){
   await markShown(req,env.DB)
   return json({ok:true})
  }
  if(path.startsWith('/api/')){
   if(!uid)return json({error:'Wymagane logowanie.'},401)
   return await api(req,env,path.slice(4),uid,email)
  }
  if(path==='/manifest.webmanifest')return serve(JSON.stringify({id:'/',name:'Moja lodówka',short_name:'Lodówka',start_url:'/',display:'standalone',background_color:'#f7faf6',theme_color:'#f7faf6',icons:[192,512].map(n=>({src:'/'+n+'.png',sizes:n+'x'+n,type:'image/png',purpose:'any maskable'}))}),'application/manifest+json')
  const file=path==='/'?'/index.html':path,ext=file.split('.').pop()
  if(typeof assets[file]==='string')return serve(ext==='png'?bytes(assets[file]):assets[file],({html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png'})[ext])
  return json({},404)
 }catch(e){return json({error:e instanceof Invalid?e.message:'Nie udało się wykonać operacji. Spróbuj ponownie.'},e instanceof Invalid?400:500)}
}}
