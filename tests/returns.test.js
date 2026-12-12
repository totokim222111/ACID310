import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validateAndNormalizeV4Song as validate, extractJsonFromText, suggestBracketRepair} from '../src/v4/v4-schema.js';
import {compileToTimeline} from '../src/v4/v4-compiler.js';
import {takeKey, findTake, performanceInput} from '../src/v4/singing.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const json=path=>JSON.parse(read(path));
const sha=data=>createHash('sha256').update(data).digest('hex');
const returns=path=>read('docs/returns/'+path).toString();
const normalized=raw=>{
  const result=validate(raw);
  assert.ok(result.valid,result.errors.join(' '));
  return result.song;
};

test('each independent reply retains its exact prompt, first attempt, retries and final playable score',()=>{
  const results=JSON.parse(returns('index.json'));
  assert.equal(results.length,12);
  for (const [model,count] of [['gpt-6.2-sol',6],['gpt-6-luna',1]]){
    const cases=results.filter(t=>t.model===model);
    assert.equal(cases.length,6);
    assert.equal(cases.filter(t=>t.first_pass).length,count);
  }
  for(const {id,prompt,attempts,first_pass,notes,bars} of results){
    assert.equal(attempts[0].valid,first_pass,id);
    for(const f of [prompt,...attempts])assert.equal(sha(returns(f.path)),f.sha256,f.path);
    const last=attempts.at(-1);
    const checked=validate(extractJsonFromText(returns(last.path)));
    assert.equal(checked.valid,true,id);
    assert.equal(checked.stats.totalBars,bars);
    assert.equal(checked.stats.totalNotes,notes);
    assert.deepEqual(checked.song,normalized(json('public/v4/trials/'+id+'.json')),id);
  }
});

test('two assisted replies have only the documented local change',()=>{
  const repair=suggestBracketRepair(returns('7/luna-moon-final.reply.txt'));
  assert.equal(repair.fixes.length,1);
  assert.deepEqual(JSON.parse(repair.text),JSON.parse(returns('7/luna-moon-bracket.json')));
  const before=JSON.parse(returns('8/luna-moon-fixed.json'));
  before.sections[7][3].v=JSON.parse(returns('8/luna-ending.json'));
  assert.deepEqual(before,JSON.parse(returns('8/luna-moon-final.json')));
});

test('published historical scores still resolve to their intended print, even after rearranging the demos',async()=>{
  const index=json('public/blind/releases/index.json');
  for(const [version,count] of [['1.6',5],['1.8',2]]){
    assert.equal(Object.keys(index[version]).length,count);
    for(const [fingerprint,{id,hash}] of Object.entries(index[version])){
      const base='public/blind/releases/'+version+'/'+id;
      assert.equal(await takeKey(normalized(json(base+'.json'))),fingerprint);
      assert.equal(sha(read(base+'.mp3')),hash);
    }
  }
  const decks=json('public/blind/sets.json'),key=json('public/blind/key.json');
  assert.equal(decks.find(d=>d.id==='songs').edition,'f28839e357f1b8');
  const rematch=decks.find(d=>d.id==='rematch');
  assert.equal(rematch.pairs.length,2);
  for(const {duration,items,title} of rematch.pairs){
    assert.equal(duration,30);
    assert.deepEqual(items.map(id=>key[id].offset),title==='디스코'?[24,24]:[22,22]);
    assert.deepEqual(items.map(id=>key[id].by).sort(),['스튜디오 편곡 · 1.6','스튜디오 편곡 · 1.8']);
  }
  for(const set of decks)for(const {items} of set.pairs){
    assert.equal(items.length,2);
    const [a,b]=items.map(id=>key[id]);
    assert.ok(Math.abs(a.lufs-b.lufs)<.16);
    for(const id of items)assert.equal(sha(read('public/blind/audio/'+id+'.mp3')).slice(0,20),id);
  }
});

test('all new performances keep their assigned singer when breaths are muted, and reject a different syllable',async()=>{
  const ids=['listen/carousel','listen/paper-moon',...JSON.parse(returns('index.json')).filter(t=>t.voices).map(t=>'trials/'+t.id)];
  for(const id of ids){
    const song=normalized(json('public/v4/'+id+'.json'));
    const tl=compileToTimeline(song);
    const tracks=song.tracks.filter(t=>t.engine==='vocal');
    assert.ok(tracks.length);
    for(const t of tracks){
      const lane=tl.tracks.find(l=>l.id===t.id);
      const input=performanceInput(t,lane,tl.durationSec);
      const locate=async data=>findTake(data,t,lane,await takeKey(data));
      const original=await locate(input);
      assert.ok(original?.name,id+' '+t.id);
      assert.equal(read('public/v4/vendor/recordings/'+original.name+'.ogg').subarray(0,4).toString(),'OggS');
      const {inhales,...dry}=input;
      const quiet=await locate(dry);
      assert.equal(quiet?.name,original.name,id+' '+t.id);
      if(inhales)assert.ok(quiet.volumes.length && quiet.volumes.every(([,,level])=>level===0));
      const changed=structuredClone(input);
      changed.notes[0][4]='벚꽃';
      assert.equal(await locate(changed),undefined);
    }
  }
});
