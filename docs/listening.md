# 짧은 요청문으로 작곡한 곡을 실제로 들어보기

## 1.8 재시험

[재편곡 두 곡](https://acid310.pages.dev/blind/?set=rematch) · [같은 악보로 엔진 비교](https://acid310.pages.dev/blind/?set=ensemble) · [같은 엔진으로 두 요청문 비교](https://acid310.pages.dev/blind/?set=rewrite) · [5~8차 열두 곡의 요청문과 검증](returns/)

첫 목록은 1.6의 연주와 4차 작곡을 보존합니다. 결과에서 이전 곡의 **편집**을 누르면 당시 녹음을 먼저 듣습니다. 악보를 고치거나 파일을 내보내면 현재 엔진으로 연주합니다. 원본 소리가 필요하면 **전곡** 링크를 이용하세요.

## 블라인드 청취

[장르별 작곡](https://acid310.pages.dev/blind/)은 한 장르에 두 곡을 30초씩 들려줍니다. A와 B를 누르면 같은 재생 위치에서 바뀝니다. 버전과 곡 순서는 목록마다 무작위로 정하고 이 브라우저에만 저장합니다. 메모에는 현재 위치를 넣을 수 있습니다. **결과 보기 → 선택한 곡 공개**를 누르면 평가한 쌍만 이름과 출처가 나타납니다. 그 뒤 선호도는 고정됩니다. 결과를 복사하거나 JSON으로 저장해 공유할 수 있습니다. 다시 섞으면 해당 목록을 처음부터 평가합니다.

- [요청문 1·2차](https://acid310.pages.dev/blind/?set=writing1)와 [3·4차](https://acid310.pages.dev/blind/?set=writing3)는 각 모델이 같은 주제로 새로 쓴 곡입니다. 시기별로 엔진도 달라 단일 변수 실험으로 해석하기 어렵습니다.
- [가창 호흡](https://acid310.pages.dev/blind/?set=breaths)은 반주 없이 두 독창 버전을 비교합니다. [가사로 작곡](https://acid310.pages.dev/blind/?set=lyrics)은 같은 여섯 줄에 붙인 멜로디와 반주입니다. [검증 결과와 답변 원문](vocal-test/README.md)을 따로 보관했습니다.
- [구간 수정과 믹스](https://acid310.pages.dev/blind/?set=edits)는 입력과 수정한 두 버전, [가창](https://acid310.pages.dev/blind/?set=vocal)은 한국어 발음 처리 변화입니다.
- [이전 악보 ①](https://acid310.pages.dev/blind/?set=original)과 [이전 악보 ②](https://acid310.pages.dev/blind/?set=recall)는 같은 309 악보 3곡의 초기판 및 호환 재생 비교입니다.

[제작 스크립트](../scripts/publish-blind.py)가 보관해 둔 연주에서 구간을 잘라 짧은 페이드와 고정 게인을 적용합니다. 음량 분석은 FFmpeg의 loudnorm 입력 측정값을 사용하며 최종 파일은 48 kHz 스테레오 320 kbps MP3입니다. 재측정한 −17 LUFS와의 차이가 0.16 LU를 넘으면 빌드하지 않습니다. 두 버전은 같은 길이, 같은 비트레이트에 ID3 태그 없이 저장됩니다. 제목과 버전 표기는 결과 공개 때 별도로 불러옵니다. 공개 정적 사이트이므로 개발자 도구나 저장소를 열어보면 출처를 확인할 수 있습니다. 청취자 한 명이 스스로 비교하는 방식입니다.

## 작곡 원본

ACID310의 다섯 [세션](../README.md#14-세션)은 반복 청취하며 작곡·편집·믹싱한 예시입니다. 아래 표는 각 모델이 작곡 요청문 하나만 받아 처음 쓴 악보입니다. 멜로디와 믹스를 사람이 고치지 않은 상태로 로컬 MCP에서 렌더했습니다. 제목을 누르면 악보가 열립니다. **Vocal: CHiAKi (DiffSinger)**

| 4차 악보 | 작곡 | 듣기 | 청취 기록 |
| --- | --- | --- | --- |
| [강바람 스포크](https://acid310.pages.dev/?trial=park) | Luna · [요청문](blind/4/park.txt) · [원문](blind/4/park.json) | [MP3](https://acid310.pages.dev/v4/trials/park.mp3) · [MIDI](https://acid310.pages.dev/v4/trials/park.mid) | 피아노와 플루트가 번갈아 나옵니다. G 도리안 표기와 실제 B·F♯ 사용이 달라 음계 경고가 있습니다. |
| [First Light Harbor](https://acid310.pages.dev/?trial=harbor) | Luna · [요청문](blind/4/harbor.txt) · [원문](blind/4/harbor.json) | [MP3](https://acid310.pages.dev/v4/trials/harbor.mp3) · [MIDI](https://acid310.pages.dev/v4/trials/harbor.mid) | 저음과 플럭이 같은 4마디 진행을 따릅니다. 첫 드롭 전후의 선율이 비슷하고 코다에 남는 여백이 짧습니다. |
| [과부하 차단기](https://acid310.pages.dev/?trial=breaks) | Sol · [요청문](blind/4/breaks.txt) · [원문](blind/4/breaks.json) | [MP3](https://acid310.pages.dev/v4/trials/breaks.mp3) · [MIDI](https://acid310.pages.dev/v4/trials/breaks.mid) | 하프타임 뒤 멈췄다 다시 들어오는 킥과 퍼즈가 명확합니다. 드롭 후반의 리프 변주는 적습니다. |
| [달을 쫓아](https://acid310.pages.dev/?trial=moon) | Sol · [요청문](blind/4/moon.txt) · [원문](blind/4/moon.json) | [MP3](https://acid310.pages.dev/v4/trials/moon.mp3) · [MIDI](https://acid310.pages.dev/v4/trials/moon.mid) | “달을 쫓아”가 돌아올 때 화음이 붙습니다. 빠른 음절과 마지막 금관의 공격음이 두드러집니다. |
| [자정의 회전문](https://acid310.pages.dev/?trial=floor) | Sol · [요청문](blind/4/floor.txt) · [원문](blind/4/floor.json) | [MP3](https://acid310.pages.dev/v4/trials/floor.mp3) · [MIDI](https://acid310.pages.dev/v4/trials/floor.mid) | 킥과 옥타브 베이스 위에서 현과 금관이 주고받습니다. 금관의 짧은 발음에는 비슷한 어택이 반복됩니다. |

[달을 쫓아 · OpenUtau](../public/v4/trials/moon.ustx)에서 한국어 가사와 음표를 볼 수 있습니다. 비교용 MP3는 실험 시점의 렌더입니다. 특히 새로 합성한 가사를 정적 사이트에서 다시 연주하거나 스템으로 나눌 때는 [가이드 보컬과 실제 가창의 차이](vocals.md)를 확인하세요.

## 진행과 믹스 비교

- 트랜스 [3차](https://acid310.pages.dev/v4/trials/harbor-before.mp3) 0:12와 [4차](https://acid310.pages.dev/v4/trials/harbor.mp3) 0:14를 비교해 보세요. 3차에 사용한 8개 패턴은 모두 1마디였고, 스네어를 치는 두 박에서 킥이 빠집니다. 4차의 8개 패턴은 4마디씩이며 저음과 화음의 진행을 공유합니다. 음높이와 리듬이 다른 마디는 7개에서 30개로 바뀌었습니다. 최장 동일 마디 반복은 8에서 1로 줄었습니다. 이 값은 서로 다른 편곡을 세며 음악의 품질 점수로 쓰지 않습니다.
- 재즈 힙합 [3차](https://acid310.pages.dev/v4/trials/park-before.mp3) 0:12와 [4차](https://acid310.pages.dev/v4/trials/park.mp3) 0:12를 비교해 보세요. 4차에서는 같은 리듬 위에서도 베이스와 화성이 움직입니다.
- 두 비교는 같은 장면과 길이를 두고 **새 곡을 다시 요청**한 결과입니다. 표본이 작은 탐색 실험이고 작곡의 무작위성도 있습니다. 첫 두 차례와 이후의 엔진도 다릅니다. 이 결과만으로 모든 LLM의 성공률이나 발매 적합성을 판단할 수 없습니다.

## 이미 쓴 곡의 일부분만 수정하기

1. Sol에 [마지막 후렴만 고치기](blind/revisions/drop.txt)를 요청했습니다. [응답](blind/revisions/drop.json)으로 트랜스 3차의 8번째 구간을 한 마디 반복에서 4마디로 늘렸습니다. [원래 후렴](https://acid310.pages.dev/v4/trials/harbor-before.mp3)과 [수정 후](https://acid310.pages.dev/v4/trials/drop.mp3)에서 0:49부터 비교하세요. 나머지 8구간의 편곡과 패턴은 같습니다. [수정본 열기](https://acid310.pages.dev/?trial=drop)
2. Luna에 [플루트와 건반 믹스](blind/revisions/band.txt)를 요청했습니다. [응답](blind/revisions/band.json)은 건반 두 트랙을 각각 1.5 dB 올리고 플루트를 2 dB 낮추며 고역과 룸을 조절합니다. [원본](https://acid310.pages.dev/v4/trials/park.mp3)과 [수정본](https://acid310.pages.dev/v4/trials/band.mp3)에서 0:12부터 비교하세요. 패턴, 가사, 구간 배열은 모두 같습니다. [수정본 열기](https://acid310.pages.dev/?trial=band)

두 실험 모두 1회 응답이 적용됐습니다. 수정본에 같은 응답을 다시 적용하면 원본 식별값이 달라 거절됩니다. 원곡과 수정곡의 마스터 게인이나 잔향, 리미터 반응 때문에 무편집 구간의 WAV 파형까지 동일하다는 뜻은 아닙니다.

## 방법과 실패 기록

매회 처음 대화를 시작한 gpt-6.2-sol 세 번과 gpt-6-luna 두 번에 32마디 작곡을 하나씩 맡겼습니다. 빅비트·디스코·한국어 가창은 Sol, 재즈 힙합과 트랜스는 Luna가 썼습니다. 파일에 담긴 요청문 이외의 맥락, 기존 악보, 도구를 통한 음표 생성과 사전 검증을 제공하지 않았습니다. 각 회차 요청문은 당시 브라우저에서 복사하는 방식으로 만들었습니다. 별도 Sol 청취 평가는 오디오 입력이 지원되지 않아 제외했습니다. 청취 평가는 주 작업자가 음원을 듣고 기록한 것입니다.

| 회차 | 당시 첫 응답 검증 | 변경 및 관찰 |
| --- | --- | --- |
| [1차](blind/1/) | 4/5 | [재즈 힙합 첫 답변](blind/1/park.reply.txt)은 JSON 문법 오류입니다. 두 수정 답변은 드럼 문자열 길이가 맞지 않았습니다. [반복 이벤트로 재요청](blind/1/park-feedback3.txt)한 뒤 [재생 가능한 악보](blind/1/park-loop.json)를 얻었습니다. |
| [2차](blind/2/) | 5/5 | 반복 반주를 `loop`와 음표 배열로 적었습니다. 일부 곡에서 베이스가 묻히거나 리드가 과했습니다. |
| [3차](blind/3/) | 5/5 | 녹음 킷, 기타와 베이스를 추가하고 장르별 음량과 주법을 안내했습니다. 트랜스의 한 마디 반복 문제가 남았습니다. |
| [4차](blind/4/) | 4/5 | 마디별 `harmony`와 실제 4마디 예제를 추가했습니다. Luna의 재즈 힙합은 `{"events":[…]}`로 감싼 일반 레인을 기존 파서가 거절했습니다. 가져오기가 이 형식을 지원한 뒤 같은 파일을 수정 없이 열었습니다. |

20회 중 당시 첫 검증을 통과한 응답은 18개입니다. 현 파서는 원답 19개를 읽습니다. 한 곡은 추가 요청을 거쳤습니다. 최초 응답과 수정 답변을 분리해서 보관합니다. [기록과 SHA-256](blind/index.json) · [회귀 테스트](../tests/blind.test.js)

브라우저에서 `?trial=`로 연 실험 원본은 해당 시점에 출력한 MP3를 우선 재생합니다. 바뀐 곡은 현재 엔진이 연주합니다. 사운드폰트와 인간화 타이밍 등이 변경될 수 있으므로 새 오디오를 내보내면 실험 시점의 출력과 달라질 수 있습니다.
