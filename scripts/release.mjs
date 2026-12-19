import { mkdir, copyFile, cp, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
const target=resolve('dist','seohost')
await mkdir(target,{recursive:true})
for(const file of ['scripts/dev-server.mjs','scripts/local-d1.mjs','scripts/auth.mjs','scripts/mail.mjs','worker/input.js','dist/server/index.js']){
  const path=resolve(target,file)
  await mkdir(resolve(path,'..'),{recursive:true})
  await copyFile(file,path)
}
await cp('drizzle',resolve(target,'drizzle'),{recursive:true})
await writeFile(resolve(target,'dist/server/package.json'),JSON.stringify({type:'module'}))
await writeFile(resolve(target,'package.json'),JSON.stringify({name:'moja-lodowka-online',private:true,type:'commonjs',engines:{node:'>=24.7.0'},scripts:{start:'node lodowka.js'}}))
await writeFile(resolve(target,'worker/package.json'),JSON.stringify({type:'module'}))
await copyFile('scripts/passenger.cjs',resolve(target,'lodowka.js'))
