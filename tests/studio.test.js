import test from 'node:test';
import assert from 'node:assert/strict';
import {demoBank} from '../scripts/demo-bank.mjs';
import {createRoom,join,command,castVote,tick,snapshot} from '../packages/game/engine.js';
import {mayRead} from '../apps/worker/src/media.js';

const bank=structuredClone(demoBank);
bank.questions[5].media={before:'video1.mp4'};
for(let n=41;n<=50;n++)bank.questions[n-1].media={before:n+'a.mp4',after:n+'b.mp4'};
const room=(practice=false)=>createRoom('0000000000',bank,'individual',0,{studio:true,practice});
const screen=s=>snapshot(s,'display',null,100);
let sequence=0;
function send(s,type,extra={},now=100){
  return command(s,{type,commandId:String(++sequence),expectedPhase:s.phase,
    questionId:s.bank.questions[s.index]?.id??null,trialTurn:s.trialTurn,seconds:30,autoOpen:true,...extra},now);
}

test('untimed live Studio uses a safe projection and closes atomically after the last vote',()=>{
  const s=room();
  assert.throws(()=>send(s,'START'),/NO_PLAYERS/);
  assert.throws(()=>send(s,'JUMP',{ordinal:2}),/PRACTICE_ONLY/);
  send(s,'CUE',{action:'intro'});
  const firstIntro=screen(s).currentMediaId;
  send(s,'CUE',{action:'intro'});
  assert.throws(()=>send(s,'INTRO_DONE',{currentMediaId:firstIntro}),/STALE_MEDIA/);
  send(s,'INTRO_DONE',{currentMediaId:screen(s).currentMediaId});
  assert.equal(screen(s).introDone,true);
  join(s,'First','1','private-token');join(s,'Second','2','another-token');
  send(s,'START',{seconds:null});
  assert.throws(()=>send(s,'INTRO_DONE'),/WRONG_PHASE/);
  const a={questionId:'q01',commandId:'first',optionId:'B'};
  const b={questionId:'q01',commandId:'second',optionId:'A'};
  castVote(s,'1',{...a,commandId:'initial',optionId:'A'},110);
  const edit={...a,previousVoteId:'initial'};
  castVote(s,'1',edit,120);castVote(s,'1',edit,121);
  assert.equal(s.phase,'OPEN');
  send(s,'PAUSE');assert.throws(()=>castVote(s,'2',b,122),/WRONG_PHASE/);
  send(s,'RESUME');
  castVote(s,'2',b,125);castVote(s,'2',b,126);
  assert.equal(s.phase,'CLOSED');assert.equal(s.deadline,null);
  assert.equal(tick(s,100000),false);
  assert.equal(screen(s).voteCount,2);
  assert.doesNotMatch(JSON.stringify(screen(s)),/"(?:hostAnswer|correct|explanation|result|tokenHash|players)"/);
  assert.equal(snapshot(s,'player','1',150).ownScore,0);
  assert.equal(snapshot(s,'player','1',150).currentMediaId,undefined);
  send(s,'REVEAL');assert.equal(snapshot(s,'player','1',160).ownScore,1000);
  send(s,'BREAK');assert.equal(screen(s).breakStartedAt,100);
  send(s,'NEXT');assert.equal(screen(s).breakStartedAt,null);
  assert.throws(()=>castVote(s,'1',{...a,questionId:'q02'},30100),/WRONG_PHASE/);
  assert.equal(s.phase,'CLOSED');
});

