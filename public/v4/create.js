import { $, esc, icon } from './studio-ui.js';
import { sleeve } from './covers.js';
import { STUDIO_PRESETS } from '/v4-core/v4-presets.js';

const demos = ['d','e','f','a','b','c'].map(id => {
  const {title,genre,song} = STUDIO_PRESETS.find(p=>p.id==='sample-'+id);
  return {id,title,genre,song};
});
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
  let current=-1, loading=0, waveform, lastCover, lines=[], lastCaption;
  const wave=$('songWave').getContext('2d');
  const bars=160;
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
    waveform=waveform.map(x=>Math.max(.03,(x/max)**.78));
  }
  function paint(sec) {
    if(!s.timeline||document.body.dataset.page!=='create')return;
    const frac=sec/s.timeline.durationSec;
    $('elapsed').textContent=clock(sec);
    const status=$('homeStatus');
    if (lines.length && status.dataset.ready==='true') {
      const line=lines.find(l=>sec>=l.start-.18 && sec<l.end+.24);
      const caption=line?.words.map(w=>(w.gap?' ':'')+(w.time<=sec?'<b>'+esc(w.text)+'</b>':esc(w.text))).join('')??'';
      if(lastCaption!==caption){
        status.innerHTML=caption;
        lastCaption=caption;
      }
    }
    $('homeSeek').value=frac*100;
    wave.clearRect(0,0,1120,108);
    for(let i=0;i<bars;i++) {
      const y=(waveform?.[i]??.038)*51;
      wave.fillStyle=i<bars*frac?'#88fbd1':'#c3d6efad';
      wave.beginPath();wave.roundRect(i*7,54-y,4.4,y*2,2);wave.fill();
    }
  }
  function sync(playing) {
    $('homePlay').disabled=!s.song;
    $('homePlay').innerHTML=icon(playing?'pause':'play');
    $('homePlay').setAttribute('aria-label',playing?'일시 정지':'재생');
    $('homeLoop').setAttribute('aria-pressed',s.loop||s.loopSection!==null);
    $('soloVocal').setAttribute('aria-pressed',Boolean(s.monitorVocal));
    $('soloVocal').disabled=!s.render?.vocalStem;
    if(!s.render)waveform=null;
  }
  function info() {
    ++loading;
    const song=s.song;
    lines=lyricLines(s);
    lastCaption=null;
    $('showLyrics').hidden=!lines.length;
    current=demos.findIndex(d=>d.title===song.title);
    const demo=demos[current], coverId=demo?.id??demos[Math.abs(song.title.length+song.tracks.length)%demos.length].id;
    if(coverId!==lastCover) {
      sleeve($('cover'),coverId);
      $('backdrop').getContext('2d').drawImage($('cover'),0,0,370,370);
      lastCover=coverId;
    }
    $('examples').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',current===i));
    $('genre').textContent=demo?.genre??'내 작업';
    $('nowTitle').textContent=$('nowTitle').title=$('revTargetBadge').textContent=song.title;
    $('nowMeta').textContent=song.bpm+' BPM  ·  '+song.key+' '+song.scale+'  ·  '+s.timeline.totalBars+'마디';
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
      $('homeStatus').textContent='가이드 보컬 재생 · 한국어 가수 설치 가능';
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
  $('examples').innerHTML=demos.map(d=>'<button data-demo="'+d.id+'" title="'+esc(d.title)+'" aria-label="'+esc(d.title)+' 듣기"><canvas width="180" height="180" aria-hidden="true"></canvas>'+esc(d.genre)+'</button>').join('');
  $('examples').querySelectorAll('button').forEach((b,i)=>{
    sleeve(b.firstElementChild,demos[i].id);
    b.onclick=()=>choose(i);
  });
  $('libraryCount').textContent=demos.length+'곡';
  for(const [id,other] of Object.entries({homeSave:'save',homeExport:'export',homeHistory:'history',homeProject:'projects',homeLoop:'btnLoop',homePlay:'btnPlay'})) {
    $(id).onclick=()=>$(other).click();
  }
  $('write').onclick=()=>$('promptDesc').focus();
  $('detail').onclick=()=>page(false);
  $('homeSeek').oninput=e=>audio.seek(e.target.valueAsNumber*s.timeline.durationSec/100);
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
      <p>자동 모드는 〈파란 신호〉의 가창을 불러옵니다. 음표나 가사를 바꾸면 ${s.installed?'설치한 CHiAKi가 새로 부릅니다.':'가이드 보컬로 재생합니다. 새 가사를 부르려면 로컬 설치 폴더에서 <code>npm run setup:vocal</code>을 실행한 뒤 로컬 웹을 다시 열어 주세요.'}</p>
      <p>CHiAKi로 만든 곡을 공개할 때는 Vocal: CHiAKi (DiffSinger)를 표기하세요.</p>`);
    $('singerChoice').value=s.singer;
    $('setSinger').onclick=()=>{
      s.singer=$('singerChoice').value;
      $('panel').close();audio.invalidate();info();audio.play();
    };
  };
  return {info,paint,sync,ready,page};
}
