import React, { useMemo } from 'react'
import { computeInlineAddedSpans } from '../utils/inlineTextDiff'

interface Props {
  content: string
  /** 若传入修改前原文，则在阅读态对新增/改写片段施加克制微亮 */
  prevContent?: string
}

type TableAlign = 'left' | 'center' | 'right'

export type DarkroomMdBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'hr' }
  | { type: 'code'; lang: string; code: string }
  | { type: 'table'; headers: string[]; alignments: TableAlign[]; rows: string[][] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; start: number; items: string[] }
  | { type: 'quote'; lines: string[] }
  | { type: 'p'; lines: string[] }

function isEscaped(str: string, idx: number): boolean {
  let bs = 0
  for (let k = idx - 1; k >= 0 && str[k] === '\\'; k--) bs++
  return bs % 2 === 1
}

/**
 * 字符级 GFM 表格行切分：
 * - 正确保留转义竖线 `\|` 与行内代码 `` `a | b` `` 中的竖线，杜绝列移位与末列丢数据
 * - 兼容缺首/尾竖线与空单元格，无外侧竖线时保留尾空列
 */
export function splitTableRow(line: string): string[] {
  let s = line.trim()
  const hadLeadingPipe = s.startsWith('|')
  if (hadLeadingPipe) s = s.slice(1)
  if (s.endsWith('|') && !isEscaped(s, s.length - 1)) {
    s = s.slice(0, -1)
  }

  const cells: string[] = []
  let buf = ''
  let inCode = false

  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\' && !inCode && i + 1 < s.length && s[i + 1] === '|') {
      buf += '|'
      i++
      continue
    }
    if (ch === '`' && !isEscaped(s, i)) {
      inCode = !inCode
      buf += ch
      continue
    }
    if (ch === '|' && !inCode) {
      cells.push(buf.trim())
      buf = ''
      continue
    }
    buf += ch
  }
  cells.push(buf.trim())
  return cells
}

/** 解析 GFM 分隔行（支持单横线 `|-|`、对齐语法 `:---:`，校验列数并宽容单处空白笔误） */
function parseTableSeparator(
  line: string,
  expectedCols: number,
  hasFollowingPipeRow: boolean,
): TableAlign[] | null {
  const s = line.trim()
  if (!s.includes('|') || !s.includes('-')) return null
  const cells = splitTableRow(s)
  if (cells.length === 0) return null

  const normalized =
    cells.length === expectedCols + 1 && cells[cells.length - 1] === ''
      ? cells.slice(0, expectedCols)
      : cells

  if (normalized.length !== expectedCols) return null

  const sepRe = /^:?-{1,}:?$/
  let validCount = 0
  let emptyCount = 0
  const alignments: TableAlign[] = []

  for (const c of normalized) {
    if (sepRe.test(c)) {
      validCount++
      const left = c.startsWith(':')
      const right = c.endsWith(':')
      alignments.push(left && right ? 'center' : right ? 'right' : 'left')
    } else if (c === '') {
      emptyCount++
      alignments.push('left')
    } else {
      return null
    }
  }

  // 允许极端畸形分隔行（如 `|---|---| |`）在存在后续表格行且绝大多数列有效时优雅恢复
  if (emptyCount > 0 && !(hasFollowingPipeRow && validCount >= Math.max(1, normalized.length - 1))) {
    return null
  }
  return validCount > 0 ? alignments : null
}

function isTableStartAt(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false
  const cur = lines[idx].trim()
  if (!cur.includes('|')) return false
  const headers = splitTableRow(cur)
  if (headers.length === 0) return false
  const nextData = idx + 2 < lines.length && lines[idx + 2].trim().includes('|')
  return parseTableSeparator(lines[idx + 1], headers.length, nextData) !== null
}

