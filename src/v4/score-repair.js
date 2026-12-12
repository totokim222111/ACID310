import {TRACK_PARAMS} from './v4-catalog.js';
import {validateAndNormalizeV4Song as validate,extractJsonFromText} from './v4-schema.js';

const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keysMatch=(obj,names)=>object(obj)&&Object.keys(obj).length===names.length&&names.every(k=>Object.hasOwn(obj,k));
function fingerprint(song){
  // A stale-reply guard like the section editor's, not a content signature.
  let hash=2166136261;
  for(const c of JSON.stringify(song))hash=Math.imul(hash^c.codePointAt(0),16777619);
  return (hash>>>0).toString(16).padStart(8,'0');
}
function section(score,name){
  if(score.sections){
    if(!/^s[1-9]\d*$/.test(name))return;
    const row=score.sections[Number(name.slice(1))-1];
    if(Array.isArray(row))return {name:row[0],bars:row[1],harmony:row[2],tracks:row[3]};
  }else if(object(score.patterns)&&Object.hasOwn(score.patterns,name))return score.patterns[name];
}

// Restrict a reply to missing track definitions, invalid mixer controls or
// broken individual lanes. A project-level error still needs a full reply.
export function repairPlan(raw,checked){
  if(checked?.valid||!checked?.errors?.length)return;
  let source;
  try{source=typeof raw==='string'?extractJsonFromText(raw):raw;}catch{return;}
  if(!object(source)||!Array.isArray(source.tracks)||source.tracks.length>32)return;
  const missing=new Map(),replace=new Map(),controls=new Map();
  const context=[];
  let voice=false;
  for(const error of checked.errors){
    if(context.length>=32)return;
    const field=/^tracks\.([\w-]+)\.([\w-]+) 범위는 /.exec(error);
    if(field){
      const [,id,key]=field;
      const track=source.tracks.find(t=>t?.id===id);
      if(!track||!Object.hasOwn(track,key)||!Object.hasOwn(TRACK_PARAMS,key))return;
      if(!controls.has(id))controls.set(id,new Map());
      controls.get(id).set(key,null);
      context.push({track:id,control:key,current:track[key],error});
      continue;
    }
    const m=/^patterns\.([\w-]+)\.tracks\.([\w-]+)(의 트랙이 존재하지 않습니다\.|: .+)$/.exec(error);
    if(!m)return;
    const [,name,id,reason]=m;
    const row=section(source,name);
    if(!row||!object(row.tracks)||!Object.hasOwn(row.tracks,id))return;
    const lane=row.tracks[id];
    const ref=typeof lane==='string'&&lane.startsWith('$')?lane.slice(1):null;
    const definition=ref&&source.phrases&&Object.hasOwn(source.phrases,ref)?source.phrases[ref]:undefined;
    if(reason.startsWith('의')){
      if(missing.has(id))continue;
      missing.set(id,{id});
      context.push({missing:id,firstUse:name,notes:definition??lane});
    }else{
      const track=source.tracks.find(t=>t?.id===id);
      if(!track||track.engine==='audio')return;
      if(!replace.has(name))replace.set(name,new Map());
      // When a reply contains only lyrics, reserve one slot per original
      // line. Do not protect broken timing (e.g. a row beyond the pattern).
      const lines=track.engine==='vocal'&&lane?.lines;
      const limit=row.bars*16;
      const plain=Array.isArray(lines)&&lines.length&&lines.every((row,i)=>
        Array.isArray(row)&&row.length===2&&Number.isFinite(row[0])&&row[0]>=0&&row[0]<limit&&
        (!i||row[0]>lines[i-1][0])&&typeof row[1]==='string'&&/[가-힣]/.test(row[1])&&!/\d/.test(row[1]));
      replace.get(name).set(id,plain?{lines:lines.map(([start])=>[start,null])}:null);
      if(track.engine==='vocal')voice=true;
      context.push({pattern:name,name:row.name,bars:row.bars,harmony:row.harmony,track:id,engine:track.engine,
        notes:definition??lane,error:reason.slice(2)});
    }
  }
  if(source.tracks.length+missing.size>32)return;
  const sample={version:'acid310.repair',base:fingerprint(source)};
  if(controls.size)sample.controls=Object.fromEntries([...controls].map(([id,fields])=>[id,Object.fromEntries(fields)]));
  if(missing.size)sample.addTracks=[...missing.values()];
  if(replace.size)sample.replace=Object.fromEntries([...replace].map(([name,tracks])=>[name,Object.fromEntries(tracks)]));
  const header={title:source.title,bpm:source.bpm,key:source.key,scale:source.scale,
    tracks:source.tracks.map(t=>[t.id,t.preset??t.instrument??t.engine])};
  const prompt=[
    'ACID310 악보에서 아래 문제만 고쳐 주세요. 반주와 다른 구간은 원본이 자동으로 유지합니다. 답은 아래 구조의 JSON 객체 하나입니다. version, base, 모든 ID는 보존하세요.',
    JSON.stringify(sample),
    ...(controls.size?['controls의 각 null을 지정 범위 안의 값으로 바꾸고 다른 항목은 추가하지 마세요.']:[]),
    ...(missing.size?['addTracks에는 누락된 악기 정의만 채웁니다. id는 그대로 두고 engine, preset 또는 instrument, volume을 지정하세요. 드럼은 engine "sf2", preset "sf2_drums_standard" 등입니다. volume은 dB입니다. 하이햇은 -14, 주 드럼은 -10 정도입니다. 음표를 다시 쓰지 마세요.']:[]),
    ...(replace.size?['replace에 있는 값만 채우세요. 트랙의 null은 음표 전체로, lines의 각 [시작값,null]은 [시작값,"가창 음표 문자열"]로 바꾸고 한 줄도 빼지 마세요. 구간마다 step 0부터, 한 마디 16스텝, [step,MIDI음,길이,세기0.01~1]. 나열되지 않은 트랙은 쓰지 마세요.']:[]),
    ...(voice?['보컬은 {"lines":[[0,"달69/3 빛72/2 아74/7"]]} 형식으로 가사와 음높이를 함께 씁니다. 한글 한 글자마다 MIDI/길이를 붙이고 +는 앞 모음 연장입니다. 4마디라면 step 0,32 두 줄, 각 길이 합 25~28로 남는 곳에 자동 호흡을 둡니다. 별도 화음은 가사와 타이밍을 맞추세요. 긴 가사는 음절에 2스텝씩 기계적으로 할당하지 말고 문장에 맞게 1~6스텝을 섞으세요.']:[]),
    '원곡과 고칠 부분',JSON.stringify(header),...context.map(c=>JSON.stringify(c))
  ].join('\n');
  return {sample,prompt};
}

