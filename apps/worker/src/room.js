import {mayRead} from './media.js';
import {createRoom,join,castVote,command,tick,snapshot,scores,GameError} from '../../../packages/game/engine.js';
import {randomHex,hash,jsonBody} from './security.js';
import {BANK} from './private-bank.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export class QuizRoom {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.sql=ctx.storage.sql;this.sql.exec('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS limits (id TEXT PRIMARY KEY, n INTEGER NOT NULL, minute INTEGER NOT NULL)')}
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
  async syncAlarm(s){if(s.phase==='OPEN'&&s.deadline!==null)await this.ctx.storage.setAlarm(s.deadline)}
  broadcast(s){
    for(const ws of this.ctx.getWebSockets()){
      try{
        const a=ws.deserializeAttachment();
        if(a.role==='player'&&!s.players.some(p=>p.id===a.id)){ws.close(1008,'Removed');continue}
        ws.send(JSON.stringify(snapshot(s,a.role,a.id,Date.now())))
      }catch{try{ws.close(1011,'Reconnect')}catch{}}
    }
  }
  async alarm(){const s=this.read();if(!s)return;const changed=tick(s,Date.now());if(changed){this.write(s);this.broadcast(s)}else await this.syncAlarm(s)}
  webSocketMessage(ws,message){if(message==='ping')ws.send('pong')}
  webSocketClose(ws){try{ws.close()}catch{}}
  webSocketError(ws){try{ws.close()}catch{}}
  async fetch(req){
    const path=new URL(req.url).pathname, role=req.headers.get('x-role'), now=Date.now();
    try{
      if(path==='/limit'){return json({allowed:this.limit('login',8,now)})}
      if(path==='/create'){
        if(role!=='host')return json({error:'NOT_AUTHORIZED'},403);
        if(this.read())return json({error:'ROOM_EXISTS'},409);
        const b=await jsonBody(req);const s=createRoom(b.code,BANK,b.mode,now);if(this.read())return json({error:'ROOM_EXISTS'},409);
        this.write(s);return json({code:s.code})
      }
      const input=req.method==='POST'?await jsonBody(req):null;
      const token=req.headers.get('x-player-token')||'';
      const tokenHash=token?await hash(token):'';
      let s=this.read();if(!s)return json({error:'ROOM_NOT_FOUND'},404);
      if(now-s.createdAt>86400000)return json({error:'ROOM_EXPIRED'},410);
      if(tick(s,Date.now())){this.write(s);this.broadcast(s)}
      if(path==='/intro-access')return s.phase==='LOBBY'?json({ok:true}):json({error:'ROOM_LOCKED'},403);
      if(path==='/join'){
        if(!this.limit('join:'+req.headers.get('x-client'),60,now))return json({error:'RATE_LIMIT'},429);
        const existing=tokenHash&&s.players.find(p=>p.tokenHash===tokenHash);
        if(existing)return json({id:existing.id,token});
        const newToken=randomHex(32), newHash=await hash(newToken);
        // Reread after hashing: no stale-state write across an await.
        s=this.read();const id=join(s,input.name,randomHex(12),newHash);this.write(s);this.broadcast(s);return json({id,token:newToken})
      }
      const id=role==='player'?s.players.find(p=>p.tokenHash===tokenHash)?.id:null;
      if(role==='player'&&!id)return json({error:'NOT_AUTHORIZED'},403);
      if(!['host','display','player'].includes(role))return json({error:'NOT_AUTHORIZED'},403);
      if(path==='/media')return mayRead(s,role,req.headers.get('x-media'))?json({ok:true}):json({error:'NOT_AUTHORIZED'},403);
      if(path==='/snapshot')return json(snapshot(s,role,id,Date.now()));
      if(path==='/ws'){
        if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'UPGRADE_REQUIRED'},426);
        const pair=new WebSocketPair();
        this.ctx.acceptWebSocket(pair[1]);pair[1].serializeAttachment({role,id});pair[1].send(JSON.stringify(snapshot(s,role,id,Date.now())));
        return new Response(null,{status:101,webSocket:pair[0]})
      }
      if(path==='/vote'){
        if(role!=='player')return json({error:'NOT_AUTHORIZED'},403);
        castVote(s,id,input,Date.now());this.write(s);this.broadcast(s);return json({accepted:true})
      }
      if(path==='/command'){
        if(role!=='host')return json({error:'NOT_AUTHORIZED'},403);
        command(s,input,Date.now());this.write(s);this.broadcast(s);await this.syncAlarm(s);return json({accepted:true,revision:s.revision})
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
