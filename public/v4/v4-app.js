import { discardMedia, lastSession, rememberSession, mediaFor, keepMedia } from './local-media.js';
import { genreOf, artFor } from './covers.js';
import { vocalLanguage } from '/v4-core/diction.js';
import { compareLyrics } from '/v4-core/lyrics.js';
import { reviewScore } from '/v4-core/score-review.js';
import { createHome, toast } from './create.js';
import { SCALES, isDrumTrack } from '/v4-core/v4-catalog.js';
import { STUDIO_PRESETS } from '/v4-core/v4-presets.js';
import { compileToTimeline, isTrackAudible } from '/v4-core/v4-compiler.js';
import { importMidi } from '/v4-core/midi-import.js';
import { ideas, changes } from './ideas.js';
import { genres } from '/v4-core/genres.js';
import {repairPlan,applyRepair} from '/v4-core/score-repair.js';
import { applyScoreEdit, compactScore } from '/v4-core/score-edit.js';
import { buildLlmPrompt, buildRevisionPrompt } from '/v4-core/v4-prompt.js';
import { buildFeedbackPrompt, extractJsonFromText, suggestBracketRepair, validateAndNormalizeV4Song } from '/v4-core/v4-schema.js';
import { clearAllWorks, deleteWorkRecord, listSavedWorks, loadDraft, saveDraft, saveWorkRecord } from './v4-storage.js';
import { $, changeInstrument, color, esc, field, icon, instrumentOptions, option, time } from './studio-ui.js';
import { createEditor } from './studio-editor.js';
import { createAudio, download } from './studio-audio.js';

