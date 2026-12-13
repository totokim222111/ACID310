#!/usr/bin/env node
/**
 * acid310_to_yue2_abc.mjs
 * Converts an ACID310 / ACID309v4 normalized JSON score (or built-in preset)
 * into upstream YuE2-3B symbolic ABC notation (L:1/16, V: Vocal + V: Ins),
 * section-aligned lyrics text, and an automatic YuE2 style prompt.
 *
 * Usage:
 *   node scripts/acid310_to_yue2_abc.mjs --preset sample-a --out-dir ./renders/sample-a
 *   node scripts/acid310_to_yue2_abc.mjs --json path/to/song.json --out-dir ./renders/out
 */

import fs from 'node:fs';
import path from 'node:path';
import { validateAndNormalizeV4Song } from '../src/v4/v4-schema.js';
import { compileToTimeline } from '../src/v4/v4-compiler.js';
import { STUDIO_PRESETS } from '../src/v4/v4-presets.js';

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Key signatures: map letter -> semitone offset from natural C/D/E/F/G/A/B
// Sharp order: F C G D A E B ; Flat order: B E A D G C F
const KEY_SPECS = {
  'C':   { sharps: 0, flat: false }, 'Am':  { sharps: 0, flat: false },
  'G':   { sharps: 1, flat: false }, 'Em':  { sharps: 1, flat: false },
  'D':   { sharps: 2, flat: false }, 'Bm':  { sharps: 2, flat: false },
  'A':   { sharps: 3, flat: false }, 'F#m': { sharps: 3, flat: false },
  'E':   { sharps: 4, flat: false }, 'C#m': { sharps: 4, flat: false },
  'B':   { sharps: 5, flat: false }, 'G#m': { sharps: 5, flat: false },
  'F#':  { sharps: 6, flat: false }, 'D#m': { sharps: 6, flat: false },
  'F':   { sharps: -1, flat: true }, 'Dm':  { sharps: -1, flat: true },
  'Bb':  { sharps: -2, flat: true }, 'Gm':  { sharps: -2, flat: true },
  'Eb':  { sharps: -3, flat: true }, 'Cm':  { sharps: -3, flat: true },
  'Ab':  { sharps: -4, flat: true }, 'Fm':  { sharps: -4, flat: true },
  'Db':  { sharps: -5, flat: true }, 'Bbm': { sharps: -5, flat: true },
  'Gb':  { sharps: -6, flat: true }, 'Ebm': { sharps: -6, flat: true },
};

const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER  = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
const LETTER_SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const CHORD_TEMPLATES = [
  { name: 'maj7', intervals: [0, 4, 7, 11], priority: 1.05 },
  { name: 'm7',   intervals: [0, 3, 7, 10], priority: 1.05 },
  { name: '7',    intervals: [0, 4, 7, 10], priority: 1.03 },
  { name: 'm7b5', intervals: [0, 3, 6, 10], priority: 0.98 },
  { name: 'dim7', intervals: [0, 3, 6, 9],  priority: 0.95 },
  { name: '',     intervals: [0, 4, 7],     priority: 1.00 },
  { name: 'm',    intervals: [0, 3, 7],     priority: 1.00 },
  { name: 'sus4', intervals: [0, 5, 7],     priority: 0.92 },
  { name: '6',    intervals: [0, 4, 7, 9],  priority: 0.93 },
  { name: 'm6',   intervals: [0, 3, 7, 9],  priority: 0.93 },
];

function normalizeKeyLabel(key = 'C', scale = 'major') {
  const cleanKey = String(key || 'C').trim()
    .replace('♭', 'b').replace('♯', '#')
    .replace(/^([a-g])/, (_, c) => c.toUpperCase());
  const isMinor = /minor|min|aeolian|dorian|^m$/i.test(String(scale || ''));
  const candidate = isMinor ? `${cleanKey.replace(/m$/, '')}m` : cleanKey.replace(/m$/, '');
  if (KEY_SPECS[candidate]) return candidate;
  const enharmonic = { 'A#m': 'Bbm', 'D#': 'Eb', 'G#': 'Ab', 'A#': 'Bb', 'C#': 'Db' };
  return enharmonic[candidate] || (isMinor ? 'Am' : 'C');
}

