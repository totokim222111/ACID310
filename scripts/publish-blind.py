"""Build the audition room from archived studio and model renders (never re-render a historical reply).
Run at the repository root with ffmpeg/ffprobe. The finished media ships with the static site.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib, json, subprocess, tempfile, shutil

root=Path("public/blind")
out=root/"audio"
out.mkdir(parents=True,exist_ok=True)
qa=Path("renders/qa")
names=["letters","shallows","pressure","paperMoon","carousel"]
cases=["park","harbor","breaks","moon","floor"]
genres=["재즈 힙합","발레아릭 트랜스","빅비트","한국어 보컬","디스코"]
# The same clock within a pair, same encoding and equal measured loudness. Never compress the louder item.
sets=[]
jobs={}
pool=ThreadPoolExecutor(max_workers=3)
def digest(data):
    return hashlib.sha256(data).hexdigest()

def measure(src):
    cmd=["ffmpeg","-hide_banner","-nostdin","-i",str(src),"-af","loudnorm=I=-16:TP=-1:LRA=12:print_format=json","-f","null","-"]
    log=subprocess.run(cmd,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True).stderr.decode(errors="replace")
    obj=json.JSONDecoder().raw_decode(log[log.rfind("{"):])[0]
    return float(obj["input_i"]),float(obj["input_tp"])

def encode(file,start,dur):
    with tempfile.TemporaryDirectory() as d:
        clip=Path(d)/"source.wav"
        mp3=Path(d)/"clip.mp3"
        def cut(path,dst,filters,*flags):
            cmd=["ffmpeg","-nostdin","-v","error","-y","-i",str(path),"-af",filters,"-map_metadata","-1","-ar","48000","-ac","2",*flags,str(dst)]
            subprocess.run(cmd,check=True)
        cut(file,clip,f"atrim=start={start}:duration={dur},asetpts=PTS-STARTPTS,afade=in:d=0.035,afade=out:st={dur-.075}:d=0.075","-c:a","pcm_f32le")
        level,peak=measure(clip)
        gain=-17-level
        for _ in range(3):
            gain=min(gain,-1-peak)
            cut(clip,mp3,f"volume={gain:.3f}dB","-codec:a","libmp3lame","-b:a","320k","-id3v2_version","0","-write_id3v1","0")
            got,tp=measure(mp3)
            if abs(got+17)<.08 and tp<-.5:break
            gain+=min(-17-got,-.8-tp)
        length=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",str(mp3)]))
        if abs(got+17)>.16 or not 0<=length-dur<.06 or tp>-.35:
            raise ValueError(f"Check {file} {got} {tp} {length}/{dur}")
        audio=mp3.read_bytes()
        key=digest(audio)[:20]
        (out/(key+".mp3")).write_bytes(audio)
        return key,dict(lufs=got,truePeak=tp,offset=start,gain=round(gain,2))

def entry(path,title,by,score=None,full=None):
    details=dict(title=title,by=by)
    if score:details['score']=score
    if full:details['full']=full
    return Path(path),details

def album(i,folder="album15",release="1.6",live=False):
    f=Path("renders")/folder/names[i]
    slug=names[i].replace("paperMoon","paper-moon")
    if not live:
        # Keep the original full mix available even when the studio is updated.
        archive=root/"releases"/release
        archive.mkdir(parents=True,exist_ok=True)
        for suffix in (".mp3",".json"):
            if suffix==".json":
                obj=json.loads(f.with_suffix(suffix).read_text(encoding="utf8"))
                (archive/(slug+suffix)).write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+"\n",encoding="utf8")
            else:
                shutil.copyfile(f.with_suffix(suffix),archive/(slug+suffix))
    return entry(f.with_suffix(".24.wav"),json.loads(f.with_suffix(".json").read_text(encoding="utf-8-sig"))["title"],
                 "스튜디오 편곡 · "+release,"/?song="+slug if live else f"/blind/releases/{release}/{slug}.json",
                 "/v4/listen/"+slug+".mp3" if live else f"/blind/releases/{release}/{slug}.mp3")
def trial(i,r,wav=True):
    name="park-loop" if (i,r)==(0,1) else cases[i]
    f=Path("renders")/("trial" if r==1 else "trial"+str(r))/"audio"/name
    title=json.loads(f.with_suffix(".json").read_text(encoding="utf-8-sig"))["title"]
    model="Luna" if i<2 else "Sol"
    slug=cases[i] if r==4 else cases[i]+"-before" if r==3 and i<2 else None
    link="/?trial="+slug if slug else "https://github.com/totokim222111/ACID310/blob/main/docs/blind/"+str(r)+"/"+name+".json"
    return entry(f.with_suffix(".wav" if wav else ".mp3"),title,model+" · 요청문 "+str(r)+"차"+(" · 재요청" if name=="park-loop" else ""),link,"/v4/trials/"+slug+".mp3" if slug else None)

def group(name,title,note):
    sets.append(dict(id=name,title=title,note=note,pairs=[]))
def pair(title,a,b,dur=30,offsets=(0,0)):
    choices=[]
    for (path,info),start in zip([a,b],offsets,strict=True):
        assert path.is_file(),path
        job=(path,start,dur)
        if job not in jobs:jobs[job]=pool.submit(encode,*job)
        choices.append((jobs[job],info))
    sets[-1]['pairs'].append(dict(title=title,duration=dur,items=choices))

studio=[16,71,11,22,24]
llm=[17,21,16,10,19]
group("songs","장르별 작곡","같은 장르의 두 곡 중 다시 듣고 싶은 쪽을 고르세요.")
for i in range(5):pair(genres[i],album(i),trial(i,4),30,(studio[i],llm[i]))
for r in [3,1]:
    group("writing"+str(r),"작곡 요청문 "+str(r)+"·"+str(r+1)+"차","같은 주제로 두 곡을 만들었습니다. 주제의 변화와 전개를 비교해 보세요.")
    for i in range(5): pair(genres[i],trial(i,r),trial(i,r+1),30,(llm[i],llm[i]))
group("edits","구간 수정과 믹스","악보 일부 또는 믹서만 달라집니다. 같은 위치에서 전환할 수 있습니다.")
for i,r,slug,by,title,at,dur in [(1,3,"drop","Sol · 마지막 후렴 수정","마지막 후렴",48,10),(0,4,"band","Luna · 건반과 플루트 조정","건반과 플루트",10,30)]:
    base=trial(i,r,False)
    pair(title,base,entry("public/v4/trials/"+slug+".mp3",base[1]["title"],by,"/?trial="+slug,"/v4/trials/"+slug+".mp3"),dur,(at,at))
for id,alt,label in [("original","old","310 초기판 1.2"),("recall","recall","310 호환 재생 1.6")]:
    group(id,"이전 악보 "+("①" if id=="original" else "②"),"같은 ACID309 악보의 재생 차이입니다. 차이가 작으면 ‘비슷함’을 골라도 됩니다.")
    for i,genre in enumerate(["재즈 힙합","트랜스","디스코"]):
        def old(prefix,by):
            return entry(qa/(prefix+str(i)+".wav"),"샘플 "+"ABC"[i],by,"/blind/scores/"+str(i)+".json")
        (root/"scores").mkdir(exist_ok=True)
        (root/"scores"/(str(i)+".json")).write_bytes((qa/f"old{i}.json").read_bytes())
        pair(genre,old("orig","ACID309 v4"),old(alt,label),24,(3,3))
group("vocal","가창","같은 선율에 가창 처리를 다르게 적용했습니다. 발음과 호흡을 비교해 보세요.")
pair("한국어 독창",entry(qa/"sing-before.wav","가창 실험","기존 발음"),entry(qa/"sing-after.wav","가창 실험","연음과 받침 개선"),10)

group("breaths","가창 호흡","반주를 뺀 독창입니다. 한 소절의 시작과 끝, 음이 바뀔 때의 연결을 들어보세요.")
for name,title,part,src,at,dur in [
    ("paperMoon","달을 접어","한국어 독창","third",4.8,22),
    ("shallows","물빛이 걷힐 때","모음 선율","first",35,20)]:
    path=Path("renders/takes")/name
    pair(part,entry(path/src/"1.wav",title,"1.6 · 독창"),entry(path/"air2/1-mix.wav",title,"1.7 · 호흡과 이음줄"),dur,(at,at))
group("lyrics","가사로 작곡","같은 여섯 줄의 가사를 두 작곡가에게 전달했습니다. 단어가 들리는지, 후렴이 기억에 남는지 들어보세요.")
for r in range(1,4):
    def attempt(model):
        stem=model.lower()+("" if r==1 else str(r))
        repaired=stem=="luna2"
        if repaired:stem+="-fixed"
        audio=Path("renders/breath-trial/audio")/stem
        title=json.loads(audio.with_suffix(".json").read_text(encoding="utf-8-sig"))["title"]
        by=model+f" · 가사 요청문 {r}차"+(" · 수정 답변" if repaired else "")
        return entry(audio.with_suffix(".wav"),title,by,"https://github.com/totokim222111/ACID310/blob/main/docs/vocal-test/"+stem+".json")
    pair("막차의 여름 "+str(r),attempt("Sol"),attempt("Luna"),36,(0,0))

answers={}
for s in sets:
    for p in s["pairs"]:
        ids=[]
        for f,info in p["items"]:
            key,stats=f.result()
            ids.append(key)
            answers[key]=dict(**info,**stats)
        assert ids[0]!=ids[1]
        p["items"]=sorted(ids)
        p["id"]=digest("/".join(sorted(ids)).encode())[:14]
        print(s["id"],p["title"],*[answers[k]["lufs"] for k in ids],flush=True)
    s["edition"]=digest(json.dumps(s,sort_keys=True).encode())[:14]
pool.shutdown()
def dump(name,data):
    (root/name).write_text(json.dumps(data,ensure_ascii=False,indent=2,sort_keys=True)+"\n",encoding="utf8")
dump("key.json",answers)
dump("sets.json",sets)
print(len(answers),"clips",len(jobs),"renders")
