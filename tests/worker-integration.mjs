import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../apps/worker/src/index.js';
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
