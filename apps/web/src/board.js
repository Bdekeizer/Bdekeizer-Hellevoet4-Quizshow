'use strict';

// Server ranks are authoritative. Check neighbours in the full list so a tie
// remains visible even when the players are on different TV pages.
const boardPageSize=8;
function boardShared(rows,i){
  return rows[i].rank===rows[i-1]?.rank||rows[i].rank===rows[i+1]?.rank;
}

function boardRows(rows,start=0,size=rows.length){
  if(!rows.length)return '<p class="muted">Nog geen deelnemers.</p>';
  return rows.slice(start,start+size).map(({rank,name,score},i)=>{
    const mine=state.ownName===name;
    const shared=boardShared(rows,start+i);
    const tag=mine?'<small class="rank-tag">'+(state.mode==='team'?'Jullie':'Jij')+'</small>':'';
    return '<div class="rank'+(rank===1?' leader':'')+(mine?' own':'')+'" role="listitem"'+
      (mine?' aria-current="true" tabindex="-1"':'')+'>'+
      '<strong class="rank-number">'+esc(rank)+(shared?'<small>gedeeld</small>':'')+'</strong>'+
      '<span class="rank-name"><bdi>'+esc(name)+'</bdi>'+tag+'</span>'+
      '<span class="points">'+esc(score)+' <small>pt</small></span></div>';
  }).join('');
}

function ranking(size){
  const rows=state.ranking||[];
  return '<div class="ranking board-rows" role="list" aria-label="Klassement">'+boardRows(rows,0,size)+'</div>';
}

function boardSummary(tv,final,rows){
  const title=final?'Eindstand':'Tussenstand · Ronde '+esc(state.question.round);
  const label='<p class="eyebrow">'+title+'</p>';
  if(tv){
    if(!rows.length)return label+'<h1>Klassement</h1>';
    const leaders=rows.filter(row=>row.rank===1).length;
    const lead=leaders>1?(final?'Samen kampioen':'Gedeeld aan kop'):'<bdi>'+esc(rows[0].name)+'</bdi>';
    const caption=leaders>1?leaders+(state.mode==='team'?' teams':' spelers'):(final?'Kampioen':'Aan kop');
    return label+'<h1>'+lead+'</h1><p class="board-lead">'+caption+' · '+esc(rows[0].score)+' punten</p>';
  }
  const i=rows.findIndex(row=>row.name===state.ownName);
  const shared=i>=0&&boardShared(rows,i);
  return '<div class="own-summary">'+label+'<h1>'+(shared?'Gedeeld ':'')+esc(state.ownRank)+'e van '+rows.length+'</h1>'+
    '<bdi class="own-name">'+esc(state.ownName)+'</bdi>'+
    '<p class="own-totals"><strong>'+esc(state.ownScore)+' punten</strong> · '+esc(state.ownCorrect)+' goed</p></div>';
}

function scoreView(tv){
  const final=state.phase==='FINISHED',rows=state.ranking||[];
  const visual=final?'<div id="videoSlot" hidden></div>':show.photo([1,13,12,0][state.question.round-1],'score-image');
  const pages=Math.ceil(rows.length/boardPageSize);
  const controls=tv&&pages>1?
    '<nav class="board-pager" aria-label="Bladeren door het klassement">'+
      '<span id="rankPage">Pagina 1 van '+pages+'</span>'+
      '<button class="mini" id="rankPrev" aria-label="Vorige pagina">←</button>'+
      '<button class="mini" id="rankToggle">Pauzeer</button>'+
      '<button class="mini" id="rankNext" aria-label="Volgende pagina">→</button></nav>':'';
  const jump=!tv&&rows.findIndex(row=>row.name===state.ownName)>=4?
    '<button class="mini" id="rankJump">'+(state.mode==='team'?'Naar onze plek':'Naar mijn plek')+' ↓</button>':'';
  return '<section class="score-view board"><div class="board-feature">'+boardSummary(tv,final,rows)+visual+'</div>'+
    '<div class="board-table"><div class="board-head"><h2>Klassement</h2>'+controls+jump+'</div>'+
    ranking(tv?boardPageSize:undefined)+'</div></section>';
}

let releaseBoard=null;
function stopBoard(){
  releaseBoard?.();
  releaseBoard=null;
}

function startBoard(tv){
  stopBoard();
  const board=document.querySelector('.score-view');
  if(!board)return;
  const jump=board.querySelector('#rankJump');
  if(jump){
    jump.onclick=()=>{
      const own=board.querySelector('.rank.own');
      own.focus({preventScroll:true});
      own.scrollIntoView({block:'center'});
    };
    releaseBoard=()=>{jump.onclick=null};
  }
  const toggle=board.querySelector('#rankToggle');
  if(!tv||!toggle)return;
  const next=board.querySelector('#rankNext'),prev=board.querySelector('#rankPrev');
  const rows=state.ranking,pages=Math.ceil(rows.length/boardPageSize);
  const counter=board.querySelector('#rankPage'),list=board.querySelector('.ranking');
  let page=0,timer=null;
  function move(step){
    page=(page+step+pages)%pages;
    list.innerHTML=boardRows(rows,page*boardPageSize,boardPageSize);
    counter.textContent='Pagina '+(page+1)+' van '+pages;
  }
  function rotate(auto){
    clearInterval(timer);
    timer=auto?setInterval(()=>move(1),8000):null;
    toggle.textContent=auto?'Pauzeer':'Automatisch';
    toggle.setAttribute('aria-label',auto?'Automatisch bladeren pauzeren':'Automatisch bladeren starten');
    counter.setAttribute('aria-live',auto?'off':'polite');
  }
  prev.onclick=()=>{rotate(false);move(-1)};
  next.onclick=()=>{rotate(false);move(1)};
  toggle.onclick=()=>rotate(timer===null);
  rotate(!show.reduceMotion());
  releaseBoard=()=>{
    clearInterval(timer);
    prev.onclick=next.onclick=toggle.onclick=null;
  };
}
