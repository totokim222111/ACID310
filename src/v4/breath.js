// Plan audible inhalations on the performance clock, after tempo, swing,
// strum and humanization. Never insert a pitch or steal time from a vowel.
export const breathMarks=['quick','normal','deep','none'];
export const defaultInhale=.52;
const r=x=>+x.toFixed(6);
const bound=(x,a,b)=>Math.max(a,Math.min(b,x));
function lead(text){
  const code=(text??'').charCodeAt(0)-44032;
  if(code<0||code>=11172||!Number.isFinite(code))return .083;
  const initial=Math.floor(code/588);
  const vowel=Math.floor(code/28)%21;
  // Leave more space for a sibilant, aspirated onset or a medial glide.
  const base=initial===11?.057:[9,10,12,13,14,15,16,17,18].includes(initial)?.112:.082;
  return base+([2,3,6,7,9,10,11,12,14,15,16,17,19].includes(vowel)?.022:0);
}
const cadence=text=>/[요다네까도지어아와며만면고든져해라나]$/.test(text??'');

// The public report describes missed opportunities as well as placed
// breaths. Rendering a failed request as silence is safer than singing “AP”.
export function planBreaths(track,lane){
  const notes=lane?.notes??[];
  const {breathMode='auto',inhaleLevel=defaultInhale}=track.params??{};
  const events=[],unplaced=[],long=[];
  if(!notes.length||breathMode==='off'||!inhaleLevel)return {events,unplaced,long};
  let anchor=0;
  function markLong(from,to){
    if(to<=from||breathMode!=='auto')return;
    const span=notes[to-1].end.sec-notes[from].sec;
    if(span>8.4)long.push({step:notes[from].step,seconds:+span.toFixed(2)});
  }
  // Each continuous line ends at a long rest or an explicit marker.
  // Choose a musical gap near the end of a phrase, not every note release.
  function candidate(i,manual,initial){
    const n=notes[i],prev=notes[i-1];
    if(n.lyric==='+'||n.inhale==='none')return;
    const gap=n.sec-(prev?.end.sec??0);
    const allowance=lead(n.lyric);
    const free=gap-allowance-(prev?.lyric==='+'?.051:prev?.end?.sec!=null ? .038 : .018);
    if(free<(manual?.074:.098))return;
    const seconds=n.sec-notes[anchor].sec;
    const tick=((n.step%16)+16)%16;
    const boundary=(tick<.1||tick>15.9)?1:Math.abs(tick-8)<.1?.6:0;
    const priority=Math.min(.53,free)*3.7+boundary*.34+(cadence(prev?.lyric)?.2:0)+
      (prev&&prev.end.sec-prev.sec>.32?.17:0)-Math.abs(seconds-5.25)*.22;
    // Quiet, quick catches before an anacrusis. More air in a full reset.
    const kind=manual?n.inhale:initial&&free>=.36?'deep':free<.21?'quick':'normal';
    const want=kind==='deep'?.376:kind==='quick'?.133:.254;
    const d=Math.min(want+Math.sin(i*2.41)*.013,free);
    const end=n.sec-allowance;
    const level=bound(inhaleLevel*(kind==='quick'?.71:kind==='deep'?1.1:1)*
      (.77+.24*n.velocity)*(1+.055*Math.sin(i*1.77)),.01,1);
    const event={index:i,step:n.step,start:r(end-d),end:r(end),level:r(level),kind,manual};
    return {event,gap,priority};
  }
  function insert(i,manual,reset){
    const c=candidate(i,manual,reset);
    if(c)events.push(c.event);
    else if(manual)unplaced.push({index:i,step:notes[i].step,lyric:notes[i].lyric});
    if(c||reset){markLong(anchor,i);anchor=i;}
  }
  function line(to){
    if(breathMode!=='auto'||to<=anchor+1)return;
    while(anchor+1<to){
      let best;
      const end=notes[to-1].end.sec;
      for(let i=anchor+1;i<to;i++){
        const elapsed=notes[i].sec-notes[anchor].sec;
        if(elapsed<2.9)continue;
        if(best&&elapsed>7.1)break;
        if(end-notes[i].sec<1.08)break;
        const c=candidate(i,false,false);
        if(!c||c.gap<.255&&elapsed<4.65)continue;
        if(!best||c.priority>best.priority)best=c;
      }
      if(!best)break;
      insert(best.event.index,false,false);
    }
  }
  for(let i=0;i<notes.length;i++){
    const m=notes[i].inhale;
    const manual=!!m&&m!=='none';
    const reset=!i||notes[i].sec-notes[i-1].end.sec>=.82;
    if(!reset&&!manual)continue;
    line(i);
    if(manual){insert(i,true,reset);continue;}
    if(reset){
      const end=notes[i].end.sec;
      const follows=notes[i+1]&&notes[i+1].sec-end<.82;
      const isolated=!follows&&end-notes[i].sec<1.25;
      if(breathMode==='auto'&&!isolated&&(!i||notes[i].sec-notes[anchor].sec>=2.3))
        insert(i,false,true);
      else {markLong(anchor,i);anchor=i;}
    }
  }
  line(notes.length);markLong(anchor,notes.length);
  return {events,unplaced,long};
}

