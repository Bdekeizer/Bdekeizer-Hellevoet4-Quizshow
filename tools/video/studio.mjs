// Standalone laptop process. No Worker, quiz data, client filenames or static directory.
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {lstat,mkdtemp,open,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {editPlan} from './recipe.mjs';
import {videoJob} from './ffmpeg.mjs';

const limit=512*1024**2;
const headers={
  'Cache-Control':'no-store',
  'Referrer-Policy':'no-referrer',
  'Cross-Origin-Resource-Policy':'same-origin',
  'Cross-Origin-Opener-Policy':'same-origin',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; media-src blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
};
const page=`<!doctype html><html lang="nl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Lokale Videostudio | Hellevoet 4</title>
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/editor.css">
<script defer src="/editor.js"></script><script defer src="/bridge.js"></script>
</head><body><main id="app"></main></body></html>`;
async function assets(){
  const files=new Map([['/',['text/html',page]]]);
  for(const name of ['styles.css','editor.css','editor.js','bridge.js']){
    const dir=name==='bridge.js'?'./':'../../apps/web/src/';
    const type=name.endsWith('.css')?'text/css':'text/javascript';
    files.set('/'+name,[type,await readFile(new URL(dir+name,import.meta.url))]);
  }
  return files;
}
function fail(res,status,message){
  if(res.headersSent||res.destroyed)return;
  res.writeHead(status,{...headers,'Content-Type':'text/plain; charset=utf-8',Connection:'close'});
  res.end(message);
}
function recipe(text){
  if(!text||text.length>4096)return;
  try{
    const r=JSON.parse(text);
    if(r?.version!==1||!r.enhance)return;
    // Preflight against a hypothetical source. videoJob repeats all validation
    // using the probed file, including actual crop bounds and duration.
    const side=r.crop?8192:1920;
    editPlan({width:side,height:side,duration:86400,fps:30,sar:1,audio:null},r);
    return r;
  }catch{return}
}
async function knownContainer(path){
  const file=await open(path,'r');
  try{
    const bytes=Buffer.alloc(12);
    if((await file.read(bytes)).bytesRead<12)return false;
    return bytes.readUInt32BE(0)===0x1a45dfa3 || // WebM, MKV
      (bytes.toString('latin1',0,4)==='RIFF'&&bytes.toString('latin1',8,12)==='AVI ') ||
      (bytes.readUInt32BE(0)>=8&&['ftyp','moov','wide','mdat'].includes(bytes.toString('latin1',4,8)));
  }finally{await file.close()}
}
function summary(report){
  const {version,frames,scenes,width,height,fps,models,warnings,clippedPercent,blackFrames,stabilizedScenes,darkEdges}=report;
  const data={version,frames,scenes,width,height,fps,models,warnings,clippedPercent,blackFrames,stabilizedScenes,darkEdges};
  const encoded=Buffer.from(JSON.stringify(data)).toString('base64');
  if(encoded.length>7000)throw Error('Rapport te groot.');
  return encoded;
}
async function render(req,res,settings,job,signal){
  const folder=await mkdtemp(join(tmpdir(),'h4-video-'));
  const path=join(folder,'input'),output=join(folder,'result.mp4');
  try{
    await pipeline(req,createWriteStream(path,{flags:'wx',mode:0o600}),{signal});
    if(!await knownContainer(path))return fail(res,415,'Kies een MP4, MOV, WebM, MKV of AVI.');
    signal.throwIfAborted();
    const {report}=await job({path,output,settings,signal});
    signal.throwIfAborted();
    const file=await lstat(output);
    if(!file.isFile()||!file.size||file.size>limit)
      return fail(res,413,'Gebruik een korter fragment of exporteer via de terminal.');
    res.writeHead(200,{...headers,'Content-Type':'video/mp4','Content-Length':file.size,
      'X-H4-Report':summary(report)});
    await pipeline(createReadStream(output),res,{signal});
  }finally{
    await rm(folder,{recursive:true,force:true,maxRetries:3});
  }
}

export async function startStudio(job=videoJob){
  const token=randomBytes(32).toString('base64url');
  const files=await assets();
  let active,host;
  const server=createServer({maxHeaderSize:8192,requestTimeout:120000,headersTimeout:10000},(req,res)=>{
    const h=req.headers;
    const origin='http://'+host;
    if(h.host!==host||req.headersDistinct.host?.length!==1||(h.origin&&h.origin!==origin))
      return fail(res,403,'Open de koppeling uit de terminal op deze laptop.');
    if(req.method==='GET'&&files.has(req.url)){
      const [type,data]=files.get(req.url);
      res.writeHead(200,{...headers,'Content-Type':type+'; charset=utf-8'});
      return res.end(data);
    }
    if(req.method!=='POST'||req.url!=='/export')return fail(res,404,'Onbekende pagina.');
    const key=Buffer.from(h['x-h4-token']||'');
    if(h.origin!==origin||key.length!==token.length||!timingSafeEqual(key,Buffer.from(token)))
      return fail(res,403,'Open de volledige koppeling uit de terminal opnieuw.');
    if(h['content-type']!=='application/octet-stream'||h['content-encoding'])
      return fail(res,415,'Kies een lokaal videobestand.');
    const size=Number(h['content-length']);
    if(!Number.isSafeInteger(size)||size<=0||size>limit)
      return fail(res,413,'Kies een video tot 512 MiB of exporteer via de terminal.');
    const settings=recipe(h['x-h4-recipe']);
    if(!settings)return fail(res,400,'Controleer je HD-instellingen, tijden en uitsnede.');
    if(active)return fail(res,409,'Er loopt al een export. Wacht tot deze klaar is.');
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),30*60*1000);
    res.once('close',()=>{if(!res.writableFinished)controller.abort()});
    const done=render(req,res,settings,job,controller.signal).catch(error=>{
      if(controller.signal.aborted)return fail(res,408,'Export gestopt. Probeer een korter fragment.');
      if(/model|python|numpy|pillow|scipy/i.test(error.message))
        return fail(res,422,'Controleer de Python-installatie en de lokale modellen in tools/video/hd/MODELS.md.');
      fail(res,422,'Export mislukt. Controleer je bestand, de bewerking, vrije schijfruimte en FFmpeg.');
    }).finally(()=>{clearTimeout(timer);active=null});
    active={controller,done};
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  host='127.0.0.1:'+server.address().port;
  return {url:'http://'+host+'/#'+token,async close(){
    active?.controller.abort();
    const closed=new Promise(resolve=>server.close(resolve));
    server.closeAllConnections();
    await Promise.all([closed,active?.done]);
  }};
}
if(import.meta.main){
  try{
    const studio=await startStudio();
    console.log('Open deze privékoppeling op je laptop. Stop de Videostudio met Ctrl+C.\n'+studio.url);
    for(const name of ['SIGINT','SIGTERM'])process.once(name,studio.close);
  }catch{
    console.error('Lokale Videostudio kon niet starten. Controleer Node 24 en de projectbestanden.');
    process.exitCode=1;
  }
}
