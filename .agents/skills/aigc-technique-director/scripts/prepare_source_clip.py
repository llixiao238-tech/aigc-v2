"""Normalize any reference animated WebP or MP4 into a clean 1280x720 H.264 MP4
and run LunarXuan/video-prompt-reverse's probe_video.py contact sheet (with graceful FFmpeg fallback)."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps, ImageSequence

FFMPEG = str(Path(os.environ["LOCALAPPDATA"]) / "Programs" / "ffmpeg" / "bin" / "ffmpeg.exe")
FFPROBE = str(Path(os.environ["LOCALAPPDATA"]) / "Programs" / "ffmpeg" / "bin" / "ffprobe.exe")
PROBE_SCRIPT = Path(r"c:\E盘迁移文件\aigc-platform\_external\director_skills\video-prompt-reverse\scripts\probe_video.py")


def encode_webp_to_mp4(src: Path, dest_mp4: Path, target_w: int = 1280, target_h: int = 720, min_duration: float = 3.2) -> dict:
    frames_dir = dest_mp4.parent / "_tmp_webp_frames"
    if frames_dir.exists():
        shutil.rmtree(frames_dir)
    frames_dir.mkdir(parents=True, exist_ok=True)

    im = Image.open(src)
    durations_s: list[float] = []
    idx = 0
    for fr in ImageSequence.Iterator(im):
        rgb = fr.convert("RGB")
        # Scale up or down cleanly to fill the target 16:9 canvas (never leave postage-stamp borders)
        fitted = ImageOps.contain(rgb, (target_w, target_h), method=Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", (target_w, target_h), (0, 0, 0))
        ox = (target_w - fitted.width) // 2
        oy = (target_h - fitted.height) // 2
        canvas.paste(fitted, (ox, oy))
        out_f = frames_dir / f"f_{idx:05d}.png"
        canvas.save(out_f)
        d_ms = fr.info.get("duration") or 40
        durations_s.append(max(0.015, float(d_ms) / 1000.0))
        idx += 1

    total_dur = sum(durations_s)
    # Build FFmpeg concat demuxer file preserving exact per-frame durations
    concat_file = frames_dir / "concat.txt"
    lines: list[str] = []
    loops = 1
    while total_dur * loops < min_duration:
        loops += 1
    for _ in range(loops):
        for i, d_s in enumerate(durations_s):
            p = (frames_dir / f"f_{i:05d}.png").as_posix()
            lines.append(f"file '{p}'")
            lines.append(f"duration {d_s:.5f}")
    # Repeat last frame per FFmpeg concat spec
    last_p = (frames_dir / f"f_{len(durations_s)-1:05d}.png").as_posix()
    lines.append(f"file '{last_p}'")
    concat_file.write_text("\n".join(lines), encoding="utf-8")

    dest_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        FFMPEG, "-y",
        "-f", "concat", "-safe", "0", "-i", str(concat_file),
        "-vf", "fps=24,format=yuv420p",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-movflags", "+faststart",
        str(dest_mp4),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180)
    shutil.rmtree(frames_dir, ignore_errors=True)
    if proc.returncode != 0 or not dest_mp4.exists():
        raise RuntimeError(f"FFmpeg encode failed rc={proc.returncode}: {proc.stderr[-600:]}")
    return {"source_frames": len(durations_s), "source_duration_s": round(total_dur, 3), "loops": loops}


def normalize_mp4(src: Path, dest_mp4: Path, target_w: int = 1280, target_h: int = 720) -> dict:
    dest_mp4.parent.mkdir(parents=True, exist_ok=True)
    vf = f"scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2,format=yuv420p"
    cmd = [
        FFMPEG, "-y", "-i", str(src),
        "-vf", vf,
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-an", "-movflags", "+faststart",
        str(dest_mp4),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg normalize failed rc={proc.returncode}: {proc.stderr[-600:]}")
    return {"source_type": "mp4"}


def build_fallback_contact_sheet(mp4_path: Path, out_dir: Path, count: int = 8) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    p = subprocess.run(
        [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(mp4_path)],
        capture_output=True, text=True, timeout=30,
    )
    dur = float((p.stdout or "5").strip() or 5.0)
    tw, th = 426, 240
    cols, rows = 4, (count + 3) // 4
    sheet = Image.new("RGB", (tw * cols, th * rows), (18, 18, 18))
    draw = ImageDraw.Draw(sheet)
    for i in range(count):
        ts = min(max(0.04, dur * i / max(1, count - 1) - (0.08 if i == count - 1 else 0.0)), max(0.05, dur - 0.08))
        fp = out_dir / f"ev_{i+1:02d}_{ts:.2f}s.jpg"
        subprocess.run(
            [FFMPEG, "-y", "-ss", f"{ts:.3f}", "-i", str(mp4_path), "-frames:v", "1", "-q:v", "2", str(fp)],
            capture_output=True, timeout=30,
        )
        if fp.exists():
            im = Image.open(fp).convert("RGB")
            im.thumbnail((tw, th), Image.Resampling.LANCZOS)
            r_idx, c_idx = divmod(i, cols)
            sheet.paste(im, (c_idx * tw + (tw - im.width) // 2, r_idx * th + (th - im.height) // 2))
            draw.rectangle([c_idx * tw + 6, r_idx * th + 6, c_idx * tw + 115, r_idx * th + 30], fill=(0, 0, 0))
            draw.text((c_idx * tw + 12, r_idx * th + 12), f"#{i+1} {ts:.2f}s", fill=(255, 230, 0))
    out_sheet = out_dir / "contact_sheet_8f.jpg"
    sheet.save(out_sheet, quality=90)
    return out_sheet


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("source", help="Input animated WebP or MP4")
    ap.add_argument("--out-mp4", required=True)
    ap.add_argument("--probe-dir", required=True)
    args = ap.parse_args()

    src = Path(args.source)
    dest_mp4 = Path(args.out_mp4)
    probe_dir = Path(args.probe_dir)
    probe_dir.mkdir(parents=True, exist_ok=True)

    if src.suffix.lower() == ".webp":
        enc_info = encode_webp_to_mp4(src, dest_mp4)
    else:
        enc_info = normalize_mp4(src, dest_mp4)

    # Probe encoded MP4
    pr = subprocess.run(
        [FFPROBE, "-v", "error", "-show_entries", "format=duration,size:stream=codec_name,width,height,r_frame_rate", "-of", "json", str(dest_mp4)],
        capture_output=True, text=True, timeout=30,
    )
    probe_json = json.loads(pr.stdout) if pr.returncode == 0 and pr.stdout.strip() else {}

    # Try LunarXuan probe_video.py first
    lunar_ok = False
    lunar_out = ""
    if PROBE_SCRIPT.exists():
        env = os.environ.copy()
        ffbin = str(Path(FFMPEG).parent)
        env["PATH"] = f"{ffbin};{env.get('PATH', '')}"
        lp = subprocess.run(
            [sys.executable, str(PROBE_SCRIPT), str(dest_mp4), "--output-dir", str(probe_dir), "--contact-sheet"],
            capture_output=True, text=True, encoding="utf-8", errors="replace", env=env, timeout=180,
        )
        lunar_ok = lp.returncode == 0
        lunar_out = (lp.stdout + "\n" + lp.stderr)[-800:]

    fallback_sheet = build_fallback_contact_sheet(dest_mp4, probe_dir, count=8)
    result = {
        "source": str(src),
        "out_mp4": str(dest_mp4),
        "encode_info": enc_info,
        "ffprobe": probe_json,
        "lunar_probe_ok": lunar_ok,
        "lunar_probe_tail": lunar_out.strip(),
        "fallback_contact_sheet": str(fallback_sheet),
        "probe_files": sorted(str(p) for p in probe_dir.glob("*") if p.is_file()),
    }
    (probe_dir / "prepare_summary.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
