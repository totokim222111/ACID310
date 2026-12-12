import { AUTOMATION_PARAMS, TRACK_PARAMS } from './v4-catalog.js';
import { harmonyRule, breathRule, singingRule } from './score-guide.js';
import { validateAndNormalizeV4Song } from './v4-schema.js';

// Keep the compact wire representation separate from the editable canonical score.
function pack(lanes) {
  return Object.fromEntries(Object.entries(lanes).map(([id, events]) => [id, events.map(e => {
    if (Object.keys(e).some(k => !['step','notes','len','vel','lyric','inhale'].includes(k))) return e;
    return [e.step, e.notes.length === 1 ? e.notes[0] : e.notes, e.len, e.vel, ...(e.lyric ? [e.lyric] : []), ...(e.inhale ? [e.inhale] : [])];
  })]));
}

const tick=e=>Array.isArray(e)?e[0]:e.step;
const length=e=>Array.isArray(e)?e[2]:e.len;
const at=(e,step)=>Array.isArray(e)?[step,...e.slice(1)]:{...e,step};

// Only compress complete, identical performances. The editor may contain
// unsorted notes, strums, release tails or fractional offsets, so a match
// must cover event order, every attribute and the exact absolute step.
function shortLane(events,bars) {
  if(bars<2||events.length<2)return events;
  let best=events,bytes=JSON.stringify(events).length;
  for(let loop=1;loop<=bars/2;loop++){
    if(bars%loop)continue;
    const span=loop*16;
    const split=events.findIndex(e=>tick(e)>=span);
    if(split<1)continue;
    const body=events.slice(0,split);
    if(body.some(e=>tick(e)+length(e)>span+1e-7))continue;
    const repeats=bars/loop;
    const tailStart=(repeats-1)*split;
    if(tailStart>events.length)continue;
    let equal=true;
    for(let i=split;i<tailStart;i++){
      const original=body[i%split],copy=events[i];
      if(tick(copy)!==tick(original)+Math.floor(i/split)*span||
          JSON.stringify(at(original,tick(copy)))!==JSON.stringify(copy)){equal=false;break;}
    }
    if(!equal)continue;
    const offset=(repeats-1)*span,tail=events.slice(tailStart);
    if(tail.some(e=>tick(e)<offset||tick(e)-offset+offset!==tick(e)))continue;
    const same=tail.length===body.length&&tail.every((e,i)=>
      JSON.stringify(e)===JSON.stringify(at(body[i],tick(body[i])+offset)));
    const result={loop,events:body,...(!same&&{last:tail.map(e=>at(e,tick(e)-offset))})};
    const n=JSON.stringify(result).length;
    if(n<bytes){bytes=n;best=result;}
  }
  return best;
}

export function compactScore(song) {
  // Pan can be selected by the instrument, and explicitly specified optional
  // fields affect hashes. Never omit them, even at a nominal default value.
  const tracks=song.tracks.map(t=>Object.fromEntries(Object.entries(t).filter(([k,v])=>
    k==='pan'||k==='volume'||!Object.hasOwn(TRACK_PARAMS,k)||TRACK_PARAMS[k].optional||TRACK_PARAMS[k].default!==v)));
  const patterns=Object.create(null),seen=new Map(),phrases=Object.create(null);
  for(const [name,p] of Object.entries(song.patterns)){
    const lanes=pack(p.tracks);
    patterns[name]={bars:p.bars,tracks:lanes};
    for(const [id,events] of Object.entries(lanes)){
      const short=shortLane(events,p.bars);
      lanes[id]=short;
      const key=JSON.stringify(short);
      if(key.length<48)continue;
      const match=seen.get(key);
      if(match)match.push({lanes,id});
      else seen.set(key,[{lanes,id}]);
    }
  }
  let counter=0;
  for(const group of seen.values()){
    if(group.length<2||counter===256)continue;
    const {lanes,id}=group[0];
    const name=id.slice(0,24)+'_'+(++counter);
    const item=lanes[id],bytes=JSON.stringify(item).length;
    if((group.length-1)*bytes<=name.length+6+group.length*(name.length+3))continue;
    phrases[name]=item;
    for(const use of group)use.lanes[use.id]='$'+name;
  }
  const {patterns:original,arrangement,...header}=song;
  return {...header,tracks,...(Object.keys(phrases).length&&{phrases}),patterns,arrangement};
}

