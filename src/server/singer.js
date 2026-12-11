// Optional local worker. Only the normalized timing, pitch, syllables and
// expression of one voice are passed to Python. The request never sets paths.
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root = fileURLToPath(new URL('../../',import.meta.url));
const singer = join(root,'scripts','acid310_singer.py');
const voices = join(root,'.voices');
export function hasSinger() {
  return existsSync(singer) && existsSync(join(process.env.ACID310_VOICEBANK||join(voices,'Chiaki'),'files','acoustic.onnx'));
}
let busy=false;
export async function sing(data,res) {
  if (!hasSinger()) throw Error('먼저 npm run setup:vocal 명령으로 한국어 가수를 설치하세요.');
  if (busy) throw Error('다른 보컬을 합성하는 중입니다. 끝나면 다시 시도하세요.');
  const envPython = join(voices,'runtime',process.platform==='win32'?'Scripts/python.exe':'bin/python');
  const python = process.env.ACID310_SINGER_PYTHON || (existsSync(envPython)?envPython:
    process.env.ACID310_PYTHON||(process.platform==='win32'?'python':'python3'));
  busy=true;
  try {
    return await new Promise((resolve,reject)=>{
      const worker=spawn(python,[singer],{windowsHide:true,timeout:1200000,env:{...process.env,PYTHONUTF8:'1'}});
      const buffers=[];
      let size=0, error='';
      const cancel=()=>worker.kill();
      res.once('close',cancel);
      worker.stdout.on('data',data=>{
        size+=data.length;
        if(size>64*1024*1024)cancel();else buffers.push(data);
      });
      worker.stderr.on('data',chunk=>{error=(error+chunk.toString()).slice(-2048);});
      worker.once('error',reject);
      worker.stdin.on('error',()=>{});
      worker.once('close',code=>{
        res.off('close',cancel);
        if(code!==0||size<44)reject(Error('CHiAKi 합성 실패 · '+(error.trim().split('\n').pop()||'가수 설치와 음표 길이를 확인하세요.')));
        else resolve(Buffer.concat(buffers));
      });
      worker.stdin.end(JSON.stringify(data));
    });
  } finally {busy=false;}
}
