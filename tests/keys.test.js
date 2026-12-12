import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {keyVoices, tineAmp} from '../src/v4/keys.js';
import {splitPerformance} from '../src/v4/recordings.js';
import {STUDIO_PRESETS} from '../src/v4/v4-presets.js';
import {compileToTimeline} from '../src/v4/v4-compiler.js';
import {validateAndNormalizeV4Song} from '../src/v4/v4-schema.js';
import {prepareVocals} from '../src/v4/singing.js';
import {renderVocals, exportUstx} from '../src/v4/vocal.js';
import {buildLlmPrompt} from '../src/v4/v4-prompt.js';
import {sourceRule} from '../src/v4/score-guide.js';

const bank=JSON.parse(readFileSync(new URL('../public/v4/vendor/recordings/keys-1.json',import.meta.url)));
const note=(sec,velocity)=>({pitch:60,sec,end:{sec:sec+.8},velocity});
const normalize=score=>{
  const {song,errors}=validateAndNormalizeV4Song(score);
  assert.deepEqual(errors,[]);
  return song;
};

test('dynamic strikes pick different recorded attacks and a restrike damps the previous note once',()=>{
  const play=notes=>keyVoices(bank,'grand_piano',notes);
  const quiet=play([note(0,.2)]), loud=play([note(0,.94)]);
  assert.ok(quiet[0].zone[1]<loud[0].zone[1]);
  const notes=[note(0,.7),note(.25,.7)];
  const voices=play(notes);
  assert.deepEqual(voices,play(notes));
  const first=voices.filter(v=>v.start===0);
  assert.ok(first.length && first.every(v=>v.end===.25 && v.tail<=.047));
  assert.equal(voices.filter(v=>bank.keyup.includes(v.zone)).length,1);
  assert.equal(voices.filter(v=>bank.stringsym.includes(v.zone)).length,1);
  for(const preset of ['rhodes','chorus_rhodes','tape_keys']){
    const pcm=[new Float32Array(1700),new Float32Array(1700)];
    tineAmp(pcm,44100,preset);
    assert.ok(pcm.every(ch=>ch.every(x=>x===0)));
  }
});

test('stock scores have no GM fallback, and a custom SoundFont stays separate from recorded studio keys',()=>{
  for(const {id,song:raw} of STUDIO_PRESETS) {
    const s=normalize(raw), timeline=compileToTimeline(s);
    const {parts,rest}=splitPerformance(s,timeline);
    assert.deepEqual(rest.tracks.filter(t=>t.engine==='sf2').map(t=>t.id),[],id);
    if(['letters','paper-moon','carousel'].includes(id))
      assert.ok(rest.tracks.every(t=>t.engine==='vocal'),id);
    if(id==='letters'){
      assert.equal(parts.filter(p=>p.track.preset==='tape_keys').length,1);
      const custom=splitPerformance(s,timeline,true);
      assert.deepEqual(custom.parts.map(p=>p.track.preset),['tape_keys']);
      assert.ok(custom.rest.tracks.every(t=>t.engine==='sf2'));
    }
  }
});

test('unmatched vocals remain editable but silent even with a local singer installed',async()=>{
  const s=normalize({version:'acid310.v1',title:'Reference check',bpm:110,
    tracks:[{id:'vox',engine:'vocal',instrument:'voice'}],
    patterns:{a:{bars:1,tracks:{vox:[{step:1,note:65,len:6,lyric:'빛'}]}}},
    arrangement:[{pattern:'a',bars:1}]});
  const t=compileToTimeline(s);
  const {singers,pcm,missingVocals}=await prepareVocals(s,t,24000,{installed:true});
  assert.deepEqual(singers,[]);
  assert.deepEqual(missingVocals,['vox']);
  assert.equal(renderVocals(s,t,24000,pcm),null);
  assert.ok(renderVocals(s,t,24000,pcm,'guide')[0].some(x=>Math.abs(x)>.001));
  assert.match(exportUstx(s,t),/빛/);
  for(const compact of [true,false])
    assert.ok(buildLlmPrompt({description:'피아노',bars:8,compact}).includes(sourceRule));
});
