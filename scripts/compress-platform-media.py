#!/usr/bin/env python3
r"""
将 frontend/public/ 下的媒体目录压缩并暂存至 release/media-stage/，不修改任何源码文件。
- MP4 (>1MB): H.264 Hero 1280px(S) / Card 960px(M) + `-movflags +faststart`（保留音轨供画廊取消静音）
- MP4 (<=1MB 但 moov 在文件尾): 无损 `-c copy -movflags +faststart` 重封装，确保 Range 秒开
- 静态 JPEG (>100KB) / 静态 WebP (>120KB) / PNG (>150KB): 1920px 压图优化
- 动态 WebP (im.is_animated / n_frames > 1): 严禁经由 Pillow 单帧重写（会丢失动画帧）；
  脚本自动跳过 Pillow 重写并原样拷贝（推荐配合 asset-auditor 的 H.264 MP4 + .poster.webp 方案）
- 全部使用 release/.media-cache/platform-media/ 按源 mtime+size 缓存，二次打包秒过

【线上对象存储 + CDN 同步说明（推荐，0 改动切走静态流量，不删除任何用户媒体）】
  1. 本脚本输出的 release/media-stage/ 可直接增量上传至阿里云 OSS / 腾讯云 COS：
     # 阿里云 ossutil 示例（配合版本前缀与 1 年 immutable 强缓存）
     ossutil cp -r -u release/media-stage/ oss://<bucket>/ \
       --meta "Cache-Control:public, max-age=31536000, immutable"
     # 腾讯云 coscli 示例
     coscli sync release/media-stage/ cos://<bucket>/ \
       --meta "Cache-Control:public, max-age=31536000, immutable"
  2. 构建前端时注入 CDN 域名即可全量切换，且不会打入 dist/：
     .\deploy-hot.ps1 -CdnBase https://cdn.yourdomain.cn
  3. 桶策略建议：私有读 + CDN 回源鉴权（OAC）+ Referer 白名单 + CORS（Expose-Headers: Content-Range, Content-Length, Accept-Ranges）
"""

from __future__ import annotations

import json
import os
import shutil
import struct
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "frontend" / "public"
STAGE_DIR = ROOT / "release" / "media-stage"
CACHE_DIR = ROOT / "release" / ".media-cache" / "platform-media"

MEDIA_DIRS = [
    "homepage-assets",
    "eyecandy-assets",
    "vs-assets",
    "home-showcase",
    "craft-assets",
    "models",
    "brand-logos",
    "skill-covers",
    # 以下两个历史目录当前前端源码已无引用，保留兼容性注释；如需同步可手动取消注释：
    # "glossary-assets",
    # "home-reels",
]

MP4_THRESHOLD = 1 * 1024 * 1024
HERO_VIDEO_NAMES = {
    "frame-escape-gallery.mp4",
    "ac-02-kyoto-bullet-time.mp4",
    "hr-10-indigo-bamboo-spirit.mp4",
    "art-01-crimson-ink-14s.mp4",
    "whip-pan-pizza.mp4",
}
MP4_PROFILE_HERO_S = "h264-1280-crf23-max1600k-g24-aac64k-v4"
MP4_PROFILE_CARD_M = "h264-960-crf25-max850k-g24-aac48k-v4"

JPG_THRESHOLD = 100 * 1024
WEBP_THRESHOLD = 120 * 1024
PNG_THRESHOLD = 150 * 1024
IMG_MAX_SIDE = 1920
IMG_PROFILE = "img-1920-q82-v2"


def fmt_mb(n: int) -> str:
    return f"{n / 1048576:.2f} MB"


def is_cache_fresh(cache_file: Path, meta_file: Path, src_stat: os.stat_result, profile: str) -> bool:
    if not cache_file.exists() or not meta_file.exists():
        return False
    try:
        meta = json.loads(meta_file.read_text("utf-8"))
        return (
            meta.get("size") == src_stat.st_size
            and meta.get("mtime_ns") == src_stat.st_mtime_ns
            and meta.get("profile") == profile
        )
    except Exception:
        return False


def write_cache_meta(meta_file: Path, src_stat: os.stat_result, profile: str) -> None:
    meta_file.write_text(
        json.dumps(
            {
                "size": src_stat.st_size,
                "mtime_ns": src_stat.st_mtime_ns,
                "profile": profile,
            }
        ),
        "utf-8",
    )


