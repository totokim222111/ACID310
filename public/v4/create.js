import { $, esc, icon } from './studio-ui.js';
import { artFor, genreOf, paintCover } from './covers.js';
import { SESSIONS, STUDIO_PRESETS } from '/v4-core/v4-presets.js';

const demos = ['d','e','f','a','b','c'].map(id => {
  const {title,genre,song} = STUDIO_PRESETS.find(p=>p.id==='sample-'+id);
  return {id,title,genre,song};
});
demos.unshift(...SESSIONS);
demos.push({id:'snow',title:'첫눈의 역',genre:'앰비언트'});
// Follow the first audible melody. A tie sustains the previous syllable.
export function lyricLines(s) {
  const active=s.song.tracks.filter(t=>!t.mute);
  const solo=active.some(t=>t.solo);
  const vocal=s.timeline.tracks.find(l=>l.engine==='vocal' && l.notes.length &&
    active.some(t=>t.id===l.id && (!solo||t.solo)));
  const lines=[];
  for (const note of vocal?.notes||[]) {
    let line=lines.at(-1);
    if(!line || (note.lyric!=='+' && (note.sec-line.end>.39 ||
      (note.sec-line.start>2.9 && (note.sec-line.end>.125 || note.beat-line.beat>=8)) || line.words.length>=16))) {
      line={start:note.sec,beat:note.beat,end:note.sec,words:[]};
      lines.push(line);
    }
    const syllable=note.lyric||'아';
    if(syllable!=='+')line.words.push({time:note.sec,text:syllable,
      gap:line.words.length && (note.sec-line.end>.13 || Math.abs(note.beat%4)<.001)});
    line.end=note.end.sec;
  }
  return lines.filter(l=>l.words.length);
}
const clock = t => Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
let toastTimer;
export function toast(text) {
  clearTimeout(toastTimer);
  $('copyToast').textContent=text;
  $('copyToast').hidden=false;
  toastTimer=setTimeout(()=>{ $('copyToast').hidden=true; },3800);
}

