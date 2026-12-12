// Optional channel EQ, linked dynamics, a split-band de-esser and M/S width.
// Filter coefficients are fixed over the performance. The level detectors
// use the same gain on both sides to keep panned transients in place.
const tau=2*Math.PI;
const clip=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const abs=Math.abs;
export const hasChannelStrip=t=>!!(t.highpassHz||t.eqLow||t.eqMid||t.eqHigh||t.compression||t.deEss||
  (t.width!=null&&t.width!==1));

function biquad(type,hz,db,rate) {
  const w=tau*clip(hz,12,rate*.43)/rate;
  const c=Math.cos(w),s=Math.sin(w),a=10**(db/40);
  const k=s/Math.SQRT2,root=2*Math.sqrt(a)*k;
  let row;
  if(type==='hp')row=[(1+c)/2,-1-c,(1+c)/2,1+k,-2*c,1-k];
  else if(type==='peak'){
    const q=s/2.14;
    row=[1+q*a,-2*c,1-q*a,1+q/a,-2*c,1-q/a];
  }else if(type==='low')row=[
    a*(a+1-(a-1)*c+root), 2*a*(a-1-(a+1)*c), a*(a+1-(a-1)*c-root),
    a+1+(a-1)*c+root, -2*(a-1+(a+1)*c), a+1+(a-1)*c-root,
  ];
  else if(type==='high')row=[
    a*(a+1+(a-1)*c+root), -2*a*(a-1+(a+1)*c), a*(a+1+(a-1)*c-root),
    a+1-(a-1)*c+root, 2*(a-1-(a+1)*c), a+1-(a-1)*c-root,
  ];
  else{
    const q=s/2.05;
    row=[q,0,-q,1+q,-2*c,1-q];
  }
  const [b0,b1,b2,,a1,a2]=row.map(x=>x/row[3]);
  let z1=0,z2=0;
  return x=>{
    const y=x*b0+z1;
    z1=x*b1-y*a1+z2;
    z2=x*b2-y*a2;
    return y;
  };
}
function equalize(channels,rate,type,hz,db){
  for(const samples of channels){
    const filter=biquad(type,hz,db,rate);
    for(let i=0;i<samples.length;i++)samples[i]=filter(samples[i]);
  }
}
function deEss(channels,rate,amount,reference){
  const [l,r]=channels;
  const bandL=biquad('s',6470,0,rate),bandR=biquad('s',6470,0,rate);
  const attack=1-Math.exp(-1/(rate*.0016));
  const release=1-Math.exp(-1/(rate*.041));
  const avg=1-Math.exp(-1/(rate*.003));
  let es=0,total=0,g=0;
  // Only the selected band is reduced. The detector needs both a high
  // spectral share and a meaningful level relative to the phrase.
  const floor=reference**2*.00044;
  for(let i=0;i<l.length;i++){
    const x=l[i],y=r?r[i]:x;
    const a=bandL(x),b=r?bandR(y):a;
    es+=avg*(Math.max(a*a,b*b)-es);
    total+=avg*(Math.max(x*x,y*y)-total);
    const share=es/(total+floor);
    const target=amount*.88*clip((share-.084)*2.98,0,1);
    g+=(g<target?attack:release)*(target-g);
    l[i]=x-a*g;
    if(r)r[i]=y-b*g;
  }
}
function compress(channels,rate,amount,reference){
  const [l,r]=channels;
  const mean=1-Math.exp(-1/(rate*.0046));
  const attack=1-Math.exp(-1/(rate*(.019-.010*amount)));
  const release=1-Math.exp(-1/(rate*.119));
  const slope=1-1/(1+amount*3.4);
  const threshold=reference**2*10**((-8-6*amount)/10);
  const makeup=10**(amount*2.25/20);
  let power=0,gain=1,desired=1;
  for(let i=0;i<l.length;i++){
    const x=l[i],y=r?r[i]:x;
    power+=mean*(Math.max(x*x,y*y)-power);
    if((i&7)===0){
      const delta=10*Math.log10(Math.max(1e-12,power/threshold));
      const knee=delta<=-3?0:delta>=3?delta:(delta+3)**2/12;
      desired=10**(-slope*Math.min(18,knee)/20);
    }
    gain+=(desired<gain?attack:release)*(desired-gain);
    l[i]=x*gain*makeup;
    if(r)r[i]=y*gain*makeup;
  }
}
export function processChannel(channels,t,rate,measure){
  const [l,r]=channels;
  if(t.highpassHz)equalize(channels,rate,'hp',t.highpassHz,0);
  if(t.eqLow)equalize(channels,rate,'low',145,t.eqLow);
  if(t.eqMid)equalize(channels,rate,'peak',t.midHz??1750,t.eqMid);
  if(t.eqHigh)equalize(channels,rate,'high',7350,t.eqHigh);
  if(t.deEss||t.compression){
    const ref=measure(channels,rate);
    if(t.deEss)deEss(channels,rate,t.deEss,ref);
    if(t.compression)compress(channels,rate,t.compression,ref);
  }
  if(r&&t.width!=null&&t.width!==1)for(let i=0;i<l.length;i++){
    const mid=(l[i]+r[i])*.5,side=(l[i]-r[i])*.5*t.width;
    l[i]=mid+side;r[i]=mid-side;
  }
  return channels;
}
