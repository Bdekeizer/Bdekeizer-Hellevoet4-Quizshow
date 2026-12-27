'use strict';

// The private link allows starting new shows. The browser cookie for an
// individual show is the only credential a presenter needs to resume it.
const quizNight=(()=>{
  function page(html){
    matchnight(html);
    app.querySelector('.matchnight').classList.add('trial-home','night-home');
  }
  function unavailable(){
    page('<p class="eyebrow">Quizavond</p><h1>Privé<span class="accent">link</span></h1>'+
      '<p class="subtext">Open de volledige presentatielink op de laptop. Is de link verlopen? Vraag een nieuwe aan de beheerder.</p>'+
      '<a class="small" href="/">Meespelen met een spelcode</a>');
  }
  async function recent(){
    const code=savedRoom('night');
    if(!code)return;
    try{
      const view=await api('/api/room/'+code+'/snapshot?role=display');
      if(view.studio&&!view.trial&&!view.practice)return view;
    }catch(error){
      if(!terminalError(error))throw error;
      if(savedRoom('night')===code)rememberRoom('night','');
    }
  }
  function ready(allowed,last){
    const finished=last?.phase==='FINISHED';
    const label=finished?'Bekijk eindstand':last?.question?'Hervat bij vraag '+last.question.ordinal:'Hervat lobby';
    page(`<p class="eyebrow">50 vragen · 4 rondes</p>
      <h1>Quiz<span class="accent">avond</span></h1>
      <p class="subtext">Presenteer vanaf deze laptop. Spelers scannen de QR-code of vullen de tien cijfers in op hun telefoon.</p>
      <div class="trial-actions">
        ${last?'<button id="resumeNight" class="primary">'+label+'</button>':''}
        ${allowed?'<button id="startNight" class="'+(last?'':'primary')+'">Start quizavond <span aria-hidden="true">→</span></button>':''}
      </div>
      <p class="trial-guide">${last?'Spel '+displayCode(last.code)+' · '+last.count+(last.count===1?' speler':' spelers')+'<br>':''}
        Met <kbd>F</kbd> vul je het scherm. Druk op <kbd>spatie</kbd> om verder te gaan.</p>
      <p class="trial-privacy">Deel de presentatielink alleen met de quizmasters. <a class="inline-link" href="/host?beheer">Beheer</a></p>`);
    if(last)app.querySelector('#resumeNight').onclick=busy(()=>studio.enter(last.code));
    if(!allowed)return;
    const start=app.querySelector('#startNight');
    start.onclick=busy(async()=>{
      start.disabled=true;
      start.textContent='Lobby openen…';
      try{
        const {code}=await api('/api/night/start',{});
        rememberRoom('night',code);
        await studio.enter(code);
      }catch(error){
        start.disabled=false;
        start.textContent='Start quizavond';
        if(terminalError(error))return unavailable();
        throw error;
      }
    });
  }
  async function launch(code){
    // Strip the invitation before rendering, fetching or saving any room code.
    const invite=location.hash.slice(1);
    if(invite)history.replaceState(null,'','/avond');
    page('<p class="eyebrow" role="status">Quizavond laden…</p>');
    if(invite){
      try{await api('/api/night/access',{invite})}
      catch(error){
        if(terminalError(error)||error.status===400)return unavailable();
        throw error;
      }
    }else if(code){
      try{return await studio.enter(code)}
      catch(error){
        if(!terminalError(error))throw error;
        history.replaceState(null,'','/avond');
        showToast('Open de quizavond in de browser waarin je hem hebt gestart.');
      }
    }
    const [{allowed},last]=await Promise.all([api('/api/night/session'),recent()]);
    if(!allowed&&!last)return unavailable();
    ready(allowed,last);
  }
  window.addEventListener('hashchange',()=>{
    if(location.pathname==='/avond'&&location.hash)location.reload();
  });
  return {launch};
})();
