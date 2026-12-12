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
                 "스튜디오 편곡 · "+release,"/?song="+slug if live else f"/?song={slug}&release={release}",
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

# These ABs share the same timing. Keep the archived 1.6 print and the
# original edition above intact. An old score replay and a new composition
# are separate comparisons, so a new mix cannot stand in for a better song.
def rerun(i):
    name=cases[i]
    old=trial(i,4)
    path=Path("renders/trial4/studio18")/name
    archive=root/"releases/1.8"
    archive.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(path.with_suffix(".mp3"),archive/(name+".mp3"))
    return entry(path.with_suffix(".wav"),old[1]["title"],"Sol · 요청문 4차 · 엔진 1.8",
                 "/?song="+name+"&release=1.8","/blind/releases/1.8/"+name+".mp3")

def response(i,r,model="Sol"):
    base=cases[i]
    slug=base+"-"+model.lower()+"-"+str(r)
    detail=json.loads(Path("public/v4/trials",slug+".json").read_text(encoding="utf8"))
    stage="" if model=="Sol" else {
        (5,"floor"):" · 수정 1회",(5,"moon"):" · 수정 2회",(6,"moon"):" · 수정 1회",
        (7,"moon"):" · 수정 2회와 괄호 1개 교정",(8,"moon"):" · 수정 1회와 끝 한 줄 수정"}.get((r,base),"")
    stem=base if model=="Sol" else {
        (5,"floor"):"luna-floor-fixed",(5,"moon"):"luna-moon-final",(6,"moon"):"luna-moon-fixed",
        (7,"moon"):"luna-moon-bracket",(8,"moon"):"luna-moon-final"}.get((r,base),"luna-"+base)
    if r==10:
        if model=="Sol" and base=="moon":
            stem+="-bracket"
            stage=" · 대괄호 1개 교정"
        if model=="Luna" and base in ("moon","floor","breaks"):
            stem+="-fixed"
            stage={"moon":" · 가창 수정","floor":" · 하이햇 트랙 추가","breaks":" · 필터 값 수정"}[base]
    return entry(f"renders/trial{r}/audio/{stem}.wav",detail["title"],model+" · 요청문 "+str(r)+"차"+stage,
                 "/?trial="+slug,"/v4/trials/"+slug+".mp3")

group("rematch","두 곡의 재편곡","각 곡의 같은 시점에서 시작합니다. 후렴과 다음 구간이 어떻게 이어지는지 들어보세요.")
for i in [4,3]:pair(genres[i],album(i),album(i,"album18","1.8"),30,(studio[i],studio[i]))

group("ensemble","같은 악보의 연주","같은 악보를 두 번 연주했습니다. 악기의 어택, 긴 음과 보컬이 섞이는 방식을 비교해 보세요.")
for i in [4,3]:pair(genres[i],trial(i,4),rerun(i),30,(llm[i],llm[i]))

group("rewrite","같은 엔진으로 작곡","악기와 가창 엔진은 같습니다. 같은 주제로 쓴 두 곡 중 선율과 구성이 더 마음에 드는 쪽을 골라보세요.")
for i in [4,3]:pair(genres[i],rerun(i),response(i,6),30,(llm[i],llm[i]))

group("choir","디스코 후렴","같은 리듬을 공유하는 두 편곡입니다. 첫 번째와 마지막 후렴을 비교합니다.")
band=entry("renders/noChoir18/carousel-band.wav","금요일 회전목마","스튜디오 편곡 · 1.8 · 연주곡",
           "/?trial=carousel-band","/v4/trials/carousel-band.mp3")
for label,at in [("첫 후렴",24),("마지막 후렴",88)]:
    pair(label,band,album(4,"album18","1.8"),22,(at,at))

for r in (5,6):
    group("players"+str(r),"두 작곡가 · "+str(r)+"차","같은 악기 목록과 작곡 요청문을 전달했습니다. 다시 듣고 싶은 쪽을 고르세요.")
    for i in [4,3]:pair(genres[i],response(i,r),response(i,r,"Luna"),30,(llm[i],llm[i]))

group("syllables","한국어 가창과 화음","같은 한국어 노래 의뢰에 대한 두 답변입니다. 가사와 화음이 후렴에서 어떻게 들리는지 비교해 보세요.")
for r in (7,8):
    pair("한국어 보컬 · "+str(r)+"차",response(3,r),response(3,r,"Luna"),30,(13,13))

# Keep the user's first five pairs stable and address the new deck by name.
# Align each kind of blind comparison to a repeatable point in that song.
group("songs10","장르별 작곡 · 재청취","다섯 장르에서 두 곡씩 들어보세요. 음원과 악보는 선택을 마친 뒤 열 수 있습니다.")
studio10=[18,68,17,22,24]
for i in range(5):
    pair(genres[i],album(i,"album18","1.8"),response(i,10),30,(studio10[i],llm[i]))
group("players10","두 작곡가 · 10차","장르별로 같은 요청문을 보냈습니다. 보완한 부분은 선택을 마친 뒤 확인할 수 있습니다.")
for i in range(5):
    pair(genres[i],response(i,10),response(i,10,"Luna"),30,(llm[i],llm[i]))
group("players9","두 작곡가 · 9차","같은 반주에 이름을 붙여 다시 쓸 수 있게 한 첫 요청문입니다. 후렴과 리듬을 들어보세요.")
for i in (4,3):
    pair(genres[i],response(i,9),response(i,9,"Luna"),30,(llm[i],llm[i]))

group("keys","건반과 기타","같은 음표에서 바뀌는 타건과 여운을 비교하세요. 리버브와 딜레이를 끄고 음량을 맞췄습니다.")
check=Path("renders/keys")
for i,title in [(0,"그랜드"),(1,"펠트"),(2,"브라이트"),(3,"로즈"),(4,"테이프 건반"),(5,"코러스 로즈"),(6,"나일론 기타"),(7,"스틸 기타"),(8,"디스토션 기타")]:
    score="/blind/scores/keys.json"
    # The opening two bars preserve the grand's uncompressed dynamic range at -17 LUFS.
    pair(title,entry(check/"v19/keys.24.wav",title,"1.9",score),
         entry(check/"v20b/keys.24.wav",title,"1.10",score),5 if i==0 else 10,(i*10,i*10))
group("rhythm","리듬과 저음","ACID309의 원래 세 곡을 같은 악보와 페이더 위치로 비교합니다. 킥과 베이스가 주선율 밑에서 어떻게 들리는지 들어보세요.")
for i,title in enumerate(["재즈 힙합","트랜스","디스코"]):
    name="샘플 "+"ABC"[i]
    pair(title,entry(qa/f"orig{i}.wav",name,"ACID309 v4",f"/blind/scores/{i}.json"),
         entry(check/f"v20b/cover{i}.24.wav",name,"ACID310 · 1.10",f"/blind/scores/cover{i}.json"),24,(3,3))
group("studio10","같은 다섯 곡의 새 연주","두 버전의 같은 구간입니다. 보컬은 같은 테이크를 사용했습니다.")
for i in range(5):
    pair(genres[i],album(i,"album18","1.8"),album(i,"album20","1.10",True),30,(studio10[i],studio10[i]))

answers={}
for s in sets:
    for p in s["pairs"]:
        ids=[]
        for f,info in p["items"]:
            key,stats=f.result()
            ids.append(key)
            answer=dict(**info,**stats)
            assert answers.get(key,answer)==answer, (key,answers.get(key),answer)
            answers[key]=answer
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
