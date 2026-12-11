# MIDI로 편곡 이어가기

ACID310은 표준 MIDI 파일 형식 0과 1을 읽고 형식 1로 저장합니다. 웹에서 `.mid` 또는 `.midi` 파일을 열면 채널과 악기별로 편집할 수 있는 트랙이 생깁니다. 같은 파일을 MCP의 `acid310_validate`에 전달하면 변환 경고와 편집용 JSON을 확인할 수 있습니다.

```json
{
  "midi_path": "/music/sketch.mid",
  "return_normalized": true
}
```

Node.js에서 직접 변환하려면 저장소 루트에서 다음 코드를 ES 모듈로 실행합니다.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { importMidi } from './src/v4/midi-import.js';
import { exportV4Midi } from './src/v4/v4-midi.js';

const { song, warnings } = importMidi(await readFile('sketch.mid'), { title: '스케치' });
console.log(warnings);
await writeFile('sketch.json', JSON.stringify(song, null, 2));
await writeFile('arranged.mid', exportV4Midi(song));
```

## 가져올 때 확인할 점

| 항목 | 처리 방식 |
| --- | --- |
| 박자와 템포 | PPQ 방식만 지원합니다. 4/4 격자와 첫 템포를 사용하며 BPM은 40~220으로 제한합니다. 템포가 바뀌면 구간별 실제 연주 시간을 계산해 음의 시작과 끝을 다시 배치합니다. 원래 템포 맵과 박자표는 보존되지 않습니다. 마지막 마디는 빈 박을 채웁니다. |
| 파트와 악기 | 파일 트랙, 포트, 채널, 뱅크 MSB와 프로그램별로 나눕니다. 10번 채널과 GS 리듬 파트를 드럼으로 읽습니다. 내장 목록에 없는 패치는 `custom`으로 남으며 원래 SF2가 필요할 수 있습니다. |
| 연주와 믹스 | 음높이, 세기, 길이, 화음과 서스테인 페달을 반영합니다. 볼륨과 익스프레션은 음 시작 시점을 기준으로 근사하며 팬과 효과는 첫 설정을 씁니다. 피치 벤드, 애프터터치, 별도 트랙의 컨트롤 신호는 복원하지 않습니다. |
| 가사 | UTF-8을 우선하고 해석이 안 되는 경우 EUC-KR을 시도합니다. 가사 이벤트(FF 05)와 시작 시점이 같은 음을 먼저 같은 트랙에서 찾습니다. 다른 트랙에서도 대상이 명확하면 가사를 붙입니다. 겹침이 32분음표 이내인 레가토는 앞 음을 줄입니다. 화음과 더 긴 겹침이 있는 파트는 악기로 유지합니다. 보컬 트랙에서 가사가 비어 있는 음은 ‘아’로 부릅니다. |
| 구간 | 마디 첫 박의 마커를 우선합니다. 보통 16마디로 나누며 경계에 걸친 음이 끝날 때까지 구간을 연장합니다. 128마디를 넘어가는 음은 다음 구간에서 다시 시작합니다. |
| 입력 한도 | 파일 16 MiB, 트랙 청크 256개, 이벤트 50만 개, 음표 65,536개, 변환 후 32트랙, 256마디, 12분까지 지원합니다. |

## 다른 DAW로 옮길 때

내보낸 파일은 4분음표당 960틱을 사용합니다. 곡명·트랙명·구간 마커와 UTF-8 가사, 표현 가능한 장조·단조 조표를 포함합니다. 음소거와 솔로를 반영하며 오디오 클립은 MIDI에 들어가지 않습니다. 신스와 보컬에는 대표 GM 프로그램을 지정합니다.

선율 파트가 15개를 넘거나 전체 파트가 16개를 넘으면 포트 메타 이벤트(FF 21)로 채널을 나눕니다. 일부 DAW는 포트 구분과 GS 추가 드럼 채널을 무시합니다. 이 경우 트랙별로 출력 악기를 다시 연결하세요. 원래 음색과 믹스가 중요하면 WAV 스템과 프로젝트 JSON도 함께 보관하세요.

규격 참고 문서는 [MIDI Association의 Standard MIDI Files](https://midi.org/standard-midi-files)와 [MIDI Field Guide의 이벤트 표](https://midi.community/docs/smf/)입니다.