const state = {
  song:null, singer:"auto", installed:false, timeline:null, render:null, track:0, section:0, loopSection:null,
  workId:null, demoId:null, loop:false, offset:0, audioClips:new Map(), bankName:'GeneralUser-GS.sf2',
};
const undo = [], redo = [], origins=new WeakMap();
function pinSession(){
  if(!state.song)return;
  const {workId,demoId,song}=state;
  origins.set(song,{workId,demoId});
  // A deep link opens an example once. Later edits must survive a reload.
  if(location.search && !(demoId && !workId && firstScore)){
    const url=new URL(location.href);
    if(url.searchParams.has('trial')||url.searchParams.has('song')){
      url.searchParams.delete('trial');
      url.searchParams.delete('song');
      url.searchParams.delete('release');
      window.history.replaceState(null,'',url.href);
    }
  }
  if(demoId && !workId)return;
  rememberSession({song,workId,stamp:Date.now()}).catch(()=>{});
}
let editor, home, validation, feedback, linkTrack;
// A bad reply has no entry in the project library. Keep one original per
// tab when requesting a scoped repair, even if a manual paste replaces it.
const repairKey='acid310.repair-source';
let repairSource,repairCandidate;
try{repairSource=sessionStorage.getItem(repairKey);}catch{}
function rememberRepair(text){
  repairSource=text;
  try{
    sessionStorage.removeItem(repairKey);
    if(text)sessionStorage.setItem(repairKey,text);
  }catch{/* A storage-restricted tab can still complete a repair in memory. */}
}
const panel = $('panel');
const content = $('content');
const close = () => panel.close();
function status(message, amount=0) {
  $('homeStatus').classList.remove('error');
  $('homeStatus').dataset.ready=String(amount===1 && message.startsWith('준비 완료'));
  $('homeStatus').textContent = $('homeStatus').dataset.ready==='true' ? '' : message;
  $('renderStatus').textContent = message;
  $('renderStatus').title = message;
  $('renderStatus').classList.remove('error');
  $('progress').value = amount;
}
function warn(error) {
  const text = error?.message || String(error);
  if (panel.open) $('message').textContent = text;
  else if(document.body.dataset.page==='create'&&!$('homeStatus').getClientRects().length)toast(text);
  status(text);
  $('renderStatus').classList.add('error');
  $('homeStatus').classList.add('error');
}
function dialog(title, html) {
  $('heading').textContent = title;
  $('message').textContent = '';
  content.hidden = false;
  content.innerHTML = html ?? '';
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
}
function diagnostics(v, source, metrics) {
  const errors = v.errors ?? [];
  const warnings = [...(v.warnings ?? [])];
  if (metrics?.clipped) warnings.push('클리핑 위험이 있습니다. 마스터 게인을 확인하세요.');
  if (metrics?.lufs < -40) warnings.push('출력이 매우 작거나 무음입니다.');
  $('diagStrip').className = errors.length ? 'error' : '';
  $('diagStrip').hidden = !errors.length && !warnings.length;
  $('diagText').textContent = errors.length ? '악보를 불러오지 못했습니다.' :
    '악보를 확인하세요.';
  $('diagList').innerHTML = errors.concat(warnings).map(m=>`<li>${esc(m)}</li>`).join('');
  const offer=$('fixBracket');
  const repair=errors.length&&typeof source==='string'&&source===$('jsonInput').value&&suggestBracketRepair(source);
  offer.hidden=!repair;
  offer.onclick=null;
  if(repair){
    const insert=repair.fixes[0]?.insert;
    $('diagText').textContent=insert?'마지막 구간 뒤에 ]가 빠졌습니다.':repair.fixes.map(f=>f.before).join(' · ')+' 앞에 닫는 중괄호가 '+(repair.fixes.length===1?'하나':'하나씩')+' 더 있습니다.';
    $('diagList').replaceChildren();
    offer.textContent=insert?'] 넣고 열기':'괄호 '+repair.fixes.length+'개 빼고 열기';
    offer.title=insert?'입력한 원문은 남겨두고 sections를 닫습니다.':repair.fixes.map(f=>f.before).join(' · ')+' 앞의 }만 뺍니다. 입력한 원문은 그대로 남습니다.';
    offer.onclick=()=>{
      const expectedLyrics=$('revise').hidden&&prefs.kind!=='music'?$('lyrics').value.trim():null;
      if($('jsonInput').value!==source){offer.hidden=true;return;}
      if(openSong(repair.text,{save:true,expectedLyrics}))
        toast('괄호만 고쳐 열었습니다. 입력 칸에는 원문이 남아 있습니다.');
    };
  }
  const plan=!repair&&typeof source==='string'&&source===$('jsonInput').value?repairPlan(source,v):null;
  repairCandidate=plan?source:null;
  $('feedbackAction').textContent=plan?'오류 부분만 수정 요청':'수정 피드백 복사';
  feedback = plan?.prompt??buildFeedbackPrompt(source,v,metrics);
  if(v.lyricSpacing)feedback+='\n가사와 반주는 유지하고, 각 줄 끝에 숨 쉴 틈을 남겨 주세요.\n'+v.lyricSpacing;
  if(v.expectedLyrics)feedback+='\n주선율에서 아래 가사를 입력 순서와 횟수 그대로 부르도록 보컬 패턴만 고치세요. 반주와 곡 길이는 유지하세요.\n'+v.expectedLyrics;
  $('btnCopyFeedback').hidden = !feedback || !(errors.length || warnings.length);
  if (errors.length && document.body.dataset.page==='create') {
    $('btnCopyFeedback').scrollIntoView({block:'nearest'});
  }
}
const audio = createAudio(state,{
  status, position:sec=>document.body.dataset.page==='create'?home?.paint(sec):editor?.position(sec),onError:warn,
  onControls:playing=>home?.sync(playing),
  onReady:res=>{
    home?.ready(res);
    if(res.missingVocals?.length)$('renderStatus').textContent+=' · 가창 테이크 없음';
    if(res.singers.includes('guide'))$('renderStatus').textContent+=' · 가이드 보컬';
    if (!$('diagStrip').classList.contains('error')) diagnostics(validation,state.song,res.metrics);
  },
});
function songHeader() {
  const { song,timeline } = state;
  home?.info();
  $('scope').innerHTML=option('','곡 전체','') + option('mix','믹스만','') + song.arrangement.map((part,i)=>
    option(String(i+1), (i+1)+' · '+part.name+' ('+part.bars+'마디)', '')).join('');
  $('songTitle').textContent = song.title;
  $('songSpecs').textContent = `${timeline.totalBars}마디 · ${song.arrangement.length}구간`;
  $('bpm').value = song.bpm;
  $('swing').value = +(song.swing*100).toFixed(3);
  $('key').textContent = song.key+' '+song.scale;
  $('timeDur').textContent = '/ '+time(timeline.durationSec);
  $('undo').disabled = !undo.length;
  $('redo').disabled = $('homeRedo').disabled = !redo.length;
  $('homeUndo').disabled=$('undo').disabled;
  scopeChanged();
}
function setSong(v, { track=state.track,section=state.section,reset=false,workId=null,demoId=null,temporary=false }={}) {
  audio.invalidate();
  validation = v;
  if (reset) state.singer='auto';
  state.song = v.song;
  state.workId=workId;
  state.demoId=demoId;
  if(!temporary)pinSession();
  state.timeline = compileToTimeline(v.song);
  state.track = Math.min(v.song.tracks.length-1,track);
  state.section = Math.min(v.song.arrangement.length-1,section);
  if (reset) {
    state.offset = 0;
    state.loopSection = null;
    editor.reset();
  } else if (state.loopSection!==null) {
    state.loopSection = state.section;
    state.offset = state.timeline.sections[state.section].start.sec;
  } else if (state.offset >= state.timeline.durationSec) state.offset = 0;
  songHeader();
  if(document.body.dataset.page==='edit') editor.redraw();
  audio.paint(state.offset);
  diagnostics(v,v.song);
  const missing = v.song.tracks.filter(t=>t.engine==='audio' && !state.audioClips.has(t.clipId));
  status(missing.length ? '오디오 파일 연결 필요 · '+missing.map(t=>t.label).join(', ') : '재생 또는 내보내기를 누르면 렌더됩니다.');
}
function remember() {
  if (state.song) undo.push(state.song);
  if (undo.length>50) undo.shift();
  redo.length = 0;
  const used = new Set([...undo,state.song].flatMap(song=>song?.tracks.map(t=>t.clipId) ?? []));
  for (const id of state.audioClips.keys()) if (!used.has(id)) state.audioClips.delete(id);
}
function edit(change, options={}) {
  try {
    const song = structuredClone(state.song);
    song.version='acid310.v1';
    change(song);
    const v = validateAndNormalizeV4Song(song);
    if (!v.valid) throw Error(v.errors[0]);
    remember();
    setSong(v,options);
    return true;
  } catch (err) {
    songHeader();
    editor.redraw();
    warn(err);
    return false;
  }
}
function metadata(fn){
  const song=structuredClone(state.song);
  fn(song);
  const v=validateAndNormalizeV4Song(song);
  if(!v.valid)return warn(v.errors[0]);
  remember();
  validation=v;
  state.song=v.song;
  state.workId=state.demoId=null;
  pinSession();
  songHeader();
  if(state.render)home.ready(state.render);
}
function travel(from,to) {
  if (!from.length) return;
  editor.reset();
  to.push(state.song);
  const prior=from.pop();
  setSong(validateAndNormalizeV4Song(prior),origins.get(prior));
  toast(from===undo?'실행을 취소했습니다.':'다시 적용했습니다.');
}
let firstScore=true;
function openSong(input, { play=false, render=false, save=false, clips, demoId=null,workId=null,temporary=false,expectedLyrics=null }={}) {
  try {
    const data=typeof input==='string'?extractJsonFromText(input):input;
    const repaired=data?.version==='acid310.repair'?applyRepair(repairSource,data):null;
    const v = validateAndNormalizeV4Song(repaired??(['acid310.edit','acid310.mix'].includes(data?.version) ? applyScoreEdit(state.song,data) : data));
    if(v.valid&&expectedLyrics){
      const lyrics=compareLyrics(compileToTimeline(v.song),expectedLyrics);
      if(lyrics?.spacing&&v.song.tracks.find(t=>t.id===lyrics.track)?.params.breathMode!=='off'){
        v.warnings.push(lyrics.spacing);
        v.lyricSpacing=expectedLyrics;
      }
      if(lyrics&&!lyrics.match){
        v.warnings.push(lyrics.message);
        v.expectedLyrics=expectedLyrics;
      }
    }
    diagnostics(v,repaired??input);
    if (!v.valid) {
      if(panel.open||document.body.dataset.page!=='create')warn(v.errors[0]);
      return false;
    }
    remember();
    // Keep an undo step pointing at the correct audio even if this project
    // uses the same clipId as a different take in the current session.
    if (clips) for (const [id, channels] of clips) {
      const next = state.audioClips.has(id) ? 'clip_'+crypto.randomUUID() : id;
      if (next !== id) for (const t of v.song.tracks) if (t.clipId === id) t.clipId = next;
      state.audioClips.set(next, channels);
    }
    const firstPattern = v.song.patterns[v.song.arrangement[0].pattern];
    const focus = v.song.tracks.findIndex(t=>!isDrumTrack(t) && firstPattern.tracks[t.id]?.some(e=>e.notes.length>1));
    const revised=data?.version==='acid310.edit'?data.section-1:0;
    setSong(v,{track:Math.max(0,focus),section:revised,reset:true,demoId,workId,temporary});
    if(firstScore && !temporary && prefs.scopeTitle===v.song.title && prefs.scope &&
        [...$('scope').options].some(o=>o.value===prefs.scope))$('scope').value=prefs.scope;
    firstScore=false;
    if(data?.version==='acid310.edit'){
      $('scope').value=String(revised+1);
      $('playScope').disabled=false;
      audio.seek(state.timeline.sections[revised].start.sec);
    }else if(data?.version==='acid310.mix')$('scope').value='mix';
    scopeChanged();
    if(repaired){
      $('jsonInput').value=JSON.stringify(repaired);
      draft();
      rememberRepair(null);
    }else if(input===$('jsonInput').value)rememberRepair(null);
    close();
    if (play) {
      audio.play();
      if (document.body.dataset.page==='create') {
        $('listen').scrollTop=0;
        home.showPane('listen');
      }
    }
    else if (render) audio.render(true);
    if (save) saveProject(false).catch(warn);
    return true;
  } catch (err) {
    diagnostics({valid:false,errors:[err.message],warnings:[]},input);
    if(panel.open||document.body.dataset.page!=='create')warn(err);
    return false;
  }
}
editor = createEditor(state,{
  edit,seek:audio.seek,pickAudio,audition:audio.audition,stopAudition:audio.stopAudition,
  setSection:index=>{
    state.section=index;
    if (state.loopSection!==null) audio.loopSection(index);
  },
  loopSection:()=>audio.loopSection(state.loopSection===null?state.section:null),
});

