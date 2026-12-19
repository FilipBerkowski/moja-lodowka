'use strict'
const {join}=require('node:path')
const {homedir}=require('node:os')
process.umask(0o077)
const db=join(homedir(),'.mojalodowka-data','lodowka.sqlite')
async function start(){
  const {makeServer}=await import('./scripts/dev-server.mjs')
  const mail=process.env.ML_MAIL==='off' ? undefined : (await import('./scripts/mail.mjs')).sendCode
  const server=await makeServer(db,process.env.LODOWKA_OWNER_ID,true,mail)
  server.listen(process.env.PORT || 3000,'127.0.0.1')
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close())
}
start().catch(e=>{console.error('Nie uruchomiono Lodówki',e.name,e.code||'');process.exitCode=1})
