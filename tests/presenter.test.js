import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const context={};
vm.runInNewContext(readFileSync('apps/web/src/program.js','utf8'),context);
const choose=(phase,ordinal,extra={})=>context.primaryStep({phase,question:{ordinal,round:ordinal>=41?4:1,media:ordinal>=41?{before:'sample'}:null},...extra}).action;
test('Studio follows the programme and never advances a live vote on a stray key',()=>{
 assert.equal(choose('LOBBY',0),'intro');
 assert.equal(choose('LOBBY',0,{introDone:true,count:1}),'START');
 assert.equal(choose('LOBBY',0,{introDone:true,count:0}),null);
 assert.equal(choose('OPEN',1),null);
 assert.equal(choose('CLOSED',1),'REVEAL');
 assert.equal(choose('REVEALED',30),'STANDINGS');
 assert.equal(choose('STANDINGS',30),'BREAK');
 assert.equal(choose('BREAK',30),'NEXT');
 assert.equal(choose('CLOSED',41),'OUTCOME');
 assert.equal(choose('OUTCOME',41),null);
 assert.equal(choose('OUTCOME',41,{outcomePlayed:true}),'REVEAL');
 assert.equal(choose('REVEALED',50),'NEXT');
 assert.equal(choose('FINISHED',50),'home');
});
test('Rehearsal and interrupted video wait for explicit action',()=>{
 assert.equal(choose('OPEN',30,{practice:true}),'CLOSE');
 assert.equal(choose('MEDIA',6,{question:{ordinal:6,media:{before:'sample'}}}),null);
 assert.equal(choose('LOBBY',0,{introDone:true,practice:true,count:0}),'START');
});
test('The five-question tour is rehearsal-only and keeps both scheduled stops',()=>{
  const step=(phase,ordinal,practice=true)=>context.primaryStep({practice,phase,question:{ordinal}},true);
  assert.equal(step('REVEALED',1,false).action,'NEXT');
  assert.equal(step('REVEALED',1).ordinal,6);
  assert.equal(step('REVEALED',6).ordinal,30);
  assert.equal(step('REVEALED',30).action,'STANDINGS');
  assert.equal(step('STANDINGS',30).action,'BREAK');
  assert.equal(step('BREAK',30).ordinal,41);
  assert.equal(step('REVEALED',41).ordinal,50);
  assert.equal(step('REVEALED',50).action,'NEXT');
});
