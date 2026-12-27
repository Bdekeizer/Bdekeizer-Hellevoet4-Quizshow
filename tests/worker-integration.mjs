import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{QuizRoom} from '../apps/worker/src/index.js';
import {hostToken} from '../apps/worker/src/security.js';
import {createRoom} from '../packages/game/engine.js';
import {demoBank} from '../scripts/demo-bank.mjs';
import {localEnv} from '../scripts/local-env.mjs';
const env=localEnv('synthetic-test-secret-not-production'),origin='https://test.example';
async function req(path,body,cookie='',headers={}){
 const h={Cookie:cookie,...headers};if(body!==undefined){h.Origin=headers.Origin||origin;h['Content-Type']='application/json'}
 const r=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:h,body:body===undefined?undefined:JSON.stringify(body)}),env);
 const data=r.headers.get('Content-Type')?.includes('application/json')?await r.json():await r.text();
 const setCookie=r.headers.get('Set-Cookie');
 return {status:r.status,data,cookie:setCookie?.split(';')[0],setCookie}
}
test('Worker router, host auth, SQLite room, 30 joins, private projections, votes, role separation',async()=>{
 assert.equal((await req('/api/host/create',{mode:'individual'})).status,403);
 assert.equal((await req('/api/login',{password:'not-right'})).status,403);
 assert.equal((await req('/api/login',{password:'synthetic-test-secret-not-production'},'',{Origin:'https://evil.example'})).status,403);
 const login=await req('/api/login',{password:'synthetic-test-secret-not-production'});assert.equal(login.status,200);assert.ok(login.cookie);
 const create=await req('/api/host/create',{mode:'individual'},login.cookie);assert.equal(create.status,200);const code=create.data.code,base='/api/room/'+code;
 assert.match(code,/^[0-9]{10}$/);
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
 await hostCmd('CLOSE');await hostCmd('REVEAL');assert.equal(s.ranking[0].score,1000);assert.equal(s.ranking.length,30);
 const again=await req(base+'/snapshot',undefined,players[0]);assert.equal(again.data.ownScore,1000);assert.equal(again.data.ownVote,correct);assert.equal(again.data.result.correct,correct);
 assert.equal((await req(base+'/results',undefined,players[0])).status,403);
 const csv=await req(base+'/results',undefined,login.cookie);assert.equal(csv.status,200);assert.match(csv.data,/Testspeler 0/);
});

test('Ten digits preserve leading zeros, retry collisions and scope trial access to the new room',async t=>{
 const auth='host='+await hostToken(env.HOST_KEY,Date.now());
 const create=()=>req('/api/host/create',{mode:'individual',studio:true},auth);
 // First code, same code on the first trial attempt, then a different code.
 let draws=0;
 t.mock.method(crypto,'getRandomValues',bytes=>{
   draws++;
   bytes.set([0,250,1,2,3,4,5,6,7,8,draws===3?8:249].slice(0,bytes.length));
   return bytes;
 });
 const live=await create();
 assert.equal(live.data.code,'0123456789');
 const trial=await req('/api/test/start',{},auth);
 assert.equal(trial.data.code,'0123456788');
 assert.equal(draws,3);
 const display=code=>req('/api/room/'+code+'/snapshot?role=display',undefined,trial.cookie);
 assert.equal((await display(live.data.code)).status,403);
 assert.equal((await display(trial.data.code)).data.trial,true);
 const full=await create();
 assert.equal(full.status,409);
 assert.equal(full.data.error,'ROOM_EXISTS');
 assert.equal(draws,6);
});

