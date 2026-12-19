// Only JSON objects with the declared keys cross the HTTP boundary.
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const string = n => v => typeof v==='string' && v.length<=n && !/[\u0000-\u001f\u007f]/.test(v)
const flag = v => typeof v==='boolean'
const matches = re => v => typeof v==='string' && re.test(v)
const integer = Number.isSafeInteger
const uuid = matches(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/)
const optionalId = v => v==='' || uuid(v)
const date = matches(/^(?:20|21)\d{2}-\d{2}-\d{2}$/)
const ref = matches(/^[a-zA-Z0-9_-]{1,64}$/)
const oneOf = (...values) => v => values.includes(v)

function shape(input,fields,required=[]){
  return object(input) && required.every(k=>Object.hasOwn(input,k)) &&
    Object.keys(input).every(k=>Object.hasOwn(fields,k) && fields[k](input[k]))
}

// JSON.parse keeps just the last occurrence. Count member names before accepting
// a parsed object. Supported bodies have at most one nested object (push keys).
export async function readObject(request){
  const raw=await request.text()
  let data
  try{data=JSON.parse(raw)}catch{return null}
  if(!object(data))return null
  const tokens=raw.matchAll(/"(?:[^"\\]|\\.)*"\s*(:)?/g)
  let count=0
  for(const token of tokens)if(token[1])count++
  const expected=Object.keys(data).length + (object(data.keys)?Object.keys(data.keys).length:0)
  return count===expected?data:null
}

export function validAccount(action,b,online=false){
  if(online&&action==='code')
    return shape(b,{email:string(254),purpose:oneOf('reset','register')},['email','purpose'])
  if(online&&(action==='register'||action==='reset'))
    return shape(b,{email:string(254),password:v=>typeof v==='string' && v.length<=256,code:string(50)},['email','password','code'])
  if(action==='login'||action==='register')
    return shape(b,{email:string(254),password:v=>typeof v==='string' && v.length<=256},['email','password'])
  return ['logout','logout-all'].includes(action) && shape(b,{device:optionalId})
}

const family={
  create:{},cancel:{},new:{title:string(48)},rename:{title:string(48),ref},
  accept:{title:string(48),alias:string(32),code:string(40)},
  switch:{active:flag,ref},remove:{ref},leave:{ref}
}
const study={
  visit:{},join:{},decline:{},leave:{},skip:{},clearBaseline:{},
  rate:{rating:integer},baseline:{items:integer,cents:integer}
}
const profile={visit:{},profile:{label:string(32),allow:flag}}
const food={
  name:string(120),id:optionalId,shopId:optionalId,quantity:string(60),code:string(16),
  image:string(400),jpeg:string(84999),brand:string(75),size:string(40),off:flag,
  expiry_date:date,expiry_type:oneOf('use_by','best_before'),place:string(20),
  opened:v=>v===''||date(v),days:v=>integer(v)?v>=0&&v<=3650:matches(/^\d{1,4}$/)(v)&&Number(v)<=3650,
  price:v=>v===''||((typeof v==='string'||typeof v==='number')&&/^\d{1,5}([.,]\d{1,2})?$/.test(String(v))),
  category:string(60),reason:string(100)
}
export function validInput(path,b){
  if(!object(b))return false
  const allow=(fields,required)=>shape(b,{...fields,scope:matches(/^[a-f0-9]{64}$/)},required)
  const byAction=map=>typeof b.action==='string' && Object.hasOwn(map,b.action) &&
    allow({action:string(30),...map[b.action]})
  switch(path){
    case '/save':return allow(food,['name','expiry_date','expiry_type'])
    case '/shop':return Object.hasOwn(b,'id')?
      allow({id:uuid,done:flag,remove:flag}):
      allow({names:v=>typeof v==='string'&&v.length<=7300&&v.split('\n').every(row=>string(120)(row.trim()))},['names'])
    case '/favorite':return allow({code:string(130)},['code'])
    case '/status':return allow({id:uuid,action:oneOf('used','buy','restore','waste','delete'),
      ...(b.action==='waste'?{reason:string(100)}:{})},['id','action'])
    case '/hour':return allow({hour:integer},['hour'])
    case '/study':return byAction(study)
    case '/activity':return byAction(profile)
    case '/family':return byAction(family) && !(b.ref!==undefined && b.active!==undefined)
    case '/admin':return allow({account:matches(/^ML-[A-F0-9]{10}$/),device:v=>v===''||matches(/^D-[A-F0-9]{10}$/)(v),confirm:flag},['account'])
    case '/receipt':return allow({receipt:uuid},['receipt'])
    case '/test-shown':return shape(b,{id:uuid},['id'])
    case '/push':return allow({
      action:oneOf('sync','state','on','off','test'),endpoint:string(2048),
      expirationTime:v=>v===null||integer(v),device:v=>v===null||uuid(v),testId:uuid,
      keys:v=>shape(v,{auth:string(22),p256dh:string(87)},['auth','p256dh'])
    },['action','endpoint'])
    default:return false
  }
}
