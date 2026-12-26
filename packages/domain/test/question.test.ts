import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuestion, open, close, pause, resume, expire, submitVote, reveal, score, publicView, type PrivateQuestion } from '../src/question.ts';

const question: PrivateQuestion = {
  id: 'demo', prompt: 'Demo question', options: [{ id: 'A', label: 'Alpha' }, { id: 'B', label: 'Beta' }],
  correctOptionId: 'B', explanation: 'PRIVATE EXPLANATION'
};
const ready = () => open(createQuestion(question), 1000, 30000);

test('correct scores 100 after reveal; wrong and absent zero', () => {
  let s = ready();
  const a = submitVote(s, 'one', 'demo', 'B', 1002);
  assert.equal(a.accepted, true); if (!a.accepted) throw Error();
  s = a.state;
  const b = submitVote(s, 'two', 'demo', 'A', 1003);
  assert.equal(b.accepted, true); if (!b.accepted) throw Error();
  assert.equal(score(b.state, 'one'), 0);
  s = reveal(close(b.state));
  assert.deepEqual(['one', 'two', 'absent'].map(id => score(s, id)), [100, 0, 0]);
});
test('second vote does not overwrite the first', () => {
  const s = submitVote(ready(), 'one', 'demo', 'B', 1002);
  if (!s.accepted) throw Error();
  assert.deepEqual(submitVote(s.state, 'one', 'demo', 'A', 1003), { accepted: false, code: 'ALREADY_VOTED' });
  assert.equal(s.state.votes.size, 1);
  assert.equal(score(reveal(close(s.state)), 'one'), 100);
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
  const p = pause(ready(), 11000);
  assert.equal(p.remainingMs, 20000);
  assert.deepEqual(submitVote(p, 'one', 'demo', 'B', 15000), { accepted: false, code: 'WRONG_PHASE' });
  assert.equal(resume(p, 50000).deadlineMs, 70000);
});
test('optional timer stays disabled on pause/resume', () => {
  const s = open(createQuestion(question), 0, null);
  const resumed = resume(pause(s, 123), 500);
  assert.equal(resumed.deadlineMs, null);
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
    assert.doesNotMatch(json, /correctOptionId|PRIVATE EXPLANATION|secret-player/);
  }
  assert.equal(publicView(reveal(close(a.state))).result?.correctOptionId, 'B');
});
test('invalid authoring input rejected', () => {
  assert.throws(() => createQuestion({ ...question, correctOptionId: 'D' }), /INVALID_QUESTION/);
  assert.throws(() => open(createQuestion(question), 1, 0), /INVALID_DURATION/);
});