function baseFor(song, scope) {
  // Stale-response guard scoped to the current score and requested view.
  let h=2166136261;
  for (const c of JSON.stringify([scope,song])) h=Math.imul(h^c.codePointAt(0),16777619);
  return (h>>>0).toString(16).padStart(8,'0');
}

function selection(song, section) {
  if (!Number.isInteger(section) || section < 1 || section > song.arrangement.length)
    throw Error('수정할 구간 번호가 맞지 않습니다. 구간을 다시 선택하세요.');
  const part = song.arrangement[section - 1];
  return { part, base:baseFor(song,section) };
}

export function sectionPrompt(song, request, section) {
  const { part, base } = selection(song, section);
  const pattern = song.patterns[part.pattern];
  const source = {
    title:song.title, key:song.key, scale:song.scale, bpm:song.bpm, swing:song.swing,
    tracks:song.tracks.filter(t => t.engine !== 'audio').map(t => ({
      id:t.id, label:t.label, sound:t.preset ?? t.instrument, volume:t.volume,
    })),
    sequence:song.arrangement.map(a => [a.name,a.bars]),
    section, name:part.name, bars:part.bars, patternBars:pattern.bars,
    automation:part.automation, lanes:pack(pattern.tracks),
  };
  return [
    'ACID310 악보의 ' + section + '번째 구간만 편곡하세요. ' + request,
    '곡 전체의 속도, 악기, 다른 구간은 고정됩니다. 앞뒤 진행과 호흡을 고려해 주선율과 반주의 리듬이 충돌하지 않게 하세요.',
    '답은 JSON 객체 1개입니다. 다음 형식에서 version, base, section은 그대로 복사하고 tracks 안에 변경할 트랙 ID와 새 음표 배열만 넣으세요.',
    JSON.stringify({version:'acid310.edit',base,section,tracks:{}}),
    '각 ID의 한 패턴 전체를 교체합니다. 생략하면 유지, []면 쉼입니다. 필요하면 automation 배열 전체를 최상위에 추가하세요. 기존 악기 ID만 사용하세요.',
    'patternBars는 패턴 길이, bars는 연주 길이입니다. 패턴이 짧으면 반복합니다. 다른 구간과 공유 중인 패턴은 엔진이 자동으로 분리합니다.',
    ...(part.bars>=2*pattern.bars?['반복을 변주할 때는 최상위에 patternBars를 지정해 원래 패턴 길이의 정수 배로 늘릴 수 있습니다. 구간 길이 '+part.bars+'마디를 넘기지 마세요. 생략한 트랙은 원래대로 반복됩니다.']:[]),
    '음표는 [step,MIDI 번호 또는 화음 배열,len,vel] 형식입니다. 1마디=16스텝, step≥0, len>0, step+len≤16×patternBars(현재 ' + (16*pattern.bars) + '), vel=0.01~1. strum, slide, articulation, phonemes가 있으면 원래 이벤트 객체를 유지하세요. 가사를 바꿀 때 옛 발음인 phonemes도 고치거나 빼세요.',
    'automation 원소는 {"track":"기존ID","param":"volume","from":-10,"to":-7} 형태. volume은 -48~6 dB, cutoff·resonance·drive·reverbSend·delaySend는 0~1입니다. 다음 구간에서 원래 값으로 복귀합니다.',
    'voice는 [step,음,len,vel,"한글 한 음절"] 형식으로 겹치지 않게 쓰고, 이어 부를 때 마지막 값은 "+"입니다. 가사 변경 지시가 없으면 가사를 유지하세요.',
    ...(song.tracks.some(t=>t.engine==='vocal')?[breathRule,singingRule]:[]),
    '같은 반주 리듬은 {"loop":1,"events":[[0,"@chord",5,0.7]]}처럼 적을 수 있습니다. loop는 patternBars의 약수이며 events 안의 step+len 한도는 16×loop입니다.',
    harmonyRule.replace('패턴의 bars, tracks 옆에','수정 객체 최상위 tracks 옆에')+' 변경할 트랙만 이 화음을 읽고 다른 트랙은 그대로 유지됩니다.',
    '참고 악보', JSON.stringify(source),
  ].join('\n');
}

