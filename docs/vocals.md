# 한국어 보컬곡 만들기

**Vocal: CHiAKi (DiffSinger)**

〈파란 신호〉를 열고 **보컬만**을 누르세요. **가사**에서 원하는 줄을 누르면 그 시점으로 이동합니다. [반주를 뺀 두 성부](audio/blue-vocal.mp3)는 듣기 편하게 레벨을 올린 미리듣기입니다. 믹스에 쓸 때는 마스터 처리 전의 WAV 스템을 내보내세요.

## 새 가사를 부르게 하려면

[CHiAKi 공식 이용 조건](https://chiaki.ch/en/character/chiaki)과 [배포 파일](https://huggingface.co/chiakic/chiaki-diffsinger/tree/43420b4815c1853691eab7e53837a66c093479f5)을 먼저 확인하세요. Node.js와 Python이 설치된 컴퓨터에서 저장소 루트로 이동해 다음을 실행합니다. Python 3.12, CPU에서 확인했습니다.

```sh
npm run setup:vocal
npm start
```

설치 프로그램은 공식 `Chiaki.zip` 약 451 MB의 SHA-256을 확인하고 프로젝트의 `.voices/`에 가수와 별도 Python 환경을 설치합니다. NumPy와 ONNX Runtime도 받습니다. 같은 버전의 ZIP이 있다면 `npm run setup:vocal -- --zip /absolute/path/Chiaki.zip`으로 지정할 수 있습니다. Python 실행 파일은 `ACID310_PYTHON`으로 지정합니다. 설치 후 새 가창은 로컬 CPU에서 처리합니다.

- [달을 접어](https://acid310.pages.dev/?song=paper-moon)와 〈파란 신호〉는 주선율과 화음, [물빛이 걷힐 때](https://acid310.pages.dev/?song=shallows)는 모음 한 성부를 미리 합성했습니다. 악보의 음높이, 타이밍, 가사, 강세와 표현이 일치할 때만 해당 성부의 파일을 재사용합니다. 음량과 팬은 자유롭게 바꿀 수 있습니다.
- 다른 악보나 수정한 성부는 로컬 가수로 다시 부릅니다. 정적 사이트와 기본 Docker 이미지 등 가수가 없는 환경에서는 해당 성부가 **가이드**로 표시되고 전자음으로 멜로디를 연주합니다.
- [MCP](mcp.md)에서 `singer: "chiaki"`를 지정하면 설치된 가수로 새로 합성합니다. 가수가 없으면 오류를 반환합니다. 이 설정으로 [저녁 하늘](night.json)과 [햇살 아래](breeze.json)를 렌더했습니다. [두 가사 비교 듣기](../README.md#먼저-듣기)

## 가창 호흡

처음에는 들숨을 자동으로 두세요. 한 줄을 약 3~6초에 부르게 쓰고, 말뜻이 끊기는 곳에서 **0.3~0.5초**를 비워 보세요. 120 BPM이라면 3스텝이 0.375초입니다. 가사 앞에 ‘흡’ 같은 글자를 넣으면 가수가 그 글자를 부릅니다.

- **가사**의 주황색 표시를 눌러 해당 숨부터 듣습니다. **가창 설정**에서 트랙마다 자동, 지정한 곳만, 끔을 고르고 들숨의 크기를 조절합니다. 화음 트랙의 숨은 주선율보다 작게 두면 겹치는 소리가 줄어듭니다.
- **세부 편집**에서 음표를 고른 뒤 **앞 들숨**을 바꿉니다. `quick`은 짧게, `normal`은 보통, `deep`은 깊게, `none`은 그 음 앞의 들숨을 생략합니다. 단어 한가운데 숨을 쉬었다면 `none`으로 지우고, 다음 구절 앞의 쉼을 넓혀 보세요.
- 자동은 실제 스윙과 연주 타이밍을 반영해 첫 자음 앞 공간을 남깁니다. 앞의 음을 자르거나 다음 박자를 미루지 않습니다. 이미 꽉 찬 악보에는 숨이 들어가지 않을 수 있습니다. MCP의 `review.hints`에서 공간 부족과 너무 긴 구절을 확인하세요.
- 로컬 합성은 가수의 들숨 음소 AP를 사용합니다. 다음 구절에 비해 들숨의 높은 주파수 성분이 지나치게 두드러지면 그 쉼 안에서만 줄입니다. 웹의 가이드 보컬은 같은 시점에 바람 소리를 만듭니다. 미리 녹음된 보컬은 기존 들숨의 크기만 바꿀 수 있습니다. 새 위치에서 실제 가수를 쓰려면 로컬에서 다시 합성하세요.
- MIDI의 음표는 그대로입니다. USTX에는 별도의 `[AP]` 표시가 들어갑니다. 외부 가수와 음소 변환기에 따라 이 표시를 바꾸거나 지워야 할 수 있습니다.

예를 들어 2마디 안에서 첫 박 뒤에 짧게 숨을 들이쉬고 ‘기다려’의 ‘려’를 두 음에 걸쳐 부르려면 다음과 같이 씁니다. `+` 앞에는 쉼이 없습니다.

```json
[[4,62,4,0.72,"기","quick"],[8,64,3,0.7,"다"],[11,67,5,0.84,"려"],[16,65,7,0.69,"+"]]
```

트랙의 `params.breathMode` 기본값은 `"auto"`입니다. `"manual"`은 직접 지정한 곳에만 숨을 넣고 `"off"`는 모두 끕니다. `params.inhaleLevel`은 0~1 사이의 들숨 음량이고, `params.breath`는 모음에 섞인 숨소리입니다. [독창 비교](https://acid310.pages.dev/blind/?set=breaths) · [같은 가사를 붙인 여섯 곡](https://acid310.pages.dev/blind/?set=lyrics)

## 음절 연결

1.4에서 한국어의 겹받침과 뒤 음절을 함께 읽습니다. ‘달을’, ‘같이’, ‘많아’에서 받침이 넘어갈 때와 사이에 쉼이 있을 때를 구분합니다. 한 음절을 여러 음에 걸칠 때는 두 번째부터 `+`를 넣습니다. 받침은 마지막 음으로 이동합니다. 긴 음의 비브라토가 나타나는 시점, 프레이즈 끝의 세기와 호흡도 바꿨습니다. 한글 발음은 음절 문맥을 이용한 근사이며 단어 뜻이나 발음 사전을 이용하지 않습니다. CHiAKi 1.8.1의 원본 가중치는 변경하지 않았습니다.

## 악보에 가사 붙이기

1. 웹에서 **세부 편집 → 트랙 → 보컬**을 추가합니다. 구간 안의 보컬 클립을 누르고 피아노 롤에서 음표를 선택한 뒤 **가사** 칸에 한 음절씩 적습니다.
2. 한 트랙에서 동시에 한 음을 부릅니다. 트랙을 하나 더 만들어 화음을 올리거나 내립니다. 주선율은 중앙에 두고 화음은 6~9 dB 낮추는 것부터 시작해 보세요.
3. 한 음절을 여러 음에 걸쳐 부를 때는 첫 음에만 가사를 넣고, 앞 음의 끝에 바로 붙인 다음 음에는 `+`를 적습니다. 숨 쉴 자리는 음표 사이를 비웁니다.

아래 악보를 그대로 열면 ‘별이 떠올라’의 마지막 ‘라’가 두 음으로 이어집니다. 한 박은 4스텝, 한 마디는 16스텝입니다.

```json
{
  "version": "acid310.v1",
  "title": "별이 떠올라",
  "bpm": 100,
  "key": "C",
  "scale": "major",
  "tracks": [
    {
      "id": "lead", "label": "주선율", "engine": "vocal", "instrument": "voice",
      "volume": -8, "pan": 0, "reverbSend": 0.2, "delaySend": 0.08,
      "params": { "vibrato": 0.32, "breath": 0.15, "tone": 0.48 }
    }
  ],
  "patterns": {
    "verse": {
      "bars": 2,
      "tracks": {
        "lead": [
          { "step": 0,  "note": "C4", "len": 4, "lyric": "별" },
          { "step": 4,  "note": "E4", "len": 3, "lyric": "이" },
          { "step": 8,  "note": "F4", "len": 4, "lyric": "떠" },
          { "step": 12, "note": "G4", "len": 4, "lyric": "올" },
          { "step": 16, "note": "A4", "len": 4, "lyric": "라" },
          { "step": 20, "note": "G4", "len": 8, "lyric": "+" }
        ]
      }
    }
  },
  "arrangement": [{ "pattern": "verse", "bars": 2 }]
}
```

한 음표에 한글 한 음절을 넣으세요. 여러 글자를 넣으면 첫 글자만 처리합니다. 로컬 가수는 한글을 초성·중성·종성으로 나누고 짧은 간격에서 연음·비음화·된소리 등을 근사합니다. 사전이나 단어 경계 정보가 없어 ‘별’의 첫 자음처럼 발음이 흐려질 수 있습니다. 필요한 곳에 쉼을 두거나 표기를 소리 나는 대로 바꿔 보세요. `la`, `na`, `ooh`, `ee` 등은 한글로 치환합니다. 가사 생략 또는 인식하지 못하는 로마자에는 ‘아’를 사용합니다.

| 음색 설정 | 기본값 | 0에서 1로 올릴 때 |
| --- | ---: | --- |
| `vibrato` | 0.32 | 긴 음의 뒷부분에서 음높이의 떨림이 커집니다. |
| `breath` | 0.15 | 숨 섞인 소리가 커집니다. |
| `tone` | 0.48 | 로컬 가수의 발성 긴장도가 높아집니다. 가이드에서는 모음 공명대가 올라갑니다. |

## OpenUtau에서 합성하고 WAV 가져오기

1. [OpenUtau](https://github.com/openutau/OpenUtau/releases)를 설치합니다. 아래에서 선택한 가수의 공식 배포처와 이용 조건을 확인하고 가수 파일을 OpenUtau에 설치합니다.
2. ACID310에서 **내보내기 → OpenUtau · USTX**를 누릅니다. MCP에서는 `acid310_render`에 다음 인수를 전달하면 샘플 D의 보컬 악보와 전체 MIDI를 저장합니다.

   ```json
   { "preset_id": "sample-d", "formats": ["ustx", "midi"], "name": "blue-signal" }
   ```

3. OpenUtau에서 `.ustx`를 열고 각 트랙의 가수와 [음소 변환기](https://github.com/openutau/OpenUtau/wiki/Phonemizers)를 선택합니다. 예를 들어 CHiAKi의 한국어 가사는 DiffSinger Korean을 사용합니다. Classic 가수는 제작자가 권장한 한국어 음소 변환기를 선택합니다. 첫 자음이 빠지거나 받침이 어색하면 음절 경계와 음소 길이를 조정합니다.
4. 곡 첫 박부터 보컬을 WAV로 내보냅니다. **앞쪽 무음을 보존**해야 간주 뒤의 첫 음이 반주에 맞습니다. 샘플 D의 첫 두 마디는 보컬이 비어 있습니다. OpenUtau에서 볼륨·팬을 이미 반영한 파일은 ACID310에서 0 dB·중앙으로 시작해 중복 감쇠를 피합니다.
5. ACID310의 원래 보컬 트랙을 음소거하고 **트랙 → 오디오 파일**로 WAV를 추가합니다. **시작 박**과 **파일 시작(초)**을 모두 0으로 둡니다. 스테레오 스템을 원래 레벨대로 옮기려면 페이드 인·아웃도 0초로 둡니다. 앞쪽 무음을 잘랐다면 시작 박에 잘라낸 박 수를 입력합니다. BPM을 바꾸면 보컬 악보를 다시 내보내 WAV를 다시 합성하세요.
6. **내보내기 → 프로젝트 ZIP**으로 저장하면 녹음과 악보가 함께 열립니다. 음소거한 트랙이나 잘라낸 부분까지 포함되므로 공유 전에 확인하세요. JSON으로 악보만 저장했다면 WAV를 따로 보관하고, 다시 열 때 **오디오 파일 연결**을 사용합니다. MCP에서는 아래처럼 악보의 `clipId`와 파일을 짝지으세요.

   ```json
   {
     "json_path": "mix.json",
     "audio_clips": { "take1": "vocal.wav" },
     "formats": ["wav24", "stems"]
   }
   ```

   위 예시에서 `mix.json`에는 `{"id":"take","engine":"audio","clipId":"take1","startBeat":0,"volume":0}` 트랙이 있어야 합니다. 오디오 트랙의 음표 패턴은 비워 둡니다.

[USTX](https://github.com/openutau/OpenUtau/wiki/USTX-file-format)는 UTF-8 YAML로 저장합니다. 4분음표당 480틱으로 스윙을 반영하고 반복 구간을 펼쳐 보컬 트랙별로 음높이, 위치, 길이, 가사, 기본 비브라토와 믹서 설정을 옮깁니다. 음표가 있는 보컬 트랙의 음소거·솔로 상태도 유지합니다. 10틱보다 가까운 시작점은 간격을 벌려 주세요. 악기 반주, 이펙트, 오토메이션, 음성 모델은 파일에 포함되지 않습니다. 외부 가수가 해석하는 표현값은 모델과 음소 변환기에 따라 달라집니다.

## 무료 가수 선택과 배포 조건

2026년 12월 12일에 확인한 배포처 기준입니다. [OpenUtau 편집기](https://github.com/openutau/OpenUtau)는 MIT, [OpenVPI DiffSinger 엔진](https://github.com/openvpi/DiffSinger)은 Apache-2.0으로 공개돼 있습니다. 가수 모델과 보코더, 캐릭터 이미지에는 각각 별도 조건이 적용됩니다. ACID310에는 외부 보이스뱅크나 상용 VOCALOID 데이터가 들어 있지 않습니다.

| 배포처 | 용도 | 이용 전 확인할 사항 |
| --- | --- | --- |
| [CHiAKi · DiffSinger](https://huggingface.co/chiakic/chiaki-diffsinger) | 한국어를 포함한 다국어 가창. 배포처의 `Chiaki.zip`을 OpenUtau에 끌어다 설치합니다. 권장 음역 C3~G5. | [공식 약관](https://chiaki.ch/en/character/chiaki)과 설치 파일의 `terms.txt`를 확인하세요. 음원 판매·게임 등 상업 작품에 쓸 수 있고 `Vocal: CHiAKi (DiffSinger)`로 표기합니다. 가수 파일의 단독 재배포·판매와 가중치 추출을 금지합니다. 가수를 내장한 제품을 유료로 제공할 때는 voice@chiaki.ch에 알리세요. |
| [케이 스텔라리아 KO Original / Light](https://keistellaria.com/UTAU) | 한국어 Classic 음원. 가벼운 설치에는 Light, 또렷한 음색에는 Original을 선택합니다. | [공식 가이드라인 4·7·9항](https://keistellaria.com/GUIDELINE)을 확인하세요. 개인·동인 서클의 합성 음성 사용에는 음원 발매 등이 허용됩니다. 기업·법인·사업자는 사용 전 문의하세요. 무단 복제·재배포와 허가 없는 AI 학습을 금지합니다. |
| [Nishiren Gard · DiffSinger](https://github.com/Gardanana/Nishiren-AI-Diffsinger) | 영어·일본어 녹음 기반의 낮은 음역. [한국어는 교차언어 합성](https://github.com/Gardanana/Nishiren-AI-Diffsinger/blob/main/usage-guide.md)을 사용합니다. | [가수명 표기 의무와 개별 허가 조건](https://github.com/Gardanana/Nishiren-AI-Diffsinger/blob/main/terms-of-service.md)이 있습니다. 상업적 이용에는 사전 승인이 필요하며 AI 생성물 관련 제한도 확인하세요. |
| [PJS DiffSinger](https://github.com/UtaUtaUtau/pjs-manual-labels/releases/tag/diffsinger) | 일본어 공개 모델. 배포처 기준 G2~B4. | 모델은 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)입니다. 모델을 공유·수정 배포할 때 저작자 표시와 동일조건변경허락 요건을 확인하세요. 구버전용 배포물이므로 사용 중인 OpenUtau와 보코더 조합을 먼저 점검하세요. |

가수 파일은 공식 배포처에서 따로 받습니다. 출시 전에는 설치한 버전의 약관과 크레딧을 보관하세요. 내장 가이드 합성과 악보 내보내기는 외부 가수 설치 없이 작동합니다.