function keySignatureMap(keyLabel) {
  const spec = KEY_SPECS[keyLabel] || KEY_SPECS.C;
  const map = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
  if (spec.sharps > 0) {
    for (let i = 0; i < spec.sharps; i++) map[SHARP_ORDER[i]] = 1;
  } else if (spec.sharps < 0) {
    for (let i = 0; i < -spec.sharps; i++) map[FLAT_ORDER[i]] = -1;
  }
  return { map, preferFlat: spec.flat };
}

function midiToAbcPitch(midi, keySig, barAccidentals) {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1; // MIDI 60 = C4 -> octave 4

  // Prefer diatonic spelling in active key signature if pitch matches it
  let chosen = null;
  for (const letter of Object.keys(LETTER_SEMITONE)) {
    const sigOff = keySig.map[letter];
    if (((LETTER_SEMITONE[letter] + sigOff + 12) % 12) === pc) {
      chosen = { letter, acc: sigOff };
      break;
    }
  }
  if (!chosen) {
    const names = keySig.preferFlat ? FLAT_NAMES : SHARP_NAMES;
    const raw = names[pc];
    const letter = raw[0];
    const acc = raw[1] === '#' ? 1 : (raw[1] === 'b' ? -1 : 0);
    chosen = { letter, acc };
  }

  // Handle octave wrap if B# / Cb occurred (none in our table, but keep clean)
  const key = `${chosen.letter}${octave}`;
  const currentState = barAccidentals.has(key) ? barAccidentals.get(key) : keySig.map[chosen.letter];
  let accPrefix = '';
  if (chosen.acc !== currentState) {
    accPrefix = chosen.acc === 1 ? '^' : (chosen.acc === -1 ? '_' : '=');
    barAccidentals.set(key, chosen.acc);
  }

  // ABC octave convention: C4 = C, C5 = c, C6 = c', C3 = C,
  let body;
  if (octave <= 4) {
    body = chosen.letter.toUpperCase() + ','.repeat(Math.max(0, 4 - octave));
  } else {
    body = chosen.letter.toLowerCase() + "'".repeat(Math.max(0, octave - 5));
  }
  return accPrefix + body;
}

function formatLen(steps) {
  return steps === 1 ? '' : String(steps);
}

function isDrumTrack(track) {
  const blob = `${track.id || ''} ${track.name || ''} ${track.preset || ''} ${track.instrument || ''} ${track.role || ''}`.toLowerCase();
  return /drum|kit|perc|kick|snare|hat|rim|brush|floor|latin|conga|timpani|top|tops|room|alarm|scratch/.test(blob);
}

function isBassTrack(track) {
  const blob = `${track.id || ''} ${track.name || ''} ${track.preset || ''} ${track.instrument || ''}`.toLowerCase();
  return /bass|slap|sub|low/.test(blob);
}

function isHarmonyTrack(track) {
  if (track.engine === 'vocal' || isDrumTrack(track)) return false;
  const blob = `${track.id || ''} ${track.name || ''} ${track.preset || ''} ${track.instrument || ''}`.toLowerCase();
  return /key|piano|pno|rhodes|pad|guitar|string|harp|vibe|chord|stab|organ|felt|cello|middle|brass|choir|tape/.test(blob) || isBassTrack(track);
}

