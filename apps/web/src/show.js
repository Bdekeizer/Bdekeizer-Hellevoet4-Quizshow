'use strict';
// Local MP4s may override the online edition only when the file hash matches.
// All public requests go through the active room and the server's phase check.
const show = (() => {
  const local = new Map();
  const element = id => document.getElementById(id);
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let previousCue=null, current=null, reserveText='Online afspelen', importId=0;
  const url = file => '/api/room/'+room+'/media/'+file;
  const clipVariant = name => role==='play' && /^\d\d[ab]/.test(name) ? 's-'+name : name;
  // A failed smaller online fallback must retry the full-size reserve first.
  const originalClip = name => name.replace(/^s-(?=\d\d[ab]\.mp4$)/,'');
  const groupPhotos=[0,13,1,7,0,13,1,0];
  const photo = (n,cls='') => '<img class="team-photo '+cls+'" alt="Hellevoet 4" src="'+url('team'+n+'.webp')+'">';
  function still(n,after=false){
    if(n===1&&!after)return 14;
    if(n>=41)return 12;
    if(after)return [1,2,9,3,4,0,5,6,8,7,13,10,11,12][(n-1)%14];
    return groupPhotos[(n-1)%groupPhotos.length];
  }
  // Only a manually selected and verified local reserve can be decoded early.
  // Never query future online URLs. The room prepares those on the server.
  let queued=null;
  function cancelPreload(){
    if(!queued)return;
    const {video,objectURL}=queued;
    queued=null;
    video.removeAttribute('src');video.load();
    URL.revokeObjectURL(objectURL);
  }
  function prepareReserve(){
    const name=studio.nextClip();
    const file=local.get(name);
    if(queued&&queued.file===file&&queued.room===room)return;
    cancelPreload();
    if(!file||role!=='display'||studio.extended())return;
    const video=document.createElement('video');
    const objectURL=URL.createObjectURL(file);
    queued={name,room,file,video,objectURL};
    video.muted=true;video.playsInline=true;video.preload='auto';video.src=objectURL;
  }
  async function loadReserve(event){
    const id=++importId;
    const files=[...event.target.files];
    try{
      const expected=await api('/api/room/'+room+'/media-manifest');
      const count=Object.keys(expected).length;
      const verified=new Map();
      for(const file of files){
        const name=file.name.toLowerCase(), target=expected[name];
        if(!target||target.size!==file.size)continue;
        const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
        if(id!==importId)return;
        if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')===target.sha)verified.set(name,file);
      }
      if(id!==importId)return;
      local.clear();for(const [name,file] of verified)local.set(name,file);
      prepareReserve();
      reserveText=local.size+' / '+count+' lokaal gecontroleerd'+(local.size<count?' · overige online':'');
      if(element('fileList'))element('fileList').textContent=reserveText;
      if(current?.failed)mount(originalClip(current.name),true);
    }catch{showToast('Lokale controle mislukt. De online versie blijft beschikbaar.')}
  }
  function report(message){
    if(role==='display'&&state?.studio)studio.mediaEvent({label:message,stamp:studio.stamp()});
    if(element('mediaStatus'))element('mediaStatus').textContent=message;
    if(role==='display')bc?.postMessage({type:'status',label:message,id:state.question?.id,phase:state.phase});
  }
  function release(){
    const old=current;current=null;
    if(!old)return;
    old.dispose?.();
    old.video.pause();old.video.removeAttribute('src');old.video.load();
    if(old.objectURL)URL.revokeObjectURL(old.objectURL);
    if(old.stage.isConnected){old.stage.replaceChildren();old.stage.hidden=true}
  }
  async function play(restart=false){
    const item=current;
    if(!item)return;
    if(item.failed)return mount(originalClip(item.name),true);
    const v=item.video;
    if(restart||v.ended)v.currentTime=0;
    try{await v.play()}catch(e){
      if(current!==item||e.name==='AbortError')return;
      if(e.name==='NotAllowedError'&&item.name==='intro.mp4'){
        item.unlock.hidden=false;
        report('Start de intro op de tv om geluid toe te staan.');
      }else{
        item.controls.required(true);
        report('Druk op afspelen op dit scherm.');
      }
    }
  }
  function mount(name,autoplay=false,preferOnline=false){
    const stage=element('videoSlot');
    if(!stage)return;
    if(!name){release();stage.hidden=true;return}
    if(current?.stage===stage && current.name===name&&!current.failed&&!preferOnline)return;
    release();stage.hidden=false;
    stage.className='screen-video';
    const file=!preferOnline&&local.get(name);
    const reuse=queued&&queued.name===name&&file===queued.file&&queued.room===room&&!queued.video.error;
    const v=reuse?queued.video:document.createElement('video');
    const objectURL=reuse?queued.objectURL:file?URL.createObjectURL(file):null;
    if(reuse)queued=null;
    else cancelPreload();
    v.className='video';v.controls=false;v.playsInline=true;v.preload=role==='play'?'metadata':'auto';
    v.muted=name!=='intro.mp4';
    v.loop=name==='kamp.mp4'&&!reduceMotion();
    v.setAttribute('aria-label',name==='intro.mp4'?'Don en Ad':name==='kamp.mp4'?'Kampfilm':name.endsWith('b.mp4')?'VAR-afloop':name.endsWith('a.mp4')?'VAR-aanloop':'Kijkfragment');
    const item=current={stage,video:v,name,stamp:studio.stamp(),objectURL,failed:false};
    const footer=document.createElement('div');footer.className='video-actions';
    footer.innerHTML='<span id="mediaStatus" role="status">Laden…</span><button type="button" class="mini" id="replay">Opnieuw</button>';
    const unlock=document.createElement('button');
    unlock.id='startSound';unlock.className='primary';unlock.hidden=true;
    unlock.textContent='Start intro met geluid';
    unlock.onclick=()=>{v.muted=false;play()};
    item.unlock=unlock;
    const shot=framing.create(name,v);
    stage.replaceChildren(shot?.frame||v,footer,unlock);
    const skip=stage.closest('#introLayer')?.querySelector('#endIntro');
    const playButton=document.createElement('button');
    playButton.type='button';playButton.className='mini';playButton.id='clipPlay';
    footer.insertBefore(playButton,element('replay'));
    if(skip){skip.classList.add('mini');footer.append(skip)}
    item.controls=videoControls.attach({
      video:v,stage,bar:footer,playButton,replayButton:element('replay'),
      play:()=>play(),replay:()=>studio.active?studio.replay():play(true)
    });
    item.dispose=()=>{
      item.controls.dispose();
      if(skip)stage.after(skip);
      shot?.dispose();
      item.disposeFocus?.();
    };
    const presenter=role==='display'&&!!stage.closest('.question-view');
    if(shot||presenter){
      stage.classList.add('clip-player');
      const zoom=document.createElement('button'),back=document.createElement('button');
      back.type='button';back.id='clipBack';back.textContent='Terug';back.className='mini';back.hidden=true;
      zoom.type='button';zoom.className='mini';zoom.id='clipZoom';zoom.textContent='Vergroot';
      zoom.setAttribute('aria-expanded','false');
      footer.append(zoom,back);
      let dismissed=false,viewPhase=state?.phase;
      function mode(value){
        const large=value==='large',focus=value==='focus';
        stage.classList.toggle('clip-large',large);
        stage.classList.toggle('clip-focus',focus);
        document.body.classList.toggle('cinema',large||focus);
        back.hidden=!focus;zoom.hidden=focus;
        zoom.textContent=large?'Verklein':'Vergroot';
        zoom.setAttribute('aria-expanded',String(large));
      }
      function shrink(){
        dismissed=true;mode('normal');
        if(document.activeElement===zoom)zoom.blur();
      }
      function escape(e){
        if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&
           stage.matches('.clip-large,.clip-focus')){
          e.stopImmediatePropagation();shrink();
        }
      }
      function stopFocus(){
        if(stage.classList.contains('clip-focus'))mode('normal');
      }
      item.syncFocus=()=>{
        if(viewPhase!==state?.phase||studio.extended())mode('normal');
        viewPhase=state?.phase;
      };
      window.addEventListener('keydown',escape,true);
      zoom.onclick=()=>stage.classList.contains('clip-large')?shrink():mode('large');
      back.onclick=shrink;
      function focusClip(){
        if(!dismissed&&presenter&&stage.closest('.watching')&&!studio.extended()&&
           !stage.classList.contains('clip-large'))mode('focus');
      }
      // Reserve the whole screen before decoding the first frame, also during buffering.
      if(autoplay)focusClip();
      on('playing',focusClip);
      on('pause',()=>{dismissed=false;stopFocus()});
      on('ended',()=>mode('normal'));
      on('error',()=>mode('normal'));
      item.disposeFocus=()=>{
        window.removeEventListener('keydown',escape,true);
        mode('normal');
      };
    }
    if(stage.matches('.clip-focus,#introLayer #videoSlot')){
      stage.tabIndex=-1;
      stage.focus({preventScroll:true});
    }
    function on(type,action){v.addEventListener(type,()=>{if(current===item)action()})}
    on('loadedmetadata',()=>{if(unlock.hidden)report('Klaar')});
    on('playing',()=>{unlock.hidden=true;item.controls.required(false);report('Speelt af')});
    on('waiting',()=>report('Beeld laden…'));
    on('pause',()=>{if(!v.ended&&!item.failed)report('Gepauzeerd')});
    on('ended',()=>{
      report('Fragment afgelopen');
      if(role==='display'&&state?.studio)
        studio.mediaEvent({ended:true,kind:name==='intro.mp4'?'intro':'clip',stamp:item.stamp});
      if(name==='intro.mp4')closeIntro();
    });
    on('error',()=>{
      if(file)return mount(name,autoplay,true);
      if(role==='display'&&!preferOnline&&/^[45]\d[ab]/.test(name))return mount('s-'+name,autoplay,true);
      unlock.hidden=true;item.failed=true;report('Laden mislukt. Probeer opnieuw.');
      element('mediaStatus').classList.add('clip-error');
      element('replay').textContent='Opnieuw laden';
    });
    if(!reuse)v.src=item.objectURL||url(clipVariant(name));
    if(autoplay&&!studio.extended())play();
  }
  function closeIntro(){
    release();
    if(element('introLayer'))element('introLayer').hidden=true;
  }
  function syncFocus(){current?.syncFocus?.()}
  function cue(){
    prepareReserve();
    if(state.studio&&state.introDone&&element('introLayer')&&!element('introLayer').hidden)closeIntro();
    if(studio.extended())return;
    const event=state.cue;
    if(!event||event.id===previousCue||role!=='display')return;
    previousCue=event.id;
    if(state.serverNow-event.at>15000||event.phase!==state.phase||event.questionId!==(state.question?.id??null))return;
    if(event.action==='intro'&&state.phase==='LOBBY'){
      element('introLayer').hidden=false;
      if(current?.name==='intro.mp4')play(true);else mount('intro.mp4',true);
    }
    if(event.action==='stop'&&state.phase==='LOBBY')closeIntro();
    if(event.action==='play')play();
    if(event.action==='replay'){if(current)current.stamp=studio.stamp();play(true)}
    if(event.action==='pause')current?.video.pause();
  }
  function tools(){
    return '<details class="media-tools"><summary>Lokale reserve</summary><label>Controleer de uitgepakte mediamap<input id="mediaFolder" type="file" webkitdirectory multiple></label><p id="fileList">'+esc(reserveText)+'</p></details>';
  }
  function bindTools(){
    if(element('mediaFolder'))element('mediaFolder').onchange=loadReserve;
    if(element('full'))element('full').onclick=async()=>{
      try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
      catch{showToast('Gebruik de schermvullende modus van je browser.')}
    };
    if(element('endIntro'))element('endIntro').onclick=closeIntro;
  }
  function controls(){
    const lobby=state.phase==='LOBBY';
    if(!lobby&&!state.question?.media&&!['BREAK','FINISHED'].includes(state.phase)||state.phase==='STANDINGS')return '';
    const button=(name,label,attr='')=>'<button data-cue="'+name+'" '+attr+'>'+label+'</button>';
    return '<div class="cue-controls"><h3>Video op tv</h3><div class="actions">'+
      (lobby?button('intro','Start intro','id="playIntro"')+button('stop','Terug naar QR'):'')+
      button('play','Afspelen','id="playMedia"')+button('pause','Pauzeer video','id="pauseMedia"')+
      (!lobby?button('replay','Opnieuw'):'')+'</div><small id="tvStatus" aria-live="polite"></small></div>';
  }
  window.addEventListener('pagehide',cancelPreload);
  return {mount,release,cancelPreload,syncFocus,cue,photo,still,tools,bindTools,controls,reduceMotion,play,closeIntro,loadReserve};
})();
