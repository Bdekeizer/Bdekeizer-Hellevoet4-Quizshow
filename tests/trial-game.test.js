import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demoBank} from '../scripts/demo-bank.mjs';
import {createRoom,join,command,castVote,scores,snapshot,q} from '../packages/game/engine.js';
import {mayRead} from '../apps/worker/src/media.js';

const bank=structuredClone(demoBank);
bank.questions[5].media={before:'video1.mp4'};
for(let n=41;n<=50;n++)bank.questions[n-1].media={before:n+'a.mp4',after:n+'b.mp4'};
const trial=()=>createRoom('0000000000',bank,'individual',0,{studio:true,trial:true});
const screen=s=>snapshot(s,'display',null,100);
const mobile=s=>snapshot(s,'player','phone',100);
let sequence=0;
function send(s,type,extra={},now=100){
  return command(s,{type,commandId:String(++sequence),expectedPhase:s.phase,
    questionId:q(s)?.id??null,seconds:30,trialTurn:s.trialTurn,autoOpen:true,...extra},now);
}
function choice(s){
  return {questionId:q(s).id,optionId:'B',commandId:'v'+(++sequence),trialTurn:s.trialTurn};
}

test('trial rooms contain exactly five questions, protected bots and isolated flags',()=>{
  const s=trial();
  assert.throws(()=>createRoom('0',bank,'individual',0,{trial:true}),/INVALID_MODE/);
  assert.throws(()=>createRoom('0',bank,'individual',0,{studio:true,practice:true,trial:true}),/INVALID_MODE/);
  assert.throws(()=>createRoom('0',bank,'individual',0,{studio:true,trial:'yes'}),/INVALID_MODE/);
  assert.deepEqual(s.bank.questions.map(q=>q.ordinal),[1,6,30,41,50]);
  assert.equal(bank.questions.length,50);
  for(const practice of [false,true]){
    const live=createRoom('L',bank,'individual',0,{studio:true,practice});
    assert.equal(screen(live).count,0);
    for(const key of ['trial','trialTurn','botCount'])assert.ok(!(key in screen(live)));
  }
  assert.equal(s.players.length,5);
  assert.ok(s.players.every(p=>p.bot&&!('tokenHash' in p)));
  assert.throws(()=>send(s,'KICK',{playerId:s.players[0].id}),/NOT_AUTHORIZED/);
  const own=join(s,'Phone','phone','private-token');
  for(const role of ['display','host','player']){
    const view=snapshot(s,role,own,0);
    assert.ok(view.trial && view.botCount===5 && view.count===6 && view.trialTurn===0);
  }
  send(s,'KICK',{playerId:own});
  assert.equal(screen(s).count,5);
  for(const ordinal of [0,'1',2,3,4,5,7,31,49,51,NaN,null]){
    assert.throws(()=>send(s,'JUMP',{ordinal}),/INVALID_QUESTION/);
    assert.equal(s.phase,'LOBBY');
  }
  assert.equal(mayRead(s,'display','49a.mp4'),false);
});

test('solo trial runs from intro to final standings with automatic choices and gated VAR',()=>{
  const s=trial();
  send(s,'CUE',{action:'intro'});
  send(s,'INTRO_DONE',{currentMediaId:s.currentMediaId});
  send(s,'START');
  for(const n of [1,6,30,41,50]){
    assert.equal(q(s).ordinal,n);
    if(q(s).media){
      assert.equal(s.phase,'MEDIA');
      assert.equal(screen(s).voteCount,0);
      send(s,'OPEN',{currentMediaId:s.currentMediaId});
    }
    assert.equal(s.phase,'CLOSED');
    assert.equal(s.deadline,null);
    assert.equal(screen(s).voteCount,5);
    assert.equal(screen(s).result,undefined);
    assert.equal(screen(s).hostAnswer,undefined);
    assert.equal(mayRead(s,'display','49a.mp4'),false);
    if(n>=41){
      assert.throws(()=>send(s,'REVEAL'),/OUTCOME_REQUIRED/);
      send(s,'OUTCOME');
      assert.throws(()=>send(s,'REVEAL'),/OUTCOME_NOT_PLAYED/);
      send(s,'OUTCOME_PLAYED',{outcomeId:s.outcomeId});
    }
    send(s,'REVEAL');
    const counts=screen(s).result.distribution.map(x=>x.count);
    assert.ok(counts.every(x=>x>0));
    assert.equal(counts.reduce((a,b)=>a+b),5);
    if(n===30){
      send(s,'STANDINGS');
      assert.equal(screen(s).ranking.length,5);
      send(s,'BREAK');
    }
    send(s,'NEXT');
  }
  assert.equal(s.phase,'FINISHED');
  assert.equal(screen(s).ranking.length,5);
  assert.ok(screen(s).ranking.some(p=>p.score>0));
  assert.equal(Object.keys(s.votes).length,25);
});

