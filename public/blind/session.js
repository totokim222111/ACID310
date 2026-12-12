export const votes={A:'A 선호',B:'B 선호',tie:'비슷함',neither:'둘 다 아쉬움'};
export const keyFor=set=>'acid310.blind.'+set.edition;

function shuffled(input){
  const result=[...input];
  for(let i=result.length-1;i>0;i--){
    const j=Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/2**32*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}

export function createSession(set){
  return {position:0,created:new Date().toISOString(),order:shuffled(set.pairs).map(pair=>({
    id:pair.id,items:shuffled(pair.items),vote:null,heard:[false,false],note:'',revealed:false,
  }))};
}

export function restore(set,raw){
  try{
    const s=JSON.parse(raw);
    if(!Array.isArray(s.order)||s.order.length!==set.pairs.length||
      new Set(s.order.map(item=>item.id)).size!==s.order.length||
      !Number.isInteger(s.position)||!s.order[s.position])return;
    for(const q of s.order){
      const pair=set.pairs.find(p=>p.id===q.id);
      if(!pair||!Array.isArray(q.items)||q.items.length!==2||
        !pair.items.every(item=>q.items.includes(item))||typeof q.note!=='string'||
        typeof q.revealed!=='boolean'||!Array.isArray(q.heard)||q.heard.length!==2||
        !q.heard.every(v=>typeof v==='boolean')||!(q.vote===null||Object.hasOwn(votes,q.vote))||
        (q.vote&&!q.heard.every(Boolean))||(q.revealed&&!q.vote))return;
    }
    return s;
  }catch{return;}
}

export function results(set,s,answers){
  return {set:set.title,edition:set.edition,created:s.created,pairs:s.order.map((q,i)=>{
    const pair=set.pairs.find(p=>p.id===q.id);
    const revealed=q.revealed&&q.items.every(k=>answers?.[k]);
    return {index:i+1,id:q.id,order:q.items.map(k=>k.slice(0,10)),genre:pair.title,preference:q.vote,note:q.note,
      ...(revealed?{A:answers[q.items[0]],B:answers[q.items[1]]}:{})};
  })};
}
