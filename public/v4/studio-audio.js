import { cachedRender, keepRender } from './local-media.js';
import { loadPrint } from './prints.js';
import { splitPerformance } from '/v4-core/recordings.js';
import { isDrumTrack, SF2_PRESETS } from '/v4-core/v4-catalog.js';
import { validateAndNormalizeV4Song } from '/v4-core/v4-schema.js';
import { encodeStereoWav, exportV4Midi, initV4Engine, loadCustomSoundfont, renderV4Song, exportUstx } from '/v4-core/studio-engine.js';
import { DEFAULT_MP3_BITRATE, encodeStereoMp3 } from '/v4-core/v4-mp3.js';
import { loadCachedDefaultSoundfont } from './v4-storage.js';
import { $, clamp, icon, time } from './studio-ui.js';

export function download(song, bytes, mime, ext) {
  const file = song.title.replace(/[\\/:*?"<>|\s]+/g,'-').slice(0,80) || 'ACID310';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], {type:mime}));
  link.download = file + ext;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}

// Build an independent one-bar score. Never update the song, timeline, undo
// history or master buffer, even when monitoring an otherwise muted channel.
function auditionScore(song, track, note) {
  const part = { ...track, mute:false, solo:false };
  delete part.humanize;
  const tracks = {};
  if (track.engine === 'audio') {
    part.startBeat = 0;
  } else if (isDrumTrack(track) && !note) {
    tracks[track.id] = [36,42,38,46].map((n,i)=>({ step:i*3, note:n, len:.7, vel:i%2?.64:.86 }));
  } else {
    const patch = SF2_PRESETS[track.preset];
    const bass = track.instrument==='acid303' || track.params?.role==='bass' ||
      /bass|sub/i.test(track.preset ?? track.params?.preset ?? '') ||
      patch?.program>=32 && patch?.program<=39;
    const voice = track.engine==='vocal';
    const pitch = note?.pitch ?? (bass ? 40 : 60);
    tracks[track.id] = [{
      step:0, note:pitch, len:clamp(note?.len ?? 8,voice ? 4 : .5,12),
      vel:note?.vel ?? .8,
      ...(note?.articulation && {articulation:note.articulation}),
      ...(voice && note?.phonemes && {phonemes:note.phonemes}),
      ...(voice && {lyric:note?.lyric && note.lyric!=='+' ? note.lyric : '라'}),
    }];
  }
  // A single note must not be boosted to the loudness of a full arrangement.
  const master = { ...song.master, gain:Math.min(0,song.master.gain), ceilingDb:Math.min(-3,song.master.ceilingDb) };
  delete master.targetLufs;
  const checked = validateAndNormalizeV4Song({
    ...song, master, tracks:[part], patterns:{ preview:{ bars:1,tracks } },
    arrangement:[{ name:'미리듣기', pattern:'preview', bars:1 }],
  });
  if (!checked.valid) throw Error(checked.errors[0]);
  return checked.song;
}

export function createAudio(s, { status, position, onReady, onError, onControls }) {
  initV4Engine();
  let ctx, source, buffer, startTime;
  // Monitoring controls sit after the meters. Renders, stems and exported
  // files always use the original samples, even while the output is muted.
  let output, level = 1;
  function setVolume(value) {
    if (!Number.isFinite(value)) return;
    level = clamp(value, 0, 1);
    if (output) output.gain.setTargetAtTime(level, ctx.currentTime, .012);
  }
  function speakers() {
    if (!output) {
      output = ctx.createGain();
      output.gain.value = level;
      output.connect(ctx.destination);
    }
    return output;
  }
  let pending, bankLoading, bankReady = false, customBank = false;
  let preview, previewCache;
  let generation = 0, controller;
  let playTicket = 0, starting = false;
  let overview;
  const canvas = $('scopeCanvas');
  const pen = canvas.getContext('2d');
  const samples = new Uint8Array(512);
  const spectrum = new Uint8Array(256);
  let analyser, raf;
  const engineNames = { render:'렌더 준비',chiaki:'CHiAKi · 로컬 가창 합성 중',take:'CHiAKi · 가창 로딩', opendaw:'openDAW', sf2:'사운드폰트', vocal:'보컬', master:'마스터링', complete:'렌더 완료' };

  function controls() {
    $('btnPlay').disabled = !s.song;
    const active=Boolean(source)||starting;
    $('btnPlay').innerHTML = icon(active ? 'pause' : 'play');
    $('btnPlay').setAttribute('aria-label', active ? '일시 정지' : '재생');
    $('btnLoop').setAttribute('aria-pressed',s.loop);
    $('sectionLoop').setAttribute('aria-pressed',s.loopSection !== null);
    $('render').disabled = Boolean(pending);
    onControls?.(active);
  }
  function paint(sec) {
    if (!s.timeline) return;
    const fraction = clamp(sec/s.timeline.durationSec,0,1);
    const beat = sec*s.song.bpm/60;
    $('timeCur').textContent = time(sec);
    $('position').textContent = `BAR ${String(1+Math.floor(beat/4)).padStart(2,'0')}.${1+Math.floor(beat%4)}`;
    $('seek').value = fraction*100;
    position(sec);
    const {width:w,height:h} = canvas;
    pen.clearRect(0,0,w,h);
    if (overview) {
      for (let i=0;i<w;i++) {
        pen.fillStyle = i < w*fraction ? '#ff814e' : '#71828c';
        pen.fillRect(i,h/2-overview[i],1,overview[i]*2);
      }
    }
    if (source) {
      analyser.getByteFrequencyData(spectrum);
      pen.fillStyle = '#ff864e55';
      for (let i=0;i<64;i++) {
        const height = spectrum[Math.floor((i/64)**2*255)]*h/255;
        pen.fillRect(i*w/64,h-height,w/64-2,height);
      }
      analyser.getByteTimeDomainData(samples);
      pen.strokeStyle = '#ffb387';
      pen.lineWidth = 2;
      pen.beginPath();
      for (let i=0;i<samples.length;i++) pen.lineTo(i*w/samples.length,samples[i]/256*h);
      pen.stroke();
    }
    pen.fillStyle = '#fff';
    pen.fillRect(w*fraction,0,2,h);
  }
  function buildOverview(left,right) {
    const { width:w,height:h } = canvas;
    const stride = left.length/w;
    overview = new Float32Array(w);
    for (let i=0;i<w;i++) {
      let peak = 0;
      for (let j=Math.floor(i*stride); j<Math.min(left.length,(i+1)*stride); j+=Math.max(1,Math.floor(stride/96))) {
        peak = Math.max(peak, Math.abs(left[j]), Math.abs(right[j]));
      }
      overview[i] = Math.max(1,Math.sqrt(peak)*h*.49);
    }
  }
  function range() {
    const section = s.timeline.sections[s.loopSection];
    return section ? [section.start.sec,section.end.sec] : [0,s.timeline.durationSec];
  }
  function frame() {
    if (!source) return;
    const [start,end] = range();
    const elapsed = Math.max(start,ctx.currentTime-startTime);
    s.offset = source.loop ? start+((elapsed-start)%(end-start)) : Math.min(elapsed,end);
    paint(s.offset);
    raf = requestAnimationFrame(frame);
  }
  function stop(reset=true) {
    stopAudition();
    playTicket++;
    starting=false;
    if (source) {
      cancelAnimationFrame(raf);
      source.onended = null;
      source.stop();
      source.disconnect();
      analyser.disconnect();
      source = null;
    }
    if (reset && s.timeline) s.offset = range()[0];
    paint(s.offset);
    controls();
  }
  function invalidate() {
    stop(false);
    generation++;
    controller?.abort();
    pending = previewCache = null;
    s.monitorVocal = s.monitorPending = false;
    buffer = overview = s.render = null;
    $('lufs').textContent = '— LUFS';
    $('peak').textContent = '— dBFS';
    paint(s.offset);
    controls();
  }
  async function ensureBank(version, quiet=false) {
    if (bankReady || !splitPerformance(s.song,s.timeline,false).rest.tracks.some(t=>t.engine==='sf2')) return;
    bankLoading ??= loadCachedDefaultSoundfont({
      singleUrl:'/v4/vendor/soundfonts/GeneralUser-GS.sf2',
      manifestUrl:'/v4/vendor/soundfonts/sf2-manifest.json',
      onProgress:(frac,msg)=>{ if (!quiet && generation===version) status(msg,.3*frac); },
    }).finally(()=>{ bankLoading=null; });
    const bank = await bankLoading;
    if (bankReady || generation !== version) return;
    loadCustomSoundfont(bank.buffer,bank.name,{factory:true});
    bankReady = true;
  }
  async function setBank(file) {
    if (file) loadCustomSoundfont(await file.arrayBuffer(),file.name);
    else loadCustomSoundfont(null);
    s.bankName = file?.name ?? 'GeneralUser-GS.sf2';
    customBank = bankReady = Boolean(file);
    invalidate();
  }
  function previewButtons(text) {
    document.querySelectorAll('[data-audition]').forEach(button=>{
      button.textContent=text;
      button.setAttribute('aria-pressed',Boolean(preview));
    });
  }
  function stopAudition() {
    if (!preview) return;
    const player = preview.player;
    preview = null;
    if (player) {
      player.onended=null;
      player.stop();
      player.disconnect();
    }
    previewButtons('미리듣기');
  }
  function audioBuffer(master, sampleRate) {
    const result = ctx.createBuffer(2,master[0].length,sampleRate);
    result.copyToChannel(master[0],0);
    result.copyToChannel(master[1],1);
    return result;
  }
  async function audition(note) {
    if (preview) return stopAudition();
    stop(false);
    const request = preview = {};
    previewButtons('준비 중…');
    try {
      const track = s.song.tracks[s.track];
      const score = auditionScore(s.song,track,note);
      ctx ??= new AudioContext({sampleRate:48000});
      await Promise.all([ctx.resume(),track.engine==='sf2' ? ensureBank(generation,true) : null,
        new Promise(resolve=>setTimeout(resolve,20))]);
      if (preview!==request) return;
      const key = JSON.stringify(score);
      if (key!==previewCache?.key) {
        const result = await renderV4Song(score,{sampleRate:48000,audioClips:s.audioClips,singer:s.singer,installed:s.installed});
        if (preview!==request) return;
        if (result.missingVocals?.length) throw Error('이 음표에 일치하는 가창 테이크가 없습니다.');
        if (result.metrics.clipped || result.metrics.nonFinite) throw Error('미리듣기 출력 레벨을 확인하세요.');
        previewCache = { key, buffer:audioBuffer(result.master,result.sampleRate) };
      }
      const player = ctx.createBufferSource();
      player.buffer = previewCache.buffer;
      player.connect(speakers());
      player.onended = () => { if (preview===request) stopAudition(); };
      player.start();
      request.player = player;
      previewButtons('듣기 정지');
    } catch (error) {
      if (preview!==request) return;
      stopAudition();
      onError(error);
    }
  }
  async function run(version,quick) {
    status('오디오 준비 중…',0);
    const request = controller = new AbortController();
    let res;
    if (quick && !customBank && s.singer==='auto') {
      if(s.workId) {
        try { res=await cachedRender(s.song,s.installed,request.signal); }
        catch { /* Preview storage is optional. */ }
      }
      if(generation!==version)return;
      try { res??=await loadPrint(s.song,request.signal); }
      catch { /* Cache / codec failure falls back to the editable engine. */ }
      if(generation!==version)return;
    }
    if(!res) await ensureBank(version);
    if (generation!==version) return;
    res ??= await renderV4Song(s.song, {
      singer:s.singer,installed:s.installed,signal:controller.signal,
      sampleRate:48000,audioClips:s.audioClips,
      onProgress:(value,stage)=>{
        if (generation!==version) return;
        const progress = .3+.7*clamp(Number(value?.progress ?? value)||0,0,1);
        status(`${engineNames[stage] ?? '렌더링'} · ${Math.round(progress*100)}%`,progress);
      },
    });
    if (generation!==version) return;
    buffer = null;
    s.render = res;
    const { lufs,peakDbfs,truePeakDbtp } = res.metrics;
    const meter = v => Number.isFinite(v) ? v.toFixed(1) : '−∞';
    $('lufs').textContent = meter(lufs)+' LUFS';
    $('peak').textContent = Number.isFinite(truePeakDbtp) ? meter(truePeakDbtp)+' dBTP' : meter(peakDbfs)+' dBFS';
    buildOverview(...res.master);
    paint(s.offset);
    status('준비 완료 · '+time(res.durationSec),1);
    globalThis.__acid309Meta = {
      title:s.song.title,specs:$('songSpecs').textContent,lufs:$('lufs').textContent,peak:$('peak').textContent,
      sf2:s.bankName,tracks:s.song.tracks.length,status:$('renderStatus').textContent,
    };
    onReady(res);
    rememberPreview();
    return res;
  }
  const persisted=new WeakSet();
  function rememberPreview() {
    const res=s.render;
    if(!res||res.quick||!s.workId||persisted.has(res)||customBank||s.singer!=='auto')return;
    persisted.add(res);
    keepRender(s.song,res,s.installed,s.workId).catch(()=>persisted.delete(res));
  }
  function render(quick=false) {
    if (s.render && (quick||!s.render.quick)) return Promise.resolve(s.render);
    if(pending&&!quick) {
      const ticket=generation;
      return pending.then(res=>generation!==ticket?undefined:res?.quick?render(false):res);
    }
    if (!pending) {
      const version = generation;
      pending = run(version,quick).catch(error=>{
        if (generation===version) onError(error);
      }).finally(()=>{
        if (generation===version) { pending=null; controls(); }
      });
      controls();
    }
    return pending;
  }
  async function play(excerpt=null) {
    if (!s.song) return;
    stop(false);
    const ticket = playTicket;
    starting=true;
    controls();
    try {
      ctx ??= new AudioContext({sampleRate:48000});
      const [res] = await Promise.all([render(true),ctx.resume()]);
      if (ticket!==playTicket) return;
      starting=false;
      if (!res) { controls(); return; }
      if (res.missingVocals?.length && !Number.isFinite(res.metrics.lufs)) {
        controls();
        throw Error('일치하는 가창 테이크가 없습니다. 오디오 트랙에 녹음을 추가하세요.');
      }
      if (!buffer) {
        const solo=s.monitorVocal && res.vocalStem;
        buffer=audioBuffer(solo||res.master,res.sampleRate);
        if (solo) {
          let peak=.001;
          for(const channel of solo)for(let i=0;i<channel.length;i++)peak=Math.max(peak,Math.abs(channel[i]));
          const gain=Math.min(.84/peak,10**((res.metrics.matchDb||0)/20));
          for(let c=0;c<2;c++){
            const data=buffer.getChannelData(c);
            for(let i=0;i<data.length;i++)data[i]*=gain;
          }
        }
      }
      const [start,end] = range();
      if (s.offset<start || s.offset>=end) s.offset=start;
      // Meter the mastered samples before the optional listening attenuation.
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = !excerpt && (s.loop || s.loopSection!==null);
      source.loopStart = start;
      source.loopEnd = end;
      analyser = ctx.createAnalyser();
      analyser.fftSize = samples.length;
      source.connect(analyser).connect(speakers());
      source.onended = () => {
        stop(!excerpt);
        if(excerpt)seek(excerpt.start.sec);
      };
      const when = ctx.currentTime+.015;
      startTime = when-s.offset;
      if(excerpt) source.start(when,excerpt.start.sec,excerpt.end.sec-excerpt.start.sec);
      else source.start(when,s.offset);
      controls();
      frame();
    } catch (err) { stop(false); onError(err); }
  }
  // Toggle the monitor without editing the project or its exported mix.
  async function monitor() {
    if(s.monitorPending)return;
    if(s.render?.quick) {
      const ticket=generation;
      s.monitorPending=true;
      controls();
      await render(false);
      if(ticket!==generation)return;
      s.monitorPending=false;
      controls();
      if(document.body.dataset.page!=='create')return;
    }
    if (!s.render?.vocalStem) return;
    s.monitorVocal=!s.monitorVocal;
    buffer=null;
    if(source)play();
    controls();
  }
  function seek(sec) {
    const [start,end] = range();
    s.offset = sec<start || sec>=end ? start : sec;
    if (source) play();
    else paint(s.offset);
  }
  function loopSection(index) {
    s.loopSection=index;
    s.loop=false;
    seek(range()[0]);
    controls();
  }

  async function exportFile(fmt, trackId) {
    const song = s.song;
    if (fmt==='json') return download(song,JSON.stringify(song,null,2),'application/json','.json');
    if (fmt==='midi') return download(song,exportV4Midi(song),'audio/midi','.mid');
    if (fmt==='ustx') return download(song,exportUstx(song,s.timeline),'text/plain;charset=utf-8','.ustx');
    if (fmt==='track') {
      const track = song.tracks.find(t=>t.id===trackId);
      if (!track) throw Error('내보낼 트랙을 선택하세요.');
      const version = generation;
      await ensureBank(version);
      if (generation!==version) return;
      const take = await renderV4Song(song,{sampleRate:48000,audioClips:s.audioClips,singer:s.singer,installed:s.installed,isolateTrack:trackId,stemsOnly:true});
      const channels = take[track.engine+'Stem'];
      if (take.missingVocals?.length) throw Error('가창 테이크가 없어 오디오를 저장할 수 없습니다. 가사와 음표는 USTX로 저장하세요.');
      if (!channels) throw Error('선택한 트랙이 비어 있습니다.');
      return download(song,encodeStereoWav(...channels,48000,32),'audio/wav','-'+track.id+'.wav');
    }
    const result = await render();
    if (!result) return;
    if (result.missingVocals?.length && !Number.isFinite(result.metrics.lufs)) throw Error('재생할 가창 테이크가 없습니다. 가사와 음표는 USTX로 저장하세요.');
    if (fmt==='od') {
      if (!result.projectBuffer) throw Error('openDAW 트랙이 없습니다.');
      return download(song,result.projectBuffer,'application/octet-stream','.od');
    }
    if (fmt==='mp3' || fmt==='mp3-320') {
      const bytes = await encodeStereoMp3(...result.master,{
        sampleRate:result.sampleRate, bitrate:fmt==='mp3-320'?320:DEFAULT_MP3_BITRATE,
        onProgress:v=>status(`MP3 인코딩 · ${Math.round(v*100)}%`,v),
      });
      if (song===s.song) status('MP3 인코딩 완료',1);
      return download(song,bytes,'audio/mpeg','.mp3');
    }
    const stem = fmt.startsWith('wav-') ? fmt.slice(4) : '';
    const channels = stem ? result[stem+'Stem'] : result.master;
    if (!channels) throw Error('선택한 스템에 활성 트랙이 없습니다.');
    const depth = stem || fmt==='wav32' ? 32 : fmt==='wav16' ? 16 : 24;
    const bytes = encodeStereoWav(...channels,result.sampleRate,depth);
    download(song, bytes, 'audio/wav', (stem?'-'+stem:'')+'.wav');
  }
  $('btnPlay').onclick = () => source||starting ? stop(false) : play();
  $('btnStop').onclick = () => stop();
  $('rewind').onclick = () => seek(range()[0]);
  $('btnLoop').onclick = () => {
    s.loopSection = null;
    s.loop=!s.loop;
    if (source) play();
    controls();
  };
  $('seek').oninput = e => seek(e.target.valueAsNumber/100*s.timeline.durationSec);
  $('render').onclick = () => { invalidate(); render(); };
  globalThis.__acid309Export = exportFile;
  return { stop,play,seek,monitor,rememberPreview,setVolume,loopSection,audition,stopAudition,invalidate,paint,render,setBank,exportFile };
}
