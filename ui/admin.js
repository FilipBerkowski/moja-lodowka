const esc=v=>String(v??'').replace(/[<>&"']/g,x=>'&#'+x.charCodeAt(0)+';')
const time=v=>v?new Date(v).toLocaleString('pl-PL',{timeZone:'Europe/Warsaw',hour:'2-digit',minute:'2-digit',day:'numeric',month:'short'}):'brak pomiaru'
const name=u=>u.label||u.code
const ready=u=>u.allow&&u.devices.some(d=>d.enabled)
const btn=(a,t,c='soft',attrs='')=>`<button type="button" class="${c}" data-a="${a}" ${attrs}>${t}</button>`
export function profileForm(p){
 if(!p)return ''
 return `<form id="accountPrefs" class="card"><div class="row"><h3 class="grow">Moje konto</h3><span class="tag">${p.code}</span></div>
 <p>Administrator widzi kod konta, podpis, ostatnią aktywność, liczbę aktywnych dni z 30 dni oraz statusy urządzeń i testów.</p>
 <label>Podpis dla administratora (opcja)<input name="label" maxlength="32" autocomplete="off" placeholder="Imię lub pseudonim" value="${esc(p.label)}"></label>
 <label class="check"><input name="allow" type="checkbox" ${p.allow?'checked':''}>Zezwalam administratorowi na wysyłanie testów na moje urządzenia z włączonymi powiadomieniami.</label>
 <small>Wycofasz zgodę, odznaczając pole i zapisując ustawienia. Przypomnienia o produktach działają niezależnie.</small>
 <button class="soft wide">Zapisz ustawienia konta</button></form>`
}
export const adminLink=()=>btn('admin','Panel administratora','primary wide')
const state=t=>!t?'Brak testów w ostatnich 30 dniach':t.shown?'Potwierdzono wyświetlenie · '+time(t.shown):t.status===null?'W trakcie wysyłki':t.status>=200&&t.status<300?'Przyjęto do wysyłki · '+time(t.sent)+' · bez potwierdzenia wyświetlenia':'Błąd '+(t.status||'połączenia')+' · '+time(t.sent)
function deviceView(u,d){
 const test=btn('askTest','Wyślij test','soft wide',`data-id="${u.code}" data-device="${d.code}"`)
 return `<div class="apDevice"><div class="row"><b class="grow">${d.service}</b><span class="tag ${d.enabled?'':'late'}">${d.enabled?'Zarejestrowano':'Wygasło'}</span></div><small>${d.code}</small>
 <p>${state(d.test)}</p>${u.allow&&d.enabled?test:''}</div>`
}
function userCard(u){
 const enabled=u.devices.filter(d=>d.enabled).length
 return `<article class="card apUser">
 <div class="row"><div class="grow"><h3>${esc(name(u))}</h3>${u.label?'<small>'+u.code+'</small>':''}</div>
 ${u.active?'<span class="tag">Do 3 min</span>':''}</div>
 <p>Ostatnia aktywność · ${time(u.last)}</p>
 <div class="apFacts"><span>7 dni <b>${u.days7}</b></span><span>30 dni <b>${u.days30}</b></span><span>Push <b>${enabled}</b></span></div>
 <small>${u.allow?'Zgoda na testy':'Brak zgody na testy'} · Przypomnienia o ${String(u.hour).padStart(2,'0')}:00</small>
 ${ready(u)?btn('askTest',enabled===1?'Wyślij test':'Wyślij test na wszystkie ('+enabled+')','primary wide','data-id="'+u.code+'"'):''}
 ${u.lastTest?'<p class="apResult">Ostatni test · '+state(u.lastTest)+'</p>':''}
 <details data-user="${u.code}"><summary>Urządzenia i szczegóły</summary>
 <small>Pierwszy pomiar · ${time(u.first)}</small>
 ${u.devices.map(d=>deviceView(u,d)).join('')||'<p>Brak zarejestrowanych urządzeń.</p>'}
 <small>W czacie możesz napisać „Wyślij test do ${u.code}”. Aby wskazać jedno urządzenie, dodaj jego kod D-…</small></details>
 </article>`
}
const counters=r=>[['Konta',r.total],['Ostatnie 3 min',r.active],['Aktywni w 7 dni',r.week],['Gotowi do testu',r.ready]].map(([label,n])=>'<div><strong>'+n+'</strong><small>'+label+'</small></div>').join('')
export function adminPage(){
 return `<div class="row"><h2>Administrator</h2>${btn('options','Wróć')}</div>
 <div class="summaryBox apMetrics" id="apMetrics">Wczytuję konta…</div>
 <div class="row"><h3 class="grow">Użytkownicy</h3>${btn('refreshAdmin','Odśwież')}</div>
 <label><input id="apSearch" type="search" aria-label="Szukaj użytkownika" placeholder="Podpis lub kod konta"></label>
 <div class="chips" id="apFilters">${[['all','Wszyscy'],['active','Ostatnie 3 min'],['ready','Testy'],['noPush','Bez push']].map(([key,title])=>btn('adminFilter',title,key==='all'?'on':'','data-id="'+key+'"')).join('')}</div>
 <small id="apInfo" role="status"></small><div id="apResults"></div>
 <div class="card"><h3>Jak czytać aktywność?</h3><p>Ostatnie 3 minuty oznaczają otwarcie lub użycie aplikacji. Liczby przy 7 i 30 dniach pokazują, w ilu dniach konto było aktywne. Push to liczba aktywnych rejestracji. Jeden telefon może mieć ich kilka.</p>
 <small>Pomiar dla pojedynczych kont rozpoczyna się od pierwszego użycia nowej wersji. Potwierdzenie wyświetlenia nie mówi, czy ktoś przeczytał powiadomienie.</small></div>`
}
export function fillReport(r,filter,query){
 const get=id=>document.getElementById(id)
 if(!get('apResults'))return
 const open=new Set([...document.querySelectorAll('details[data-user][open]')].map(e=>e.dataset.user))
 const q=query.trim().toLowerCase()
 const items=r.users.filter(u=>(u.code+' '+u.label+' '+u.devices.map(d=>d.code).join(' ')).toLowerCase().includes(q)&&
  (filter==='all'||filter==='active'&&u.active||filter==='ready'&&ready(u)||filter==='noPush'&&!u.devices.some(d=>d.enabled)))
 get('apMetrics').innerHTML=counters(r)
 get('apInfo').textContent='Widoczne konta · '+items.length+' z '+r.total+' · '+time(r.asOf)
 get('apResults').innerHTML=items.map(userCard).join('')||'<p class="card">Brak pasujących kont.</p>'
 for(const el of document.querySelectorAll('details[data-user]'))el.open=open.has(el.dataset.user)
 for(const el of get('apFilters').querySelectorAll('button'))el.classList.toggle('on',el.dataset.id===filter)
}
export function testConfirmation(u,device){
 const targets=u.devices.filter(d=>d.enabled&&(!device||device===d.code))
 return `<b>${esc(name(u))}</b><p>${u.code}</p><p>${targets.map(d=>d.service+' · '+d.code).join('<br>')}</p>
 <div class="card">Test powiadomień od administratora Mojej lodówki. Nie musisz nic robić.</div>
 ${btn('sendAdminTest','Wyślij teraz ('+targets.length+')','primary wide','data-id="'+u.code+'" data-device="'+(device||'')+'"')}${btn('close','Anuluj','wide')}`
}
