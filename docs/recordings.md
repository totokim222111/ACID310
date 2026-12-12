# 실제 녹음으로 연주하기

1.1부터 `acid310.v1` 악보의 `master.recordings` 기본값은 `true`입니다. 1.10 기준 SF2 38개와 스튜디오 2개 프리셋에서 실제 녹음을 재생합니다. 기존 프로젝트를 비교하려면 `master.recordings`를 `false`로 지정하세요. `acid309.v4` 악보는 별도 지정이 없으면 기존 SF2로 재생합니다. SF2 트랙은 사용자가 지정한 외부 SF2가 우선합니다. 기존 MIDI 프로그램 번호와 내보내기 형식은 유지됩니다.

예를 들어 다음 트랙은 그랜드 피아노를 연주합니다.

```json
{"id":"piano","engine":"sf2","preset":"grand_piano","volume":-8,"pan":-0.1}
```

- 그랜드 피아노는 30개 음높이에서 타건 강도 9단계를 사용합니다. 같은 건반을 다시 칠 때 이전 음은 최대 47 ms만 겹치고, 중복된 건반 해제음은 생략합니다.
- `strings`와 `slow_strings`는 음역별로 첼로·비올라·바이올린 녹음을 공유합니다. 테너 색소폰, 트럼펫, 트롬본 등은 음 길이와 다음 음까지의 간격을 살펴 짧은 녹음을 고릅니다.
- `sf2_drums_standard`와 `sf2_drums_jazz`는 킥, 림, 스네어, 하이햇, 탐, 심벌 등 녹음이 있는 타격음만 교체합니다. 같은 트랙에 있는 나머지 타악기는 기존 킷으로 연주합니다. 하이햇이 닫히면 먼저 열어 둔 하이햇 소리를 끊습니다.
- 녹음에 없는 음높이는 가까운 샘플의 재생 속도를 바꿔 냅니다. 긴 지속음과 극단적인 음역에서 음색이 달라질 수 있습니다. 연주자의 프레이징까지 담은 녹음은 아닙니다.

## 1.10 건반·기타·타악기

[건반과 기타 원본 1,125개](keys-sources.tsv)와 [타악기 70개](hits-sources.tsv)를 추가하고 이전 그랜드 원본 63개를 교체했습니다. 현재 2,664개 원본, 2,538개 재생 구간, 악기 파일 95개입니다. 필요한 음역과 세기의 파일만 불러옵니다.

- `grand_piano`는 Salamander의 타건 270개, 건반 해제 88개, 현 울림 23개를 씁니다. 좌우 상관이 낮은 음은 첫 1초에서 최대 ±96샘플 범위로 채널 시간차를 보정합니다. C5 v15의 첫 1초에서 모노 합산 손실이 8.05 dB에서 0.50 dB로 줄었습니다. 이 수치는 해당 녹음의 좌우 평균 에너지 대비 모노 에너지 차이입니다.
- `bright_piano`와 `felt_piano`는 업라이트 88건반의 세기별 녹음 4단계를 씁니다. 펠트는 부드러운 타건과 필터를 적용한 버전입니다. `rhodes`, `chorus_rhodes`, `tape_keys`는 jRhodes3d를 공유하고 코러스와 테이프 흔들림은 연주 뒤에 처리합니다.
- 나일론·스틸 기타는 음높이와 줄에 따라 녹음을 고릅니다. 일렉 기타는 실제 기타 녹음에 앰프와 캐비닛 처리를 적용합니다. 손뼉, 탬버린, 봉고, 콩가, 팀파니는 VCSL 녹음을 씁니다.
- 트랜스와 빅비트 등 전자음이 중요한 곡에는 신스를 남겼습니다. 악보에 적은 믹서 값과 MIDI 내보내기는 그대로 두고 킥과 리드의 기본 게인을 다시 맞췄습니다.

두 목록의 Git blob 해시를 검증한 뒤 재구성하려면 아래 명령을 실행하세요.

```sh
python scripts/pack-keys.py raw banks --fetch
python scripts/pack-keys.py raw banks --percussion --fetch
```

## 1.8 관현악

[추가 원본 목록](ensemble-sources.tsv)에 VSCO 2 CE 365개, VCSL 55개, Karoryfer Bear Sax 136개를 고정했습니다. CC0 원본 556개를 48 kHz 스테레오 Opus 14개로 묶었습니다. 1.8 당시 기존 308개와 리듬 섹션 542개를 합쳐 재생 구간은 1,406개입니다. 여러 마이크를 한 구간에 쓸 때도 있어 원본 개수와 다릅니다.

