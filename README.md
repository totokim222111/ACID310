# ACID310

**브라우저에서 작곡하고, 악기와 목소리를 트랙별로 다듬고, 같은 프로젝트를 로컬 MCP로 렌더합니다.** MIDI로 시작하거나 직접 피아노 롤에 음을 그려도 됩니다. AI가 작성한 JSON을 열면 악보와 편곡을 그대로 편집할 수 있습니다.

[설치](#로컬에서-시작하기) · [편곡 예제](docs/composition.md) · [보컬](docs/vocals.md) · [MIDI](docs/midi.md) · [MCP 설정](docs/mcp.md) · [엔진과 검증](docs/engine.md)

![ACID310에서 막차의 잼을 연 화면. 트랙별 편곡, 피아노 롤, 믹서와 악기 설정](docs/studio.png)

## 먼저 듣기

모두 저장소의 악보를 내장 엔진으로 렌더했습니다. 아래 링크는 320 kbps MP3이며 음량은 인코딩 전 48 kHz WAV에서 측정했습니다.

| 곡 | 들어볼 부분 | 통합 음량 | 웹에서 열기 |
| --- | --- | ---: | --- |
| [첫눈의 역](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/first-snow.mp3) | 펠트 피아노와 첼레스타로 시작하는 [자체 합성 악기 6종](docs/instruments.md) | −17.0 LUFS | 프로젝트 → 첫눈의 역 · [JSON](public/v4/first-snow.json) |
| [파란 신호](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/blue-signal.mp3) | 한국어 가이드 보컬과 아래 화음 · [OpenUtau 악보](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/blue-signal.ustx) | −15.0 LUFS | 샘플 D |
| [먼 바다의 지도](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/cinema.mp3) | 피아노 동기를 오보에와 현악기가 이어받는 실내악 | −18.0 LUFS | 샘플 E |
| [막차의 잼](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/last-train.mp3) | 브라스 문답과 하프타임 비브라폰 독주 | −15.1 LUFS | 샘플 F |
| [유포릭 트랜스](https://raw.githubusercontent.com/totokim222111/ACID310/main/docs/audio/trance.mp3) | 909 킥, 303 베이스, 5중 슈퍼쏘우 리드 | −15.0 LUFS | 샘플 B |

## 로컬에서 시작하기

Node.js 22.15 이상을 권장합니다. 웹은 저장소에 포함된 파일만으로 실행됩니다.

```sh
git clone https://github.com/totokim222111/ACID310.git
cd ACID310
npm start
```

[http://127.0.0.1:3100](http://127.0.0.1:3100)을 최신 Chrome 또는 Edge에서 엽니다. 기존 303·909 라이브 연주 화면은 [/live/](http://127.0.0.1:3100/live/)에 있습니다.

1. **상단 곡 제목**을 눌러 예제를 고르거나 MIDI, JSON, ACID310 프로젝트 ZIP을 엽니다. 새 곡에서 트랙을 추가해도 됩니다.
2. **편곡**에서 클립을 고릅니다. 피아노 롤의 빈 곳을 누르면 음표가 생깁니다. 끌어서 옮기고 오른쪽 끝을 잡아 길이를 바꿉니다. 미리듣기로 선택한 악기를 한 마디 들어 봅니다.
3. **믹서**에서 트랙별 음량과 팬을 맞춥니다. 필요한 구간만 반복하고 솔로로 반주와 주선율을 비교합니다. Space로 재생·일시 정지, Ctrl+Z로 실행 취소, Ctrl+Shift+Z로 다시 실행합니다.
4. **내보내기 → 프로젝트 ZIP**으로 악보와 연결한 녹음을 함께 백업합니다. Ctrl+S와 브라우저 작업 내역은 악보만 저장합니다. 사용자 SF2는 별도로 보관하세요.

## 작곡과 믹싱

- **악기** — 내장 GeneralUser GS에서 이름으로 고를 수 있는 항목을 48개에서 193개로 늘렸습니다. GM 128개, GS 변주 54개, 드럼 킷 11개입니다. 여기에 openDAW 신시사이저와 드럼, ACID310 전용 합성 악기 6종을 함께 쓸 수 있습니다.
- **레벨과 배치** — 원본 샘플은 보존하고 렌더할 때 악기·드럼별 게인을 적용합니다. 팬을 지정하지 않은 악기에는 기본 위치를 제안합니다. [407개 측정 구간과 비교 결과](docs/calibration.md), [라이브 909의 12개 타격음 보정](docs/live-calibration.md)을 공개합니다.
- **보컬** — 음표에 한글 음절과 이어 부르기 기호를 적어 멜로디와 화음을 듣습니다. 내장 음성은 전자음에 가까운 가이드입니다. [무료 가수별 설치와 사용 조건](docs/vocals.md)을 확인한 뒤 USTX를 OpenUtau에서 합성하고 WAV를 가져올 수 있습니다. 외부 가수는 별도 설치합니다.
- **작곡 요청** — AI 작곡 창에서 길이와 편곡 지시를 정해 요청문을 복사합니다. 쓰고 있는 언어 모델에 요청하고 응답을 붙여 넣으면 악보를 검증합니다. 편집기에서 직접 모델을 호출하지 않습니다.
- **다른 DAW로 이동** — MIDI 또는 곡 첫 박부터 길이를 맞춘 48 kHz 32비트 float WAV 스템을 사용합니다. 마스터는 WAV 16·24비트 PCM, 32비트 float 또는 MP3 192·320 kbps로 저장합니다. OD 파일에는 활성 openDAW 트랙만 들어갑니다.

현재 한 곡은 **4/4박자, 고정 40–220 BPM, 최대 32트랙·256마디·12분**입니다. 메인 편집기는 수정한 악보를 렌더한 뒤 재생합니다. 가변 템포, VST 플러그인 호스팅, 실시간 멀티트랙 녹음은 지원하지 않습니다.

## 로컬 MCP

[설치와 Windows·Codex 등록 예시](docs/mcp.md)를 참고해 MCP 클라이언트가 `node`로 `bin/acid310-mcp.mjs`의 절대 경로를 실행하도록 설정합니다. 악기 검색, 검증, MIDI·USTX 출력은 Node.js로 처리합니다. 오디오와 OD 렌더에는 Python 3.10 이상, Playwright와 Chromium이 필요합니다.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
node bin/acid310-mcp.mjs
```

마지막 명령은 표준 입력으로 요청을 기다립니다. 클라이언트에서는 다음과 같이 요청해 보세요.

> 파란 신호(sample-d)를 검증해 줘. 주선율과 아래 화음을 따로 편집할 수 있게 USTX를 만들고 24비트 WAV와 MIDI, 보컬 스템도 저장해 줘. 후렴의 음량과 좌우 밸런스를 알려 줘.

도구는 `acid310_spec`, `acid310_catalog`, `acid310_validate`, `acid310_render`, `acid310_stems`입니다. 기존 ACID-309 v4 MCP 진입점과 [303·909 작곡 안내](docs/COMPOSING_GUIDE.md)도 유지합니다.

## 빌드와 배포

```sh
npm test
npm run build:pages
```

정적 배포에는 `dist-pages/`의 내용을 사이트 루트에 올립니다. HTTPS와 생성된 `_headers`의 COOP·COEP 설정이 필요합니다. 303·909 라이브 화면까지 쓰려면 Node 서버 또는 [Docker Compose](docker-compose.yml)를 사용하세요. Compose의 기본 호스트 주소는 `127.0.0.1:62081`입니다. [설치 검증, 출력 레벨과 프로젝트 호환성](docs/engine.md)을 참고하세요.

## 원본과 라이선스

[ACID-309](https://github.com/totokim222111/acid-309/tree/20613e74966ec4dad858527d89314c2642ab7d89)의 커밋 이력을 이어받은 독립 저장소입니다. 소스 코드는 [GNU AGPL-3.0-only](LICENSE)로 배포합니다. openDAW, SpessaSynth, GeneralUser GS, MP3 인코더 등은 [각 구성 요소의 고지와 라이선스](THIRD_PARTY_LICENSES.md)를 확인하세요. 음원을 발매할 때는 사용한 샘플과 외부 가수의 조건도 확인하세요.
