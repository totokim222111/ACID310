import test from 'node:test';
import assert from 'node:assert/strict';
import {planBreaths,addGuideInhales,balanceInhales} from '../src/v4/breath.js';
import {validateAndNormalizeV4Song as validate} from '../src/v4/v4-schema.js';
import {compileToTimeline} from '../src/v4/v4-compiler.js';
import {reviewScore} from '../src/v4/score-review.js';
import {compactScore} from '../src/v4/score-edit.js';
import {adjustAir,findTake,performanceInput,takeKey} from '../src/v4/singing.js';
import {exportUstx} from '../src/v4/vocal-ustx.js';
import {exportV4Midi} from '../src/v4/v4-midi.js';
import {STUDIO_PRESETS} from '../src/v4/v4-presets.js';

function phrase(events,params={}) {
  const raw={version:'acid310.v1',title:'숨',bpm:120,key:'F',scale:'major',swing:.58,
    tracks:[{id:'v',engine:'vocal',params,humanize:{timingMs:5,velocity:.03,seed:12}}],
    patterns:{p:{bars:4,tracks:{v:events}}},arrangement:[{bars:4,pattern:'p'}]};
  return validate(raw);
}
const phraseNotes=[[4,62,5,.8,'구'],[9,64,4,.83,'름'],[13,65,5,.76,'+'],[18,67,5,.78,'이'],
  [23,69,5,.85,'져'],[32,65,5,.77,'가'],[37,64,3,.72,'는'],[40,62,5,.8,'밤'],[45,62,4,.72,'+']];
function part(song){
  const t=song.tracks[0],tl=compileToTimeline(song),lane=tl.tracks[0];
  return {t,tl,lane,...planBreaths(t,lane)};
}

test('breath timing respects actual swing, jitter, held vowels and the next onset',()=>{
  const {song}=phrase(phraseNotes);
  const {t,tl,lane,events}=part(song);
  assert.deepEqual(events.map(e=>e.index),[0,5]);
  assert.deepEqual(planBreaths(t,lane).events,events);
  const before=structuredClone(lane);
  const air=new Float32Array(48000*8);
  addGuideInhales(air,48000,events);
  assert.ok(air.every(Number.isFinite));
  for(const {index,start,end} of events){
    assert.ok(start>=(lane.notes[index-1]?.end.sec??0)&&end<lane.notes[index].sec);
    const begin=Math.round(start*48000);
    assert.ok(air.slice(begin,Math.round(end*48000)).some(x=>Math.abs(x)>.002));
    air.fill(0,begin,begin+Math.round((end-start)*48000));
  }
  assert.ok(air.every(x=>!x));
  assert.deepEqual(lane,before);
  assert.equal(reviewScore(song,tl).breaths.length,2);
  assert.equal(exportUstx(song).match(/\[AP\]/g).length,2);
  assert.deepEqual(exportV4Midi(song,tl),exportV4Midi(phrase(phraseNotes,{breathMode:'off'}).song,tl));
  assert.equal(part(phrase(phraseNotes,{inhaleLevel:0}).song).events.length,0);
});

test('a bright inhale in a break is tamed without changing the adjacent notes or quiet inhales',()=>{
  const pcm=Float32Array.from({length:96000},(_,i)=>.09*Math.sin(i/18));
  for(let i=24000;i<36000;i++)pcm[i]=i%2?.07:-.07;
  const dry=pcm.slice();
  const event={start:.5,end:.75,level:.52};
  assert.ok(balanceInhales(pcm,48000,[event])[0]<.5);
  assert.deepEqual(pcm.subarray(0,24000),dry.subarray(0,24000));
  assert.deepEqual(pcm.subarray(36000),dry.subarray(36000));
  pcm.fill(.0001,24000,36000);
  const quiet=pcm.slice();
  assert.deepEqual(balanceInhales(pcm,48000,[event]),[1]);
  assert.deepEqual(quiet,pcm);
});

