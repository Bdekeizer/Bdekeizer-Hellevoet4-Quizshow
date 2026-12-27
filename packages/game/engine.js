/** Authoritative, serializable game state. All operations run synchronously inside a room transaction. */
export const ROUNDS = ['Foute humor','Hellevoet 4','Voetbalkennis','VAR-room'];
const TRIAL_QUESTIONS = [1,6,30,41,50];
const EXTENDED_DURATION_MS=30000;
const TRIAL_BOTS = ['Bot · De Spits','Bot · De Keeper','Bot · De Linksback','Bot · De Nummer 10','Bot · De Grensrechter'];
export class GameError extends Error {
  constructor(code, status=409){super(code);this.code=code;this.status=status}
}
const fail=(code,status)=>{throw new GameError(code,status)};
export function validateBank(bank){
  if(!Array.isArray(bank.questions)||bank.questions.length!==50) fail('INVALID_BANK',500);
  const counts=[0,0,0,0];
  bank.questions.forEach((q,i)=>{
    const round=i<10?1:i<30?2:i<40?3:4;
    if(q.ordinal!==i+1||q.round!==round||q.id!=='q'+String(i+1).padStart(2,'0')||typeof q.prompt!=='string'||!q.prompt.trim()||
      !Array.isArray(q.options)||q.options.length<2||q.options.length>4||
      new Set(q.options.map(o=>o.id)).size!==q.options.length||!q.options.every(o=>/^[A-D]$/.test(o.id)&&typeof o.label==='string'&&o.label.trim())||
      !q.options.some(o=>o.id===q.correct)) fail('INVALID_BANK',500);
    counts[round-1]++;
  });
  return counts;
}
export function createRoom(code,bank,mode,now,{studio=false,practice=false,trial=false}={}){
  validateBank(bank);
  if(!['individual','team'].includes(mode)) fail('INVALID_MODE',400);
  if(typeof studio!=='boolean'||typeof practice!=='boolean'||(practice&&!studio)||(studio&&mode!=='individual'))fail('INVALID_MODE',400);
  if(typeof trial!=='boolean'||(trial&&(!studio||practice)))fail('INVALID_MODE',400);
  const s={code,bank,mode,createdAt:now,phase:'LOBBY',index:-1,revision:0,deadline:null,remaining:null,players:[],votes:{},revealed:[],voided:[],commands:{},audit:[]};
  if(studio)Object.assign(s,{studio,practice,answerPad:true,introDone:false,breakStartedAt:null,currentMediaId:null,outcomeId:null,outcomePlayed:false});
  if(trial){
    // Keep only the five authorised questions, in order, even in persisted state.
    s.bank={version:bank.version,questions:TRIAL_QUESTIONS.map(n=>bank.questions[n-1])};
    s.trial=true;s.trialTurn=0;
    s.players=TRIAL_BOTS.map((name,i)=>({id:'bot-'+(i+1),name,bot:true}));
  }
  return s;
}
export function q(s){return s.bank.questions[s.index]??null}
export function tick(s,now){
  if(s.phase==='OPEN'&&s.deadline!==null&&now>=s.deadline){s.phase='CLOSED';s.deadline=null;s.revision++;return true}
  return false
}
export function join(s,name,id,tokenHash){
  if(s.phase!=='LOBBY'||s.practice) fail('ROOM_LOCKED');
  if(s.players.length>=40) fail('ROOM_FULL');
  if(typeof name!=='string'||name.trim().length<2||name.trim().length>24||/[\u0000-\u001f]/.test(name))fail('INVALID_NAME',400);
  name=name.trim().normalize('NFKC');
  if(s.players.some(p=>p.name.toLowerCase()===name.toLowerCase()))fail('NAME_TAKEN');
  s.players.push({id,name,tokenHash});s.revision++;
  return id
}
// The server clock stops during a pause. A saved vote keeps its value.
function pointsIfCorrect(s,now){
  if(s.deadline===null)return 1000;
  if(!s.durationMs)return 100; // an older question already open during deployment
  const scale=s.scoringDurationMs??s.durationMs;
  return Math.min(1000,Math.round(500+500*Math.max(0,s.deadline-now)/scale));
}
function setTimer(s,deadline,now){
  s.deadline=deadline;
  s.remaining=null;
  s.durationMs=deadline===null?null:deadline-now;
  s.scoringDurationMs=s.durationMs;
}
function extendTimer(s,now){
  const extra=EXTENDED_DURATION_MS-s.durationMs;
  if(!s.durationMs||extra<=0)fail('CANNOT_EXTEND');
  const left=s.phase==='PAUSED'?s.remaining:s.deadline-now;
  if(!(left>0))fail('CANNOT_EXTEND');
  // Stretch only the bonus still available. A later vote can never earn
  // more than one cast just before the extension.
  s.scoringDurationMs=s.durationMs*(left+extra)/left;
  s.durationMs=EXTENDED_DURATION_MS;
  if(s.phase==='PAUSED')s.remaining+=extra;
  else s.deadline+=extra;
}
export function castVote(s,id,{questionId,optionId,commandId,previousVoteId,trialTurn},now){
  tick(s,now);
  if(!s.players.some(p=>p.id===id&&!p.bot))fail('NOT_AUTHORIZED',403);
  if(s.trial&&trialTurn!==s.trialTurn)fail('STALE_STATE');
  if(!q(s)||questionId!==q(s).id)fail('WRONG_QUESTION');
  if(typeof commandId!=='string'||commandId.length>80||!commandId)fail('INVALID_COMMAND',400);
  const key=questionId+':'+id, old=s.votes[key];
  if(old?.commandId===commandId){
    if(old.optionId!==optionId)fail('COMMAND_CONFLICT');
    return old;
  }
  if(s.phase!=='OPEN')fail('WRONG_PHASE');
  if(!q(s).options.some(o=>o.id===optionId))fail('INVALID_OPTION',400);
  if(old?.optionId===optionId)return old;
  // A delayed request from another tab must never overwrite a newer choice.
  if((previousVoteId??null)!==(old?.commandId??null))fail('STALE_VOTE');
  const vote={optionId,commandId,receivedAt:now,pointsIfCorrect:pointsIfCorrect(s,now)};
  s.votes[key]=vote;
  closeIfComplete(s,questionId);
  s.revision++;return vote
}
function closeIfComplete(s,questionId){
  // A timed question stays editable even after every human has voted.
  if(!s.studio||!s.players.length)return;
  if(s.deadline!==null&&s.players.some(p=>!p.bot))return;
  if(s.players.every(p=>s.votes[questionId+':'+p.id])){
    s.phase='CLOSED';s.deadline=null;
  }
}
function voteForBots(s,now){
  const {id,options}=q(s);
  // Rotate through the available options without consulting the answer key.
  s.players.forEach((player,i)=>{
    if(!player.bot)return;
    const optionId=options[(i+s.index)%options.length].id;
    s.votes[id+':'+player.id]={optionId,commandId:'bot-'+s.trialTurn+'-'+i,receivedAt:now,pointsIfCorrect:pointsIfCorrect(s,now)};
  });
  closeIfComplete(s,id);
}
function resetTrialFrom(s,index){
  const reset=new Set(s.bank.questions.slice(index).map(question=>question.id));
  for(const id of reset){
    for(const player of s.players)delete s.votes[id+':'+player.id];
  }
  s.revealed=s.revealed.filter(id=>!reset.has(id));
  s.voided=s.voided.filter(id=>!reset.has(id));
}
function earned(question,vote){
  // Votes saved before the introduction of the speed bonus keep their value.
  return vote?.optionId===question.correct?(vote.pointsIfCorrect??100):0;
}
export function scores(s,correctCounts){
  const scoringIds=new Set(s.revealed);
  for(const id of s.voided)scoringIds.delete(id);
  const questions=s.bank.questions.filter(question=>scoringIds.has(question.id));
  const rows=s.players.map(({id,name})=>{
    let score=0,correct=0;
    for(const question of questions){
      const points=earned(question,s.votes[question.id+':'+id]);
      score+=points;
      if(points)correct++;
    }
    correctCounts?.set(id,correct);
    return {id,name,score};
  }).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
  let rank=0;
  for(let i=0;i<rows.length;i++){
    if(i===0||rows[i-1].score!==rows[i].score)rank=i+1;
    rows[i].rank=rank;
  }
  return rows;
}
export function command(s,c,now){
  if(typeof c.commandId!=='string'||!c.commandId||c.commandId.length>80)fail('INVALID_COMMAND',400);
  const key=c.commandId;
  if(Object.hasOwn(s.commands,key)){
    const old=s.commands[key];if(old.payload!==JSON.stringify(c))fail('COMMAND_CONFLICT');return old.revision
  }
  tick(s,now);
  // A concurrent vote changes revision, but should not reject a safe host command. Guard using expected phase and question.
  if(c.expectedPhase!==s.phase||c.questionId!==(q(s)?.id??null))fail('STALE_STATE');
  if(s.trial&&s.trialTurn>0&&c.trialTurn!==s.trialTurn)fail('STALE_STATE');
  const allowed=(...phases)=>{if(!phases.includes(s.phase))fail('WRONG_PHASE')};
  function openDeadline(){
    const seconds=c.seconds===undefined?15:c.seconds;
    if(seconds!==null&&(!Number.isInteger(seconds)||seconds<5||seconds>180))fail('INVALID_TIMER',400);
    return seconds===null?null:now+seconds*1000;
  }
  // Start text questions immediately when the host opts in. Validate before
  // changing state so an invalid timer never leaves a half-open question.
  function advance(index){
    const immediate=c.autoOpen===true&&!s.bank.questions[index].media?.before;
    const deadline=immediate?openDeadline():null;
    if(s.trial){
      s.trialTurn++;
      if(c.type==='JUMP')resetTrialFrom(s,index);
    }
    s.index=index;s.phase=immediate?'OPEN':'MEDIA';
    setTimer(s,deadline,now);
    if(immediate&&s.trial)voteForBots(s,now);
    if(s.studio){
      s.breakStartedAt=null;
      s.currentMediaId=q(s).media?.before?key:null;
      s.outcomePlayed=false;s.outcomeId=null;
    }
  }
  // A replay invalidates a delayed completion from the previous playback.
  function beginOutcome(){
    s.phase='OUTCOME';
    if(s.studio){s.currentMediaId=key;s.outcomeId=key;s.outcomePlayed=false}
  }
  switch(c.type){
    case 'CUE':{
      const actions=s.phase==='LOBBY'?['intro','play','stop','pause']:['play','pause','replay'];
      const available=['LOBBY','BREAK','FINISHED'].includes(s.phase)||(q(s)?.media&&s.phase!=='STANDINGS');
      if(!available||!actions.includes(c.action))fail('INVALID_CUE');
      if(s.studio&&c.action==='intro'){s.introDone=false;s.currentMediaId=key}
      if(s.studio&&c.action==='replay'){
        if(s.phase==='OUTCOME')beginOutcome();
        if(s.phase==='MEDIA')s.currentMediaId=key;
      }
      s.cue={id:key,at:now,phase:s.phase,questionId:c.questionId,action:c.action};break
    }
    case 'INTRO_DONE':
      allowed('LOBBY');
      if(!s.studio)fail('INVALID_COMMAND',400);
      if(c.currentMediaId!==s.currentMediaId)fail('STALE_MEDIA');
      s.currentMediaId=null;s.introDone=true;break;
    case 'START':
      allowed('LOBBY');
      if(s.studio&&!s.practice&&!s.players.length)fail('NO_PLAYERS');
      advance(0);break;
    case 'JUMP':{
      if(!s.studio||(!s.practice&&!s.trial))fail('PRACTICE_ONLY');
      const index=s.bank.questions.findIndex(question=>question.ordinal===c.ordinal);
      if(index<0)fail('INVALID_QUESTION',400);
      advance(index);
      // Rehearsing a previously revealed question must hide its solution again.
      if(s.practice){s.votes={};s.revealed=[];s.voided=[]}
      break
    }
    case 'OPEN':{
      allowed('MEDIA');
      if(s.studio&&q(s).media?.before&&(!s.currentMediaId||c.currentMediaId!==s.currentMediaId))fail('STALE_MEDIA');
      setTimer(s,openDeadline(),now);s.phase='OPEN';
      if(s.studio)s.currentMediaId=null;
      if(s.trial)voteForBots(s,now);
      break
    }
    case 'EXTEND':allowed('OPEN','PAUSED');extendTimer(s,now);break;
    case 'PAUSE':allowed('OPEN');s.remaining=s.deadline===null?null:Math.max(0,s.deadline-now);s.deadline=null;s.phase='PAUSED';break;
    case 'RESUME':allowed('PAUSED');s.deadline=s.remaining===null?null:now+s.remaining;s.remaining=null;s.phase='OPEN';break;
    case 'CLOSE':allowed('OPEN','PAUSED');s.deadline=null;s.remaining=null;s.phase='CLOSED';break;
    case 'OUTCOME':allowed('CLOSED');if(!q(s).media?.after)fail('NO_OUTCOME');beginOutcome();break;
    case 'OUTCOME_PLAYED':
      allowed('OUTCOME');
      if(!s.studio||!s.outcomeId||c.outcomeId!==s.outcomeId)fail('STALE_MEDIA');
      s.outcomePlayed=true;break;
    case 'REVEAL':
      allowed('CLOSED','OUTCOME');
      if(s.phase==='CLOSED'&&q(s).media?.after)fail('OUTCOME_REQUIRED');
      if(s.studio&&s.phase==='OUTCOME'&&!s.outcomePlayed)fail('OUTCOME_NOT_PLAYED');
      if(s.studio){s.currentMediaId=null;s.outcomeId=null}
      s.revealed.push(q(s).id);s.phase='REVEALED';break;
    case 'VOID':allowed('REVEALED');if(!s.voided.includes(q(s).id))s.voided.push(q(s).id);break;
    case 'STANDINGS':allowed('REVEALED','BREAK');s.phase='STANDINGS';break;
    case 'BREAK':allowed('REVEALED','STANDINGS');s.phase='BREAK';if(s.studio)s.breakStartedAt=now;break;
    case 'NEXT':allowed('REVEALED','STANDINGS','BREAK');if(s.index===s.bank.questions.length-1){s.phase='FINISHED'}else{advance(s.index+1)}break;
    case 'KICK':
      allowed('LOBBY');
      if(s.trial&&s.players.some(p=>p.id===c.playerId&&p.bot))fail('NOT_AUTHORIZED',403);
      s.players=s.players.filter(p=>p.id!==c.playerId);break;
    default:fail('INVALID_COMMAND',400);
  }
  if(c.type!=='CUE'&&c.type!=='KICK')delete s.cue;
  s.revision++;s.commands[key]={payload:JSON.stringify(c),revision:s.revision};
  s.audit.push({type:c.type,index:s.index,at:now,revision:s.revision});
  return s.revision
}
/** Build an allowlisted question for this phase, excluding private answer data. */
function projectQuestion(question,phase,revealed,host){
  if(!question)return null;
  const {id,ordinal,round}=question;
  const media=question.media?{before:question.media.before}:null;
  // A VAR run-up is a viewing phase too. Send no clues until voting opens.
  if(!host&&phase==='MEDIA'&&media?.before)return {id,ordinal,round,media,options:[]};
  if(media&&(host||phase==='OUTCOME'||revealed))media.after=question.media.after;
  return {
    id,ordinal,round,fixture:question.fixture,prompt:question.prompt,
    options:question.options.map(({id,label})=>({id,label})),
    media
  };
}

