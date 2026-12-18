import {download} from './excel.js'
const money=n=>(n/100).toLocaleString('pl-PL',{style:'currency',currency:'PLN'})
const percent=(n,d)=>d?Math.round(100*n/d)+'%':'—'
const month=m=>new Date(m+'-01T12:00Z').toLocaleDateString('pl-PL',{month:'long',year:'numeric'})
const short=d=>d.split('-').reverse().join('.')
const button=(a,t,cls='soft wide')=>`<button type="button" class="${cls}" data-a="${a}">${t}</button>`
const stat=(label,n)=>`<div><small>${label}</small><strong>${n}</strong></div>`
const line=(label,n)=>`<div class="metric"><span>${label}</span><b>${n}</b></div>`
const bar=(n,max,color='#298565')=>`<svg height="9" width="100%" aria-hidden="true"><rect width="100%" height="9" rx="4" fill="#ecf1ec"/><rect width="${max?100*n/max:0}%" height="9" rx="4" fill="${color}"/></svg>`
function breakdown(title,part){
 const values=Object.entries(part).sort((a,b)=>b[1]-a[1])
 if(!values.length)return ''
 return '<div class="card"><h3>'+title+'</h3>'+values.map(([k,n])=>line(k,n)+bar(n,values[0][1])).join('')+'</div>'
}
function trends(r,selected){
 const all=Object.entries(r.series).filter(([m])=>!selected||m<=selected).slice(-6)
 const max=Math.max(1,...all.map(([,v])=>v.waste))
 if(!all.length)return ''
 const rows=all.map(([m,v])=>line(month(m),v.waste+' · '+(v.priced||!v.waste?money(v.cents):'brak cen'))+bar(v.waste,max,'#d67953')).join('')
 const [m,v]=all.at(-1),prevMonth=new Date(Date.parse(m+'-01')-86400000).toISOString().slice(0,7),prev=r.series[prevMonth]
 const change=prev?v.waste-prev.waste:null
 return '<div class="card"><h3>Wyrzucone produkty</h3>'+rows+
 (prev?'<p>'+month(m)+' względem '+prevMonth+' · '+(change>0?'+':'')+change+' szt.'+(prev.waste?' ('+(change>0?'+':'')+Math.round(100*change/prev.waste)+'%)':'')+'</p>':'')+
 '<small>Do 6 miesięcy z danymi. Kwoty obejmują wpisane ceny. Bieżący miesiąc jeszcze trwa.</small></div>'
}
function compare(r){
 const c=r.comparison
 if(r.group)return c?'<div class="card"><h3>Porównanie 14 dni</h3>'+line('Lodówki',c.homes)+line('Przed pomiarem',money(c.before))+line('W czasie pomiaru',money(c.after))+line('Różnica przed − po',money(c.before-c.after))+'<small>Łączne straty dla zakończonych pomiarów z kompletem cen i historią zużycia lub wyrzucenia. Kwoty początkowe są deklarowane.</small></div>':''
 if(!c)return '<div class="card"><h3>Czy wyrzucasz mniej?</h3><p>Podaj straty z ostatnich 14 dni, a porównamy je z kolejnymi 14 dniami korzystania z lodówki.</p>'+button('baseline','Rozpocznij porównanie')+'</div>'
 const complete=c.to<r.today&&c.after.priced===c.after.waste&&c.after.used+c.after.waste>0
 return '<div class="card"><h3>Porównanie 14 dni</h3><p>'+short(c.from)+' – '+short(c.to)+'</p>'+line('Poprzednie 14 dni',c.items+' · '+money(c.cents))+line('W trakcie pomiaru',c.after.waste+' · '+money(c.after.cents))+
 (complete?line('Różnica przed − po',money(c.cents-c.after.cents))+'<small>Dodatnia różnica oznacza mniejsze odnotowane straty. Wynik zależy od kompletności wpisów.</small>':'<small>'+(r.today<=c.to?'Pomiar trwa. Oznaczaj zużycie i wpisuj ceny wyrzuconych produktów.':'Brakuje wpisów w historii lub cen wyrzuconych produktów.')+'</small>')+button('baseline','Popraw dane początkowe')+button('clearBaseline','Usuń porównanie','wide danger')+'</div>'
}
export function participation(s,shared){
 return `<div class="card"><h3>Dobrowolne badanie</h3>
 <p>${s.since?'Udział od '+short(s.since):s.joined?'Czekamy na zgodę pozostałych domowników.':'Twoje statystyki są prywatne.'}</p>
 <p>Właściciel aplikacji bada marnowanie żywności. Panel pokazuje zbiorcze liczby produktów, kategorie, powody, kwoty strat, porównania, dni aktywności, zużycie po przypomnieniu i oceny. Nie pokazuje nazw produktów ani danych kont. Właściciel może pobrać raport do Excela.</p>
 <small>Wyniki od zgody dla minimum 3 lodówek. ${shared?'Potrzebna jest zgoda wszystkich domowników. Po zmianie składu rodziny pomiar grupowy liczymy od nowa. ':''}Udział jest opcjonalny. Zgodę wycofasz tutaj w każdej chwili. Wycofanie zgody usuwa ocenę i wyklucza lodówkę z kolejnych raportów. Wcześniej pobrane pliki pozostają u odbiorcy.</small>
 ${button(s.joined?'leave':'join',s.joined?'Wycofaj zgodę':'Zgadzam się na udział',s.joined?'wide danger':'wide primary')}
 ${s.joined&&s.surveyOn?(s.surveyOn<=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Warsaw'})?button('survey',s.rating?'Twoja ocena · '+s.rating+'/5 · Zmień':'Oceń aplikację'):'<p>Ankieta od '+short(s.surveyOn)+'</p>'):''}</div>`
}
export function survey(){
 return '<p>Jak oceniasz korzystanie z Mojej lodówki po 30 dniach?</p><div class="ratings">'+[1,2,3,4,5].map(n=>`<button class="soft" data-a="rate" data-id="${n}">${n}</button>`).join('')+'</div><small>1 – bardzo źle · 5 – bardzo dobrze</small>'+button('skip','Pomiń ankietę','wide')
}
export function baseline(c){
 return `<form id="baseline"><p>Wpisz łączne straty gospodarstwa z 14 dni poprzedzających ${c?short(c.from):'dzisiejszy dzień'}. Skorzystaj z własnych zapisków. Jeśli nie znasz kwoty, zacznij pomiar później.</p>
 <label>Liczba wyrzuconych produktów<input required type="number" inputmode="numeric" name="items" min="0" max="9999" value="${c?.items??''}"></label>
 <label>Łączna wartość w zł<input required type="text" inputmode="decimal" name="amount" maxlength="10" value="${c?c.cents/100:''}"></label>
 <button class="primary wide">Zapisz porównanie</button></form>`
}
export function dashboard(r,data,selected){
 const top='<div class="row"><h2>'+(r.group?'Panel badania':'Statystyki')+'</h2>'+(r.group?button('stats','Moja lodówka','soft'):button('history','Historia','soft'))+'</div>'
 if(r.locked)return top+'<div class="card"><h3>Czekamy na uczestników</h3><p>Raport i eksport będą dostępne od '+r.min+' lodówek z aktywną zgodą i danymi.</p></div>'
 const v=r.series[selected]||r.total,done=v.used+v.waste
 const options=Object.keys(r.series).reverse().map(m=>`<option value="${m}" ${m===selected?'selected':''}>${month(m)}</option>`).join('')
 const admin=r.group?'<p>Wyłącznie od zgody. Miesiące, kategorie, powody, ankiety i porównania pokazujemy od 3 lodówek. Grupy mogą się różnić między miesiącami.</p>':''
 return top+`<div class="summaryBox"><label>Okres<select id="period"><option value="">Cała historia</option>${options}</select></label>
 <div class="metricGrid">${stat('Dodano',v.added)}${stat('Zużyto',v.used)}${stat('Wyrzucono',v.waste)}${stat('Wartość strat',v.waste&&!v.priced?'—':money(v.cents))}</div>
 <small>${v.waste?'Cena podana dla '+v.priced+' z '+v.waste+' wyrzuconych produktów.':'Brak wpisów o wyrzuceniu w tym okresie.'}</small></div>
 <div class="card"><h3>Jak wykorzystujesz zapasy?</h3>
 ${r.group?line('Lodówki',v.homes):''}
 ${line('Zużyto do dnia terminu',percent(v.onTime,v.used))}
 ${bar(v.onTime,v.used)}
 <small>${v.onTime} z ${v.used} zużytych produktów</small>
 ${line('Udział wyrzuconych',percent(v.waste,done))}
 ${line('Zużyto po powiadomieniu',v.afterPush)}
 ${line(r.group?'Aktywne dni łącznie':'Dni aktywności',v.days)}
 <details><summary>Jak liczymy wyniki?</summary><small>Jeden wpis to jeden produkt, niezależnie od ilości. Udział wyrzuconych liczymy wśród zużytych i wyrzuconych. Obowiązuje wcześniejszy termin po otwarciu. Liczymy dni otwarcia aplikacji oraz zużycie po potwierdzonym wyświetleniu przypomnienia na urządzeniu w lodówce. Oba pomiary zaczynają się od wprowadzenia statystyk. Usunięcie wpisu zmienia historię. Czas polski.</small></details></div>
 ${trends(r,selected)}${breakdown('Co najczęściej się marnuje?',v.categories)}${breakdown('Powody wyrzucenia',v.reasons)}
 <h2 class="sectionTitle">Cały okres</h2>
 ${admin}${compare(r)}
 ${r.survey?'<div class="card"><h3>Ankieta po 30 dniach</h3>'+line('Średnia ocena',r.survey.mean.toFixed(1).replace('.',',')+' / 5')+line('Odpowiedzi',r.survey.n)+'</div>':''}
 ${button('excel','Pobierz wszystkie miesiące · Excel','primary wide')}
 ${!r.group&&data.study.admin?button('group','Panel badania · właściciel'):''}
 ${r.group?'':participation(data.study,data.shared)}`
}
export {download}
