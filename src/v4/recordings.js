// Instruments with a recorded articulation layer. Preserve the original GM
// address and routing for MIDI, legacy files, and user-provided SoundFonts.
import {mixStereoTrack} from './vocal-mixer.js';

const base = '/v4/vendor/recordings/';
const banks = new Map();
let manifest;
async function get(url) {
  const r = await fetch(base + url);
  if (!r.ok) throw Error('녹음 라이브러리를 읽을 수 없습니다. ' + url);
  return r;
}
async function load(layer) {
  if (banks.has(layer)) {
    const entry = banks.get(layer);
    banks.delete(layer);
    banks.set(layer, entry);
    return entry;
  }
  const p = (async () => {
    const bytes = await (await get(layer + '.ogg')).arrayBuffer();
    const buf = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes);
    return [buf.getChannelData(0),buf.getChannelData(1)];
  })();
  banks.set(layer,p);
  // At most about 165 MiB decoded between projects.
  if (banks.size > 5) banks.delete(banks.keys().next().value);
  try {return await p;} catch (e) {banks.delete(layer);throw e;}
}

const names = {
  grand_piano:'piano', acoustic_bass:'upright', harp:'harp', vibraphone:'vibes', glockenspiel:'bell',
  violin:'violin', viola:'viola', cello:'cello', strings:'bow', slow_strings:'bow',
  flute:'flute', oboe:'oboe', french_horn:'horn', trumpet:'tpt', trombone:'tbn', tenor_sax:'sax',
  sf2_drums_standard:'kit', sf2_drums_jazz:'kit',
};
export const recordedPresets = Object.keys(names);
// Reference phrase at -8 dB, then a second passage with changed pitches,
// rhythms and velocities. See scripts/measure-recordings.py. These trims are
// in place of GM calibration, never in series with it.
export const recordingTrim = Object.freeze({
  grand_piano:1.6, glockenspiel:3.2, vibraphone:-2.9, acoustic_bass:1.7,
  violin:5.3, viola:2, cello:1.8, harp:.4, strings:4, slow_strings:4,
  trumpet:1.9, trombone:1, french_horn:.4, tenor_sax:2.6, oboe:4.8, flute:4.6,
  sf2_drums_standard:3, sf2_drums_jazz:3,
});
// Corrections on top of the kit trim. Leave transient headroom on the kick.
const padOffset = {37:1,38:1,42:-1,46:-1,48:1,49:1.5,51:-2,70:4};
const toms = [41,43,45,47,48,50];
const drumMap = {35:36,36:36,37:37,38:38,40:38,42:42,44:42,46:46,49:49,51:51,70:70};
const drums = n => toms.includes(n) ? 48 : drumMap[n];
const gains = {36:1.32,37:.48,38:.66,42:.33,46:.31,48:.63,49:.31,51:.39,70:.21};
const levels = {piano:.89,violin:.65,cello:.81,viola:.71,flute:.70,oboe:.60,horn:.78,harp:.90,
  sax:.71,tpt:.59,tbn:.76,saxr:.78,tptr:.66,tbnr:.78,upright:1.48,bell:.45,vibes:.83};
const warm = ['violin','cello','viola','sax','horn','tpt','tbn','oboe','flute'];
function sound(patch,pitch,duration) {
  if (patch === 'bow') return pitch < 52 ? 'cello' : pitch < 65 ? 'viola' : 'violin';
  return duration < .235 && ['sax','tpt','tbn'].includes(patch) ? patch+'r' : patch;
}

export function recordedPart(song, track, custom=false) {
  return !custom && song.master.recordings && track.engine === 'sf2' && Object.hasOwn(names,track.preset);
}

// Unmapped percussion remains on the factory kit. Filter events, not tracks,
// so e.g. a conga hit on the same lane is neither doubled nor lost.
export function splitPerformance(song,timeline,custom) {
  const parts=[], tracks=[], lanes=timeline.tracks.slice();
  for (const t of song.tracks) {
    if (!recordedPart(song,t,custom)) {tracks.push(t);continue;}
    const index=lanes.findIndex(l=>l.id===t.id), lane=lanes[index];
    const patch=names[t.preset];
    const notes=patch==='kit'?lane.notes.filter(n=>drums(n.pitch)):lane.notes;
    if (notes.length) parts.push({track:t,patch,lane:{...lane,notes}});
    if (notes.length!==lane.notes.length || !notes.length) {
      tracks.push(t);
      lanes[index]={...lane,notes:lane.notes.filter(n=>!drums(n.pitch))};
    }
  }
  return {parts,rest:{...song,tracks},timeline:{...timeline,tracks:lanes}};
}