function projects() {
  dialog('프로젝트',`<div class="row wrap">
      <button id="blank" class="accent">${icon('plus')}새 곡</button>
      <button id="openFile">${icon('folder')}ZIP · JSON · MIDI 열기</button>
      <button id="openEditor">JSON 편집</button>
      <button id="projectSettings">곡 설정</button>
    </div>
    <h3>예제 곡</h3>
    <div class="examples">${STUDIO_PRESETS.map((p,i)=>`<button data-song="${i}" style="--tint:${color(i)}">
      <strong>${esc(p.title)}</strong><span>${esc(p.genre)} · ${p.bpm} BPM · ${p.bars}마디</span></button>`).join('')}</div>
    <button id="snow" class="quiet">첫눈의 역 · 그랜드 피아노와 앰비언트 신스</button>
    <p>편곡에서 클립을 눌러 피아노 롤을 엽니다. 재생은 Space, 저장은 Ctrl+S, 실행 취소는 Ctrl+Z입니다.</p>`);
  $('snow').onclick = async () => {
    const button = $('snow');
    button.disabled = true;
    try {
      const response = await fetch('/v4/first-snow.json');
      if (!response.ok) throw Error('첫눈의 역 악보를 읽지 못했습니다.');
      const score = await response.json();
      if (panel.open && button.isConnected) openSong(score, {play:true});
    } catch (error) { warn(error); }
    finally { button.disabled = false; }
  };
  $('openFile').onclick = ()=>$('jsonFile').click();
  $('openEditor').onclick = () => { composer('json'); $('currentJson').click(); };
  $('projectSettings').onclick = settings;
  $('blank').onclick = () => openSong({
    version:'acid310.v1',title:'새 곡',bpm:120,key:'C',scale:'major',
    tracks:[{id:'piano',engine:'sf2',preset:'grand_piano'}],
    patterns:{part1:{bars:4,tracks:{}}},arrangement:[{name:'첫 구간',pattern:'part1',bars:4}],
  });
  content.querySelectorAll('[data-song]').forEach(b=>{
    b.onclick = () => openSong(STUDIO_PRESETS[b.dataset.song].song,{render:true});
  });
}
function settings() {
  const s = state.song;
  dialog('곡 설정',`<label>제목<input type="text" maxlength="160" id="title" value="${esc(s.title)}"></label>
    <div class="row wrap"><label>조성<input type="text" id="root" maxlength="2" value="${esc(s.key)}"></label>
      <label>음계<select id="scale">${Object.keys(SCALES).map(k=>option(k,k,s.scale)).join('')}</select></label>
      ${field('전체 이조 (반음)','transpose',0,-48,48,1)}
    </div><p>조성과 음계는 악보의 기준 정보입니다. 이조는 드럼과 오디오를 제외한 음표에 적용합니다.</p>
    <button id="apply" class="accent">설정 적용</button>`);
  $('apply').onclick = () => {
    const delta = content.querySelector('[data-field]').valueAsNumber;
    if (!Number.isInteger(delta) || Math.abs(delta)>48) return warn('이조는 −48부터 48까지 정수로 입력하세요.');
    if (edit(song=>{
      song.title=$('title').value;
      song.key=$('root').value.trim();
      song.scale=$('scale').value;
      for (const t of song.tracks) {
        if (isDrumTrack(t) || t.engine==='audio') continue;
        for (const p of Object.values(song.patterns)) for (const e of p.tracks[t.id]??[]) e.notes=e.notes.map(n=>n+delta);
      }
    })) close();
  };
}
function masterSettings() {
  const m = state.song.master;
  const meters = state.render?.quick?null:state.render?.metrics;
  dialog('마스터 설정',`${meters?`<p>음량 보정 ${meters.matchDb.toFixed(1)} dB · 리미터 최대 감쇄 ${meters.gainReductionDb.toFixed(1)} dB</p>`:''}<label><input type="checkbox" id="balance" ${m.balance?'checked':''}> 악기별 기준 음량 보정</label>
    <label><input type="checkbox" id="recordings" ${m.recordings?'checked':''}> 녹음 악기 우선 사용</label>
    <label><input type="checkbox" id="legacyTone" ${m.legacyTone?'checked':''}> ACID309 신스 음색과 SF2 페이더</label>
    <div class="row wrap">
      ${field('목표 LUFS','targetLufs',m.targetLufs??'',-24,-10,.1)}
      ${field('피크 상한 (dB)','ceilingDb',m.ceilingDb,-6,-.5,.1)}
      ${field('마스터 게인 (dB)','gain',m.gain,-24,12,.1)}
    </div>
    <p>목표 LUFS를 비우면 수동 게인을 유지합니다. 피크에 따라 목표 음량에 도달하지 못할 수 있습니다.</p>
    <h3>공간</h3><div class="row wrap">
      <label>리버브<select id="roomType">${option('room','룸',state.song.reverb.space)}${option('hall','홀',state.song.reverb.space)}</select></label>
      ${field('잔향','decay',state.song.reverb.decay,0,1,.01)}
      ${field('고역 감쇠','damping',state.song.reverb.damping,0,1,.01)}
      ${field('리버브 게인 (dB)','returnGain',state.song.reverb.gain,-24,0,.1)}
    </div>
    <h3>버스 게인 (dB)</h3><div class="row wrap">
      ${['opendaw','sf2','studio','vocal','audio'].map(k=>field(k,k+'Gain',m[k+'Gain'],-24,12,.1)).join('')}
    </div>
    <button id="apply" class="accent">적용 후 렌더</button>`);
  $('apply').onclick = () => {
    if (edit(song=>{
      song.reverb.space=$('roomType').value;
      song.master.balance=$('balance').checked;
      song.master.recordings=$('recordings').checked;
      song.master.legacyTone=$('legacyTone').checked;
      for (const el of content.querySelectorAll('[data-field]')) {
        const k = el.dataset.field;
        if(['decay','damping','returnGain'].includes(k))song.reverb[k==='returnGain'?'gain':k]=el.valueAsNumber;
        else if (k==='targetLufs'&&!el.value) delete song.master[k];
        else song.master[k]=el.valueAsNumber;
      }
    })) { close(); audio.render(); }
  };
}
function addTrack() {
  dialog('트랙 추가',`<label>악기<select id="patch">${instrumentOptions('sf2/grand_piano')}</select></label>
    <label>트랙 이름<input id="newLabel" type="text" maxlength="160" placeholder="기본 악기 이름 사용"></label>
    <div class="row wrap"><button id="add" class="accent">트랙 추가</button><button id="voice">${icon('mic')}보컬</button>
      <button id="clip">${icon('wave')}오디오 파일</button></div>
    <p>보컬은 한 음에 한 음절씩 입력합니다. 녹음이나 외부 보컬 합성 결과는 오디오 파일로 추가하세요.</p>`);
  $('add').onclick = () => {
    const id = newTrackId();
    const t = { id, label:$('newLabel').value.trim() || id };
    changeInstrument(t,$('patch').value);
    if (edit(song=>song.tracks.push(t),{track:state.song.tracks.length})) {
      close();
      document.querySelector('[data-tab="roll"]').click();
      $('arranger').scrollTop = $('arranger').scrollHeight;
    }
  };
  $('voice').onclick = () => { $('patch').value='vocal/voice'; $('add').click(); };
  $('clip').onclick = () => pickAudio();
}
function newTrackId() {
  let i = 1;
  while (state.song.tracks.some(t=>t.id==='track'+i)) i++;
  return 'track'+i;
}
function pickAudio(id=null) {
  linkTrack=id;
  $('audioFile').click();
}
async function importAudio(file) {
  const parent = state.song;
  const target = linkTrack;
  const decoder = new OfflineAudioContext(2,1,48000);
  const buf = await decoder.decodeAudioData(await file.arrayBuffer());
  if (parent!==state.song) throw Error('곡이 바뀌었습니다. 파일을 다시 연결하세요.');
  if (buf.numberOfChannels>2) throw Error("모노 또는 스테레오 파일을 선택하세요.");
  const stereo = Array.from({length:buf.numberOfChannels},(_,i)=>buf.getChannelData(i));
  const clipId = 'clip_'+crypto.getRandomValues(new Uint32Array(4)).join('_');
  const index = target ? parent.tracks.findIndex(t=>t.id===target) : parent.tracks.length;
  if (edit(song=>{
    if (target) song.tracks[index].clipId=clipId;
    else song.tracks.push({id:newTrackId(),label:file.name.slice(0,160),engine:'audio',clipId,startBeat:0});
  },{track:index})) {
    state.audioClips.set(clipId,stereo);
    close();
    document.querySelector('[data-tab="roll"]').click();
    $('arranger').scrollTop = !target ? $('arranger').scrollHeight : $('arranger').scrollTop;
    status(`${file.name} · ${time(buf.duration)} · 48 kHz`);
  }
}
async function saveProject(announce=true) {
  const {song,timeline,render,audioClips} = state;
  if(!song)return;
  const hasAudio=song.tracks.some(t=>t.engine==='audio');
  const clips=new Map(audioClips);
  const record=await saveWorkRecord({
    title:song.title,bpm:song.bpm,key:song.key,scale:song.scale,bars:timeline.totalBars,
    durationSec:timeline.durationSec,trackCount:song.tracks.length,lufs:render?.metrics.lufs,
    lyrics:$('lyrics').value,kind:prefs.kind,genre:song.genre||genreOf(song,home.library.demo()).name,
    cover:artFor(song,home.library.demo()),lengthMode:prefs.lengthMode,seconds:prefs.seconds,requestedBars:prefs.bars,
    revisionInput:$('revisionInput').value,hasAudio,promptDesc:$('promptDesc').value.trim(),
    jsonText:JSON.stringify(song),source:'acid310',
  });
  const kept=!hasAudio||await keepMedia(record,song,clips);
  if (song===state.song) {
    state.workId=record.id;
    pinSession();
    audio.rememberPreview();
  }
  const list=await home.library.refresh(song===state.song?'saved':'');
  if(list && !list.some(w=>w.id===record.id)) throw Error('저장 공간이 부족합니다. JSON으로 내보내세요.');
  if(announce||!kept) {
    const note=!kept?'악보만 저장됐습니다. 연결한 녹음은 프로젝트 ZIP으로 내보내세요.':
      hasAudio?'악보와 연결한 녹음을 이 브라우저에 저장했습니다.':'최근 작업에 저장했습니다.';
    if(document.body.dataset.page==='create')toast(note);
    else status(note,1);
  }
  return record;
}

