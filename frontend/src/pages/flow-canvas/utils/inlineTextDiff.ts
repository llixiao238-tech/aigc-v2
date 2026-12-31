export interface InlineDiffSegment {
  text: string
  added: boolean
}

/** 按中文单字、英文词、数字、标点与空白切分，用于轻量词句级增量微亮 */
function tokenizeForInlineDiff(text: string): string[] {
  if (!text) return []
  return text.match(/[\u4E00-\u9FFF]|[A-Za-z0-9_]+|\s+|[^\s\u4E00-\u9FFFA-Za-z0-9_]/g) || []
}

function mergeSegments(raw: InlineDiffSegment[]): InlineDiffSegment[] {
  const out: InlineDiffSegment[] = []
  for (const seg of raw) {
    if (!seg.text) continue
    const last = out[out.length - 1]
    if (last && last.added === seg.added) {
      last.text += seg.text
    } else {
      out.push({ ...seg })
    }
  }
  return out
}

/**
 * 极简暗房阅读态增量高亮计算：仅返回新版文本及其中「新增/改写」片段标记（不输出删除线旧文）。
 * 短中文本走精确 Token LCS，超长文本自动降级为行级对比，确保零卡顿。
 */
export function computeInlineAddedSpans(prevText: string | undefined, nextText: string): InlineDiffSegment[] {
  if (!nextText) return []
  if (prevText == null) return [{ text: nextText, added: false }]
  if (prevText === nextText) return [{ text: nextText, added: false }]
  if (!prevText.trim()) return [{ text: nextText, added: true }]

  const a = tokenizeForInlineDiff(prevText)
  const b = tokenizeForInlineDiff(nextText)

  if (a.length * b.length > 160_000) {
    const prevLines = new Set(prevText.split('\n').map((l) => l.trim()).filter(Boolean))
    const lines = nextText.split('\n')
    const raw: InlineDiffSegment[] = []
    lines.forEach((ln, idx) => {
      const piece = idx < lines.length - 1 ? `${ln}\n` : ln
      const isAdded = Boolean(ln.trim()) && !prevLines.has(ln.trim())
      raw.push({ text: piece, added: isAdded })
    })
    return mergeSegments(raw)
  }

  // 裁剪公共前后缀，大幅缩小 DP 矩阵
  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix++
  }
  let suffix = 0
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++
  }

  const aMid = a.slice(prefix, a.length - suffix)
  const bMid = b.slice(prefix, b.length - suffix)
  const m = aMid.length
  const n = bMid.length

  const dp = new Uint16Array((m + 1) * (n + 1))
  const cols = n + 1
  for (let i = m - 1; i >= 0; i--) {
    const rowOff = i * cols
    const nextRowOff = (i + 1) * cols
    for (let j = n - 1; j >= 0; j--) {
      if (aMid[i] === bMid[j]) {
        dp[rowOff + j] = dp[nextRowOff + j + 1] + 1
      } else {
        const d1 = dp[nextRowOff + j]
        const d2 = dp[rowOff + j + 1]
        dp[rowOff + j] = d1 >= d2 ? d1 : d2
      }
    }
  }

  const raw: InlineDiffSegment[] = []
  if (prefix > 0) {
    raw.push({ text: b.slice(0, prefix).join(''), added: false })
  }

  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (aMid[i] === bMid[j]) {
      raw.push({ text: bMid[j], added: false })
      i++
      j++
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
      i++
    } else {
      raw.push({ text: bMid[j], added: true })
      j++
    }
  }
  while (j < n) {
    raw.push({ text: bMid[j], added: true })
    j++
  }

  if (suffix > 0) {
    raw.push({ text: b.slice(b.length - suffix).join(''), added: false })
  }

  return mergeSegments(raw)
}