def has_audio_stream(src: Path) -> bool:
    try:
        res = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "a",
                "-show_entries",
                "stream=codec_type",
                "-of",
                "csv=p=0",
                str(src),
            ],
            capture_output=True,
            text=True,
            timeout=15,
        )
        return "audio" in res.stdout
    except Exception:
        return False


def encode_one_mp4(rel: Path, src: Path, dst: Path, src_stat: os.stat_result) -> tuple[str, int, int, str]:
    cache_file = CACHE_DIR / rel
    meta_file = cache_file.with_suffix(cache_file.suffix + ".meta.json")
    dst.parent.mkdir(parents=True, exist_ok=True)

    is_hero = src.name in HERO_VIDEO_NAMES
    profile = MP4_PROFILE_HERO_S if is_hero else MP4_PROFILE_CARD_M
    tier_tag = "S" if is_hero else "M"

    if is_cache_fresh(cache_file, meta_file, src_stat, profile):
        chosen = cache_file if cache_file.stat().st_size < src_stat.st_size else src
        shutil.copy2(chosen, dst)
        return (f"[{tier_tag}] {rel}", src_stat.st_size, dst.stat().st_size, "cache")

    cache_file.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = cache_file.with_suffix(".tmp.mp4")

    if is_hero:
        vf = "scale=min(1280\\,iw):-2"
        preset = "slow"
        crf = "23"
        maxrate = "1600k"
        bufsize = "3200k"
        audio_br = "64k"
    else:
        vf = "scale=min(960\\,iw):-2"
        preset = "medium"
        crf = "25"
        maxrate = "850k"
        bufsize = "1700k"
        audio_br = "48k"

    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(src),
        "-vf",
        vf,
        "-c:v",
        "libx264",
        "-preset",
        preset,
        "-crf",
        crf,
        "-maxrate",
        maxrate,
        "-bufsize",
        bufsize,
        "-g",
        "24",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
    ]
    if has_audio_stream(src):
        cmd += ["-c:a", "aac", "-b:a", audio_br]
    else:
        cmd += ["-an"]
    cmd.append(str(tmp_out))

    res = subprocess.run(cmd, capture_output=True)
    if res.returncode == 0 and tmp_out.exists() and tmp_out.stat().st_size > 0:
        tmp_out.replace(cache_file)
        write_cache_meta(meta_file, src_stat, profile)
        chosen = cache_file if cache_file.stat().st_size < src_stat.st_size else src
        shutil.copy2(chosen, dst)
        return (f"[{tier_tag}] {rel}", src_stat.st_size, dst.stat().st_size, "encoded")

    if tmp_out.exists():
        tmp_out.unlink(missing_ok=True)
    shutil.copy2(src, dst)
    return (f"[{tier_tag}] {rel}", src_stat.st_size, dst.stat().st_size, "fallback")


def is_mp4_moov_at_end(src: Path) -> bool:
    """纯 Python O(1) 检测 MP4 顶层 Box，判断 moov 是否位于 mdat 之后（非 faststart）。"""
    try:
        total = src.stat().st_size
        if total < 16:
            return False
        with src.open("rb") as f:
            pos = 0
            moov_pos = None
            mdat_pos = None
            for _ in range(256):
                if pos + 8 > total:
                    break
                f.seek(pos)
                hdr = f.read(8)
                if len(hdr) < 8:
                    break
                sz, typ = struct.unpack(">I4s", hdr)
                if sz == 1:
                    ext_hdr = f.read(8)
                    if len(ext_hdr) < 8:
                        break
                    sz = struct.unpack(">Q", ext_hdr)[0]
                elif sz == 0:
                    sz = total - pos
                if sz < 8:
                    break
                if typ == b"moov" and moov_pos is None:
                    moov_pos = pos
                elif typ == b"mdat" and mdat_pos is None:
                    mdat_pos = pos
                if moov_pos is not None and mdat_pos is not None:
                    break
                pos += sz
            return moov_pos is not None and mdat_pos is not None and moov_pos > mdat_pos
    except Exception:
        return False