test('Existing ten-character room links still allow joining and reconnecting',async()=>{
 const code='0ABCDEF123',base='/api/room/'+code;
 const room=env.ROOM.get(env.ROOM.idFromName(code));
 const seeded=await room.fetch('https://internal/create',{method:'POST',headers:{'x-role':'host'},
   body:JSON.stringify({code,mode:'individual',studio:true})});
 assert.equal(seeded.status,200);
 assert.equal((await req('/join/'+code)).status,200);
 const player=await req(base+'/join',{name:'Proef'});
 assert.equal(player.status,200);
 assert.equal((await req(base+'/snapshot?role=player',undefined,player.cookie)).data.ownName,'Proef');
 assert.equal((await req(base+'/snapshot?role=host',undefined,player.cookie)).status,403);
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

test('only the presenter can extend the room alarm and a stale alarm cannot close voting early',async t=>{
 const start=Date.now(),expiresAt=start+60000;
 t.mock.timers.enable({apis:['Date'],now:start});
 let alarmAt,saved=createRoom('0123456789',demoBank,'individual',start);
 const frames=[];
 const tv={deserializeAttachment:()=>({role:'display',expiresAt}),send:msg=>frames.push(JSON.parse(msg))};
 const room=new QuizRoom({getWebSockets:()=>[tv],
   storage:{sql:{exec:()=>[]},setAlarm:async at=>{alarmAt=at}}},{});
 room.read=()=>structuredClone(saved);room.write=s=>{saved=s};
 const send=(input,role='host')=>room.fetch(new Request('https://internal/command',{
   method:'POST',headers:{'x-role':role,'x-expires-at':String(expiresAt)},
   body:JSON.stringify(input)
 }));
 const open={type:'START',expectedPhase:'LOBBY',questionId:null,autoOpen:true,commandId:'start'};
 assert.equal((await send(open)).status,200);
 assert.equal(alarmAt,start+15000);
 t.mock.timers.setTime(start+8000);
 const extend={type:'EXTEND',expectedPhase:'OPEN',questionId:'q01',commandId:'extend'};
 assert.equal((await send(extend,'display')).status,403);
 assert.equal(alarmAt,start+15000);
 assert.equal((await send(extend)).status,200);
 assert.equal(alarmAt,start+30000);
 assert.equal(frames.at(-1).deadline,alarmAt);
 t.mock.timers.setTime(start+15000);
 await room.alarm();
 assert.equal(saved.phase,'OPEN');assert.equal(alarmAt,start+30000);
 t.mock.timers.setTime(alarmAt);
 await room.alarm();
 assert.equal(saved.phase,'CLOSED');assert.equal(frames.at(-1).phase,'CLOSED');
});

test('Studio preflight checks KV inventory without downloading media; rehearsal rejects joins',async()=>{
 const auth=(await req('/api/login',{password:'synthetic-test-secret-not-production'})).cookie;
 for(const path of ['/api/host/preflight','/api/host/program']){
   assert.equal((await req(path)).status,403);
   assert.equal((await req(path,{},auth)).status,405);
 }
 const program=(await req('/api/host/program',undefined,auth)).data;
 assert.equal(program.questions.length,50);
 assert.ok(program.questions.every(item=>Object.keys(item).sort().join(',')==='kind,ordinal,round'&&['text','video','var'].includes(item.kind)));
 const inventory=()=>req('/api/host/preflight',undefined,auth);
 let reads=0;
 env.MEDIA={get:async()=>{reads++},list:async()=>({keys:[],list_complete:true})};
 const empty=(await inventory()).data;
 assert.equal(empty.found,0);assert.equal(empty.expected,60);
 assert.deepEqual(empty.missing.length,60);
 assert.ok(['intro.mp4','kamp.mp4','video1.mp4','s-50b.mp4','team14.webp'].every(file=>empty.missing.includes(file)));
 const keys=empty.missing.map(file=>({name:'v2/'+file}));
 env.MEDIA.list=async({prefix,cursor})=>{
   assert.equal(prefix,'v2/');
   if(!cursor)return {list_complete:false,keys:keys.slice(0,40),cursor:'next-page'};
   assert.equal(cursor,'next-page');
   return {list_complete:true,keys:keys.slice(40)};
 };
 assert.deepEqual((await inventory()).data,{available:true,found:60,expected:60,missing:[]});
 assert.equal(reads,0);
 env.MEDIA.list=async()=>{throw Error('offline')};
 assert.deepEqual((await inventory()).data,{available:false,found:null,expected:60,missing:[]});
 const create=fields=>req('/api/host/create',{mode:'individual',...fields},auth);
 assert.equal((await create({practice:true})).status,400);
 assert.equal((await create({studio:'true'})).status,400);
 const practice=await create({studio:true,practice:true});
 assert.match(practice.data.code,/^[0-9]{10}$/);
 const base='/api/room/'+practice.data.code;
 assert.equal((await req(base+'/join',{name:'Test'})).status,409);
 assert.equal((await req(base+'/intro-photos')).status,403);
 assert.equal((await req(base+'/intro-photos',undefined,auth)).status,200);
 const jump={type:'JUMP',ordinal:10,commandId:'demo-10',questionId:null,expectedPhase:'LOBBY',autoOpen:true,seconds:null};
 assert.equal((await req(base+'/command',jump,auth)).status,200);
 const view=(await req(base+'/snapshot?role=display',undefined,auth)).data;
 assert.equal(view.practice,true);assert.equal(view.question.ordinal,10);
 assert.equal(view.phase,'OPEN');assert.equal(view.hostAnswer,undefined);
});

test('Two Studio runs, 30 concurrent players, 50 questions, rejoin, retries, timer pause and VAR',async t=>{
 // Run both simulated evenings against identical server-side response times.
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 const auth=(await req('/api/login',{password:'synthetic-test-secret-not-production'})).cookie;
 async function simulate(){
   const room=await req('/api/host/create',{mode:'individual',studio:true,practice:false},auth);
   const base='/api/room/'+room.data.code;
   const screen=async()=> (await req(base+'/snapshot?role=display',undefined,auth)).data;
   const players=await Promise.all(Array.from({length:30},async(_,i)=>{
     const joined=await req(base+'/join',{name:'Test '+i});assert.equal(joined.status,200);return joined.cookie;
   }));
   let n=0,s=await screen();
   assert.equal(s.studio,true);assert.equal(s.practice,false);assert.equal(s.count,30);
   assert.equal((await req(base+'/roster',undefined,players[0])).status,403);
   const roster=(await req(base+'/roster',undefined,auth)).data;
   assert.equal(roster.players.length,30);
   assert.ok(roster.players.every(p=>Object.keys(p).sort().join(',')==='id,name'));
   async function step(type,extra={}){
     const payload={type,expectedPhase:s.phase,questionId:s.question?.id??null,
       commandId:'cmd'+(++n),seconds:30,autoOpen:true,...extra};
     const result=await req(base+'/command',payload,auth);
     assert.equal(result.status,200,type+' failed');
     if(n%7===0)assert.equal((await req(base+'/command',payload,auth)).status,200);
     s=await screen();
   }
   await step('CUE',{action:'intro'});await step('INTRO_DONE',{currentMediaId:s.currentMediaId});await step('START');
   assert.equal((await req(base+'/roster',undefined,auth)).status,409);
   let count=0;
   for(let i=1;i<=50;i++){
     assert.equal(s.question.ordinal,i);
     if(s.phase==='MEDIA')await step('OPEN',{currentMediaId:s.currentMediaId});
     if(i===18){await step('PAUSE');await step('RESUME')}
     assert.equal(s.phase,'OPEN');
     assert.equal(s.result,undefined);assert.equal(s.hostAnswer,undefined);
     t.mock.timers.setTime(Date.now()+15000);
     const votes=await Promise.all(players.map((cookie,j)=>req(base+'/vote',{
       commandId:'vote'+j+'-'+i,questionId:s.question.id,optionId:s.question.options[j%s.question.options.length].id
     },cookie)));
     count+=votes.filter(r=>r.status===200).length;
     const retry={commandId:'vote0-'+i,questionId:s.question.id,optionId:s.question.options[0].id};
     assert.equal((await req(base+'/vote',retry,players[0])).status,200);
     const changed={...retry,commandId:'changed-'+i,optionId:s.question.options[1].id};
     const stale=await req(base+'/vote',changed,players[0]);
     assert.equal(stale.status,409);assert.equal(stale.data.error,'STALE_VOTE');
     s=await screen();
     assert.equal(s.voteCount,30);assert.equal(s.phase,'OPEN');assert.equal(s.result,undefined);
     if(i===20){
       for(const player of players.slice(0,10)){
         const rejoin=await req(base+'/join',{name:'ignored'},player);
         assert.equal(rejoin.cookie,player);
         const before=(await req(base+'/snapshot',undefined,player)).data;
         assert.ok(before.ownVote&&before.ownVoteId);
         const edit={...changed,commandId:crypto.randomUUID(),previousVoteId:before.ownVoteId,
           optionId:s.question.options.find(option=>option.id!==before.ownVote).id};
         assert.equal((await req(base+'/vote',edit,player)).status,200);
         assert.equal((await req(base+'/vote',edit,player)).status,200);
         const after=(await req(base+'/snapshot',undefined,player)).data;
         assert.equal(after.ownVoteId,edit.commandId);assert.equal(after.ownVote,edit.optionId);
         assert.equal(after.voteCount,30);
       }
     }
     await step('CLOSE');
     assert.equal(s.phase,'CLOSED');assert.equal(s.result,undefined);
     if(s.question.media?.before&&i>=41){
       assert.equal((await req(base+'/media/s-'+i+'b.mp4',undefined,players[0])).status,403);
       await step('OUTCOME');
       assert.equal((await req(base+'/command',{type:'OUTCOME_PLAYED',commandId:'wrong',expectedPhase:'OUTCOME',
         questionId:s.question.id,outcomeId:s.outcomeId},players[0])).status,403);
       await step('OUTCOME_PLAYED',{outcomeId:s.outcomeId});
       assert.equal(s.result,undefined);
     }
     await step('REVEAL');assert.equal(s.result.distribution.reduce((total,row)=>total+row.count,0),30);
     if(i===30){await step('STANDINGS');await step('BREAK');assert.ok(s.breakStartedAt)}
     await step('NEXT');
   }
   assert.equal(count,1500);assert.equal(s.phase,'FINISHED');assert.equal(s.ranking.length,30);
   const final=(await req(base+'/snapshot',undefined,players[0])).data;
   assert.ok(Number.isInteger(final.ownCorrect));
   assert.equal(final.ownScore,750*final.ownCorrect);
   assert.equal(final.ownScore,s.ranking.find(p=>p.name===final.ownName).score);
   const csv=await req(base+'/results',undefined,auth);assert.equal(csv.status,200);
   assert.equal(csv.data.split('\r\n').length,31);
   return {ranking:s.ranking,csv:csv.data};
 }
 const first=await simulate(),second=await simulate();
 assert.deepEqual(first,second);
});

test('A test invitation creates only a new test, with controls scoped to that test',async()=>{
 const {trialPass,trialExpiry}=await import('../apps/worker/src/security.js');
 const t=Date.now(),pass=await trialPass('invite',env.HOST_KEY,t+1000);
 assert.equal(await trialExpiry(pass,'invite',env.HOST_KEY,t),t+1000);
 assert.equal(await trialExpiry(pass,'invite',env.HOST_KEY,t+1000),0);
 assert.equal(await trialExpiry(pass,'room:A',env.HOST_KEY,t),0);
 assert.equal((await req('/test')).status,200);
 assert.equal((await req('/api/test/start',{})).status,403);
 assert.equal((await req('/api/host/test-invite',{})).status,403);
 assert.equal((await req('/api/test/access',{invite:'incorrect'})).status,403);
 const auth=(await req('/api/login',{password:'synthetic-test-secret-not-production'})).cookie;
 const live=await req('/api/host/create',{studio:true,mode:'individual'},auth);
 const {invite}=(await req('/api/host/test-invite',{},auth)).data;
 const access=await req('/api/test/access',{invite});
 assert.equal(access.status,200);
 assert.equal((await req('/api/test/session',undefined,access.cookie)).data.allowed,true);
 assert.equal((await req('/api/host/session',undefined,access.cookie)).data.authenticated,false);
 assert.equal((await req('/api/host/create',{mode:'individual'},access.cookie)).status,403);
 const trial=await req('/api/test/start',{mode:'team',trial:false},access.cookie);
 const other=await req('/api/test/start',{},access.cookie);
 assert.equal(trial.status,200);
 assert.match(trial.data.code,/^[0-9]{10}$/);
 const base='/api/room/'+trial.data.code;
 assert.notEqual(other.data.code,trial.data.code);
 assert.equal((await req('/test/'+trial.data.code)).status,200);
 assert.equal((await req(base+'/snapshot?role=display',undefined,access.cookie)).status,403);
 assert.equal((await req(base+'/snapshot?role=host',undefined,trial.cookie)).status,403);
 assert.equal((await req(base+'/pair',{},trial.cookie)).status,403);
 for(const room of [other,live]){
   const site='/api/room/'+room.data.code;
   assert.equal((await req(site+'/command',{},trial.cookie)).status,403);
   assert.equal((await req(site+'/results',undefined,trial.cookie)).status,403);
   assert.equal((await req(site+'/snapshot?role=display',undefined,trial.cookie)).status,403);
 }
 const view=async()=> (await req(base+'/snapshot?role=display',undefined,trial.cookie)).data;
 const lobby=await view();
 assert.ok(lobby.trial&&lobby.studio&&!lobby.practice&&lobby.mode==='individual');
 assert.equal(lobby.count,5);
 assert.equal((await req(base+'/qr',undefined,trial.cookie)).status,200);
 assert.equal((await req(base+'/results',undefined,trial.cookie)).status,200);
 const phone=(await req(base+'/join',{name:'Proef'})).cookie;
 const testRoster=await req(base+'/roster',undefined,trial.cookie);
 assert.deepEqual(testRoster.data.players.map(p=>p.name),['Proef']);
 const command={type:'START',autoOpen:true,seconds:30,expectedPhase:'LOBBY',questionId:null,commandId:'first',trialTurn:0};
 assert.equal((await req(base+'/command',command,phone)).status,403);
 assert.equal((await req(base+'/command',command,trial.cookie)).status,200);
 const s=await view();
 assert.equal(s.voteCount,5);assert.equal(s.count,6);assert.equal(s.phase,'OPEN');
 assert.equal(s.result,undefined);assert.equal(s.hostAnswer,undefined);
 assert.ok((await req(base+'/vote',{questionId:s.question.id,optionId:s.question.options[0].id,trialTurn:s.trialTurn,commandId:'ok'},phone)).data.accepted);
 assert.equal((await view()).phase,'OPEN');
 const edit={questionId:s.question.id,optionId:s.question.options[1].id,trialTurn:s.trialTurn,
   commandId:'update',previousVoteId:'ok'};
 assert.equal((await req(base+'/vote',edit,phone)).status,200);
 assert.equal((await view()).voteCount,6);
 assert.equal((await req(base+'/command',{...command,type:'CLOSE',commandId:'close',
   expectedPhase:'OPEN',questionId:s.question.id,trialTurn:s.trialTurn},trial.cookie)).status,200);
 assert.equal((await view()).phase,'CLOSED');
 assert.equal((await req('/api/room/'+live.data.code+'/snapshot?role=display',undefined,auth)).data.count,0);
});

test('A private night link presents all 50 questions without a host password, bots or access to other rooms',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 const auth='host='+await hostToken(env.HOST_KEY,Date.now());
 const session=async cookie=>(await req('/api/night/session',undefined,cookie)).data.allowed;
 const access=invite=>req('/api/night/access',{invite});
 assert.equal(await session(''),false);
 assert.equal((await req('/api/host/night-invite',{})).status,403);
 assert.equal((await req('/api/night/start',{})).status,403);
 assert.equal((await access('invalid')).status,403);

 const issued=await req('/api/host/night-invite',{},auth);
 assert.equal(issued.status,200);
 const {invite,expiresAt}=issued.data;
 assert.ok(invite&&expiresAt>Date.now());
 const testLink=(await req('/api/host/test-invite',{},auth)).data;
 assert.equal((await access(testLink.invite)).status,403);
 assert.equal((await req('/api/test/access',{invite})).status,403);
 const trialAccess=await req('/api/test/access',{invite:testLink.invite});
 assert.equal(trialAccess.status,200);
 assert.equal(await session(trialAccess.cookie),false);
 assert.equal((await req('/api/night/start',{},trialAccess.cookie)).status,403);
 const ticket=await access(invite);
 assert.equal(ticket.status,200);
 assert.match(ticket.setCookie,/; HttpOnly/i);
 assert.equal(await session(ticket.cookie),true);
 assert.equal((await req('/api/test/session',undefined,ticket.cookie)).data.allowed,false);
 assert.equal((await req('/api/test/start',{},ticket.cookie)).status,403);
 const night=await req('/api/night/start',{},ticket.cookie);
 assert.equal(night.status,200);
 const {code}=night.data,base='/api/room/'+code;
 assert.match(code,/^[0-9]{10}$/);
 assert.match(night.setCookie,/; HttpOnly/i);
 assert.ok(night.setCookie.includes('Path='+base+'/;'));
 for(const cookie of [ticket.cookie,night.cookie]){
   assert.equal((await req('/api/host/session',undefined,cookie)).data.authenticated,false);
   for(const action of ['create','night-invite','test-invite'])
     assert.equal((await req('/api/host/'+action,{},cookie)).status,403);
   assert.equal((await req(base+'/snapshot?role=host',undefined,cookie)).status,403);
   assert.equal((await req(base+'/ws?role=host',undefined,cookie,{Origin:origin,Upgrade:'websocket'})).status,403);
   assert.equal((await req(base+'/pair',{},cookie)).status,403);
 }
 const other=await req('/api/host/create',{studio:true,mode:'individual'},auth);
 const trial=await req('/api/test/start',{},trialAccess.cookie);
 for(const room of [other,trial])assert.equal(room.status,200);
 for(const [target,cookie] of [[night,ticket.cookie],[night,trial.cookie],[trial,night.cookie],[other,night.cookie]]){
   const path='/api/room/'+target.data.code;
   for(const action of ['snapshot?role=display','qr','roster','results'])
     assert.equal((await req(path+'/'+action,undefined,cookie)).status,403);
   assert.equal((await req(path+'/command',{},cookie)).status,403);
 }

 const view=async()=>{
   const r=await req(base+'/snapshot?role=display',undefined,night.cookie);
   assert.equal(r.status,200);
   assert.equal(r.data.hostAnswer,undefined);
   return r.data;
 };
 let s=await view();
 assert.ok(s.studio&&!s.practice&&!s.trial&&!s.botCount&&s.mode==='individual');
 assert.equal(s.phase,'LOBBY');assert.equal(s.count,0);assert.equal(s.total,50);
 assert.equal((await req(base+'/qr',undefined,night.cookie)).status,200);
 const phone=await req(base+'/join',{name:'Speler'});
 assert.equal(phone.status,200);
 const roster=await req(base+'/roster',undefined,night.cookie);
 assert.deepEqual(roster.data.players.map(p=>p.name),['Speler']);
 async function step(type,extra={}){
   const r=await req(base+'/command',{type,commandId:crypto.randomUUID(),expectedPhase:s.phase,
     questionId:s.question?.id??null,seconds:null,autoOpen:true,...extra},night.cookie);
   assert.equal(r.status,200,type);
   s=await view();
 }
 await step('START');
 for(let n=1;n<=50;n++){
   assert.equal(s.question.ordinal,n);
   if(s.phase==='MEDIA')await step('OPEN',{currentMediaId:s.currentMediaId});
   assert.equal(s.phase,'OPEN');assert.equal(s.count,1);assert.equal(s.voteCount,0);
   const pad=(await req(base+'/snapshot?role=player',undefined,phone.cookie)).data;
   assert.ok(pad.answerPad&&!pad.question.prompt&&!pad.question.media);
   assert.deepEqual(pad.question.options,s.question.options);
   const vote=await req(base+'/vote',{questionId:s.question.id,optionId:pad.question.options[0].id,
     commandId:'vote-'+n},phone.cookie);
   assert.equal(vote.data.accepted,true);
   s=await view();
   assert.equal(s.phase,'CLOSED');assert.equal(s.voteCount,1);assert.equal(s.result,undefined);
   if(n>=41&&s.question.media?.before){
     await step('OUTCOME');
     await step('OUTCOME_PLAYED',{outcomeId:s.outcomeId});
   }
   await step('REVEAL');await step('NEXT');
 }
 assert.equal(s.phase,'FINISHED');assert.equal(s.ranking.length,1);
 const results=await req(base+'/results',undefined,night.cookie);
 assert.equal(results.status,200);assert.match(results.data,/Speler/);
 t.mock.timers.setTime(expiresAt);
 assert.equal((await access(invite)).status,403);
 assert.equal(await session(ticket.cookie),false);
 assert.equal((await req('/api/night/start',{},ticket.cookie)).status,403);
});

test('Studio preloads just one upcoming clip per reveal and keeps it inaccessible until MEDIA',async()=>{
 const bank=structuredClone(demoBank);
 bank.questions[5].media={before:'video1.mp4'};
 bank.questions[6].media={before:'video2.mp4'};
 bank.questions[40].media={before:'41a.mp4',after:'41b.mp4'};
 const room=createRoom('0123456789',bank,'individual',Date.now(),{studio:true,practice:true});
 const loads=[],tasks=[];
 const ctx={storage:{sql:{exec:()=>[]}},getWebSockets:()=>[],waitUntil:p=>tasks.push(p)};
 const stub=new QuizRoom(ctx,{MEDIA:{get:async name=>{
   loads.push(name);
   if(name==='v2/video2.mp4')throw Error('offline');
   return Uint8Array.of(1,2,3).buffer;
 }}});
 stub.read=()=>room;stub.write=()=>{};
 const access={'x-role':'host','x-expires-at':String(Date.now()+300000)};
 async function send(input){
   const response=await stub.fetch(new Request('https://internal/command',{
     method:'POST',headers:{...access,'Content-Type':'application/json'},body:JSON.stringify(input)
   }));
   assert.equal(response.status,200);
   assert.deepEqual(Object.keys(await response.json()),['accepted','revision']);
 }
 const step=(type,extra={})=>({type,autoOpen:true,seconds:null,commandId:crypto.randomUUID(),
   expectedPhase:room.phase,questionId:room.bank.questions[room.index]?.id??null,...extra});
 const media=(name,role='display')=>stub.fetch(new Request('https://internal/media',{
   headers:{...access,'x-role':role,'x-media':name,'Range':'bytes=1-2'}
 }));
 await send(step('JUMP',{ordinal:5}));
 await send(step('CLOSE'));
 assert.deepEqual(loads,[]);
 const reveal=step('REVEAL');
 await send(reveal);await send(reveal);
 await Promise.all(tasks);
 assert.deepEqual(loads,['v2/video1.mp4']);
 assert.equal((await media('video1.mp4')).status,403);
 assert.equal((await media('video1.mp4','player')).status,403);
 assert.ok(!JSON.stringify(room.audit).includes('video1.mp4'));
 await send(step('NEXT'));
 assert.equal((await media('video2.mp4')).status,403);
 const ready=await media('video1.mp4');
 assert.equal(ready.status,206);
 assert.equal(ready.headers.get('Cache-Control'),'private, no-store');
 assert.equal(ready.headers.get('Content-Range'),'bytes 1-2/3');
 assert.deepEqual([...new Uint8Array(await ready.arrayBuffer())],[2,3]);
 await send(step('OPEN',{currentMediaId:room.currentMediaId}));
 await send(step('CLOSE'));await send(step('REVEAL'));await Promise.all(tasks);
 assert.deepEqual(loads,['v2/video1.mp4','v2/video2.mp4']);
 await send(step('NEXT'));
 const fallback=await media('video2.mp4');
 assert.equal(fallback.status,200);
 assert.deepEqual(await fallback.json(),{ok:true});
 await send(step('JUMP',{ordinal:40}));
 await send(step('CLOSE'));await send(step('REVEAL'));await Promise.all(tasks);
 assert.deepEqual(loads,['v2/video1.mp4','v2/video2.mp4','v2/41a.mp4']);
 assert.equal((await media('41a.mp4')).status,403);
 assert.equal((await media('41b.mp4')).status,403);
 await send(step('NEXT'));
 assert.equal((await media('41a.mp4')).status,206);
 assert.equal((await media('41b.mp4')).status,403);
});
