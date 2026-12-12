import test from 'node:test';
import assert from 'node:assert/strict';
import {compileToTimeline} from '../src/v4/v4-compiler.js';
import {validateAndNormalizeV4Song as validate} from '../src/v4/v4-schema.js';
import {compareLyrics} from '../src/v4/lyrics.js';
import {performanceInput,takeKey} from '../src/v4/singing.js';
import {compactScore} from '../src/v4/score-edit.js';
import {guideScore} from '../src/v4/score-guide.js';
import {parsePhonemes} from '../src/v4/diction.js';
const part=(events,params={})=>validate({
  version:'acid310.v1',title:'음절',bpm:120,tracks:[{id:'v',engine:'vocal',params}],
  patterns:{a:{bars:4,tracks:{v:events}}},arrangement:[{pattern:'a',bars:4}]
});
const lyric='달을 따라\n강을 건너';
const separate=[[0,'달을 따라+',[62,64,65,67,69],[5,4,3,8,7],[.9,.68,.82,.74,.65]],[32,'강을 건너',[69,67,64,62],[6,5,5,10]]];
const words=[[0,'달62/5/0.9 을64/4/0.68 따65/3 라67/8/0.74 +69/7/0.65'],[32,'강69/6 을67/5 건64/5 너62/10']];
test('syllable notation and parallel arrays decode to identical editable singing',()=>{
  const {song,errors}=part({lines:words});
  assert.deepEqual(errors,[]);
  assert.deepEqual(part({lines:separate}).song,song);
  assert.deepEqual(validate(compactScore(song)).song,song);
  const events=song.patterns.a.tracks.v;
  assert.deepEqual(events.map(n=>n.step),[0,5,9,12,20,32,38,43,48]);
  assert.deepEqual(events.map(n=>n.lyric),Array.from('달을따라+강을건너'));
  const timeline=compileToTimeline(song);
  assert.deepEqual(compareLyrics(timeline,lyric),{match:true,track:'v',expected:8,actual:8});
  const guide=validate(guideScore('vocal-synth',true));
  assert.ok(guide.valid);
  assert.equal(guide.song.patterns.a.tracks.v.length,16);
});
test('a legacy multi-character note remains readable, but no longer passes as two performed syllables',()=>{
  const {song,warnings}=part([[0,64,4,.81,'숨어'],[4,62,4,.78,'라']]);
  assert.ok(warnings.some(w=>w.includes('첫 글자')));
  const report=compareLyrics(compileToTimeline(song),'숨어라');
  assert.equal(report.actual,2);
  assert.equal(report.match,false);
  assert.equal(report.mismatch.position,2);
});
test('invalid lyrics, shape, timing and pitches report their own line and keep the original intact',()=>{
  for (const [lines,message] of [
    [[[0,'달62/4 을63/4'],[8,'따69/3 라64']],/2행 2번째/],
    [[[0,'달61\/4 반짝69\/4']],/2번째/],[[[0,'+61/4']],/한글과/],
    [[[0,'달61/0']],/길이/],[[[0,'달161/4']],/MIDI/],[[[0,'달61/4/1.1']],/세기/],
    [[[0,'달을 따라',[60],[2,2]]],/가사 4칸.*음 1개/],
    [[[0,'달64/25'],[19,'달62/2']],/앞줄 끝 25/],
    [[[32,'달64/34']],/끝 step 66/],[[[64,'달64/3']],/밖/]
  ]){
    const before=JSON.stringify(lines);
    assert.match(part({lines}).errors[0],message);
    assert.equal(JSON.stringify(lines),before);
  }
  const example=guideScore('disco',false);
  example.patterns.a.tracks.g={lines:words};
  assert.match(validate(example).errors[0],/보컬/);
});
test('an explicit vowel and its spelling survive playback, revisions and performance hashes',async()=>{
  const events=[{step:0,note:60,len:3,lyric:'night',phonemes:'en:n ay t'},
    [3,62,2,.77,'+'],{step:8,note:64,len:3,lyric:'か',phonemes:'ja:k a'}];
  const {song,errors}=part(events,{formant:-.37,enunciation:.84});
  assert.deepEqual(errors,[]);
  assert.deepEqual(validate(compactScore(song)).song,song);
  const timeline=compileToTimeline(song);
  const performance=()=>performanceInput(song.tracks[0],timeline.tracks[0],timeline.durationSec);
  const input=performance();
  assert.deepEqual(input.diction,[[0,'en:n ay t'],[2,'ja:k a']]);
  assert.equal(input.formant,-.37);
  assert.equal(input.enunciation,.84);
  assert.equal(compareLyrics(timeline,'nightか').match,true);
  timeline.tracks[0].notes[0].phonemes='en:l ay t';
  assert.notEqual(await takeKey(input),await takeKey(performance()));
  assert.equal(parsePhonemes('ja:ky a').core,1);
  for(const spec of ['en:n ay t ay','ja:i a','en:h t','en:notaphone','ja:aa','ja:a/','cn:y a','__proto__:x']){
    assert.ok(!part([{...events[0],phonemes:spec}]).valid,spec);
  }
  assert.ok(!part([{...events[0],lyric:'+'}]).valid);
  assert.ok(!part(events,{formant:1.1}).valid);
  assert.ok(!part(events,{enunciation:.63}).valid);
});

