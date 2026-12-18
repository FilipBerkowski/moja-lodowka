const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('')
// Preserve existing invitations, original guest references and study consent.
const links=`SELECT uid,home,house,ref,alias,0 AS owned,active AS legacy FROM relatives
 UNION ALL SELECT uid,home,house,ref,alias,owned,0 FROM fridge_links`
export async function context(db,home,uid){
 const all=(await db.prepare(`WITH access_list AS (
  SELECT ? uid, ? house, 'home' ref, 1 owned, 0 legacy
  UNION ALL SELECT uid,house,ref,owned,legacy FROM (${links}) WHERE uid=? AND home=?
 ) SELECT l.house,l.ref,l.owned,n.title,
 CASE WHEN c.ref IS NULL THEN l.legacy ELSE c.ref=l.ref END AS selected
 FROM access_list l LEFT JOIN fridge_names n ON n.uid=l.uid AND n.ref=l.ref
 LEFT JOIN fridge_choice c ON c.uid=l.uid`).bind(uid,home,uid,home).all()).results
 const items=all.filter(p=>p.house!==home||p.ref==='home')
 const current=items.find(p=>p.selected)||items.find(p=>p.ref==='home')
 const house=current.house,guest=current.owned?null:current
 return {uid,home,house,guest,current,items,scope:await hash(uid+'|'+house+'|'+(guest?.ref||''))}
}
export async function familyData(db,ctx,who){
 const {uid,house,guest,home,current,items}=ctx
 const [people,invite,counts]=await Promise.all([
  db.prepare('SELECT alias,ref FROM ('+links+') WHERE house=? AND owned=0 ORDER BY alias').bind(house).all(),
  current.owned?db.prepare('SELECT expires FROM families WHERE house=? AND code_hash IS NOT NULL AND expires>?').bind(house,Date.now()).first():null,
  db.prepare(`SELECT house,count(*) n FROM products WHERE consumed_at IS NULL AND (house=? OR house IN
   (SELECT house FROM (${links}) WHERE uid=? AND home=?)) GROUP BY house`).bind(home,uid,home).all()
 ])
 const base=house==='main'?who.familySize:1
 const stock=new Map(counts.results.map(p=>[p.house,p.n]))
 let number=0
 const fridges=items.map(p=>{
  const fallback=p.owned?'Moja lodówka':(++number===1?'Lodówka rodzinna':'Lodówka rodzinna '+number)
  return {ref:p.ref,title:p.title||fallback,sharedBase:p.house==='main',owned:!!p.owned,current:p.ref===current.ref,count:stock.get(p.house)||0}
 })
 return {members:people.results,base,count:base+people.results.length,active:!!guest,linked:items.some(p=>!p.owned),expires:invite?.expires||null,fridges}
}
export async function manage(db,ctx,b,check){
 const {uid,home,house,current,items}=ctx
 const now=new Date().toISOString()
 const q=(s,...a)=>db.prepare(s).bind(...a)
 const title=String(b.title??'').trim().replace(/\s+/g,' ')
 const rename=ref=>q('INSERT INTO fridge_names(uid,ref,title) VALUES(?,?,?) ON CONFLICT(uid,ref) DO UPDATE SET title=excluded.title',uid,ref,title)
 const choose=ref=>[
  q(`INSERT INTO fridge_choice(uid,ref) SELECT ?,? WHERE ?='home' OR EXISTS(SELECT 1 FROM (${links}) WHERE uid=? AND ref=? AND home=?)
    ON CONFLICT(uid) DO UPDATE SET ref=excluded.ref`,uid,ref,ref,uid,ref,home),
  q(`UPDATE push_subscriptions SET house=coalesce((SELECT house FROM (${links}) WHERE uid=? AND ref=? AND home=?),?),last_result=NULL,updated_at=?
   WHERE user_id=? AND EXISTS(SELECT 1 FROM fridge_choice WHERE uid=? AND ref=?)`,uid,ref,home,home,now,uid,uid,ref)
 ]
 if(b.action==='create'){
  check(current.owned,'Zaproszenia wystawia właściciel lodówki.')
  const code=Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase()
  const expires=Date.now()+86400000
  await q('INSERT INTO families(house,code_hash,expires) VALUES(?,?,?) ON CONFLICT(house) DO UPDATE SET code_hash=excluded.code_hash,expires=excluded.expires',house,await hash(code),expires).run()
  return {code,expires}
 }
 if(b.action==='cancel'){
  check(current.owned)
  await q('UPDATE families SET code_hash=NULL,expires=0 WHERE house=?',house).run()
 }else if(b.action==='new'||b.action==='rename'){
  check(title.length>0&&title.length<=48,'Wpisz nazwę lodówki do 48 znaków.')
  if(b.action==='rename'){
   check(items.some(p=>p.ref===b.ref),'Ta lodówka nie jest już dostępna.')
   await rename(b.ref).run()
  }else{
   const ref=crypto.randomUUID(),id='fridge:'+crypto.randomUUID()
   await db.batch([q('INSERT INTO families(house) VALUES(?)',id),
    q("INSERT INTO fridge_links(uid,home,house,ref,owned,alias) VALUES(?,?,?,?,1,'')",uid,home,id,ref),
    rename(ref),...choose(ref)])
  }
 }else if(b.action==='accept'){
  const alias=String(b.alias||'').trim(),code=String(b.code||'').toUpperCase().replace(/[\s-]/g,'')
  check(alias.length>0&&alias.length<=32,'Podaj imię lub pseudonim.')
  check(title.length<=48,'Nazwa może mieć najwyżej 48 znaków.')
  check(/^[A-F0-9]{16}$/.test(code),'Sprawdź kod zaproszenia.')
  const token=await hash(code),ref=crypto.randomUUID()
  const result=await db.batch([
   q(`INSERT OR IGNORE INTO fridge_links(uid,home,ref,alias,house,owned)
    SELECT ?,?,?,?,house,0 FROM families WHERE code_hash=? AND expires>? AND house<>?
    AND NOT EXISTS(SELECT 1 FROM relatives WHERE uid=? AND house=families.house)`,uid,home,ref,alias,token,Date.now(),home,uid),
   q('UPDATE families SET code_hash=NULL,expires=0,changed=? WHERE code_hash=? AND house=(SELECT house FROM fridge_links WHERE ref=?)',now,token,ref),
   q("INSERT INTO fridge_names(uid,ref,title) SELECT uid,ref,? FROM fridge_links WHERE ref=? AND ?<>''",title,ref,title),
   ...choose(ref)
  ])
  check(result[0].meta.changes,'Kod wygasł, jest błędny, został wykorzystany lub masz już tę lodówkę.')
 }else if(b.action==='switch'){
  const ref=b.ref??(b.active===false?'home':b.active===true?items.find(p=>!p.owned)?.ref:null)
  check(items.some(p=>p.ref===ref),'Ta lodówka nie jest już dostępna.')
  if(ref!==current.ref){
   const result=await db.batch(choose(ref))
   check(result[0].meta.changes,'Dostęp do lodówki wygasł.')
  }
 }else if(b.action==='leave'||b.action==='remove'){
  const leaving=b.action==='leave'
  const ref=leaving?(b.ref||current.ref):b.ref
  check(typeof ref==='string'&&(leaving||current.owned),'Brak uprawnień.')
  const p=await q('SELECT * FROM ('+links+') WHERE owned=0 AND ref=? AND '+(leaving?'uid=?':'house=?'),ref,leaving?uid:house).first()
  check(p,'Nie znaleziono domownika.')
  await db.batch([
   q('UPDATE push_subscriptions SET house=?,last_result=NULL,updated_at=? WHERE user_id=? AND house=? AND EXISTS(SELECT 1 FROM ('+links+') WHERE ref=?)',p.home,now,p.uid,p.house,p.ref),
   q("UPDATE fridge_choice SET ref='home' WHERE uid=? AND ref=?",p.uid,p.ref),
   q('DELETE FROM fridge_names WHERE uid=? AND ref=?',p.uid,p.ref),
   q('DELETE FROM study WHERE house=? AND member=?',p.house,'guest:'+p.ref),
   q('UPDATE families SET changed=?,code_hash=NULL,expires=0 WHERE house=?',now,p.house),
   q('DELETE FROM relatives WHERE ref=? AND house=?',p.ref,p.house),
   q('DELETE FROM fridge_links WHERE ref=? AND house=? AND owned=0',p.ref,p.house)
  ])
 }else check(false)
 return {ok:true}
}
