import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,join,command,castVote,tick,snapshot,scores,createProjector,validateBank} from '../packages/game/engine.js';
import {qrSvg} from '../vendor/qr.js';
const bank={version:'demo',questions:Array.from({length:50},(_,i)=>({id:'q'+String(i+1).padStart(2,'0'),ordinal:i+1,round:i<10?1:i<30?2:i<40?3:4,prompt:'Demo '+(i+1),options:[{id:'A',label:'One'},{id:'B',label:'Two'}],correct:'B',explanation:'SECRET_ANSWER'}))};
const init=()=>createRoom('DEMO',bank,'individual',0);
let id=0;
function cmd(s,type,now=0,extra={}){return command(s,{type,commandId:String(++id),expectedPhase:s.phase,questionId:s.bank.questions[s.index]?.id??null,...extra},now)}
function vote(s,p,opt='B',now=1,commandId='vote',previousVoteId){return castVote(s,p,{questionId:s.bank.questions[s.index].id,optionId:opt,commandId,previousVoteId},now)}
test('validates 50 questions / rounds',()=>assert.deepEqual(validateBank(bank),[10,20,10,10]));
test('30 participants x 50 questions, duplicate votes and deterministic scoring',()=>{
 const s=init();for(let i=0;i<30;i++)join(s,'Team '+i,'p'+i,'hash'+i);cmd(s,'START');
 for(let i=0;i<50;i++){
   const start=i*1000;
   cmd(s,'OPEN',start,{seconds:30});
   for(let j=0;j<30;j++){
     const player='p'+j,option=j%2?'A':'B';
     const v=vote(s,player,option,start+1);
     assert.deepEqual(vote(s,player,option,start+2),v);
     assert.throws(()=>vote(s,player,option==='A'?'B':'A',start+3,'different'),/STALE_VOTE/);
   }
   cmd(s,'CLOSE',start+4);cmd(s,'REVEAL',start+5);cmd(s,'NEXT',start+6);
 }
 assert.equal(s.phase,'FINISHED');assert.equal(Object.keys(s.votes).length,1500);
 assert.equal(scores(s).filter(p=>p.score===50000).length,15);
 assert.equal(scores(s).filter(p=>p.score===0).length,15);
});

test('only the current vote can be changed, retries are idempotent and ids stay private',()=>{
 let s=init();
 join(s,'First','one','hash1');join(s,'Other','two','hash2');
 cmd(s,'START',0,{autoOpen:true,seconds:10});
 vote(s,'one','A',100,'first-id');
 vote(s,'two','B',250,'other-id');
 const before=createProjector(s,300);
 assert.equal(before('player','one').ownVoteId,'first-id');
 for(const view of [before('player','two'),before('display'),before('host')])
   assert.doesNotMatch(JSON.stringify(view),/first-id/);
 const revision=s.revision;
 assert.throws(()=>vote(s,'one','B',400,'first-id','first-id'),/COMMAND_CONFLICT/);
 assert.throws(()=>vote(s,'one','B',450,'second-id','other-id'),/STALE_VOTE/);
 assert.throws(()=>vote(s,'one','B',500,'second-id'),/STALE_VOTE/);
 assert.equal(s.revision,revision);
 const update=vote(s,'one','B',1000,'second-id','first-id');
 assert.deepEqual(vote(s,'one','B',1500,'second-id','first-id'),update);
 assert.equal(s.revision,revision+1);
 assert.equal(before('player','one').ownVote,'A');
 s=JSON.parse(JSON.stringify(s));
 const restored=snapshot(s,'player','one',2000);
 assert.equal(restored.ownVote,'B');assert.equal(restored.ownVoteId,'second-id');
 assert.equal(restored.voteCount,2);assert.equal(restored.ownScore,0);
 assert.throws(()=>vote(s,'one','A',2200,'late-id','first-id'),/STALE_VOTE/);
 vote(s,'one','A',2500,'third-id',restored.ownVoteId);
 vote(s,'one','B',5000,'fourth-id','third-id');
 vote(s,'one','B',9000,'same-option');
 assert.equal(tick(s,10000),true);
 cmd(s,'REVEAL',10001);
 const result=snapshot(s,'player','one',10002);
 assert.equal(result.ownDelta,750);
 assert.deepEqual(result.result.distribution,[{id:'A',count:0},{id:'B',count:2}]);
 assert.equal(Object.keys(s.votes).length,2);
});