function inferChordForSpan(allNotes, bassNotes, startStep, endStep, preferFlat) {
  const pcWeight = new Float64Array(12);
  let totalWeight = 0;
  for (const n of allNotes) {
    const nEnd = n.step + Math.max(0.5, n.lenSteps || 1);
    const overlap = Math.min(nEnd, endStep) - Math.max(n.step, startStep);
    if (overlap > 0.1) {
      const pc = ((n.pitch % 12) + 12) % 12;
      const w = overlap * (n.velocity || 0.7);
      pcWeight[pc] += w;
      totalWeight += w;
    }
  }
  if (totalWeight < 0.2) return null;

  let bassPc = null;
  let lowestPitch = 999;
  for (const n of bassNotes) {
    const nEnd = n.step + Math.max(0.5, n.lenSteps || 1);
    const overlap = Math.min(nEnd, endStep) - Math.max(n.step, startStep);
    if (overlap > 0.1 && n.pitch < lowestPitch) {
      lowestPitch = n.pitch;
      bassPc = ((n.pitch % 12) + 12) % 12;
    }
  }

  let best = { label: null, score: -Infinity };
  const names = preferFlat ? FLAT_NAMES : SHARP_NAMES;
  for (let root = 0; root < 12; root++) {
    for (const tmpl of CHORD_TEMPLATES) {
      const set = new Set(tmpl.intervals.map(iv => (root + iv) % 12));
      let inScore = 0;
      let outScore = 0;
      let covered = 0;
      for (let pc = 0; pc < 12; pc++) {
        if (pcWeight[pc] <= 0) continue;
        if (set.has(pc)) {
          inScore += pcWeight[pc];
          covered++;
        } else {
          outScore += pcWeight[pc];
        }
      }
      if (covered < 2) continue;
      const missing = tmpl.intervals.length - covered;
      let score = (inScore - outScore * 0.85 - missing * totalWeight * 0.22) * tmpl.priority;
      if (bassPc !== null && root === bassPc) score += totalWeight * 0.55;
      else if (pcWeight[root] > 0) score += pcWeight[root] * 0.25;
      if (score > best.score) {
        best = { label: `${names[root]}${tmpl.name}`, score };
      }
    }
  }
  return best.label;
}

function quantizeBarToAbc(notes, barIdx, keySig, chordFirstHalf, chordSecondHalf, emitChords) {
  const barStart = barIdx * 16;
  const barEnd = barStart + 16;

  // Map notes onto 16th-note slots (monophonic: keep highest pitch if simultaneous)
  const starts = new Map();
  for (const n of notes) {
    const s = Math.round(n.step);
    if (s < barStart || s >= barEnd) continue;
    const local = s - barStart;
    const prev = starts.get(local);
    if (!prev || n.pitch > prev.pitch) {
      starts.set(local, { local, pitch: n.pitch, len: Math.max(1, Math.round(n.lenSteps || 1)) });
    }
  }

  const barAcc = new Map();
  const tokens = [];
  let cursor = 0;
  const sortedStarts = [...starts.keys()].sort((a, b) => a - b);

  // Helper to emit rest split at beat 3 (step 8) if second-half chord changes
  const emitRest = (from, to) => {
    let cur = from;
    while (cur < to) {
      const split = (emitChords && chordSecondHalf && chordSecondHalf !== chordFirstHalf && cur < 8 && to > 8) ? 8 : to;
      let prefix = '';
      if (emitChords && cur === 0 && chordFirstHalf) prefix = `"${chordFirstHalf}"`;
      if (emitChords && cur === 8 && chordSecondHalf && chordSecondHalf !== chordFirstHalf) prefix = `"${chordSecondHalf}"`;
      tokens.push(`${prefix}z${formatLen(split - cur)}`);
      cur = split;
    }
  };

  if (sortedStarts.length === 0) {
    if (emitChords && chordFirstHalf) {
      if (chordSecondHalf && chordSecondHalf !== chordFirstHalf) {
        return `"${chordFirstHalf}"z8"${chordSecondHalf}"z8`;
      }
      return `"${chordFirstHalf}"z16`;
    }
    return 'z16';
  }

  for (let i = 0; i < sortedStarts.length; i++) {
    const st = sortedStarts[i];
    const item = starts.get(st);
    const nextStart = i + 1 < sortedStarts.length ? sortedStarts[i + 1] : 16;
    if (st > cursor) {
      emitRest(cursor, st);
      cursor = st;
    }
    const maxLen = nextStart - st;
    const dur = Math.max(1, Math.min(item.len, maxLen));
    let prefix = '';
    if (emitChords && st === 0 && chordFirstHalf) prefix = `"${chordFirstHalf}"`;
    else if (emitChords && st === 8 && chordSecondHalf && chordSecondHalf !== chordFirstHalf) prefix = `"${chordSecondHalf}"`;
    else if (emitChords && tokens.length === 0 && chordFirstHalf) prefix = `"${chordFirstHalf}"`;

    // If a note crosses beat 3 and chord changes at step 8, keep clean single note (or tie)
    const abcNote = midiToAbcPitch(item.pitch, keySig, barAcc);
    tokens.push(`${prefix}${abcNote}${formatLen(dur)}`);
    cursor = st + dur;
  }

  if (cursor < 16) emitRest(cursor, 16);
  return tokens.join('');
}

