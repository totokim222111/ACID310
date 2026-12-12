import {articulated} from '/v4-core/ensemble.js';
import { isTrackAudible } from '/v4-core/v4-compiler.js';
import { STRIP_PARAMS, AUTOMATION_PARAMS, DRUMS, OPENDAW_INSTRUMENTS, VOICE_PARAMS, isDrumTrack } from '/v4-core/v4-catalog.js';
import { $, bindFields, bindMix, changeInstrument, clamp, color, drumName, esc, field, icon, instrumentName,
  instrumentOptions, msButtons, option, pitchName, slider } from './studio-ui.js';

const rowHeight = 17;
const names = { tightness:'드럼 길이 줄이기', volume:'음량 (dB)', pan:'팬', reverbSend:'리버브', delaySend:'딜레이', chorusSend:'코러스',
  drive:'드라이브', punch:'어택 강조', sidechain:'사이드체인', filterCutoff:'필터 컷오프', filterResonance:'공진',
  formant:'포먼트', enunciation:'발음 속도', vibrato:'비브라토', breath:'공기감', inhaleLevel:'들숨 크기', tone:'톤', cutoff:'컷오프', resonance:'공진' };

function preview(canvas, notes, start, duration, lo, hi, tint) {
  const pen = canvas.getContext('2d');
  pen.fillStyle = tint;
  const k = canvas.width / duration;
  for (const n of notes) {
    pen.globalAlpha = .5 + n.velocity * .5;
    pen.fillRect((n.beat - start) * k, 2 + (hi-n.pitch) * (canvas.height-9) / Math.max(1,hi-lo),
      Math.max(4,(n.end.beat - n.beat) * k - 1), 5);
  }
}

function waveform(canvas, buffer, offset, length, tint) {
  const pen = canvas.getContext('2d');
  pen.fillStyle = tint;
  for (let x = 0; x < canvas.width; x++) {
    const begin = Math.floor(offset + x * length / canvas.width);
    const end = Math.min(buffer.length, Math.ceil(begin + length / canvas.width));
    let peak = 0;
    for (let i = begin; i < end; i += Math.max(1,Math.floor((end-begin)/32))) peak = Math.max(peak, Math.abs(buffer[i]));
    pen.fillRect(x, (1-peak)*canvas.height/2, 1, Math.max(1,peak*canvas.height));
  }
}