test('server time excludes pauses and scores the last real change, even after reload',()=>{
 let s=init();
 for(const id of ['early','edited','late','wrong','absent'])join(s,id,id,'hash-'+id);
 cmd(s,'START');cmd(s,'OPEN',1000,{seconds:10});
 vote(s,'early','B',1000);
 vote(s,'edited','A',1500,'initial');
 vote(s,'wrong','A',2000);
 cmd(s,'PAUSE',3000);
 assert.throws(()=>vote(s,'edited','B',4000,'changed','initial'),/WRONG_PHASE/);
 s=JSON.parse(JSON.stringify(s));
 cmd(s,'RESUME',23000);cmd(s,'PAUSE',25000);cmd(s,'RESUME',40000);
 assert.equal(s.deadline,46000);
 castVote(s,'edited',{questionId:'q01',optionId:'B',commandId:'changed',previousVoteId:'initial',
   receivedAt:1000,points:1000,remaining:10000},42530);
 vote(s,'late','B',45999);
 assert.throws(()=>vote(s,'edited','A',46000,'expired','changed'),/WRONG_PHASE/);
 assert.equal(s.phase,'CLOSED');
 cmd(s,'REVEAL',46001);
 // 3470 ms remain of the original 10 s at the edit. 673.5 rounds to 674.
 const expected=[['early',1000],['edited',674],['late',500],['absent',0],['wrong',0]];
 for(const [id,score] of expected)assert.equal(snapshot(s,'player',id,46002).ownDelta,score);
 cmd(s,'STANDINGS',46003);
 const view=createProjector(structuredClone(s),46004);
 assert.deepEqual(view('display').ranking.map(p=>[p.name,p.score]),expected);
 for(const [id,score] of expected){
   assert.equal(view('player',id).ownCorrect,score>0?1:0);
   assert.equal(view('player',id).ownScore,score);
 }
 assert.equal(view('player','edited').ownRank,2);
 assert.equal(view('player','wrong').ownRank,4);
});

test('extending the default 15 s preserves past points and stretches only the remaining bonus',()=>{
 let s=init();
 for(const name of ['early','before','after','edited'])join(s,name,name,'hash-'+name);
 cmd(s,'START',1000,{autoOpen:true});
 assert.equal(s.deadline,16000);
 assert.equal(snapshot(s,'display',null,1000).durationMs,15000);
 vote(s,'early','B',4000);
 vote(s,'edited','A',5000,'original');
 vote(s,'before','B',7000);
 const extend={type:'EXTEND',commandId:'extend',questionId:'q01',expectedPhase:'OPEN'};
 const revision=command(s,extend,7000);
 vote(s,'after','B',7000);
 s=JSON.parse(JSON.stringify(s));
 assert.equal(command(s,extend,8000),revision);
 assert.throws(()=>cmd(s,'EXTEND',8000),/CANNOT_EXTEND/);
 for(const role of ['display','host','player']){
   const view=snapshot(s,role,'early',8000);
   assert.equal(view.durationMs,30000);
   assert.equal(view.deadline,31000);
 }
 // 6 s used, 300 bonus points left over 24 s. At 18 s, exactly 150 remain.
 assert.equal(tick(s,16000),false);
 vote(s,'edited','B',19000,'edit','original');
 assert.equal(tick(s,31000),true);
 cmd(s,'REVEAL',31001);
 for(const [name,points] of [['early',900],['before',800],['after',800],['edited',650]])
   assert.equal(snapshot(s,'player',name,31002).ownDelta,points);
 cmd(s,'NEXT',32000,{autoOpen:true});
 assert.equal(s.deadline,47000);
 vote(s,'early','B',39500);
 cmd(s,'CLOSE',40000);cmd(s,'REVEAL',40001);
 assert.equal(snapshot(s,'player','early',40002).ownDelta,750);
});

