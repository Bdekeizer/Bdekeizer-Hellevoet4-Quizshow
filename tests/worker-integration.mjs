import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{QuizRoom} from '../apps/worker/src/index.js';
import {createRoom} from '../packages/game/engine.js';
import {demoBank} from '../scripts/demo-bank.mjs';
import {localEnv} from '../scripts/local-env.mjs';
const env=localEnv('synthetic-test-secret-not-production'),origin='https://test.example';
async function req(path,body,cookie='',headers={}){
 const h={Cookie:cookie,...headers};if(body!==undefined){h.Origin=headers.Origin||origin;h['Content-Type']='application/json'}
 const r=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:h,body:body===undefined?undefined:JSON.stringify(body)}),env);
 const data=r.headers.get('Content-Type')?.includes('application/json')?await r.json():await r.text();
 return {status:r.status,data,cookie:r.headers.get('Set-Cookie')?.split(';')[0]}
}
test('Worker router, host auth, SQLite room, 30 joins, private projections, votes, role separation',async()=>{
 assert.equal((await req('/api/host/create',{mode:'individual'})).status,403);
 assert.equal((await req('/api/login',{password:'not-right'})).status,403);
 assert.equal((await req('/api/login',{password:'synthetic-test-secret-not-production'},'',{Origin:'https://evil.example'})).status,403);
 const login=await req('/api/login',{password:'synthetic-test-secret-not-production'});assert.equal(login.status,200);assert.ok(login.cookie);
 const create=await req('/api/host/create',{mode:'individual'},login.cookie);assert.equal(create.status,200);const code=create.data.code,base='/api/room/'+code;
 assert.equal((await req('/api/room/0000000000/intro-photos')).status,404);
 const photoAccess=await req(base+'/intro-photos');assert.equal(photoAccess.status,200);assert.ok(Array.isArray(photoAccess.data.photos));
 const players=[];for(let i=0;i<30;i++){const j=await req(base+'/join',{name:'Testspeler '+i});assert.equal(j.status,200);players.push(j.cookie)}
 assert.equal((await req(base+'/snapshot?role=host',undefined,players[0])).status,403);
 assert.equal((await req(base+'/qr',undefined,players[0])).status,403);
 const qr=await req(base+'/qr',undefined,login.cookie);assert.equal(qr.status,200);assert.match(qr.data,/^<svg/);
 let s=(await req(base+'/snapshot?role=host',undefined,login.cookie)).data;assert.equal(s.count,30);let n=0;
 const hostCmd=async(type,extra={})=>{const r=await req(base+'/command',{type,commandId:'command'+(++n),expectedPhase:s.phase,questionId:s.question?.id??null,...extra},login.cookie);assert.equal(r.status,200,JSON.stringify(r.data));s=(await req(base+'/snapshot?role=host',undefined,login.cookie)).data};
 await hostCmd('START');assert.equal((await req(base+'/intro-photos')).status,403);await hostCmd('OPEN',{seconds:null});
 const publicState=await req(base+'/snapshot',undefined,players[0]);assert.equal(publicState.status,200);let v=JSON.stringify(publicState.data);assert.doesNotMatch(v,/"(?:hostAnswer|correct|explanation|tokenHash)":/);
 assert.equal((await req(base+'/command',{type:'CLOSE'},players[0])).status,403);
 assert.equal((await req(base+'/join',{name:'Late'})).status,409);
 const correct=s.hostAnswer.id;const rs=await Promise.all(players.map((cookie,i)=>req(base+'/vote',{questionId:s.question.id,optionId:correct,commandId:'vote'+i},cookie)));
 assert.ok(rs.every(r=>r.status===200),JSON.stringify(rs.map(r=>r.status)));
 assert.equal((await req(base+'/vote',{questionId:s.question.id,optionId:correct,commandId:'vote0'},players[0])).status,200);
 await hostCmd('CLOSE');await hostCmd('REVEAL');assert.equal(s.ranking[0].score,100);assert.equal(s.ranking.length,30);
 const again=await req(base+'/snapshot',undefined,players[0]);assert.equal(again.data.ownScore,100);assert.equal(again.data.ownVote,correct);assert.equal(again.data.result.correct,correct);
 assert.equal((await req(base+'/results',undefined,players[0])).status,403);
 const csv=await req(base+'/results',undefined,login.cookie);assert.equal(csv.status,200);assert.match(csv.data,/Testspeler 0/);
});

