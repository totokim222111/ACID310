// Instruments with a recorded articulation layer. Preserve the original GM
// address and routing for MIDI, legacy files, and user-provided SoundFonts.
import { sessionBank, sessionGain, isSessionDrum, sessionPad, sessionLayer, articulation, amplifier } from './session-bank.js';
import { ensembleBank, ensemblePatch, combinedIndex, ensembleVoices, playEnsemble } from './ensemble.js';
import { keyboardBank, studioKeys, keyVoices, playKey, tineAmp } from './keys.js';
import { hallBus } from './hall.js';
import {mixStereoTrack} from './vocal-mixer.js';

const base = '/v4/vendor/recordings/';
const banks = new Map();
let manifest, extension, orchestra, keyboards, percussion;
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
    const left=buf.getChannelData(0);
    return [left,buf.numberOfChannels>1 ? buf.getChannelData(1) : left];
  })();
  banks.set(layer,p);
  try {
    const result=await p;
    p.bytes=result[0].byteLength+(result[1]===result[0]?0:result[1].byteLength);
    let total=0;
    for(const v of banks.values()) total+=v.bytes??0;
    // Keep the decoded LRU bounded even with long room-mic releases.
    while(total>165*1024**2 && banks.size>1) {
      const k=banks.keys().next().value;
      total-=banks.get(k).bytes??0;
      banks.delete(k);
    }
    return result;
  } catch (e) {banks.delete(layer);throw e;}
}

const names = {
  ...keyboardBank, timpani:'timp', acoustic_bass:'upright', harp:'harp', vibraphone:'vibes', glockenspiel:'bell',
  violin:'violin', viola:'viola', cello:'cello', strings:'bow', slow_strings:'bow',
  flute:'flute', oboe:'oboe', french_horn:'horn', trumpet:'tpt', trombone:'tbn', tenor_sax:'sax',
  sf2_drums_standard:'kit', sf2_drums_jazz:'kit', ...sessionBank, ...ensembleBank,
};
export const recordedPresets = Object.keys(names);
// Reference phrase at -8 dB, then a second passage with changed pitches,
// rhythms and velocities. See scripts/measure-recordings.py. These trims are
// in place of GM calibration, never in series with it.
export const recordingTrim = Object.freeze({
  timpani:1.1, grand_piano:1.6, bright_piano:1.6, rhodes:-.65, chorus_rhodes:-1, nylon_guitar:.65, steel_guitar:.1,
  felt_piano:2.6, tape_keys:1.45, dist_guitar:-3.4, muted_guitar:1.1, jazz_guitar:1.4, glockenspiel:3.2, vibraphone:-2.9, acoustic_bass:1.7,
  violin:5.5, viola:1.65, cello:1.4, harp:.4, strings:3.2, slow_strings:3.05,
  trumpet:1.6, trombone:.25, french_horn:.4, tenor_sax:2.65, oboe:4.8, flute:4.35,
  muted_trumpet:2.2, baritone_sax:2.15, brass_section:2.75, pizzicato:4.9, tremolo_strings:3.2,
  sf2_drums_standard:3, sf2_drums_jazz:3,
  sf2_drums_room:3, sf2_drums_brush:3, clean_guitar:.5, overdrive_guitar:-3.6, funk_guitar:.7, finger_bass:.1,
});
// Corrections on top of the kit trim. Leave transient headroom on the kick.
const padOffset = {37:1,38:1,42:-1,46:-1,48:1,49:1.5,51:-2,70:4};
const toms = [41,43,45,47,48,50];
const drumMap = {35:36,36:36,37:37,38:38,40:38,42:42,44:42,46:46,49:49,51:51,70:70};
const hands = new Set([39,54,60,61,62,63,64]);
const drums = n => toms.includes(n) ? 48 : drumMap[n];
const gains = {36:1.32,37:.48,38:.66,42:.33,46:.31,48:.63,49:.31,51:.39,70:.21,
  39:.71,54:.265,60:.52,61:.56,62:.51,63:.58,64:.66};
const levels = {timp:1.26,violin:.65,cello:.81,viola:.71,flute:.70,oboe:.60,horn:.78,harp:.90,
  sax:.71,tpt:.59,tbn:.76,saxr:.78,tptr:.66,tbnr:.78,upright:1.48,bell:.45,vibes:.83};
Object.assign(levels,{green:.85,snap:.94,blue:1.35,pluck:.98,ghost:.73});
const warm = ['violin','cello','viola','sax','horn','tpt','tbn','oboe','flute'];

export function recordedPart(song, track, custom=false) {
  if (!song.master.recordings) return false;
  if (track.engine==='studio') return Object.hasOwn(studioKeys,track.preset);
  return !custom && track.engine === 'sf2' && Object.hasOwn(names,track.preset);
}

