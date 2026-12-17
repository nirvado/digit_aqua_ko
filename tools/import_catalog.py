#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
1단계 도감 분류(fish_catalog.json) → 앱 데이터(src/data/fish.json 형식).

  python3 tools/import_catalog.py <fish_catalog.json> [-o src/data/fish.json]

도감에 있는 것(이름·해역·수심·크기·서식 메모)은 그대로 옮기고, 도감에 없는 것(몸 모양·색·무리 여부·빠르기)은
목·과와 서식 유형으로 어림해요 — 3D 물고기 시트(sheet)가 들어오면 모양·색은 쓰이지 않아요.
대표 어종(rep)은 도감 분류의 representative 표시에서 오고(그 종이 사는 해역 모두에서 대표),
assets/fish/F###.webp(tools/render_sprites.mjs 가 3D 모델로 그린 그림)가 있으면 sheet 로 이어 줘요.
"""
import argparse
import json
import os
import re

SEA = {"동해": "east", "서해": "west", "남해": "south", "제주": "jeju", "독도": "dokdo"}

# 독도 생물(해조류·무척추동물 등): 3D 제작용 형태 → (수족관에서의 지내는 방식, 크기를 모를 때의 어림 cm)
#   rooted = 바닥에 붙어 서서 흔들림 / still = 바닥에 붙어 가만히 / crawl = 바닥을 천천히 기어다님 / swim = 헤엄
DOKDO_FORM = {
    "해조": ("rooted", 20), "군체": ("rooted", 15), "말미잘": ("rooted", 6), "갯고사리": ("rooted", 15), "갯지렁이": ("rooted", 4),
    "조개": ("still", 6), "덩어리": ("still", 12), "부착": ("still", 3),
    "고둥": ("crawl", 4), "민달팽이": ("crawl", 4), "불가사리": ("crawl", 10), "성게": ("crawl", 6), "납작": ("crawl", 4),
    "해삼": ("crawl", 20), "벌레": ("crawl", 8), "게": ("crawl", 5), "새우": ("crawl", 5), "집게": ("crawl", 4),
    "물고기": ("swim", 10), "문어": ("swim", 50), "살파": ("swim", 8),
}


def convert_dokdo(dok, sprites, views):
    """독도 도감(dokdo_catalog.json)에서 기존 어류 도감과 겹치지 않는 종을 앱 형식으로."""
    out = []
    models = os.path.join(os.path.dirname(sprites), "models") if sprites else ""
    for x in dok["species"]:
        if x.get("same_as"):
            continue
        kind, guess = DOKDO_FORM.get(x["form_3d"], ("still", 8))
        if x["form_3d"] == "군체" and x["motion"] == "still":
            kind = "still"
        size = x.get("size_cm_auto")
        deep = max(30, (x.get("photo_depth_m") or [0, 0])[1] + 10)
        fish = x["group"] == "어류"
        stand = x["form_3d"] in ("덩어리", "부착")   # 해면·멍게·따개비처럼 솟은 덩어리: 옆에서 본 그림으로 세워 둠
        view = views.get(x["id"]) or {"rooted": "front", "still": "top", "crawl": "top"}.get(kind)
        out.append({
            "id": x["id"].lower(), "catalogId": x["id"], "page": x["book_page"], "group": x["group"],
            "ko": x["name_ko"], "en": x["name_sci"], "sci": x["name_sci"], "order": "", "family": "", "familyKo": x.get("taxon", ""),
            "habitats": ["dokdo"], "rep": ["dokdo"], "depth": [0, deep], "depthEstimated": True, "depthBand": "D1",
            "habitatType": "암초" if fish else "저서(바닥)", "water": "",
            "lengthCm": size or guess, "sizeTypical": True, **({} if size else {"sizeEstimated": True}),
            "school": False, "body": "oval", "colors": ["#7a8a7a", "#d0d8c8"], "pattern": "plain",
            "speed": {"rooted": 0, "still": 0, "crawl": 0.12, "swim": 0.5}[kind], "kind": kind,
            **({} if kind == "swim" else {"bottom": True}), **({"stand": True} if stand else {}),
            **({"view": view} if view and view != "side" else {}),
            "notes": " · ".join(v for v in [x.get("taxon"), x.get("photo_site") and "촬영 " + x["photo_site"]] if v),
            **({"sheet": f"assets/fish/{x['id']}.webp"} if sprites and os.path.exists(os.path.join(sprites, x["id"] + ".webp")) else {}),
            **({"hasSheet": True} if x.get("sheet_3d") else {}),
            **({"model": f"assets/models/{x['id']}.glb"} if models and os.path.exists(os.path.join(models, x["id"] + ".glb")) else {}),
        })
    return out


# 목 → (몸 모양, [등, 배] 색, 무늬)
ORDER = {
    "Pleuronectiformes": ("flat", ["#6e5f47", "#d8ccb4"], "spots"),
    "Rajiformes": ("flat", ["#6b5b4a", "#cbbfa8"], "spots"),
    "Lophiiformes": ("flat", ["#5a4a3c", "#b19e86"], "mottled"),
    "Anguilliformes": ("ribbon", ["#5b5a4a", "#c9c3a8"], "plain"),
    "Myxiniformes": ("ribbon", ["#7a5f58", "#b79c94"], "plain"),
    "Clupeiformes": ("slim", ["#3d6a86", "#e3edf1"], "plain"),
    "Beloniformes": ("slim", ["#3f7f9a", "#e6f0f3"], "stripe"),
    "Osmeriformes": ("slim", ["#8a9a86", "#eef0e2"], "plain"),
    "Argentiniformes": ("slim", ["#9aa7ad", "#f0f3f4"], "plain"),
    "Aulopiformes": ("slim", ["#8a7a5c", "#e4dcc4"], "mottled"),
    "Gadiformes": ("torpedo", ["#6b6a55", "#d9d4bf"], "mottled"),
    "Salmoniformes": ("torpedo", ["#52707e", "#dfe6e6"], "spots"),
    "Mugiliformes": ("torpedo", ["#5d6f78", "#dce4e6"], "plain"),
    "Carcharhiniformes": ("torpedo", ["#5c6670", "#d5dade"], "plain"),
    "Lamniformes": ("torpedo", ["#4a5864", "#e2e6e8"], "plain"),
    "Squaliformes": ("torpedo", ["#5e5a55", "#cfc9c0"], "plain"),
    "Scorpaeniformes": ("chunky", ["#6a4a40", "#b99684"], "mottled"),
    "Tetraodontiformes": ("chunky", ["#55604f", "#e8e6d6"], "spots"),
    "Zeiformes": ("disc", ["#7c7a66", "#d8d4bc"], "spots"),
    "Beryciformes": ("deep", ["#c2473f", "#f0b7a8"], "plain"),
    "Perciformes": ("oval", ["#52697a", "#d3dde2"], "plain"),
}
# 과 → 목보다 먼저
FAMILY = {
    "Scombridae": ("torpedo", ["#2f6f8f", "#cfe3ea"], "bars"),
    "Carangidae": ("torpedo", ["#56788a", "#dde7ea"], "plain"),
    "Sparidae": ("deep", ["#c9616b", "#f3cdc9"], "spots"),
    "Sciaenidae": ("oval", ["#a89a5a", "#f2d65c"], "plain"),
    "Sebastidae": ("chunky", ["#5a4a44", "#a8968a"], "mottled"),
    "Scorpaenidae": ("chunky", ["#a8463c", "#e0a090"], "mottled"),
    "Serranidae": ("chunky", ["#7a5a3e", "#cdb596"], "spots"),
    "Labridae": ("oval", ["#3f8f7a", "#e5a05a"], "stripe"),
    "Gobiidae": ("slim", ["#8a7c60", "#ddd3ba"], "mottled"),
    "Trichiuridae": ("ribbon", ["#c9d3da", "#ffffff"], "plain"),
    "Chaetodontidae": ("disc", ["#f2c230", "#3a3a3a"], "stripe"),
    "Oplegnathidae": ("deep", ["#2c2c2c", "#e9e4d6"], "bars"),
    "Pomacentridae": ("oval", ["#4f5f6e", "#c8d4dc"], "plain"),
    "Engraulidae": ("slim", ["#7a9fb0", "#e8f1f4"], "stripe"),
    "Stichaeidae": ("ribbon", ["#7a6a4a", "#cbbd98"], "mottled"),
    "Zoarcidae": ("ribbon", ["#6a6456", "#c4bda8"], "mottled"),
    "Haemulidae": ("deep", ["#6b7480", "#d6dbe0"], "stripe"),
    "Lethrinidae": ("deep", ["#8a8f7a", "#e0dcc8"], "plain"),
    "Malacanthidae": ("oval", ["#d0705e", "#f4d3c4"], "plain"),
    "Hexagrammidae": ("torpedo", ["#7a6a3e", "#d6c890"], "mottled"),
}
SCHOOL_FAM = {"Scombridae", "Carangidae", "Engraulidae", "Clupeidae", "Pomacentridae", "Mugilidae", "Sciaenidae", "Osmeridae", "Hemiramphidae", "Belonidae", "Exocoetidae"}
DEFAULT = ("oval", ["#52697a", "#d3dde2"], "plain")


def slug(sci, fid):
    s = re.sub(r"[^a-z0-9]+", "_", (sci or "").lower()).strip("_")
    return s or fid.lower()


def convert(cat, sprites="", dokdo=None):
    out, seen, warn = [], set(), []
    # tools/render_sprites.mjs 가 적어 둔 그림 방향(side = 옆모습, top = 위에서 본 모습 → 바닥에 붙어 사는 종)
    vf = os.path.join(sprites, "views.json") if sprites else ""
    views = json.load(open(vf, encoding="utf-8")) if vf and os.path.exists(vf) else {}
    for x in cat["fish"]:
        habitats = [SEA[s] for s in x["seas"] if s in SEA]
        if not habitats:
            warn.append(f"{x['id']} {x['name_ko']}: 해역 없음 — 건너뜀")
            continue
        fid = slug(x["name_sci"], x["id"])
        if fid in seen:
            fid = f"{fid}_{x['id'].lower()}"
        seen.add(fid)
        body, colors, pattern = FAMILY.get(x["family"]) or ORDER.get(x["order"]) or DEFAULT
        ht = x["habitat_type"]
        bottom = body == "flat" or (ht in ("저서(바닥)", "갯벌") and body in ("ribbon", "chunky"))
        school = ht == "표층·회유" or x["family"] in SCHOOL_FAM
        size = x["max_size_cm"]
        if not size:
            warn.append(f"{x['id']} {x['name_ko']}: 크기 없음 — 30cm 로 둠")
        speed = 0.4 if bottom else 1.3 if ht == "표층·회유" else 0.6 if ht == "암초" else 0.9
        notes = " · ".join(v for v in [x.get("family_ko"), ht, x.get("habitat_note")] if v)
        out.append({
            "id": fid, "catalogId": x["id"], "page": x["book_page"],
            "ko": x["name_ko"], "en": x["name_en"] or x["name_sci"], "sci": x["name_sci"],
            "order": x["order"], "family": x["family"], "familyKo": x.get("family_ko", ""),
            "habitats": habitats, "rep": habitats if x.get("representative") else [], "depth": [x["depth_min_m"], x["depth_max_m"]], "depthEstimated": x["depth_estimated"],
            "depthBand": x["depth_band_main"], "habitatType": ht, "water": x["water"],
            "lengthCm": size or 30, "school": school, "body": body, "colors": colors, "pattern": pattern,
            "speed": speed, **({"bottom": True} if bottom or views.get(x["id"]) == "top" else {}), "notes": notes,
            **({"view": "top"} if views.get(x["id"]) == "top" else {}),
            **({"sheet": f"assets/fish/{x['id']}.webp"} if sprites and os.path.exists(os.path.join(sprites, x["id"] + ".webp")) else {}),
            **({"hasSheet": True} if x.get("sheet_3d") else {}),
            **({"model": f"assets/models/{x['id']}.glb"} if sprites and os.path.exists(os.path.join(os.path.dirname(sprites), "models", x["id"] + ".glb")) else {}),
        })
    if dokdo:
        out += convert_dokdo(dokdo, sprites, views)
    return {"_note": f"도감 분류({cat.get('version')})에서 tools/import_catalog.py 로 만든 파일. 몸 모양·색·무리·빠르기는 어림값.",
            "version": 1, "source": cat.get("source"), "species": out}, warn


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("catalog")
    ap.add_argument("-o", "--out", default="src/data/fish.json")
    ap.add_argument("--sprites", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "fish"))
    ap.add_argument("--dokdo", default=None, help="독도 도감(dokdo_catalog.json). 안 주면 도감 옆 dokdo/ 폴더에서 찾음")
    a = ap.parse_args()
    dk = a.dokdo or os.path.join(os.path.dirname(os.path.abspath(a.catalog)), "dokdo", "dokdo_catalog.json")
    dokdo = json.load(open(dk, encoding="utf-8")) if os.path.exists(dk) else None
    with open(a.catalog, encoding="utf-8") as f:
        data, warn = convert(json.load(f), a.sprites, dokdo)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    for w in warn:
        print("△", w)
    print(f"{len(data['species'])}종 → {a.out}")


if __name__ == "__main__":
    main()
