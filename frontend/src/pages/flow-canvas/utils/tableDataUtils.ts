import type { FlowTableData } from '../types'

/** 默认新建表格卡结构（带表头与 2 行空白数据，支持增删行列） */
export function createDefaultTableData(): FlowTableData {
  return {
    headers: ['列 1', '列 2', '列 3'],
    rows: [
      ['', '', ''],
      ['', '', ''],
    ],
  }
}

function escapeCell(raw: string): string {
  return String(raw ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim()
}

/** 将结构化表格序列化为标准 GFM Markdown 表格（供 Agent 读稿、Digest、导出共用） */
export function tableDataToMarkdown(data: FlowTableData): string {
  const colCount = Math.max(1, data.headers.length)
  const headers = Array.from({ length: colCount }, (_, i) => escapeCell(data.headers[i] || `列 ${i + 1}`))
  const sep = headers.map(() => '---')
  const rows = data.rows.map((r) =>
    Array.from({ length: colCount }, (_, i) => escapeCell(r[i] ?? '')),
  )
  const lines = [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ]
  return lines.join('\n')
}

function splitRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)
  const cells: string[] = []
  let buf = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length && s[i + 1] === '|') {
      buf += '|'
      i++
      continue
    }
    if (s[i] === '|') {
      cells.push(buf.trim())
      buf = ''
      continue
    }
    buf += s[i]
  }
  cells.push(buf.trim())
  return cells
}

const SEP_RE = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)+\|?\s*$/

/**
 * 若文本整体是一张纯 GFM Markdown 表格（允许单行 # 标题在顶部忽略），自动解析为结构化 FlowTableData；
 * 含多段说明文字/列表的混合文档返回 null（保持文档卡形态）。
 */
export function tryParseMarkdownTableData(raw: string): FlowTableData | null {
  const lines = (raw || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
  if (lines.length < 2) return null

  // 允许顶部至多 1 行标题（如 `## 分镜定调表`）
  let start = 0
  if (/^#{1,4}\s+/.test(lines[0]) && lines.length >= 3) {
    start = 1
  }
  if (!lines[start].includes('|') || !SEP_RE.test(lines[start + 1])) return null

  const headers = splitRow(lines[start])
  if (headers.length < 2) return null

  const rows: string[][] = []
  for (let i = start + 2; i < lines.length; i++) {
    if (!lines[i].includes('|')) return null
    const cells = splitRow(lines[i])
    while (headers.length < cells.length) headers.push(`列 ${headers.length + 1}`)
    rows.push(cells)
  }

  const colCount = headers.length
  return {
    headers: headers.map((h, i) => h || `列 ${i + 1}`),
    rows: rows.map((r) => {
      const padded = [...r]
      while (padded.length < colCount) padded.push('')
      return padded
    }),
  }
}

/**
 * 宽容表格提取器：用于更新已有表格卡时，即使正文前后夹带了说明标题或附注，
 * 也能稳定提取其中最完整的 GFM Markdown 表格区块，杜绝静默保留旧 tableData。
 */
export function extractMarkdownTableData(raw: string): FlowTableData | null {
  const strict = tryParseMarkdownTableData(raw)
  if (strict) return strict

  const lines = (raw || '').replace(/\r\n/g, '\n').split('\n')
  let best: FlowTableData | null = null

  for (let i = 0; i < lines.length - 1; i++) {
    const hLine = lines[i].trim()
    const sepLine = lines[i + 1].trim()
    if (!hLine.includes('|') || !SEP_RE.test(sepLine)) continue

    const blockLines: string[] = [hLine, sepLine]
    let j = i + 2
    while (j < lines.length) {
      const cur = lines[j].trim()
      if (!cur || !cur.includes('|')) break
      blockLines.push(cur)
      j++
    }
    if (blockLines.length >= 3) {
      const parsed = tryParseMarkdownTableData(blockLines.join('\n'))
      if (parsed && (!best || parsed.rows.length > best.rows.length)) {
        best = parsed
      }
      i = j - 1
    }
  }
  return best
}

/** 粗略检测纯表/含表文档是否应该默认作为结构化表格卡打开 */
export function isTableLikeNode(node: { docKind?: 'doc' | 'table'; tableData?: FlowTableData | null }): boolean {
  return node.docKind === 'table' || Boolean(node.tableData && node.tableData.headers?.length >= 2)
}

function visualWidthPx(text: string): number {
  let w = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    w += code > 255 ? 15.5 : 8.6
  }
  return w
}

