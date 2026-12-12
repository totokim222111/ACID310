// Both sources share an AudioContext, starting frame, seek position and output bus.
// Only the gain changes during a switch. No HTTP, second seek or browser media controls.
export class Audition {
  context=null;
  master=null;
  side=0;
  loop=false;
  level=.8;
  pausedAt=0;
  duration=0;
  buffers=[];
  voices=[];
  get playing(){return this.voices.length>0;}
  get time(){
    if(!this.playing)return this.pausedAt;
    const t=Math.max(0,this.context.currentTime-this.origin);
    return this.loop?t%this.duration:Math.min(t,this.duration);
  }
  setLevel(v){
    this.level=v;
    this.master?.gain.setTargetAtTime(v,this.context.currentTime,.01);
  }
  async load(pair,items,signal){
    this.stop(0);
    this.buffers=[];
    this.side=0;
    this.duration=pair.duration;
    const decoder=new OfflineAudioContext(2,1,48000);
    const data=await Promise.all(items.map(async id=>{
      const r=await fetch('/blind/audio/'+id+'.mp3',{signal});
      if(!r.ok)throw Error('음원 응답 '+r.status);
      const buf=await decoder.decodeAudioData(await r.arrayBuffer());
      signal.throwIfAborted();
      if(Math.abs(buf.duration-pair.duration)>.06||buf.numberOfChannels!==2)throw Error('음원 길이 또는 채널 수 오류');
      return buf;
    }));
    signal.throwIfAborted();
    this.buffers=data;
  }
  listen(side){
    this.side=side;
    if(!this.playing)return this.start();
    const t=this.context.currentTime;
    for(const [i,{amp}] of this.voices.entries()){
      // Short complementary linear fades keep correlated copies at unity.
      const g=amp.gain;
      if(g.cancelAndHoldAtTime)g.cancelAndHoldAtTime(t);
      else {const v=g.value;g.cancelScheduledValues(t);g.setValueAtTime(v,t);}
      g.linearRampToValueAtTime(i===side?1:0,t+.014);
    }
  }
  start(){
    if(!this.buffers.length||this.playing)return;
    if(!this.context){
      this.context=new AudioContext({sampleRate:48000});
      this.master=this.context.createGain();
      this.master.gain.value=this.level;
      this.master.connect(this.context.destination);
    }
    const ctx=this.context;
    if(ctx.state!=='running')ctx.resume().catch(()=>this.stop());
    const when=ctx.currentTime+.009;
    const offset=this.pausedAt>this.duration-.01?0:this.pausedAt;
    this.origin=when-offset;
    this.voices=this.buffers.map((buffer,i)=>{
      const voice=ctx.createBufferSource();
      const amp=ctx.createGain();
      voice.buffer=buffer;
      voice.loop=this.loop;
      voice.loopEnd=this.duration;
      amp.gain.value=0;
      amp.gain.setValueAtTime(0,when);
      amp.gain.linearRampToValueAtTime(i===this.side?1:0,when+.006);
      voice.connect(amp).connect(this.master);
      if(this.loop)voice.start(when,offset);
      else voice.start(when,offset,this.duration-offset);
      voice.onended=()=>{
        voice.disconnect();
        amp.disconnect();
        if(this.voices[0]?.voice===voice)this.stop(this.duration);
      };
      return {voice,amp};
    });
  }
  stop(at=this.time){
    this.pausedAt=at;
    for(const {voice,amp} of this.voices){
      const t=this.context.currentTime;
      const v=amp.gain.value;
      amp.gain.cancelScheduledValues(t);
      amp.gain.setValueAtTime(v,t);
      amp.gain.linearRampToValueAtTime(0,t+.006);
      voice.stop(t+.007);
    }
    this.voices=[];
  }
  seek(seconds){
    const was=this.playing;
    this.stop(Math.max(0,Math.min(seconds,this.duration)));
    if(was&&this.pausedAt<this.duration)this.start();
  }
  toggleLoop(){
    const t=this.time;
    this.loop=!this.loop;
    if(this.playing)this.seek(t);
  }
  close(){
    this.stop();
    this.context?.close();
    this.context=this.master=null;
  }
}

export function draw(canvas,buffer,duration,active){
  const w=canvas.width=Math.round(canvas.clientWidth*devicePixelRatio);
  const h=canvas.height=Math.round(canvas.clientHeight*devicePixelRatio);
  const ctx=canvas.getContext('2d');
  if(!w||!h)return;
  ctx.fillStyle='#303136';
  for(let i=0;i<=duration;i++)ctx.fillRect(Math.round(i*w/duration),0,1,h);
  ctx.fillRect(0,Math.floor(h/2),w,1);
  if(!buffer)return;
  const [l,r]=[buffer.getChannelData(0),buffer.getChannelData(1)];
  const unit=Math.max(2,Math.round(3*devicePixelRatio));
  const n=unit*buffer.length/w;
  ctx.fillStyle=active?'#ff925f':'#787f8b';
  for(let x=0;x<w;x+=unit){
    const start=Math.floor(x/unit*n);
    let high=0,low=0;
    for(let i=start;i<Math.min(start+n,l.length);i++){
      high=Math.max(high,l[i],r[i]);low=Math.min(low,l[i],r[i]);
    }
    ctx.fillRect(x,Math.round(h*(.5-.48*high)),unit*.72,Math.max(1,Math.round(h*.48*(high-low))));
  }
}
