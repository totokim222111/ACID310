// An explicit sung syllable is separate from the written lyric. This leaves
// the spelling, phrase comparison and keyboard text intact through revisions.
const enV='aa ae ah ao aw ax ay eh er ey ih iy ow oy uh uw';
const jaV='a i u e o';
const enC='b ch d dh dr dx f g jh k l m n ng p r s sh t th tr v w y z zh';
const jaC='N w y b by ch d dy f fy g gy h hy j k ky m n ny p py r s sh t ts ty v vy z';
const entries=(v,c)=>({v:new Set(v.split(' ')),c:new Set(c.split(' '))});
const supported={en:entries(enV,enC),ja:entries(jaV,jaC)};
export function parsePhonemes(code){
  if(typeof code!=='string'||code.length>64)return;
  const match=/^(en|ja):([a-zA-Z]+(?: [a-zA-Z]+){0,6})$/.exec(code.trim());
  if(!match)return;
  const [,language,text]=match,parts=text.split(' '),rules=supported[language];
  const vowels=parts.filter(p=>rules.v.has(p));
  const core=parts.indexOf(vowels[0]);
  if(vowels.length!==1||core>3||parts.length-core>4||
    parts.some(p=>!rules.v.has(p)&&!rules.c.has(p)))return;
  return {language,parts,core,code:language+':'+text};
}

export function vocalLanguage(description='',lyrics=''){
  if(lyrics.trim()){
    if(/[가-힣]/u.test(lyrics))return 'ko';
    if(/[ぁ-ヿ]/u.test(lyrics))return 'ja';
    if(/[A-Za-z]/.test(lyrics))return 'en';
  }
  const explicit=description.split('곡 유형은 다음 지시를 우선해 줘.')[0];
  if(/한국어|한글|korean\b/iu.test(explicit))return 'ko';
  if(/영어|영문 가사|\benglish\b/iu.test(explicit))return 'en';
  if(/일본어|일어 가사|\bjapanese\s+(?:singing|lyrics?|vocals?)\b/iu.test(explicit))return 'ja';
  return 'ko';
}

export function soundRule(language){
  const en=language==='en';
  const names=en?['영어','en:n ay t','night',enV,enC]:['일본어','ja:k a','か',jaV,jaC];
  const [label,phonemes,lyric,vowels,consonants]=names;
  return label+' 가창은 lines 대신 한 음절마다 '+JSON.stringify({step:0,note:65,len:4,vel:.82,lyric,phonemes})+
    '처럼 음표 객체에 표기와 발음을 함께 적으세요. phonemes에는 언어 코드와 모음 하나, 모음 앞뒤 자음은 각각 0~3개까지. 모음은 '+vowels+
    ', 자음은 '+consonants+'. 한 음을 연장할 때는 다음 음표에 lyric "+"만 쓰고 phonemes를 생략합니다.'+
    (en?' 단어를 나눌 때 앞 음절의 lyric에 하이픈을 붙입니다. 예를 들어 sil- 과 ver.':' 한 음에 모음이 하나인 가나를 사용하세요. 이어지는 ん은 앞 음의 마지막에 N으로 발음합니다.');
}

export function foreignExample(language){
  const syllables=language==='ja'?
    [['そ','ja:s o'],['ら','ja:r a'],['に','ja:n i'],['ひ','ja:h i'],['か','ja:k a'],['る','ja:r u'],['ほ','ja:h o'],['し','ja:sh i']]:
    [['One','en:w ah n'],['more','en:m ao r'],['turn','en:t er n'],['be-','en:b ih'],['fore','en:f ao r'],['the','en:dh ah'],['sil-','en:s ih l'],['ver','en:v er'],['bell','en:b eh l']];
  const offsets=[0,3,6,11,13,16,18,21,24,28];
  return syllables.map(([lyric,phonemes],i)=>({
    step:offsets[i],note:[69,69,74,72,69,67,65,67,64][i],
    len:offsets[i+1]-offsets[i],vel:i%2?.73:.84,lyric,phonemes
  }));
}