test('a paused 20 or 25 s timer extends to 30 s of active time without resuming',()=>{
 for(const seconds of [20,25]){
   const s=init();join(s,'Player','p','hash');
   cmd(s,'START');cmd(s,'OPEN',1000,{seconds});
   cmd(s,'PAUSE',11000);
   cmd(s,'EXTEND',51000);
   const paused=snapshot(s,'player','p',51500);
   assert.equal(paused.phase,'PAUSED');assert.equal(paused.deadline,null);
   assert.equal(paused.durationMs,30000);assert.equal(paused.remaining,20000);
   cmd(s,'RESUME',61000);
   assert.equal(s.deadline,81000);
   vote(s,'p','B',71000);
   cmd(s,'CLOSE',72000);cmd(s,'REVEAL',72001);
   assert.equal(snapshot(s,'player','p',72002).ownDelta,seconds===20?625:650);
 }
});

test('an extension cannot start a clock, exceed 30 s, or reopen expired answers',()=>{
 for(const seconds of [null,30]){
   const s=init();cmd(s,'START');
   assert.throws(()=>cmd(s,'EXTEND',100),/WRONG_PHASE/);
   cmd(s,'OPEN',200,{seconds});
   const before=structuredClone(s);
   assert.throws(()=>cmd(s,'EXTEND',300),/CANNOT_EXTEND/);
   assert.deepEqual(s,before);
 }
 const s=init();cmd(s,'START');cmd(s,'OPEN',5000);
 assert.equal(s.deadline,20000);
 assert.throws(()=>cmd(s,'EXTEND',20000),/STALE_STATE/);
 assert.equal(s.phase,'CLOSED');assert.equal(s.deadline,null);
});

test('before reveal secret answer absent in all public phases',()=>{const s=init();join(s,'Player','p','secret-token');cmd(s,'START');for(const phase of ['MEDIA','OPEN','PAUSED','CLOSED']){if(phase==='OPEN')cmd(s,'OPEN',0,{seconds:30});if(phase==='PAUSED')cmd(s,'PAUSE',1);if(phase==='CLOSED')cmd(s,'CLOSE');let text=JSON.stringify(snapshot(s,'player','p',0));assert.doesNotMatch(text,/SECRET_ANSWER|secret-token|hostAnswer|correct/)}cmd(s,'REVEAL');assert.equal(snapshot(s,'display',null,0).result.correct,'B')});
test('server deadline, pause/resume, no early reveal',()=>{const s=init();join(s,'Player','p','hash');cmd(s,'START');assert.throws(()=>cmd(s,'REVEAL'),/WRONG_PHASE/);cmd(s,'OPEN',1000,{seconds:30});cmd(s,'PAUSE',11000);assert.equal(s.remaining,20000);assert.throws(()=>vote(s,'p'),/WRONG_PHASE/);cmd(s,'RESUME',50000);assert.equal(s.deadline,70000);assert.equal(tick(s,70000),true);assert.throws(()=>vote(s,'p','B',70000),/WRONG_PHASE/)});
test('void removes score and tie ranks stable',()=>{const s=init();join(s,'Player','p','hash');join(s,'Other','other','hash2');cmd(s,'START');cmd(s,'OPEN',0,{seconds:null});vote(s,'p');cmd(s,'CLOSE');cmd(s,'REVEAL');assert.equal(scores(s)[0].score,1000);cmd(s,'VOID');assert.deepEqual(scores(s).map(x=>x.rank),[1,1])});
test('commands idempotent and stale protected',()=>{const s=init();const c={type:'START',expectedPhase:'LOBBY',questionId:null,commandId:'same'};const r=command(s,c,0);assert.equal(command(s,c,1),r);assert.throws(()=>command(s,{...c,type:'NEXT'},1),/COMMAND_CONFLICT/);assert.throws(()=>command(s,{...c,commandId:'new'},1),/STALE_STATE/)});
test('room locks join after start and validates names',()=>{const s=init();assert.throws(()=>join(s,'X','x','token'),/INVALID_NAME/);join(s,'Player','p','hash');assert.throws(()=>join(s,'player','p2','hash2'),/NAME_TAKEN/);cmd(s,'START');assert.throws(()=>join(s,'Other','other','hash3'),/ROOM_LOCKED/)});
test('QR generator real matrix with quiet zone',()=>{const svg=qrSvg('https://hellevoet4-quizshow.hello-coin-app.workers.dev/join/ABCD123456');assert.match(svg,/viewBox="0 0 [0-9]+ [0-9]+"/);assert.match(svg,/M4 4h1v1h-1z/);assert.ok(svg.length>1000)});

