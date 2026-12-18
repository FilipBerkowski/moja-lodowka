// Small uncompressed OOXML workbook. User text is always an inline string.
const utf8=new TextEncoder()
function archive(files){
 const bytes=(...values)=>new Uint8Array(values.flatMap(([n,len=2])=>Array.from({length:len},(_,i)=>(n>>>(8*i))&255)))
 const local=[],central=[]
 let pos=0,dir=0
 for(const [path,value] of Object.entries(files)){
  const name=utf8.encode(path),content=utf8.encode(value)
  let crc=-1
  for(const byte of content){
   crc^=byte
   for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  const header=[[20],[0],[0],[0],[33],[~crc,4],[content.length,4],[content.length,4],[name.length],[0]]
  const file=bytes([0x04034b50,4],...header)
  const entry=bytes([0x02014b50,4],[20],...header,[0],[0],[0],[0,4],[pos,4])
  local.push(file,name,content);central.push(entry,name)
  pos+=file.length+name.length+content.length;dir+=entry.length+name.length
 }
 const n=central.length/2
 return new Blob([...local,...central,bytes([0x06054b50,4],[0],[0],[n],[n],[dir,4],[pos,4],[0])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
const xml=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const ns='http://schemas.openxmlformats.org/',sheetNS=ns+'spreadsheetml/2006/main',rel=ns+'officeDocument/2006/relationships'
const links=(kind,target)=>'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/'+kind+'" Target="'+target+'"/></Relationships>'
export function workbook(report){
 const {total,series,survey,comparison:c,group}=report
 const rows=[['Moja lodówka',group?'Badanie zbiorcze':'Statystyki prywatne',report.today],
 ['Okres','Lodówki','Dodano','Zużyto','Wyrzucono','Straty (zł)','Z ceną','Zużyte w terminie','Po powiadomieniu','Dni aktywności','W terminie (%)','Udział strat (%)']]
 const groups=[['Ogółem',total],...Object.entries(series)]
 for(const [m,v] of groups)rows.push([m,v.homes,v.added,v.used,v.waste,v.waste&&!v.priced?'':v.cents/100,v.priced,v.onTime,v.afterPush,v.days,v.used?Math.round(v.onTime*1000/v.used)/10:'',v.used+v.waste?Math.round(v.waste*1000/(v.used+v.waste))/10:''])
 rows.push([],['Okres','Podział','Nazwa','Wyrzucono'])
 for(const [m,v] of groups)for(const [label,part] of [['Kategoria',v.categories],['Powód',v.reasons]])for(const [k,n] of Object.entries(part))rows.push([m,label,k,n])
 if(survey)rows.push([],['Ankieta','Liczba odpowiedzi','Średnia 1–5'],['Ocena',survey.n,survey.mean])
 if(c&&group)rows.push([],['Porównanie 14 dni','Lodówki','Przed (zł)','Po (zł)'],['Łącznie',c.homes,c.before/100,c.after/100])
 if(c&&!group)rows.push([],['Porównanie 14 dni','Od','Do','Wyrzucono','Straty (zł)','Z ceną'],['Przed','','',c.items,c.cents/100],['Po',c.from,c.to,c.after.waste,c.after.waste&&!c.after.priced?'':c.after.cents/100,c.after.priced])
 rows.push([],['Kwoty obejmują tylko podane ceny. Jeden wpis oznacza jeden produkt.'],['Po powiadomieniu oznacza zużycie po potwierdzonym wyświetleniu.'])
 if(group)rows.push(['Dane zbiorcze od zgody. Miesiące i grupy poniżej progu są ukryte.'])
 const body=rows.map(row=>'<row>'+row.map(v=>typeof v==='number'?'<c><v>'+v+'</v></c>':'<c t="inlineStr"><is><t>'+xml(v)+'</t></is></c>').join('')+'</row>').join('')
 return archive({
  '[Content_Types].xml':'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':links('officeDocument','xl/workbook.xml'),
  'xl/workbook.xml':'<workbook xmlns="'+sheetNS+'" xmlns:r="'+rel+'"><sheets><sheet name="Statystyki" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':links('worksheet','worksheets/sheet1.xml'),
  'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+sheetNS+'"><cols><col min="1" max="12" width="23" customWidth="1"/></cols><sheetData>'+body+'</sheetData></worksheet>'
 })
}
export function download(report){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(workbook(report))
 a.download=(report.group?'badanie-':'lodowka-')+report.today+'.xlsx'
 document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
