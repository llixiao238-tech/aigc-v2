#!/usr/bin/env node
/**
 * flow 落地页精简打包、多格式图像压缩、LQIP 零加载感注入脚本（安全只读源目录，输出到 release/landing/）
 *
 * 用法：
 *   1. 仅审计引用与体积（不写入磁盘）：
 *      node scripts/audit-and-pack-landing.mjs --dry-run
 *   2. 精简复制到 release/landing/（自动剔除未引用草稿）：
 *      node scripts/audit-and-pack-landing.mjs
 *   3. 生产打包（压制 MP4 + 全图 1280px WebP/渐进 JPEG + 内联 24px LQIP + 视频延后 + 首屏预加载）：
 *      node scripts/audit-and-pack-landing.mjs --compress --compress-images --strip-google-fonts --asset-base /landing --entry-url /home
 *   4. 发布到国内对象存储 CDN 时重写资源前缀（仅改发布包，不动源码）：
 *      node scripts/audit-and-pack-landing.mjs --compress --compress-images --strip-google-fonts --cdn-base https://cdn.yourdomain.cn/landing --entry-url /home
 */

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const PROTO_DIR = path.join(ROOT, 'docs', 'prototypes')
const ASSETS_DIR = path.join(PROTO_DIR, 'assets')
const OUT_DIR = path.join(ROOT, 'release', 'landing')
const CACHE_DIR = path.join(ROOT, 'release', '.media-cache', 'landing')

const HTML_FILES = [
  'voice-paradigm-prototype.html',
  'paradigm-flow-prototype.html',
]

const DIR_ALIASES = {
  P2_DIR: 'assets/voice-paradigm-p2',
  P3_DIR: 'assets/voice-paradigm-p3',
}

// 第一章首屏最先进入视野的关键图像（注入 <link rel="preload" fetchpriority="high">）
const HERO_PRELOAD_BASENAMES = [
  'A1_house_composition',
  'D1_1_hopper_night',
  'D1_2_cel_anime',
  'D1_3_fanho_bw',
  'F_final_draft_shot01',
]

const args = process.argv.slice(2)
const isDryRun = args.includes('--dry-run')
const shouldCompress = args.includes('--compress')
const shouldCompressImages = args.includes('--compress-images')
const stripGoogleFonts = args.includes('--strip-google-fonts')
const enableZeroLoading = args.includes('--zero-loading') || shouldCompressImages

function getFlagValue(flag) {
  const idx = args.indexOf(flag)
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : null
}

const cdnBaseRaw = getFlagValue('--cdn-base')
const assetBaseRaw = getFlagValue('--asset-base')
const entryUrl = getFlagValue('--entry-url')

const cdnBase = cdnBaseRaw ? cdnBaseRaw.replace(/\/+$/, '') : null
const assetBase = assetBaseRaw ? assetBaseRaw.replace(/\/+$/, '') : null
const effectiveAssetBase = cdnBase || assetBase

const fmtMB = (bytes) => `${(bytes / 1048576).toFixed(2)} MB`

function walkFiles(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkFiles(full))
    else out.push(full)
  }
  return out
}

