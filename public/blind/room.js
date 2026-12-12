import {Audition,draw} from './player.js';
import {createSession,keyFor,restore,results,votes} from './session.js';
const $=id=>document.getElementById(id);
const nodes=sel=>Array.from(document.querySelectorAll(sel));
const pad=v=>String(v).padStart(2,'0');
const stamp=t=>Math.floor(t/60)+':'+pad(Math.floor(t%60));
const sideName=i=>i?'B':'A';
const player=new Audition();
const memory=new Map();
let sets,set,session,load,answers,frame,prevTime=0;
let elapsed=[0,0];
function get(key){
  try{return localStorage.getItem(key)??memory.get(key);}
  catch{return memory.get(key);}
}
function put(key,value){
  memory.set(key,value);
  try{localStorage.setItem(key,value);return true;}
  catch{return false;}
}
function save(){
  const ok=put(keyFor(set),JSON.stringify(session));
  $('saved').dataset.ok=String(ok);
  $('saved').textContent=!ok?'창을 닫으면 기록이 사라집니다':current().revealed?'공개된 결과':'이 기기에 자동 저장';
}
function problem(message){
  $('fatal').textContent=message;
  $('fatal').hidden=!message;
}
function current(){return session.order[session.position];}
function pair(){return set.pairs.find(p=>p.id===current().id);}
function refreshAnswer(){
  const q=current();
  const both=q.heard.every(Boolean);
  nodes('#votes button').forEach(b=>{
    b.disabled=!both||q.revealed;
    b.setAttribute('aria-pressed',String(b.dataset.vote===q.vote));
  });
  [0,1].forEach(i=>$(sideName(i)).dataset.heard=String(q.heard[i]));
  if(player.buffers.length)$('notice').textContent=!both?(q.heard.some(Boolean)?sideName(q.heard[0]?1:0)+'도 들어보세요':'A와 B를 눌러 들어보세요'):'';
  $('notice').classList.toggle('ready',both);
  steps();
}
function steps(){
  const count=session.order.filter(x=>x.vote).length;
  $('count').textContent=count+' / '+session.order.length+' 평가';
  $('prev').disabled=session.position===0;
  $('next').firstElementChild.textContent=session.position+1===session.order.length?
    count===session.order.length?'결과 보기':session.order.some((x,j)=>!x.vote&&j!==session.position)?'남은 곡':'결과 보기':'다음 곡';
  for(const [i,b] of nodes('#steps button').entries()){
    if(session.position===i)b.setAttribute('aria-current','step');
    else b.removeAttribute('aria-current');
    const done=!!session.order[i].vote;
    b.classList.toggle('done',done);
    b.setAttribute('aria-label',(i+1)+'번 '+b.title+(done?' 평가함':''));
  }
}
function position(){
  const t=player.time;
  $('time').textContent=stamp(t);
  $('cursor').style.left=(player.duration?100*t/player.duration:0)+'%';
  $('seek').value=t;
  $('seek').setAttribute('aria-valuetext',stamp(t));
  $('play').classList.toggle('playing',player.playing);
  $('play').setAttribute('aria-label',player.playing?'일시정지':'재생');
}
function update(){
  cancelAnimationFrame(frame);
  position();
  const t=player.context?.currentTime??0;
  if(player.playing){
    const i=player.side;
    if(!current().heard[i]&&player.level>0&&player.context.state==='running'){
      elapsed[i]+=Math.max(0,Math.min(.1,t-prevTime));
      if(elapsed[i]>.35){
        current().heard[i]=true;
        save();refreshAnswer();
      }
    }
    frame=requestAnimationFrame(update);
  }
  prevTime=t;
}
function repaint(){
  for(const i of [0,1]){
    const side=sideName(i);
    $(side).setAttribute('aria-pressed',String(i===player.side));
    draw($('wave'+side),player.buffers[i],player.duration,i===player.side);
  }
}
function toggle(){
  if(player.playing)player.stop();
  else player.start();
  update();
}
function listen(i){
  if(!player.buffers.length)return;
  player.listen(i);repaint();update();
}
async function select(index){
  load?.abort();
  const req=load=new AbortController();
  session.position=index;
  const q=current(), p=pair();
  $('title').textContent=p.title;
  $('note').value=q.note;
  $('about').textContent=set.note;
  $('seek').max=p.duration;
  $('duration').textContent=stamp(p.duration);
  $('notice').textContent='음원 준비 중…';
  $('notice').onclick=null;
  problem('');
  const controls=['play','rewind','seek','A','B','stamp'].map($);
  controls.forEach(b=>b.disabled=true);
  elapsed=[0,0];
  const pending=player.load(p,q.items,req.signal);
  save();refreshAnswer();repaint();update();
  try{
    await pending;
    if(req.signal.aborted)return;
    controls.forEach(b=>b.disabled=false);
    repaint();refreshAnswer();
  }catch{
    if(req.signal.aborted)return;
    const retry=el('button','불러오기 실패 · 다시 시도');
    retry.onclick=()=>select(index);
    $('notice').replaceChildren(retry);
  }
}
function setUp(id,fresh=false){
  set=sets.find(s=>s.id===id)??sets[0];
  session=(!fresh&&restore(set,get(keyFor(set))))||createSession(set);
  $('sets').value=set.id;
  const url=new URL(location.href);
  url.searchParams.set('set',set.id);
  history.replaceState(null,'',url);
  $('steps').replaceChildren(...session.order.map((item,i)=>{
    const b=el('button',pad(i+1));
    b.title=set.pairs.find(p=>p.id===item.id).title;
    b.onclick=()=>select(i);
    return b;
  }));
  select(session.position);
}
function el(tag,value){
  const n=document.createElement(tag);
  if(value!=null)n.textContent=value;
  return n;
}
const data=()=>results(set,session,answers);
function report(){
  const root=$('report');
  const qs=data().pairs;
  const picked=qs.filter(p=>p.preference);
  const show=picked.some(p=>!p.A);
  const chosen=picked.some(p=>p.preference==='A'||p.preference==='B');
  const info=show?'공개하면 평가한 곡의 선택은 고정됩니다.':picked.length?(chosen?'선택한 버전은 주황색으로 표시됩니다.':'선택한 곡의 정보를 공개했습니다.'):'두 버전을 듣고 선호도를 선택하세요.';
  root.replaceChildren(el('span',set.title+' · '+picked.length+' / '+qs.length+' 평가'),el('p',info));
  $('reveal').hidden=!show;
  $('copy').disabled=$('download').disabled=!qs.some(p=>p.preference||p.note);
  for(const p of qs){
    const block=el('article');
    const row=el('div');row.className='row';
    const jump=el('button',p.preference?'재청취':'듣기');
    jump.onclick=()=>{$('summary').close();select(p.index-1);};
    row.append(el('b',pad(p.index)+'　'+p.genre+' · '+(votes[p.preference]??'미평가')),jump);
    block.append(row);
    if(p.note)block.append(el('p',p.note));
    for(const side of ['A','B']){
      if(!p[side])continue;
      const {by,title,score,full}=p[side];
      const line=el('div');line.className='item'+(p.preference===side?' chosen':'');
      line.append(el('b',side),el('span',title+' · '+by));
      for(const [url,label] of [[full,'전곡'],[score,score?.startsWith('/?')?'편집':'악보']]){
        if(!url)continue;
        const link=el('a',label);
        link.href=url;link.target='_blank';link.rel='noopener';
        line.append(link);
      }
      block.append(line);
    }
    root.append(block);
  }
}
async function key(){
  if(answers)return;
  const r=await fetch('/blind/key.json',{cache:'no-cache'});
  if(!r.ok)throw Error('결과 응답 오류');
  const a=await r.json();
  for(const q of set.pairs)if(q.items.some(k=>!a[k]))throw Error('음원과 공개 목록이 다릅니다.');
  answers=a;
}
async function review(){
  player.stop();update();
  $('message').replaceChildren();
  report();
  $('summary').showModal();
  $('summary').scrollTop=0;
  if(session.order.some(q=>q.revealed)){
    try{await key();report();}
    catch{$('message').textContent='곡 정보를 다시 불러오지 못했습니다.';}
  }
}
$('reveal').onclick=async()=>{
  $('reveal').disabled=true;
  try{
    await key();
    if(!$('summary').open)return;
    for(const q of session.order)if(q.vote)q.revealed=true;
    save();refreshAnswer();report();
    $('message').replaceChildren();
  }catch{$('message').textContent='곡 정보를 불러오지 못했습니다. 다시 눌러 주세요.';}
  finally{$('reveal').disabled=false;}
};
$('download').onclick=()=>{
  const a=el('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data(),null,2)],{type:'application/json'}));
  a.download='ACID310-'+set.id+'-'+new Date().toISOString().slice(0,10)+'.json';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
};
$('copy').onclick=async()=>{
  const d=data();
  const text=['ACID310 · '+d.set+' ('+d.edition+')',...d.pairs.map(p=>[
    pad(p.index)+' '+p.genre+' / '+(votes[p.preference]??'미평가')+' / '+p.order.join('–'),
    ...['A','B'].map(k=>p[k]&&k+'　'+p[k].title+' · '+p[k].by),p.note
  ].filter(Boolean).join('\n'))].join('\n\n');
  try{
    await navigator.clipboard.writeText(text);
    $('message').textContent='결과를 복사했습니다.';
  }catch{
    const box=el('textarea');box.value=text;box.readOnly=true;
    box.setAttribute('aria-label','직접 복사할 결과');
    $('message').replaceChildren(box);box.select();
  }
};
function bind(){
  const stored=get('acid310.blind.level');
  $('volume').value=stored??80;
  player.setLevel(Number($('volume').value)/100);
  $('volume').oninput=e=>{player.setLevel(Number(e.target.value)/100);put('acid310.blind.level',e.target.value);};
  $('sets').onchange=e=>setUp(e.target.value);
  $('play').onclick=toggle;
  $('A').onclick=()=>listen(0);
  $('B').onclick=()=>listen(1);
  $('loop').onclick=()=>{player.toggleLoop();$('loop').setAttribute('aria-pressed',String(player.loop));update();};
  $('seek').oninput=e=>{player.seek(+e.target.value);update();};
  $('rewind').onclick=()=>{player.seek(0);update();};
  $('note').oninput=e=>{current().note=e.target.value;save();};
  $('stamp').onclick=()=>{
    const n=$('note');
    const v='['+sideName(player.side)+' '+stamp(player.time)+'] ';
    if(n.value.length+v.length>n.maxLength)return;
    n.setRangeText(v,n.selectionStart,n.selectionEnd,'end');n.focus();
    current().note=n.value;save();
  };
  nodes('[data-vote]').forEach(b=>b.onclick=()=>{
    const q=current();
    if(q.revealed||!q.heard.every(Boolean))return;
    q.vote=q.vote===b.dataset.vote?null:b.dataset.vote;
    save();refreshAnswer();
  });
  $('next').onclick=()=>{
    const i=session.position+1<session.order.length?session.position+1:session.order.findIndex((q,j)=>!q.vote&&j!==session.position);
    if(i<0)review();else select(i);
  };
  $('prev').onclick=()=>select(session.position-1);
  $('review').onclick=review;
  $('new').onclick=()=>{player.stop();update();$('restart').showModal();};
  $('reshuffle').onclick=()=>setUp(set.id,true);
  new ResizeObserver(repaint).observe($('waveA'));
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||document.querySelector('dialog[open]')||e.target.matches('input,select,textarea,[contenteditable]'))return;
    if(e.code==='KeyA'||e.code==='KeyB')listen(e.code==='KeyA'?0:1);
    else if(e.code==='Space'&&!e.target.matches('button:focus-visible,summary:focus-visible'))toggle();
    else if(e.code==='KeyL')$('loop').click();
    else if(e.code==='ArrowLeft'||e.code==='ArrowRight'){player.seek(player.time+(e.code==='ArrowLeft'?-3:3));update();}
    else if(e.code==='Home')$('rewind').click();
    else return;
    e.preventDefault();
  });
  window.addEventListener('pagehide',()=>{player.close();update();});
}
try{
  $('review').disabled=true;
  sets=await fetch('/blind/sets.json',{cache:'no-cache'}).then(r=>r.json());
  // Keep the original five-pair link and its stored order. The main
  // studio links directly to the latest five-pair comparison.
  const unused=new Map(sets.map(s=>[s.id,s]));
  const groups=[];
  for(const [label,ids] of [
    ['장르별 청취',['songs','songs10','rematch']],
    ['작곡가 비교',['players10','players9','syllables','players6','players5']],
    ['편곡과 소리',['ensemble','choir','breaths','lyrics','vocal','recall','original']],
    ['요청문과 수정',['rewrite','edits','writing3','writing1']]
  ]){
    const group=el('optgroup');
    group.label=label;
    for(const id of ids){
      const s=unused.get(id);
      if(s)group.append(new Option(id==='songs'?'장르별 작곡 · 첫 청취':s.title,s.id));
      unused.delete(id);
    }
    if(group.children.length)groups.push(group);
  }
  $('sets').replaceChildren(...groups,...Array.from(unused.values(),s=>new Option(s.title,s.id)));
  bind();
  setUp(new URLSearchParams(location.search).get('set'));
  $('review').disabled=false;
}catch{problem('비교 목록을 불러오지 못했습니다. 연결을 확인한 뒤 새로고침해 주세요.');}
