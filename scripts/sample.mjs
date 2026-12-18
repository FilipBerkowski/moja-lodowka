import JsBarcode from 'jsbarcode'
import {PNG} from 'pngjs'
import {writeFile} from 'node:fs/promises'
const drawing={}
JsBarcode(drawing,'3017620422003',{format:'EAN13',displayValue:false})
const bars="0".repeat(15)+drawing.encodings.map(e=>e.data).join('')+"0".repeat(15)
const png=new PNG({width:bars.length*5,height:320})
for(let y=0;y<png.height;y++)for(let x=0;x<png.width;x++){
const ink=bars[Math.floor(x/5)]==='1'&&y>35&&y<285
const i=4*(y*png.width+x)
png.data.fill(ink?0:255,i,i+3);png.data[i+3]=255
}
await writeFile('../sample.png',PNG.sync.write(png))
