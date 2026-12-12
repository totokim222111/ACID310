import {vocalLanguage} from './diction.js';
// Compare the performed lyric, after the arrangement has repeated or clipped
// a pattern. Count written words once per syllable, not once per pitch.
const letters=text=>Array.from(text.normalize('NFC')).filter(c=>/[\p{L}\p{N}]/u.test(c));

// The Korean singer takes the first Hangul character of a legacy lyric.
// New lines require one pitch and duration per syllable or extension.
// All times come from the score. We never invent a melody or stretch a line.
export function sungLetters(note){
  const raw=(note.lyric??'아').normalize('NFC');
  return /^[가-힣]/u.test(raw)&&!note.phonemes?[raw[0]]:letters(raw);
}

// A short sung line is still explicit notation. "달69/3" means one
// syllable, MIDI 69, three sixteenth notes. No missing pitches are inferred.
function unpackLine(line,position){
  if(!Array.isArray(line)||line.length!==2||typeof line[1]!=='string')return line;
  const words=line[1].normalize('NFC').trim().split(/\s+/u);
  if(words.length>5000)throw new RangeError(position+'음표를 5000개 이하로 줄이세요.');
  const chars=[],pitches=[],durations=[],velocities=[];
  for(const [i,word] of words.entries()){
    const m=/^([가-힣+])(\d{1,3})\/(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/u.exec(word);
    const where=position+(i+1)+'번째 음 ';
    if(!m)throw new TypeError(where+'‘'+word.slice(0,24)+'’은 달69/3 또는 달69/3/0.84처럼 쓰세요. 한글 한 음절이나 + 뒤에 MIDI/길이를 붙이고 음 사이만 공백으로 구분하세요.');
    const pitch=Number(m[2]),len=Number(m[3]),vel=m[4]===undefined?.82:Number(m[4]);
    if(pitch>127||!Number.isFinite(len)||len<=0||vel<.01||vel>1)
      throw new RangeError(where+'MIDI 0~127, 길이 양수, 세기 0.01~1을 사용하세요.');
    chars.push(m[1]);pitches.push(pitch);durations.push(len);velocities.push(vel);
  }
  return [line[0],chars.join(''),pitches,durations,velocities];
}

export function expandVocalLines(lines,bars){
  if(!Array.isArray(lines)||!lines.length||lines.length>256)throw new Error('lines에는 가사 줄을 1~256개 적으세요.');
  const notes=[];
  let boundary=0;
  for(const [index,raw] of lines.entries()){
    const position='lines '+(index+1)+'행 ';
    const line=unpackLine(raw,position);
    if(!Array.isArray(line)||line.length<4||line.length>5||typeof line[1]!=='string')
      throw new TypeError(position+'[시작 step, 가사, 음 배열, 길이 배열, 세기 배열(선택)] 순서로 쓰세요.');
    const [start,text,pitches,durations,velocities]=line;
    if(Number.isFinite(start)&&start>=bars*16)throw new RangeError(position+'시작 step '+start+'은 '+bars+'마디 패턴의 0~'+(bars*16-1)+' 밖입니다. 다음 패턴에서 0부터 다시 쓰세요.');
    if(!Number.isFinite(start)||start<boundary-1e-7)
      throw new RangeError(position+'시작 step은 앞줄 끝 '+boundary+' 이상이어야 합니다.');
    const letters=Array.from(text.normalize('NFC').replace(/\s+/gu,''));
    if(!letters.length||!letters.every(c=>/^[가-힣+]$/u.test(c))||letters[0]==='+')
      throw new TypeError(position+'한글과 +만 사용하고 +는 앞 음절 뒤에 두세요.');
    if(!Array.isArray(pitches)||!Array.isArray(durations)||velocities!==undefined&&!Array.isArray(velocities))
      throw new TypeError(position+'음, 길이와 선택한 세기는 배열로 적으세요.');
    if(pitches.length!==letters.length||durations.length!==letters.length||velocities&&velocities.length!==letters.length)
      throw new Error(position+'가사 '+letters.length+'칸(+ 포함), 음 '+pitches.length+'개, 길이 '+durations.length+'개'+
        (velocities?', 세기 '+velocities.length+'개':'')+'. 개수를 일치시키세요.');
    let at=start;
    for(const [i,lyric] of letters.entries()){
      const len=durations[i];
      if(!Number.isFinite(len)||len<=0)throw new RangeError(position+(i+1)+'번째 음 길이는 양수여야 합니다.');
      notes.push({step:at,note:pitches[i],len,vel:velocities?.[i],lyric});
      at=Math.round((at+len)*1e9)/1e9;
      if(notes.length>5000)throw new RangeError('한 보컬 트랙의 음표를 5000개 이하로 줄이세요.');
    }
    if(at>bars*16+1e-7)throw new RangeError(position+'끝 step '+at+'이 패턴의 '+bars*16+'스텝을 넘습니다. 행의 음 길이 합을 '+(bars*16-start)+' 이하로 줄이세요.');
    boundary=at;
  }
  return notes;
}

export function lyricRequest(lyrics,bars,description) {
  const lines=lyrics.trim().split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const language=vocalLanguage(description,lyrics);
  if(language!=='ko')return [
    '곡 유형은 다음 지시를 우선해 줘.',
    (language==='ja'?'일본어':'영어')+' 보컬곡으로 아래 가사를 적힌 순서와 횟수 그대로 불러 줘.',
    ...lines,
    '가사 끝. 각 음절의 표기와 발음을 분리하고 원래 단어를 유지해. 각 줄 끝 0.3~0.5초는 호흡을 위해 비워 줘.',
  ].join('\n');
  const counts=lines.map(l=>letters(l).length);
  const total=counts.reduce((n,x)=>n+x,0);
  const bpm=Math.max(40,Math.min(220,Number(/(\d{2,3})\s*bpm/iu.exec(description)?.[1]??/bpm\s*(\d{2,3})/iu.exec(description)?.[1]??120)));
  const costs=counts.map(n=>Math.max(1,Math.ceil((n*.17+.34)*bpm/240)));
  const minBars=costs.reduce((n,x)=>n+x,0);
  const plan=[];
  if(bars&&lines.length<=64&&minBars<=bars){
    // A phrase budget, not generated notes. Leave musical decisions and
    // layout with the author. Avoid global step offsets in a local pattern.
    let room=bars-minBars;
    if(lines.length*2<=bars)for(let i=0;i<costs.length&&room;i++){
      if(costs[i]<2){costs[i]=2;room--;}
    }
    plan.push('가사 배치 예시입니다. 요청에 맞게 바꿔도 됩니다. 각 줄을 독립된 짧은 패턴으로 적으면 계산이 쉽습니다.',
      ...costs.map((n,i)=>'L'+(i+1)+'　'+counts[i]+'자 · '+n+'마디 · step 0부터, 끝음 step+len≤'+Math.floor(16*n-.32*bpm/15)),
      '각 패턴의 step은 0부터 다시 셉니다. 2마디는 0~31입니다. 다음 줄을 이전 패턴 뒤에 붙이면 안 됩니다. arrangement에서 각 L을 한 번씩 순서대로 연주합니다.'+
      (room?' 남는 '+room+'마디는 보컬 없는 반주로 배분하세요.':'')+' 마지막 가사 뒤의 반복을 금합니다.');
  }else if(bars&&minBars>bars)plan.push('가사가 촘촘합니다. 가사를 줄이지 말고 템포와 쉼을 확인하세요.');
  return [
    '곡 유형은 다음 지시를 우선해 줘.',
    '한국어 보컬곡으로 아래 가사를 순서대로 한 음절씩 넣어 줘. 모든 줄은 입력된 횟수만 불러.',
    ...lines,
    '가사 끝. 위 '+lines.length+'줄은 띄어쓰기와 문장부호를 제외하고 '+counts.join(' + ')+' = '+total+'자. "+"는 글자 수에서 빼.',
    ...plan,
    '줄 끝에는 0.3~0.5초의 숨을 남겨. 연주 순서대로 주선율의 lyric을 이어 원문과 대조해. 간주와 엔딩을 채우려고 가사가 든 패턴을 재사용하지 마. 필요하면 보컬을 뺀 별도 반주 패턴을 써.',
  ].join('\n');
}

export function compareLyrics(timeline,lyrics) {
  if(typeof lyrics!=='string'||!lyrics.trim())return;
  const expected=letters(lyrics);
  if(!expected.length)return;
  let best;
  for (const track of timeline.tracks) {
    if(track.engine!=='vocal')continue;
    const text=[],bar=[];
    for(const n of track.notes){
      if(n.lyric==='+')continue;
      for(const c of sungLetters(n)){
        text.push(c);
        bar.push(1+Math.floor(n.step/16));
      }
    }
    let first=0;
    while(first<Math.min(expected.length,text.length)&&text[first]===expected[first])first++;
    let suffix=0;
    while(suffix<Math.min(expected.length,text.length)-first&&expected.at(-1-suffix)===text.at(-1-suffix))suffix++;
    const score=first+suffix-Math.abs(expected.length-text.length)*.25;
    if(!best||score>best.score)best={text,first,bar,score,id:track.id};
    if(first===expected.length&&first===text.length)break;
  }
  const {text=[],first=0,bar=[],id=null}=best??{};
  const match=first===expected.length&&first===text.length;
  const result={match,track:id,expected:expected.length,actual:text.length};
  if(match){
    // A correct transcript can still push the next breath inside a word.
    // Locate the original line endings on the actual performance timeline.
    const lines=lyrics.split(/\r?\n/).map(letters).filter(a=>a.length);
    const lane=timeline.tracks.find(t=>t.id===id);
    const needsRoom=[];
    let at=0,line=0,end=lines[0].length;
    for(const [i,n] of lane.notes.entries()){
      if(n.lyric==='+')continue;
      if(at===end&&line+1<lines.length){
        const previous=lane.notes[i-1];
        const gap=Math.round((n.sec-previous.end.sec)*1000);
        if(gap<280&&n.inhale!=='none')needsRoom.push({line:line+1,bar:bar[at],before:text[at],rest_ms:gap});
        end+=lines[++line].length;
      }
      at+=sungLetters(n).length;
    }
    if(needsRoom.length){
      const b=needsRoom[0];
      result.short_rests=needsRoom;
      result.spacing=needsRoom.map(b=>b.line).join('·')+'행 뒤의 쉼이 짧습니다. '+b.bar+'마디 ‘'+b.before+'’ 앞은 '+b.rest_ms+' ms입니다. 이어 부르는 대목이 아니면 앞 음표를 줄여 0.3~0.5초를 비워 주세요.';
    }
  }else{
    const at=bar[first]??bar.at(-1);
    const want=expected.slice(first,first+10).join(''),got=text.slice(first,first+10).join('');
    result.mismatch={position:first+1,bar:at,expected:want,actual:got};
    const detail=!best?'가창 트랙이 없습니다.':!want?'끝난 가사 뒤에 ‘'+got+'’이 더 나옵니다.':
      !got?'‘'+want+'’부터 남은 가사가 빠졌습니다.':'‘'+want+'’ 대신 ‘'+got+'’으로 이어집니다.';
    result.message=(at?at+'마디 · ':'')+'입력한 가사 '+expected.length+'자, 악보의 주선율 '+text.length+'자. '+detail;
  }
  return result;
}