export function performanceBreaths(track,lane){
  return planBreaths(track,lane).events.map(b=>[b.index,b.start,b.end,b.level]);
}

// The lightweight formant singer has no neural phonemes. Model unvoiced
// airflow in two moving bands inside exactly the same rests as local AP.
export function addGuideInhales(samples,rate,events){
  for(const {index,start,end,level} of events){
    const offset=Math.max(0,Math.round(start*rate));
    const count=Math.min(samples.length-offset,Math.round((end-start)*rate));
    let state=(0x83d23fc5^Math.imul(index+5,19207))>>>0;
    let body=0,air=0,dark=0;
    const c=hz=>1-Math.exp(-2*Math.PI*Math.min(hz,rate*.45)/rate);
    const lo=c(860),mid=c(2400),hi=c(6500);
    for(let j=0;j<count;j++){
      const x=j/count;
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      const noise=state/2147483648-1;
      air+=hi*(noise-air);body+=mid*(air-body);dark+=lo*(body-dark);
      const shape=Math.sin(Math.PI*x)**.82*(.36+1.15*x);
      samples[offset+j]+=level*.139*shape*((body-dark)*1.25+(air-body)*(.42+.25*x));
    }
  }
}

// Limit a prominent rush of air relative to the NEXT phrase. The short
// high-frequency tilt keeps a bright AP from jumping out of a quiet break.
// Only the reserved rest changes. Never normalize every breath to one level.
export function balanceInhales(samples,rate,events) {
  const weights=[];
  const pre=1-.22*44100/rate;
  function energy(start,end){
    const a=Math.max(1,Math.round(start*rate)),b=Math.min(samples.length,Math.round(end*rate));
    if(b<=a)return 0;
    let sum=0;
    for(let j=a;j<b;j++){
      const y=samples[j]-pre*samples[j-1];
      sum+=y*y;
    }
    return sum/(b-a);
  }
  for(const {start,end,level} of events){
    const air=energy(start+.014,end-.02);
    const voice=energy(end+.08,end+.94);
    if(voice<=1e-8||air<=1e-10)continue;
    // Repeat the same adjustment when the user raises or lowers this breath.
    // Scale both the reference and the measured signal with the level knob.
    const ratio=level*.268*Math.sqrt(voice/air);
    const gain=ratio<1?Math.max(.28,ratio**.82):1;
    weights.push(gain);
    if(gain>=1)continue;
    const alpha=1-Math.exp(-2*Math.PI*5100/rate);
    let mellow=0;
    for(let j=Math.ceil(start*rate),b=Math.min(samples.length,Math.floor(end*rate));j<b;j++){
      const t=j/rate;
      const u=Math.min(1,(t-start)/.022,(end-t)/.026);
      const y=samples[j];
      mellow+=alpha*(y-mellow);
      const soft=y+(mellow-y)*(1-gain)*.8;
      samples[j]+=(soft*gain-y)*u*u*(3-2*u);
    }
  }
  return weights;
}