// Unmapped percussion remains on the factory kit. Filter events, not tracks,
// so e.g. a cowbell hit on the same lane is neither doubled nor lost.
export function splitPerformance(song,timeline,custom) {
  const parts=[], tracks=[], lanes=timeline.tracks.slice();
  for (const t of song.tracks) {
    if (!recordedPart(song,t,custom)) {tracks.push(t);continue;}
    const index=lanes.findIndex(l=>l.id===t.id), lane=lanes[index];
    const patch=t.engine==='studio'?studioKeys[t.preset]:names[t.preset];
    const pad=pitch=>hands.has(pitch) || pitch===70 ||
      (isSessionDrum(patch)?sessionPad(patch,pitch):drums(pitch));
    const notes=patch==='kit'||isSessionDrum(patch)?lane.notes.filter(n=>pad(n.pitch)):lane.notes;
    if (notes.length) parts.push({track:t,patch,lane:{...lane,notes}});
    if (notes.length!==lane.notes.length || !notes.length) {
      tracks.push(t);
      lanes[index]={...lane,notes:lane.notes.filter(n=>!pad(n.pitch))};
    }
  }
  return {parts,rest:{...song,tracks},timeline:{...timeline,tracks:lanes}};
}

function pick(entries,note,kind,sequence) {
  const kit=isSessionDrum(kind);
  const key=kind==='kit'?drums(note.pitch):kit?sessionPad(kind,note.pitch):note.pitch;
  const f=note.velocity;
  const wanted=kind==='hands'?(key===54||key===62?(f<.68?1:2):key===64?Math.ceil(f*4):f<.52?1:f<.8?2:3):
    kind==='timp'?(f<.5?1:f<.78?2:3):
    kit || ['green','snap','blue','pluck','ghost'].includes(kind) ? sessionLayer(kind,key,f) :
    kind==='kit'?(key===38?(f<.68?3:5):key===42?(f<.58?3:4):1):
    kind==='cello'||kind==='upright'?(f<.68?1:3):f<.67?1:2;
  let best=Infinity, choice;
  for (const entry of entries) {
    const [root,layer,rr]=entry;
    const cost=Math.abs(root-key)*20+Math.abs(layer-wanted)+(rr===sequence%(kit?3:kind==='hands'&&key===39?6:2)+1?0:.1);
    if (cost<best) {best=cost;choice=entry;}
  }
  return choice;
}
function voice(a,b,left,right,zone,note,kind,rate,order,stop,blend) {
  const [root,,, ,offset,size]=zone;
  if (!a || !b || offset+size>a.length+2) throw Error('손상된 녹음 구간입니다. '+kind);
  const pitch=note.pitch, liveKit=isSessionDrum(kind), kit=kind==='kit'||liveKit||kind==='hands';
  const held=warm.includes(kind), pluck=kind==='vibes'||kind==='bell'||kind==='harp';
  const len=note.end.sec-note.sec;
  const jitter=Math.sin(7.293*order+pitch*6.71);
  const v=note.velocity;
  const isBass=['upright','blue','pluck','ghost'].includes(kind);
  const gain = (liveKit?sessionGain(kind,root):kit?gains[root]:levels[kind]??.8)*v**(kit?1.16:1.26)*blend*(1+jitter*.033);
  const semis=liveKit?(toms.includes(pitch)?pitch-root:0):kit?(root===48?pitch-48:root===36?2:0):pitch-root;
  const speed=2**((semis+(zone[7]??0)/100+jitter*(held?.032:kit?.08:.005))/12)*48000/rate;
  const leadIn=zone[6]!==undefined?zone[6]/(speed*rate):liveKit?.005:held?Math.min(.065,len*.24):kit?.006:kind.endsWith('r')?.029:.008;
  const first=Math.max(0,Math.round((note.sec-leadIn)*rate));
  const off=(kit && !(kind==='brush' && root===40) ? stop : note.end.sec)*rate-first;
  const release=kind==='timp'?.71:kind==='snap'?.058:kind==='green'?.11:kit?.032:kind==='harp'?.62:pluck?.36:held?.23:isBass?.117:.165;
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
    if (liveKit && (root===36 || root===38 || root===40)) {
      // Round only close-mic peaks, before the fader, leaving ghost hits intact.
      const a=x*env, b=y*env;
      left[first+i]+=a/Math.sqrt(1+.86*a*a);
      right[first+i]+=b/Math.sqrt(1+.86*b*b);
    } else {
      left[first+i]+=x*env;
      right[first+i]+=y*env;
    }
  }
}