export function applySectionEdit(song, edit) {
  if (!song || edit?.version !== 'acid310.edit') throw Error('원본 곡과 acid310.edit 수정 응답이 필요합니다.');
  const { part, base } = selection(song, edit.section);
  if (edit.base !== base) throw Error('요청할 때와 악보가 다릅니다. 원본을 열거나 수정 요청문을 다시 복사하세요.');
  for (const key of Object.keys(edit)) if (!['version','section','base','tracks','automation','harmony','patternBars'].includes(key))
    throw Error('구간 수정에 사용할 수 없는 항목입니다. ' + key);
  const lanes = edit.tracks;
  if (!lanes || typeof lanes !== 'object' || Array.isArray(lanes) ||
      (!Object.keys(lanes).length && edit.automation === undefined))
    throw Error('변경할 tracks 또는 automation이 필요합니다.');
  for (const id of Object.keys(lanes)) if (!song.tracks.some(t => t.id === id && t.engine !== 'audio'))
    throw Error('수정할 수 없는 트랙입니다. ' + id);
  const next = structuredClone(song);
  const target = next.arrangement[edit.section - 1];
  if (Object.keys(lanes).length) {
    if (song.arrangement.filter(s => s.pattern === part.pattern).length > 1) {
      let i = 1;
      do { target.pattern = 'edit_' + edit.section + '_' + i++; } while (Object.hasOwn(next.patterns, target.pattern));
      next.patterns[target.pattern] = structuredClone(song.patterns[part.pattern]);
    }
    const pattern=next.patterns[target.pattern];
    if(edit.patternBars!==undefined && edit.patternBars!==pattern.bars) {
      const n=edit.patternBars, old=pattern.bars;
      if(!Number.isInteger(n)||n<old||n>part.bars||n%old!==0)
        throw Error('patternBars는 원래 패턴 길이의 정수 배이며 구간 길이 이하여야 합니다.');
      for(const [id,events] of Object.entries(pattern.tracks)) {
        if(Object.hasOwn(lanes,id))continue;
        if(events.length*n/old>150000)throw Error('펼친 패턴 이벤트가 150,000개를 넘습니다.');
        pattern.tracks[id]=Array.from({length:n/old},(_,i)=>events.map(e=>({...e,step:e.step+16*old*i}))).flat();
      }
      pattern.bars=n;
    }
    pattern.tracks={...pattern.tracks,...lanes};
  }
  if (edit.harmony!==undefined) {
    if(!Object.keys(lanes).length)throw Error('harmony를 사용할 트랙의 음표도 적어 주세요.');
    next.patterns[target.pattern].harmony=edit.harmony;
  }
  if (!Object.keys(lanes).length && edit.patternBars!==undefined)throw Error('patternBars를 쓸 때 변경할 트랙을 지정하세요.');
  if (edit.automation !== undefined) target.automation = edit.automation;
  const checked=normalize(next);
  if(edit.automation!==undefined && checked.arrangement[edit.section]) {
    // Ordinary automation holds its endpoint. A scoped answer must never
    // leave an added, removed or changed ramp running into the next verse.
    const after=checked.arrangement[edit.section].automation;
    const current=checked.arrangement[edit.section-1].automation;
    for(const {track,param} of [...part.automation,...current]) {
      const matches=r=>r.track===track&&r.param===param;
      if(after.some(matches))continue;
      const instrument=song.tracks.find(t=>t.id===track);
      const before=song.arrangement.slice(0,edit.section-1).flatMap(p=>p.automation).findLast(matches)?.to ??
        initialValue(instrument,param);
      const original=part.automation.find(matches)?.to??before;
      if ((current.find(matches)?.to??before)!==original)after.push({track,param,from:original,to:original});
    }
  }
  return checked;
}

function normalize(song) {
  const v=validateAndNormalizeV4Song(song);
  if (!v.valid) throw Error(v.errors.join('\n'));
  return v.song;
}
const controlName=p=>p==='cutoff'?'filterCutoff':p==='resonance'?'filterResonance':p;
function initialValue(track,param) {
  if(track.instrument==='acid303'&&(param==='cutoff'||param==='resonance'))return track.params[param];
  return track[controlName(param)];
}

