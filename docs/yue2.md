# ACID310 + 로컬 YuE2-3B 뉴럴 재합성 연동 가이드

ACID310이 작성·편집한 화이트박스 **JSON 악보(코드 진행·멜로디 MIDI·구간 구조·한국어/영어 가사)**를 **YuE2 ABC 악보(`L:1/16`, `V: Vocal` + `V: Ins`)**로 손실 없이 직접 변환한 뒤, 로컬 `audio.cpp` + `YuE2-3B-GGUF`로 **48 kHz 스튜디오 스테레오 마스터**를 재합성하는 권장 최종 단계입니다.

> **권장 워크플로우**: `acid310_spec` → LLM JSON 작곡 → `acid310_validate` → `acid310_render` (DAW 기준선 확인 + **로컬 YuE2-3B 자동 후단 재합성**) → 수정이 필요하면 JSON 악보를 고쳐 다시 렌더.

---

## 1. 요구 사양 및 라이선스

- **GPU 권장**: 12–16 GB VRAM NVIDIA GPU (Q8_0 본체 + F16 VAE 기준 피크 VRAM 약 8.9 GB, 40–50초 곡 생성 15–22초)
- **저사양 대안**: 8–10 GB VRAM은 `yue2-3b-q4_0.gguf` (`--quant q4_0`), AMD/Intel GPU는 `--backend vulkan`, CPU 전용은 `--backend cpu`
- **디스크 여유**: 약 4.8–5.5 GB (`audio.cpp` 런타임 + GGUF 가중치 + sidecar 4종)
- **라이선스 주의**: ACID310 자체 코드와 연동 스크립트는 저장소 라이선스를 따르지만, **`m-a-p/YuE2-3B` 모델 가중치(`audio-cpp/Yue2-3B-GGUF`)는 `CC BY-NC 4.0`(비상업용)**입니다. 상업 배포용 음원에는 `yue2: "off"`로 ACID310 순수 DAW 렌더를 사용하세요.

---

## 2. 한 번에 설치하기 (`scripts/setup-yue2.mjs`)

저장소 루트에서 아래 스크립트를 실행하면 `0xShug0/audio.cpp` 바이너리와 `audio-cpp/Yue2-3B-GGUF` 가중치·사이드카를 지정 폴더에 자동 설치합니다.

```sh
# Windows NVIDIA CUDA 12.4 + Q8_0 (권장)
node scripts/setup-yue2.mjs --dir ./yue2 --backend cuda12.4 --quant q8_0 --vae f16

# 8~10 GB VRAM 또는 Vulkan/CPU
node scripts/setup-yue2.mjs --dir ./yue2 --backend vulkan --quant q4_0 --vae f16
```

수동 설치가 필요하면 아래 두 저장소에서 직접 받아 `<YUE2_ROOT>/bin/`과 `<YUE2_ROOT>/models/`에 배치합니다.
- 런타임: [0xShug0/audio.cpp Releases](https://github.com/0xShug0/audio.cpp/releases) (`bin` + Windows CUDA는 `cudart` 압축을 같은 `bin/` 폴더에 해제)
- 가중치: [audio-cpp/Yue2-3B-GGUF](https://huggingface.co/audio-cpp/Yue2-3B-GGUF) (`yue2-3b-q8_0.gguf`, `yue2-vae-f16.gguf`, `sidecars/*`)

---

## 3. MCP 연동 설정 (로컬 YuE2 기본 적용 권장)

MCP 클라이언트 설정에 `ACID310_YUE2_ROOT`를 지정하면 `acid310_render`가 오디오 마스터 출력 시 **자동으로 뒤에 YuE2 재합성을 붙여** `<곡명>.mp3`(DAW 원본)과 `<곡명>-yue2.mp3` / `<곡명>-yue2.wav` / `<곡명>-yue2.abc`를 함께 저장합니다.

로컬 YuE2 적용을 **강제(필수)**하려면 `ACID310_YUE2_DEFAULT="required"`를 함께 넣습니다.

```json
{
  "mcpServers": {
    "acid310": {
      "command": "node",
      "args": ["/path/to/ACID310/bin/acid310-mcp.mjs"],
      "env": {
        "ACID310_YUE2_ROOT": "/path/to/yue2",
        "ACID310_YUE2_DEFAULT": "required",
        "ACID310_RENDER_TIMEOUT": "900"
      }
    }
  }
}
```

| 환경 변수 | 기본값 | 설명 |
| :--- | :--- | :--- |
| `ACID310_YUE2_ROOT` (또는 `YUE2_ROOT`) | `<repo>/yue2` | `bin/audiocpp_cli(.exe)`와 `models/`가 들어 있는 로컬 YuE2 루트 경로 |
| `ACID310_YUE2_DEFAULT` | `auto` | `auto`(설치돼 있으면 자동 실행, 미설치 시 안내) · `required`(미설치/VRAM 부족 시 명시 오류) · `off` |
| `ACID310_YUE2_BACKEND` | 자동(`cuda`/`cpu`) | `cuda`, `vulkan`, `cpu`, `metal` 중 강제 지정 |
| `ACID310_YUE2_MODEL_GGUF` | `yue2-3b-q8_0.gguf` | 사용할 본체 GGUF 파일명 (`yue2-3b-q4_0.gguf`, `yue2-3b-bf16.gguf` 등) |
| `ACID310_YUE2_VAE_GGUF` | `yue2-vae-f16.gguf` | 사용할 VAE GGUF 파일명 (`yue2-vae-f32.gguf` 선택 가능) |
| `ACID310_FFMPEG` (또는 `FFMPEG_PATH`) | `ffmpeg` | `-15 LUFS` 음량 정규화 및 MP3 인코딩용 FFmpeg 경로(미설치 시 원본 48 kHz WAV 직접 출력) |

---

## 4. MCP · CLI 호출 예시

### 1) `acid310_render` (DAW + YuE2 일괄 출력 — 권장)
```json
{
  "name": "acid310_render",
  "arguments": {
    "preset_id": "sample-d",
    "out_dir": "renders/demo",
    "formats": ["json", "mp3", "wav"],
    "yue2": "required",
    "yue2_cot": "full",
    "yue2_steps": 8
  }
}
```
- DAW 단독 출력만 필요하면 `"yue2": "off"`를 지정합니다.

### 2) `acid310_yue2` (YuE2 단독 재합성 또는 ABC 변환 확인)
```json
{
  "name": "acid310_yue2",
  "arguments": {
    "preset_id": "sample-d",
    "out_dir": "renders/demo",
    "cot": "full",
    "steps": 8
  }
}
```
- GPU 없이 변환된 ABC 악보·가사·스타일만 먼저 점검하려면 `"abc_only": true`를 넘깁니다.

### 3) 터미널 CLI 단독 실행
```sh
# ABC 변환만 확인
node scripts/acid310_to_yue2_abc.mjs --preset sample-d

# 로컬 YuE2 단독 재합성
node scripts/yue2_resynth.mjs --preset sample-d --out-dir ./renders/sample-d
```
