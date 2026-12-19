import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const [major,minor]=process.versions.node.split('.').map(Number)
if (major<24 || (major===24&&minor<7)) {
  console.error('Zainstaluj Node.js 24.7 lub nowszy.')
  process.exit(1)
}
const source=resolve(import.meta.dirname,'..')
const home=process.env.LODOWKA_HOME || join(process.env.LOCALAPPDATA,'MojaLodowka')
const runtime=join(home,'aplikacja')
const db=join(home,'lodowka.sqlite')
mkdirSync(runtime,{recursive:true})
for (const part of ['scripts','ui','worker','.openai','drizzle','package.json','package-lock.json']) {
  cpSync(join(source,part),join(runtime,part),{recursive:true})
}
const signature=createHash('sha256').update(readFileSync(join(runtime,'package-lock.json'))).digest('hex')
const installed=join(runtime,'node_modules','.lodowka-version')
if (!existsSync(installed) || readFileSync(installed,'utf8')!==signature) {
  console.log('Przygotowuję aplikację. Pierwsze uruchomienie wymaga połączenia z internetem.')
  execFileSync('cmd.exe',['/d','/c','npm.cmd ci --no-fund --no-audit --ignore-scripts'],{cwd:runtime,stdio:'inherit'})
  writeFileSync(installed,signature)
}
execFileSync(process.execPath,['scripts/build.mjs'],{cwd:runtime,stdio:'inherit'})
const {makeServer}=await import(pathToFileURL(join(runtime,'scripts','dev-server.mjs')).href)
const app=await makeServer(db,process.env.LODOWKA_OWNER_ID)
app.once('error',e=>{
  if(e.code!=='EADDRINUSE')throw e
  console.log('Port 4173 jest już zajęty. Sprawdź, czy Lodówka jest uruchomiona.')
  process.exitCode=1
})
app.listen(4173,'127.0.0.1',()=>{
  console.log('Otwórz w przeglądarce http://127.0.0.1:4173')
  console.log('Pozostaw to okno otwarte. Aby zatrzymać aplikację, naciśnij Ctrl+C.')
})
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>app.close())
