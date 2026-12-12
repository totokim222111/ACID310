import {singDisco,discoChoir} from './disco-refrain.js';
// Original studies for ACID310. No rendered loops. Every hit, voicing and
// syllable expands to the same public score that the editor and MCP export.
const sf=(id,label,preset,volume,opts={})=>({id,label,engine:'sf2',preset,volume,...opts});
const synth=(id,label,preset,volume,opts={})=>({...sf(id,label,preset,volume,opts),engine:'studio'});
const od=(id,label,instrument,params,volume,opts={})=>({id,label,engine:'opendaw',instrument,params,volume,...opts});
const kit=(kitStyle,volume,opts={})=>od('kit','드럼','drumkit',{kitStyle},volume,opts);
const feel=(timingMs,seed=14,velocity=.043)=>({humanize:{timingMs,seed,velocity}});
const fx=(driveMode,drive,punch=0)=>({driveMode,drive,punch});
const ramp=(track,param,from,to)=>({track,param,from,to});
const fade=(track,from,to)=>ramp(track,'volume',from,to);
const cut=(track,from,to)=>ramp(track,'cutoff',from,to);
const curve=(track,from,to)=>ramp(track,'drive',from,to);
const round=x=>Math.round(x*10000)/10000;
const times=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const dur=(step,n)=>Math.min(16-step,n);
function song(header,sections,write) {
  const arrangement=[], patterns={};
  let absolute=0;
  for(const [pattern,name,bars,automation=[]] of sections) {
    const tracks={};
    for(let j=0;j<bars;j++,absolute++) {
      function add(id,step,pitch,len=1,vel=.82,extra={}) {
        if(step>=16 || step<0 || !Number.isFinite(vel) || len<=0) throw Error('bad event '+id+' '+absolute);
        (tracks[id]??=[]).push({step:round(step+16*j),...(Array.isArray(pitch)?{notes:pitch}:{note:pitch}),
          len:round(dur(step,len)),vel:round(vel),...extra});
      }
      const seq=(id,events,shift=0,weight=1)=>events.forEach(([s,p,l=1,v=.8,e])=>
        add(id,s,Array.isArray(p)?p.map(k=>k+shift):p+shift,l,v*weight,e));
      write({section:pattern,i:absolute,j,bars,last:j===bars-1,add,seq,
        hit:(s,p,v,l=.6)=>add('kit',s,p,l,v)});
    }
    for(const lane of Object.values(tracks)) lane.sort((a,b)=>a.step-b.step);
    patterns[pattern]={bars,tracks};
    arrangement.push({name,pattern,bars,automation});
  }
  return {version:'acid310.v1',...header,arrangement,patterns};
}

// Broken sixteenths against a three-note chromatic riff. The main snare,
// acoustic room and pitched upper line enter at different points.
export function pressure() {
  return song({
    title:'과부하',genre:'bigbeat',bpm:136,key:'E',scale:'phrygian',swing:.528,
    master:{targetLufs:-12.3,ceilingDb:-1.45},
    reverb:{decay:.29,damping:.42,gain:-8},delay:{beats:.75,feedback:.34,gain:-8},
    tracks:[
      kit('bigbeat',-10.2,{params:{kitStyle:'bigbeat',tightness:.82},...fx('distortion',.41,.41),reverbSend:.09}),
      sf('room','룸 브레이크','sf2_drums_room',-6.5,{...feel(3),...fx('overdrive',.41,.36),reverbSend:.15}),
      synth('sub','리스 베이스','reese_bass',-6.5,{...fx('overdrive',.57),sidechain:.22}),
      sf('riff','퍼즈 리프','overdrive_guitar',-5.9,{...fx('fuzz',.64,.17),pan:-.26,reverbSend:.11}),
      od('line','필터 응답','acid303',{waveform:'square',envMod:.82,decay:.33,accent:.82,cutoff:.45,resonance:.57},-11,
        {...fx('overdrive',.41),pan:.13,delaySend:.24}),
      od('alarm','사이렌','supersaw',{role:'lead',unison:3,detune:29,attack:.008,decay:.19,sustain:.73,release:.085,glide:.142,cutoff:.61},-14,
        {...fx('distortion',.43),delaySend:.39,reverbSend:.17,pan:.29}),
      sf('chop','금관 컷','brass_section',-7.2,{pan:-.08,...fx('overdrive',.33,.22),reverbSend:.26}),
      sf('scratch','뮤트 스트로크','funk_guitar',-12.6,{...fx('distortion',.44,.17),pan:.42,delaySend:.15,filterCutoff:.8}),
      sf('bite','리드 기타','dist_guitar',-10.7,{...fx('overdrive',.57),pan:.12,delaySend:.18,reverbSend:.18,filterCutoff:.89}),
      synth('beast','옥타브 노이즈','reese_bass',-10.9,{...fx('fuzz',.85,.13),pan:.26,delaySend:.12,filterCutoff:.84}),
    ],
  },[
    ['radio','송신',4,[cut('kit',.48,.76),cut('riff',.48,.73),fade('room',-16,-7.9)]],
    ['verse','침투',8,[cut('kit',.96,1),cut('riff',.78,.96),cut('line',.23,.52)]],
    ['lift','점화',4,[cut('line',.38,.88),curve('riff',.39,.82)]],
    ['drop','과부하',8,[cut('line',.72,.4),curve('kit',.28,.42),cut('bite',.83,.97)]],
    ['half','하프타임',4,[cut('kit',.63,.95),fade('room',-12,-5.8)]],
    ['cut','브레이크',4,[curve('kit',.25,.48),cut('line',.22,.79)]],
    ['return','재진입',8,[cut('kit',1,1),cut('beast',.64,1),cut('alarm',.57,.87),curve('riff',.63,.85),curve('kit',.34,.28)]],
    ['exit','잔류',4,[cut('riff',.78,.35),fade('room',-6,-18)]],
  ],({section:s,i,j,last,add,seq,hit})=>{
    const full=s==='drop'||s==='return', half=s==='half', radio=s==='radio', build=s==='lift', drum=s==='cut', end=s==='exit';
    const odd=j%2, turn=j%4===3, stop=last&&s!=='verse', root=[28,28,31,29,28,28,34,33][j]??28;
    const riff=full&&j>=4?root:half?[28,31,29,34][j]:28;
    if(s==='return'&&j===3) {
      for(const x of [0,3,6]) {
        hit(x,36,.96);
        add('room',x,40,1,.96);
        add('riff',x,[40,47,52],1.4,.97);
        add('sub',x,28,1.5,.98);
      }
      seq('scratch',[[10,64,.56,.59],[11,64,.49,.65],[12,67,1.75,.86],[14,63,1.6,.75]]);
      return;
    }
    if(end&&last) {
      hit(0,36,1); add('riff',0,[40,47,52],5,.91); add('chop',0,52,3,.77); add('sub',0,28,5,.94); return;
    }
    const gate=stop ? (s==='cut'?10:s==='lift'?12:13) : 16;
    if(!(radio&&j<2)) {
      const kicks=half?[0,3,10.5]:turn?[0,2.8,6,9,10.5]:odd?[0,6,7,10,14]:s==='return'?[0,1.5,6,8,11]:[0,3,6,10];
      for(const x of kicks) if(x<gate&&(!drum||j>1||x===0)) hit(x,36,x===0?.99:x===7?.42:x===3?.65:.83);
      for(const x of (half?[8]:[4,12])) if(x<gate) {
        hit(x+.05,38,x===12?.9:.83);
        if(full||half)hit(x+.19,39,.55);
      }
      for(const x of (odd?[2,5.75,9.1,11,15]:[1.8,7.1,11.4,14.7]))if(x<gate)hit(x,38,.24+.12*(x%2));
      for(let k=0;k<gate;k++) {
        if((k%2===0 || k===3||k===11||k===15)&&!(half&&k%4===0))hit(k, k===6||odd&&k===14?46:42, k%4===2?.61:k%2?.28:.45);
      }
      if(full&&j%4===0||j===0&&s==='verse')hit(0,49,.72);
    }
    if(!radio||j>=1) {
      const breaks=half?[[0,36,.88],[7.69,38,.42],[8,40,.97],[14,38,.4]]:
        odd?[[0,36,.74],[1,42,.55],[2,51,.68],[3.18,38,.32],[4.03,38,.94],[6,46,.67],[7,36,.65],[9,38,.41],[10,36,.84],[11,42,.71],[12.06,40,.87],[14,51,.76],[15,38,.35]]:
        [[0,36,.83],[2,42,.74],[3,36,.61],[4.03,38,.97],[5.25,38,.39],[6,46,.7],[7.18,42,.57],[8,51,.68],[9.1,38,.3],[10,36,.87],[11,38,.49],[12,38,.94],[13.18,42,.62],[14.45,51,.77],[15,36,.62]];
      for(const [x,n,v] of breaks)if(x<gate)add('room',x,n,.68,v);
      if(full&&j%4===0)add('room',0,s==='return'?52:49,1,.86);
    }
    if(turn||build&&j>1||drum) {
      const fill=drum&&j<2?[2,3,4,5.6,6.15,8,10.7,11.5,12,14,15]:[8,9.5,10,11,11.5,12.8,13,14.5,15];
      for(const [a,x] of fill.entries()) if(x<gate) add('room',x,[38,38,45,38,50,38,43,41,38][a%9],.45,a%3===0?.89:.57);
    }
    if(!radio&&!drum) {
      const bass=half?[[0,0,5],[6,12,1],[9,0,3],[13,7,2]]:odd?
        [[0,0,3],[5,0,.8],[6,12,1],[7,0,2.5],[10,0,2],[13,3,.9],[14,1,1.65]]:
        [[0,0,2.6],[3,0,1.8],[6,12,1.3],[8,0,1],[10,0,2.6],[13,7,1.5],[15,0,.87]];
      seq('sub',bass.filter(([x])=>x<gate),riff,1.15);
    }
    if(!drum&&!build&&(s!=='verse'||j<4)&&!(end&&j===2)&&!(s==='return'&&j===1)) {
      const cell=s==='return' && j>=4 ?
        [[0,0,1.5],[1.5,0,.8],[3,3,1.3],[6,1,1.9],[8,0,1.7],[10,7,1.3],[11.5,6,1.7],[14,5,1.3]]:
        turn?[[0,0,1.4],[3,3,2],[6,6,1],[8,5,1.6],[10,3,1.5]]:
        odd?[[0,0,2],[2,0,.55],[5,0,.6],[6,1,1.4],[10,-2,1.6],[14,-1,1]]:
        [[0,0,2.4],[3,0,1.7],[6,3,1.1],[9,0,.69],[10,1,1.6],[13,0,1.5]];
      for(const [x,d,l] of cell) if(x<gate&&(!half||x<7)) {
        const n=Math.max(40,riff+12+d);
        add('riff',x,[n,n+7,...(s==='return'?[n+12]:[])],l,x===0?.97:.82,{strum:{seconds:.006}});
      }
    }
    if(full||radio&&j===3||s==='verse'&&j%4===3||half&&j===2){
      const top=j===1||j===5?[[0,52,2.2,.95],[3,52,1,.77],[6,55,1.7,.91],[8,54,1,.76],[10,53,4.1,.98]]:
        j%4===2?[[0,52,2.5,.97],[3,52,2,.75],[6,58,3.2,.9],[10,57,1.6,.84],[13,55,1,.78],[14,53,1.42,.97]]:
        turn?[[0,52,2.7,.99],[3,55,.9,.8],[4,55,.68,.67],[6,58,1.5,.95],[8,57,.94,.75],[10,53,2.5,.93]]:
        [[0,52,2.28,.96],[3,52,1.7,.82],[6,55,2.32,.94],[10,53,3.6,.96]];
      const tone=s==='return'&&j>=4?12:0;
      seq('bite',top,tone,radio?.8:1);
    }
    if(!end && (build||s==='verse'&&j>=4||full&&odd||drum&&j>=2)) {
      const steps=build?[0,1,2,3,5,6,7,8,10,11,12,13,14,15]:[2,3,6,7,9,10,13,14,15];
      for(const [k,x] of steps.entries())if(x<gate)add('line',x,riff+12+[0,12,0,3,0,10,12,6,5,0,1,0,12,0][k],.9,k%3?.72:.97,{slide:k%4===1});
    }
    if((full&&j%4===0)||half&&j===0||radio&&j===3)add('chop',0,52,2,.88);
    if(full&&turn)for(const x of [0,6,10])add('chop',x,52+[0,3,1][[0,6,10].indexOf(x)],1.4,.83);
    if((full||half)&&j%4===1)seq('alarm',[[1,64,1.5],[2.5,70,3.2],[6,71,2.3],[10,64,2],[12,59,3]],s==='return'?-12:0);
    if(full&&j%4===2)seq('alarm',[[0,52,5.6],[6,53,1.5],[9,64,2],[11,58,2.2]]);
    if(full||half||s==='verse'&&j>=2) {
      const up=half?24:12;
      seq('beast',(turn?[[1,6,1.6],[3,5,3],[7,0,.81],[8,12,3],[12,13,.75],[13,12,1.85]]:
        odd?[[0,0,2],[3,0,1.6],[6,1,3.5],[10,0,.88],[11,3,1.85],[14,1,1.5]]:
        [[0,0,3],[6,3,1.6],[8,3,.85],[9,0,.55],[10,1,3.5]]).filter(([x])=>x<gate),riff+up);
    }
    if(build&&last)seq('beast',[[0,40,6],[6,52,2],[8,64,2],[10,76,1]]);
    if(drum&&j===1)seq('scratch',[[1,66,1],[4,64,1.4],[7,66,.6],[8,64,.58],[9,64,.4],[11,68,1],[12.5,67,.6],[13.3,66,.65],[14,64,1.2]]);
    if((radio||s==='verse'&&j<4||half)&&!last)seq('scratch',[[2,64,.72],[5,67,.6],[7,65,.5],[9.1,64,1],[14,62,.68],[15,64,.6]],odd?-5:0,odd?.8:1);
  });
}

