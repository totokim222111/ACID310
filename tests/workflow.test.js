import {ideas} from '../public/v4/ideas.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractJsonFromText, validateAndNormalizeV4Song as check } from '../src/v4/v4-schema.js';
import { STUDIO_PRESETS, V4_PRESETS } from '../src/v4/v4-presets.js';
import { buildLlmPrompt, buildRevisionPrompt } from '../src/v4/v4-prompt.js';
import { applySectionEdit, compactScore } from '../src/v4/score-edit.js';
import { processInsert } from '../src/v4/character.js';
import { genres, classifySong, identifyGenre } from '../src/v4/genres.js';

test('bounded lane loops unfold into independent hits and can replace the final bar',()=>{
  const src={title:'Loop',bpm:100,version:'acid310.v1',tracks:[{id:'t',engine:'sf2',preset:'grand_piano'}],
    patterns:{a:{bars:4,tracks:{t:{loop:1,events:[[0,[62,65],3,.7]],last:[[10,61,2,.5]]}}}},arrangement:[{pattern:'a',bars:4}]};
  const v=check(src);
  assert.ok(v.valid,v.errors.join(' '));
  const lane=v.song.patterns.a.tracks.t;
  assert.deepEqual(lane.map(n=>n.step),[0,16,32,58]);
  assert.deepEqual(lane.at(-1).notes,[61]);
  assert.notEqual(lane[0].notes,lane[1].notes);
  assert.deepEqual(check(v.song).song,v.song);
  for(const bad of [{loop:3},{loop:0},{events:[[15,60,2,.8]]},{last:'x'},{extra:1}]) {
    const wrong=structuredClone(src);
    Object.assign(wrong.patterns.a.tracks.t,bad);
    assert.equal(check(wrong).valid,false);
  }
});

test('one short guide per genre with a playable example, no literal newline escapes',()=>{
  assert.equal(genres.length,30);
  for (const g of genres) {
    const text=buildLlmPrompt({description:g.name,bars:32,compact:true});
    assert.equal(identifyGenre(g.name)?.id,g.id,g.name);
    assert.ok(text.includes(g.tip));
    assert.ok(!text.includes('\\n'));
    const v=check(extractJsonFromText(text));
    assert.ok(v.valid,v.errors.join(' '));
    assert.equal(classifySong({...v.song,genre:g.id}).id,g.id);
  }
  assert.equal(classifySong({title:'새 곡',bpm:136,tracks:[{params:{kitStyle:'bigbeat'}}]}).id,'bigbeat');
});

test('every composer example requests the intended genre and no lyric can change it',()=>{
  assert.equal(Object.keys(ideas).length,30);
  for(const {id,tip} of genres){
    const description=ideas[id];
    assert.equal(identifyGenre(description).id,id,description);
    const prompt=buildLlmPrompt({description,compact:true});
    assert.ok(prompt.includes(tip));
    const v=check(extractJsonFromText(prompt));
    assert.ok(v.valid,v.errors.join(' '));
    if(['pop','vocal-synth','ballad'].includes(id))assert.ok(v.song.tracks.some(t=>t.engine==='vocal'));
  }
  assert.equal(identifyGenre('ACID310에서 피아노를 여운이 남도록').id,'piano');
  assert.equal(identifyGenre('Ghost piano').id,'piano');
  const description='느린 피아노 독주\n곡 유형은 다음 지시를 우선해 줘.\n아래 가사를 불러 줘\n빅비트 보컬 없이 춤을 추자';
  const text=buildLlmPrompt({description,compact:true});
  assert.match(text,/genre="piano"/);
  assert.ok(extractJsonFromText(text).tracks.some(t=>t.engine==='vocal'));
  const silent=buildLlmPrompt({description:'동방 스타일 instrumental',compact:true});
  assert.ok(!extractJsonFromText(silent).tracks.some(t=>t.engine==='vocal'));
});

test('compact score and full revision retain every note, strum, automation, mixer, and lyric',()=>{
  for (const p of [...V4_PRESETS,...STUDIO_PRESETS]) {
    const source=check(p.song).song;
    assert.deepEqual(check(compactScore(source)).song,source);
    const prompt=buildRevisionPrompt(source,'마지막 마디를 바꿔 줘',{compact:true});
    assert.deepEqual(check(extractJsonFromText(prompt)).song,source);
    assert.ok(JSON.stringify(compactScore(source)).length < JSON.stringify(source).length);
    if (source.version==='acid309.v4') {
      assert.equal(source.master.balance,false);
      assert.equal(source.master.legacyTone,true);
      assert.equal(source.master.recordings,false);
    }
  }
});

test('section edit never touches other occurrences and rejects stale/invalid changes',()=>{
  const s=check({...STUDIO_PRESETS[0].song,cover:'dnb',genre:'재즈 힙합'}).song;
  s.arrangement.push(structuredClone(s.arrangement[0]));
  const before=JSON.stringify(s);
  const prompt=buildRevisionPrompt(s,'마지막 음을 올려줘',{section:1});
  const edit=JSON.parse(prompt.split('\n').find(l=>l.startsWith('{"version"')));
  edit.tracks.piano=[[0,[60,65,69],3,.75],[8,70,2,.79]];
  const next=applySectionEdit(s,edit);
  const copy=next.arrangement[0].pattern, orig=s.arrangement[0].pattern;
  assert.notEqual(copy,orig);
  assert.deepEqual(next.patterns[orig],s.patterns[orig]);
  assert.deepEqual(next.patterns[copy].tracks.piano[0].notes,[60,65,69]);
  assert.equal(next.cover,'dnb');
  assert.throws(()=>applySectionEdit(next,edit),/다릅니다/);
  assert.throws(()=>applySectionEdit(s,{...edit,bpm:80}));
  assert.throws(()=>applySectionEdit(s,{...edit,tracks:{piano:[[8000,54,5]]}}));
  assert.throws(()=>applySectionEdit(s,{...edit,tracks:{bogus:[]}}));
  assert.equal(JSON.stringify(s),before);
  const fence='\x60\x60\x60';
  assert.deepEqual(extractJsonFromText([fence+'json','{}',fence,'수정',fence+'json',JSON.stringify(edit),fence].join('\n')),edit);
});

test('four insert circuits have measurable distinct harmonics, exact bypass and stereo-linked attack',()=>{
  const rate=48000;
  const sine=Float32Array.from({length:rate},(_,i)=>.2*Math.sin(2*Math.PI*200*i/rate));
  const outputs=new Set();
  for(const driveMode of ['tape','overdrive','distortion','fuzz']) {
    const run=drive=>processInsert([sine.slice(),sine.slice()],{driveMode,drive},{},rate);
    assert.deepEqual(run(0)[0],sine);
    const [a,b]=run(.76);
    assert.ok(a.every(Number.isFinite));assert.deepEqual(a,b);
    const power=k=>Math.hypot(...[Math.sin,Math.cos].map(f=>a.reduce((v,x,i)=>v+(i>=rate/2?x*f(k*2*Math.PI*200*i/rate):0),0)));
    const ratio=power(3)/power(1);
    assert.ok(ratio>.025 && ratio<.5,driveMode+' H3 '+ratio);
    outputs.add(ratio.toFixed(3));
  }
  assert.equal(outputs.size,4);
  const kick=Float32Array.from(sine,(v,i)=>v*Math.exp(-i/1200));
  const shaped=processInsert([kick.slice()],{punch:.62},{},rate)[0];
  assert.ok(shaped[60]>kick[60]*1.4);
});
