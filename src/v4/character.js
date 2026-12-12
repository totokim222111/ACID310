// Stereo-linked transient shaper and parallel drive. The input reference is
// measured once per performance so changing a fader doesn't change the tone.
// Returns in-place audio. Call only on private channels, never a shared bank.
import {hasChannelStrip,processChannel} from './channel-strip.js';
const tau = 2 * Math.PI;
export const hasInsert = t => hasChannelStrip(t) || !!t.punch || (t.driveMode && t.driveMode !== 'classic');

function reference(channels, rate) {
  // Approximate an upper active envelope with a fixed, bounded histogram.
  const peaks = new Uint32Array(241);
  const hop = Math.round(.025 * rate);
  let top = 0, active = 0;
  for (let i = 0; i < channels[0].length; i += hop) {
    let v = 0;
    const end = Math.min(i + hop,channels[0].length);
    for (const ch of channels) for (let j = i; j < end; j++) v = Math.max(v,Math.abs(ch[j]));
    if (v < 1e-7) continue;
    const bin = Math.max(0,Math.min(240,160 + Math.round(20 * Math.log10(v))));
    peaks[bin]++;
    top = Math.max(top,bin);
  }
  const floor = Math.max(0,top-38);
  for (let i = floor; i <= top; i++) active += peaks[i];
  let left = .12 * active;
  for (let i = top; i >= floor; i--) if ((left -= peaks[i]) <= 0) return 10 ** ((i-160)/20);
  return 1;
}

// Piecewise and rational curves with a first-order antiderivative between
// samples, reducing fold-back without a resampled intermediate buffer.
function circuit(mode, rate) {
  const fuzz = mode === 'fuzz', hard = mode === 'distortion', tape = mode === 'tape';
  const hp = 1 - Math.exp(-tau * (fuzz ? 96 : hard ? 74 : tape ? 28 : 50) / rate);
  const lp = 1 - Math.exp(-tau * (fuzz ? 4850 : hard ? 6500 : tape ? 9200 : 7800) / rate);
  const dc = 1 - Math.exp(-tau * 18 / rate);
  let bass = 0, air = 0, offset = 0, last = 0, lastArea = 0;
  const slope = x => x < 0 && !tape && !hard ? (fuzz ? .68 : 1.65) : 1;
  function area(x) {
    const a = Math.abs(x);
    if (hard) return a > 1 ? a - .5 : .5*a*a;
    const k = slope(x);
    return (Math.sqrt(1+k*k*x*x)-1)/(k*k);
  }
  return (x, amount) => {
    bass += hp * (x-bass);
    const u = (x-bass) * (tape ? 1.6+amount*2.5 : fuzz ? 14+amount*58 : hard ? 4+amount*15 : 2+amount*6);
    const nextArea = area(u);
    const v = Math.abs(u-last)>1e-6 ? (nextArea-lastArea)/(u-last)
      : hard ? Math.max(-1,Math.min(1,u)) : u / Math.sqrt(1+(slope(u)*u)**2);
    last = u;
    lastArea = nextArea;
    offset += dc*(v-offset);
    air += lp*(v-offset-air);
    // Keep bass note fundamentals and a little of the dry transient.
    return bass + air * (tape ? .65 : fuzz ? .42 : hard ? .55 : .62);
  };
}

export function processInsert(channels, track, lane, rate) {
  if (!hasInsert(track)) return channels;
  const color = track.driveMode && track.driveMode !== 'classic';
  const punch = track.punch || 0;
  if(hasChannelStrip(track))processChannel(channels,track,rate,reference);
  if(!color&&!punch)return channels;
  const referenceGain = color ? reference(channels,rate) : 1;
  const units = channels.map(()=>color ? circuit(track.driveMode,rate) : null);
  const ramps = (lane.automation ?? []).filter(a=>a.param === 'drive');
  const fast = 1 - Math.exp(-1/(.0018*rate)), slow = 1 - Math.exp(-1/(.035*rate));
  const [l,r] = channels;
  let a=0,b=0,index=0, base=track.drive || track.params?.drive || 0, mix=base;
  for (let i=0;i<l.length;i++) {
    const x=l[i], y=r ? r[i] : x;
    let accent=1;
    if (punch) {
      const level=Math.max(Math.abs(x), Math.abs(y));
      a+=fast*(level-a);
      b+=slow*(level-b);
      accent+=punch*Math.min(1.65,Math.max(0,(a-b)/(b+.0002)))*.78;
    }
    if (color) {
      const t=i/rate;
      while (index < ramps.length && ramps[index].end.sec<=t) base=ramps[index++].to;
      const ramp=ramps[index];
      const goal=!ramp || t<ramp.start.sec ? base :
        ramp.from+(ramp.to-ramp.from)*(t-ramp.start.sec)/(ramp.end.sec-ramp.start.sec);
      mix=i ? mix+fast*(goal-mix) : goal;
      const wet=mix*.91;
      l[i]=accent*(x*(1-wet)+wet*referenceGain*units[0](x/referenceGain,mix));
      if (r) r[i]=accent*(y*(1-wet)+wet*referenceGain*units[1](y/referenceGain,mix));
    } else {
      l[i]=accent*x;
      if (r) r[i]=accent*y;
    }
  }
  return channels;
}
