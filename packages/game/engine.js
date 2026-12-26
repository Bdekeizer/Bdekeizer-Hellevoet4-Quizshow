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
export function scores(s){
  const res=s.players.map(p=>{
    const total=s.revealed.reduce((sum,id)=>{
      if(s.voided.includes(id))return sum;
      const question=s.bank.questions.find(x=>x.id===id);
      return sum+(s.votes[id+':'+p.id]?.optionId===question.correct?100:0)
    },0);
    return {id:p.id,name:p.name,score:total}
  }).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
  return res.map((p,i)=>({...p,rank:i&&res[i-1].score===p.score?res.findIndex(x=>x.score===p.score)+1:i+1}))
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
  switch(c.type){
    case 'CUE':{
      const actions=s.phase==='LOBBY'?['intro','play','stop','pause']:['play','pause','replay'];
      const available=['LOBBY','BREAK','FINISHED'].includes(s.phase)||(q(s)?.media&&s.phase!=='STANDINGS');
      if(!available||!actions.includes(c.action))fail('INVALID_CUE');
      s.cue={id:key,at:now,phase:s.phase,questionId:c.questionId,action:c.action};break
    }
    case 'START':allowed('LOBBY');s.index=0;s.phase='MEDIA';break;
    case 'OPEN':{
      allowed('MEDIA');const seconds=c.seconds;
      if(seconds!==null&&(!Number.isInteger(seconds)||seconds<5||seconds>180))fail('INVALID_TIMER',400);
      s.phase='OPEN';s.deadline=seconds===null?null:now+seconds*1000;break
    }
    case 'PAUSE':allowed('OPEN');s.remaining=s.deadline===null?null:Math.max(0,s.deadline-now);s.deadline=null;s.phase='PAUSED';break;
    case 'RESUME':allowed('PAUSED');s.deadline=s.remaining===null?null:now+s.remaining;s.remaining=null;s.phase='OPEN';break;
    case 'CLOSE':allowed('OPEN','PAUSED');s.deadline=null;s.remaining=null;s.phase='CLOSED';break;
    case 'OUTCOME':allowed('CLOSED');if(!q(s).media?.after)fail('NO_OUTCOME');s.phase='OUTCOME';break;
    case 'REVEAL':allowed('CLOSED','OUTCOME');s.revealed.push(q(s).id);s.phase='REVEALED';break;
    case 'VOID':allowed('REVEALED');if(!s.voided.includes(q(s).id))s.voided.push(q(s).id);break;
    case 'STANDINGS':allowed('REVEALED','BREAK');s.phase='STANDINGS';break;
    case 'BREAK':allowed('REVEALED','STANDINGS');s.phase='BREAK';break;
    case 'NEXT':allowed('REVEALED','STANDINGS','BREAK');if(s.index===49){s.phase='FINISHED'}else{s.index++;s.phase='MEDIA'}break;
    case 'KICK':allowed('LOBBY');s.players=s.players.filter(p=>p.id!==c.playerId);break;
    default:fail('INVALID_COMMAND',400);
  }
  if(c.type!=='CUE'&&c.type!=='KICK')delete s.cue;
  s.revision++;s.commands[key]={payload:JSON.stringify(c),revision:s.revision};
  s.audit.push({type:c.type,index:s.index,at:now,revision:s.revision});
  return s.revision
}
/** Explicit role projection: never use spread on private question or player data. */
export function snapshot(s,role,id,now){
  const question=q(s), revealed=question&&s.revealed.includes(question.id), host=role==='host';
  const observing=!host && s.phase==='MEDIA' && question?.media?.before && !question.media.after;
  const publicQuestion=question?{id:question.id,ordinal:question.ordinal,round:question.round,prompt:observing?'Let goed op de details.':question.prompt,fixture:question.fixture,
    options:observing?[]:question.options.map(o=>({id:o.id,label:o.label})),media:question.media?{before:question.media.before,...(revealed||s.phase==='OUTCOME'||host?{after:question.media.after}:{})}:null}:null;
  const votes=question?s.players.filter(p=>s.votes[question.id+':'+p.id]).length:0;
  const ranking=scores(s);
  const ret={code:s.code,mode:s.mode,phase:s.phase,revision:s.revision,serverNow:now,deadline:s.deadline,remaining:s.remaining,total:50,
    count:s.players.length,voteCount:votes,question:publicQuestion,
    ownVote:id&&question?s.votes[question.id+':'+id]?.optionId??null:null,
    ownScore:id?ranking.find(p=>p.id===id)?.score??0:null};
  if(role==='display'&&s.cue)ret.cue=s.cue;
  if(host){ret.players=s.players.map(p=>({id:p.id,name:p.name}));ret.hostAnswer=question?{id:question.correct,explanation:question.explanation}:null}
  if(revealed||host&&question){ret.result=revealed?{correct:question.correct,explanation:question.explanation,void:s.voided.includes(question.id),
    distribution:question.options.map(o=>({id:o.id,count:s.players.filter(p=>s.votes[question.id+':'+p.id]?.optionId===o.id).length}))}:null}
  if(host||['STANDINGS','FINISHED'].includes(s.phase))ret.ranking=ranking;
  return ret
}
