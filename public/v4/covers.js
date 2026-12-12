// CSS crops the shared atlas for the gallery, dock and selected track.
// Use a stable sleeve for imported scores without a matching demo.
const sleeves = ['a','b','c','e','f','snow'];
export function artFor(song, demo) {
  if (demo) return demo.id;
  let hash = 0;
  for (const char of song.title) hash = (Math.imul(31, hash) + char.codePointAt(0)) >>> 0;
  return sleeves[hash % sleeves.length];
}
