'use strict';
// Shared by the online player and the self-contained presentation.
// A video can start underneath a stationary pointer. Only intentional input
// should reveal the controls, never an initial pointerenter or a media event.
const videoControls=(()=>{
  function clock(seconds){
    if(!Number.isFinite(seconds))return '–:––';
    const whole=Math.max(0,Math.floor(seconds));
    return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0');
  }
  function attach({video,stage,bar,playButton,replayButton,play,replay}){
    const events=new AbortController();
    const listen=(el,name,fn)=>el.addEventListener(name,fn,{signal:events.signal});
    const time=document.createElement('span');
    time.className='video-clock';
    time.setAttribute('aria-label','Afspeeltijd en duur');
    bar.prepend(time);
    bar.classList.add('film-controls');
    stage.classList.add('film-player');
    video.controls=false;
    let timer;
    function hide(){
      clearTimeout(timer);
      stage.classList.remove('controls-active');
    }
    function reveal(){
      clearTimeout(timer);
      stage.classList.add('controls-active');
      timer=setTimeout(hide,2000);
    }
    function required(value){
      stage.classList.toggle('controls-required',value);
    }
    function update(){
      time.textContent=clock(video.currentTime)+' / '+clock(video.duration);
    }
    function label(){
      playButton.textContent=video.paused||video.ended?'Afspelen':'Pauze';
    }
    listen(stage,'pointermove',e=>{
      if(e.pointerType!=='touch'&&(e.movementX||e.movementY))reveal();
    });
    listen(stage,'pointerleave',e=>{if(e.pointerType!=='touch')hide()});
    listen(stage,'pointerdown',e=>{if(!bar.contains(e.target))reveal()});
    listen(playButton,'click',()=>video.paused?play():video.pause());
    listen(replayButton,'click',replay);
    listen(video,'play',()=>{required(false);hide();label()});
    listen(video,'pause',label);
    listen(video,'ended',()=>{hide();label()});
    listen(video,'error',()=>required(true));
    for(const name of ['loadedmetadata','durationchange','timeupdate','seeked'])listen(video,name,update);
    update();label();
    return {reveal,required,hide,dispose(){
      events.abort();hide();required(false);
      time.remove();
      stage.classList.remove('film-player');
      bar.classList.remove('film-controls');
    }};
  }
  return {attach};
})();
