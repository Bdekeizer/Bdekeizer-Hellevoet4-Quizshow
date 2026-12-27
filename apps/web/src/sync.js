'use strict';
// A code is a navigation hint. Only a signed session or the player's cookie
// authorizes the snapshot, including on a second visit via the QR code.
const savedRoom = type => {
  try {
    const code=localStorage.getItem('h4-'+type+'-room');
    if(/^[A-F0-9]{10}$/.test(code))return code;
  }catch{}
  return '';
};
function rememberRoom(type,code){
  try{localStorage.setItem('h4-'+type+'-room',code)}catch{}
}
async function api(url,body){
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),9000);
  try{
    const options=body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
    const res=await fetch(url,{...options,signal:abort.signal,cache:'no-store'});
    if(!res.ok){
      const {error}=await res.json().catch(()=>({}));
      throw Object.assign(Error(errorText[error]||'Verzoek mislukt. Probeer opnieuw.'),{status:res.status,code:error});
    }
    return await res.json();
  }catch(e){
    if(e.status)throw e;
    throw Error('Verbinding onderbroken. Probeer opnieuw.');
  }finally{clearTimeout(timer)}
}
const terminalError=e=>[403,404,410].includes(e.status);
const roomSync=(()=>{
  let epoch=0,active=false,polling=null,pollTimer,waitTimer,retryTimer,heartbeat,lastMessage=0,lastSync=0;
  const path=endpoint=>'/api/room/'+room+'/'+endpoint+'?role='+(role==='play'?'player':role);
  function stop(){
    show.cancelPreload();
    ++epoch;active=false;connected=false;polling=null;lastSync=0;
    clearTimeout(waitTimer);clearTimeout(retryTimer);clearTimeout(pollTimer);clearInterval(heartbeat);
    const old=ws;ws=null;old?.close();
    bc?.close();bc=null;
  }
  function apply(next){
    if(next.code!==room||state&&next.revision<state.revision)return;
    // A snapshot sent before the vote acknowledgement may arrive afterwards.
    if(role==='play'&&state?.ownVote&&state.question?.id===next.question?.id&&state.trialTurn===next.trialTurn&&!next.ownVote)
      next.ownVote=state.ownVote;
    clockOffset=next.serverNow-Date.now();
    state=next;lastSync=Date.now();
    if(role==='play')rememberRoom(state.trial?'trial-player':'player',room);
    if(role==='host'&&!state.trial)rememberRoom('host',room);
    render();
  }
  function refresh(){
    if(!active)return;
    if(polling)return polling;
    clearTimeout(pollTimer);
    const stamp=epoch;
    polling=api(path('snapshot')).then(next=>{
      if(stamp===epoch)apply(next);
    }).catch(e=>{
      if(stamp!==epoch)return;
      if(terminalError(e))return endSession(e);
      lastSync=0;updateConnection();
    }).finally(()=>{
      if(stamp!==epoch)return;
      polling=null;
      if(!connected)pollTimer=setTimeout(refresh,2000);
    });
    return polling;
  }
  function reconnect(local){
    if(!active||local!==ws)return;
    ws=null;connected=false;local?.close();
    clearTimeout(waitTimer);clearTimeout(retryTimer);
    updateConnection();
    if(!polling&&Date.now()-lastSync>1800)refresh();
    else if(!polling){clearTimeout(pollTimer);pollTimer=setTimeout(refresh,1800)}
    retryTimer=setTimeout(connect,retry+Math.random()*350);
    retry=Math.min(12000,retry*1.8);
  }
  function connect(){
    if(!active)return;
    clearTimeout(waitTimer);clearTimeout(retryTimer);
    const old=ws;ws=null;old?.close();connected=false;
    const url=new URL(path('ws'),location.origin);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    try{ws=new WebSocket(url)}catch{return reconnect(null)}
    const local=ws;
    waitTimer=setTimeout(()=>reconnect(local),6000);
    local.onmessage=event=>{
      if(ws!==local)return;
      lastMessage=Date.now();
      if(event.data==='pong')return;
      let next;
      try{next=JSON.parse(event.data)}catch{return reconnect(local)}
      clearTimeout(waitTimer);clearTimeout(pollTimer);
      connected=true;retry=700;apply(next);updateConnection();
    };
    local.onclose=()=>reconnect(local);
    local.onerror=()=>reconnect(local);
  }
  function wake(){
    if(active){refresh();connect();updateConnection()}
  }
  window.addEventListener('online',wake);
  window.addEventListener('offline',()=>{lastSync=0;if(active)reconnect(ws)});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&active) {
    refresh();
    if(!connected||Date.now()-lastMessage>12000)connect();
  }});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  function start(){
    active=true;retry=700;refresh();connect();
    heartbeat=setInterval(()=>{
      if(!connected||document.hidden)return;
      if(Date.now()-lastMessage>25000)return reconnect(ws);
      if(ws?.readyState===WebSocket.OPEN)ws.send('ping');
    },10000);
  }
  const label=()=>connected?'● Verbonden':Date.now()-lastSync<6000?'● Via reserveverbinding':'○ Opnieuw verbinden';
  return {start,stop,wake,refresh,label};
})();
function updateConnection(){
  const el=document.querySelector('#connection');
  if(!el)return;
  el.textContent=roomSync.label();el.classList.toggle('status-online',connected);
  el.disabled=connected;el.onclick=roomSync.wake;
  el.title=connected?'Live verbonden':'Tik om opnieuw te verbinden';
}
function endSession(error){
  if(studio.active){
    studio.stop();
    if(route[0]==='avond'){location.replace('/avond');return}
    if(route[0]==='test'||state?.trial){location.replace('/test');return}
    if(error.status===403){location.replace('/host');return}
  }
  roomSync.stop();show.release();stopBoard();state=null;
  document.querySelector('#pairDialog')?.remove();
  const type=role==='play'?'player':role;
  if(savedRoom(type)===room)rememberRoom(type,'');
  const message=error.code==='NOT_AUTHORIZED'
    ?role==='play'?'Je deelname is beëindigd. Vraag de quizmaster of je opnieuw kunt meedoen.'
    :role==='host'?'Log opnieuw in om dit spel te bedienen.':'Vraag de quizmaster om een nieuwe tv-link.'
    :error.message;
  app.innerHTML=shell('<section class="hero" id="sessionEnd"><h1>Sessie gestopt</h1><p class="subtext">'+esc(message)+
    '</p><a class="inline-link" href="'+(role==='host'?'/host':'/')+'">'+(role==='host'?'Naar quizmaster':'Terug naar start')+'</a></section>');
}
function startRoom(code,r){
  roomSync.stop();role=r;room=code;state=null;renderKey='';
  bc=typeof BroadcastChannel==='function'?new BroadcastChannel('h4-'+code):null;
  if(bc)bc.onmessage=({data})=>{
    const target=document.querySelector('#tvStatus');
    if(role==='host'&&target&&data.type==='status'&&data.id===state?.question?.id&&data.phase===state?.phase)target.textContent=data.label;
  };
  app.innerHTML=shell('<section class="hero"><h1>Verbinden…</h1><button id="retry">Opnieuw proberen</button></section>',r==='play'?'play':'',status());
  document.querySelector('#retry').onclick=roomSync.wake;
  roomSync.start();
}
