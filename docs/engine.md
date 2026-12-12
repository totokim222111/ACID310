# ACID310 렌더 엔진과 검증

웹 편집기와 로컬 MCP에서 같은 악보를 열면 [악보 검증](../src/v4/v4-schema.js), [타임라인 컴파일](../src/v4/v4-compiler.js), [렌더링](../src/v4/studio-engine.js), [마스터 처리](../src/v4/studio-mix.js)를 같은 코드로 실행합니다. MCP에서 오디오를 요청하면 로컬 파일을 읽는 임시 루프백 서버와 헤드리스 Chromium이 작동합니다. 웹에 배포한 사본이 없어도 됩니다.

## 악보와 저장 형식

- 새 악보의 버전은 `acid310.v1`입니다. 이전 `acid309.v4` 악보도 열 수 있습니다. 악기와 게인 처리 방식이 바뀌었으므로 이전 프로젝트를 마무리할 때는 기존 WAV와 새 렌더를 비교하세요.
- 4/4박자, 단일 템포 40–220 BPM, 최대 32트랙, 128구간, 한 구간 또는 패턴당 128마디, 총 256마디·12분·15만 음표까지 지원합니다. 1마디는 16스텝입니다. 같은 패턴을 참조하는 구간에는 음표 수정이 함께 반영됩니다.
- [MIDI](midi.md)는 SMF 0·1을 읽고 SMF 1로 씁니다. 변박과 템포 맵은 보존되지 않습니다. [USTX](vocals.md)는 보컬 트랙을 펼쳐 480 PPQN으로 기록합니다. OD는 openDAW 트랙과 해당 그래프만 담습니다.
- 오디오 트랙 하나에 클립 하나를 배치합니다. `startBeat`는 곡의 첫 박을 0으로 센 값입니다. `offsetSec`, `lengthSec`, `fadeInSec`, `fadeOutSec`는 초 단위입니다. 같은 `clipId`를 여러 트랙에서 다른 길이로 쓸 수 있습니다. 클립은 브라우저에서 디코딩하고 48 kHz로 변환합니다. 템포를 바꿔도 파일 자체가 늘어나지 않습니다.
- 브라우저 작업 내역에는 최대 50개 악보를 저장합니다. 브라우저나 사이트 주소가 바뀌면 이전 저장 공간이 보이지 않을 수 있습니다. 이전 버전을 업그레이드하기 전에 중요한 악보를 내려받으세요.
- [프로젝트 ZIP](../src/v4/project-archive.js)은 최대 320 MiB이며 `song.json`과 참조한 클립의 전체 48 kHz 32비트 float WAV를 담습니다. **트리밍으로 가린 부분과 음소거한 녹음도 들어갑니다.** 원래의 압축 파일이나 메타데이터, 사용자 SF2는 포함하지 않습니다. 가져올 때는 전용 무압축 ZIP 구조와 파일별 CRC를 확인합니다. 일반 압축 앱에서 다시 압축하면 열리지 않을 수 있습니다.

## 신호 경로

1. 음소거·솔로를 반영하고 트랙과 패턴을 타임라인으로 펼칩니다. 스윙과 휴머나이즈, 코드 스트럼, 구간 오토메이션을 적용합니다. 악기 파라미터에 따라 사용 가능한 효과가 다릅니다.
2. 기본 `master.balance`는 켜져 있습니다. 내장 음색의 기준 게인을 조절하고 팬이 없을 때만 기본 위치를 정합니다. 사용자가 올린 SF2에는 내장 뱅크의 게인 보정표를 쓰지 않습니다. [악기별 보정 조건](calibration.md)에서 전후 수치를 확인할 수 있습니다.
3. openDAW, SF2, [악기 녹음](recordings.md), 자체 합성 악기, [보컬](vocals.md), 외부 오디오를 각각 48 kHz 스테레오 버스로 렌더합니다. 기존 엔진의 기준 오프셋은 openDAW −5 dB, SF2 +8.5 dB입니다. 녹음 악기는 전용 보정표를 사용합니다. 각 버스의 추가 게인은 기본 0 dB입니다.
4. 버스를 합하고 끝 25 ms를 페이드합니다. 곡이 끝나면 잔향도 잘리므로 마지막 음 뒤에 충분한 쉼을 둡니다. `master.targetLufs`를 지정하면 통합 음량과 목표(−24~−10 LUFS)의 차이를 곡 전체에 한 번 적용합니다. 음량이 −60 LUFS 이하이면 건너뛰며 보정 폭은 −36~+15 dB로 제한합니다.
5. `master.gain`은 목표 보정 다음에 적용합니다. [리미터](../src/v4/v4-wav.js)는 4배 FIR 보간으로 샘플 사이의 피크를 추정하고 4 ms 앞을 보며 두 채널을 함께 제어합니다. `master.ceilingDb`는 −6~−0.5 dB, 기본 −1.2 dB입니다. 수동 게인과 리미터가 작동하면 최종 음량은 목표에서 벗어날 수 있습니다. 손실 압축 후에는 음량과 피크를 다시 확인하세요.

### 스템을 다른 DAW로 가져갈 때

트랙과 버스 스템은 마스터 처리 전 32비트 float 신호입니다. 모든 파일의 시작점을 0에 맞추고, 피크가 0 dBFS를 넘은 스템은 게인을 낮춰 정수 PCM으로 변환하세요. 트랙 스템은 곡 전체의 킥 타이밍을 유지한 채 하나씩 다시 렌더합니다. 공유 이펙트, 악기의 난수와 마스터 처리 때문에 합산한 결과가 마스터와 완전히 일치하지 않을 수 있습니다. 새로 합성한 보컬을 불러왔다면 기존 가이드 트랙을 음소거합니다.

