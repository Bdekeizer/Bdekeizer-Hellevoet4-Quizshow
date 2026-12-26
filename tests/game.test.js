import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,join,command,castVote,tick,snapshot,scores,validateBank} from '../packages/game/engine.js';
import {qrSvg} from '../vendor/qr.js';
const bank={version:'demo',questions:Array.from({length:50},(_,i)=>({id:'q'+String(i+1).padStart(2,'0'),ordinal:i+1,round:i<10?1:i<30?2:i<40?3:4,prompt:'Demo '+(i+1),options:[{id:'A',label:'One'},{id:'B',label:'Two'}],correct:'B',explanation:'SECRET_ANSWER'}))};
const init=()=>createRoom('DEMO',bank,'individual',0);
let id=0;
function cmd(s,type,now=0,extra={}){return command(s,{type,commandId:String(++id),expectedPhase:s.phase,questionId:s.bank.questions[s.index]?.id??null,...extra},now)}
function vote(s,p,opt='B',now=1,commandId='vote'){return castVote(s,p,{questionId:s.bank.questions[s.index].id,optionId:opt,commandId},now)}
test('validates 50 questions / rounds',()=>assert.deepEqual(validateBank(bank),[10,20,10,10]));
test('30 participants x 50 questions, duplicate votes and deterministic scoring',()=>{
 const s=init();for(let i=0;i<30;i++)join(s,'Team '+i,'p'+i,'hash'+i);cmd(s,'START');
 for(let i=0;i<50;i++){cmd(s,'OPEN',i*1000,{seconds:30});for(let j=0;j<30;j++){const v=vote(s,'p'+j,j%2?'A':'B',i*1000+1);assert.deepEqual(vote(s,'p'+j,j%2?'A':'B',i*1000+2),v);assert.throws(()=>vote(s,'p'+j,'B',i*1000+3,'different'),/ALREADY_VOTED/)}cmd(s,'CLOSE');cmd(s,'REVEAL');cmd(s,'NEXT')}
 assert.equal(s.phase,'FINISHED');assert.equal(Object.keys(s.votes).length,1500);assert.equal(scores(s).filter(p=>p.score===5000).length,15);assert.equal(scores(s).filter(p=>p.score===0).length,15)
});
test('before reveal secret answer absent in all public phases',()=>{const s=init();join(s,'Player','p','secret-token');cmd(s,'START');for(const phase of ['MEDIA','OPEN','PAUSED','CLOSED']){if(phase==='OPEN')cmd(s,'OPEN',0,{seconds:30});if(phase==='PAUSED')cmd(s,'PAUSE',1);if(phase==='CLOSED')cmd(s,'CLOSE');let text=JSON.stringify(snapshot(s,'player','p',0));assert.doesNotMatch(text,/SECRET_ANSWER|secret-token|hostAnswer|correct/)}cmd(s,'REVEAL');assert.equal(snapshot(s,'display',null,0).result.correct,'B')});
test('server deadline, pause/resume, no early reveal',()=>{const s=init();join(s,'Player','p','hash');cmd(s,'START');assert.throws(()=>cmd(s,'REVEAL'),/WRONG_PHASE/);cmd(s,'OPEN',1000,{seconds:30});cmd(s,'PAUSE',11000);assert.equal(s.remaining,20000);assert.throws(()=>vote(s,'p'),/WRONG_PHASE/);cmd(s,'RESUME',50000);assert.equal(s.deadline,70000);assert.equal(tick(s,70000),true);assert.throws(()=>vote(s,'p','B',70000),/WRONG_PHASE/)});
test('void removes score and tie ranks stable',()=>{const s=init();join(s,'Player','p','hash');join(s,'Other','other','hash2');cmd(s,'START');cmd(s,'OPEN',0,{seconds:null});vote(s,'p');cmd(s,'CLOSE');cmd(s,'REVEAL');assert.equal(scores(s)[0].score,100);cmd(s,'VOID');assert.deepEqual(scores(s).map(x=>x.rank),[1,1])});
test('commands idempotent and stale protected',()=>{const s=init();const c={type:'START',expectedPhase:'LOBBY',questionId:null,commandId:'same'};const r=command(s,c,0);assert.equal(command(s,c,1),r);assert.throws(()=>command(s,{...c,type:'NEXT'},1),/COMMAND_CONFLICT/);assert.throws(()=>command(s,{...c,commandId:'new'},1),/STALE_STATE/)});
test('room locks join after start and validates names',()=>{const s=init();assert.throws(()=>join(s,'X','x','token'),/INVALID_NAME/);join(s,'Player','p','hash');assert.throws(()=>join(s,'player','p2','hash2'),/NAME_TAKEN/);cmd(s,'START');assert.throws(()=>join(s,'Other','other','hash3'),/ROOM_LOCKED/)});
test('QR generator real matrix with quiet zone',()=>{const svg=qrSvg('https://hellevoet4-quizshow.hello-coin-app.workers.dev/join/ABCD123456');assert.match(svg,/viewBox="0 0 [0-9]+ [0-9]+"/);assert.match(svg,/M4 4h1v1h-1z/);assert.ok(svg.length>1000)});

