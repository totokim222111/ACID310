// Pin historical listening prints to the exact score and audio files.
// Inputs are local MCP run receipts. Only public musical metadata is emitted.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { takeKey } from '../src/v4/singing.js';
import { validateAndNormalizeV4Song as validate,extractJsonFromText } from '../src/v4/v4-schema.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=join(root,'public/v4/trials');
const index={};
for(const id of ['park','harbor','moon','floor','breaks','park-before','harbor-before','drop','band']) {
  const read=ext=>readFileSync(join(out,id+'.'+ext));
  const v=validate(extractJsonFromText(read('json').toString()));
  if(!v.valid)throw Error(v.errors.join(' '));
  const old=id.endsWith('-before'), revised=['drop','band'].includes(id);
  const folder=revised?'edit-trial':old?'trial3/audio':'trial4/audio';
  const file=join(root,'renders',folder,id.split('-')[0]+'.report.json');
  const receipt=JSON.parse(readFileSync(file));
  const r=receipt.render??receipt;
  const audio=read('mp3');
  if(!r.ok||r.files.mp3.bytes!==audio.length||r.metrics.nonFinite||r.singers.includes('guide'))throw Error(id);
  const key=await takeKey(v.song);
  index[key]={id,hash:createHash('sha256').update(audio).digest('hex'),frames:r.frames,peak:r.peak,lufs:r.lufs,singers:r.singers};
}
writeFileSync(join(out,'index.json'),JSON.stringify(index,null,2)+'\n');
console.log(Object.keys(index).length+' trial prints verified');