export function parseDarkroomMarkdownBlocks(raw: string): DarkroomMdBlock[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const blocks: DarkroomMdBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed) {
      i++
      continue
    }

    // 围栏代码块（``` 或 ~~~）
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})\s*([a-zA-Z0-9_-]*)\s*$/)
    if (fenceMatch) {
      const fenceChar = fenceMatch[1][0]
      const fenceLen = fenceMatch[1].length
      const lang = fenceMatch[2] || ''
      const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`)
      i++
      const codeLines: string[] = []
      while (i < lines.length && !closeRe.test(lines[i].trim())) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') })
      continue
    }

    // 水平分割线
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    // 标题（H1–H6 统一收敛到 3 级视觉阶梯，不泄露原始 ####）
    const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (hMatch) {
      const level = Math.min(3, hMatch[1].length) as 1 | 2 | 3
      blocks.push({ type: 'heading', level, text: hMatch[2].trim() })
      i++
      continue
    }

    // GFM 表格（表头行 + 分隔行 + 数据行）
    if (trimmed.includes('|') && i + 1 < lines.length) {
      const rawHeaders = splitTableRow(trimmed)
      const hasDataNext = i + 2 < lines.length && lines[i + 2].trim().includes('|')
      const alignments = parseTableSeparator(lines[i + 1], rawHeaders.length, hasDataNext)
      if (alignments) {
        const headers = [...rawHeaders]
        const aligns = [...alignments]
        i += 2
        const rows: string[][] = []
        while (i < lines.length) {
          const rl = lines[i].trim()
          if (!rl || !rl.includes('|')) break
          const cells = splitTableRow(rl)
          // 绝不静默丢弃超宽数据行的尾部列：自动按最大列数补齐表头
          while (headers.length < cells.length) {
            headers.push('')
            aligns.push('left')
          }
          rows.push(cells)
          i++
        }
        const colCount = headers.length
        const normalizedRows = rows.map((cells) => {
          const padded = [...cells]
          while (padded.length < colCount) padded.push('')
          return padded
        })
        blocks.push({ type: 'table', headers, alignments: aligns, rows: normalizedRows })
        continue
      }
    }

    // 引用块
    if (trimmed.startsWith('>')) {
      const qLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push({ type: 'quote', lines: qLines })
      continue
    }

    // 无序列表
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ul', items })
      continue
    }

    // 有序列表（保留起始序号，避免 2026. 被 HTML <ol> 强改回 1.）
    const olFirst = trimmed.match(/^(\d+)[.、)]\s+(.+)$/)
    if (olFirst) {
      const start = Math.max(1, Number(olFirst[1]) || 1)
      const items: string[] = []
      while (i < lines.length && /^\d+[.、)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.、)]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ol', start, items })
      continue
    }

    // 普通段落（直到空行或块级语法开始）
    const pLines: string[] = []
    while (i < lines.length) {
      const cur = lines[i].trim()
      if (
        !cur ||
        /^(`{3,}|~{3,})/.test(cur) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur) ||
        /^#{1,6}\s+/.test(cur) ||
        cur.startsWith('>') ||
        /^[-*•]\s+/.test(cur) ||
        /^\d+[.、)]\s+/.test(cur) ||
        isTableStartAt(lines, i)
      ) {
        break
      }
      pLines.push(lines[i])
      i++
    }
    if (pLines.length) blocks.push({ type: 'p', lines: pLines })
  }

  return blocks
}

const ESCAPABLE_INLINE = new Set(['\\', '*', '`', '~', '[', ']', '|', '_'])

function isAlphaNum(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9]/.test(ch))
}

