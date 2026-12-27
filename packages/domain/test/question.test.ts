import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuestion, open, close, pause, resume, expire, extend, submitVote, reveal, score, publicView, type PrivateQuestion } from '../src/question.ts';

const question: PrivateQuestion = {
  id: 'demo', prompt: 'Demo question', options: [{ id: 'A', label: 'Alpha' }, { id: 'B', label: 'Beta' }],
  correctOptionId: 'B', explanation: 'PRIVATE EXPLANATION'
};
const ready = () => open(createQuestion(question), 1000, 30000);

test('default 15s extends to 30s total with no jump in the remaining bonus', () => {
  const s = open(createQuestion(question), 1000);
  assert.equal(s.deadlineMs, 16000);
  const early = submitVote(s, 'early', 'demo', 'B', 4000);
  if (!early.accepted) assert.fail(early.code);
  const extended = extend(early.state, 7000);
  assert.equal(publicView(extended).durationMs, 30000);
  assert.equal(extended.deadlineMs, 31000);
  assert.throws(() => extend(extended, 8000), /CANNOT_EXTEND/);
  const atExtension = submitVote(extended, 'now', 'demo', 'B', 7000);
  if (!atExtension.accepted) assert.fail(atExtension.code);
  const halfway = submitVote(atExtension.state, 'later', 'demo', 'B', 19000);
  if (!halfway.accepted) assert.fail(halfway.code);
  const result = reveal(expire(halfway.state, 31000));
  assert.deepEqual(['early', 'now', 'later'].map(id => score(result, id)), [900, 800, 650]);
});
test('extending a paused timer adds only the missing time without resuming it', () => {
  const paused = pause(open(createQuestion(question), 0, 20000), 10000);
  const extended = extend(paused, 60000);
  assert.equal(extended.phase, 'PAUSED');
  assert.equal(extended.deadlineMs, null);
  assert.equal(extended.remainingMs, 20000);
  const resumed = resume(extended, 90000);
  assert.equal(resumed.deadlineMs, 110000);
  const vote = submitVote(resumed, 'one', 'demo', 'B', 100000);
  if (!vote.accepted) assert.fail(vote.code);
  assert.equal(score(reveal(close(vote.state)), 'one'), 625);
});
test('extension never reopens an expired timer or changes untimed or long questions', () => {
  const s = open(createQuestion(question), 0);
  assert.equal(extend(s, 15000).phase, 'CLOSED');
  assert.throws(() => extend(close(s), 1000), /WRONG_PHASE/);
  for (const duration of [null, 30000, 45000]) {
    assert.throws(() => extend(open(createQuestion(question), 0, duration), 1000), /CANNOT_EXTEND/);
  }
});
test('only correct answers earn points after reveal, scaled by the remaining time', () => {
  let s = ready();
  for (const [id, option, time] of [
    ['first', 'B', 1000], ['wrong', 'A', 1003], ['middle', 'B', 16000], ['last', 'B', 30999]
  ] as const) {
    const vote = submitVote(s, id, 'demo', option, time);
    if (!vote.accepted) assert.fail(vote.code);
    s = vote.state;
    assert.equal(score(s, id), 0);
  }
  s = reveal(close(s));
  assert.deepEqual(['first', 'middle', 'last', 'wrong', 'absent'].map(id => score(s, id)), [1000, 750, 500, 0, 0]);
});
test('only the final change counts, and repeating a choice keeps its value', () => {
  const first = submitVote(ready(), 'one', 'demo', 'B', 1002);
  if (!first.accepted) assert.fail(first.code);
  const wrong = submitVote(first.state, 'one', 'demo', 'A', 9000);
  if (!wrong.accepted) assert.fail(wrong.code);
  assert.equal(first.state.votes.get('one'), 'B');
  assert.equal(score(reveal(close(wrong.state)), 'one'), 0);
  const right = submitVote(wrong.state, 'one', 'demo', 'B', 16000);
  if (!right.accepted) assert.fail(right.code);
  const same = submitVote(right.state, 'one', 'demo', 'B', 29999);
  if (!same.accepted) assert.fail(same.code);
  assert.equal(same.state, right.state);
  assert.equal(publicView(same.state).voteCount, 1);
  assert.deepEqual(submitVote(same.state, 'one', 'demo', 'A', 31000), { accepted: false, code: 'LATE' });
  const closed = close(same.state);
  assert.deepEqual(submitVote(closed, 'one', 'demo', 'A', 30000), { accepted: false, code: 'WRONG_PHASE' });
  assert.equal(score(reveal(closed), 'one'), 750);
});
test('deadline is exclusive; expire closes exactly once', () => {
  const s = ready();
  assert.equal(submitVote(s, 'one', 'demo', 'B', 30999).accepted, true);
  assert.deepEqual(submitVote(s, 'one', 'demo', 'B', 31000), { accepted: false, code: 'LATE' });
  const closed = expire(s, 31000);
  assert.equal(closed.phase, 'CLOSED');
  assert.equal(expire(closed, 32000), closed);
});
test('pause blocks voting and keeps remaining time', () => {
  const initial = submitVote(ready(), 'one', 'demo', 'A', 2000);
  if (!initial.accepted) assert.fail(initial.code);
  const p = pause(initial.state, 11000);
  assert.equal(p.remainingMs, 20000);
  assert.deepEqual(submitVote(p, 'one', 'demo', 'B', 15000), { accepted: false, code: 'WRONG_PHASE' });
  const resumed = resume(p, 50000);
  assert.equal(resumed.deadlineMs, 70000);
  const changed = submitVote(resumed, 'one', 'demo', 'B', 55000);
  if (!changed.accepted) assert.fail(changed.code);
  assert.equal(score(reveal(close(changed.state)), 'one'), 750);
});
test('optional timer stays disabled on pause/resume', () => {
  const s = open(createQuestion(question), 0, null);
  const resumed = resume(pause(s, 123), 500);
  assert.equal(resumed.deadlineMs, null);
  const late = submitVote(resumed, 'one', 'demo', 'B', 200000);
  if (!late.accepted) assert.fail(late.code);
  assert.equal(score(reveal(close(late.state)), 'one'), 1000);
});
test('cannot reveal until closed, nor reopen after reveal', () => {
  assert.throws(() => reveal(ready()), /WRONG_PHASE/);
  const s = reveal(close(ready()));
  assert.throws(() => open(s, 0, 1000), /WRONG_PHASE/);
});
test('wrong question and invalid option rejected', () => {
  assert.deepEqual(submitVote(ready(), 'one', 'other', 'B', 1002), { accepted: false, code: 'WRONG_QUESTION' });
  assert.deepEqual(submitVote(ready(), 'one', 'demo', 'D', 1002), { accepted: false, code: 'INVALID_OPTION' });
});
test('public projection hides answer and explanation until reveal', () => {
  const initial = ready();
  const a = submitVote(initial, 'secret-player', 'demo', 'B', 1002);
  if (!a.accepted) throw Error();
  for (const phase of [createQuestion(question), a.state, pause(a.state, 2000), close(a.state)]) {
    const json = JSON.stringify(publicView(phase));
    assert.doesNotMatch(json, /correctOptionId|PRIVATE EXPLANATION|secret-player|pointsIfCorrect/);
  }
  assert.equal(publicView(reveal(close(a.state))).result?.correctOptionId, 'B');
});
test('invalid authoring input rejected', () => {
  assert.throws(() => createQuestion({ ...question, correctOptionId: 'D' }), /INVALID_QUESTION/);
  assert.throws(() => open(createQuestion(question), 1, 0), /INVALID_DURATION/);
});
