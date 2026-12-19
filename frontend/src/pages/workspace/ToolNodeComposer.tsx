import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Box, FileText, Film, Image as ImageIcon, Loader2, Music, Video } from 'lucide-react'
import { api } from '../../api/client'
import type { QuickSkillItem } from './agentTypes'
import { MODALITY_LABEL, type ModalityKind } from './atomicTools'
import { getBodyZoom, getFixedViewport } from './menuPosition'
import { materialMatchesModalities } from './toolInputs'
import {
  getNodeModality,
  getPrimaryTake,
  isContainerType,
  type WorkflowNode,
  type WorkflowPromptRef,
  type WorkspaceNode,
} from './types'
import { useWorkflowStore } from './workflowStore'
import { useWorkspaceStore } from './workspaceStore'

interface TriggerState {
  kind: 'ref' | 'skill'
  query: string
  node: Text
  startOffset: number
  endOffset: number
}

interface Props {
  value: string
  placeholder: string
  /** 提示词 @素材名 引用 → 上游节点映射（用于渲染 chip 缩略图与解析素材名称） */
  refs: WorkflowPromptRef[]
  /** 已挂载的技能（由后端预载正文，不写入提示词文本） */
  skills: Array<{ id: string; name: string }>
  /** 已连入的上游节点（按 id 查缩略图与素材名） */
  upstreams: WorkflowNode[]
  /** 当前节点允许 @ 引用的素材模态（缺省时不限制） */
  allowedModalities?: ModalityKind[]
  onChange: (next: string) => void
  onSkillsChange: (next: Array<{ id: string; name: string }>) => void
  /** @ 选中素材：返回绑定的引用条目（含素材名称与上游节点 ID） */
  onPickMaterial: (material: WorkspaceNode) => WorkflowPromptRef | null
  /** 空间标注编号 → 标记颜色映射（用于渲染 [区域1] / [框2] / [点3] 彩色行内芯片） */
  annotationColors?: Record<number, string>
  /** 鼠标悬停到空间标注芯片时回传编号，联动高亮主视口对应标记 */
  onHoverAnnotation?: (n: number | null) => void
}

interface ChipThumb {
  url?: string
  media?: 'IMAGE' | 'VIDEO'
}

interface ResolvedRefEntry {
  key: string
  n: number
  title: string
  aliases: string[]
  thumb: ChipThumb
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 构造 @素材名 行内 chip（不可编辑、原子删除、悬停可移除） */
function buildChip(tokenKey: string, title: string, thumb: ChipThumb): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = `ic-token is-ref${thumb.url ? ' has-thumb' : ''}`
  span.contentEditable = 'false'
  span.dataset.tokenType = 'ref'
  span.dataset.tokenKey = tokenKey
  span.dataset.tokenTitle = title
  span.title = `@${title}`

  const rmBtn = document.createElement('button')
  rmBtn.type = 'button'
  rmBtn.className = 'ic-token-rm'
  rmBtn.title = '移除该参考'
  rmBtn.setAttribute('aria-label', '移除该参考')
  rmBtn.textContent = '×'
  rmBtn.dataset.tokenRemove = '1'

  if (thumb.url) {
    const thumbWrap = document.createElement('span')
    thumbWrap.className = 'ic-token-thumb'
    if (thumb.media === 'VIDEO') {
      const vid = document.createElement('video')
      vid.src = thumb.url
      vid.muted = true
      vid.preload = 'metadata'
      vid.playsInline = true
      vid.setAttribute('draggable', 'false')
      thumbWrap.appendChild(vid)
    } else {
      const img = document.createElement('img')
      img.src = thumb.url
      img.alt = ''
      img.draggable = false
      thumbWrap.appendChild(img)
    }
    thumbWrap.appendChild(rmBtn)
    span.appendChild(thumbWrap)
  } else {
    const sigilWrap = document.createElement('span')
    sigilWrap.className = 'ic-token-sigil'
    const sigilChar = document.createElement('span')
    sigilChar.className = 'ic-token-sigil-char'
    sigilChar.textContent = '@'
    sigilWrap.appendChild(sigilChar)
    sigilWrap.appendChild(rmBtn)
    span.appendChild(sigilWrap)
  }

  const label = document.createElement('span')
  label.className = 'ic-token-label'
  label.textContent = title
  span.appendChild(label)

