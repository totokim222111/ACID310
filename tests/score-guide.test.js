import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateAndNormalizeV4Song as validate,extractJsonFromText} from '../src/v4/v4-schema.js';
import {buildRevisionPrompt} from '../src/v4/v4-prompt.js';
import {applyScoreEdit} from '../src/v4/score-edit.js';
import {reviewScore} from '../src/v4/score-review.js';
import {guideScore} from '../src/v4/score-guide.js';
import {compileToTimeline} from '../src/v4/v4-compiler.js';

function checked(input){
  const {song,errors}=validate(input);
  assert.deepEqual(errors,[]);
  return song;
}
function stub(song,options) {
  return JSON.parse(buildRevisionPrompt(song,'고쳐 주세요',options).split('\n').find(l=>l.startsWith('{"version"')));
}
test('written pitches, inversions and repeated rhythm expand together in every bar',()=>{
  const source=guideScore('jazzhop',false);
  const p=source.patterns.a;
  p.tracks.b.last=[[0,'@bass',4,.8],[7,'@next-1',1,.54]];
  p.tracks.p={events:[[0,'@chord',3,.8],[18,['@1','@top+12'],1,.7],[39,'@2',2,.6],[56,'C#4',2,.72]]};
  const song=checked(source);
  const {b,p:keys}=song.patterns.a.tracks;
  assert.deepEqual(keys.map(e=>e.notes),[[53,57,60,64],[53,74],[58],[61]]);
  assert.deepEqual(b.filter(e=>e.step%16===0).map(e=>e.notes[0]),[38,34,31,33]);
  assert.deepEqual(b.at(-1),{step:55,notes:[37],vel:.54,len:1});
  assert.equal('harmony' in song.patterns.a,false);
  assert.deepEqual(checked(song),song);
  for(const bad of [null,[],[[38,57]],[[35,56,56]],[[47,60,64],[38,59,63],[44,60,67]]]) {
    const copy=structuredClone(source);
    copy.patterns.a.harmony=bad;
    assert.equal(validate(copy).valid,false);
  }
  for(const bad of ['@6','@3+104','@bass-40','@zero','@chord++1']) {
    const copy=structuredClone(source);
    copy.patterns.a.tracks.b.events[0][1]=bad;
    assert.equal(validate(copy).valid,false);
  }
  const wrong=structuredClone(source);
  wrong.patterns.a.tracks.k.events[0][1]='@bass';
  assert.equal(validate(wrong).valid,false);
  wrong.patterns.a.tracks.k={events:[],last:[]};
  assert.equal(validate(wrong).valid,false);
  delete source.patterns.a.harmony;
  assert.match(validate(source).errors.join(' '),/harmony/);
});

test('scoped edits extend a vamp into a phrase without changing unedited events or later automation',()=>{
  const input=guideScore('trance',false), p=input.patterns.a;
  p.bars=1;
  p.harmony=p.harmony.slice(0,1);
  input.arrangement=[1,2,3].map(i=>({name:'A'+i,pattern:'a',bars:4}));
  const song=checked(input);
  const answer=stub(song,{section:2});
  const edit={...answer,patternBars:4,tracks:{p:{loop:1,events:[[0,'@chord',6,.73]]}},
    harmony:guideScore('trance',false).patterns.a.harmony,automation:[{track:'p',param:'volume',from:-10,to:-17}]};
  const revised=applyScoreEdit(song,edit);
  assert.deepEqual(revised.patterns.a,song.patterns.a);
  const a=compileToTimeline(song), b=compileToTimeline(revised);
  assert.deepEqual(b.tracks[1],a.tracks[1]);
  assert.deepEqual(b.tracks[2],a.tracks[2]);
  assert.deepEqual(b.tracks[0].notes.filter(n=>n.beat>=32),a.tracks[0].notes.filter(n=>n.beat>=32));
  assert.equal(revised.arrangement[2].automation[0].to,-10);
  assert.equal(revised.patterns[revised.arrangement[1].pattern].bars,4);
  assert.throws(()=>applyScoreEdit(song,{...edit,patternBars:5}));
  assert.throws(()=>applyScoreEdit(revised,edit),/다릅니다/);
  assert.deepEqual(checked(revised),revised);
});

test('mix reply shifts automated faders, preserves notes and rejects instrument swaps',()=>{
  const input=guideScore('bigbeat',true);
  input.arrangement[0].automation=[{track:'p',param:'volume',from:-10,to:-6}];
  const song=checked(input);
  const reply={...stub(song,{mixOnly:true}),tracks:{k:{params:{tightness:.88},driveMode:'fuzz',drive:.73},p:{volume:-8}},reverb:{space:'hall'}};
  const retrieved=extractJsonFromText(['```json','{}','```','```json',JSON.stringify(reply),'```'].join('\n'));
  const next=applyScoreEdit(song,retrieved);
  assert.deepEqual(next.patterns,song.patterns);
  assert.equal(next.tracks[2].params.tightness,.88);
  assert.equal(next.tracks[2].driveMode,'fuzz');
  assert.equal(next.arrangement[0].automation[0].to,-4);
  assert.equal(next.reverb.space,'hall');
  assert.equal(song.tracks[0].volume,-10);
  assert.throws(()=>applyScoreEdit(next,reply),/다릅니다/);
  assert.throws(()=>applyScoreEdit(song,{...reply,patterns:{}}));
  assert.throws(()=>applyScoreEdit(song,{...reply,tracks:{p:{preset:'oboe'}}}));
  assert.throws(()=>applyScoreEdit(song,{...reply,tracks:{k:{params:{kitStyle:'909'}}}}));
  assert.throws(()=>applyScoreEdit(song,{...reply,tracks:{p:{volume:15}}}));
  assert.throws(()=>applyScoreEdit(song,{...reply,tracks:{p:{volume:null}}}));
  assert.throws(()=>stub(song,{section:1,mixOnly:true}));
});
test('a recurring one-bar trance vamp gets actionable review notes without rewriting it',()=>{
  const source=guideScore('trance',false);
  source.genre='trance';
  const p=source.patterns.a;
  p.bars=1;
  p.harmony=p.harmony.slice(0,1);
  p.tracks.k=[[0,36,1],[4,38,1],[8,36,1],[12,38,1],[15,42,1]];
  source.arrangement=[{pattern:'a',bars:4},{pattern:'a',bars:4}];
  const s=checked(source),raw=JSON.stringify(s);
  const r=reviewScore(s);
  assert.equal(r.longest_same_bar,8);
  assert.deepEqual(r.hints.map(h=>h.kind),['repetition','harmony','pulse','ending']);
  assert.equal(JSON.stringify(s),raw);
});
