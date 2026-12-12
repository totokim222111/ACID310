# 디스코와 한국어 가창 재시험

[재편곡 두 곡](https://acid310.pages.dev/blind/?set=rematch) · [같은 악보, 두 엔진](https://acid310.pages.dev/blind/?set=ensemble) · [같은 엔진, 두 요청문](https://acid310.pages.dev/blind/?set=rewrite) · [디스코 반주와 합창](https://acid310.pages.dev/blind/?set=choir)

먼저 듣고 싶다면 위 링크에서 평가부터 하세요. 아래에는 정답과 작업 과정이 있습니다. 청취자의 선택은 기기 안에 저장됩니다. 여기서 집계한 수치는 모델 응답의 검증 결과입니다.

## 무엇을 비교했나

- 재편곡은 1.6과 1.8에서 디스코 24초, 한국어 보컬 22초부터 각각 30초를 들려줍니다. 편곡과 악기, 믹스가 함께 바뀌었습니다. 디스코 신판에는 영어 합창이 있습니다.
- 같은 악보 비교는 Sol의 4차 응답 두 곡을 당시 엔진과 1.8에서 연주했습니다. 두 녹음의 원본 악보가 같습니다. 옛 보컬 악보에 남은 두 글자짜리 음표도 바꾸지 않았습니다.
- 요청문 비교는 같은 주제로 쓴 Sol의 4차와 6차 답변을 1.8에서 연주했습니다. 디스코 19초, 보컬 10초부터 30초입니다. 별개로 만든 곡이므로 작곡가의 선택도 함께 달라집니다.
- 디스코 합창 비교는 1.8의 같은 반주로 첫 후렴과 마지막 후렴을 각각 22초씩 들려줍니다. 세 보컬 트랙만 제외하고 나머지 파트와 자동화는 유지했습니다. 마스터는 각각 연주한 결과에 맞춰 작동합니다.
- 모든 새 발췌는 48 kHz 스테레오 WAV에서 자른 뒤 일정한 게인으로 음량을 맞췄습니다. 같은 쌍은 길이가 같고 320 kbps MP3입니다. [측정 기록](../../public/blind/key.json)은 정답을 포함합니다.

## 독립 작곡 실험

[5차](https://acid310.pages.dev/blind/?set=players5) · [6차](https://acid310.pages.dev/blind/?set=players6) · [7차와 8차](https://acid310.pages.dev/blind/?set=syllables) · [원문 해시와 진단](index.json)

32마디, 디스코 118 BPM과 한국어 보컬 164 BPM을 요청했습니다. 새 세션에 해당 차수의 요청문 파일만 건네고 첫 답변을 보관했습니다. 각각의 모델은 다른 답변, 저장소, 검증 결과를 보지 못한 채 첫 JSON을 썼습니다. 표에서 곡 이름을 누르면 실제 연주한 악보가 열립니다.

| 요청문 | Sol · gpt-6.2-sol | Luna · gpt-6-luna |
| --- | --- | --- |
| [5차 디스코](5/floor.txt) | [토요일의 마지막 원](https://acid310.pages.dev/?trial=floor-sol-5) · 첫 답변 | [Midnight on the Mirror Floor](https://acid310.pages.dev/?trial=floor-luna-5) · 1회 수정 |
| [5차 한국어](5/moon.txt) | [달을 따라](https://acid310.pages.dev/?trial=moon-sol-5) · 첫 답변 | [월주행](https://acid310.pages.dev/?trial=moon-luna-5) · 2회 수정 |
| [6차 디스코](6/floor.txt) | [불 켜, 더 높이](https://acid310.pages.dev/?trial=floor-sol-6) · 첫 답변 | [Neon Afterglow](https://acid310.pages.dev/?trial=floor-luna-6) · 첫 답변, 음계 경고 |
| [6차 한국어](6/moon.txt) | [달빛고개](https://acid310.pages.dev/?trial=moon-sol-6) · 첫 답변 | [월광질주](https://acid310.pages.dev/?trial=moon-luna-6) · 1회 수정 |
| [7차 한국어](7/moon.txt) | [달빛너머](https://acid310.pages.dev/?trial=moon-sol-7) · 첫 답변 | [달빛질주](https://acid310.pages.dev/?trial=moon-luna-7) · 2회 수정 후 닫는 괄호 1개 제거 |
| [8차 한국어](8/moon.txt) | [달을 쫓아](https://acid310.pages.dev/?trial=moon-sol-8) · 첫 답변 | [달산길](https://acid310.pages.dev/?trial=moon-luna-8) · 1회 수정 후 끝 한 줄 교체 |

첫 응답 중 7/12가 그대로 재생됐습니다. Sol 6/6, Luna 1/6입니다. 디스코에서 Sol은 low, 보컬에서는 medium을 사용했습니다. Luna는 모두 medium입니다. 이 표본에서의 입력 성공 여부만 뜻하며 모델 순위나 음악적 완성도를 점수화하지 않습니다. 응답이 틀린 경우 같은 세션에 진단 내용을 전달했습니다. 수정 중 매번 곡 전체를 받으면 멀쩡한 구간이 바뀔 수 있습니다.

- 5차에서 Sol과 Luna의 디스코는 첫 네 음의 리듬이 예제에 가까웠습니다. Sol은 중간에 킥과 손뼉만 남는 구간이 길었습니다. Luna의 보컬 첫 답변은 일본어였고, 수정 뒤에도 마지막 화음이 빠졌습니다.
- 6차에서는 디스코 예제에서 긴 주선율을 빼고 연결구만 보여 줬습니다. Sol은 짧은 현악 앞꾸밈과 긴 응답을 번갈아 씁니다. Luna의 현악과 베이스에는 A단조 위에 C♯이 튀는 구간이 있습니다. 원문을 보존했습니다. Sol 보컬은 피아노로 악기를 걷어낸 뒤 마지막 화음이 들어옵니다. Luna의 첫 절은 가사가 반복됩니다.
- 7차에서는 음절 옆에 음과 길이를 붙였습니다. Luna의 [세 번째 응답](7/luna-moon-final.reply.txt)은 여전히 닫는 괄호가 하나 많았습니다. [교정본](7/luna-moon-bracket.json)에서는 그 문자만 뺐습니다. 처음 세 응답 모두 이력에 남습니다.
- 8차에서는 구간을 연주 순서대로 적었습니다. Luna는 한 음에 두 글자를 넣기도 했습니다. [두 번째 응답](8/luna-moon-fixed.json)의 마지막 보컬 줄만 [같은 모델의 새 음표](8/luna-ending.json)로 교체했습니다. 마지막 반주와 다른 일곱 구간은 그대로입니다. Sol은 첫 시도에 통과했고, 금관 간주 뒤 주제와 아래 성부를 재현합니다.

악보로 가사와 선율을 확정한 뒤 로컬 엔진으로 연주했습니다. [JSON·MIDI·USTX·MP3](../../public/v4/trials/)에서 각 파일을 받을 수 있습니다. 가창은 합성 모델 특유의 발음과 음색을 포함합니다. 프롬프트만으로 모든 곡의 완성도를 보장할 수 없습니다.

**Vocal: CHiAKi (DiffSinger)**