  return span
}

/** 构造技能 chip（/技能名，仅作挂载标记，不写入提示词文本） */
function buildSkillChip(skill: { id: string; name: string }): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = 'ic-token is-skill'
  span.contentEditable = 'false'
  span.dataset.tokenType = 'skill'
  span.dataset.tokenKey = skill.id
  span.dataset.tokenTitle = skill.name
  span.title = `已挂载技能：${skill.name}`

  const rmBtn = document.createElement('button')
  rmBtn.type = 'button'
  rmBtn.className = 'ic-token-rm'
  rmBtn.title = '卸载该技能'
  rmBtn.setAttribute('aria-label', '卸载该技能')
  rmBtn.textContent = '×'
  rmBtn.dataset.tokenRemove = '1'

  const sigilWrap = document.createElement('span')
  sigilWrap.className = 'ic-token-sigil'
  const sigilChar = document.createElement('span')
  sigilChar.className = 'ic-token-sigil-char'
  sigilChar.textContent = '/'
  sigilWrap.appendChild(sigilChar)
  sigilWrap.appendChild(rmBtn)
  span.appendChild(sigilWrap)

  const label = document.createElement('span')
  label.className = 'ic-token-label'
  label.textContent = skill.name
  span.appendChild(label)

  return span
}

/** 构造空间标注 chip（[区域N] / [框N] / [点N]，带对应标注色点，悬停联动高亮，键盘退格原子删除） */
function buildAnnotationChip(
  kindLabel: '区域' | '框' | '点',
  n: number,
  color?: string,
): HTMLSpanElement {
  const accent = color || '#3a82f6'
  const span = document.createElement('span')
  span.className = 'ic-token is-annot'
  span.contentEditable = 'false'
  span.dataset.tokenType = 'annot'
  span.dataset.tokenKey = String(n)
  span.dataset.tokenTitle = `${kindLabel}${n}`
  span.style.setProperty('--annot-color', accent)
  span.title = `画布标注：${kindLabel}${n}（退格键可同步删除）`

  const sigilWrap = document.createElement('span')
  sigilWrap.className = 'ic-token-sigil'
  const dot = document.createElement('span')
  dot.className = 'ic-token-sigil-char ic-annot-dot'
  dot.style.background = accent
  sigilWrap.appendChild(dot)
  span.appendChild(sigilWrap)

  const label = document.createElement('span')
  label.className = 'ic-token-label'
  label.textContent = `${kindLabel}${n}`
  span.appendChild(label)

  return span
}

/** DOM → 纯文本（@图N 与 [区域N]/[框N]/[点N] 还原为标记；技能 chip 不参与文本） */
function serializeEditor(root: HTMLElement): string {
  let out = ''
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.textContent || '').replace(/\u00A0/g, ' ')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement
    if (el.dataset.tokenType === 'skill') return
    if (el.dataset.tokenType === 'ref') {
      out += `@${el.dataset.tokenTitle || ''}`
      return
    }
    if (el.dataset.tokenType === 'annot') {
      out += `[${el.dataset.tokenTitle || ''}]`
      return
    }
    if (el.tagName === 'BR') {
      out += '\n'
      return
    }
    el.childNodes.forEach(walk)
  }
  root.childNodes.forEach(walk)
  return out.replace(/\u200B/g, '')
}

/** 从 DOM 读出当前已挂载的技能 id 列表（保持出现顺序） */
function collectSkillIds(root: HTMLElement): string[] {
  const ids: string[] = []
  root.querySelectorAll<HTMLElement>('.ic-token[data-token-type="skill"]').forEach((el) => {
    const id = el.dataset.tokenKey || ''
    if (id && !ids.includes(id)) ids.push(id)
  })
  return ids
}

