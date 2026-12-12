"""Local Korean singing synthesis. Input is a single monophonic ACID310 take.
Model files stay in the original CHiAKi v1.8.1 installation (see docs/vocals.md).
"""
import errno
import json
import math
import os
from pathlib import Path
import sys
import wave


def offline():
    # No network is needed for inference. On Linux with libseccomp, also block
    # outbound sockets at the OS level before the runtime creates any threads.
    if not sys.platform.startswith('linux'):
        return
    import ctypes as c
    try:
        sc = c.CDLL('libseccomp.so.2')
    except OSError:
        return
    sc.seccomp_init.restype = c.c_void_p
    ctx = c.c_void_p(sc.seccomp_init(0x7fff0000))
    if not ctx:
        raise RuntimeError("Cannot initialize network filter")
    try:
        for name in (b'socket', b'connect', b'sendto', b'sendmsg', b'sendmmsg'):
            number = sc.seccomp_syscall_resolve_name(name)
            if number >= 0 and sc.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, number, 0):
                raise RuntimeError("Cannot configure network filter")
        if sc.seccomp_load(ctx):
            raise RuntimeError("Cannot activate network filter")
    finally:
        sc.seccomp_release(ctx)


RATE, HOP = 44100, 512
FPS = RATE/HOP
VOWELS = 'a e ya ye eo e yeo ye o wa we we yo u weo we wi yu eu eui i'.split()
INITIAL = 'g kk n d tt r m b pp s ss - j jj ch k t p h'.split()
FINAL = '- K K K N N N T L K M L L T P L M P P T T NG T T K T P T'.split()
CARRY = '- g kk s n j - d r g m b s t p - m b ss s ss - j ch k t p -'.split()
REMAIN = {3:'K', 5:'N', 6:'N', 9:'L', 10:'L', 11:'L', 12:'L', 13:'L', 14:'L', 15:'L', 18:'P'}