- `brass_section`은 지정한 음역에 따라 트럼펫, 테너, 트롬본, 바리톤을 겹칩니다. 새 화음은 악보에 직접 적습니다.
- `baritone_sax`, `muted_trumpet`, `pizzicato`, `tremolo_strings`를 추가했습니다. 짧게 긋는 현과 플루트·색소폰의 긴 음에도 별도 녹음이 있습니다. 음 높이·타건 강도·반복 순서로 고르고, 공격음이 박자에 오도록 앞부분을 미리 읽습니다.
- 트랙 편집에서 음표의 **주법**을 고르세요. `legato`는 잇고, `tenuto`는 길게 지지하고, `staccato`는 짧게 끊습니다. `accent`는 어택을 강조하고 `fall`은 끝에서 음을 내립니다. 생략하면 음 길이와 쉼에 맞춰 기본 주법을 고릅니다.

```json
{"step":12,"note":69,"len":3.5,"vel":0.87,"articulation":"fall"}
```

**EQ · 다이내믹스**를 열어 저역 차단과 3대역 EQ, 스테레오 연동 컴프레서, 치찰음 감소를 조절합니다. 중역은 중심 주파수를 고를 수 있습니다. 스테레오 폭은 0에서 모노, 1에서 원래 폭입니다. 같은 설정을 `acid310.mix`로 바꿀 수도 있습니다.

재구축하려면 NumPy, SciPy, soundfile, FFmpeg가 필요합니다. 아래 명령은 원본이 없을 때만 지정한 리비전의 파일을 가져옵니다. Git blob SHA-1을 비교하고 출력 폴더에 악기 파일과 인덱스를 기록합니다.

```sh
python scripts/pack-ensemble.py /path/to/originals /path/to/output --fetch
```

## 1.4로 확장한 리듬 섹션

- `sf2_drums_room`과 `sf2_drums_brush`에서 같은 타격의 근접 마이크와 오버헤드를 섞어 둔 녹음을 사용합니다. 킥·스네어·햇·탐의 강약과 반복 타격에 따라 녹음을 교대합니다. 없는 타악기는 기존 SF2를 사용합니다.
- `clean_guitar`는 현의 직접음, `overdrive_guitar`는 앰프와 캐비닛을 통과한 소리입니다. 트랙의 `driveMode`와 `drive`로 별도의 퍼즈나 디스토션을 더할 수 있습니다. `funk_guitar`는 280 ms 이하의 음표에서 짧은 커팅을 사용합니다.
- `finger_bass`는 177 ms보다 짧으면 짧은 피킹, 세기가 0.37 미만이면 고스트 녹음을 우선합니다.
- 전자 드럼 `drumkit`에는 `params.tightness`를 0~1로 설정합니다. 긴 킥이 베이스를 가리는 브레이크에 0.8을 시도하세요. `reverb.space`의 기본값은 `room`입니다. `hall`은 녹음 악기·자체 합성 악기·가창·외부 오디오의 스테레오 잔향을 바꿉니다. openDAW와 일반 SF2 트랙은 각각의 리버브를 유지합니다.

[추가 소스 668개](session-sources.tsv)의 파일명과 SHA-256은 4개 배포 아카이브 기준입니다. 실제 녹음을 음역·세기·주법과 번갈아 연주할 순서에 따라 542개 구간으로 묶었습니다. [출처에 링크된 ZIP](../public/v4/vendor/recordings/CREDITS.md)의 `Samples` 폴더를 각각 Big Rusty Drums → `rust`, Swirly Drums → `brush`, Black and Green Guitars → `green`, Black and Blue Basses → `blue` 아래에 놓고 NumPy, SciPy, SoundFile과 FFmpeg가 있는 환경에서 다음을 실행합니다.

```sh
python scripts/pack-session.py sources public/v4/vendor/recordings
python scripts/measure-recordings.py clean_guitar overdrive_guitar funk_guitar finger_bass sf2_drums_room sf2_drums_brush
```

녹음과 SF2의 통합 음량 차이(LU)는 다음과 같습니다. 마지막은 옥타브를 포함한 아주 짧은 16분음표 구절입니다. 커팅 기타의 짧은 녹음은 어택 이후 꼬리가 일찍 감쇠합니다.

| 악기 | 기준 | 다른 구절 | 짧은 구절 |
| --- | ---: | ---: | ---: |
| 클린 기타 | +0.66 | −0.92 | +1.27 |
| 오버드라이브 기타 | −0.23 | +0.39 | +2.30 |
| 펑크 기타 | +0.92 | −1.30 | −3.60 |
| 핑거 베이스 | −0.16 | −0.19 | −1.09 |

## 1.1 악기를 교체할 때의 음량

같은 악보를 GeneralUser GS와 새 녹음으로 각각 렌더하고, 두 결과의 통합 음량 차이를 측정했습니다. 기준 구절로 게인을 맞춘 뒤 음높이·세기·리듬이 다른 두 번째 구절에서 확인했습니다. 아래는 음높이가 있는 16개 프리셋의 평균 절대 차이와 최대 절대 차이입니다. 수치가 작을수록 교체 전후 레벨이 가깝습니다.

