'use strict';

// An invitation allows a fresh test. The browser's room cookie controls a
// single presentation. A room code alone never grants presentation rights.
const trial=(()=>{
  function page(content){
    matchnight(content);
    app.querySelector('.matchnight').classList.add('trial-home');
  }

  function unavailable(reopen=false){
    page('<p class="eyebrow">Testavond</p>'+
      '<h1>Test<span class="accent">link</span></h1>'+
      (reopen?'<p class="subtext">Je kunt deze test hier niet hervatten.</p>'+
        '<a class="inline-link" href="/test">Terug naar de testavond</a>':
        '<p class="subtext">Open de volledige testlink uit je uitnodiging op de laptop. Werkt die ook niet? Vraag de quizmaster om een nieuwe link.</p>'));
  }

  async function recent(){
    const code=savedRoom('trial');
    if(!code)return;
    try{
      const view=await api('/api/room/'+code+'/snapshot?role=display');
      if(!view.trial||view.phase==='FINISHED'||savedRoom('trial')!==code)return;
      const resume=app.querySelector('#resumeTrial');
      if(!resume)return;
      resume.hidden=false;
      resume.textContent=view.question?'Hervat bij vraag '+view.question.ordinal:'Hervat de lobby';
      resume.onclick=busy(()=>studio.enter(code));
    }catch(error){
      if(terminalError(error)&&savedRoom('trial')===code)rememberRoom('trial','');
    }
  }

  function ready(){
    page(`<p class="eyebrow">5 vragen &nbsp;·&nbsp; ± 5 minuten</p>
      <h1>Test<span class="accent">avond</span></h1>
      <p class="subtext">Van de intro tot de eindstand, met de echte filmpjes en de VAR. Vijf fictieve spelers stemmen automatisch.</p>
      <div class="trial-actions">
        <button id="startTrial" class="primary">Test de volledige quizavond <span aria-hidden="true">→</span></button>
        <button id="resumeTrial" hidden></button>
      </div>
      <p class="trial-guide">Scan straks de QR-code met je telefoon om mee te spelen.<br>
        Druk op de laptop op <kbd>spatie</kbd> voor de volgende stap.</p>
      <p class="trial-privacy">Houd de vragen en beelden binnen de groep.</p>`);
    const start=app.querySelector('#startTrial');
    start.onclick=busy(async()=>{
      start.disabled=true;
      const label=start.firstChild;
      label.textContent='Test starten… ';
      try{
        const {code}=await api('/api/test/start',{});
        await studio.enter(code);
      }catch(error){
        if(terminalError(error))return unavailable();
        label.textContent='Test de volledige quizavond ';
        start.disabled=false;
        throw error;
      }
    });
    recent();
  }

  async function launch(code){
    // Strip the invitation before any async work. Never retain it in storage.
    const invite=location.hash.slice(1);
    if(invite)history.replaceState(null,'',location.pathname);
    page('<p class="eyebrow" role="status">Testavond laden…</p>');
    if(code){
      try{return await studio.enter(code)}
      catch(error){
        if(terminalError(error))return unavailable(true);
        throw error;
      }
    }
    if(invite){
      try{await api('/api/test/access',{invite})}
      catch(error){
        if(error.status===400||error.status===403)return unavailable();
        throw error;
      }
    }
    if(!(await api('/api/test/session')).allowed)return unavailable();
    ready();
  }
  // Pasting an invitation into an already open /test tab changes only its
  // fragment, so the browser would otherwise leave the old screen in place.
  window.addEventListener('hashchange',()=>{
    if(location.pathname==='/test'&&location.hash)location.reload();
  });
  return {launch};
})();
