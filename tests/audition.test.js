import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createSession,restore,results} from '../public/blind/session.js';
const path=name=>new URL('../public/blind/'+name,import.meta.url);
const sets=JSON.parse(readFileSync(path('sets.json')));
const key=JSON.parse(readFileSync(path('key.json')));

test('audition uses anonymous clips of equal length and loudness with resolved sources',()=>{
  const used=new Set();
  for(const set of sets)for(const pair of set.pairs){
    assert.equal(pair.items.length,2);
    assert.notEqual(...pair.items);
    const lengths=[];
    for(const hash of pair.items){
      assert.match(hash,/^[a-f0-9]{20}$/);
      const bytes=readFileSync(path('audio/'+hash+'.mp3'));
      lengths.push(bytes.length);
      assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,20),hash);
      assert.notEqual(bytes.toString('ascii',0,3),'ID3');
      const meta=key[hash];
      assert.ok(Math.abs(meta.lufs+17)<=.16&&meta.truePeak<-.35);
      assert.ok(meta.title&&meta.by);
      if(meta.full)assert.ok(existsSync(path('..'+meta.full)));
      if(meta.score&&!meta.score.startsWith('/?')){
        const file=meta.score.startsWith('https:')?'../../'+meta.score.split('/main/')[1]:'..'+meta.score;
        assert.ok(existsSync(path(file)),meta.score);
      }
      used.add(hash);
    }
    assert.equal(...lengths);
  }
  assert.equal(used.size,Object.keys(key).length);
});

test('sessions are scoped to deck contents and reveal only the requested, rated pair',()=>{
  for(const set of sets){
    const state=createSession(set);
    const q=state.order[0];
    q.vote='B'; q.heard=[true,true]; q.note='메모';
    assert.deepEqual(restore(set,JSON.stringify(state)),state);
    assert.ok(results(set,state,key).pairs.every(p=>!p.A&&!p.B));
    q.revealed=true;
    const out=results(set,state,key);
    assert.equal(out.pairs[0].B,key[q.items[1]]);
    assert.ok(out.pairs.slice(1).every(p=>!p.A&&!p.B));
    q.items[0]=q.items[1];
    assert.equal(restore(set,JSON.stringify(state)),undefined);
    assert.equal(restore(set,'{'),undefined);
  }
});

test('standalone composer obeys MCP validation and uses UTF-8 JSON stdin',()=>{
  const bin=fileURLToPath(new URL('../bin/acid310-cli.mjs',import.meta.url));
  const call=(name,input)=>spawnSync(process.execPath,[bin,name,'-'],{input:JSON.stringify(input),encoding:'utf8'});
  const score=call('validate',{json_path:fileURLToPath(path('scores/0.json'))});
  assert.equal(score.status,0);
  assert.equal(JSON.parse(score.stdout).summary.title,'샘플 A');
  assert.equal(call('validate',{preset_id:'nonexistent'}).status,1);
  assert.equal(call('spec',{unknown:true}).status,1);
  assert.match(call('spec',{description:'먼 바다의 늦은 오후'}).stdout,/먼 바다의 늦은 오후/);
});