/** 纯文本 → DOM（@素材名 引用与 [区域N]/[框N]/[点N] 渲染为行内 chip，同时兼容历史 @图N 展示为真实素材名） */
function renderValueToDom(
  root: HTMLElement,
  value: string,
  refEntries: ResolvedRefEntry[],
  annotColorOf?: (n: number) => string | undefined,
) {
  root.innerHTML = ''
  const frag = document.createDocumentFragment()

  const aliasToEntry = new Map<string, ResolvedRefEntry>()
  const aliasList: string[] = []
  for (const entry of refEntries) {
    for (const alias of entry.aliases) {
      if (!alias || aliasToEntry.has(alias)) continue
      aliasToEntry.set(alias, entry)
      aliasList.push(alias)
    }
  }
  aliasList.sort((a, b) => b.length - a.length)

  const annotPattern = annotColorOf ? '\\[(区域|框|点)(\\d+)\\]' : null
  const refPattern = aliasList.length > 0 ? `@(${aliasList.map(escapeRegExp).join('|')})` : null
  if (!refPattern && !annotPattern) {
    if (value) frag.appendChild(document.createTextNode(value))
    root.appendChild(frag)
    return
  }
  const combined =
    refPattern && annotPattern ? `${refPattern}|${annotPattern}` : (refPattern || annotPattern)!
  const re = new RegExp(combined, 'g')

  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(value))) {
    if (m.index > last) frag.appendChild(document.createTextNode(value.slice(last, m.index)))
    if (refPattern && m[1]) {
      const entry = aliasToEntry.get(m[1])
      if (entry) {
        frag.appendChild(buildChip(entry.key, entry.title, entry.thumb))
      } else {
        frag.appendChild(document.createTextNode(m[0]))
      }
    } else if (annotPattern) {
      const kindIdx = refPattern ? 2 : 1
      const numIdx = refPattern ? 3 : 2
      if (m[kindIdx] && m[numIdx]) {
        const n = Number(m[numIdx])
        frag.appendChild(buildAnnotationChip(m[kindIdx] as '区域' | '框' | '点', n, annotColorOf?.(n)))
      }
    }
    last = m.index + m[0].length
  }
  if (last < value.length) frag.appendChild(document.createTextNode(value.slice(last)))
  root.appendChild(frag)
}

function materialThumb(mat: WorkspaceNode): ChipThumb {
  const take = getPrimaryTake(mat)
  if (!take?.url) return {}
  if (take.kind === 'VIDEO') return { url: take.url, media: 'VIDEO' }
  if (take.kind === 'IMAGE') return { url: take.url, media: 'IMAGE' }
  return {}
}

/**
 * 工具节点提示词输入框（与对话输入框同一套交互）：
 * - @ 引用项目素材 → 自动按当前节点支持的模态过滤，创建/复用上游 source 节点并连线，直接插入 @素材名 芯片
 * - / 装载技能 → 挂载为技能 chip，运行时由后端预载技能正文，不污染提示词文本
 * - 标记渲染为带缩略图的行内 chip，可原子删除
 */