export interface TableColumnMetrics {
  /** 每列建议内容宽（px） */
  colWidthsPx: number[]
  /** 每列加权百分比（总和 100，用于 <colgroup> 避免窄列浪费、长文列挤压） */
  colWidthsPct: number[]
  /** 整张表格卡的舒适自然宽度（px，已含操作列与边距，夹紧在 520~1180） */
  naturalCardW: number
  /** 估算单张表格卡完整展开内容高度（未截断前，px） */
  estimatedContentH: number
}

/**
 * 基于每列真实文字宽度计算加权列宽与自然卡宽（DarkroomTableEditor 与 worldGeometry 唯一真源）：
 * - 短字段列（如“镜号 1~16”、“时长 4s”）自动收窄至 64~96px，不浪费宽度；
 * - 长描述列（如“画面与动作”、“声音与剪辑”）自动分得 240~360px 舒适阅读宽；
 * - 整卡自然宽按各列之和自适应，避免 4 列富内容分镜表被硬压成 580px。
 */
export function computeTableColumnMetrics(data: FlowTableData): TableColumnMetrics {
  const colCount = Math.max(2, data.headers.length || 0)
  const headers = Array.from({ length: colCount }, (_, i) => String(data.headers[i] ?? `列 ${i + 1}`).trim())
  const rows = data.rows || []

  const colWidthsPx: number[] = []
  const maxCellPxList: number[] = []

  for (let ci = 0; ci < colCount; ci++) {
    const headerPx = visualWidthPx(headers[ci])
    let maxCellPx = 0
    for (let ri = 0; ri < rows.length; ri++) {
      const cell = String(rows[ri]?.[ci] ?? '').trim()
      if (!cell) continue
      const pw = visualWidthPx(cell)
      if (pw > maxCellPx) maxCellPx = pw
    }
    maxCellPxList.push(maxCellPx)
    const peak = Math.max(headerPx + 22, maxCellPx)
    let targetW: number
    if (maxCellPx <= 66 && headerPx <= 74) {
      // 短编号 / 短标签列（如镜号、时长、景别）
      targetW = Math.max(76, Math.min(124, Math.round(peak + 34)))
    } else {
      // 中长文本列：保留宽裕画布直读宽度（最高 420px，超长自然折行）
      targetW = Math.max(150, Math.min(420, Math.round(Math.max(headerPx + 36, maxCellPx * 0.98 + 32))))
    }
    colWidthsPx.push(targetW)
  }

  const totalColW = Math.max(1, colWidthsPx.reduce((a, b) => a + b, 0))
  const colWidthsPct = colWidthsPx.map((w) => Number(((w / totalColW) * 100).toFixed(2)))
  const naturalCardW = Math.max(580, Math.min(1180, Math.round(totalColW + 44)))

  // 按最终缩放后的实际列宽估算所有行折行总高（匹配 15px 表格排版）
  const usableW = Math.max(400, naturalCardW - 38)
  const scaleRatio = usableW / totalColW
  let bodyH = 48 // thead
  for (let ri = 0; ri < rows.length; ri++) {
    let maxLines = 1
    for (let ci = 0; ci < colCount; ci++) {
      const cell = String(rows[ri]?.[ci] ?? '').trim()
      if (!cell) continue
      const colInner = Math.max(48, colWidthsPx[ci] * scaleRatio - 30)
      const lines = Math.max(1, Math.ceil(visualWidthPx(cell) / colInner))
      if (lines > maxLines) maxLines = lines
    }
    bodyH += maxLines * 24 + 24
  }

  return {
    colWidthsPx,
    colWidthsPct,
    naturalCardW,
    estimatedContentH: Math.round(bodyH + 52),
  }
}