function isSafeHref(url: string): boolean {
  const clean = url.trim()
  return /^(https?:\/\/|\/|#)/i.test(clean)
}

/** 扫描闭合标记（跳过反引号代码片段与反斜杠转义，避免内部符号误提前闭合） */
function findClosingDelimiter(text: string, fromIdx: number, delim: string): number {
  let i = fromIdx
  let inCode = false
  while (i <= text.length - delim.length) {
    const ch = text[i]
    if (ch === '\\' && !inCode && i + 1 < text.length) {
      i += 2
      continue
    }
    if (ch === '`') {
      inCode = !inCode
      i++
      continue
    }
    if (!inCode && text.startsWith(delim, i)) {
      // 单星号斜体闭合规则：不可紧贴前导空格，不可处于数字/字母中间（如 16*9）
      if (delim === '*') {
        const prev = i > 0 ? text[i - 1] : ''
        const next = text[i + 1]
        if (prev === ' ' || prev === '\t' || prev === '*' || next === '*') {
          i++
          continue
        }
        if (isAlphaNum(prev) && isAlphaNum(next)) {
          i++
          continue
        }
      }
      if (i > fromIdx) return i
    }
    i++
  }
  return -1
}

/**
 * 字符级行内状态机（递归安全，O(N) 线性扫描）：
 * - 正确处理反斜杠转义、未闭合星号/反引号、嵌套粗斜（***x*** / **a *b* c**）
 * - 保护乘号/分辨率（1920*1080 / 16*9 和 9*16）与粗体内行内代码（**`a*b`**）
 * - 原生支持删除线 ~~text~~ 与安全外链 [label](url)
 */
function renderInline(text: string, depth = 0): React.ReactNode {
  if (!text || depth > 6) return text

  const nodes: React.ReactNode[] = []
  let buf = ''
  let key = 0
  let i = 0

  const flush = () => {
    if (buf) {
      nodes.push(buf)
      buf = ''
    }
  }

  while (i < text.length) {
    const ch = text[i]

    // 1. 反斜杠转义
    if (ch === '\\' && i + 1 < text.length && ESCAPABLE_INLINE.has(text[i + 1])) {
      buf += text[i + 1]
      i += 2
      continue
    }

    // 2. 行内代码 `code`（原子跳过内部星号，未闭合则按原样保留）
    if (ch === '`') {
      const end = text.indexOf('`', i + 1)
      if (end > i + 1) {
        flush()
        nodes.push(<code key={key++}>{text.slice(i + 1, end)}</code>)
        i = end + 1
        continue
      }
      buf += ch
      i++
      continue
    }

    // 3. 安全 Markdown 链接 [label](url)（支持 URL 内部嵌套括号配平，防止维基词条等链接被截断）
    if (ch === '[') {
      const closeBracket = findClosingDelimiter(text, i + 1, ']')
      if (closeBracket > i + 1 && text[closeBracket + 1] === '(') {
        let depthP = 0
        let closeParen = -1
        for (let j = closeBracket + 2; j < text.length; j++) {
          const pj = text[j]
          if (pj === '(' && !isEscaped(text, j)) depthP++
          else if (pj === ')' && !isEscaped(text, j)) {
            if (depthP === 0) {
              closeParen = j
              break
            }
            depthP--
          }
        }
        if (closeParen > closeBracket + 2) {
          const label = text.slice(i + 1, closeBracket)
          const href = text.slice(closeBracket + 2, closeParen).trim()
          if (isSafeHref(href)) {
            flush()
            nodes.push(
              <a
                key={key++}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="fc-md-link"
                onClick={(e) => e.stopPropagation()}
              >
                {renderInline(label, depth + 1)}
              </a>,
            )
            i = closeParen + 1
            continue
          }
        }
      }
      buf += ch
      i++
      continue
    }

    // 4. 删除线 ~~text~~
    if (ch === '~' && text[i + 1] === '~') {
      const end = findClosingDelimiter(text, i + 2, '~~')
      if (end > i + 2) {
        const inner = text.slice(i + 2, end)
        if (inner.trim().length > 0) {
          flush()
          nodes.push(<del key={key++}>{renderInline(inner, depth + 1)}</del>)
          i = end + 2
          continue
        }
      }
      buf += '~~'
      i += 2
      continue
    }

    // 5. 粗斜 ***...*** / 粗体 **...** / 斜体 *...*
    if (ch === '*') {
      // 跳过连续 4+ 星号（如 ****），防止拆成幽灵标签
      if (text.startsWith('****', i)) {
        let endRun = i
        while (endRun < text.length && text[endRun] === '*') endRun++
        buf += text.slice(i, endRun)
        i = endRun
        continue
      }

      if (text.startsWith('***', i) && text[i + 3] && text[i + 3] !== ' ' && text[i + 3] !== '\t') {
        const end = findClosingDelimiter(text, i + 3, '***')
        if (end > i + 3) {
          const inner = text.slice(i + 3, end)
          if (inner.trim().length > 0) {
            flush()
            nodes.push(
              <strong key={key++}>
                <em>{renderInline(inner, depth + 1)}</em>
              </strong>,
            )
            i = end + 3
            continue
          }
        }
      }

      if (text.startsWith('**', i) && text[i + 2] && text[i + 2] !== ' ' && text[i + 2] !== '\t') {
        const end = findClosingDelimiter(text, i + 2, '**')
        if (end > i + 2) {
          const inner = text.slice(i + 2, end)
          if (inner.trim().length > 0) {
            flush()
            nodes.push(<strong key={key++}>{renderInline(inner, depth + 1)}</strong>)
            i = end + 2
            continue
          }
        }
        buf += '**'
        i += 2
        continue
      }

      // 单星号斜体：保护数字/词内乘号（16*9、1920*1080）且不匹配前导空白
      const prev = i > 0 ? text[i - 1] : undefined
      const next = text[i + 1]
      if (
        next &&
        next !== ' ' &&
        next !== '\t' &&
        next !== '*' &&
        !(isAlphaNum(prev) && isAlphaNum(next))
      ) {
        const end = findClosingDelimiter(text, i + 1, '*')
        if (end > i + 1) {
          const inner = text.slice(i + 1, end)
          if (inner.trim().length > 0) {
            flush()
            nodes.push(<em key={key++}>{renderInline(inner, depth + 1)}</em>)
            i = end + 1
            continue
          }
        }
      }

      buf += ch
      i++
      continue
    }

    buf += ch
    i++
  }

  flush()
  if (nodes.length === 0) return text
  if (nodes.length === 1) return nodes[0]
  return nodes
}

const LEADING_EMOJI_RE =
  /^((?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*))\s+(.+)$/u

const MD_ROOT_STYLE: React.CSSProperties = {
  gap: 14,
}

const MD_H1_STYLE: React.CSSProperties = {
  margin: '4px 0 0',
  fontSize: 22,
  fontWeight: 800,
  color: '#ffffff',
  letterSpacing: '-0.028em',
  lineHeight: 1.28,
}

const MD_H2_STYLE: React.CSSProperties = {
  margin: '8px 0 0',
  fontSize: 19,
  fontWeight: 700,
  color: '#ffffff',
  letterSpacing: '-0.022em',
  lineHeight: 1.34,
}

const MD_H3_STYLE: React.CSSProperties = {
  margin: '6px 0 0',
  fontSize: 17,
  fontWeight: 700,
  color: 'rgba(255, 255, 255, 0.96)',
  letterSpacing: '-0.016em',
  lineHeight: 1.38,
}

const MD_HEADING_FLEX_STYLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 9,
}