// Rebuild the plan from the original. The reply cannot choose its own edit
// permissions. Reject extra fields, omissions and partial repairs as a unit.
export function applyRepair(raw,reply){
  const source=typeof raw==='string'?extractJsonFromText(raw):raw;
  if(!source)throw Error('오류가 있던 원본 응답을 붙여넣고 수정 요청을 다시 복사하세요.');
  const plan=repairPlan(source,validate(source));
  if(!plan||!object(reply)||reply.base!==plan.sample.base||reply.version!=='acid310.repair')
    throw Error('수정 요청을 복사한 원본과 다릅니다. 원래 응답을 다시 붙여넣고 수정 요청을 복사하세요.');
  const {sample}=plan;
  const mismatch=()=>{throw Error('지정한 악기와 구간만 고칠 수 있습니다. 수정 요청의 ID와 항목을 모두 유지하세요.');};
  if(!keysMatch(reply,Object.keys(sample)))mismatch();
  const next=structuredClone(source);
  if(sample.controls){
    if(!keysMatch(reply.controls,Object.keys(sample.controls)))mismatch();
    for(const [id,fields] of Object.entries(sample.controls)){
      const track=next.tracks.find(t=>t.id===id);
      const changes=reply.controls[id];
      if(!keysMatch(changes,Object.keys(fields)))mismatch();
      for(const key of Object.keys(fields))track[key]=changes[key];
    }
  }
  if(sample.addTracks){
    if(!Array.isArray(reply.addTracks)||reply.addTracks.length!==sample.addTracks.length)mismatch();
    for(const {id} of sample.addTracks){
      const track=reply.addTracks.find(t=>object(t)&&t.id===id);
      if(!track||track.engine==='audio')mismatch();
      next.tracks.push(structuredClone(track));
    }
  }
  if(sample.replace){
    if(!keysMatch(reply.replace,Object.keys(sample.replace)))mismatch();
    for(const [name,lanes] of Object.entries(sample.replace)){
      const answers=reply.replace[name];
      if(!keysMatch(answers,Object.keys(lanes)))mismatch();
      const target=section(next,name);
      for(const id of Object.keys(lanes)){
        if(!answers[id])mismatch();
        const slots=lanes[id]?.lines;
        if(slots){
          const lines=answers[id]?.lines;
          if(!Array.isArray(lines)||lines.length!==slots.length||slots.some(([start],i)=>lines[i]?.[0]!==start))
            throw Error(name+'.'+id+'의 가사가 빠지거나 옮겨졌습니다. 원래 '+slots.length+'줄의 시작 위치를 모두 유지하세요.');
        }
        target.tracks[id]=structuredClone(answers[id]);
      }
    }
  }
  const checked=validate(next);
  if(!checked.valid)throw Error(checked.errors.slice(0,4).join('\n'));
  return next;
}
