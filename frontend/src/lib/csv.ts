/** 轻量 CSV 工具：解析、生成、下载（Excel 友好，带 UTF-8 BOM） */

/** 解析 CSV 文本（支持双引号包裹、字段内逗号与换行） */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const source = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field.trim())
      field = ''
    } else if (ch === '\n') {
      row.push(field.trim())
      if (row.some((cell) => cell !== '')) rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  row.push(field.trim())
  if (row.some((cell) => cell !== '')) rows.push(row)
  return rows
}

/** 生成 CSV 文本；单元格含逗号/引号/换行时自动转义 */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = cell == null ? '' : String(cell)
          if (/[",\n]/.test(value)) {
            return '"' + value.replace(/"/g, '""') + '"'
          }
          return value
        })
        .join(','),
    )
    .join('\r\n')
}

/** 触发浏览器下载 CSV 文件 */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const content = '\uFEFF' + toCsv(rows)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.csv') ? filename : filename + '.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
