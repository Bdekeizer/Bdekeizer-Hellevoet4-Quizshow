import {mayRead,mediaResponse} from './media.js';
import {createRoom,join,castVote,command,tick,snapshot,createProjector,scores,GameError} from '../../../packages/game/engine.js';
import {randomHex,hash,equal,jsonBody} from './security.js';
import {BANK} from './private-bank.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const ROOM_MS=24*60*60*1000;
const PAIR_MS=5*60*1000;
const forbidden=()=>json({error:'NOT_AUTHORIZED'},403);
const invalidPair=()=>json({error:'INVALID_PAIR'},403);
export function studioProgram(){
  const questions=BANK.questions.map(({ordinal,round,media})=>({
    ordinal,round,kind:media?.after?'var':media?.before?'video':'text'
  }));
  return {questions};
}
function closeExpired(ws,now) {
  const attachment=ws.deserializeAttachment();
  if(attachment?.expiresAt>now)return attachment;
  try{ws.close(1008,'Session expired')}catch{}
  return null;
}
export class QuizRoom {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.sql=ctx.storage.sql;this.sql.exec('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS limits (id TEXT PRIMARY KEY, n INTEGER NOT NULL, minute INTEGER NOT NULL)')}
  // A single, short-lived, room-local read ahead. Hibernation just drops it.
  // Never send media references with the command response or save bytes to SQL.
  prepareNext(s){
    this.prepared=null;
    const name=s.bank.questions[s.index+1]?.media?.before;
    if(!s.studio||!/^(?:video[123]|4[1-9]a|50a)\.mp4$/.test(name)||!this.env.MEDIA)return;
    if(!this.warmed)this.warmed=new Set();
    if(this.warmed.has(name))return;
    this.warmed.add(name);
    const slot=this.prepared={name,until:Date.now()+60000};
    const load=async()=>{
      try{
        const data=await this.env.MEDIA.get('v2/'+name,'arrayBuffer');
        if(this.prepared===slot&&data?.byteLength&&data.byteLength<=16*1024*1024)slot.data=data;
      }catch{} // The normal media route can retry when the question opens.
    };
    this.ctx.waitUntil(load());
  }
  read(){const row=[...this.sql.exec('SELECT payload FROM state WHERE id=1')][0];return row?JSON.parse(row.payload):null}
  write(s){this.sql.exec('INSERT INTO state (id,payload) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload',JSON.stringify(s))}
  limit(id,max,now){
    const minute=Math.floor(now/60000);
    this.sql.exec('DELETE FROM limits WHERE minute < ?',minute-2);
    const row=[...this.sql.exec('SELECT n, minute FROM limits WHERE id=?',id)][0];
    const n=row&&row.minute===minute?row.n+1:1;
    this.sql.exec('INSERT INTO limits(id,n,minute) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET n=excluded.n,minute=excluded.minute',id,n,minute);
    return n<=max
  }
  // The DO has a single alarm. Wake for whichever comes first: a voting
  // deadline, the end of a socket's session or the end of the room.
  async syncAlarm(s){
    const now=Date.now();
    const roomEnd=s.createdAt+ROOM_MS;
    let next=s.phase==='OPEN'&&s.deadline!==null?s.deadline:Infinity;
    for(const ws of this.ctx.getWebSockets()){
      const a=closeExpired(ws,now);
      if(a)next=Math.min(next,a.expiresAt);
    }
    if(Number.isFinite(next)&&roomEnd>now)await this.ctx.storage.setAlarm(Math.min(next,roomEnd))
  }
  broadcast(s){
    const now=Date.now();
    const project=createProjector(s,now);
    for(const ws of this.ctx.getWebSockets()){
      try{
        const a=closeExpired(ws,now);
        if(!a)continue;
        if(now>=s.createdAt+ROOM_MS){ws.close(1008,'Room expired');continue}
        if(a.role==='player'&&!s.players.some(p=>p.id===a.id)){ws.close(1008,'Removed');continue}
        ws.send(JSON.stringify(project(a.role,a.id)))
      }catch{try{ws.close(1011,'Reconnect')}catch{}}
    }
  }
  async alarm(){
    const s=this.read();if(!s)return;
    const now=Date.now();
    if(now>=s.createdAt+ROOM_MS){
      for(const ws of this.ctx.getWebSockets())try{ws.close(1008,'Room expired')}catch{}
      return;
    }
    if(tick(s,now)){this.write(s);this.broadcast(s)}
    await this.syncAlarm(s)
  }
  webSocketMessage(ws,message){if(closeExpired(ws,Date.now())&&message==='ping')ws.send('pong')}
  webSocketClose(ws){try{ws.close()}catch{}}
  webSocketError(ws){try{ws.close()}catch{}}
  async fetch(req){
    const path=new URL(req.url).pathname, role=req.headers.get('x-role'), now=Date.now();
    try{
      if(path==='/limit'){return json({allowed:this.limit('login',8,now)})}
      if(path==='/create'){
        if(role!=='host')return json({error:'NOT_AUTHORIZED'},403);
        if(this.read())return json({error:'ROOM_EXISTS'},409);
        const b=await jsonBody(req);const s=createRoom(b.code,BANK,b.mode,now,{studio:b.studio,practice:b.practice,trial:b.trial});
        if(this.read())return json({error:'ROOM_EXISTS'},409);
        this.write(s);return json({code:s.code})
      }
      const input=req.method==='POST'?await jsonBody(req):null;
      // Finish all asynchronous work before reading the room so a racing
      // second claim cannot use the same pairing token or overwrite a vote.
      const token=req.headers.get('x-player-token')||'';
      const tokenHash=token?await hash(token):'';
      const pairing=path==='/pair'?randomHex(32):path==='/claim'?input?.token:null;
      const pairHash=typeof pairing==='string'&&/^[a-f0-9]{64}$/.test(pairing)?await hash(pairing):null;
      let s=this.read();if(!s)return json({error:'ROOM_NOT_FOUND'},404);
      if(req.headers.get('x-trial-only')==='1'&&!s.trial)return forbidden();
      if(req.headers.get('x-night-only')==='1'&&(!s.studio||s.practice||s.trial))return forbidden();
      const at=Date.now(),roomEnd=s.createdAt+ROOM_MS;
      if(at>=roomEnd)return json({error:'ROOM_EXPIRED'},410);
      const expiresAt=role==='player'?roomEnd:Math.min(roomEnd,Number(req.headers.get('x-expires-at')));
      if((role==='host'||role==='display')&&!(expiresAt>at))return forbidden();
      if(tick(s,at)){this.write(s);this.broadcast(s)}
      if(path==='/pair'){
        if(role!=='host')return forbidden();
        if(!this.limit('pair',12,at))return json({error:'RATE_LIMIT'},429);
        s.screenPair={hash:pairHash,expiresAt:Math.min(roomEnd,at+PAIR_MS)};
        this.write(s);
        return json({token:pairing,expiresAt:s.screenPair.expiresAt})
      }
      if(path==='/claim'){
        if(!this.limit('claim:'+req.headers.get('x-client'),15,at))return json({error:'RATE_LIMIT'},429);
        if(!pairHash||!s.screenPair||s.screenPair.expiresAt<=at||!equal(pairHash,s.screenPair.hash))return invalidPair();
        delete s.screenPair;
        this.write(s);return json({expiresAt:roomEnd})
      }
      if(path==='/screen-access')return role==='display'?json({ok:true}):forbidden();
      if(path==='/intro-access'){
        if(s.practice&&!(Number(req.headers.get('x-expires-at'))>at))return forbidden();
        return s.phase==='LOBBY'?json({ok:true}):json({error:'ROOM_LOCKED'},403);
      }
      if(path==='/roster'){
        if(role!=='host')return forbidden();
        if(s.phase!=='LOBBY')return json({error:'WRONG_PHASE'},409);
        return json({players:s.players.filter(p=>!p.bot).map(({id,name})=>({id,name}))});
      }
      if(path==='/join'){
        if(!this.limit('join:'+req.headers.get('x-client'),60,now))return json({error:'RATE_LIMIT'},429);
        const existing=tokenHash&&s.players.find(p=>p.tokenHash===tokenHash);
        if(existing)return json({id:existing.id,token});
        const newToken=randomHex(32), newHash=await hash(newToken);
        // Reread after hashing: no stale-state write across an await.
        s=this.read();if(Date.now()>=roomEnd)return json({error:'ROOM_EXPIRED'},410);
        const id=join(s,input.name,randomHex(12),newHash);this.write(s);this.broadcast(s);return json({id,token:newToken})
      }
      const id=role==='player'?s.players.find(p=>p.tokenHash===tokenHash)?.id:null;
      if(role==='player'&&!id)return json({error:'NOT_AUTHORIZED'},403);
      if(!['host','display','player'].includes(role))return json({error:'NOT_AUTHORIZED'},403);
      if(path==='/media'){
        const name=req.headers.get('x-media');
        if(!mayRead(s,role,name))return forbidden();
        if(role==='display'&&this.prepared?.name===name&&this.prepared.data&&at<this.prepared.until)
          return mediaResponse(this.prepared.data,name,req);
        return json({ok:true});
      }
      if(path==='/snapshot')return json(snapshot(s,role,id,Date.now()));
      if(path==='/ws'){
        if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'UPGRADE_REQUIRED'},426);
        const pair=new WebSocketPair();
        this.ctx.acceptWebSocket(pair[1]);
        pair[1].serializeAttachment({role,id,expiresAt});
        pair[1].send(JSON.stringify(snapshot(s,role,id,Date.now())));
        await this.syncAlarm(s);
        return new Response(null,{status:101,webSocket:pair[0]})
      }
      if(path==='/vote'){
        if(role!=='player')return json({error:'NOT_AUTHORIZED'},403);
        const previous=s.revision;
        castVote(s,id,input,Date.now());
        if(s.revision!==previous){this.write(s);this.broadcast(s)}
        // Acknowledge the exact projection, including the version of this vote.
        // This is also the immediate update for players using HTTP fallback.
        return json({accepted:true,view:snapshot(s,'player',id,Date.now())})
      }
      if(path==='/command'){
        if(role!=='host')return json({error:'NOT_AUTHORIZED'},403);
        const previous=s.revision;
        command(s,input,Date.now());this.write(s);this.broadcast(s);
        if(previous!==s.revision){
          if(input.type==='REVEAL')this.prepareNext(s);
          else if(input.type==='JUMP'||input.type==='OPEN'||s.phase==='FINISHED')this.prepared=null;
        }
        await this.syncAlarm(s);return json({accepted:true,revision:s.revision})
      }
      if(path==='/results'){
        if(role!=='host')return json({error:'NOT_AUTHORIZED'},403);
        const cell=x=>'"'+String(x).replace(/^[=+@\-]/,"'$&").replaceAll('"','""')+'"';
        return new Response('Plaats,Naam,Punten\r\n'+scores(s).map(x=>[x.rank,cell(x.name),x.score].join(',')).join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="quiz-scores.csv"','Cache-Control':'no-store'}})
      }
      return json({error:'NOT_FOUND'},404)
    }catch(e){return json({error:e instanceof GameError?e.code:e.status?e.message:'INTERNAL_ERROR'},e.status||500)}
  }
}
