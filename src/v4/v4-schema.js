import { articulated, articulations } from './ensemble.js';
import { expandVocalLines } from './lyrics.js';
import { parsePhonemes } from './diction.js';
import { breathMarks } from './breath.js';
import { genreFor } from './genres.js';
import { STUDIO_INSTRUMENTS } from './studio-instruments.js';
import { mixProfile } from './calibration.js';
import {
  AUTOMATION_PARAMS, DELAY_PARAMS, DRUMS, MASTER_PARAMS, OPENDAW_INSTRUMENTS,
  HUMANIZE_PARAMS, VOICE_PARAMS, PITCH_CLASSES, REVERB_PARAMS, SCALES, SF2_PRESETS, TRACK_PARAMS, isDrumTrack,
} from './v4-catalog.js';

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const numberIn = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const integerIn = (value, min, max) => Number.isInteger(value) && numberIn(value, min, max);
const pitchClass = (name) => (PITCH_CLASSES[name[0]] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0) + 12) % 12;
const notePattern = /^([A-G][#b]?)(-?[0-9])$/;
const chordIntervals = {
  '': [0, 4, 7], m: [0, 3, 7], '5': [0, 7], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
  '9': [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], sus2: [0, 2, 7],
  sus4: [0, 5, 7], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], add9: [0, 4, 7, 14],
};

function literalPitch(value) {
  if (integerIn(value, 0, 127)) return value;
  const match = typeof value === 'string' && value.match(notePattern);
  if (match) {
    const [, root, octave] = match;
    const natural = PITCH_CLASSES[root[0]];
    const midi = 12 * (Number(octave) + 1) + natural + (root[1] === '#' ? 1 : root[1] === 'b' ? -1 : 0);
    if (integerIn(midi, 0, 127)) return midi;
  }
  throw new RangeError(`음이름 또는 MIDI 번호가 올바르지 않습니다 (${String(value)}).`);
}

function tokenPitches(token) {
  if (token.startsWith('[') && token.endsWith(']')) return token.slice(1, -1).split(',').map(literalPitch);
  // Bare Eb5 is the brief's power chord. Explicit pitches such as [Eb5] always mean a single note.
  if (token !== 'Eb5' && notePattern.test(token)) return [literalPitch(token)];
  const match = token.match(/^([A-G][b#]?)(:?)([a-zA-Z0-9]*)$/);
  if (!match || !Object.hasOwn(chordIntervals, match[3])) throw new SyntaxError(`코드 기호가 올바르지 않습니다 (${token}).`);
  const root = 48 + pitchClass(match[1]);
  return chordIntervals[match[3]].map((interval) => root + interval);
}

function removeTrailingCommas(text) {
  let quoted = false;
  let escaped = false;
  let previous = '';
  return text.replace(/./gs, (char, index) => {
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') {
        quoted = false;
        previous = char;
      }
    } else {
      if (char === '"') quoted = true;
      else if (char === ',' && previous && !'[{,'.includes(previous)) {
        let next = index + 1;
        while (next < text.length && /\s/.test(text[next])) next++;
        if (text[next] === ']' || text[next] === '}') return ' ';
      }
      if (!/\s/.test(char)) previous = char;
    }
    return char;
  });
}

function balancedSpan(text, start) {
  const stack = [];
  let quoted = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === '{' || char === '[') stack.push(char);
    else if (char === '}' || char === ']') {
      if (stack.pop() !== (char === '}' ? '{' : '[')) return -1;
      if (!stack.length) return i + 1;
    }
  }
  return -1;
}