import {extractJsonFromText as extract,suggestBracketRepair} from '../src/v4/v4-schema.js';
import {buildLlmPrompt} from '../src/v4/v4-prompt.js';
test('short section rows carry explicit parts and automation in order and never hide missing cells',()=>{
  const guide=extract(buildLlmPrompt({description:'한국어 보컬로이드',bars:32,compact:true}));
  assert.equal(guide.sections.length,1);
  assert.ok(!guide.patterns&&!guide.arrangement);
  const ramp=[{track:'v',param:'volume',from:-10,to:-6}];
  guide.sections.push(['다시',2,null,{v:{lines:[words[0]]}},ramp]);
  const {song,errors}=validate(guide);
  assert.deepEqual(errors,[]);
  assert.equal(song.arrangement.length,2);
  assert.deepEqual(song.arrangement.map(a=>a.pattern),['s1','s2']);
  assert.deepEqual(song.arrangement[1].automation,ramp);
  assert.equal(song.patterns.s2.tracks.v.length,5);
  assert.deepEqual(validate(compactScore(song)).song,song);
  assert.ok(!validate({...guide,patterns:{}}).valid);
  for(const row of [['제목',4,null],['x',0,null,{}],['x',4,{},{}],['x',4,null,[]],['x',4,null,{},[{}]]])
    assert.ok(!validate({...guide,sections:[row]}).valid);
  const fence=text=>'\x60\x60\x60json\n'+text+'\n\x60\x60\x60';
  assert.deepEqual(extract(fence('{}')+'\n'+fence(JSON.stringify(guide))),guide);
});
test('an optional syntax repair removes only surplus closers and must pass strict score validation',()=>{
  const score=guideScore('disco',false);
  score.title='달 🌕 } , "arrangement": [';
  score.patterns.b=score.patterns.a;
  score.arrangement.push({name:'되돌기',bars:4,pattern:'b'});
  const raw=JSON.stringify(score);
  const bad=raw.replace(',"b":{"bars"', '},"b":{"bars"').replace(',"arrangement":[','},"arrangement":[');
  for(const [wrap,tail] of [['',''],['원문\n\x60\x60\x60json\r\n','\r\n\x60\x60\x60\n후기']]){
    const text=wrap+bad+tail;
    assert.throws(()=>extract(text),/JSON/);
    const repair=suggestBracketRepair(text);
    assert.equal(repair.text,wrap+raw+tail);
    assert.deepEqual(repair.fixes.map(f=>f.before),['b','arrangement']);
    assert.ok(repair.fixes.every(f=>text[f.index]==='}'));
    assert.deepEqual(extract(repair.text),score);
  }
  assert.equal(suggestBracketRepair(raw),undefined);
  assert.equal(suggestBracketRepair(bad.replace('"bpm":119','"bpm":0')),undefined);
  assert.equal(suggestBracketRepair(bad+' {}'),undefined);
  assert.equal(suggestBracketRepair(bad.replace(',"arrangement"',',"xx"')),undefined);
});

test('English and Japanese briefs carry phoneme examples without changing Korean song requests',()=>{
  for(const [language,description,lyrics] of [['en','디스코 영어 보컬','Turn the light'],['ja','일본어 노래','そらにひかるほし']]){
    for(const compact of [true,false]){
      const prompt=buildLlmPrompt({description,lyrics,compact});
      assert.ok(!prompt.includes('한국어 보컬곡으로'));
      const score=validate(extract(prompt));
      assert.deepEqual(score.errors,[]);
      const events=score.song.patterns.a.tracks.v;
      assert.ok(events.length>5);
      assert.ok(events.every(n=>n.phonemes.startsWith(language+':')));
      assert.ok(!prompt.includes('보컬은 예제의 lines'));
    }
  }
  const prompt=buildLlmPrompt({description:'영어 노래를 모티브로 한 한국어 보컬곡',compact:true});
  assert.ok(prompt.includes('보컬은 예제의 lines'));
});
