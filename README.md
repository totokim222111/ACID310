# ACID310 1.10.0

**말로 곡을 설명하고, LLM이 쓴 악보를 듣고, 다시 말로 고칩니다.** ACID-309에서 쓰던 JSON 작곡 방식을 이어갑니다. 브라우저에서 악보를 연주하고 로컬 MCP에서 같은 곡을 오디오나 스템으로 저장할 수 있습니다.

[웹에서 열기](https://acid310.pages.dev/) · [블라인드 청취](https://acid310.pages.dev/blind/) · [시작하기](#로컬에서-시작하기) · [한국어 보컬](docs/vocals.md) · [악기 녹음과 보정](docs/recordings.md) · [편곡](docs/composition.md) · [MIDI](docs/midi.md) · [MCP 설정](docs/mcp.md) · [YuE2 재합성](docs/yue2.md) · [검증](docs/engine.md)

![왼쪽에는 곡 설명과 LLM 응답, 오른쪽에는 강 건너 편지의 파형과 곡 목록](docs/create.png)

[작곡 화면 사용법](docs/interface.md) · [현재 곡 수정](docs/revision.png) · [모바일 작곡](docs/mobile-create.png) · [모바일 재생](docs/mobile-player.png) · [세부 편집](docs/studio.png)

**곡 구성**에서 구간 이름을 누르면 해당 부분부터 재생합니다. 하단 플레이어에서 음량을 줄이거나 소리를 꺼도 내보내는 WAV와 MP3의 음량은 그대로입니다.

## 1.10 건반과 리듬

그랜드는 9단계 타건과 건반을 뗄 때의 녹음을 씁니다. 펠트는 업라이트, 테이프 건반은 로즈 녹음을 가공합니다. 킥과 리드의 균형을 조정하고 기본곡 11곡에서 일반 GM 음색으로 돌아가던 파트를 녹음으로 교체했습니다.

[건반·기타 9쌍](https://acid310.pages.dev/blind/?set=keys) · [동일 악보로 309와 비교](https://acid310.pages.dev/blind/?set=rhythm) · [대표곡 5쌍](https://acid310.pages.dev/blind/?set=studio10)

새 곡은 실연 녹음을 우선합니다. 자동 재생은 악보에 맞는 기존 가창 테이크만 사용합니다. 테이크가 없는 성부는 음표와 가사를 그대로 두고 소리를 내지 않습니다.

## 1.9 반주 재사용과 부분 복구

[다섯 장르 재청취](https://acid310.pages.dev/blind/?set=songs10) · [같은 요청문으로 두 작곡가 비교](https://acid310.pages.dev/blind/?set=players10) · [요청문, 첫 답변과 수정 기록](docs/phrases/README.md)

같은 반주는 `phrases`에 한 번 적고 구간마다 `"$walk"`처럼 부릅니다. 현재 악보를 복사할 때도 동일한 음표만 묶고 다시 열면 각 구간에서 따로 고칠 수 있습니다. 불러오지 못한 응답에 **오류 부분만 수정 요청**이 보이면 그 문장을 복사해 LLM에 보내고 답변을 같은 칸에 붙여넣으세요.

## 1.8 디스코와 한국어 보컬

[새 편곡 블라인드 청취](https://acid310.pages.dev/blind/?set=rematch) · [같은 악보의 엔진 비교](https://acid310.pages.dev/blind/?set=ensemble) · [같은 엔진으로 요청문 비교](https://acid310.pages.dev/blind/?set=rewrite) · [두 작곡가의 12곡과 첫 답변](docs/returns/)

〈금요일 회전목마〉는 세 성부와 악기의 문답을, 〈달을 접어〉는 절과 후렴의 음역 차이, 새 가사와 긴 끝음을 중심으로 다시 편곡했습니다. 두 곡 모두 16트랙입니다. [디스코 연주곡](https://acid310.pages.dev/?trial=carousel-band)도 별도로 열 수 있습니다.

- [관현악 녹음](docs/recordings.md) 556개를 더했습니다. 각 음표에서 주법을 고르고 트랙별로 EQ와 컴프레서, 치찰음 감소를 설정할 수 있습니다.
- [가창과 발음](docs/vocals.md)에서 한글 음절에 음높이와 길이를 붙이는 법, 영어와 일본어 발음을 지정하는 법을 설명합니다. [구간별 입력](docs/mcp.md)도 일반 음표로 펼쳐 저장합니다.
- 닫는 중괄호를 빼면 전체 악보가 검증되는 경우에만 수정 버튼을 보여 줍니다. 선택해 열어도 붙여 넣은 원문을 보존합니다.

## 1.7 가창과 가사

가사를 입력하면 LLM에 보낼 요청문에 줄별 음절 수와 마디 배치 예시가 들어갑니다. 답변을 불러오면 실제로 부르는 순서대로 원문과 대조합니다. 가사의 시작점과 쉼표에서 들숨을 계획하고, 음표를 선택해 직접 수정할 수 있습니다.

[가창 호흡 비교](https://acid310.pages.dev/blind/?set=breaths) · [가사로 만든 여섯 곡](https://acid310.pages.dev/blind/?set=lyrics) · [들숨과 이음줄 설정](docs/vocals.md#가창-호흡) · [작곡 실험 기록](docs/vocal-test/README.md)

## 1.6 작업 화면

**LLM 요청문 복사**로 악보 형식과 예제를 한 번에 전달합니다. LLM의 답변을 복사하고 **붙여넣고 재생**을 누르세요. 저장한 곡이 있으면 다음 방문에 **최근 작업**이 먼저 열립니다. 곡의 연필을 누르면 그 악보를 수정할 수 있습니다. [30가지 장르 커버](docs/covers.png)는 새 곡에도 자동으로 배정됩니다.

## 작곡 요청문과 수정 검증

[Sol과 Luna에 맡긴 20개 악보와 청취 비교](docs/listening.md) · [트랜스 후렴만 다시 쓰기](https://acid310.pages.dev/?trial=drop) · [플루트와 건반 믹스 수정](https://acid310.pages.dev/?trial=band)

1.5에서 반복 반주에 명시적인 마디별 코드 진행을 쓸 수 있습니다. [`harmony`의 표기와 사용법](docs/composition.md#마디마다-화음-바꾸기)을 참고하세요. 음표와 가사를 보내지 않고 믹스만 조절하거나, 한 구간에서 한 마디 루프를 더 긴 선율로 바꿀 수 있습니다. 검증 결과에는 같은 마디가 얼마나 반복되는지, 마지막 음 뒤에 여백이 있는지도 나옵니다.

## 다섯 곡의 세션

제목을 누르면 같은 악보가 편집기에 열립니다. 각 곡은 48 kHz로 연주하고 MP3는 320 kbps로 인코딩했습니다. 반주, 선율, 가사와 믹서를 직접 고칠 수 있습니다.

| 편집기 | 장르 | 마디 | 들어볼 부분 | 파일 |
| --- | --- | ---: | --- | --- |
| [강 건너 편지](https://acid310.pages.dev/?song=letters) | 재즈 힙합 | 44 | 0:43에 플루트가 건반에 답하고 0:54에 비트가 멎습니다. | [듣기](https://acid310.pages.dev/v4/listen/letters.mp3) · [JSON](public/v4/listen/letters.json) · [MIDI](public/v4/listen/letters.mid) |
| [물빛이 걷힐 때](https://acid310.pages.dev/?song=shallows) | 발레아릭 트랜스 | 64 | 1:08부터 롤과 한 박 쉼, 일곱 겹의 리드가 들어옵니다. | [듣기](https://acid310.pages.dev/v4/listen/shallows.mp3) · [JSON](public/v4/listen/shallows.json) · [MIDI](public/v4/listen/shallows.mid) · [USTX](public/v4/listen/shallows.ustx) |
| [과부하](https://acid310.pages.dev/?song=pressure) | 빅비트 | 44 | 0:28의 퍼즈 기타와 0:56의 끊어 치는 브레이크를 들어보세요. | [듣기](https://acid310.pages.dev/v4/listen/pressure.mp3) · [JSON](public/v4/listen/pressure.json) · [MIDI](public/v4/listen/pressure.mid) |
| [달을 접어](https://acid310.pages.dev/?song=paper-moon) | 보컬 신스 | 56 | 0:23에 제목을 부르고 0:35에 금관과 피아노가 답합니다. 0:58에 조가 올라갑니다. | [듣기](https://acid310.pages.dev/v4/listen/paper-moon.mp3) · [JSON](public/v4/listen/paper-moon.json) · [MIDI](public/v4/listen/paper-moon.mid) · [USTX](public/v4/listen/paper-moon.ustx) |
| [금요일 회전목마](https://acid310.pages.dev/?song=carousel) | 유로 디스코 | 56 | 0:24에 세 성부가 합류하고, 1:28에 손뼉과 목소리로 후렴을 엽니다. | [듣기](https://acid310.pages.dev/v4/listen/carousel.mp3) · [JSON](public/v4/listen/carousel.json) · [MIDI](public/v4/listen/carousel.mid) · [USTX](public/v4/listen/carousel.ustx) |

**Vocal: CHiAKi (DiffSinger)** · 〈물빛이 걷힐 때〉, 〈달을 접어〉, 〈금요일 회전목마〉

악보와 믹스가 일치할 때만 미리 준비한 MP3로 재생합니다. 미리듣기 파일의 해시가 일치하지 않거나 악보를 수정하면 엔진이 다시 연주합니다. 녹음 파일을 붙인 프로젝트, 외부 사운드폰트, 보컬 독주와 오디오 내보내기도 새로 렌더합니다.

- 30개 장르의 커버를 모든 곡에서 공유합니다. 입력한 `genre`, 편성 정보 등을 사용하며 `cover` 속성으로 [장르 키](src/v4/genres.js)를 고정할 수 있습니다.
- [두 드럼 킷, 베이스와 기타](docs/recordings.md), [호라이즌 쏘와 파도](docs/instruments.md), 스테레오 홀과 드럼 길이 조절을 추가했습니다.
- [한국어 발음](docs/vocals.md)과 모음 연결, 긴 음의 피치와 호흡을 다듬었습니다. 가수 모델은 로컬에서만 설치합니다.

## 1.3에서 바뀐 작곡 방식

- 요청문이 장르에 맞춰 리듬, 악기, 훅과 편곡을 안내합니다. 음표를 `[step,음,길이,세기]`로 주고받아도 저장할 때는 편집 가능한 이벤트로 풀립니다.
- 곡 전체를 다시 쓰지 않고 선택한 구간의 일부 트랙만 바꿀 수 있습니다. 같은 패턴을 쓰던 다른 구간은 원래 연주를 유지합니다. [수정 절차와 JSON 저장](docs/mcp.md#구간-수정)
- 리스 베이스, 글라스 플럭, 와 클라비넷과 트랙별 퍼즈·디스토션·오버드라이브·테이프를 추가했습니다. `acid309.v4` 악보는 이전 필터와 레벨 기준으로 열립니다.

[309 트랜스 악보 호환성 비교](docs/audio/recall-ab.mp3)에서 처음 12초는 1.2, 12.45초부터는 1.3입니다. 같은 악보의 8~20초를 각각 고정 게인으로 −16 LUFS에 맞췄습니다. 전체 곡에서 측정한 최대 리미터 감쇄량은 8.57 dB에서 4.68 dB로 줄었습니다.

## 먼저 듣기

[한국어 보컬 팝 전후 비교](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/blue-compare.mp3) · [재즈 전후 비교](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/jazz-compare.mp3)

두 파일 모두 **처음 9.5초는 1.0, 10.15초부터는 1.1**입니다. 같은 곡에서 같은 시간대를 잘라 양쪽을 약 −17 LUFS로 맞췄습니다. 음색과 편곡을 함께 바꾼 비교입니다.

**Vocal: CHiAKi (DiffSinger)** · [파란 신호 보컬만](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/blue-vocal.mp3) · [OpenUtau 악보](docs/blue-signal.ustx)

같은 멜로디에 다른 가사를 넣고 로컬 MCP로 각각 합성했습니다. 반주를 빼고 첫 자음과 받침, 음 사이의 연결을 비교해 보세요.

- [저녁 하늘 별이 뜨면 너의 이름 불러봐](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/night.mp3) · [악보](docs/night.json)
- [햇살 아래 멀리 멀리 바람 따라 날아가](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/breeze.mp3) · [악보](docs/breeze.json)

### 이전 버전의 예제 일곱 곡

각 링크는 엔진이 출력한 320 kbps MP3입니다. 음량은 인코딩 전 48 kHz WAV에서 측정했습니다.

| 곡 | 들어볼 부분 | 통합 음량 |
| --- | --- | ---: |
| [창가의 오후](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/jazzhop.mp3) | 어쿠스틱 베이스와 플루트 사이로 들어오는 피아노 | −15.1 LUFS |
| [수평선 너머](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/trance.mp3) | 피아노와 현악에서 303 베이스와 슈퍼쏘우로 이어지는 트랜스 | −15.0 LUFS |
| [한밤의 그루브](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/disco.mp3) | 테너 색소폰과 트럼펫이 짧게 주고받는 디스코 | −15.0 LUFS |
| [파란 신호](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/blue-signal.mp3) | 한국어 주선율과 아래 화음, 하프와 비브라폰 | −15.0 LUFS |
| [먼 바다의 지도](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/cinema.mp3) | 피아노 선율을 오보에와 바이올린이 이어받는 실내악 | −18.0 LUFS |
| [막차의 잼](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/last-train.mp3) | 금관과 색소폰의 문답, 하프타임 비브라폰 독주 | −15.0 LUFS |
| [첫눈의 역](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/first-snow.mp3) | 그랜드 피아노와 현악에 테이프 건반과 패드를 더한 겨울 소품 | −17.0 LUFS |

## 로컬에서 시작하기

Node.js 22.15 이상을 권장합니다. 웹은 저장소에 포함된 파일만으로 실행됩니다.

```sh
git clone https://github.com/totokim222111/ACID310.git
cd ACID310
npm start
```

[http://127.0.0.1:3100](http://127.0.0.1:3100)을 최신 Chrome 또는 Edge에서 엽니다. 기존 303·909 라이브 연주 화면은 [/live/](http://127.0.0.1:3100/live/)에 있습니다.

1. **곡 설명**에 장르와 분위기, 악기, 원하는 전개를 씁니다. 보컬곡이라면 직접 쓴 가사도 넣을 수 있습니다.
2. **LLM 요청문 복사**를 누르고 쓰고 있는 ChatGPT, Claude, Gemini 등에 붙여 넣습니다. 웹에서 모델을 직접 호출하거나 API 키를 요구하지 않습니다.
3. 답변 전체를 복사하고 **붙여넣고 재생**을 누릅니다. 직접 **LLM 응답**에 넣고 **불러와 재생**을 눌러도 됩니다. **가사**에서 한 줄을 눌러 해당 구간으로 이동하고 **보컬만**으로 발음을 확인합니다.
4. **현재 곡 수정**에 “첫 후렴은 피아노만 남겨 두고 마지막 후렴에서 화음을 더해 줘”처럼 씁니다. 수정 범위에 따라 전체 악보, 선택한 구간 또는 믹서 설정을 **수정 요청문 복사**로 전송할 수 있습니다. 수정한 답변도 같은 칸에서 엽니다.

**새 가사로 노래를 만들 때** 가사와 음표는 JSON과 USTX로 저장할 수 있습니다. 실제 가창을 녹음하거나 오디오 트랙에 불러오세요. 합성을 직접 요청할 때만 [로컬 가수 설치 방법](docs/vocals.md)을 확인한 뒤 MCP에서 `singer: "chiaki"`를 선택하세요.

## 음색과 편집

- **40개 프리셋**에서 [녹음 소스 2,664개와 재생 구간 2,538개](docs/recordings.md)를 사용합니다. [내장 악기와 드럼 레벨](docs/calibration.md), [라이브 909](docs/live-calibration.md), [스튜디오 악기](docs/instruments.md)와 기존 SF2도 사용할 수 있습니다.
- **트랙 편집**에서 피아노 롤, 믹서, 팬과 이펙트를 조정합니다. MIDI와 JSON은 **프로젝트**에서 엽니다. **내보내기 → 프로젝트 ZIP**으로 악보와 연결한 녹음을 함께 백업합니다. 브라우저에는 최근 악보 50개와 연결한 녹음을 저장합니다. 저장 공간이 부족하거나 브라우저 데이터를 지우면 특히 녹음을 잃을 수 있습니다. 사용자 SF2는 별도로 보관하세요.
- MIDI, USTX, 48 kHz 32비트 float WAV 스템, WAV 16·24비트 PCM, 32비트 float 마스터와 MP3 192·320 kbps를 내보냅니다. OD에는 활성 openDAW 트랙만 들어갑니다.

한 곡은 **4/4박자, 고정 40–220 BPM, 최대 32트랙·256마디·12분**입니다. 악보를 바꾸면 다시 렌더합니다. 가변 템포, VST 호스팅, 실시간 멀티트랙 녹음은 지원하지 않습니다.

## 로컬 MCP

[설치와 Windows·Codex 등록 예시](docs/mcp.md)를 참고해 MCP 클라이언트가 `node`로 `bin/acid310-mcp.mjs`의 절대 경로를 실행하도록 설정합니다. 악기 검색, 검증, MIDI·USTX 출력은 Node.js로 처리합니다. 오디오와 OD 렌더에는 Python 3.10 이상, Playwright와 Chromium이 필요합니다.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
node bin/acid310-mcp.mjs
```

마지막 명령은 표준 입력으로 요청을 기다립니다. 클라이언트에서는 다음과 같이 요청해 보세요.

> 파란 신호(sample-d)를 검증해 줘. 주선율과 아래 화음을 따로 편집할 수 있게 USTX를 만들고 24비트 WAV와 MIDI, 보컬 스템도 저장해 줘. 후렴의 음량과 좌우 밸런스를 알려 줘.

도구는 `acid310_spec`, `acid310_catalog`, `acid310_validate`, `acid310_render`, `acid310_stems`, `acid310_yue2`입니다. 기존 ACID-309 v4 MCP 진입점과 [303·909 작곡 안내](docs/COMPOSING_GUIDE.md)도 유지합니다.

### 로컬 YuE2-3B 후단 재합성 (권장)

ACID310 JSON 악보(코드 진행·선율·구간·한국어/영어 가사)를 ABC 악보로 직접 변환해 로컬 `audio.cpp` + `YuE2-3B-GGUF`로 48 kHz 스테레오 스튜디오 음원으로 재합성할 수 있습니다. 로컬 MCP 환경에서는 `scripts/setup-yue2.mjs`로 모델을 받아 `acid310_render` 뒤에 YuE2를 자동 연동(`ACID310_YUE2_ROOT` · `ACID310_YUE2_DEFAULT=required`)하는 워크플로우를 권장합니다. 자세한 설치·환경 변수·라이선스(모델 가중치 `CC BY-NC 4.0`)는 [YuE2 재합성 가이드](docs/yue2.md)를 참고하세요.

## 빌드와 배포

```sh
npm test
npm run build:pages
```

정적 배포에는 `dist-pages/`의 내용을 사이트 루트에 올립니다. HTTPS와 생성된 `_headers`의 COOP·COEP 설정이 필요합니다. 303·909 라이브 화면까지 쓰려면 Node 서버 또는 [Docker Compose](docker-compose.yml)를 사용하세요. Compose의 기본 호스트 주소는 `127.0.0.1:62081`입니다. [설치 검증, 출력 레벨과 프로젝트 호환성](docs/engine.md)을 참고하세요.

## 원본과 라이선스

[ACID-309](https://github.com/totokim222111/acid-309/tree/20613e74966ec4dad858527d89314c2642ab7d89)의 커밋 이력을 이어받은 독립 저장소입니다. 소스 코드는 [GNU AGPL-3.0-only](LICENSE)로 배포합니다. openDAW, SpessaSynth, GeneralUser GS, MP3 인코더 등은 [각 구성 요소의 고지와 라이선스](THIRD_PARTY_LICENSES.md)를 확인하세요. 음원을 발매할 때는 사용한 샘플과 외부 가수의 조건도 확인하세요.
