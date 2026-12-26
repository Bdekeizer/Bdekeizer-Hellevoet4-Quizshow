/** Authoritative, serializable game state. All operations run synchronously inside a room transaction. */
export const ROUNDS = ['Foute humor','Hellevoet 4','Voetbalkennis','VAR-room'];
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
export function createRoom(code,bank,mode,now){
  validateBank(bank);
  if(!['individual','team'].includes(mode)) fail('INVALID_MODE',400);
  return {code,bank,mode,createdAt:now,phase:'LOBBY',index:-1,revision:0,deadline:null,remaining:null,players:[],votes:{},revealed:[],voided:[],commands:{},audit:[]};
}
export function q(s){return s.bank.questions[s.index]??null}
export function tick(s,now){
  if(s.phase==='OPEN'&&s.deadline!==null&&now>=s.deadline){s.phase='CLOSED';s.deadline=null;s.revision++;return true}
  return false
}
export function join(s,name,id,tokenHash){
  if(s.phase!=='LOBBY') fail('ROOM_LOCKED');
  if(s.players.length>=40) fail('ROOM_FULL');
  if(typeof name!=='string'||name.trim().length<2||name.trim().length>24||/[\u0000-\u001f]/.test(name))fail('INVALID_NAME',400);
  name=name.trim().normalize('NFKC');
  if(s.players.some(p=>p.name.toLowerCase()===name.toLowerCase()))fail('NAME_TAKEN');
  s.players.push({id,name,tokenHash});s.revision++;
  return id
}
export function castVote(s,id,{questionId,optionId,commandId},now){
  tick(s,now);
  if(!s.players.some(p=>p.id===id))fail('NOT_AUTHORIZED',403);
  if(!q(s)||questionId!==q(s).id)fail('WRONG_QUESTION');
  const key=questionId+':'+id, old=s.votes[key];
  if(old){if(old.commandId===commandId&&old.optionId===optionId)return old;fail('ALREADY_VOTED')}
  if(s.phase!=='OPEN')fail('WRONG_PHASE');
  if(!q(s).options.some(o=>o.id===optionId))fail('INVALID_OPTION',400);
  if(typeof commandId!=='string'||commandId.length>80||!commandId)fail('INVALID_COMMAND',400);
  const vote={optionId,commandId,receivedAt:now};s.votes[key]=vote;s.revision++;return vote
}
const POINTS_PER_CORRECT=100;