def syllable(text):
    val = ord((text or '아')[0])-0xac00
    if not 0 <= val < 11172:
        # A few common scat syllables make lyric-free sketches usable.
        return syllable({'la':'라','na':'나','ooh':'우','oo':'우','oh':'오','ah':'아',
                         'da':'다','ma':'마','mm':'음','ha':'하','i':'이','ee':'이',
                         'u':'우','e':'에','o':'오','a':'아'}.get((text or '').lower(),'아'))
    return [INITIAL[val//588], VOWELS[val//28%21], FINAL[val%28], val%28]


def pronounce(notes):
    """Approximate liaison, nasalization, fortition and common Korean clusters.
    A rest keeps the two syllables independent. A tie carries the vowel.
    """
    parts = []
    for i, (s, e, p, v, text) in enumerate(notes):
        if text == '+' and i:
            last = parts[-1]
            parts.append(['-', 'i' if last[1] == 'eui'
                          else last[1].lstrip('wy'), last[2], last[3]])
            last[2] = '-'
            last[3] = 0
            continue
        b = syllable(text)
        if i and s-notes[i-1][1] < .105:
            a = parts[-1]
            c = a[3]
            if c and c != 21 and b[0] == '-':
                onset = CARRY[c]
                if b[1] == 'i':
                    onset = {'d':'j','t':'ch'}.get(onset,onset)
                # Before a vowel, final ㅎ drops out of ㄶ and ㅀ and the
                # remaining nasal or liquid becomes the next onset (많아, 잃어).
                if c in (6,15):
                    a[2], b[0] = '-', 'n' if c==6 else 'r'
                else:
                    a[2], b[0] = REMAIN.get(c,'-'), onset
            elif c in (6,15,27) and b[0] in ('g','d','j','s'):
                a[2] = REMAIN.get(c,'-')
                b[0] = {'g':'k','d':'t','j':'ch','s':'ss'}[b[0]]
            elif b[0] == 'h' and c in (5, 9, 11, 12, 13, 14, 18, 22, 23):
                # 읽히다, 앉히다 and related clusters need the surviving
                # consonant on the previous note before the aspirated onset.
                a[2],b[0] = REMAIN.get(c,'-'),{5:'ch',9:'k',11:'p',12:'t',13:'t',14:'p',18:'t',22:'ch',23:'ch'}[c]
            elif b[0] == 'h' and a[2] in ('K','T','P'):
                b[0] = {'K':'k','T':'t','P':'p'}[a[2]]
                a[2] = '-'
            elif a[2] in ('K','P','T'):
                if b[0] in ('n','m','r'):
                    a[2] = {'K':'NG','P':'M','T':'N'}[a[2]]
                    if b[0] == 'r':
                        b[0] = 'n'
                else:
                    b[0] = {'g':'kk','d':'tt','j':'jj','s':'ss','b':'pp'}.get(b[0],b[0])
            if a[2] in ('N','L') and b[0] == 'r' or a[2] == 'L' and b[0] == 'n':
                a[2], b[0] = 'L','l'
            elif a[2] in ('M','NG') and b[0] == 'r':
                b[0] = 'n'
        # Word-initial ㅂ before ㅣ is excessively aspirated in this bank.
        # A short closed onset gives "비" a clean bilabial attack.
        if (not i or s-notes[i-1][1] > .16) and b[:2] == ['b','i']:
            b[0]='pp'
        parts.append(b)
    out = []
    for onset, nucleus, coda, _ in parts:
        pre = [] if onset=='-' else [onset]
        if onset in ("ch","j","jj") and nucleus.startswith("y"):
            nucleus=nucleus[1:]
        if nucleus[0] in "yw":
            pre.append(nucleus[0])
            nucleus = nucleus[1:]
        elif nucleus == 'eui':
            pre.append('eu')
            nucleus = 'i'
        out.append((['ko/'+x for x in pre+[nucleus]+([] if coda=='-' else [coda])], len(pre)))
    return out


# Optional syllable-level hints use the existing Japanese or English
# inventory. Never reinterpret Hangul or guess an English spelling.
VOWEL_SETS={'en':set('aa ae ah ao aw ax ay eh er ey ih iy ow oy uh uw'.split()),
            'ja':set('a i u e o'.split())}


def performance_phones(notes,diction,available):
    if not diction:
        return pronounce(notes)
    out=[]
    begin=0
    for i,spec in diction:
        if type(i) is not int or not begin<=i<len(notes) or notes[i][4]=='+' or not isinstance(spec,str) or len(spec)>64:
            raise ValueError('Invalid phoneme position')
        if i>begin:
            out.extend(pronounce(notes[begin:i]))
        language,sep,text=spec.partition(':')
        symbols=text.split(' ')
        if language not in VOWEL_SETS or not sep or not 1<=len(symbols)<=7:
            raise ValueError('Specify one syllable in en: or ja: notation')
        parts=[language+'/'+p for p in symbols]
        anchors=[j for j,p in enumerate(symbols) if p in VOWEL_SETS[language]]
        if len(anchors)!=1 or not all(p in available for p in parts):
            raise ValueError('Unknown sound or wrong number of vowels')
        vi=anchors[0]
        if vi>3 or len(parts)-vi>4:
            raise ValueError('Too many consonants in one syllable')
        # Keep a trailing consonant on the last pitch of an extended vowel.
        begin=i+1
        while begin<len(notes) and notes[begin][4]=='+':
            out.append((parts[:vi+1],vi))
            parts,vi=parts[vi:],0
            begin+=1
        out.append((parts,vi))
    if begin<len(notes):
        out.extend(pronounce(notes[begin:]))
    return out


def validate(data):
    duration = data.get('duration',0)
    notes = data.get('notes',[])
    if not 0 < duration <= 720.01 or not isinstance(notes,list) or not 1 <= len(notes) <= 5000:
        raise ValueError('Invalid singing duration or note count')
    last = -1
    for s,e,p,v,lyric in notes:
        if not (last+.03 <= s and 0 <= s < e <= duration+.002 and e-s >= .03 and
                0 <= p <= 127 and 0 < v <= 1 and isinstance(lyric,str) and len(lyric)<=128):
            raise ValueError('Check singing notes, pitch, duration and spacing (minimum 30 ms).')
        last = s
    for k in ('breath','tone','vibrato'):
        if not 0 <= data.get(k,.5) <= 1:
            raise ValueError(k)
    if not -1 <= data.get('formant',0) <= 1 or not .72 <= data.get('enunciation',1) <= 1.35:
        raise ValueError('Invalid vocal expression')
    diction=data.get('diction',[])
    if not isinstance(diction,list) or len(diction)>len(notes):
        raise ValueError('Invalid phoneme list')
    breaths=data.get('inhales',[])
    if not isinstance(breaths,list) or len(breaths)>len(notes):
        raise ValueError('Invalid inhale list')
    prev=-1
    for index,a,b,level in breaths:
        if (type(index) is not int or not prev < index < len(notes) or notes[index][4]=='+'
                or not (0 <= a < b <= notes[index][0]-.035 and .06 <= b-a <= .52 and 0 <= level <= 1)
                or (index and a < notes[index-1][1]-.00001)):
            raise ValueError('An inhale must fit before a new syllable in a written rest.')
        prev=index
    return notes


def phrases(notes,inhales=None):
    # Cut at a musical breath if possible. Bound memory even on a tied line.
    a = 0
    while a < len(notes):
        best = end = a+1
        gap = -.5
        while end < len(notes):
            rest = notes[end][0]-notes[end-1][1]
            if inhales and end in inhales and (rest>.48 or notes[end][0]-notes[a][0]>2.7):
                break
            if rest > .80 or notes[end][1]-notes[a][0] > 10 or end-a >= 90:
                break
            if notes[end][0]-notes[a][0] > 5 and rest >= gap and notes[end][4] != '+':
                best,gap = end,rest
            end += 1
        if end < len(notes) and gap >= .10 and notes[end][0]-notes[end-1][1] < .40:
            end = best
        yield a,end
        a=end


def model_input(words,frames):
    return np.diff([w[2] for w in words]+[frames])


def ints(v):
    return np.asarray([v],np.int64)


def floats(v):
    return np.asarray([v],np.float32)


class Singer:
    def __init__(self, root):
        self.root=root
        self.tokens=json.loads((root/'files/phonemes.json').read_bytes())
        self.variance=json.loads((root/'files/phonemes-variance.json').read_bytes())
        self.sessions={}
        self.opt=ort.SessionOptions()
        self.opt.intra_op_num_threads=min(4,os.cpu_count() or 1)
        self.opt.inter_op_num_threads=1
        self.opt.enable_cpu_mem_arena=False
        self.opt.log_severity_level=3

    def run(self,name,**inputs):
        if name not in self.sessions:
            file=self.root/('dsvocoder/chiaki_vocoder_2026.12.1.onnx' if name=='voc' else f'files/{name}.onnx')
            self.sessions[name]=ort.InferenceSession(str(file),self.opt,providers=['CPUExecutionProvider'])
        return self.sessions[name].run(None,inputs)

    def speaker(self,model,n):
        return np.tile(np.fromfile(self.root/model/'embeds/chiaki.emb','<f4'),(1,n,1))

    def sing(self,notes,phones,data,inhales=None):
        inhales=inhales or {}
        # At the project boundary there is no pre-roll. Move only the
        # first vowel into the note so the initial consonant survives.
        if notes[0][0]<.12 and phones[0][1]:
            s,e,*rest=notes[0]
            notes=[[s+min(.12-s,(e-s)*.32),e,*rest]]+notes[1:]
        first=notes[0][0]-.28
        if 0 in inhales:
            first=min(first,inhales[0][0]-.115)
        words=[(['SP'],notes[0][2],0,0)]
        bends=[]
        for i,(s,e,p,v,text) in enumerate(notes):
            ph,anchor=phones[i]
            if i in inhales:
                # A timed, unpitched AP is a singer phoneme, not another lyric.
                # SP before the next vowel reserves room for its initial.
                a,b,_=inhales[i]
                words.append((['AP'],p,round((a-first)*FPS),0))
                words.append((['SP'],p,round((b-first)*FPS),0))
            onset=round((s-first)*FPS)
            if i and text=='+' and s-notes[i-1][1]<.06:
                # A melisma has one vowel and one final consonant but many
                # target pitches. Do not restart the vowel at each new pitch.
                old,m,k,vi=words[-1]
                words[-1]=(old[:vi+1]+ph[anchor+1:],m,k,vi)
                bends.append((p,onset))
            else:
                words.append((ph,p,onset,anchor))
            if i+1 == len(notes) or i+1 in inhales or notes[i+1][0]-e >= .125:
                words.append((['SP'],p,round((e-first)*FPS),0))
        frames=words[-1][2]+22
        if frames>1350:
            raise ValueError('A single vocal note exceeds 15 seconds. Divide it using + ties.')
        labels=[l for ph,_,_,_ in words for l in ph]
        languages={'en':3,'ja':7,'ko':8}
        langs=ints([languages.get(l.split('/')[0],0) for l in labels])
        kw=dict(tokens=ints([self.variance[l] for l in labels]),languages=langs)
        wd=model_input(words,frames)
        enc,mask=self.run('linguistic-dur',**kw,word_div=ints([len(w[0]) for w in words]),word_dur=ints(wd))
        pred,=self.run('dur',encoder_out=enc,x_masks=mask,
            ph_midi=ints([m for ph,m,_,_ in words for l in ph]),spk_embed=self.speaker('dsdur',len(labels)))
        # Anchor vowels on the beat. Never let a predicted consonant steal the
        # preceding vowel, even in rapid passages or around a silence.
        # Plan incoming consonants before assigning the preceding coda.
        # Otherwise a following stop can squeeze a final nasal down to 1 frame.
        groups=[]
        cursor=0
        for i,(ph,m,k,vi) in enumerate(words):
            pr=pred[0,cursor:cursor+len(ph)]
            cursor+=len(ph)
            starts=[]
            if vi:
                natural=np.maximum(pr[:vi],1)
                limits=[6 if l in ('ko/w','ko/y') else 7 if l=='ko/r' else 13 for l in ph[:vi]]
                weights=np.minimum(natural*.88,limits)
                silence=words[i-1][0]==['SP']
                has_coda=len(words[i-1][0])>words[i-1][3]+1
                portion=.70 if silence else .265 if has_coda else .36
                allowance=min(14,max(vi,int(wd[i-1]*portion)))
                ratio=min(1,allowance/weights.sum())
                starts=[k-max(vi-j,round(weights[j:].sum()*ratio)) for j in range(vi)]
            groups.append((starts+[k],pr))
        bounds=[]
        for i,(ph,m,k,vi) in enumerate(words):
            starts,pr=groups[i]
            bounds.extend(starts)
            if len(ph)>vi+1:
                free=(groups[i+1][0][0] if i+1<len(groups) else frames)-k
                if ph[vi].startswith(('en/','ja/')):
                    # /nd/, /ld/ and similar clusters have one duration per
                    # consonant. Leave at least half the syllable to the vowel.
                    count=len(ph)-vi-1
                    weights=np.clip(pr[vi+1:],2,11)
                    budget=min(max(count,round(free*.45)),max(count,round(weights.sum())))
                    for j in range(count):
                        tail=max(count-j,round(budget*weights[j:].sum()/weights.sum()))
                        bounds.append(k+max(1,free-tail))
                    continue
                voiced=ph[-1] in ('ko/M','ko/N','ko/NG','ko/L')
                tail=min(13 if voiced else 8,round(free*(.34 if voiced else .24)),
                         max(3,round(pr[-1]*(1.28 if voiced else .98))))
                bounds.append(k+max(1,free-max(2,tail)))
        for i in range(1,len(bounds)):
            bounds[i]=max(bounds[i],bounds[i-1]+1)
        if bounds[-1]>=frames:
            raise ValueError('Vocal phrase is too dense for the selected singer.')
        dur=ints(np.diff(bounds+[frames]))
        z=np.zeros((1,frames),np.float32)
        one=np.ones_like(z)
        pitch_events=sorted([(m,k) for _,m,k,_ in words]+bends,key=lambda x:x[1])
        mid=floats([m for m,k in pitch_events])
        note_dur=np.diff([k for m,k in pitch_events]+[frames])
        pitch_x,_=self.run('linguistic-pitch',**kw,ph_dur=dur)
        curves,=self.run('pitch',encoder_out=pitch_x,ph_dur=dur,note_midi=mid,note_dur=ints(note_dur),
            pitch=z,expr=one,retake=one.astype(bool),spk_embed=self.speaker('dspitch',frames),steps=np.asarray(10,'int64'))
        # Keep the singer's attack and transitions; pull sustained pitch toward the written note.
        target=np.repeat(mid[0],note_dur)
        ideal=np.convolve(np.pad(target,5,mode='edge'),np.hanning(11)/5,'valid')
        trend=np.clip(curves[0]-ideal,-3.1,3.1)
        sec=np.arange(frames)/FPS+first
        center=np.zeros(frames)
        ornament=np.zeros(frames)
        dynamics=np.zeros(frames)
        air=np.zeros(frames)
        for j,(s,e,m,velocity,text) in enumerate(notes):
            span=max(.03,e-s)
            # Lock only the core of a vowel. Consonants, note boundaries and
            # slides keep the pitch predictor's approach and release.
            held=np.clip((sec-s-.044)/.097,0,1)*np.clip((e-sec)/.092,0,1)
            center=np.maximum(center,held)
            tied=text=='+'
            delay=min(.26,.15+span*.1) if not tied else .045
            window=np.clip((sec-s-delay)/.17,0,1)*np.clip((e-sec)/.085,0,1)
            phase=2*np.pi*(5.38*sec+.036*np.sin(2*np.pi*1.1*sec))
            ornament+=window*data.get('vibrato',.32)*.41*np.sin(phase)
            accent=np.clip((sec-s+.052)/.068,0,1)*np.clip((e+.012-sec)/.085,0,1)
            dynamics+=accent*np.clip((velocity-.76)*3.6,-.86,.69)
            if j==len(notes)-1 or notes[j+1][0]-e>.18:
                air+=np.clip((sec-e+.19)/.17,0,1)*np.clip((e+.04-sec)/.07,0,1)
        pitch=ideal+(.80-.32*center)*trend+ornament
        pi=floats(pitch)
        x,_=self.run('linguistic-variance',**kw,ph_dur=dur)
        br,tn=self.run('variance',encoder_out=x,ph_dur=dur,pitch=pi,breathiness=z,tension=z,
            retake=np.ones((1,frames,2),bool),spk_embed=self.speaker('dsvariance',frames),steps=np.asarray(40,'int64'))
        br=np.clip(br+(data.get('breath',.15)-.15)*9+floats(air*1.9-dynamics*.72),-92,-10)
        tn=np.clip(tn+(data.get('tone',.48)-.48)*2.6+floats(dynamics-air*.26),-9,9)
        f0=(440*2**((pi-69)/12)).astype(np.float32)
        mel,=self.run('acoustic',tokens=ints([self.tokens[l] for l in labels]),languages=langs,durations=dur,
            f0=f0,tension=tn,breathiness=br,gender=np.full_like(z,data.get('formant',0)),
            velocity=np.full_like(one,data.get('enunciation',1)),spk_embed=self.speaker('',frames),
            depth=np.asarray(.3,'float32'),steps=np.asarray(20,'int64'))
        samples,=self.run('voc',mel=mel,f0=f0)
        wav=samples[0]
        if not np.isfinite(wav).all():
            raise ValueError('Invalid singer result')
        # Preserve natural transitions, stop leakage in rests and follow note velocity.
        t=np.arange(len(wav))/RATE+first
        # Keep velocity stable until just before each new onset. In long
        # pauses avoid morphing the previous held note into the next dynamic.
        knots=[]
        for i,(s,e,p,v,text) in enumerate(notes):
            if i:
                prev=notes[i-1]
                knots.append((max(prev[0]+.007,min(s-.023,prev[1]-.03)),prev[3]))
            knots.append((s,v))
        env=np.interp(t,*zip(*knots))/.76
        left=inhales[0][0]-.04 if 0 in inhales else notes[0][0]-.244
        env*=np.clip((t-left)/.052,0,1)*np.clip((notes[-1][1]+.125-t)/.092,0,1)
        for j,n in enumerate(notes[:-1]):
            rest=notes[j+1][0]-n[1]
            if rest>.25:
                begin=inhales[j+1][0]-.031 if j+1 in inhales else notes[j+1][0]-.20
                env*=np.clip(np.maximum(n[1]+.11-t,t-begin)/.062,0,1)
        # Scale just the inhalation. Protect the following consonant and keep
        # the singer's learned air envelope and small variations between lines.
        for j,(a,b,level) in inhales.items():
            lo=max(0,int((a-first-.02)*RATE))
            hi=min(len(t),int((b-first+.014)*RATE))
            u=t[lo:hi]
            mask=np.clip((u-a+.02)/.032,0,1)*np.clip((b+.014-u)/.038,0,1)
            env[lo:hi]*=1+mask*(level*1.17-1)
        return round(first*RATE),wav*env

    def render(self,data):
        notes=validate(data)
        phones=performance_phones(notes,data.get('diction'),set(self.tokens)&set(self.variance))
        out=np.zeros(math.ceil(RATE*data['duration']),np.float32)
        inhales={i:(s,e,v) for i,s,e,v in data.get('inhales',[])}
        for a,b in phrases(notes,inhales):
            local={i-a:inhales[i] for i in range(a,b) if i in inhales}
            start,x=self.sing(notes[a:b],phones[a:b],data,local)
            i,j=max(0,start),min(len(out),start+len(x))
            out[i:j]+=x[i-start:j-start]
        # Measure active 50 ms blocks once per take. Leave the singer's phrase dynamics intact.
        rms=np.sqrt(np.mean(np.square(np.pad(out,(0,(-len(out))%2205))).reshape(-1,2205),axis=1))
        active=rms[rms>.006]
        if not len(active):
            raise ValueError('No singing detected in the rendered take')
        gain=min(.92/max(.001,np.max(np.abs(out))),.144/max(.01,np.percentile(active,70)))
        return out*gain


def main():
    offline()
    global np,ort
    import numpy as np
    import onnxruntime as ort
    ort.disable_telemetry_events()
    ort.set_seed(1222)
    data=json.loads(sys.stdin.buffer.read(2*1024*1024))
    root=Path(os.environ.get('ACID310_VOICEBANK',Path(__file__).resolve().parents[1]/'.voices'/'Chiaki'))
    samples=Singer(root).render(data)
    with wave.open(sys.stdout.buffer,'wb') as f:
        f.setparams((1,2,RATE,0,'NONE','none'))
        f.writeframes((np.clip(samples,-1,1)*32767).astype('<i2').tobytes())


if __name__=='__main__':
    main()
