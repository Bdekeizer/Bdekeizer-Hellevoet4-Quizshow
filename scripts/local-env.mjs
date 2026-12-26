/** Test adapter only: Node SQLite emulates storage and DO addressing, not Cloudflare's deployed runtime. */
import {DatabaseSync} from 'node:sqlite';
import {QuizRoom} from '../apps/worker/src/room.js';
export function localEnv(key){
 const instances=new Map();
 const env={HOST_KEY:key,ROOM:{idFromName:name=>name,get(name){
   if(!instances.has(name)){
     const db=new DatabaseSync(':memory:');const sockets=new Set();let timer;
     let instance;
     const ctx={storage:{sql:{exec(sql,...params){const stmt=db.prepare(sql);return /^\s*SELECT/i.test(sql)?stmt.all(...params):(stmt.run(...params),[])}},async setAlarm(ms){clearTimeout(timer);timer=setTimeout(()=>instance.alarm(),Math.max(0,ms-Date.now()));timer.unref()}},getWebSockets:()=>[...sockets],acceptWebSocket(ws){sockets.add(ws)}};
     ctx.waitUntil=()=>{}; // Node keeps in-flight I/O alive after the response.
     instance=new QuizRoom(ctx,env);instances.set(name,instance);
   }
   const o=instances.get(name);
   return {fetch:(url,init)=>o.fetch(new Request(url,init))};
 }}};
 return env;
}
