'use strict';
// Only the separate laptop launcher can provide the local rendering bridge.
// The hosted editor never sends a video to the quiz server.
function videoEditor(){
  const link='<a class="inline-link" href="/host">← Terug naar Studio</a>';
  const canRenderHD=()=>typeof window.h4LocalExport==='function';
  const options={
    ai:'Details herstellen met AI en automatische modelkeuze',
    deblock:'Compressieblokjes verminderen',
    stabilize:'Cameratrillingen dempen',
    color:'Kleuren automatisch corrigeren',
    fps60:'Tussenbeelden maken tot 60 fps'
  };
  const checks=Object.entries(options).map(([id,label])=>
    '<label><input id="ve-'+id+'" type="checkbox" checked>'+label+'</label>').join('');
  const command='npm run video -- input.mp4 output.mp4 --recipe instellingen.json';
  const labels={brightness:'Helderheid',contrast:'Contrast',saturation:'Kleur'};
  const sliders=Object.entries(labels).map(([id,label])=>
    '<label>'+label+' <output for="ve-'+id+'"></output><input id="ve-'+id+'" type="range" min="0" max="2" step=".01" value="1"></label>').join('');
  const cropFields=['Links','Boven','Breedte','Hoogte'].map((name,i)=>
    '<label>'+name+'<input type="number" step="1" min="0" id="ve-crop'+i+'"></label>').join('');
  app.innerHTML=shell(`
    <div class="ve-title">
      <h1>Video<span>studio</span></h1>
      <button id="ve-change" hidden>Andere video</button>
    </div>
    <input id="ve-source" type="file" accept="video/*,.mov,.mkv,.avi,.m4v,.webm" hidden>
    <input id="ve-settings" type="file" accept=".json,application/json" hidden>
    <section id="ve-drop">
      <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3">
        <rect x="4" y="12" width="56" height="40" rx="8"/><path d="M26 23v18l15-9z" fill="currentColor"/>
      </svg>
      <h2>Sleep je video hierheen</h2>
      <p>Knip een fragment, verwijder zwarte randen en pas het beeld aan.</p>
      <button class="primary" id="ve-pick">Kies een video</button>
      <small>Je video blijft op dit apparaat. Je origineel blijft intact.</small>
    </section>
    <p id="ve-status" role="status" hidden></p>
    <video id="ve-video" playsinline preload="auto" hidden></video>
    <div id="ve-work" hidden>
      <section>
        <div class="ve-row">
          <div class="ve-info" id="ve-source-info"><strong id="ve-name"></strong><small id="ve-meta"></small></div>
          <strong id="ve-result-info" hidden>Nieuwe video</strong>
          <button id="ve-compare" aria-pressed="false">Bekijk origineel</button>
        </div>
        <div class="ve-screen">
          <canvas id="ve-preview" width="0" height="0" aria-label="Videovoorbeeld"></canvas>
          <video id="ve-result" aria-label="Nieuwe video" playsinline controls hidden></video>
        </div>
        <small id="ve-preview-note" hidden>Het voorbeeld toont je handmatige bewerkingen. De extra verbeteringen zie je na de export.</small>
        <div class="ve-tools" id="ve-playback">
          <div class="ve-row"><button id="ve-play">Afspelen</button><span id="ve-time"></span></div>
          <div class="ve-timeline">
            <input type="range" id="ve-seek" aria-label="Afspeelpositie" min="0" step="0.001" value="0">
          </div>
          <div class="ve-pair">
            <label>Start (sec)<input id="ve-start" min="0" type="number" step="any"></label>
            <label>Einde (sec)<input id="ve-end" min="0" type="number" step="any"></label>
            <button id="ve-in">Start hier</button><button id="ve-out">Eindig hier</button>
          </div>
          <div class="ve-row">
            <label>Snelheid <select id="ve-speed">
              <option value=".5">0,5×</option><option value=".75">0,75×</option>
              <option value="1">1×</option><option value="1.25">1,25×</option>
              <option value="1.5">1,5×</option><option value="2">2×</option>
            </select></label>
            <label><input id="ve-muted" type="checkbox"> Zonder geluid</label>
          </div>
          <button id="ve-import" hidden>Instellingen openen (.json)</button>
        </div>
      </section>
      <aside class="ve-tools">
        <div class="ve-row"><h2>Uitsnede</h2><button class="ve-text" id="ve-uncrop">Hele beeld</button></div>
        <button id="ve-find">Zoek zwarte randen</button>
        <p id="ve-detection" role="status">Stel de uitsnede in pixels in.</p>
        <div class="ve-pair">${cropFields}</div>
        <div class="ve-row ve-divider"><h2>Beeld</h2><button class="ve-text" id="ve-reset">Alles herstellen</button></div>
        <div class="ve-sliders">${sliders}</div>
        <div class="ve-row ve-divider"><h2>Opslaan</h2>
          <select id="ve-height" aria-label="Hoogte van de video">
            <option value="0">Bronhoogte</option><option value="540">540p</option>
            <option value="720">Standaard · 720p</option><option value="1080">Premium · 1080p</option>
            <option value="2160">Ultra · 2160p</option>
          </select>
        </div>
        <small id="ve-summary"></small>
        <div class="ve-hd">
          <label><input id="ve-enhance" type="checkbox" aria-controls="ve-options">
            <span><strong>Extra beeldherstel</strong><small>AI, kleur en beweging per scène</small></span>
          </label>
          <div id="ve-options" hidden>
            <small id="ve-resolution-hint">Kies Premium bij Opslaan voor 1080p.</small>
            ${checks}
            <small>Scèneherkenning en kwaliteitscontrole staan altijd aan.</small>
          </div>
        </div>
        <button class="primary" id="ve-export">Video maken</button>
        <button id="ve-cancel" hidden>Annuleren</button>
        <button id="ve-watch" hidden>Resultaat bekijken</button>
        <a id="ve-save" hidden>Download video</a>
        <p id="ve-progress" role="status"></p>
        <div id="ve-steps" hidden>
          <strong>Maak de MP4 op je laptop</strong>
          <p>Start de lokale Videostudio met <code>npm run video:studio</code>. Kies dezelfde video en klik op <strong>Instellingen openen</strong>. Controleer de uitsnede en kies <strong>Maak HD-video</strong>.</p>
          <details>
            <summary>Met de terminal exporteren</summary>
            <p>Gebruik Node 24, FFmpeg met ffprobe en Python 3.11 of hoger. Installeer de pakketten uit tools/video/hd/requirements.txt. Volg voor de AI-modellen tools/video/hd/MODELS.md.</p>
            <p>Voer dit uit in de projectmap. Vervang de drie bestandsnamen door de paden naar je video, een nieuwe MP4 en de gedownloade instellingen.</p>
            <code>${command}</code>
            <p>Open de nieuwe MP4 via <strong>Andere video</strong> en controleer ook het kwaliteitsrapport.</p>
          </details>
        </div>
        <details id="ve-more">
          <summary>Opslaan via FFmpeg</summary>
          <p>Voor langere video's, hoge resoluties of als je browser geen video kan maken. Download de instellingen, zet die naast je eigen video en voer vanuit de projectmap deze opdracht uit met de juiste bestandsnamen.</p>
          <code>${command}</code>
          <button id="ve-json">Instellingen downloaden</button>
        </details>
      </aside>
    </div>
    <details id="ve-report">
      <summary>Kwaliteitsrapport bekijken</summary>
      <div id="ve-report-result" role="status"></div>
      <p>Na export via de terminal staat het rapport naast de MP4. Je kunt het hier lokaal bekijken.</p>
      <input id="ve-report-file" type="file" accept=".json,application/json" hidden>
      <button id="ve-load-report">Rapport openen (.json)</button>
    </details>`,'ve',link);
  const el=id=>document.getElementById('ve-'+id);
  const video=el('video'),canvas=el('preview'),ctx=canvas.getContext('2d');
  const aspect=ratio=>canvas.parentElement.style.setProperty('--ve-ratio',ratio);
  const controls=[...el('work').querySelectorAll('input, button, select'),el('change'),el('load-report')].filter(x=>x!==el('cancel'));
  const box=[0,1,2,3].map(i=>el('crop'+i));
  const num=id=>Number(el(id).value);
  const full=()=>[0,0,video.videoWidth,video.videoHeight];
  const clock=t=>Math.floor(t/60)+':'+(t%60).toFixed(2).padStart(5,'0').replace('.',',');
  const nativeFilter='filter' in ctx;
  let sourceFile,sourceURL,resultURL,busy=false,original=false,frame=0,cancel,graph;
  let reportVersion=0;
  function status(message=''){
    el('status').textContent=message;
    el('status').hidden=!message;
  }
  function lock(value){
    busy=value;
    controls.forEach(item=>item.disabled=value);
    el('cancel').hidden=!value;
    if(!value)refresh();
  }
  function review(show){
    const result=el('result');
    if(show){
      video.pause();
      result.src=resultURL;
      el('compare').textContent='Terug naar bewerking';
      el('compare').setAttribute('aria-pressed','true');
    }else{
      result.pause();
      result.removeAttribute('src');result.load();
      aspect(canvas.width/canvas.height);
      compare(false);
    }
    el('source-info').hidden=el('preview').hidden=el('playback').hidden=show;
    result.hidden=el('result-info').hidden=!show;
    el('preview-note').hidden=show||!el('enhance').checked;
    el('watch').hidden=show;
    if(show){
      result.scrollIntoView({block:'center'});
      result.play().catch(()=>{}); // Native controls stay available if autoplay is blocked.
    }
  }
  function showDownload(blob,ext){
    resultURL=URL.createObjectURL(blob);
    const download=el('save');
    download.href=resultURL;
    download.download='Hellevoet4-bewerkt.'+ext;
    download.textContent='Download '+ext.toUpperCase()+' · '+(blob.size/1000000).toFixed(1)+' MB';
    download.hidden=el('watch').hidden=false;
  }
  function clearResult(){
    if(!el('result').hidden)review(false);
    if(resultURL)URL.revokeObjectURL(resultURL);
    resultURL=null;
    el('watch').hidden=el('save').hidden=true;
    el('save').removeAttribute('href');
    el('progress').textContent='';
    reportVersion++;
    el('report-result').replaceChildren();
  }
  function showReport(r,imported=false){
    const target=el('report-result');
    target.replaceChildren();
    el('report').open=true;
    const strings=list=>Array.isArray(list)&&list.every(v=>typeof v==='string');
    const positive=n=>Number.isSafeInteger(n)&&n>0;
    if(r?.version!==1||![r.width,r.height,r.frames,r.scenes].every(positive)||r.scenes>r.frames||
       !Number.isFinite(r.fps)||r.fps<=0||!Number.isSafeInteger(r.blackFrames)||r.blackFrames<0||
       r.blackFrames>r.frames||!Number.isFinite(r.clippedPercent)||r.clippedPercent<0||r.clippedPercent>100||
       !strings(r.models)||!strings(r.warnings)){
      target.textContent='Het rapport is ongeldig. Kies het JSON-rapport van de Videostudio.';
      return;
    }
    const line=(tag,text)=>{
      const element=document.createElement(tag);
      element.textContent=text;
      target.append(element);
    };
    const number=n=>n.toLocaleString('nl-NL',{maximumFractionDigits:2});
    line('strong',imported?'Los rapport · controleer of dit bij je video hoort':'Rapport van deze export');
    line('p',r.width+' × '+r.height+' px · '+number(r.fps)+' fps · '+r.frames+' beelden · '+r.scenes+(r.scenes===1?' scène':' scènes'));
    if(r.models.length)line('p','Verwerkt met '+r.models.join(', '));
    if(Number.isSafeInteger(r.stabilizedScenes))line('p','Scènes met stabilisatie · '+r.stabilizedScenes);
    line('p','Zwarte beelden · '+r.blackFrames+(Number.isSafeInteger(r.darkEdges)?'  /  Beelden met donkere randen · '+r.darkEdges:''));
    line('p','Bijna witte of zwarte pixels · '+number(r.clippedPercent)+'%');
    if(!r.warnings.length)line('small','Geen waarschuwingen. Controleer zelf de details van de vraag.');
    for(const text of r.warnings.slice(0,20))line('p','Let op – '+text.slice(0,500));
    if(r.warnings.length>20)line('small','Overige waarschuwingen staan in het rapport.');
  }
  el('load-report').onclick=()=>el('report-file').click();
  el('report-file').onchange=async e=>{
    const file=e.target.files[0];
    e.target.value='';
    if(!file||busy)return;
    const version=++reportVersion;
    let report;
    try{if(file.size<=1024*1024)report=JSON.parse(await file.text())}catch{}
    if(version===reportVersion)showReport(report,true);
  };
  function filter(r){
    return 'brightness('+r.brightness+') contrast('+r.contrast+') saturate('+r.saturation+')';
  }
  function fitsSource([x,y,width,height],start,end){
    return [x,y,width,height].every(Number.isInteger)&&x>=0&&y>=0&&width>=2&&height>=2&&
      x+width<=video.videoWidth&&y+height<=video.videoHeight&&Number.isFinite(start)&&Number.isFinite(end)&&
      start>=0&&end<=video.duration+.0001&&end-start>=.099999;
  }
  function recipe(){
    const [x,y,width,height]=box.map(input=>input.valueAsNumber);
    const start=el('start').valueAsNumber, end=el('end').valueAsNumber;
    if(!fitsSource([x,y,width,height],start,end))return null;
    const crop=x||y||width!==video.videoWidth||height!==video.videoHeight?{x,y,width,height}:null;
    const r={version:1,start,end:end>=video.duration?null:end,crop,brightness:num('brightness'),
      contrast:num('contrast'),saturation:num('saturation'),speed:num('speed'),muted:el('muted').checked,height:num('height')};
    if(el('enhance').checked)r.enhance=Object.fromEntries(Object.keys(options).map(id=>[id,el(id).checked]));
    return r;
  }
  function geometry(r){
    const c=r.crop||{x:0,y:0,width:video.videoWidth,height:video.videoHeight};
    const h=r.height||Math.max(2,2*Math.round(c.height/2));
    return {c,w:Math.max(2,2*Math.round(h*c.width/c.height/2)),h,end:r.end??video.duration};
  }
  function draw(target,c){
    target.drawImage(video,c.x,c.y,c.width,c.height,0,0,target.canvas.width,target.canvas.height);
  }
  function paint(){
    if(video.readyState<2)return;
    const r=recipe();
    if(!r)return;
    const {c}=geometry(original?{...r,crop:null}:r);
    const scale=Math.min(1,1440/c.width,900/c.height);
    const w=Math.max(1,Math.round(c.width*scale)),h=Math.max(1,Math.round(c.height*scale));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;aspect(w/h)}
    const style=original?'none':filter(r);
    if(nativeFilter)ctx.filter=style;else canvas.style.filter=style;
    draw(ctx,c);
    el('seek').value=video.currentTime;
    el('time').textContent=clock(video.currentTime)+' / '+clock(video.duration);
  }
  function loop(){
    paint();
    if(!busy&&video.currentTime>=num('end'))video.pause();
    if(!video.paused)frame=requestAnimationFrame(loop);
  }
  function compare(value){
    original=value;
    el('compare').setAttribute('aria-pressed',String(value));
    el('compare').textContent=value?'Bekijk bewerking':'Bekijk origineel';
    paint();
  }
  function refresh(){
    if(busy||!Number.isFinite(video.duration))return;
    const r=recipe();
    const hd=el('enhance').checked,local=canRenderHD();
    el('import').hidden=!local;
    el('options').hidden=!hd;
    el('preview-note').hidden=!hd||!el('result').hidden;
    el('more').hidden=hd&&!local;
    el('steps').hidden=!hd||local;
    el('export').textContent=!hd?'Video maken':local?'Maak HD-video':'Instellingen downloaden (.json)';
    for(const id of ['play','export','json'])el(id).disabled=!r;
    for(const id of Object.keys(labels))el(id).previousElementSibling.textContent=Math.round(100*num(id))+'%';
    if(!r){
      video.pause();
      el('summary').textContent='Controleer de tijden en uitsnede. Kies minimaal 0,1 seconde binnen de video.';
      return;
    }
    const {w,h,end}=geometry(r);
    el('resolution-hint').hidden=h>=720;
    const timeline=el('seek').parentElement.style;
    timeline.setProperty('--trim-left',100*r.start/video.duration+'%');
    timeline.setProperty('--trim-right',100*(1-end/video.duration)+'%');
    if(w>8192||h>8192||w*h>33554432){
      el('summary').textContent='De uitvoer is te groot. Kies een lagere hoogte of pas de uitsnede aan.';
      el('json').disabled=el('export').disabled=true;
      paint();return;
    }
    video.playbackRate=r.speed;
    video.muted=r.muted;
    el('summary').textContent=w+' × '+h+' px · '+clock((end-r.start)/r.speed)+(r.muted?' · gedempt':'');
    paint();
  }
  function setCrop(values){
    box.forEach((field,i)=>field.value=values[i]);
    el('detection').textContent='Stel de uitsnede in pixels in.';
    clearResult();compare(false);refresh();
  }
  function reset(){
    video.pause();
    video.currentTime=0;
    for(const id of [...Object.keys(labels),'speed'])el(id).value=1;
    el('start').value=0;
    el('end').value=video.duration;
    el('height').value=0;
    el('muted').checked=false;
    el('enhance').checked=false;
    for(const id of Object.keys(options))el(id).checked=true;
    setCrop(full());
  }
  function open(file){
    if(!file||busy)return;
    video.pause();
    clearResult();
    el('work').hidden=true;el('change').hidden=true;el('drop').hidden=false;
    status('Video openen…');
    if(sourceURL)URL.revokeObjectURL(sourceURL);
    sourceFile=file;
    sourceURL=URL.createObjectURL(file);
    el('name').textContent=file.name;
    video.src=sourceURL;
    video.load();
  }
  video.onloadedmetadata=()=>{
    if(!Number.isFinite(video.duration)||!video.duration||!video.videoWidth)return video.onerror();
    status();
    el('seek').max=video.duration;
    el('meta').textContent=video.videoWidth+' × '+video.videoHeight+' px · '+clock(video.duration);
    el('work').hidden=false;el('change').hidden=false;el('drop').hidden=true;
    reset();
  };
  video.onerror=()=>{
    cancel?.();
    status('Dit bestand kan hier niet worden gelezen. Probeer een MP4 met H.264 of gebruik FFmpeg op je laptop.');
    el('work').hidden=true;el('change').hidden=true;el('drop').hidden=false;
  };
  video.onloadeddata=video.onseeked=paint;
  video.onplay=()=>{el('play').textContent='Pauzeren';cancelAnimationFrame(frame);loop()};
  video.onpause=()=>{el('play').textContent='Afspelen';cancelAnimationFrame(frame);paint()};
  el('play').onclick=()=>{
    if(!video.paused)return video.pause();
    if(video.currentTime<num('start')||video.currentTime>=num('end')-.005)video.currentTime=num('start');
    video.play().catch(()=>status('Afspelen is mislukt. Kies een bestand dat deze browser kan openen.'));
  };
  el('seek').oninput=()=>{video.pause();video.currentTime=num('seek')};
  el('watch').onclick=()=>review(true);
  el('result').onloadedmetadata=({target})=>{
    if(!target.hidden&&target.videoHeight)aspect(target.videoWidth/target.videoHeight);
  };
  el('compare').onclick=()=>el('result').hidden?compare(!original):review(false);
  el('reset').onclick=reset;
  el('uncrop').onclick=()=>setCrop(full());
  el('pick').onclick=el('change').onclick=()=>el('source').click();
  el('source').onchange=e=>{open(e.target.files[0]);e.target.value=''};
  const root=app.querySelector('.ve');
  root.ondragover=e=>{e.preventDefault();root.classList.add('ve-drag')};
  root.ondragleave=()=>root.classList.remove('ve-drag');
  root.ondrop=e=>{e.preventDefault();root.classList.remove('ve-drag');open(e.dataTransfer?.files[0])};
  for(const [button,target] of [['in','start'],['out','end']]){
    el(button).onclick=()=>{video.pause();el(target).value=video.currentTime;clearResult();refresh()};
  }
  for(const input of el('work').querySelectorAll('input:not(#ve-seek),select')){
    input.oninput=()=>{
      if(input===el('enhance')&&input.checked&&!num('height'))el('height').value='1080';
      clearResult();compare(false);refresh();
      if(box.includes(input))el('detection').textContent='Handmatige uitsnede in pixels.';
    };
  }
  function saveSettings(r){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));
    a.download='instellingen.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  el('json').onclick=()=>{
    const r=recipe();
    if(r)saveSettings(r);
  };
  // Restore only the exact, browser-editable format. Never silently omit a CLI effect.
  function applySettings(r){
    const fields=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
      Object.keys(obj).length===keys.length&&keys.every(key=>Object.hasOwn(obj,key));
    const colors=Object.keys(labels),effects=Object.keys(options);
    const keys=['version','start','end','crop',...colors,'speed','muted','height'];
    const hd=Object.hasOwn(r,'enhance');
    if(!fields(r,hd?[...keys,'enhance']:keys)||r.version!==1||typeof r.muted!=='boolean')return false;
    if(hd&&(!fields(r.enhance,effects)||effects.some(id=>typeof r.enhance[id]!=='boolean')))return false;
    if(colors.some(id=>!Number.isFinite(r[id])||r[id]<0||r[id]>2||+r[id].toFixed(2)!==r[id]))return false;
    const speed=[...el('speed').options].find(o=>Number(o.value)===r.speed);
    if(!speed||![...el('height').options].some(o=>Number(o.value)===r.height))return false;
    const pixels=['x','y','width','height'];
    if(r.crop!==null&&!fields(r.crop,pixels))return false;
    const area=r.crop?pixels.map(id=>r.crop[id]):full();
    const end=r.end??video.duration;
    if(!fitsSource(area,r.start,end))return false;
    video.pause();
    for(const id of colors)el(id).value=r[id];
    el('start').value=r.start;el('end').value=end;
    el('speed').value=speed.value;el('height').value=r.height;
    el('muted').checked=r.muted;el('enhance').checked=hd;
    for(const id of effects)el(id).checked=hd?r.enhance[id]:true;
    video.currentTime=r.start;
    setCrop(area);
    return true;
  }
  el('import').onclick=()=>el('settings').click();
  el('settings').onchange=async e=>{
    const file=e.target.files[0],source=sourceURL;
    e.target.value='';
    if(!file||busy)return;
    let settings;
    try{if(file.size<=65536)settings=JSON.parse(await file.text())}catch{}
    if(source!==sourceURL||busy)return;
    el('progress').textContent=settings&&applySettings(settings)?
      'Instellingen geladen. Controleer de uitsnede en de tijden.':
      'Controleer of dit bestand uit de Videostudio komt en bij deze video past.';
  };
  el('cancel').onclick=()=>cancel?.();
  function seek(t){
    if(video.currentTime===t&&!video.seeking&&video.readyState>=2)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>done(false),5000);
      const ready=()=>done(true);
      function done(ok){
        clearTimeout(timer);
        video.removeEventListener('seeked',ready);
        if(ok)resolve();else reject(Error('frame'));
      }
      video.addEventListener('seeked',ready);
      video.currentTime=t;
    });
  }
  // Estimate the union of active regions. A short flash or a pan can change
  // the crop, so never discard a varying edge without asking the editor.
  function bounds(probe){
    const {width:w,height:h}=probe.canvas;
    probe.drawImage(video,0,0,w,h);
    const pixels=probe.getImageData(0,0,w,h).data;
    const cols=new Uint16Array(w),rows=new Uint16Array(h);
    for(let i=0;i<w*h;i++){
      const n=i*4;
      if(pixels[n]+pixels[n+1]+pixels[n+2]>65){cols[i%w]++;rows[Math.floor(i/w)]++}
    }
    const column=v=>v>h*.025,row=v=>v>w*.025;
    const a=cols.findIndex(column),b=rows.findIndex(row);
    if(a<0||b<0)return null;
    return [a/w,b/h,(cols.findLastIndex(column)+1)/w,(rows.findLastIndex(row)+1)/h];
  }
  el('find').onclick=async()=>{
    video.pause();
    const previous=video.currentTime;
    const label=el('detection');
    const start=num('start'),end=num('end');
    if(!(start>=0&&end>start&&end<=video.duration)){
      label.textContent='Controleer eerst de begin- en eindtijd.';return;
    }
    let aborted=false;
    cancel=()=>{aborted=true};
    lock(true);
    const scratch=document.createElement('canvas');
    const {videoWidth:w,videoHeight:h}=video;
    const scale=Math.min(1,480/w,360/h);
    scratch.width=Math.max(2,Math.round(w*scale));scratch.height=Math.max(2,Math.round(h*scale));
    const probe=scratch.getContext('2d',{willReadFrequently:true});
    const samples=[];
    try{
      for(let i=0;i<20&&!aborted;i++){
        label.textContent='Beeld controleren… '+(i+1)+' / 20';
        await seek(start+(end-start)*(i+.5)/20);
        const area=bounds(probe);
        if(area)samples.push(area);
      }
      if(aborted){label.textContent='Zoeken afgebroken.';return}
      if(samples.length<4){label.textContent='Te weinig zichtbaar beeld. Kies zelf een uitsnede.';return}
      const edges=[0,1,2,3].map(i=>samples.map(a=>a[i]).sort((a,b)=>a-b));
      const varying=edges.some(col=>col.at(-1)-col[0]>.04);
      const x=Math.floor(w*edges[0][0]),y=Math.floor(h*edges[1][0]);
      const width=Math.ceil(w*edges[2].at(-1))-x,height=Math.ceil(h*edges[3].at(-1))-y;
      if(width<2||height<2||width*height>=w*h*.995){
        label.textContent=varying?'De randen verspringen. Controleer de uitsnede handmatig.':'Geen vaste zwarte randen gevonden.';return;
      }
      setCrop([x,y,width,height]);
      label.textContent=varying?'De randen wisselen. Het voorbeeld houdt extra ruimte vrij. Controleer de hele video.':
        'Voorstel op basis van 20 beelden. Controleer de hoeken voordat je opslaat.';
    }catch{label.textContent='Zoeken mislukt. Vul de uitsnede handmatig in.'}
    finally{video.currentTime=previous;cancel=null;lock(false)}
  };
  function format(){
    if(!window.MediaRecorder?.isTypeSupported||!canvas.captureStream)return;
    return [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4',
      'video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'
    ].find(type=>MediaRecorder.isTypeSupported(type));
  }
  function audioGraph(){
    if(!graph){
      const audio=new AudioContext(),device=audio.createMediaStreamDestination();
      const source=audio.createMediaElementSource(video);
      source.connect(device);source.connect(audio.destination);
      graph={audio,device};
    }
    return graph;
  }
  function fallback(message){
    el('progress').textContent=message+' Gebruik de instellingen met FFmpeg.';
    el('more').open=true;
  }
  async function renderHD(r){
    const controller=new AbortController();
    cancel=()=>{controller.abort();el('progress').textContent='Export stoppen…'};
    video.pause();compare(false);lock(true);
    el('progress').textContent='Scènes verwerken op je laptop… Dit kan enkele minuten duren.';
    try{
      const {blob,report}=await window.h4LocalExport(sourceFile,r,controller.signal);
      if(controller.signal.aborted)return;
      if(!(blob instanceof Blob)||!blob.size)throw Error('Geen bruikbare MP4 ontvangen.');
      showDownload(blob,'mp4');
      showReport(report);
      el('progress').textContent='MP4 klaar. Bekijk de video en het rapport hieronder voordat je hem gebruikt.';
    }catch(error){
      el('progress').textContent='Export mislukt. '+(error?.message?.slice(0,220)||'Controleer je lokale installatie en probeer het opnieuw.');
    }finally{
      if(controller.signal.aborted)el('progress').textContent='Export geannuleerd.';
      cancel=null;lock(false);
    }
  }
  el('export').onclick=async()=>{
    const r=recipe();
    if(!r)return;
    clearResult();
    if(r.enhance){
      if(canRenderHD())return renderHD(r);
      saveSettings(r);
      el('progress').textContent='Gebruik het gedownloade bestand op je laptop om de video te maken.';
      return;
    }
    const {c,w,h,end}=geometry(r);
    const type=format();
    if(!type||(!nativeFilter&&Object.keys(labels).some(key=>r[key]!==1)))
      return fallback('Deze browser kan de bewerking niet opnemen.');
    if(Math.max(w,h)>1920||w*h>1920*1080||(end-r.start)/r.speed>180)
      return fallback('De browser maakt clips tot 3 minuten en maximaal 1920 × 1080 of 1080 × 1920.');
    const output=document.createElement('canvas');
    output.width=w;output.height=h;
    const target=output.getContext('2d');
    if(nativeFilter)target.filter=filter(r);
    video.pause();compare(false);lock(true);
    const previous=video.currentTime;
    let recording,stream,request,watchdog,aborted=false;
    const chunks=[];
    cancel=()=>{aborted=true;if(recording?.state==='recording')recording.stop()};
    try{
      el('progress').textContent='Video voorbereiden…';
      if(!r.muted){
        const {audio}=audioGraph();
        await audio.resume();
        if(audio.state!=='running')throw Error('audio');
      }
      await seek(r.start);
      if(aborted)return;
      draw(target,c);
      stream=output.captureStream(30);
      if(!r.muted){
        const track=graph.device.stream.getAudioTracks()[0];
        if(!track||track.readyState!=='live')throw Error('audio');
        stream.addTrack(track.clone());
      }
      recording=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:Math.max(1500000,w*h*4)});
      await new Promise((resolve,reject)=>{
        recording.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)};
        recording.onerror=()=>reject(Error('recording'));
        recording.onstop=resolve;
        recording.start(1000);
        watchdog=setTimeout(()=>reject(Error('timeout')),((end-r.start)/r.speed+15)*1000);
        function render(){
          if(recording.state!=='recording')return;
          if(document.hidden)return reject(Error('hidden'));
          draw(target,c);
          const pct=Math.min(100,Math.round(100*(video.currentTime-r.start)/(end-r.start)));
          el('progress').textContent='Video maken… '+pct+'%. Laat dit tabblad open.';
          if(video.ended||video.currentTime>=end){video.pause();recording.stop()}
          else request=requestAnimationFrame(render);
        }
        video.play().then(render,reject);
      });
      if(aborted)return;
      const blob=new Blob(chunks,{type:recording.mimeType});
      if(!blob.size)throw Error('empty');
      showDownload(blob,type.startsWith('video/mp4')?'mp4':'webm');
      el('progress').textContent='Controleer beeld en geluid vóór gebruik. De quiz blijft ongewijzigd.';
    }catch{fallback('De opname is niet gelukt.')}
    finally{
      clearTimeout(watchdog);cancelAnimationFrame(request);
      if(recording?.state==='recording')recording.stop();
      stream?.getTracks().forEach(track=>track.stop());
      video.pause();video.currentTime=previous;
      if(aborted)el('progress').textContent='Opname geannuleerd.';
      cancel=null;lock(false);
    }
  };
}
