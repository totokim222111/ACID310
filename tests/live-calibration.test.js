import assert from 'node:assert/strict';
import test from 'node:test';
import { DRUMS } from '../src/dsp/settings.js';
import { TR909Kit } from '../src/dsp/tr909.js';
import { SAMPLE_KIT_IDS, getDrumSampleKit } from '../src/dsp/tr909-samples.js';
import { getCalibratedKit } from '../src/dsp/tr909-calibration.js';
import { measureStereoMetrics, measureTruePeakDb } from '../src/v4/v4-wav.js';

const rate = 48000;
const targets = { bd: -23.4, sd: -27.7, ch: -33.5, oh: -30.5, cp: -31.65, rs: -34.2 };

// Run the same 400 ms of actual playback twice. Only the source buffer changes.
function hit(kit, part, raw) {
  const kitBus = new TR909Kit(rate, { kit, reverb: 0, punch: 0 });
  if (raw) kitBus.voices[part].sample = getDrumSampleKit(kit)[part];
  const l = new Float32Array(rate * .4);
  const r = new Float32Array(l.length);
  kitBus.trigger(part, 1);
  for (let i = 0; i < l.length; i++) {
    kitBus.process();
    l[i] = kitBus.outL;
    r[i] = kitBus.outR;
  }
  const metrics = measureStereoMetrics(l, r, rate);
  assert.equal(metrics.nonFinite, 0);
  return { lufs: metrics.lufs, peak: measureTruePeakDb(l, r) };
}

test('live 909 kits match by role at factory settings without flattening their transients', t => {
  for (const part of DRUMS) {
    const levels = [];
    for (const kit of SAMPLE_KIT_IDS) {
      const before = hit(kit, part, true);
      const after = hit(kit, part, false);
      t.diagnostic(kit + ' ' + part + ' LUFS ' + before.lufs.toFixed(2) + ' → ' + after.lufs.toFixed(2)
        + ' / dBTP ' + before.peak.toFixed(2) + ' → ' + after.peak.toFixed(2));
      assert.ok(Math.abs(after.lufs - targets[part]) < .15);
      assert.ok(after.peak <= (part === 'bd' ? -4.9 : -8));
      assert.ok(Math.abs((after.peak - after.lufs) - (before.peak - before.lufs)) < 1.5);
      levels.push(after.lufs);
    }
    assert.ok(Math.max(...levels) - Math.min(...levels) < .15);
  }
});

function magnitude({ rate, data }, hz) {
  const step = 2 * Math.PI * hz / rate;
  let x = 0, y = 0;
  for (let i = 0; i < data.length; i++) {
    x += data[i] * Math.cos(step * i);
    y += data[i] * Math.sin(step * i);
  }
  return Math.hypot(x, y);
}

test('live 909 EQ cuts hat resonances while retaining original PCM and solo kit behavior', () => {
  assert.equal(getCalibratedKit('synth'), null);
  for (const kit of SAMPLE_KIT_IDS) {
    const raw = getDrumSampleKit(kit);
    const tuned = getCalibratedKit(kit);
    assert.equal(tuned, getCalibratedKit(kit));
    for (const part of DRUMS) {
      assert.notEqual(raw[part].data.buffer, tuned[part].data.buffer);
      assert.equal(raw[part].data.length, tuned[part].data.length);
      assert.equal(raw[part].rate, tuned[part].rate);
    }
    for (const part of ['ch', 'oh']) {
      const ratio = hz => magnitude(tuned[part], hz) / magnitude(raw[part], hz);
      const band = kit === '909-detroit' ? 3850 : part === 'ch' ? 4700 : 4400;
      assert.ok(20 * Math.log10(ratio(band) / ratio(1100)) < -1.8);
    }
  }
});

test('live kit swap remains balanced with six parts, room and punch engaged', t => {
  function groove(kit, raw) {
    const bus = new TR909Kit(rate, { kit, punch: .17, reverb: .13 });
    if (raw) for (const [id, sample] of Object.entries(getDrumSampleKit(kit))) bus.voices[id].sample = sample;
    const l = new Float32Array(2 * rate);
    const r = new Float32Array(l.length);
    for (let i = 0; i < l.length; i++) {
      if (i % (rate / 8) === 0) {
        const step = 8 * i / rate;
        if (step % 4 === 0) bus.trigger('bd', .97);
        if (step % 8 === 4) {
          bus.trigger('sd', .8);
          bus.trigger('cp', .79);
        }
        if (step % 4 === 2) bus.trigger(step === 10 ? 'oh' : 'ch', .87);
        if (step === 1 || step === 13) bus.trigger('rs', .64);
        if (step === 7 || step === 15) bus.trigger('ch', .43);
      }
      bus.process();
      l[i] = bus.outL;
      r[i] = bus.outR;
    }
    const metrics = measureStereoMetrics(l, r, rate);
    assert.equal(metrics.clipped, false);
    return metrics.lufs;
  }
  const delta = raw => Math.abs(groove('909-detroit', raw) - groove('909-sp1200', raw));
  const before = delta(true);
  const after = delta(false);
  t.diagnostic('120 BPM groove, absolute difference ' + before.toFixed(2) + ' → ' + after.toFixed(2) + ' LU');
  assert.ok(after < .3 && after < before);
});
