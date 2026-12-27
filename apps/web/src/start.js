'use strict';
function matchnight(content){
  if(!document.querySelector('link[href="/pitch.css"]')){
    const link=document.createElement('link');link.rel='stylesheet';link.href='/pitch.css';document.head.append(link);
  }
  app.innerHTML=shell('<section class="hero entry">'+content+'</section>','matchnight');
}
// Keep leading zeroes, accept pasted spacing and allow existing A–F codes.
function roomCode(value){
  const code=value.replace(/\s/g,'').toUpperCase();
  return /^[A-F0-9]{10}$/.test(code)?code:'';
}
function landing(){
  matchnight('<p class="eyebrow">De grote voetbalkampquiz</p>'+
    '<h1>Quiz<span class="accent">show</span></h1><p class="subtext">50 vragen. Vier rondes. Eén kampioen.</p>'+
    '<div id="previous"></div><form class="form" id="joinForm"><label for="code">Spelcode van het tv-scherm</label>'+
    '<div class="code-row"><input id="code" maxlength="20" inputmode="numeric" enterkeyhint="go" autocomplete="off" spellcheck="false" placeholder="10 cijfers" required>'+
    '<button class="primary">Doe mee <span aria-hidden="true">→</span></button></div></form>'+
    '<a class="small" href="/host">Quizavond presenteren</a>');
  document.querySelector('#joinForm').onsubmit=e=>{
    e.preventDefault();
    const code=roomCode(document.querySelector('#code').value);
    if(!code)return showToast('Vul de 10 cijfers van het grote scherm in.');
    location.href='/join/'+code;
  };
  const code=savedRoom('player');
  if(code)api('/api/room/'+code+'/snapshot?role=player').then(s=>{
    document.querySelector('#previous').innerHTML='<a href="/play/'+code+'">'+
      (s.phase==='FINISHED'?'Bekijk de eindstand':'Verder als '+esc(s.ownName))+' →</a>';
  }).catch(e=>{if(terminalError(e))rememberRoom('player','')});
}
function login(){
  matchnight('<p class="eyebrow">Quizmaster</p><h1>Af<span class="accent">trap</span></h1>'+
    '<form id="loginForm" class="form"><label for="pw">Quizmasterwachtwoord</label>'+
    '<input id="pw" type="password" autocomplete="current-password" required>'+
    '<button class="primary">Inloggen</button></form><a class="small" href="/">Terug naar start</a>');
  document.querySelector('#loginForm').onsubmit=busy(async()=>{
    await api('/api/login',{password:document.querySelector('#pw').value});
    if(route[0]==='video')return videoEditor();
    await hostHome();
  });
}
async function launch(){
  const [page,code]=route;
  if(page==='video')return (await api('/api/host/session')).authenticated ? videoEditor() : login();
  if(page==='test')return trial.launch(code);
  if(page==='avond')return quizNight.launch(code);
  if(page==='host')return hostHome();
  if(page==='join'){
    try{
      await api('/api/room/'+code+'/snapshot?role=player');
      location.replace('/play/'+code);
    }catch(error){
      if(error.status===403)return joinPage(code);
      if(terminalError(error)){role='play';room=code;return endSession(error)}
      throw error;
    }
    return;
  }
  if(page==='display'&&location.hash.startsWith('#pair=')){
    const token=new URLSearchParams(location.hash.slice(1)).get('pair');
    history.replaceState(null,'',location.pathname);
    try{await api('/api/room/'+code+'/claim',{token})}
    catch(error){role='display';room=code;return endSession(error)}
  }
  if(page==='play'||page==='display')return startRoom(code,page);
  landing();
}
