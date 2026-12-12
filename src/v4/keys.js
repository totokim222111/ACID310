// Written pitches and MIDI gates remain authoritative. Map them to individual
// attacks, a moving damper and, on the acoustic pianos, key and string releases.
export const keyboardBank = Object.freeze({
  grand_piano:'concert', bright_piano:'soft', rhodes:'tines', chorus_rhodes:'tines',
  nylon_guitar:'nylon', steel_guitar:'steel',
});
export const studioKeys = Object.freeze({felt_piano:'soft', tape_keys:'tines'});
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const frac = x => x-Math.floor(x);
const tau = 2*Math.PI;

function nearest(pool, pitch) {
  let best = Infinity, choices = [];
  for (const zone of pool) {
    const distance = Math.abs(zone[0]-pitch);
    if (distance < best) {
      choices = [];
      best = distance;
    }
    if (distance === best) choices.push(zone);
  }
  return choices;
}

// A narrow equal-power transition avoids a step at a velocity boundary.
// Keep most attacks on a single recording. Missing high-register tine layers
// are interpolated only between samples of the same key, never across octaves.
function touch(zones, requested) {
  const upper = zones.findIndex(z => z[1] >= requested);
  if (upper <= 0) return [[upper < 0 ? zones.at(-1) : zones[0], 1]];
  const a=zones[upper-1], b=zones[upper];
  const t=clamp(((requested-a[1])/(b[1]-a[1])-.27)/.46,0,1);
  if (!t || t===1) return [[t ? b : a, 1]];
  return [[a, Math.cos(t*Math.PI/2)], [b, Math.sin(t*Math.PI/2)]];
}

export function keyVoices(index, preset, notes) {
  const kind=keyboardBank[preset] ?? studioKeys[preset];
  const piano=kind==='concert' || kind==='soft', tine=kind==='tines';
  const felt=preset==='felt_piano', tape=preset==='tape_keys';
  const pool=new Map(), next=new Map(), voices=[];
  const layers=(name,pitch)=>{
    const key=name+'-'+pitch;
    if (!pool.has(key)) pool.set(key,nearest(index[name],pitch));
    return pool.get(key);
  };
  const attacks=notes.map(n=>{
    const previous=next.get(n.pitch);
    next.set(n.pitch,n.sec);
    return previous===undefined ? 0 : n.sec-previous;
  });
  next.clear();
  for (let i=notes.length-1;i>=0;i--) {
    const n=notes[i], pitch=n.pitch, v=n.velocity, start=n.sec, gap=attacks[i];
    const again=next.get(pitch) ?? Infinity;
    next.set(pitch,start);
    const end=Math.min(n.end.sec,again);
    if (end<=start) continue;
    const held=end-start, damp=again-end;
    // Re-striking a vibrating string leaves a short overlap with the old
    // sound. A repeated attack has a subtly different hardness and phase.
    const repeated=gap>0 && gap<.62;
    const motion=Math.sin(31.17*pitch+13.83*start+3.11*i);
    const strike=clamp(v+(repeated?.047:.009)*motion,0,1);
    let picked=layers(kind,pitch);
    const roots=[...new Set(picked.map(z=>z[0]))];
    const root=roots[+(roots.length>1 && repeated && motion>0)];
    picked=picked.filter(z=>z[0]===root);
    const strings=[...new Set(picked.map(z=>z[2]))];
    const string=strings[+(strings.length>1 && (repeated ? motion>0 : v>.71))];
    picked=picked.filter(z=>z[2]===string).sort((a,b)=>a[1]-b[1]);
    const layer=kind==='concert'? .44+15.56*strike**1.24 : felt?.72+2.36*strike :
      kind==='soft'?1.25+3.13*strike : tine?(tape?.16+4.85*strike**1.76:.56+4.64*strike**1.27) :
      kind==='nylon'? .15+2.98*strike**1.63 : .16+2.97*strike**1.28;
    const duration=piano ? (pitch>88 ? 1.48 : .38+.29*clamp((72-pitch)/34,0,1)+.19*Math.min(1,held)) :
      tine ? (tape?.42:.31) : .128+.24*Math.min(1,held);
    const tail=Math.min(duration, damp+.047);
    const level=(piano?1.01:tine?.91:1.04)*v**(piano?1.51:tine?1.44:1.31)*(1+motion*.025);
    const cutoff=felt?1080+v*v*3430 : tape?1750+v*v*3420 : 13600+v*4400;
    const detune=motion*(repeated?1.54:.31);
    for (const [zone,weight] of touch(picked,layer)) {
      voices.push({zone,start,end,tail,pitch,cutoff,detune,level:level*weight,spread:kind==='soft'?.30:0});
    }
    if (piano && damp>.047 && pitch<=88) {
      const release=(.65+.35*v)*Math.exp(-held*.72);
      // The mechanical key lift is separate from the pitched string decay.
      // Don't stack key thumps on rapid repeated notes.
      if (held>.083) voices.push({zone:layers('keyup',pitch)[0],start:end,end:end+.33,tail:.12,
        pitch,level:release*(felt?.022:.012),cutoff:4300,detune:0});
      if (kind==='concert' && v>.32) voices.push({zone:layers('stringsym',pitch)[0],start:end,
        end:end+.035,tail:Math.min(1.07,damp+.05),pitch,level:level*release*.081,cutoff:8200,detune:0});
    }
  }
  return voices;
}

