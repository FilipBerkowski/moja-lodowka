
import {adminPage,adminLink,fillReport,testConfirmation,profileForm} from './admin.js'
import {inventory} from './inventory.js'
import {categories,reasons,suggest} from './labels.js'
import {dashboard,baseline,download,survey,participation} from './stats.js'
let period='',report=null,reportSeq=0,visited=''
const choices=(list,value)=>list.map(t=>'<option '+(value===t?'selected':'')+'>'+t+'</option>').join('')
const $=id=>document.getElementById(id), sheet=$('sheet'), panel=$('panel')
let data={products:[],shopping:[],catalog:[]},view='home',filter=location.search.includes('due=1')?'Do 3 dni':'Wszystkie',editing,stream,control,scanID=0,busy=false,timer,ready=false,serial=0
const icons={chart:'M4 20V11M12 20V4M20 20v-6',home:'M3 10L12 3l9 7v11h-7v-7h-4v7H3z',scan:'M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M7 9v6m4-6v6m3-6v6m3-6v6',plus:'M4 12h16M12 4v16',bag:'M4 8h16l1 13H3zM8 9V6a4 4 0 018 0v3',clock:'M21 12a9 9 0 11-18 0 9 9 0 0118 0M12 7v5l4 2',bell:'M4 17h16l-2-4V9a6 6 0 00-12 0v4zM10 20q2 3 4 0M12 2v1',search:'M17 10a7 7 0 11-14 0 7 7 0 0114 0M15 15l6 6',gear:'M3 6h7m4 0h7M3 12h2m4 0h12M3 18h11m4 0h3M14 6a2 2 0 11-4 0 2 2 0 014 0M9 12a2 2 0 11-4 0 2 2 0 014 0M18 18a2 2 0 11-4 0 2 2 0 014 0',fridge:'M6 3H18V21H6ZM6 10H18M9 6V7M9 13V16',x:'M6 6l12 12M6 18L18 6'}
document.querySelectorAll('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[b.dataset.icon]}"/></svg>`))
const esc=s=>String(s??'').replace(/[<>&"']/g,x=>'&#'+x.charCodeAt(0)+';')
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date())
const addDays=n=>new Date(Date.parse(today())+n*86400000).toISOString().slice(0,10)
const days=p=>Math.round((Date.parse(p.due)-Date.parse(today()))/86400000)
const date=d=>new Date(d+'T12:00Z').toLocaleDateString('pl-PL',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const labels=t=>t==='best_before'?'Najlepiej spożyć przed':'Należy spożyć do'
const active=()=>data.products.filter(p=>!p.consumed_at)
const urgent=()=>active().filter(p=>days(p)>=0&&days(p)<=3)
const count=n=>n+' '+(n===1?'produkt':n%10>=2&&n%10<=4&&![12,13,14].includes(n%100)?'produkty':'produktów')
const details=p=>[p.brand,p.size].filter(Boolean).map(esc).join(' · ')
const photo=p=>p.image?`<img class="photo" alt="" src="${esc(p.image)}">`:`<span class="photo" aria-hidden="true">${/mlek|kefir|jogurt/i.test(p.name)?'🥛':/ser|twaróg/i.test(p.name)?'🧀':/jaj/i.test(p.name)?'🥚':/chleb|buł/i.test(p.name)?'🍞':/pomidor/i.test(p.name)?'🍅':'🛒'}</span>`
const btn=(a,t,id='',cls='soft')=>`<button type="button" class="${cls}" data-a="${a}" data-id="${esc(id)}">${t}</button>`
const empty=(h,p)=>`<div class="empty"><img src="/icon.svg" width="70" alt=""><h3>${h}</h3><p>${p}</p></div>`
const msg=t=>{clearTimeout(timer);$('toast').hidden=false;$('toast').textContent=t;timer=setTimeout(()=>$('toast').hidden=true,3600)}
function fail(e){if(needsLogin)return;if(sheet.open&&$('err'))$('err').textContent=e.message;else msg(e.message)}
let needsLogin=false
function requireLogin(){
 if(needsLogin)return
 needsLogin=true
 stop()
 document.body.replaceChildren()
 location.replace(location.search.includes('due=1')?'/?due=1':'/')
}
window.addEventListener('storage',e=>{if(e.key==='ml-account-change')requireLogin()})
window.addEventListener('pageshow',e=>{if(e.persisted)requireLogin()})
async function signOut(all=false){
 const response=await fetch(all?'/auth/logout-all':'/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({device:storedDevice()})})
 if(!response.ok)throw Error('Nie udało się wylogować. Spróbuj ponownie.')
 rememberDevice(false)
 navigator.clearAppBadge?.().catch(()=>{})
 registration?.getNotifications?.().then(list=>list.forEach(item=>item.close())).catch(()=>{})
 try{localStorage.setItem('ml-account-change',crypto.randomUUID())}catch{}
 requireLogin()
}
async function api(path,body){
 const r=await fetch('/api/'+path,{credentials:'same-origin',cache:'no-store',redirect:'manual',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,scope:body.action==='visit'?undefined:data.scope})}:{})})
 if(r.type==='opaqueredirect'||r.status===401||r.status===403||r.headers.get('content-type')?.includes('text/html')&&r.ok){
  requireLogin()
  throw Error('Wymagane logowanie.')
 }
 if(!r.headers.get('content-type')?.includes('json'))throw Error('Serwer nie odpowiada prawidłowo. Spróbuj ponownie.')
 const obj=await r.json()
 if(r.status===409){if(sheet.open)close();visited='';await load()}
 if(!r.ok)throw Error(obj.error||'Błąd połączenia.')
 return obj
}
let adminReport=null,adminFilter='all',adminQuery='',adminRequest=0,lastActivity=0
function redrawAccounts(){
 if(adminReport&&view==='admin'&&data.study?.admin)fillReport(adminReport,adminFilter,adminQuery)
}
async function refreshAccounts(){
 const id=++adminRequest
 if(view!=='admin'||!data.study?.admin)return
 try{
  const fresh=await api('admin')
  if(id!==adminRequest||view!=='admin'||needsLogin)return
  adminReport=fresh
  redrawAccounts()
 }catch(e){
  if(view==='admin'&&id===adminRequest&&!needsLogin){
   adminReport=null
   if($('apResults'))$('apResults').innerHTML=''
   if($('apMetrics'))$('apMetrics').textContent='Nie można odczytać panelu. Spróbuj odświeżyć widok.'
   fail(e)
  }
 }
}
function activity(){
 if(document.hidden||needsLogin||Date.now()-lastActivity<60000)return
 lastActivity=Date.now()
 api('activity',{action:'visit'}).catch(()=>{lastActivity=0})
}
for(const type of ['pointerdown','keydown','scroll'])document.addEventListener(type,activity,{passive:true})
setInterval(()=>{if(view==='admin'&&!document.hidden&&!sheet.open&&!busy)refreshAccounts()},30000)
async function load(){
 if(needsLogin)return
 const seq=++serial
 try{
  if(visited!==today()&&!document.hidden){
   try{await api('study',{action:'visit'});visited=today()}catch{}
  }
  const fresh=await api('data')
  if(seq!==serial)return
  if(!ready)activity()
  if(data.deviceScope&&data.deviceScope!==fresh.deviceScope){
   adminReport=null;adminQuery='';adminFilter='all';adminRequest++;report=null;reportSeq++
   if(sheet.open)close()
   $('other').innerHTML='';$('list').innerHTML=''
   if(view!=='options')view='home'
   lastActivity=0;activity()
  }
  if(data.scope&&data.scope!==fresh.scope){
   if(sheet.open)close()
   period='';report=null;reportSeq++;reset();shelf='Lodówka';displayGroups=[];editing=null
   if(view==='market')view='shop'
  }
  data=fresh;ready=true;render()
  if(view!=='options'&&'Notification'in window&&Notification.permission==='granted'&&(checkedScope!==data.deviceScope||Date.now()-syncAt>300000))pushState()
  if(navigator.setAppBadge)(urgent().length?navigator.setAppBadge(urgent().length):navigator.clearAppBadge()).catch(()=>{})
 }catch(e){if(!ready)$('list').innerHTML=empty('Brak połączenia','Sprawdź dostęp do internetu i spróbuj ponownie.')+btn('reload','Odśwież');fail(e)}
}
function card(p){
 const n=days(p),i=p.info,id=p.id
 const badge=p.consumed_at?(i.waste?'Wyrzucone':'Zużyte'):n===-1?'1 dzień po terminie':n<0?(-n)+' dni po terminie':n===0?'Dzisiaj':n===1?'Jutro':'Za '+n+' dni'
 return `<article class="card product"><div class="row">${photo({...i,name:p.name})}<div class="grow"><h3>${esc(p.name)}</h3><small>${[details(i),esc(p.quantity)].filter(Boolean).join(' · ')}</small><small>${[esc(i.place||'Lodówka'),i.priceKnown||i.price?Number(i.price).toFixed(2).replace('.',',')+' zł':'',i.waste?esc(i.reason):''].filter(Boolean).join(' · ')}</small></div>
 <button aria-label="Edytuj ${esc(p.name)}" data-a="edit" data-id="${id}">•••</button></div>
 <div class="bottom"><small>${labels(p.expiry_type)} ${date(p.expiry_date)}${i.opened?'<br>Po otwarciu do '+date(p.due):''}</small>
 <span class="tag ${p.consumed_at?'':n<0?'late':n<=3?'urgent':''}">${badge}</span>${btn(p.consumed_at?'restore':'used',p.consumed_at?'Przywróć':'✓ Zużyto',id,'')}</div></article>`
}
function render(){
 if(needsLogin)return
 document.body.classList.toggle('shoppingMode',view==='market')
 document.querySelector('header h1').textContent=view==='home'?'Moja lodówka':currentFridge()?.title||'Moja lodówka'
 document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-current',String(b.dataset.a===(view==='admin'?'options':['history','group'].includes(view)?'stats':view))))
 $('home').hidden=view!=='home';$('other').hidden=view==='home'
 if(view!=='home')return other()
 $('fridgeList').innerHTML=fridgeList()
 $('invite').hidden=!data.study?.invite
 $('surveyTip').hidden=!data.study?.ask
 updateTip()
 const all=active(),past=all.filter(p=>days(p)<0).length
 $('today').textContent=new Date().toLocaleDateString('pl-PL',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Warsaw'})
 $('total').textContent=count(all.length)
 $('summary').textContent=all.length?`Do 3 dni: ${urgent().length} · Po terminie: ${past}`:'Dodaj pierwsze zakupy'
 const groups=['Wszystkie','Do 3 dni','Po terminie','Lodówka','Zamrażarka','Spiżarnia']
 $('filters').innerHTML=groups.map(g=>btn('filter',g,g,g===filter?'on':'')).join('')
 const list=all.filter(p=>(filter==='Wszystkie'||filter==='Do 3 dni'&&days(p)>=0&&days(p)<=3||filter==='Po terminie'&&days(p)<0||filter===(p.info.place||'Lodówka'))&&(p.name+' '+(p.info.brand||'')).toLowerCase().includes($('search').value.toLowerCase()))
 $('list').innerHTML=list.map(card).join('')||(all.length?empty('Brak wyników','Wybierz inny filtr lub zmień wyszukiwanie.'):empty('Lodówka jest pusta','Zeskanuj kod z opakowania lub wpisz nazwę i datę.'))
}


let shelf='Lodówka',displayGroups=[]
function fridge(){
 const groups=inventory(data.products,shelf)
 displayGroups=[]
 const tabs=['Lodówka','Zamrażarka','Spiżarnia','Wszystko'].map(name=>btn('shelf',name,name,shelf===name?'on':'')).join('')
 const body=groups.map(({cat,rows})=>`<section class="foodGroup"><div class="row"><h3>${cat}</h3><span class="tag">${rows.length}</span></div><div class="card">${rows.map(({item,items,amount})=>{
  const id=displayGroups.push(items)-1
  const subtitle=details(item.info)
  return `<button class="stockRow" data-a="stock" data-id="${id}">${photo({...item.info,name:item.name})}<span class="grow">${esc(item.name)}${subtitle?'<small>'+subtitle+'</small>':''}</span><span class="amount">${esc(amount)}</span></button>`
 }).join('')}</div></section>`).join('')
 return '<div class="row"><h2>Lodówka</h2>'+btn('add','＋ Dodaj')+'</div><div class="chips shelf">'+tabs+'</div>'+(body||empty('Tu jest pusto','Wybierz inne miejsce lub dodaj produkt.'))
}
const hourText=h=>String(h).padStart(2,'0')+':00'
function hoursPanel(){
 const h=data.hour??8
 return `<div class="card"><h3>Przypomnienia</h3>
 <label>Godzina na moim koncie<select id="hour">${Array.from({length:24},(_,n)=>'<option value="'+n+'" '+(n===h?'selected':'')+'>'+hourText(n)+'</option>').join('')}</select></label>
 <small>Czas polski · ta sama godzina na wszystkich Twoich urządzeniach. Przypomnienia dotyczą wybranej lodówki „${esc(currentFridge()?.title)}”.</small>
 <p>Jedno przypomnienie dziennie, jeśli termin wypada dziś, jutro lub za 3 dni. Wysyłka może przesunąć się o kilka minut.</p>
 <div id="notifications">Sprawdzam urządzenie…</div></div>`
}
let showAllFridges=false
const currentFridge=()=>data.family?.fridges?.find(item=>item.current)
const fridgeIcon=owned=>`<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${owned?icons.fridge:'M3 20v-1a5 5 0 015-5h2a5 5 0 015 5v1M13 7a4 4 0 11-8 0 4 4 0 018 0M16 4a3 3 0 010 6M18 14a5 5 0 013 5v1'}"/></svg>`
function fridgeList(){
 const all=data.family?.fridges||[]
 if(!all.length)return ''
 const visible=all.length>3&&!showAllFridges?[currentFridge(),...all.filter(f=>!f.current).slice(0,2)]:all
 return `<div class="row"><h2>Moje lodówki</h2>${btn('addFridge','＋ Dodaj')}</div>
 <div class="locations">${visible.map(f=>`<div class="location ${f.current?'selected':''}">
 <button class="pickFridge grow" data-a="chooseFridge" data-id="${esc(f.ref)}" aria-pressed="${f.current}">
 <span class="locationIcon">${fridgeIcon(f.owned)}</span>
 <span class="grow">${esc(f.title)}<small>${f.owned?(f.ref==='home'&&f.sharedBase?'Wspólna':'Własna'):'Udostępniona'} · ${count(f.count)}</small></span>
 ${f.current?'<span class="locationTick" aria-label="Wybrana">✓</span>':''}</button>
 <button class="locationEdit" data-a="renameFridge" data-id="${esc(f.ref)}" aria-label="Zmień nazwę lodówki ${esc(f.title)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 16L16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/></svg></button>
 </div>`).join('')}</div>
 ${all.length>3?btn('expandFridges',showAllFridges?'Zwiń listę':'Pokaż wszystkie ('+all.length+')','','moreFridges'):''}`
}
function fridgeNameForm(item){
 show(item?'Zmień nazwę':'Nowa lodówka',`<form id="fridgeName">
 <label>Nazwa na Twojej liście<input required maxlength="48" autocomplete="off" name="title" placeholder="np. Dom rodzinny" value="${esc(item?.title)}"></label>
 <input type="hidden" name="ref" value="${esc(item?.ref)}">
 <small>${item?'Nazwę widzisz tylko Ty. Inni domownicy zachowają swoje nazwy.':'Nowa lodówka będzie pusta. Możesz do niej zaprosić domowników w Opcjach.'}</small>
 <button class="primary wide">${item?'Zapisz nazwę':'Utwórz lodówkę'}</button></form>`)
}
function addFridge(){
 show('Dodaj lodówkę',btn('makeFridge','Utwórz własną lodówkę','','primary wide')+btn('joinFamily','Dołącz za pomocą kodu','','soft wide')+
 '<p>Każda lodówka ma osobne zapasy, zakupy i historię. Powiadomienia dotyczą wybranej lodówki na wszystkich Twoich urządzeniach.</p>')
}
function familyPanel(){
 const f=data.family,selected=currentFridge()
 if(!f||!selected)return ''
 const text=f.active?'Korzystasz z lodówki udostępnionej przez gospodarza.':f.count>1?'Dzielisz zapasy, listę zakupów, historię i statystyki lodówki z domownikami.':'Tylko Ty masz dostęp do tych zapasów.'
 const rows=f.members.map(m=>'<div class="row member"><span class="grow">'+esc(m.alias)+'</span>'+(f.active?'':btn('expel','Usuń dostęp',m.ref,'danger'))+'</div>').join('')
 return `<div class="card"><small>Wybrana lodówka</small><h3>${esc(selected.title)}</h3>
 <p>${text}</p>${f.count>1?'<small>Liczba domowników · '+f.count+'</small>'+rows:''}
 ${!f.active?btn('inviteFamily',f.expires?'Wygeneruj nowy kod':'Zaproś domownika','','primary wide')+(f.expires?'<small>Kod ważny do '+timePL(f.expires)+'</small>'+btn('cancelFamily','Unieważnij kod','','wide'):''):''}
 ${btn('home','Moje lodówki','','soft wide')}
 ${btn('joinFamily','Dołącz za pomocą kodu','','wide')}
 ${selected.ref!=='home'?btn('switchFamily','Wróć do domyślnej lodówki','','wide'):''}
 ${f.active?btn('leaveFamily','Opuść tę lodówkę',selected.ref,'wide danger'):''}
 </div>`
}
function familyJoin(){
 show('Dołącz do lodówki',`<form id="acceptFamily">
 <label>Jednorazowy kod od gospodarza<input required name="code" maxlength="40" autocapitalize="characters" autocomplete="off" placeholder="XXXX-XXXX-XXXX-XXXX"></label>
 <label>Nazwa lodówki u Ciebie (opcja)<input name="title" maxlength="48" autocomplete="off" placeholder="np. U Kasi"></label>
 <small>Tę nazwę widzisz tylko Ty.</small>
 <label>Twoje imię lub pseudonim<input required name="alias" maxlength="32" autocomplete="given-name" placeholder="Widoczne dla domowników"></label>
 <p>Wszyscy domownicy mogą zmieniać wspólne zapasy, zakupy i historię. Pozostałe lodówki zostaną na Twojej liście. Przypomnienia przełączą się na wybraną lodówkę.</p>
 <button class="primary wide">Dołącz do lodówki</button></form>`)
}
async function familyAction(body){
 const result=await api('family',body)
 const switching=['accept','switch','new','leave'].includes(body.action)
 if(switching){reset();shelf='Lodówka';showAllFridges=false}
 visited='';syncAt=0;period='';report=null;lastTest='';testMessage=''
 close()
 await load()
 if(result.code){
  const code=result.code.match(/.{4}/g).join('-')
  show('Zaproś domownika',`<b>${esc(currentFridge()?.title)}</b><p>Przekaż kod jednej zaufanej osobie. Na ekranie głównym wybiera „＋ Dodaj” → „Dołącz za pomocą kodu”.</p><input readonly id="familyCode" value="${code}" aria-label="Kod zaproszenia">
  ${btn('copyFamily','Kopiuj kod','','primary wide')}<p>Kod działa raz, do ${timePL(result.expires)}. Po zamknięciu okna możesz wygenerować nowy.</p>`)
 }else msg(({leave:'Opuszczono lodówkę',remove:'Usunięto dostęp',accept:'Dołączono do lodówki',switch:'Wybrano „'+currentFridge()?.title+'”',cancel:'Unieważniono kod',rename:'Zapisano nazwę',new:'Utworzono lodówkę'})[body.action])
}
function shopPanel(){
 const pending=data.shopping.filter(p=>!p.done).length
 return `<h2>Zakupy</h2><div class="card"><h3>Do kupienia · ${pending}</h3>
 ${btn('market','Wyświetl listę zakupów','','primary wide')}</div>
 <form id="shopping" class="card"><label>Wpisz lub wklej produkty<textarea name="names" rows="5" placeholder="Jogurt&#10;Mleko&#10;Masło" required></textarea></label><small>Jeden produkt w wierszu.</small><button class="soft wide">Dodaj do listy</button></form>`
}
function market(){
 const n=data.shopping.length,done=data.shopping.filter(p=>p.done).length
 return `<div class="marketHead"><div class="row">${btn('shop','‹ Wróć','','soft')}<h2>Lista zakupów</h2><b>${done} / ${n}</b></div>
 <progress aria-label="Kupione produkty" max="${n||1}" value="${done}"></progress></div>`+
 (data.shopping.map(p=>`<div class="row checkRow">
 <button class="grow" data-a="toggle" role="checkbox" aria-checked="${!!p.done}" data-id="${p.id}"><span class="tick" aria-hidden="true">${p.done?'✓':''}</span><span class="${p.done?'done':''}">${esc(p.name)}</span></button>
 <button data-a="shopItem" aria-label="Opcje dla ${esc(p.name)}" data-id="${p.id}">•••</button></div>`).join('')||empty('Lista jest pusta','Wróć do zakupów, żeby dodać produkty.'))
}

function other(){
 const el=$('other')
 const current=++reportSeq
 if(view==='admin'){
  if(!data.study?.admin){view='options';return render()}
  el.innerHTML=adminPage()
  $('apSearch').value=adminQuery
  refreshAccounts()
  return
 }
 if(view==='stats'||view==='group'){
  report=null
  el.innerHTML='<p role="status">Przygotowuję podsumowanie…</p>'
  api(view).then(r=>{
   if(current!==reportSeq||!['stats','group'].includes(view)||needsLogin)return
   report=Object.assign(r,{group:view==='group'})
   el.innerHTML=dashboard(report,data,period)
  }).catch(e=>{if(current===reportSeq&&!needsLogin)el.innerHTML=empty('Brak raportu',esc(e.message))+btn('stats','Ponów próbę')})
  return
 }
 if(view==='shop'){
  el.innerHTML=shopPanel()
 }else if(view==='market'){
  el.innerHTML=market()
 }else if(view==='fridge'){
  el.innerHTML=fridge()
 }else if(view==='history'){
  const done=data.products.filter(p=>p.consumed_at).sort((a,b)=>b.consumed_at.localeCompare(a.consumed_at)),lost=done.filter(p=>p.info.waste)
  el.innerHTML=`<div class="row"><h2>Historia</h2>${btn('stats','Statystyki')}</div><div class="card"><h3>Zużyte: ${done.length-lost.length} · Wyrzucone: ${lost.length}</h3><p>Wartość znanych strat · ${lost.some(p=>p.info.priceKnown||p.info.price)?lost.reduce((n,p)=>n+(p.info.price||0),0).toFixed(2)+' zł':'brak cen'}</p></div>`+done.map(card).join('')
 }else{
  el.innerHTML=`<h2>Ustawienia</h2>
  <div class="card"><small>Twoje konto</small><p>${esc(data.email)}</p>
   ${btn('logout','Wyloguj się','','soft wide')}${btn('logoutAll','Wyloguj na wszystkich urządzeniach','','wide')}
   <small>Wylogowanie wyłącza przypomnienia na wybranych urządzeniach.</small></div>
  ${data.study?.admin?adminLink():''}${hoursPanel()}${profileForm(data.profile)}${familyPanel()}
  <div class="card"><h3>Na ekranie głównym</h3><p>iPhone od iOS 16.4: w Safari wybierz Udostępnij → Do ekranu głównego. Otwórz jako aplikację www, a potem uruchom z ikony.</p><p>Android: w menu Chrome wybierz Dodaj do ekranu głównego lub Zainstaluj aplikację.</p></div>
  ${btn('reload','Odśwież','','soft wide')}
  ${participation(data.study,data.shared)}
  <div class="card"><h3>Źródła</h3><p>Nieznany kod sprawdzamy przez serwer lub bezpośrednio z telefonu w <a href="https://world.openfoodfacts.org/" target="_blank" rel="noreferrer">Open Food Facts</a>. Dane © współtwórcy Open Food Facts (ODbL), zdjęcia CC BY-SA. Sprawdź dane z opakowaniem.</p><small>Skaner ZXing · Apache 2.0</small></div>`
  pushState()
 }
}
function stop(){
 scanID++
 control?.stop();control=null
 stream?.getTracks().forEach(t=>t.stop());stream=null
}
function show(title,html){
 stop();$('title').textContent=title
 panel.innerHTML=html+'<p class="error" role="alert" id="err"></p>'
 if(!sheet.open)sheet.showModal()
 sheet.scrollTop=0
}
function close(){stop();sheet.close();panel.innerHTML=''}
function recent(){
 show('Ulubione i ostatnie',data.catalog.map((i,n)=>`<div class="row"><button class="pick" data-a="again" data-id="${n}">${photo(i)}<span>${esc(i.name)}<small>${details(i)}</small></span>＋</button><button aria-label="${i.favorite?'Odepnij':'Przypnij'} ${esc(i.name)}" class="star" data-a="favorite" data-id="${n}">${i.favorite?'★':'☆'}</button></div>`).join('')||empty('Na razie pusto','Tutaj pojawią się zapisane przez Ciebie produkty.'))
}


function form(i={},p=null,shopId=''){
 editing={...i,id:p?.id||'',shopId}
 const places=['Lodówka','Zamrażarka','Spiżarnia']
 show(p?'Edytuj produkt':'Dodaj produkt',`<form id="product">
 ${i.code?`<small>${esc(i.code)} · ${i.source==='missing'?'Brak w bazie. Uzupełnij nazwę.':i.source==='offline'?'Baza nie odpowiada. Uzupełnij nazwę.':i.source==='local'?'Z Twojego katalogu':i.off?'Open Food Facts':'Zapisany kod'}</small>`:''}
 <div class="row"><span id="preview">${photo(i)}</span><div class="grow"><label>Nazwa produktu<input required maxlength="120" name="name" placeholder="np. Skyr" value="${esc(p?.name||i.name)}"></label><small>${details(i)}</small></div></div>
 <label>Data z opakowania<input id="expiry" required type="date" name="expiry_date" min="2000-01-01" max="2199-12-31" value="${p?.expiry_date||''}"></label>
 <div class="chips">${['Dziś','Jutro','+3 dni','+7 dni'].map((t,j)=>btn('date',t,[0,1,3,7][j])).join('')}</div>
 <label>Rodzaj terminu<select name="expiry_type">${['use_by','best_before'].map(t=>`<option value="${t}" ${(p?.expiry_type||i.expiry_type)===t?'selected':''}>${labels(t)}</option>`).join('')}</select></label>
 <div class="row"><label class="grow">Ilość (opcja)<input name="quantity" maxlength="60" placeholder="np. 2 szt." value="${esc(p?.quantity)}"></label><label class="grow">Miejsce<select name="place">${places.map(t=>`<option ${t===i.place?'selected':''}>${t}</option>`).join('')}</select></label></div>
 <label class="check"><input type="checkbox" id="openBox" ${i.opened?'checked':''}> Otwarte opakowanie</label>
 <div id="opened" ${i.opened?'':'hidden'}><label>Otwarto dnia<input name="opened" type="date" max="${today()}" value="${i.opened||today()}"></label><label>Ile dni po otwarciu podaje etykieta?<input type="number" min="1" max="3650" name="days" value="${i.days||''}"></label><small>Obowiązuje wcześniejszy z dwóch terminów.</small></div>
 <label>Cena całości w zł (opcja)<input inputmode="decimal" maxlength="8" placeholder="np. 4,99" name="price" value="${i.priceKnown||i.price?esc(i.price):''}"></label>
 <label>Kategoria<select name="category">${choices(categories,i.category||suggest(i.name||p?.name))}</select></label>
 ${i.waste?'<label>Powód wyrzucenia<select name="reason">'+choices(reasons,i.reason)+'</select></label>':''}
 <details><summary>Zdjęcie i szczegóły</summary>
 <label>Zdjęcie opakowania<input id="picture" type="file" accept="image/*"></label>${btn('clearPic','Usuń zdjęcie')}

 <label>Marka<input name="brand" maxlength="75" value="${esc(i.brand)}"></label><label>Gramatura<input name="size" maxlength="40" value="${esc(i.size)}"></label>
 ${i.off&&i.code?`<a href="https://world.openfoodfacts.org/product/${esc(i.code)}" target="_blank" rel="noreferrer">Open Food Facts · CC BY-SA</a>`:''}</details>
 <button class="wide primary">${p?'Zapisz zmiany':'Dodaj do zapasów'}</button>
 ${p?btn('delete','Usuń produkt',p.id,'wide danger'):'<button class="wide soft" value="next">Zapisz i skanuj kolejny</button>'}</form>`)
 let picked=!!i.category
 const controls=$('product').elements
 controls.category.onchange=()=>{picked=true}
 controls.namedItem('name').oninput=e=>{if(!picked)controls.category.value=suggest(e.target.value)}
 $('openBox').onchange=()=>{$('opened').hidden=!$('openBox').checked}
 $('picture').onchange=async e=>{
  const file=e.target.files[0],session=editing
  if(!file)return
  const url=URL.createObjectURL(file)
  session.processing=true
  try{
   const img=new Image();img.src=url;await img.decode()
   const c=document.createElement('canvas'),s=Math.min(1,270/Math.max(img.naturalWidth,img.naturalHeight))
   c.width=img.naturalWidth*s;c.height=img.naturalHeight*s
   c.getContext('2d').drawImage(img,0,0,c.width,c.height)
   const jpeg=c.toDataURL('image/jpeg',.72)
   if(session===editing&&$('preview')){session.jpeg=jpeg.split(',')[1];$('preview').innerHTML=photo({image:jpeg})}
  }catch{fail(Error('Nie udało się odczytać zdjęcia. Wybierz inne.'))}
  finally{session.processing=false;URL.revokeObjectURL(url)}
 }
}
async function lookup(raw){
 stop()
 const id=scanID,code=raw.replace(/[\s-]/g,'')
 $('scanStatus').textContent='Szukam produktu…'
 try{
  let result=await api('lookup/'+encodeURIComponent(code))
  if(result.source==='offline'&&id===scanID){
   $('scanStatus').textContent='Sprawdzam kod bezpośrednio w Open Food Facts…'
   const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),7000)
   try{
    const url='https://world.openfoodfacts.org/api/v3/product/'+code+'?fields=product_name_pl,product_name,brands,quantity,image_front_small_url,image_url&lc=pl'
    const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:ctrl.signal})
    if(res.status===404)result={source:'missing'}
    if(res.ok){
     const p=(await res.json()).product
     if(p){
      const image=p.image_front_small_url||p.image_url||''
      result={source:'off',off:true,name:String(p.product_name_pl||p.product_name||'').slice(0,120),brand:String(p.brands||'').slice(0,75),size:String(p.quantity||'').slice(0,40),image:image.startsWith('https://images.openfoodfacts.org/images/products/')?image:''}
     }
    }
   }catch{}finally{clearTimeout(timeout)}
  }
  if(id===scanID)form({...result,code})
 }catch(e){if(id===scanID){$('scanStatus').textContent='Spróbuj wpisać kod lub dodaj ręcznie.';fail(e)}}
}
async function scan(){
 show('Skanuj kod',`<video id="video" playsinline muted autoplay></video><p id="scanStatus">Umieść cały kod kreskowy w kadrze.</p>
 <form id="barcode"><label>Numer pod kodem kreskowym<input name="code" inputmode="numeric" placeholder="Wpisz cyfry" maxlength="20" required></label><button class="wide primary">Wyszukaj produkt</button></form>
 <label>Lub wybierz zdjęcie kodu<input type="file" accept="image/*" id="scanFile"></label>
 ${btn('scan','Ponów skanowanie','','wide soft')}${btn('add','Dodaj ręcznie','','wide')}<small>Obraz z aparatu pozostaje na telefonie. Nieznany kod sprawdzimy w Open Food Facts.</small>`)
 const id=scanID
 $('scanFile').onchange=async e=>{
  const f=e.target.files[0];if(!f)return
  stop();const n=scanID
  try{const code=await (await import('/scan.js')).photo(f);if(n===scanID)await lookup(code)}
  catch{if(n===scanID)fail(Error('Kod nieczytelny. Wpisz cyfry pod kodem.'))}
 }
 try{
  const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false})
  if(id!==scanID){camera.getTracks().forEach(t=>t.stop());return}
  stream=camera
  const mod=await import('/scan.js')
  if(id!==scanID)return
  const c=await mod.video(camera,$('video'),v=>{if(id===scanID)lookup(v)})
  if(id===scanID)control=c;else c.stop()
 }catch{if(id===scanID){stop();$('video').hidden=true;$('scanStatus').textContent='Brak podglądu aparatu. Zezwól na dostęp w przeglądarce, wybierz zdjęcie lub wpisz kod.'}}
}


