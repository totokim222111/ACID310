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
const returns={
  'carousel-band':'noChoir18/carousel-band',
  'floor-sol-5':'trial5/audio/floor','floor-luna-5':'trial5/audio/luna-floor-fixed',
  'moon-sol-5':'trial5/audio/moon','moon-luna-5':'trial5/audio/luna-moon-final',
  'floor-sol-6':'trial6/audio/floor','floor-luna-6':'trial6/audio/luna-floor',
  'moon-sol-6':'trial6/audio/moon','moon-luna-6':'trial6/audio/luna-moon-fixed',
  'moon-sol-7':'trial7/audio/moon','moon-luna-7':'trial7/audio/luna-moon-bracket',
  'moon-sol-8':'trial8/audio/moon','moon-luna-8':'trial8/audio/luna-moon-final',
};
for(const r of [9,10]){
  for(const base of r===9?['floor','moon']:['park','harbor','breaks','floor','moon']){
    const corrected=r===10&&['floor','moon','breaks'].includes(base);
    returns[base+'-sol-'+r]='trial'+r+'/audio/'+base+(r===10&&base==='moon'?'-bracket':'');
    returns[base+'-luna-'+r]='trial'+r+'/audio/luna-'+base+(corrected?'-fixed':'');
  }
}
for(const [id,stem] of Object.entries(returns)){
  const path=join(root,'renders',stem);
  const meta=JSON.parse(readFileSync(path+'.report.json')).render;
  const score=JSON.parse(readFileSync(path+'.json'));
  const v=validate(score);
  if(!v.valid||!meta?.ok)throw Error(id);
  writeFileSync(join(out,id+'.json'),JSON.stringify(v.song)+'\n');
  for(const ext of ['mid','mp3',...(meta.singers.length?['ustx']:[])]){
    const data=readFileSync(path+'.'+ext);
    writeFileSync(join(out,id+'.'+ext),data);
  }
}
for(const id of ['park','harbor','moon','floor','breaks','park-before','harbor-before','drop','band',...Object.keys(returns)]) {
  const read=ext=>readFileSync(join(out,id+'.'+ext));
  const v=validate(extractJsonFromText(read('json').toString()));
  if(!v.valid)throw Error(v.errors.join(' '));
  const old=id.endsWith('-before'), revised=['drop','band'].includes(id);
  const folder=revised?'edit-trial':old?'trial3/audio':'trial4/audio';
  const file=join(root,'renders',(returns[id]??folder+'/'+id.split('-')[0])+'.report.json');
  const receipt=JSON.parse(readFileSync(file));
  const r=receipt.render??receipt;
  const audio=read('mp3');
  if(!r.ok||r.files.mp3.bytes!==audio.length||r.metrics.nonFinite||r.singers.includes('guide'))throw Error(id);
  const key=await takeKey(v.song);
  index[key]={id,hash:createHash('sha256').update(audio).digest('hex'),frames:r.frames,peak:r.peak,lufs:r.lufs,singers:r.singers};
}
writeFileSync(join(out,'index.json'),JSON.stringify(index,null,2)+'\n');
console.log(Object.keys(index).length+' trial prints verified');

// The archive can contain two performances of the same canonical score.
// The release selector is consulted only on the explicitly requested preview.
const releases=join(root,'public/blind/releases');
const historic={};
for(const [version,folder,names] of [
  ['1.6','album15',['letters','shallows','pressure','paper-moon','carousel']],
  ['1.8','trial4/studio18',['floor','moon']],
  ['1.8','album18',['letters','shallows','pressure','paper-moon','carousel']]
]){
  const lookup=historic[version]??{};
  for(const id of names){
    const base=join(root,'renders',folder,id==='paper-moon'?'paperMoon':id);
    const read=ext=>readFileSync(base+'.'+ext);
    const score=JSON.parse(read('json'));
    const checked=validate(score);
    const r=JSON.parse(read('report.json')).render;
    if(!checked.valid||!r?.ok||r.files.mp3.bytes!==read('mp3').length||r.singers.includes('guide'))throw Error(id);
    const song=await takeKey(checked.song);
    const mp3=read('mp3'),hash=createHash('sha256').update(mp3).digest('hex');
    const path=join(releases,version,id);
    if(!mp3.equals(readFileSync(path+'.mp3')))throw Error('Unexpected archive print '+id);
    if(version==='1.8')writeFileSync(path+'.json',JSON.stringify(checked.song)+'\n');
    const saved=validate(JSON.parse(readFileSync(path+'.json'))).song;
    if(await takeKey(saved)!==song)throw Error('Unexpected archive score '+id);
    lookup[song]={id,hash,frames:r.frames,peak:r.peak,lufs:r.lufs,singers:r.singers};
  }
  historic[version]=lookup;
}
writeFileSync(join(releases,'index.json'),JSON.stringify(historic,null,2)+'\n');
