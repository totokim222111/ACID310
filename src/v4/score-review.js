import { compareLyrics } from './lyrics.js';
import { planBreaths } from './breath.js';
import { classifySong } from './genres.js';
import { compileToTimeline, isTrackAudible } from './v4-compiler.js';
import { isDrumTrack, SF2_PRESETS } from './v4-catalog.js';
import { STUDIO_INSTRUMENTS } from './studio-instruments.js';

// Descriptive score checks for the next editing pass. A purposeful vamp,
// pedal or abrupt ending is perfectly legal. Never silently rewrite a piece.
export function reviewScore(song, timeline=compileToTimeline(song), lyrics) {
  const genre=classifySong(song).id;
  const lanes=timeline.tracks;
  const stats=Array.from({length:timeline.totalBars},()=>({events:[], chords:[],kicks:new Set(),backbeat:new Set(),drums:0}));
  const notes=[];
  const hints=[],breaths=[];
  let lastEnd=0, short=0, syllables=0, external=false;
  const seconds=240/song.bpm;
  for (const [i,t] of song.tracks.entries()) {
    if (!isTrackAudible(song,t)) continue;
    if (t.engine==='audio') {external=true;continue;}
    const drum=isDrumTrack(t), voice=t.engine==='vocal';
    let outside=0, highest=0, lowest=128;
    const range=voice?[45,81]:t.engine==='studio'?STUDIO_INSTRUMENTS[t.preset]?.range:SF2_PRESETS[t.preset]?.range;
    if(voice) {
      const {events,unplaced,long}=planBreaths(t,lanes[i]);
      for(const b of events)breaths.push({track:t.id,bar:1+Math.floor(b.step/16),before:lanes[i].notes[b.index].lyric,
        start_sec:+b.start.toFixed(3),duration_ms:Math.round((b.end-b.start)*1000),kind:b.kind,manual:b.manual});
      if(unplaced.length){
        const b=unplaced[0];
        hints.push({kind:'breath-space',track:t.id,message:t.label+' '+(1+Math.floor(b.step/16))+'마디 ‘'+b.lyric+'’ 앞을 포함해 들숨 '+unplaced.length+'곳의 여백이 부족합니다. 전 음을 줄여 0.3~0.5초의 쉼을 남겨 보세요.'});
      }
      const high=lanes[i].notes.filter(n=>n.pitch>81);
      if(high.length>=2){
        const first=Math.floor(high[0].step/16)+1;
        hints.push({kind:'vocal-peak',track:t.id,message:t.label+' '+first+'마디부터 A5보다 높은 음이 '+high.length+'개 있습니다. 가사가 흐리면 선율을 낮추고 아래 화음과 반주로 후렴을 키워 보세요.'});
      }
      if(long.length){
        const worst=long.reduce((a,b)=>a.seconds>b.seconds?a:b);
        hints.push({kind:'phrase-length',track:t.id,message:t.label+' '+(1+Math.floor(worst.step/16))+'마디부터 '+worst.seconds+'초간 들숨 없이 이어집니다. 어절 끝에서 숨 쉴 한 박을 비워 보세요.'});
      }
    }
    const groups=new Map();
    for (const n of lanes[i].notes) {
      const b=Math.floor(n.step/16);
      const bar=stats[b];
      if(!bar)continue;
      lastEnd=Math.max(lastEnd,n.end.sec);
      if (drum) {
        bar.drums++;
        if([37,38,39,40].includes(n.pitch)) {
          const step=n.step%16;
          for (const beat of [4,12]) if (Math.abs(step-beat)<.5)bar.backbeat.add(beat);
        }
        if(n.pitch===35 || n.pitch===36) {
          const beat=Math.round((n.step%16)/4);
          if (beat<4 && Math.abs(n.step%16-4*beat)<.3)bar.kicks.add(beat);
        }
        continue;
      }
      highest=Math.max(highest,n.pitch);
      lowest=Math.min(lowest,n.pitch);
      if(range && (n.pitch<range[0]||n.pitch>range[1]))outside++;
      if(voice && n.lyric!=='+') {
        syllables++;
        if(n.end.sec-n.sec<.145)short++;
      }
      bar.events.push([i,n.pitch,Math.round(n.step%16*4),Math.round(n.lenSteps*4)].join(','));
      if(!groups.has(n.step))groups.set(n.step,[]);
      groups.get(n.step).push(n.pitch);
    }
    for (const [step,group] of groups) {
      if(group.length>=3) stats[Math.floor(step/16)].chords.push([...new Set(group.map(p=>p%12))].sort((a,b)=>a-b).join('.'));
    }
    if(!drum && lanes[i].notes.length)notes.push({id:t.id,range:[lowest,highest],outside});
    if (!drum && outside>=3 && outside/lanes[i].notes.length>=.2)
      hints.push({kind:'register',track:t.id,message:t.label+'에 권장 음역 '+range.join('~')+'을 벗어난 음이 '+outside+'개 있습니다. 들리는 높이와 옥타브를 확인하세요.'});
  }
  let identical=0,previous='',longest=0,start=0;
  const bars=new Set();
  for(const [b,s] of stats.entries()){
    const sig=s.events.sort().join('/');
    if(sig)bars.add(sig);
    identical=sig && sig===previous ? identical+1 : sig?1:0;
    if(identical>longest){longest=identical; start=b+1-identical;}
    previous=sig;
  }
  const sections=timeline.sections.map(s=>{
    const group=stats.slice(s.startBar,s.endBar);
    const chords=new Set(group.flatMap(g=>g.chords));
    const patterned=group.filter(g=>g.chords.length>0).length;
    const hasBeat=group.filter(g=>g.drums>=4&&g.kicks.size>0).length;
    const four=group.filter(g=>g.kicks.size===4).length;
    const backbeat=group.filter(g=>g.backbeat.size===2).length;
    return {section:s.index+1,name:s.name,bars:s.bars,pattern_bars:song.patterns[s.pattern].bars,
      chord_sets:chords.size,chord_bars:patterned,drum_bars:hasBeat,four_on_floor:four,backbeat_bars:backbeat};
  });
  const hit=(kind,indexes,message)=>hints.push({kind,sections:indexes,message:indexes.join('·')+'구간에서 '+message});
  if(longest>=4) {
    const sections=timeline.sections.filter(s=>s.endBar>start&&s.startBar<start+longest).map(s=>s.index+1);
    hints.push({kind:'repetition',sections,message:(start+1)+'~'+(start+longest)+'마디의 음높이와 리듬이 같습니다. 훅의 끝이나 반주를 바꿀지 들어보세요.'});
  }
  if(['jazzhop','trance','disco','vocal-synth','citypop','pop'].includes(genre)){
    const staticHarmony=sections.filter(s=>s.chord_bars>=4&&s.chord_sets===1).map(s=>s.section);
    if(staticHarmony.length>=2)hit('harmony',staticHarmony,'한 종류의 화음만 반복합니다. 베이스와 건반의 4마디 진행을 함께 바꿔 보세요.');
  }
  if(['trance','disco','house'].includes(genre)){
    const active=sections.filter(s=>s.drum_bars>=3);
    if(genre==='disco' && !external){
      const weak=active.filter(s=>s.four_on_floor>=3 && !s.backbeat_bars);
      if(weak.length>=2)hit('backbeat',weak.map(s=>s.section),'킥은 네 박을 치지만 2·4박의 스네어나 손뼉이 빠집니다. 의도한 쉼이 아니면 드럼 트랙에 4·12스텝의 38·39번 음이 실제로 배치됐는지 확인하세요.');
    }
    if(active.length>=2&&!active.some(s=>s.four_on_floor>=Math.ceil(s.drum_bars/2)))
      hit('pulse',active.map(s=>s.section),'정박 킥이 비어 있습니다. 드롭에서는 스네어와 겹치는 박을 포함해 0·4·8·12를 확인하세요.');
  }
  if(syllables&&short>=3&&short/syllables>.18)hints.push({kind:'diction',message:'145 ms보다 짧은 음절이 '+short+'개입니다. 자음이 뭉치면 음절 수를 줄이거나 긴 모음으로 이어 보세요.'});
  const clear=lastEnd ? Math.max(0,timeline.durationSec-lastEnd) : null;
  if (!external && clear!==null && clear<Math.min(.24,seconds/8) && timeline.totalBars>=8)
    hints.push({kind:'ending',sections:[sections.length],message:'마지막 음 뒤 여백이 '+clear.toFixed(2)+'초입니다. 루프가 아니라면 마지막 박에 쉼을 두고 잔향을 확인하세요.'});
  const comparison=compareLyrics(timeline,lyrics);
  if(comparison?.spacing&&song.tracks.find(t=>t.id===comparison.track)?.params.breathMode!=='off')
    hints.unshift({kind:'lyric-rest',track:comparison.track,message:comparison.spacing});
  if(comparison&&!comparison.match)hints.unshift({kind:'lyrics',track:comparison.track,message:comparison.message});
  return {genre,...(comparison?{lyrics:comparison}:{}),...(breaths.length?{breaths}:{}),distinct_pitched_bars:bars.size,longest_same_bar:longest,
    end_space_sec:external||clear===null?null:+clear.toFixed(3),notes,sections,hints};
}
