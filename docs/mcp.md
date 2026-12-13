# ACID310 로컬 MCP와 렌더링

작곡 요청문, 악기 검색, 악보 검증, MIDI 가져오기와 JSON·MIDI·USTX만 내보내는 작업은 Node.js 22 이상으로 실행할 수 있다. 오디오와 openDAW 프로젝트를 만들 때만 Python 3.10 이상과 Playwright, Chromium이 필요하다. 웹과 같은 소스 트리의 렌더러를 사용한다. 정적 사이트 배포나 온라인 계정은 필요 없다.

## 1.9에서 악보 주고받기

`acid310_validate`에 `return_compact:true`를 주면 `compact_song`을 받습니다. 반복 구절을 묶은 악보로 다시 검증하면 음표와 믹서가 복원됩니다. 리듬을 `phrases.walk`에 정의하고 트랙에 `"b":"$walk"`를 쓰면 그 구간의 화음과 마디 수로 펼칩니다.

`feedback_prompt`에 `acid310.repair`가 있으면 요청한 악기 정의, 음표 또는 믹서 값만 작성합니다. 원본 `json_text` 또는 `json_path`와 답변 `edit_text`를 함께 검증하세요. 다른 원본을 넣거나 지정 범위 밖을 바꾸면 거절합니다. `syntax_fix`는 괄호 위치에 대한 제안입니다. 원문을 보존하고 수정한 사본을 다시 검증하세요.

## 터미널에서 같은 도구 사용

[공용 작곡 스킬](../skills/acid310-music/SKILL.md)을 참고한다. MCP 클라이언트를 쓰지 않을 때는 같은 인자 객체를 UTF-8 파일에 넣고 `node bin/acid310-cli.mjs validate request.json`으로 한 번 호출한다. 예컨대 `request.json`이 `{"preset_id":"letters"}`이면 샘플 악보를 검사한다. 마지막 인자 `-`는 표준 입력이다. `spec`, `catalog`, `validate`, `render`, `stems`가 모두 같은 검증과 경로 제한을 적용한다.

기본 연결을 309에서 바꿀 때는 MCP 서버 이름과 진입점을 함께 `acid310`, `bin/acid310-mcp.mjs`로 바꾸고 새 세션을 연다. 세 도구 이름에 의존하는 환경은 이 저장소의 `bin/acid309-v4-mcp.mjs` 호환 진입점도 쓸 수 있다. 악보의 버전 문자열은 유지한다.

## 세션 열기

`acid310_spec`에 `{"mode":"preset","preset_id":"pressure"}`를 보내면 〈과부하〉의 악보를 받는다. 다른 세션 ID는 `letters`, `shallows`, `paper-moon`, `carousel`이다. `acid310_render`에도 같은 `preset_id`를 지정할 수 있다. 가창은 [로컬 가수](vocals.md)를 설정해 새로 합성할 수 있다.

## 연주 순서대로 입력하기

각 구간을 한 번씩 쓰는 곡은 `sections`만 적어도 됩니다. 각 행에 구간 이름, 마디 수, 마디별 화음 또는 `null`, 트랙별 악보를 적습니다. 필요하면 다섯 번째 칸에 자동화 배열을 추가합니다. 4마디의 시작 위치는 0이고 마지막 스텝은 63입니다. 다음 행에서는 0부터 다시 셉니다.

```json
{
  "version":"acid310.v1", "title":"한 걸음", "bpm":118, "key":"D", "scale":"minor",
  "tracks":[{"id":"v","engine":"vocal"},{"id":"b","engine":"sf2","preset":"finger_bass"}],
  "sections":[
    ["첫 절",2,[[38,53,57,62],[34,53,58,62]],{
      "v":{"lines":[[0,"한62/4 걸65/3 음67/4 더69/4 가67/4 자65/7"]]},
      "b":{"loop":1,"events":[[0,"@bass",6,0.8],[8,"@bass+12",4,0.65]]}
    }],
    ["끝",1,null,{"v":[[0,62,8,0.78,"아"]],"b":[[0,38,8,0.73]]}]
  ]
}
```

