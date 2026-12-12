import {modernTakes} from './modern-takes.js';
import {performanceBreaths,defaultInhale} from './breath.js';
// Every frozen take is keyed by its entire normalized vocal performance.
// Changes to recorded breath levels alone can be mixed inside reserved rests.
const takeLevels=new Map(modernTakes.map(([,,key,level])=>[key,level]));
export const takes=new Map([
  ...modernTakes.map(([key,name])=>[key,name]),
  ['535162498476116a74b4e1a75354ab8448c66fe4235860c94c16fab29e960d56','folded-moon-air'],
  ['3fd215dd90b39b31dc5cbe0343b349164a7ebc4d80c2213f830a0dc1071360c4','folded-harmony-air'],
  ['4a65d1912de2ff03f0de3dec547364f11ffb2417554c4684c308f2a2dd961a55','shallows-mist-air'],
  ['eb3abea4676c02b32b26052b2445063a564f78bf2e6a355847e1165d0a8ea3d3','blue-lead-air'],
  ['5125510a308e9a6142ff2ed198f8b187d6240821a6024d2a24bb05d8d13aec10','blue-harmony-air'],
  // Existing dry takes are still valid for scores that request their exact
  // timing and no audible breaths.
  ['aff872070c0745107551c2715944e5558b0a71bfaad07e268ec690d13336a47b','folded-moon'],
  ['7e02b6cbce0fdba1962dfed13046c72ff1f87d6a7cfc3f353b2b90381e790466','folded-harmony'],
  ['abd05b95df5cb44446300273612b9de17b3b6ddde521bb971a6faf75a0207189','shallows-mist'],
  ['aa8c59f046f82ba13707c5684d18ee65a4792925c368eaa628ba55f2b20777d4','blue-lead'],
  ['d3c378e9dab550fc38925edebbf9b2d9c7e5846f8573a6288f993e2bdee3f511','blue-harmony'],
]);
const cache=new Map();
export function performanceInput(track,lane,duration) {
  const {vibrato,breath,tone,formant,enunciation}=track.params;
  const diction=lane.notes.flatMap((n,i)=>n.phonemes?[[i,n.phonemes]]:[]);
  const inhales=performanceBreaths(track,lane);
  return {duration,vibrato,breath,tone,...(formant?{formant}:{}),
    ...(enunciation&&enunciation!==1?{enunciation}:{}),...(diction.length?{diction}:{}),...(inhales.length?{inhales}:{}),notes:lane.notes.map(n=>[
    +n.sec.toFixed(6),+n.end.sec.toFixed(6),n.pitch,+n.velocity.toFixed(6),n.lyric??'아',
  ])};
}
export async function takeKey(input) {
  // On an insecure LAN origin SubtleCrypto is unavailable. A hash miss
  // must never reuse a different performance or prevent local singing.
  if (!globalThis.crypto?.subtle) return null;
  const bytes=new TextEncoder().encode(JSON.stringify(input));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function findTake(input,track,lane,hash){
  if(!hash)return;
  // Changes to level, mode or suppression may reuse a recorded rest.
  // The lyric, note timing, phonemes and expression always have to match.
  if(takes.get(hash)?.endsWith('-air'))return {name:takes.get(hash)};
  const {inhales,...base}=input;
  const customLevel=takeLevels.get(await takeKey(base));
  for(const inhaleLevel of customLevel?[customLevel]:[defaultInhale,.14]){
    const original=performanceBreaths({params:{inhaleLevel}},{
      notes:lane.notes.map(n=>n.inhale?{...n,inhale:undefined}:n),
    });
    if(!original.length)continue;
    const {notes,...expression}=base;
    const key=await takeKey({...expression,inhales:original,notes});
    const name=takes.get(key);
    if(!name)continue;
    const want=new Map(input.inhales?.map(b=>[b[0],b]));
    const volumes=[];
    for(const [i,start,end,level] of original){
      const needed=want.get(i);
      if(!needed)volumes.push([start,end,0]);
      else if(needed[1]===start&&needed[2]===end){
        volumes.push([start,end,needed[3]/level]);
        want.delete(i);
      }
    }
    if(!want.size)return {name,volumes};
  }
  if(takes.has(hash))return {name:takes.get(hash)};
}

export function adjustAir(data,rate,volumes){
  const copy=data.slice();
  for(const [start,end,gain] of volumes){
    // Smooth in the preceding silence. End before the sung consonant.
    for(let i=Math.max(0,Math.floor((start-.017)*rate));i<Math.min(data.length,(end+.012)*rate);i++){
      const t=i/rate;
      const u=Math.max(0,Math.min(1,(t-start+.017)/.021,(end+.012-t)/.022));
      copy[i]*=1+(gain-1)*u*u*(3-2*u);
    }
  }
  return copy;
}

export async function prepareVocals(song,timeline,rate,{singer='auto',installed=false,onProgress,signal}={}) {
  const pcm=new Map(),singers=new Set(), missingVocals=[];
  const vocals=song.tracks.filter(t=>t.engine==='vocal');
  for (const [index,t] of vocals.entries()) {
    const lane=timeline.tracks.find(l=>l.id===t.id);
    if (!lane?.notes.length)continue;
    if (singer==='guide') {singers.add('guide');continue;}
    const input=performanceInput(t,lane,timeline.durationSec);
    const hash=await takeKey(input);
    const source=singer==='auto'&&await findTake(input,t,lane,hash);
    const frozen=source?.name;
    // An installed voice is not a performance reference. Auto must never
    // send a changed score for synthesis or substitute an oscillator guide.
    if (!frozen && singer!=='chiaki') {
      missingVocals.push(t.id);
      continue;
    }
    if (!frozen && !installed) throw Error('CHiAKi가 설치되지 않았습니다. npm run setup:vocal');
    const type=frozen?'chiaki-take':'chiaki';
    singers.add(type);
    const key=type+rate+(frozen??hash??JSON.stringify(input));
    let data=cache.get(key);
    if (!data) {
      onProgress?.(.62+.14*index/vocals.length,frozen?'take':'chiaki');
      const response=await (frozen?fetch('/v4/vendor/recordings/'+frozen+'.ogg',{signal}):
        fetch('/api/310/sing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal}));
      if (!response.ok)throw Error('보컬 합성 오류 · '+(await response.text()).slice(-320));
      const buffer=await new OfflineAudioContext(1,1,rate).decodeAudioData(await response.arrayBuffer());
      if (Math.abs(buffer.duration-input.duration)>.04)throw Error('보컬과 악보 길이가 다릅니다.');
      data=buffer.getChannelData(0);
      while (cache.size>=5)cache.delete(cache.keys().next().value);
      cache.set(key,data);
    }
    pcm.set(t.id,source?.volumes?adjustAir(data,rate,source.volumes):data);
  }
  return {pcm,singers:[...singers],missingVocals};
}
