import { $, esc, icon } from './studio-ui.js';
import { artFor, paintCover } from './covers.js';
import { listSavedWorks } from './v4-storage.js';
import { SESSIONS, STUDIO_PRESETS } from '/v4-core/v4-presets.js';
import { genreFor } from '/v4-core/genres.js';

const demos=[...SESSIONS,...['d','e','f','a','b','c'].map(id=>{
  const p=STUDIO_PRESETS.find(p=>p.id==='sample-'+id);
  return {...p,id};
}),{id:'snow',bpm:96,bars:16,title:'첫눈의 역',genre:'앰비언트'}];
const clock=sec=>Math.floor(sec/60)+':'+String(Math.floor(sec%60)).padStart(2,'0');
const timeStamp=stamp=>{
  const d=new Date(stamp), now=new Date();
  if(!Number.isFinite(d.getTime()))return '';
  const today=d.toDateString()===now.toDateString(), two=n=>String(n).padStart(2,'0');
  return (today?'':(d.getMonth()+1)+'.'+two(d.getDate())+' ')+two(d.getHours())+':'+two(d.getMinutes());
};

export function createLibrary(state,{openSong,restoreWork,revise,warn}){
  const root=$('examples');
  let recent=[],shelf='demo',visible=[],request=0,playing=false,queryTicket=0;
  const selected=()=>shelf==='demo'?state.demoId:state.workId;
  const demo=()=>demos.find(d=>d.id===state.demoId);
  const active=()=>visible.findIndex(w=>w.id===selected());
  const cancel=()=>{request++;};
  function sync(nowPlaying=playing){
    playing=nowPlaying;
    for(const [i,b] of root.querySelectorAll('.playRow').entries()){
      const on=selected()===visible[i].id;
      const action=on&&playing?'일시 정지':'듣기';
      b.setAttribute('aria-pressed',String(on));
      b.setAttribute('aria-label',visible[i].title+' '+action);
      b.closest('.work').classList.toggle('current',on);
      const indicator=b.querySelector('.icon');
      if(indicator.dataset.action!==action){
        indicator.innerHTML=icon(on&&playing?'pause':'play');
        indicator.dataset.action=action;
      }
    }
    for(const id of ['prev','next'])$(id).disabled=!visible.length;
  }
  async function choose(index,edit=false){
    if(!visible.length)return;
    const item=visible[(index+visible.length)%visible.length];
    const ticket=++request;
    if(item.id===selected()){
      if(edit)revise();else $('homePlay').click();
      return;
    }
    try{
      if(shelf==='recent'){
        const ok=await restoreWork(item,{play:!edit,valid:()=>ticket===request});
        if(ok && edit)revise();
      }else{
        const song=item.song??await fetch('/v4/first-snow.json').then(r=>{
          if(!r.ok)throw Error('첫눈의 역 악보를 열 수 없습니다.');
          return r.json();
        });
        if(ticket===request && openSong(song,{demoId:item.id,play:!edit,render:edit}) && edit)revise();
      }
    }catch(e){warn(e);}
  }
  function rebuild() {
    const term=$('findSong').value.trim().toLocaleLowerCase();
    const demo=shelf==='demo';
    const list=demo?demos:recent;
    visible=list.filter(w=>[w.title,w.genre,w.bpm,w.promptDesc,w.revisionInput].join(' ').toLocaleLowerCase().includes(term));
    for(const id of ['demoTab','recentTab']){
      const tab=$(id), chosen=id===shelf+'Tab';
      tab.setAttribute('aria-selected',chosen);
      tab.tabIndex=chosen?0:-1;
    }
    root.setAttribute('aria-labelledby',shelf+'Tab');
    root.innerHTML=visible.map((w,i)=>{
      const bpm=w.bpm?Number(w.bpm.toFixed?.(1)??w.bpm):null;
      const dur=w.durationSec??(w.bars&&bpm?w.bars*240/bpm:0);
      const label=genreFor(w.genre)?.name||w.genre||'내 작업';
      const sub=demo?label:timeStamp(w.savedAt);
      return '<div class="work"><button class="playRow" '+(demo?'data-demo':'data-work')+'="'+esc(w.id)+'" title="'+esc(w.title)+'">'+
        '<span class="art" aria-hidden="true"></span>'+
        '<span class="workName"><strong>'+esc(w.title)+'</strong><small>'+esc(sub)+'</small></span>'+
        '<span class="meta">'+esc(sub)+'</span><span class="tempo">'+(bpm?esc(bpm)+' <small>BPM</small>':'')+'</span>'+
        '<span class="duration">'+(dur?clock(dur):'')+'</span><span class="icon"></span></button>'+
        '<button class="quiet editRow" title="이 곡 수정" aria-label="'+esc(w.title)+' 수정">'+icon('edit')+'</button></div>';
    }).join('');
    root.querySelectorAll('.work').forEach((row,i)=>{
      const w=visible[i];
      let cover=w.cover;
      if(!demo && !genreFor(cover)){
        try {cover=artFor(JSON.parse(w.jsonText));}catch{cover='ambient';}
      }
      paintCover(row.querySelector('.art'),demo?artFor(w.song,w):cover);
      row.querySelector('.playRow').onclick=()=>choose(i);
      row.querySelector('.editRow').onclick=()=>choose(i,true);
    });
    if(!visible.length)root.innerHTML=term?'<p class="empty">일치하는 곡이 없습니다.</p>':
      '<div class="empty">저장한 악보가 없습니다.<button class="quiet" id="keepFirst">'+icon('save')+'현재 곡 저장</button></div>';
    if($('keepFirst'))$('keepFirst').onclick=()=>$('homeSave').click();
    sync();
  }
  function tab(next){
    cancel();
    shelf=next;
    $('findSong').value='';
    rebuild();
    root.scrollTop=0;
  }
  for(const name of ['demo','recent']){
    const el=$(name+'Tab');
    el.onclick=()=>tab(name);
    el.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();
      const target=e.key==='Home'?'recent':e.key==='End'?'demo':name==='demo'?'recent':'demo';
      $(target+'Tab').focus();tab(target);
    };
  }
  async function refresh(mode){
    const n=++queryTicket,items=await listSavedWorks();
    if(n!==queryTicket)return;
    recent=items;
    $('jumpListen').textContent=items.length?'최근 작업':'보관함';
    if(mode==='start')tab(items.length?'recent':'demo');
    else if(mode==='saved')tab('recent');
    else rebuild();
    return items;
  }
  $('findSong').oninput=rebuild;
  $('findSong').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&visible.length)choose(0);};
  $('prev').onclick=()=>choose(active()<0?visible.length-1:active()-1);
  $('next').onclick=()=>choose(active()+1);
  rebuild();
  return {sync,demo,refresh,cancel,tab,hasWork:()=>Boolean(recent.length)};
}