입력 후에는 구간마다 독립적인 패턴으로 펼칩니다. `acid310_render`의 `formats:["json"]`으로 펼쳐진 악보를 받으세요. 원래의 `patterns`와 `arrangement` 방식도 유지하며 두 형식을 한 악보에 혼용하지 않습니다. 같은 패턴을 여러 번 반복하려면 기존 방식을 쓰세요.

검증에 실패한 경우 `feedback_prompt`에서 음표 위치, 남는 길이와 가사 문제를 확인합니다. 기존 형식의 일부 잘못 닫힌 중괄호는 `syntax_fix.fields`에 제안이 표시됩니다. 배열의 `index`는 UTF-16 코드 단위로 센 0부터의 위치입니다. 큰 위치부터 각 `}` 하나를 제거하면 되는 경우에만 제안합니다. 원문 검증은 실패로 남습니다. 바꾼 응답을 다시 검증하세요.

## 가사가 정해진 노래

`acid310_spec`에 `{"description":"104 BPM 시티팝","bars":16,"lyrics":"창문에 여름이 스쳐 가네\n유리 너머 웃는 널 봤어"}`를 보낸다. 입력한 가사를 줄별로 세어 가능한 마디 수와 끝음의 위치를 예시한다. 요청문을 받은 작곡자가 절과 후렴의 실제 선율을 쓴다.

`acid310_validate`에 같은 `lyrics`와 응답 악보를 보낸다. `review.lyrics`는 반복과 잘림까지 반영한 주선율을 대조한다. 띄어쓰기와 구두점은 건너뛰고 처음 다른 음절과 마디를 알려준다. 가사가 정확해도 280 ms보다 짧은 행간은 `short_rests`에 기록한다. 여러 가수가 한 줄씩 나눠 부르는 경우에는 트랙별로 확인한다. `review.breaths`에는 실제 배치한 숨의 위치가 나온다. 입력을 임의로 고치지 않는다.

