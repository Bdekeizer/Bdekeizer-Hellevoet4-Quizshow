'use strict';
// Measured right edge in the original 950 × 250 strips. Each cut starts at
// the given zero-based frame. Both panels in video3 contain an active image.
const framing = (() => {
  const layouts = new Map([
    ['video1.mp4',{fps:30000/1001, cuts:[
      [0,458],[20,726],[35,451],[58,488],[112,458]
    ]}],
    ['video2.mp4',{fps:24000/1001, cuts:[
      [0,449],[11,678],[21,449],[33,540],[44,471],[53,444],[67,490],
      [81,449],[120,491],[132,459],[142,449],[151,476],[160,449],
      [173,496],[190,449],[218,547],[231,609],[246,449],[268,458],
      [285,449],[299,468],[313,466],[326,830],[339,509],[352,460],
      [367,454],[385,449]
    ]}],
    ['video3.mp4',{fps:60,cuts:[[0,950]]}]
  ]);
  function widthAt(name,seconds,exact=false){
    const layout=layouts.get(name);
    if(!layout)return null;
    const time=Math.max(0,seconds || 0)*layout.fps;
    const frame=exact ? Math.round(time) : Math.floor(time+.001);
    return layout.cuts.findLast(([start])=>frame>=start)[1];
  }
  function create(name,video){
    if(!layouts.has(name))return null;
    const frame=document.createElement('div');
    frame.className='clip-frame';
    frame.append(video);
    let active=0,callback,disposed=false;
    const clock=typeof video.requestVideoFrameCallback==='function';
    function fit(){
      const width=Math.min(frame.clientWidth,frame.clientHeight*active);
      if(!width)return;
      video.style.width=width+'px';
      video.style.height=width/active+'px';
    }
    function sync(seconds,exact=false){
      const {videoWidth:w,videoHeight:h}=video;
      const strip=!w || (w===950 && h===250);
      const ratio=strip ? widthAt(name,seconds,exact)/250 : w/h;
      if(ratio===active)return;
      active=ratio;
      // The frame stays still while the picture adapts at cuts.
      frame.style.setProperty('--shot-ratio',strip ? widthAt(name,0)/250 : ratio);
      fit();
    }
    function tick(_,info){
      if(disposed)return;
      sync(info?.mediaTime ?? video.currentTime,!!info);
      if(clock)callback=video.requestVideoFrameCallback(tick);
      else if(!video.paused)callback=requestAnimationFrame(tick);
    }
    function start(){
      if(!clock)cancelAnimationFrame(callback);
      if(!clock || callback===undefined)tick();
    }
    const observer=new ResizeObserver(fit);
    observer.observe(frame);
    const update=()=>sync(video.currentTime);
    const events=['loadedmetadata','loadeddata','seeked','ended'];
    events.forEach(e=>video.addEventListener(e,update));
    video.addEventListener('play',start);
    start();
    return {frame,dispose(){
      disposed=true;
      observer.disconnect();
      events.forEach(e=>video.removeEventListener(e,update));
      video.removeEventListener('play',start);
      if(clock)video.cancelVideoFrameCallback(callback);
      else cancelAnimationFrame(callback);
    }};
  }
  return {create,widthAt};
})();