let registration,lastTest='',testMessage='',acknowledged=false
let pushSync=null,deviceActive=false,checkedScope='',pushKey,device='',syncAt=0
function testStatus(message){
 testMessage=message
 const label=$('testStatus')
 if(label){label.textContent=message;label.hidden=!message}
}
const deviceStorage=()=> 'lodowka-push-'+data.deviceScope
function storedDevice(){
 try{return localStorage.getItem(deviceStorage())||''}catch{return ''}
}
function rememberDevice(enabled){
 try{if(enabled)localStorage.setItem(deviceStorage(),device);else localStorage.removeItem(deviceStorage())}catch{}
}
const timePL=v=>new Date(v).toLocaleString('pl-PL',{timeZone:'Europe/Warsaw',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
function nextReminder(){
 const firstDay=Number(new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',hour:'numeric',hourCycle:'h23'}).format(new Date()))>=(data.hour??8)?1:0
 const dates=active().flatMap(p=>[3,1,0].map(offset=>days(p)-offset)).filter(d=>d>=firstDay)
 if(!dates.length)return 'Brak nadchodzących przypomnień dla tych zapasów.'
 const day=Math.min(...dates)
 return 'Najbliższy termin wysyłki · '+(day===0?'dziś':day===1?'jutro':date(addDays(day)))+' o '+hourText(data.hour??8)
}
function pushInfo(state){
 const last=state.last
 let detail=''
 if(last){
  const result=last.shown?'Urządzenie potwierdziło wyświetlenie.':last.status>=200&&last.status<300?'Usługa przyjęła powiadomienie. Brak potwierdzenia wyświetlenia.':'Wysyłka nieudana. '+(last.status?'Kod '+last.status+'.':'Brak połączenia.')
  detail='<p>Ostatnia wysyłka na to urządzenie · '+timePL(last.time)+'<br>'+result+'</p>'
 }
 return '<div class="pushInfo"><b>'+nextReminder()+'</b>'+(state.checked?'<p>Ostatnia kontrola w chmurze · '+timePL(state.checked)+'</p>':'')+detail+'</div>'
}
function updateTip(){
 $('pushTip').hidden=!active().length||deviceActive
}
async function inspectDevice(){
 const scope=data.deviceScope
 const write=html=>{const el=$('notifications');if(el&&data.deviceScope===scope)el.innerHTML=html}
 deviceActive=false
 if(!('serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window)){
  write('<p>Na iPhonie dodaj stronę do ekranu głównego i otwórz ją z ikony. Na Androidzie użyj Chrome.</p>');return
 }
 const remembered=storedDevice()
 if(checkedScope!==scope){device=remembered||crypto.randomUUID();checkedScope=scope;testMessage='';lastTest=''}
 if(Notification.permission==='denied'){
  rememberDevice(false)
  write('<p>Zezwól na powiadomienia w ustawieniach telefonu i przeglądarki, potem wróć tutaj.</p>');return
 }
 if(!registration){
  await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'})
  registration=await navigator.serviceWorker.ready
 }
 if(!pushKey){
  const {key}=await api('key')
  pushKey=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0))
 }
 let sub=await registration.pushManager.getSubscription()
 if(remembered&&!sub&&Notification.permission==='granted'){
  try{sub=await subscribe()}catch{}
 }
 const state=sub&&Notification.permission==='granted'?await api('push',{...sub.toJSON(),action:'sync',device}):{}
 if(scope!==data.deviceScope)return
 deviceActive=!!state.active
 if(deviceActive)rememberDevice(true)
 const repair=state.expired||!!remembered
 write(deviceActive?'<b>Włączone na tym urządzeniu</b>'+pushInfo(state)+btn('test','Wyślij test','','primary wide')+'<p id="testStatus" role="status" hidden></p>'+btn('renew','Odnów połączenie','','soft wide')+btn('off','Wyłącz powiadomienia','','wide'):
 (repair?'<p>Połączenie tego urządzenia wymaga odnowienia.</p>':Notification.permission==='granted'?'<p>Telefon zezwala na powiadomienia. Włącz też przypomnienia dla tego konta.</p>':'')+btn(repair?'renew':'on',repair?'Odnów połączenie':'Włącz powiadomienia','','primary wide'))
 if(deviceActive)testStatus(testMessage)
}
function pushState(){
 if(!data.deviceScope)return
 if(pushSync)return pushSync
 pushSync=inspectDevice().then(()=>{syncAt=Date.now()}).catch(()=>{
  const el=$('notifications')
  if(el)el.innerHTML='<p>Nie można potwierdzić rejestracji urządzenia.</p>'+btn('retrySync','Sprawdź ponownie')
 }).finally(()=>{pushSync=null;updateTip()})
 return pushSync
}
function subscribe(){
 return registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey})
}
async function push(action){
 const enable=action==='on'||action==='renew'
 if(enable&&Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted')throw Error('Powiadomienia wymagają Twojej zgody.')
 let sub=await registration.pushManager.getSubscription()
 if(action==='renew'&&sub){
  await sub.unsubscribe()
  sub=null
 }
 if(enable&&!sub){
  try{sub=await subscribe()}catch{throw Error('Nie udało się połączyć. Sprawdź zgodę w telefonie i uruchom aplikację z ikony na ekranie głównym.')}
 }
 if(!sub){await pushState();throw Error('Włącz ponownie powiadomienia.')}
 if(action==='test'){
  lastTest=crypto.randomUUID()
  acknowledged=false
  testStatus('Wysyłam test…')
  try{
   await api('push',{endpoint:sub.endpoint,action,testId:lastTest})
   if(!acknowledged)testStatus('Usługa przyjęła test. Czekam na potwierdzenie z urządzenia…')
   const id=lastTest
   setTimeout(()=>{
    if(lastTest===id&&!acknowledged)testStatus('Brak potwierdzenia z urządzenia. Sprawdź centrum powiadomień i tryb skupienia. Jeśli testu nie ma, wybierz „Odnów połączenie”.')
   },20000)
  }catch(e){if(!acknowledged)testStatus(e.message)}
  return
 }
 lastTest=''
 testStatus('')
 await api('push',{...sub.toJSON(),device,action:enable?'on':'off'})
 rememberDevice(enable)
 if(!enable)await sub.unsubscribe()
 await pushState()
 msg(enable?(action==='renew'?'Odnowiono połączenie. Wyślij test.':'Włączono przypomnienia'):'Wyłączono przypomnienia')
}
function go(next){view=next;render();window.scrollTo(0,0)}
function reset(){filter='Wszystkie';$('search').value='';$('search').hidden=true}
async function run(fn){
 if(busy)return
 busy=true
 try{await fn()}catch(e){fail(e)}finally{busy=false}
}
document.addEventListener('submit',e=>{
 e.preventDefault()
 const formEl=e.target,fields=Object.fromEntries(new FormData(formEl)),next=e.submitter?.value==='next'
 if(formEl.id==='barcode')return lookup(fields.code)
 run(async()=>{
  if(formEl.id==='baseline'){
   if(!/^\d{1,6}([.,]\d{1,2})?$/.test(fields.amount.trim()))throw Error('Podaj kwotę z dokładnością do grosza.')
   await api('study',{action:'baseline',items:Number(fields.items),cents:Math.round(Number(fields.amount.replace(',','.'))*100)})
   close();await load();msg('Zapisano porównanie');return
  }
  if(formEl.id==='accountPrefs'){
   await api('activity',{action:'profile',label:fields.label,allow:fields.allow==='on'})
   await load();msg('Zapisano ustawienia konta');return
  }
  if(formEl.id==='fridgeName')return familyAction(fields.ref?{action:'rename',...fields}:{action:'new',title:fields.title})
  if(formEl.id==='acceptFamily')return familyAction({action:'accept',...fields})
  if(formEl.id==='shopping'){await api('shop',fields);formEl.reset();await load();msg('Dodano do listy zakupów');return}
  if(editing.processing)throw Error('Poczekaj chwilę na zdjęcie.')
  if(!$('openBox').checked){fields.opened='';fields.days=0}
  const {id,shopId,code,image,jpeg,off}=editing
  const item={id,shopId,code,image,jpeg,off,...fields}
  await api('save',item)
  close();reset();view='home';msg('Zapisano produkt')
  await load();window.scrollTo(0,0)
  if(next)await scan()
 })
})
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-a]')
 if(!b)return
 const {a,id}=b.dataset,p=data.products.find(p=>p.id===id)
 if(a==='close'){close();return}
 if(busy)return
 if(a==='logout')return run(signOut)
 if(a==='logoutAll'&&confirm('Zakończyć wszystkie sesje i wyłączyć powiadomienia na wszystkich urządzeniach?'))return run(()=>signOut(true))
 if(a==='admin'&&data.study?.admin){adminReport=null;reset();go('admin');return}
 if(a==='refreshAdmin')return refreshAccounts()
 if(a==='adminFilter'){adminFilter=id;redrawAccounts();return}
 if(a==='askTest'||a==='sendAdminTest'){
  const user=adminReport?.users.find(u=>u.code===id),device=b.dataset.device||''
  if(view!=='admin'||!data.study?.admin||!user?.allow||!user.devices.some(d=>d.enabled&&(!device||device===d.code)))return
  if(a==='askTest')return show('Wyślij powiadomienie?',testConfirmation(user,device))
  return run(async()=>{
   b.disabled=true;b.textContent='Wysyłam…'
   try{
    const r=await api('admin',{account:id,device,confirm:true})
    if(sheet.open)close()
    msg('Przyjęte przez usługę · '+r.accepted+' z '+r.devices+(r.failed?' · Błędy '+r.failed:''))
    await refreshAccounts()
    setTimeout(()=>{if(view==='admin'&&!sheet.open)refreshAccounts()},5000)
   }catch(e){
    b.textContent='Zamknij i sprawdź status w panelu'
    b.dataset.a='close';b.disabled=false
    await refreshAccounts()
    throw e
   }
  })
 }
 if(['stats','group'].includes(a)){period='';reset();go(a);return}
 if(a==='shelf'){shelf=id;render();return}
 if(a==='stock'){
  const items=displayGroups[Number(id)]
  if(items.length===1)return form(items[0].info,items[0])
  return show(items[0].name,items.map((item,k)=>btn('edit','Wpis '+(k+1)+' · '+esc(item.quantity||'Brak ilości')+' · '+esc(item.info.place||'Lodówka'),item.id,'soft wide')).join(''))
 }
 if(a==='addFridge')return addFridge()
 if(a==='makeFridge')return fridgeNameForm()
 if(a==='expandFridges'){showAllFridges=!showAllFridges;$('fridgeList').innerHTML=fridgeList();return}
 if(a==='chooseFridge'||a==='renameFridge'){
  const item=data.family?.fridges.find(p=>p.ref===id)
  if(!item)return
  if(a==='renameFridge')return fridgeNameForm(item)
  if(item.current)return
  return run(()=>familyAction({action:'switch',ref:id}))
 }
 if(a==='joinFamily')return familyJoin()
 if(a==='copyFamily'){
  const input=$('familyCode')
  return run(async()=>{try{await navigator.clipboard.writeText(input.value);$('err').textContent='Kod skopiowany.'}catch{input.select();$('err').textContent='Skopiuj zaznaczony kod.'}})
 }
 if(a==='inviteFamily'){
  if(!confirm('Udostępnić lodówkę „'+currentFridge().title+'”? Osoba z kodem uzyska dostęp do jej zapasów, zdjęć, historii, statystyk i zakupów oraz będzie mogła je zmieniać. Poprzedni kod tej lodówki wygaśnie.'))return
  return run(()=>familyAction({action:'create'}))
 }
 if(a==='switchFamily')return run(()=>familyAction({action:'switch',ref:'home'}))
 if(a==='cancelFamily')return run(()=>familyAction({action:'cancel'}))
 if(a==='expel'||a==='leaveFamily'){
  if(!confirm(a==='expel'?'Odebrać tej osobie dostęp? Wspólne produkty i zakupy zostaną w lodówce.':'Opuścić rodzinę? Wspólne wpisy zostaną u gospodarza. Do ponownego dołączenia potrzebny będzie nowy kod.'))return
  return run(()=>familyAction({action:a==='expel'?'remove':'leave',ref:id}))
 }
 if(a==='shopItem'){
  const item=data.shopping.find(p=>p.id===id)
  if(item)show(item.name,btn('toFridge','Przenieś do zapasów',id,'primary wide')+btn('removeShop','Usuń z listy',id,'danger wide'))
  return
 }
 if(['home','options','shop','market','fridge','history'].includes(a)){reset();go(a);if(a!=='shop')load();return}
 if(a==='excel'&&report)return download(report)
 if(a==='learn')return show('Udział w badaniu',participation(data.study,data.shared)+btn('decline','Pomiń','','wide'))
 if(a==='survey')return show('Krótka ankieta',survey())
 if(a==='baseline'&&report)return show('Straty przed pomiarem',baseline(report.comparison))
 if(['decline','join','leave','skip','rate','clearBaseline'].includes(a)){
  if(a==='clearBaseline'&&!confirm('Usunąć porównanie 14 dni? Historia produktów zostanie zachowana.'))return
  return run(async()=>{
   await api('study',a==='rate'?{action:a,rating:Number(id)}:{action:a})
   close();await load()
   msg(({decline:'Zawsze możesz dołączyć w Statystykach',join:'Zapisano zgodę',leave:'Wycofano zgodę',skip:'Pominięto ankietę',rate:'Dziękujemy za ocenę!',clearBaseline:'Usunięto porównanie'})[a])
  })
 }
 if(a==='discard'&&p)return show('Dlaczego wyrzucasz produkt?',reasons.slice(1).concat(reasons[0]).map(r=>btn('waste',r===reasons[0]?'Pomiń':r,id,r===reasons[0]?'wide':'soft wide')).join(''))
 if(a==='reload')return location.reload()
 if(a==='filter'){filter=id;render();return}
 if(a==='find'){$('search').hidden=!$('search').hidden;$('search').value='';if(!$('search').hidden)$('search').focus();render();return}
 if(a==='date'){$('expiry').value=addDays(+id);return}
 if(a==='clearPic'){editing.image='';editing.jpeg='';$('picture').value='';$('preview').innerHTML=photo({});return}
 if(a==='scan')return scan()
 if(a==='add')return form(view==='fridge'&&shelf!=='Wszystko'?{place:shelf}:{})
 if(a==='recent')return recent()
 if(a==='again')return form(data.catalog[+id])
 if(a==='edit'&&p)return form(p.info,p)
 if(a==='toFridge'){
  const name=data.shopping.find(x=>x.id===id).name
  return form(data.catalog.find(x=>x.name.toLowerCase()===name.toLowerCase())||{name},null,id)
 }
 if(a==='used'&&p)return show(p.name,btn('use','Zużyto',id,'primary wide')+btn('buy','Zużyto i dodaj do zakupów',id,'soft wide')+btn('discard','Wyrzucono',id,'wide'))
 if(a==='delete'&&!confirm('Usunąć ten wpis z zapasów i historii?'))return
 run(async()=>{
  if(a==='favorite'){
   const i=data.catalog[+id]
   await api('favorite',{code:i.code||'name:'+i.name.toLowerCase()})
   await load();if(sheet.open)recent();return
  }
  if(a==='retrySync')return pushState()
  if(['on','off','test','renew'].includes(a))return push(a)
  if(['toggle','removeShop'].includes(a)){
   await api('shop',{id,remove:a==='removeShop',done:!data.shopping.find(x=>x.id===id)?.done})
   if(sheet.open)close()
  }
  else if(['use','waste','restore','delete','buy'].includes(a)){
   await api('status',{id,action:a==='use'?'used':a,reason:a==='waste'&&b.textContent!=='Pomiń'?b.textContent:undefined})
   close();msg(a==='buy'?'Dodano do listy zakupów':'Zaktualizowano zapasy')
  }
  await load()
 })
})
document.addEventListener('input',e=>{
 if(e.target.id==='apSearch'){adminQuery=e.target.value;redrawAccounts()}
})
document.addEventListener('change',e=>{
 if(e.target.id==='hour'){
  const el=e.target,hour=Number(el.value)
  if(busy){el.value=data.hour;return}
  return run(async()=>{
   el.disabled=true
   try{await api('hour',{hour});data.hour=hour;render();msg('Godzina przypomnień · '+hourText(hour))}
   finally{el.disabled=false;el.value=data.hour}
  })
 }
 if(e.target.id==='period'&&report){
  period=e.target.value
  $('other').innerHTML=dashboard(report,data,period)
 }
})
$('search').oninput=render
sheet.oncancel=stop
window.addEventListener('pagehide',stop)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&$('video'))stop()
 if(!document.hidden){activity();syncAt=0;if(!sheet.open&&view!=='shop')load();else if('Notification'in window&&Notification.permission==='granted')pushState()}
})
navigator.serviceWorker?.addEventListener('message',e=>{
 if(lastTest&&e.data?.type==='push-test'&&e.data.id===lastTest){
  acknowledged=true
  testStatus('Urządzenie odebrało test. Jeśli nie widzisz banera, sprawdź centrum powiadomień i tryb skupienia.')
 }
 if(e.data?.type==='push-changed')pushState()
 if(e.data==='due'&&!sheet.open){reset();filter='Do 3 dni';go('home');load()}
})
setInterval(()=>{if(!document.hidden&&!sheet.open&&['home','fridge'].includes(view))load()},60000)
setInterval(()=>{if(!document.hidden&&!busy&&!sheet.open&&view==='market')load()},15000)
load()
