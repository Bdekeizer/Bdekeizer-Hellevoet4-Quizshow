'use strict';
// This file is served by the loopback launcher only. The hosted editor has no bridge.
const app=document.getElementById('app');
function shell(content,cls){
  return '<div class="app '+cls+'"><header class="top">'+
    '<div class="brand"><div class="crest">H4</div><div>HELLEVOET 4<div class="small muted">MALMEDY 2027</div></div></div>'+
    '<span class="badge status-online">Op deze laptop</span></header><div class="rule"></div>'+content+'</div>';
}
(function init(){
  const key='h4-local-export';
  const fragment=location.hash.slice(1);
  if(fragment)history.replaceState(null,'','/');
  let token=fragment;
  try{
    if(fragment)sessionStorage.setItem(key,fragment);
    else token=sessionStorage.getItem(key);
  }catch{/* Private browser sessions can disable storage. */}
  if(!/^[a-zA-Z0-9_-]{43}$/.test(token||'')){
    app.className='app';
    app.textContent='Open de volledige privékoppeling uit de terminal om deze Videostudio te gebruiken.';
    return;
  }
  window.h4LocalExport=async(file,recipe,signal)=>{
    if(!file.size||file.size>512*1024**2)throw Error('Kies een video tot 512 MiB of exporteer via de terminal.');
    const response=await fetch('/export',{
      method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',signal,body:file,
      headers:{'Content-Type':'application/octet-stream','X-H4-Recipe':JSON.stringify(recipe),'X-H4-Token':token}
    }).catch(()=>{throw Error('Controleer of de lokale Videostudio nog draait.')});
    if(!response.ok)throw Error(await response.text());
    try{
      const data=Uint8Array.from(atob(response.headers.get('X-H4-Report')),c=>c.charCodeAt(0));
      const report=JSON.parse(new TextDecoder().decode(data));
      return {blob:await response.blob(),report};
    }catch{throw Error('De video of het rapport is onvolledig ontvangen. Probeer opnieuw.')}
  };
  videoEditor();
})();
