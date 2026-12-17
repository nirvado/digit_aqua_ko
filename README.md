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
npm install        # three(3D 보기) · puppeteer-core(앱 화면 영상 뽑기)
npm start          # http://localhost:5173  — 앱 서버(server.mjs)
npm test           # 도감·장면 명세 검사
```

빌드 단계가 없습니다(브라우저 ES 모듈 + 2D 캔버스, 3D 보기는 three.js). 영상 작업에는 Python 3 와 ffmpeg, 앱 화면 영상 뽑기에는 크롬이 필요합니다.

## 데스크탑 앱 (맥)

```bash
npm install
npm run app          # 창으로 바로 열기
npm run dist:mac     # 맥에서 dist/ 에 .dmg · .zip 만들기 (Apple Silicon)
```

- GitHub 의 Actions 탭 `mac-app` 이 같은 빌드를 돌려 Artifacts 에 올립니다.
- 작품(장면·컷·완성 영상)은 `~/Documents/DigitAqua/` 에 저장됩니다(메뉴 파일 > 작품 폴더 열기).
- Apple 개발자 서명이 없는 앱이라 처음 열 때 한 번, 앱을 오른쪽 클릭해 「열기」를 고르거나 시스템 설정 > 개인정보 보호 및 보안에서 「그래도 열기」를 눌러야 합니다.
- 영상 컷·합성은 맥에 깔린 `python3` 와 `ffmpeg`(Homebrew), 앱 화면으로 영상 뽑기는 Google Chrome 을 씁니다.

## 앱 업데이트

- 위쪽 「설정」(맥 앱에서는 ⌘,)에서 「업데이트 확인」을 누르면 GitHub Release 의 새 버전을 찾고, 「내려받아 설치」가 dmg 를 받아 실행 중인 앱과 바꿔 넣은 뒤 다시 엽니다(`updater.mjs`).
- Release 는 `package.json` 의 version 을 올려 main 에 올리면 Actions `mac-app` 이 `v<version>` 으로 만듭니다.
- 저장소를 내려받아 `npm start` 로 쓰는 경우에는 같은 창의 「GitHub에서 최신 코드 받기」(git pull)를 씁니다.
- 저장소가 비공개면 로그인 없이 Release 를 볼 수 없어 확인이 실패합니다.

## 독도

- 바다 고르기에 「독도」가 있습니다. 「독도의 생물다양성」(국립생물자원관 2019)의 해조류·무척추동물·어류 136종과, 기존 어류 도감과 겹치는 어류를 함께 보여 줍니다.
- 해조·말미잘·산호는 바닥에 붙어 서서 흔들리고, 따개비·해면·조개는 가만히, 고둥·불가사리·게·갯민숭달팽이는 바닥을 천천히 기어다닙니다(`fish.json` 의 `kind`).
- 독도 전용 배경 그림은 아직 없어 동해 배경을 같이 씁니다. 크기를 책에서 못 뽑은 종은 형태별 어림값입니다(`sizeEstimated`).

## 수족관 화면의 기준

- 배경은 해역별 실제 배경 그림(`assets/backgrounds/<east|west|south|jeju>.jpg`)입니다.
- 수족관에는 3D 모델이 만들어진 종만 나옵니다(지금은 제주 143종. 다른 해역은 그중 그 해역에도 사는 종).
- 물고기 그림은 3D 모델을 옆에서 그린 것이고(`tools/render_sprites.mjs`, 머리는 항상 오른쪽), 넙치·가자미·홍어·아귀처럼 납작하게 누운 모델은 위에서 본 그림으로 바닥에 붙어 지냅니다.
- 크기는 실제 몸길이 비율 그대로입니다. 도감의 최대 몸길이에 0.6을 곱한 값을 쓰고(`aquarium.js` 의 `ADULT`), 「화면 폭」(화면 가로에 담기는 바다 폭, m)으로 당겨 찍거나 넓게 찍습니다. `?view=8`.

모델이 바뀌면 `npm start` 를 띄운 채 `node tools/render_sprites.mjs` 뒤 `python3 tools/import_catalog.py <fish_catalog.json>` 을 다시 돌립니다.

## 제작 화면 (위쪽 「제작」 탭)

Halo Studio 처럼 단계별로 진행 상태를 보고 작업을 돌립니다. 왼쪽에서 해역(제주부터)과 단계를 고릅니다.

| 단계 | 화면에서 하는 일 | 데이터가 오는 곳 |
|---|---|---|
| ① 도감 분류 | 해역별 종 수·대표 어종·시트·옆모습·3D 모델 진행 막대 | `src/data/fish.json` |
| ② 3D 시트 | 종마다 옆모습 그림이 있는지 격자로 확인 | `assets/fish/F###.webp` |
| ③ 블렌더 3D 모델 | 종을 눌러 3D 모델을 돌려 보고 헤엄 동작(Swim_Loop) 확인 | `assets/models/F###.glb` |
| ④ 수족관 장면 | 「수족관」 탭에서 만든 구성을 작품으로 저장, 구간 표 확인 | `projects/<작품>/scene.json` |
| ⑤ 영상 컷 | 컷 계획 → 컷 만들기(자리 채움으로 무료 확인 또는 Halo 엔진으로 AI 생성), 컷마다 상태 | `projects/<작품>/{shots.json,keys/,clips/}` |
| ⑥ 합성 | 컷을 이어 붙이고 롱폼 길이로 되풀이, 음악 파일 깔기. 또는 AI 없이 앱 화면으로 영상 뽑기 | `projects/<작품>/<모드>.mp4` · `app.mp4` |

- 작품 폴더 `projects/` 는 이 컴퓨터에만 두고 저장소에는 올리지 않습니다.
- Halo 엔진을 쓰려면 ⑤에서 Halo 폴더 경로를 저장합니다(`projects/config.json`). 그림·영상 모델은 Halo 의 `config/anime.json` engine 설정 그대로입니다.
- 서버는 이 컴퓨터에서만 접속됩니다(127.0.0.1). 한 번에 한 작업만 돌고, 돌아가는 작업은 「멈추기」로 멈춥니다.
- 3D 모델은 지금 ③에서 보기만 합니다. 수족관 화면과 영상은 아직 2D 옆모습 그림으로 헤엄칩니다.

블렌더에서 새 모델이 나오면:

```bash
npm i --no-save @gltf-transform/cli
node tools/import_models.mjs <GLB 폴더>      # 종당 2~3MB → 약 0.3MB 로 줄여 assets/models/ 에
python3 tools/import_catalog.py <fish_catalog.json>
```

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
npm start &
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
index.html  server.mjs  src/{main,aquarium,catalog,scene,player,recorder,studio,viewer3d}.js  src/data/fish.json
tools/{import_catalog.py,cut_sprites.py,import_models.mjs,capture.mjs}   video/aqua_video.py   test/scene.test.js   assets/{fish,models,concepts}/   projects/(작품, 저장소 제외)
```
