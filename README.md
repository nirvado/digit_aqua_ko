# digit_aqua_ko — 한국 연근해 디지털 수족관

도감의 물고기를 한 바다에 풀어놓거나 골라서 수족관을 만들고, 그 구성을 **장면 명세**로 내보내 영상(물멍 롱폼 등)으로 만드는 앱입니다.

```
1단계 도감 분류 ─→ src/data/fish.json (해역·수심·특징·3D 시트)
2단계 수족관 앱  ─→ index.html + src/  (풀어놓기·고르기·미리보기·녹화)
                     └ 장면 명세 scene_*.json (digit-aqua/scene@1)
3단계 영상 생성  ─→ video/aqua_video.py  (plan → make → assemble, 그림·영상 엔진은 nirvado/halo 것을 빌려 씀)
```

## 실행

```bash
npm start          # http://localhost:5173  (또는 python3 -m http.server 5173)
npm test           # 도감·장면 명세 검사
```

빌드 단계와 외부 라이브러리가 없습니다(브라우저 ES 모듈 + 2D 캔버스).

## 앱에서 할 수 있는 것

- **바다 고르기**: 전체 · 동해 · 서해 · 남해 · 제주 (물빛·밝기·최대 수심이 달라짐). 처음 화면은 제주 + 제주 대표 어종
- **풀어놓기**: 「대표 어종만 넣기」 또는 「모두 넣기」 — 고른 바다와 수심 구간에 맞는 종을 한 번에
- **수심대로 / 섞어서**: 수심 구간(D1 표층·얕은 연안 0–30m, D2 연안 중층 30–100m, D3 대륙붕 저층 100–200m, D4 심해 200m~)은 데이터에 모두 남기고, 화면에서는 종마다 자기 서식 수심에 머물게 하거나 수심과 상관없이 섞어서 헤엄치게 고름
- **물고기 고르기**: 수심 구간으로 거르고 이름으로 찾아 `+`로 풀어놓기, 오른쪽 클릭으로 빼기. ★ = 대표 어종. 물고기를 누르면 도감 카드
- **영상 장면**: 수조에 있는 물고기로 네 가지 모드를 화면에서 바로 재생·녹화(webm)하거나 JSON으로 내보냄
  1. 모든 물고기를 하나의 바다에
  2. 서식지(해역)별
  3. 한 해역에서 수심을 따라 카메라가 내려가기 (이 모드는 늘 수심대로)
  4. 롱폼 물멍(기본 120분): 위 셋을 한 바퀴로 묶어 길이만큼 되풀이, 음악은 사용자가 고름
- **헤엄 동작**: 물고기 그림을 세로 띠로 나눠 꼬리 쪽으로 갈수록 크게 물결치게 그림(추가 그림 없이 모든 종에 적용). 몸 모양에 따라 장어형·가자미형·통통한 몸·보통으로 동작이 다름 (`src/aquarium.js` 의 `swimStyle`)
- 주소로 바로 열기: `?sea=jeju|east|west|south|all` · `?mix=1` · `?fill=all`

## 도감 데이터 (`src/data/fish.json`)

1단계 도감 분류(「한국 연근해 유용어류도감 제3판」, 초안 272종)에서 만든 파일입니다. 손으로 고치지 말고 변환 도구를 다시 돌립니다.

```bash
python3 tools/cut_sprites.py <1단계 sheets_3d 폴더>          # 3D 시트에서 옆모습을 오려 assets/fish/F###.webp (tesseract 필요)
python3 tools/import_catalog.py <1단계 fish_catalog.json>   # → src/data/fish.json (오린 그림이 있으면 sheet 로 연결)
```

| 필드 | 뜻 |
|---|---|
| `id` `ko` `en` `sci` `family` `familyKo` | 식별자(학명 기반) · 이름 · 학명 · 과 |
| `habitats` | `east` 동해 · `west` 서해 · `south` 남해 · `jeju` 제주 (여러 개) |
| `rep` | 이 종이 대표 어종인 해역들 — 도감 분류의 `representative` 표시에서 옴(자문 전 초안) |
| `depth` `depthBand` `depthEstimated` | 서식 수심 m `[최소, 최대]` · 주 수심 구간 · 도감에 수치가 없어 추정한 값인지 |
| `lengthCm` `notes` | 최대 크기(도감에 없으면 30) · 서식 메모 |
| `school` `speed` `bottom` `body` `colors` `pattern` | 도감에 없어 목·과와 서식 유형으로 **어림한 값** (무리 여부 · 빠르기 · 바닥 생활 · 시트가 없을 때 그리는 모양) |
| `sheet` | 3D 시트에서 오린 옆모습(투명 배경, 머리가 오른쪽) `assets/fish/F###.webp` — 있으면 그 그림으로 헤엄치고, 없으면 임시 모양. 제주 어종부터 |

### 앱 화면을 영상으로 뽑기

```bash
npm i --no-save puppeteer-core && npm start &
node tools/capture.mjs out.mp4 --sec 60 --query "sea=jeju" [--scene] [--size 1920x1080]
```

실시간 녹화와 달리 프레임 단위로 찍어 끊김이 없습니다(`?capture=1`). AI 영상 없이도 물멍 영상 초안을 만들 수 있습니다.

## 영상 파이프라인 (`video/aqua_video.py`)

```bash
python3 video/aqua_video.py plan scene_longform.json -o out/longform   # 샷 목록과 만들 양
python3 video/aqua_video.py make out/longform --fake                   # 비용 없이 흐름만 확인
python3 video/aqua_video.py make out/longform --halo ~/halo            # Halo 엔진으로 실제 생성
python3 video/aqua_video.py assemble out/longform --music bgm.mp3      # 이어 붙이기 + 되풀이 + 음악
```

- 구간을 AI 영상 한 컷 길이(`--clip-sec`, 기본 10초)로 나누고, 이어지는 컷은 앞 컷의 마지막 장면에서 시작해 한 호흡으로 이어집니다.
- 그림·영상 호출은 Halo의 `scripts/anime_assets.py`(`make_image`·`make_video`)와 `config/anime.json`의 `engine` 설정을 그대로 씁니다. 모델을 바꾸려면 Halo 설정만 바꾸면 됩니다.
- 참조 그림: `assets/concepts/<east|west|south|jeju|all>.png`(확정된 바다 컨셉)와 각 종의 `sheet`.
- 롱폼은 한 바퀴(`lap.mp4`)만 AI로 만들고 길이만큼 되풀이하므로, 2시간 영상도 생성 비용은 한 바퀴 분량입니다.
- 필요: Python 3, ffmpeg.

## 폴더

```
index.html  src/{main,aquarium,catalog,scene,player,recorder}.js  src/data/fish.json
tools/{import_catalog.py,cut_sprites.py,capture.mjs}   video/aqua_video.py   test/scene.test.js   assets/{fish,concepts}/
```
