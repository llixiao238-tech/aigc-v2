import { MODEL_CATALOG, alignMediaParamsForModel, type ModelCatalogItem } from '../modelCatalog'

/**
 * 语音/自然语言模型别名解析器（Flow v4.6）
 *
 * 目标：
 * 1. 让 “SD.5 / SD2.5 / 即梦2.5 / 快乐万 / 万象3.0 / 海螺高速 / 即梦5.5 / 千问生图”
 *    都能 100% 确定性地解析为平台真实接通的模型 ID。
 * 2. 拦截 “CG / 动漫 / 写实 / video-model / default” 等非模型垃圾词，绝不污染节点 params.model。
 * 3. 切换模型时同步收敛 cost 与合法画幅/清晰度/时长档位。
 */

interface ModelAliasEntry {
  id: string
  aliases: string[]
}

// 顺序敏感：更具体变体（prime / highspeed / lite）排在基础版之前，避免前缀误吞
const MODEL_ALIAS_ENTRIES: ModelAliasEntry[] = [
  {
    id: 'doubao-seedance-2-6-flash-261215',
    aliases: [
      'doubao-seedance-2-6-flash-261215', 'seedance 2.6 flash', 'seedance2.6flash', 'seedance26flash',
      'sd2.6 flash', 'sd2.6flash', 'sd 2.6 flash', 'sd26flash',
      '即梦2.6 flash', '即梦2.6flash', '即梦2.6极速', '即梦2.6闪电', '豆包2.6flash', '豆包2.6极速',
    ],
  },
  {
    id: 'doubao-seedance-2-6-261215',
    aliases: [
      'doubao-seedance-2-6-261215', 'seedance 2.6', 'seedance2.6', 'seedance26',
      'sd2.6', 'sd 2.6', 'sd26', 'sd二点六', 'sd两点六',
      '即梦2.6', '即梦 2.6', '即梦二点六', '豆包2.6', 'seed dance 2.6',
    ],
  },
  {
    id: 'doubao-seedance-2-5-260628',
    aliases: [
      'doubao-seedance-2-5-260628', 'seedance 2.5', 'seedance2.5', 'seedance25', 'seedance',
      'sd2.5', 'sd 2.5', 'sd.5', 'sd25', 'sd二点五', 'sd两点五',
      '即梦2.5', '即梦 2.5', '即梦二点五', '即梦视频', '豆包2.5', '豆包视频', '豆包seedance',
      'seed dance 2.5', 'seed dance',
    ],
  },
  {
    id: 'kling/kling-video-4.5-preview',
    aliases: [
      'kling/kling-video-4.5-preview', 'kling-video-4.5-preview', 'kling 4.5 preview',
      'kling 4.5', 'kling4.5', 'kling-4.5', 'kling45',
      '可灵4.5', '可灵 4.5', '可灵四点五', '可灵预览版', '可灵',
    ],
  },
  {
    id: 'minimax/minimax-h3-highspeed',
    aliases: [
      'minimax/minimax-h3-highspeed', 'minimax h3 highspeed', 'minimax-h3-highspeed',
      'h3 highspeed', 'h3highspeed', 'h3高速', 'h3高速版', 'h3极速', 'h3极速版',
      '海螺高速', '海螺高速版', '海螺极速', '海螺极速版', 'minimax高速', 'minimax极速',
    ],
  },
  {
    id: 'minimax-h3-lite',
    aliases: [
      'minimax-h3-lite', 'minimax h3 lite', 'minimaxh3lite',
      'h3 lite', 'h3lite', 'h3轻量', 'h3轻量版',
      '海螺lite', '海螺轻量', '海螺轻量版', 'minimax轻量',
    ],
  },
  {
    id: 'MiniMax-H3',
    aliases: [
      'minimax-h3', 'minimax h3', 'minimaxh3', 'minimax',
      '海螺h3', '海螺 h3', '海螺', '海螺视频', 'h3',
    ],
  },
  {
    id: 'wan3.0-video-prime',
    aliases: [
      'wan3.0-video-prime', 'wan 3.0 prime', 'wan3.0 prime', 'wan3 prime', 'wan3prime',
      '万相3.0 prime', '万相3.0prime', '万相prime',
      '万相3.0高画质', '万相3.0高画质版', '万相高画质', '万相高画质版',
      '万相专业版', '万相3.0专业版', '万相旗舰', '万相旗舰版', '通义万相prime',
    ],
  },
  {
    id: 'wan3.0-video',
    aliases: [
      'wan3.0-video', 'wan 3.0', 'wan3.0', 'wan3',
      '万相3.0', '万相 3.0', '万相3', '万相', '通义万相', '通义万相3.0',
      '万相标准', '万相标准版', '万相3.0标准版',
    ],
  },
  {
    id: 'alibaba/happywan-prime',
    aliases: [
      'alibaba/happywan-prime', 'happywan prime', 'happywan-prime', 'happy wan prime',
      '快乐万prime', '快乐万高画质', '快乐万高画质版', '快乐万专业版',
      'happywan高画质', 'happywan高画质版', 'happywan专业版', 'happywan旗舰',
      '万相快乐版高画质', '万相快乐高画质',
    ],
  },
  {
    id: 'alibaba/happywan',
    aliases: [
      'alibaba/happywan', 'happywan', 'happy wan',
      '快乐万', '快乐万标准版', '万相快乐', '万相快乐版', '嗨皮万', '哈皮万', '开心万',
    ],
  },
  {
    id: 'doubao-seedream-5-5-261028',
    aliases: [
      'doubao-seedream-5-5-261028', 'seedream 5.5', 'seedream5.5', 'seedream55', 'seedream',
      'sr5.5', 'sr.5', 'sd5.5',
      '即梦5.5', '即梦 5.5', '即梦五点五', '即梦', '即梦生图',
      '豆包5.5', '豆包生图', '豆包图像',
    ],
  },
  {
    id: 'qwen-image',
    aliases: [
      'qwen-image', 'qwen image', 'qwenimage', 'qwen',
      '千问', '千问生图', '千问图像', '通义千问', '通义千问生图', '通义千问图像', '通义生图', '通义图像',
    ],
  },
  {
    id: 'doubao-seed-audio-1-5-261128',
    aliases: [
      'doubao-seed-audio-1-5-261128', 'seed audio 1.5', 'seed audio', 'seedaudio',
      '豆包语音', '豆包配音', 'seedaudio1.5',
    ],
  },
]