// Bbmaj9 — Am9 — Gm9 C13 — Fmaj9. The little right-hand pickup in the
// intro is handed to the flute, then fragmented between sax and vibraphone.
export function letters() {
  const changes=[
    [[34, [53,57,60,62]]],                         // Bbmaj9
    [[33, [52,55,59,60]]],                         // Am9
    [[31, [50,53,57,58]], [36,[52,58,62,69]]],   // Gm9 C13
    [[29, [52,55,57,60]]],                         // Fmaj9
    [[40, [55,58,62,65]], [33,[55,58,61,64]]],   // Em7b5 A7b9
    [[38, [53,57,60,64]]],                         // Dm9
    [[31, [53,57,58,62]],[36,[52,57,58,62]]],
    [[41, [52,55,57,60]],[33,[52,55,61,65]]],
  ];
  const middle=[
    [[43,[53,58,62,65]]],[[33,[52,55,60,64]],[38,[54,57,60,63]]],
    [[31,[50,53,57,58]],[36,[52,57,58,62]]],
    [[29,[52,55,57,60]],[41,[57,60,63,67]]],
  ];
  const hook=[
    [[.1,77,4.45,.82],[5.25,76,1.22,.57],[7,72,2.5,.72],[10.08,69,3.3,.78],[14.3,65,1.4,.64]],
    [[0,67,5.8,.79],[6.2,69,1.75,.66],[8,72,3.2,.74]],
    [[2,70,2.95,.73],[5,69,1,.53],[6.1,67,4.2,.83],[11,64,1.8,.63],[13,65,2.8,.71]],
    [[0,69,6.15,.77],[8,67,2,.62],[10,65,4.3,.79]],
    [[0,67,1.45,.68],[2,70,1.7,.75],[4.1,74,3.1,.81],[8,73,2.64,.78],[11,69,2,.72],[14,67,1.7,.58]],
    [[0,65,6.2,.79],[7.1,64,1.72,.64],[9,62,3.1,.79]],
    [[1,65,1.7,.67],[3,67,3.6,.76],[7,69,1.8,.65],[9.18,70,1.1,.55],[11,72,3.8,.81]],
    [[0,69,5.7,.77],[6,67,1.8,.56],[8,64,2.7,.76],[12.12,69,1.7,.64],[14,72,1.7,.73]],
  ];
  const rh=[
    [[0,72,3.3,.87],[3.15,69,.86,.53],[4,67,2.25,.65],[6.2,65,1.2,.69],[8.2,62,4.65,.8],[14,65,1.16,.62]],
    [[0,64,2.2,.65],[2,67,2.47,.75],[5.2,69,4.45,.78],[11,60,1.35,.52],[13,64,1.24,.66],[14.1,67,1.56,.73]],
    [[0,69,2.5,.9],[3,70,2,.67],[6,74,1.8,.72],[8.2,76,1.4,.71],[10.15,74,1.38,.77],[12,72,2.5,.79]],
    [[1.8,69,3.2,.73],[5,67,1,.66],[6.2,65,3.68,.76]],
    [[0,64,1,.62],[1,65,1,.71],[2.17,67,2.1,.76],[5,70,2.85,.72],[8,69,2.6,.77],[11,67,1.8,.58],[13.16,61,2,.65]],
    [[0,62,2.5,.77],[2.9,65,2.62,.68],[6,69,2.3,.69],[9.1,72,2.46,.62],[12,76,1.41,.69],[14,77,1.4,.86]],
    [[0,74,4,.79],[4.8,70,.7,.63],[6,67,2,.75],[9,64,2,.66],[12.9,67,1.7,.61]],
    [[0,65,4.16,.8],[6.05,60,1.8,.56],[8,61,2.95,.59],[12,64,1.47,.74],[14,69,1.7,.81]],
  ];
  return song({
    title:'강 건너 편지',genre:'jazzhop',bpm:89,key:'D',scale:'minor',swing:.572,
    master:{targetLufs:-14.6,ceilingDb:-1.55},
    reverb:{decay:.54,damping:.54,gain:-6},delay:{beats:.75,feedback:.26,gain:-9},
    tracks:[
      sf('kit','킥과 스네어','sf2_drums_standard',-9.3,{...fx('tape',.32,.28),filterCutoff:.82,eqLow:1.8}),
      sf('rim','백비트','sf2_drums_room',-12.1,{...fx('distortion',.26,.18),...feel(4,81),filterCutoff:.81,reverbSend:.09}),
      sf('brush','브러시','sf2_drums_brush',-12.3,{...fx('tape',.19,.19),...feel(5,38,.035),reverbSend:.13,pan:.02}),
      sf('bass','콘트라베이스','acoustic_bass',-7.1,{...feel(6),...fx('tape',.17),reverbSend:.08}),
      synth('tape','테이프 건반','tape_keys',-12.8,{...feel(6,3,.052),pan:-.25,...fx('tape',.28),reverbSend:.21,sidechain:.14}),
      sf('pno','그랜드 피아노','grand_piano',-7.8,{...feel(8,29),pan:.19,...fx('tape',.12),reverbSend:.26,delaySend:.1}),
      sf('wind','플루트','flute',-9.3,{pan:-.07,...feel(8,2,.036),filterCutoff:.84,delaySend:.26,reverbSend:.47}),
      sf('sax','테너 색소폰','tenor_sax',-10,{pan:.18,...feel(7,33),delaySend:.16,reverbSend:.27}),
      sf('bell','비브라폰','vibraphone',-11.5,{pan:-.3,...feel(9),delaySend:.29,reverbSend:.3}),
      sf('bow','현악','slow_strings',-16.7,{pan:.23,reverbSend:.36,...feel(14)}),
    ],
  },[
    ['station','창가',4,[cut('pno',.55,.83),cut('tape',.55,.86),fade('brush',-20,-12.8)]],
    ['ride','첫 번째 다리',8,[cut('pno',.83,.92),fade('brush',-12.9,-11.9)]],
    ['head','편지',8,[fade('wind',-10,-9),fade('pno',-9.1,-8.2)]],
    ['leaf','접힌 모서리',4,[cut('tape',.56,.93),fade('brush',-17,-12)]],
    ['answer','건너편',8,[fade('sax',-10.8,-9.4),cut('kit',.76,.92)]],
    ['head2','두 번째 편지',8,[fade('wind',-8.7,-9.8),fade('bow',-17,-14.5)]],
    ['home','소인',4,[cut('tape',.86,.54),fade('pno',-9,-12),fade('brush',-13,-21)]],
  ],({section:s,j,i,last,add,seq,hit})=>{
    const inA=s==='station', verse=s==='ride', head=s==='head'||s==='head2', reprise=s==='head2', bridge=s==='leaf', solo=s==='answer', tail=s==='home';
    const stop=last&&(inA||bridge||reprise||tail);
    const part=bridge?middle:changes;
    const c=tail?j:j%part.length;
    const chord=part[c];
    const chunk=chord.length===2?8:16;
    if(tail&&last){
      add('tape',0,[52,55,57,60],7,.52,{strum:.054});
      add('bass',0,29,6.75,.63);
      seq('pno',[[0,[53,60,65],6.2,.65],[2.14,69,5.4,.56],[3.88,72,4.65,.52],[6.18,79,3.7,.42]]);
      add('bell',6.13,77,3.6,.5);
      return;
    }
    const gate=stop?(bridge?11:13):16, odd=j%2;
    const drums=!inA && !(bridge&&j<2) && !(tail&&j>=2);
    if(drums) {
      const kpat=[[[0,.95],[6,.69],[10,.84],[13.1,.48]],[[0,.88],[3.15,.6],[7,.54],[10,.86]],[[0,.94],[5.85,.67],[9.96,.8],[14.03,.62]],[[0,.89],[2.92,.53],[6,.79],[9,.64]]][j%4];
      for(const [x,v] of kpat)if(x<gate)hit(x,36,v);
      for(const x of [4.11,12.16])if(x<gate) {
        hit(x,38,x<6?.76:.77);
        add('rim',x-.065,i%8===3&&x>6?40:38,.58,x<6?.8:.88);
      }
      if(head||verse) {
        for(const x of j%4===0?[0,10]:odd?[0,7]:[0,6,10])add('rim',x,36,.5,x?.53:.75);
        if(j%4===2)add('rim',15.18,37,.49,.39);
      }
      if(!last&&i%3===0)hit(15.02,38,.26);
    }
    if((!inA||j>=2)&&(!tail||j<2)) {
      for(let x=0;x<gate;x+=2) {
        if(bridge&&j<2&&x%4===0)continue;
        const pad=x===14&&odd?46:x%4===0&&head?51:42;
        add('brush',x+(x%4===0?.04:.12),pad,.62,([.51,.76,.48,.69,.55,.82,.43,.71][x/2])*(drums?1:.78));
        if(x===6||x===10&&odd)add('brush',x+1.04,42,.46,.32);
      }
      if(!inA&&(!bridge||j>0)){
        for(const x of [4.14,12.09])if(x<gate)add('brush',x,solo&&j<4||bridge?37:38,.72,x<6?.84:.88);
        for(const x of odd?[3.16,9.08,11.35]:[1.3,7.26,10.94])if(x<gate)add('brush',x,38,.64,.33);
      }
      if(bridge&&j<2||j===0&&head)add('brush',.1,40,6,.44);
      if(j===7&&!stop&&!solo)for(const [x,n,v] of [[11,38,.37],[13.5,38,.51],[14.22,48,.61],[15.13,45,.49]])add('brush',x,n,.54,v);
      if(j===3&&!inA)for(const x of [12.97,13.73,14.31])add('brush',x,37,.52,.35+(x-12.9)*.19);
      if((head||solo)&&j===0)add('brush',0,55,.75,.66);
    }
    for (const [m,[low,voicing]] of chord.entries()){
      const at=m*chunk;
      if((!inA || j>1)&&!(bridge&&j===0)) {
        const next=chord[m+1]?.[0]??part[(c+1)%part.length][0][0];
        add('bass',at+.015,low,chunk===8?4.2:odd?6.15:4.85,.84);
        if(chunk===16){
          add('bass',odd?7.2:6.12,low+7,odd?2.46:1.76,.65);
          add('bass',10.1,low+12,2.04,.74);
        }
        if(at+chunk-2.1<gate) add('bass',at+chunk-2.1,Math.max(28,next+(next>low?-1:1)),1.67,.66);
      }
      const pushes=bridge?[[.08,2.24,.82],[3.08,1.12,.49],[6.1,1.52,.62]]:
        chunk===8?[[.07,4.75,.76],[6.21,1.46,.54]]:odd?[[.09,5.65,.73],[7.18,2.63,.57],[11.12,2.91,.64]]:
        [[.02,4.2,.76],[6.22,1.97,.63],[10.16,3.15,.71]];
      for (const [x,l,v] of pushes)if(at+x<gate&&!(inA&&x>7)){
        const pitches=x===0||x<1?voicing:voicing.slice(1);
        add('tape',at+x,pitches,l,v,{strum:{seconds:.012}});
      }
      if ((reprise||solo&&j>3)&&!last) add('bow',at+.19,voicing.slice(1,3).map(n=>n+12),chunk-.61,.51+.053*(j%4));
    }
    if(inA||verse||tail) {
      seq('pno',rh[j],0,inA?1.06:tail?.86:1);
      if(verse&&j===7)seq('bell',[[9,76,.92,.54],[10.34,77,1.4,.67],[12,79,1.74,.59],[14,76,1.6,.6]]);
      if(verse&&(j===3||j===5||j===6))seq('wind',hook[j].slice(0,2),0,.83);
      if(verse&&j===5)seq('bell',[[2,65,1.45,.46],[5,69,1.45,.59],[7,72,2.6,.57]]);
      if((j===1||j===3)&&!tail)seq('bell',[[8,72,3,.63],[11.14,69,2,.54],[13.2,67,2,.47]]);
    }
    if(head) {
      if(reprise&&(j===1||j===5))seq('wind',j===1?
        [[0,67,2.1,.68],[2.1,69,1.6,.75],[4.2,72,4,.8],[9,76,2.85,.79],[12.2,74,3.23,.69]]:
        [[0,77,3.2,.78],[3.2,76,1.52,.63],[5,72,2.6,.72],[8,69,4.06,.8],[13,65,2.7,.62]]);
      else seq('wind',hook[j].filter(([x])=>x<gate));
      if(reprise&&j===4)seq('pno',[[.04,[52,55,58],2.5,.64],[3.08,[52,55,58],.7,.5],[6,[52,55,58],1.3,.61],[8.05,[55,61,64],4,.72],[14,73,1,.58]]);
      if(odd)seq('pno',rh[j].slice(-3),0,.86);
      else if(!reprise)seq('bell',rh[j].slice(0,2),0,.85);
      if(reprise&&(j===0||j===3||j===6))seq('sax',[[0,57,3.4,.62],[6.1,60,2.7,.59],[11,62,3,.6]],j===3?-4:j===6?-2:0);
    }
    if(bridge) {
      seq('bell',rh[(j+2)%8].filter(([x])=>x<gate),0,.79);
      if(j===2||j===3)seq('pno',rh[j].slice(0,3));
      else for(const [at,p,v] of [[0.1,0,.71],[3.1,0,.45],[6.13,1,.54],[8.16,1,.69],[11.2,2,.59],[14.11,2,.51]]){
        const a=chord[j===1&&at>=8?1:0][1];
        add('pno',at,[a[p],a[p+1],a[0]+12],at===.1||at===8.16?2.26:.86,v,{strum:{seconds:.008}});
      }
    }
    if(solo) {
      const turns=[
        [[0,62,3.12],[3.2,65,1.34,.68],[5.11,67,3.63],[9,69,1.38],[11,65,3.75]],
        [[.15,64,2],[2,60,1.5],[4,57,5.8]],
        [[0,58,.74,.61],[.85,60,1.1],[2.1,62,1.5],[4,65,1.6],[6,69,3.56],[10.2,67,2.75],[13.1,64,1.8]],
        [[0,65,6,.77]],[[6,62,2],[8,61,2.1],[10,64,2.8],[13,67,2.55]],
        [[0,69,2.6],[3,72,4.7],[8.8,69,1.8],[11,65,1.65],[13.3,62,2.2]],
        [[1,58,1],[2,60,1.3],[4,62,3.75],[8,64,3.2],[12,67,3.2]],
        [[.08,65,6.8,.74],[8.12,64,1.7],[10,61,1.94],[12.2,57,2.63]],
      ];
      seq('sax',turns[j]);
      if(odd||j===4)seq('pno',rh[j].slice(j===4?0:-3,j===4?3:undefined),0,.84);
      if(j===7)seq('wind',[[12,69,1.55,.63],[14,72,1.7,.72]]);
    }
  });
}