test('timed Studio accepts changes by every player after the last vote until the deadline',()=>{
  const s=room();
  join(s,'First','1','private-token');join(s,'Second','2','another-token');
  send(s,'START',{seconds:20});
  const first={questionId:'q01',commandId:'first',optionId:'A'};
  const second={questionId:'q01',commandId:'second',optionId:'B'};
  castVote(s,'1',first,1100);castVote(s,'2',second,2100);
  assert.equal(screen(s).voteCount,2);assert.equal(s.phase,'OPEN');
  assert.equal(s.deadline,20100);
  castVote(s,'2',{...second,commandId:'changed-2',previousVoteId:'second',optionId:'C'},5100);
  castVote(s,'1',{...first,commandId:'changed-1',previousVoteId:'first',optionId:'B'},15100);
  assert.equal(screen(s).voteCount,2);assert.equal(s.deadline,20100);
  assert.equal(tick(s,20099),false);assert.equal(tick(s,20100),true);
  assert.throws(()=>castVote(s,'1',{...first,commandId:'late',previousVoteId:'changed-1'},20101),/WRONG_PHASE/);
  send(s,'REVEAL',{},20102);
  assert.equal(snapshot(s,'player','1',20102).ownDelta,625);
  assert.equal(snapshot(s,'player','2',20102).ownDelta,0);
  assert.deepEqual(screen(s).result.distribution.map(x=>x.count),[0,1,1,0]);
});

test('practice is isolated and can jump to all 50 questions without retaining reveals',()=>{
  assert.throws(()=>createRoom('0',bank,'individual',0,{practice:true}),/INVALID_MODE/);
  assert.throws(()=>createRoom('0',bank,'team',0,{studio:true}),/INVALID_MODE/);
  const s=room(true);
  assert.throws(()=>join(s,'Player','x','token'),/ROOM_LOCKED/);
  assert.equal(screen(s).practice,true);
  send(s,'START');
  assert.equal(s.phase,'OPEN');
  send(s,'CLOSE');send(s,'REVEAL');
  assert.equal(screen(s).result.correct,'B');
  for(const ordinal of [0,51,2.4,'1',null])assert.throws(()=>send(s,'JUMP',{ordinal}),/INVALID_QUESTION/);
  assert.throws(()=>send(s,'JUMP',{ordinal:1,seconds:1}),/INVALID_TIMER/);
  assert.equal(screen(s).result.correct,'B');
  for(let ordinal=1;ordinal<=50;ordinal++){
    send(s,'JUMP',{ordinal});
    const v=screen(s);
    assert.equal(v.question.ordinal,ordinal);
    assert.equal(v.phase,bank.questions[ordinal-1].media?'MEDIA':'OPEN');
    assert.equal(v.result,undefined);
    assert.equal(v.hostAnswer,undefined);
    assert.equal(v.voteCount,0);
    assert.deepEqual(s.revealed,[]);
  }
});

test('Studio viewing is bound to the exact playback, even on repeat and reconnect',()=>{
  const s=room(true);
  send(s,'JUMP',{ordinal:6});
  assert.equal(screen(s).question.options.length,0);
  const old=screen(s).currentMediaId;
  assert.ok(old);
  send(s,'JUMP',{ordinal:6});
  assert.notEqual(screen(s).currentMediaId,old);
  assert.throws(()=>send(s,'OPEN',{currentMediaId:old}),/STALE_MEDIA/);
  assert.throws(()=>send(s,'OPEN'),/STALE_MEDIA/);
  send(s,'OPEN',{currentMediaId:screen(s).currentMediaId});
  assert.equal(screen(s).currentMediaId,null);
  assert.equal(screen(s).question.options.length,4);
  send(s,'JUMP',{ordinal:41});
  const first=screen(s).currentMediaId;
  send(s,'CUE',{action:'replay'});
  assert.notEqual(screen(s).currentMediaId,first);
  send(s,'OPEN',{currentMediaId:screen(s).currentMediaId});
  send(s,'CLOSE');
  assert.equal(mayRead(s,'display','41b.mp4'),false);
  assert.throws(()=>send(s,'REVEAL'),/OUTCOME_REQUIRED/);
  send(s,'OUTCOME');
  assert.equal(mayRead(s,'display','41b.mp4'),true);
  const id=screen(s).outcomeId;
  assert.ok(id);assert.equal(screen(s).currentMediaId,id);
  assert.throws(()=>send(s,'REVEAL'),/OUTCOME_NOT_PLAYED/);
  assert.throws(()=>send(s,'OUTCOME_PLAYED'),/STALE_MEDIA/);
  send(s,'OUTCOME_PLAYED',{outcomeId:id});
  assert.equal(screen(s).result,undefined);
  send(s,'CUE',{action:'replay'});
  assert.throws(()=>send(s,'OUTCOME_PLAYED',{outcomeId:id}),/STALE_MEDIA/);
  assert.throws(()=>send(s,'REVEAL'),/OUTCOME_NOT_PLAYED/);
  send(s,'OUTCOME_PLAYED',{outcomeId:screen(s).outcomeId});
  const restored=JSON.parse(JSON.stringify(s));
  assert.equal(screen(restored).outcomePlayed,true);
  send(restored,'REVEAL');
  assert.equal(screen(restored).result.correct,'B');
  send(restored,'JUMP',{ordinal:41});
  assert.equal(screen(restored).result,undefined);
  assert.equal(mayRead(restored,'display','41b.mp4'),false);
});