export async function playRecordings(parts,song,timeline,rate,output) {
  if (!parts.length) return output;
  manifest ??= get('index.json').then(r=>r.json()).catch(e=>{manifest=null;throw e;});
  let map=await manifest;
  const frames=Math.ceil(timeline.durationSec*rate);
  if (parts.some(p=>Object.hasOwn(sessionBank,p.track.preset))) {
    extension ??= get('session-1.json').then(r=>r.json()).catch(e=>{extension=null;throw e;});
    map={...map,...await extension};
  }
  if(parts.some(p=>ensemblePatch(p.patch))){
    orchestra??=get('ensemble-1.json').then(r=>r.json()).catch(e=>{orchestra=null;throw e;});
    map=combinedIndex(map,await orchestra);
  }
  if (parts.some(({patch,lane})=>patch==='timp'||(patch==='kit'||isSessionDrum(patch))&&lane.notes.some(n=>hands.has(n.pitch)))) {
    percussion??=get('hits-1.json').then(r=>r.json()).catch(e=>{percussion=null;throw e;});
    map={...map,...await percussion};
  }
  const sampledKeys=p=>Object.hasOwn(keyboardBank,p) || Object.hasOwn(studioKeys,p);
  if(parts.some(p=>sampledKeys(p.track.preset))){
    keyboards??=get('keys-1.json').then(r=>r.json()).catch(e=>{keyboards=null;throw e;});
    map={...map,...await keyboards};
  }
  const pair=()=>[new Float32Array(frames),new Float32Array(frames)];
  const bus=output??pair(), dry=pair();
  const hall=hallBus(song.reverb,rate);

  for(const {track,patch,lane} of parts) {
    const busGain=track.engine==='studio'?1:10**(song.master.sf2Gain/20);
    const trim=song.master.balance?10**(recordingTrim[track.preset]/20):1;
    const jobs=new Map(), counts=new Map();
    const sampled=Object.hasOwn(sessionBank,track.preset);
    const live=ensemblePatch(patch);
    const keyboard=sampledKeys(track.preset);
    const guitarAmp=patch==='amp'||patch==='stack'||patch==='jazz';
    let choke=Infinity;
    if (keyboard) {
      for(const voice of keyVoices(map,track.preset,lane.notes)){
        const key=voice.zone[3];
        if(!jobs.has(key))jobs.set(key,[]);
        jobs.get(key).push([rate,voice]);
      }
    } else for(let i=lane.notes.length-1;i>=0;i--) {
      const n=lane.notes[i], seq=counts.get(n.pitch)??0;
      const drum=patch==='kit'||isSessionDrum(patch);
      const kind=drum&&hands.has(n.pitch)?'hands':drum&&n.pitch===70?'kit':
        sampled ? articulation(patch,n) : patch;
      counts.set(n.pitch,seq+1);
      if(live){
        for(const {kind,zone,amp,player} of ensembleVoices(map,patch,n,seq,lane.notes[i-1],lane.notes[i+1],track.preset==='slow_strings')){
          const key=zone[3];
          if(!jobs.has(key))jobs.set(key,[]);
          jobs.get(key).push([zone,n,kind,rate,i,trim*amp,player]);
        }
        continue;
      }
      const zone=pick(map[kind],n,kind,seq);
      // Short bow strokes need extra attack. Keep the long-note calibration.
      const bow=patch==='bow'?.8+.29*Math.min(1,Math.max(0,(.43-(n.end.sec-n.sec))/.25)):1;
      const key=zone[3];
      if(!jobs.has(key))jobs.set(key,[]);
      const hat=(kind==='kit'||isSessionDrum(kind))&&[42,44,46].includes(zone[0]);
      const offset=kind==='kit'&&song.master.balance ? (padOffset[zone[0]]??0) : 0;
      jobs.get(key).push([zone,n,kind,rate,i,hat?choke:Infinity,(guitarAmp?1:trim)*bow*10**(offset/20)]);
      if(hat)choke=n.sec;
    }
    dry[0].fill(0);dry[1].fill(0);
    for(const [key,voices] of jobs) {
      const src=await load(key);
      const perform=keyboard?playKey:live?playEnsemble:voice;
      for (const args of voices)perform(...src,...dry,...args);
    }
    if (guitarAmp) amplifier(dry,rate,patch);
    if (patch==='tines') tineAmp(dry,rate,track.preset);
    const post=busGain*(guitarAmp||keyboard?trim:1);
    if (post!==1) for(const channel of dry) for(let i=0;i<frames;i++) channel[i]*=post;
    mixStereoTrack(dry,bus,track,lane,song,timeline,rate,hall);
  }
  hall?.finish(bus);
  return bus;
}
