// Register a set of dry takes against the exact validated singing input.
// node scripts/publish-voice.mjs <score.json> <folder with 1.json,1.wav,...> <stem> ...
import fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {modernTakes} from '../src/v4/modern-takes.js';
import {performanceInput,takeKey} from '../src/v4/singing.js';
import {compileToTimeline} from '../src/v4/v4-compiler.js';
import {validateAndNormalizeV4Song as validate} from '../src/v4/v4-schema.js';
import {defaultInhale} from '../src/v4/breath.js';
const [file,folder,...stems]=process.argv.slice(2);
const recordings=fileURLToPath(new URL('../public/v4/vendor/recordings/',import.meta.url));
const registry=new URL('../src/v4/modern-takes.js',import.meta.url);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const {song,errors}=validate(read(file));
if(errors.length)throw Error(errors[0]);
const time=compileToTimeline(song),singers=song.tracks.filter(t=>t.engine==='vocal');
if(stems.length!==singers.length||new Set(stems).size!==singers.length)throw Error('Specify one unique stem per vocal track');
for(const [i,t] of singers.entries()){
  const name=stems[i];
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*-air$/.test(name))throw Error('Expected a lower-case stem ending in -air');
  const lane=time.tracks.find(l=>l.id===t.id);
  const input=performanceInput(t,lane,time.durationSec);
  const hash=await takeKey(input);
  const {inhales,...base}=input;
  const prefix=join(folder,String(i+1));
  if(await takeKey(read(prefix+'.json'))!==hash)throw Error('Mismatched performance '+name);
  const id=modernTakes.findIndex(row=>row[1]===name);
  if(id>=0&&hash!==modernTakes[id][0])throw Error('Give the changed take a new filename for immutable caches');
  if(modernTakes.some(([key,stem])=>key===hash&&stem!==name))throw Error('Take already registered under another name');
  const wav=prefix+'.wav';
  const meta=spawnSync('ffprobe',['-v','error','-of','json','-show_entries','stream=duration,channels',wav],{encoding:'utf8'});
  if(meta.status!==0)throw Error(meta.stderr);
  const info=JSON.parse(meta.stdout).streams[0];
  if(!info||info.channels!==1||!(Math.abs(Number(info.duration)-input.duration)<.04))throw Error('Invalid take format or length');
  const target=join(recordings,name+'.ogg');
  if(id<0||!fs.existsSync(target)){
    const result=spawnSync('ffmpeg',['-nostdin','-v','error','-n','-i',wav,'-map_metadata','-1','-ar','48000','-ac','1','-codec:a','libopus','-b:a','152k','-vbr','on','-application','audio',target]);
    if(result.status!==0)throw Error(String(result.stderr));
  }
  const row=[hash,name,await takeKey(base),t.params?.inhaleLevel??defaultInhale];
  modernTakes.splice(id<0?modernTakes.length:id,Number(id>=0),row);
  console.log(name,input.notes.length,inhales?.length??0);
}
fs.writeFileSync(registry,'// Performance hash, Opus take, hash without the inhalations, original level.\nexport const modernTakes=[\n'+modernTakes.map(row=>'  '+JSON.stringify(row)+',').join('\n')+'\n];\n');
