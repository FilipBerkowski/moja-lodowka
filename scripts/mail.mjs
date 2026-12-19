import {spawn} from 'node:child_process'
export function sendCode(address,purpose,code){
  const operation=purpose==='reset'?'zmianę hasła':'założenie konta'
  const text='Potwierdź '+operation+' w aplikacji Moja lodówka.\n\n'+code+'\n\nWklej ten kod w oknie lodowka.filipberkowski.pl. Kod wygasa po 15 minutach. Nie udostępniaj go innym. Jeśli to nie Ty, zignoruj tę wiadomość.'
  const body=Buffer.from(text,'utf8').toString('base64').match(/.{1,76}/g).join('\n')
  const mail=['To: '+address,'From: Moja lodowka <lodowka@filipberkowski.pl>',
    'Subject: Moja lodowka - jednorazowy kod potwierdzenia','MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',body,''].join('\n')
  return new Promise((resolve,reject)=>{
    const proc=spawn('/usr/sbin/sendmail',['-i','-t'],{timeout:10000,stdio:['pipe','ignore','ignore']})
    proc.once('error',reject)
    proc.stdin.once('error',reject)
    proc.once('close',status=>status===0?resolve():reject(new Error('Delivery unavailable')))
    proc.stdin.end(mail)
  })
}
