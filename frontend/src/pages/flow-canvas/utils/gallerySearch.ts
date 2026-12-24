import { AGENT_REF_PRESETS, HOME_FEED_BLOCKS, type HomeFeedBlock } from '../../home/homeData'
import { LOCAL_INSPIRATION_CATALOG } from '../../workspace/flow/flowInspirationCatalog'
import type { FlowCanvasNode } from '../types'

export interface GallerySearchHit {
  galleryItemId: string
  title: string
  /** 仅呈现 1~2 句精炼核心创意（0 阅读压力，不摊开配方） */
  coreIdea: string
  kind: 'IMAGE' | 'VIDEO'
  url: string
  posterUrl?: string
  /** 隐藏留存的原始完整提示词/参数，仅在用户主动追问「怎么做出来的」时按需展开 */
  hiddenRecipe?: {
    prompt: string
    modelId?: string
    ratio?: string
  }
}

let cachedCatalog: GallerySearchHit[] | null = null

function clipCoreIdea(raw: string, max = 56): string {
  const clean = (raw || '').replace(/\s+/g, ' ').trim()
  if (!clean) return '视觉情绪与构图参考'
  const firstSent = clean.split(/[。！？\n]/)[0] || clean
  const target = firstSent.length >= 10 ? firstSent : clean
  return target.length > max ? `${target.slice(0, max)}…` : target
}

function buildUnifiedGalleryCatalog(): GallerySearchHit[] {
  if (cachedCatalog) return cachedCatalog
  const out: GallerySearchHit[] = []
  const seenUrl = new Set<string>()

  // 1. 平台真实首页画廊作品（视频 + 成片 + 核心创意，零生成成本）
  for (const block of HOME_FEED_BLOCKS as HomeFeedBlock[]) {
    if (block.type === 'hero') {
      const h = block.item
      const url = h.mediaKind === 'video' && h.videoSrc ? h.videoSrc : h.image
      if (!url || seenUrl.has(url)) continue
      seenUrl.add(url)
      out.push({
        galleryItemId: `hero:${h.id}`,
        title: clipCoreIdea(h.prompt, 16).replace(/…$/, ''),
        coreIdea: clipCoreIdea(h.prompt, 58),
        kind: h.mediaKind === 'video' && h.videoSrc ? 'VIDEO' : 'IMAGE',
        url,
        posterUrl: h.image,
        hiddenRecipe: { prompt: h.prompt, modelId: h.modelId, ratio: h.ratio },
      })
    } else if (block.type === 'waterfall') {
      for (const it of block.items) {
        const videoUrl = it.afterVideoSrc || it.videoSrc
        const imgUrl = it.afterImage || it.image
        const url = videoUrl || imgUrl
        if (!url || seenUrl.has(url)) continue
        seenUrl.add(url)
        out.push({
          galleryItemId: `wf:${it.id}`,
          title: clipCoreIdea(it.prompt, 16).replace(/…$/, ''),
          coreIdea: clipCoreIdea(it.prompt, 58),
          kind: videoUrl ? 'VIDEO' : 'IMAGE',
          url,
          posterUrl: imgUrl,
          hiddenRecipe: { prompt: it.prompt, modelId: it.modelId, ratio: it.ratio },
        })
      }
    }
  }

  // 2. 平台专业影像词库（运镜 / 光影 / 镜头 / 色调实景样例）
  for (const preset of AGENT_REF_PRESETS) {
    const demo = preset.demos?.[0]
    if (!demo?.url || seenUrl.has(demo.url)) continue
    seenUrl.add(demo.url)
    out.push({
      galleryItemId: `ref:${preset.id}`,
      title: `${preset.groupLabel} · ${preset.label}`,
      coreIdea: clipCoreIdea(preset.summary || preset.tagline, 56),
      kind: 'IMAGE',
      url: demo.url,
      hiddenRecipe: { prompt: preset.promptText },
    })
  }

  // 3. 本地精选灵感兜底
  for (const card of LOCAL_INSPIRATION_CATALOG) {
    if (!card.url || seenUrl.has(card.url)) continue
    seenUrl.add(card.url)
    out.push({
      galleryItemId: `local:${card.id}`,
      title: card.title,
      coreIdea: clipCoreIdea(card.promptHint || card.styleTag || card.title, 56),
      kind: 'IMAGE',
      url: card.url,
      hiddenRecipe: { prompt: card.promptHint },
    })
  }

  cachedCatalog = out
  return out
}

/**
 * 零成本检索平台真实画廊与专业运镜/光影案例：
 * - 返回「核心创意 + 图片/视频」（隐藏原始配方，凭 galleryItemId 按需展开）
 */
export function searchPlatformGallery(opts: {
  query?: string
  count?: number
  excludeUrls?: Set<string>
}): GallerySearchHit[] {
  const catalog = buildUnifiedGalleryCatalog()
  const count = Math.max(1, Math.min(8, opts.count ?? 4))
  const exclude = opts.excludeUrls || new Set<string>()
  const q = (opts.query || '').trim().toLowerCase()
  const tokens = q
    .split(/[\s,，、/]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)

  const candidates = catalog.filter((item) => !exclude.has(item.url))
  const pool = candidates.length >= count ? candidates : catalog

  if (!tokens.length) {
    // 无主题词时优先混搭高质量视频与图片，覆盖多样风格
    const videos = pool.filter((x) => x.kind === 'VIDEO').slice(0, Math.ceil(count / 2))
    const images = pool.filter((x) => x.kind === 'IMAGE').slice(0, count - videos.length)
    return [...videos, ...images].slice(0, count)
  }

  const scored = pool.map((item, idx) => {
    const hay = `${item.title} ${item.coreIdea} ${item.hiddenRecipe?.prompt || ''}`.toLowerCase()
    let score = 0
    for (const tk of tokens) {
      if (item.title.toLowerCase().includes(tk)) score += 6
      if (hay.includes(tk)) score += 3
      // 拆单字轻量兜底中文近义词
      if (tk.length >= 2) {
        let hitChars = 0
        for (const ch of tk) {
          if (hay.includes(ch)) hitChars++
        }
        if (hitChars >= 2) score += hitChars
      }
    }
    return { item, score, idx }
  })

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx)
  return scored.slice(0, count).map((s) => s.item)
}

/** 按 galleryItemId 懒读取隐藏配方（仅当用户主动问「这图/视频是怎么做的」时调用） */
export function findGalleryItemRecipe(galleryItemId: string): GallerySearchHit | null {
  return buildUnifiedGalleryCatalog().find((x) => x.galleryItemId === galleryItemId) || null
}

/** 将画廊检索命中转化为统一聚焦浮层（FocusStage）内的未落位草稿项 */
export function galleryHitToDraftNode(hit: GallerySearchHit, idx: number): FlowCanvasNode {
  return {
    id: `gal_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    type: 'source',
    materialNodeId: null,
    vaultNodeId: null,
    title: hit.title,
    kind: hit.kind,
    color: '#ffffff',
    inColor: '#ffffff',
    x: 0,
    y: 0,
    w: 340,
    status: 'done',
    outputUrl: hit.url,
    outputFileRef: '',
    excerpt: hit.coreIdea,
    savedInLib: false,
    galleryItemId: hit.galleryItemId,
  }
}
