import { SCALES, isDrumTrack } from '/v4-core/v4-catalog.js';
import { STUDIO_PRESETS } from '/v4-core/v4-presets.js';
import { compileToTimeline, isTrackAudible } from '/v4-core/v4-compiler.js';
import { importMidi } from '/v4-core/midi-import.js';
import { buildLlmPrompt, buildRevisionPrompt } from '/v4-core/v4-prompt.js';
import { buildFeedbackPrompt, extractJsonFromText, validateAndNormalizeV4Song } from '/v4-core/v4-schema.js';
import { clearAllWorks, deleteWorkRecord, listSavedWorks, loadDraft, saveDraft, saveWorkRecord } from './v4-storage.js';
import { $, changeInstrument, color, esc, field, icon, instrumentOptions, option, time } from './studio-ui.js';
import { createEditor } from './studio-editor.js';
import { createAudio, download } from './studio-audio.js';

const state = {
  song:null, timeline:null, render:null, track:0, section:0, loopSection:null,
  loop:false, offset:0, audioClips:new Map(), bankName:'GeneralUser-GS.sf2',
};
const undo = [], redo = [];
let editor, validation, feedback, linkTrack;
const panel = $('panel');
const content = $('content');
const close = () => panel.close();
function status(message, amount=0) {
  $('renderStatus').textContent = message;
  $('renderStatus').title = message;
  $('renderStatus').classList.remove('error');
  $('progress').value = amount;
}
function warn(error) {
  const text = error?.message || String(error);
  if (panel.open) $('message').textContent = text;
  status(text);
  $('renderStatus').classList.add('error');
}
function dialog(title, html) {
  $('heading').textContent = title;
  $('message').textContent = '';
  $('composer').hidden = html !== undefined;
  content.hidden = !$('composer').hidden;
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
  $('diagText').textContent = errors.length ? '악보를 불러오지 못했습니다.' :
    `${v.stats.totalBars}마디 · ${v.stats.trackCount}트랙 · ${v.stats.totalNotes}개 음표`;
  $('diagList').innerHTML = errors.concat(warnings).map(m=>`<li>${esc(m)}</li>`).join('');
  feedback = buildFeedbackPrompt(source,v,metrics);
  $('btnCopyFeedback').hidden = !feedback;
}
const audio = createAudio(state,{
  status, position:sec=>editor?.position(sec),onError:warn,
  onReady:res=>diagnostics(validation,state.song,res.metrics),
});
function songHeader() {
  const { song,timeline } = state;
  $('songTitle').textContent = song.title;
  $('songSpecs').textContent = `${timeline.totalBars}마디 · ${song.arrangement.length}구간`;
  $('bpm').value = song.bpm;
  $('swing').value = +(song.swing*100).toFixed(3);
  $('key').textContent = song.key+' '+song.scale;
  $('timeDur').textContent = '/ '+time(timeline.durationSec);
  $('undo').disabled = !undo.length;
  $('redo').disabled = !redo.length;
}
function setSong(v, { track=state.track,section=state.section,reset=false }={}) {
  audio.invalidate();
  validation = v;
  state.song = v.song;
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
  editor.redraw();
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
function travel(from,to) {
  if (!from.length) return;
  editor.reset();
  to.push(state.song);
  setSong(validateAndNormalizeV4Song(from.pop()));
}
function openSong(input, { play=false, render=false, save=false, clips }={}) {
  try {
    const v = validateAndNormalizeV4Song(typeof input==='string'?extractJsonFromText(input):input);
    diagnostics(v,input);
    if (!v.valid) throw Error(v.errors[0]);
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
    setSong(v,{track:Math.max(0,focus),section:0,reset:true});
    close();
    if (play) audio.play();
    else if (render) audio.render();
    if (save) saveProject(false).catch(warn);
    return true;
  } catch (err) {
    diagnostics({valid:false,errors:[err.message],warnings:[]},input);
    warn(err);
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
      <button id="rename">곡 설정</button>
    </div>
    <h3>예제 곡</h3>
    <div class="examples">${STUDIO_PRESETS.map((p,i)=>`<button data-song="${i}" style="--tint:${color(i)}">
      <strong>${esc(p.title)}</strong><span>${esc(p.genre)} · ${p.bpm} BPM · ${p.bars}마디</span></button>`).join('')}</div>
    <button id="snow" class="quiet">첫눈의 역 · ACID310 전용 악기 6종 듣기</button>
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
  $('rename').onclick = settings;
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
  const meters = state.render?.metrics;
  dialog('마스터 설정',`${meters?`<p>음량 보정 ${meters.matchDb.toFixed(1)} dB · 리미터 최대 감쇄 ${meters.gainReductionDb.toFixed(1)} dB</p>`:''}<label><input type="checkbox" id="balance" ${m.balance?'checked':''}> 악기별 기준 음량 보정</label>
    <div class="row wrap">
      ${field('목표 LUFS','targetLufs',m.targetLufs??'',-24,-10,.1)}
      ${field('피크 상한 (dB)','ceilingDb',m.ceilingDb,-6,-.5,.1)}
      ${field('마스터 게인 (dB)','gain',m.gain,-24,12,.1)}
    </div>
    <p>목표 LUFS를 비우면 수동 게인을 유지합니다. 피크에 따라 목표 음량에 도달하지 못할 수 있습니다.</p>
    <h3>버스 게인 (dB)</h3><div class="row wrap">
      ${['opendaw','sf2','studio','vocal','audio'].map(k=>field(k,k+'Gain',m[k+'Gain'],-24,12,.1)).join('')}
    </div>
    <button id="apply" class="accent">적용 후 렌더</button>`);
  $('apply').onclick = () => {
    if (edit(song=>{
      song.master.balance=$('balance').checked;
      for (const el of content.querySelectorAll('[data-field]')) {
        const k = el.dataset.field;
        if (k==='targetLufs'&&!el.value) delete song.master[k];
        else song.master[k]=el.valueAsNumber;
      }
    })) { close(); audio.render(); }
  };
}
function addTrack() {
  dialog('트랙 추가',`<label>악기<select id="patch">${instrumentOptions('sf2/grand_piano')}</select></label>
    <label>트랙 이름<input id="newLabel" type="text" maxlength="160" placeholder="기본 악기 이름 사용"></label>
    <div class="row wrap"><button id="add" class="accent">트랙 추가</button><button id="voice">${icon('mic')}가이드 보컬</button>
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
  const {song,timeline,render} = state;
  const record = await saveWorkRecord({
    title:song.title,bpm:song.bpm,key:song.key,scale:song.scale,bars:timeline.totalBars,
    durationSec:timeline.durationSec,trackCount:song.tracks.length,lufs:render?.metrics.lufs,
    promptDesc:$('promptDesc').value.trim(),jsonText:JSON.stringify(song),source:'acid310',
  });
  if (!(await listSavedWorks()).some(w=>w.id===record.id)) throw Error('저장 공간이 부족합니다. JSON으로 내보내세요.');
  if (announce) status('악보를 이 브라우저에 저장했습니다. 오디오까지 보관하려면 프로젝트 ZIP을 내보내세요.',1);
}
async function history() {
  const list = await listSavedWorks();
  dialog('작업 내역',`<p>이 브라우저에 최근 악보 50개를 보관합니다. 오디오와 사용자 SF2는 다시 연결하세요.</p>
    ${list.map((w,i)=>`<div class="row history-entry">
      <button data-restore="${i}"><strong>${esc(w.title)}</strong>
      <span>${esc(new Date(w.savedAt).toLocaleString('ko-KR'))} · ${esc(w.bpm)} BPM · ${esc(w.bars)}마디</span></button>
      <button data-remove="${i}" aria-label="악보 삭제">${icon('trash')}</button></div>`).join('')}
    ${list.length?'<button id="clearHistory">전체 삭제</button>':'<p>저장한 악보가 없습니다.</p>'}`);
  content.querySelectorAll('[data-restore]').forEach(b=>{
    b.onclick = () => {
      const w = list[b.dataset.restore];
      if (openSong(w.jsonText,{render:true})) { $('promptDesc').value=w.promptDesc ?? ''; draft(); }
    };
  });
  content.querySelectorAll('[data-remove]').forEach(b=>{
    b.onclick = async () => {
      if (!confirm('저장된 악보를 삭제할까요?')) return;
      await deleteWorkRecord(list[b.dataset.remove].id);
      await history();
    };
  });
  if ($('clearHistory')) $('clearHistory').onclick = async () => {
    if (!confirm('저장된 악보를 모두 삭제할까요?')) return;
    await clearAllWorks();
    await history();
  };
}
function exportsPanel() {
  const {tracks} = state.song;
  const has = type=>tracks.some(t=>t.engine===type && isTrackAudible(state.song,t));
  const button = (fmt,name,disabled=false)=>`<button data-export="${fmt}" ${disabled?'disabled':''}>${name}</button>`;
  dialog('내보내기',`<h3>마스터 · 48 kHz 스테레오</h3>
    <div class="row wrap">${button('wav','WAV 24-bit')+button('wav32','WAV 32-bit float')+button('wav16','WAV 16-bit')+button('mp3','MP3 192k')+button('mp3-320','MP3 320k')}</div>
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

const IDEA_PROMPTS = {
  jazzhop: '서정적이고 따뜻한 로파이 재즈힙합·붐뱁(약 92 BPM, D minor, 스윙 0.61). SF2 로즈·그랜드 피아노의 부드러운 재즈 9th 코드와 나일론 기타 아르페지오, 어쿠스틱 베이스 위에 숨결감 있는 플루트 멜로디와 openDAW 로파이 붐뱁 드럼을 얹어줘.',
  trance: '웅장하고 벅찬 감성의 유포릭 업리프팅 트랜스(약 138 BPM, A minor). SF2 콘서트 콰이어·슬로우 스트링·피아노 브레이크다운 빌드 후 openDAW 909 트랜스 킥, 롤링 16분음표 303 베이스, 5유니즌 슈퍼쏘우 앤섬 리드가 시원하게 폭발하게 만들어줘.',
  funkedm: '경쾌하고 그루비한 펑크·디스코 EDM 팝(약 124 BPM, F minor). SF2 펑키 슬랩 베이스와 클린 디스코 기타 리듬, 로즈 코드 프리코러스에서 openDAW 909 하우스 킥과 강렬한 사이드체인 5유니즌 슈퍼쏘우 페스티벌 드롭으로 터지게 구성해줘.',
  bigbeat: '공격적이고 거친 90년대 브레이크비트·빅비트(약 136 BPM, D phrygian). openDAW 펀치감 있는 빅비트 드럼과 왜곡된 303 애시드 베이스, 레이브 스탭 위에 SF2 일렉 디스토션 기타 파워코드 리프와 오케스트라 힛을 강렬하게 얹어줘.',
  cinematic: '영화 OST 같은 서정적인 시네마틱 피아노 & 스트링 연주곡(약 92 BPM, D minor). SF2 그랜드 피아노 독주로 시작해 슬로우 스트링, 콘서트 콰이어, 하프가 서서히 겹쳐지고, 후반부엔 부드러운 로파이 드럼과 은은한 FM 벨이 여운을 남기게 만들어줘.',
};

const QUICK_LENGTHS = {
  bars: [8, 16, 32, 64],
  seconds: [30, 60, 90, 120],
};

const REVISION_PRESETS = {
  faster: '템포를 조금 올리고 드럼과 리듬을 더 경쾌하고 신나게 바꿔줘.',
  calm: '템포를 살짝 낮추고 패드·피아노 여운을 살려 더 잔잔하고 감성적인 분위기로 바꿔줘.',
  drop: '후반부 드롭 구간에서 킥 펀치와 슈퍼쏘우·베이스 에너지를 훨씬 강렬하게 터뜨려줘.',
  melody: '메인 리드와 코드 멜로디에 변주와 장식음을 더해 더 기억에 남고 화려하게 만들어줘.',
  double: '현재 곡의 분위기와 핵심 훅을 유지하면서 브리지·2차 드롭·아웃트로를 추가해 전체 길이를 약 2배로 늘려줘.',
  rhythm: '드럼 그루브와 베이스 라인을 더 묵직하고 존재감 있게 키우고 리듬 변주를 넣어줘.',
};


const prefs = { lengthMode:'seconds',seconds:60,bars:16,...loadDraft() };
function draft() {
  saveDraft({lengthMode:prefs.lengthMode,seconds:prefs.seconds,bars:prefs.bars,
    promptDesc:$('promptDesc').value,revisionInput:$('revisionInput').value,jsonInput:$('jsonInput').value});
}
function lengths() {
  const mode = prefs.lengthMode;
  $('lengths').innerHTML = QUICK_LENGTHS[mode].map(n=>
    `<button data-length="${n}" aria-pressed="${prefs[mode]===n}">${n}${mode==='bars'?'마디':'초'}</button>`).join('');
  $('lengths').querySelectorAll('button').forEach(b=>{
    b.onclick=()=>{ prefs[mode]=Number(b.dataset.length); lengths(); draft(); };
  });
}
function composer(mode) {
  dialog('AI 작곡과 악보 입력');
  $('revTargetBadge').textContent = state.song.title;
  document.querySelectorAll('[data-mode]').forEach(b=>{
    $(b.dataset.mode).hidden = b.dataset.mode!==mode;
    b.classList.toggle('active',b.dataset.mode===mode);
  });
}
async function copy(text) {
  try {
    if (!navigator.clipboard) throw Error();
    await navigator.clipboard.writeText(text);
  } catch {
    const temp = document.createElement('textarea');
    temp.value=text;
    temp.style.position='fixed';
    temp.style.opacity=0;
    panel.append(temp);
    temp.select();
    const ok = document.execCommand('copy');
    temp.remove();
    if (!ok) { $('message').textContent='클립보드 접근을 허용하세요.'; return; }
  }
  $('message').textContent='복사했습니다. AI 응답을 JSON 입력 탭에 붙여 넣으세요.';
}
function wireComposer() {
  IDEA_PROMPTS.vocal='102 BPM의 서정적인 한국어 팝. 1절과 후렴 가사를 새로 쓰고 보컬 한 음에 한 음절씩 배치해 줘. 후렴에만 별도 화음 트랙을 넣어 줘.';
  const chips = (root,dict,labels,target,append=false) => {
    $(root).innerHTML = Object.keys(dict).map((key,i)=>`<button data-key="${key}">${labels[i]}</button>`).join('');
    $(root).querySelectorAll('button').forEach(b=>{
      b.onclick=()=>{
        $(target).value = (append?$(target).value.trim()+'\n':'') + dict[b.dataset.key];
        draft();
      };
    });
  };
  chips('ideas',IDEA_PROMPTS,['재즈 힙합','트랜스','디스코','빅비트','시네마틱','보컬 팝'],'promptDesc');
  chips('revisions',REVISION_PRESETS,['빠르게','잔잔하게','드롭 강화','멜로디 변주','길이 2배','리듬 강조'],'revisionInput',true);
  $('lengthMode').value = prefs.lengthMode = prefs.lengthMode==='bars'?'bars':'seconds';
  $('lengthMode').onchange = e=>{ prefs.lengthMode=e.target.value; lengths(); draft(); };
  lengths();
  for (const id of ['promptDesc','revisionInput','jsonInput']) {
    $(id).value = prefs[id] ?? '';
    $(id).oninput = draft;
  }
  $('btnCopyPrompt').onclick = () => copy(buildLlmPrompt({
    lengthMode:prefs.lengthMode,bars:prefs.bars,targetSeconds:prefs.seconds,
    description:$('promptDesc').value.trim() || IDEA_PROMPTS.vocal,includeExample:true,
  }));
  $('btnCopyRevision').onclick = () => copy(buildRevisionPrompt(state.song,$('revisionInput').value.trim()||'곡에 자연스러운 변주를 추가해 줘.'));
  document.querySelectorAll('[data-mode]').forEach(b=>{ b.onclick=()=>composer(b.dataset.mode); });
  $('currentJson').onclick = () => { $('jsonInput').value=JSON.stringify(state.song,null,2); draft(); };
  $('readJson').onclick = () => $('jsonFile').click();
  $('clearJson').onclick = () => { $('jsonInput').value=''; draft(); $('jsonInput').focus(); };
  $('btnRenderJson').onclick = () => openSong($('jsonInput').value,{play:true,save:true});
  $('applyJson').onclick = () => openSong($('jsonInput').value);
  $('btnCopyFeedback').onclick = () => copy(feedback);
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
  wireComposer();
  readFile('audioFile',importAudio);
  readFile('jsonFile',async file=>{
    if (/\.zip$/i.test(file.name)) {
      const { unpackProject, MAX_PROJECT_BYTES } = await import('/v4-core/project-archive.js');
      if (file.size > MAX_PROJECT_BYTES) throw Error('프로젝트 ZIP은 최대 320 MiB입니다.');
      const { song, audioClips } = unpackProject(await file.arrayBuffer());
      if (openSong(song,{clips:audioClips})) status('프로젝트 복원 · 오디오 '+audioClips.size+'개');
      return;
    }
    if (/\.midi?$/i.test(file.name)) {
      const {song,warnings} = importMidi(await file.arrayBuffer(),{title:file.name.replace(/\.midi?$/i,'')});
      if (openSong(song) && warnings.length) dialog('MIDI 가져오기',`<ul>${warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>`);
    } else {
      $('jsonInput').value=await file.text();
      composer('json');
      draft();
      openSong($('jsonInput').value);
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
    } else if (e.code==='Space' && !e.repeat) {
      e.preventDefault();
      $('btnPlay').click();
    } else if (e.key==='Delete') editor.deleteNote();
    else if (e.key==='Escape') $('shade').click();
  });
  fetch('/v4-static-config.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(cfg=>{
    if (cfg?.staticMode) document.querySelectorAll('[data-node-only]').forEach(el=>{el.hidden=true;});
  }).catch(()=>{});
  const first = STUDIO_PRESETS.find(p=>p.id==='sample-f') ?? STUDIO_PRESETS[0];
  openSong(first.song,{render:true});
}
init().catch(warn);