export function createEditor(s, { edit, seek, pickAudio, setSection, loopSection, audition, stopAudition }) {
  let zoom = 1;
  let tab = 'roll';
  let selected = null;
  let snap = 1;
  let lastTrack;
  let lastPattern;
  const track = () => s.song.tracks[s.track];
  const section = () => s.song.arrangement[s.section];
  const pattern = (song = s.song) => song.patterns[section().pattern];
  const lane = (song = s.song) => pattern(song).tracks[track().id] ?? [];
  const current = () => lane()[selected?.event];
  const detail = () => $('editor');
  const timePosition = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    return clamp((e.clientX - rect.left) / rect.width, 0, 1);
  };

  function select(i, j, openRoll) {
    if (i !== s.track || j !== s.section) selected = null;
    s.track = i;
    if (openRoll) tab = 'roll';
    if (j !== s.section) setSection(j);
    redraw();
  }
  function arrangement() {
    const { tracks } = s.song;
    const { sections, totalBars, durationSec } = s.timeline;
    const host = $('timeline');
    const leftWidth = window.matchMedia('(max-width: 680px)').matches ? 137 : 211;
    const width = Math.max(totalBars * 25, $('arranger').clientWidth - leftWidth) * zoom;
    host.style.setProperty('--side', leftWidth + 'px');
    host.style.setProperty('--width', width + 'px');
    host.style.setProperty('--bar', width / totalBars + 'px');
    const segment = sec => `left:${sec.startBar / totalBars * 100}%;width:${sec.bars / totalBars * 100}%`;
    const ruler = Array.from({ length:totalBars }, (_,b) =>
      `<span style="left:${b*100/totalBars}%">${b+1}</span>`).join('');
    const captions = sections.map((sec,j) =>
      `<button data-sec="${j}" class="section ${j === s.section ? 'selected' : ''}" style="${segment(sec)}" title="${esc(sec.name)} · ${sec.bars}마디">
      ${j === s.loopSection ? icon('loop') : ''}${esc(sec.name)}</button>`).join('');
    host.innerHTML = `<div class="track-top"><div class="corner"><strong>트랙</strong><span class="mono">${tracks.length}</span>
      <span class="spacer"></span><span>음소거 · 솔로</span></div><div class="rulers"><div id="ruler">${ruler}</div>${captions}</div></div>`
      + tracks.map((t,i) => {
        const glyph = t.engine === 'vocal' ? 'mic' : isDrumTrack(t) ? 'drum' : t.engine === 'sf2' ? 'keys' : 'wave';
        const label = esc(t.label !== t.id ? t.label : instrumentName(t));
        const clips = t.engine === 'audio' ? '' : sections.map((sec,j) =>
          `<button data-sec="${j}" class="clip" title="${label} · ${esc(sec.name)}" style="${segment(sec)}">
          <canvas width="${clamp(Math.ceil(width * sec.bars / totalBars * 2), 50, 4096)}" height="72"></canvas></button>`).join('');
        return `<div class="track-row ${i === s.track ? 'selected' : ''} ${!isTrackAudible(s.song,t) ? 'muted' : ''}"
          style="--tint:${color(i)}" data-track="${i}">
          <div class="track-info"><button class="track-name quiet" title="${label}">
          ${icon(glyph)}<span><b>${label}</b><small>${esc(t.label !== t.id && t.label !== instrumentName(t) ? instrumentName(t) : t.id)}</small></span>
          </button>${msButtons(t,i)}</div>
          <div class="lane">${clips}</div></div>`;
      }).join('') + '<div class="cursor-area"><i id="cursor"></i></div>';
    $('ruler').onclick = e => seek(timePosition(e) * durationSec);
    host.querySelectorAll('.section').forEach(el => {
      const j = Number(el.dataset.sec);
      el.onclick = () => {
        select(s.track,j,false);
        seek(sections[j].start.sec);
      };
    });
    host.querySelectorAll('.track-row').forEach(row => {
      const i = Number(row.dataset.track);
      const t = tracks[i];
      row.querySelector('.track-name').onclick = () => select(i,s.section,false);
      const container = row.querySelector('.lane');
      if (t.engine === 'audio') {
        const data = s.audioClips.get(t.clipId)?.[0];
        const start = t.startBeat * 60 / s.song.bpm;
        const offset = t.offsetSec ?? 0;
        const length = Math.max(0,Math.min(durationSec - start, (data?.length ?? 0)/48000-offset, t.lengthSec ?? Infinity));
        container.innerHTML = length > 0 ? `<canvas width="1600" height="60" class="audio-clip" style="left:${start/durationSec*100}%;width:${length/durationSec*100}%"></canvas>`
          : `<span class="missing">${data ? '재생 구간을 확인하세요' : '파일 연결 필요'}</span>`;
        if (length) waveform(container.firstElementChild, data, offset*48000, length*48000, color(i));
        container.onclick = () => select(i, s.section, true);
        return;
      }
      const notes = s.timeline.tracks[i].notes;
      let lo = 127, hi = 0, idx = 0;
      for (const n of notes) { lo = Math.min(lo,n.pitch); hi = Math.max(hi,n.pitch); }
      container.querySelectorAll('.clip').forEach((el,j) => {
        const sec = sections[j];
        const first = idx;
        while (idx < notes.length && notes[idx].beat < sec.end.beat) idx++;
        if (idx > first) {
          el.classList.add('filled');
          preview(el.firstElementChild, notes.slice(first,idx), sec.start.beat, sec.bars*4, lo-1, hi+1, color(i));
        }
        if (s.track === i && s.section === j) el.classList.add('selected');
        el.onclick = () => select(i,j,true);
      });
    });
    bindMix(host, edit);
  }

  function inspector() {
    const t = track();
    const root = $('inspector');
    root.style.setProperty('--tint', color(s.track));
    const stripOpen=root.querySelector('details[data-strip]')?.open;
    const patch = instrumentOptions(t.engine + '/' + (t.preset ?? t.instrument));
    const custom = t.preset === 'custom' ? `<div class="row wrap">${field('뱅크','bank',t.bank,0,128,1)}
      ${field('프로그램','program',t.program,0,127,1)}<label><input type="checkbox" data-field="isDrum" ${t.isDrum?'checked':''}> 드럼</label></div>` : '';
    const controls = ['volume','pan','drive','punch','reverbSend','delaySend','sidechain','filterCutoff','filterResonance'];
    if (t.engine !== 'opendaw') controls.push('chorusSend');
    const controlsForVoice=t.engine==='vocal'?{formant:0,enunciation:1,breathMode:'auto',inhaleLevel:VOICE_PARAMS.inhaleLevel.default}:{};
    const params = Object.entries({...controlsForVoice,...t.params}).map(([key,val]) => {
      if (key==='breathMode') return '<label>들숨<select data-field="params.breathMode">'+
        [['auto','자동'],['manual','지정한 곳만'],['off','끔']].map(([v,label])=>option(v,label,val)).join('')+'</select></label>';
      const spec = OPENDAW_INSTRUMENTS[t.instrument]?.params[key] ?? (t.engine==='vocal'&&VOICE_PARAMS[key]||{min:0,max:1});
      if (spec.values) return `<label>${key}<select data-field="params.${key}">${spec.values.map(v => option(v,v,val)).join('')}</select></label>`;
      return slider(names[key] ?? key, 'params.'+key,val,spec.min,spec.max,spec.max>10 ? 1 : spec.min === .001 ? .001 : .01);
    }).join('');
    root.innerHTML = `<div class="tools"><h2>트랙 설정</h2><span class="spacer"></span>
      <button class="quiet" id="delTrack" title="트랙 삭제" aria-label="트랙 삭제" ${s.song.tracks.length===1?'disabled':''}>${icon('trash')}</button>
      <button id="hideInspector" class="quiet" aria-label="닫기">${icon('close')}</button></div>
      <div class="inspector-body"><small class="mono channel">CH ${String(s.track+1).padStart(2,'0')} · ${esc(t.engine.toUpperCase())}</small>
      <input type="text" aria-label="트랙 이름" data-field="label" maxlength="160" value="${esc(t.label)}">
      ${t.engine !== 'audio' ? `<label>악기<select data-field="patch">${patch}</select></label>${custom}` :
      `<p>${esc(t.clipId)} · ${s.audioClips.has(t.clipId) ? timeLabel(t) : '파일 연결 필요'}</p><button id="link">오디오 파일 연결</button>`}
      <button data-audition aria-pressed="false" title="선택한 음 또는 이 악기의 기본 소리를 한 마디만 재생합니다.">미리듣기</button>
      <h3>채널</h3>
      ${controls.slice(0,2).map(k=>slider(names[k],k,t[k],k==='volume'?-48:-1,k==='volume'?6:1,k==='volume'?.1:.01)).join('')}
      ${params ? `<h3>음색</h3>${params}` : ''}
      <details data-strip ${stripOpen?'open':''}>
        <summary>EQ · 다이내믹스</summary>
        <div>${Object.entries({
          highpassHz:'저역 차단 Hz',eqLow:'저음 dB',eqMid:'중음 dB',midHz:'중심 Hz',eqHigh:'고음 dB',
          compression:'컴프레서',deEss:'치찰음 감소',...(t.engine!=='vocal'?{width:'스테레오 폭'}:{})
        }).map(([key,label])=>{
          const p=STRIP_PARAMS[key];
          return slider(label,key,t[key]??p.default,p.min,p.max,key.endsWith('Hz')?5:key.startsWith('eq')?.1:.01);
        }).join('')}</div>
      </details>
      <h3>이펙트</h3>
      <label>드라이브 방식<select data-field="driveMode">${Object.entries({
        classic:'기본',tape:'테이프',overdrive:'오버드라이브',distortion:'디스토션',fuzz:'퍼즈'
      }).map(([id,name])=>option(id,name,t.driveMode)).join('')}</select></label>
      ${controls.slice(2).map(k=>slider(names[k],k,t[k],0,1,.01)).join('')}
      ${t.engine !== 'audio' ? `<h3>연주 편차</h3>
        ${t.instrument!=='acid303' ? slider('타이밍 (ms)','humanize.timingMs',t.humanize?.timingMs??0,0,30,1):''}
        ${slider('세기','humanize.velocity',t.humanize?.velocity??0,0,.2,.005)}
        ${field('시드','humanize.seed',t.humanize?.seed??1,0,65535,1)}`:''}
      ${t.engine === 'sf2' ? `<h3>사운드폰트</h3><p>${esc(s.bankName)}</p><div class="row"><button id="bank">SF2 열기</button><button id="resetBank">기본값</button></div>` : ''}
      </div>`;
    $('delTrack').onclick = () => {
      if (!confirm(`‘${t.label}’ 트랙과 음표를 삭제할까요?`)) return;
      edit(song => {
        song.tracks.splice(s.track,1);
        for (const p of Object.values(song.patterns)) delete p.tracks[t.id];
        for (const sec of song.arrangement) sec.automation = sec.automation.filter(r=>r.track !== t.id);
      });
    };
    if ($('link')) $('link').onclick = () => pickAudio(t.id);
    if ($('bank')) {
      $('bank').onclick = () => $('bankFile').click();
      $('resetBank').onclick = () => $('bankFile').dispatchEvent(new Event('reset'));
    }
    $('hideInspector').onclick = () => showInspector(false);
    bindFields(root, (key,val) => edit(song => {
      const target = song.tracks[s.track];
      if (key === 'patch') {
        changeInstrument(target,val);
        if(target.engine!=='vocal')for(const p of Object.values(song.patterns))
          for(const e of p.tracks[target.id]??[]){delete e.inhale;delete e.phonemes;}
        if(target.engine!=='sf2'||!articulated.includes(target.preset))for(const p of Object.values(song.patterns))
          for(const e of p.tracks[target.id]??[])delete e.articulation;
      }
      else if (STRIP_PARAMS[key]?.default===val) delete target[key];
      else if (key.startsWith('humanize.')) (target.humanize??={})[key.slice(9)] = val;
      else if (key.startsWith('params.')) {
        const k = key.slice(7);
        target.params[k] = typeof t.params[k] === 'number' ? Number(val) : val;
      } else target[key] = val;
    }));
  }

  function timeLabel(t) {
    return (s.audioClips.get(t.clipId)[0].length/48000).toFixed(2) + '초';
  }
  function showInspector(open) {
    document.body.classList.toggle('inspect',open);
    $('shade').hidden = !open;
  }
  function noteFields() {
    const evt = current();
    const vocal = track().engine === 'vocal';
    const panel = $('noteFields');
    if (!evt) {
      panel.innerHTML = `<span>빈 칸을 눌러 음표 추가 · 음표를 끌어 이동 · 오른쪽 끝으로 길이 조절${vocal ? ' · 한 음에 한 음절, +로 연장' : ''}</span>`;
      return;
    }
    panel.innerHTML = `<b class="mono">${pitchName(evt.notes[selected.voice])}</b>
      ${field('시작','step',evt.step,0,pattern().bars*16)}
      ${field('길이','len',evt.len,.000001,pattern().bars*16)}
      ${field('세기','vel',evt.vel,.01,1,.01)}
      ${vocal ? `<label>가사<input data-field="lyric" aria-label="가사" maxlength="64" type="text" value="${esc(evt.lyric ?? '아')}"></label>` : ''}
      ${vocal && evt.lyric!=='+' && (evt.phonemes||/[a-zA-Zぁ-ヿ]/u.test(evt.lyric??''))?
        '<label>음소<input data-field="phonemes" maxlength="64" type="text" placeholder="en:n ay t" value="'+esc(evt.phonemes??'')+'"></label>':''}
      ${vocal && evt.lyric!=='+' ? '<label>앞 들숨<select data-field="inhale" aria-label="음절 앞 들숨">'+
        [['','트랙 설정'],['quick','짧게'],['normal','보통'],['deep','깊게'],['none','생략']].map(([v,label])=>option(v,label,evt.inhale??'')).join('')+'</select></label>':''}
      ${track().engine==='sf2'&&articulated.includes(track().preset)?'<label>주법<select data-field="articulation" aria-label="음표 주법">'+
        [['','자동'],['legato','레가토'],['staccato','스타카토'],['tenuto','테누토'],['accent','악센트'],['fall','폴']].map(([v,label])=>option(v,label,evt.articulation??'')).join('')+'</select></label>':''}
      ${evt.notes.length>1 ? '<span>화음 단위 조절</span>' : ''}
      ${!isDrumTrack(track()) && track().engine!=='vocal' ? `<label><input type="checkbox" data-field="slide" ${evt.slide?'checked':''}> 슬라이드</label>`:''}
      <button id="delNote" aria-label="선택 음표 삭제" title="음표 삭제 (Delete)">${icon('trash')}</button>`;
    bindFields(panel, (key,val)=>edit(song => {
      const list = lane(song);
      if((key==='inhale'||key==='articulation'||key==='phonemes')&&!val)delete list[selected.event][key];
      else list[selected.event][key] = val;
      if(key==='lyric'){
        if(val.trim()==='+')delete list[selected.event].inhale;
        if(val.trim()!==evt.lyric)delete list[selected.event].phonemes;
      }
      if (vocal && key==='step') selected.event = list.filter(n=>n.step<val).length;
    }));
    $('delNote').onclick = deleteNote;
  }
  function deleteNote() {
    if (!current()) return;
    const { event,voice } = selected;
    selected = null;
    edit(song => {
      const list = lane(song);
      if (list[event].notes.length === 1) list.splice(event,1);
      else list[event].notes.splice(voice,1);
    });
  }

  function audioEditor() {
    const t = track();
    detail().innerHTML = `<div class="settings"><div class="row wrap">
      ${field('시작 박','startBeat',t.startBeat,0,s.timeline.totalBars*4)}
      ${field('파일 시작(초)','offsetSec',t.offsetSec??0,0,3600)}
      ${field('길이(초)','lengthSec',t.lengthSec??'',.001,720)}
      ${field('페이드 인(초)','fadeInSec',t.fadeInSec??0,0,60)}
      ${field('페이드 아웃(초)','fadeOutSec',t.fadeOutSec??0,0,60)}
      <button id="audioPick">오디오 파일 연결</button></div>
      <p>${esc(t.clipId)} · ${s.audioClips.has(t.clipId) ? timeLabel(t) : '연결되지 않음'}. 시작 박은 곡 처음이 0입니다. 길이를 비우면 파일 끝까지 사용하며 곡 길이를 넘는 부분은 잘립니다.</p>
      <p>악보에 원본 오디오는 저장되지 않습니다. 다음에 열 때 같은 파일을 다시 연결하세요.</p></div>`;
    $('audioPick').onclick = () => pickAudio(t.id);
    bindFields(detail(), (key,val) => edit(song=>{
      if (key==='lengthSec' && !Number.isFinite(val)) delete song.tracks[s.track][key];
      else song.tracks[s.track][key] = val;
    }));
  }

  function roll(keep) {
    const t = track();
    if (t.engine === 'audio') { audioEditor(); return; }
    const events = lane();
    const drum = isDrumTrack(t);
    const rows = t.instrument === 'drumkit' ? [...new Set([...Object.values(DRUMS).map(d=>d.note), ...events.flatMap(e=>e.notes)])].sort((a,b)=>b-a)
      : Array.from({length:128}, (_,i)=>127-i);
    const steps = pattern().bars * 16;
    const previous = $('piano');
    const firstNotes = events.slice(0,48).flatMap(e=>e.notes);
    const center = drum ? rows.indexOf(42) : firstNotes.length
      ? rows.indexOf(Math.round((Math.min(...firstNotes)+Math.max(...firstNotes))/2)) : rows.indexOf(64);
    const top = keep && previous ? previous.scrollTop : null;
    const left = keep && previous ? previous.scrollLeft : 0;
    const notes = events.flatMap((e,i)=>e.notes.map((p,j)=>
      `<button class="note ${selected?.event===i && selected.voice===j?'picked':''}"
       data-event="${i}" data-voice="${j}" title="${pitchName(p)} · ${e.len} · ${e.vel} ${esc(e.lyric)}"
       style="left:${e.step/steps*100}%;width:${e.len/steps*100}%;top:${rows.indexOf(p)*rowHeight+1}px;opacity:${.56+e.vel*.44}">${esc(e.lyric)}</button>`)).join('');
    detail().innerHTML = `<div class="note-tools"><span>${esc(t.label)}</span>
      <button data-audition aria-pressed="false" title="선택한 음만 재생합니다. 선택한 음이 없으면 기본 소리를 재생합니다.">미리듣기</button>
      <select id="snap" aria-label="그리드 간격">${[.25,.5,1,2,4].map(n=>option(n,'1/'+(16/n),snap)).join('')}</select>
      <div id="noteFields"></div></div>
      <div id="piano" tabindex="0" aria-label="피아노 롤">
        <div class="keys">${rows.map(n=>`<span class="${!drum&&pitchName(n).includes('♯')?'black':''}">${drum?drumName(n):pitchName(n)}</span>`).join('')}</div>
        <div class="grid" id="grid" style="--steps:${steps};min-width:${Math.ceil(steps*Math.max(13,8/snap))}px;height:${rows.length*rowHeight}px">${notes}</div>
      </div>`;
    $('snap').onchange = e => { stopAudition(); snap = Number(e.target.value); roll(true); };
    noteFields();
    const grid = $('grid');
    const piano = $('piano');
    piano.scrollTop = top ?? Math.max(0, Math.floor(center-piano.clientHeight/(rowHeight*2))*rowHeight);
    piano.scrollLeft = left;
    grid.onclick = e => {
      if (e.target !== grid) return;
      const rect = grid.getBoundingClientRect();
      const row = clamp(Math.floor((e.clientY-rect.top)/rowHeight),0,rows.length-1);
      const step = clamp(Math.floor((e.clientX-rect.left)/rect.width*steps/snap)*snap,0,steps-snap);
      const evt = { step, notes:[rows[row]], len:Math.min(steps-step,drum ? .7 : snap), vel:.8 };
      if (t.engine === 'vocal') evt.lyric = '아';
      const insertion = t.engine==='vocal' ? events.filter(e=>e.step<step).length : events.length;
      selected = { event:insertion,voice:0 };
      if (!edit(song => { (pattern(song).tracks[t.id] ??= []).push(evt); })) selected = null;
    };
    grid.oncontextmenu = e => {
      if (!e.target.matches('.note')) return;
      e.preventDefault();
      selected = { event:Number(e.target.dataset.event),voice:Number(e.target.dataset.voice) };
      deleteNote();
    };
    grid.onpointerdown = e => {
      const el = e.target;
      if (!el.matches('.note') || e.button !== 0) return;
      stopAudition();
      el.setPointerCapture(e.pointerId);
      selected = { event:Number(el.dataset.event),voice:Number(el.dataset.voice) };
      grid.querySelector('.picked')?.classList.remove('picked');
      el.classList.add('picked');
      noteFields();
      const note = current();
      const origin = rows.indexOf(note.notes[selected.voice]);
      const width = grid.clientWidth/steps;
      const resize = e.clientX >= el.getBoundingClientRect().right - Math.min(7,el.offsetWidth*.35);
      const finish = () => { el.onpointermove = el.onpointerup = el.onpointercancel = null; };
      let { step,len } = note;
      let row = origin;
      el.onpointermove = move => {
        const d = Math.round((move.clientX-e.clientX)/width/snap)*snap;
        if (resize) len = clamp(note.len+d,Math.min(snap,note.len),steps-step);
        else {
          row = clamp(origin+Math.round((move.clientY-e.clientY)/rowHeight),0,rows.length-1);
          step = clamp(note.step+d,0,steps-len);
        }
        el.style.top = row*rowHeight+1+'px';
        el.style.left = step/steps*100+'%';
        el.style.width = len/steps*100+'%';
      };
      el.onpointerup = () => {
        finish();
        if (row===origin && step===note.step && len===note.len) return;
        edit(song => {
          const n = lane(song)[selected.event];
          if (n.notes.includes(rows[row]) && row !== origin) throw Error('이미 같은 음이 있습니다.');
          n.notes[selected.voice] = rows[row];
          Object.assign(n,{step,len});
          if (t.engine==='vocal') selected.event = lane(song).filter(item=>item.step<step).length;
        });
      };
      el.onpointercancel = () => { finish(); roll(true); };
    };
  }


  function mixer() {
    const left = $('strips')?.scrollLeft ?? 0;
    detail().innerHTML = `<div id="strips">${s.song.tracks.map((t,i)=>
      `<div class="strip" style="--tint:${color(i)}">
        <button class="quiet" data-channel="${i}">${esc(t.label)}</button>
        ${slider('dB','volume',t.volume,-48,6,.1)}${slider('팬','pan',t.pan,-1,1,.01)}
        <div class="row">${msButtons(t,i)}</div>
      </div>`).join('')}</div>`;
    $('strips').scrollLeft = left;
    detail().querySelectorAll('.strip').forEach((el,i)=>{
      el.querySelector('[data-channel]').onclick = () => select(i,s.section,false);
      bindFields(el,(key,val)=>edit(song => { song.tracks[i][key] = val; }));
    });
    bindMix(detail(),edit);
  }

  function sectionEditor() {
    const sec = section();
    const id = track().id;
    const chips = sec.automation.map((a,i) =>
      `<button data-ramp="${i}" title="이 오토메이션 삭제">${esc(a.track)} · ${esc(names[a.param] ?? a.param)} ${a.from} → ${a.to} ${icon('close')}</button>`).join('');
    detail().innerHTML = `<div class="settings">
      <div class="row wrap"><label>구간 이름<input type="text" data-field="name" maxlength="160" value="${esc(sec.name)}"></label>
        ${field('재생 마디','bars',sec.bars,1,128,1)}
        <label>패턴<select data-field="pattern">${Object.keys(s.song.patterns).map(p=>option(p,p,sec.pattern)).join('')}</select></label>
        ${field('패턴 마디','patternBars',pattern().bars,1,128,1)}
        <button id="prevSec" ${s.section===0?'disabled':''}>앞으로</button>
        <button id="nextSec" ${s.section===s.song.arrangement.length-1?'disabled':''}>뒤로</button>
        <button id="copySec">독립 복제</button>
        <button id="dropSec" ${s.song.arrangement.length===1?'disabled':''}>삭제</button>
      </div>
      <p>같은 패턴을 쓰는 구간은 편집 내용도 공유합니다. 재생 마디가 더 길면 패턴을 반복합니다.</p>
      <div class="row wrap"><strong>${esc(id)} · 오토메이션</strong>
        <select id="rampType" aria-label="자동 변경 항목">${Object.keys(AUTOMATION_PARAMS).map(k=>option(k,names[k]??k,'volume')).join('')}</select>
        <input type="number" step="any" id="from" aria-label="시작 값">
        <span>→</span><input type="number" step="any" id="to" aria-label="끝 값">
        <button id="addRamp">적용</button></div>
      <div class="row wrap">${chips}</div></div>`;
    bindFields(detail(),(key,val)=>edit(song=>{
      if (key==='patternBars') pattern(song).bars = val;
      else song.arrangement[s.section][key] = val;
    }));
    const move = delta => {
      const index = s.section+delta;
      edit(song=>song.arrangement.splice(index,0,...song.arrangement.splice(s.section,1)),{section:index});
    };
    $('prevSec').onclick = () => move(-1);
    $('nextSec').onclick = () => move(1);
    $('copySec').onclick = () => addSection(true);
    $('dropSec').onclick = () => edit(song => song.arrangement.splice(s.section,1));
    $('rampType').onchange = () => {
      const key = $('rampType').value;
      const spec = AUTOMATION_PARAMS[key];
      const ramp = sec.automation.find(r=>r.track===id && r.param===key);
      for (const side of ['from','to']) Object.assign($(side),{min:spec.min,max:spec.max,value:ramp?.[side] ?? track()[key] ?? spec.default});
    };
    $('rampType').onchange();
    $('addRamp').onclick = () => edit(song => {
      const param = $('rampType').value;
      const target = song.arrangement[s.section];
      target.automation = target.automation.filter(r=>r.track!==id||r.param!==param);
      target.automation.push({track:id,param,from:$('from').valueAsNumber,to:$('to').valueAsNumber});
    });
    detail().querySelectorAll('[data-ramp]').forEach(b=>{
      b.onclick = () => edit(song=>song.arrangement[s.section].automation.splice(Number(b.dataset.ramp),1));
    });
  }

  function addSection(copy) {
    const index = s.section+1;
    tab = 'section';
    edit(song => {
      let n = 1;
      while (Object.hasOwn(song.patterns,'part'+n)) n++;
      const key = 'part'+n;
      song.patterns[key] = copy ? structuredClone(pattern()) : { bars:4,tracks:{} };
      const sec = copy ? structuredClone(section()) : {bars:4};
      song.arrangement.splice(index,0,{...sec,name:copy?sec.name+' 복사':'새 구간',pattern:key});
    },{section:index});
  }

  function redraw() {
    stopAudition();
    const keep = lastTrack === track().id && lastPattern === section().pattern;
    if (!keep || !current() || current().notes.length <= selected.voice) selected = null;
    lastTrack = track().id;
    lastPattern = section().pattern;
    const scroll = $('inspector').scrollTop;
    arrangement();
    inspector();
    $('inspector').scrollTop = keep ? scroll : 0;
    $('editor').style.setProperty('--tint',color(s.track));
    $('section').innerHTML = s.song.arrangement.map((a,i)=>option(i,`${i+1}. ${a.name}`,s.section)).join('');
    $('editTabs').firstElementChild.lastChild.textContent = track().engine==='audio' ? '클립' : '피아노 롤';
    $('sectionLoop').setAttribute('aria-pressed', s.loopSection !== null);
    document.querySelectorAll('#editTabs button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
    if (tab === 'mix') mixer();
    else if (tab === 'section') sectionEditor();
    else roll(keep);
    position(s.offset);
  }
  function position(sec) {
    const cursor = $('cursor');
    if (cursor) cursor.style.left = clamp(sec/s.timeline.durationSec*100,0,100)+'%';
  }
  // Delegate on the stable parent: changing the grid resolution rebuilds the roll.
  document.querySelector('main').addEventListener('click', e=>{
    if (!e.target.closest('[data-audition]')) return;
    const event = current();
    audition(event ? {pitch:event.notes[selected.voice],vel:event.vel,len:event.len,lyric:event.lyric,phonemes:event.phonemes,articulation:event.articulation} : null);
  });
  $('section').onchange = e => select(s.track,Number(e.target.value),false);
  $('sectionLoop').onclick = () => { loopSection(); redraw(); };
  $('showInspector').onclick = () => showInspector(true);
  $('shade').onclick = () => showInspector(false);
  $('zoomIn').onclick = () => { zoom = Math.min(8,zoom*1.5); arrangement(); position(s.offset); };
  $('zoomOut').onclick = () => { zoom = Math.max(1,zoom/1.5); arrangement(); position(s.offset); };
  $('addSection').onclick = () => addSection(false);
  document.querySelectorAll('#editTabs button').forEach(b=>{ b.onclick = () => { tab=b.dataset.tab; redraw(); }; });
  new ResizeObserver(()=>{ if (s.song) { arrangement(); position(s.offset); } }).observe($('arranger'));
  return { redraw, position, reset:()=>{ selected = lastPattern = null; tab = 'roll'; zoom=1; }, deleteNote:()=>{ if (tab==='roll') deleteNote(); } };
}