export function createHome(s,{audio,openSong,editor,dialog,warn}) {
  let current=-1, loading=0, waveform, lines=[], lastCaption;
  const wave=$('songWave').getContext('2d');
  const bars=240;
  let activePart=-1, lastSecond=-1;
  function drawWave(left,right) {
    waveform=[];
    for(let k=0;k<bars;k++) {
      const start=Math.floor(k*left.length/bars), end=Math.floor((k+1)*left.length/bars);
      let sum=0, count=0;
      for(let j=start;j<end;j+=Math.max(1,Math.floor((end-start)/500))) {
        sum+=left[j]*left[j]+right[j]*right[j]; count++;
      }
      waveform.push(Math.sqrt(sum/Math.max(1,count)));
    }
    const max=Math.max(.001,...waveform);
    waveform=waveform.map(x=>Math.max(.022,x/max));
  }

  function drawParts() {
    activePart=lastSecond=-1;
    const sections=s.timeline.sections;
    const parts=$('parts');
    parts.replaceChildren();
    for(const [i,section] of sections.entries()) {
      const b=document.createElement('button');
      const name=section.name||('구간 '+(i+1));
      b.className='quiet';
      b.style.flexGrow=section.bars;
      b.title=clock(section.start.sec)+' · '+name+' · '+section.bars+'마디';
      b.setAttribute('aria-label',b.title+'부터 듣기');
      b.innerHTML='<span>'+esc(name)+'</span>';
      b.onclick=()=>{
        audio.stop(false);
        audio.seek(section.start.sec);
        audio.play();
      };
      parts.append(b);
    }
    // Keep short sections accessible without stretching the waveform.
    parts.classList.toggle('dense',sections.length>6 ||
      sections.some(part=>part.bars/s.timeline.totalBars<.075));
    parts.scrollLeft=0;
  }
  // The audio transport treats an exact duration as a restart.
  const secondsAt=percent=>Math.min(percent*s.timeline.durationSec/100,s.timeline.durationSec-.001);
  function paint(sec) {
    if(!s.timeline||document.body.dataset.page!=='create')return;
    const frac=sec/s.timeline.durationSec;
    if(lastSecond!==Math.floor(sec)){
      $('elapsed').textContent=clock(sec);
      for(const id of ['homeSeek','progressSeek']) $(id).setAttribute('aria-valuetext',clock(sec)+' / '+clock(s.timeline.durationSec));
      lastSecond=Math.floor(sec);
    }
    const index=s.timeline.sections.findIndex(part=>sec<part.end.sec);
    if(index!==activePart) {
      const parts=$('parts');
      parts.children[activePart]?.removeAttribute('aria-current');
      const selected=parts.children[index];
      selected?.setAttribute('aria-current','true');
      if (selected && parts.scrollWidth>parts.clientWidth &&
          (selected.offsetLeft<parts.scrollLeft || selected.offsetLeft+selected.offsetWidth>parts.scrollLeft+parts.clientWidth)) {
        parts.scrollLeft=selected.offsetLeft-(parts.clientWidth-selected.offsetWidth)/2;
      }
      activePart=index;
    }
    const status=$('homeStatus');
    if (lines.length && status.dataset.ready==='true') {
      const line=lines.find(l=>sec>=l.start-.18 && sec<l.end+.24);
      const caption=line?.words.map(w=>(w.gap?' ':'')+(w.time<=sec?'<b>'+esc(w.text)+'</b>':esc(w.text))).join('')??'';
      if(lastCaption!==caption){
        status.innerHTML=caption;
        lastCaption=caption;
      }
    }
    $('progressSeek').value=$('homeSeek').value=frac*100;
    $('progressSeek').style.setProperty('--fill',frac*100+'%');
    const {width,height}=wave.canvas;
    wave.clearRect(0,0,width,height);
    for(let i=0;i<bars;i++) {
      const y=(waveform?.[i]??.032)*(height*.46);
      wave.fillStyle=i<bars*frac?'#ff8049':'#95959e';
      wave.beginPath();wave.roundRect(i*8+1,height/2-y,5,y*2,2.5);wave.fill();
    }
    wave.fillStyle='#ff793f';
    wave.fillRect(Math.min(width-4,width*frac),0,4,height);
  }
  for(const id of ['homeSeek','progressSeek']){
    $(id).oninput=e=>audio.seek(secondsAt(e.target.valueAsNumber));
  }
  $('homeSeek').onpointermove=e=>{
    if(!s.timeline||e.pointerType==='touch') return;
    const rect=e.target.getBoundingClientRect(), hover=$('hoverTime');
    const x=Math.max(0,Math.min(rect.width,e.clientX-rect.left));
    hover.textContent=clock(x/rect.width*s.timeline.durationSec);
    hover.style.left=Math.max(25,Math.min(rect.width-25,x))+'px';
    hover.hidden=false;
  };
  $('homeSeek').onpointerleave=()=>{$('hoverTime').hidden=true;};

  function sync(playing) {
    const label=playing?'일시 정지':'재생', glyph=icon(playing?'pause':'play');
    $('heroPlay').disabled=$('homePlay').disabled=!s.song;
    $('homePlay').innerHTML=glyph;
    $('homePlay').setAttribute('aria-label',label);
    $('heroPlay').innerHTML=glyph+label;
    $('homeLoop').setAttribute('aria-pressed',s.loop||s.loopSection!==null);
    $('soloVocal').setAttribute('aria-pressed',Boolean(s.monitorVocal));
    $('soloVocal').disabled=(!s.render?.vocalStem&&!s.render?.quick)||s.monitorPending;
    if(!s.render) waveform=null;
  }
  let lastVolume=100;
  function volume(percent) {
    if(percent>0) lastVolume=percent;
    $('listenVolume').value=percent;
    $('listenVolume').style.setProperty('--fill',percent+'%');
    $('listenVolume').setAttribute('aria-valuetext',percent+'%');
    $('muteOutput').setAttribute('aria-pressed',!percent);
    $('restoreSound').hidden=percent===100;
    $('restoreSound').innerHTML=icon(percent?'volume':'mute');
    $('restoreSound').title='재생 음량 '+percent+'% · 100%로 복원';
    $('muteOutput').title=percent?'재생 음소거':'음소거 해제';
    $('muteOutput').innerHTML=icon(percent?'volume':'mute');
    audio.setVolume((percent/100)**2);
  }
  $('restoreSound').onclick=()=>volume(100);
  $('listenVolume').oninput=e=>volume(e.target.valueAsNumber);
  $('muteOutput').onclick=()=>volume($('listenVolume').valueAsNumber?0:lastVolume);
  volume(100);
  function info() {
    ++loading;
    const song=s.song;
    lines=lyricLines(s);
    lastCaption=null;
    $('showLyrics').hidden=!lines.length;
    current=demos.findIndex(d=>d.title===song.title);
    const demo=demos[current];
    for(const id of ['backdrop','cover']) paintCover($(id),artFor(song,demo));
    drawParts();
    $('scoreInfo').textContent=s.timeline.totalBars+'마디 · '+song.tracks.length+'트랙';
    $('examples').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',current===i));
    $('genre').textContent=demo?.genre??genreOf(song).name;
    $('jumpSong').setAttribute('aria-label',song.title+' · 현재 곡 보기');
    $('trackName').textContent=$('nowTitle').textContent=$('nowTitle').title=$('revTargetBadge').textContent=song.title;
    $('nowMeta').textContent=song.bpm+' BPM  ·  '+song.key+' '+song.scale+'  ·  '+s.timeline.totalBars+'마디';
    $('trackSub').textContent=$('genre').textContent+'  ·  '+song.bpm+' BPM';
    $('duration').textContent=clock(s.timeline.durationSec);
    $('vocals').hidden=$('soloVocal').hidden=!song.tracks.some(t=>t.engine==='vocal');
    $('voiceName').textContent=s.singer==='guide'?'가이드 보컬':'가창 설정 · '+(s.singer==='auto'?'자동':'CHiAKi');
  }
  function ready(res) {
    lastCaption=null;
    drawWave(...res.master);
    paint(s.offset);
    const names=res.singers||[];
    if(names.includes('guide')) {
      $('homeStatus').textContent=s.installed?'가이드 보컬 재생':'가이드 보컬 재생 · 한국어 가수 설치 가능';
      $('homeStatus').dataset.ready='false';
    }
    $('voiceName').textContent=names.includes('guide')?
      (names.length>1?'CHiAKi + 가이드 보컬':'가이드 보컬 · 가수 설정'):
      names.length?'Vocal: CHiAKi (DiffSinger)':'보컬 음소거';
  }
  function page(isCreate) {
    document.body.dataset.page=isCreate?'create':'edit';
    window.scrollTo(0,0);
    if(!isCreate) {
      if(s.monitorVocal)audio.monitor();
      requestAnimationFrame(()=>{ editor.redraw();audio.paint(s.offset); });
    } else {
      if(s.loopSection!==null)audio.loopSection(null);
      markPane();
      paint(s.offset);
    }
  }
  async function choose(index) {
    const ticket=++loading;
    try {
      const demo=demos[(index+demos.length)%demos.length];
      const song=demo.song??await fetch('/v4/first-snow.json').then(r=>{
        if(!r.ok)throw Error('첫눈의 역 악보를 열 수 없습니다.');
        return r.json();
      });
      if(ticket===loading)openSong(song,{play:true});
    } catch(e) { warn(e); }
  }
  const gallery=$('examples');
  gallery.innerHTML=demos.map(d=>`<button data-demo="${d.id}" title="${esc(d.title)}" aria-label="${esc(d.title)} 듣기">
    <span class="art" aria-hidden="true"><span class="playBadge">${icon('play')}</span><span class="onAir">${icon('equalizer')}</span></span>
    <strong>${esc(d.title)}</strong><small>${esc(d.genre)}</small>
  </button>`).join('');
  gallery.querySelectorAll('button').forEach((b,i)=>{
    paintCover(b.querySelector('.art'),artFor(demos[i].song,demos[i]));
    b.onclick=()=>choose(i);
  });
  $('libraryCount').textContent=demos.length+'곡';
  function galleryEdges() {
    $('galleryBack').disabled=gallery.scrollLeft<=1;
    $('galleryNext').disabled=gallery.scrollLeft+gallery.clientWidth>=gallery.scrollWidth-1;
    $('galleryNext').parentElement.hidden=gallery.scrollWidth<=gallery.clientWidth+1;
  }
  function scrollByPage(direction){
    gallery.scrollBy({left:direction*gallery.clientWidth,
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  new ResizeObserver(galleryEdges).observe(gallery);
  gallery.addEventListener('scroll',galleryEdges,{passive:true});
  $('galleryBack').onclick=()=>scrollByPage(-1);
  $('galleryNext').onclick=()=>scrollByPage(1);
  for(const [id,other] of Object.entries({homeSave:'save',homeExport:'export',homeHistory:'history',homeProject:'projects',homeLoop:'btnLoop',homePlay:'btnPlay'})) {
    $(id).onclick=()=>$(other).click();
  }
  function switchMode(mode, focus = false) {
    const revise = mode === 'revise';
    for (const [tab, selected] of [[$('newTab'),!revise],[$('revTab'),revise]]) {
      tab.setAttribute('aria-selected',selected);
      tab.tabIndex = selected ? 0 : -1;
      $(tab.getAttribute('aria-controls')).hidden = !selected;
    }
    if (focus) {
      const input=$(revise?'revisionInput':'promptDesc');
      const writer=$('newTab').closest('.writer');
      writer.scrollTop=0;
      writer.scrollIntoView({block:'start'});
      input.focus({preventScroll:true});
    }
  }
  for (const id of ['newTab','revTab']) {
    const tab=$(id);
    tab.onclick=()=>switchMode(tab.getAttribute('aria-controls'));
    tab.onkeydown=e=>{
      if (!['ArrowRight','ArrowLeft','Home','End'].includes(e.key)) return;
      e.preventDefault();
      const next=e.key==='Home'?'newTab':e.key==='End'?'revTab':id==='newTab'?'revTab':'newTab';
      $(next).focus();
      $(next).click();
    };
  }
  // On narrow screens the two panes share a vertical scroll container.
  const compact=matchMedia('(max-width:860px)');
  let navLocation;
  function markPane() {
    if (document.body.dataset.page!=='create') return;
    const listening=compact.matches && $('listen').getBoundingClientRect().top<=window.innerHeight*.48;
    if (listening===navLocation) return;
    navLocation=listening;
    $(listening?'write':'jumpListen').removeAttribute('aria-current');
    $(listening?'jumpListen':'write').setAttribute('aria-current',compact.matches?'location':'page');
  }
  window.addEventListener('scroll',markPane,{passive:true});
  window.addEventListener('resize',markPane);
  markPane();
  $('reviseSong').onclick=()=>switchMode('revise',true);
  $('write').onclick=()=>switchMode('compose',true);
  $('jumpListen').onclick=$('jumpSong').onclick=()=>{
    $('listen').scrollTop=0;
    $('listen').scrollIntoView({block:'start'});
  };
  $('howTo').onclick=()=>dialog('AI로 곡 만들기',`
    <ol class="howTo">
      <li><strong>곡을 설명하세요.</strong> 장르나 원하는 악기, 곡의 전개를 적고 길이를 고르세요. 가사는 한 줄씩 직접 써도 됩니다.</li>
      <li><strong>LLM 요청문 복사</strong>를 누르고 ChatGPT, Claude, Gemini 등 사용 중인 AI에 붙여 넣으세요. ACID310이 대화창으로 정보를 자동 전송하지 않습니다.</li>
      <li>답변 전체를 <strong>AI 응답</strong>에 붙여 넣고 <strong>불러와 재생</strong>을 누르세요. 음표가 잘못된 경우 수정 피드백을 복사해 다시 요청할 수 있습니다.</li>
      <li>바꾸고 싶은 부분이 있다면 <strong>현재 곡 수정</strong>에서 요청하세요. 수정 요청문에는 현재 악보가 포함됩니다.</li>
    </ol>
    <p>입력 칸 안에서 Ctrl 또는 ⌘ + Enter로 해당 작업을 실행합니다. 입력 칸 밖에서 Space로 재생하거나 일시 정지합니다.</p>
    <p><a href="https://github.com/totokim222111/ACID310/blob/main/docs/vocals.md" target="_blank" rel="noopener noreferrer">한국어 가수 설치 ↗</a>　<a href="https://github.com/totokim222111/ACID310" target="_blank" rel="noopener noreferrer">GitHub ↗</a></p>`);
  $('detail').onclick=()=>page(false);
  $('heroPlay').onclick=()=>$('homePlay').click();
  $('prev').onclick=()=>choose(current<0?demos.length-1:current-1);
  $('next').onclick=()=>choose(current+1);
  $('soloVocal').onclick=()=>audio.monitor();
  $('showLyrics').onclick=()=>{
    dialog(s.song.title,`<p>가사를 누르면 그 구절부터 재생합니다.</p><div class="lyricLines">${lines.map((l,i)=>
      '<button class="quiet" data-cue="'+i+'"><span class="mono">'+clock(l.start)+'</span>'+
        l.words.map(w=>(w.gap?' ':'')+esc(w.text)).join('')+'</button>').join('')}</div>`);
    document.querySelectorAll('[data-cue]').forEach(b=>b.onclick=()=>{
      $('panel').close();
      audio.stop(false);
      audio.seek(Math.max(0,lines[Number(b.dataset.cue)].start-.24));
      audio.play();
    });
  };
  $('changeVoice').onclick=()=>{
    dialog('가창 설정',`<div class="row wrap">
      <select id="singerChoice" aria-label="가수">
        <option value="auto">자동</option><option value="chiaki" ${s.installed?'':'disabled'}>CHiAKi · 새로 합성</option><option value="guide">가이드 보컬</option>
      </select><button id="setSinger" class="accent">적용하고 듣기</button></div>
      <p>자동 모드는 〈달을 접어〉, 〈물빛이 걷힐 때〉, 〈파란 신호〉에 녹음된 가창을 불러옵니다. 음표나 가사를 바꾸면 ${s.installed?'설치한 CHiAKi가 새로 부릅니다.':'가이드 보컬로 재생합니다. 새 가사를 부르려면 로컬 설치 폴더에서 <code>npm run setup:vocal</code>을 실행한 뒤 로컬 웹을 다시 열어 주세요.'}</p>
      <p>CHiAKi로 만든 곡을 공개할 때는 Vocal: CHiAKi (DiffSinger)를 표기하세요.</p>`);
    $('singerChoice').value=s.singer;
    $('setSinger').onclick=()=>{
      s.singer=$('singerChoice').value;
      $('panel').close();audio.invalidate();info();audio.play();
    };
  };
  return {info,paint,sync,ready,page,switchMode};
}
