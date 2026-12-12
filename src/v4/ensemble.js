// A written note remains one pitch. The brass section assigns the same
// pitch to different players by register, with independent mic positions.
// A player can enter late or spill into a release but never creates notes.
export const ensembleBank=Object.freeze({
  muted_trumpet:'harmon',baritone_sax:'bari',brass_section:'horns',
  pizzicato:'pizz',tremolo_strings:'trem',
});
export const articulated=['trumpet','trombone','flute','tenor_sax','violin','viola','cello','strings','slow_strings',...Object.keys(ensembleBank)];
export const articulations=['legato','staccato','tenuto','accent','fall'];
const supported=new Set(['tpt','tbn','flute','sax','bow','violin','viola','cello',...Object.values(ensembleBank)]);
export const ensemblePatch=patch=>supported.has(patch);
const strings=new Set(['violin','viola','cello','bow']);
const two=new Set(['violin','viola','pizz','spic','trem']);
const dual=new Set(['cello','bari','harmon']);
const winds=new Set(['tpt','tbn','flute','sax','bari']);
export function combinedIndex(base,extra){
  const index={...base};
  for(const [patch,rows] of Object.entries(extra))index[patch]=[...(base[patch]??[]),...rows];
  return index;
}

function section(p){
  const seats=[];
  if(p>=55)seats.push(['tpt',-.29,-.004,.84]);
  if(p>=45&&p<=78)seats.push(['sax',.22,.009,.8]);
  if(p<=69)seats.push(['tbn',-.055,.003,.79]);
  if(p<45)seats.push(['bari',.23,.012,.69]);
  if(p>78)seats.push(['tpt',.32,.014,.65]);
  return seats;
}

function layer(kind,velocity){
  if(two.has(kind))return velocity<.675?1:2;
  if(dual.has(kind))return velocity<.71?1:3;
  return velocity<.575?1:velocity<.812?2:3;
}

// Stay near the sampled pitch. A closer dynamic may beat a slightly closer
// root, but it must not make a distant instrument play in a new register.
export function selectZone(rows,kind,pitch,velocity,take=0){
  const want=layer(kind,velocity),alternate=1+take%2;
  let cost=Infinity,best;
  for(const row of rows){
    const d=Math.abs(pitch-row[0]),r=Math.abs(row[1]-want);
    const n=d*1.02+Math.max(0,d-2)*1.88+r*1.36+(row[2]===alternate?0:.37);
    if(n<cost){cost=n;best=row;}
  }
  return best;
}

function stroke(patch,n,close,slow){
  const pitch=n.pitch,a=n.articulation,d=n.end.sec-n.sec;
  const clipped=a==='staccato',bond=a==='legato'||a==='tenuto'||a==='fall';
  if(strings.has(patch)){
    const voice=patch!=='bow'?patch:pitch<52?'cello':pitch<65?'viola':'violin';
    if(!bond&&patch!=='bow'&&clipped)return 'spic';
    if(!bond&&patch==='bow'&&(clipped||!slow&&d<(close?.158:.226)))return 'spic';
    return voice;
  }
  if(!winds.has(patch))return patch;
  if(!bond&&(clipped||d<(close?.184:.259))&&(patch!=='flute'||pitch>=66))return patch+'r';
  if((a==='tenuto'||d>.84)&&a!=='legato'&&
     (patch==='flute'&&pitch<=90||patch==='sax'))return patch+'long';
  return patch;
}
const gain={spic:.72,pizz:.93,trem:.83,fluter:.8,flutelong:1.04,saxlong:1.06,
  bari:.88,barir:.85,harmon:.85,tptr:.84,tbnr:.96,saxr:.9};
// 'connected' describes adjacency of written notes. Do not slur an entire
// chord just because the next array entry is a note struck at the same time.
export function ensembleVoices(index,patch,n,seq,previous,next,slow=false){
  const near=other=>other&&Math.abs(n.pitch-other.pitch)<=7;
  const into=near(previous)&&n.sec>previous.sec+.02&&Math.abs(n.sec-previous.end.sec)<.045;
  const out=near(next)&&next.sec>n.sec+.02&&Math.abs(next.sec-n.end.sec)<.045;
  const slur=n.articulation==='legato';
  const seats=patch==='horns'?section(n.pitch):[[patch,0,0,1]];
  return seats.map(([seat,pan,delay,strength],i)=>{
    const kind=stroke(seat,n,into||out,slow);
    const dynamic=Math.min(.996,n.velocity+(n.articulation==='accent'?.105:0));
    const zone=selectZone(index[kind],kind,n.pitch,dynamic,seq+i);
    const short=kind==='spic'||kind.endsWith('r');
    const amp=(gain[kind]??1)*(patch==='bow'?.84:1)*strength/Math.sqrt(seats.length);
    const accent=n.articulation==='accent',fall=n.articulation==='fall';
    return {kind,zone,amp,player:{pan,delay,index:i,short,slur,fall,accent,
      connected:!short&&(into||slur),join:!short&&(out||slur),tenuto:n.articulation==='tenuto',
      gate:n.articulation==='staccato'?.54:1}};
  });
}

