// OpenUtau's importer looks for an unquoted "ustx_version:" before parsing
// UTF-8 YAML. Quote every user string, including numeric-looking lyrics.
// https://github.com/openutau/OpenUtau/wiki/USTX-file-format
import { planBreaths } from './breath.js';
import { PITCH_CLASSES } from './v4-catalog.js';
import { compileToTimeline } from './v4-compiler.js';

const quote = value => JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029]/g,
  c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const ticks = point => Math.round(point.beat * 480);

export function exportUstx(song, timeline = compileToTimeline(song)) {
  const lanes = song.tracks.filter(track => track.engine === 'vocal')
    .map(track => ({ track, notes: timeline.tracks.find(lane => lane.id === track.id)?.notes }))
    .filter(({ notes }) => notes?.length);
  if (!lanes.length) throw new RangeError('USTX로 내보낼 보컬 음표가 없습니다.');
  const key = song.key ?? 'C';
  const tonic = PITCH_CLASSES[key[0]] + (key[1] === 'b' ? -1 : key[1] === '#' ? 1 : 0);
  const length = timeline.totalBars * 4 * 480;
  const lines = [
    'ustx_version: "0.6"',
    'name: ' + quote(song.title),
    'resolution: 480',
    'key: ' + ((tonic + (song.scale === 'minor' ? 3 : 0) + 12) % 12),
    'time_signatures:',
    '  - {bar_position: 0, beat_per_bar: 4, beat_unit: 4}',
    'tempos:',
    '  - {position: 0, bpm: ' + song.bpm + '}',
    'tracks:',
  ];
  for (const { track } of lanes) {
    // Singer and phonemizer are chosen by the musician after opening the file.
    lines.push('  - track_name: ' + quote(track.label ?? track.id),
      '    mute: ' + !!track.mute, '    solo: ' + !!track.solo,
      '    volume: ' + (track.volume ?? -8), '    pan: ' + Math.round(100 * (track.pan ?? 0)));
  }
  lines.push('voice_parts:');
  for (const [index, { track, notes }] of lanes.entries()) {
    lines.push('  - name: ' + quote(track.label ?? track.id), '    track_no: ' + index,
      '    position: 0', '    duration: ' + length, '    notes:');
    const air=new Map(planBreaths(track,{notes}).events.map(e=>[e.index,e]));
    for (const [i, note] of notes.entries()) {
      // Round absolute endpoints, not durations, to keep swung notes adjacent.
      const start = ticks(note);
      const limit = notes[i + 1] ? ticks(notes[i + 1]) : length;
      if (limit - start < 10) throw new RangeError(track.id + ' 보컬 음표 간격이 OpenUtau의 최소 길이(10틱)보다 짧습니다.');
      const duration = Math.min(limit - start, Math.max(10, ticks(note.end) - start));
      const b=air.get(i);
      if (b) {
        const s=Math.round(b.start*song.bpm*8), d=Math.round(b.end*song.bpm*8)-s;
        // A separate, editable phonetic hint for DiffSinger-capable phonemizers.
        lines.push('      - position: '+s,'        duration: '+d,'        tone: '+note.pitch,'        lyric: "[AP]"',
          '        vibrato: {length: 0}', '        phoneme_expressions: [{index: 0, abbr: vol, value: '+Math.round(b.level*117)+'}]');
      }
      const depth = track.params?.vibrato ?? .32;
      const ms = duration * 60000 / (480 * song.bpm);
      const span = depth && ms > 275 ? Math.round(100 * (1 - 150 / ms)) : 0;
      const vol = Math.round(100 * (note.velocity ?? .82) / .82);
      lines.push('      - position: ' + start, '        duration: ' + duration,
        '        tone: ' + note.pitch, '        lyric: ' + quote(note.lyric || '아'),
        '        pitch:',
        '          data: [{x: -35, y: 0, shape: io}, {x: 28, y: 0, shape: io}]',
        '          snap_first: true',
        '        vibrato: {length: ' + span + ', period: 189, depth: ' + Math.max(5, Math.round(depth * 48)) + ', in: 30, out: 15}',
        '        phoneme_expressions: [{index: 0, abbr: vol, value: ' + vol + '}]');
    }
    lines.push('    curves: []');
  }
  return [...lines, 'wave_parts: []', ''].join('\n');
}