test('a human in a timed trial can change a choice after all bots have voted',()=>{
  const s=trial();
  join(s,'Phone','phone','private-token');
  send(s,'START');
  const first={...choice(s),optionId:'A'};
  castVote(s,'phone',first,1100);
  assert.equal(s.phase,'OPEN');assert.equal(mobile(s).voteCount,6);
  const change={...choice(s),previousVoteId:mobile(s).ownVoteId};
  castVote(s,'phone',change,15100);
  assert.equal(mobile(s).ownVote,'B');
  assert.equal(mobile(s).voteCount,6);
  assert.equal(s.phase,'OPEN');
  send(s,'CLOSE',{},15101);send(s,'REVEAL',{},15102);
  assert.equal(mobile(s).ownDelta,750);
  send(s,'JUMP',{ordinal:1},15103);
  assert.equal(mobile(s).ownScore,0);
  assert.equal(mobile(s).voteCount,5);
  assert.throws(()=>castVote(s,'phone',change,15104),/STALE_STATE/);
});

test('human votes close an untimed trial, rewind resets later scores and rejects delayed input',()=>{
  const s=trial();
  join(s,'Phone','phone','private-token');join(s,'Other','other','another-token');
  send(s,'START');
  assert.equal(s.phase,'OPEN');
  assert.equal(mobile(s).voteCount,5);
  assert.throws(()=>castVote(s,s.players[0].id,choice(s),100),/NOT_AUTHORIZED/);
  const first=choice(s);
  castVote(s,'phone',first,101);
  assert.equal(s.phase,'OPEN');
  send(s,'JUMP',{ordinal:1,seconds:null});
  assert.equal(mobile(s).ownVote,null);
  assert.ok(!mobile(s).ownVoteId);
  assert.equal(mobile(s).voteCount,5);
  assert.throws(()=>castVote(s,'phone',first,102),/STALE_STATE/);
  assert.throws(()=>castVote(s,'phone',{...choice(s),trialTurn:undefined},102),/STALE_STATE/);
  assert.throws(()=>send(s,'CLOSE',{trialTurn:first.trialTurn}),/STALE_STATE/);
  assert.throws(()=>send(s,'CLOSE',{trialTurn:undefined}),/STALE_STATE/);
  send(s,'PAUSE');
  send(s,'RESUME');
  castVote(s,'phone',choice(s),103);
  castVote(s,'other',choice(s),104);
  assert.equal(s.phase,'CLOSED');
  assert.equal(mobile(s).ownScore,0);
  send(s,'REVEAL');
  assert.equal(mobile(s).ownScore,1000);
  const afterFirst=scores(s);
  send(s,'JUMP',{ordinal:30});
  castVote(s,'phone',choice(s),105);
  send(s,'CLOSE');
  send(s,'REVEAL');
  assert.equal(mobile(s).ownScore,2000);
  send(s,'VOID');
  send(s,'JUMP',{ordinal:6});
  assert.deepEqual(scores(s),afterFirst);
  assert.deepEqual(s.voided,[]);
  assert.deepEqual(s.revealed,['q01']);
  assert.equal(mobile(s).voteCount,0);
  assert.equal(Object.keys(s.votes).length,7);
  send(s,'OPEN',{currentMediaId:s.currentMediaId});
  const restored=JSON.parse(JSON.stringify(s));
  assert.equal(mobile(restored).voteCount,5);
  assert.equal(mobile(restored).ownScore,1000);
  assert.equal(mobile(restored).trialTurn,s.trialTurn);
});
