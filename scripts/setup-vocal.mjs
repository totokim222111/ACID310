import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const path=fileURLToPath(new URL('setup-vocal.py', import.meta.url));
const proc=spawnSync(process.env.ACID310_PYTHON || (process.platform==='win32'?'python':'python3'),
  [path,...process.argv.slice(2)], {stdio:'inherit',env:{...process.env,PYTHONUTF8:'1'}});
if(proc.error)console.error(proc.error.message);
process.exitCode=proc.status??1;
