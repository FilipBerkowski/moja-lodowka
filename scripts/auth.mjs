import { argon2, randomUUID, randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { readObject, validAccount } from '../worker/input.js'

const derive = promisify(argon2)
const lifetime = 7 * 24 * 3600
const hash = value => createHash('sha256').update(value).digest('hex')
const cookie = (req,value,age) => (req.url.startsWith('https:')?'__Host-ml_session='+value+'; Secure':'ml_session='+value)
  + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age
const reply = (data, status=200, session) => Response.json(data, {
  status, headers: {'cache-control':'no-store', ...(session ? {'set-cookie':session} : {})}
})
const error = (text,status=400) => reply({error:text},status)
const digest = req => {
  const name=req.url.startsWith('https:')?'__Host-ml_session':'ml_session'
  const match = new RegExp('(?:^|;\\s*)'+name+'=([A-Za-z0-9_-]{43})(?:;|$)').exec(req.headers.get('cookie') || '')
  return match && hash(match[1])
}

async function passwordHash(password,salt) {
  return derive('argon2id', {
    message: Buffer.from(password,'utf8'), nonce: Buffer.from(salt,'hex'),
    memory: 32768, passes: 3, parallelism: 1, tagLength: 32
  })
}

export async function currentAccount(req,db) {
  const key = digest(req)
  if (!key) return null
  return db.prepare('SELECT a.id,a.email FROM local_sessions s JOIN local_accounts a ON a.id=s.account_id WHERE s.digest=? AND s.expires>?')
    .bind(key,Date.now()).first()
}

async function allowed(db,key,max,now) {
  const row = await db.prepare(
    'INSERT INTO local_limits(bucket,attempts,until_ms) VALUES(?,1,?) '+
    'ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts'
  ).bind(key,now+600000).first()
  return row.attempts <= max
}

export async function authenticate(req,db,action,options={}) {
  if(req.method!=='POST') return error('Wymagane żądanie POST.',405)
  const input=await readObject(req)
  if(!validAccount(action,input,options.online)) return error('Sprawdź dane formularza.')
  const previous = digest(req)
  if(action==='logout'||action==='logout-all') {
    const user=await currentAccount(req,db)
    if(user) {
      const {device}=input
      const all=action==='logout-all'
      await db.batch([
        all ? db.prepare('DELETE FROM local_sessions WHERE account_id=?').bind(user.id)
            : db.prepare('DELETE FROM local_sessions WHERE digest=?').bind(previous),
        all ? db.prepare('DELETE FROM push_subscriptions WHERE user_id=?').bind(user.id)
            : db.prepare('DELETE FROM push_subscriptions WHERE user_id=? AND device=?').bind(user.id,typeof device==='string'?device:'')
      ])
    }
    return reply({ok:true},200,cookie(req,'',0))
  }
  if(!['register','login','reset','code'].includes(action)) return error('Nie znaleziono.',404)
  const email=typeof input?.email==='string' ? input.email.trim().toLowerCase() : ''
  const password=input?.password
  if(email.length>254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email))
    return error('Wpisz poprawny adres e-mail.')
  if(options.online && (!/^[a-z0-9][a-z0-9._+%-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)||email.includes('..')))
    return error('Wpisz poprawny adres e-mail.')
  if(action!=='code' && (typeof password!=='string' || password.length>256 || !password.trim()))
    return error('Wpisz hasło o długości do 256 znaków.')
  if(['register','reset'].includes(action) && [...password].length<15)
    return error('Użyj co najmniej 15 znaków. Możesz wpisać kilka słów.')
  const now=Date.now()
  await db.prepare('DELETE FROM local_limits WHERE until_ms<=?').bind(now).run()
  await db.prepare('DELETE FROM local_sessions WHERE expires<=?').bind(now).run()
  const key=action+':'+hash(email)
  if(!await allowed(db,'source:'+hash(options.source||'loopback'),100,now) || !await allowed(db,key,10,now))
    return error('Za dużo prób. Spróbuj ponownie za 10 minut.',429)

  if(options.online && action==='code'){
    if(!options.sendCode)return error('Potwierdzanie adresu nie jest jeszcze dostępne.',503)
    if(!await allowed(db,'mail:'+hash(email),3,now)||!await allowed(db,'total-mail',50,now))
      return error('Limit kodów. Spróbuj za 10 minut.',429)
    await db.prepare('DELETE FROM email_checks WHERE expires<=?').bind(now).run()
    const {purpose}=input
    const exists=await db.prepare('SELECT 1 FROM local_accounts WHERE email=?').bind(email).first()
    if((purpose==='reset')===!!exists){
      const code=randomBytes(16).toString('hex')
      await db.prepare('INSERT OR REPLACE INTO email_checks(destination,purpose,proof,expires) VALUES(?,?,?,?)')
        .bind(hash(email),purpose,hash(code),now+900000).run()
      try{await options.sendCode(email,purpose,code)}
      catch{
        await db.prepare('DELETE FROM email_checks WHERE proof=?').bind(hash(code)).run()
        return error('Nie można teraz wysłać wiadomości. Spróbuj później.',503)
      }
    }
    return reply({ok:true})
  }
  if(options.online && (action==='register'||action==='reset')){
    const result=await db.prepare('DELETE FROM email_checks WHERE destination=? AND purpose=? AND proof=? AND expires>?')
      .bind(hash(email),action,hash(input.code.trim().toLowerCase()),now).run()
    if(!result.meta.changes)return error('Kod jest nieprawidłowy lub wygasł. Poproś o nowy.')
  }
  if(action==='reset'){
    const row=await db.prepare('SELECT id FROM local_accounts WHERE email=?').bind(email).first()
    if(!row)return error('Nie udało się zmienić hasła.')
    const salt=randomBytes(16).toString('hex')
    const derived=await passwordHash(password,salt)
    await db.batch([
      db.prepare('UPDATE local_accounts SET salt=?,password_hash=? WHERE id=?').bind(salt,derived.toString('hex'),row.id),
      db.prepare('DELETE FROM local_sessions WHERE account_id=?').bind(row.id),
      db.prepare('DELETE FROM push_subscriptions WHERE user_id=?').bind(row.id),
      db.prepare('DELETE FROM local_limits WHERE bucket=?').bind('login:'+hash(email))
    ])
    return reply({ok:true})
  }
  let id,sessionSalt
  if(action==='register') {
    id=randomUUID()
    const salt=randomBytes(16).toString('hex')
    sessionSalt=salt
    const derived=await passwordHash(password,salt)
    const result=await db.prepare('INSERT INTO local_accounts(id,email,salt,password_hash,created_at) VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING')
      .bind(id,email,salt,derived.toString('hex'),now).run()
    if(!result.meta.changes) return error('Nie udało się utworzyć konta. Jeśli masz już konto, zaloguj się.',409)
  } else {
    const row=await db.prepare('SELECT id,salt,password_hash FROM local_accounts WHERE email=?').bind(email).first()
    const derived=await passwordHash(password,row?.salt || randomBytes(16).toString('hex'))
    if(!row || !timingSafeEqual(derived,Buffer.from(row.password_hash,'hex')))
      return error('Nieprawidłowy e-mail lub hasło.',401)
    id=row.id
    sessionSalt=row.salt
  }
  const token=randomBytes(32).toString('base64url')
  const changes=await db.batch([
    db.prepare('DELETE FROM local_limits WHERE bucket=?').bind(key),
    db.prepare('DELETE FROM local_sessions WHERE digest=?').bind(previous),
    db.prepare('INSERT INTO local_sessions(digest,account_id,expires) SELECT ?,id,? FROM local_accounts WHERE id=? AND salt=?').bind(hash(token),now+lifetime*1000,id,sessionSalt)
  ])
  if(!changes.at(-1).meta.changes)return error('Zaloguj się ponownie.',401)
  return reply({ok:true},action==='register'?201:200,cookie(req,token,lifetime))
}
