import {BrowserMultiFormatReader} from '@zxing/browser'
import {BarcodeFormat,DecodeHintType} from '@zxing/library'
const hints=new Map([[DecodeHintType.POSSIBLE_FORMATS,[BarcodeFormat.EAN_13,BarcodeFormat.EAN_8,BarcodeFormat.UPC_A]]])
const scanner=()=>new BrowserMultiFormatReader(hints,{delayBetweenScanAttempts:180})
export async function video(stream,el,hit){
 return scanner().decodeFromStream(stream,el,(result,err,control)=>{
  if(result){control.stop();hit(result.getText())}
 })
}
export async function photo(file){
 const url=URL.createObjectURL(file)
 try{return (await scanner().decodeFromImageUrl(url)).getText()}finally{URL.revokeObjectURL(url)}
}