async function restoreWork(w,{play=false,valid=()=>true,restoreText=true}={}){
  const clips=w.hasAudio?await mediaFor(w):undefined;
  if(!valid())return false;
  const ok=openSong(w.jsonText,{workId:w.id,play:play&&(!w.hasAudio||!!clips),render:!play&&(!w.hasAudio||!!clips),clips});
  if(!ok)return false;
  if(restoreText){
    $('promptDesc').value=w.promptDesc??'';
    $('promptDesc').dispatchEvent(new Event('input'));
    $('lyrics').value=w.lyrics??'';
    $('revisionInput').value=w.revisionInput??'';
    $('lyricBox').open=Boolean($('lyrics').value.trim());
    prefs.lengthMode=$('lengthMode').value=w.lengthMode==='bars'?'bars':'seconds';
    if(w.seconds)prefs.seconds=w.seconds;
    if(w.requestedBars)prefs.bars=w.requestedBars;
    lengths();
    document.querySelector('[data-kind="'+(['music','song'].includes(w.kind)?w.kind:'auto')+'"]').click();
  }
  if(w.hasAudio&&!clips)toast('이 작업의 녹음이 없습니다. 프로젝트 ZIP을 열거나 파일을 다시 연결하세요.');
  return true;
}

async function history() {
  const list = await listSavedWorks();
  dialog('작업 내역',`<p>이 브라우저에 악보를 최대 50개까지 보관합니다. 다른 컴퓨터로 옮길 때는 프로젝트 ZIP을 사용하세요. 외부 SF2는 다시 연결해야 합니다.</p>
    ${list.map((w,i)=>`<div class="row history-entry">
      <button data-restore="${i}"><strong>${esc(w.title)}</strong>
      <span>${esc(new Date(w.savedAt).toLocaleString('ko-KR'))} · ${esc(w.bpm)} BPM · ${esc(w.bars)}마디</span></button>
      <button data-remove="${i}" aria-label="악보 삭제">${icon('trash')}</button></div>`).join('')}
    ${list.length?'<button id="clearHistory">전체 삭제</button>':'<p>저장한 악보가 없습니다.</p>'}`);
  content.querySelectorAll('[data-restore]').forEach(b=>{
    b.onclick=()=>restoreWork(list[b.dataset.restore]).catch(warn);
  });
  content.querySelectorAll('[data-remove]').forEach(b=>{
    b.onclick = async () => {
      if (!confirm('저장된 악보를 삭제할까요?')) return;
      const id=list[b.dataset.remove].id;
      await deleteWorkRecord(id);
      await discardMedia(id);
      if(state.workId===id)state.workId=null;
      await home.library.refresh();
      await history();
    };
  });
  if ($('clearHistory')) $('clearHistory').onclick = async () => {
    if (!confirm('저장된 악보를 모두 삭제할까요?')) return;
    await clearAllWorks();
    await discardMedia();
    state.workId=null;
    await home.library.refresh();
    await history();
  };
}
function exportsPanel() {
  const {tracks} = state.song;
  const has = type=>tracks.some(t=>t.engine===type && isTrackAudible(state.song,t));
  const button = (fmt,name,disabled=false)=>`<button data-export="${fmt}" ${disabled?'disabled':''}>${name}</button>`;
  dialog('내보내기',`<h3>마스터 · 48 kHz 스테레오</h3>
    <div class="row wrap">${button('wav','WAV 24-bit')+button('wav32','WAV 32-bit float')+button('wav16','WAV 16-bit')+button('mp3','MP3 192k')+button('mp3-320','MP3 320k')}</div>
    ${has('vocal')&&state.singer==='auto'?'<p>가창 테이크가 없는 성부는 오디오에서 제외됩니다. 가사와 음표는 JSON과 USTX에 남습니다.</p>':''}
    ${has('vocal')?'<p>CHiAKi로 만든 곡의 표기 문구는 Vocal: CHiAKi (DiffSinger)입니다.</p>':''}
    <h3>악보와 프로젝트</h3>
    <div class="row wrap">${button('zip','프로젝트 ZIP')+button('json','JSON')+button('midi','MIDI')+button('ustx','OpenUtau · USTX',
      !state.timeline.tracks.some(t=>t.engine==='vocal'&&t.notes.length))+button('od','openDAW · OD',!has('opendaw'))}</div>
    <p>ZIP은 악보와 연결된 오디오 원본 전체를 48 kHz WAV로 묶습니다. 잘라낸 부분과 음소거한 녹음도 저장됩니다. 사용자 SF2는 별도로 보관하세요. JSON은 악보만, OD는 openDAW 트랙만 담습니다.</p>
    <h3>개별 트랙 · WAV 32-bit float</h3>
    <div class="row"><select id="stemTrack" aria-label="내보낼 트랙">${tracks.filter(t=>isTrackAudible(state.song,t)).map(t=>option(t.id,t.label,tracks[state.track].id)).join('')}</select>
      ${button('track','트랙 저장',!tracks.some(t=>isTrackAudible(state.song,t)))}</div>
    <h3>엔진별 스템 · WAV 32-bit float</h3>
    <div class="row wrap">${['opendaw','sf2','studio','vocal','audio'].map((k,i)=>button('wav-'+k,['openDAW','SF2','ACID310','보컬','오디오'][i],!has(k))).join('')}</div>`);
  content.querySelectorAll('[data-export]').forEach(b=>{
    b.onclick=async()=>{
      const label = b.textContent;
      b.disabled=true; b.textContent='준비 중…';
      try {
        if (b.dataset.export === 'zip') {
          const { packProject } = await import('/v4-core/project-archive.js');
          download(state.song, packProject(state.song,state.audioClips), 'application/zip', '.acid310.zip');
        } else await audio.exportFile(b.dataset.export,$('stemTrack').value);
      } catch(err) { warn(err); }
      finally { b.disabled=false; b.textContent=label; }
    };
  });
}

