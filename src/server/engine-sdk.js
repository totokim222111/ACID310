// The upstream release ships the openDAW/SpessaSynth runtime as one ESM bundle.
// Append a named SDK interface to that exact build. No minifier rewrites, eval,
// network fetches or vendored edits. Fail closed on an unreviewed SDK change.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const path = new URL('../../public/v4/vendor/v4-engine.bundle.js', import.meta.url);
const sha256 = 'e851f2cfb0ef36411ae61f30f2deed201ed518b5dc5c351f1f6c2ef810e48615';
let cached;
export function engineSdk() {
  if (cached) return cached;
  const source = readFileSync(path);
  if (createHash('sha256').update(source).digest('hex') !== sha256)
    throw new Error('Unexpected v4 runtime. Review SDK exports in src/server/engine-sdk.js.');
  cached = Buffer.concat([source, Buffer.from(`
export {
  Br as DefaultObservableValue, B as Option, U as ValueMapping,
  rk as LiveStreamReceiver, ws as BoxGraph, vs as BoxIO,
  Tn as AudioUnitBoxAdapter, Jn as ProjectSkeleton, Mh as OfflineEngineRenderer,
  Gj as WasmEngine, aD as ApiImpl, Yz as spessaSynth
};
`)]);
  return cached;
}