export function scores(s){
  const scoringIds=new Set(s.revealed);
  for(const id of s.voided)scoringIds.delete(id);
  const questions=s.bank.questions.filter(question=>scoringIds.has(question.id));
  const rows=s.players.map(({id,name})=>{
    let score=0;
    for(const question of questions){
      if(s.votes[question.id+':'+id]?.optionId===question.correct)score+=POINTS_PER_CORRECT;
    }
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
  const allowed=(...phases)=>{if(!phases.includes(s.phase))fail('WRONG_PHASE')};
  function openDeadline(){
    const seconds=c.seconds;
    if(seconds!==null&&(!Number.isInteger(seconds)||seconds<5||seconds>180))fail('INVALID_TIMER',400);
    return seconds===null?null:now+seconds*1000;
  }
  // Start text questions immediately when the host opts in. Validate before
  // changing state so an invalid timer never leaves a half-open question.
  function advance(index){
    const immediate=c.autoOpen===true&&!s.bank.questions[index].media?.before;
    const deadline=immediate?openDeadline():null;
    s.index=index;s.phase=immediate?'OPEN':'MEDIA';s.deadline=deadline;s.remaining=null;
  }
  switch(c.type){
    case 'CUE':{
      const actions=s.phase==='LOBBY'?['intro','play','stop','pause']:['play','pause','replay'];
      const available=['LOBBY','BREAK','FINISHED'].includes(s.phase)||(q(s)?.media&&s.phase!=='STANDINGS');
      if(!available||!actions.includes(c.action))fail('INVALID_CUE');
      s.cue={id:key,at:now,phase:s.phase,questionId:c.questionId,action:c.action};break
    }
    case 'START':allowed('LOBBY');advance(0);break;
    case 'OPEN':{
      allowed('MEDIA');s.deadline=openDeadline();s.phase='OPEN';break
    }
    case 'PAUSE':allowed('OPEN');s.remaining=s.deadline===null?null:Math.max(0,s.deadline-now);s.deadline=null;s.phase='PAUSED';break;
    case 'RESUME':allowed('PAUSED');s.deadline=s.remaining===null?null:now+s.remaining;s.remaining=null;s.phase='OPEN';break;
    case 'CLOSE':allowed('OPEN','PAUSED');s.deadline=null;s.remaining=null;s.phase='CLOSED';break;
    case 'OUTCOME':allowed('CLOSED');if(!q(s).media?.after)fail('NO_OUTCOME');s.phase='OUTCOME';break;
    case 'REVEAL':
      allowed('CLOSED','OUTCOME');
      if(s.phase==='CLOSED'&&q(s).media?.after)fail('OUTCOME_REQUIRED');
      s.revealed.push(q(s).id);s.phase='REVEALED';break;
    case 'VOID':allowed('REVEALED');if(!s.voided.includes(q(s).id))s.voided.push(q(s).id);break;
    case 'STANDINGS':allowed('REVEALED','BREAK');s.phase='STANDINGS';break;
    case 'BREAK':allowed('REVEALED','STANDINGS');s.phase='BREAK';break;
    case 'NEXT':allowed('REVEALED','STANDINGS','BREAK');if(s.index===49){s.phase='FINISHED'}else{advance(s.index+1)}break;
    case 'KICK':allowed('LOBBY');s.players=s.players.filter(p=>p.id!==c.playerId);break;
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
  const observing=!host&&phase==='MEDIA'&&question.media?.before&&!question.media.after;
  const media=question.media?{before:question.media.before}:null;
  if(media&&(host||phase==='OUTCOME'||revealed))media.after=question.media.after;
  return {
    id:question.id,ordinal:question.ordinal,round:question.round,fixture:question.fixture,
    prompt:observing?'Let goed op de details.':question.prompt,
    options:observing?[]:question.options.map(({id,label})=>({id,label})),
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
  const ranking=scores(s);
  const publicRanking=standings?ranking.map(({name,score,rank})=>({name,score,rank})):null;
  const profiles=new Map();
  const counts=new Map();
  let voteCount=0;
  for(const row of ranking){
    const vote=question?s.votes[question.id+':'+row.id]?.optionId??null:null;
    profiles.set(row.id,{row,vote});
    if(vote!==null){
      voteCount++;
      counts.set(vote,(counts.get(vote)??0)+1);
    }
  }
  const base={
    code,mode,phase,revision,serverNow:now,deadline,remaining,total:50,
    count:players.length,voteCount,question:projectQuestion(question,phase,revealed,false),
    ownVote:null,ownScore:null
  };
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
    if(role==='host')return {...base,...hostFields};
    const view={...base};
    if(standings)view.ranking=publicRanking;
    if(role==='display'&&cue)view.cue=cue;
    const profile=role==='player'?profiles.get(id):undefined;
    if(profile){
      const {row,vote}=profile;
      view.ownName=row.name;
      view.ownVote=vote;
      view.ownScore=row.score;
      if(phase==='REVEALED'&&revealed){
        view.ownDelta=!base.result.void&&vote===base.result.correct?POINTS_PER_CORRECT:0;
      }
      if(standings){
        view.ownRank=row.rank;
        view.ownCorrect=row.score/POINTS_PER_CORRECT;
      }
    }
    return view;
  };
}

export function snapshot(s,role,id,now){
  return createProjector(s,now)(role,id);
}