test('Studio phones get answer buttons while the shared screen presents the question and videos',()=>{
  const s=createRoom('0000012345',bank,'individual',0,{studio:true,trial:true});
  join(s,'Speler','phone','private-token');
  const phone=()=>snapshot(s,'player','phone',100);
  assert.equal(phone().answerPad,true);
  assert.equal(mayRead(s,'player','team0.webp'),true);
  send(s,'START');
  assert.equal(screen(s).question.prompt,bank.questions[0].prompt);
  assert.deepEqual(phone().question,{id:'q01',ordinal:1,round:1,options:screen(s).question.options});
  assert.equal(phone().result,undefined);
  assert.equal(phone().studio,undefined);
  for(const ordinal of [6,41]){
    send(s,'JUMP',{ordinal});
    const clip=screen(s).question.media.before;
    assert.equal(mayRead(s,'display',clip),true);
    assert.equal(mayRead(s,'player',clip),false);
    assert.equal(mayRead(s,'player','s-41a.mp4'),false);
    assert.deepEqual(screen(s).question.options,[]);
    assert.equal(screen(s).question.prompt,undefined);
    assert.deepEqual(phone().question.options,[]);
    assert.equal(phone().question.media,undefined);
    assert.equal(phone().question.prompt,undefined);
    send(s,'OPEN',{currentMediaId:s.currentMediaId});
    assert.equal(screen(s).question.prompt,bank.questions[ordinal-1].prompt);
    assert.deepEqual(screen(s).question.options,bank.questions[ordinal-1].options);
    assert.deepEqual(phone().question.options,screen(s).question.options);
    castVote(s,'phone',{questionId:phone().question.id,commandId:String(++sequence),optionId:'B',trialTurn:s.trialTurn},101);
    assert.equal(phone().ownVote,'B');
    assert.equal(phone().phase,'OPEN');
    send(s,'CLOSE');
    assert.equal(phone().phase,'CLOSED');
    if(ordinal===41){
      send(s,'OUTCOME');
      assert.deepEqual(phone().question.options,[]);
      assert.equal(mayRead(s,'player','s-41b.mp4'),false);
      assert.equal(mayRead(s,'display','41b.mp4'),true);
      send(s,'OUTCOME_PLAYED',{outcomeId:s.outcomeId});
    }
    assert.equal(phone().result,undefined);
    send(s,'REVEAL');
    assert.equal(phone().ownDelta,1000);
  }
  send(s,'BREAK');
  assert.equal(mayRead(s,'player','kamp.mp4'),false);
  assert.equal(mayRead(s,'display','kamp.mp4'),true);
});

test('older Studio rooms still deliver the original question to an existing player',()=>{
  const s=room();
  delete s.answerPad;
  join(s,'Speler','phone','private-token');
  send(s,'START');
  const view=snapshot(s,'player','phone',100);
  assert.equal(view.answerPad,undefined);
  assert.deepEqual(view.question,screen(s).question);
});
