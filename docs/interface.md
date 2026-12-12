# ACID310 1.2 화면 설계

악기를 하나씩 고르기 전에 먼저 **어떤 곡을 만들고 싶은지** 씁니다. 첫 화면에서 요청문을 만들고, LLM의 답변을 열고, 바꿀 부분을 들으면서 다음 요청까지 적을 수 있습니다.

![새 곡 만들기와 파란 신호의 재생 화면](create.png)

## 참고한 화면

| 참고 자료 | ACID310에 적용한 부분 |
| --- | --- |
| [Suno 작곡 화면](https://www.hkmu.edu.hk/oetools/sunoai/) · [Suno 도움말](https://help.suno.com/en/articles/2462273) | 작곡에 필요한 입력을 왼쪽 한 곳에 모았습니다. 오른쪽에서는 듣던 곡을 유지합니다. ACID310의 두 탭은 새 곡을 쓸지, 현재 악보를 고칠지에 따라 나뉩니다. |
| [Udio 작곡 화면](https://blackplayermusic.com/udio-ai-music-generator-review/) · [Udio의 가사와 구간 안내](https://help.udio.com/en/articles/11166249-level-up-your-creations-with-guidance-tags) | 곡 설명 바로 아래에 장르별 예시를 두고 직접 쓸 가사는 접었다 펼 수 있게 했습니다. 구간을 어떻게 바꿀지는 평소 쓰는 말로 적습니다. |
| [SoundCloud 재생 화면](https://factchecktool.com/en/tools/podcasting/soundcloud) | 파형에서 원하는 순간을 찾고 화면 아래에서 재생을 제어합니다. ACID310에서는 악보의 구간 이름으로도 바로 이동할 수 있습니다. |

차콜 배경에 흰색으로 곡명과 본문을 표시합니다. 주황색은 요청문 복사, 선택된 곡, 재생 위치에 사용합니다. 작곡 화면과 세부 편집, 303·909 라이브 화면의 강조색을 맞췄습니다.

## 한 구간만 고쳐 듣기

1. **예제 듣기**에서 〈파란 신호〉를 고릅니다. **곡 구성**에서 ‘카운트다운’을 누르면 그 지점부터 재생합니다.
2. **가사 보기**에서 한 줄을 누르거나 **보컬만**으로 자음과 음의 연결을 확인합니다.
3. **현재 곡 수정**에 “카운트다운의 마지막 두 마디는 피아노만 남겨 줘. 후렴 첫 박에 베이스를 다시 넣어 줘.”라고 씁니다. **수정 요청문 복사**를 누르면 현재 악보도 함께 복사됩니다.
4. 사용하는 LLM에 붙여 넣고 답변을 **AI 응답**에 넣습니다. **불러와 재생**을 누릅니다. 브라우저가 모델에 요청을 자동 전송하지 않습니다.

두 탭을 오가도 작성하던 곡 설명과 가사가 남습니다. 하단 플레이어의 음량과 음소거, **보컬만**은 미리 듣기에만 적용됩니다. 내보낼 파일의 악기별 음량은 [세부 편집](studio.png)에서 바꿉니다.

![현재 악보를 고치면서 가사 구간을 듣는 화면](revision.png)

## 작은 화면

상단 **현재 곡**이나 하단 표지를 누르면 재생 중인 곡으로, **AI 작곡**을 누르면 입력란으로 돌아갑니다. 아래는 390 × 844 크기에서 캡처한 실제 화면입니다.

| 새 곡 만들기 | 현재 곡 |
| --- | --- |
| ![모바일 곡 설명과 AI 응답](mobile-create.png) | ![모바일 구간 재생과 예제](mobile-player.png) |

## 표지 파일

〈파란 신호〉의 [가로 표지](../public/v4/art/signal.webp)와 [나머지 여섯 곡의 표지 모음](../public/v4/art/sleeves.webp)은 이번 버전용으로 이미지를 생성한 뒤 WebP로 저장했습니다. 외부 이미지 서버에 접속하지 않습니다. 불러온 악보가 예제와 일치하지 않으면 제목을 기준으로 여섯 표지 중 하나를 골라 표시합니다.

<details>
<summary>표지를 만들 때 사용한 프롬프트</summary>

**signal.webp**

```text
Create a single original panoramic cinematic album cover illustration. Very wide, horizontal 2.5 to 1 widescreen aspect ratio. Edge to edge only the artwork. No text, no titles, no lettering, no logo, no typography, no UI, no borders, no frames.
The track is a Korean vocal pop single called Blue Signal about noticing a loved one across a zebra crossing as summer evening rain stops in Seoul. A striking authentic Korean/Japanese indie animated feature film still, cel-painted figure on a lush hand-painted background, gorgeous graphic shapes, beautifully restrained detail, art-directed like an iconic record sleeve, deep indigo ink silhouettes against luminous electric cobalt blue and peach orange glow. Fine subtle 35 mm grain. A windswept young adult woman aged 25 in an oversized vermilion-orange windbreaker in sharp LEFT-facing profile with short dark flowing bob hair lifting in the wind. She is alone on the RIGHT side near x=75% of the image. Medium close, head and shoulders, visible from mid torso. Dark face in shadow with exquisitely thin gold edges on her eyelashes, nose and jaw as she tilts her chin slightly up. Wisps flying toward the right. Her silhouette reads clearly at thumbnail size. Emotional, quiet anticipation. A vivid diagonal white earbud cord. Realistic proportions. Orange rim light.
Behind her open sky with towering glowing electric blue late twilight clouds, distant apartment buildings and road, scattered burnt orange window lights, one traffic light with a BLUE lamp suspended on a dark mast near center, power cables, long reflections of interrupted warm street lighting on the wet crossing. Bluish dark navy night on the LEFT 35% with a few streaks of rain against soft unfocused shadow shapes, inviting negative space for a designer. Ultramarine and saturated blue brightest behind her head, luminous apricot horizon. The most important subject within the right center, leave air above hair. Sophisticated, painterly, richly saturated, no green, no teal. Avoid glossy 3D or photographic skin, avoid huge anime eyes, avoid futuristic sci-fi.
```

**sleeves.webp**

```text
A meticulously aligned full-bleed record sleeve contact print of SIX different premium indie music album covers in a perfect 3 column by 2 row mosaic. 3:2 landscape image, with exactly six edge-to-edge equally sized square artworks. A single texture atlas, cut cleanly at x=33.33%, x=66.66%, y=50%. Absolutely NO gaps, margins, mats, frames, border lines or padding. Each square is a separate striking editorial cover photograph or art piece designed to stand without any typography and read at a glance at tiny sizes. No text, titles, numbers, UI or logos anywhere. Distinct powerful gradients of light, museum quality design, some analog film textures. Exactly as described in reading order:
TOP LEFT square: cinematic seascape, one tiny white sailboat with tall bright pure white sails in a deep moody blue ocean under dramatic towering sea spray, steep jagged cliffs off to one side. Rich deep cobalt, bright shafts of light. Emotive large-format landscape photography, sailboat CENTER of the square.
TOP CENTER square: iconic 1960s Blue Note style jazz album, graphic orange and black duotone screenprint of a saxophonist in a porkpie hat playing saxophone in silhouette, side profile and brass instrument with dramatic patterned shadows on a bright orange paper backdrop, tight crop, worn screenprint textures. VERY striking and instantly readable.
TOP RIGHT square: dreamy lofi hip hop track art, nostalgic high-contrast painted anime style illustration, black cat on a bookshelf with a few vinyls, apartment window framing the sky and a city bathed in the coral pink glow of a golden afternoon, painterly lilac shadows and apricot sunlight.
BOTTOM LEFT square: sleek abstract electronic trance cover, a huge sculptural sinuous chrome Möbius torus, fluid silver chrome loop floating in a rich neon ultraviolet and electric blue environment, glossy intense studio rim lighting, strong silhouetted 3D liquid metal, highly art directed.
BOTTOM CENTER square: real editorial photograph of a disco party, single large silver mirror ball in the center with sparkling reflected hard white highlights under vibrant crimson-red and hot pink lighting on rich dark burgundy background, blurred streaks of glamorous light, analog LP.
BOTTOM RIGHT square: minimal poetic wide snowy landscape in winter, with a single small red local passenger train moving through snow at middle distance, lines of snowy trees in the distance, barely visible snow-covered mountains behind, foggy ivory white winter sky. Muted grays, soft silvery photo grain.
All 6 distinct. Exactly a perfectly regular 3 x 2 grid with square cells. No green, no letters.
```

</details>
