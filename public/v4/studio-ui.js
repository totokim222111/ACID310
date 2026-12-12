import { recordedPresets } from '/v4-core/recordings.js';
import { STUDIO_INSTRUMENTS } from '/v4-core/studio-instruments.js';
import { DRUMS, OPENDAW_INSTRUMENTS, SF2_PRESETS } from '/v4-core/v4-catalog.js';

export const $ = (id) => document.getElementById(id);
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const option = (key, label, value) =>
  `<option value="${esc(key)}" ${key === value ? 'selected' : ''}>${esc(label)}</option>`;
export const pitchName = n => ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n % 12] + (Math.floor(n / 12) - 1);
export const drumName = n => Object.entries(DRUMS).find(([, x]) => x.note === n)?.[0].toUpperCase() ?? pitchName(n);
export const time = sec => {
  const tenths = Math.round(Math.max(0, sec) * 10);
  return `${String(Math.floor(tenths / 600)).padStart(2, '0')}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
};
const paths = {
  file:'M5 2.8h9l5 5v13.4H5ZM14 3v5h5M8.5 12h7M8.5 16h5',
  paste:'M8 5H4v16h16V5h-4M9 3h6l1 4H8zM8 11h8m-8 4h8',
  photo:'M3 4h18v16H3zM3 16l6-6 7 7m-3-3 3.5-3.5 4.5 4.6M14.5 8a.75.75 0 1 1-1.5 0 .75.75 0 1 1 1.5 0',
  inspect:'M3 5h10M3 10h6m-6 5h3m13-1.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0Zm-1.2 3.2L22 21',
  search:'M17.7 10.5a7.2 7.2 0 1 1-14.4 0 7.2 7.2 0 1 1 14.4 0ZM16 16l5 5',
  shuffle:'M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2c2.2 0 3.6-1.8 5-3.7M14 9.7C15.6 7.8 17 6 19 6h2m-3-3 3 3-3 3',
  check:'M4 12.5 9.2 18 20 6',
  expand:'M14 4h6v6M20 4l-7 7M10 20H4v-6m0 6 7-7',
  controls:'M2 8h3l1.4-4.4L10 20l3-15 2.4 10L18 8h4',
  more:'M5 12h.1m6.9 0h.1m6.9 0h.1',
  diagonal:'M6 18 18 6M6 6h12v12',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 0 1 6 0c0 2.5-3 2.5-3 5m0 3v.1',
  xCircle:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0m-13-3 6 6m-6 0 6-6',
  edit:'m15 5 4 4M4 15 16 3q1-1 2 0l3 3q1 1 0 2L9 20l-6 1ZM14 21h7',
  dice:'m6 4 12-1q2-.2 2.2 2l1 12q.2 2-2 2.2l-12 1q-2 .2-2.2-2l-1-12Q4 4 6 4ZM8 8h.4M16.5 7h.4M12 12h.4M8.6 16h.4M17 15h.4',
  braces:'M9 3Q6 3 6 6v3q0 3-3 3 3 0 3 3v3q0 3 3 3m6-18q3 0 3 3v3q0 3 3 3-3 0-3 3v3q0 3-3 3',
  lyrics:'M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-1-2V5q0-2 2-2Zm2 5h10M7 12h7',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  equalizer:'M2 10v4M7 5v14M12 3v18M17 8v8M22 10v4',
  score:'M11 19V5l10-2v14M11 9l10-2M11 19a3.5 2.5 0 1 1-7 0 3.5 2.5 0 0 1 7 0Zm10-2a3.5 2.5 0 1 1-7 0 3.5 2.5 0 0 1 7 0Z',
  left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',
  volume:'M3 9h4l5-4v14l-5-4H3Zm13-.5a5 5 0 0 1 0 7M19 5.5a9 9 0 0 1 0 13',
  mute:'M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m-5 0 5-5',
  copy:'M8 8h12v13H8zM4 16V3h11',
  folder:'M2.5 19V5H10l2.5 3h9v11zM3 10.5h18',
  down: 'm6 9 6 6 6-6',
  undo: 'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
  redo: 'm15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2',
  spark: 'M10 3c.7 6 2 8 8 9-6 1-7.3 3-8 9-.7-6-2-8-8-9 6-1 7.3-3 8-9Zm9-1v6m-3-3h6',
  history: 'M3 4v6h6M3 10a9 9 0 1 1 1 7m8-10v6l4 2',
  save: 'M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-8h10v8',
  export: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  rewind:'M5 4v16M19 5 9 12l10 7z',
  stop:'M6 6h12v12H6z', play:'M7 4v16l13-8z', pause:'M6 5h3v14H6zm9 0h3v14h-3z',
  loop: 'm15 2 4 4-4 4M3 12v-2a4 4 0 0 1 4-4h12M9 22l-4-4 4-4m12-2v2a4 4 0 0 1-4 4H5',
  plus:'M5 12h14m-7-7v14', minus:'M5 12h14', close:'m6 6 12 12M6 18 18 6',
  sliders:'M3 6h3m4 0h11M3 18h11m4 0h3M6 3h4v6H6zm8 12h4v6h-4z',
  notes:'M3 5h9v3H3zm11 6h7v3h-7zM7 17h7v3H7z', bars:'M3 5h7v14H3zM14 5h7v14h-7z',
  wave:'M2 12h3l3-8 5 16 4-13 2 5h3',
  mic:'M8 6a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4',
  keys:'M2 5h20v14H2zM7 5v8m5-8v8m5-8v8', drum:'M3 9v8l3 2h12l3-2V9M3 10h18M6 3l5 4m7-5-3 5m-8 3 4 8 5-8',
  trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
};
export const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="${['play','pause','stop'].includes(name) ? 'currentColor' : 'none'}"><path d="${paths[name]}"/></svg>`;
export const color = i => ['#ffa06c','#b79afc','#edc973','#8bcdff','#f290b5','#8eaaff','#f27987','#db9dea'][i % 8];
export function instrumentName(t) {
  if (t.engine === 'studio') return STUDIO_INSTRUMENTS[t.preset].koName;
  if (t.engine === 'vocal') return '보컬';
  if (t.engine === 'audio') return '오디오 클립';
  if (t.engine === 'sf2') return SF2_PRESETS[t.preset]?.koName ?? `SF2 ${t.bank}:${t.program}`;
  const variant = t.params.kitStyle || t.params.role || t.params.preset || '';
  return `${OPENDAW_INSTRUMENTS[t.instrument].device} ${variant}`.trim();
}
export function instrumentOptions(value) {
  const groups = new Map([['신시사이저', Object.entries(OPENDAW_INSTRUMENTS).map(([key, info]) =>
    option('opendaw/'+key, info.device + ' · ' + info.role, value))]]);
  groups.set('ACID310', Object.entries(STUDIO_INSTRUMENTS).map(([key, p])=>option('studio/'+key,p.koName,value)));
  for (const [key, p] of Object.entries(SF2_PRESETS)) {
    if (!groups.has(p.category)) groups.set(p.category, []);
    groups.get(p.category).push(option('sf2/'+key, p.koName+(recordedPresets.includes(key)?' · 녹음 지원':''), value));
  }
  return option('vocal/voice','보컬', value) + Array.from(groups, ([label, list]) =>
    `<optgroup label="${esc(label)}">${list.join('')}</optgroup>`).join('') + option('sf2/custom','SF2 직접 지정',value);
}
export function changeInstrument(track, value) {
  const [engine, patch] = value.split('/');
  for (const k of ['instrument','params','preset','bank','program','isDrum']) delete track[k];
  track.engine = engine;
  if (engine === 'sf2' || engine === 'studio') {
    track.preset = patch;
    if (patch === 'custom') Object.assign(track, { bank: 0, program: 0, isDrum: false });
  } else track.instrument = patch;
}
export const field = (label, key, val, min, max, step = 'any') =>
  `<label>${esc(label)}<input data-field="${key}" type="number" value="${esc(val)}" min="${min}" max="${max}" step="${step}"></label>`;
export function slider(label, key, value, min, max, step) {
  return `<label class="slider">${esc(label)}<output class="mono">${value}</output>
    <input type="range" data-field="${key}" value="${value}" min="${min}" max="${max}" step="${step}"></label>`;
}
export function bindFields(root, apply) {
  root.querySelectorAll('[data-field]').forEach(el => {
    const number = ['number','range'].includes(el.type);
    if (el.type === 'range') el.oninput = () => { el.previousElementSibling.value = el.value; };
    el.onchange = () => apply(el.dataset.field,
      number ? el.valueAsNumber : el.type === 'checkbox' ? el.checked : el.value);
  });
}
export function msButtons(t, index) {
  return `<button data-mute="${index}" aria-pressed="${Boolean(t.mute)}" aria-label="${esc(t.label)} 음소거" title="음소거">M</button>
    <button data-solo="${index}" aria-pressed="${Boolean(t.solo)}" aria-label="${esc(t.label)} 솔로" title="솔로">S</button>`;
}
export function bindMix(root, edit) {
  for (const key of ['mute', 'solo']) root.querySelectorAll('[data-'+key+']').forEach(b => {
    b.onclick = () => edit(song => {
      const t = song.tracks[b.dataset[key]];
      t[key] = !t[key];
    });
  });
}
