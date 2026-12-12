// Additional sampled articulations. Their MIDI addresses stay those of the
// original GM patches so custom SoundFonts, MIDI and legacy scores still work.
export const sessionBank = Object.freeze({
  sf2_drums_room:'rust', sf2_drums_brush:'brush',
  dist_guitar:'stack', jazz_guitar:'jazz', muted_guitar:'mute',
  clean_guitar:'green', overdrive_guitar:'amp', funk_guitar:'snap', finger_bass:'blue',
});
export const isSessionDrum = k => k==='rust' || k==='brush';
const common = {35:36,36:36,37:37,38:38,40:40,41:41,42:42,43:41,44:44,45:45,46:46,47:45,48:48,49:49,50:48,51:51,57:49,59:51};
const brush = {...common,35:35,55:55};
const rust = {...common,52:52,53:53};
export const sessionPad = (kit,pitch) => (kit==='rust'?rust:brush)[pitch];
export function articulation(patch, note) {
  if (patch==='blue') {
    if (note.velocity<.37) return 'ghost';
    if (note.end.sec-note.sec<.177) return 'pluck';
  }
  if (patch==='amp'||patch==='stack'||patch==='jazz') return 'green';
  if (patch==='mute') return 'snap';
  if (patch==='snap' && note.end.sec-note.sec>.28) return 'green';
  return patch;
}
export function sessionLayer(kind, root, velocity) {
  if (['snap','ghost','pluck'].includes(kind)) return 1;
  return velocity<.54 ? 1 : velocity<.805 ? 2 : 3;
}
const padGain = {35:1.06,36:1.18,37:.49,38:.78,40:.73,41:.73,42:.29,44:.25,45:.65,46:.32,48:.65,49:.33,51:.34,52:.32,53:.4,55:.33};
const roomOffset={36:3.2,37:1.2,38:4.7,40:1.5,42:4.3,44:2,41:1.2,45:1.5,46:.5,48:1.5,49:7.6,51:4.3,52:3,53:2.8};
const brushOffset={36:3.2,37:-1,38:1.8,40:-8,42:-.5,46:-1.3,49:2.6};
export const sessionGain = (kit,pitch) => padGain[pitch] * 10**(((kit==='brush'?brushOffset:roomOffset)[pitch]??0)/20);
// A pair of cabinet poles after a biased soft knee. Keep the low shelf out
// of the nonlinear part to leave room for kick and bass. Runs before inserts.
export function amplifier(channels,rate,patch='amp') {
  if (patch==='stack') return cabinet(channels,rate);
  if (patch==='jazz') {
    for(const pcm of channels){
      let low=0;
      const pole=1-Math.exp(-2*Math.PI*1720/rate);
      for(let i=0;i<pcm.length;i++){
        low+=pole*(pcm[i]-low);
        pcm[i]=1.15*low/Math.sqrt(1+low*low*3);
      }
    }
    return;
  }
  const coeff=f=>1-Math.exp(-2*Math.PI*f/rate);
  const cLow=coeff(116), cMid=coeff(790), cAir=coeff(4900), cDC=coeff(44);
  for (const x of channels) {
    let low=0,mid=0,cone=0,high=0,previous=.12,dc=previous/Math.sqrt(1+previous*previous);
    for(let i=0;i<x.length;i++) {
      low+=cLow*(x[i]-low);
      const hp=x[i]-low;
      mid+=cMid*(hp-mid);
      const input=(hp+.75*mid)*10.4+.12;
      const area=Math.sqrt(1+input*input);
      // First-order antiderivative of x/sqrt(1+x²).
      const out=(input+previous)/(area+Math.sqrt(1+previous*previous));
      previous=input;
      dc+=cDC*(out-dc);
      cone+=cAir*(out-dc-cone);
      high+=cAir*(cone-high);
      x[i]=high*.236+hp*.12;
    }
  }
}

// Cascaded preamp with a bass cut before clipping and a driven cabinet.
// Average each transfer over the last input interval to tame aliasing.
function cabinet(channels,rate) {
  const pole=f=>1-Math.exp(-2*Math.PI*f/rate);
  const highpass=pole(132), lowpass=pole(4600), cone=pole(2630);
  const dc=pole(36), bass=pole(276), edge=pole(1380);
  for (const pcm of channels) {
    let low=0, block=0, a=0, b=0, mid=0, top=0, air=0, body=0;
    let prev=.098, prev2=0, sag=0;
    const bias=prev/Math.sqrt(1+prev*prev);
    for(let i=0;i<pcm.length;i++){
      low+=highpass*(pcm[i]-low);
      const pick=pcm[i]-low;
      mid+=edge*(pick-mid);
      const x=(pick+.51*mid)*13.8+.098;
      const valve=(x+prev)/(Math.sqrt(1+x*x)+Math.sqrt(1+prev*prev))-bias;
      prev=x;
      block+=dc*(valve-block);
      const u=(valve-block)*2.85;
      const power=(u+prev2)/(Math.sqrt(1+u*u)+Math.sqrt(1+prev2*prev2));
      prev2=u;
      sag+=(power*power-sag)*(.001*48000/rate);
      a+=lowpass*(power-a);
      b+=lowpass*(a-b);
      body+=bass*(b-body);
      top+=cone*(b-top);
      air+=cone*(top-air);
      pcm[i]=(.169*(.5*air+.76*b+.33*body)+.126*pick)/(1+.35*sag);
    }
  }
}
