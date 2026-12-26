'use strict';
const logoutButton='<button id="logout" class="mini">Uitloggen</button>';
function bindLogout(){
  document.querySelector('#logout').onclick=busy(async()=>{
    await api('/api/logout',{});roomSync.stop();location.replace('/host');
  });
}
async function hostHome(){
  const session=await api('/api/host/session');
  if(!session.authenticated)return login();
  const saved=savedRoom('host');
  try{autoOpen=localStorage.getItem('h4-auto-open')!=='false'}catch{}
  app.innerHTML=shell('<section class="hero"><p class="eyebrow">Quizmaster</p><h1>Spel starten</h1>'+
    '<div class="form"><label for="mode">Spelmodus</label><select id="mode"><option value="individual">Iedereen individueel</option>'+
    '<option value="team">Eén toestel per team</option></select><button class="primary" id="create">Nieuwe sessie aanmaken</button>'+
    (saved?'<button id="resume">Hervat spel '+saved+'</button>':'')+
    '<label for="resumeCode">Of bestaande spelcode</label><input id="resumeCode" maxlength="10" placeholder="Spelcode">'+
    '<button id="openExisting">Open bestaande sessie</button></div><p class="muted small">Elk nieuw spel heeft een eigen QR-code en scores.</p></section>','',logoutButton);
  bindLogout();
  document.querySelector('#create').onclick=busy(async()=>{
    const r=await api('/api/host/create',{mode:document.querySelector('#mode').value});startRoom(r.code,'host');
  });
  if(saved)document.querySelector('#resume').onclick=()=>startRoom(saved,'host');
  document.querySelector('#openExisting').onclick=()=>{
    const c=document.querySelector('#resumeCode').value.trim().toUpperCase();
    if(/^[A-F0-9]{10}$/.test(c))startRoom(c,'host');else showToast('Ongeldige spelcode');
  };
}
async function pairScreen(){
  const {token,expiresAt}=await api('/api/room/'+room+'/pair',{});
  if(!state)return;
  // Keep the link outside the lobby. A new participant refreshes the roster.
  const dialog=document.createElement('dialog');dialog.id='pairDialog';dialog.setAttribute('aria-labelledby','pairTitle');
  dialog.innerHTML='<h2 id="pairTitle">Een andere tv koppelen</h2>'+
    '<p>Open deze link op de presentatielaptop. De tv kan alleen dit spel weergeven.</p>'+
    '<p class="muted">Eenmalig geldig tot '+new Date(expiresAt).toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit',second:'2-digit'})+
    '. Deel deze link alleen met de presentator.</p><div class="form"><label for="pairLink">Privélink voor de tv</label>'+
    '<input id="pairLink" readonly><button class="primary" id="copyPair">Kopieer tv-link</button>'+
    '<button id="closePair">Sluiten</button></div>';
  document.body.append(dialog);
  const input=dialog.querySelector('input');
  input.value=location.origin+'/display/'+room+'#pair='+token;
  input.onclick=()=>input.select();
  dialog.querySelector('#copyPair').onclick=async e=>{
    const button=e.currentTarget;
    try{await navigator.clipboard.writeText(input.value);button.textContent='Gekopieerd ✓'}
    catch{input.focus();input.select();button.textContent='Kopieer de geselecteerde link'}
  };
  dialog.querySelector('#closePair').onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();dialog.showModal();
}
function hostControls(){
  const controls=[];
  const add=(id,label,primary=false)=>controls.push('<button data-command="'+id+'" class="'+(primary?'primary':'')+'">'+label+'</button>');
  switch(state.phase){
    case 'LOBBY':add('START','Start quiz',true);break;
    case 'MEDIA':add('OPEN','Open antwoorden',true);break;
    case 'OPEN':add('CLOSE','Sluit antwoorden',true);add('PAUSE','Pauzeer');break;
    case 'PAUSED':add('RESUME','Hervatten',true);add('CLOSE','Sluit antwoorden');break;
    case 'CLOSED':
      if(state.question.media?.after)add('OUTCOME','Speel VAR-afloop',true);
      else add('REVEAL','Onthul antwoord',true);
      break;
    case 'OUTCOME':add('REVEAL','Onthul antwoord',true);break;
    case 'REVEALED':case 'STANDINGS':case 'BREAK':
      add('NEXT',state.question.ordinal===50?'Einduitslag':'Volgende vraag',true);
      if(state.phase!=='STANDINGS')add('STANDINGS','Toon tussenstand');
      if(state.phase!=='BREAK')add('BREAK','Pauze');
      if(state.phase==='REVEALED'&&!state.result.void)add('VOID','Verklaar vraag ongeldig');
  }
  return controls.join('');
}
function hostPanel(){
  switch(state.phase){
    case 'LOBBY':return '<h2>Lobby · '+room+'</h2><p class="metric">'+state.count+(state.count===1?' deelnemer':' deelnemers')+'</p>'+
      '<a class="mini player-test" href="/join/'+room+'" target="_blank" rel="noopener">Open als speler ↗</a>'+
      '<button class="mini" id="copyJoin">Kopieer spelerslink</button><div class="participants">'+
      state.players.map(p=>'<button class="pill" data-kick="'+p.id+'" title="Verwijder deelnemer">'+esc(p.name)+' ×</button>').join('')+'</div>';
    case 'STANDINGS':case 'FINISHED':return '<h2>'+esc(phases[state.phase])+'</h2>'+ranking();
    case 'BREAK':return '<h2>Bierpauze</h2><p>We hebben '+state.question.ordinal+' van de 50 vragen gespeeld.</p>';
    default:return questionHeader()+fixture()+'<div class="question">'+esc(state.question.prompt)+'</div>'+options()+
      (state.result?answerInfo():'<div class="answer-info private"><b>Alleen voor jou · '+esc(state.hostAnswer.id)+'</b><br>'+esc(state.hostAnswer.explanation)+'</div>');
  }
}
function renderHost(){
  const lobby=state.phase==='LOBBY',scores=['FINISHED','STANDINGS'].includes(state.phase);
  const timer=state.phase!=='FINISHED'&&state.phase!=='OPEN'&&state.phase!=='PAUSED'&&state.phase!=='CLOSED'&&state.phase!=='OUTCOME'
    ?'<label for="duration">Antwoordtijd</label><select id="duration"><option value="0">Geen timer</option><option value="15">15 sec</option>'+
      '<option value="30">30 sec</option><option value="45">45 sec</option><option value="60">60 sec</option></select>':'';
  const autoOption=lobby||['REVEALED','STANDINGS','BREAK'].includes(state.phase)&&state.phase!=='FINISHED'
    ?'<label class="auto-open"><input type="checkbox" id="autoOpen" '+(autoOpen?'checked':'')+'> Tekstvragen direct openen</label>':'';
  const tally=lobby||scores||state.phase==='BREAK'?'':'<p class="tally"><strong id="votes"></strong> antwoorden</p>';
  const toolbar='<div class="actions host-toolbar"><strong class="eyebrow">'+esc(phases[state.phase])+'</strong>'+
    '<a class="inline-link" href="/display/'+room+'" target="_blank" rel="noopener">Open tv-scherm ↗</a>'+
    '<button class="mini" id="pairTV">Andere tv koppelen</button></div>';
  app.innerHTML=shell(toolbar+'<div class="hostlayout"><section class="card">'+hostPanel()+'</section>'+
    '<aside class="card"><h2>Bediening</h2>'+timer+autoOption+tally+'<div class="host-actions">'+hostControls()+'</div>'+show.controls()+
    '<a class="inline-link small" href="/api/room/'+room+'/results">Exporteer scores (CSV)</a></aside></div>'+
    (!lobby&&!scores?'<details class="card host-scores"><summary>Scores bekijken</summary>'+ranking()+'</details>':''),
    'host',status()+logoutButton);
  bindLogout();
  document.querySelector('#pairTV').onclick=busy(pairScreen);
  if(lobby)document.querySelector('#copyJoin').onclick=async()=>{
    const url=location.origin+'/join/'+room;
    try{await navigator.clipboard.writeText(url);showToast('Spelerslink gekopieerd')}
    catch{window.prompt('Kopieer de spelerslink',url)}
  };
  const auto=document.querySelector('#autoOpen');
  if(auto)auto.onchange=()=>{autoOpen=auto.checked;try{localStorage.setItem('h4-auto-open',String(autoOpen))}catch{}};
  const select=document.querySelector('#duration');
  if(select){select.value=String(seconds);select.onchange=()=>seconds=Number(select.value)}
  document.querySelectorAll('[data-command]').forEach(el=>el.onclick=busy(async()=>{
    if(el.dataset.command==='VOID'&&!confirm('Deze vraag ongeldig verklaren?'))return;
    await sendCommand(el.dataset.command);
  }));
  document.querySelectorAll('[data-kick]').forEach(el=>el.onclick=busy(async()=>{
    if(confirm('Deelnemer verwijderen?'))await sendCommand('KICK',{playerId:el.dataset.kick});
  }));
  document.querySelectorAll('[data-cue]').forEach(el=>el.onclick=busy(()=>sendCommand('CUE',{action:el.dataset.cue})));
}
async function sendCommand(type,extra={}){
  const payload={type,commandId:crypto.randomUUID(),expectedPhase:state.phase,questionId:state.question?.id??null,seconds:seconds||null,...(['START','NEXT'].includes(type)?{autoOpen}:{}),...extra};
  try{
    const reply=await api('/api/room/'+room+'/command',payload);
    if(!connected&&state&&state.revision<reply.revision)await roomSync.refresh();
  }catch(e){roomSync.refresh();throw e}
}
