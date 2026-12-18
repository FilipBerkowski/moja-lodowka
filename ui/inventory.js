import {categories,suggest} from './labels.js'
const units={'g':['g',1],kg:['g',1000],ml:['ml',1],l:['ml',1000],szt:['szt.',1],opak:['opak.',1]}
function quantity(items){
 const sums=new Map(),rest=[]
 let missing=0
 for(const item of items){
  const q=(item.quantity||'').trim()
  if(!q){missing++;continue}
  const parsed=q.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|szt|opak)?\.?$/i)
  if(!parsed){rest.push(q);continue}
  const [unit,factor]=units[(parsed[2]||'szt').toLowerCase()]
  sums.set(unit,(sums.get(unit)||0)+Number(parsed[1].replace(',','.'))*factor)
 }
 const parts=[...sums].map(([unit,n])=>{
  if((unit==='g'||unit==='ml')&&n>=1000){n/=1000;unit=unit==='g'?'kg':'l'}
  return n.toLocaleString('pl-PL',{maximumFractionDigits:5})+' '+unit
 })
 if(missing)rest.push(items.length===1?'Brak ilości':missing+' bez ilości')
 return [...parts,...rest].join(' + ')
}
export function inventory(products,place){
 const sections=new Map()
 for(const p of products){
  if(p.consumed_at||place!=='Wszystko'&&(p.info.place||'Lodówka')!==place)continue
  const cat=p.info.category||suggest(p.name)
  const key=[p.name,p.info.brand,p.info.size,p.info.code].map(x=>(x||'').trim().toLowerCase()).join('|')
  if(!sections.has(cat))sections.set(cat,new Map())
  const items=sections.get(cat)
  if(!items.has(key))items.set(key,[])
  items.get(key).push(p)
 }
 const order=[...categories.slice(1),categories[0]]
 return order.filter(c=>sections.has(c)).map(cat=>({cat,rows:[...sections.get(cat).values()].map(items=>({item:items[0],items,amount:quantity(items)})).sort((a,b)=>a.item.name.localeCompare(b.item.name,'pl'))}))
}
