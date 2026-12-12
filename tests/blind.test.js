import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validateAndNormalizeV4Song as validate,extractJsonFromText as parse} from '../src/v4/v4-schema.js';
import {applyScoreEdit} from '../src/v4/score-edit.js';
import {takeKey} from '../src/v4/singing.js';
import {reviewScore} from '../src/v4/score-review.js';

const docs=p=>readFileSync(new URL('../docs/blind/'+p,import.meta.url));
const media=p=>readFileSync(new URL('../public/v4/trials/'+p,import.meta.url));
const normalized=buffer=>{
  const result=validate(parse(buffer.toString()));
  assert.deepEqual(result.errors,[]);
  return result.song;
};
const digest=file=>createHash('sha256').update(file).digest('hex');
test('blind first responses keep original hashes, failures and 32-bar lengths',()=>{
  const log=JSON.parse(docs('index.json'));
  assert.equal(log.length,20);
  assert.equal(log.filter(row=>row.original_pass).length,18);
  for(const row of log){
    const path=row.round+'/'+row.case;
    assert.match(docs(path+'.txt').toString(),/32마디/);
    const failed=path==='1/park';
    const data=docs(path+(failed?'.reply.txt':'.json'));
    assert.equal(digest(data),row.reply_sha256);
    if(failed){
      assert.throws(()=>parse(data.toString()));
      normalized(docs('1/park-loop.json'));
    }else{
      const song=normalized(data);
      assert.equal(song.arrangement.reduce((n,s)=>n+s.bars,0),32);
      assert.equal(song.title,row.title);
      assert.equal(song.tracks.length,row.tracks);
      if(row.round===4)assert.ok(media(row.case+'.json').equals(data));
    }
  }
});
test('blind edits replay against their exact source and leave other sections or notes intact',()=>{
  for(const [next,raw] of [['drop','harbor-before'],['band','park']]) {
    const song=normalized(media(raw+'.json'));
    const edit=parse(docs('revisions/'+next+'.json').toString());
    const updated=applyScoreEdit(song,edit);
    assert.deepEqual(updated,normalized(media(next+'.json')));
    assert.throws(()=>applyScoreEdit(updated,edit),/다릅니다/);
    if(next==='band') {
      assert.deepEqual(updated.patterns,song.patterns);
      assert.deepEqual(updated.arrangement,song.arrangement);
      for(const [i,t] of song.tracks.entries())if(!['pno','tk','fl'].includes(t.id))
        assert.deepEqual(updated.tracks[i],t);
    }else{
      song.arrangement.forEach((s,i)=>{
        if(i===7)return;
        assert.deepEqual(updated.arrangement[i],s);
        assert.deepEqual(updated.patterns[s.pattern],song.patterns[s.pattern]);
      });
    }
  }
});
test('public comparison clips have checked scores, media hashes, durations and credits',async()=>{
  const index=JSON.parse(media('index.json'));
  assert.equal(Object.keys(index).length,22);
  for(const [hash,{id,hash:checksum,frames,singers}] of Object.entries(index)){
    const song=normalized(media(id+'.json'));
    assert.equal(await takeKey(song),hash);
    assert.ok(Math.abs(frames-(id==='carousel-band'?56:32)*240/song.bpm*48000)<2);
    assert.equal(digest(media(id+'.mp3')),checksum);
    assert.equal(media(id+'.mid').subarray(0,4).toString(),'MThd');
    if(id==='moon'||id.startsWith('moon-'))assert.ok(singers.some(n=>n.startsWith('chiaki')),id);
  }
  const evidence=id=>reviewScore(normalized(media(id+'.json')));
  assert.equal(evidence('harbor-before').distinct_pitched_bars,7);
  assert.equal(evidence('harbor').distinct_pitched_bars,30);
});