const MD_HEADING_EMOJI_STYLE: React.CSSProperties = {
  fontSize: '0.96em',
  lineHeight: 1,
  flexShrink: 0,
  fontWeight: 400,
}

const MD_P_STYLE: React.CSSProperties = {
  fontSize: 14.5,
  color: 'rgba(255, 255, 255, 0.88)',
  lineHeight: 1.66,
}

const MD_LIST_STYLE: React.CSSProperties = {
  fontSize: 14.5,
  color: 'rgba(255, 255, 255, 0.88)',
  lineHeight: 1.64,
  gap: 6,
}

const MD_QUOTE_STYLE: React.CSSProperties = {
  margin: '2px 0',
  padding: '9px 15px',
  borderLeft: '2px solid rgba(255, 255, 255, 0.28)',
  background: 'rgba(255, 255, 255, 0.03)',
  color: 'rgba(255, 255, 255, 0.72)',
  fontStyle: 'italic',
  fontSize: 14,
  lineHeight: 1.62,
}

const MD_TABLE_WRAP_STYLE: React.CSSProperties = {
  borderRadius: 12,
  border: '1px solid rgba(255, 255, 255, 0.14)',
  background: '#121216',
  scrollbarWidth: 'thin',
  scrollbarColor: 'rgba(255, 255, 255, 0.2) transparent',
}

const MD_TH_BASE_STYLE: React.CSSProperties = {
  background: '#242429',
  color: '#ffffff',
  fontWeight: 700,
  fontSize: 14,
  letterSpacing: '-0.008em',
  padding: '12px 16px',
  borderBottom: '1px solid rgba(255, 255, 255, 0.15)',
  borderRight: '1px solid rgba(255, 255, 255, 0.12)',
}

const MD_TD_BASE_STYLE: React.CSSProperties = {
  padding: '12px 16px',
  fontSize: 14,
  color: 'rgba(255, 255, 255, 0.88)',
  lineHeight: 1.58,
  borderBottom: '1px solid rgba(255, 255, 255, 0.12)',
  borderRight: '1px solid rgba(255, 255, 255, 0.12)',
}

const MD_TD_LEAD_COL_STYLE: React.CSSProperties = {
  fontWeight: 600,
  color: '#ffffff',
}