const NON_MODEL_GARBAGE = new Set([
  'cg', 'anime', '动漫', '二次元', '写实', '电影', '电影感', '高清', '超清', '原画',
  '4k', '2k', '1k', '1080p', '768p', '720p', '480p',
  'default', 'auto', '默认', '自动',
  'videomodel', 'imagemodel', 'audiomodel', 'model',
])

export function normalizeModelToken(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[（()）【】\[\]「」『』"'`·,，。！？、:：;；/\\_\-\s]+/g, '')
}

const PROCESS_TOOL_CANDIDATE_MAP: Record<string, string[]> = {
  'image.process': ['image.generate', 'image.edit'],
  'video.process': ['video.generate', 'video.edit'],
}

function getCandidates(toolId?: string | null, kind?: string | null): ModelCatalogItem[] {
  if (toolId) {
    const mappedToolIds = PROCESS_TOOL_CANDIDATE_MAP[toolId]
    if (mappedToolIds) {
      const matched = MODEL_CATALOG.filter((m) =>
        m.toolIds.some((tid) => mappedToolIds.includes(tid)),
      )
      if (matched.length > 0) {
        const ready = matched.filter((m) => m.backendReady)
        return ready.length > 0 ? ready : matched
      }
    }
    const byTool = MODEL_CATALOG.filter((m) => m.toolIds.includes(toolId))
    if (byTool.length > 0) return byTool
  }
  if (kind) {
    const upper = kind.toUpperCase()
    return MODEL_CATALOG.filter((m) => m.outputKind === upper)
  }
  return MODEL_CATALOG
}

/**
 * 将口语/简称/模型 ID 解析为平台真实模型条目。
 * 未匹配或为非模型垃圾词（如 "CG" / "video-model"）时返回 null。
 */
export function resolveFlowModel(
  raw: string | undefined | null,
  toolId?: string | null,
  kind?: string | null,
): ModelCatalogItem | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const norm = normalizeModelToken(trimmed)
  if (!norm || NON_MODEL_GARBAGE.has(norm)) return null
  if (/^(video|image|audio)model$/.test(norm)) return null

  const candidates = getCandidates(toolId, kind)
  if (candidates.length === 0) return null
  const candidateById = new Map(candidates.map((m) => [m.id.toLowerCase(), m]))

  // 1. 精确 ID 命中
  const direct = candidateById.get(trimmed.toLowerCase())
  if (direct) return direct

  // 2. 策展口语别名精确命中（严格受当前工具/模态候选集合约束）
  const normNoDot = norm.replace(/\./g, '')
  for (const entry of MODEL_ALIAS_ENTRIES) {
    const item = candidateById.get(entry.id.toLowerCase())
    if (!item) continue
    for (const alias of entry.aliases) {
      const aNorm = normalizeModelToken(alias)
      if (aNorm === norm || aNorm.replace(/\./g, '') === normNoDot) {
        return item
      }
    }
  }

  // 3. 模型 name / shortName 归一化精确命中（仅允许已接通模型或精确目录项）
  const nameHit = candidates.find((m) => {
    const n1 = normalizeModelToken(m.name)
    const n2 = m.shortName ? normalizeModelToken(m.shortName) : ''
    return n1 === norm || (n2 && n2 === norm)
  })
  if (nameHit) return nameHit

  // 4. 别名包含匹配（仅当长度 >= 3 且优先已接通模型 + 更长更具体的别名）
  if (norm.length >= 3) {
    let best: { item: ModelCatalogItem; aliasLen: number } | null = null
    for (const entry of MODEL_ALIAS_ENTRIES) {
      const item = candidateById.get(entry.id.toLowerCase())
      if (!item || !item.backendReady) continue
      for (const alias of entry.aliases) {
        const aNorm = normalizeModelToken(alias)
        if (aNorm.length < 3) continue
        if (norm.includes(aNorm) || aNorm.includes(norm)) {
          const score = aNorm.length
          if (!best || score > best.aliasLen) {
            best = { item, aliasLen: score }
          }
        }
      }
    }
    if (best) return best.item
  }

  return null
}

/**
 * 构建切换模型所需的完整参数补丁（模型 ID + 积分 + 收敛后的画幅/清晰度/时长）
 */
export function buildModelParamPatch(
  model: ModelCatalogItem,
  existingParams?: Record<string, any>,
): Record<string, any> {
  return {
    model: model.id,
    cost: model.cost,
    ...alignMediaParamsForModel(model.id, existingParams || {}),
  }
}

/**
 * 生成某工具当前已接通模型的简洁清单（供 1 跳 ReAct ERROR 观测回炉提示）
 */
export function listActiveModelsSummary(toolId?: string | null, kind?: string | null): string {
  const ready = getCandidates(toolId, kind).filter((m) => m.backendReady)
  const list = ready.length > 0 ? ready : getCandidates(toolId, kind).slice(0, 6)
  return list.map((m) => `${m.shortName || m.name}(${m.id})`).join('、')
}