const trim={violin:.65,cello:.81,viola:.71,flute:.70,flutelong:.70,fluter:.74,
  tpt:.59,tptr:.66,tbn:.76,tbnr:.78,sax:.71,saxr:.78,saxlong:.71};
const tau=Math.PI*2;
const bounded=x=>Math.min(1,Math.max(0,x));

// Bus positions and gates are in seconds. Sprite positions and loop points
// are in source frames so 44.1 kHz, 48 kHz and high-rate exports agree.
export function playEnsemble(a,b,left,right,zone,n,kind,rate,order,blend,player){
  const [root,,, ,offset,size,lead,cents=0]=zone;
  if(!a||!b||offset+size>a.length+2||offset+size>b.length+2)
    throw Error('관현악 녹음 길이를 확인하세요. '+kind);
  const {pan,delay,short,connected,join,slur,accent,fall,gate,tenuto}=player;
  const duration=n.end.sec-n.sec;
  const clipped=gate<1,pluck=kind==='pizz',bow=strings.has(kind)||kind==='spic'||kind==='trem';
  const seed=order*17.079+n.pitch*4.87+player.index*8.61;
  const drift=Math.sin(seed);
  const steps=n.pitch-root-cents/100+drift*(pan?.046:.018);
  const speed=2**(steps/12)*48000/rate;
  const pickup=lead??(short?1392:Math.min(3120,11520*duration));
  const skip=connected?Math.min(size*.17,pickup+(slur?.047:.021)*48000):0;
  const advance=connected?Math.min(.036,duration*.12):pickup/speed/rate;
  const keyOn=(n.sec+delay)*rate;
  const origin=Math.round(keyOn-advance*rate);
  const first=Math.max(0,origin);
  const on=keyOn-first;
  const length=clipped?Math.min(.19,Math.max(.062,gate*duration)):duration;
  const off=on+length*rate;
  if(off<1)return;
  const release=clipped?.098:pluck?.37:join?.082:short?.173:tenuto?.26:bow?.234:fall?.094:.187;
  const tail=release*rate;
  const frames=Math.min(left.length-first,Math.ceil(off+tail));
  const attack=rate*(connected?(slur?.036:.017):.003);
  const loop=!short&&!pluck&&size>48000*.65;
  const cross=Math.floor(size*.143),exit=Math.floor(size*.846),period=Math.floor(size*.412);
  const velocity=n.velocity;
  const volume=blend*(trim[kind]??.8)*velocity**1.23*(1+.019*drift);
  const lg=volume*Math.sqrt(1-pan),rg=volume*Math.sqrt(1+pan);
  const cutoff=(connected?.91:1)*(accent?1.35:1)*(3100+velocity*velocity*11600);
  const alpha=1-Math.exp(-tau*Math.min(.45,cutoff/rate));
  const bend=rate*Math.min(.237,length*.73);
  const lengthInv=1/Math.max(.001,off-on);
  const long=duration>.48&&!short&&!pluck;
  let pos=skip+Math.max(0,-origin)*speed,l=0,r=0;
  for(let i=0;i<frames;i++){
    if(loop&&pos>=exit)pos-=period;
    if(pos>=size-3)break;
    const k=Math.floor(pos),t=pos-k;
    const j=k+offset;
    let x=a[j]+(a[j+1]-a[j])*t,y=b[j]+(b[j+1]-b[j])*t;
    if(loop&&pos>exit-cross){
      const phase=(pos-exit+cross)/cross*Math.PI/2;
      const u=Math.cos(phase),v=Math.sin(phase),q=j-period;
      x=u*x+v*(a[q]+(a[q+1]-a[q])*t);
      y=u*y+v*(b[q]+(b[q+1]-b[q])*t);
    }
    const life=bounded((i-on)*lengthInv);
    const dropping=fall?bounded((i-off+bend)/bend):0;
    const onset=bounded(i/attack),out=i>off?Math.max(0,1-(i-off)/tail)**2:1;
    const punch=accent?1+.37*(1-bounded((i-on)/(.115*rate)))**2:1;
    const swell=long?(tenuto?.89:.81)+(tenuto?.11:.19)*Math.sin(life*Math.PI):1;
    const shape=onset*out*punch*swell*(1-.52*dropping*dropping);
    const mid=(x+y)*.5,side=(x-y)*.45;
    l+=alpha*(mid+side-l);r+=alpha*(mid-side-r);
    left[first+i]+=lg*shape*l;right[first+i]+=rg*shape*r;
    // A fall accelerates only near note-off. An ordinary release keeps the
    // natural pitch of the player, including recorded vibrato.
    pos+=speed*(fall?2**(-dropping*dropping*(.515+.046*drift)):1);
  }
}
