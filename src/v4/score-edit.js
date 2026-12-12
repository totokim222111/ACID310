import { validateAndNormalizeV4Song } from './v4-schema.js';

// Keep the compact wire representation separate from the editable canonical score.
function pack(lanes) {
  return Object.fromEntries(Object.entries(lanes).map(([id, events]) => [id, events.map(e => {
    if (Object.keys(e).some(k => !['step','notes','len','vel','lyric'].includes(k))) return e;
    return [e.step, e.notes.length === 1 ? e.notes[0] : e.notes, e.len, e.vel, ...(e.lyric ? [e.lyric] : [])];
  })]));
}

export function compactScore(song) {
  const patterns = Object.fromEntries(Object.entries(song.patterns).map(([id, p]) =>
    [id, { bars:p.bars, tracks:pack(p.tracks) }]));
  return { ...song, patterns };
}

function selection(song, section) {
  if (!Number.isInteger(section) || section < 1 || section > song.arrangement.length)
    throw Error('수정할 구간 번호가 맞지 않습니다. 구간을 다시 선택하세요.');
  const part = song.arrangement[section - 1];
  // A stale-response guard, not a security token. Include the ordinal to
  // disambiguate two choruses that currently reference the same pattern.
  let h = 2166136261;
  for (const c of JSON.stringify([section,song])) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return { part, base:(h >>> 0).toString(16).padStart(8,'0') };
}

export function sectionPrompt(song, request, section) {
  const { part, base } = selection(song, section);
  const pattern = song.patterns[part.pattern];
  const source = {
    title:song.title, key:song.key, scale:song.scale, bpm:song.bpm, swing:song.swing,
    tracks:song.tracks.filter(t => t.engine !== 'audio').map(t => ({
      id:t.id, label:t.label, sound:t.preset ?? t.instrument, volume:t.volume,
    })),
    sequence:song.arrangement.map(a => [a.name,a.bars]),
    section, name:part.name, bars:part.bars, patternBars:pattern.bars,
    automation:part.automation, lanes:pack(pattern.tracks),
  };
  return [
    'ACID310 악보의 ' + section + '번째 구간만 편곡하세요. ' + request,
    '곡 전체의 속도, 악기, 다른 구간은 고정됩니다. 앞뒤 진행과 호흡을 고려해 주선율과 반주의 리듬이 충돌하지 않게 하세요.',
    '답은 JSON 객체 1개입니다. 다음 형식에서 version, base, section은 그대로 복사하고 tracks 안에 변경할 트랙 ID와 새 음표 배열만 넣으세요.',
    JSON.stringify({version:'acid310.edit',base,section,tracks:{}}),
    '각 ID의 한 패턴 전체를 교체합니다. 생략하면 유지, []면 쉼입니다. 필요하면 automation 배열 전체를 최상위에 추가하세요. 기존 악기 ID만 사용하세요.',
    'patternBars는 패턴 길이, bars는 연주 길이입니다. 패턴이 짧으면 반복합니다. 다른 구간과 공유 중인 패턴은 엔진이 자동으로 분리합니다.',
    '음표는 [step,MIDI 번호 또는 화음 배열,len,vel] 형식입니다. 1마디=16스텝, step≥0, len>0, step+len≤' + (16*pattern.bars) + ', vel=0.01~1. strum, slide는 원래 이벤트 객체를 유지하세요.',
    'voice는 [step,음,len,vel,"한글 한 음절"] 형식으로 겹치지 않게 쓰고, 이어 부를 때 마지막 값은 "+"입니다. 가사 변경 지시가 없으면 가사를 유지하세요.',
    '참고 악보', JSON.stringify(source),
  ].join('\n');
}

export function applySectionEdit(song, edit) {
  if (!song || edit?.version !== 'acid310.edit') throw Error('원본 곡과 acid310.edit 수정 응답이 필요합니다.');
  const { part, base } = selection(song, edit.section);
  if (edit.base !== base) throw Error('요청할 때와 악보가 다릅니다. 원본을 열거나 수정 요청문을 다시 복사하세요.');
  for (const key of Object.keys(edit)) if (!['version','section','base','tracks','automation'].includes(key))
    throw Error('구간 수정에 사용할 수 없는 항목입니다. ' + key);
  const lanes = edit.tracks;
  if (!lanes || typeof lanes !== 'object' || Array.isArray(lanes) ||
      (!Object.keys(lanes).length && edit.automation === undefined))
    throw Error('변경할 tracks 또는 automation이 필요합니다.');
  for (const id of Object.keys(lanes)) if (!song.tracks.some(t => t.id === id && t.engine !== 'audio'))
    throw Error('수정할 수 없는 트랙입니다. ' + id);
  const next = structuredClone(song);
  const target = next.arrangement[edit.section - 1];
  if (Object.keys(lanes).length) {
    if (song.arrangement.filter(s => s.pattern === part.pattern).length > 1) {
      let i = 1;
      do { target.pattern = 'edit_' + edit.section + '_' + i++; } while (Object.hasOwn(next.patterns, target.pattern));
      next.patterns[target.pattern] = structuredClone(song.patterns[part.pattern]);
    }
    next.patterns[target.pattern].tracks = { ...next.patterns[target.pattern].tracks, ...lanes };
  }
  if (edit.automation !== undefined) target.automation = edit.automation;
  const checked = validateAndNormalizeV4Song(next);
  if (!checked.valid) throw Error(checked.errors.join('\n'));
  return checked.song;
}