| 구절 | 평균 차이 (LU) | 최대 차이 (LU) |
| --- | ---: | ---: |
| 보정에 쓴 구절 | 2.67 → 0.08 | 5.32 → 0.76 |
| 별도 검증 구절 | 2.82 → 0.50 | 6.40 → 1.52 |

개별 수치는 **녹음 음색에서 기존 음색을 뺀 값**입니다. 음수이면 녹음 음색이 더 조용합니다. 드럼 두 킷은 음마다 피크와 잔향이 달라 집계에서 제외했습니다. 킥에는 순간 피크 여유를 남겨 기준 구절의 차이가 최대 4.9 LU입니다.

| 프리셋 | 기준 보정 전 | 기준 보정 후 | 검증 보정 전 | 검증 보정 후 |
| --- | ---: | ---: | ---: | ---: |
| `grand_piano` | -1.60 | +0.00 | -1.81 | -0.21 |
| `glockenspiel` | -3.19 | +0.01 | -3.46 | -0.26 |
| `vibraphone` | +2.88 | -0.02 | +2.51 | -0.39 |
| `acoustic_bass` | -2.46 | -0.76 | -0.76 | +0.94 |
| `violin` | -5.32 | -0.02 | -6.40 | -1.10 |
| `viola` | -2.03 | -0.03 | -1.95 | +0.05 |
| `cello` | -1.79 | +0.01 | -1.67 | +0.13 |
| `harp` | -0.38 | +0.02 | -1.65 | -1.25 |
| `strings` | -3.99 | +0.01 | -4.00 | +0.00 |
| `slow_strings` | -4.01 | -0.01 | -3.60 | +0.40 |
| `trumpet` | -1.93 | -0.03 | -1.44 | +0.46 |
| `trombone` | -1.00 | +0.00 | -0.83 | +0.17 |
| `french_horn` | -0.31 | +0.09 | -1.43 | -1.03 |
| `tenor_sax` | -2.34 | +0.26 | -4.12 | -1.52 |
| `oboe` | -4.86 | -0.06 | -4.80 | +0.00 |
| `flute` | -4.58 | +0.02 | -4.64 | -0.04 |

[전체 측정값](recording-levels.json)은 각 구절에 대해 [통합 LUFS, 피크 dBFS] 순서로 기록했습니다. [MCP 렌더 환경](mcp.md)을 준비한 후 `python scripts/measure-recordings.py`로 현재 보정표를 다시 확인할 수 있습니다. `master.balance`는 녹음 악기 전용 보정값과 드럼 개별 보정을 제어합니다. [재생 코드](../src/v4/recordings.js)

## 원본과 가공

[기본 녹음 245개의 목록](recordings.tsv)에는 파일별 Git blob SHA-1, 저장소와 커밋, 원래 경로가 있습니다. [출처와 이용 조건](../public/v4/vendor/recordings/CREDITS.md)을 확인하세요.

- Versilian Studios와 Ivy Audio, VSCO 2 Community Edition · 177개, CC0
- Versilian Studios, Versilian Community Sample Library · 68개, CC0

원본에서 음의 시작 전 여백과 좌우 채널을 보존하며 앞뒤를 다듬었습니다. 악기별로 28~320 Hz 하이패스 필터를 적용하고 가장 큰 50 ms 구간의 RMS를 0.187, 최대 샘플 크기를 0.84 이내로 맞췄습니다. 꼬리에는 페이드를 걸고 각 음 앞뒤에 50 ms 무음을 둔 뒤 48 kHz 스테레오 Opus VBR 128 kbps 파일 10개로 묶었습니다. 긴 녹음은 일부를 잘라 사용했고 배포본은 손실 압축입니다.

배포 파일은 이미 포함돼 있습니다. 원본에서 다시 만들 때만 TSV 각 행의 저장소와 리비전에서 `upstream_path`를 받아 `clip` 열의 이름으로 한 폴더에 모으세요. FFmpeg와 libopus가 있어야 합니다. 빌드가 먼저 원본 해시를 검사합니다.

```sh
python -m pip install numpy scipy soundfile
python scripts/pack-recordings.py /path/to/originals /path/to/output
```

출력은 악기 파일 10개와 `index.json`입니다. Ogg 컨테이너의 일련번호와 인코더 버전이 달라질 수 있으므로 검증할 때는 디코딩한 PCM을 비교하세요. 〈파란 신호〉 보컬 두 파일은 [별도 로컬 가수](vocals.md)로 제작했습니다.

**Vocal: CHiAKi (DiffSinger)**
