// Publish only offline MCP prints whose canonical JSON matches the source.
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {SESSIONS} from '../src/v4/v4-presets.js';
import {validateAndNormalizeV4Song as validate} from '../src/v4/v4-schema.js';
import {takeKey} from '../src/v4/singing.js';
const output=fileURLToPath(new URL('../public/v4/listen/',import.meta.url));
const source=resolve(process.argv[2]??'renders/album');
const manifest={};
fs.mkdirSync(output,{recursive:true});
for(const {id,song} of SESSIONS){
  const stem=join(source,id==='paper-moon'?'paperMoon':id);
  const read=ext=>fs.readFileSync(stem+'.'+ext);
  const {render}=JSON.parse(read('report.json'));
  const score=validate(song).song;
  const key=await takeKey(score);
  if(!render.ok||render.metrics.nonFinite||render.singers.includes('guide')||
    await takeKey(validate(JSON.parse(read('json'))).song)!==key) throw Error('Render does not match '+id);
  const mp3=read('mp3');
  const hash=createHash('sha256').update(mp3).digest('hex');
  if(mp3.length!==render.files.mp3.bytes)throw Error('File size mismatch '+id);
  manifest[key]={id,hash,frames:render.frames,lufs:render.lufs,peak:render.peak,singers:render.singers};
  fs.writeFileSync(join(output,id+'.mp3'),mp3);
  fs.writeFileSync(join(output,id+'.json'),JSON.stringify(score)+'\n');
  if(render.singers.length)fs.writeFileSync(join(output,id+'.ustx'),read('ustx'));
  fs.writeFileSync(join(output,id+'.mid'),read('mid'));
}
fs.writeFileSync(join(output,'index.json'),JSON.stringify(manifest,null,2)+'\n');
console.log('Verified '+Object.keys(manifest).length+' full-score renders');
