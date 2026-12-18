const local=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',hourCycle:'h23',hour:'2-digit',year:'numeric',month:'2-digit',day:'2-digit'})
const parts=t=>Object.fromEntries(local.formatToParts(new Date(t)).map(p=>[p.type,p.value]))
export function slot(instant=Date.now()){
 // A scheduled task can begin a few minutes before the hour.
 const time=instant+5*60000
 const {year,month,day,hour:h}=parts(time),hour=Number(h)
 return {date:year+'-'+month+'-'+day,hour,hours:hour===3&&parts(time-3600000).hour==='01'?[2,3]:[hour]}
}