test('explicit breath marks round trip, do not cut phonemes and work in manual mode',()=>{
  const notes=structuredClone(phraseNotes);
  notes[0].push('deep');
  notes[5].push('none');
  notes[7].push('quick');
  const {song}=phrase(notes,{breathMode:'manual',inhaleLevel:.28});
  assert.deepEqual(validate(compactScore(song)).song,song);
  const {events,unplaced}=part(song);
  assert.equal(events.length,1);
  assert.ok(events[0].manual&&events[0].kind==='deep');
  assert.equal(unplaced[0].lyric,'밤');
  assert.equal(reviewScore(song).hints.find(h=>h.kind==='breath-space').track,'v');
  assert.equal(part(phrase(notes,{breathMode:'off'}).song).events.length,0);
  assert.equal(phrase(notes,{inhaleLevel:1.9}).valid,false);
  assert.equal(phrase(notes,{breathMode:'maybe'}).valid,false);
  assert.equal(phrase([[4,62,2,.76,'+','quick']]).valid,false);
  assert.equal(phrase([[4,62,2,.76,'가','bad']]).valid,false);
});

test('long legato lines get a single useful warning, no artificial note cuts',()=>{
  const events=Array.from({length:16},(_,i)=>[i*4,64,4,.74,i?'+':'아']);
  const {song}=phrase(events);
  song.bpm=82;
  assert.equal(part(song).events.length,0);
  assert.equal(reviewScore(song).hints.filter(h=>h.kind==='phrase-length').length,1);
  song.tracks[0].params.breathMode='off';
  assert.equal(reviewScore(song).hints.filter(h=>h.kind==='phrase-length').length,0);
});

test('frozen performances allow edits only to the gain of existing breaths',async()=>{
  for (const id of ['sample-d','paper-moon','shallows','carousel']){
    const song=validate(STUDIO_PRESETS.find(p=>p.id===id).song).song;
    const timeline=compileToTimeline(song);
    for(const t of song.tracks.filter(t=>t.engine==='vocal')){
      const lane=timeline.tracks.find(l=>l.id===t.id);
      const find=async()=>{
        const input=performanceInput(t,lane,timeline.durationSec);
        return findTake(input,t,lane,await takeKey(input));
      };
      const reference=await find();
      assert.ok(reference.name.endsWith('-air'));
      t.params.breathMode='off';
      const quiet=await find();
      assert.equal(quiet.name,reference.name);
      assert.ok(quiet.volumes.every(v=>!v[2]));
      const pcm=new Float32Array(Math.ceil(timeline.durationSec*1000)).fill(.6);
      const edited=adjustAir(pcm,1000,quiet.volumes);
      const [start,end]=quiet.volumes[0];
      assert.equal(edited[Math.round((start+end)*500)],0);
      assert.equal(edited[Math.round(start*1000)-25],pcm[0]);
      assert.ok(pcm.every(x=>x===Math.fround(.6)));
      lane.notes[0].pitch++;
      assert.equal(await find(),undefined);
    }
  }
});

import {readFileSync} from 'node:fs';
import {extractJsonFromText as extract} from '../src/v4/v4-schema.js';
import {buildLlmPrompt} from '../src/v4/v4-prompt.js';
const reply=f=>readFileSync(new URL('../docs/vocal-test/'+f,import.meta.url),'utf8');
test('the six lyrics trials expose an extra verse, a broken reply, and accurate third attempts',()=>{
  const request=JSON.parse(reply('request2.json'));
  const prompt=buildLlmPrompt({...request,compact:true});
  assert.match(prompt,/L6.*9자 · 2마디.*≤29/);
  assert.match(prompt,/4마디는 보컬 없는 반주/);
  const read=key=>{
    const {valid,song}=validate(extract(reply(key+'.json')));
    assert.ok(valid);
    return reviewScore(song,compileToTimeline(song),request.lyrics);
  };
  assert.deepEqual(read('luna3').lyrics.short_rests.map(x=>x.line),[2,5]);
  assert.equal(read('sol3').lyrics.short_rests,undefined);
  const extra=read('luna');
  assert.equal(extra.lyrics.actual,72);
  assert.equal(extra.lyrics.mismatch.bar,15);
  assert.equal(extra.hints[0].kind,'lyrics');
  assert.throws(()=>extract(reply('luna2.reply.txt')),/중괄호.*이벤트 42/);
  for(const key of ['sol','sol2','luna2-fixed','sol3','luna3']){
    const r=read(key);
    assert.ok(r.lyrics.match,key);
    assert.equal(r.lyrics.expected,61);
    assert.equal(r.breaths.length,6,key);
  }
});