const QUICK_LENGTHS = {bars:[8,16,32,64],seconds:[30,60,90,120]};
const prefs = { lengthMode:'seconds',seconds:60,bars:16,...loadDraft() };
function draft() {
  const raw=$('jsonInput').value;
  $('btnRenderJson').hidden=!raw.trim();
  $('applyJson').disabled=!raw.trim();
  $('clearJson').disabled=!raw;
  saveDraft({kind:prefs.kind,lyrics:$('lyrics').value,lengthMode:prefs.lengthMode,seconds:prefs.seconds,bars:prefs.bars,
    promptDesc:$('promptDesc').value,revisionInput:$('revisionInput').value,jsonInput:raw,
    scope:$('scope').value,scopeTitle:state.song?.title??prefs.scopeTitle});
}
function lengths() {
  const mode=prefs.lengthMode, unit=mode==='bars'?'마디':'초';
  const custom=!QUICK_LENGTHS[mode].includes(prefs[mode]);
  $('lengths').innerHTML = QUICK_LENGTHS[mode].map(n=>
    '<button data-length="'+n+'" aria-pressed="'+(prefs[mode]===n)+'">'+n+unit+'</button>').join('');
  $('lengths').querySelectorAll('button').forEach(b=>{
    b.onclick=()=>{ prefs[mode]=Number(b.dataset.length); lengths(); draft(); };
  });
  $('customLength').setAttribute('aria-pressed',custom);
  $('customLength').setAttribute('aria-label','길이 직접 입력 · '+prefs[mode]+unit);
  $('customLength').innerHTML=custom?esc(prefs[mode])+unit:icon('edit');
}
function composer(mode) {
  close();
  home.page(true);
  if (mode!=='json') home.switchMode('compose');
  home.showPane('write');
  $(mode==='json'?'jsonInput':'promptDesc').focus();
}
function buildRequest(revise=!$('revise').hidden) {
  if(revise){
    const scope=$('scope').value;
    const fallback=scope==='mix'?'주선율이 잘 들리도록 음량과 공간감을 정리해 줘.':'곡에 자연스러운 변주를 추가해 줘.';
    return buildRevisionPrompt(state.song,$('revisionInput').value.trim()||fallback,
      {compact:true,mixOnly:scope==='mix',section:Number(scope)||null});
  }
  const lyrics=$('lyrics').value.trim();
  const language=vocalLanguage($('promptDesc').value,lyrics);
  const voice=prefs.kind==='music'?'보컬 없이 연주곡으로 만들어 줘.':
    lyrics?'':
    prefs.kind==='song'?({ko:'한국어',en:'영어',ja:'일본어'})[language]+' 가사를 쓰고 보컬 멜로디와 함께 넣어 줘.':'';
  const description=$('promptDesc').value.trim()||'여유로운 템포로 피아노 선율을 중심에 두고 작곡해 줘.';
  return buildLlmPrompt({lengthMode:prefs.lengthMode,bars:prefs.bars,targetSeconds:prefs.seconds,
    compact:true,lyrics:prefs.kind==='music'?'':lyrics,description:[description,voice].filter(Boolean).join('\n곡 유형은 다음 지시를 우선해 줘.\n'),includeExample:true});
}
function showText(text,manual=false) {
  dialog(manual?'직접 복사':'LLM에 보낼 요청문',
    (manual?'<p>전체를 선택했습니다. Ctrl+C 또는 ⌘+C로 복사하세요.</p>':'')+
    '<textarea class="promptPreview" id="promptPreview" aria-label="복사할 내용" spellcheck="false" readonly></textarea>'+
    '<div class="row wrap"><button id="selectAll">전체 선택</button>'+
    (manual?'':'<button class="accent" id="copyPreview">'+icon('copy')+'요청문 복사</button>')+
    '<span class="spacer"></span><span class="mono">'+text.length.toLocaleString('ko-KR')+'자</span></div>');
  $('promptPreview').value=text;
  $('selectAll').onclick=()=>$('promptPreview').select();
  if(manual)$('promptPreview').select();
  else $('copyPreview').onclick=()=>copy(text);
}
async function copy(text,message='복사했습니다. 사용 중인 AI 대화창에 붙여넣으세요.') {
  if(!text)return;
  try {
    await navigator.clipboard.writeText(text);
    if(panel.open)close();
    toast(message);
  } catch {
    showText(text,true);
  }
}
function scopeChanged(){
  const scope=$('scope').value;
  if($('playScope').dataset.listening)audio.stop(false);
  $('playScope').disabled=!Number(scope);
  for(const [index,button] of [...$('parts').children].entries()){
    button.classList.toggle('editing',index+1===Number(scope));
  }
  const examples=scope==='mix'?changes.mix:scope?changes.part:changes.all;
  $('revisionInput').placeholder=Object.values(examples)[0];
  $('revisions').replaceChildren(...Object.entries(examples).map(([label,text])=>{
    const b=document.createElement('button');
    b.textContent=label;
    b.title=text;
    b.onclick=()=>{
      const input=$('revisionInput');
      input.value=[...new Set([input.value.trim(),text].filter(Boolean))].join('\n');
      draft();
      input.focus();
    };
    return b;
  }));
}
function review() {
  const result=reviewScore(state.song,state.timeline,validation?.expectedLyrics??validation?.lyricSpacing);
  const lines=['가장 긴 한 마디 반복 '+result.longest_same_bar+'회'];
  if(result.breaths?.length)lines.push('들숨 '+result.breaths.length+'곳');
  if(result.end_space_sec!==null)lines.push('마지막 음 뒤 '+result.end_space_sec.toFixed(2)+'초');
  dialog('편곡 점검','<p>'+lines.join(' · ')+'</p>'+
    (result.hints.length?result.hints.map((h,i)=>'<div class="reviewItem"><p>'+esc(h.message)+'</p>'+
      '<button data-hint="'+i+'">'+icon('edit')+'수정 요청</button></div>').join(''):
      '<p>악보에서 긴 반복이나 음역 이탈 등 두드러진 문제를 찾지 못했습니다. 실제 소리로 전환과 음량을 확인해 보세요.</p>'));
  content.querySelectorAll('[data-hint]').forEach(b=>b.onclick=()=>{
    const h=result.hints[b.dataset.hint];
    close();
    $('scope').value=h.sections?.length===1?String(h.sections[0]):'';
    scopeChanged();
    const old=$('revisionInput').value.trim();
    $('revisionInput').value=[old,'다음 편곡 점검 내용을 반영해 줘. '+h.message+(h.kind==='lyrics'?'\n주선율에서 다음 가사를 입력 순서와 횟수 그대로 불러 줘.\n'+validation.expectedLyrics:'')].filter(Boolean).join('\n');
    draft();
    home.switchMode('revise',true);
  });
}
function wireComposer() {
  const input=$('jsonInput'), lyricBox=$('lyricBox'), lyrics=$('lyrics');
  function kind(value) {
    prefs.kind=['song','music'].includes(value)?value:'auto';
    document.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',prefs.kind===b.dataset.kind));
    lyricBox.hidden=prefs.kind==='music';
    lyrics.hidden=lyricBox.hidden||!lyricBox.open;
  }
  lyricBox.ontoggle=()=>{lyrics.hidden=lyricBox.hidden||!lyricBox.open;};
  document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{kind(b.dataset.kind);draft();});
  lyrics.value=prefs.lyrics??'';
  lyrics.oninput=()=>{ if(lyrics.value.trim())kind('song');draft(); };
  lyricBox.open=Boolean(lyrics.value.trim());
  kind(prefs.kind);
  let priorDescription;
  function keepDescription() {
    if (priorDescription || !$('promptDesc').value) return;
    priorDescription={text:$('promptDesc').value,kind:prefs.kind};
    $('revertDesc').hidden=false;
  }
  function endPreview(){
    priorDescription=null;
    $('revertDesc').hidden=true;
  }
  $('revertDesc').onclick=()=>{
    if (!priorDescription) return;
    $('promptDesc').value=priorDescription.text;
    kind(priorDescription.kind);
    endPreview();
    draft();
  };
  $('promptDesc').addEventListener('input',endPreview);
  const browse=open=>{
    $('ideas').hidden=!open;
    $('browseIdeas').setAttribute('aria-expanded',open);
  };
  $('browseIdeas').onclick=()=>browse($('ideas').hidden);
  $('ideas').innerHTML=genres.map(g=>'<button data-key="'+g.id+'">'+esc(g.name)+'</button>').join('');
  $('ideas').querySelectorAll('button').forEach(b=>{
    b.title=ideas[b.dataset.key];
    b.onclick=()=>{
      keepDescription();
      $('promptDesc').value=ideas[b.dataset.key];
      kind(lyrics.value.trim()||['pop','vocal-synth','ballad'].includes(b.dataset.key)?'song':'music');
      browse(false);
      draft();
    };
  });
  $('lengthMode').value = prefs.lengthMode = prefs.lengthMode==='bars'?'bars':'seconds';
  $('lengthMode').onchange = e=>{ prefs.lengthMode=e.target.value; lengths(); draft(); };
  $('customLength').onclick=()=>{
    const mode=prefs.lengthMode, bars=mode==='bars', min=bars?1:2, max=bars?256:720;
    dialog('길이 직접 입력','<form class="row" id="lengthForm"><input type="number" required id="lengthValue" aria-label="길이" min="'+min+'" max="'+max+'" value="'+esc(prefs[mode])+'">'+
      '<label for="lengthValue">'+(bars?'마디':'초')+' ('+min+'–'+max+')</label><span class="spacer"></span><button class="accent">적용</button></form>');
    $('lengthValue').select();
    $('lengthForm').onsubmit=e=>{
      e.preventDefault();
      prefs[mode]=$('lengthValue').valueAsNumber;
      lengths();draft();
      close();
    };
  };
  lengths();
  for(const id of ['promptDesc','revisionInput','jsonInput']){
    $(id).value=prefs[id]??(id==='promptDesc'?ideas.pop:'');
    $(id).oninput=draft;
  }
  $('clearDesc').onclick=()=>{
    keepDescription();
    $('promptDesc').value='';
    draft();
    $('promptDesc').focus();
  };
  $('inspire').onclick=()=>{
    const choices=[...$('ideas').querySelectorAll('button')].filter(b=>ideas[b.dataset.key]!==$('promptDesc').value);
    choices[Math.floor(Math.random()*choices.length)].click();
  };
  $('btnCopyPrompt').onclick=()=>copy(buildRequest(false));
  $('btnCopyRevision').onclick=()=>copy(buildRequest(true));
  $('previewPrompt').onclick=()=>showText(buildRequest());
  $('scoreCopy').onclick=()=>copy(JSON.stringify(compactScore(state.song)),'현재 곡의 전체 JSON을 복사했습니다.');
  $('scope').onchange=()=>{scopeChanged();draft();};
  $('playScope').onclick=()=>{
    const part=state.timeline.sections[Number($('scope').value)-1];
    if(!part)return;
    if($('playScope').dataset.listening==='yes')return audio.stop(false);
    audio.stop(false);audio.seek(part.start.sec);
    audio.play(part);
    $('playScope').dataset.listening='yes';
    $('playScope').innerHTML=icon('pause');
  };
  $('review').onclick=review;
  for (const [id,action] of [['promptDesc','btnCopyPrompt'],['lyrics','btnCopyPrompt'],['jsonInput','btnRenderJson'],['revisionInput','btnCopyRevision']]) {
    $(id).onkeydown=e=>{
      if(!e.isComposing && e.key==='Enter' && (e.ctrlKey||e.metaKey)){e.preventDefault();$(action).click();}
    };
  }
  function setReply(text){
    input.value=text;
    $('diagStrip').hidden=true;
    draft();
  }
  function accept(play){
    if(!input.value.trim()){input.focus();return;}
    const expectedLyrics=$('revise').hidden&&prefs.kind!=='music'?lyrics.value.trim():null;
    if(!openSong(input.value,{play,save:true,expectedLyrics})){
      home.showPane('write');
      $('diagStrip').scrollIntoView({block:'nearest'});
    }else if(validation.expectedLyrics)toast('입력한 가사와 다른 부분이 있습니다. 수정 피드백을 확인하세요.');
    else if(validation.lyricSpacing)toast('가사는 일치합니다. 줄 끝의 짧은 쉼을 확인하세요.');
    else if(!play)toast('악보를 열었습니다.');
  }
  $('currentJson').onclick=()=>setReply(JSON.stringify(state.song));
  $('readJson').onclick=()=>$('jsonFile').click();
  $('clearJson').onclick=()=>{rememberRepair(null);setReply('');input.focus();};
  $('btnRenderJson').onclick=()=>accept(true);
  $('applyJson').onclick=()=>accept(false);
  $('btnPaste').onclick=async()=>{
    const song=state.song, before=input.value;
    let text='';
    try {text=await navigator.clipboard.readText();} catch { /* Manual paste below. */ }
    if(song!==state.song||before!==input.value||panel.open)return;
    if(!text?.trim()){
      input.focus();input.select();
      toast('응답 칸에 직접 붙여넣고 Ctrl 또는 ⌘ + Enter를 누르세요.');
      return;
    }
    setReply(text);
    accept(true);
  };
  window.addEventListener('paste',e=>{
    if(panel.open||document.body.dataset.page!=='create'||e.target.closest('input,textarea,select,[contenteditable]'))return;
    const text=e.clipboardData?.getData('text/plain');
    if(!text?.includes('{'))return;
    e.preventDefault();
    home.showPane('write');
    setReply(text);
    input.focus();
    input.setSelectionRange(0,0);
  });
  input.addEventListener('input',()=>{if($('diagStrip').classList.contains('error'))$('diagStrip').hidden=true;});
  $('btnCopyFeedback').onclick=()=>{
    if(repairCandidate){
      if(input.value!==repairCandidate)return;
      rememberRepair(repairCandidate);
      return copy(feedback,'오류가 있는 부분만 요청합니다. 답변을 이 칸에 그대로 붙여넣으세요.');
    }
    return copy(feedback);
  };
  $('btnRenderJson').hidden=!input.value.trim();
  $('applyJson').disabled=!input.value.trim();
  $('clearJson').disabled=!input.value;
}