function measureCellWeight(raw: string): number {
  const clean = raw.replace(/[*`~[\]()]/g, '').trim()
  if (!clean) return 2
  let w = 0
  for (const ch of clean) {
    w += /[\u3000-\u9fff]/.test(ch) ? 1.8 : 1
    if (w >= 44) return 44
  }
  return Math.max(2, w)
}

/** 按内容视觉宽度计算 table-layout: fixed 的优雅列宽比例（2~6 列，杜绝首列过宽与长串挤爆） */
function computeTableColPercents(headers: string[], rows: string[][]): number[] | null {
  const cols = headers.length
  if (cols < 2 || cols > 6) return null

  const weights: number[] = []
  for (let c = 0; c < cols; c++) {
    const headerW = measureCellWeight(headers[c] || '')
    const cellWeights = rows.map((r) => measureCellWeight(r[c] || '')).sort((a, b) => a - b)
    const p75 = cellWeights.length
      ? cellWeights[Math.min(cellWeights.length - 1, Math.floor(cellWeights.length * 0.75))]
      : headerW
    weights.push(Math.max(headerW, p75))
  }

  const totalW = weights.reduce((a, b) => a + b, 0) || 1
  const minPct = cols === 2 ? 22 : Math.max(12, Math.floor(66 / cols))
  const maxPct = cols === 2 ? 78 : Math.min(54, Math.ceil(165 / cols))

  const rawPcts = weights.map((w) => Math.max(minPct, Math.min(maxPct, (w / totalW) * 100)))
  const sumPct = rawPcts.reduce((a, b) => a + b, 0) || 100
  const scaled = rawPcts.map((p) => Number(((p / sumPct) * 100).toFixed(2)))
  const diff = Number((100 - scaled.reduce((a, b) => a + b, 0)).toFixed(2))
  if (scaled.length > 0 && diff !== 0) {
    scaled[scaled.length - 1] = Number((scaled[scaled.length - 1] + diff).toFixed(2))
  }
  return scaled
}

function renderHeadingInner(text: string): { hasEmoji: boolean; node: React.ReactNode } {
  const m = text.match(LEADING_EMOJI_RE)
  if (!m) return { hasEmoji: false, node: renderInline(text) }
  return {
    hasEmoji: true,
    node: (
      <>
        <span className="fc-md-h-emoji" aria-hidden="true" style={MD_HEADING_EMOJI_STYLE}>
          {m[1]}
        </span>
        <span>{renderInline(m[2])}</span>
      </>
    ),
  }
}

function renderTextWithDiff(line: string, prevLines: Set<string> | null, prevFull: string | undefined) {
  if (prevFull == null || !line.trim()) return renderInline(line)
  if (prevLines?.has(line.trim())) return renderInline(line)
  const cleanLine = line.replace(/\*\*/g, '')
  const cleanPrev = prevFull.replace(/\*\*/g, '')
  // 若旧文中存在相似行（同前缀或包含核心词），优先与最相近的旧行做精准词级 diff，否则与全文做词级 diff
  const prevArr = cleanPrev.split('\n').filter((l) => l.trim().length > 0)
  let bestPrev = ''
  let bestScore = 0
  for (const pl of prevArr) {
    let common = 0
    const shortLen = Math.min(pl.length, cleanLine.length)
    for (let k = 0; k < shortLen; k++) {
      if (pl[k] === cleanLine[k]) common++
    }
    if (common > bestScore) {
      bestScore = common
      bestPrev = pl
    }
  }
  const baseForDiff = bestScore >= Math.min(4, Math.floor(cleanLine.length * 0.25)) ? bestPrev : ''
  const spans = computeInlineAddedSpans(baseForDiff, cleanLine)
  if (!spans.some((s) => s.added)) return renderInline(line)
  return spans.map((seg, i) =>
    seg.added ? (
      <mark key={i} className="fc-edit-hl">
        {seg.text}
      </mark>
    ) : (
      <span key={i}>{seg.text}</span>
    ),
  )
}

/**
 * 暗黑瑞士风文档与表格渲染器：
 * 原生支持 GFM 表格（含对齐、转义竖线、智能列宽比例与防爆宽固定列布局）、代码块、标题阶梯（含单枚 emoji 锚点）、引文摘要、分割线、列表与字符级行内排版。
 */
function DarkroomMarkdownView({ content, prevContent }: Props) {
  const blocks = useMemo(() => parseDarkroomMarkdownBlocks(content || ''), [content])
  const prevLineSet = useMemo(() => {
    if (prevContent == null || prevContent === content) return null
    return new Set(
      prevContent
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.replace(/^\s*(?:#{1,6}\s+|[-*•]\s+|\d+\.\s+|>\s+)/, '').trim())
        .filter(Boolean),
    )
  }, [prevContent, content])
  const diffPrev = prevContent != null && prevContent !== content ? prevContent : undefined

  return (
    <div className="fc-md" style={MD_ROOT_STYLE}>
      {blocks.map((b, idx) => {
        if (b.type === 'hr') return <hr key={idx} className="fc-md-hr" />
        if (b.type === 'code') {
          return (
            <pre key={idx} className="fc-md-pre">
              <code>{b.code}</code>
            </pre>
          )
        }
        if (b.type === 'heading') {
          const { hasEmoji, node } = renderHeadingInner(b.text)
          const headingNode = diffPrev ? renderTextWithDiff(b.text, prevLineSet, diffPrev) : node
          const baseStyle = b.level === 1 ? MD_H1_STYLE : b.level === 2 ? MD_H2_STYLE : MD_H3_STYLE
          const style = hasEmoji && !diffPrev ? { ...baseStyle, ...MD_HEADING_FLEX_STYLE } : baseStyle
          if (b.level === 1) return <h3 key={idx} className="fc-md-h1" style={style}>{headingNode}</h3>
          if (b.level === 2) return <h4 key={idx} className="fc-md-h2" style={style}>{headingNode}</h4>
          return <h5 key={idx} className="fc-md-h3" style={style}>{headingNode}</h5>
        }
        if (b.type === 'table') {
          const colPcts = computeTableColPercents(b.headers, b.rows)
          const colCount = b.headers.length
          const rowCount = b.rows.length
          return (
            <div key={idx} className="fc-md-table-wrap" style={MD_TABLE_WRAP_STYLE}>
              <table className="fc-md-table">
                {colPcts && (
                  <colgroup>
                    {colPcts.map((pct, ci) => (
                      <col key={ci} style={{ width: `${pct}%` }} />
                    ))}
                  </colgroup>
                )}
                <thead>
                  <tr>
                    {b.headers.map((h, hi) => {
                      const align = b.alignments[hi]
                      const thStyle: React.CSSProperties = {
                        ...MD_TH_BASE_STYLE,
                        ...(hi === colCount - 1 ? { borderRight: 'none' } : undefined),
                        ...(align && align !== 'left' ? { textAlign: align } : undefined),
                      }
                      return (
                        <th key={hi} style={thStyle}>
                          {renderInline(h)}
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => {
                        const align = b.alignments[ci]
                        const tdStyle: React.CSSProperties = {
                          ...MD_TD_BASE_STYLE,
                          ...(ci === 0 && colCount >= 2 ? MD_TD_LEAD_COL_STYLE : undefined),
                          ...(ci === colCount - 1 ? { borderRight: 'none' } : undefined),
                          ...(ri === rowCount - 1 ? { borderBottom: 'none' } : undefined),
                          ...(align && align !== 'left' ? { textAlign: align } : undefined),
                        }
                        return (
                          <td key={ci} style={tdStyle}>
                            {renderInline(cell)}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        if (b.type === 'ul') {
          return (
            <ul key={idx} className="fc-md-list" style={MD_LIST_STYLE}>
              {b.items.map((it, ii) => (
                <li key={ii}>{renderTextWithDiff(it, prevLineSet, diffPrev)}</li>
              ))}
            </ul>
          )
        }
        if (b.type === 'ol') {
          return (
            <ol
              key={idx}
              className="fc-md-list is-ol"
              style={MD_LIST_STYLE}
              start={b.start !== 1 ? b.start : undefined}
            >
              {b.items.map((it, ii) => (
                <li key={ii}>{renderTextWithDiff(it, prevLineSet, diffPrev)}</li>
              ))}
            </ol>
          )
        }
        if (b.type === 'quote') {
          return (
            <blockquote key={idx} className="fc-md-quote" style={MD_QUOTE_STYLE}>
              {b.lines.map((ln, li) => (
                <div key={li}>{renderTextWithDiff(ln, prevLineSet, diffPrev)}</div>
              ))}
            </blockquote>
          )
        }
        return (
          <p key={idx} className="fc-md-p" style={MD_P_STYLE}>
            {b.lines.map((ln, li) => (
              <React.Fragment key={li}>
                {li > 0 && <br />}
                {renderTextWithDiff(ln, prevLineSet, diffPrev)}
              </React.Fragment>
            ))}
          </p>
        )
      })}
    </div>
  )
}

export default React.memo(DarkroomMarkdownView)