function collectReferencedAssetsForText(rawTxt) {
  const refs = new Set()
  let txt = rawTxt
  for (const [alias, dir] of Object.entries(DIR_ALIASES)) {
    txt = txt.replaceAll(`\${${alias}}`, dir)
  }
  const staticRe = /assets\/[A-Za-z0-9_\/.\-]+/g
  let m
  while ((m = staticRe.exec(txt)) !== null) {
    const clean = m[0].replace(/['"),;]+$/, '')
    if (/\.(png|jpg|jpeg|webp|svg|mp4|webm)$/i.test(clean)) {
      refs.add(clean)
    }
  }
  if (txt.includes('assets/paradigm-flow/pika-raw/${item.file}')) {
    const fileRe = /file\s*:\s*['"]([A-Za-z0-9_.\-]+\.(?:webp|png|jpg|jpeg))['"]/gi
    let fm
    while ((fm = fileRe.exec(txt)) !== null) {
      const candidate = `assets/paradigm-flow/pika-raw/${fm[1]}`
      if (fs.existsSync(path.join(PROTO_DIR, candidate))) {
        refs.add(candidate)
      }
    }
  }
  return refs
}

function collectReferencedAssets() {
  const refs = new Set()
  for (const file of HTML_FILES) {
    const txt = fs.readFileSync(path.join(PROTO_DIR, file), 'utf8')
    for (const r of collectReferencedAssetsForText(txt)) refs.add(r)
  }
  return [...refs].sort()
}

function hasFfmpeg() {
  return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0
}

function hasPillow() {
  return spawnSync('python', ['-c', 'import PIL.Image'], { stdio: 'ignore' }).status === 0
}

function cachePathFor(rel, extOverride = null) {
  const parsed = path.posix.parse(rel)
  const name = extOverride ? `${parsed.name}${extOverride}` : parsed.base
  return path.join(CACHE_DIR, parsed.dir, name)
}

function cacheMetaPath(cacheFile) {
  return `${cacheFile}.meta.json`
}

function isCacheFresh(cacheFile, srcStat, profile) {
  const metaFile = cacheMetaPath(cacheFile)
  if (!fs.existsSync(cacheFile) || !fs.existsSync(metaFile)) return false
  try {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'))
    return (
      meta.size === srcStat.size &&
      meta.mtimeMs === Math.floor(srcStat.mtimeMs) &&
      meta.profile === profile
    )
  } catch {
    return false
  }
}

function writeCacheMeta(cacheFile, srcStat, profile) {
  fs.writeFileSync(
    cacheMetaPath(cacheFile),
    JSON.stringify({ size: srcStat.size, mtimeMs: Math.floor(srcStat.mtimeMs), profile }),
    'utf8',
  )
}

function optimizeImagesWithPillow(jobs) {
  if (jobs.length === 0) return { okMap: new Map(), failed: 0 }
  const script = `
import json, sys
from PIL import Image, ImageOps

jobs = json.loads(sys.stdin.read())
ok = []
fail = 0
for job in jobs:
    try:
        with Image.open(job["src"]) as im:
            im = ImageOps.exif_transpose(im)
            max_side = job["maxSide"]
            if max(im.width, im.height) > max_side:
                im.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
            fmt = job["fmt"]
            q = job.get("quality", 82)
            if fmt == "WEBP":
                if im.mode not in ("RGB", "RGBA"):
                    im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
                im.save(job["dst"], format="WEBP", quality=q, method=4)
            elif fmt == "JPEG":
                if im.mode != "RGB":
                    im = im.convert("RGB")
                im.save(job["dst"], format="JPEG", quality=q, optimize=True, progressive=True)
        ok.append(job["rel"])
    except Exception as e:
        fail += 1
        print(f"IMG_ERR {job['rel']}: {e}", file=sys.stderr)
print(json.dumps({"ok": ok, "fail": fail}))
`
  const res = spawnSync('python', ['-c', script], {
    input: JSON.stringify(jobs),
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  if (res.status !== 0) {
    console.warn(`[提示] Pillow 批量优化图片失败，回退原图: ${res.stderr}`)
    return { okMap: new Map(), failed: jobs.length }
  }
  try {
    const parsed = JSON.parse(res.stdout.trim().split('\n').pop())
    const okSet = new Set(parsed.ok || [])
    const okMap = new Map()
    for (const job of jobs) {
      if (okSet.has(job.rel)) okMap.set(job.rel, job)
    }
    return { okMap, failed: parsed.fail || 0 }
  } catch {
    return { okMap: new Map(), failed: jobs.length }
  }
}

function generateLqipMapWithPillow(items) {
  if (items.length === 0) return {}
  const script = `
import base64, io, json, sys
from PIL import Image, ImageOps

items = json.loads(sys.stdin.read())
out = {}
for it in items:
    try:
        with Image.open(it["src"]) as im:
            im = ImageOps.exif_transpose(im)
            im.thumbnail((24, 24), Image.Resampling.LANCZOS)
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
            buf = io.BytesIO()
            im.save(buf, format="WEBP", quality=45, method=4)
            out[it["rel"]] = "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception as e:
        print(f"LQIP_ERR {it['rel']}: {e}", file=sys.stderr)
print(json.dumps(out))
`
  const res = spawnSync('python', ['-c', script], {
    input: JSON.stringify(items),
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  if (res.status !== 0) {
    console.warn(`[提示] LQIP 生成失败，跳过内联占位: ${res.stderr}`)
    return {}
  }
  try {
    return JSON.parse(res.stdout.trim().split('\n').pop())
  } catch {
    return {}
  }
}

function rewriteGoogleFonts(html) {
  return html
    .replace(/<link[^>]+href=["']https:\/\/fonts\.googleapis\.com[^"']*["'][^>]*>\s*/gi, '')
    .replace(/<link[^>]+href=["']https:\/\/fonts\.gstatic\.com[^"']*["'][^>]*>\s*/gi, '')
}

function buildVisitorTrackerScript() {
  return `<script id="flow-visitor-tracker">
(function () {
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  if (window.self !== window.top && location.search.indexOf('embedded=1') >= 0) return;
  function randId(p) {
    return p + '_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-5);
  }
  function getStore(st, key, prefix) {
    try {
      var v = st.getItem(key);
      if (!v) { v = randId(prefix); st.setItem(key, v); }
      return v;
    } catch (_) {
      return randId(prefix);
    }
  }
  try {
    var payload = JSON.stringify({
      visitorId: getStore(window.localStorage, 'flow_vid', 'v'),
      sessionId: getStore(window.sessionStorage, 'flow_sid', 's'),
      page: location.pathname || '/',
      title: (document.title || 'flow 落地页').slice(0, 120),
      referrer: (document.referrer || '').slice(0, 500),
      screen: window.screen ? (window.screen.width + 'x' + window.screen.height) : ''
    });
    if (navigator.sendBeacon) {
      var blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
      navigator.sendBeacon('/api/visit', blob);
    } else if (window.fetch) {
      fetch('/api/visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
        credentials: 'same-origin'
      }).catch(function () {});
    }
  } catch (_) {}
})();
</script>\n`
}

function buildLqipStyle() {
  return `<style id="flow-lqip-style">
img[data-lqip-state="loading"] {
  background-repeat: no-repeat;
  background-size: cover;
  background-position: center;
  filter: blur(8px);
  transition: filter 160ms ease-out;
}
img[data-lqip-state="ready"] {
  filter: none;
  transition: filter 160ms ease-out;
}
@media (prefers-reduced-motion: reduce) {
  img[data-lqip-state="loading"],
  img[data-lqip-state="ready"] {
    filter: none !important;
    transition: none !important;
  }
}
</style>\n`
}

function buildLqipRuntime(lqipSubset) {
  const json = JSON.stringify(lqipSubset).replaceAll('<', '\\u003c')
  return `<script id="flow-lqip-runtime">
(function () {
  var MAP = ${json};
  function lookup(url) {
    if (!url) return '';
    if (MAP[url]) return MAP[url];
    try {
      var u = new URL(url, window.location.href);
      if (MAP[u.pathname]) return MAP[u.pathname];
    } catch (_) {}
    return '';
  }
  function clearState(img) {
    img.setAttribute('data-lqip-state', 'ready');
    setTimeout(function () {
      if (img.getAttribute('data-lqip-state') === 'ready') {
        img.style.backgroundImage = '';
      }
    }, 320);
  }
  function hydrateImg(img) {
    if (!img || img.tagName !== 'IMG') return;
    var src = img.getAttribute('src');
    if (!src || src.indexOf('data:') === 0) return;
    if (img.getAttribute('data-lqip-src') === src) return;
    var lqip = lookup(src);
    if (!lqip) return;
    img.setAttribute('data-lqip-src', src);
    img.decoding = 'async';
    if (img.complete && img.naturalWidth > 0) {
      img.setAttribute('data-lqip-state', 'ready');
      return;
    }
    img.style.backgroundImage = 'url("' + lqip + '")';
    img.style.backgroundSize = 'cover';
    img.style.backgroundPosition = 'center';
    img.setAttribute('data-lqip-state', 'loading');
    var done = function () {
      if (img.getAttribute('data-lqip-src') !== src) return;
      clearState(img);
    };
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', function () { clearState(img); }, { once: true });
  }
  function hydratePoster(vid) {
    if (!vid || vid.tagName !== 'VIDEO') return;
    var poster = vid.getAttribute('poster');
    if (!poster || poster.indexOf('data:') === 0) return;
    var lqip = lookup(poster);
    if (lqip && !vid.style.backgroundImage) {
      vid.style.backgroundImage = 'url("' + lqip + '")';
      vid.style.backgroundSize = 'cover';
      vid.style.backgroundPosition = 'center';
    }
  }
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    var imgs = root.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) hydrateImg(imgs[i]);
    var vids = root.querySelectorAll('video[poster]');
    for (var j = 0; j < vids.length; j++) hydratePoster(vids[j]);
  }
  scan(document);
  if (typeof MutationObserver === 'function') {
    var mo = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        if (m.type === 'attributes') {
          if (m.target.tagName === 'IMG') hydrateImg(m.target);
          else if (m.target.tagName === 'VIDEO') hydratePoster(m.target);
        } else if (m.addedNodes) {
          for (var k = 0; k < m.addedNodes.length; k++) {
            var n = m.addedNodes[k];
            if (!n || n.nodeType !== 1) continue;
            if (n.tagName === 'IMG') hydrateImg(n);
            else if (n.tagName === 'VIDEO') hydratePoster(n);
            else scan(n);
          }
        }
      }
    });
    mo.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'poster'],
    });
  }
})();
</script>\n`
}

function main() {
  const referenced = collectReferencedAssets()
  const missing = referenced.filter((rel) => !fs.existsSync(path.join(PROTO_DIR, rel)))

  const allFiles = walkFiles(ASSETS_DIR)
  const refSet = new Set(referenced)

  let refBytes = 0
  let unrefBytes = 0
  const refVideos = []
  const refImages = []
  const unrefFiles = []

  for (const full of allFiles) {
    const rel = path.relative(PROTO_DIR, full).replace(/\\/g, '/')
    const size = fs.statSync(full).size
    if (refSet.has(rel)) {
      refBytes += size
      if (rel.toLowerCase().endsWith('.mp4')) refVideos.push({ rel, size })
      else if (/\.(png|jpg|jpeg|webp)$/i.test(rel)) refImages.push({ rel, size })
    } else {
      unrefBytes += size
      unrefFiles.push({ rel, size })
    }
  }

  console.log('=== flow 落地页资产审计报告 ===')
  console.log(`实际引用: ${referenced.length} 个文件  | ${fmtMB(refBytes)}`)
  console.log(`未引用草稿: ${unrefFiles.length} 个文件 | ${fmtMB(unrefBytes)}（打包时自动跳过）`)
  console.log(`缺失引用: ${missing.length} 个`, missing.length ? missing : '')
  console.log(`其中视频: ${refVideos.length} 段 | ${fmtMB(refVideos.reduce((s, x) => s + x.size, 0))}`)
  console.log(`其中位图: ${refImages.length} 张 | ${fmtMB(refImages.reduce((s, x) => s + x.size, 0))}`)

  if (missing.length > 0) {
    console.error('\n[警告] 存在缺失资产引用，请先排查上述路径。')
  }

  if (isDryRun) {
    console.log('\n[dry-run] 未写入任何文件。去掉 --dry-run 即可打包至 release/landing/。')
    return
  }

  fs.rmSync(OUT_DIR, { recursive: true, force: true })
  fs.mkdirSync(OUT_DIR, { recursive: true })

  const ffmpegAvailable = shouldCompress ? hasFfmpeg() : false
  if (shouldCompress && !ffmpegAvailable) {
    console.warn('\n[提示] 本机未检测到 ffmpeg，已先按原视频复制。')
  }
  const pillowAvailable = shouldCompressImages ? hasPillow() : false
  if (shouldCompressImages && !pillowAvailable) {
    console.warn('\n[提示] 本机未检测到 Python Pillow，跳过图像压缩与 LQIP。')
  }

  const MP4_PROFILE_P2_SMALL = 'h264-640-24fps-crf30-max240k-v2'
  const MP4_PROFILE_HERO_S = 'h264-1280-srcfps-crf23-max1600k-g24-v4'
  const MP4_PROFILE_DEFAULT = 'h264-1280-srcfps-crf23-max1600k-g24-v4'
  const P2_HERO_BASENAMES = new Set(['V03_OLD_seedance.mp4', 'V03_NEW_seedance_v2v_v2.mp4'])
  const IMG_PROFILE_MAIN = 'img-opt-1920-q82-v3'
  const IMG_PROFILE_SWATCH = 'img-opt-480-q74-v4'
  const MAX_SIDE_MAIN = 1920
  const MAX_SIDE_SWATCH = 480
  const SWATCH_RE = /S[1-4]_swatch_/i

  const optimizedMap = new Map() // original rel -> { newRel, cached }
  const pendingImgJobs = []
  let imgCacheHits = 0

  if (pillowAvailable) {
    for (const rel of referenced) {
      if (!/\.(png|jpg|jpeg|webp)$/i.test(rel)) continue
      const src = path.join(PROTO_DIR, rel)
      const stat = fs.statSync(src)
      const lower = rel.toLowerCase()

      let newRel = rel
      let fmt = null
      if (lower.endsWith('.png') && stat.size > 100 * 1024) {
        newRel = rel.replace(/\.png$/i, '.webp')
        fmt = 'WEBP'
      } else if ((lower.endsWith('.jpg') || lower.endsWith('.jpeg')) && stat.size > 80 * 1024) {
        fmt = 'JPEG'
      } else if (lower.endsWith('.webp') && stat.size > 100 * 1024) {
        fmt = 'WEBP'
      } else {
        continue
      }

      const isSwatch = SWATCH_RE.test(rel)
      const imgProfile = isSwatch ? IMG_PROFILE_SWATCH : IMG_PROFILE_MAIN
      const maxSide = isSwatch ? MAX_SIDE_SWATCH : MAX_SIDE_MAIN
      const quality = isSwatch ? 74 : 82
      const extOverride = fmt === 'WEBP' ? '.opt.webp' : '.opt.jpg'
      const cached = cachePathFor(rel, extOverride)
      if (isCacheFresh(cached, stat, imgProfile)) {
        optimizedMap.set(rel, { newRel, cached })
        imgCacheHits++
      } else {
        fs.mkdirSync(path.dirname(cached), { recursive: true })
        pendingImgJobs.push({ rel, newRel, src, dst: cached, stat, fmt, maxSide, quality, imgProfile })
      }
    }

    if (pendingImgJobs.length > 0) {
      console.log(`正在压缩优化图像 (主图1920px q=82 / 小色卡480px q=74): ${pendingImgJobs.length} 张（缓存命中 ${imgCacheHits} 张）...`)
      const { okMap } = optimizeImagesWithPillow(pendingImgJobs)
      for (const [rel, job] of okMap.entries()) {
        writeCacheMeta(job.dst, job.stat, job.imgProfile)
        optimizedMap.set(rel, { newRel: job.newRel, cached: job.dst })
      }
    } else if (imgCacheHits > 0) {
      console.log(`图像优化全部命中缓存: ${imgCacheHits} 张`)
    }
  }

  let outBytes = 0
  let outImgBytes = 0
  let outVidBytes = 0
  let videoCacheHits = 0
  let videoEncoded = 0
  const finalAssetRels = new Set()
  const relRenameMap = new Map() // oldRel -> finalRel (only when renamed & smaller)
  const packedRasterItems = [] // { rel, src: outPath }

  for (const rel of referenced) {
    const src = path.join(PROTO_DIR, rel)
    const stat = fs.statSync(src)
    let chosenRel = rel
    let chosenSrc = src
    let chosenSize = stat.size

    if (optimizedMap.has(rel)) {
      const { newRel, cached } = optimizedMap.get(rel)
      const optSize = fs.statSync(cached).size
      if (optSize < stat.size) {
        chosenRel = newRel
        chosenSrc = cached
        chosenSize = optSize
        if (newRel !== rel) relRenameMap.set(rel, newRel)
      }
    }

    const dst = path.join(OUT_DIR, chosenRel)
    fs.mkdirSync(path.dirname(dst), { recursive: true })

    if (ffmpegAvailable && rel.toLowerCase().endsWith('.mp4')) {
      const baseName = path.posix.basename(rel)
      const isP2 = rel.includes('voice-paradigm-p2/')
      const isP3 = rel.includes('voice-paradigm-p3/')
      const isSTier = isP3 || (isP2 && P2_HERO_BASENAMES.has(baseName))
      const isP2Small = isP2 && !isSTier
      const mp4Profile = isSTier ? MP4_PROFILE_HERO_S : (isP2Small ? MP4_PROFILE_P2_SMALL : MP4_PROFILE_DEFAULT)
      const vf = isP2Small ? 'scale=min(640\\,iw):-2,fps=24' : 'scale=min(1280\\,iw):-2'
      const preset = isSTier ? 'slow' : 'medium'
      const crf = isSTier ? '23' : (isP2Small ? '30' : '23')
      const maxrate = isSTier ? '1600k' : (isP2Small ? '240k' : '1600k')
      const bufsize = isSTier ? '3200k' : (isP2Small ? '480k' : '3200k')
      const gop = isP2Small ? '48' : '24'
      const tierLabel = isSTier ? 'S档均衡高清720p/1.6M/g24' : (isP2Small ? 'P2矩阵640p/240k' : '默认720p/1.6M')

      const cached = cachePathFor(rel)
      if (isCacheFresh(cached, stat, mp4Profile)) {
        fs.copyFileSync(cached, dst)
        videoCacheHits++
      } else {
        fs.mkdirSync(path.dirname(cached), { recursive: true })
        console.log(`正在压制 MP4 (${tierLabel}): ${rel} (${fmtMB(stat.size)})...`)
        const res = spawnSync(
          'ffmpeg',
          [
            '-y',
            '-i', src,
            '-vf', vf,
            '-c:v', 'libx264',
            '-preset', preset,
            '-crf', crf,
            '-maxrate', maxrate,
            '-bufsize', bufsize,
            '-g', gop,
            '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart',
            '-an',
            cached,
          ],
          { stdio: 'pipe' },
        )
        if (res.status === 0 && fs.existsSync(cached)) {
          writeCacheMeta(cached, stat, mp4Profile)
          fs.copyFileSync(cached, dst)
          videoEncoded++
        } else {
          console.warn(`[转码失败，回退原文件] ${rel}`)
          fs.copyFileSync(src, dst)
        }
      }
      if (fs.statSync(dst).size >= stat.size) {
        fs.copyFileSync(src, dst)
      }
      chosenSize = fs.statSync(dst).size
      outVidBytes += chosenSize
    } else {
      fs.copyFileSync(chosenSrc, dst)
      chosenSize = fs.statSync(dst).size
      if (/\.(png|jpg|jpeg|webp)$/i.test(chosenRel)) {
        outImgBytes += chosenSize
        packedRasterItems.push({ rel: chosenRel, src: dst })
      }
    }

    outBytes += chosenSize
    finalAssetRels.add(chosenRel)
  }

  // 生成全部位图的 24px WebP LQIP Base64 字典
  let lqipByRel = {}
  if (enableZeroLoading && pillowAvailable) {
    lqipByRel = generateLqipMapWithPillow(packedRasterItems)
    console.log(`已生成内联 LQIP 模糊占位: ${Object.keys(lqipByRel).length} 张`)
  }

  // 计算每个输出资产的内容短哈希（?v=xxxxxxxx），确保媒体重压/更新后全端立即破除强缓存
  const assetHashMap = new Map() // finalRel -> 8-char sha1
  for (const finalRel of finalAssetRels) {
    const absPath = path.join(OUT_DIR, finalRel)
    const buf = fs.readFileSync(absPath)
    const h = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8)
    assetHashMap.set(finalRel, h)
  }

  // 重写并输出 HTML
  for (const file of HTML_FILES) {
    const rawHtml = fs.readFileSync(path.join(PROTO_DIR, file), 'utf8')
    const fileOrigRefs = collectReferencedAssetsForText(rawHtml)
    let html = rawHtml

    if (stripGoogleFonts) {
      html = rewriteGoogleFonts(html)
    }

    // 重写已改名的 PNG -> WebP
    for (const [oldRel, newRel] of relRenameMap.entries()) {
      html = html.replaceAll(oldRel, newRel)
      for (const [alias, dir] of Object.entries(DIR_ALIASES)) {
        const prefix = `${dir}/`
        if (oldRel.startsWith(prefix)) {
          const oldAlias = `\${${alias}}/${oldRel.slice(prefix.length)}`
          const newAlias = `\${${alias}}/${newRel.slice(prefix.length)}`
          html = html.replaceAll(oldAlias, newAlias)
        }
      }
    }

    // 重写尾章「体验 flow」产品入口
    if (entryUrl && file === 'paradigm-flow-prototype.html') {
      const escapedEntry = entryUrl.replaceAll("'", "\\'")
      html = html.replace(
        /const\s+PLATFORM_URL\s*=\s*['"]voice-paradigm-prototype\.html['"]\s*;/,
        `const PLATFORM_URL = '${escapedEntry}';`,
      )
      html = html.replace(
        /(id="closingLaunchLink"\s+)href="voice-paradigm-prototype\.html"/,
        `$1href="${entryUrl}" target="_top"`,
      )
    }

    // 重写静态资源与嵌入式 iframe 路径前缀
    if (effectiveAssetBase) {
      html = html
        .replaceAll("'assets/", `'${effectiveAssetBase}/assets/`)
        .replaceAll('"assets/', `"${effectiveAssetBase}/assets/`)
        .replaceAll('`assets/', `\`${effectiveAssetBase}/assets/`)
    }
    if (assetBase && file === 'voice-paradigm-prototype.html') {
      html = html.replace(
        'src="paradigm-flow-prototype.html?embedded=1"',
        `data-src="${assetBase}/paradigm-flow-prototype.html?embedded=1"`,
      )
    }

    // 为全部静态与模板引用的位图/视频注入 ?v=<sha1-8>，彻底避免浏览器 7 天磁盘缓存命中旧糊版
    const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const basePrefixRe = effectiveAssetBase ? `${escRe(effectiveAssetBase)}/` : ''
    const verRe = new RegExp(
      `((?:${basePrefixRe}assets|\\$\\{(?:P2_DIR|P3_DIR)\\})\\/[A-Za-z0-9_/.\\-]+\\.(?:png|jpg|jpeg|webp|svg|mp4|webm))(?!\\?v=)`,
      'gi',
    )
    html = html.replace(verRe, (match) => {
      let normRel = match
      if (effectiveAssetBase && normRel.startsWith(`${effectiveAssetBase}/`)) {
        normRel = normRel.slice(effectiveAssetBase.length + 1)
      }
      for (const [alias, dir] of Object.entries(DIR_ALIASES)) {
        normRel = normRel.replace(`\${${alias}}/`, `${dir}/`)
      }
      const h = assetHashMap.get(normRel)
      return h ? `${match}?v=${h}` : match
    })

    // 零加载感注入：隐藏章节视频 preload="none" + 首屏高优先级 preload + 内联 LQIP 运行时
    if (enableZeroLoading) {
      if (file === 'voice-paradigm-prototype.html') {
        html = html.replace(
          /(id="p3FullVideo"[^>]*?)preload="metadata"/,
          '$1preload="none"',
        )
        html = html.replace(
          /(id="p3WebcamVideo"[^>]*?)preload="metadata"/,
          '$1preload="none"',
        )
        const preloadLinks = []
        for (const base of HERO_PRELOAD_BASENAMES) {
          const matchRel = [...finalAssetRels].find((r) => path.posix.parse(r).name === base && /\.(webp|jpg|jpeg|png)$/i.test(r))
          if (matchRel) {
            const hrefBase = effectiveAssetBase ? `${effectiveAssetBase}/${matchRel}` : matchRel
            const h = assetHashMap.get(matchRel)
            const href = h ? `${hrefBase}?v=${h}` : hrefBase
            preloadLinks.push(`<link rel="preload" as="image" fetchpriority="high" href="${href}" />`)
          }
        }
        if (preloadLinks.length > 0) {
          html = html.replace('</head>', `${preloadLinks.join('\n')}\n</head>`)
        }
      }

      // 构建当前 HTML 专属的小体积 LQIP 映射
      const subset = {}
      for (const origRel of fileOrigRefs) {
        const finalRel = relRenameMap.get(origRel) || origRel
        if (lqipByRel[finalRel]) {
          const key = effectiveAssetBase ? `${effectiveAssetBase}/${finalRel}` : finalRel
          subset[key] = lqipByRel[finalRel]
        }
      }
      html = html.replace('</head>', `${buildLqipStyle()}</head>`)
      const tracker = file === 'voice-paradigm-prototype.html' ? buildVisitorTrackerScript() : ''
      html = html.replace('</body>', `${buildLqipRuntime(subset)}${tracker}</body>`)
    }

    fs.writeFileSync(path.join(OUT_DIR, file), html, 'utf8')
  }

  fs.copyFileSync(
    path.join(OUT_DIR, 'voice-paradigm-prototype.html'),
    path.join(OUT_DIR, 'index.html'),
  )

  // 自检：确认输出 HTML 中所有 assets/ 引用均存在
  const verifyMissing = []
  for (const file of ['index.html', ...HTML_FILES]) {
    let txt = fs.readFileSync(path.join(OUT_DIR, file), 'utf8')
    if (effectiveAssetBase) {
      for (const [alias, dir] of Object.entries(DIR_ALIASES)) {
        txt = txt.replaceAll(`\${${alias}}`, `${effectiveAssetBase}/${dir}`)
      }
      const prefixEsc = effectiveAssetBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const re = new RegExp(`${prefixEsc}/(assets/[A-Za-z0-9_/.\\-]+)`, 'g')
      let m
      while ((m = re.exec(txt)) !== null) {
        const clean = m[1].replace(/['"),;]+$/, '')
        if (/\.(png|jpg|jpeg|webp|svg|mp4|webm)$/i.test(clean) && !finalAssetRels.has(clean)) {
          verifyMissing.push(`${file}: ${clean}`)
        }
      }
    } else {
      for (const [alias, dir] of Object.entries(DIR_ALIASES)) {
        txt = txt.replaceAll(`\${${alias}}`, dir)
      }
      const re = /assets\/[A-Za-z0-9_\/.\-]+/g
      let m
      while ((m = re.exec(txt)) !== null) {
        const clean = m[0].replace(/['"),;]+$/, '')
        if (/\.(png|jpg|jpeg|webp|svg|mp4|webm)$/i.test(clean) && !finalAssetRels.has(clean)) {
          verifyMissing.push(`${file}: ${clean}`)
        }
      }
    }
  }

  console.log(`\n✓ 已打包至: ${path.relative(ROOT, OUT_DIR)}/`)
  console.log(`  总文件数: ${finalAssetRels.size + HTML_FILES.length + 1} | 资产总计: ${fmtMB(outBytes)} (原始 ${fmtMB(refBytes)})`)
  console.log(`  其中位图: ${fmtMB(outImgBytes)} | 视频: ${fmtMB(outVidBytes)}`)
  if (relRenameMap.size > 0) console.log(`  PNG -> WebP 改名: ${relRenameMap.size} 张`)
  if (shouldCompress && ffmpegAvailable) console.log(`  MP4 压缩: 新编码 ${videoEncoded} 段 | 缓存命中 ${videoCacheHits} 段`)
  if (enableZeroLoading) console.log('  已注入: LQIP 模糊占位 + decode() 渐进显示 + 首屏高优 preload + 隐藏章节视频 preload="none"')
  if (stripGoogleFonts) console.log('  已剥离 Google Fonts 外链')
  if (effectiveAssetBase) console.log(`  资产前缀已重写为: ${effectiveAssetBase}/assets/...`)
  if (entryUrl) console.log(`  尾章「体验 flow」入口已重写为: ${entryUrl}`)
  if (verifyMissing.length > 0) {
    console.error(`[错误] 打包自检发现 ${verifyMissing.length} 个缺失引用:`, verifyMissing.slice(0, 10))
    process.exit(1)
  } else {
    console.log('  自检通过: 0 缺失引用')
  }
}

main()
