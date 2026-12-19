import { cp, mkdir, rm, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const dist = resolve(root, "dist");

await rm(dist, { recursive: true, force: true });
await mkdir(resolve(dist, "server"), { recursive: true });
await mkdir(resolve(dist, ".openai"), { recursive: true });
const {build}=await import("esbuild")
const {Resvg}=await import("@resvg/resvg-js")
const assets={}
const online=process.argv.includes('--seohost')
for (const name of ["index.html","auth.html","auth.js","auth.css","style.css","app.js","admin.js","inventory.js","stats.js","labels.js","excel.js","sw.js","icon.svg"]) assets["/"+name]=await readFile("ui/"+name,"utf8")
for (const size of [180,192,512]) assets["/"+size+".png"]=new Resvg(assets["/icon.svg"],{fitTo:{mode:"width",value:size}}).render().asPng().toString("base64")
assets["/scan.js"]=(await build({entryPoints:["ui/scan.js"],bundle:true,minify:true,write:false,format:"esm",target:"safari16"})).outputFiles[0].text
if(online){
  assets["/auth.html"]=assets["/auth.html"].replace('<html lang="pl">','<html lang="pl" data-online="true">').replace("Wersja lokalna • Dane są zapisywane na tym komputerze.","Moja lodówka • filipberkowski.pl")
}
const origin=online?'https://lodowka.filipberkowski.pl':'http://127.0.0.1:4173'
await build({entryPoints:["worker/index.js"],bundle:true,format:"esm",target:"es2022",outfile:"dist/server/index.js",define:{ASSETS:JSON.stringify(assets),APP_ORIGIN:JSON.stringify(origin)},charset:"utf8"})
await cp(resolve(root, ".openai/hosting.json"), resolve(dist, ".openai/hosting.json"));
await cp(resolve(root, "drizzle"), resolve(dist, "drizzle"), { recursive: true });
console.log(`Built ${dist}`);
