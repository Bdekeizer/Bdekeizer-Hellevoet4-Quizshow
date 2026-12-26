'use strict';
// Labels and decisions are derived only from data fit for the audience.
function primaryStep(view,shortTour=false){
  const {phase,question:q,practice,count,introDone,outcomePlayed}=view;
  const step=(action,label)=>({action,label});
  const next=()=>{
    const target=({1:6,6:30,30:41,41:50})[q.ordinal];
    if(view.trial&&target)return step('NEXT','Naar vraag '+target);
    const ordinal=practice&&shortTour&&target;
    if(ordinal)return {action:'JUMP',ordinal,label:'Oefen vraag '+ordinal};
    return step('NEXT',q.ordinal===50?'Toon einduitslag':
      [10,30,40].includes(q.ordinal)?'Start vraag '+(q.ordinal+1):'Volgende vraag');
  };
  switch(phase){
    case 'LOBBY':
      if(!introDone)return step('intro','Start intro');
      return practice||count?step('START','Start vraag 1'):step(null,'Wacht op spelers of kies Oefenen in Studio');
    case 'MEDIA':return q.media?.before?step(null,'Bekijk het fragment'):step('OPEN','Open antwoorden');
    case 'OPEN':return practice?step('CLOSE','Sluit antwoorden'):step(null,'Spelers antwoorden');
    case 'PAUSED':return step('RESUME','Hervat timer');
    case 'CLOSED':return q.round===4&&q.media?.before?step('OUTCOME','Speel VAR-afloop'):step('REVEAL','Toon antwoord');
    case 'OUTCOME':return outcomePlayed?step('REVEAL','Toon antwoord'):step(null,'Bekijk de afloop');
    case 'REVEALED':return q.ordinal===30?step('STANDINGS','Toon tussenstand'):next();
    case 'STANDINGS':return q.ordinal===30?step('BREAK','Start bierpauze'):next();
    case 'BREAK':return next();
    case 'FINISHED':return step('home',view.trial?'Terug naar de test':'Terug naar Studio');
    default:return step(null,'Verbinden…');
  }
}