function classifySectionTag(sec, idx, total) {
  const blob = `${sec.pattern || ''} ${sec.name || ''}`.toLowerCase();
  if (/intro|인트로|빗소리|rain|curtain|접힌/.test(blob) || idx === 0 && sec.bars <= 4 && /intro|인트로|빗|curtain/.test(blob)) {
    return { abc: 'intro', lyric: '[Intro]' };
  }
  if (/outro|아웃트로|여운|여명|건너편|cross|ride/.test(blob) || (idx === total - 1 && /outro|끝|여운|여명|건너편/.test(blob))) {
    return { abc: 'outro', lyric: '[Outro]' };
  }
  if (/pre|프리|카운트|count|한 걸음|build|lift/.test(blob)) {
    return { abc: 'pre-chorus', lyric: '[Pre-Chorus]' };
  }
  if (/chorus|코러스|hook|후렴|drop|드롭|peak|피크|파란 신호|달을 접어|회전목마|final/.test(blob)) {
    return { abc: 'chorus', lyric: '[Chorus]' };
  }
  if (/bridge|브릿지|solo|솔로|quiet|move|conga|orbit/.test(blob)) {
    return { abc: 'bridge', lyric: '[Bridge]' };
  }
  return { abc: 'verse', lyric: '[Verse]' };
}