export function mixPrompt(song,request) {
  const tracks=Object.fromEntries(song.tracks.map(t=>{
    const controls=Object.fromEntries(Object.keys(TRACK_PARAMS).map(k=>[k,t[k]]));
    const params=t.instrument==='drumkit'?{kitStyle:t.params.kitStyle,tightness:t.params.tightness}:undefined;
    return [t.id,{label:t.label,sound:t.preset??t.instrument,params,...controls}];
  }));
  const automation=song.arrangement.flatMap((s,i)=>s.automation.map(a=>[i+1,a.track,a.param,a.from,a.to]));
  return [
    'ACID310 전체 믹스 수정. '+request,
    '음표와 가사, 템포, 악기는 고정합니다. JSON 하나만 반환하세요. version과 base를 그대로 복사하고 바꿀 트랙의 ID와 조절할 값만 적으세요.',
    JSON.stringify({version:'acid310.mix',base:baseFor(song,'mix'),tracks:{}}),
    '트랙 예시 "tracks":{"기존ID":{"volume":-9,"pan":0.1,"driveMode":"overdrive","drive":0.45,"punch":0.2}}.',
    '트랙에 volume -48~6 dB, pan -1~1, driveMode classic|tape|overdrive|distortion|fuzz, drive/punch/sidechain/filterCutoff/filterResonance/chorusSend/reverbSend/delaySend 0~1, mute/solo 불리언. drumkit의 params는 tightness 0~1만 바꿀 수 있습니다.',
    '트랙 EQ는 highpassHz 0~550(0은 꺼짐), eqLow/eqMid/eqHigh 각 -12~12 dB, midHz 250~8800. compression/deEss 0~1, 스테레오 width 0~1.65(기본 1). 바꾸는 값만 씁니다.',
    '선택 최상위 master는 gain -24~12, targetLufs -24~-10, ceilingDb -6~-0.5, reverb는 space room|hall, decay/damping 0~1, gain -24~0, delay는 beats 0.25|0.5|0.75|1|1.5|2, feedback 0~1, gain -24~0.',
    '기존 자동화는 [구간,트랙,항목,시작,끝]입니다. 해당 트랙의 값을 바꾸면 자동화도 변경 폭만큼 평행 이동합니다. 응답에는 automation을 쓰지 마세요.',
    '현재 믹스',JSON.stringify({title:song.title,genre:song.genre,bpm:song.bpm,tracks,automation,master:song.master,reverb:song.reverb,delay:song.delay})
  ].join('\n');
}

const record=o=>o && typeof o==='object' && !Array.isArray(o);
const mixFields=Object.keys(TRACK_PARAMS);
function updateMix(song,edit) {
  if (edit.base!==baseFor(song,'mix'))throw Error('요청할 때와 악보가 다릅니다. 믹스 수정 요청문을 다시 복사하세요.');
  const next=structuredClone(song);
  let writes=0;
  function assign(target,patch,keys,scope){
    if(!record(patch))throw Error(scope+' 항목은 객체여야 합니다.');
    for (const [key,value] of Object.entries(patch)) {
      if(!keys.includes(key))throw Error(scope+'에서 바꿀 수 없는 항목입니다. '+key);
      target[key]=value;
      writes++;
    }
  }
  for(const [key,value] of Object.entries(edit)) {
    if(['version','base'].includes(key))continue;
    if(key==='master')assign(next.master,value,['gain','targetLufs','ceilingDb'],key);
    else if(key==='reverb')assign(next.reverb,value,['space','decay','damping','gain'],key);
    else if(key==='delay')assign(next.delay,value,['beats','feedback','gain'],key);
    else if(key==='tracks' && record(value)) {
      for(const [id,update] of Object.entries(value)){
        const track=next.tracks.find(t=>t.id===id);
        if (!track || !record(update))throw Error('믹스에 사용할 수 없는 트랙입니다. '+id);
        const {params,...controls}=update;
        if(params!==undefined) {
          if(track.instrument!=='drumkit')throw Error('drumkit의 tightness만 조절할 수 있습니다.');
          assign(track.params,params,['tightness'],id);
        }
        if(track.instrument==='acid303' && ('filterCutoff' in controls||'filterResonance' in controls))
          throw Error('acid303의 내장 필터는 구간 자동화나 악기 설정에서 조절하세요.');
        assign(track,controls,mixFields,id);
      }
    } else throw Error('믹스에서 바꿀 수 없는 항목입니다. '+key);
  }
  if(!writes)throw Error('변경할 믹스 설정을 적어 주세요.');
  const result=normalize(next);
  for(const ramp of result.arrangement.flatMap(p=>p.automation)){
    const read=s=>initialValue(s.tracks.find(t=>t.id===ramp.track),ramp.param);
    const change=read(result)-read(song);
    if(!change)continue;
    const {min,max}=AUTOMATION_PARAMS[ramp.param];
    for(const key of ['from','to'])ramp[key]=Math.max(min,Math.min(max,ramp[key]+change));
  }
  return result;
}

export function applyScoreEdit(song,edit) {
  return edit?.version==='acid310.mix'?updateMix(song,edit):applySectionEdit(song,edit);
}
