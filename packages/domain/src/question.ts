// Pure, single-question domain foundation. Persistence/auth/room orchestration are separate.
export type OptionId = 'A' | 'B' | 'C' | 'D';
export type PrivateQuestion = Readonly<{
  id: string;
  prompt: string;
  options: readonly Readonly<{ id: OptionId; label: string }>[];
  correctOptionId: OptionId;
  explanation?: string;
}>;
export type Phase = 'MEDIA' | 'OPEN' | 'PAUSED' | 'CLOSED' | 'REVEALED';
export type QuestionState = Readonly<{
  question: PrivateQuestion;
  phase: Phase;
  durationMs: number | null;
  scoringDurationMs: number | null;
  deadlineMs: number | null;
  remainingMs: number | null;
  votes: ReadonlyMap<string, OptionId>;
  pointsIfCorrect: ReadonlyMap<string, number>;
}>;
export type VoteResult =
  | { accepted: true; state: QuestionState }
  | { accepted: false; code: 'WRONG_PHASE' | 'WRONG_QUESTION' | 'LATE' | 'INVALID_OPTION' };

export function createQuestion(question: PrivateQuestion): QuestionState {
  const ids = question.options.map(o => o.id);
  if (ids.length < 2 || ids.length > 4 || new Set(ids).size !== ids.length ||
      !ids.includes(question.correctOptionId) ||
      ids.some(id => !['A', 'B', 'C', 'D'].includes(id))) {
    throw new Error('INVALID_QUESTION');
  }
  return {
    question, phase: 'MEDIA', durationMs: null, scoringDurationMs: null, deadlineMs: null, remainingMs: null,
    votes: new Map(), pointsIfCorrect: new Map()
  };
}
function requirePhase(state: QuestionState, ...allowed: Phase[]) {
  if (!allowed.includes(state.phase)) throw new Error('WRONG_PHASE');
}
export function open(state: QuestionState, nowMs: number, durationMs: number | null = 15000): QuestionState {
  requirePhase(state, 'MEDIA');
  if (durationMs !== null && (!Number.isSafeInteger(durationMs) || durationMs <= 0))
    throw new Error('INVALID_DURATION');
  return { ...state, phase: 'OPEN', durationMs, scoringDurationMs: durationMs,
    deadlineMs: durationMs === null ? null : nowMs + durationMs };
}
export function close(state: QuestionState): QuestionState {
  requirePhase(state, 'OPEN', 'PAUSED');
  return { ...state, phase: 'CLOSED', deadlineMs: null, remainingMs: null };
}
export function expire(state: QuestionState, nowMs: number): QuestionState {
  if (state.phase === 'OPEN' && state.deadlineMs !== null && nowMs >= state.deadlineMs) return close(state);
  return state;
}
export function extend(state: QuestionState, nowMs: number): QuestionState {
  requirePhase(state, 'OPEN', 'PAUSED');
  const current = expire(state, nowMs);
  if (current.phase === 'CLOSED') return current;
  const durationMs = 30000;
  const remaining = state.deadlineMs === null ? state.remainingMs : state.deadlineMs - nowMs;
  if (state.durationMs === null || state.durationMs >= durationMs || remaining === null || remaining <= 0)
    throw new Error('CANNOT_EXTEND');
  const extended = remaining + (durationMs - state.durationMs);
  // Keep the remaining bonus fraction unchanged at the instant of extension.
  const scoringDurationMs = state.durationMs * extended / remaining;
  return { ...state, durationMs, scoringDurationMs,
    deadlineMs: state.phase === 'OPEN' ? nowMs + extended : null,
    remainingMs: state.phase === 'PAUSED' ? extended : null };
}
export function pause(state: QuestionState, nowMs: number): QuestionState {
  requirePhase(state, 'OPEN');
  const current = expire(state, nowMs);
  if (current.phase === 'CLOSED') return current;
  return { ...state, phase: 'PAUSED', remainingMs: state.deadlineMs === null ? null : state.deadlineMs - nowMs, deadlineMs: null };
}
export function resume(state: QuestionState, nowMs: number): QuestionState {
  requirePhase(state, 'PAUSED');
  return { ...state, phase: 'OPEN', deadlineMs: state.remainingMs === null ? null : nowMs + state.remainingMs, remainingMs: null };
}
export function submitVote(
  state: QuestionState, participantId: string, questionId: string, optionId: OptionId, receivedAtMs: number
): VoteResult {
  // participantId is authenticated by server adapter; receivedAtMs is server time.
  if (questionId !== state.question.id) return { accepted: false, code: 'WRONG_QUESTION' };
  if (state.phase !== 'OPEN') return { accepted: false, code: 'WRONG_PHASE' };
  if (state.deadlineMs !== null && receivedAtMs >= state.deadlineMs) return { accepted: false, code: 'LATE' };
  if (!state.question.options.some(o => o.id === optionId)) return { accepted: false, code: 'INVALID_OPTION' };
  if (state.votes.get(participantId) === optionId) return { accepted: true, state };
  const points = state.scoringDurationMs === null || state.deadlineMs === null
    ? 1000 : Math.min(1000, Math.round(500 + 500 * (state.deadlineMs - receivedAtMs) / state.scoringDurationMs));
  const votes = new Map(state.votes);
  const pointsIfCorrect = new Map(state.pointsIfCorrect);
  votes.set(participantId, optionId);
  pointsIfCorrect.set(participantId, points);
  return { accepted: true, state: { ...state, votes, pointsIfCorrect } };
}
export function reveal(state: QuestionState): QuestionState {
  requirePhase(state, 'CLOSED');
  return { ...state, phase: 'REVEALED' };
}
export function score(state: QuestionState, participantId: string): number {
  if (state.phase !== 'REVEALED' || state.votes.get(participantId) !== state.question.correctOptionId) return 0;
  return state.pointsIfCorrect.get(participantId) ?? 0;
}
export function publicView(state: QuestionState) {
  // Explicit allowlist; never spread private question fields.
  const publicQuestion = {
    id: state.question.id, prompt: state.question.prompt,
    options: state.question.options.map(o => ({ id: o.id, label: o.label }))
  };
  return {
    phase: state.phase, deadlineMs: state.deadlineMs, remainingMs: state.remainingMs,
    durationMs: state.phase === 'OPEN' || state.phase === 'PAUSED' ? state.durationMs : null,
    voteCount: state.votes.size, question: publicQuestion,
    ...(state.phase === 'REVEALED' ? { result: {
      correctOptionId: state.question.correctOptionId, explanation: state.question.explanation
    } } : {})
  };
}