const voice=(id,label,volume,params,opts={})=>({id,label,engine:'vocal',instrument:'voice',params,volume,...opts});
function sing(add,id,events,offset=0,weight=1) {
  for(const [s,p,l,lyric,v=.8] of events) add(id,s,p+offset,l,v*weight,{lyric});
}

// An eight-bar motif in B minor crosses the break as two unaccompanied
// vowels. The second half reharmonizes it over a descending D/F# pedal.
export function shallows() {
  const coast=[
    [35,[54,59,62,73]],[31,[55,59,62,69]],
    [38,[54,57,62,76]],[33,[52,57,61,71]],
    [35,[54,59,62,69]],[31,[55,59,62,73]],
    [40,[55,59,62,66]],[33,[52,57,62,69]],
  ];
  const high=[
    [31,[55,59,62,69]],[30,[54,57,62,73]],
    [28,[55,59,62,71]],[35,[54,59,62,73]],
    [31,[55,59,62,69]],[30,[54,57,62,76]],
    [33,[52,57,62,71]],[33,[52,57,61,69]],
  ];
  const refrain=[
    [[0,74,5.4,.91],[6,73,1.61,.66],[8,71,3.63,.85],[12,66,2.6,.75]],
    [[0,67,6.9,.83],[8,69,2.2,.68],[11,71,4.52,.88]],
    [[0,69,4.82,.91],[6,66,1.48,.7],[8,64,2.5,.76],[11,62,4.5,.81]],
    [[0,64,7,.82],[10,66,1.46,.69],[12,69,3.58,.86]],
    [[0,74,5.73,.95],[6,73,1.57,.69],[8,71,3.36,.89],[12,78,3.48,.85]],
    [[0,79,3.87,.9],[4,78,3.58,.85],[8,74,5.54,.79],[14,71,1.57,.68]],
    [[0,76,5.16,.93],[6,74,1.86,.78],[8,71,3.42,.8],[12,67,3.48,.78]],
    [[0,69,7.65,.83],[8,73,3.7,.76],[12,69,3.61,.75]],
  ];
  const breath=[
    [[0,74,6,'아',.75],[6,73,2,'+',.68],[8,71,6,'+',.73]],
    [[0,67,8,'우',.69],[8,69,3,'+',.74],[11,71,5,'+',.76]],
    [[0,69,6,'+',.74],[6,66,2,'+',.69],[8,64,6,'+',.67]],
    [],
    [[0,74,6,'아',.78],[6,73,2,'+',.7],[8,71,7,'+',.75]],
    [[0,67,6,'아',.68],[6,69,2,'+',.64],[8,71,7,'+',.77]],
    [[0,76,6,'오',.78],[6,74,2,'+',.7],[8,71,4,'+',.72],[12,67,4,'+',.68]],
    [[0,69,10,'+',.72]],
  ];
  return song({
    title:'물빛이 걷힐 때',genre:'trance',bpm:132,key:'B',scale:'minor',swing:.5,
    master:{targetLufs:-12.9,ceilingDb:-1.5},
    reverb:{space:'hall',decay:.8,damping:.34,gain:-3.3},delay:{beats:.75,feedback:.44,gain:-4.9},
    tracks:[
      kit('trance',-8.9,{params:{kitStyle:'trance',tightness:.44},...fx('tape',.15,.16),reverbSend:.05}),
      sf('tops','상부 리듬','sf2_drums_standard',-10.4,{...feel(3,7,.03),pan:-.18,reverbSend:.18}),
      synth('sub','서브 베이스','velvet_sub',-4.9,{...fx('overdrive',.14),sidechain:.29}),
      synth('under','엇박 베이스','reese_bass',-12.5,{sidechain:.42,filterCutoff:.68}),
      synth('glass','글라스','tide_pluck',-9.3,{pan:.19,delaySend:.49,reverbSend:.23,sidechain:.36}),
      synth('sea','해무','prism_pad',-14.2,{reverbSend:.37,sidechain:.48}),
      sf('felt','그랜드','grand_piano',-9.8,{...feel(6),pan:-.23,delaySend:.36,reverbSend:.64,sidechain:.29}),
      voice('mist','모음 선율',-10.5,{tone:.32,vibrato:.28,breath:.47},{reverbSend:.86,chorusSend:.28,delaySend:.62,sidechain:.31,filterCutoff:.89}),
      synth('air','파도','tidal_air',-13.5,{pan:-.04,reverbSend:.29,sidechain:.49}),
      synth('call','코러스 리드','horizon_saw',-7.8,{reverbSend:.39,delaySend:.36,sidechain:.35}),
      od('halo','와이드 패드','supersaw',{role:'pad',unison:5,detune:26,attack:.17,sustain:.66,decay:.37,release:.84,cutoff:.53,resonance:.16},-17.8,{sidechain:.58,reverbSend:.32}),
      sf('pluck','멀리서','clean_guitar',-14.2,{pan:-.34,reverbSend:.73,chorusSend:.45,delaySend:.56,...feel(5),filterCutoff:.82}),
    ]
  },[
    ['fog','해무',4,[cut('sea',.36,.68),fade('glass',-18,-11)]],
    ['coast','물결',8,[cut('kit',.63,.99),cut('glass',.57,.85),fade('glass',-11,-9.7)]],
    ['wake','항로',8,[cut('halo',.19,.5),fade('halo',-25,-18),cut('under',.52,.76)]],
    ['call','멀리서',8,[fade('mist',-10.7,-9.2),cut('glass',.86,.59),cut('halo',.5,.37)]],
    ['drift','조류',4,[cut('kit',.76,.34),fade('sea',-13,-10)]],
    ['still','정지',4,[cut('sea',.65,.83),fade('mist',-8.2,-7.2)]],
    ['lift','들숨',4,[cut('kit',.61,.98),cut('halo',.23,.77),fade('halo',-20,-15.6),cut('call',.47,.79),fade('call',-14,-8)]],
    ['shine','일출',8,[cut('glass',.67,.91),fade('sea',-15,-15),cut('call',.86,.95),fade('call',-8.1,-7.4)]],
    ['tide','만조',8,[fade('mist',-10.6,-9.4),cut('halo',.75,.54),fade('halo',-16,-18.3)]],
    ['ebb','썰물',4,[cut('kit',.94,.63),cut('glass',.84,.58),fade('call',-9,-17)]],
    ['hush','물빛',4,[fade('air',-13,-22),fade('sea',-13,-24),cut('felt',.89,.51)]],
  ],({section:s,j,i,last,add,seq,hit})=>{
    const fog=s==='fog', coastIn=s==='coast', wake=s==='wake', vox=s==='call', drift=s==='drift', still=s==='still', lift=s==='lift', peak=s==='shine'||s==='tide', encore=s==='tide', ebb=s==='ebb', out=s==='hush';
    const n=(lift?j+4:j)%8;
    const [root,c]=(drift||still||wake||encore?high:coast)[n];
    const grid=!(fog||still||lift||out||drift&&j>=1);
    const gate=last&&(lift||vox||ebb||out)?(out?7:12):16;
    if (out&&last){
      add('felt',.08,[47,54,59,62],6.28,.66,{strum:.033});
      add('felt',3.1,73,4.9,.49); add('glass',5,71,3.74,.43);
      add('sea',0,[54,59,62],6,.43);return;
    }
    if(grid) {
      for(let x=0;x<gate;x+=4) {
        if(!(last&&x===12&&(wake||peak)))hit(x,36,x===0?.99:.91);
        if(!coastIn||j>=2) {
          hit(x+2,46,x===14?.76:.7);
          if(x===4||x===12)hit(x,39,.72);
          if(wake||peak||vox) {
            hit(x+1,42,.42);hit(x+3,42,.56);
            add('tops',x+2.015,42,1,.72);
            add('tops',x+3.01,70,.7,.6);
            if(x===4||x===12)add('tops',x+.07,38,.61,.64);
          }
        }
        if(peak) add('tops',x+1.98,51,.86,j%2?.61:.53);
      }
      if(last&&!drift&&!ebb)for(const x of (vox?[9,11]:wake?[8,11,12,13,14,15]:peak?[10,11,14,14.5,15]:[11,14,15]))if(x<gate)hit(x,38,.31+(x-8)*.051);
      if((wake||peak||vox||ebb)&&j===0){hit(0,49,.86);add('tops',0,49,1,.74);}
      if(!drift&&(!coastIn||j>0))for(let x=2;x<gate;x+=4){
        add('sub',x,root,1.79,x===10?.94:.9);
        if(wake||vox||peak) {
          add('under',x,root+12,1.16,.73);
          if(x!==14||!last)add('under',x+1,root+12+(x===6&&j%2?7:0),.8,.49);
        }
      }
    }
    if(!ebb||j<=2) {
      if(!lift||!last)add('sea',0,c.slice(0,3),gate-.43,.63+(n%4)*.04);
      else add('sea',0,c.slice(0,3),9,.54);
    }
    if(wake||vox&&j<5||lift||peak)
      add('halo',0,c.slice(0,3),gate-(lift&&last?2.2:.61),peak?.81:.72);
    if(fog||out||drift||still||lift||peak&&j===0||coastIn&&j===0) {
      if(lift)add('air',0,60+j*5,gate-.7,.58+.126*j);
      else if(j%2===0||peak)add('air',0,peak?50:43,14.9,peak?.83:.64);
    } else if(last&&s!=='ebb')add('air',0,67,gate-1.1,.64);
    if (!still&&!out&&(!fog||j>=2)&&(!drift||j<2)) {
      const pulse=peak&&j>=4||wake&&j>=4?[0,2,3,5,6,8,10,11,13,14,15]:[0,3,6,8,11,14];
      const triad=[c[0],c[1],c[2],c[0]+12,c[3]];
      const pick=encore?[3,1,2,0,4,2,1,3,2,4,1]:[0,2,3,1,4,2,0,1,2,3,4];
      for(const [idx,x] of pulse.entries())if(x<gate&&(!lift||j>0))add('glass',x,triad[pick[idx]],idx%3?.76:1.42,idx%3===0?.77:idx%2?.5:.63);
    }
    if(fog||still||drift||out||coastIn&&j>=4||ebb||lift) {
      add('felt',0,[root+12,...c.slice(0,2)],5.55,fog?.57:.65,{strum:{seconds:.02}});
      seq('felt',refrain[n].filter(([x])=>x<gate),0,still||lift?.66:.89);
    }
    if((coastIn&&j<4)||wake||vox||ebb) {
      if(!vox||j===3||j===7)seq('pluck',refrain[n].filter(([x],k)=>k<3&&x<gate),-12,wake?.95:.83);
      if(j%4===3)add('pluck',9.3,c[1]+12,2,.57);
    }
    if(vox||encore||still)sing(add,'mist',breath[n],0,still?1:encore?.94:.95);
    if(peak||lift||ebb) {
      const melody=encore&&n>=4?[
        [[0,83,3.8,.84],[4,81,1.8,.74],[6,79,2,.8],[8,78,5.64,.83],[14,74,1.66,.66]],
        [[0,78,3.4,.83],[4,76,3.4,.73],[8,74,5.9,.81]],
        [[0,76,4.97,.87],[6,74,1.75,.74],[8,73,3.62,.83],[12,69,2.73,.72]],
        [[0,71,6.8,.87],[8,73,4.15,.79]],
      ][n-4]:refrain[n];
      if(!ebb||j<2)seq('call',melody.filter(([x])=>x<gate),encore&&n<4?-12:0,lift?.85:1);
    }
    if(lift) {
      for(let x=0;x<gate;x+=j<1?4:j===1?2:j===2?1:x<6?1:.5) {
        const strength=.28+j*.105+.084*x/16+(x%2===0?.12:-.032);
        hit(x,38,strength,.38);
        if(x%2===0)add('tops',x+.048,38,.45,strength*.81);
      }
      if(j===3) {add('tops',9,48,1,.8);add('tops',10,45,1,.85);add('tops',11,41,1,.89);}
    }
  });
}

