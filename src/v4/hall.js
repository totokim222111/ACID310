// One stereo aux per rendered stem. A linear return keeps a collection of
// solo prints additive. Avoid allocating a send buffer for a dry performance.
export function hallBus(settings, rate) {
  if (settings?.space!=='hall') return null;
  let input;
  return {
    send(frames) {
      return input??=[new Float32Array(frames),new Float32Array(frames)];
    },
    finish(destination) {
      if(input) diffuse(input,destination,rate,settings);
      input=null;
    },
  };
}

function scatter(rate,seconds) {
  const line=new Float32Array(Math.round(seconds*rate));
  let cursor=0;
  return value=>{
    const delayed=line[cursor], y=delayed-.58*value;
    line[cursor]=value+.58*y;
    if(++cursor===line.length)cursor=0;
    return y;
  };
}

// Two different all-pass chains feed an eight-line Householder network.
// The in-loop filters absorb treble. Slow, fractional read heads keep long
// vowels and exposed chords from ringing at the fixed comb frequencies.
function diffuse([l,r],[left,right],rate,{decay=.62,damping=.36,gain=-5}) {
  const early=Math.round(rate*.021);
  const a=scatter(rate,.00413), b=scatter(rate,.00973), c=scatter(rate,.01427);
  const d=scatter(rate,.00571), e=scatter(rate,.00837), f=scatter(rate,.01261);
  const times=[.02333,.02911,.03497,.04129,.04607,.05347,.06103,.06973];
  const lengths=times.map(v=>Math.round(v*rate));
  const lines=lengths.map(n=>new Float32Array(n));
  const feedback=times.map(t=>10**(-3*t/(.58+decay*4.8)));
  const cs=1-Math.exp(-2*Math.PI*(12800*2**(-damping*3.45))/rate);
  const hp=1-Math.exp(-2*Math.PI*142/rate);
  const x=new Float64Array(8), head=new Int32Array(8), state=new Float64Array(8);
  const mod=new Float64Array(8), diff=new Float64Array(8);
  const depth=.00044*rate, mix=.258*10**(gain/20);
  let lowL=0,lowR=0;
  for(let i=early;i<left.length;i++) {
    const ml=l[i-early], mr=r[i-early];
    lowL+=hp*(ml-lowL);lowR+=hp*(mr-lowR);
    const u=c(b(a(ml-lowL))), v=f(e(d(mr-lowR)));
    let sum=0;
    if(((i-early)&127)===0)for(let j=0;j<8;j++){
      const freq=2*Math.PI*(.169+.057*j)/rate;
      const phase=i*freq+j*1.57;
      mod[j]=depth*(1+Math.sin(phase));
      diff[j]=(depth*(1+Math.sin(phase+128*freq))-mod[j])/128;
    }
    for(let j=0;j<8;j++) {
      const line=lines[j], pos=head[j]+mod[j];
      let k=Math.floor(pos);
      const t=pos-k;
      if(k>=line.length)k-=line.length;
      const value=line[k]*(1-t)+line[k+1===line.length?0:k+1]*t;
      mod[j]+=diff[j];
      state[j]+=cs*(value-state[j]);
      x[j]=state[j]*feedback[j];
      sum+=x[j]*.25;
    }
    for(let j=0;j<8;j++){
      const input=(j%2?v:u)*(j===2||j===5||j===6||j===7?-.51:.51);
      lines[j][head[j]]=input+x[j]-sum;
      if(++head[j]===lengths[j])head[j]=0;
    }
    left[i]+=mix*(.37*u+x[0]-x[2]+x[3]-x[5]+x[6]);
    right[i]+=mix*(.37*v+x[1]-x[3]-x[4]+x[6]-x[7]);
  }
}
