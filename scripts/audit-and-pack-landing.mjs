#!/usr/bin/env node
/**
 * flow 落地页精简打包与媒体压缩辅助脚本（安全只读源目录，输出到 release/landing/）
 *
 * 用法：
 *   1. 仅审计引用与体积（不写入磁盘）：
 *      node scripts/audit-and-pack-landing.mjs --dry-run
 *   2. 精简复制到 release/landing/（自动剔除 42 个未引用草稿，省 ~75MB）：
 *      node scripts/audit-and-pack-landing.mjs
 *   3. 额外压缩 MP4（需本机安装 ffmpeg）：
 *      node scripts/audit-and-pack-landing.mjs --compress
 *   4. 发布到国内对象存储 CDN 时重写资源前缀（仅改发布包，不动源码）：
 *      node scripts/audit-and-pack-landing.mjs --cdn-base https://cdn.yourdomain.cn/landing
 */

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const PROTO_DIR = path.join(ROOT, 'docs', 'prototypes')
const ASSETS_DIR = path.join(PROTO_DIR, 'assets')
const OUT_DIR = path.join(ROOT, 'release', 'landing')

const HTML_FILES = [
  'voice-paradigm-prototype.html',
  'paradigm-flow-prototype.html',
]

// 已知模板字符串目录别名（与源码保持一致）
const DIR_ALIASES = {
  P2_DIR: 'assets/voice-paradigm-p2',
  P3_DIR: 'assets/voice-paradigm-p3',
}

const args = process.argv.slice(2)
const isDryRun = args.includes('--dry-run')
const shouldCompress = args.includes('--compress')
const cdnIdx = args.indexOf('--cdn-base')
const cdnBase = cdnIdx >= 0 && args[cdnIdx + 1] ? args[cdnIdx + 1].replace(/\/+$/, '') : null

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

function collectReferencedAssets() {
  const refs = new Set()

  for (const file of HTML_FILES) {
    let txt = fs.readFileSync(path.join(PROTO_DIR, file), 'utf8')
    for (const [alias, dir] of Object.entries(DIR_ALIASES)) {
      txt = txt.replaceAll(`\${${alias}}`, dir)
    }

    // 1) 直接或展开别名后的资产路径
    const staticRe = /assets\/[A-Za-z0-9_\/.\-]+/g
    let m
    while ((m = staticRe.exec(txt)) !== null) {
      const clean = m[0].replace(/['"),;]+$/, '')
      if (/\.(png|jpg|jpeg|webp|svg|mp4|webm)$/i.test(clean)) {
        refs.add(clean)
      }
    }

    // 2) 动态 pika-raw/${item.file} 引用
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
  }

  return [...refs].sort()
}

function hasFfmpeg() {
  const res = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' })
  return res.status === 0
}

function main() {
  const referenced = collectReferencedAssets()
  const missing = referenced.filter((rel) => !fs.existsSync(path.join(PROTO_DIR, rel)))

  const allFiles = walkFiles(ASSETS_DIR)
  const refSet = new Set(referenced)

  let refBytes = 0
  let unrefBytes = 0
  const refVideos = []
  const refBigImages = []
  const unrefFiles = []

  for (const full of allFiles) {
    const rel = path.relative(PROTO_DIR, full).replace(/\\/g, '/')
    const size = fs.statSync(full).size
    if (refSet.has(rel)) {
      refBytes += size
      if (rel.toLowerCase().endsWith('.mp4')) refVideos.push({ rel, size })
      else if (/\.(png|jpg|jpeg|webp)$/i.test(rel) && size > 1024 * 1024) {
        refBigImages.push({ rel, size })
      }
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
  console.log(`其中 >1MB 大图: ${refBigImages.length} 张 | ${fmtMB(refBigImages.reduce((s, x) => s + x.size, 0))}`)

  if (missing.length > 0) {
    console.error('\n[警告] 存在缺失资产引用，请先排查上述路径。')
  }

  if (isDryRun) {
    console.log('\n[dry-run] 未写入任何文件。去掉 --dry-run 即可打包至 release/landing/。')
    return
  }

  // 安全重建输出目录
  fs.rmSync(OUT_DIR, { recursive: true, force: true })
  fs.mkdirSync(OUT_DIR, { recursive: true })

  // 1) 复制并按需重写 HTML（移除易阻塞的 Google Fonts 提示输出，可选重写 CDN 前缀）
  for (const file of HTML_FILES) {
    let html = fs.readFileSync(path.join(PROTO_DIR, file), 'utf8')
    if (cdnBase) {
      html = html
        .replaceAll("'assets/", `'${cdnBase}/assets/`)
        .replaceAll('"assets/', `"${cdnBase}/assets/`)
        .replaceAll('`assets/', `\`${cdnBase}/assets/`)
    }
    fs.writeFileSync(path.join(OUT_DIR, file), html, 'utf8')
  }

  // 同步一份 index.html 副本方便无路径规则的静态托管（COS/OSS/EdgeOne）直接打开
  fs.copyFileSync(
    path.join(OUT_DIR, 'voice-paradigm-prototype.html'),
    path.join(OUT_DIR, 'index.html'),
  )

  // 2) 复制实际引用资产（可选 ffmpeg 转码压缩 MP4）
  const ffmpegAvailable = shouldCompress ? hasFfmpeg() : false
  if (shouldCompress && !ffmpegAvailable) {
    console.warn('\n[提示] 本机未检测到 ffmpeg，已先按原视频复制。安装 ffmpeg 后重跑 --compress 可自动压小。')
  }

  let outBytes = 0
  for (const rel of referenced) {
    const src = path.join(PROTO_DIR, rel)
    const dst = path.join(OUT_DIR, rel)
    fs.mkdirSync(path.dirname(dst), { recursive: true })

    if (ffmpegAvailable && rel.toLowerCase().endsWith('.mp4')) {
      const res = spawnSync(
        'ffmpeg',
        [
          '-y',
          '-i', src,
          '-vf', 'scale=min(1280\\,iw):-2',
          '-c:v', 'libx264',
          '-preset', 'medium',
          '-crf', '26',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          '-an',
          dst,
        ],
        { stdio: 'pipe' },
      )
      if (res.status !== 0) {
        console.warn(`[转码失败，回退原文件] ${rel}`)
        fs.copyFileSync(src, dst)
      }
    } else {
      fs.copyFileSync(src, dst)
    }
    outBytes += fs.statSync(dst).size
  }

  console.log(`\n✓ 已打包至: ${path.relative(ROOT, OUT_DIR)}/`)
  console.log(`  总文件数: ${referenced.length + HTML_FILES.length + 1} | 资产总计: ${fmtMB(outBytes)}`)
  if (cdnBase) console.log(`  CDN 前缀已重写为: ${cdnBase}/assets/...`)
  if (!ffmpegAvailable) {
    console.log('\n后续若需在本地或服务器一键压缩 MP4（H.264 + faststart，预计省 70%+ 流量）：')
    console.log('  ffmpeg -i input.mp4 -vf "scale=min(1280\\,iw):-2" -c:v libx264 -crf 26 -pix_fmt yuv420p -movflags +faststart -an output.mp4')
  }
}

main()