import {mayRead,mediaResponse} from '../apps/worker/src/media.js';
test('all VAR clips withhold the question and choices until OPEN, including on reconnect',()=>{
 const s=createRoom('VAR',structuredClone(bank),'individual',0);
 join(s,'Player','p','hash');
 for(let n=41;n<=50;n++){
   s.index=n-1;s.phase='MEDIA';
   const q=s.bank.questions[s.index];
   q.media={before:n+'a.mp4',after:n+'b.mp4'};
   q.fixture='Fixture '+n;
   const views=createProjector(structuredClone(s),0);
   for(const v of [views('display'),views('player','p')]){
     assert.deepEqual(v.question,{id:q.id,ordinal:n,round:4,media:{before:q.media.before},options:[]});
     assert.equal(v.result,undefined);
     assert.equal(v.hostAnswer,undefined);
   }
   const host=views('host');
   assert.equal(host.question.prompt,q.prompt);
   assert.deepEqual(host.question.options,q.options);
   assert.equal(host.question.fixture,q.fixture);
   cmd(s,'OPEN',0,{seconds:30});
   for(const role of ['display','player']){
     const v=snapshot(s,role,'p',1);
     assert.equal(v.question.prompt,q.prompt);
     assert.equal(v.question.fixture,q.fixture);
     assert.deepEqual(v.question.options,q.options);
     assert.equal(v.question.media.after,undefined);
     assert.equal(v.result,undefined);
   }
 }
});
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
 assert.throws(()=>cmd(s,'REVEAL'),/OUTCOME_REQUIRED/);
 assert.equal(s.phase,'CLOSED');
 assert.deepEqual(s.revealed,[]);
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
 assert.equal(first.prompt,undefined);assert.deepEqual(first.options,[]);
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

test('one projection per revision isolates player scores and post-reveal feedback',()=>{
 const s=init();
 for(const [name,id] of [['Blue','p1'],['Green','p2'],['Red','p3']])join(s,name,id,'private-'+id);
 cmd(s,'START');cmd(s,'OPEN',0,{seconds:null});
 vote(s,'p1','B');vote(s,'p2','A');
 const open=createProjector(s,2);
 const one=open('player','p1'), two=open('player','p2');
 assert.equal(one.ownName,'Blue');
 assert.equal(one.ownVote,'B');
 assert.equal(two.ownVote,'A');
 assert.equal(one.ownScore,0);
 assert.equal(one.voteCount,2);
 assert.equal(open('host').hostAnswer.id,'B');
 for(const view of [one,two,open('display'),open('player','p3')]){
  for(const key of ['ownRank','ownDelta','ownCorrect','ranking','hostAnswer','result'])assert.ok(!(key in view));
  assert.doesNotMatch(JSON.stringify(view),/private-|SECRET_ANSWER/);
 }
 cmd(s,'CLOSE');cmd(s,'REVEAL');
 const after=createProjector(s,4);
 assert.equal(after('player','p1').ownDelta,1000);
 assert.equal(after('player','p2').ownDelta,0);
 assert.equal(after('player','p3').ownDelta,0);
 assert.equal(after('player','p1').ownScore,1000);
 assert.equal(after('display','p1').ownDelta,undefined);
 assert.equal(after('display','p1').ownName,undefined);
 assert.equal(after('player','p1').ownRank,undefined);
 assert.deepEqual(after('display').result.distribution,[{id:'A',count:1},{id:'B',count:1}]);
 assert.deepEqual(open('player','p1'),one);
 cmd(s,'VOID');
 const invalid=snapshot(s,'player','p1',6);
 assert.equal(invalid.ownDelta,0);
 assert.equal(invalid.ownScore,0);
 assert.equal(invalid.result.void,true);
});

