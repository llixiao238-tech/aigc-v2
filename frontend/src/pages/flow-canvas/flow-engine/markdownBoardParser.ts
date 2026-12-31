import type { FlowTableData } from '../types'
import { tryParseMarkdownTableData } from '../utils/tableDataUtils'

export type ParsedMarkdownBoardBlock =
  | { kind: 'display'; text: string }
  | { kind: 'title'; text: string }
  | { kind: 'body'; text: string }
  | { kind: 'divider' }
  | { kind: 'table'; markdown: string; tableData: FlowTableData; title?: string }

const MD_HR_RE = /^(?:---+|\*\*\*+|___+)\s*$/
const MD_TABLE_SEP_RE = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)+\|?\s*$/

/**
 * 将连续流式 Markdown 实时拆解为真实的 5 类画布独立原语序列：
 * - `# 标题`       → 44px `display` 无框自由文本
 * - `## / ### 标`  → 28px `title` 章节粗标题
 * - `---` / `***`  → 3.5px 纯白粗分割线
 * - GFM 表格       → 独占全宽的结构化可编辑表格卡（流式期间仅提交已完成换行的行，零残缺竖线闪烁）
 * - 正文/要点段落   → 18px `body` 无框自由文本（支持 **加粗**，相邻段落行自然聚合不碎裂）
 */
export function parseMarkdownBoardBlocks(
  rawMarkdown: string,
  isStreaming = false,
): ParsedMarkdownBoardBlock[] {
  const normalized = (rawMarkdown || '').replace(/\r\n/g, '\n')
  if (!normalized.trim()) return []

  const lines = normalized.split('\n')
  const blocks: ParsedMarkdownBoardBlock[] = []
  let i = 0
  let lastHeadingTitle: string | undefined

  const flushBodyLines = (buf: string[]) => {
    const text = buf.join('\n').trim()
    if (text) blocks.push({ kind: 'body', text })
    buf.length = 0
  }

  const bodyBuf: string[] = []

  while (i < lines.length) {
    const rawLine = lines[i]
    const trimmed = rawLine.trim()
    const isLastLine = i === lines.length - 1

    if (!trimmed) {
      flushBodyLines(bodyBuf)
      i++
      continue
    }

    // 流式末尾刚吐出 1~2 个 `-` / `*` / `#` / `|` 时暂缓渲染，避免闪出残缺符号
    if (isStreaming && isLastLine && /^(?:#{1,6}|-{1,2}|\*{1,2}|_{1,2}|\|[^|\n]*)$/.test(trimmed)) {
      break
    }

    // 水平粗分割线
    if (MD_HR_RE.test(trimmed)) {
      flushBodyLines(bodyBuf)
      blocks.push({ kind: 'divider' })
      i++
      continue
    }

    // 一级主标题 (# )
    const h1 = trimmed.match(/^#\s+(.+)$/)
    if (h1) {
      flushBodyLines(bodyBuf)
      const text = h1[1].trim()
      if (text) {
        blocks.push({ kind: 'display', text })
        lastHeadingTitle = text
      }
      i++
      continue
    }

    // 二至六级章节粗标题 (## ~ ######)
    const hSub = trimmed.match(/^#{2,6}\s+(.+)$/)
    if (hSub) {
      flushBodyLines(bodyBuf)
      const text = hSub[1].trim()
      if (text) {
        blocks.push({ kind: 'title', text })
        lastHeadingTitle = text
      }
      i++
      continue
    }

    // GFM 表格（表头行 + 分隔行 + 数据行）
    if (trimmed.includes('|') && i + 1 < lines.length && MD_TABLE_SEP_RE.test(lines[i + 1].trim())) {
      flushBodyLines(bodyBuf)
      const tableLines: string[] = [lines[i], lines[i + 1]]
      let j = i + 2
      while (j < lines.length) {
        const rowLine = lines[j]
        const rowTrim = rowLine.trim()
        if (!rowTrim || !rowTrim.includes('|')) break
        // 流式模式下，跳过末尾尚未换行的半截表格行，确保表格逐整行清晰生长
        if (isStreaming && j === lines.length - 1) break
        tableLines.push(rowLine)
        j++
      }
      const md = tableLines.join('\n')
      const parsed = tryParseMarkdownTableData(md)
      if (parsed) {
        blocks.push({
          kind: 'table',
          markdown: md,
          tableData: parsed,
          title: lastHeadingTitle,
        })
      }
      i = j
      continue
    }

    // 若流式末尾刚吐完表格第一行（还没吐出 `|---|` 分隔行），先等待分隔行到达，不误渲染成普通文本
    if (isStreaming && trimmed.startsWith('|') && i >= lines.length - 2) {
      break
    }

    bodyBuf.push(rawLine.trimEnd())
    i++
  }

  flushBodyLines(bodyBuf)
  return blocks
}