def remux_faststart_mp4(rel: Path, src: Path, dst: Path, src_stat: os.stat_result) -> tuple[str, int, int, str]:
    """对 <= MP4_THRESHOLD 但 moov 在文件尾的 MP4 执行无损 faststart 重封装。"""
    cache_file = CACHE_DIR / rel
    meta_file = cache_file.with_suffix(cache_file.suffix + ".meta.json")
    dst.parent.mkdir(parents=True, exist_ok=True)
    profile = "mp4-copy-faststart-v1"

    if is_cache_fresh(cache_file, meta_file, src_stat, profile):
        shutil.copy2(cache_file, dst)
        return (f"[FS] {rel}", src_stat.st_size, dst.stat().st_size, "cache")

    cache_file.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = cache_file.with_suffix(".tmp.mp4")
    res = subprocess.run(
        ["ffmpeg", "-y", "-i", str(src), "-c", "copy", "-movflags", "+faststart", str(tmp_out)],
        capture_output=True,
    )
    if res.returncode == 0 and tmp_out.exists() and tmp_out.stat().st_size > 0 and not is_mp4_moov_at_end(tmp_out):
        tmp_out.replace(cache_file)
        write_cache_meta(meta_file, src_stat, profile)
        shutil.copy2(cache_file, dst)
        return (f"[FS] {rel}", src_stat.st_size, dst.stat().st_size, "encoded")

    if tmp_out.exists():
        tmp_out.unlink(missing_ok=True)
    shutil.copy2(src, dst)
    return (f"[FS] {rel}", src_stat.st_size, dst.stat().st_size, "fallback")


def encode_one_img(rel: Path, src: Path, dst: Path, src_stat: os.stat_result) -> tuple[str, int, int, str]:
    cache_file = CACHE_DIR / rel
    meta_file = cache_file.with_suffix(cache_file.suffix + ".meta.json")
    dst.parent.mkdir(parents=True, exist_ok=True)

    ext = src.suffix.lower()
    # 先快速检查动态 WebP：绝不用 Pillow 重写（Pillow 默认单帧保存会摧毁全部动画帧）
    if ext == ".webp":
        try:
            with Image.open(src) as probe_im:
                if getattr(probe_im, "is_animated", False) or getattr(probe_im, "n_frames", 1) > 1:
                    shutil.copy2(src, dst)
                    return (str(rel), src_stat.st_size, src_stat.st_size, "animated-skip")
        except Exception:
            shutil.copy2(src, dst)
            return (str(rel), src_stat.st_size, src_stat.st_size, "fallback")

    if is_cache_fresh(cache_file, meta_file, src_stat, IMG_PROFILE):
        chosen = cache_file if cache_file.stat().st_size < src_stat.st_size else src
        shutil.copy2(chosen, dst)
        return (str(rel), src_stat.st_size, dst.stat().st_size, "cache")

    cache_file.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = cache_file.with_suffix(f".tmp{ext}")
    try:
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im)
            if max(im.width, im.height) > IMG_MAX_SIDE:
                im.thumbnail((IMG_MAX_SIDE, IMG_MAX_SIDE), Image.Resampling.LANCZOS)
            if ext in (".jpg", ".jpeg"):
                if im.mode != "RGB":
                    im = im.convert("RGB")
                im.save(tmp_out, format="JPEG", quality=82, optimize=True, progressive=True)
            elif ext == ".webp":
                if im.mode not in ("RGB", "RGBA"):
                    im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
                im.save(tmp_out, format="WEBP", quality=82, method=4)
            elif ext == ".png":
                im.save(tmp_out, format="PNG", optimize=True)
        if tmp_out.exists() and tmp_out.stat().st_size > 0:
            tmp_out.replace(cache_file)
            write_cache_meta(meta_file, src_stat, IMG_PROFILE)
            chosen = cache_file if cache_file.stat().st_size < src_stat.st_size else src
            shutil.copy2(chosen, dst)
            return (str(rel), src_stat.st_size, dst.stat().st_size, "encoded")
    except Exception:
        if tmp_out.exists():
            tmp_out.unlink(missing_ok=True)

    shutil.copy2(src, dst)
    return (str(rel), src_stat.st_size, dst.stat().st_size, "fallback")


