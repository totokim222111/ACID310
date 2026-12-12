import { planBreaths, defaultInhale } from '/v4-core/breath.js';
import { $, esc, icon, option } from './studio-ui.js';
import { artFor, genreOf, paintCover } from './covers.js';
import { createLibrary } from './library.js';
import { genres } from '/v4-core/genres.js';
// Follow the first audible melody. A tie sustains the previous syllable.
export function lyricLines(s) {
  const active=s.song.tracks.filter(t=>!t.mute);
  const solo=active.some(t=>t.solo);
  const vocal=s.timeline.tracks.find(l=>l.engine==='vocal' && l.notes.length &&
    active.some(t=>t.id===l.id && (!solo||t.solo)));
  const lines=[];
  if(!vocal)return lines;
  const air=new Map(planBreaths(active.find(t=>t.id===vocal.id),vocal).events.map(e=>[e.index,e]));
  for (const [i,note] of vocal.notes.entries()) {
    let line=lines.at(-1);
    if(!line || air.has(i) || (note.lyric!=='+' && (note.sec-line.end>.39 ||
      (note.beat-line.beat>=7.97 && (note.sec-line.end>.125 || Math.abs(note.step%16)<.05 || note.beat-line.beat>=10)) || line.words.length>=16))) {
      line={start:note.sec,beat:note.beat,end:note.sec,words:[],air:air.get(i)};
      lines.push(line);
    }
    const syllable=note.lyric||'아';
    if(syllable!=='+'){
      const english=note.phonemes?.startsWith('en:');
      const word=line.words.at(-1);
      line.words.push({time:note.sec,text:english?syllable.replace(/-$/,''):syllable,
        join:english&&syllable.endsWith('-'),
        gap:!!word&&!word.join&&(english||note.sec-line.end>.13||Math.abs(note.beat%4)<.001)});
    }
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

export function createHome(s,{audio,openSong,editor,dialog,warn,restoreWork,metadata,edit}) {
  const library=createLibrary(s,{openSong,restoreWork,revise:()=>switchMode('revise',true),warn});
  let waveform, lines=[], lastCaption;
  const wave=$('songWave').getContext('2d');
  const bars=384;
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

  function drawScore(){
    // Before the master is ready, show actual note activity, not invented audio.
    const activity=new Float32Array(bars);
    for(const lane of s.timeline.tracks) for(const n of lane.notes){
      const start=Math.min(bars-1,Math.floor(n.sec*bars/s.timeline.durationSec));
      const end=Math.min(bars,Math.ceil(n.end.sec*bars/s.timeline.durationSec));
      activity[start]+=n.velocity*.62;
      for(let i=start;i<end;i++)activity[i]+=n.velocity*.34;
    }
    const peak=Math.max(.1,...activity);
    waveform=Array.from(activity,v=>Math.max(.02,Math.sqrt(v/peak)));
    wave.canvas.dataset.source='score';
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
        if(!$('revise').hidden && Number($('scope').value)) {
          $('scope').value=String(i+1);
          $('scope').dispatchEvent(new Event('change'));
        }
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
      wave.fillStyle=i<bars*frac?'#ff8049':wave.canvas.dataset.source==='audio'?'#bec4c8':'#84919a';
      wave.fillRect(i*5,height/2-y,3.3,y*2);
    }
    wave.fillStyle='#181a1d';
    for (const part of s.timeline.sections)wave.fillRect(width*part.start.sec/s.timeline.durationSec,0,3,height);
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
    $('homePlay').disabled=!s.song;
    $('homePlay').title=label+' (Space)';
    $('homePlay').setAttribute('aria-pressed',String(playing));
    $('homePlay').innerHTML=glyph;
    $('homePlay').setAttribute('aria-label',label);
    if(!playing){
      delete $('playScope').dataset.listening;
      $('playScope').innerHTML=icon('play');
    }
    library.sync(playing);
    $('homeLoop').setAttribute('aria-pressed',s.loop||s.loopSection!==null);
    $('soloVocal').setAttribute('aria-pressed',Boolean(s.monitorVocal));
    $('soloVocal').disabled=(!s.render?.vocalStem&&!s.render?.quick)||s.monitorPending;
    if(!s.render && waveform && wave.canvas.dataset.source==='audio')drawScore();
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
    library.cancel();
    const song=s.song;
    lines=lyricLines(s);
    lastCaption=null;
    $('showLyrics').hidden=!lines.length;
    const demo=library.demo();
    for(const id of ['backdrop','cover']) paintCover($(id),artFor(song,demo));
    if(!s.render)drawScore();
    drawParts();
    $('scoreInfo').textContent=s.timeline.totalBars+'마디 · '+song.tracks.length+'트랙';
    library.sync();
    $('genre').textContent=demo?.genre??(song.genre && !genres.some(g=>g.id===song.genre)?song.genre:genreOf(song).name);
    $('jumpSong').setAttribute('aria-label',song.title+' · 현재 곡 보기');
    $('trackName').textContent=$('nowTitle').textContent=$('nowTitle').title=$('revTargetBadge').textContent=song.title;
    $('nowMeta').textContent=song.bpm+' BPM  ·  '+song.key+' '+song.scale;
    $('trackSub').textContent=$('genre').textContent+'  ·  '+song.bpm+' BPM';
    $('duration').textContent=clock(s.timeline.durationSec);
    $('vocals').hidden=$('soloVocal').hidden=!song.tracks.some(t=>t.engine==='vocal');
    $('voiceName').textContent=s.singer==='guide'?'가이드 보컬':'가창 설정 · '+(s.singer==='auto'?'일치하는 테이크만':'CHiAKi');
  }
  function ready(res) {
    lastCaption=null;
    wave.canvas.dataset.source='audio';
    drawWave(...res.master);
    paint(s.offset);
    const names=res.singers||[];
    if(res.missingVocals?.length) {
      const missing=res.missingVocals.map(id=>s.song.tracks.find(t=>t.id===id)?.label??id);
      $('homeStatus').textContent='가창 테이크 없음 · '+missing.join(', ');
      $('homeStatus').dataset.ready='false';
      $('voiceName').textContent=names.length?'Vocal: CHiAKi (DiffSinger) · 일부 제외':'보컬 악보만';
      return;
    }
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
      showPane($('home').dataset.pane);
      paint(s.offset);
    }
  }
  for(const [id,other] of Object.entries({homeUndo:'undo',homeRedo:'redo',homeSave:'save',homeExport:'export',homeHistory:'history',homeProject:'projects',homeLoop:'btnLoop',homePlay:'btnPlay'})) {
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
      showPane('write');
      $('newTab').closest('.writer').scrollTop=0;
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
  function showPane(name='write'){
    $('home').dataset.pane=name;
    const listening=name==='listen'&&matchMedia('(max-width:860px)').matches;
    $(listening?'write':'jumpListen').removeAttribute('aria-current');
    $(listening?'jumpListen':'write').setAttribute('aria-current','page');
    if(s.timeline)paint(s.offset);
  }
  matchMedia('(max-width:860px)').addEventListener('change',()=>showPane($('home').dataset.pane));
  $('reviseSong').onclick=()=>switchMode('revise',true);
  $('write').onclick=()=>{
    if(matchMedia('(max-width:860px)').matches)showPane('write');
    else switchMode('compose',true);
  };
  $('jumpListen').onclick=()=>{
    if(library.hasWork())library.tab('recent');
    $('jumpSong').click();
  };
  $('jumpSong').onclick=()=>{
    showPane('listen');
    $('listen').scrollTop=0;
  };
  $('backdrop').onclick=()=>{
    const auto=genreOf(s.song,library.demo());
    const selected=s.song.cover||'';
    dialog('장르 커버','<button class="autoCover" data-cover="" aria-pressed="'+(!selected)+'">자동 · '+esc(auto.name)+'</button><div class="coverGrid">'+
      genres.map(g=>'<button data-cover="'+g.id+'" aria-pressed="'+(selected===g.id)+'"><span class="art"></span>'+esc(g.name)+'</button>').join('')+'</div>');
    document.querySelectorAll('[data-cover]').forEach(b=>{
      if(b.dataset.cover)paintCover(b.querySelector('.art'),b.dataset.cover);
      b.onclick=()=>{
        const value=b.dataset.cover;
        $('panel').close();
        if(value!==selected)metadata(song=>{if(value)song.cover=value;else delete song.cover;});
      };
    });
  };
  $('rename').onclick=()=>{
    dialog('제목 변경','<form id="titleForm" class="row"><input required maxlength="160" aria-label="새 제목" id="newName" value="'+esc(s.song.title)+'"><button class="accent">적용</button></form>');
    $('newName').select();
    $('titleForm').onsubmit=e=>{
      e.preventDefault();
      const value=$('newName').value.trim();
      if(!value)return;
      $('panel').close();
      if(value!==s.song.title)metadata(song=>{song.title=value;});
    };
  };
  $('howTo').onclick=()=>dialog('AI로 곡 만들기',`
    <ol class="howTo">
      <li><strong>곡을 설명하세요.</strong> 장르나 원하는 악기, 곡의 전개를 적고 길이를 고르세요. 가사는 한 줄씩 직접 써도 됩니다.</li>
      <li><strong>LLM 요청문 복사</strong>를 누르고 ChatGPT, Claude, Gemini 등 사용 중인 AI에 붙여 넣으세요. ACID310이 대화창으로 정보를 자동 전송하지 않습니다.</li>
      <li>답변 전체를 복사한 뒤 <strong>붙여넣고 재생</strong>을 누르세요. 직접 붙여넣을 때는 Ctrl 또는 ⌘ + Enter로 재생합니다. 음표가 잘못된 경우 수정 피드백을 복사해 다시 요청할 수 있습니다.</li>
      <li>바꾸고 싶은 부분이 있다면 <strong>현재 곡 수정</strong>에서 요청하세요. 곡 전체, 한 구간, 믹스 중 원하는 범위를 선택하세요. 음표를 보내지 않고 악기별 음량과 이펙트만 바꿀 수도 있습니다.</li>
    </ol>
    <p>입력 칸 안에서 Ctrl 또는 ⌘ + Enter로 해당 작업을 실행합니다. 입력 칸 밖에서 Space로 재생하거나 일시 정지합니다.</p>
    <p><a href="https://github.com/totokim222111/ACID310/blob/main/docs/vocals.md" target="_blank" rel="noopener noreferrer">한국어 가수 설치 ↗</a>　<a href="https://github.com/totokim222111/ACID310" target="_blank" rel="noopener noreferrer">GitHub ↗</a></p>`);
  $('detail').onclick=()=>page(false);
  $('soloVocal').onclick=()=>audio.monitor();
  $('showLyrics').onclick=()=>{
    dialog(s.song.title,`<p>가사를 누르면 그 구절부터 재생합니다.${lines.some(l=>l.air)?' 주황색 쉼표는 들숨입니다.':''}</p><div class="lyricLines">${lines.map((l,i)=>
      '<button class="quiet" data-cue="'+i+'"><span class="mono">'+clock(l.start)+'</span>'+
        (l.air?'<i class="inhale" aria-label="들숨" title="들숨 '+Math.round((l.air.end-l.air.start)*1000)+' ms">’</i>':'')+
        l.words.map(w=>(w.gap?' ':'')+esc(w.text)).join('')+'</button>').join('')}</div>`);
    document.querySelectorAll('[data-cue]').forEach(b=>b.onclick=()=>{
      $('panel').close();
      audio.stop(false);
      const l=lines[Number(b.dataset.cue)];
      audio.seek(Math.max(0,l.air?l.air.start-.06:l.start-.24));
      audio.play();
    });
  };
  $('changeVoice').onclick=()=>{
    const vocals=s.song.tracks.filter(t=>t.engine==='vocal');
    dialog('가창 설정',`<div class="row wrap">
      <select id="singerChoice" aria-label="가수">
        <option value="auto">일치하는 테이크만</option><option value="chiaki" ${s.installed?'':'disabled'}>CHiAKi · 새로 합성</option><option value="guide">가이드 보컬</option>
      </select><button id="setSinger" class="accent">적용하고 듣기</button></div>
      <div class="breathTracks">${vocals.map((t,i)=>`<div class="breathRow">
        <strong>${esc(t.label)}</strong>
        <label>들숨<select data-breath="${i}">${[['auto','자동'],['manual','지정한 곳만'],['off','끔']].map(([k,v])=>option(k,v,t.params.breathMode??'auto')).join('')}</select></label>
        <label>크기<input type="range" data-inhale="${i}" min="0" step="0.01" max="1" value="${t.params.inhaleLevel??defaultInhale}"></label>
      </div>`).join('')}</div>
      <p>자동은 가사 사이 쉼에서만 숨을 쉽니다. 위치는 트랙 편집에서 음표를 누르고 <b>앞 들숨</b>으로 바꿀 수 있습니다.</p>
      <p>기본 설정에서는 일치하는 가창만 재생합니다. 가사나 음정 등을 바꿔 테이크가 없어진 성부는 악보에 남습니다. 실제로 부른 파일은 오디오 트랙에 추가하세요.</p>
      <p>CHiAKi로 만든 곡을 공개할 때는 Vocal: CHiAKi (DiffSinger)를 표기하세요.</p>`);
    $('singerChoice').value=s.singer;
    for(const el of document.querySelectorAll('[data-breath]')){
      el.onchange=()=>el.closest('.breathRow').querySelector('input').disabled=el.value==='off';
      el.onchange();
    }
    $('setSinger').onclick=()=>{
      const changes=[];
      document.querySelectorAll('.breathRow').forEach((row,i)=>{
        const t=vocals[i],mode=row.querySelector('select').value,level=row.querySelector('input').valueAsNumber;
        if((t.params.breathMode??'auto')!==mode||(t.params.inhaleLevel??defaultInhale)!==level)
          changes.push({id:t.id,mode,level});
      });
      const singer=$('singerChoice').value;
      if(changes.length&&!edit(song=>{
        for(const c of changes){
          const p=song.tracks.find(t=>t.id===c.id).params;
          if(c.mode==='auto')delete p.breathMode;else p.breathMode=c.mode;
          if(c.level===defaultInhale)delete p.inhaleLevel;else p.inhaleLevel=c.level;
        }
      }))return;
      s.singer=singer;
      $('panel').close();audio.invalidate();info();audio.play();
    };
  };
  return {info,paint,sync,ready,page,switchMode,showPane,library};
}
