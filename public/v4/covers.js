// Small, deterministic record sleeves. No network, tracking or album assets.
export function sleeve(canvas,id) {
  const g=canvas.getContext('2d'), size=canvas.width;
  let seed=418;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const rect=(c,...args)=>{g.fillStyle=c;g.fillRect(...args);};
  const dot=(c,x,y,r)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fill();};
  const path=(c,w,...p)=>{
    g.lineWidth=w;g.beginPath();g.moveTo(p[0],p[1]);
    for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
    if(w){g.strokeStyle=c;g.stroke();}else{g.fillStyle=c;g.fill();}
  };
  const wash=(...colors)=>{
    const grad=g.createLinearGradient(0,0,0,480);
    colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c));
    rect(grad,0,0,480,480);
  };
  const glow=(x,y,r,c)=>{
    const grad=g.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,c);grad.addColorStop(1,c.slice(0,7)+'00');
    dot(grad,x,y,r);
  };
  g.save();g.scale(size/480,size/480);
  if(id==='d') {
    wash('#071c4b','#105fb1','#37c6f5','#14276b','#071128');
    glow(118,285,185,'#a2fbffe5');
    for(let i=0;i<34;i++){
      const x=rand()*480, h=25+Math.abs(x-135)*rand()*1.6;
      rect(i<16?'#143b78b0':'#061336a6',x,321-h,rand()*57+18,h);
      for(let j=0;j<15;j++)rect(rand()>.29?'#5efaff99':'#ffc0a8',x+Math.floor(rand()*4)*10,322-rand()*h,5,3);
    }
    for(const x of [12,40,443,474]) {
      rect('#07182f',x-9,53,13,280);path('#07182f',3,x,115,149,284);
      path('#07182f',4,x,128,x-30,109,x-60,109);
    }
    rect('#091635',0,319,480,170);
    for(let i=0;i<132;i++){
      const x=rand()*480,y=268+rand()*60,c=['#8dfcff','#56acff','#ff7c63','#fff2c8','#ffae6a'][i%5];
      const r=rand()**2*10+1;
      glow(x,y,r*2.9,c+'9d');dot(c+'c6',x,y,r*.61);
      for(let j=0;j<21;j++){
        const f=rand()**2;
        rect(c+'4b',x+(x-155)*f*.35+rand()*12-6,323+f*171,rand()*12+3,1+rand()*3);
      }
    }
    for(let i=-3;i<7;i++){
      const x=142+i*58;
      path('#9edefc99',0,x,370,x+31,370,x+45+i*28,403,x-6+i*28,403);
      path('#a1cff77a',0,x+i*66,444,x+71+i*66,444,x+98+i*107,491,x+i*107,491);
    }
    // Pedestrian signal reflected in the wet crossing.
    rect('#07152e',330,0,20,366);rect('#3271aa',331,0,3,367);
    rect('#06132b',240,63,104,23);rect('#06132b',240,205,104,21);
    g.save();g.translate(221,146);g.rotate(-.042);
    g.beginPath();g.roundRect(-99,-107,197,213,22);g.fillStyle='#041027';g.fill();
    g.strokeStyle='#347198';g.lineWidth=3;g.stroke();
    dot('#041520',0,0,88);glow(0,0,116,'#10ffcc69');
    g.lineCap='round';g.lineJoin='round';
    for(const width of [28,15]) {
      const c=width>20?'#04e3c480':'#9cffe2';
      g.shadowBlur=width===28?38:10;g.shadowColor='#22ffd3';
      dot(c,12,-49,width===28?17:12);
      path(c,width,-39,52,-11,16,3,-24,31,1,45,2);
      path(c,width,0,-24,-31,-8,-38,14);
      path(c,width,-7,8,18,29,28,57);
    }
    g.restore();
    glow(230,155,246,'#19f9da4b');
    for(let i=0;i<95;i++)rect('#68ffe977',197+rand()*82,339+rand()*143,rand()*19,2);
    for(let i=0;i<330;i++){
      const x=rand()*540,y=rand()*480;
      path('#bbefff44',rand()*1.4,x,y,x-4,y+rand()*31);
    }
  } else if(id==='e'||id==='snow'||id==='a') {
    const snow=id==='snow',warm=id==='a';
    if(warm)wash('#784469','#e88d8a','#fbc27e','#302241');
    else if(snow)wash('#0f3263','#7ebfe1','#f0fffd','#173355');
    else wash('#af484d','#f18861','#ffc979','#2b3546');
    dot(snow?'#f0ffff':warm?'#ffe8bd':'#fff2ab',warm?296:196,179,93);
    for(let n=0;n<4;n++){
      const fill=(snow?['#afddf8','#76a8cd','#4774a3','#183663']:warm?
        ['#c4677c','#953f65','#512953','#301d43']:['#d35d46','#a14553','#663446','#2b2b40'])[n];
      for(let x=0;x<480;x+=2){
        const y=210+50*n+Math.cos((x+170*n)/88)*42+Math.sin((x+43*n)/35)*10;
        rect(fill,x,y+rand()*4,2,380);
        if(snow&&rand()>.8)path(fill,0,x-14,y+6,x,y-rand()*102,x+14,y+6);
      }
    }
    if(snow)for(let j=0;j<380;j++)dot('#ffffffcc',480*rand(),480*rand(),rand()**4*5+1);
    if(warm)for(const x of [20,80,420,445]){
      const h=100+rand()*180;rect('#2a1b43',x-35,480-h,60,h);
      for(let j=0;j<26;j++)rect('#fcb58cae',x-32+Math.floor(rand()*4)*12,490-rand()*h,7,9);
    }
    if(id==='e')for(let j=0;j<125;j++)rect('#ffb8855e',90+rand()*196,359+rand()*120,rand()*61,2);
  } else if(id==='b') {
    wash('#120e47','#713ab9','#ec83fb','#301578','#181843');
    glow(240,243,150,'#fffef9');
    for(let i=0;i<19;i++){
      const t=i*i*1.3+22;
      path(i%2?'#adf6ff':'#ecaeff',3,240-t,240+t*.7,240,240-t,240+t,240+t*.7,240-t,240+t*.7);
    }
    for(let i=0;i<300;i++)dot('#ffffffad',480*rand(),480*rand(),rand()*2);
  } else if(id==='f'){
    wash('#ffd674','#ff9b44');
    for(const [x,y] of [[392,66],[192,304]]) {
      dot('#151823',x,y,218);
      for(let i=0;i<32;i++){g.beginPath();g.arc(x,y,81+i*4,0,Math.PI*2);g.lineWidth=2;g.strokeStyle='#ffd89040';g.stroke();}
      dot('#f0582e',x,y,77);dot('#ffcf6e',x,y,43);dot('#101524',x,y,10);
    }
    for(let i=0;i<5;i++)path('#fff2be',10,0,75+i*21,78,75+i*21,159,0+i*21);
  } else {
    wash('#38133b','#db2462','#f47763');
    for(let i=0;i<9;i++){
      g.save();g.translate(240,240);g.rotate(i*Math.PI/10);
      path(i%2?'#ffb250':'#fd579c',18,-231,-145,188,-145,188,133,-231,133,-231,-145);
      g.restore();
    }
    dot('#281742',240,240,82);dot('#ffb56c',240,240,46);
  }
  g.restore();
  const pixels=g.getImageData(0,0,size,size);
  for(let j=0;j<pixels.data.length;j+=4){
    const v=(rand()-.5)*21;
    for(let n=0;n<3;n++)pixels.data[j+n]+=v;
  }
  g.putImageData(pixels,0,0);
}