test('private album and stream authorize before bytes, range and host-only intro',async()=>{
 const login=await req('/api/login',{password:'synthetic-test-secret-not-production'});
 const create=await req('/api/host/create',{mode:'team'},login.cookie);
 const base='/api/room/'+create.data.code;
 const player=(await req(base+'/join',{name:'Demo'})).cookie;
 let reads=0;
 env.MEDIA={get:async()=>{reads++;return new Uint8Array([97,98,99,100]).buffer}};
 const range={Range:'bytes=0-1'};
 for(const [name,auth] of [['team0.webp',''],['41a.mp4',login.cookie],['intro.mp4',player],['s-43b.mp4',player],['team15.webp',player]]){
   assert.equal((await req(base+'/media/'+name,undefined,auth,range)).status,403);
 }
 assert.equal(reads,0);
 assert.equal((await req('/api/host/media',undefined,player)).status,403);
 const intro=await req(base+'/media/intro.mp4',undefined,login.cookie,range);
 assert.equal(intro.status,206);assert.equal(intro.data,'ab');
 assert.equal((await req(base+'/media/team0.webp',undefined,player)).status,200);
 assert.equal((await req(base+'/media/kamp.mp4',undefined,player)).status,403);
});

test('one-use TV pairing authorizes only read access in the selected room',async()=>{
 const secret='synthetic-test-secret-not-production';
 const auth=await req('/api/login',{password:secret});
 const room=async()=>'/api/room/'+(await req('/api/host/create',{mode:'team'},auth.cookie)).data.code;
 const first=await room(),second=await room();
 const player=(await req(first+'/join',{name:'Kijker'})).cookie;
 assert.equal((await req(first+'/pair',{},player)).status,403);
 assert.equal((await req(first+'/pair',{},auth.cookie,{Origin:'https://other.invalid'})).status,403);
 const issue=async()=>{const r=await req(first+'/pair',{},auth.cookie);assert.equal(r.status,200);return r.data};
 const old=await issue(),fresh=await issue();
 assert.notEqual(old.token,fresh.token);
 assert.ok(fresh.expiresAt>Date.now()&&fresh.expiresAt<=Date.now()+300000);
 assert.equal((await req(first+'/claim',{token:old.token})).status,403);
 assert.equal((await req(second+'/claim',{token:fresh.token})).status,403);
 assert.equal((await req(first+'/claim',{token:fresh.token},'',{Origin:'https://other.invalid'})).status,403);
 const replies=await Promise.all([1,2].map(()=>req(first+'/claim',{token:fresh.token})));
 assert.deepEqual(replies.map(r=>r.status).sort(),[200,403]);
 const tv=replies.find(r=>r.status===200).cookie;
 assert.match(tv,/^tv_[A-F0-9]{10}=/);
 const screen=first+'/snapshot?role=display';
 assert.equal((await req(screen,undefined,player)).status,403);
 assert.equal((await req(screen,undefined,auth.cookie)).status,200);
 assert.equal((await req(screen,undefined,tv)).status,200);
 assert.equal((await req(first+'/qr',undefined,tv)).status,200);
 assert.equal((await req(first+'/media-manifest',undefined,tv)).status,200);
 assert.equal((await req(first+'/media-manifest',undefined,player)).status,403);
 assert.equal((await req(first+'/snapshot?role=host',undefined,tv)).status,403);
 assert.equal((await req(first+'/results',undefined,tv)).status,403);
 assert.equal((await req(first+'/command',{type:'START'},tv)).status,403);
 assert.equal((await req(first+'/vote',{},tv)).status,403);
 assert.equal((await req(first+'/pair',{},tv)).status,403);
 assert.equal((await req(first+'/ws?role=display',undefined,tv)).status,426);
 assert.equal((await req(first+'/ws?role=host',undefined,tv,{Origin:origin,Upgrade:'websocket'})).status,403);
 const borrowed=tv.replace(first.slice(-10),second.slice(-10));
 assert.equal((await req(second+'/snapshot?role=display',undefined,borrowed)).status,403);
 const renamed='host='+tv.split('=')[1];
 assert.equal((await req('/api/host/session',undefined,renamed)).data.authenticated,false);
 assert.equal((await req('/api/host/create',{mode:'team'},renamed)).status,403);
 env.MEDIA={get:async()=>new Uint8Array([97,98,99]).buffer};
 assert.equal((await req(first+'/media/intro.mp4',undefined,tv)).status,200);
 assert.equal((await req(first+'/media/41b.mp4',undefined,tv)).status,403);
 assert.equal((await req(second+'/media/intro.mp4',undefined,borrowed)).status,403);
 const start={type:'START',expectedPhase:'LOBBY',questionId:null,commandId:'start-pairing-test'};
 assert.equal((await req(first+'/command',start,auth.cookie)).status,200);
 const snapshot=(await req(screen,undefined,tv)).data;
 assert.equal(snapshot.phase,'MEDIA');assert.equal(snapshot.hostAnswer,undefined);
 assert.ok(!JSON.stringify(snapshot).includes(fresh.token));
 assert.equal((await req(first+'/media/intro.mp4',undefined,tv)).status,403);
 assert.equal((await req('/api/logout',{},auth.cookie,{Origin:'https://other.invalid'})).status,403);
 const logout=await req('/api/logout',{},auth.cookie);
 assert.equal(logout.cookie,'host=');
 assert.equal((await req('/api/host/session',undefined,logout.cookie)).data.authenticated,false);
});

