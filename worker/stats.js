import {categories,reasons} from '../ui/labels.js'
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'})
export const localDay=t=>dayFormat.format(new Date(t))
const plus=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10)
export function identity(env,uid,email,house){
 const family=JSON.parse(env.HOUSEHOLD||'[]').map(x=>x.toLowerCase())
 return {house,familySize:family.length,member:house==='main'?String(family.indexOf(email)):uid,needed:house==='main'?family.length:1,admin:!!email&&email===env.STATS_OWNER?.toLowerCase()}
}
export async function prefs(db,who){
 const {house,member,needed,admin}=who
 const rows=(await db.prepare('SELECT * FROM study WHERE house=?').bind(house).all()).results
 const me=rows.find(p=>p.member===member)
 const family=await db.prepare('SELECT changed,(SELECT count(*) FROM relatives WHERE house=families.house)+(SELECT count(*) FROM fridge_links WHERE house=families.house AND owned=0) n FROM families WHERE house=?').bind(house).first()
 const start=rows.length===needed+(family?.n||0)&&rows.every(p=>p.consent)?[family?.changed||'',...rows.map(p=>p.consent)].sort().at(-1):null
 return {admin,invite:!!me&&!me.declined&&!me.consent,joined:!!me?.consent,since:start?localDay(start):null,rating:me?.rating||0,ask:!!me?.consent&&!me.rating&&!me.dismissed&&plus(me.first_day,30)<=localDay(Date.now()),surveyOn:me?plus(me.first_day,30):null}
}
export async function study(db,who,b,check){
 const {house,member}=who,now=new Date().toISOString(),day=localDay(now)
 const q=(s,...args)=>db.prepare(s).bind(...args)
 const init=q('INSERT OR IGNORE INTO study(house,member,first_day) VALUES(?,?,?)',house,member,day)
 if(b.action==='visit'){
  await db.batch([init,q('INSERT INTO visit_days(house,day,seen) VALUES(?,?,?) ON CONFLICT(house,day) DO UPDATE SET seen=excluded.seen',house,day,now)])
  return {ok:true}
 }
 if(b.action==='decline'){
  await q('UPDATE study SET declined=1 WHERE house=? AND member=?',house,member).run()
 }else if(b.action==='join'||b.action==='leave'){
  const sql=b.action==='join'?'consent=coalesce(consent,?)':'consent=NULL,declined=1,rating=NULL,rated_at=NULL,dismissed=0'
  await db.batch([init,q('UPDATE study SET '+sql+' WHERE house=? AND member=?',...(b.action==='join'?[now]:[]),house,member),q('INSERT INTO visit_days(house,day,seen) VALUES(?,?,?) ON CONFLICT(house,day) DO UPDATE SET seen=excluded.seen',house,day,now)])
 }else if(b.action==='rate'||b.action==='skip'){
  const p=await prefs(db,who)
  check(p.joined&&p.surveyOn<=day,'Ankieta będzie dostępna po 30 dniach udziału w aplikacji.')
  if(b.action==='skip')await q('UPDATE study SET dismissed=1 WHERE house=? AND member=?',house,member).run()
  else{
   check(Number.isInteger(b.rating)&&b.rating>=1&&b.rating<=5,'Wybierz ocenę od 1 do 5.')
   await q('UPDATE study SET rating=?,rated_at=? WHERE house=? AND member=? AND consent IS NOT NULL',b.rating,now,house,member).run()
  }
 }else if(b.action==='baseline'){
  check(Number.isInteger(b.items)&&b.items>=0&&b.items<10000&&Number.isInteger(b.cents)&&b.cents>=0&&b.cents<100000000&&!!(b.items||!b.cents),'Sprawdź liczbę i wartość wyrzuconych produktów.')
  await q('INSERT INTO comparison(house,start_day,items,cents,recorded) VALUES(?,?,?,?,?) ON CONFLICT(house) DO UPDATE SET items=excluded.items,cents=excluded.cents',house,day,b.items,b.cents,now).run()
 }else if(b.action==='clearBaseline'){
  await q('DELETE FROM comparison WHERE house=?',house).run()
 }else check(false)
 return {ok:true}
}
function bin(){
 return {added:0,used:0,waste:0,onTime:0,afterPush:0,priced:0,cents:0,days:0,categories:{},reasons:{}}
}
function record(v,p){
 if(!p.waste){
  v.used++
  if(localDay(p.consumed_at)<=p.due)v.onTime++
  if(p.notified&&p.notified<=p.consumed_at)v.afterPush++
 }else{
  v.waste++
  if(p.price>0||p.known===1){v.priced++;v.cents+=Math.round(p.price*100)}
  const cat=categories.includes(p.cat)?p.cat:categories[0],reason=reasons.includes(p.reason)?p.reason:reasons[0]
  v.categories[cat]=(v.categories[cat]||0)+1
  v.reasons[reason]=(v.reasons[reason]||0)+1
 }
}
const threshold=3
function merge(rows,group){
 const v=bin()
 for(const k of Object.keys(v)){
  if(typeof v[k]==='number')v[k]=rows.reduce((s,r)=>s+r[k],0)
  else for(const label of new Set(rows.flatMap(r=>Object.keys(r[k])))){
   const contributors=rows.filter(r=>r[k][label])
   if(!group||contributors.length>=threshold)v[k][label]=contributors.reduce((s,r)=>s+r[k][label],0)
  }
 }
 return {...v,homes:rows.length}
}
export async function report(db,who,group){
 const today=localDay(Date.now())
 const prefix=group?`WITH eligible AS (SELECT s.house,max(max(s.consent),coalesce(f.changed,'')) AS since FROM study s LEFT JOIN families f ON f.house=s.house GROUP BY s.house HAVING count(s.consent)=count(*) AND count(*)=(CASE WHEN s.house='main' THEN ? ELSE 1 END)+(SELECT count(*) FROM relatives r WHERE r.house=s.house)+(SELECT count(*) FROM fridge_links l WHERE l.house=s.house AND l.owned=0)) `:
 'WITH eligible AS (SELECT ? AS house, \'\' AS since) '
 const get=async sql=>(await db.prepare(prefix+sql).bind(group?who.familySize:who.house).all()).results
 const [products,days,bases,ratings,owners]=await Promise.all([
  get(`SELECT house,since,created_at,consumed_at,coalesce(due,expiry_date) due,notified,
   json_extract(info,'$.waste') waste,json_extract(info,'$.price') price,json_extract(info,'$.priceKnown') known,
   json_extract(info,'$.category') cat,json_extract(info,'$.reason') reason
   FROM products JOIN eligible USING(house) WHERE created_at>=since OR consumed_at>=since`),
  get('SELECT house,day FROM visit_days JOIN eligible USING(house) WHERE seen>=since'),
  get('SELECT house,start_day,items,cents FROM comparison JOIN eligible USING(house) WHERE recorded>=since'),
  group?get('SELECT house,rating FROM study JOIN eligible USING(house) WHERE rated_at>=since AND rating IS NOT NULL'):[],
  group?get('SELECT house,home FROM fridge_links JOIN eligible USING(house) WHERE owned=1'):[]
 ])
 // Several fridges belonging to one household do not satisfy the study threshold.
 const roots=new Map(owners.map(r=>[r.house,r.home]))
 const root=id=>roots.get(id)||id
 const months=new Map(),totals=new Map(),comparisons=new Map()
 const at=(m,k,fn)=>{if(!m.has(k))m.set(k,fn());return m.get(k)}
 const apply=(id,day,fn)=>{
  const house=root(id)
  const m=at(months,day.slice(0,7),()=>new Map())
  fn(at(m,house,bin));fn(at(totals,house,bin))
 }
 for(const b of bases)comparisons.set(b.house,{owner:group?root(b.house):undefined,from:b.start_day,to:plus(b.start_day,13),items:b.items,cents:b.cents,after:bin(),active:0})
 const seenDays=new Set()
 for(const {house,day} of days){
  const key=root(house)+'|'+day
  if(!seenDays.has(key))apply(house,day,v=>v.days++)
  seenDays.add(key)
  const c=comparisons.get(house)
  if(c&&day>=c.from&&day<=c.to)c.active++
 }
 for(const p of products){
  if(p.created_at>=p.since)apply(p.house,localDay(p.created_at),v=>v.added++)
  if(!p.consumed_at||p.consumed_at<p.since)continue
  if(p.notified<p.since)p.notified=null
  const day=localDay(p.consumed_at)
  apply(p.house,day,v=>record(v,p))
  const c=comparisons.get(p.house)
  if(c&&day>=c.from&&day<=c.to)record(c.after,p)
 }
 const min=group?threshold:1
 if(group&&totals.size<min)return {locked:true,min}
 const series={}
 for(const [month,rows] of [...months].sort())if(rows.size>=min)series[month]=merge([...rows.values()],group)
 const ready=[...comparisons.values()].filter(c=>c.to<today&&c.active>0&&c.after.priced===c.after.waste&&c.after.used+c.after.waste>0)
 const comparisonHomes=new Set(ready.map(c=>c.owner)).size
 const comparison=group?(comparisonHomes>=min?{homes:comparisonHomes,before:ready.reduce((s,c)=>s+c.cents,0),after:ready.reduce((s,c)=>s+c.after.cents,0)}:null):comparisons.get(who.house)||null
 const survey=group&&new Set(ratings.map(r=>root(r.house))).size>=min?{n:ratings.length,mean:ratings.reduce((s,r)=>s+r.rating,0)/ratings.length}:null
 return {group,today,series,total:merge([...totals.values()],group),comparison,survey,min}
}