import {mayRead,mediaResponse} from '../apps/worker/src/media.js';
test('VAR separates run-up, outcome and correct option, including after reconnect',()=>{
 const s=init();s.index=40;s.phase='MEDIA';
 const q=s.bank.questions[s.index];q.media={before:'41a.mp4',after:'41b.mp4'};
 assert.equal(mayRead(s,'player','s-41a.mp4'),true);
 assert.equal(mayRead(s,'player','41a.mp4'),false);
 assert.equal(mayRead(s,'player','s-42a.mp4'),false);
 assert.equal(mayRead(s,'player','intro.mp4'),false);
 assert.equal(mayRead(s,'host','41b.mp4'),false);
 assert.equal(mayRead(s,'display','41a.mp4'),true);
 cmd(s,'OPEN',0,{seconds:null});cmd(s,'CLOSE');
 assert.equal(mayRead(s,'player','s-41b.mp4'),false);
 assert.equal(snapshot(s,'player',null,2).question.media.after,undefined);
 cmd(s,'OUTCOME');
 const snap=snapshot(structuredClone(s),'player',null,3);
 assert.equal(snap.question.media.after,'41b.mp4');
 assert.equal(snap.result,undefined);
 assert.ok(mayRead(s,'player','s-41b.mp4'));
 assert.equal(mayRead(s,'player','s-41a.mp4'),false);
 assert.equal(s.revealed.length,0);
 cmd(s,'REVEAL');assert.equal(s.revealed.length,1);
 cmd(s,'NEXT');assert.equal(mayRead(s,'host','41b.mp4'),false);
 delete q.media;
});
test('observation first, details and choices only after opening',()=>{
 const s=init();s.index=5;s.phase='MEDIA';const q=s.bank.questions[s.index];q.media={before:'video1.mp4'};
 const first=snapshot(s,'player',null,0).question;
 assert.notEqual(first.prompt,q.prompt);assert.deepEqual(first.options,[]);
 assert.equal(mayRead(s,'player','video1.mp4'),true);
 assert.equal(mayRead(s,'player','video2.mp4'),false);
 cmd(s,'OPEN',0,{seconds:30});assert.deepEqual(snapshot(s,'player',null,1).question.options,q.options);
 assert.throws(()=>cmd(s,'OUTCOME'),/WRONG_PHASE/);delete q.media
});
test('safe byte ranges for mobile seeking',async()=>{
 const data=Uint8Array.of(10,11,12,13,14).buffer;
 const get=range=>mediaResponse(data,'x.mp4',new Request('https://example.test',{headers:{Range:range}}));
 for(const [range,expected] of [['bytes=0-1',[10,11]],['bytes=3-',[13,14]],['bytes=-1',[14]],['bytes=4-888',[14]]]){
 const r=get(range);assert.equal(r.status,206);assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],expected)}
 for(const range of ['bytes=6-','bytes=2-1','bytes=-','bytes=0-1,4-5'])assert.equal(get(range).status,416);
});
test('TV cue is scoped to display and expires on phase change',()=>{
 const s=init();cmd(s,'CUE',10,{action:'intro'});
 assert.equal(snapshot(s,'display',null,10).cue.action,'intro');
 assert.equal(snapshot(s,'player',null,10).cue,undefined);
 cmd(s,'START',20);assert.equal(snapshot(s,'display',null,20).cue,undefined);
 assert.throws(()=>cmd(s,'CUE',30,{action:'intro'}),/INVALID_CUE/);
});
