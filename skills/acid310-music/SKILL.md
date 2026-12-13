---
name: acid310-music
description: Compose and edit original scores, songs, BGM, loops and Korean singing in ACID310. Render local WAV, MP3, MIDI, stems and OpenUtau projects, including earlier ACID-309 v4 JSON. Use for music, not spoken dialogue.
---

# ACID310 음악 작업

작곡의 원본은 음표·템포·가사·편곡을 고칠 수 있는 JSON 악보다. 작업한 프로젝트에 원본과 결과를 함께 남긴다. 새 곡은 `acid310.v1`로 작성하고, 사용자의 기존 `acid309.v4`는 버전을 임의로 바꾸지 않고 연다.

## 작곡

- 현재 엔진의 `acid310_spec`에 `description`과 `bars` 또는 `target_seconds`를 전한다. 출력된 규격과 장르별 예를 읽고 사용자의 요구에 맞는 곡을 직접 쓴다. `compact:false`는 전체 규격이다. 악기 이름과 범위는 `acid310_catalog`에서 확인한다.
- 반주를 `phrases`에 정의하고 구간별로 `"b":"$walk"`처럼 참조할 수 있다. `acid310_validate`에서 `return_compact:true`로 `compact_song`을 받는다. 오류 진단에 `acid310.repair`가 있으면 원본을 유지하고 지정된 부분만 답한다. 원본과 수정한 `edit_text`를 함께 검증한다.
- 한 마디는 16스텝이다. 리듬·악센트·화성·쉼표로 기억나는 동기를 만들고 구간에 따라 밀도와 음역, 응답 악기를 바꾼다. 고정 반주에는 `loop`와 `last`, 화성을 공유하는 성부에는 `harmony`를 고려한다. 왜곡이 중요한 곡은 트랙에 `driveMode`와 `drive`를 함께 쓴다.
- 실연 녹음을 우선한다. `acid310_catalog`에서 `query:"녹음"`으로 찾고 `master.recordings`는 켜 둔다. 건반은 `grand_piano`, `bright_piano`, `rhodes`, `felt_piano`, `tape_keys` 중 고른다. 선율과 안쪽 음의 세기·길이를 나눈다. 전자음이 장르의 핵심이거나 사용자가 요청한 경우에만 신스를 쓴다.
- 한국어 노래는 한 음에 한 음절을 배치하고, 이어 부를 음과 숨을 들이킬 지점을 구분한다. `singer:"auto"`로 악보에 일치하는 기존 가창만 재생한다. `missing_vocals`는 가사와 음표로 남기고 사용자가 제공한 가창 녹음은 `audio` 트랙과 `audio_clips`로 연결한다. 사용자가 명시적으로 합성 또는 전자 가이드를 요청할 때만 각각 `chiaki` 또는 `guide`를 선택한다. 결과의 `singers`를 확인한다. CHiAKi 가창 공개 시 **Vocal: CHiAKi (DiffSinger)** 를 표기한다. 캐릭터 대사에는 쓰지 않는다.
- 정해진 가사는 `acid310_spec`과 `acid310_validate`의 `lyrics`에 원문 그대로 보낸다. `review.lyrics.match`로 반복을 포함한 전곡을 대조한다. 3~6초의 뜻 단위로 노래한 뒤 0.3~0.5초를 비워 둔다. `review.breaths`에서 단어 중간의 숨을 점검한다. `+`로 이은 음 앞에는 숨을 넣지 않는다. 기본 `breathMode:"auto"`를 우선하고 필요할 때만 해당 음에 `inhale:"none"` 또는 `"quick"`, `"normal"`, `"deep"`을 쓴다.
- 구간을 한 번씩 쓰는 곡은 `sections`에 [이름, 마디 수, 마디별 harmony 또는 null, 트랙별 악보] 순서로 쓴다. 각 구간은 step 0부터 시작하며 기존 patterns·arrangement와 혼용하지 않는다. 한글 가창은 `{"lines":[[0,"달69/3 을69/3 따74/5 라72/8"]]}`처럼 한 글자마다 MIDI/길이를 적는다. 4마디에 두 행이면 0과 32에 시작하고 각각 26~28스텝을 활용한다. 영어·일본어는 음표 객체에 `lyric`과 `phonemes`를 함께 쓴다.
- 관현악은 트랙의 preset과 음역을 먼저 확인하고 음표의 `articulation`에 legato, tenuto, staccato, accent, fall을 필요한 곳만 지정한다. 금관 응답은 brass_section, 저음은 baritone_sax, 짧은 현은 pizzicato도 쓸 수 있다. 트랙의 highpassHz, eqLow, eqMid, midHz, eqHigh, compression, deEss, width는 전체 믹스 수정에도 쓸 수 있다.
- `acid310_validate`에 `json_path` 또는 `json_text`를 보내 `valid`, 경고, `review.hints`를 확인한다. 반복, 어색한 음역, 마지막 음, 호흡을 의도와 대조한다.
- `acid310_render`에 같은 악보와 `out_dir`, `formats:["json","midi","wav24","mp3"]`, `bitrate:320`, `analyze:true`를 용도에 맞게 지정한다. **로컬 MCP 오디오 출력 시에는 뒤에 로컬 YuE2-3B 재합성(`yue2:"required"` 또는 `ACID310_YUE2_DEFAULT=required`, 단독 실행 시 `acid310_yue2`)을 반드시 걸어** ACID310 DAW 기준선과 YuE2 48 kHz 스튜디오 마스터를 함께 산출하는 것을 기본 권장 워크플로우로 삼는다(미설치 환경은 `node scripts/setup-yue2.mjs` 및 `docs/yue2.md` 참고; 상업 배포 시 모델 가중치 `CC BY-NC 4.0` 유의, 순수 DAW 출력만 필요하면 `yue2:"off"`). 가창은 `ustx`, 분리 믹싱은 `acid310_stems`의 `mode:"track"`이 유용하다. `.od`에는 openDAW 트랙만 담긴다. 공유할 때 절대 경로 링크를 제공한다.
- 청취 가능한 환경에서는 주제, 밀집 구간, 전환과 엔딩을 들어본다. 킥·저역 충돌, 보컬 명료도, 플랫한 전개와 반복을 다듬고 수정한 구간을 다시 듣는다. 측정값과 청취 결과는 구분한다.

## 다시 고치기

`acid310_spec`에 `mode:"revise"`, `json_path`, `revision_request`를 보낸다. 특정 구간은 1부터 세는 `section`을, 음표를 유지한 믹스 수정은 `mix_only:true`를 쓴다. 응답에 맞춰 `base`를 보존한 수정 JSON을 쓰고, 원본과 함께 `edit_text`로 검증하고 새 이름으로 저장한다. 이전 곡을 덮어쓰지 않는다.

## MCP가 연결되지 않은 경우

로컬 저장소의 `node bin/acid310-cli.mjs spec request.json`으로 같은 도구를 한 번 호출한다. 두 번째 인자는 악보가 아니라 MCP 인자 객체를 담은 UTF-8 파일이다. 예를 들어 `{"json_path":"song.json"}`을 넣고 `validate`를 호출할 수 있다. 렌더는 로컬 Python과 Playwright를 쓴다. Windows에서는 사용자 환경의 격리 실행 지침을 지킨다. [웹 스튜디오](https://acid310.pages.dev/)와 [MCP 문서](https://github.com/totokim222111/ACID310/blob/main/docs/mcp.md)에서 같은 악보를 사용할 수 있다.