function readFile(id, action) {
  $(id).onchange = async e=>{
    const file = e.target.files[0];
    e.target.value='';
    if (!file) return;
    try { await action(file); } catch (err) { warn(err); }
  };
}
async function init() {
  document.querySelectorAll('[data-icon]').forEach(el=>{ el.outerHTML=icon(el.dataset.icon); });
  $('projects').onclick = projects;
  $('ai').onclick = () => composer('compose');
  $('save').onclick = () => saveProject().catch(warn);
  $('history').onclick = () => history().catch(warn);
  $('export').onclick = exportsPanel;
  $('undo').onclick = () => travel(undo,redo);
  $('redo').onclick = () => travel(redo,undo);
  $('close').onclick = close;
  $('addTrack').onclick = addTrack;
  $('key').onclick = settings;
  $('bpm').onchange = e=>edit(song=>{ song.bpm=e.target.valueAsNumber; });
  $('swing').onchange = e=>edit(song=>{ song.swing=e.target.valueAsNumber/100; });
  $('master').onclick = masterSettings;
  home=createHome(state,{audio,openSong,editor,dialog,warn,restoreWork,metadata,edit});
  wireComposer();
  readFile('audioFile',importAudio);
  readFile('jsonFile',async file=>{
    if (/\.zip$/i.test(file.name)) {
      const { unpackProject, MAX_PROJECT_BYTES } = await import('/v4-core/project-archive.js');
      if (file.size > MAX_PROJECT_BYTES) throw Error('프로젝트 ZIP은 최대 320 MiB입니다.');
      const { song, audioClips } = unpackProject(await file.arrayBuffer());
      if (openSong(song,{clips:audioClips,save:true})) status('프로젝트 복원 · 오디오 '+audioClips.size+'개');
      return;
    }
    if (/\.midi?$/i.test(file.name)) {
      const {song,warnings} = importMidi(await file.arrayBuffer(),{title:file.name.replace(/\.midi?$/i,'')});
      if (openSong(song,{save:true}) && warnings.length) dialog('MIDI 가져오기',`<ul>${warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>`);
    } else {
      $('jsonInput').value=await file.text();
      composer('json');
      draft();
      openSong($('jsonInput').value,{save:true});
    }
  });
  const bank = async file=>{ await audio.setBank(file); editor.redraw(); status('사운드폰트 변경 · '+state.bankName); };
  readFile('bankFile',bank);
  $('bankFile').addEventListener('reset', () => bank(null).catch(warn));
  window.addEventListener('keydown',e=>{
    if (e.isComposing || panel.open || e.target.matches('textarea,input,select')) return;
    const key=e.key.toLowerCase();
    if ((e.ctrlKey||e.metaKey) && ['s','z','y'].includes(key)) {
      e.preventDefault();
      $(key==='s'?'save':key==='y'||e.shiftKey?'redo':'undo').click();
    } else if (e.code==='Space' && !e.repeat && !e.target.matches('button,summary')) {
      e.preventDefault();
      $('btnPlay').click();
    } else if (e.key==='Delete' && document.body.dataset.page==='edit') editor.deleteNote();
    else if (e.key==='Escape') $('shade').click();
  });
  const config=fetch('/v4-static-config.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(cfg=>{
    state.installed=Boolean(cfg?.singer);
    if (cfg?.staticMode) document.querySelectorAll('[data-node-only]').forEach(el=>{el.hidden=true;});
  }).catch(()=>{});
  const [rows,last]=await Promise.all([home.library.refresh('start'),lastSession(),config]);
  if(state.song)return;
  const params=new URLSearchParams(location.search);
  const trial=params.get('trial');
  if(['park','harbor','breaks','moon','floor','park-before','harbor-before','drop','band','carousel-band'].includes(trial)||/^(?:floor-(?:sol|luna)-[569]|moon-(?:sol|luna)-[5-9]|(?:park|harbor|breaks|moon|floor)-(?:sol|luna)-10)$/.test(trial)){
    try {
      const file=await fetch('/v4/trials/'+trial+'.json');
      if(file.ok && openSong(await file.text(),{render:true,temporary:true})){
        if(matchMedia('(max-width:860px)').matches)home.showPane('listen');
        return;
      }
    } catch { /* Use the default project when offline. */ }
    toast('실험 악보를 불러오지 못했습니다.');
  }
  const name = params.get('song');
  const release=params.get('release');
  if(release==='1.6'&&['letters','shallows','pressure','carousel','paper-moon'].includes(name)||
     release==='1.8'&&['moon','floor','letters','shallows','pressure','carousel','paper-moon'].includes(name)){
    try{
      const file=await fetch('/blind/releases/'+release+'/'+name+'.json');
      if(file.ok&&openSong(await file.text(),{render:true,temporary:true})){
        if(matchMedia('(max-width:860px)').matches)home.showPane('listen');
        toast(release+' 녹음입니다. 편집과 내보내기에는 현재 엔진을 씁니다.');
        return;
      }
    }catch{ /* Keep local work when the archive is unavailable. */ }
    toast('이전 악보를 열지 못했습니다.');
  }
  if(!name){
    const previous=rows?.find(w=>w.id===last?.workId)??rows?.[0];
    if(last?.song&&!last.workId&&!last.song.tracks?.some(t=>t.engine==='audio')&&
       (!previous||last.stamp>=previous.savedAt) && openSong(last.song))return;
    if(previous && await restoreWork(previous,{restoreText:false}))return;
  }
  const first=STUDIO_PRESETS.find(p=>p.id===name)??STUDIO_PRESETS.find(p=>p.id==='letters');
  if(name) home.library.tab('demo');
  openSong(first.song,{render:true,demoId:first.id.replace('sample-','')});
  if(name&&matchMedia('(max-width:860px)').matches)home.showPane('listen');
}
init().catch(warn);