export default function ToolNodeComposer({
  value,
  placeholder,
  refs,
  skills,
  upstreams,
  allowedModalities,
  onChange,
  onSkillsChange,
  onPickMaterial,
  annotationColors,
  onHoverAnnotation,
}: Props) {
  const projectId = useWorkflowStore((s) => s.projectId)
  const materials = useWorkspaceStore((s) => s.nodes)

  const editorRef = useRef<HTMLDivElement>(null)
  const composingRef = useRef(false)
  const lastValueRef = useRef<string>(value)
  const [hasContent, setHasContent] = useState(Boolean(value))
  const [trigger, setTrigger] = useState<TriggerState | null>(null)
  const [swallowClicks, setSwallowClicks] = useState(false)
  const [popActiveIdx, setPopActiveIdx] = useState(0)
  const [skillItems, setSkillItems] = useState<QuickSkillItem[]>([])
  const [skillLoading, setSkillLoading] = useState(false)
  const [anchorRect, setAnchorRect] = useState<{ left: number; top: number; bottom: number; width: number } | null>(
    null,
  )

  const triggerRef = useRef<TriggerState | null>(null)
  triggerRef.current = trigger

  const resolvedRefs = useMemo<ResolvedRefEntry[]>(() => {
    return refs.map((r) => {
      const up = upstreams.find((u) => u.id === r.wfNodeId)
      const thumb: ChipThumb = !up?.outputUrl
        ? {}
        : up.kind === 'VIDEO' || up.kind === 'EDIT'
          ? { url: up.outputUrl, media: 'VIDEO' }
          : up.kind === 'IMAGE'
            ? { url: up.outputUrl, media: 'IMAGE' }
            : {}
      const title = (r.title || up?.title || '').trim() || `素材${r.n}`
      const aliases = [title]
      const legacy = `图${r.n}`
      if (legacy !== title) aliases.push(legacy)
      return {
        key: r.wfNodeId,
        n: r.n,
        title,
        aliases,
        thumb,
      }
    })
  }, [refs, upstreams])

  const resolvedRefsRef = useRef(resolvedRefs)
  resolvedRefsRef.current = resolvedRefs

  const annotColorsRef = useRef(annotationColors)
  annotColorsRef.current = annotationColors
  const hasAnnotations = Boolean(annotationColors)
  const annotColorOf = useMemo(
    () => (hasAnnotations ? (n: number) => annotColorsRef.current?.[n] : undefined),
    [hasAnnotations],
  )

  const skillsRef = useRef(skills)
  skillsRef.current = skills

  /** 让 DOM 里的技能 chip 与 skills 列表一致（外部删除 / 撤销 / 首次渲染都走这里） */
  const syncSkillChips = useCallback((el: HTMLElement, list: Array<{ id: string; name: string }>) => {
    const wanted = new Set(list.map((s) => s.id))
    el.querySelectorAll<HTMLElement>('.ic-token[data-token-type="skill"]').forEach((chip) => {
      if (!wanted.has(chip.dataset.tokenKey || '')) chip.remove()
    })
    const existing = new Set(
      Array.from(el.querySelectorAll<HTMLElement>('.ic-token[data-token-type="skill"]')).map(
        (c) => c.dataset.tokenKey || '',
      ),
    )
    for (const sk of list) {
      if (existing.has(sk.id)) continue
      const last = el.lastChild
      if (last && last.nodeType === Node.TEXT_NODE && !/\s$/.test(last.textContent || '')) {
        el.appendChild(document.createTextNode(' '))
      } else if (!last) {
        el.appendChild(document.createTextNode(' '))
      }
      el.appendChild(buildSkillChip(sk))
      el.appendChild(document.createTextNode(' '))
    }
  }, [])

  /** 光标归位到编辑器最前端 */
  const caretToStart = useCallback((el: HTMLElement) => {
    const sel = window.getSelection()
    if (!sel) return
    const range = document.createRange()
    range.setStart(el, 0)
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)
  }, [])

  /** 只剩空白（空格 / nbsp / 残留 <br>）时清空，返回是否发生了清理 */
  const clearIfBlank = useCallback((el: HTMLElement) => {
    if (el.querySelector('.ic-token')) return false
    if ((el.textContent || '').replace(/\u200B/g, '').trim() !== '') return false
    if (!el.firstChild) return false
    el.innerHTML = ''
    return true
  }, [])

  const commit = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const text = serializeEditor(el)
    lastValueRef.current = text
    const hasChips = el.querySelector('.ic-token') !== null
    setHasContent(text.trim().length > 0 || hasChips)
    onChange(text)

    // 空态：清掉浏览器残留的空白 / <br>，并把光标放回最前端（占位文字绝对定位，不占位）
    if (clearIfBlank(el)) {
      caretToStart(el)
    }

    // 技能 chip 被删除时同步卸载（技能不进文本，必须单独回写）
    const currentIds = collectSkillIds(el)
    const prev = skillsRef.current
    const prevIds = prev.map((s) => s.id)
    if (currentIds.length !== prevIds.length || currentIds.some((id, i) => id !== prevIds[i])) {
      onSkillsChange(prev.filter((s) => currentIds.includes(s.id)))
    }
  }, [caretToStart, clearIfBlank, onChange, onSkillsChange])

  // 外部值变化（撤销、画布标注回传、标记被同步回收等）时重建 DOM
  useLayoutEffect(() => {
    const el = editorRef.current
    if (!el) return
    if (value === lastValueRef.current) return
    lastValueRef.current = value
    renderValueToDom(el, value, resolvedRefsRef.current, annotColorOf)
    syncSkillChips(el, skillsRef.current)
    clearIfBlank(el)
    setHasContent(value.trim().length > 0)
  }, [clearIfBlank, value, syncSkillChips, annotColorOf])

  // 技能列表外部变化（撤销、清空）时对齐 chip
  useLayoutEffect(() => {
    const el = editorRef.current
    if (!el) return
    syncSkillChips(el, skills)
  }, [skills, syncSkillChips])

  // 首次挂载渲染
  useLayoutEffect(() => {
    const el = editorRef.current
    if (!el) return
    renderValueToDom(el, value, resolvedRefsRef.current, annotColorOf)
    syncSkillChips(el, skillsRef.current)
    setHasContent(value.trim().length > 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const detectTrigger = useCallback(() => {
    if (composingRef.current) return
    const el = editorRef.current
    const sel = window.getSelection()
    if (!el || !sel || !sel.isCollapsed || sel.rangeCount === 0) {
      setTrigger(null)
      return
    }
    const range = sel.getRangeAt(0)
    if (!el.contains(range.startContainer) || range.startContainer.nodeType !== Node.TEXT_NODE) {
      setTrigger(null)
      return
    }
    const textNode = range.startContainer as Text
    const caret = range.startOffset
    const before = (textNode.textContent || '').slice(0, caret)
    const m = before.match(/([@／/])([^\s\u00A0@／/]*)$/)
    if (m) {
      const mark = m[1]
      const query = m[2] || ''
      const startOffset = caret - (mark + query).length
      const prevChar = startOffset > 0 ? before[startOffset - 1] : ''
      const isUrlSlash =
        (mark === '/' || mark === '／') && (prevChar === ':' || prevChar === '/' || /[a-zA-Z0-9.]/.test(prevChar))
      const isEmailAt = mark === '@' && /[a-zA-Z0-9._-]/.test(prevChar)
      if (!isUrlSlash && !isEmailAt) {
        setTrigger({ kind: mark === '@' ? 'ref' : 'skill', query, node: textNode, startOffset, endOffset: caret })
        setPopActiveIdx(0)
        return
      }
    }
    setTrigger(null)
  }, [])

  const materialCandidates = useMemo(() => {
    if (trigger?.kind !== 'ref') return []
    const kw = trigger.query.trim().toLowerCase()
    const rank = (n: WorkspaceNode) => {
      const m = getNodeModality(n)
      if (m === 'IMAGE') return 0
      if (m === 'VIDEO' || m === 'EDIT') return 1
      if (m === 'AUDIO') return 2
      if (m === 'DOCUMENT') return 3
      return 4
    }
    return materials
      .filter((n) => !isContainerType(n.nodeType))
      .filter((n) => (allowedModalities ? materialMatchesModalities(n, allowedModalities) : true))
      .filter((n) => !kw || `${n.title} ${n.description || ''}`.toLowerCase().includes(kw))
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 12)
  }, [materials, trigger, allowedModalities])

  const allowedModalityLabel = useMemo(() => {
    if (!allowedModalities?.length) return '项目'
    return allowedModalities.map((m) => MODALITY_LABEL[m]).join(' / ')
  }, [allowedModalities])

  // / 技能检索（与对话同一套接口）
  useEffect(() => {
    if (trigger?.kind !== 'skill' || !projectId) return
    let cancelled = false
    setSkillLoading(true)
    const q = trigger.query.trim()
    const timer = window.setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ q, page: '0', size: '12' })
        const res = await api<QuickSkillItem[] | { items: QuickSkillItem[] }>(
          `/api/workshop/projects/${projectId}/agent/skills/quick-search?${qs.toString()}`,
        )
        if (cancelled) return
        setSkillItems(Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [])
      } catch {
        if (!cancelled) setSkillItems([])
      } finally {
        if (!cancelled) setSkillLoading(false)
      }
    }, 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [trigger?.kind, trigger?.query, projectId])

  const activeList = trigger?.kind === 'ref' ? materialCandidates : skillItems
  const activeListLen = activeList.length

  useEffect(() => {
    if (popActiveIdx >= activeListLen) setPopActiveIdx(0)
  }, [activeListLen, popActiveIdx])

  // 浮层锚点（body 内 fixed 坐标系，兼容 body zoom）
  useEffect(() => {
    if (!trigger) return
    const update = () => {
      const r = editorRef.current?.getBoundingClientRect()
      if (!r) return
      const z = getBodyZoom()
      setAnchorRect({ left: r.left / z, top: r.top / z, bottom: r.bottom / z, width: r.width / z })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [trigger])

  // 点击空白处收起浮层
  useEffect(() => {
    if (!trigger) return
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('.tn-pop')) return
      if (editorRef.current?.contains(target)) return
      setTrigger(null)
    }
    document.addEventListener('mousedown', onDocMouseDown)
    return () => document.removeEventListener('mousedown', onDocMouseDown)
  }, [trigger])

  const replaceTriggerRange = useCallback((): Range | null => {
    const trig = triggerRef.current
    const el = editorRef.current
    if (!trig || !el) return null
    if (!el.contains(trig.node)) {
      // 触发词所在的文本节点已被重建：退化为从末尾文本里剥掉残留的 /query
      const last = el.lastChild
      if (last && last.nodeType === Node.TEXT_NODE) {
        last.textContent = (last.textContent || '').replace(/[@／/][^\s\u00A0@／/]*$/, '')
      }
      return null
    }
    const range = document.createRange()
    const maxLen = trig.node.textContent?.length ?? 0
    range.setStart(trig.node, Math.min(trig.startOffset, maxLen))
    range.setEnd(trig.node, Math.min(trig.endOffset, maxLen))
    range.deleteContents()
    return range
  }, [])

  const placeCaretAfter = useCallback((node: Node) => {
    const sel = window.getSelection()
    if (!sel) return
    const range = document.createRange()
    range.setStartAfter(node)
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)
  }, [])

  /** 在触发词处插入；触发词已失效时退化为当前选区，再不行就追加到末尾 */
  const insertAtCaret = useCallback(
    (node: Node, trailing: Node) => {
      const el = editorRef.current
      if (!el) return false
      let range = replaceTriggerRange()
      if (!range) {
        const sel = window.getSelection()
        if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
          range = sel.getRangeAt(0).cloneRange()
          range.deleteContents()
        }
      }
      if (range) {
        range.insertNode(trailing)
        range.insertNode(node)
        placeCaretAfter(trailing)
      } else {
        el.appendChild(node)
        el.appendChild(trailing)
        if (document.activeElement === el) placeCaretAfter(trailing)
      }
      return true
    },
    [placeCaretAfter, replaceTriggerRange],
  )

  /** 关闭浮层，并短暂吞掉紧随其后的鼠标事件（防止连点/双击穿透到画布把节点卡片点收起） */
  const closePop = useCallback(() => {
    setTrigger(null)
    setSwallowClicks(true)
    window.setTimeout(() => setSwallowClicks(false), 260)
  }, [])

  const handlePickRef = useCallback(
    (mat: WorkspaceNode) => {
      const el = editorRef.current
      if (!el) return
      const picked = onPickMaterial(mat)
      closePop()
      if (!picked) return
      const refTitle = (picked.title || mat.title || '素材').trim()
      // 同一参考已存在标记时不再重复插入
      const alreadyExists = Array.from(el.querySelectorAll<HTMLElement>('.ic-token[data-token-type="ref"]')).some(
        (tok) => tok.dataset.tokenKey === picked.wfNodeId,
      )
      if (alreadyExists) {
        replaceTriggerRange()
        commit()
        return
      }
      insertAtCaret(buildChip(picked.wfNodeId, refTitle, materialThumb(mat)), document.createTextNode(' '))
      commit()
    },
    [closePop, commit, insertAtCaret, onPickMaterial, replaceTriggerRange],
  )

  const handlePickSkill = useCallback(
    (sk: QuickSkillItem) => {
      closePop()
      const next = skillsRef.current.some((x) => x.id === sk.externalId)
        ? skillsRef.current
        : [...skillsRef.current, { id: sk.externalId, name: sk.name }]
      skillsRef.current = next
      const el = editorRef.current
      // 清掉触发词，再按 skills 列表补 chip（技能不写进提示词文本）
      replaceTriggerRange()
      if (el) syncSkillChips(el, next)
      onSkillsChange(next)
      commit()
    },
    [closePop, commit, onSkillsChange, replaceTriggerRange, syncSkillChips],
  )

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (composingRef.current) return

    if (trigger) {
      if (e.key === 'Escape') {
        e.preventDefault()
        setTrigger(null)
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (activeListLen > 0) setPopActiveIdx((i) => Math.min(activeListLen - 1, i + 1))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (activeListLen > 0) setPopActiveIdx((i) => Math.max(0, i - 1))
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        if (trigger.kind === 'ref' && materialCandidates[popActiveIdx]) {
          handlePickRef(materialCandidates[popActiveIdx])
        } else if (trigger.kind === 'skill' && skillItems[popActiveIdx]) {
          handlePickSkill(skillItems[popActiveIdx])
        } else {
          setTrigger(null)
        }
        return
      }
    }

    // chip 原子删除，避免光标卡死
    if (e.key === 'Backspace' || e.key === 'Delete') {
      const el = editorRef.current
      const sel = window.getSelection()
      if (el && sel && sel.isCollapsed && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0)
        const { startContainer, startOffset } = range
        let adjacent: Node | null = null
        if (e.key === 'Backspace') {
          if (startContainer === el && startOffset > 0) adjacent = el.childNodes[startOffset - 1]
          else if (startContainer.nodeType === Node.TEXT_NODE && startOffset === 0)
            adjacent = startContainer.previousSibling
        } else {
          if (startContainer === el && startOffset < el.childNodes.length) adjacent = el.childNodes[startOffset]
          else if (
            startContainer.nodeType === Node.TEXT_NODE &&
            startOffset === (startContainer.textContent || '').length
          )
            adjacent = startContainer.nextSibling
        }
        if (
          adjacent &&
          adjacent.nodeType === Node.ELEMENT_NODE &&
          (adjacent as HTMLElement).classList.contains('ic-token')
        ) {
          e.preventDefault()
          adjacent.parentNode?.removeChild(adjacent)
          commit()
          return
        }
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      try {
        document.execCommand('insertLineBreak')
      } catch {
        // 忽略：退化为不换行
      }
      commit()
    }
  }

  const handleInput = () => {
    commit()
    detectTrigger()
  }

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    const rmBtn = target?.closest<HTMLElement>('[data-token-remove="1"]')
    if (rmBtn) {
      e.preventDefault()
      e.stopPropagation()
      rmBtn.closest<HTMLElement>('.ic-token')?.remove()
      commit()
      editorRef.current?.focus()
      return
    }
    // 空白态点击：浏览器会把光标放到残留空白之后，这里强制回到最前端
    const el = editorRef.current
    if (el && clearIfBlank(el)) caretToStart(el)
    detectTrigger()
  }

  const handleEditorFocus = () => {
    const el = editorRef.current
    if (el && clearIfBlank(el)) caretToStart(el)
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    const plain = e.clipboardData?.getData('text/plain') || ''
    if (!plain) return
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return
    const range = sel.getRangeAt(0)
    range.deleteContents()
    const tn = document.createTextNode(plain)
    range.insertNode(tn)
    placeCaretAfter(tn)
    commit()
    detectTrigger()
  }

  const renderNodeIcon = (n: WorkspaceNode) => {
    if (n.nodeType === 'DOCUMENT') return <FileText size={13.5} style={{ color: 'var(--c-brown)' }} />
    if (n.nodeType === 'SCENE_3D') return <Box size={13.5} style={{ color: 'var(--c-violet)' }} />
    if (n.nodeType === 'EDIT') return <Film size={13.5} style={{ color: 'var(--c-pink)' }} />
    if (n.mediaKind === 'AUDIO' || n.mediaKind === 'MUSIC') return <Music size={13.5} style={{ color: 'var(--c-green)' }} />
    if (n.mediaKind === 'VIDEO') return <Video size={13.5} style={{ color: 'var(--c-mint)' }} />
    return <ImageIcon size={13.5} style={{ color: 'var(--c-blue)' }} />
  }

  const { width: vw, height: vh } = trigger ? getFixedViewport() : { width: 0, height: 0 }
  const popW = anchorRect ? Math.min(320, Math.max(220, anchorRect.width)) : 260
  const popMaxH = 268
  const openAbove = Boolean(anchorRect && anchorRect.bottom + 8 + popMaxH > vh - 10 && anchorRect.top > 180)
  const popLeft = anchorRect ? Math.max(10, Math.min(anchorRect.left, vw - popW - 10)) : 10
  const popStyle: React.CSSProperties = openAbove
    ? { position: 'fixed', left: popLeft, bottom: Math.max(10, vh - anchorRect!.top + 8), width: popW }
    : { position: 'fixed', left: popLeft, top: anchorRect ? anchorRect.bottom + 8 : 80, width: popW }

  return (
    <div className="tn-composer">
      <div
        ref={editorRef}
        className={`tn-composer-editor${hasContent ? '' : ' is-empty'}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="提示词输入框"
        data-placeholder={placeholder}
        onCompositionStart={() => {
          composingRef.current = true
        }}
        onCompositionEnd={() => {
          composingRef.current = false
          handleInput()
        }}
        onInput={handleInput}
        onKeyDown={(e) => {
          // 输入期间不触发画布全局快捷键（删除节点 / Esc 收起卡片 / 空格平移等）
          e.stopPropagation()
          handleKeyDown(e)
        }}
        onKeyUp={(e) => {
          e.stopPropagation()
          if (!composingRef.current) detectTrigger()
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onMouseMove={(e) => {
          if (!onHoverAnnotation) return
          const chip = (e.target as HTMLElement).closest<HTMLElement>('.ic-token[data-token-type="annot"]')
          onHoverAnnotation(chip ? Number(chip.dataset.tokenKey) : null)
        }}
        onMouseLeave={() => onHoverAnnotation?.(null)}
        onClick={handleEditorClick}
        onFocus={handleEditorFocus}
        onPaste={handlePaste}
      />

      {(trigger || swallowClicks) &&
        createPortal(
          // 浮层打开期间吞掉所有鼠标事件：避免点击穿透到画布触发「空白处点击 → 节点卡片收起」
          <div
            className="ws-v4-root"
            style={{ position: 'fixed', inset: 0, zIndex: 320 }}
            onMouseDown={(e) => {
              e.stopPropagation()
              if (trigger && !(e.target as HTMLElement).closest('.tn-pop')) setTrigger(null)
            }}
            onMouseUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            {trigger && (
            <div className="tn-pop" style={popStyle}>
              <div className="cpop-head">
                <span>
                  {trigger.kind === 'ref' ? `引用${allowedModalityLabel}素材` : '装载技能'}
                  {trigger.query ? ` · ${trigger.query}` : ''}
                </span>
                <span className="tabular">{activeListLen}</span>
              </div>

              {trigger.kind === 'ref' ? (
                materialCandidates.length > 0 ? (
                  materialCandidates.map((n, idx) => {
                    const primary = getPrimaryTake(n)
                    return (
                      <button
                        key={n.id}
                        type="button"
                        className={`cpop-row ${idx === popActiveIdx ? 'is-active' : ''}`}
                        onMouseDown={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          handlePickRef(n)
                        }}
                        onMouseEnter={() => setPopActiveIdx(idx)}
                      >
                        <span className="cpop-thumb">
                          {primary?.kind === 'IMAGE' && primary.url ? (
                            <img src={primary.url} alt="" loading="lazy" />
                          ) : primary?.kind === 'VIDEO' && primary.url ? (
                            <video src={primary.url} muted preload="metadata" playsInline />
                          ) : (
                            renderNodeIcon(n)
                          )}
                        </span>
                        <span className="cpop-body">
                          <span className="cpop-name">{n.title}</span>
                          <span className="cpop-sub">
                            {MODALITY_LABEL[getNodeModality(n)]}
                            {n.takes.length > 1 ? ` · ${n.takes.length} 版` : ''}
                          </span>
                        </span>
                      </button>
                    )
                  })
                ) : (
                  <div className="cpop-empty">
                    {trigger.query
                      ? `没有匹配的${allowedModalityLabel}素材，换个关键词试试`
                      : `项目暂无可引用的${allowedModalityLabel}素材`}
                  </div>
                )
              ) : skillLoading && skillItems.length === 0 ? (
                <div className="cpop-empty" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <Loader2 size={13} className="fws-spin" style={{ color: 'var(--c-mint)' }} />
                  <span>正在检索技能…</span>
                </div>
              ) : skillItems.length > 0 ? (
                skillItems.map((sk, idx) => (
                  <button
                    key={sk.externalId}
                    type="button"
                    className={`cpop-row ${idx === popActiveIdx ? 'is-active' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      handlePickSkill(sk)
                    }}
                    onMouseEnter={() => setPopActiveIdx(idx)}
                  >
                    <span className="cpop-thumb is-skill">
                      <span>/</span>
                    </span>
                    <span className="cpop-body">
                      <span className="cpop-name">{sk.name}</span>
                      <span className="cpop-sub">{sk.description || sk.categoryName || '创作技能'}</span>
                    </span>
                  </button>
                ))
              ) : (
                <div className="cpop-empty">没有匹配的技能，换个关键词试试</div>
              )}
            </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}