// Proposals never change normal parsing. Only repair a pattern delimiter
// or the final closing bracket of sections. Never supply musical values.
export function suggestBracketRepair(text) {
  if(typeof text!=='string'||text.length>2*1024*1024)return;
  const blocks=[...text.matchAll(/^`{3}(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*`{3}[ \t]*\r?$/gim)];
  if(blocks.length>1)return;
  const raw=blocks[0]?.[1]??text;
  const start=blocks[0]?blocks[0].index+blocks[0][0].indexOf(raw):0;
  if(!/^\s*\{/.test(raw))return;
  try{JSON.parse(raw);return;}catch{}
  // A common long reply ends after closing its last row, leaving sections
  // open. Offer a single explicit insertion only for a complete valid song.
  if(raw.includes('"sections"') && /\]\s*\}\s*$/.test(raw)){
    const i=raw.lastIndexOf('}');
    try{
      const data=JSON.parse(raw.slice(0,i)+']'+raw.slice(i));
      if(Array.isArray(data.sections) && Object.keys(data).at(-1)==='sections' &&
          validateAndNormalizeV4Song(data).valid){
        const index=start+i;
        return {text:text.slice(0,index)+']'+text.slice(index),fixes:[{index,before:'}',insert:']'}]};
      }
    }catch{/* Not the missing final bracket. */}
  }
  if(!raw.includes('"patterns"'))return;
  const tokens=/"(?:[^"\\]|\\.)*"|[{}\[\],]/y;
  const keys=new Set();
  const stack=[],fixes=[];
  let patterns=false,previous=-1;
  for(let i=0;i<raw.length;){
    const ch=raw[i];
    if(!'"{}[],'.includes(ch)){i++;continue;}
    tokens.lastIndex=i;
    const token=tokens.exec(raw)?.[0];
    if(!token)return;
    if(ch==='"'){
      if(stack.length===1&&/^\s*:/.test(raw.slice(i+token.length,i+token.length+128))){
        if(keys.has(token))return;
        keys.add(token);
        if(token==='"patterns"')patterns=true;
      }
    }else if(ch==='{'||ch==='[')stack.push(ch);
    else if(ch==='}'||ch===']'){
      if(stack.pop()!==(ch==='}'?'{':'['))return;
    }else if(ch===','&&patterns&&previous>=0&&raw[previous]==='}'&&stack.length<2){
      const field=/^,\s*"([\w-]+)"\s*:\s*(\[|\{\s*"bars"\s*:)/.exec(raw.slice(i,i+256));
      if(field){
        const name=field[1];
        const need=name==='arrangement'&&field[2]==='['?1:field[2][0]==='{'?2:0;
        if(stack.length===need-1&&stack.every(x=>x==='{')){
          fixes.push({before:name,index:start+previous});
          if(fixes.length>16)return;
          stack.push('{');
        }
      }
    }
    previous=i;
    i+=token.length;
  }
  if(!fixes.length||stack.length)return;
  let fixed=text;
  for(const {index} of fixes.slice().reverse())fixed=fixed.slice(0,index)+fixed.slice(index+1);
  try{
    const data=JSON.parse(fixed.slice(start,start+raw.length-fixes.length));
    if(!data.patterns||!data.arrangement||!validateAndNormalizeV4Song(data).valid)return;
    return {text:fixed,fixes};
  }catch{return;}
}

export function syntaxRepairHint(text) {
  const repair=suggestBracketRepair(text);
  if(repair)return {action:repair.fixes[0]?.insert?
    'Insert ] at the indicated zero-based UTF-16 offset to close sections.':
    'Remove one extra } before each listed field, right to left. UTF-16 offsets, zero-based.',fields:repair.fixes};
}

export function extractJsonFromText(rawText) {
  if (typeof rawText !== 'string') throw new TypeError('JSON 텍스트를 입력하세요.');
  const raw = rawText.trim();
  try { return JSON.parse(raw); } catch {}
  // Some assistants include an explanatory JSON example before the answer.
  // Prefer the last self-contained project/edit block, never execute markdown.
  const blocks = [...rawText.matchAll(/^`{3}(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*`{3}[ \t]*\r?$/gim)];
  if (blocks.length > 1) for (const block of blocks.reverse()) {
    try {
      const v = JSON.parse(removeTrailingCommas(block[1]));
      if (['acid310.edit','acid310.mix','acid310.repair'].includes(v?.version) || (v?.tracks && (v?.sections || v?.patterns && v?.arrangement))) return v;
    } catch { /* Fall through to line-aware diagnostics. */ }
  }
  const fence = /(?:^|\n)[ \t]*```(?:json)?[ \t]*\r?\n/i.exec(rawText);
  const fencedStart = fence ? fence.index + fence[0].length : 0;
  const closingFence = fence && /\r?\n[ \t]*```/.exec(rawText.slice(fencedStart));
  const source = closingFence ? rawText.slice(fencedStart, fencedStart + closingFence.index) : rawText.slice(fencedStart);
  let start = source.search(/\S/);
  let end = source.length;
  if (!fence && !/^[\s\uFEFF]*[\[{]/.test(source)) {
    const objectStart = source.search(/\{\s*(?:"|\}|$)|\[\s*(?:["{\[\]\d-]|true\b|false\b|null\b)/);
    start = objectStart === -1 ? Math.max(0, start) : objectStart;
    if (objectStart !== -1) {
      const span = balancedSpan(source, start);
      if (span !== -1) end = span;
    }
  } else if (!fence && start !== -1) {
    const span = balancedSpan(source, start);
    if (span !== -1 && /^\s*[^\s"'\[\]{},:0-9+.-]/.test(source.slice(span))) end = span;
  }
  start = Math.max(0, start);
  const candidate = removeTrailingCommas(source.slice(start, end));
  try { return JSON.parse(candidate); }
  catch (error) {
    const offset = /\bposition (\d+)/i.exec(error.message)?.[1];
    const location = /\bline (\d+) column (\d+)/i.exec(error.message);
    const localIndex = offset !== undefined ? Number(offset) : location
      ? candidate.split('\n').slice(0, Number(location[1]) - 1).reduce((sum, line) => sum + line.length + 1, 0) + Number(location[2]) - 1
      : /end|unterminated/i.test(error.message) ? candidate.length : 0;
    const lines = rawText.slice(0, fencedStart + start + localIndex).split('\n');
    const excerpt = candidate.slice(Math.max(0,localIndex-36),localIndex) + '▸' + candidate.slice(localIndex,localIndex+36);
    // The top-level object was closed before its arrangement. Report a
    // second, independent score error in the same repair round if possible.
    let extra='';
    const boundary=/}\s*$/.exec(candidate.slice(0,localIndex));
    if(boundary&&/^,\s*"arrangement"\s*:/.test(candidate.slice(localIndex))){
      try {
        const test=JSON.parse(candidate.slice(0,boundary.index)+candidate.slice(boundary.index+1));
        extra=' arrangement 앞에 닫는 중괄호가 하나 더 있습니다.';
        const checked=validateAndNormalizeV4Song(test);
        if(checked.errors.length)extra+=' 괄호를 뺀 뒤에도 확인하세요. '+checked.errors.slice(0,3).join(' ');
      } catch { /* Preserve the original syntax error. */ }
    }
    throw new SyntaxError(`JSON 문법 오류 (${lines.length}행, ${lines.at(-1).length + 1}열). 따옴표, 쉼표, 괄호를 확인하세요. 오류 부근 «${excerpt}»${extra}`);
  }
}

// A row stores the exact pitches chosen by the composer: the bass note
// followed by a right-hand voicing. No inferred chords or generated notes
// survive import. All downstream editors see the same explicit MIDI events.
function harmonyRows(rows,bars) {
  if (rows === undefined) return;
  if (!Array.isArray(rows) || !rows.length || bars%rows.length!==0) {
    throw new RangeError('harmony는 패턴 길이를 나누어 떨어뜨리는 마디별 화음 배열입니다.');
  }
  return rows.map((row,i)=>{
    if (!Array.isArray(row) || !integerIn(row.length,3,17)) {
      throw new TypeError('harmony[' + i + ']에 [베이스, 화음 첫 음, 둘째 음, …]을 적어 주세요.');
    }
    const notes=row.map(literalPitch);
    if (new Set(notes.slice(1)).size!==notes.length-1) throw new TypeError('harmony['+i+']에 중복 화음이 있습니다.');
    return notes;
  });
}

function resolvePitch(value,plan,bar) {
  if (typeof value!=='string'||!value.startsWith('@')) return [literalPitch(value)];
  if (!plan) throw new TypeError(value+'을 쓰려면 패턴의 tracks와 나란히 harmony를 적으세요.');
  const match=/^@(chord|bass|next|top|[1-9]|1[0-6])([+-][0-9]{1,3})?$/.exec(value);
  if (!match) throw new TypeError('화음 참조가 올바르지 않습니다 ('+value+'). @bass, @chord, @1, @next-1 등을 쓰세요.');
  const part=match[1], offset=Number(match[2]??0);
  const row=plan[bar%plan.length];
  const notes=part==='chord'?row.slice(1):part==='bass'?[row[0]]:
    part==='next'?[plan[(bar+1)%plan.length][0]]:part==='top'?[row.at(-1)]:[row[Number(part)]];
  if (!notes.every(n=>integerIn(n+offset,0,127))) {
    throw new RangeError((bar+1)+'마디에서 '+value+' 음이 없거나 MIDI 범위(0~127)를 벗어납니다.');
  }
  return notes.map(n=>n+offset);
}

function explicitEvents(input, limit, defaultPitch, plan, startBar=0) {
  return input.map((event, index) => {
    // A compact interchange form. Saved projects always use explicit objects.
    if (Array.isArray(event)) {
      if (event.length < 3 || event.length > 6 || defaultPitch !== undefined)
        throw new TypeError(`이벤트 ${index + 1}은 [step, 음, len, vel?, 가사?, 들숨?] 순서로 쓰세요.`);
      const [step, pitch, len, vel, lyric, inhale] = event;
      event = { step, ...(Array.isArray(pitch) ? { notes: pitch } : { note: pitch }), len, vel, lyric, inhale };
    }
    if (!object(event) || !numberIn(event.step, 0, limit - .000001)) throw new RangeError(`이벤트 ${index + 1}의 step 범위가 올바르지 않습니다. 이 패턴에서는 0 이상 ${limit} 미만입니다. 다음 패턴은 step 0부터 다시 세세요.`);
    // Object and tuple forms accept the same chord in the pitch position.
    const values = event.notes ?? (Array.isArray(event.note) ? event.note : [event.note === undefined ? defaultPitch : event.note]);
    if (event.notes !== undefined && event.note !== undefined) throw new TypeError('이벤트에 note 또는 notes 하나만 쓰세요.');
    if (!Array.isArray(values) || !integerIn(values.length, 1, 16)) throw new TypeError('notes에는 1–16개의 음을 입력하세요.');
    const bar=startBar+Math.floor(event.step/16);
    const notes=[...new Set(values.flatMap(v=>resolvePitch(v,plan,bar)))];
    if (notes.length>16) throw new RangeError('펼친 화음은 최대 16음입니다.');
    const len = event.len ?? Math.min(defaultPitch === undefined ? 1 : .8, limit - event.step);
    const vel = event.vel ?? .82;
    if (!Number.isFinite(len) || len < .000001) throw new RangeError('이벤트 '+(index+1)+'의 len은 양수여야 합니다.');
    if (event.step+len>limit+1e-7) throw new RangeError('이벤트 '+(index+1)+'의 step '+event.step+' + len '+len+' = '+Number((event.step+len).toFixed(6))+'입니다. 이 구간의 끝은 '+limit+'입니다. 현재 위치에서 len은 최대 '+Number((limit-event.step).toFixed(6))+'입니다.');
    if (!numberIn(vel,.01,1)) throw new RangeError('이벤트 '+(index+1)+'의 vel은 0.01~1 사이여야 합니다.');
    if (event.slide !== undefined && typeof event.slide !== 'boolean') throw new TypeError('slide는 true 또는 false입니다.');
    const strum = event.strum;
    if (strum !== undefined && !numberIn(strum, 0, 4)
      && !(object(strum) && ((numberIn(strum.beats, 0, 4) && strum.seconds === undefined)
      || (numberIn(strum.seconds, 0, 2) && strum.beats === undefined)))) throw new RangeError('strum은 박 단위 숫자, {beats} 또는 {seconds}입니다.');
    if (event.lyric !== undefined && (typeof event.lyric !== 'string' || !event.lyric.trim()
      || event.lyric.length > 64 || /[\u0000-\u001f]/.test(event.lyric))) throw new TypeError('lyric에는 1–64자의 한 음절 또는 발음을 입력하세요.');
    const hint=event.phonemes!==undefined?parsePhonemes(event.phonemes):null;
    if (event.phonemes!==undefined&&(!hint||!event.lyric||event.lyric.trim()==='+'))
      throw new TypeError('한 음절에 한 모음만 적으세요. 예를 들면 lyric "night", phonemes "en:n ay t" 또는 lyric "か", phonemes "ja:k a". + 음표에는 지정할 수 없습니다.');
    if (event.articulation !== undefined && !articulations.includes(event.articulation)) throw new TypeError('articulation은 '+articulations.join(', ')+' 중 하나입니다.');
    if (event.inhale !== undefined && !breathMarks.includes(event.inhale)) throw new TypeError('inhale은 quick, normal, deep, none 중 하나입니다.');
    if (event.lyric?.trim()==='+' && event.inhale && event.inhale!=='none') throw new TypeError('이어 부르는 + 앞에는 들숨을 넣을 수 없습니다.');
    return { step: event.step, notes, len, vel, ...(hint && {phonemes:hint.code}), ...(event.articulation && {articulation:event.articulation}), ...(event.inhale && {inhale:event.inhale}), ...(event.lyric && { lyric: event.lyric.trim() }), ...(event.slide && { slide: true }), ...(strum !== undefined && { strum:object(strum)?{...strum}:strum }) };
  });
}

export function parseStepPattern(input, { bars, drum = false, harmony } = {}) {
  const plan=drum?undefined:harmony;
  // LLMs sometimes wrap a linear lane to match its looping neighbours.
  // Only unwrap an unambiguous, complete lane, never silently drop fields.
  if (object(input) && Object.keys(input).length===1 && Array.isArray(input.events)) input=input.events;
  const ASCII_LENGTHS = [16, 32];
  // A loop is an interchange shortcut, never hidden state in the sequencer.
  // The last repetition may be a fill, a turnaround or explicit silence.
  if (object(input) && Object.hasOwn(input,'loop')) {
    const {loop,events,last} = input;
    if (!integerIn(loop,1,128) || !bars || bars % loop ||
        !Array.isArray(events) || last !== undefined && !Array.isArray(last) ||
        Object.keys(input).some(k=>!['loop','events','last'].includes(k)))
      throw new TypeError('loop는 패턴 마디 수의 약수, events와 선택 항목 last는 음표 배열이어야 합니다.');
    const repetitions = bars / loop;
    if (events.length*(repetitions-1)+(last??events).length>150000)
      throw new RangeError('반복을 포함한 음표는 150,000개 이하여야 합니다.');
    const result=[];
    // Check the body even when a single iteration is replaced by a fill.
    const body=explicitEvents(events,loop*16,undefined,plan);
    let count=0;
    for (let r=0;r<repetitions;r++) {
      const source=r===repetitions-1 && last!==undefined?last:events;
      const part=source===events && (!r || !plan || (r*loop)%plan.length===0) ? body :
        explicitEvents(source,loop*16,undefined,plan,r*loop);
      for (const e of part) {
        if ((count+=e.notes.length)>150000)
          throw new RangeError('반복을 포함한 음표는 150,000개 이하여야 합니다.');
        result.push({...e,step:e.step+r*16*loop,notes:[...e.notes],...(object(e.strum) && {strum:{...e.strum}})});
      }
    }
    return result;
  }
  if (Array.isArray(input)) return explicitEvents(input, (bars ?? 2) * 16, undefined, plan);
  if (typeof input === 'string') {
    const tokens = input.trim().split(/\s+/);
    if (!ASCII_LENGTHS.includes(tokens.length) || (bars && tokens.length > bars * 16)) throw new RangeError('멜로디 패턴은 16 또는 32개의 토큰이어야 합니다.');
    const events = [];
    let previous = null;
    for (const [step, token] of tokens.entries()) {
      if (token === '-') {
        if (!previous) throw new SyntaxError(`${step + 1}번째 스텝에서 이을 음표가 없습니다.`);
        previous.len++;
      } else if (token === '.') previous = null;
      else {
        const modifier = token.at(-1);
        const marked = Object.hasOwn({ '!': 1, '~': 1, '?': 1 }, modifier);
        const slide = modifier === '~';
        previous = { step, notes: tokenPitches(marked ? token.slice(0, -1) : token), len: 1,
          vel: modifier === '!' ? .98 : modifier === '?' ? .45 : .82, ...(slide && { slide: true }) };
        events.push(previous);
      }
    }
    return events;
  }
  if (!object(input)) throw new TypeError('패턴은 문자열, 이벤트 배열 또는 드럼 레인 객체여야 합니다.');
  const events = [];
  for (const [lane, hits] of Object.entries(input)) {
    if (!Object.hasOwn(DRUMS, lane)) throw new RangeError(`알 수 없는 드럼 레인 (${lane}).`);
    const { note } = DRUMS[lane];
    if (Array.isArray(hits)) events.push(...explicitEvents(hits, (bars ?? 2) * 16, note));
    else {
      if (typeof hits !== 'string' || !ASCII_LENGTHS.includes(hits.length) || /[^.gxXr]/.test(hits)
        || (bars && hits.length > bars * 16)) throw new SyntaxError(`${lane} 레인은 .gxXr 문자 ${bars===1?'16개':'16개 또는 32개'}로 입력하세요. 현재 ${typeof hits==='string'?hits.length+'자':'형식 오류'}.`);
      for (let step = 0; step < hits.length; step++) {
        if (hits[step] === '.') continue;
        if (hits[step] === 'r') events.push({ step, notes: [note], len: .22, vel: .38 });
        events.push({ step: step + (hits[step] === 'r' ? .25 : 0), notes: [note], len: .7,
          vel: ({ g: .38, x: .82, X: 1, r: .91 })[hits[step]] });
      }
    }
  }
  if (!Object.keys(input).length && !drum) throw new TypeError('빈 패턴입니다.');
  return events.sort((a, b) => a.step - b.step);
}

function inferredBars(lane) {
  if (typeof lane === 'string') return lane.trim().split(/\s+/).length > 16 ? 2 : 1;
  if (Array.isArray(lane)) return lane.reduce((bars, event) => {
    const end = Array.isArray(event) ? Number(event[0]) + Number(event[2]) : Number(event?.step) + Number(event?.len ?? 1);
    return Number.isFinite(end) ? Math.max(bars, Math.ceil(end / 16)) : bars;
  }, 1);
  if (object(lane)) return Math.max(1, ...Object.values(lane).map((hits) => typeof hits === 'string'
    ? (hits.length > 16 ? 2 : 1) : Array.isArray(hits) ? inferredBars(hits) : 1));
  return 1;
}

function expandSectionRows(input){
  if(Object.hasOwn(input,'patterns')||Object.hasOwn(input,'arrangement'))
    throw Error('sections와 patterns·arrangement를 함께 쓸 수 없습니다. 순서대로 적은 sections만 남기거나 기존 두 필드를 쓰세요.');
  const {sections,...rest}=input;
  if(!Array.isArray(sections)||!integerIn(sections.length,1,128))
    throw Error('sections에는 연주할 구간을 1~128개 순서대로 적으세요.');
  const patterns={},arrangement=[];
  for(const [index,row] of sections.entries()){
    const at='sections '+(index+1)+'행 ';
    if(!Array.isArray(row)||row.length<4||row.length>5)
      throw Error(at+'[구간명, 마디 수, 화음 배열 또는 null, 트랙별 음표 객체, 자동화 배열(선택)] 순서로 적으세요.');
    const [name,bars,harmony,tracks,automation]=row;
    if(typeof name!=='string'||!name.trim())throw Error(at+'구간 이름을 입력하세요.');
    if(!integerIn(bars,1,128))throw Error(at+'마디 수는 1~128 정수입니다.');
    if(harmony!==null&&!Array.isArray(harmony))throw Error(at+'세 번째 칸에 마디별 화음이나 null을 쓰세요.');
    if(!object(tracks))throw Error(at+'네 번째 칸에 트랙별 음표 객체를 쓰세요.');
    const pattern='s'+(index+1);
    patterns[pattern]={bars,...(harmony!==null&&{harmony}),tracks};
    arrangement.push({name,bars,pattern,...(automation!==undefined&&{automation})});
  }
  return {...rest,patterns,arrangement};
}

export function validateAndNormalizeV4Song(input) {
  const errors = [];
  const warnings = [];
  const stats = {
    totalBars: 0, durationSec: 0, trackCount: 0, opendawTrackCount: 0, sf2TrackCount: 0,
    totalNotes: 0, sectionCount: 0, outOfScaleRatio: 0, dynamicVariety: 0,
  };
  if (!object(input)) return { valid: false, song: null, errors: ['곡은 JSON 객체여야 합니다.'], warnings, stats };
  // Ordered rows eliminate a second list of pattern IDs from short replies.
  // Expand structure only. Notes and timings still pass every normal check.
  if(Object.hasOwn(input,'sections')){
    try{ input=expandSectionRows(input); }
    catch(error){return {valid:false,song:null,errors:[error.message],warnings,stats};}
  }
  function parameters(source, rules, path, ignoreUnknown = false) {
    if (source !== undefined && !object(source)) errors.push(`${path} 객체가 필요합니다.`);
    if (object(source) && !ignoreUnknown) {
      for (const key of Object.keys(source)) if (!Object.hasOwn(rules, key)) errors.push(`${path}.${key} 항목을 사용할 수 없습니다.`);
    }
    return Object.fromEntries(Object.entries(rules)
      .filter(([key,rule])=>!rule.optional||(object(source)&&Object.hasOwn(source,key)))
      .map(([key, rule]) => {
      const value = object(source) && Object.hasOwn(source, key) ? source[key] : rule.default;
      if (rule.values ? !rule.values.includes(value) : !numberIn(value, rule.min, rule.max)) {
        errors.push(`${path}.${key} 범위는 ${rule.values?.join(', ') ?? `${rule.min}–${rule.max}`}입니다.`);
        return [key, rule.default];
      }
      return [key, value];
    }));
  }
  const version = input.version === undefined ? 'acid310.v1' : input.version;
  if (!['acid309.v4', 'acid310.v1'].includes(version)) errors.push('version은 acid310.v1 또는 acid309.v4입니다.');
  const metadata = {};
  if (input.genre !== undefined) {
    if (typeof input.genre !== 'string' || !input.genre.trim() || input.genre.length > 64) errors.push('genre는 장르 이름 1~64자입니다.');
    else metadata.genre = input.genre.trim();
  }
  if (input.cover !== undefined) {
    if (!genreFor(input.cover)) errors.push('등록된 장르 표지 ID를 쓰거나 cover를 생략하세요.');
    else metadata.cover = input.cover;
  }
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > 160) errors.push('title은 1–160자입니다.');
  const bpm = input.bpm;
  if (!numberIn(bpm, 40, 220)) errors.push('bpm은 40–220입니다.');
  const { key = 'C', scale = 'minor', swing = .5 } = input;
  if (typeof key !== 'string' || !/^[A-G][b#]?$/.test(key)) errors.push('key는 C, F#, Eb 같은 음이름입니다.');
  if (typeof scale !== 'string' || !Object.hasOwn(SCALES, scale)) errors.push(`scale은 ${Object.keys(SCALES).join(', ')} 중 하나입니다.`);
  if (!numberIn(swing, .5, .72)) errors.push('swing은 0.50–0.72입니다.');
  const reverb = parameters(input.reverb, REVERB_PARAMS, 'reverb');
  const delay = parameters(input.delay, DELAY_PARAMS, 'delay');
  const master = parameters(input.master, input.master?.targetLufs === undefined ? MASTER_PARAMS
    : { ...MASTER_PARAMS, targetLufs: { min: -24, max: -10 } }, 'master');
  if (version === 'acid309.v4') {
    // Preserve the uncalibrated mixer and instrument voicings of imported
    // 309 masters across edits, including the first save as acid310.v1.
    if (input.master?.recordings === undefined) master.recordings = false;
    if (input.master?.balance === undefined) master.balance = false;
    if (input.master?.legacyTone === undefined) master.legacyTone = true;
    if (input.master?.ceilingDb === undefined) master.ceilingDb = -.8;
  }
  // No loudness target means preserve manual gain. Balancing alone does not override the master fader.
  const trackById = new Map();
  const tracks = [];
  if (!Array.isArray(input.tracks) || !integerIn(input.tracks.length, 1, 32)) errors.push('tracks는 1–32개입니다.');
  else for (const entry of input.tracks) {
    if (!object(entry) || typeof entry.id !== 'string' || !idPattern.test(entry.id) || trackById.has(entry.id)) {
      errors.push('tracks의 id는 영문자/숫자로 시작하는 고유한 영문자, 숫자, -, _ 이름이어야 합니다.');
      continue;
    }
    const { id, engine, instrument, preset } = entry;
    const path = `tracks.${id}`;
    const track = { id, label: entry.label ?? id, engine, ...parameters(entry, TRACK_PARAMS, path, true) };
    if (typeof track.label !== 'string' || !track.label.trim() || track.label.length > 160) errors.push(`${path}.label은 1–160자입니다.`);
    if (entry.humanize !== undefined) {
      track.humanize = parameters(entry.humanize, HUMANIZE_PARAMS, path + '.humanize');
      if (!Number.isInteger(track.humanize.seed)) errors.push(path + '.humanize.seed는 정수입니다.');
      if (engine === 'audio') errors.push(path + ' 오디오 클립에는 humanize를 지정할 수 없습니다.');
    }
    if (engine === 'vocal' && (instrument === undefined || instrument === 'voice')) {
      track.instrument = 'voice';
      track.params = parameters(entry.params, VOICE_PARAMS, path + '.params');
    } else if (engine === 'studio' && Object.hasOwn(STUDIO_INSTRUMENTS, preset)) {
      track.preset = preset;
    } else if (engine === 'audio') {
      if (typeof entry.clipId !== 'string' || !idPattern.test(entry.clipId)) errors.push(path + '.clipId에 파일 경로 대신 클립 ID를 입력하세요.');
      const clip = { startBeat: { min: 0, max: 1024, default: 0 }, offsetSec: { min: 0, max: 3600, default: 0 },
        fadeInSec: { min: 0, max: 60, default: .005 }, fadeOutSec: { min: 0, max: 60, default: .02 } };
      if (entry.lengthSec !== undefined) clip.lengthSec = { min: .001, max: 720 };
      Object.assign(track, { clipId: entry.clipId }, parameters(entry, clip, path, true));
    } else if (engine === 'opendaw' && Object.hasOwn(OPENDAW_INSTRUMENTS, instrument)) {
      track.instrument = instrument;
      track.params = parameters(entry.params, OPENDAW_INSTRUMENTS[instrument].params, `${path}.params`);
    } else if (engine === 'sf2' && (preset === 'custom' || Object.hasOwn(SF2_PRESETS, preset))) {
      track.preset = preset;
      if (preset === 'custom') {
        const { bank, program, isDrum } = entry.patch ?? entry;
        if (!integerIn(bank, 0, 128) || !integerIn(program, 0, 127) || typeof isDrum !== 'boolean'
          || (bank === 128 && !isDrum)) errors.push(`${path}의 custom 프리셋에는 bank 0–127 (드럼은 128도 허용), program 0–127, isDrum이 필요합니다.`);
        Object.assign(track, { bank, program, isDrum });
      }
    } else errors.push(`${path}의 engine과 instrument/preset 조합이 올바르지 않습니다.`);
    if (entry.pan === undefined && master.balance) track.pan = mixProfile(track).pan;
    tracks.push(track);
    trackById.set(id, track);
  }
  // Named phrases are shorthand in the incoming score, never linked clips.
  // Resolve each use in the receiving track, meter and harmony. A reference
  // cannot itself reference another phrase, and no global library is assumed.
  const phrases = new Map();
  const unusedPhrases = new Set();
  if (Object.hasOwn(input,'phrases')) {
    if (!object(input.phrases) || Object.keys(input.phrases).length>256)
      errors.push('phrases는 이름을 키로 하는 객체입니다. 최대 256개까지 쓸 수 있습니다.');
    else for (const [name,entry] of Object.entries(input.phrases)) {
      if (!idPattern.test(name) || (!Array.isArray(entry) &&
          !(object(entry) && ['loop','lines'].some(key=>Object.hasOwn(entry,key))))) {
        errors.push('phrases.'+name+'에 음표 배열이나 loop 또는 lines를 직접 쓰세요. 다른 이름을 참조할 수 없습니다.');
        continue;
      }
      phrases.set(name,entry);
      unusedPhrases.add(name);
    }
  }
  const patterns = Object.create(null);
  let expanded = 0;
  if (!object(input.patterns) || !Object.keys(input.patterns).length) errors.push('patterns에 이름이 붙은 패턴을 하나 이상 입력하세요.');
  else for (const [id, value] of Object.entries(input.patterns)) {
    if (!idPattern.test(id) || !object(value) || !object(value.tracks)) {
      errors.push(`patterns.${id}에 유효한 이름과 tracks 객체가 필요합니다.`);
      continue;
    }
    const bars = value.bars ?? Math.max(1, ...Object.values(value.tracks).map(inferredBars));
    if (!integerIn(bars, 1, 128)) {
      errors.push(`patterns.${id}.bars는 1–128입니다.`);
      continue;
    }
    let harmony;
    try { harmony=harmonyRows(value.harmony,bars); }
    catch (error) { errors.push('patterns.'+id+'.harmony: '+error.message); continue; }
    const lanes = Object.create(null);
    for (const [trackId, source] of Object.entries(value.tracks)) {
      const path = `patterns.${id}.tracks.${trackId}`;
      if (!trackById.has(trackId)) {
        errors.push(`${path}의 트랙이 존재하지 않습니다.`);
        continue;
      }
      const track = trackById.get(trackId);
      const drum = isDrumTrack(track);
      try {
        const reference=typeof source==='string' && source.startsWith("$");
        let lane=source;
        if(reference) {
          const name=source.slice(1);
          if(!phrases.has(name)) throw new TypeError(source+' 구절을 찾을 수 없습니다. phrases에 '+name+'을 정의하고 이름 앞에만 $를 붙이세요.');
          if (value.bars===undefined) throw new TypeError('구절을 불러오는 패턴에 bars가 필요합니다.');
          unusedPhrases.delete(name);
          lane=phrases.get(name);
        }
        const lineInput=object(lane)&&Object.hasOwn(lane,'lines');
        if(lineInput&&(track.engine!=='vocal'||Object.keys(lane).length!==1))
          throw new TypeError('lines는 보컬 트랙에 단독으로 사용하세요.');
        if (!lineInput && object(lane) && !Object.hasOwn(lane,'loop') && !(Object.keys(lane).length===1&&Array.isArray(lane.events)) && !drum) throw new TypeError('드럼 레인 객체는 드럼 트랙에서만 사용할 수 있습니다.');
        const events = parseStepPattern(lineInput?expandVocalLines(lane.lines,bars):lane, { bars, drum, harmony });
        if ((reference || object(lane) && Object.hasOwn(lane,'loop')) && (expanded+=events.length)>150000)
          return {valid:false,song:null,errors:['펼친 루프 이벤트는 150,000개 이하여야 합니다.'],warnings,stats};
        if (track.engine === 'audio' && events.length) throw new TypeError('오디오 클립은 startBeat로 배치하세요.');
        if ((track.engine!=='sf2'||!articulated.includes(track.preset)) && events.some(e=>e.articulation)) throw new TypeError('articulation은 녹음된 현악과 관악 트랙에서만 지정할 수 있습니다.');
        if (track.engine!=='vocal' && events.some(e=>e.phonemes)) throw new TypeError('phonemes는 보컬에만 지정할 수 있습니다.');
        if (track.engine!=='vocal' && events.some(e=>e.inhale)) throw new TypeError('inhale은 보컬에만 지정할 수 있습니다.');
        if (track.engine === 'vocal') {
          let lastEnd = 0;
          let outside = false;
          for (const e of events.sort((a, b) => a.step - b.step)) {
            if (e.notes.length !== 1 || e.step < lastEnd - 1e-7 || e.strum !== undefined)
              throw new TypeError('보컬은 단선율입니다. 겹치는 음과 화음은 별도 트랙으로 나누세요.');
            e.lyric ??= '아';
            lastEnd = e.step + e.len;
            outside ||= e.notes[0] < 45 || e.notes[0] > 81;
          }
          const multiple=events.find(e=>!e.phonemes&&/^[가-힣].*[가-힣]/u.test(e.lyric.normalize('NFC')));
          if(multiple)warnings.push(path+' step '+multiple.step+'의 ‘'+multiple.lyric+'’에서 첫 글자만 부릅니다. 한글은 음절별 음표로 나누세요.');
          if (outside) warnings.push(path + ' 보컬 권장 음역은 A2–A5입니다.');
        }
        if (track.instrument === 'acid303' && events.some(({ notes }) => notes.length > 1)) throw new TypeError('acid303은 한 스텝에 한 음만 연주합니다.');
        lanes[trackId] = events;
      } catch (error) { errors.push(`${path}: ${error.message}`); }
    }
    patterns[id] = { bars, tracks: lanes };
  }
  if (unusedPhrases.size) warnings.push('연주하지 않는 구절은 펼친 악보에서 제외됩니다. '+[...unusedPhrases].join(', '));
  const arrangement = [];
  if (!Array.isArray(input.arrangement) || !integerIn(input.arrangement.length, 1, 128)) errors.push('arrangement는 1–128개 구간입니다.');
  else for (const [index, section] of input.arrangement.entries()) {
    const path = `arrangement[${index}]`;
    if (!object(section) || !integerIn(section.bars, 1, 128) || typeof section.pattern !== 'string' || !Object.hasOwn(patterns, section.pattern)) {
      errors.push(`${path}의 bars 또는 pattern 참조가 올바르지 않습니다.`);
      continue;
    }
    const name = section.name ?? `Section ${index + 1}`;
    if (typeof name !== 'string' || !name.trim() || name.length > 160) errors.push(`${path}.name은 1–160자입니다.`);
    const automation = [];
    const automated = new Set();
    if (section.automation !== undefined && !Array.isArray(section.automation)) errors.push(`${path}.automation은 배열입니다.`);
    else for (const ramp of section.automation ?? []) {
      const spec = object(ramp) && Object.hasOwn(AUTOMATION_PARAMS, ramp.param) && AUTOMATION_PARAMS[ramp.param];
      const lane = spec && `${ramp.track}:${ramp.param}`;
      if (!spec || !trackById.has(ramp.track) || automated.has(lane)
        || !numberIn(ramp.from, spec.min, spec.max) || !numberIn(ramp.to, spec.min, spec.max)) {
        errors.push(`${path}.automation에 잘못된 트랙, 파라미터, 범위 또는 중복 램프가 있습니다.`);
        continue;
      }
      automated.add(lane);
      automation.push({ track: ramp.track, param: ramp.param, from: ramp.from, to: ramp.to });
    }
    arrangement.push({ name, bars: section.bars, pattern: section.pattern, automation });
  }
  stats.totalBars = arrangement.reduce((sum, section) => sum + section.bars, 0);
  if (!integerIn(stats.totalBars, 1, 256)) errors.push('전체 arrangement 길이는 1–256마디입니다.');
  stats.durationSec = numberIn(bpm, 40, 220) ? stats.totalBars * 240 / bpm : 0;
  if (stats.durationSec > 720) errors.push('한 프로젝트는 12분까지 지원합니다.');
  stats.trackCount = tracks.length;
  stats.studioTrackCount = tracks.filter(t => t.engine === 'studio').length;
  stats.vocalTrackCount = tracks.filter(t => t.engine === 'vocal').length;
  stats.audioTrackCount = tracks.filter(t => t.engine === 'audio').length;
  for (const track of tracks) {
    if (track.engine === 'audio' && track.startBeat >= stats.totalBars * 4) errors.push(track.id + '.startBeat가 곡 길이를 벗어났습니다.');
  }
  stats.opendawTrackCount = tracks.filter(({ engine }) => engine === 'opendaw').length;
  stats.sf2TrackCount = tracks.filter(({ engine }) => engine === 'sf2').length;
  stats.sectionCount = arrangement.length;
  if (errors.length) return { valid: false, song: null, errors, warnings, stats };

  const allowed = new Set(SCALES[scale].map((interval) => (pitchClass(key) + interval) % 12));
  let melodic = 0;
  let outside = 0;
  let quietest = 1;
  let loudest = 0;
  const textures = new Set();
  for (const section of arrangement) {
    const pattern = patterns[section.pattern];
    const counts = [];
    for (const [id, events] of Object.entries(pattern.tracks)) {
      const drum = isDrumTrack(trackById.get(id));
      let count = 0;
      for (let bar = 0; bar < section.bars; bar += pattern.bars) {
        for (const event of events) {
          if (event.step >= (section.bars - bar) * 16) continue;
          count += event.notes.length;
          if (stats.totalNotes + count > 150000)
            return { valid: false, song: null, errors: ['반복을 포함한 음표는 150,000개 이하여야 합니다.'], warnings, stats };
          for (const note of event.notes) {
            if (drum) continue;
            melodic++;
            if (!allowed.has(note % 12)) outside++;
          }
          quietest = Math.min(quietest, event.vel);
          loudest = Math.max(loudest, event.vel);
        }
      }
      stats.totalNotes += count;
      if (count) counts.push(id);
    }
    textures.add(counts.sort().join(','));
  }
  stats.outOfScaleRatio = melodic ? outside / melodic : 0;
  stats.dynamicVariety = Math.max(0, loudest - quietest);
  if (!stats.totalNotes && !stats.audioTrackCount) warnings.push('편곡 구간에 연주되는 음이 없습니다.');
  if (stats.outOfScaleRatio > .2) warnings.push('멜로디 음의 20% 이상이 지정한 음계 밖에 있습니다.');
  if (stats.totalBars >= 8 && stats.totalNotes && textures.size === 1
    && new Set(arrangement.map(({ pattern }) => pattern)).size === 1 && !arrangement.some(({ automation }) => automation.some(({ from, to }) => from !== to))) {
    warnings.push('8마디 이상 같은 편곡이 반복됩니다. 새 레이어, 패턴 또는 오토메이션을 추가하세요.');
  }
  const song = { version, title, ...metadata, bpm, key, scale, swing, reverb, delay, master, tracks, patterns, arrangement };
  return { valid: true, song, errors, warnings, stats };
}

export function buildFeedbackPrompt(rawText, validationResult, audioMetrics) {
  const issues = [...(validationResult?.errors ?? []), ...(validationResult?.warnings ?? [])];
  if (audioMetrics) {
    if (audioMetrics.clipped || audioMetrics.peakDbfs >= 0) issues.push('클리핑이 감지되었습니다. 트랙과 마스터 게인을 내려 주세요.');
    if (audioMetrics.lufs === null || audioMetrics.lufs < -40) issues.push('무음 또는 지나치게 작은 레벨입니다. 패턴과 트랙 레벨을 확인하세요.');
    else if (audioMetrics.lufs > -6.5) issues.push('마스터 라우드니스가 높습니다. 피크와 다이내믹을 확인하세요.');
  }
  if (!issues.length) return '';
  return [
    '다음 ACID310 작곡 JSON을 수정해 주세요. 곡의 의도와 요청 길이를 유지하고 아래 문제를 해결해 주세요.',
    ...issues.map((issue) => `- ${issue}`),
    ...(issues.some(s=>s.includes('lines ')) ? [
      '마디 번호는 구간마다 0부터 다시 셉니다. 4마디라면 0과 32에서 시작하는 두 줄을 권합니다. 한글은 한 음당 반드시 한 글자입니다. 예를 들어 달빛69/4는 두 글자라서 달69/2 빛72/2처럼 나누세요. 한 줄에 새 음을 더하면 다른 음의 길이까지 다시 세세요.',
    ] : []),
    ...(issues.some(s=>s.includes('레인은')) ? [
      '길이가 틀린 드럼 문자열을 세지 말고 해당 드럼 트랙을 통째로 {"loop":1,"events":[[0,36,1,0.96],[4,38,1,0.85],[10,36,1,0.8],[12,38,1,0.9]]} 형태로 바꾸세요. 원래 리듬과 하이햇을 보존하세요. 36 킥, 38 스네어, 42 닫힌 햇, 46 열린 햇. 한 마디 0~15에서 적은 events가 해당 패턴 끝까지 반복됩니다.'
    ] : []),
    '설명 없이 완성된 JSON 객체 하나를 ```json 코드 블록으로 반환하세요.',
    '', '원본 입력', typeof rawText === 'string' ? rawText : JSON.stringify(rawText ?? null),
  ].join('\n');
}
