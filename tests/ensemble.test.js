import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { processInsert } from '../src/v4/character.js';
import { articulated,combinedIndex,ensembleVoices,playEnsemble } from '../src/v4/ensemble.js';
import { validateAndNormalizeV4Song as validate,parseStepPattern } from '../src/v4/v4-schema.js';
import { guideScore } from '../src/v4/score-guide.js';
import { compileToTimeline } from '../src/v4/v4-compiler.js';
import { compactScore } from '../src/v4/score-edit.js';

const rate=48000;
const sine=(freq,amp=.2)=>Float32Array.from({length:rate/2},(_,i)=>amp*Math.sin(Math.PI*2*freq*i/rate));
const rms=a=>Math.sqrt(a.reduce((n,x)=>n+x*x,0)/a.length);
function ratio(hz,track){
  const pcm=sine(hz);
  const dry=rms(pcm.subarray(4096));
  processInsert([pcm],track,{},rate);
  return 20*Math.log10(rms(pcm.subarray(4096))/dry);
}
test('three EQ bands, a high-pass and a split de-esser distinguish tone and sibilance',()=>{
  assert.ok(ratio(40,{highpassHz:160})<-23);
  assert.ok(Math.abs(ratio(1750,{highpassHz:160}))<.01);
  assert.ok(Math.abs(ratio(1500,{midHz:1500,eqMid:5})-5)<.01);
  assert.ok(ratio(40,{eqLow:6})>5.9);
  assert.ok(ratio(16500,{eqHigh:-5})<-4.9);
  assert.ok(ratio(6470,{deEss:.8})<-9);
  assert.ok(Math.abs(ratio(300,{deEss:1}))<.001);
  assert.ok(ratio(400,{compression:.9})<-4);
  assert.equal(ratio(400,{width:1,eqHigh:0,compression:0}),0);
});
test('linked channel dynamics preserve pan and stereo width leaves a mono downmix invariant',()=>{
  const a=sine(500),b=Float32Array.from(a,x=>x*.6);
  processInsert([a,b],{compression:.72,highpassHz:64,deEss:.6},{},rate);
  assert.ok(a.every((x,i)=>Math.abs(b[i]-.6*x)<1e-6));
  const mono=Float32Array.from(a,(x,i)=>(x+b[i])*.5);
  processInsert([a,b],{width:1.65},{},rate);
  assert.ok(a.every((x,i)=>Math.abs((x+b[i])*.5-mono[i])<1e-6));
  processInsert([a,b],{width:0},{},rate);
  assert.deepEqual(a,b);
  const silence=new Float32Array(15000);
  processInsert([silence],{eqHigh:4,compression:.85,deEss:.71,width:1.4},{},rate);
  assert.ok(silence.every(x=>x===0));
});

const load=id=>JSON.parse(readFileSync(new URL('../public/v4/vendor/recordings/'+id+'.json',import.meta.url)));
const index=combinedIndex(load('index'),load('ensemble-1'));
const note=(pitch,seconds,articulation)=>({sec:0,pitch,end:{sec:seconds},velocity:.82,articulation});
function voices(patch,...args){return ensembleVoices(index,patch,note(...args),1);}
test('short and long strokes, explicit phrasing and register assignments use actual sampled players',()=>{
  assert.equal(articulated.length,14);
  for(const [p,short,long] of [['tpt','tptr','tpt'],['tbn','tbnr','tbn'],['sax','saxr','saxlong'],
    ['flute','fluter','flutelong'],['bari','barir','bari'],['bow','spic','violin']]){
    assert.equal(voices(p,67,.15)[0].kind,short);
    assert.equal(voices(p,67,1.4)[0].kind,long);
    assert.equal(voices(p,67,.96,'staccato')[0].kind,short);
    assert.ok(voices(p,67,.84,'legato')[0].player.connected);
  }
  const low=voices('horns',42,.55),middle=voices('horns',63,.55),high=voices('horns',80,.55);
  assert.deepEqual(low.map(v=>v.kind),['tbn','bari']);
  assert.deepEqual(middle.map(v=>v.kind),['tpt','sax','tbn']);
  assert.deepEqual(high.map(v=>v.kind),['tpt','tpt']);
  assert.notEqual(high[0].player.pan,high[1].player.pan);
  for(const v of [...low,...middle,...high])assert.ok(v.zone&&Number.isFinite(v.amp));
});
test('a fall changes only the tail, staccato damps a sustained note, pickup is safe at step zero',()=>{
  function play(mark){
    const pcm=sine(460);
    const a=new Float32Array(48000),b=new Float32Array(48000);
    const {player}=voices('tpt',65,.6,mark)[0];
    playEnsemble(pcm,pcm,a,b,[65,2,1,'test',0,pcm.length,490,0],note(65,.6,mark),'tpt',rate,0,1,player);
    assert.ok(a.every(Number.isFinite));return a;
  }
  const long=play(undefined),short=play('staccato'),bend=play('fall');
  assert.ok(rms(long.slice(4000,10000))>.01);
  assert.ok(long.subarray(0,12000).every((x,i)=>x===bend[i]));
  assert.notDeepEqual(long.slice(19000,22000),bend.slice(19000,22000));
  assert.equal(rms(short.slice(15000)),0);
});

test('the disco guide keeps individual strokes and dynamics through save, copy and playback',()=>{
  const example=guideScore('disco',false);
  const {song,errors}=validate(example);
  assert.deepEqual(errors,[]);
  assert.deepEqual(validate(compactScore(song)).song,song);
  const timeline=compileToTimeline(song);
  const fall=timeline.tracks.find(t=>t.id==='r').notes.at(-1);
  assert.equal(fall.articulation,'fall');
  assert.equal(fall.pitch,76);
  const lane=example.patterns.a.tracks;
  lane.g=[{step:0,note:55,len:1,articulation:'staccato'}];
  assert.match(validate(example).errors[0],/articulation/);
  lane.g=[];
  example.tracks[1].compression=2;
  assert.ok(!validate(example).valid);
  assert.deepEqual(parseStepPattern([{step:0,note:[60,64,69],len:1}],{bars:1})[0].notes,[60,64,69]);
  assert.throws(()=>parseStepPattern({loop:1,events:[[15,55,1.5]]},{bars:4}),/step 15.*len 1.5.*16.5.*최대 1/);
});
