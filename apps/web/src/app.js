'use strict';
const app=document.querySelector('#app'), toast=document.querySelector('#toast');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rounds=['Foute humor','Hellevoet 4','Voetbalkennis','VAR-room'];
const phases={LOBBY:'Lobby',MEDIA:'Vraag bekijken',OPEN:'Antwoorden open',PAUSED:'Gepauzeerd',CLOSED:'Antwoorden gesloten',OUTCOME:'VAR-afloop',REVEALED:'Antwoord',STANDINGS:'Tussenstand',BREAK:'Pauze',FINISHED:'Eindstand'};
const defaultSeconds=15;
const answerTimes=[15,20,25,30,0];
let state=null,ws=null,retry=700,connected=false,clockOffset=0,renderKey='',pending=false,seconds=defaultSeconds,autoOpen=true,room='',role='',bc=null,toastTimer;
// The preference is scoped to the presenting browser and this game. The
// active question's clock always comes from the server, including on reload.
function restoreDuration(practice=false){
  let saved=null;
  try{saved=localStorage.getItem('h4-duration-'+room)}catch{}
  const value=Number(saved);
  seconds=saved!==null&&[...answerTimes,45,60].includes(value)?value:practice?0:defaultSeconds;
}
function setDuration(value){
  if(!answerTimes.includes(value))return;
  seconds=value;
  try{localStorage.setItem('h4-duration-'+room,String(value))}catch{}
}
function durationOptions(){
  // Retain a longer pre-existing setting until its presenter selects a new one.
  const values=answerTimes.includes(seconds)?answerTimes:[seconds,...answerTimes];
  return values.map(n=>'<option value="'+n+'"'+(n===seconds?' selected':'')+'>'+
    (n?n+' sec':'Geen timer')+'</option>').join('');
}
function canExtendTime(){
  return (state.phase==='OPEN'||state.phase==='PAUSED')&&state.durationMs>0&&state.durationMs<30000;
}
const route=location.pathname.split('/').filter(Boolean);
const showToast=(s)=>{toast.textContent=s;toast.classList.add('active');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('active'),4200)};
const errorText={CANNOT_EXTEND:'Deze timer kan niet verder worden verlengd.',NO_PLAYERS:'Laat eerst een speler meedoen of kies Oefenen.',OUTCOME_NOT_PLAYED:'Bekijk eerst de hele afloop.',STALE_MEDIA:'Dit fragment is al vervangen.',ROOM_FULL:'Alle plekken zijn bezet.',WRONG_QUESTION:'De quizmaster is al bij de volgende vraag.',INVALID_PAIR:'De tv-link is al gebruikt of verlopen. Vraag de quizmaster om een nieuwe link.',OUTCOME_REQUIRED:'Speel eerst de VAR-afloop.',NOT_AUTHORIZED:'Toegang geweigerd. Controleer je code of wachtwoord.',NAME_TAKEN:'Deze naam is al in gebruik.',ROOM_LOCKED:'De quiz is begonnen. Nieuwe deelname is gesloten.',ROOM_NOT_FOUND:'Deze spelcode bestaat niet.',ROOM_EXPIRED:'Deze quizsessie is verlopen.',STALE_VOTE:'Je keuze is al gewijzigd. Controleer je huidige antwoord.',WRONG_PHASE:'Even wachten: antwoorden zijn niet open.',STALE_STATE:'De quizstatus is gewijzigd. Probeer opnieuw.',RATE_LIMIT:'Even wachten en opnieuw proberen.',INVALID_NAME:'Gebruik 2 tot 24 tekens.',LATE:'De tijd is voorbij.'};
let photoCache=new Map();
async function photoRain(code){
  const target=document.querySelector('.app');
  if(!target||target.querySelector('.photo-rain'))return;
  try{
    if(!photoCache.has(code))photoCache.set(code,api('/api/room/'+code+'/intro-photos').catch(e=>{photoCache.delete(code);throw e}));
    const {photos}=await photoCache.get(code);
    if(!target.isConnected||!photos.length)return;
    const layer=document.createElement('div');layer.className='photo-rain';layer.setAttribute('aria-hidden','true');
    photos.forEach(src=>{const img=document.createElement('img');img.src=src;img.alt='';img.decoding='async';layer.append(img)});
    target.prepend(layer);target.classList.add('photo-lobby');
    const cover=target.querySelector('#albumCover');
    if(cover&&photos[7]){const img=new Image();img.src=photos[7];img.alt='De quizmasters van Hellevoet 4';cover.append(img)}
  }catch{/* A missing or started room must not expose the photos. */}
}
const brand=()=>'<div class="brand"><div class="crest">H4</div><div>HELLEVOET 4 <div class="small muted">MALMEDY 2027</div></div></div>';
const shell=(content,cls='',right='')=>'<div class="app '+cls+'"><header class="top">'+brand()+(right||'<span class="badge">8 JANUARI 2027</span>')+'</header><div class="rule"></div>'+content+'</div>';
const status=()=>'<button type="button" class="badge" id="connection" aria-live="polite">'+roomSync.label()+'</button>';
function busy(fn){return async e=>{e?.preventDefault();if(pending)return;pending=true;try{await fn(e)}catch(err){showToast(err.message)}finally{pending=false}}}
function joinPage(code){app.innerHTML=shell('<section class="hero join-hero"><div id="albumCover"></div><p class="eyebrow">Spel '+esc(code)+'</p><h1>Doe mee.</h1><form class="form" id="nameForm"><label for="name">Jouw naam</label><input id="name" maxlength="24" minlength="2" placeholder="Bijv. Bram" autocomplete="nickname" required><button class="primary">Naar de lobby</button></form><a href="/">Andere spelcode</a></section>','play');document.querySelector('#nameForm').onsubmit=busy(async()=>{await api('/api/room/'+code+'/join',{name:document.querySelector('#name').value});location.replace('/play/'+code)});photoRain(code)}
const progress=()=>'<div class="progress"><span id="progressBar"></span></div>';
function options(interactive=false){
  const reveal=state.result,enabled=interactive&&votingOpen();
  return '<div class="grid">'+state.question.options.map(o=>{
    const correct=reveal&&!reveal.void&&reveal.correct===o.id;
    const count=reveal?.distribution?.find(row=>row.id===o.id)?.count||0;
    const tally=reveal&&!reveal.void?'<span class="poll"><span>'+count+(count===1?' stem':' stemmen')+'</span>'+
      '<progress max="'+Math.max(1,state.voteCount)+'" value="'+count+'" aria-label="Stemmen op '+o.id+'"></progress></span>':'';
    return '<button class="answer'+(correct?' correct':'')+(state.ownVote===o.id?' selected':'')+'" data-option="'+o.id+'" '+
      (interactive?'aria-pressed="'+(state.ownVote===o.id)+'" ':'')+(enabled?'':'disabled')+'><span class="letter">'+o.id+'</span><span class="choice">'+esc(o.label)+'</span>'+tally+'</button>';
  }).join('')+'</div>';
}
const questionHeader=()=>'<div class="statusline"><div><p class="eyebrow">RONDE '+state.question.round+' · '+esc(rounds[state.question.round-1])+'</p><span class="muted">'+(state.trial?'Testavond · ':'')+'Vraag '+state.question.ordinal+' / 50</span></div><div class="timer" id="timer">—</div></div>'+progress();
function answerInfo(){
  const result=state.result;
  if(!result)return '';
  const player=role==='play',vote=state.ownVote;
  let kind='',heading='Juiste antwoord · '+result.correct;
  if(result.void){
    kind='neutral';heading='Vraag vervallen · geen punten';
  }else if(player){
    kind=vote===result.correct?'hit':vote?'miss':'neutral';
    heading=(kind==='hit'?'Goed!':vote?'Helaas, je koos '+vote:'Geen antwoord')+' · +'+state.ownDelta+' pt';
  }
  const detail=player&&!result.void?'Goed antwoord · '+result.correct+' — ':'';
  return '<div class="answer-info '+kind+'" role="status"><div><b>'+esc(heading)+'</b>'+
    (player?'<strong>'+state.ownScore+' pt totaal</strong>':'')+'</div>'+
    (result.void?'':esc(detail+result.explanation))+'</div>';
}
const fixture=()=>state.question?.fixture?'<div class="fixture">'+esc(state.question.fixture)+'</div>':'';
const fullScreen=()=>'<button class="mini" id="full">Volledig scherm</button>';
function practiceLobby(){
  return '<section class="lobby-display rehearsal"><div class="invite"><p class="eyebrow">Oefensessie</p>'+
    '<h1>Hellevoet 4<br><em>Quizshow</em></h1><p>Oefen zonder deelnemers. Kies via Meer direct een vraag.</p></div>'+
    show.photo(1)+'<div id="introLayer" hidden><div id="videoSlot" hidden></div><button id="endIntro">Terug naar oefenen</button></div></section>';
}
function displayCode(code){
  return esc(code.slice(0,5))+'<span class="code-half">'+esc(code.slice(5))+'</span>';
}
function lobby(){
  if(state.practice)return practiceLobby();

  return '<section class="lobby-display"><div class="invite"><p class="eyebrow">Scan de QR-code en speel mee</p>'+
    '<h1>Hellevoet 4<br><em>Quizshow</em></h1><p class="metric" id="count"></p>'+
    '<p class="join-address">Of ga naar <b>'+esc(location.host)+'</b></p>'+
    '<p class="game-code">Spelcode <strong>'+displayCode(room)+'</strong></p>'+
    '<div class="lobby-team">'+show.photo(0)+show.photo(1)+'</div></div>'+
    '<div class="qr"><img alt="Scan de QR-code om mee te doen" src="/api/room/'+room+'/qr"></div></section>'+
    '<div id="introLayer" hidden><div id="videoSlot" hidden></div><button id="endIntro">Terug naar QR</button></div>'+(studio.active?'':show.tools());
}
function intermission(){
  return '<section class="intermission"><h1>Bierpauze<span class="accent">.</span></h1>'+
    '<div id="videoSlot" hidden></div><p class="muted">'+(state.breakStartedAt?'<strong id="breakRemaining"></strong>':'De quizmaster gaat zo verder.')+'</p></section>';
}
function votingOpen(){
  return state?.phase==='OPEN'&&(state.deadline===null||Date.now()+clockOffset<state.deadline);
}
// If the player taps again during a slow request, send the latest intent
// against the acknowledged vote. Never replay a tap on a different question.
let sending=null;
async function choose(optionId){
  if(!votingOpen())return;
  const questionId=state.question.id,trialTurn=state.trialTurn;
  const visit=[room,questionId,trialTurn].join('/');
  if(sending?.visit===visit){sending.choice=optionId;return}
  if(state.ownVote===optionId)return;
  const job=sending={visit,choice:optionId};
  const here=()=>sending===job&&state?.question?.id===questionId&&state.trialTurn===trialTurn;
  try{
    while(here()&&votingOpen()&&job.choice!==state.ownVote){
      const choice=job.choice;
      const button=document.querySelector('[data-option="'+choice+'"]');
      button?.setAttribute('aria-busy','true');
      const response=await api('/api/room/'+room+'/vote',{
        questionId,optionId:choice,trialTurn,commandId:crypto.randomUUID(),previousVoteId:state.ownVoteId
      });
      if(!here())return;
      if(response.view)roomSync.apply(response.view);
      else await roomSync.refresh();
      if(job.choice===choice)break;
    }
  }catch(error){
    if(!here())return;
    await roomSync.refresh();
    if(here()&&votingOpen()&&job.choice!==state.ownVote)showToast(error.message);
  }finally{
    if(sending===job){
      sending=null;
      document.querySelectorAll('[data-option][aria-busy]').forEach(el=>el.removeAttribute('aria-busy'));
    }
  }
}
function castButtons(){
  document.querySelectorAll('[data-option]').forEach(el=>el.onclick=()=>choose(el.dataset.option));
}
function questionFoot(tv){
  const phase=state.phase;
  const message=state.ownVote?'✓ Antwoord '+state.ownVote+' ontvangen.':
    phase==='OPEN'?'Kies één antwoord.':phase==='MEDIA'?'De quizmaster opent zo de antwoorden.':phases[phase];
  return '<footer class="question-foot"><span '+(tv?'id="votes"':'role="status"')+'>'+(tv?'':esc(message))+'</span><b>'+
    (tv?esc(phases[phase]):state.ownScore+' pt')+'</b></footer>';
}
function voteStatus(){
  if(state.result)return '';
  const {phase,ownVote,deadline}=state;
  const open=phase==='OPEN';
  const message=phase==='PAUSED'?'De timer is gepauzeerd':
    phase==='OUTCOME'?'Bekijk de afloop':phase==='MEDIA'?'Wacht op de quizmaster':
    ownVote?'✓ Antwoord '+ownVote+' ontvangen':open?'Kies je antwoord':'Antwoordtijd voorbij';
  const help=open?(ownVote?'Tik op een andere optie om te wijzigen.':
    deadline===null?'Een goed antwoord levert 1.000 punten op.':'Hoe sneller je goed zit, hoe meer punten.'):'';
  return '<div id="voteState" class="vote-state '+(open?(ownVote?'voted':'ready'):'waiting-state')+'" role="status">'+
    esc(message)+(help?'<small>'+esc(help)+'</small>':'')+'</div>';
}
function answerPad(){
  const watching=state.phase==='MEDIA'||state.phase==='OUTCOME';
  const cue=state.phase==='OUTCOME'?'De VAR laat de afloop zien.':'De antwoordknoppen verschijnen vanzelf.';
  const body=watching?
    '<div class="pad-wait" role="status"><h2>Kijk naar het grote scherm</h2><p>'+cue+'</p></div>':
    answerInfo()+voteStatus()+options(true);
  app.innerHTML=shell('<section class="question-view phase-'+state.phase+'">'+
    '<div id="matchHead">'+questionHeader()+'</div>'+body+
    '<footer class="pad-player"><bdi>'+esc(state.ownName)+'</bdi><strong>'+state.ownScore+' pt</strong></footer></section>',
    'play in-game answer-pad',status());
  if(!watching)castButtons();
  window.scrollTo(0,0);
}
function questionView(tv){
  if(!tv&&state.answerPad)return answerPad();
  const q=state.question,phase=state.phase,m=q.media;
  const isOutcome=phase==='OUTCOME'||phase==='REVEALED';
  const watching=phase==='MEDIA'||phase==='OUTCOME';
  const file=isOutcome&&m?.after?m.after:m?.before;
  const key=q.id+':'+(file||'photo');
  let view=document.querySelector('.question-view');
  // Keep the actual video element mounted while players vote or the timer changes.
  const freshClip=state.currentMediaId&&view?.dataset.clip!==state.currentMediaId;
  if(!view||view.dataset.key!==key||freshClip){
    show.release();
    app.innerHTML=shell('<section class="question-view"><div id="matchHead"></div>'+
      '<div class="field"><div id="visual"><div id="videoSlot" hidden></div><div id="picture"></div></div>'+
      '<div id="questionText"></div></div><div id="response"></div></section>',
      (tv?'display':'play')+' in-game',(tv?fullScreen():'')+status());
    view=document.querySelector('.question-view');view.dataset.key=key;view.dataset.clip=state.currentMediaId||'';
    show.bindTools();
    if(file&&watching)view.classList.add('watching');
    if(file)show.mount(file,tv&&watching&&!state.outcomePlayed);
    window.scrollTo(0,0);
  }
  view.className='question-view phase-'+phase+(file?' with-clip':' with-photo')+(file&&watching?' watching':'');
  document.querySelector('#matchHead').innerHTML=questionHeader()+(watching?'':fixture())+(tv?'':answerInfo()+voteStatus());
  if(!tv&&(phase==='REVEALED'||phase==='OPEN')&&!state.ownVote)window.scrollTo(0,0);
  const picture=document.querySelector('#picture');
  if(!file){
    const index=show.still(q.ordinal,!!state.result);
    if(picture.dataset.index!==String(index)){
      picture.dataset.index=index;picture.innerHTML=show.photo(index);
      picture.querySelector('img').onerror=()=>{picture.hidden=true};
    }
  }
  const compactPhone=!tv&&file&&!watching;
  const message=phase==='OUTCOME'?'Bekijk de afloop.':watching?'Let goed op de details.':q.prompt;
  document.querySelector('#questionText').innerHTML='<div class="question">'+esc(message)+'</div>'+
    (compactPhone?'<button class="mini clip-toggle" aria-expanded="false">Bekijk '+(q.round===4?(isOutcome?'de afloop':'de aanloop'):'het fragment')+'</button>':'')+
    (file&&watching?'':options(!tv));
  document.querySelector('#response').innerHTML=tv?answerInfo()+questionFoot(true):state.result?'':questionFoot(false);
  const toggle=document.querySelector('.clip-toggle');
  if(toggle){
    view.classList.remove('expanded');
    toggle.onclick=()=>{
      const open=view.classList.toggle('expanded');toggle.setAttribute('aria-expanded',String(open));
      if(!open)document.querySelector('.video')?.pause();
    };
  }
  if(!tv)castButtons();
}
function renderAudience(tv){
  stopBoard();
  const phase=state.phase;
  if(!['LOBBY','STANDINGS','BREAK','FINISHED'].includes(phase))return questionView(tv);
  show.release();
  let html;
  if(phase==='LOBBY'){
    html=tv?lobby():'<section class="hero waiting">'+show.photo(0)+
      '<p class="eyebrow">'+(state.trial?'Testavond · ':'')+'Je bent binnen</p><h1>'+esc(state.ownName)+'</h1><p>'+
      (state.answerPad?'Lees de vraag op het grote scherm. Tik hier op je antwoord.':'Wacht tot de quizmaster begint.')+'</p></section>';
  }else if(phase==='BREAK')html=intermission();
  else html=scoreView(tv);
  app.innerHTML=shell(html,tv?'display':'play',(tv?fullScreen():'')+status());
  if(phase==='LOBBY')photoRain(room);
  if(phase==='FINISHED'||phase==='STANDINGS')startBoard(tv);
  if(!state.answerPad&&['FINISHED','BREAK'].includes(phase))show.mount('kamp.mp4',!show.reduceMotion());
  show.bindTools();window.scrollTo(0,0);
}
function render(){
  const k=[state.phase,state.durationMs,state.trialTurn,state.question?.id,state.ownVote,state.result?.void,state.currentMediaId,
    role==='host'&&state.phase==='LOBBY'?state.players.map(p=>p.id).join():'',
    role==='host'&&state.phase==='REVEALED'?state.revision:''].join('|');
  if(k!==renderKey){
    renderKey=k;
    if(role==='host')renderHost();else renderAudience(role==='display');
  }
  show.syncFocus();
  if(role==='display')show.cue();
  const votes=document.querySelector('#votes');if(votes)votes.textContent=state.voteCount+' / '+state.count+(role==='display'?' antwoorden':'');
  const count=document.querySelector('#count');if(count)count.textContent=state.trial?(state.count-state.botCount)+' aangemeld · 5 fictieve spelers':
    state.count+(state.count===1?' deelnemer':' deelnemers');
  document.body.classList.toggle('trial-session',!!state.trial);
  updateConnection();updateTimer();studio.update()
}
function updateTimer(){
  if(!state)return;
  const timer=document.querySelector('#timer');
  if(!timer)return;
  const ms=state.phase==='PAUSED'?state.remaining:state.deadline===null?null:Math.max(0,state.deadline-Date.now()-clockOffset);
  timer.textContent=ms===null?'':Math.ceil(ms/1000)+'s';
  timer.classList.toggle('urgent',ms!==null&&ms<=5000);
  const bar=document.querySelector('#progressBar');
  if(bar)bar.style.width=(state.question.ordinal/50*100)+'%';
  if(role==='play'&&state.phase==='OPEN'&&ms===0){
    document.querySelectorAll('[data-option]').forEach(b=>b.disabled=true);
    const msg=document.querySelector('.question-foot span');
    if(msg&&msg.textContent!=='Tijd voorbij')msg.textContent='Tijd voorbij';
    const banner=document.querySelector('#voteState');
    if(banner){
      const final=state.ownVote?'Tijd voorbij · Antwoord '+state.ownVote:'Tijd voorbij';
      if(banner.textContent!==final)banner.textContent=final;
      banner.className='vote-state waiting-state';
    }
  }
}
setInterval(updateTimer,200);
launch().catch(error=>{
  app.innerHTML=shell('<section class="hero"><h1>Even geen verbinding</h1><p>'+esc(error.message)+'</p><button id="retry">Opnieuw proberen</button></section>');
  document.querySelector('#retry').onclick=()=>location.reload();
});
