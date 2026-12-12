import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recordedPresets, recordingTrim, splitPerformance} from '../src/v4/recordings.js';
import {performanceInput, takeKey, takes, prepareVocals} from '../src/v4/singing.js';
import {STUDIO_PRESETS, V4_PRESETS} from '../src/v4/v4-presets.js';
import {compileToTimeline} from '../src/v4/v4-compiler.js';
import {validateAndNormalizeV4Song,extractJsonFromText} from '../src/v4/v4-schema.js';
import {buildLlmPrompt} from '../src/v4/v4-prompt.js';

const asset=name=>readFileSync(new URL('../public/v4/vendor/recordings/'+name,import.meta.url));
const normalize=raw=>{
  const result=validateAndNormalizeV4Song(raw);
  assert.deepEqual(result.errors,[]);
  return result.song;
};

test('all mapped zones fit their actual Ogg Opus duration and use known trims',()=>{
  const map=JSON.parse(asset('index.json'));
  const files=new Map();
  assert.equal(Object.values(map).flat().length,245);
  assert.equal(recordedPresets.length,38);
  const extra=JSON.parse(asset('session-1.json'));
  assert.equal(Object.values(extra).flat().length,542);
  const ensemble=JSON.parse(asset('ensemble-1.json'));
  const zones=Object.values(ensemble).flat();
  assert.equal(zones.length,556);
  for(const row of zones){
    assert.ok(row[6]>=0&&row[6]<4800&&Math.abs(row[7])<50);
  }
  const keys=JSON.parse(asset('keys-1.json'));
  assert.equal(Object.values(keys).flat().length,1125);
  for(const row of Object.values(keys).flat()){
    assert.ok(row[6]>=0&&row[6]<row[5]&&Math.abs(row[7])<95&&Math.abs(row[8])<=96);
  }
  const hits=JSON.parse(asset('hits-1.json'));
  assert.equal(hits.hands.length,40);
  assert.equal(hits.timp.length,30);
  Object.assign(map,extra,keys,hits);
  for(const [k,v] of Object.entries(ensemble))map[k]=[...(map[k]??[]),...v];
  for(const preset of recordedPresets)assert.ok(Number.isFinite(recordingTrim[preset]));
  for(const [pitch,layer,rr,key,offset,len] of Object.values(map).flat()){
    assert.ok(pitch>=0 && pitch<=127 && layer>0 && rr>0);
    if(!files.has(key)){
      const file=asset(key+'.ogg');
      assert.equal(file.toString('ascii',0,4),'OggS');
      const header=file.indexOf('OpusHead'),last=file.lastIndexOf('OggS');
      assert.ok(header>0 && last>header);
      files.set(key,Number(file.readBigUInt64LE(last+6))-file.readUInt16LE(header+10));
    }
    assert.ok(offset>=0 && len>0 && offset+len<=files.get(key),key);
  }
  assert.equal(files.size,95);
  assert.equal(new Set(map.concert.map(row=>row[0])).size,30);
  assert.equal(new Set(map.concert.map(row=>row[1])).size,9);
  assert.equal(new Set(map.soft.map(row=>row[0])).size,88);
  assert.equal(new Set(map.tines.map(row=>row[1])).size,5);
  assert.equal(map.keyup.length,88);
});

test('switching bank, legacy or explicit opt-out preserves factory notes and does not double a hybrid drum kit',()=>{
  const song=normalize({version:'acid310.v1',title:'test',bpm:112,
    tracks:[{id:'kit',engine:'sf2',preset:'sf2_drums_standard'}],
    patterns:{a:{bars:1,tracks:{kit:[36,42,56,75].map((note,i)=>({note,step:i*3,len:1}))}}},
    arrangement:[{pattern:'a',bars:1}]});
  const timeline=compileToTimeline(song);
  const {parts,timeline:rest}=splitPerformance(song,timeline);
  assert.deepEqual(parts[0].lane.notes.map(n=>n.pitch),[36,42]);
  assert.deepEqual(rest.tracks[0].notes.map(n=>n.pitch),[56,75]);
  assert.equal(timeline.tracks[0].notes.length,4);
  assert.equal(splitPerformance(song,timeline,true).parts.length,0);
  song.master.recordings=false;
  assert.equal(splitPerformance(song,timeline).parts.length,0);
  assert.equal(normalize(V4_PRESETS[0].song).master.recordings,false);
  assert.equal(V4_PRESETS[1].song.patterns.drop.tracks.bass.length,64);
  for(const p of STUDIO_PRESETS){
    const s=normalize(p.song);
    assert.ok(splitPerformance(s,compileToTimeline(s)).parts.length>=2);
  }
});

test('a take survives a fader change but cannot be used for changed words, pitch, timing or expression',async()=>{
  const song=normalize(STUDIO_PRESETS.find(p=>p.id==='sample-d').song);
  const timeline=compileToTimeline(song);
  for(const [i,name] of ['blue-lead-air','blue-harmony-air'].entries()){
    const t=song.tracks[i];
    const key=()=>takeKey(performanceInput(t,timeline.tracks[i],timeline.durationSec));
    assert.equal(takes.get(await key()),name);
    assert.ok(asset(name+'.ogg').includes('OpusHead'));
    t.volume-=3;
    assert.equal(takes.get(await key()),name);
    const first=timeline.tracks[i].notes[0];
    for(const [k,val] of Object.entries({lyric:'빛',pitch:59,sec:.35,velocity:.1})){
      const old=first[k];first[k]=val;
      assert.equal(takes.has(await key()),false);
      first[k]=old;
    }
    t.params.breath=.74;
    assert.equal(takes.has(await key()),false);
  }
  const fallback=await prepareVocals(song,timeline,48000);
  assert.deepEqual(fallback.singers,[]);
  assert.deepEqual(fallback.missingVocals,song.tracks.slice(0,2).map(t=>t.id));
  assert.deepEqual(await prepareVocals(song,timeline,48000,{installed:true}),fallback);
  assert.deepEqual((await prepareVocals(song,timeline,48000,{singer:'guide'})).singers,['guide']);
  assert.equal(fallback.pcm.size,0);
  await assert.rejects(prepareVocals(song,timeline,48000,{singer:'chiaki'}),/setup:vocal/);
});

test('every new public vocal performance is matched only by its normalized notes',async()=>{
  for (const id of ['shallows','paper-moon','carousel']) {
    const song=normalize(STUDIO_PRESETS.find(p=>p.id===id).song);
    const timeline=compileToTimeline(song);
    for(const t of song.tracks.filter(t=>t.engine==='vocal')){
      const data=performanceInput(t,timeline.tracks.find(l=>l.id===t.id),timeline.durationSec);
      const key=await takeKey(data);
      assert.ok(takes.has(key),key);
      const file=asset(takes.get(key)+'.ogg');
      assert.equal(file.toString('ascii',0,4),'OggS');
      data.notes[0][2]++;
      assert.equal(takes.has(await takeKey(data)),false);
    }
  }
});

test('a general song prompt demonstrates playable acoustic parts without copying the electronic template',()=>{
  const score=normalize(extractJsonFromText(buildLlmPrompt({description:'한국어 보컬과 잔잔한 피아노'})));
  const {parts,rest}=splitPerformance(score,compileToTimeline(score));
  assert.equal(parts.length,5);
  assert.deepEqual(rest.tracks.map(t=>t.engine),['vocal']);
});