3분짜리 스테레오 스템 하나는 약 66 MiB입니다. 긴 곡은 버스와 마스터 버퍼가 메모리를 함께 사용합니다. 트랙별 재렌더가 오래 걸리면 MCP의 `track_ids`로 필요한 트랙만 지정하세요.

## 실제 WAV 측정

1.1에서 예제 일곱 곡을 각각 렌더한 뒤 FFmpeg의 `ebur128=peak=true`로 마스터를 측정했습니다. 인코딩 전 WAV에서 클리핑은 검출되지 않았습니다.

| 곡 | 통합 음량 (LUFS) | 음량 범위 (LU) | 피크 (dBTP) |
| --- | ---: | ---: | ---: |
| 창가의 오후 | −15.1 | 6.5 | −1.2 |
| 수평선 너머 | −15.0 | 5.1 | −1.2 |
| 한밤의 그루브 | −15.0 | 3.9 | −1.6 |
| 파란 신호 | −15.0 | 3.4 | −1.2 |
| 먼 바다의 지도 | −18.0 | 5.5 | −4.2 |
| 막차의 잼 | −15.0 | 1.6 | −1.2 |
| 첫눈의 역 | −17.0 | 3.8 | −3.3 |

이 수치는 출력 레벨입니다. 사람이 선호하는 음색이나 가창의 자연스러움을 나타내지는 않습니다. [악기 교체에 따른 음량 차이](recordings.md)와 [편곡 전후 오디오](../README.md#먼저-듣기)를 따로 공개합니다.

## 재현 방법

[렌더러 설치](mcp.md) 후 저장소 루트에서 실행합니다. 첫 명령은 일반 테스트와 실제 Chromium 렌더를 함께 실행합니다. Windows PowerShell에서는 먼저 `$env:ACID310_RENDER_TEST='1'`을 설정한 후 `npm test`를 실행합니다.

```sh
ACID310_RENDER_TEST=1 npm test
python3 scripts/verify-studio-ui.py
# 실행 중인 개발 서버 또는 Pages에 연결
python3 scripts/verify-workflow.py http://127.0.0.1:3100/
npm run build:pages
python3 scripts/render-v4-headless.py --json public/v4/first-snow.json --static-dir dist-pages --out-dir renders --name snow --format wav --analyze
ffmpeg -hide_banner -i renders/snow.wav -af ebur128=peak=true -f null -
```

내장 샘플은 [MCP](mcp.md)의 `preset_id`를 지정하거나 다음처럼 악보를 추출해 같은 CLI에 전달합니다.

```sh
node --input-type=module -e "import {STUDIO_PRESETS} from './src/v4/v4-presets.js'; import {writeFileSync} from 'node:fs'; writeFileSync('blue.json', JSON.stringify(STUDIO_PRESETS.find(p=>p.id==='sample-d').song))"
python3 scripts/render-v4-headless.py --json blue.json --static-dir dist-pages --validate-only --analyze
```

## 배포와 SDK 유지보수

- 정적 빌드는 사이트 루트에 배포합니다. `SharedArrayBuffer`를 쓰므로 localhost 또는 HTTPS에서 `Cross-Origin-Opener-Policy: same-origin`과 `Cross-Origin-Embedder-Policy: require-corp`을 설정합니다. `dist-pages/_headers`를 해석하지 않는 서버에서는 직접 설정하세요. 기본 SF2는 16 MiB 이하 조각으로 나눠 브라우저에서 합칩니다.
- Node 서버의 기본 바인딩은 `127.0.0.1:3100`입니다. Docker Compose는 내부 3090을 호스트의 `127.0.0.1:62081`에 연결합니다. 역방향 프록시를 사용한다면 `ACID310_ALLOWED_HOSTS`에 실제 호스트명을 쉼표로 구분해 등록하고 격리 헤더를 유지하세요. 외부 사용자를 위한 인증은 프록시에서 설정해야 합니다.
- [엔진 SDK 어댑터](../src/server/engine-sdk.js)는 ACID-309 커밋 `20613e7`의 `public/v4/vendor/v4-engine.bundle.js`를 읽습니다. SHA-256이 `e851f2cfb0ef36411ae61f30f2deed201ed518b5dc5c351f1f6c2ef810e48615`와 일치할 때만 이 빌드에 맞춘 12개 ESM 내보내기를 덧붙입니다. 원본 파일은 그대로 보존합니다. Node, 독립 렌더러와 정적 빌드가 같은 `/v4/vendor/acid310-sdk.js`를 사용합니다.
- 번들이 달라지면 내부 심볼 이름도 바뀔 수 있습니다. 해시만 새로 쓰지 마세요. [소스 진입점](../src/v4/browser-engine-entry.js)과 [후보 빌드 스크립트](../scripts/build-v4-assets.mjs)를 이용해 SDK를 별도 검토합니다. `ACID309_V4_VENDOR_SOURCE` 아래에 esbuild와 openDAW 패키지를 설치한 `opendaw/node_modules`, `sf2/node_modules/spessasynth_core`, `sf2/GeneralUser-GS.sf2`가 있어야 합니다. `node scripts/build-v4-assets.mjs`는 `candidate-sdk/`만 만듭니다. 기본 실행에 이 과정은 필요 없습니다.
- SDK 교체 시 대응 WASM, 워커, SF2, 배포 캐시 키와 라이선스를 함께 검토합니다. [보정 측정](calibration.md)과 스템·프로젝트 회귀 검사를 다시 실행하세요. 번들 내부 심볼에 의존하는 현재 방식은 향후 업그레이드 때 검토가 필요합니다.
