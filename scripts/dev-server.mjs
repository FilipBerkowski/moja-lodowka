import { createServer } from 'node:http'
import { mkdir } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import worker from '../dist/server/index.js'
import { createLocalD1 } from './local-d1.mjs'
import { authenticate, currentAccount } from './auth.mjs'

const root=resolve(import.meta.dirname,'..')
export async function makeServer(filename=':memory:',ownerId='',online=false,sendCode) {
  if(filename!==':memory:') await mkdir(dirname(filename),{recursive:true})
  const DB=await createLocalD1(root,filename)
  const server=createServer(async (req,res)=>{
    const reject=(status,error)=>{
      res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'})
      res.end(JSON.stringify({error}))
    }
    try {
      const host=online?'lodowka.filipberkowski.pl':'127.0.0.1:'+server.address().port
      const origin=(online?'https://':'http://')+host
      if(req.headers.host!==host || !req.url.startsWith('/')) return reject(400,'Użyj właściwego adresu aplikacji.')
      if(online){
        res.setHeader('Strict-Transport-Security','max-age=86400')
        res.setHeader('Cache-Control','private, no-store')
        res.setHeader('Referrer-Policy','no-referrer')
        if(req.headers['sec-fetch-site']==='cross-site' && req.method==='POST')return reject(403,'Odśwież stronę.')
      }
      if(!['GET','POST'].includes(req.method)) return reject(405,'Niedozwolona metoda.')
      if(req.method==='POST' && (req.headers.origin!==origin || req.headers['content-type']?.split(';')[0]!=='application/json'))
        return reject(403,'Odśwież stronę i spróbuj ponownie.')
      const url=new URL(origin+req.url)
      const auth=url.pathname.startsWith('/auth/')
      if(auth&&url.search)return reject(400,'Nieoczekiwane parametry.')
      if(url.pathname==='/mcp')return reject(404,'Nie znaleziono.')
      const chunks=[]
      let size=0
      for await(const chunk of req) {
        size+=chunk.length
        if(size>(auth?4096:1048576)) return reject(413,'Za dużo danych.')
        chunks.push(chunk)
      }
      const request=new Request(url,{method:req.method,headers:req.headers,
        body:chunks.length?Buffer.concat(chunks):undefined})
      let response
      if(auth) response=await authenticate(request,DB,url.pathname.slice(6),{source:req.socket.remoteAddress,online,sendCode})
      else {
        const user=await currentAccount(request,DB)
        // Local roles are assigned only by an explicit account ID, never by a submitted address.
        const env={DB,user,online,STATS_OWNER:user && ownerId===user.id?user.email:undefined}
        response=await worker.fetch(request,env)
      }
      res.writeHead(response.status,{'x-frame-options':'DENY','x-content-type-options':'nosniff',
        ...Object.fromEntries(response.headers)})
      res.end(Buffer.from(await response.arrayBuffer()))
    }catch(e){
      console.error('Błąd lokalnego serwera:',e.name,e.code||'')
      if(!res.headersSent) reject(500,'Nie udało się wykonać operacji.')
      else res.end()
    }
  })
  server.on('close',()=>DB.close())
  return server
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const data=process.env.LOCALAPPDATA ? resolve(process.env.LOCALAPPDATA,'MojaLodowka') : resolve(root,'.local')
  const file=resolve(process.env.LODOWKA_DB || resolve(data,'lodowka.sqlite'))
  const server=await makeServer(file,process.env.LODOWKA_OWNER_ID)
  const port=Number(process.env.PORT||4173)
  server.listen(port,'127.0.0.1',()=>console.log('Moja lodówka • http://127.0.0.1:'+port))
  for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close())
}
