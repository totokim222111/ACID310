import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { hallBus } from '../src/v4/hall.js';
import { amplifier, articulation } from '../src/v4/session-bank.js';
import { SESSIONS } from '../src/v4/v4-presets.js';
import { validateAndNormalizeV4Song as validate } from '../src/v4/v4-schema.js';
import { takeKey } from '../src/v4/singing.js';

test('late field is stereo and additive with deterministic decaying echoes',()=>{
  const rate=24000, frames=rate*5;
  const make=()=>[new Float32Array(frames),new Float32Array(frames)];
  function wet(a,b) {
    const output=make();
    const bus=hallBus({space:'hall',decay:.7},rate);
    bus.send(frames)[0][0]=a;
    bus.send(frames)[1][1503]=b;
    bus.finish(output);
    return output;
  }
  assert.equal(hallBus({space:'room'},rate),null);
  const combined=wet(1,-.8), left=wet(1,0),right=wet(0,-.8);
  assert.deepEqual(combined,wet(1,-.8));
  const power=(x,start,end)=>x.subarray(start*rate,end*rate).reduce((n,a)=>n+a*a,0);
  assert.ok(power(left[1],.08,1)>1e-6);
  assert.notDeepEqual(combined[0],combined[1]);
  for (let c=0;c<2;c++) {
    assert.equal(power(combined[c],0,.02),0);
    assert.ok(power(combined[c],4,5)<power(combined[c],.1,1.1)*1e-5);
    let error=0;
    for(let i=0;i<frames;i++)error=Math.max(error,Math.abs(combined[c][i]-left[c][i]-right[c][i]));
    assert.ok(error<1e-6);
  }
});

test('short plucks, ghosts and amp cabinet respect duration, velocity and digital silence',()=>{
  const hit=(n,v=.7)=>({velocity:v,sec:0,end:{sec:n}});
  assert.equal(articulation('blue',hit(.16)),'pluck');
  assert.equal(articulation('blue',hit(.16,.3)),'ghost');
  assert.equal(articulation('blue',hit(.3)),'blue');
  assert.equal(articulation('snap',hit(.1)),'snap');
  assert.equal(articulation('snap',hit(.5)),'green');
  const test=new Float32Array(48000);
  test[18000]=.6;
  amplifier([test],48000);
  assert.ok(!test.subarray(0,18000).some(x=>x));
  assert.ok(test.some(x=>Math.abs(x)>.03));
  assert.ok(test.every(Number.isFinite));
  assert.ok(Math.abs(test.at(-1))<1e-8);
});

test('five session previews match canonical editable masters and MIDI files',async()=>{
  const file=name=>readFileSync(new URL('../public/v4/listen/'+name,import.meta.url));
  const index=JSON.parse(file('index.json'));
  assert.equal(Object.keys(index).length,5);
  for(const {id,song} of SESSIONS){
    const normalized=validate(song).song;
    const key=await takeKey(normalized);
    const record=index[key];
    assert.equal(record.id,id);
    assert.ok(Number.isFinite(record.lufs)&&record.peak<0);
    assert.ok(record.frames>48000*60);
    assert.deepEqual(validate(JSON.parse(file(id+'.json'))).song,normalized);
    assert.equal(record.hash, createHash('sha256').update(file(id+'.mp3')).digest('hex'));
    assert.equal(file(id+'.mid').subarray(0,4).toString(),'MThd');
    if (normalized.tracks.some(t=>t.engine==='vocal')) {
      assert.deepEqual(record.singers,['chiaki-take']);
      assert.match(file(id+'.ustx').toString(),/lyric:/);
    }
    normalized.tracks[0].volume-=.01;
    assert.equal(index[await takeKey(normalized)],undefined);
  }
});
