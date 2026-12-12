// Original eight-bar chorus. All consonants and ties are stored on the
// score. Each harmony is a written part rather than a transposed audio copy.
const phonemes={
  Turn:'t er n',the:'dh ax',car:'k ae r',ou:'ax',sel:'s eh l',
  One:'w ah n',more:'m ao r',turn:'t er n',be:'b ih',fore:'f ao r',sil:'s ih l',ver:'v er',bell:'b eh l',
  take:'t ey k',me:'m iy',back:'b ae k',in:'ih n',time:'t ay m',When:'w eh n',lights:'l ay t s',go:'g ow',
  low:'l ow',your:'y ao r',lips:'l ih p s',on:'ao n',mine:'m ay n',Oh:'ow',
};
// [start, length, text, top, middle, bottom, accent]
const refrain=[
  [[0,4.18,'Turn',74,70,55,.95],[6,3.55,'turn',72,69,55,.87],[10.88,2.85,'turn',70,67,62,.85],[14,1.88,'the',69,65,60,.64]],
  [[0,3.05,'car',67,62,58,.89],[3.12,2.8,'ou',69,65,60,.63],[6,6.23,'sel',70,65,62,.93]],
  [[0,2.83,'One',67,63,58,.74],[3,2.74,'more',70,67,58,.78],[6.04,4.16,'turn',75,70,63,.94],[11,2,'be',74,70,62,.68],[13,2.9,'fore',72,67,60,.82]],
  [[0,1.94,'the',69,66,57,.63],[2,2.71,'sil',70,67,58,.85],[4.8,2.17,'ver',69,66,57,.68],[7.02,5.24,'bell',66,62,57,.85]],
  [[0,4.15,'Turn',74,70,55,.96],[6,3.42,'turn',72,69,55,.87],[11,2.93,'take',70,67,62,.83],[14,1.88,'me',69,65,60,.69]],
  [[0,2.96,'back',67,63,60,.89],[3,2.8,'in',63,60,55,.66],[6,6.24,'time',67,63,60,.94]],
  [[0,1.86,'When',69,66,57,.72],[2,1.97,'the',70,67,58,.62],[4,2.97,'lights',72,69,60,.83],[7,2.98,'go',69,66,57,.74],[10,5.7,'low',66,62,57,.88]],
  [[0,2.85,'your',67,62,55,.73],[3,2.92,'lips',70,67,62,.84],[6,2.95,'on',69,65,60,.69],[9,4.76,'mine',67,62,55,.88]],
];
export const discoChoir=[
  ['top','코러스 · 위',-7.35,{vibrato:.41,tone:.48,breath:.15,formant:-.4,enunciation:1.14,inhaleLevel:.26},0],
  ['alto','코러스 · 가운데',-11.4,{vibrato:.33,tone:.47,breath:.22,formant:-.56,enunciation:1.04,inhaleLevel:.12},-.37],
  ['bar','코러스 · 아래',-11.4,{vibrato:.22,tone:.61,breath:.11,formant:-.86,enunciation:1.02,inhaleLevel:.11},.32],
].map(([id,label,volume,params,pan])=>({id,label,volume,params,pan,engine:'vocal',instrument:'voice',
  reverbSend:id==='top'?.24:.34,delaySend:id==='top'?.103:.05,chorusSend:id==='top'?.12:.2,highpassHz:id==='bar'?90:158,
  midHz:2740,eqMid:-1.1,eqHigh:.95,compression:.39,deEss:.48,driveMode:'tape',drive:.16}));

export function singDisco(add,j,pass=0){
  const row=refrain[j];
  for(const [i,[step,len,text,top,alto,bass,v]] of row.entries()){
    for(const [line,t] of discoChoir.entries()){
      // The middle phrase is answered by solo lead on the first pass.
      if(pass===0&&(j===2||j===3||j===6)&&line>0)continue;
      if(pass===1&&line===2&&j!==0&&j!==4&&j!==7)continue;
      const offset=line===0?0:line===1?.052:.092;
      let note=[top,alto,bass][line];
      if(pass===1&&j===1&&i===2&&line===0)note=74;
      if(pass===2&&j===4&&i===0&&line===0)note=77;
      if(pass===2&&j===5&&i===2&&line===0)note=75;
      const level=Math.min(.99,v*(1+.015*Math.sin((j*4+i)*2.56+line+pass)));
      add(t.id,step+offset,note,len-offset,level,{lyric:['car','ou','be','sil'].includes(text)?text+'-':text,phonemes:'en:'+phonemes[text]});
    }
  }
}
