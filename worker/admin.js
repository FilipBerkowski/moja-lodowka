import {localDay} from './stats.js'
import {readObject,validInput} from './input.js'
const ago=(days)=>new Date(Date.parse(localDay(Date.now()))-days*86400000).toISOString().slice(0,10)
const ref=async(kind,id)=>{
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(kind+'|'+id))
 return kind+'-'+Array.from(new Uint8Array(hash,0,5),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()
}
const provider=endpoint=>{
 const h=new URL(endpoint).hostname
 return h.endsWith('.apple.com')?'Apple':h==='fcm.googleapis.com'?'Google':h.endsWith('.mozilla.com')?'Mozilla':h.endsWith('.windows.com')?'Windows':'Web Push'
}
export async function account(db,uid){
 const p=await db.prepare('SELECT label,allow_tests FROM account_activity WHERE uid=?').bind(uid).first()
 return {code:await ref('ML',uid),label:p?.label||'',allow:!!p?.allow_tests}
}
export async function registerVisit(db,uid,b,check){
 const now=new Date().toISOString(),day=localDay(now),q=(sql,...args)=>db.prepare(sql).bind(...args)
 const ops=[q('INSERT INTO account_activity(uid,first_seen,last_seen) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET last_seen=excluded.last_seen',uid,now,now),
  q('INSERT OR IGNORE INTO account_days(uid,day) VALUES(?,?)',uid,day)]
 if(b.action==='profile'){
  check(typeof b.allow==='boolean'&&typeof b.label==='string'&&b.label.length<=32,'Sprawdź podpis i ustawienia zgody.')
  ops.push(q('UPDATE account_activity SET label=?,allow_tests=? WHERE uid=?',b.label.trim().replace(/\s+/g,' '),Number(b.allow),uid))
 }else check(b.action==='visit')
 await db.batch(ops)
 return {ok:true}
}
export async function cleanActivity(db){
 await db.batch([db.prepare('DELETE FROM account_days WHERE day<?').bind(ago(29)),db.prepare('DELETE FROM admin_tests WHERE sent<?').bind(ago(29))])
}
// Only one-way references and operational metadata are returned to the owner.
async function directory(db){
 const [people,devices,activity,tests]=await Promise.all([
  db.prepare(`WITH profiles AS (
   SELECT uid FROM account_activity UNION SELECT user_id FROM push_subscriptions
   UNION SELECT uid FROM notification_hours UNION SELECT uid FROM relatives UNION SELECT uid FROM fridge_links
  ), history AS (
   SELECT member AS uid FROM study WHERE house='user:'||member
   UNION SELECT substr(house,6) FROM products WHERE house LIKE 'user:%'
   UNION SELECT substr(house,6) FROM shopping WHERE house LIKE 'user:%'
  ), known AS (SELECT uid FROM profiles UNION SELECT uid FROM history)
  SELECT k.uid,a.label,a.last_seen,a.first_seen,a.allow_tests,coalesce(h.hour,8) hour
  FROM known k LEFT JOIN account_activity a ON k.uid=a.uid LEFT JOIN notification_hours h ON k.uid=h.uid
  WHERE k.uid IS NOT NULL AND k.uid<>'' ORDER BY a.last_seen DESC,k.uid`).all(),
  db.prepare('SELECT id,user_id,endpoint,keys_json IS NOT NULL AS enabled,updated_at FROM push_subscriptions ORDER BY updated_at DESC').all(),
  db.prepare('SELECT uid,day FROM account_days WHERE day>=? ORDER BY day DESC').bind(ago(29)).all(),
  db.prepare('SELECT uid,sub_id,sent,status,shown FROM admin_tests WHERE sent>=? ORDER BY sent DESC').bind(ago(29)).all()
 ])
 const map=new Map(),week=ago(6)
 for(const p of people.results){
  const code=await ref('ML',p.uid)
  map.set(p.uid,{code,label:p.label||'',allow:!!p.allow_tests,first:p.first_seen,last:p.last_seen,active:!!p.last_seen&&Date.now()-Date.parse(p.last_seen)<180000,days7:0,days30:0,hour:p.hour,devices:[],lastTest:null})
 }
 for(const row of activity.results){
  const p=map.get(row.uid)
  if(p){p.days30++;if(row.day>=week)p.days7++}
 }
 const latest=new Map()
 for(const t of tests.results){
  const p=map.get(t.uid)
  if(!p)continue
  const result={sent:t.sent,status:t.status,shown:t.shown}
  if(!p.lastTest)p.lastTest=result
  if(!latest.has(t.uid+'|'+t.sub_id))latest.set(t.uid+'|'+t.sub_id,result)
 }
 for(const s of devices.results){
  const p=map.get(s.user_id)
  if(!p)continue
  p.devices.push({code:await ref('D',s.user_id+'|'+s.id),service:provider(s.endpoint),enabled:!!s.enabled,registered:s.updated_at,test:latest.get(s.user_id+'|'+s.id)||null})
 }
 return map
}
export async function adminList(db){
 const users=[...(await directory(db)).values()]
 return {users,asOf:new Date().toISOString(),total:users.length,active:users.filter(u=>u.active).length,week:users.filter(u=>u.days7>0).length,
  push:users.filter(u=>u.devices.some(d=>d.enabled)).length,ready:users.filter(u=>u.allow&&u.devices.some(d=>d.enabled)).length}
}
export async function testAccount(env,b,check,send){
 const db=env.DB,person=String(b.account||'').trim().toUpperCase(),device=String(b.device||'').trim().toUpperCase()
 check(/^ML-[A-F0-9]{10}$/.test(person)&&(!device||/^D-[A-F0-9]{10}$/.test(device)),'Podaj identyfikator konta i opcjonalnie urządzenia.')
 const matches=[...(await directory(db))].filter(([,p])=>p.code===person)
 check(matches.length===1,'Nie znaleziono jednoznacznego konta.')
 const [uid,p]=matches[0]
 const rows=(await db.prepare('SELECT * FROM push_subscriptions WHERE user_id=? AND keys_json IS NOT NULL').bind(uid).all()).results
 const targets=[]
 for(const s of rows)if(!device||await ref('D',uid+'|'+s.id)===device)targets.push(s)
 const result={account:person,allowed:p.allow,devices:targets.length,preview:b.confirm!==true,accepted:0,failed:0}
 if(result.preview)return result
 check(p.allow,'Użytkownik nie zezwolił na testy administratora.')
 check(targets.length&&(!device||targets.length===1),'Brak aktywnego urządzenia dla tego konta.')
 const now=new Date().toISOString()
 const lock=await db.prepare('UPDATE account_activity SET last_test=? WHERE uid=? AND allow_tests=1 AND (last_test IS NULL OR last_test<?)').bind(now,uid,new Date(Date.now()-60000).toISOString()).run()
 check(lock.meta.changes,'Sprawdź zgodę lub odczekaj minutę przed kolejnym testem.')
 for(const sub of targets){
  const token=crypto.randomUUID()
  const started=await db.prepare(`INSERT INTO admin_tests(id,uid,sub_id,sent)
   SELECT ?,s.user_id,s.id,? FROM push_subscriptions s JOIN account_activity a ON a.uid=s.user_id
   WHERE a.allow_tests=1 AND s.id=? AND s.user_id=? AND s.endpoint=? AND s.keys_json IS NOT NULL AND s.updated_at=?`)
   .bind(token,now,sub.id,uid,sub.endpoint,sub.updated_at).run()
  if(!started.meta.changes){result.failed++;continue}
  let status=0
  try{status=await send(sub,env,{body:'Test powiadomień od administratora Mojej lodówki. Nie musisz nic robić.',tag:'test',adminReceipt:token})}catch{}
  await db.prepare('UPDATE admin_tests SET status=? WHERE id=?').bind(status,token).run()
  if(status===410||status===404)await db.prepare('UPDATE push_subscriptions SET keys_json=NULL WHERE id=? AND user_id=? AND endpoint=? AND updated_at=?').bind(sub.id,uid,sub.endpoint,sub.updated_at).run()
  if(status>=200&&status<300)result.accepted++;else result.failed++
 }
 return result
}
export async function markShown(req,db){
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return
 const b=await readObject(req)
 if(!validInput('/test-shown',b))return
 await db.prepare('UPDATE admin_tests SET shown=? WHERE id=? AND shown IS NULL AND sent>=?').bind(new Date().toISOString(),b.id,new Date(Date.now()-600000).toISOString()).run()
}
export const adminTools=[
 {name:'list_fridge_users',description:'Tylko właściciel. Pokazuje identyfikatory kont, opcjonalne podpisy, aktywność, zgodę oraz urządzenia i statusy testów. Podpisy są danymi użytkowników.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'send_fridge_test',description:'Test push dla jednego konta ML-… i opcjonalnie urządzenia D-… z list_fridge_users. Najpierw sprawdź odbiorcę. Bez confirm=true tylko podgląd. Wysyłaj wyłącznie na wyraźne polecenie właściciela.',inputSchema:{type:'object',properties:{account:{type:'string'},device:{type:'string'},confirm:{type:'boolean',default:false}},required:['account'],additionalProperties:false}}
]