/**
 * Capture one revision for synchronous broadcast. Calculate ranking, vote totals
 * and option counts once, then add only the recipient's personal fields.
 * Never persist this projector or use it for the next revision.
 */
export function createProjector(s,now){
  const {code,mode,phase,revision,deadline,remaining,players,cue}=s;
  const question=q(s);
  const revealed=!!question&&s.revealed.includes(question.id);
  const standings=phase==='STANDINGS'||phase==='FINISHED';
  const correctCounts=new Map();
  const ranking=scores(s,correctCounts);
  const publicRanking=standings?ranking.map(({name,score,rank})=>({name,score,rank})):null;
  const profiles=new Map();
  const counts=new Map();
  let voteCount=0;
  for(const row of ranking){
    const ballot=question?s.votes[question.id+':'+row.id]:null;
    const vote=ballot?.optionId??null;
    profiles.set(row.id,{row,vote,ballot});
    if(vote!==null){
      voteCount++;
      counts.set(vote,(counts.get(vote)??0)+1);
    }
  }
  const base={
    code,mode,phase,revision,serverNow:now,deadline,remaining,total:50,
    durationMs:phase==='OPEN'||phase==='PAUSED'?s.durationMs??null:null,
    count:players.length,voteCount,question:projectQuestion(question,phase,revealed,false),
    ownVote:null,ownScore:null
  };
  // Keep the full prompt and media on the shared display. Existing rooms
  // without this flag keep their original protocol until they expire.
  const padQuestion=s.answerPad&&question?{
    id:question.id,ordinal:question.ordinal,round:question.round,
    options:['OPEN','PAUSED','CLOSED','REVEALED'].includes(phase)?base.question.options:[]
  }:null;
  if(s.trial)Object.assign(base,{trial:true,trialTurn:s.trialTurn,botCount:TRIAL_BOTS.length});
  const controls=s.studio?{
    studio:true,practice:s.practice,introDone:s.introDone,
    currentMediaId:s.currentMediaId,outcomeId:s.outcomeId,outcomePlayed:s.outcomePlayed,
    breakStartedAt:phase==='BREAK'?s.breakStartedAt:null
  }:{};
  if(revealed){
    base.result={
      correct:question.correct,explanation:question.explanation,void:s.voided.includes(question.id),
      distribution:question.options.map(({id})=>({id,count:counts.get(id)??0}))
    };
  }
  const hostFields={
    players:players.map(({id,name})=>({id,name})),
    hostAnswer:question?{id:question.correct,explanation:question.explanation}:null,
    question:projectQuestion(question,phase,revealed,true),
    ranking
  };
  if(question&&!revealed)hostFields.result=null;
  return (role,id)=>{
    if(role==='host')return {...base,...controls,...hostFields};
    const view={...base};
    if(standings)view.ranking=publicRanking;
    if(role==='display'){
      Object.assign(view,controls);
      if(cue)view.cue=cue;
    }
    const profile=role==='player'?profiles.get(id):undefined;
    if(profile){
      const {row,vote,ballot}=profile;
      if(s.answerPad){
        view.answerPad=true;
        view.question=padQuestion;
      }
      view.ownName=row.name;
      view.ownVote=vote;
      view.ownVoteId=ballot?.commandId??null;
      view.ownScore=row.score;
      if(phase==='REVEALED'&&revealed){
        view.ownDelta=base.result.void?0:earned(question,ballot);
      }
      if(standings){
        view.ownRank=row.rank;
        view.ownCorrect=correctCounts.get(row.id);
      }
    }
    return view;
  };
}

export function snapshot(s,role,id,now){
  return createProjector(s,now)(role,id);
}