[가창 호흡을 조절하는 방법](vocals.md#가창-호흡) · [Sol과 Luna의 가사 실험](vocal-test/README.md)

## 믹스만 수정

`acid310_spec`에서 `mode:"revise"`, `mix_only:true`, 입력 악보와 `revision_request`를 지정한다. 응답은 `acid310.mix` 형식으로 버전과 `base`, 바꿀 트랙과 값만 담는다. `acid310_validate` 또는 `acid310_render`에 같은 악보와 함께 `edit_text`로 보낸다. 허용되는 설정과 현재 믹스는 요청문에 들어간다. 예를 들어 기본 음량을 2 dB 내리면 기존 음량 자동화도 같은 폭으로 이동하며 허용 범위에서 멈춘다. [믹스 수정 원본과 결과](listening.md#이미-쓴-곡의-일부분만-수정하기)

`acid310_validate`의 `review`에는 악기 음역, 구간별 코드 종류와 킥이 정박에 모두 있는 마디 수, 마지막 음 뒤 여백, 확인을 권하는 `hints`가 들어간다. 드럼을 제외한 구절의 반복은 음높이와 시작점·음길이로 비교한다. 16분음표의 1/4 이내로 반올림하고 미세한 타이밍 차이와 세기는 무시한다. 편곡 조언은 재생을 차단하지 않는다.

## 구간 수정

`acid310_spec`의 작곡 요청은 웹과 같은 간결한 악보 형식을 기본으로 쓴다. `compact:false`로 전체 규격을 받을 수 있다. 기존 곡에서 구간만 바꾸는 예를 보자.

```json
{"name":"acid310_spec","arguments":{"mode":"revise","json_path":"song.json","revision_request":"두 번째 구간의 베이스를 싱코페이션으로 바꿔 줘","section":2}}
```

1. 응답에 포함된 `acid310.edit`의 `base`와 `section`을 보존하고, 바꿀 트랙의 전체 패턴만 `tracks`에 작성한다. 생략한 트랙은 유지하고 빈 배열은 쉼으로 처리한다.
2. `acid310_validate`에 같은 `json_path`와 LLM의 답을 담은 문자열 `edit_text`를 전달한다. 요청 이후 원본이 바뀌면 편집이 거절된다. 공유 패턴은 분리된다.
3. 반복 패턴을 길게 만들려면 `patternBars`를 원래 패턴 마디 수의 배수로 지정한다. 구간 전체 길이를 넘을 수 없다. 바꾸지 않은 트랙은 원래 리듬으로 채워진다. 구간만 적용한 자동화는 다음 구간에서 원래 값으로 돌아간다.
4. 같은 입력을 `acid310_render`에 보내면서 `formats:["json","midi","mp3"]`를 지정한다. 편집한 곡이 별도 파일로 저장된다. `json`만 요청하면 브라우저를 띄우지 않는다.

새 음표는 `[step,음,len,vel]`, 가창은 `[step,음,len,vel,"가"]`로 써도 된다. 한 마디는 16스텝이다. 화음은 음 자리에 배열을 사용한다. 스트럼·슬라이드 등은 기존 이벤트 객체로 표현한다. 트랙에 `"driveMode":"fuzz","drive":0.65,"punch":0.25`를 넣으면 퍼즈와 어택이 적용된다. `tape`, `overdrive`, `distortion`도 가능하다. 믹스·스템에는 ACID310의 처리가 반영되고 openDAW 단독 프로젝트는 자체 네이티브 이펙트만 담는다.

여러 마디의 반복 반주는 트랙에 `{"loop":1,"events":[[0,36,1,0.9],[8,36,1,0.8]],"last":[[0,36,1,0.92]]}`처럼 적는다. 4마디 패턴이라면 첫 세 마디는 킥을 두 번씩, 마지막 마디에는 한 번 친다. `last`를 생략하면 끝까지 같은 단위를 반복한다. 반복 단위는 패턴 마디 수의 약수여야 한다. 다시 연 악보에서는 각 타격을 개별 편집할 수 있다.

## 설치

저장소 루트에서 실행한다. Windows에서는 `python3` 대신 설치된 Python 실행 파일을 쓴다. 시스템 Chrome·Edge·Chromium을 자동으로 찾지 못할 때만 Playwright용 Chromium을 설치한다.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
node bin/acid310-mcp.mjs
```

마지막 명령은 줄 단위 JSON-RPC를 기다린다. 일반적인 사용은 MCP 클라이언트에 다음처럼 등록하면 된다. Windows 경로도 슬래시로 지정할 수 있다.

```json
{
  "mcpServers": {
    "acid310": {
      "command": "node",
      "args": ["C:/Music/ACID310/bin/acid310-mcp.mjs"],
      "env": {
        "ACID310_INPUT_ROOT": "C:/Music/Projects",
        "ACID310_OUTPUT_ROOT": "C:/Music/Exports",
        "ACID310_RENDER_TIMEOUT": "600"
      }
    }
  }
}
```

Codex의 `config.toml` 예시

```toml
[mcp_servers.acid310]
command = "node"
args = ["/path/to/ACID310/bin/acid310-mcp.mjs"]
tool_timeout_sec = 630

[mcp_servers.acid310.env]
ACID310_INPUT_ROOT = "/path/to/projects"
ACID310_OUTPUT_ROOT = "/path/to/exports"
```

루트 폴더는 미리 만든 실제 경로를 지정한다. 입력·출력 루트를 설정하면 MCP는 각 폴더 밖의 경로를 거부한다. 설정을 생략하면 상대 경로는 MCP 프로세스가 시작된 디렉터리 기준이며 절대 경로도 사용 가능하다. 악보 안에는 음원 경로를 넣지 않는다. `clipId`와 별도 `audio_clips` 인수로 연결한다.

| 환경 변수 | 용도 |
| --- | --- |
| `ACID310_PYTHON` | Playwright를 설치한 Python 실행 파일. 기본값은 Windows에서 `python`, macOS·Linux에서 `python3` |
| `ACID310_CHROMIUM_EXE` | 자동 탐색 대신 사용할 Chromium 실행 파일 |
| `ACID310_RENDER_TIMEOUT` | MCP 렌더 시간 제한. 기본 600초, 범위 10–3600초. 클라이언트 도구 제한도 늘려야 함 |
| `ACID310_INPUT_ROOT`, `ACID310_OUTPUT_ROOT` | 허용할 로컬 입력·출력 경로. 설정하지 않으면 경로 제한 없음 |
| `ACID310_YUE2_ROOT`, `ACID310_YUE2_DEFAULT` | 로컬 YuE2-3B(`audio.cpp` + GGUF) 루트 경로와 기본 동작(`auto` · `required` · `off`). 로컬 MCP에서는 설치 후 `required` 권장([YuE2 가이드](yue2.md)) |
| `ACID310_FFMPEG` | YuE2 출력의 −15 LUFS 정규화 및 MP3 인코딩에 쓸 FFmpeg 실행 파일(선택) |

기존 `bin/acid309-v4-mcp.mjs`는 `acid309_spec`, `acid309_validate`, `acid309_render` 이름을 유지한다. 서버는 자동으로 외부 사이트로 전환하지 않는다. 이전의 `offline:false` 호출에서는 이 옵션을 제거한다.

## 도구와 실제 호출 예

| 도구 | 사용법 |
| --- | --- |
| `acid310_spec` | `mode`를 `compose`, `revise`, `preset` 중에서 선택한다. 각각 작곡 규칙, 수정 요청문, 내장 악보를 돌려준다. |
| `acid310_catalog` | `engine`과 `query`로 한글명·악기 키·분류를 검색한다. `next` 값을 다음 호출의 `offset`에 넣는다. `defaultMix`는 기본 음색 기준의 보정값이다. |
| `acid310_validate` | 마디 수, 음표 수, 구간, 필요한 클립 ID, 경고와 오류를 확인한다. `return_normalized:true`면 편집할 수 있는 전체 악보를 함께 받는다. |
| `acid310_render` | 마스터·악보·스템을 파일로 내보낸다. `analyze:true`면 엔진과 곡 구간별 음량·좌우 균형을 측정한다. 로컬 YuE2가 설치돼 있으면 오디오 출력 뒤에 YuE2 48 kHz 재합성을 자동 연동한다(`yue2:"auto"|"required"|"off"`). |
| `acid310_stems` | `mode:"bus"`로 엔진별 파일, `mode:"track"`으로 트랙별 파일을 만든다. 후자는 `track_ids`로 대상을 좁힐 수 있다. |
| `acid310_yue2` | ACID310 악보를 ABC(`V: Vocal` + `V: Ins` + 코드)로 변환해 로컬 `audio.cpp` + `YuE2-3B-GGUF`로 48 kHz 스테레오 재합성한다. `abc_only:true`면 GPU 없이 ABC·가사·스타일만 내보낸다([설치·연동 가이드](yue2.md)). |

엔진은 `opendaw`, `sf2`, `studio`, `vocal`, `audio` 다섯 가지다. `acid310_catalog`에 `{"engine":"studio"}`를 보내면 ACID310 전용 악기 11종을 조회할 수 있다. 예를 들어 `{"id":"felt","engine":"studio","preset":"felt_piano"}`는 펠트 피아노 트랙이다.

검증·렌더·스템 추출에는 `json_text`, `json_path`, `project_path`, `midi_path`, `preset_id` 중 하나를 넣는다. `json_text`는 마크다운 안의 악보도 인식한다. JSON·MIDI 입력 한도는 파일당 16 MiB다. MIDI 변환 시 `warnings`를 확인한다.

웹에서 내보낸 ACID310 프로젝트 ZIP은 `project_path`로 바로 열 수 있다. 한도는 320 MiB다. 검증 결과의 `summary.embedded_clip_ids`에 포함된 클립은 외부 파일 없이 렌더된다. 특정 테이크만 바꾸려면 `audio_clips`로 그 ID에 해당하는 로컬 파일을 지정한다. 원본 ZIP은 그대로 유지된다. MCP는 검사한 WAV만 임시 파일로 만들고 렌더가 끝나면 지운다. `return_normalized:true`가 돌려주는 악보 JSON에는 오디오 데이터가 들어 있지 않다.

다음은 MCP의 `tools/call`에 넣는 `params` 예시다.

```json
{"name":"acid310_catalog","arguments":{"engine":"sf2","query":"피아노","limit":10}}
```

```json
{"name":"acid310_validate","arguments":{"midi_path":"demo.mid","return_normalized":true}}
```

```json
{"name":"acid310_render","arguments":{"preset_id":"sample-d","out_dir":"demo","formats":["wav24","mp3","midi","ustx"],"bitrate":320,"analyze":true}}
```

```json
{"name":"acid310_stems","arguments":{"project_path":"session.acid310.zip","out_dir":"buses","mode":"bus"}}
```

```json
{"name":"acid310_stems","arguments":{"json_path":"session.json","out_dir":"mix","mode":"track","track_ids":["keys","vox"],"audio_clips":{"take1":"voice.wav"}}}
```

마지막 예시는 악보에 `keys`, `vox` 트랙과 `clipId:"take1"` 오디오가 있는 경우다. 스템을 일부만 추출해도 전체 믹스에 필요한 클립은 제공한다. 원하는 보컬을 OpenUtau에서 WAV로 렌더한 뒤 [보컬 안내](vocals.md)에 따라 오디오 트랙에 연결할 수 있다. `sf2_path`로 이번 렌더에만 다른 SF2 뱅크를 적용할 수 있다. SF2와 음원은 각각 최대 512 MiB다. WAV·MP3·FLAC·Ogg·WebM 중 설치된 Chromium이 디코딩할 수 있는 모노 또는 스테레오 파일을 쓴다.

### 한국어 보컬과 녹음 악기

`acid310_catalog`에 `{"engine":"vocal"}`을 보내면 `installed`와 크레딧을 확인할 수 있다. `{"query":"녹음"}`이나 `{"query":"recorded"}`로 [실제 녹음이 연결된 프리셋](recordings.md)을 찾는다. `recordingTrimDb`는 이 음색을 선택했을 때 쓰는 별도 게인이다.

[로컬 가수](vocals.md)를 설치한 후 저장소 루트를 작업 디렉터리로 지정한 예다.

```json
{"name":"acid310_render","arguments":{"json_path":"docs/night.json","singer":"chiaki","formats":["wav24","mp3"],"bitrate":320}}
```

오디오 렌더의 `singer`와 CLI의 `--singer`는 같은 값을 쓴다.

- `auto`는 악보에 맞는 기존 가창 테이크(`chiaki-take`)만 재생한다. `missing_vocals`에 있는 성부는 JSON과 USTX에 보존하고 오디오에서는 생략한다. 모든 성부가 빠져 소리가 없거나 빠진 스템을 명시적으로 요청하면 오류를 반환한다. 가창 녹음이 있다면 `audio` 트랙의 `clipId`와 렌더 인자 `audio_clips`를 연결한다.
- `chiaki`는 합성을 직접 요청할 때만 선택한다. 가수가 없으면 실패하므로 최종 출력에 가이드가 섞이는 것을 막을 수 있다.
- `guide`는 전자음으로 음정을 확인하겠다고 명시한 경우에만 쓴다.

결과의 `singers`, `credit`, `recorded_tracks`, `warnings`에서 사용한 가창 방식과 악기 녹음, 경고를 확인한다.

### 결과 읽기

- `files`는 파일별 절대 경로와 바이트 수를 담는다. 기본 출력 폴더는 `renders`다. 같은 파일이 있으면 번호를 덧붙여 보존한다.
- `formats`의 기본값은 `["mp3"]`다. MP3는 192·256·320 kbps 중 선택하며 기본값은 192다. `wav`는 16비트 PCM, `wav24`는 24비트 PCM, `wav32`는 32비트 부동소수점이다.
- `json`은 음표·가사·편곡·믹서를 모두 보존한 정규화 악보다. 실제 오디오 클립까지 보관할 때는 웹에서 프로젝트 ZIP을 저장한다.
- `midi`는 표준 MIDI 악보, `ustx`는 보컬이 있는 곡의 OpenUtau 프로젝트, `od`는 활성 openDAW 트랙만 담는 프로젝트다. JSON·MIDI·USTX만 요청하면 음원 없이 Node.js에서 즉시 내보낸다. 오디오 클립 파일 자체는 두 악보에 포함되지 않는다.
- `stems`와 `tracks`는 모두 곡 시작점부터 같은 길이의 48 kHz 스테레오 32비트 부동소수점 WAV다. 믹서·버스 게인을 거친 신호를 마스터 게인, 전체 음량 보정, 끝 페이드와 리미터 적용 전에 저장한다. 개별 트랙은 킥 사이드체인 타이밍을 유지하며 순서대로 다시 렌더한다. 공유 이펙트, 악기별 난수, 리미터 때문에 파일을 합쳐도 마스터와 완전히 같지 않을 수 있다.
- `metrics.lufs`는 전체 마스터에서 측정한 통합 라우드니스다. `peakDbfs`는 샘플 피크, `truePeakDbtp`는 4배 오버샘플링으로 추정한 최대 피크다. `gainReductionDb`는 최대 리미터 감쇄량이다. MP3 인코딩 전 값이다.
- `analyze:true`의 `analysis.buses`는 마스터링 전 엔진별 신호를, `analysis.sections`는 마스터링 후 구간별 신호를 측정한다. `leftRmsDbfs`와 `rightRmsDbfs`로 좌우 편차를 확인한다. `correlation`이 음수인 구간은 모노 합산 시 소리가 줄어드는지 확인한다. 무음처럼 계산할 수 없는 값은 `null`이다.

한 서버는 한 번에 한 곡의 오디오를 렌더한다. 3분짜리 스테레오 32비트 파일은 하나당 약 66 MiB다. 긴 프로젝트는 `track_ids`로 나눠 내보내면 시간과 디스크 사용량을 줄일 수 있다. 작업 중 MCP의 `notifications/cancelled` 요청으로 렌더를 중단할 수 있다.

## 독립 실행과 테스트

```sh
python3 scripts/render-v4-headless.py --json session.json --out-dir renders --format wav24,midi,ustx --clip take1=voice.wav --analyze
python3 scripts/render-v4-headless.py --midi demo.mid --out-dir renders --format wav32,stems
python3 scripts/render-v4-headless.py --json session.json --format tracks --track keys --track vox --clip take1=voice.wav
```

CLI는 기본적으로 소스 트리에서 실행한다. `npm run build:pages`를 실행한 뒤 `--static-dir dist-pages`를 지정하면 분할 SF2를 포함한 정적 빌드를 검사할 수 있다. `--validate-only --analyze`를 함께 주면 파일을 만들지 않고 렌더 결과를 측정한다. 이 Python CLI는 MCP의 경로 설정과 별개로 실행되며 항상 Playwright를 사용한다.

```sh
node --test tests/mcp-studio.test.js
ACID310_RENDER_TEST=1 node --test tests/mcp-studio.test.js
```

두 번째 명령은 렌더러까지 확인한다. Windows PowerShell에서는 `$env:ACID310_RENDER_TEST='1'`을 설정한 뒤 첫 명령을 실행한다.
