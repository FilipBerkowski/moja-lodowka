const get=id=>document.getElementById(id)
const form=get('authForm'), password=get('password'), confirm=get('confirm')
const submit=get('submit'), change=get('switch'), reveal=get('reveal')
const online=document.documentElement.dataset.online==='true'
let register=false,reset=false
get('recovery').hidden=!online
function message(text=''){
  get('error').textContent=text
  get('error').hidden=!text
}
function showPassword(show){
  password.type=confirm.type=show?'text':'password'
  reveal.textContent=show?'Ukryj':'Pokaż'
  reveal.setAttribute('aria-pressed',String(show))
}
function updateLabels(){
  const challenge=online&&register
  get('verification').hidden=get('code').disabled=!challenge
  get('code').required=challenge
  get('recovery').hidden=!online||register
  submit.textContent=get('heading').textContent=register?'Załóż konto':'Zaloguj się'
  document.title='Moja lodówka • '+get('heading').textContent
  get('subtitle').textContent=register?'Utwórz swoją lodówkę. Domowników możesz zaprosić później.':'Wróć do swoich zapasów i listy zakupów.'
  change.textContent=register?'Zaloguj się':'Załóż konto'
  get('question').textContent=register?'Masz już konto?':'Nie masz jeszcze konta?'
  form.action=register?'/auth/register':'/auth/login'
  if(reset){
    form.action='/auth/reset'
    submit.textContent=get('heading').textContent='Zmień hasło'
    document.title='Moja lodówka • Zmiana hasła'
    get('subtitle').textContent='Poproś o kod, a następnie ustaw nowe hasło. Zmiana wyloguje Cię na wszystkich urządzeniach.'
    get('question').textContent='Pamiętasz hasło?'
  }
  get('repeat').hidden=confirm.disabled=!register
  confirm.required=register
  password.autocomplete=register?'new-password':'current-password'
}
get('forgot').onclick=()=>switchMode(true)
change.onclick=()=>switchMode(false)
function switchMode(recover){
  reset=recover
  get('code').value=get('sent').textContent=''
  register=!register
  message()
  showPassword(false)
  password.value=confirm.value=''
  updateLabels()
  get('email').focus()
}
get('sendCode').onclick=async()=>{
  if(!get('email').reportValidity())return
  get('sendCode').disabled=true
  message()
  get('sent').textContent='Wysyłam…'
  try{
    const r=await fetch('/auth/code',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:get('email').value,purpose:reset?'reset':'register'})})
    const result=await r.json()
    get('sent').textContent=r.ok?(reset?'Jeśli konto istnieje, otrzymasz kod.':'Jeśli adres jest wolny, otrzymasz kod.')+' Kod działa przez 15 minut. Sprawdź też spam.':result.error
    if(r.ok)get('code').focus()
  }catch{get('sent').textContent='Brak połączenia. Spróbuj ponownie.'}
  finally{get('sendCode').disabled=false}
}
reveal.onclick=()=>showPassword(password.type==='password')
form.oninput=()=>message()
form.onsubmit=async event=>{
  event.preventDefault()
  if(submit.disabled)return
  if(register && [...password.value].length<15){
    message('Hasło musi mieć co najmniej 15 znaków.')
    return password.focus()
  }
  if(register && password.value!==confirm.value){
    message('Hasła muszą być takie same.')
    return confirm.focus()
  }
  message()
  submit.disabled=change.disabled=get('forgot').disabled=true
  submit.textContent=reset?'Zmieniam hasło…':register?'Tworzę konto…':'Loguję…'
  try{
    const response=await fetch(form.action,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:get('email').value,password:password.value,...(online&&register?{code:get('code').value}:{})})})
    const data=await response.json()
    if(!response.ok){message(data.error||'Spróbuj ponownie.');return}
    if(reset){
      switchMode(false)
      get('subtitle').textContent='Hasło zmienione. Zaloguj się nowym hasłem.'
      return
    }
    form.reset()
    try{localStorage.setItem('ml-account-change',crypto.randomUUID())}catch{}
    location.replace(new URLSearchParams(location.search).get('due')==='1'?'/?due=1':'/')
  }catch{message('Brak połączenia z aplikacją. Spróbuj ponownie.')}
  finally{submit.disabled=change.disabled=get('forgot').disabled=false;submit.textContent=get('heading').textContent}
}
window.addEventListener('storage',event=>{if(event.key==='ml-account-change')location.reload()})
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
