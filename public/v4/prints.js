import {takeKey} from '/v4-core/singing.js';
let index, trials, releases;
// A release print is only a playback shortcut. It cannot supply a stem,
// a re-encoded master or an edited score. Verify both score and media.
export async function loadPrint(song,signal) {
  if (!crypto.subtle || song.tracks.some(t=>t.engine==='audio')) return;
  const hash=await takeKey(song);
  index??=fetch('/v4/listen/index.json').then(r=>r.json()).catch(e=>{index=null;throw e;});
  const album=(await index)[hash];
  if(!album && new URLSearchParams(location.search).has('trial')) {
    trials??=fetch('/v4/trials/index.json').then(r=>r.json()).catch(e=>{trials=null;throw e;});
  }
  const version=new URLSearchParams(location.search).get('release');
  const historical=['1.6','1.8'].includes(version);
  if(historical)releases??=fetch('/blind/releases/index.json').then(r=>r.json()).catch(e=>{releases=null;throw e;});
  const archive=historical&&(await releases)?.[version]?.[hash];
  const entry=archive||album||(await trials)?.[hash];
  if (!entry||!/^[a-z0-9-]+$/.test(entry.id)) return;
  const base=archive?'/blind/releases/'+version+'/':album?'/v4/listen/':'/v4/trials/';
  const response=await fetch(base+entry.id+'.mp3?v='+entry.hash.slice(0,12),{signal});
  if (!response.ok) return;
  const bytes=await response.arrayBuffer();
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==entry.hash || signal.aborted)return;
  const rate=48000, frames=entry.frames;
  const decoded=await new OfflineAudioContext(2,1,rate).decodeAudioData(bytes);
  if(decoded.numberOfChannels!==2 || decoded.length<frames || decoded.length>frames+4096)return;
  // Ungapped LAME output includes 576 encoder and 529 decoder delay frames.
  // Some decoders already return precisely the original frame count.
  const start=decoded.length>=frames+1105 ? 1105 : 0;
  return {quick:true, sampleRate:rate, frames,durationSec:frames/rate,singers:entry.singers,
    master:[0,1].map(ch=>decoded.getChannelData(ch).subarray(start,start+frames)),
    metrics:{lufs:entry.lufs,truePeakDbtp:entry.peak}};
}
