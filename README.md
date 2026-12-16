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

- **바다 고르기**: 전체 · 동해 · 서해 · 남해 · 제주 (물빛·밝기·최대 수심이 달라짐)
- **물고기 고르기**: 해역으로 거르고 이름으로 찾아 `+`로 풀어놓기, 오른쪽 클릭으로 빼기, 「모두 풀어놓기」
- 물고기는 자기 **서식 수심**에 머물고, 무리 짓는 종은 무리를 이룸. 물고기를 누르면 도감 카드
- **영상 장면**: 네 가지 모드를 화면에서 바로 재생·녹화(webm)하거나 JSON으로 내보냄
  1. 모든 물고기를 하나의 바다에
  2. 서식지(해역)별
  3. 한 해역에서 수심을 따라 카메라가 내려가기
  4. 롱폼 물멍(기본 120분): 위 셋을 한 바퀴로 묶어 길이만큼 되풀이, 음악은 사용자가 고름

## 도감 데이터 (`src/data/fish.json`)

지금은 **자리표시 16종**입니다. 1단계 분류가 끝나면 같은 형식으로 바꿔 넣으면 앱·영상이 그대로 따라옵니다.

| 필드 | 뜻 |
|---|---|
| `id` `ko` `en` `sci` | 식별자 · 이름 · 학명 |
| `habitats` | `east` 동해 · `west` 서해 · `south` 남해 · `jeju` 제주 (여러 개) |
| `depth` | 서식 수심 m `[최소, 최대]` |
| `lengthCm` `school` `speed` `bottom` | 크기 · 무리 여부 · 빠르기 · 바닥에 붙어 사는지 |
| `body` `colors` `pattern` | 시트가 없을 때 그리는 모양 |
| `sheet` | 3D 물고기 시트(옆모습, 투명 배경) 경로 예: `assets/fish/mackerel.png` — 있으면 그 그림으로 헤엄침 |
| `notes` | 특징(도감 카드, 4단계 개별 콘텐츠에 활용) |

### 도감 분류에서 가져오기

```bash
python3 tools/import_catalog.py <1단계 fish_catalog.json>   # → src/data/fish.catalog.json
```

`index.html?data=catalog` 로 열면 그 데이터로 봅니다. 이름·해역·수심·크기·서식 메모는 도감 그대로 옮기고, 도감에 없는 몸 모양·색·무리 여부·빠르기는 목·과와 서식 유형으로 어림합니다(3D 시트가 들어오면 모양·색은 쓰이지 않음). 검토가 끝나면 이 파일을 `fish.json` 으로 바꿉니다.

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
video/aqua_video.py   test/scene.test.js   assets/{fish,concepts}/
```