// A four-on-the-floor band for three singers. The two riff sections return
// in different registers. The last chorus drops to handclaps for four beats.
export function carousel(){
  const harmony={
    g:[31,[55,58,62,65]], f:[29,[58,62,65,69]], e:[39,[55,58,62,63]],
    d:[38,[54,57,60,62]], c:[36,[55,58,60,63]], b:[34,[53,58,62,65]],
    a:[33,[55,57,60,63]], s:[41,[57,60,63,65]], t:[38,[55,57,60,62]],
    h:[35,[56,59,62,65]], u:[43,[55,58,62,67]],
  };
  // The muted trumpet phrases leave the end of the bar for a low answer.
  const mutedLine=[
    [[2,67,1.39,.74],[4,70,1.74,.81],[6,74,4.7,.9],[12,72,1.85,.74],[14,70,1.62,.65]],
    [[0,69,3,.81],[3.13,65,2.56,.67],[6.09,62,4.8,.84]],
    [[1.85,67,1.09,.7],[3,70,1.22,.77],[4.52,72,1.26,.75],[6,75,4.15,.91],[11,74,1.8,.71],[13,70,2.7,.78]],
    [[0,69,2.6,.77],[3,67,1.85,.7],[5,66,5.75,.83,{articulation:'fall'}]],
    [[0,70,4.23,.87],[5,72,1.54,.72],[7,74,3.71,.79],[11,70,2,.7],[14,67,1.83,.65]],
    [[0,63,2.78,.74],[3,67,1.47,.72],[5,70,2.45,.85],[8,72,4.7,.9]],
    [[0,75,2.1,.81],[3,74,1.47,.77],[5,72,3.78,.76],[10,69,1.53,.71],[12,66,1.56,.7],[14,69,1.91,.76]],
    [[0,67,4.67,.88]],
  ];
  const bows=[
    [[0,79,4.47,.92],[6,77,3.31,.85],[10.95,74,3,.87],[14,72,1.79,.71]],
    [[0,70,3,.85],[3,72,2.95,.75],[6,74,6.37,.93],[13,77,1.48,.76],[15,79,.98,.7]],
    [[0,82,4.86,.92],[5,81,1.7,.7],[7,79,5.61,.89],[13,75,2.64,.7]],
    [[0,74,4.54,.85],[5,72,1.82,.76],[7,69,1.77,.72],[9,66,3.37,.79]],
    [[0,79,4.65,.94],[6,77,3.5,.88],[11,74,3,.79],[14,72,1.9,.67]],
    [[0,75,3.03,.81],[3.05,74,2.83,.73],[6,72,6.12,.93],[13,70,1.52,.68],[15,67,.94,.7]],
    [[0,69,3,.76],[3,72,2.88,.8],[6,78,3.87,.86],[10,81,2.63,.9],[13,84,2.71,.92]],
    [[0,82,3.09,.91],[3.1,81,2.79,.81],[6,79,4.84,.93]],
  ];
  const steps=[
    [[0,0,2.57,.96],[3.06,0,.56,.32],[4.13,12,1.3,.79],[6,7,1.12,.74],[8,0,2.75,.91],[11,7,.74,.58],[12.08,12,1.65,.83]],
    [[0,0,1.8,.92],[2,12,1.35,.77],[4,0,1.74,.83],[6,12,.75,.73],[7.11,12,.54,.32],[8,0,2.21,.94],[10.93,12,1.46,.86],[13,7,.78,.63]],
    [[0,0,2.81,.96],[3,7,1.23,.69],[5,10,1.12,.7],[6.48,12,1.35,.82],[8,0,1.64,.89],[10,12,1.23,.75],[12,7,1.56,.8]],
    [[0,0,1.68,.94],[2,12,.86,.77],[4,0,2.53,.85],[7,7,.65,.53],[8,12,2.46,.91],[11,7,.81,.68],[12,0,1.79,.77]],
  ];
  const guitar={strum:{seconds:.007}},shell={strum:{seconds:.013}};
  const songMap={curtain:'gfed',step:'gfedgcdg',round:'gfedgcdg',conga:'gcad',orbit:'ebcsbhed',
    lift:'gfedgcdg',floor:'cetd',last:'gfedgcdg',ride:'cedg'};
  return song({
    title:'금요일 회전목마',genre:'disco',bpm:119,key:'G',scale:'minor',swing:.508,
    master:{targetLufs:-13.28,ceilingDb:-1.5},
    reverb:{decay:.45,damping:.54,gain:-5.6},delay:{beats:.75,feedback:.22,gain:-8.7},
    tracks:[
      ...discoChoir,
      sf('kit','플로어 킷','sf2_drums_room',-9.65,{...feel(3,22,.026),...fx('tape',.18,.22),compression:.28,reverbSend:.09,eqHigh:1.5,eqLow:1.2}),
      sf('floor','킥과 손뼉','sf2_drums_standard',-12.15,{...fx('tape',.21,.11),filterCutoff:.96,eqLow:.74}),
      sf('latin','탬버린과 콩가','sf2_drums_jazz',-13.85,{...feel(6,44,.06),pan:.21,reverbSend:.21,highpassHz:113,eqHigh:1.83}),
      sf('low','댄스 베이스','finger_bass',-9.65,{...feel(4,47,.022),...fx('tape',.18,.06),highpassHz:36,eqLow:.65,midHz:720,eqMid:.9,compression:.55,filterCutoff:.84}),
      sf('cut','업스트로크','funk_guitar',-14.4,{...feel(5,12),pan:-.57,reverbSend:.13,highpassHz:210,...fx('tape',.17),compression:.38,eqHigh:1}),
      sf('wah','뮤트 기타 응답','muted_guitar',-12.7,{pan:.56,...feel(4,59),...fx('overdrive',.22,.16),reverbSend:.14,delaySend:.04,highpassHz:168}),
      sf('keys','일렉트릭 피아노','rhodes',-15.3,{pan:.09,...feel(7,158),highpassHz:150,reverbSend:.23}),
      sf('high','제1 바이올린','strings',-5.45,{pan:-.25,...feel(6,47),reverbSend:.32,chorusSend:.55,highpassHz:195,midHz:2550,eqMid:-1.32,eqHigh:1.1}),
      sf('hold','저음 현악','slow_strings',-10.4,{pan:.32,reverbSend:.33,chorusSend:.47,...feel(9,87),highpassHz:96}),
      sf('brass','호른 섹션','brass_section',-10.5,{...feel(6,345,.033),...fx('tape',.16,.04),pan:.14,reverbSend:.27,compression:.29}),
      sf('bari','바리톤','baritone_sax',-10.9,{pan:-.13,...feel(4,98),reverbSend:.18,compression:.33}),
      sf('solo','뮤트 트럼펫','muted_trumpet',-7.2,{pan:.06,...feel(5,45,.027),reverbSend:.31,delaySend:.12,midHz:2750,eqMid:-1.7,compression:.27}),
      sf('pizz','피치카토','pizzicato',-11.7,{pan:.31,...feel(4,13),reverbSend:.27}),
    ]
  },[
    ['curtain','첫 회전',4,[cut('low',.66,.85),fade('kit',-12,-9.7)]],
    ['step','금요일 밤',8,[fade('keys',-14.1,-16.1),fade('cut',-13.2,-12.7)]],
    ['round','회전목마',8,[fade('cut',-13.6,-12.98),fade('high',-9.3,-6.9)]],
    ['conga','손뼉',4,[fade('latin',-11.2,-9.3),cut('low',.65,.86)]],
    ['orbit','샹들리에',8,[fade('high',-4.5,-5.2),fade('latin',-14.2,-13.3)]],
    ['lift','마지막 종',8,[fade('high',-9.9,-6.6),fade('top',-7.3,-6.9)]],
    ['floor','두 사람',4,[fade('kit',-15,-9.5),fade('low',-12.5,-9.65)]],
    ['last','한 번 더',8,[fade('top',-6.7,-7),fade('high',-9.7,-6.35)]],
    ['ride','새벽 한 시',4,[fade('high',-5.5,-4.5),fade('cut',-14.3,-16.5)]],
  ],({section:s,j,last,i,add,seq,hit})=>{
    const intro=s==='curtain',verse=s==='step',percussion=s==='conga',bridge=s==='orbit',
      rest=s==='floor',end=s==='ride',lift=s==='lift',final=s==='last';
    const chorus=lift||final||s==='round',odd=j%2;
    const map=songMap[s], [root,chord]=harmony[map[j]],next=harmony[map[j+1]??'g'][0];
    const stop=last&&!chorus,gate=stop?(percussion||rest?10:12):16;
    const bare=final&&!j||rest&&j<2||percussion&&j===0;
    const walk=!bare&&!(intro&&j===0);
    function section(x,notes,len,v=.85,mode='accent'){
      add('brass',x,notes,len,v,{articulation:mode});
      add('bari',x+.066,(Array.isArray(notes)?notes[0]:notes)-12,len*.92,v*.91,{articulation:mode});
    }
    if(end&&last){
      for(const [k,t] of [0,3,6].entries()){
        const len=k===2?4.4:1.24;
        section(t,[62,70],len,.88,k===2?'fall':'accent');
        add('low',t,31,len,.94);
        add('keys',t,[55,58,62,67],len,.82);
        add('high',t,[74,79],len,.87);
        add('floor',t,36,.75,.96);
        hit(t,k===2?49:40,.95);
      }
      return;
    }
    if(chorus)singDisco(add,j,final?2:lift?1:0);
    // A single bass drum carries the sub. The room mic supplies the attack.
    for(let q=0;q<gate;q+=4){
      if(walk||rest&&j===1){
        add('floor',q,36,1.21,q===0?.98:q===8?.92:.87);
        hit(q+.026,36,q===0?.77:.66);
      }
      if((q===4||q===12)&&!(intro&&!j||rest&&j===0)){
        if(!bare)hit(q+.077,38,q===12?.94:.86);
        add('floor',q+.13,39,.81,bare?.61:chorus?.76:.68);
        if(final||lift||percussion)add('latin',q+.19,54,1,.88);
      }
      if(walk&&q+2<gate){
        hit(q+.048,42,.41);
        if(j===2||j===6||bridge)hit(q+1.08,42,.31);
        hit(q+2,46,(q===6?.83:.73));
        if(odd||q===12)hit(q+3.29,44,.47);
        if(chorus||bridge||end)add('latin',q+2.033,54,.63,.62);
      }
    }
    if(!j&&!rest&&!percussion&&!final||j===4&&chorus||j===1&&final){
      hit(0,49,.78);add('latin',.12,54,.81,.57);
    }
    if((!last&&j%4===3||last&&chorus)&&!bare){
      for(const [x,p,v] of [[9.12,38,.39],[11,48,.7],[13.49,45,.76],[14.1,43,.74],[15.09,41,.89]])hit(x,p,v);
    }
    if(stop){
      hit(6,40,.83);hit(8,40,.89);
      if(!rest)hit(9.13,45,.65);
      if(gate>10)hit(10,40,.91);
    }
    if(percussion||odd&&!bare||bridge&&j>1){
      const fill=percussion&&odd?[[0,64,.76],[1,63,.55],[2,62,.9],[4,63,.86],[5.2,63,.59],[6,64,.89],[8,62,.68],[9,64,.67],[10,63,.77],[11,62,.66],[12,64,.8],[13.25,63,.54],[14,64,.91],[15,62,.76]]:
        [[1,64,.58],[3.06,62,.73],[6.14,63,.75],[7.15,62,.41],[10.1,64,.67],[11,63,.48],[13,62,.76],[15.15,64,.72]];
      for(const [x,p,v] of fill)if(x<gate)add('latin',x,p,.6,v);
    }
    if(walk){
      const figure=(bridge?(j+1):chorus?j%4===0?1:j%4===1?0:j:j)%4;
      const movement=steps[figure];
      for(const [x,m,l,v] of movement)if(x<gate){
        const note=root+(m===10&&[39,34].includes(root)?9:m);
        add('low',x+.039,note,Math.min(l,gate-x),v);
      }
      if(!stop){
        if((verse||chorus)&&j===3){
          add('low',14.07,36,.74,.71);add('low',15.04,34,.81,.83);
        }else{
          const toward=next+(next>root?-1:1);
          add('low',14.02,odd?root+12:root+7,.84,.77);
          add('low',15.03,toward,.82,.81);
        }
      }
      const chop=chord.slice(1);
      if(!percussion||j===2){
        for(const [q,v] of (odd?[[1,.62],[3,.77],[5,.37],[6.02,.83],[9,.56],[13,.76],[14.15,.56]]:
          [[2.09,.81],[3,.42],[5.08,.64],[7,.53],[10,.84],[11,.48],[14.01,.78]])){
          if(q>=gate||bridge&&j<2&&q<8||verse&&odd&&q>10||chorus&&j===6&&q>=8)continue;
          add('cut',q,chop,v>.74?.86:.45,v,guitar);
        }
      }
      // Separate muted single notes answer the rhythm guitar.
      if(!intro&&!rest&&(!chorus||lift||j>3)){
        const answers=odd?[[0,0],[4.08,1],[7,2],[10,1],[11,0]]:[[.04,2],[6,1],[9.08,0],[12.02,2],[15,1]];
        for(const [x,k] of answers)if(x<gate&&(!percussion||x>=6))
          add('wah',x,chord[k]-(k===1?0:12),k===1?1.56:.82,k===1?.81:.69);
      }
    }
    if(!percussion&&(!bare||rest)){
      add('keys',.086,chord,rest?12.34:odd?5.47:7.2,rest?.74:.59,shell);
      if(!stop&&!rest&&!chorus)add('keys',10.05,chord.slice(0,3),3.24,.53,guitar);
    }
    if(verse){
      seq('solo',mutedLine[j],0,.95);
      if(odd){
        add('hold',0,chord.slice(0,2),6.17,.56);
        if(!last){
          seq('bari',j===1?[[10.2,46,1.04,.83],[12,50,1.54,.77],[14,53,1.6,.9]]:
              j===3?[[11,54,1.33,.77],[13,50,2.06,.88]]:[[12,48,1.46,.75],[14,55,1.58,.83]]);
        }else{
          for(const x of [6,8,10])section(x,[62,70],1.35,.84);
        }
      }else if(j>0){
        for(const [k,x] of [1,3.12,6.06,10].entries())add('pizz',x,chord[k]+12,1.1,.68);
      }
    }
    if(intro||bridge||end){
      const melody=bridge?[[0,79,3.3,.86],[3.6,82,2.1,.84],[6,79,4.85,.91],[12,75,3,.78]]:bows[j];
      const bridgeLine=[
        melody,[[0,77,2.63,.85],[3,74,2.44,.83],[6,70,6.51,.91]],
        [[0,75,2.8,.88],[3,79,2.64,.84],[6,82,5.42,.93],[12,79,2.87,.79]],
        [[0,81,3,.88],[3,79,2.61,.79],[6,77,6.24,.93]],
        [[0,74,4.3,.85],[5,77,2.73,.78],[8,82,4.56,.91],[13,81,2.8,.8]],
        [[0,80,2.75,.87],[3,77,2.83,.79],[6,74,5.9,.88],[13,71,2.78,.81]],
        [[0,70,2.78,.8],[3,75,2.34,.83],[6,79,3.74,.91],[10,82,2.65,.82],[13,86,2.86,.9]],
        [[0,81,3,.88],[3,78,2.85,.85],[6,74,4.82,.93]]
      ];
      const air=bridge?bridgeLine[j]:end?[bows[5],bows[2],bows[6]][j]:melody;
      seq('high',air.filter(([x])=>x<gate));
      seq('hold',air.filter(([x])=>x<gate),-12,.85);
      if(intro&&!j){
        for(const x of [0,6])section(x,[62,70],x?1.25:2.15,.81);
        add('low',0,31,5.64,.95);
      } else if(odd&&!stop){
        section(10.18,[chord[1],chord[3]],1.25,.8);
        section(13.06,[chord[2],chord[3]+5],1.83,.81,'fall');
      } else if(stop)for(const x of [0,3,6,8,10])section(x,x<6?[60,66]:[62,69],1.23,.81);
      else if(bridge)for(const x of [3,7.03,11,14.02])add('bari',x,root+12,1.45,.81);
    }
    if(chorus){
      if(!bare){
        if((j%2===0||final)&&j!==7)add('hold',.14,chord.slice(0,2),11.76,.62);
        if(odd&&j<7){
          // Answer a held syllable, never bury its consonant.
          const tones=j===1?[65,70,74]:j===3?[66,69,74]:[63,67,72];
          section(10.88,tones[0],1.25,.82);
          section(12.97,tones[1],.99,.8);
          section(14.16,[tones[0],tones[2]],1.64,.91,j===3?'fall':'accent');
        }else if(j<7){
          const response=j===2?[75,79,82]:j===6?[72,78,81]:[74,77,79];
          if(lift||final||j===6)for(const [k,x] of [7.06,10.09,12.9].entries())add('high',x,response[k],2.86,.71+.06*k);
        }
      }
      if(final&&j===0)for(const x of [2,6.05,10,14.1])add('pizz',x,[62,70],1.24,.82);
      if(last){
        add('high',1.8,[74,79],9.43,.84);
        if(final)section(12.1,[62,70],2.92,.81,'fall');
      }
    }
    if(percussion&&j){
      const fill= j===1?[[1.02,48,1.39,.86],[3,55,1.16,.77],[6,58,2.49,.92],[10,55,1.77,.79],[13,51,2.1,.86]]:
        [[0,50,1.68,.83],[3,54,1.7,.81],[6,57,1.35,.88],[8,60,1.23,.87]];
      seq('bari',fill);
      if(last)for(const [k,x] of [0,3,6,8].entries())section(x,[57,60,62,66][k],1.32,.8+.044*k);
    }
    if(rest){
      for(const [k,x] of [0,3,6,8.04,10,13,14].entries())if(x<gate)add('pizz',x,chord[[0,1,2,3,2,0,1][k]]+12,k===2?1.6:.98,k%2?.71:.81);
      add('hold',0,chord.slice(0,2),gate-1.34,.71);
      if(last)section(6,[62,66],2.19,.9,'fall');
    }
  });
}

