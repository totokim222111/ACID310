// Dry performances for the included scores may be reused only if
// every sung event and singer setting is identical. The mixer stays editable.
export const takes=new Map([
  ['aff872070c0745107551c2715944e5558b0a71bfaad07e268ec690d13336a47b','folded-moon'],
  ['7e02b6cbce0fdba1962dfed13046c72ff1f87d6a7cfc3f353b2b90381e790466','folded-harmony'],
  ['abd05b95df5cb44446300273612b9de17b3b6ddde521bb971a6faf75a0207189','shallows-mist'],
  ['aa8c59f046f82ba13707c5684d18ee65a4792925c368eaa628ba55f2b20777d4','blue-lead'],
  ['d3c378e9dab550fc38925edebbf9b2d9c7e5846f8573a6288f993e2bdee3f511','blue-harmony'],
]);
const cache=new Map();
export function performanceInput(track,lane,duration) {
  const {vibrato,breath,tone}=track.params;
  return {duration,vibrato,breath,tone,notes:lane.notes.map(n=>[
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

export async function prepareVocals(song,timeline,rate,{singer='auto',installed=false,onProgress,signal}={}) {
  const pcm=new Map(),singers=new Set();
  const vocals=song.tracks.filter(t=>t.engine==='vocal');
  for (const [index,t] of vocals.entries()) {
    const lane=timeline.tracks.find(l=>l.id===t.id);
    if (!lane?.notes.length)continue;
    if (singer==='guide') {singers.add('guide');continue;}
    const input=performanceInput(t,lane,timeline.durationSec);
    const hash=await takeKey(input);
    const frozen=singer==='auto'&&takes.get(hash);
    if (!frozen&&!installed) {
      if (singer==='chiaki')throw Error('CHiAKi가 설치되지 않았습니다. npm run setup:vocal');
      singers.add('guide');
      continue;
    }
    const type=frozen?'chiaki-take':'chiaki';
    singers.add(type);
    const key=type+rate+(hash??JSON.stringify(input));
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
    pcm.set(t.id,data);
  }
  return {pcm,singers:[...singers]};
}
