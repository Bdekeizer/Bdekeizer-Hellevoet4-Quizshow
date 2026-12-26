'use strict';
const app=document.querySelector('#app'), toast=document.querySelector('#toast');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rounds=['Foute humor','Hellevoet 4','Voetbalkennis','VAR-room'];
const phases={LOBBY:'Lobby',MEDIA:'Vraag bekijken',OPEN:'Antwoorden open',PAUSED:'Gepauzeerd',CLOSED:'Antwoorden gesloten',OUTCOME:'VAR-afloop',REVEALED:'Antwoord',STANDINGS:'Tussenstand',BREAK:'Pauze',FINISHED:'Eindstand'};
let state=null,ws=null,retry=700,connected=false,clockOffset=0,renderKey='',pending=false,seconds=30,room='',role='',bc=null,toastTimer;
const route=location.pathname.split('/').filter(Boolean);
const showToast=(s)=>{toast.textContent=s;toast.classList.add('active');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('active'),4200)};
const errorText={NOT_AUTHORIZED:'Toegang geweigerd. Controleer je code of wachtwoord.',NAME_TAKEN:'Deze naam is al in gebruik.',ROOM_LOCKED:'De quiz is begonnen. Nieuwe deelname is gesloten.',ROOM_NOT_FOUND:'Deze spelcode bestaat niet.',ROOM_EXPIRED:'Deze quizsessie is verlopen.',ALREADY_VOTED:'Je antwoord is al geregistreerd.',WRONG_PHASE:'Even wachten: antwoorden zijn niet open.',STALE_STATE:'De quizstatus is gewijzigd. Probeer opnieuw.',RATE_LIMIT:'Even wachten en opnieuw proberen.',INVALID_NAME:'Gebruik 2 tot 24 tekens.',LATE:'De tijd is voorbij.'};
async function api(url,body){const res=await fetch(url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!res.ok){const e=await res.json().catch(()=>({}));throw Error(errorText[e.error]||e.error||'Verbindingsfout')}return res.json()}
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
const status=()=>'<span id="connection" class="badge '+(connected?'status-online':'')+'">'+(connected?'● Verbonden':'○ Verbinden…')+'</span>';
function busy(fn){return async e=>{e?.preventDefault();if(pending)return;pending=true;try{await fn(e)}catch(err){showToast(err.message)}finally{pending=false}}}
function landing(){app.innerHTML=shell('<section class="hero entry"><p class="eyebrow">De grote voetbalkampquiz</p><h1>Quiz<span class="accent">show.</span></h1><p class="subtext muted">50 vragen. Vier rondes. Eén kampioen.</p><form class="form" id="joinForm"><label for="code">Spelcode</label><input id="code" maxlength="10" inputmode="text" autocomplete="off" placeholder="10 tekens" required><button class="primary">Doe mee</button></form><a class="muted small" href="/host">Quizmaster inloggen</a></section>');document.querySelector('#joinForm').onsubmit=e=>{e.preventDefault();const c=document.querySelector('#code').value.trim().toUpperCase();if(!/^[A-F0-9]{10}$/.test(c))return showToast('Voer een geldige spelcode in');location.href='/join/'+c}}
function login(){app.innerHTML=shell('<section class="hero entry"><p class="eyebrow">Quizmaster</p><h1>Welkom.</h1><form id="loginForm" class="form"><label for="pw">Quizmasterwachtwoord</label><input id="pw" type="password" autocomplete="current-password" required><button class="primary">Inloggen</button></form><a href="/">Terug naar start</a></section>');document.querySelector('#loginForm').onsubmit=busy(async()=>{await api('/api/login',{password:document.querySelector('#pw').value});hostHome()})}
async function hostHome(){
  const session=await api('/api/host/session');if(!session.authenticated)return login();
  const saved=localStorage.getItem('h4-host-room')||'';
  app.innerHTML=shell('<section class="hero"><p class="eyebrow">Quizmaster dashboard</p><h1>Spel starten.</h1><div class="form"><label for="mode">Spelmodus</label><select id="mode"><option value="individual">Iedereen individueel</option><option value="team">Eén toestel per team</option></select><button class="primary" id="create">Nieuwe sessie aanmaken</button>'+(saved?'<button id="resume">Vorige sessie hervatten</button>':'')+'<label for="resumeCode">Of bestaande spelcode</label><input id="resumeCode" maxlength="10" placeholder="Spelcode"><button id="openExisting">Open bestaande sessie</button></div><p class="muted small">Nieuwe sessies zijn onafhankelijk van eerdere oefensessies.</p></section>');
  document.querySelector('#create').onclick=busy(async()=>{const r=await api('/api/host/create',{mode:document.querySelector('#mode').value});startRoom(r.code,'host')});
  if(saved)document.querySelector('#resume').onclick=()=>startRoom(saved,'host');
  document.querySelector('#openExisting').onclick=()=>{const c=document.querySelector('#resumeCode').value.trim().toUpperCase();if(/^[A-F0-9]{10}$/.test(c))startRoom(c,'host');else showToast('Ongeldige spelcode')}
}
function joinPage(code){app.innerHTML=shell('<section class="hero join-hero"><div id="albumCover"></div><p class="eyebrow">Spel '+esc(code)+'</p><h1>Doe mee.</h1><form class="form" id="nameForm"><label for="name">Jouw naam of teamnaam</label><input id="name" maxlength="24" minlength="2" placeholder="Bijv. Team Derde Helft" autocomplete="nickname" required><button class="primary">Naar de lobby</button></form><a href="/">Andere spelcode</a></section>','play');document.querySelector('#nameForm').onsubmit=busy(async()=>{await api('/api/room/'+code+'/join',{name:document.querySelector('#name').value});location.href='/play/'+code});photoRain(code)}
async function startRoom(code,r){room=code;role=r;if(r==='host')localStorage.setItem('h4-host-room',code);if(bc)bc.close();bc=typeof BroadcastChannel==='function'?new BroadcastChannel('h4-'+code):null;
  if(bc)bc.onmessage=({data})=>{
    const target=document.querySelector('#tvStatus');
    if(role==='host'&&target&&data.type==='status'&&data.id===state?.question?.id&&data.phase===state?.phase)target.textContent=data.label;
  };state=null;renderKey='';app.innerHTML=shell('<section class="hero"><h1>Verbinden…</h1></section>',r==='play'?'play':'');connect()}