// Lyrics remain in their original spelling. '+' is a sung continuation,
// with the consonant delayed to the last vowel in a melisma.
export function paperMoon() {
  // The opening jump from F to A starts both halves of the chorus.
  // The second syllable is usually weaker. The two-line phrases share a breath.
  const verse=[
    ['잠든연못',[62,65,64,62],[1.8,4.65,8.02,10.37],14.6],
    ['바람이일어+',[64,67,69,67,64,62],[.15,2.72,4.95,7.19,9.27,12.26],15.27],
    ['하얀달이',[65,67,69,72],[1.21,3.64,6.94,11.2],14.91],
    ['잘게부서져',[69,67,65,64,62],[0,2,4.77,6.94,9.01],12.08],
    ['물결마다',[62,67,70,69],[0,3.12,5.67,9.26],14.68],
    ['너를그리다',[67,65,64,65,69],[.34,2.82,6.43,8.68,11.06],14.23],
    ['젖은소매에',[70,69,67,65,62],[.1,2.4,4.97,8.69,11.42],15.53],
    ['별이고였어',[64,65,67,69,73],[0,2.21,4.62,7.01,9.29],12.18],
  ];
  const climb=[
    ['한걸음더+',[67,69,70,74,72],[0,2.53,4.8,7.14,12],15.49],
    ['손을내밀면',[72,69,67,65,64],[.25,2.59,5.03,7.86,10.66],14.15],
    ['흩어진빛이',[67,69,70,72,74],[.18,2.58,5.02,7.56,10.77],15.14],
    ['모여+',[69,73,76],[0,4.03,7.81],10.99],
  ];
  const chorus=[
    ['달을접어+',[65,69,70,74,72],[0,2.04,4.92,7.55,12.27],15.47],
    ['보낼게+',[67,69,72,67],[.2,3.07,6.09,10.16],13.4],
    ['네창문에',[69,72,74,72],[1.26,3.84,6.15,10.88],15.7],
    ['닿을때까지',[69,67,65,64,62],[.11,2.54,4.83,7.05,9.36],12.18],
    ['달을접어+',[65,69,70,74,72],[0,2.04,4.92,7.55,12.27],15.47],
    ['보낼게+',[69,72,74,69],[.15,3.06,6.05,9.76],13.22],
    ['이노래를+',[70,72,74,77,74],[1.36,4.01,6.15,9.92,13.17],16],
    ['따라와+',[76,73,74,69],[0,3,6,11],14],
  ];
  const quiet=[
    ['소리없는',[65,67,70,69],[1.02,4.05,6.33,9.88],14.7],
    ['저편의너도',[67,69,72,74,72],[.02,2.51,5.37,8.08,10.91],14.54],
    ['같은달을',[69,65,64,62],[1.77,4.2,6.63,11.29],14.47],
    ['보고있을까',[64,65,67,69,73],[0,2.21,4.61,7.07,9.53],12.07],
  ];
  const roots={
    d:[38,[53,57,62,64]],c:[36,[52,55,60,64]],b:[34,[53,58,62,65]],a:[33,[52,57,61,67]],
    m:[33,[52,57,60,64]],g:[31,[50,55,58,62]],f:[29,[53,57,60,65]],v:[35,[51,54,59,63]],
  };
  const fanfare=[
    [[0,74,2.74,.94],[3,72,2.1,.84],[6,69,1.6,.79],[8,70,2.6,.9],[11,74,1.7,.77],[13,77,2.54,.88]],
    [[0,76,2.59,.91],[3,72,2.34,.82],[6,67,1.6,.71],[8,69,3.5,.84],[12,67,1.8,.68],[14,64,1.6,.71]],
    [[0,69,2.72,.9],[3,72,2.57,.81],[6,76,1.47,.77],[8,79,2.71,.86],[11,76,1.67,.82],[13,72,2.34,.77]],
    [[0,77,4.44,.92],[5,76,1.25,.67],[7,74,4.36,.83],[12,69,1.51,.71],[14,65,1.65,.69]],
    [[0,67,2.63,.88],[3,70,2.14,.8],[6,74,1.52,.78],[8,79,4.3,.89],[13,77,2.54,.78]],
    [[0,76,2.72,.82],[3,77,1.64,.79],[5,76,1.62,.74],[7,74,3.6,.86],[11,69,1.77,.68],[13,65,2.74,.75]],
    [[0,70,2.74,.81],[3,72,2.23,.77],[6,74,1.78,.83],[8,77,2.73,.91],[11,79,2.1,.81],[14,77,1.68,.82]],
    [[0,76,3.66,.83],[4,73,1.63,.72],[6,69,2.66,.89],[9,73,1.71,.79],[11,76,3.8,.83]],
  ];
  function line(add,id,[words,pitches,times,end],shift,quiet,lower=false){
    if(words.length!==pitches.length||times.length!==pitches.length)throw Error(words);
    for(let k=0;k<words.length;k++) {
      const x=times[k], tied=words[k+1]==='+';
      const below={62:58,64:60,65:62,67:64,69:65,70:67,72:69,73:69,74:70,76:73,77:74};
        const harmony=lower?(below[pitches[k]]??(pitches[k]-3))-pitches[k]:0;
      const note=pitches[k]+shift+harmony;
      const sustained=(times[k+1]??end)-x>=3.84;
        const v=(.742+(k===0?.126:sustained?.113:k%2===0?.022:-.063)+(tied?.024:0))*(words[k]==='+'?.89:1)*quiet;
      const pause=(words==='달을접어+'&&k===1||words==='보낼게+'&&k===0)?.36:.063;
      add(id,x,note,(times[k+1]??end)-x-(tied?0:pause),v,{lyric:words[k]});
    }
  }
  return song({
    title:'달을 접어',genre:'vocal-synth',bpm:166,key:'D',scale:'minor',swing:.5,
    master:{targetLufs:-13.3,ceilingDb:-1.5},
    reverb:{space:'hall',decay:.44,damping:.46,gain:-6.3},delay:{beats:.75,feedback:.3,gain:-7.8},
    tracks:[
      voice('lead','노래',-5.1,{vibrato:.43,tone:.52,breath:.18,formant:-.13,enunciation:1.02,inhaleLevel:.41},
        {reverbSend:.344,delaySend:.124,highpassHz:132,eqLow:-.9,midHz:3180,eqMid:-1.96,eqHigh:.76,deEss:.57,compression:.34}),
      voice('double','아래 화음',-13.1,{vibrato:.25,tone:.46,breath:.28,inhaleLevel:.12,formant:.19,enunciation:.88},
        {pan:.16,reverbSend:.43,delaySend:.19,chorusSend:.19,highpassHz:152,deEss:.55,compression:.27}),
      sf('kit','록 킷','sf2_drums_room',-9.74,{...fx('tape',.3,.26),...feel(2,36,.029),reverbSend:.13,eqHigh:1.34,eqLow:1.2,compression:.47}),
      sf('floor','킥과 라이드','sf2_drums_standard',-12.47,{filterCutoff:.94,eqLow:1.4,midHz:340,eqMid:-2,compression:.33}),
      sf('low','베이스','finger_bass',-9.35,{...fx('overdrive',.31),filterCutoff:.82,compression:.47,highpassHz:37,midHz:780,eqMid:.93}),
      sf('key','질주 피아노','grand_piano',-9.7,{pan:-.25,...feel(4,62,.053),reverbSend:.24,highpassHz:137,midHz:2460,eqMid:-1,compression:.31}),
      sf('bow','현악 대선율','strings',-11.2,{pan:.28,...feel(7,21),reverbSend:.36,highpassHz:158,chorusSend:.46}),
      sf('horn','트럼펫','trumpet',-7.9,{pan:.11,...feel(4,82,.036),reverbSend:.36,delaySend:.16,midHz:3000,eqMid:-1.73,compression:.36,highpassHz:172}),
      sf('second','화음 금관','brass_section',-12.47,{pan:-.21,reverbSend:.23}),
      sf('edge','리듬 기타 L','overdrive_guitar',-5.68,{pan:-.74,...fx('overdrive',.54,.18),reverbSend:.073,compression:.35,highpassHz:93,midHz:2460,eqMid:-1.33}),
      sf('other','리듬 기타 R','overdrive_guitar',-6.42,{pan:.74,...fx('distortion',.36,.15),reverbSend:.1,...feel(5,312),highpassHz:135,midHz:1550,eqMid:-1.25}),
      sf('flute','바람 소리','flute',-9.42,{pan:.29,...feel(6,888),reverbSend:.57,delaySend:.21,highpassHz:226}),
      sf('shiver','활 트레몰로','tremolo_strings',-14.3,{pan:-.36,reverbSend:.48,...feel(6,136)}),
      sf('ray','바이올린 응답','violin',-10.9,{pan:-.12,highpassHz:230,reverbSend:.34,delaySend:.24,filterCutoff:.83}),
      sf('bell','글로켄슈필','glockenspiel',-12.6,{pan:-.29,reverbSend:.4,delaySend:.31}),
      sf('riser','심벌과 탐','sf2_drums_room',-15.7,{pan:.21,reverbSend:.32}),
    ],
  },[
    ['intro','접힌 달',4,[cut('edge',.52,.9),fade('key',-7.8,-9.7)]],
    ['verse','연못',8,[fade('lead',-5.2,-4.5),fade('key',-9.5,-11.6)]],
    ['pre','한 걸음',4,[fade('bow',-14,-10.4),cut('edge',.61,.86)]],
    ['chorus','달을 접어',8,[fade('lead',-3.59,-3.63),fade('key',-10.5,-9.9)]],
    ['solo','금빛 날개',8,[fade('horn',-7.1,-5.63),fade('bow',-11.6,-10.32)]],
    ['quiet','너의 창',4,[fade('lead',-6,-4.8),cut('key',.71,.96)]],
    ['move','달의 뒷면',4,[fade('key',-8.4,-7.9),cut('edge',.58,.85),fade('bow',-15,-11)]],
    ['final','편지를 띄워',8,[fade('lead',-3.64,-3.48),fade('double',-12.2,-11.3),fade('key',-11.6,-10.4)]],
    ['echo','따라와',4,[fade('lead',-3.86,-4.62),fade('double',-12.8,-14.3)]],
    ['outro','여명',4,[fade('horn',-7.6,-8.5),fade('bow',-11,-13.2)]],
  ],({section:s,j,last,add,hit,seq})=>{
    const start=s==='intro',a=s==='verse',pre=s==='pre',h=s==='chorus',solo=s==='solo',q=s==='quiet',lastHook=s==='final',end=s==='outro',change=s==='move',echo=s==='echo';
    const full=h||solo||lastHook||end||echo, odd=j%2, up=lastHook||end||echo?2:0;
    const key=start?'bcma':a?'dcbdgmba':pre?'gcba':q?'bcda':change?'bgcv':echo?'gbad':end?'bcad':'bcmdgdba';
    const [r,voicing]=roots[key[j]];
    const root=r+up, chord=voicing.map(k=>k+up);
    const gate=last&&(pre||q||start||solo||change||echo)?12:16;
    const ringing=q||change&&j<2||start&&j<2||lastHook&&!j;
    if(end&&last) {
      hit(0,49,.85); hit(0,36,.93);
      add('low',0,40,6,.84);
      add('edge',0,[40,47,52],5.5,.77);
      add('other',.11,[47,52,59],5.42,.74);
      add('ray',0,76,5,.75);
      add('bow',0,[64,67,71],8,.71);
      add('horn',0,76,5.15,.84);
      seq('key',[[0,52,3.8,.73],[1,59,3.8,.7],[2,64,4,.72],[3,67,4,.65],[4,71,4,.68],[5,76,4.1,.7],[6,83,4,.73]]);
      add('bell',7,88,3,.59);return;
    }
    if(a||pre||h||q||lastHook) {
      let lyric=(a?verse:pre?climb:q?quiet:chorus)[j];
      if(lastHook&&j===0)lyric=['달을접어+',[65,69,70,74,77],[0,2.15,4.62,7.66,12.29],15.56];
      if(lastHook&&j===5)lyric=['보낼게+',[69,72,74,77],[.32,3.32,6.14,9.69],13.08];
      if(lastHook&&j===7)lyric=['따라와+',[69,73,74,73],[0,3,6,9],13];
      line(add,'lead',lyric,up,q?.94:1);
      if(lastHook&&j!==2||h&&[0,4,5,7].includes(j))line(add,'double',lyric,up,.9,true);
      if(h&&j===7)add('bell',14,76,1.37,.68);
    }
    if(echo) {
      if(j===1)line(add,'lead',['이노래를+',[70,72,74,72,70],[0,3,6,9,12],15],up,.95);
      if(j===2)line(add,'lead',['따라와',[69,73,74],[0,3,6],16.08],up,.95);
      if(j===3)line(add,'lead',['+',[74],[0],8],up,.94);
      if(j===2)line(add,'double',['따라와',[69,73,74],[0,3,6],15.4],up,.9,true);
      if(j===0)seq('horn',fanfare[4],up,.82);
    }
    if(change) {
      const turn=[[74,77,76,74],[79,77,74,70],[72,76,79,84],[83,78,75,71]][j];
      for(const [k,p] of turn.entries())if(k*4<gate)add('key',k*4,p,2.54,.89);
      if(j===3)seq('riser',[[0,49,1,.55],[6,48,.6,.45],[7,45,.6,.56],[8,43,.6,.78]]);
    }
    if(a&&[1,3,5,7].includes(j)||pre&&j===1||q&&j===1){
      const cur=pre?[74,72,69]:q?[76,74,72]:[[76,74,72],[69,65,67],[72,69,67],[76,73,69]][(j-1)/2];
      seq('flute',[[10.78,cur[0],1.55,.69],[12.32,cur[1],1.45,.57],[13.77,cur[2],2.15,.71]]);
    }
    if(pre||change||solo&&j>=4||start&&j===1||lastHook&&!j)
      add('shiver',.04,[chord[0],chord[2]],gate-1.35,odd?.71:.59);
    if(lastHook&&!j){
      add('bell',.06,79,6.57,.88);
      add('low',.02,root,6.57,.73);
      for(const [i,t] of [8,9.05,10.1,11,12,13,14,14.52,15].entries())hit(t,i<6?38:48,.4+.058*i);
    }
    if(!ringing){
      const kicks=q?[0,8]:pre&&j<2?[0,6,10]:a&&j<4?[0,7,10]:odd?[0,3,6,8,11,14]:[0,2,6,8,10,14];
      for(const x of kicks)if(x<gate) {
        hit(x,36,x%4===0?.96:.72);
        add('floor',x,36,.6,x%4===0?.89:.61);
      }
      for(const x of q?[8]:[4,12])if(x<gate)hit(x+.04,38,.92);
      for(let x=0;x<gate;x+=2) {
        hit(x,full&&j>=4?51:odd&&x===14?46:42,x%4===0?.61:.72);
        if(full&&(x===4||x===12))add('floor',x+.09,38,.5,.66);
      }
      if(j%4===0||j===2&&start)hit(0,49,.83);
      if(last||j===3) {
        const roll=last&&q?[.1,4,6,8,9,10,11]:[8,9.1,10,10.5,11.2,12,13,14,15];
        for(const [k,x] of roll.entries())if(x<gate)hit(x,[38,38,50,50,48,48,45,43,41][k],.51+.046*k);
      }
    }
    if(!ringing) {
      const steps=full?[0,2,4,6,8,10,12,14]:a&&j<4||q?[0,6,10]:[0,3,6,8,12,14];
      for(const [k,x] of steps.entries())if(x<gate)
        add('low',x,root+(x===6?7:x===14?12:0),q?3.4:full?1.76:2.49,k%2?.72:.85);
    }
    const keys=chord.concat(chord.slice(1).map(n=>n+12));
    const arpeggio=odd?[3,2,1,0,1,2,3,4,5,4,3,2,1,2,0,1]:[0,1,2,3,4,2,3,1,0,2,4,5,4,3,2,1];
    const slow=q||(a&&j<4)||lastHook&&!j;
    for(let x=0;x<gate;x+=slow?2:1) {
      if(!slow&&((x===7&&!solo)||(pre&&x===13)))continue;
      const pitch=keys[arpeggio[x]];
      add('key',x,pitch,slow?1.86:1.12,(x%4===0?.81:x%2?.51:.64)*(ringing?1.1:1));
      const left=root+(x%8===0?12:19);
      if(!slow&&x%4===0)add('key',x,left===pitch?left-12:left,2.68,.63);
    }
    if(ringing||a&&odd||q||lastHook&&odd) {
      const notes=(start||q)?[2,3,1]:[2,1];
      for(const [k,n] of notes.entries())add('bell',k===0?0:k===1?6:10,chord[n]+12,2.47,.66-.044*k);
    }
    if(full||pre||a&&j>=4||q||change){
      add('bow',0,chord.slice(1,3),6.9,q?.55:.67);
      add('bow',7.82,[chord[0]+12,chord[2]+12],gate-8.17,solo?.55:.68);
      if((h||lastHook)&&odd&&!last&&j!==5)for(const [k,x] of [10,12,14].entries())
        add('bow',x,chord[k]+12,1.86,.65+.037*k);
    }
    if((full||pre&&j>=2||start&&j>=2||change&&j>=2)&&!ringing) {
      const pattern=odd?[[0,2.71],[3,1.61],[6,4.52],[11,1.35],[14,1.81]]:
          (h||lastHook)&&j%4===0?[[0,4.53],[5,1.6],[8,5.61],[14,1.57]]:
          [[0,1.86],[2,1.19],[5,2.97],[8,1.48],[10,1.59],[12,3.52]];
      for(const [x,l] of pattern)if(x<gate){
        const open=l>2.1;
        add('edge',x,open?[root+12,root+19,root+24]:root+12,Math.min(gate-x,l),open?.86:.72,{strum:{seconds:.004}});
        if((open||lastHook||solo)&&x+.12<gate)
          add('other',x+.12,open?[root+19,root+24]:[root+12,root+19],Math.min(gate-x-.12,l*.91),open?.82:.64,{strum:{seconds:.008}});
      }
    }
    if(start||solo||end){
      const idx=end&&j===2?7:j;
      const lead=fanfare[idx].filter(([x])=>x<gate);
      const phrase=lead.map(([x,p,l,v],k)=>[x,p,l,v,{articulation:k===0?'accent':l>=2.29?'legato':l<1.5?'staccato':'tenuto'}]);
      if(start&&j<2||solo&&(j===2||j===3)){
        seq('flute',phrase,up,.99);
        seq('key',lead,up+12,.93);
      }else seq('horn',phrase,up,.95);
      if(solo&&j>=4||end||start&&j>1){
        seq('second',lead.filter(([x])=>x%2===0),up-12,.72);
        seq('ray',lead,up,.87);
      }
      if(solo&&j>=4)seq('key',lead,up+12,.88);
      if(solo&&j===3)seq('horn',[[7,74,4.7,.79,{articulation:'tenuto'}],[12,76,2,.75],[14,77,1.94,.9]]);
    }
    if((h||lastHook)&&[1,3,5].includes(j)){
      const jump=j===1?[76,79,76]:j===3?[77,76,74]:[77,81,77];
      for(const [i,t] of [11.11,12.85,14.59].entries()){
        add('key',t,jump[i]+up,1.4,.88);
        if(lastHook)add('ray',t,jump[i]+up,1.36,.68);
      }
    }
    if((pre||start||solo||h)&&last) for(let k=0;k<5;k++)add('riser',gate-6+k,51,.58,.3+.11*k);
    if(h&&j===0||lastHook&&j===0)add('riser',0,49,1.1,.68);
  });
}
