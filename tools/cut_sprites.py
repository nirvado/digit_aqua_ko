#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
3D 물고기 시트(여러 방향이 한 장에 든 16:9 그림)에서 「옆모습」을 오려 투명 배경 그림으로 만들어요.

  python3 tools/cut_sprites.py <시트 폴더> [-o assets/fish] [--only F003,F120] [--width 480] [--report cut_report.json]

시트 파일 이름은 F###_국명.jpg, 결과는 assets/fish/F###.webp — 언제나 머리가 오른쪽(앱이 좌우로 뒤집어 씀).
시트마다 배치가 달라서 그림 속 글자를 읽어 자리를 찾아요:
  ① 글자 인식(tesseract)으로 "RIGHT SIDE VIEW"(없으면 "LEFT SIDE VIEW" → 좌우 뒤집기) 라벨을 찾고
  ② 배경(밝은 회색)과의 차이로 물체를 가른 뒤, 그 라벨 바로 위에 있는 가장 큰 덩어리를 고름.
결과가 의심스러우면(라벨 없음·그림 가장자리에 닿음·네모로 잘림) 만들지 않고 보고서에 이유를 남겨요.
필요: Pillow, numpy, scipy, tesseract(명령줄).
"""
import argparse
import csv
import glob
import io
import json
import os
import re
import subprocess

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage


# 눈으로 보고 뺀 것(라벨 없이 고른 결과가 머리 확대·비스듬한 그림이었음) — 시트를 다시 만들면 여기서 지워요
SKIP = {"F002", "F054", "F224"}


def find_labels(im):
    """그림 속 'SIDE' 라벨들 → [(종류 right|left|side, 가운데 x, 위 y, 아래 y)]"""
    buf = io.BytesIO()
    im.save(buf, "PNG")
    r = subprocess.run(["tesseract", "stdin", "stdout", "--psm", "11", "tsv"], input=buf.getvalue(), capture_output=True)
    rows = list(csv.DictReader(io.StringIO(r.stdout.decode("utf-8", "ignore")), delimiter="\t", quoting=csv.QUOTE_NONE))
    words = [w for w in rows if (w.get("text") or "").strip()]
    out = []
    for i, w in enumerate(words):
        if not re.match(r"side", w["text"].strip(), re.I):
            continue
        x, y, ww, hh = (int(w[k]) for k in ("left", "top", "width", "height"))
        kind, x0 = "side", x
        # 같은 줄 바로 앞 낱말이 Right/Left
        for p in words[max(0, i - 2):i]:
            if abs(int(p["top"]) - y) < hh and 0 <= x - (int(p["left"]) + int(p["width"])) < hh * 3:
                t = p["text"].strip().lower()
                if t.startswith("right"):
                    kind, x0 = "right", int(p["left"])
                elif t.startswith("left"):
                    kind, x0 = "left", int(p["left"])
        # 라벨 줄 전체의 가운데: Right/Left 부터 View 까지 어림
        cx = (x0 + x + ww * 2.2) / 2
        out.append((kind, cx, y, y + hh))
    return out


def foreground(im):
    """배경과 다른 곳(물체) 마스크. 배경은 은은한 그라데이션이라 두 번에 걸쳐 어림."""
    W, H = im.size
    sw, sh = W // 4, H // 4
    a = np.asarray(im.resize((sw, sh), Image.BILINEAR)).astype(np.float32)
    edge = np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)])
    base = np.median(edge, axis=0)
    rough = np.abs(a - base).max(axis=2) > 28
    rough = ndimage.binary_dilation(rough, iterations=4)
    wgt = (~rough).astype(np.float32)
    sig = sw / 12
    num = np.stack([ndimage.gaussian_filter(a[..., c] * wgt, sig) for c in range(3)], axis=2)
    den = ndimage.gaussian_filter(wgt, sig)[..., None] + 1e-4
    bg = np.where(den > 0.02, num / den, base)
    bg_full = np.asarray(Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)).astype(np.int16)
    full = np.asarray(im).astype(np.int16)
    mask = np.abs(full - bg_full).max(axis=2) > 16
    mask = ndimage.binary_opening(mask, iterations=2)      # 격자선·글자 같은 가는 것 지움
    mask = ndimage.binary_closing(mask, iterations=2)
    return ndimage.binary_fill_holes(mask)


def cut(path, width=480):
    im = Image.open(path).convert("RGB")
    W, H = im.size
    labels = find_labels(im)
    labels.sort(key=lambda t: {"right": 0, "left": 1, "side": 2}[t[0]])
    mask = foreground(im)
    lab, n = ndimage.label(mask)
    if not n:
        return None, "물체를 찾지 못함"
    objs = ndimage.find_objects(lab)
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    for kind, cx, top, bot in labels:
        best, best_size = None, 0
        for i, sl in enumerate(objs):
            y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
            if sizes[i] < W * H * 0.003:
                continue
            # 라벨 위에 있고(조금 겹쳐도 됨), 라벨의 가운데가 물체의 가로 범위 안
            if (y0 + y1) / 2 < top and top - y1 < H * 0.22 and x0 - W * 0.03 <= cx <= x1 + W * 0.03 and sizes[i] > best_size:
                best, best_size = i, sizes[i]
        if best is not None:
            break
    else:
        # 라벨로 못 찾았을 때: 가장자리에 닿지 않고 네모로 잘리지 않은, 옆으로 긴 덩어리 가운데 가장 큰 것
        kind, best, best_size = "side", None, 0
        for i, sl in enumerate(objs):
            y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
            if x0 <= 1 or y0 <= 1 or x1 >= W - 1 or y1 >= H - 1 or (x1 - x0) > W * 0.75 or (x1 - x0) < (y1 - y0) * 1.3:
                continue
            if sizes[i] / ((x1 - x0) * (y1 - y0)) > 0.9:
                continue
            if sizes[i] > best_size:
                best, best_size = i, sizes[i]
        if best is None or best_size < W * H * 0.003:
            return None, "옆모습을 찾지 못함"
    sl = objs[best]
    y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
    if x0 <= 1 or y0 <= 1 or x1 >= W - 1 or y1 >= H - 1:
        return None, "그림 가장자리에 닿음"
    m = lab[y0:y1, x0:x1] == best + 1
    fill = m.sum() / m.size
    if fill > 0.9:
        return None, "네모로 잘린 그림(머리 확대 등)"
    if (x1 - x0) > W * 0.75:
        return None, "여러 그림이 붙어 버림"
    pad = 4
    box = (max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad))
    m = lab[box[1]:box[3], box[0]:box[2]] == best + 1
    m = ndimage.binary_erosion(m, iterations=2)             # 배경 테두리가 남지 않게 살짝 깎음
    alpha = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.0))
    out = im.crop(box).convert("RGBA")
    out.putalpha(alpha)
    flipped = kind == "left"
    if kind == "side":
        # 방향을 모를 때: 몸이 두꺼운 쪽(머리)이 무게중심 쪽
        cols = m.sum(axis=0).astype(np.float64)
        cxm = (cols * np.arange(len(cols))).sum() / max(1, cols.sum()) / len(cols)
        flipped = cxm < 0.5
    if flipped:
        out = out.transpose(Image.FLIP_LEFT_RIGHT)
    if out.width > width:
        out = out.resize((width, max(1, round(out.height * width / out.width))), Image.LANCZOS)
    return out, {"label": kind, "flipped": bool(flipped), "aspect": round(out.width / out.height, 2)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sheets")
    ap.add_argument("-o", "--out", default="assets/fish")
    ap.add_argument("--only", default="")
    ap.add_argument("--width", type=int, default=480)
    ap.add_argument("--report", default="")
    a = ap.parse_args()
    only = {s for s in a.only.split(",") if s}
    os.makedirs(a.out, exist_ok=True)
    done, failed = {}, {}
    for p in sorted(glob.glob(os.path.join(a.sheets, "F*.jpg"))):
        fid = re.match(r"(F\d+)", os.path.basename(p)).group(1)
        if only and fid not in only:
            continue
        img, info = (None, "눈으로 보고 뺌(SKIP)") if fid in SKIP else cut(p, a.width)
        dst = os.path.join(a.out, fid + ".webp")
        if img is None:
            failed[fid] = info
            if os.path.exists(dst):
                os.remove(dst)
            print("△", fid, info, flush=True)
            continue
        img.save(dst, "WEBP", quality=82, method=4)
        done[fid] = info
    if a.report:
        with open(a.report, "w", encoding="utf-8") as f:
            json.dump({"done": done, "failed": failed}, f, ensure_ascii=False, indent=1)
    print(f"{len(done)}장 만듦 · {len(failed)}장 건너뜀 → {a.out}")


if __name__ == "__main__":
    main()