def main() -> None:
    if not shutil.which("ffmpeg"):
        print("[错误] 未检测到 ffmpeg，无法压缩视频。", file=sys.stderr)
        sys.exit(1)

    if STAGE_DIR.exists():
        shutil.rmtree(STAGE_DIR)
    STAGE_DIR.mkdir(parents=True, exist_ok=True)

    mp4_jobs: list[tuple[Path, Path, Path, os.stat_result]] = []
    mp4_faststart_jobs: list[tuple[Path, Path, Path, os.stat_result]] = []
    img_jobs: list[tuple[Path, Path, Path, os.stat_result]] = []
    raw_bytes = 0
    out_bytes = 0
    raw_img_bytes = 0
    out_img_bytes = 0
    copied_count = 0

    for dname in MEDIA_DIRS:
        src_root = PUBLIC_DIR / dname
        if not src_root.exists():
            continue
        for src in src_root.rglob("*"):
            if not src.is_file():
                continue
            rel = src.relative_to(PUBLIC_DIR)
            dst = STAGE_DIR / rel
            st = src.stat()
            ext = src.suffix.lower()
            if ext == ".mp4" and st.st_size > MP4_THRESHOLD:
                mp4_jobs.append((rel, src, dst, st))
            elif ext == ".mp4" and is_mp4_moov_at_end(src):
                mp4_faststart_jobs.append((rel, src, dst, st))
            elif (
                (ext in (".jpg", ".jpeg") and st.st_size > JPG_THRESHOLD)
                or (ext == ".webp" and st.st_size > WEBP_THRESHOLD)
                or (ext == ".png" and st.st_size > PNG_THRESHOLD)
            ):
                img_jobs.append((rel, src, dst, st))
            else:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
                raw_bytes += st.st_size
                out_bytes += st.st_size
                if ext in (".jpg", ".jpeg", ".webp", ".png"):
                    raw_img_bytes += st.st_size
                    out_img_bytes += st.st_size
                copied_count += 1

    print(f"已直拷小文件: {copied_count} 个 ({fmt_mb(raw_bytes)})")
    print(f"待处理 >1MB MP4: {len(mp4_jobs)} 段 | 无损 faststart 重封装: {len(mp4_faststart_jobs)} 段 | 待优化大图: {len(img_jobs)} 张")

    img_enc = img_cache = img_fb = img_anim_skip = 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(encode_one_img, *job) for job in img_jobs]
        for fut in as_completed(futs):
            _, before, after, status = fut.result()
            raw_bytes += before
            out_bytes += after
            raw_img_bytes += before
            out_img_bytes += after
            if status == "encoded":
                img_enc += 1
            elif status == "cache":
                img_cache += 1
            elif status == "animated-skip":
                img_anim_skip += 1
            else:
                img_fb += 1

    vid_enc = vid_cache = vid_fb = 0
    with ThreadPoolExecutor(max_workers=3) as pool:
        futs = [pool.submit(encode_one_mp4, *job) for job in mp4_jobs]
        futs += [pool.submit(remux_faststart_mp4, *job) for job in mp4_faststart_jobs]
        for fut in as_completed(futs):
            rel_s, before, after, status = fut.result()
            raw_bytes += before
            out_bytes += after
            if status == "encoded":
                vid_enc += 1
                print(f"  [视频] {rel_s}: {fmt_mb(before)} -> {fmt_mb(after)}")
            elif status == "cache":
                vid_cache += 1
            else:
                vid_fb += 1

    saved = raw_bytes - out_bytes
    pct = (saved / raw_bytes * 100) if raw_bytes else 0.0
    img_saved = raw_img_bytes - out_img_bytes
    img_pct = (img_saved / raw_img_bytes * 100) if raw_img_bytes else 0.0
    print("\n=== 平台媒体压缩暂存完成 ===")
    print(f"输出目录: {STAGE_DIR.relative_to(ROOT)}")
    print(f"图像统计: 新优化 {img_enc} | 缓存命中 {img_cache} | 动态WebP跳过保留 {img_anim_skip} | 回退 {img_fb}")
    print(f"图像体积: {fmt_mb(raw_img_bytes)} -> {fmt_mb(out_img_bytes)} (节省 {fmt_mb(img_saved)}, {img_pct:.1f}%)")
    print(f"MP4 统计: 新编码 {vid_enc} | 缓存命中 {vid_cache} | 回退 {vid_fb}")
    print(f"总体积:   {fmt_mb(raw_bytes)} -> {fmt_mb(out_bytes)} (节省 {fmt_mb(saved)}, {pct:.1f}%)")


if __name__ == "__main__":
    main()
