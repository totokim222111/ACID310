import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {compactScore} from '../src/v4/score-edit.js';
import {applyRepair,repairPlan} from '../src/v4/score-repair.js';
import {validateAndNormalizeV4Song as validate,extractJsonFromText as parse,suggestBracketRepair} from '../src/v4/v4-schema.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const sha=text=>createHash('sha256').update(text).digest('hex');
const raw=file=>read('docs/phrases/10/'+file);
const result=text=>{try{return validate(parse(text));}catch{return {valid:false};}};

test('published phrase trials preserve the prompts, first attempts, corrections and exact compact score',()=>{
  const entries=JSON.parse(read('docs/phrases/index.json'));
  assert.equal(entries.length,14);
  for(const entry of entries){
    const {id,round,response,final}=entry;
    const base='docs/phrases/'+round+'/';
    const first=read(base+response);
    assert.equal(sha(first),entry.sha256);
    assert.equal(sha(read(base+id.split('-')[0]+'.txt')),entry.prompt);
    assert.equal(result(first).valid,entry.first_pass,id);
    const checked=result(final?read(base+final):first);
    assert.equal(checked.valid,true,id);
    assert.equal(checked.stats.totalBars,32);
    const compact=JSON.stringify(compactScore(checked.song));
    assert.deepEqual(result(compact).song,checked.song,id);
    assert.deepEqual(result(read('public/v4/trials/'+id+'.json')).song,checked.song,id);
  }
  assert.equal(suggestBracketRepair(raw('moon.reply.txt')).text,raw('moon-bracket.json'));
});

test('actual independent repair replies modify only a requested lane, instrument or mixer value',()=>{
  for(const name of ['floor','moon','breaks']){
    const original=raw('luna-'+name+'.json');
    const suffix=name==='breaks'?'':'-2';
    const reply=parse(raw('reply-'+name+suffix+'.json'));
    assert.equal(repairPlan(original,result(original)).prompt,raw('repair-'+name+suffix+'.txt'));
    const fixed=applyRepair(original,reply);
    assert.equal(validate(fixed).valid,true);
    assert.throws(()=>applyRepair(original,{...reply,bpm:80}));
    assert.throws(()=>applyRepair({...parse(original),title:'다른 악보'},reply));
    if(name==='moon'){
      reply.replace.s7.v.lines.pop();
      assert.throws(()=>applyRepair(original,reply),/가사가/);
    }
  }
});
