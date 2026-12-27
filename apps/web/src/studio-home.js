'use strict';

// The home screen reads only the public display projection, even while signed in.
// Keep the two recent rooms independent so rehearsing never replaces the live shortcut.
const studioHome = (() => {
  const schedule = [
    ['Don & Ad', 'Introfilm', 2],
    ['Foute humor', 'Vraag 1–10', 15],
    ['Hellevoet 4', 'Vraag 11–30', 30],
    ['Tussenstand', 'Klassement', 5],
    ['Bierpauze', 'Kampfilm', 15],
    ['Voetbalkennis', 'Vraag 31–40', 15],
    ['VAR-room', 'Vraag 41–50', 20],
    ['Einduitslag', 'Prijsuitreiking', 10]
  ];
  const minutes = schedule.reduce((total,part)=>total+part[2],0);
  const tabs = {overview:'Studio',program:'Programma',media:'Beeld & geluid',results:'Resultaten'};
  const tab = key => '<button data-home-view="'+key+'" aria-controls="home-'+key+'">'+tabs[key]+'</button>';
  const opener = '<button type="button" class="home-link" data-other>Open met spelcode</button>';

  function overview(){
    return `<section class="home-overview" id="home-overview">
      <div class="home-hero">
        <p class="eyebrow">Vrijdag 8 januari 2027</p>
        <h1>Quiz<span class="accent">show</span></h1>
        <p class="home-facts">50 vragen <span>·</span> 4 rondes <span>·</span> ${minutes} minuten</p>
        <div class="home-actions">
          <button class="primary" id="resume" hidden>Hervat quizavond</button>
          <button class="primary" id="startNight">Start quizavond <span aria-hidden="true">→</span></button>
          <button id="practice">Oefenen</button>
        </div>
        <p id="homeHint">Presenteer op dit scherm. Spelers doen mee met de QR-code of spelcode en antwoorden op hun telefoon.</p>
      </div>
      <footer class="home-links">
        <button id="homeCheck" class="home-link" aria-controls="home-media">Media controleren…</button>
        <button id="create" class="home-link" title="Gebruik alleen met een apart scherm voor de quizmaster">Start regie met zichtbare antwoorden</button>
        <button id="otherSession" class="home-link" data-other>Open met spelcode</button>
      </footer>
    </section>`;
  }

  function program(){
    const rows = schedule.map(([title,detail,duration]) =>
      '<li><b>'+title+'</b><span>'+detail+'</span><span>'+duration+' min</span></li>').join('');
    return `<section class="home-page" id="home-program" hidden>
      <p class="eyebrow">${minutes} minuten</p>
      <h2>Programma</h2>
      <div class="home-split">
        <ol class="home-timeline">${rows}</ol>
        <div class="home-side">
          <h3>Korte oefenronde</h3>
          <p>Test de bediening, video’s en VAR met vraag 1, 6, 30, 41 en 50. De scores van de quizavond blijven bewaard.</p>
          <button class="primary" id="practiceShort">Oefen 5 vragen</button>
          <form id="homeJump">
            <label for="practiceQuestion">Of kies één vraag (1–50)</label>
            <div class="home-row">
              <input id="practiceQuestion" type="number" min="1" max="50" step="1" value="1" required>
              <button id="jumpPractice">Oefen vraag</button>
            </div>
          </form>
          <div class="home-examples"><button data-jump="6">Kijkvraag 6</button><button data-jump="41">VAR 41</button></div>
          <button id="resumePractice" class="home-link" hidden>Hervat oefensessie</button>
          <div class="home-trial">
            <button type="button" class="home-link" id="copyNight">Kopieer presentatielink · 50 vragen</button>
          </div>
          <div class="home-trial">
            <a href="/test">Test met spelers</a>
            <button type="button" class="home-link" id="copyTrial">Kopieer testlink</button>
          </div>
        </div>
      </div>
    </section>`;
  }

  function media(){
    return `<section class="home-page" id="home-media" hidden>
      <p class="eyebrow">Voor de aftrap</p><h2>Beeld & geluid</h2>
      <div class="home-split">
        <div class="home-media-list">
          <div><h3>Foto’s en video’s</h3>
            <p id="mediaReport" role="status">Beschikbaarheid controleren…</p>
            <details id="missingMedia" hidden><summary>Ontbrekende bestanden</summary><p></p></details>
            <button id="checkMedia">Opnieuw controleren</button>
          </div>
          <div><h3>Geluid op de tv</h3>
            <p id="soundReport" role="status">Speel een korte testtoon af en controleer het volume.</p>
            <button id="soundCheck">Test geluid</button>
          </div>
          <div><h3>Videostudio</h3>
            <p>Knip een fragment, verwijder zwarte randen of pas kleur en snelheid aan op je eigen laptop.</p>
            <a class="inline-link" href="/video">Open Videostudio →</a>
          </div>
        </div>
        <div class="home-side">
          <h3>Presenteren met één laptop</h3>
          <p>Sluit de tv aan, dupliceer het scherm en kies de tv als geluidsuitgang.</p>
          <button id="homeFull">Volledig scherm</button>
          <p>Alleen bij een uitgebreid bureaublad kun je aparte regie gebruiken. Daar is het juiste antwoord al zichtbaar.</p>
        </div>
      </div>
    </section>`;
  }

  function results(){
    return `<section class="home-page" id="home-results" hidden>
      <p class="eyebrow">Laatste quizavond</p><h2>Resultaten</h2>
      <div class="home-result">
        <p id="homeScore" role="status">Nog geen quizavond op dit apparaat.</p>
        <div class="home-actions">
          <a id="downloadScores" class="primary" hidden download>Download scores (CSV)</a>
          <button id="reviewGame" hidden>Open quizavond</button>
          ${opener}
        </div>
      </div>
    </section>`;
  }

  function entryDialog(){
    return `<dialog id="codeDialog" aria-labelledby="enterTitle">
      <h2 id="enterTitle">Open een sessie</h2>
      <form class="form" id="enterCode">
        <label for="resumeCode">Spelcode</label>
        <input id="resumeCode" maxlength="20" inputmode="numeric" required autocomplete="off" spellcheck="false" placeholder="10 cijfers" autofocus>
        <p id="codeError" role="alert" hidden></p>
        <button class="primary" id="openExisting">Open sessie</button>
        <button type="button" id="cancelCode">Annuleren</button>
      </form>
    </dialog>`;
  }

  // A short, low-volume test signal initiated by a user gesture.
  async function checkSound(button,report){
    let audio;
    button.disabled=true;
    try{
      audio=new (window.AudioContext||window.webkitAudioContext)();
      await audio.resume();
      const tone=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime;
      tone.frequency.value=523;
      gain.gain.setValueAtTime(0,now);
      gain.gain.linearRampToValueAtTime(.09,now+.03);
      gain.gain.linearRampToValueAtTime(0,now+.44);
      tone.connect(gain);gain.connect(audio.destination);
      await new Promise(resolve=>{tone.onended=resolve;tone.start(now);tone.stop(now+.45)});
      report.textContent='Geen toon gehoord? Controleer het volume en de geluidsuitgang van de laptop.';
    }catch{
      report.textContent='De browser kon de testtoon niet afspelen. Controleer de geluidsinstellingen.';
    }finally{
      button.disabled=false;
      if(audio)audio.close().catch(()=>{});
    }
  }

  async function checkMedia(find){
    const button=find('#checkMedia'),hint=find('#homeCheck'),report=find('#mediaReport'),list=find('#missingMedia');
    button.disabled=true;
    list.hidden=true;
    hint.dataset.state='checking';
    hint.textContent='Media controleren…';
    report.textContent='Beschikbaarheid controleren…';
    try{
      const data=await api('/api/host/preflight');
      if(!data.available||!data.expected)throw Error();
      const complete=data.found===data.expected;
      hint.dataset.state=complete?'ok':'warning';
      hint.textContent=complete?'Media beschikbaar':'Bekijk ontbrekende media';
      report.textContent=data.found+' van '+data.expected+' bestanden online. '+(complete?'Gebruik Oefenen om de weergave te testen.':'Controleer de lokale reserve in de lobby.');
      if(data.missing?.length){
        list.querySelector('p').textContent=data.missing.join(', ');
        list.hidden=false;
      }
    }catch{
      hint.dataset.state='warning';
      hint.textContent='Mediacontrole herhalen';
      report.textContent='De online controle is niet beschikbaar. Controleer je internetverbinding en probeer het opnieuw.';
    }finally{button.disabled=false}
  }

  async function recent(find,practice){
    const key=practice?'practice':'host',code=savedRoom(key);
    if(!code)return;
    const resume=find(practice?'#resumePractice':'#resume');
    let snap;
    try{
      snap=await api('/api/room/'+code+'/snapshot?role=display');
      if(!!snap.practice!==practice)return;
    }catch(error){
      if([404,410].includes(error.status)){
        if(savedRoom(key)===code)rememberRoom(key,'');
        return;
      }
    }
    if(!resume.isConnected||savedRoom(key)!==code)return;
    const done=snap?.phase==='FINISHED',n=snap?.question?.ordinal;
    // Let the controller confirm before showing answers in a legacy room.
    const enter=()=>studio.enter(code);
    if(!done){
      resume.hidden=false;
      resume.textContent=practice?'Hervat oefensessie':snap&&!snap.studio?'Hervat regie met antwoorden':
        n?'Hervat vraag '+n+' van 50':snap?'Hervat lobby':'Hervat quizavond';
      resume.onclick=busy(enter);
    }
    if(practice)return;
    if(!done){
      const start=find('#startNight');
      start.className='home-link';
      start.textContent='Nieuwe quizavond';
      find('.home-links').prepend(start);
      find('#homeHint').textContent=!snap?'Laatste spelcode '+code:snap.studio?
        'Spel '+code+' · '+snap.count+(snap.count===1?' speler':' spelers'):
        'Spel '+code+' · Aparte regie met zichtbare antwoorden';
    }
    const score=find('#homeScore');
    score.textContent='Spel '+code+(done?' · Eindstand':n?' · Vraag '+n+' van 50':'')+
      (snap?' · '+snap.count+(snap.count===1?' speler':' spelers'):'');
    const download=find('#downloadScores');
    download.href='/api/room/'+code+'/results';
    download.hidden=false;
    const review=find('#reviewGame');
    review.hidden=false;
    review.textContent=snap&&!snap.studio?'Open regie met antwoorden':done?'Toon eindstand':'Hervat spel';
    review.onclick=busy(enter);
  }

  return async function studioHome(){
    if(!document.querySelector('link[href="/pitch.css"]')){
      const css=document.createElement('link');css.rel='stylesheet';css.href='/pitch.css';document.head.append(css);
    }
    const nav='<nav aria-label="Studio">'+Object.keys(tabs).map(tab).join('')+'</nav>';
    app.innerHTML=shell(overview()+program()+media()+results()+entryDialog(),'matchnight studio-home',nav+logoutButton);
    const home=app.querySelector('.studio-home'),find=sel=>home.querySelector(sel);
    bindLogout();
    function select(key){
      for(const name of Object.keys(tabs)){
        const active=name===key;
        find('#home-'+name).hidden=!active;
        find('[data-home-view="'+name+'"]').setAttribute('aria-current',active?'page':'false');
      }
      home.dataset.page=key;
      window.scrollTo(0,0);
    }
    home.querySelectorAll('[data-home-view]').forEach(button=>button.onclick=()=>select(button.dataset.homeView));
    select('overview');
    find('#startNight').onclick=busy(()=>studio.create(false));
    find('#practice').onclick=busy(()=>studio.create(true));
    find('#practiceShort').onclick=busy(()=>studio.create(true,1,true));
    find('#create').onclick=busy(()=>createLegacy());
    function copyLink(id,endpoint,path,message){
      find(id).onclick=busy(async()=>{
        const {invite}=await api('/api/host/'+endpoint,{});
        const url=location.origin+path+'#'+invite;
        try{
          await navigator.clipboard.writeText(url);
          showToast(message);
        }catch{
          prompt('Kopieer deze privélink. Hij is 30 dagen geldig.',url);
        }
      });
    }
    copyLink('#copyTrial','test-invite','/test','Testlink gekopieerd. Alleen voor je testers, 30 dagen geldig.');
    copyLink('#copyNight','night-invite','/avond','Presentatielink gekopieerd. Alleen voor quizmasters, 30 dagen geldig.');
    find('#homeJump').onsubmit=busy(()=>studio.create(true,Number(find('#practiceQuestion').value)));
    home.querySelectorAll('[data-jump]').forEach(button=>button.onclick=busy(()=>studio.create(true,Number(button.dataset.jump))));
    const dialog=find('#codeDialog'),error=find('#codeError');
    home.querySelectorAll('[data-other]').forEach(button=>button.onclick=()=>{
      error.hidden=true;dialog.showModal();find('#resumeCode').focus();
    });
    find('#cancelCode').onclick=()=>dialog.close();
    find('#enterCode').onsubmit=busy(async()=>{
      const code=roomCode(find('#resumeCode').value);
      if(!code){
        error.textContent='Vul de 10 cijfers van de spelcode in.';error.hidden=false;
        return;
      }
      dialog.close();await studio.enter(code);
    });
    find('#homeCheck').onclick=()=>{
      select('media');
      if(!find('#checkMedia').disabled)checkMedia(find);
    };
    find('#checkMedia').onclick=()=>checkMedia(find);
    find('#soundCheck').onclick=e=>checkSound(e.currentTarget,find('#soundReport'));
    const full=find('#homeFull');
    function screenLabel(){
      full.textContent=document.fullscreenElement?'Verlaat volledig scherm':'Volledig scherm';
      if(document.fullscreenElement)document.addEventListener('fullscreenchange',screenLabel,{once:true});
    }
    full.onclick=async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
        screenLabel();
      }catch{showToast('Gebruik de schermvullende modus van je browser.')}
    };
    screenLabel();
    recent(find,false);recent(find,true);checkMedia(find);
  };
})();