test('expired pairing link, TV room and host fail closed at their exact deadlines',async t=>{
 const start=Date.now();t.mock.timers.enable({apis:['Date'],now:start});
 const host=(await req('/api/login',{password:'synthetic-test-secret-not-production'})).cookie;
 const base='/api/room/'+(await req('/api/host/create',{mode:'team'},host)).data.code;
 const link=(await req(base+'/pair',{},host)).data;
 t.mock.timers.setTime(link.expiresAt);
 assert.equal((await req(base+'/claim',{token:link.token})).data.error,'INVALID_PAIR');
 const token=(await req(base+'/pair',{},host)).data.token;
 const tv=(await req(base+'/claim',{token})).cookie;
 t.mock.timers.setTime(start+43200000);
 assert.equal((await req(base+'/snapshot?role=host',undefined,host)).status,403);
 assert.equal((await req(base+'/snapshot?role=display',undefined,tv)).status,200);
 t.mock.timers.setTime(start+86400000);
 assert.equal((await req(base+'/snapshot?role=display',undefined,tv)).status,403);
 assert.equal((await req(base+'/intro-photos')).status,410);
});

test('room alarm alternates between vote deadline and socket expiry without sending stale data',async t=>{
 const start=Date.now(),end=start+86400000;
 t.mock.timers.enable({apis:['Date'],now:start});
 let alarmAt=0;
 const sockets=[];
 const socket=(role,expiresAt)=>{
   const ws={sent:[],closed:null,deserializeAttachment:()=>({role,id:null,expiresAt}),
     close(code){this.closed=code},send(message){this.sent.push(message)}};
   sockets.push(ws);return ws;
 };
 const host=socket('host',start+5000);
 const tv=socket('display',end);
 const old=socket('host',undefined);
 const s=createRoom('0123456789',demoBank,'team',start);
 s.phase='OPEN';s.index=0;s.deadline=start+1000;
 const room=new QuizRoom({getWebSockets:()=>sockets.filter(ws=>!ws.closed),
   storage:{sql:{exec:()=>[]},setAlarm:async at=>{alarmAt=at}}},{});
 room.read=()=>s;room.write=()=>{};
 await room.syncAlarm(s);assert.equal(alarmAt,start+1000);assert.equal(old.closed,1008);
 t.mock.timers.setTime(alarmAt);
 await room.alarm();assert.equal(s.phase,'CLOSED');assert.equal(alarmAt,start+5000);
 assert.equal(JSON.parse(host.sent[0]).hostAnswer.id,'B');assert.equal(JSON.parse(tv.sent[0]).hostAnswer,undefined);
 t.mock.timers.setTime(alarmAt);
 await room.alarm();assert.equal(host.closed,1008);assert.equal(alarmAt,end);
 const expired=socket('host',Date.now());
 room.broadcast(s);assert.equal(expired.closed,1008);assert.equal(expired.sent.length,0);
 assert.equal(host.sent.length,1);assert.equal(tv.sent.length,2);
 t.mock.timers.setTime(end);await room.alarm();assert.equal(tv.closed,1008);
});