function pick(entries,note,kind,sequence) {
  const key=kind==='kit'?drums(note.pitch):note.pitch;
  const f=note.velocity;
  const wanted=kind==='piano'?(f<.55?4:f<.825?10:15):
    kind==='kit'?(key===38?(f<.68?3:5):key===42?(f<.58?3:4):1):
    kind==='cello'||kind==='upright'?(f<.68?1:3):f<.67?1:2;
  let best=Infinity, choice;
  for (const entry of entries) {
    const [root,layer,rr]=entry;
    const cost=Math.abs(root-key)*20+Math.abs(layer-wanted)+(rr===sequence%2+1?0:.1);
    if (cost<best) {best=cost;choice=entry;}
  }
  return choice;
}
function voice(a,b,left,right,zone,note,kind,rate,order,stop,blend) {
  const [root,,, ,offset,size]=zone;
  if (!a || !b || offset+size>a.length+2) throw Error('손상된 녹음 구간입니다. '+kind);
  const pitch=note.pitch, kit=kind==='kit';
  const held=warm.includes(kind), pluck=kind==='piano'||kind==='vibes'||kind==='bell'||kind==='harp';
  const len=note.end.sec-note.sec;
  const jitter=Math.sin(7.293*order+pitch*6.71);
  const v=note.velocity;
  const isBass=kind==='upright';
  const gain=(kit?gains[root]:levels[kind]??.8)*v**(kit?1.16:1.26)*blend*(1+jitter*.033);
  const semis=kit?(root===48?pitch-48:root===36?2:0):pitch-root;
  const speed=2**((semis+jitter*(held?.032:kit?.08:.005))/12)*48000/rate;
  const leadIn=held?Math.min(.065,len*.24):kit?.006:kind.endsWith('r')?.029:.008;
  const first=Math.max(0,Math.round((note.sec-leadIn)*rate));
  const off=(kit ? stop : note.end.sec)*rate-first;
  const release=kit?.032:kind==='piano'?.39:kind==='harp'?.62:pluck?.36:held?.23:isBass?.117:.165;
  const dur=Math.min(left.length-first,Math.ceil(off+release*rate));
  const tail=release*rate;
  // Loop only the sustained portion of a bowed or blown note with a long,
  // equal-power splice. Plucks and unpitched sounds decay at their own rate.
  const loop=held&&size>48000*.6;
  const period=Math.floor(size*.43), cross=Math.floor(size*.112), exit=Math.floor(size*.85);
  const cutoff=kit?(root===36?3600:root===42||root===46?12000:14500):
    isBass?4100:3200+v*v*12200;
  const alpha=1-Math.exp(-Math.min(.44,cutoff/rate)*Math.PI*2);
  let x=0,y=0,pos=0;
  // The original recorded attack provides the transient and fine pitch motion.
  for(let i=0;i<dur;i++,pos+=speed) {
    if(loop&&pos>=exit)pos-=period;
    if(pos>=size-3)break;
    let j=Math.floor(pos)+offset;
    const t=pos-Math.floor(pos);
    let l=a[j]+(a[j+1]-a[j])*t,r=b[j]+(b[j+1]-b[j])*t;
    if(loop&&pos>exit-cross) {
      const phase=(pos-exit+cross)/cross*Math.PI/2;
      j-=period;
      const cs=Math.cos(phase),sn=Math.sin(phase);
      l=cs*l+sn*(a[j]+(a[j+1]-a[j])*t);
      r=cs*r+sn*(b[j]+(b[j+1]-b[j])*t);
    }
    const u=Math.min(1,i/Math.max(1,off));
    const env=gain*(i>off?Math.max(0,1-(i-off)/tail)**2:1)*
      (held?.79+.21*Math.sin(Math.PI*u):1);
    const mid=(l+r)*.5,side=(l-r)*(isBass?.09:kit?.34:.43);
    x+=alpha*(mid+side-x);
    y+=alpha*(mid-side-y);
    left[first+i]+=x*env;
    right[first+i]+=y*env;
  }
}

export async function playRecordings(parts,song,timeline,rate,output) {
  if (!parts.length) return output;
  manifest ??= get('index.json').then(r=>r.json()).catch(e=>{manifest=null;throw e;});
  const map=await manifest,frames=Math.ceil(timeline.durationSec*rate);
  const pair=()=>[new Float32Array(frames),new Float32Array(frames)];
  const bus=output??pair(), dry=pair();

  for(const {track,patch,lane} of parts) {
    const busGain=10**((song.master.sf2Gain+(song.master.balance?recordingTrim[track.preset]:0))/20);
    const jobs=new Map(), counts=new Map();
    let choke=Infinity;
    for(let i=lane.notes.length-1;i>=0;i--) {
      const n=lane.notes[i], kind=sound(patch,n.pitch,n.end.sec-n.sec), seq=counts.get(n.pitch)??0;
      counts.set(n.pitch,seq+1);
      const zone=pick(map[kind],n,kind,seq);
      const key=zone[3];
      if(!jobs.has(key))jobs.set(key,[]);
      const hat=kind==='kit'&&[42,46].includes(zone[0]);
      const offset=kind==='kit'&&song.master.balance ? (padOffset[zone[0]]??0) : 0;
      jobs.get(key).push([zone,n,kind,rate,i,hat?choke:Infinity,busGain*(patch==='bow'?.8:1)*10**(offset/20)]);
      if(hat)choke=n.sec;
    }
    dry[0].fill(0);dry[1].fill(0);
    for(const [key,voices] of jobs) {
      const src=await load(key);
      for (const args of voices)voice(...src,...dry,...args);
    }
    mixStereoTrack(dry,bus,track,lane,song,timeline,rate);
  }
  return bus;
}
