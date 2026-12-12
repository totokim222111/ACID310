import { classifySong, genreFor, identifyGenre } from '/v4-core/genres.js';

// Only these assets can be referenced, including for pasted / untrusted scores.
const sheets = ['pulse','electric','rooms','streets','worlds'];
export function genreOf(song, demo) {
  return identifyGenre(song?.genre) ?? identifyGenre(demo?.genre) ??
    (song && classifySong(song)) ?? genreFor('ambient');
}
export const artFor = (song, demo) => (genreFor(song?.cover) ?? genreOf(song,demo)).id;
export function paintCover(element,id) {
  const { index }=genreFor(id) ?? genreFor('ambient');
  const cell=index%6;
  element.dataset.art=id;
  element.style.backgroundImage='url("/v4/art/'+sheets[Math.floor(index/6)]+'.webp")';
  // Inset each crop a few pixels to avoid bleed at fractional display sizes.
  element.style.backgroundPosition=[.75,50,99.25][cell%3]+'% '+(cell<3?1:99)+'%';
}
