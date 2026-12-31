import { memo, useEffect, useMemo, useRef } from 'react'
import { Plus, X } from 'lucide-react'
import type { FlowTableData } from '../types'
import { computeTableColumnMetrics } from '../utils/tableDataUtils'

interface Props {
  data: FlowTableData
  onCommit: (next: FlowTableData) => void
  onBeginEdit?: () => void
  /** Agent 刚修改过的全部变动行索引（0-indexed），用于自动滚到首条变动行 */
  highlightedRows?: number[]
  /** Agent 刚整行新增的行索引（0-indexed） */
  addedRows?: number[]
  /** Agent 刚修改过的具体单元格（"rowIdx:colIdx"） */
  changedCells?: string[]
  highlightStamp?: number
}

/**
 * 极简暗房结构化表格卡编辑器：
 * - 按每列真实内容长度加权分配 <colgroup> 宽度（窄编号列自动收窄、长描述列舒展展开）
 * - 单元格采用 CSS Grid 自动换行多行编辑器，零单行截断、零横向溢出，点击即原位编辑
 * - 悬停淡现增删行列按钮，每次修改实时同步回 store 的 tableData + GFM Markdown content
 */
function DarkroomTableEditor({
  data,
  onCommit,
  onBeginEdit,
  highlightedRows,
  addedRows,
  changedCells,
  highlightStamp,
}: Props) {
  const editedRef = useRef(false)
  const scrollWrapRef = useRef<HTMLDivElement | null>(null)
  const headers = data.headers.length ? data.headers : ['列 1', '列 2', '列 3']
  const rows = data.rows.length ? data.rows : [headers.map(() => '')]
  const colMetrics = useMemo(() => computeTableColumnMetrics({ headers, rows }), [headers, rows])
  const addedRowSet = useMemo(
    () => (addedRows?.length ? new Set(addedRows) : null),
    [addedRows],
  )
  const changedCellSet = useMemo(
    () => (changedCells?.length ? new Set(changedCells) : null),
    [changedCells],
  )
  const fallbackRowSet = useMemo(
    () => (!addedRowSet && !changedCellSet && highlightedRows?.length ? new Set(highlightedRows) : null),
    [addedRowSet, changedCellSet, highlightedRows],
  )

  useEffect(() => {
    if (!highlightStamp || !highlightedRows?.length) return
    const firstRowIdx = Math.min(...highlightedRows)
    const raf = window.requestAnimationFrame(() => {
      const wrap = scrollWrapRef.current
      if (!wrap) return
      const rowEl = wrap.querySelector<HTMLTableRowElement>(`tbody tr[data-row-idx="${firstRowIdx}"]`)
      if (!rowEl) return
      // 直接在未缩放的局部滚动坐标系内计算 scrollTop，彻底规避 CSS transform: scale() 下 scrollIntoView 失效
      const targetTop = Math.max(0, rowEl.offsetTop - Math.round(wrap.clientHeight * 0.35))
      wrap.scrollTo({ top: targetTop, behavior: 'smooth' })
    })
    return () => window.cancelAnimationFrame(raf)
  }, [highlightStamp, highlightedRows])

  const ensureUndo = () => {
    if (!editedRef.current) {
      editedRef.current = true
      onBeginEdit?.()
    }
  }

  const updateHeader = (colIdx: number, val: string) => {
    ensureUndo()
    const nextHeaders = headers.map((h, i) => (i === colIdx ? val : h))
    onCommit({ headers: nextHeaders, rows })
  }

  const updateCell = (rowIdx: number, colIdx: number, val: string) => {
    ensureUndo()
    const nextRows = rows.map((r, ri) => {
      if (ri !== rowIdx) return r
      const copy = Array.from({ length: headers.length }, (_, ci) => r[ci] ?? '')
      copy[colIdx] = val
      return copy
    })
    onCommit({ headers, rows: nextRows })
  }

  const addRow = () => {
    editedRef.current = false
    onBeginEdit?.()
    onCommit({ headers, rows: [...rows, headers.map(() => '')] })
  }

  const removeRow = (rowIdx: number) => {
    if (rows.length <= 1) return
    editedRef.current = false
    onBeginEdit?.()
    onCommit({ headers, rows: rows.filter((_, i) => i !== rowIdx) })
  }

  const addCol = () => {
    editedRef.current = false
    onBeginEdit?.()
    const nextHeaders = [...headers, `列 ${headers.length + 1}`]
    const nextRows = rows.map((r) => [...r, ''])
    onCommit({ headers: nextHeaders, rows: nextRows })
  }

  const removeCol = (colIdx: number) => {
    if (headers.length <= 2) return
    editedRef.current = false
    onBeginEdit?.()
    onCommit({
      headers: headers.filter((_, i) => i !== colIdx),
      rows: rows.map((r) => r.filter((_, i) => i !== colIdx)),
    })
  }

  return (
    <div
      className="fc-table-editor"
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onBlur={() => {
        editedRef.current = false
      }}
    >
      <div className="fc-table-scroll" ref={scrollWrapRef}>
        <table className="fc-etable">
          <colgroup>
            {headers.map((_, ci) => (
              <col
                key={ci}
                style={{ width: `${colMetrics.colWidthsPct[ci] ?? 100 / headers.length}%` }}
              />
            ))}
            <col style={{ width: '28px' }} />
          </colgroup>
          <thead>
            <tr>
              {headers.map((h, ci) => (
                <th key={ci} className="fc-etable-th">
                  <div className="fc-etable-cell-wrap">
                    <div className="fc-etable-grow is-head" data-value={`${h || `列 ${ci + 1}`} `}>
                      <textarea
                        rows={1}
                        className="fc-etable-input is-head"
                        value={h}
                        placeholder={`列 ${ci + 1}`}
                        onChange={(e) => updateHeader(ci, e.target.value)}
                      />
                    </div>
                    {headers.length > 2 && (
                      <button
                        type="button"
                        className="fc-etable-del is-col"
                        title="删除列"
                        aria-label="删除列"
                        onClick={() => removeCol(ci)}
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th className="fc-etable-op-col">
                <button
                  type="button"
                  className="fc-etable-add-btn"
                  title="增加列"
                  aria-label="增加列"
                  onClick={addCol}
                >
                  <Plus size={12} />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => {
              const isAddedRow = Boolean(addedRowSet?.has(ri) || fallbackRowSet?.has(ri))
              return (
                <tr
                  key={ri}
                  data-row-idx={ri}
                  className={`fc-etable-tr ${isAddedRow ? 'is-recent-added' : ''}`}
                >
                  {headers.map((_, ci) => {
                    const cellVal = row[ci] ?? ''
                    const isCellEdited = !isAddedRow && Boolean(changedCellSet?.has(`${ri}:${ci}`))
                    return (
                      <td
                        key={ci}
                        className={`fc-etable-td ${isCellEdited ? 'is-recent-cell-edit' : ''}`}
                      >
                        <div className="fc-etable-grow" data-value={`${cellVal || ' '} `}>
                          <textarea
                            rows={1}
                            className="fc-etable-input"
                            value={cellVal}
                            placeholder="…"
                            onChange={(e) => updateCell(ri, ci, e.target.value)}
                          />
                        </div>
                      </td>
                    )
                  })}
                  <td className="fc-etable-op-col">
                    {rows.length > 1 && (
                      <button
                        type="button"
                        className="fc-etable-del is-row"
                        title="删除行"
                        aria-label="删除行"
                        onClick={() => removeRow(ri)}
                      >
                        <X size={10} />
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="fc-table-foot">
        <button type="button" className="fc-table-add-row" onClick={addRow}>
          <Plus size={12} />
          <span>添加行</span>
        </button>
      </div>
    </div>
  )
}

export default memo(DarkroomTableEditor)