function pickLeadInstrumentalTrack(song, tl) {
  const candidates = [];
  for (let i = 0; i < song.tracks.length; i++) {
    const tr = song.tracks[i];
    if (tr.engine === 'vocal' || isDrumTrack(tr) || isBassTrack(tr)) continue;
    const notes = tl.tracks[i]?.notes || [];
    if (!notes.length) continue;
    const idLower = String(tr.id || '').toLowerCase();
    const blob = `${idLower} ${tr.preset || ''} ${tr.instrument || ''}`.toLowerCase();
    let score = 0;
    if (/^(lead|melody|solo|vox)$/.test(idLower) || /lead|melody/.test(idLower)) score += 160;
    else if (/stab|chord|comp|pad/.test(idLower)) score += 10;
    else if (/flute|sax|trumpet|violin|oboe|horn|call|top/.test(blob)) score += 100;
    else if (/guitar|piano|pno|keys|rhodes|vibe|chime|bell/.test(blob)) score += 45;
    else score += 20;
    const avgPitch = notes.reduce((a, b) => a + b.pitch, 0) / notes.length;
    if (avgPitch >= 58 && avgPitch <= 86) score += 25;
    score += Math.min(30, notes.length / 4);
    candidates.push({ index: i, track: tr, notes, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] || null;
}

function extractLyricsLines(vocalNotes, secStartStep, secEndStep) {
  const notes = vocalNotes
    .filter(n => n.step >= secStartStep && n.step < secEndStep && n.lyric && n.lyric.trim())
    .sort((a, b) => a.step - b.step);
  if (!notes.length) return [];

  const isKorean = notes.some(n => /[\uAC00-\uD7A3]/.test(n.lyric));
  const lines = [];
  let curTokens = [];
  let prevEnd = null;
  let lineStartBar = Math.floor(notes[0].step / 16);

  for (const n of notes) {
    const syl = n.lyric.trim();
    if (syl === '+' || syl === '-') continue; // melisma continuation marker
    const gap = prevEnd === null ? 0 : n.step - prevEnd;
    const bar = Math.floor(n.step / 16);
    if (curTokens.length > 0 && (gap >= 5 || (bar - lineStartBar >= 2 && gap >= 2))) {
      lines.push(isKorean ? curTokens.join('') : curTokens.join(' ').replace(/\s*-\s*/g, ''));
      curTokens = [];
      lineStartBar = bar;
    } else if (curTokens.length > 0 && gap >= 1.8 && isKorean) {
      curTokens.push(' ');
    }
    curTokens.push(syl);
    prevEnd = n.step + Math.max(0.5, n.lenSteps || 1);
  }
  if (curTokens.length > 0) {
    lines.push(isKorean ? curTokens.join('') : curTokens.join(' ').replace(/\s*-\s*/g, ''));
  }
  return lines;
}

function buildAutoStyle(song, hasVocal, isKorean) {
  const insts = [];
  for (const tr of song.tracks || []) {
    if (tr.engine === 'vocal') continue;
    const p = `${tr.preset || tr.instrument || tr.id || ''}`.toLowerCase();
    if (/rhodes/.test(p)) insts.push('warm Rhodes electric piano');
    else if (/grand_piano|piano|felt/.test(p)) insts.push('acoustic piano');
    else if (/nylon/.test(p)) insts.push('nylon acoustic guitar');
    else if (/clean_guitar|guitar/.test(p)) insts.push('clean funk electric guitar');
    else if (/flute/.test(p)) insts.push('expressive flute melody');
    else if (/sax/.test(p)) insts.push('bright tenor saxophone lead');
    else if (/trumpet|horn/.test(p)) insts.push('punchy brass horn stabs');
    else if (/vibraphone/.test(p)) insts.push('shimmering vibraphone');
    else if (/harp/.test(p)) insts.push('delicate harp arpeggios');
    else if (/strings|violin|cello/.test(p)) insts.push('lush cinematic strings');
    else if (/finger_bass|slap/.test(p)) insts.push('groovy electric slap bass');
    else if (/acoustic_bass|bass/.test(p)) insts.push('warm upright bass');
    else if (/drum|kit/.test(p)) insts.push('crisp acoustic drums');
  }
  const uniq = [...new Set(insts)].slice(0, 6);
  const bpm = Math.round(song.bpm || 100);
  let genre;
  if (hasVocal) {
    genre = isKorean
      ? 'Korean indie pop ballad, clear emotional female vocal, warm modern studio mix'
      : 'English upbeat pop, clear expressive vocal, lively studio band';
  } else if (bpm <= 98) {
    genre = 'Instrumental jazz-hop lo-fi chillhop, purely instrumental, no vocals, warm analog studio mix';
  } else if (bpm >= 118 && bpm <= 130) {
    genre = 'Instrumental funk nu-disco groove, purely instrumental, no vocals, tight punchy studio mix';
  } else {
    genre = 'Instrumental modern studio production, purely instrumental, no vocals, crisp stereo mix';
  }
  return `${genre}, ${bpm} BPM, ${uniq.join(', ')}`;
}

export function convertAcid310ToYue2(rawSong, opts = {}) {
  const { song } = validateAndNormalizeV4Song(rawSong);
  const tl = compileToTimeline(song);

  const keyLabel = normalizeKeyLabel(song.key, song.scale);
  const keySig = keySignatureMap(keyLabel);

  // Find vocal track (most notes) and lead instrumental track
  const vocalTracks = song.tracks
    .map((tr, i) => ({ index: i, track: tr, notes: tl.tracks[i]?.notes || [] }))
    .filter(x => x.track.engine === 'vocal' && x.notes.length > 0)
    .sort((a, b) => b.notes.length - a.notes.length);

  const mainVocal = vocalTracks[0] || null;
  const hasVocal = Boolean(mainVocal);
  const leadIns = pickLeadInstrumentalTrack(song, tl);

  // Collect harmony & bass notes for chord inference
  const harmonyNotes = [];
  const bassNotes = [];
  for (let i = 0; i < song.tracks.length; i++) {
    const tr = song.tracks[i];
    const notes = tl.tracks[i]?.notes || [];
    if (isHarmonyTrack(tr)) harmonyNotes.push(...notes);
    if (isBassTrack(tr)) bassNotes.push(...notes);
  }

  // Infer chords per bar and half-bar
  const barChords = [];
  let lastChord = null;
  for (let b = 0; b < tl.totalBars; b++) {
    const c1 = inferChordForSpan(harmonyNotes, bassNotes, b * 16, b * 16 + 8, keySig.preferFlat) || lastChord;
    const c2 = inferChordForSpan(harmonyNotes, bassNotes, b * 16 + 8, b * 16 + 16, keySig.preferFlat) || c1;
    barChords.push([c1, c2]);
    lastChord = c2 || c1;
  }

  const abcLines = [
    'X:1',
    'T:',
    'M:4/4',
    'L:1/16',
    `Q:1/4=${Math.round(song.bpm || 100)}`,
    'V: Vocal clef=treble name="Vocal Melody" snm="Vocal"',
    'V: Ins clef=treble name="Ins Melody" snm="Inst."',
    `K:${keyLabel}`
  ];

  const lyricBlocks = [];
  const isKorean = hasVocal && mainVocal.notes.some(n => n.lyric && /[\uAC00-\uD7A3]/.test(n.lyric));

  // Normalize pickup notes in intro (if intro has only 1-2 pickup notes right at the end, merge lyrics cleanly into next verse)
  let pendingPickupLyric = '';

  for (let sIdx = 0; sIdx < tl.sections.length; sIdx++) {
    const sec = tl.sections[sIdx];
    const tag = classifySectionTag(sec, sIdx, tl.sections.length);
    const sStart = sec.startBar * 16;
    const sEnd = sec.endBar * 16;

    const secVocalNotes = hasVocal
      ? mainVocal.notes.filter(n => n.step >= sStart && n.step < sEnd)
      : [];
    // If an intro section only has 1-2 pickup notes right at the end, move the pickup lyric to next section
    // and rest V: Vocal in intro so YuE2 doesn't hum over empty intro bars.
    const rawLyrics = hasVocal ? extractLyricsLines(mainVocal.notes, sStart, sEnd) : [];
    const isIntroPickupOnly = sIdx === 0 && sIdx < tl.sections.length - 1
      && secVocalNotes.length > 0 && secVocalNotes.length <= 2
      && rawLyrics.length === 1 && rawLyrics[0].length <= 2;
    const vocalActive = secVocalNotes.length > 0 && !isIntroPickupOnly;

    abcLines.push(`% ${tag.abc}`);

    // V: Vocal
    abcLines.push('V: Vocal');
    if (vocalActive) {
      const barsStr = [];
      for (let b = sec.startBar; b < sec.endBar; b++) {
        barsStr.push(quantizeBarToAbc(mainVocal.notes, b, keySig, barChords[b][0], barChords[b][1], true));
      }
      abcLines.push(barsStr.join('|') + '|');
    } else {
      abcLines.push(`Z${sec.bars}|`);
    }

    // V: Ins
    abcLines.push('V: Ins');
    if (!vocalActive && leadIns) {
      const barsStr = [];
      for (let b = sec.startBar; b < sec.endBar; b++) {
        barsStr.push(quantizeBarToAbc(leadIns.notes, b, keySig, barChords[b][0], barChords[b][1], true));
      }
      abcLines.push(barsStr.join('|') + '|');
    } else {
      abcLines.push(`Z${sec.bars}|`);
    }

    // Lyrics text matching sections
    if (hasVocal) {
      const lines = rawLyrics;
      if (isIntroPickupOnly) {
        pendingPickupLyric = lines[0];
        lyricBlocks.push(`${tag.lyric}`);
      } else {
        if (pendingPickupLyric && lines.length > 0) {
          lines[0] = pendingPickupLyric + lines[0];
          pendingPickupLyric = '';
        }
        lyricBlocks.push(lines.length ? `${tag.lyric}\n${lines.join('\n')}` : `${tag.lyric}`);
      }
    } else {
      lyricBlocks.push(sIdx === 0 ? '[Intro]' : (sIdx === tl.sections.length - 1 ? '[Outro]' : '[Instrumental]'));
    }
  }

  const style = opts.style || buildAutoStyle(song, hasVocal, isKorean);
  return {
    title: song.title || 'untitled',
    bpm: Math.round(song.bpm || 100),
    key: keyLabel,
    totalBars: tl.totalBars,
    durationSec: tl.durationSec,
    hasVocal,
    isKorean,
    leadTrack: leadIns?.track?.id || null,
    vocalTrack: mainVocal?.track?.id || null,
    abc: abcLines.join('\n') + '\n',
    lyrics: lyricBlocks.join('\n') + '\n',
    style,
  };
}

// CLI execution
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  let preset = null;
  let jsonPath = null;
  let outDir = null;
  let styleOverride = null;
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === '--preset' && process.argv[i + 1]) preset = process.argv[++i];
    else if (a === '--json' && process.argv[i + 1]) jsonPath = process.argv[++i];
    else if (a === '--out-dir' && process.argv[i + 1]) outDir = process.argv[++i];
    else if (a === '--style' && process.argv[i + 1]) styleOverride = process.argv[++i];
  }
  let rawSong;
  if (preset) {
    const found = STUDIO_PRESETS.find(p => p.id === preset);
    if (!found) { console.error('Preset not found:', preset); process.exit(2); }
    rawSong = found.song;
  } else if (jsonPath) {
    rawSong = JSON.parse(fs.readFileSync(path.resolve(jsonPath), 'utf8'));
  } else {
    console.error('Usage: node acid310_to_yue2_abc.mjs (--preset <id> | --json <path>) [--out-dir <dir>] [--style "..."]');
    process.exit(2);
  }

  const res = convertAcid310ToYue2(rawSong, { style: styleOverride });
  if (outDir) {
    const abs = path.resolve(outDir);
    fs.mkdirSync(abs, { recursive: true });
    fs.writeFileSync(path.join(abs, 'score.abc'), res.abc, 'utf8');
    fs.writeFileSync(path.join(abs, 'lyrics.txt'), res.lyrics, 'utf8');
    fs.writeFileSync(path.join(abs, 'style.txt'), res.style, 'utf8');
    fs.writeFileSync(path.join(abs, 'meta.json'), JSON.stringify({
      title: res.title, bpm: res.bpm, key: res.key, totalBars: res.totalBars,
      durationSec: res.durationSec, hasVocal: res.hasVocal, isKorean: res.isKorean,
      leadTrack: res.leadTrack, vocalTrack: res.vocalTrack, style: res.style
    }, null, 2), 'utf8');
    console.log('Converted ->', abs);
  } else {
    console.log('=== STYLE ===\n' + res.style);
    console.log('\n=== LYRICS ===\n' + res.lyrics);
    console.log('=== ABC ===\n' + res.abc);
  }
}
