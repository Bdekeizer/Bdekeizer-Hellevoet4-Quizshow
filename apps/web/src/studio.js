'use strict';
// The controller always consumes a display snapshot. The Worker authenticates
// each write separately. Ordinary display windows have no command bindings.
const studio=(()=>{
  let active=false, shortTour=false, screen=null, inFlight=null, lastPress=-Infinity, hideHandle;
  let previous='', deferredEnd=null, failed=null, intro=false, remoteStatus='';
  const night=location.pathname.startsWith('/avond');
  const el=id=>document.getElementById(id);
  const extended=()=>!!screen&&!screen.closed;
  const targetScreen=()=>role==='display'&&!active&&location.hash==='#screen'&&window.opener;
  const stamp=()=>[room,state?.phase,state?.question?.id,state?.currentMediaId,state?.trialTurn].join('|');
  async function create(practice,ordinal,short=false){
    const result=await api('/api/host/create',{mode:'individual',studio:true,practice});
    rememberRoom(practice?'practice':'host',result.code);
    if(practice){try{localStorage.setItem('h4-short-room',short?result.code:'')}catch{}}
    if(practice&&ordinal){
      await api('/api/room/'+result.code+'/command',{
        commandId:crypto.randomUUID(),type:'JUMP',ordinal,expectedPhase:'LOBBY',
        questionId:null,autoOpen:true,seconds:null
      });
    }
    await enter(result.code,short);
  }
  async function enter(code,short=false){
    if(!/^[A-F0-9]{10}$/.test(code))throw Error('Ongeldige spelcode.');
    const view=await api('/api/room/'+code+'/snapshot?role=display');
    if(route[0]==='test'&&!view.trial)throw Object.assign(Error('Dit is geen testspel.'),{status:403});
    if(night&&(!view.studio||view.practice||view.trial))throw Object.assign(Error('Dit is geen quizavond.'),{status:403});
    if(!view.studio){
      if(confirm('Dit spel heeft een apart regiescherm met de juiste antwoorden. Staat de tv op een ander scherm?'))startRoom(code,'host');
      return;
    }
    active=true;
    rememberRoom(night?'night':view.trial?'trial':view.practice?'practice':'host',code);
    room=code;
    shortTour=view.practice&&short;
    try{if(view.practice&&localStorage.getItem('h4-short-room')===code)shortTour=true}catch{}
    restoreDuration(view.practice);
    history.replaceState(null,'',night?'/avond/'+code:view.trial?'/test/'+code:'/host?present='+code);
    document.body.classList.add('studio-live');
    startRoom(code,'display');
  }
  function nextClip(){
    if(!state?.studio||state.phase!=='REVEALED')return;
    const n=state.question?.ordinal;
    if(state.trial||shortTour)return ({1:'video1.mp4',30:'41a.mp4',41:'50a.mp4'})[n];
    if(n>=40&&n<=49)return (n+1)+'a.mp4';
    if(n>=5&&n<=7)return 'video'+(n-4)+'.mp4';
  }
  function stop(){
    active=false;clearTimeout(hideHandle);
    if(extended())screen.close();
    screen=null;deferredEnd=null;failed=null;intro=false;
    document.body.classList.remove('studio-live','studio-idle','on-tv');
    el('studioBar')?.remove();el('studioDialog')?.remove();
  }
  function home(){
    stop();roomSync.stop();show.release();stopBoard();
    location.replace(night?'/avond':state?.trial?'/test':'/host');
  }
  // An HTTP acknowledgement can race the live update. Wait for the accepted
  // revision before accepting another keyboard/mouse transition.
  async function submit(payload){
    if(!active||!state||inFlight)return;
    const context=stamp();
    const task={payload,context};
    inFlight=task;failed=null;update();
    try{
      const answer=await api('/api/room/'+room+'/command',payload);
      for(let i=0;i<3&&active&&state?.revision<answer.revision;i++){
        await roomSync.refresh();
        if(state?.revision<answer.revision)await new Promise(resolve=>setTimeout(resolve,140));
      }
      if(active&&state?.revision<answer.revision)throw Error('Wacht op de verbinding.');
    }catch(error){
      if(!active)return;
      if(error.status===403){endSession(error);return}
      await roomSync.refresh();
      if(active&&context===stamp()){
        if(!error.status){
          failed=task;
          showToast('Geen bevestiging. Probeer dezelfde stap opnieuw.');
        }else showToast(error.message);
      }
    }finally{
      if(task===inFlight)inFlight=null;
      if(active&&state){
        update();
        if(deferredEnd){
          const end=deferredEnd;deferredEnd=null;
          if(end.stamp===stamp())finishClip(end);
        }
      }
    }
  }
  function command(type,extra={}){
    if(!state||!active||inFlight)return;
    const data={type,commandId:crypto.randomUUID(),expectedPhase:state.phase,
      questionId:state.question?.id??null,trialTurn:state.trialTurn,seconds:seconds||null,...extra};
    if(['START','NEXT','JUMP'].includes(type))data.autoOpen=true;
    return submit(data);
  }
  function cue(action){return command('CUE',{action})}
  function finishClip(event){
    if(!active||!state||event.stamp!==stamp())return;
    if(inFlight){deferredEnd=event;return}
    if(state.phase==='LOBBY'&&event.kind==='intro'){
      intro=false;command('INTRO_DONE',{currentMediaId:state.currentMediaId});
    }else if(state.phase==='MEDIA'&&state.currentMediaId){
      command('OPEN',{currentMediaId:state.currentMediaId});
    }else if(state.phase==='OUTCOME'&&!state.outcomePlayed){
      command('OUTCOME_PLAYED',{outcomeId:state.outcomeId});
    }
  }
  function mediaEvent(event){
    if(targetScreen())window.opener.postMessage({studioMedia:true,...event},location.origin);
    if(active&&!extended()&&event.ended)finishClip(event);
  }
  window.addEventListener('message',e=>{
    if(!active||!extended()||e.origin!==location.origin||e.source!==screen||!e.data?.studioMedia)return;
    const data=e.data;
    if(data.stamp!==stamp())return;
    remoteStatus=String(data.label||'');
    if(data.ended)finishClip(data);
    update();
  });
  function openScreen(){
    if(extended()){screen.focus();return}
    screen=window.open('/display/'+room+'#screen','_blank','popup,width=1280,height=720');
    if(!screen){showToast('Sta vensters toe of dupliceer je laptopscherm.');return}
    document.body.classList.add('on-tv');
    el('videoSlot')?.querySelector('video')?.pause();
    remoteStatus='Sleep het tv-venster naar het tweede scherm.';
    update();
  }
  function useLaptop(){
    if(extended())screen.close();
    screen=null;remoteStatus='';intro=false;
    document.body.classList.remove('on-tv');
    if(state?.phase==='MEDIA'||state?.phase==='OUTCOME')show.play(true);
    update();
  }
  function step(){
    if(failed?.context===stamp())return {action:'retry',label:'Opnieuw proberen'};
    if(inFlight)return {action:null,label:'Bezig…'};
    if(state.phase==='LOBBY'&&intro)return {action:null,label:'Intro speelt'};
    if(night&&state.phase==='FINISHED')return {action:'home',label:'Terug naar start'};
    if(night&&state.phase==='LOBBY'&&state.introDone&&!state.count)return {action:null,label:'Wacht op de eerste speler'};
    return primaryStep(state,shortTour);
  }
  function advance(){
    const {action:a,ordinal}=step();
    if(!a||performance.now()-lastPress<320)return;
    lastPress=performance.now();
    if(a==='home')return home();
    if(a==='retry')return submit(failed.payload);
    if(a==='JUMP')return command('JUMP',{ordinal});
    if(a==='intro'){
      intro=true;
      return cue('intro');
    }
    return command(a);
  }
  function extendTime(){
    if(!inFlight&&canExtendTime())command('EXTEND');
  }
  function pause(){
    if(inFlight||!state)return;
    if(['OPEN','PAUSED'].includes(state.phase))return command(state.phase==='OPEN'?'PAUSE':'RESUME');
    if(intro||el('videoSlot')?.querySelector('video')){
      const paused=extended()?remoteStatus==='Gepauzeerd':document.querySelector('#videoSlot video')?.paused;
      return cue(paused?'play':'pause');
    }
  }
  function replay(){
    if(!active||inFlight)return;
    if(state.phase==='LOBBY'){intro=true;return cue('intro')}
    if(state.question?.media&&state.phase!=='STANDINGS'||['BREAK','FINISHED'].includes(state.phase))return cue('replay');
  }
  function touch(){
    if(!active)return;
    document.body.classList.remove('studio-idle');
    clearTimeout(hideHandle);
    if(state&&!step().action&&!failed&&!inFlight)
      hideHandle=setTimeout(()=>document.body.classList.add('studio-idle'),4200);
  }
  function initBar(){
    document.body.insertAdjacentHTML('beforeend',
      '<nav id="studioBar" aria-label="Presentatie"><button id="more" aria-haspopup="dialog">••• &nbsp;Meer</button>'+
      '<span id="practiceFlag" hidden>Oefenen</span><span id="liveHint"></span>'+
      '<button id="extendTime" hidden aria-keyshortcuts="T" title="Verleng alleen deze vraag tot 30 seconden (T)">Verleng tot 30 s</button>'+
      '<span class="key-tip">Spatie</span><button id="advance" class="primary" aria-live="polite"></button></nav>'+
      '<dialog id="studioDialog" aria-labelledby="modalHeading"></dialog>');
    el('advance').onclick=()=>{el('advance').blur();advance()};
    el('more').onclick=menu;
    el('extendTime').onclick=extendTime;
    el('studioDialog').onclose=()=>{el('more')?.blur();touch()};
  }
  function breakClock(){
    if(!state?.breakStartedAt||state.phase!=='BREAK')return;
    const remaining=Math.max(0,Math.ceil((state.breakStartedAt+900000-Date.now()-clockOffset)/1000));
    const clock=el('breakRemaining');
    if(clock)clock.textContent=remaining?Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0'):'Tijd voor de tweede helft';
  }
  setInterval(()=>{
    if(state?.phase==='BREAK')breakClock();
    if(active&&screen?.closed)useLaptop();
  },500);
  function update(){
    if(!active||!state)return;
    if(!el('studioBar'))initBar();
    const where=stamp();
    if(previous!==where){
      previous=where;remoteStatus='';failed=null;
      if(state.phase!=='LOBBY'||state.introDone)intro=false;
      el('studioDialog').close();
    }
    const a=step();
    const btn=el('advance');
    const changed=btn.textContent!==a.label;
    if(changed)btn.textContent=a.label;
    btn.disabled=!a.action;
    el('more').disabled=!!inFlight;
    el('extendTime').hidden=!canExtendTime();
    el('extendTime').disabled=!!inFlight;
    if(el('extendVote'))el('extendVote').hidden=!canExtendTime();
    el('practiceFlag').hidden=!state.practice&&!state.trial;
    el('practiceFlag').textContent=state.trial?'Testavond':shortTour?'Korte oefenronde':'Oefenen';
    const video=state.phase==='MEDIA'||state.phase==='OUTCOME';
    el('liveHint').textContent=extended()&&remoteStatus?remoteStatus:
      state.phase==='LOBBY'&&state.trial?'Scan de QR-code of start zonder telefoon':
      state.phase==='LOBBY'?(state.practice?'Oefen zonder deelnemers':state.count+(state.count===1?' speler':' spelers')) :
      state.phase==='OPEN'&&state.deadline&&state.count&&state.voteCount===state.count?'Iedereen heeft gekozen · wijzigen kan nog':
      state.phase==='OPEN'?state.voteCount+' / '+state.count+' antwoorden':video?'R  ·  Herhaal video':
      state.phase==='BREAK'?(state.trial?'Druk op spatie om verder te gaan':'Hierna: voetbalkennis'):state.phase==='FINISHED'?'Eindstand':
      'Vraag '+state.question.ordinal+' / 50';
    el('studioBar').classList.toggle('can-advance',!!a.action);
    if(changed)touch();
    const back=el('endIntro');
    if(back)back.onclick=skipIntro;
    breakClock();
  }
  function skipIntro(){
    intro=false;show.closeIntro();command('INTRO_DONE',{currentMediaId:state.currentMediaId});
  }
  function dialog(title,body){
    const d=el('studioDialog');
    d.innerHTML='<header><h2 id="modalHeading">'+title+'</h2><button id="dismiss" aria-label="Sluiten">×</button></header>'+body;
    el('dismiss').onclick=()=>d.close();
    if(!d.open)d.showModal();
    return d;
  }
  function qr(){
    if(state.practice)return showToast('Dit is een oefensessie zonder spelers.');
    const open=state.phase==='LOBBY';
    dialog(open?'Scan en speel mee':'Opnieuw verbinden',
      '<div class="qr"><img alt="Spelerslink" src="/api/room/'+room+'/qr"></div>'+
      '<p class="qr-note">'+esc(location.host)+'<br>Spelcode <b>'+displayCode(room)+'</b></p>'+
      (open?'':'<p class="muted">Gebruik dezelfde browser als bij het aanmelden. De inschrijving is gesloten.</p>'));
  }
  function menu(){
    if(!active||!state||inFlight)return;
    const phase=state.phase;
    const button=(id,label)=>'<button id="'+id+'">'+label+'</button>';
    const voting=phase==='OPEN'||phase==='PAUSED';
    const video=!!state.question?.media&&phase!=='STANDINGS'||phase==='BREAK'||phase==='FINISHED'||intro;
    const practice=state.practice?
      '<form class="jump"><label for="jumpOrdinal">Oefen vraag</label><input id="jumpOrdinal" type="number" min="1" max="50" required value="'+(state.question?.ordinal||1)+'">'+button('jumpPractice','Ga naar vraag')+'</form>':'';
    const shortcuts=state.trial?'<section class="trial-skip"><h3>Ga naar een testvraag</h3>'+
      '<div>'+[1,6,30,41,50].map(n=>'<button data-trial-jump="'+n+'">'+n+'</button>').join('')+'</div>'+
      '<p>Bij teruggaan speel je vanaf die vraag opnieuw. Eerdere punten blijven staan.</p></section>':'';
    const duration='<label class="choose-time">'+(voting?'Tijd voor volgende vragen':'Antwoordtijd')+
      '<select id="stageDuration">'+durationOptions()+'</select></label>';
    const d=dialog(state.trial?'Testavond':'Presentatie',duration+shortcuts+practice+'<div class="stage-options">'+
      (canExtendTime()?button('extendVote','Verleng deze vraag tot 30 s'):'')+
      (phase==='LOBBY'?(!state.introDone?button('skipIntro','Intro overslaan'):button('restartIntro','Intro opnieuw')):'')+
      (voting?button('pauseVote',phase==='OPEN'?'Pauzeer timer':'Hervat timer')+button('earlyClose','Sluit antwoorden'):'')+
      (video?button('repeatVideo','Herhaal video')+(!voting?button('stopVideo','Pauzeer / speel af'):''):'')+
      (phase==='REVEALED'?button('scoresNow','Toon tussenstand'):'')+
      (['REVEALED','STANDINGS'].includes(phase)?button('breakNow','Bierpauze'):'')+
      (!state.practice?button('showQR',phase==='LOBBY'?'Toon QR-code':'Opnieuw verbinden'):'')+
      button('goFull',document.fullscreenElement?'Verlaat volledig scherm':'Volledig scherm')+
      button('extend',extended()?'Alleen dit venster':'Open apart tv-venster')+
      (phase==='LOBBY'&&!state.practice?button('managePlayers','Deelnemers'):'')+
      (!state.practice?'<a class="stage-link" href="/api/room/'+room+'/results" download>Download scores</a>':'')+
      (phase==='REVEALED'&&!state.result.void?button('cancelQuestion','Vraag ongeldig maken'):'')+
      button('toStudio',night?'Terug naar start':state.trial?'Terug naar de test':'Terug naar Studio')+'</div>'+
      show.tools()+'<p class="shortcuts">Spatie · Verder &nbsp; T · Verleng tot 30 s &nbsp; P · Pauze &nbsp; R · Herhaal &nbsp; Q · QR-code &nbsp; F · Volledig scherm</p>');
    function bind(id,fn){if(el(id))el(id).onclick=()=>{d.close();fn()}}
    d.querySelectorAll('[data-trial-jump]').forEach(button=>button.onclick=()=>{
      d.close();command('JUMP',{ordinal:Number(button.dataset.trialJump)});
    });
    if(state.practice)d.querySelector('form').onsubmit=e=>{
      e.preventDefault();const ordinal=Number(el('jumpOrdinal').value);
      shortTour=false;
      try{localStorage.removeItem('h4-short-room')}catch{}
      d.close();command('JUMP',{ordinal});
    };
    bind('skipIntro',skipIntro);bind('restartIntro',replay);
    bind('extendVote',extendTime);
    bind('pauseVote',pause);bind('earlyClose',()=>command('CLOSE'));
    bind('repeatVideo',replay);bind('stopVideo',pause);
    bind('scoresNow',()=>command('STANDINGS'));bind('breakNow',()=>command('BREAK'));
    bind('showQR',qr);bind('goFull',fullscreen);bind('extend',extended()?useLaptop:openScreen);
    bind('cancelQuestion',()=>{if(confirm('Deze vraag voor alle spelers ongeldig maken?'))command('VOID')});
    bind('toStudio',home);bind('managePlayers',roster);
    el('stageDuration').onchange=e=>setDuration(Number(e.target.value));
    el('mediaFolder').onchange=show.loadReserve;
  }
  async function roster(){
    try{
      const {players}=await api('/api/room/'+room+'/roster');
      if(!active||state.phase!=='LOBBY')return;
      const d=dialog('Deelnemers','<div class="stage-options">'+players.map(p=>'<button data-drop="'+esc(p.id)+'">'+esc(p.name)+' ×</button>').join('')+
        '</div><p class="muted">'+(players.length?'Kies een naam om die te verwijderen.':state.trial?'Er spelen alleen fictieve spelers mee.':'Nog geen deelnemers.')+'</p>'+
        '<div class="stage-options"><button id="copyPlayerLink">Kopieer spelerslink</button>'+
        '<a class="stage-link" href="/join/'+room+'" target="_blank" rel="noopener">Open als speler</a></div>');
      d.querySelectorAll('[data-drop]').forEach(b=>b.onclick=()=>{
        if(confirm('Deze speler uit de lobby verwijderen?')){d.close();command('KICK',{playerId:b.dataset.drop})}
      });
      el('copyPlayerLink').onclick=async()=>{
        const url=location.origin+'/join/'+room;
        try{await navigator.clipboard.writeText(url);el('copyPlayerLink').textContent='Gekopieerd ✓'}catch{prompt('Spelerslink',url)}
      };
    }catch(e){showToast(e.message)}
  }
  function fullscreen(){el('full')?.click();el('full')?.blur()}
  // A mouse click should not make the next Space reactivate a toolbar button.
  document.addEventListener('click',e=>{
    if(active&&e.detail>0&&e.target.closest?.('button')===document.activeElement)
      document.activeElement.blur();
  });
  window.addEventListener('keydown',e=>{
    if(!active||!state||e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
    if(document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select,[contenteditable]'))return;
    const k=e.key.toLowerCase();
    if(![' ','arrowright','p','t','r','q','f','escape'].includes(k))return;
    if(k===' '&&e.target.closest?.('video,button,a,summary')&&e.target.id!=='advance')return;
    e.preventDefault();
    if(e.repeat||inFlight)return;
    touch();
    if(k===' '||k==='arrowright')advance();
    else if(k==='p')pause();
    else if(k==='t')extendTime();
    else if(k==='r')replay();
    else if(k==='q')qr();
    else if(k==='f')fullscreen();
    else menu();
  });
  for(const name of ['pointermove','touchstart','focusin'])
    document.addEventListener(name,touch,{passive:true});
  return {create,enter,update,stop,stamp,nextClip,mediaEvent,replay,extended,get active(){return active}};
})();