function connect(){
  if(ws)ws.close();const u=new URL('/api/room/'+room+'/ws',location.origin);u.protocol=location.protocol==='https:'?'wss:':'ws:';u.searchParams.set('role',role==='play'?'player':role);
  const local=new WebSocket(u);ws=local;
  local.onopen=()=>{if(ws!==local)return;connected=true;retry=700;updateConnection()};
  local.onmessage=e=>{if(ws!==local||e.data==='pong')return;try{const next=JSON.parse(e.data);if(state&&next.revision<state.revision)return;clockOffset=next.serverNow-Date.now();state=next;render()}catch{showToast('Ongeldige status ontvangen')}};
  local.onclose=()=>{if(ws!==local)return;connected=false;updateConnection();setTimeout(()=>{if(ws===local)connect()},retry);retry=Math.min(8000,retry*1.6)};
  local.onerror=()=>{};
  api('/api/room/'+room+'/snapshot?role='+(role==='play'?'player':role)).then(next=>{if(ws!==local||state&&next.revision<state.revision)return;clockOffset=next.serverNow-Date.now();state=next;render()}).catch(e=>{if(ws!==local||state)return;if(role==='play'){ws=null;local.close();joinPage(room)}else if(role==='host'){ws=null;local.close();showToast(e.message);hostHome()}else showToast(e.message)})
}
function updateConnection(){const el=document.querySelector('#connection');if(el){el.textContent=connected?'● Verbonden':'○ Opnieuw verbinden…';el.classList.toggle('status-online',connected)}}
const progress=()=>'<div class="progress"><span id="progressBar"></span></div>';
const options=(interactive=false)=>'<div class="grid">'+state.question.options.map(o=>'<button class="answer '+(state.result?.correct===o.id?'correct ':'')+(state.ownVote===o.id?'selected':'')+'" data-option="'+o.id+'" '+(interactive&&state.phase==='OPEN'&&!state.ownVote?'':'disabled')+'><span class="letter">'+o.id+'</span><span>'+esc(o.label)+'</span></button>').join('')+'</div>';
const questionHeader=()=>'<div class="statusline"><div><p class="eyebrow">RONDE '+state.question.round+' · '+esc(rounds[state.question.round-1])+'</p><span class="muted">Vraag '+state.question.ordinal+' / 50</span></div><div class="timer" id="timer">—</div></div>'+progress();
const answerInfo=()=>state.result?'<div class="answer-info"><b>'+(state.result.void?'Vraag ongeldig':'Juiste antwoord · '+esc(state.result.correct))+'</b><br>'+esc(state.result.explanation)+'</div>':'';
const ranking=()=>'<div class="ranking">'+(state.ranking||[]).map(p=>'<div class="rank"><strong>'+p.rank+'</strong><span>'+esc(p.name)+'</span><span class="points">'+p.score+' pt</span></div>').join('')+'</div>';
function hostControls(){
  const controls=[];const add=(id,label,primary=false)=>controls.push('<button data-command="'+id+'" class="'+(primary?'primary':'')+'">'+label+'</button>');
  switch(state.phase){case 'LOBBY':add('START','Start quiz',true);break;case 'MEDIA':add('OPEN','Open antwoorden',true);break;case 'OPEN':add('CLOSE','Sluit antwoorden',true);add('PAUSE','Pauzeer');break;case 'PAUSED':add('RESUME','Hervatten',true);add('CLOSE','Sluit');break;case 'CLOSED':if(state.question.media?.after)add('OUTCOME','Speel VAR-afloop',true);else add('REVEAL','Onthul antwoord',true);break;case 'OUTCOME':add('REVEAL','Onthul antwoord',true);break;case 'REVEALED':add('NEXT',state.question.ordinal===50?'Einduitslag':'Volgende vraag',true);add('STANDINGS','Toon tussenstand');add('BREAK','Pauze');add('VOID','Verklaar vraag ongeldig');break;case 'STANDINGS':case 'BREAK':add('NEXT','Volgende vraag',true);if(state.phase==='STANDINGS')add('BREAK','Pauze');break}
  return controls.join('')
}
function renderHost(){
  const q=state.question;
  app.innerHTML=shell('<div class="statusline"><div class="eyebrow">QUIZMASTER · '+esc(phases[state.phase])+'</div><a class="inline-link" href="/display/'+room+'" target="_blank" rel="noopener">Open TV-scherm ↗</a></div><div class="spacer"></div><div class="hostlayout"><section class="card">'+(state.phase==='LOBBY'?'<h2>Lobby</h2><p class="metric">'+state.count+' deelnemers</p><p class="muted">Spelcode: '+room+'</p><div class="participants">'+state.players.map(p=>'<button class="pill" data-kick="'+p.id+'" title="Verwijder deelnemer">'+esc(p.name)+' ×</button>').join('')+'</div>':q?questionHeader()+fixture()+'<div class="question">'+esc(q.prompt)+'</div>'+options()+'<div class="answer-info"><b>Privé antwoord: '+esc(state.hostAnswer.id)+'</b><br>'+esc(state.hostAnswer.explanation)+'</div>':'')+(state.phase==='FINISHED'?'<h2>Einduitslag</h2>'+ranking():'')+'</section><aside class="card"><h2>Bediening</h2><p class="metric" id="votes">'+state.voteCount+' / '+state.count+'</p><p class="muted">Antwoorden ontvangen</p><label for="duration">Timer</label><select id="duration"><option value="0">Geen timer</option><option value="15">15 sec</option><option value="30">30 sec</option><option value="45">45 sec</option><option value="60">60 sec</option></select><div class="spacer"></div><div class="host-actions">'+hostControls()+'</div><div class="spacer"></div>'+show.controls()+'<a class="inline-link small" href="/api/room/'+room+'/results">Exporteer scores (CSV)</a></aside></div><div class="spacer"></div><section class="card"><h2>Scores</h2>'+ranking()+'</section>','',status());
  const select=document.querySelector('#duration');select.value=String(seconds);select.onchange=()=>seconds=Number(select.value);
  document.querySelectorAll('[data-command]').forEach(el=>el.onclick=busy(async()=>{if(el.dataset.command==='VOID'&&!confirm('Deze vraag ongeldig verklaren?'))return;await sendCommand(el.dataset.command)}));
  document.querySelectorAll('[data-kick]').forEach(el=>el.onclick=busy(async()=>{if(confirm('Deelnemer verwijderen?'))await sendCommand('KICK',{playerId:el.dataset.kick})}));
  document.querySelectorAll('[data-cue]').forEach(el=>el.onclick=busy(()=>sendCommand('CUE',{action:el.dataset.cue})));

}
async function sendCommand(type,extra={}){await api('/api/room/'+room+'/command',{type,commandId:crypto.randomUUID(),expectedPhase:state.phase,questionId:state.question?.id??null,seconds:seconds||null,...extra})}
const expectedMedia=['intro.mp4','video1.mp4','video2.mp4','video3.mp4',...Array.from({length:10},(_,i)=>[String(i+41)+'a.mp4',String(i+41)+'b.mp4']).flat()];
function mediaStatus(){return expectedMedia.filter(f=>mediaFiles.has(f)).length+' / '+expectedMedia.length+' media gereed'}
const fixture=()=>state.question?.fixture?'<div class="fixture">'+esc(state.question.fixture)+'</div>':'';
const fullScreen=()=>'<button class="mini" id="full">Volledig scherm</button>';
function lobby(){
  return '<section class="lobby-display"><div class="invite"><p class="eyebrow">Scan & speel mee</p>'+
    '<h1>Hellevoet 4<br><em>Quizshow</em></h1><p class="metric" id="count"></p>'+
    '<p class="game-code">Spelcode <strong>'+room+'</strong></p><div class="small muted">'+esc(location.host)+'</div></div>'+
    '<div class="qr"><img alt="Scan de QR-code om mee te doen" src="/api/room/'+room+'/qr"></div></section>'+
    '<div id="introLayer" hidden><div id="videoSlot" hidden></div><button id="endIntro">Terug naar QR</button></div>'+show.tools();
}
function scoreView(tv){
  const final=state.phase==='FINISHED';
  const photo=final?0:[1,13,12,0][state.question.round-1];
  return '<section class="score-view"><div><p class="eyebrow">'+(final?'Eindstand':'Tussenstand')+'</p>'+
    '<h1>'+(tv?(final?'De kampioen':'Het klassement'):state.ownScore+' punten')+'</h1>'+
    (final?'<div id="videoSlot" hidden></div>':show.photo(photo,'score-image'))+
    '</div>'+ranking()+'</section>';
}
function intermission(){
  return '<section class="intermission"><h1>Bierpauze<span class="accent">.</span></h1>'+
    '<div id="videoSlot" hidden></div><p class="muted">De quizmaster gaat zo verder.</p></section>';
}
function castButtons(){
  document.querySelectorAll('[data-option]').forEach(el=>el.onclick=busy(async()=>{
    if(state.phase!=='OPEN'||state.ownVote)return;
    const questionId=state.question.id, optionId=el.dataset.option;
    document.querySelectorAll('[data-option]').forEach(b=>b.disabled=true);
    try{
      await api('/api/room/'+room+'/vote',{questionId,optionId,commandId:crypto.randomUUID()});
    }catch(e){
      if(state.phase==='OPEN'&&!state.ownVote&&state.question.id===questionId)
        document.querySelectorAll('[data-option]').forEach(b=>b.disabled=false);
      throw e
    }
  }));
}
function questionFoot(tv){
  const phase=state.phase;
  const message=state.ownVote?'✓ Antwoord '+state.ownVote+' ontvangen.':
    phase==='OPEN'?'Kies één antwoord.':phase==='MEDIA'?'Wacht op de quizmaster.':phases[phase];
  return '<footer class="question-foot"><span '+(tv?'id="votes"':'role="status"')+'>'+(tv?'':esc(message))+'</span><b>'+
    (tv?esc(phases[phase]):state.ownScore+' pt')+'</b></footer>';
}
function questionView(tv){
  const q=state.question,phase=state.phase,m=q.media;
  const isOutcome=phase==='OUTCOME'||phase==='REVEALED';
  const watching=phase==='MEDIA'||phase==='OUTCOME';
  const file=isOutcome&&m?.after?m.after:m?.before;
  const key=q.id+':'+(file||'photo');
  let view=document.querySelector('.question-view');
  // Keep the actual video element mounted while players vote or the timer changes.
  if(!view||view.dataset.key!==key){
    show.release();
    app.innerHTML=shell('<section class="question-view"><div id="matchHead"></div>'+
      '<div class="field"><div id="visual"><div id="videoSlot" hidden></div><div id="picture"></div></div>'+
      '<div id="questionText"></div></div><div id="response"></div></section>',
      (tv?'display':'play')+' in-game',(tv?fullScreen():'')+status());
    view=document.querySelector('.question-view');view.dataset.key=key;
    show.bindTools();
    if(file)show.mount(file,tv&&watching);
    window.scrollTo(0,0);
  }
  view.className='question-view phase-'+phase+(file?' with-clip':' with-photo')+(file&&watching?' watching':'');
  document.querySelector('#matchHead').innerHTML=questionHeader()+fixture();
  const picture=document.querySelector('#picture');
  if(!file){
    const index=show.still(q.ordinal,!!state.result);
    if(picture.dataset.index!==String(index)){
      picture.dataset.index=index;picture.innerHTML=show.photo(index);
      picture.querySelector('img').onerror=()=>{picture.hidden=true};
    }
  }
  const compactPhone=!tv&&file&&!watching;
  const message=phase==='OUTCOME'?'Bekijk de afloop.':q.prompt;
  document.querySelector('#questionText').innerHTML='<div class="question">'+esc(message)+'</div>'+
    (compactPhone?'<button class="mini clip-toggle" aria-expanded="false">Bekijk '+(q.round===4?(isOutcome?'de afloop':'de aanloop'):'het fragment')+'</button>':'')+
    (file&&watching?'':options(!tv));
  document.querySelector('#response').innerHTML=answerInfo()+questionFoot(tv);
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
  const phase=state.phase;
  if(!['LOBBY','STANDINGS','BREAK','FINISHED'].includes(phase))return questionView(tv);
  show.release();
  let html;
  if(phase==='LOBBY'){
    html=tv?lobby():'<section class="hero waiting">'+show.photo(1)+
      '<p class="eyebrow">Je bent binnen</p><h1>Game on.</h1><p>Wacht tot de quizmaster begint.</p></section>';
  }else if(phase==='BREAK')html=intermission();
  else html=scoreView(tv);
  app.innerHTML=shell(html,tv?'display':'play',(tv?fullScreen():'')+status());
  if(phase==='LOBBY')photoRain(room);
  if(['FINISHED','BREAK'].includes(phase))show.mount('kamp.mp4',!show.reduceMotion());
  show.bindTools();window.scrollTo(0,0);
}
function render(){
  const k=[state.phase,state.question?.id,state.ownVote,state.result?.void,
    role==='host'&&state.phase==='LOBBY'?state.players.map(p=>p.id).join():'',
    role==='host'&&state.phase==='REVEALED'?state.revision:''].join('|');
  if(k!==renderKey){
    renderKey=k;
    if(role==='host')renderHost();else renderAudience(role==='display');
  }
  if(role==='display')show.cue();
  const votes=document.querySelector('#votes');if(votes)votes.textContent=state.voteCount+' / '+state.count+(role==='display'?' antwoorden':'');
  const count=document.querySelector('#count');if(count)count.textContent=state.count+(state.count===1?' deelnemer':' deelnemers');
  updateConnection();updateTimer()
}
function updateTimer(){if(!state)return;const t=document.querySelector('#timer');if(t){let ms=state.phase==='PAUSED'?state.remaining:state.deadline===null?null:Math.max(0,state.deadline-Date.now()-clockOffset);t.textContent=ms===null?'—':Math.ceil(ms/1000)+'s'}const bar=document.querySelector('#progressBar');if(bar)bar.style.width=(state.question.ordinal/50*100)+'%'}
setInterval(updateTimer,200);
if(route[0]==='host')hostHome().catch(e=>showToast(e.message));else if(route[0]==='join')joinPage(route[1]);else if(['play','display'].includes(route[0]))startRoom(route[1],route[0]);else landing();