export function playKey(a,b,left,right,rate,voice) {
  const {zone,start,end,tail,pitch,level,cutoff,detune,spread}=voice;
  const [root,,,,offset,size,lead,cents]=zone;
  if (!a || !b || offset+size>Math.min(a.length,b.length)+2) throw Error('건반·기타 녹음 구간을 확인하세요.');
  const speed=48000/rate * 2**((100*(pitch-root)+cents+detune)/1200);
  const first=Math.max(0,Math.round(start*rate-lead/speed));
  const off=end*rate-first, release=tail*rate;
  const length=Math.min(left.length-first,Math.ceil(off+release),Math.floor((size-3)/speed));
  const alpha=1-Math.exp(-tau*Math.min(.46,cutoff/rate));
  const pan=spread?spread*clamp((pitch-60)/33,-1,1):0;
  const gl=level*Math.sqrt(1-pan), gr=level*Math.sqrt(1+pan);
  let x=0,y=0,pos=0;
  for (let i=0; i<length; i++,pos+=speed) {
    const j=offset+Math.floor(pos), t=frac(pos);
    const fade=i<=off?1:1-(i-off)/release;
    const env=fade*fade;
    // A damper takes the high partials first.
    const c=alpha*(.14+.86*env);
    x+=c*(a[j]+(a[j+1]-a[j])*t-x);
    y+=c*(b[j]+(b[j+1]-b[j])*t-y);
    left[first+i]+=x*gl*env;
    right[first+i]+=y*gr*env;
  }
}

export function tineAmp(channels,rate,preset) {
  // The stereo motion is a single circuit shared by all notes of a chord.
  const tape=preset==='tape_keys', chorus=preset==='chorus_rhodes';
  const step=tau*(tape?4.36:chorus?.64:3.82)/rate;
  const depth=tape?.21:chorus?.032:.038;
  for (const [ch,pcm] of channels.entries()) {
    const sign=ch?1:-1, delay=chorus?new Float32Array(Math.ceil(.028*rate)):null;
    const reel=tape?new Float32Array(Math.ceil(.012*rate)):null;
    let body=0;
    const c=1-Math.exp(-tau*(tape?680:420)/rate);
    for (let i=0;i<pcm.length;i++) {
      body+=c*(pcm[i]-body);
      const input=pcm[i]+(tape?.27:.12)*body;
      let driven=input/Math.sqrt(1+input*input*(tape?4.72:.88));
      if (tape) {
        // Shared capstan drift with a smaller, faster flutter component.
        // Fractional reads keep the attack intact, including at 44.1 kHz.
        reel[i%reel.length]=driven;
        const t=tau*i/rate;
        const pos=i+reel.length-rate*(.0035+.00078*Math.sin(.68*t)+.000073*Math.sin(5.47*t+.3*sign));
        const k=Math.floor(pos);
        driven=(1-frac(pos))*reel[k%reel.length]+frac(pos)*reel[(k+1)%reel.length];
      }
      const vibrato=sign*Math.sin(step*i);
      let out=driven*(1+depth*vibrato);
      if (chorus) {
        delay[i%delay.length]=driven;
        const pos=i+delay.length-rate*(.016+.0031*vibrato), j=Math.floor(pos);
        out+=.32*((1-frac(pos))*delay[j%delay.length]+frac(pos)*delay[(j+1)%delay.length]);
      }
      pcm[i]=out;
    }
  }
}
