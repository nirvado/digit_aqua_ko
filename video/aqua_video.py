#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
디지털 수족관 영상 파이프라인 (3단계). 앱이 내보낸 장면 명세(scene_*.json)를 받아 AI 영상 컷을 만들고 이어 붙여요.

  ① plan      장면 명세 → 샷 목록(shots.json). 구간을 AI 영상 한 컷 길이(--clip-sec, 기본 10초)로 나눔
  ② make      샷마다 첫 그림(해역 컨셉 + 물고기 시트 참조) → 그 그림을 움직인 영상 컷.  --fake 면 키·비용 없이 자리 채움
  ③ assemble  구간마다 컷을 잇고 앞뒤를 검정으로 부드럽게 → 한 바퀴(lap.mp4) → 롱폼이면 길이만큼 되풀이 + 음악(사용자가 고른 파일)

  python3 video/aqua_video.py plan     scene_longform.json -o out/longform
  python3 video/aqua_video.py make     out/longform --fake
  python3 video/aqua_video.py make     out/longform --halo ~/halo          # Halo 의 그림·영상 엔진(config/anime.json engine)으로
  python3 video/aqua_video.py assemble out/longform [--music bgm.mp3] [--gain 0.15]

그림·영상 모델은 Halo(nirvado/halo)의 scripts/anime_assets.py 를 그대로 빌려 써요(make_image · make_video — Gemini·Higgsfield·ElevenLabs·Flow 를 고르는 「자동」 포함).
--halo 를 주지 않으면 환경 변수 HALO_DIR 을 보고, 둘 다 없으면 --fake 로만 돌아요.
이미 만든 그림·컷은 다시 만들지 않아요(프롬프트 해시가 같으면). 하나가 실패해도 나머지는 계속하고 failures.json 에 남겨요.
"""
import argparse
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FISH = os.path.join(ROOT, "src", "data", "fish.json")
CONCEPTS = os.path.join(ROOT, "assets", "concepts")          # <habitat>.png / all.png — 확정된 바다 컨셉 그림
WATER = {"east": "0x0b3a66", "west": "0x2f6b5a", "south": "0x11667a", "jeju": "0x0d6fa3", None: "0x0f5c80"}
NO_TEXT = "No text, letters, captions, logos or watermarks anywhere."


def log(*a):
    print(*a, flush=True)


def h(*parts):
    return hashlib.sha1("|".join(map(str, parts)).encode()).hexdigest()[:12]


def ffmpeg(args):
    r = subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"] + args, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError("ffmpeg 실패: " + (r.stderr or "").strip()[-400:])


def load_json(p, default=None):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save_json(p, v):
    os.makedirs(os.path.dirname(p) or ".", exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(v, f, ensure_ascii=False, indent=2)


# ── ① plan ──────────────────────────────────────────────

def camera_words(cam, k, n):
    if cam.get("type") == "descend":
        a, b = cam["fromDepth"], cam["toDepth"]
        d0 = a + (b - a) * k / n
        d1 = a + (b - a) * (k + 1) / n
        return f"The camera slowly and continuously descends from about {d0:.0f} m to {d1:.0f} m depth, light dimming as it goes down."
    if cam.get("type") == "follow":
        return "The camera gently follows one fish as it glides past the others."
    return "The camera drifts slowly sideways through the water, steady and calm."


def cmd_plan(scene_path, out, clip_sec):
    scene = load_json(scene_path)
    if not scene or scene.get("schema") != "digit-aqua/scene@1":
        raise SystemExit("장면 명세가 아니에요 (schema digit-aqua/scene@1)")
    shots = []
    for seg in scene["segments"]:
        n = max(1, math.ceil(seg["durationSec"] / clip_sec))
        sec = seg["durationSec"] / n
        for k in range(n):
            prompt = f"{seg['prompt']} {camera_words(seg['camera'], k, n)} Continuous single shot, no cuts. {NO_TEXT}"
            shots.append({
                "id": f"{seg['id']}-{k + 1:02d}", "segment": seg["id"], "habitat": seg.get("habitat"),
                "depthRange": seg.get("depthRange"), "species": seg["species"], "sec": round(sec, 2),
                # 이어지는 컷은 앞 컷의 마지막 장면에서 시작(continue) — 첫 컷만 새 그림
                "start": "key" if k == 0 else "continue",
                "keyPrompt": f"{seg['prompt']} First frame of the shot. {NO_TEXT}",
                "clipPrompt": prompt,
            })
    os.makedirs(out, exist_ok=True)
    save_json(os.path.join(out, "scene.json"), scene)
    save_json(os.path.join(out, "shots.json"), {"scene": os.path.basename(scene_path), "clipSec": clip_sec, "shots": shots})
    lap = sum(s["sec"] for s in shots)
    laps = (scene.get("loop") or {}).get("laps", 1)
    log(f"샷 {len(shots)}개 · 한 바퀴 {lap / 60:.1f}분" + (f" · {laps}바퀴 되풀이 → {scene['durationSec'] / 60:.0f}분" if laps > 1 else ""))
    log(f"만들 것: 첫 그림 {sum(s['start'] == 'key' for s in shots)}장 · 영상 컷 {len(shots)}개 ({lap:.0f}초)")
    log(f"→ {os.path.join(out, 'shots.json')}")


# ── ② make ──────────────────────────────────────────────

class Maker:
    """그림·영상 만드는 곳. Halo 엔진이 있으면 그것으로, 없으면 자리 채움(fake)."""

    def __init__(self, halo=None, fake=False):
        self.fake = fake or not halo
        self.AA = None
        if not self.fake:
            sys.path.insert(0, os.path.join(halo, "scripts"))
            import anime_assets as AA  # Halo: Gemini·Higgsfield·ElevenLabs·Flow 그림/영상 호출
            self.AA = AA
            cfg = load_json(os.path.join(halo, "config", "anime.json"), {})
            self.eng = cfg.get("engine", {})

    def image(self, prompt, refs, out, habitat):
        if self.fake:
            ffmpeg(["-f", "lavfi", "-i", f"color=c={WATER.get(habitat, WATER[None])}:s=1280x720,noise=alls=12:allf=t", "-frames:v", "1", out])
            return
        data = self.AA.make_image(prompt, refs, self.eng, "16:9")
        with open(out, "wb") as f:
            f.write(data)

    def clip(self, prompt, image, sec, out):
        if self.fake:
            n = max(1, int(sec * 30))
            ffmpeg(["-loop", "1", "-i", image, "-t", f"{sec:.2f}", "-vf",
                    f"scale=1920:1080,zoompan=z='1+0.06*on/{n}':d=1:s=1920x1080:fps=30,format=yuv420p",
                    "-c:v", "libx264", "-preset", "ultrafast", "-an", out])
            return
        data = self.AA.make_video(prompt, [image], self.eng, sec, aspect="16:9")
        with open(out, "wb") as f:
            f.write(data)


def last_frame(video, out):
    ffmpeg(["-sseof", "-0.1", "-i", video, "-frames:v", "1", "-update", "1", out])


def refs_for(shot):
    refs = []
    for name in (shot.get("habitat") or "all",):
        p = os.path.join(CONCEPTS, f"{name}.png")
        if os.path.exists(p):
            refs.append(p)
    fish = {s["id"]: s for s in (load_json(FISH, {}) or {}).get("species", [])}
    for sp in shot["species"]:
        sheet = (fish.get(sp["id"]) or {}).get("sheet")
        if sheet and os.path.exists(os.path.join(ROOT, sheet)):
            refs.append(os.path.join(ROOT, sheet))
    return refs[:10]


def cmd_make(out, halo, fake, only=None):
    plan = load_json(os.path.join(out, "shots.json"))
    if not plan:
        raise SystemExit("shots.json 이 없어요 — 먼저 plan")
    mk = Maker(halo, fake)
    log("자리 채움(fake)으로 만들어요" if mk.fake else f"Halo 엔진으로 만들어요 ({halo})")
    reg = load_json(os.path.join(out, "made.json"), {})
    fails = {}
    for d in ("keys", "clips"):
        os.makedirs(os.path.join(out, d), exist_ok=True)
    prev_clip = None
    for sh in plan["shots"]:
        if only and sh["id"] not in only:
            prev_clip = os.path.join(out, "clips", sh["id"] + ".mp4")
            continue
        key = os.path.join(out, "keys", sh["id"] + ".png")
        clip = os.path.join(out, "clips", sh["id"] + ".mp4")
        tag = h(sh["clipPrompt"], sh["keyPrompt"], sh["sec"], "fake" if mk.fake else "real")
        try:
            if sh["start"] == "continue" and prev_clip and os.path.exists(prev_clip):
                last_frame(prev_clip, key)
            elif reg.get(sh["id"], {}).get("key") != tag or not os.path.exists(key):
                mk.image(sh["keyPrompt"], refs_for(sh), key, sh.get("habitat"))
            if reg.get(sh["id"], {}).get("clip") != tag or not os.path.exists(clip):
                mk.clip(sh["clipPrompt"], key, sh["sec"], clip)
                log(f"✓ {sh['id']} ({sh['sec']}초)")
            reg[sh["id"]] = {"key": tag, "clip": tag, "engine": "fake" if mk.fake else "halo"}
            save_json(os.path.join(out, "made.json"), reg)
        except Exception as e:  # 하나가 실패해도 계속
            fails[sh["id"]] = str(e)[:300]
            log(f"✗ {sh['id']}: {e}")
        prev_clip = clip
    save_json(os.path.join(out, "failures.json"), fails)
    log(f"끝 — 실패 {len(fails)}개" if fails else "끝 — 모두 만들었어요")


# ── ③ assemble ──────────────────────────────────────────

def concat(files, out, reencode=True):
    lst = out + ".txt"
    with open(lst, "w") as f:
        for p in files:
            f.write(f"file '{os.path.abspath(p)}'\n")
    args = ["-f", "concat", "-safe", "0", "-i", lst]
    args += ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-an"] if reencode else ["-c", "copy"]
    ffmpeg(args + [out])
    os.remove(lst)


def duration(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def cmd_assemble(out, music=None, gain=0.15, fade=None):
    plan = load_json(os.path.join(out, "shots.json"))
    scene = load_json(os.path.join(out, "scene.json"))
    fade = fade if fade is not None else ((scene.get("loop") or {}).get("crossfadeSec") or 1.0)
    tmp = os.path.join(out, "_tmp")
    os.makedirs(tmp, exist_ok=True)
    segs, order = {}, []
    for sh in plan["shots"]:
        p = os.path.join(out, "clips", sh["id"] + ".mp4")
        if not os.path.exists(p):
            log(f"△ 컷이 없어 건너뜀: {sh['id']}")
            continue
        if sh["segment"] not in segs:
            segs[sh["segment"]] = []
            order.append(sh["segment"])
        segs[sh["segment"]].append(p)
    if not order:
        raise SystemExit("이을 컷이 없어요 — 먼저 make")
    parts = []
    for sid in order:
        raw = os.path.join(tmp, f"{sid}.raw.mp4")
        concat(segs[sid], raw)
        d = duration(raw)
        part = os.path.join(tmp, f"{sid}.mp4")
        ffmpeg(["-i", raw, "-vf", f"scale=1920:1080,fade=t=in:st=0:d={fade},fade=t=out:st={max(0, d - fade):.2f}:d={fade}",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-an", part])
        parts.append(part)
    lap = os.path.join(out, "lap.mp4")
    concat(parts, lap, reencode=False)
    total = scene.get("durationSec") if scene.get("loop") else None
    final = os.path.join(out, f"{scene.get('mode', 'scene')}.mp4")
    args = ["-stream_loop", "-1", "-i", lap] if total else ["-i", lap]
    if music:
        args += ["-stream_loop", "-1", "-i", music, "-map", "0:v", "-map", "1:a", "-filter:a", f"volume={gain}", "-c:a", "aac", "-b:a", "192k"]
    args += ["-t", f"{total if total else duration(lap):.2f}", "-c:v", "copy", final]
    ffmpeg(args)
    shutil.rmtree(tmp, ignore_errors=True)
    log(f"완성: {final} ({duration(final) / 60:.1f}분){'' if music else ' — 음악 없음(나중에 --music 으로 고른 곡을 넣어요)'}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plan"); p.add_argument("scene"); p.add_argument("-o", "--out", default="out/scene"); p.add_argument("--clip-sec", type=float, default=10)
    m = sub.add_parser("make"); m.add_argument("out"); m.add_argument("--halo", default=os.environ.get("HALO_DIR")); m.add_argument("--fake", action="store_true"); m.add_argument("--only", default="")
    a = sub.add_parser("assemble"); a.add_argument("out"); a.add_argument("--music"); a.add_argument("--gain", type=float, default=0.15); a.add_argument("--fade", type=float)
    x = ap.parse_args()
    if x.cmd == "plan":
        cmd_plan(x.scene, x.out, x.clip_sec)
    elif x.cmd == "make":
        cmd_make(x.out, x.halo, x.fake, [s for s in x.only.split(",") if s])
    else:
        cmd_assemble(x.out, x.music, x.gain, x.fade)


if __name__ == "__main__":
    main()
