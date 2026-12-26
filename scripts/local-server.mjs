/** Loopback-only developer preview; never expose this emulated runtime to a network. */
import fs from 'node:fs/promises';
import http from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import worker from '../apps/worker/src/index.js';
import {localEnv} from './local-env.mjs';
const port=Number(process.env.PORT||8787), origin='http://127.0.0.1:'+port, key=process.env.HOST_KEY||randomBytes(18).toString('hex'),env=localEnv(key);
env.MEDIA={async list({prefix}){
 const names=await fs.readdir(new URL('../private-content/online/',import.meta.url));
 return {keys:names.map(name=>({name:'v2/'+name})).filter(row=>row.name.startsWith(prefix)),list_complete:true};
},async get(key){
 const name=key.slice(3);
 if(!/^[a-z0-9-]+\.(mp4|webp)$/.test(name))return null;
 const data=await fs.readFile(new URL('../private-content/online/'+name,import.meta.url)).catch(()=>null);
 return data?Uint8Array.from(data).buffer:null;
}};
const server=http.createServer(async(req,res)=>{
 try{
   const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>4096){res.writeHead(413);res.end();return}chunks.push(c)}
   const h=new Headers(req.headers);
   const request=new Request(origin+req.url,{method:req.method,headers:h,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)});
   const r=await worker.fetch(request,env);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }catch{res.writeHead(500);res.end('Preview error')}
});
function frame(socket,data){
 const b=Buffer.from(data);let header;
 if(b.length<126)header=Buffer.from([0x81,b.length]);else if(b.length<65536){header=Buffer.alloc(4);header[0]=0x81;header[1]=126;header.writeUInt16BE(b.length,2)}else{header=Buffer.alloc(10);header[0]=0x81;header[1]=127;header.writeBigUInt64BE(BigInt(b.length),2)}
 socket.write(Buffer.concat([header,b]));
}
server.on('upgrade',async(req,socket)=>{
 try{
  if(req.headers.origin!==origin||!req.headers['sec-websocket-key']||!/^\/api\/room\/[A-F0-9]{10}\/ws\?role=(player|host|display)$/.test(req.url))return socket.destroy();
  const url=origin+req.url.replace('/ws?','/snapshot?');
  const get=()=>worker.fetch(new Request(url,{headers:new Headers(req.headers)}),env);
  const first=await get();if(!first.ok)return socket.destroy();
  const accept=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
  let seq=-1,busy=false;
  const deliver=async(r)=>{const s=await r.json();if(s.revision!==seq){seq=s.revision;frame(socket,JSON.stringify(s))}};
  await deliver(first);
  const timer=setInterval(async()=>{if(busy||socket.destroyed)return;busy=true;try{const r=await get();if(!r.ok)socket.destroy();else await deliver(r)}catch{socket.destroy()}finally{busy=false}},250);
  socket.on('close',()=>clearInterval(timer));socket.on('error',()=>socket.destroy());
  socket.on('data',data=>{if((data[0]&15)===8)socket.end();
    else if((data[0]&15)===1)frame(socket,'pong')});
 }catch{socket.destroy()}
});
server.listen(port,'127.0.0.1',()=>console.log('Loopback preview: '+origin+'/host'+(process.env.HOST_KEY?' (uses HOST_KEY)':' | temporary host key: '+key)));