test('correct counts and tied ranks are private until standings, survive reload and exclude voided answers',()=>{
 const s=init();
 for(const [name,id] of [['Team Z','z'],['Team A','a'],['Team M','m']])join(s,name,id,'secret-'+id);
 cmd(s,'START');cmd(s,'OPEN',0,{seconds:null});vote(s,'m');
 cmd(s,'CLOSE');cmd(s,'REVEAL');cmd(s,'VOID');cmd(s,'NEXT');
 cmd(s,'OPEN',1,{seconds:null});vote(s,'z');vote(s,'a');
 cmd(s,'CLOSE');cmd(s,'REVEAL');cmd(s,'STANDINGS');
 for(const phase of ['STANDINGS','FINISHED']){
  const restored=structuredClone(s);restored.phase=phase;
  const project=createProjector(restored,10);
  const a=project('player','a'),m=project('player','m');
  assert.equal(a.ownRank,1);assert.equal(a.ownCorrect,1);assert.equal(m.ownRank,3);assert.equal(m.ownCorrect,0);
  assert.equal(a.ownDelta,undefined);
  assert.deepEqual(a.ranking.map(p=>[p.name,p.rank]),[['Team A',1],['Team Z',1],['Team M',3]]);
  assert.ok(a.ranking.every(p=>!('id' in p)));
  assert.equal(project('host').ranking[0].id,'a');
  assert.equal(project('display').ownRank,undefined);
  assert.deepEqual(snapshot(restored,'player','a',10),a);
 }
 cmd(s,'BREAK');
 assert.equal(snapshot(s,'player','a',11).ownRank,undefined);
 assert.equal(snapshot(s,'player','a',11).ownCorrect,undefined);
});

test('persisted legacy points survive a reload and count alongside newly timed answers',()=>{
 const s=init();
 join(s,'First','one','hash1');
 // Original persisted vote shape, before the server stored a speed score.
 s.index=0;s.phase='REVEALED';s.revealed=['q01'];
 s.votes['q01:one']={optionId:'B',commandId:'old',receivedAt:1000};
 assert.equal(snapshot(s,'player','one',2000).ownDelta,100);
 cmd(s,'NEXT',3000,{autoOpen:true,seconds:10});
 vote(s,'one','B',8000,'new');
 cmd(s,'CLOSE',9000);cmd(s,'REVEAL',9100);cmd(s,'STANDINGS',9200);
 const view=snapshot(structuredClone(s),'player','one',9300);
 assert.equal(view.ownScore,850);
 assert.equal(view.ownCorrect,2);
 assert.equal(view.ranking[0].score,850);
});

test('automatic opening starts and advances text questions, while video retains viewing phase',()=>{
 const s=createRoom('AUTO',structuredClone(bank),'individual',0);
 s.bank.questions[2].media={before:'video1.mp4'};
 join(s,'Laptop','p','hash');
 assert.throws(()=>cmd(s,'START',100,{autoOpen:true,seconds:1}),/INVALID_TIMER/);
 assert.equal(s.phase,'LOBBY');assert.equal(s.index,-1);
 cmd(s,'START',100,{autoOpen:true,seconds:30});assert.equal(s.phase,'OPEN');assert.equal(s.deadline,30100);
 vote(s,'p','B',200);cmd(s,'CLOSE',300);cmd(s,'REVEAL',400);
 cmd(s,'NEXT',500,{autoOpen:true,seconds:null});assert.equal(s.phase,'OPEN');assert.equal(s.deadline,null);
 cmd(s,'CLOSE',600);cmd(s,'REVEAL',700);
 cmd(s,'NEXT',800,{autoOpen:true,seconds:15});assert.equal(s.phase,'MEDIA');assert.equal(s.deadline,null);
 assert.throws(()=>vote(s,'p','B',900),/WRONG_PHASE/);
 cmd(s,'OPEN',1000,{seconds:15});assert.equal(s.deadline,16000);
});
