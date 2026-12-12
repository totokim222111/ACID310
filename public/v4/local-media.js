// Separate DB: older ACID-309 windows still use version 1 of the score store.
// Recording bytes never leave this origin. Previews can be evicted at any time.
import { takeKey } from '/v4-core/singing.js';

const MB=1024*1024;
const limit=128*MB;
let db;
function mediaDb(){
  return db??=new Promise((resolve,reject)=>{
    const request=indexedDB.open('acid310_local_media',1);
    request.onupgradeneeded=()=>{
      const store=request.result.createObjectStore('prints');
      store.createIndex('saved','saved');
      for(const name of ['recordings','session'])request.result.createObjectStore(name);
    };
    request.onsuccess=()=>resolve(request.result);
    request.onblocked=()=>reject(Error('로컬 오디오가 다른 창에서 열려 있습니다.'));
    request.onerror=()=>reject(request.error);
  });
}

async function run(name,mode,action){
  const media=await mediaDb();
  return new Promise((resolve,reject)=>{
    const tx=media.transaction(name,mode);
    const request=action(tx.objectStore(name));
    tx.oncomplete=()=>resolve(request?.result);
    tx.onabort=()=>reject(tx.error);
    tx.onerror=()=>reject(tx.error);
  });
}

export const lastSession=()=>run('session','readonly',s=>s.get('last')).catch(()=>null);
export const rememberSession=record=>run('session','readwrite',s=>s.put(record,'last'));
export const forgetSession=()=>run('session','readwrite',s=>s.clear()).catch(()=>{});

export async function keepMedia(work,song,clips){
  const ids=new Set(song.tracks.filter(t=>t.engine==='audio').map(t=>t.clipId));
  if(!ids.size)return true;
  const used=new Map();
  let bytes=0;
  for(const id of ids){
    const channels=clips.get(id);
    if(!channels)return false;
    bytes+=channels.reduce((n,c)=>n+c.byteLength,0);
    used.set(id,channels);
  }
  if(bytes>320*MB)return false;
  try{await run('recordings','readwrite',s=>s.put(used,work.id));return true;}
  catch{return false;}
}
export const mediaFor=work=>run('recordings','readonly',s=>s.get(work.id)).catch(()=>null);

export async function discardMedia(id){
  try {
    await run('recordings','readwrite',s=>id?s.delete(id):s.clear());
    const last=await lastSession();
    if(!id||last?.workId===id)await forgetSession();
    if(!id)await run('prints','readwrite',s=>s.clear());
    else await run('prints','readwrite',s=>{
      const req=s.openCursor();
      req.onsuccess=()=>{
        const c=req.result;
        if(!c)return;
        if(c.value.workId===id)c.delete();
        c.continue();
      };
    });
  } catch { /* Empty or unavailable media store. */ }
}

const cacheVersion='1.10-play-a';
async function cacheKey(song,installed){
  const hash=await takeKey(song);
  return hash?cacheVersion+':'+Number(!!installed)+':'+hash:null;
}
export async function cachedRender(song,installed,signal){
  const id=await cacheKey(song,installed);
  if(!id || signal.aborted)return;
  const result=await run('prints','readonly',s=>s.get(id));
  if(!result || signal.aborted || result.version!==cacheVersion) return;
  const {pcm,frames,sampleRate,singers,missingVocals,metrics}=result;
  if(!(pcm instanceof Int16Array)||pcm.length!==frames*2||sampleRate!==48000)return;
  const left=new Float32Array(frames),right=new Float32Array(frames);
  for(let i=0;i<frames;i++){left[i]=pcm[i*2]/32768;right[i]=pcm[i*2+1]/32768;}
  return {quick:true,cached:true,master:[left,right],frames,sampleRate,singers,metrics,durationSec:frames/sampleRate,missingVocals};
}
export async function keepRender(song,res,installed,workId) {
  if(!res||res.quick||!workId||!res.master||song.tracks.some(t=>t.engine==='audio'))return;
  const [left,right]=res.master,frames=left.length;
  if(frames*4>limit)return;
  const id=await cacheKey(song,installed);
  if(!id)return;
  const pcm=new Int16Array(frames*2);
  const sample=x=>Math.min(32767,Math.max(-32768,Math.round(x*32768)));
  for(let i=0;i<frames;i++){
    pcm[i*2]=sample(left[i]);
    pcm[i*2+1]=sample(right[i]);
  }
  const value={workId,version:cacheVersion,pcm,frames,sampleRate:res.sampleRate,metrics:res.metrics,singers:res.singers,missingVocals:res.missingVocals,saved:Date.now()};
  // Insert and trim in the same transaction. A failure can never evict a score.
  await run('prints','readwrite',s=>{
    s.put(value,id);
    let bytes=0;
    const req=s.index('saved').openCursor(null,'prev');
    req.onsuccess=()=>{
      const c=req.result;
      if(!c)return;
      bytes+=c.value.pcm.byteLength;
      if(bytes>limit)c.delete();
      c.continue();
    };
  });
}
