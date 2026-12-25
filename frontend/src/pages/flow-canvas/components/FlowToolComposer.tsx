import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2 } from 'lucide-react'
import {
  getLibraryAssetUrl,
  isAudioAsset,
  isVideoAsset,
  normalizeIpKind,
  parseAssetTags,
  quickSearchSkills,
  type AssetIpKind,
  type LibraryAssetDto,
  type QuickSkillDto,
} from '../../../api/personalization'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { usePersonalizationStore } from '../../../stores/personalizationStore'
import { MODALITY_LABEL, type ModalityKind } from '../../workspace/atomicTools'
import { materialMatchesModalities } from '../../workspace/toolInputs'
import {
  getNodeModality,
  getPrimaryTake,
  isContainerType,
  type WorkflowPromptRef,
  type WorkspaceNode,
} from '../../workspace/types'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode } from '../types'
import { getVaultPointerId } from '../utils/nodeDerivation'
import {
  FlatAudioModIcon,
  FlatImageModIcon,
  FlatVideoModIcon,
  SculptTextIcon,
} from './FlowSculptIcons'

interface TriggerState {
  kind: 'ref' | 'skill'
  query: string
  node: Text
  startOffset: number
  endOffset: number
}

export interface FlowRefPickItem {
  key: string
  title: string
  kind: ModalityKind
  thumbUrl?: string
  source: 'canvas' | 'vault' | 'library'
  canvasNode?: FlowCanvasNode
  vaultMat?: WorkspaceNode
  libraryAsset?: LibraryAssetDto
}

const IP_KIND_LABEL: Record<AssetIpKind, string> = {
  CHARACTER: '角色',
  STYLE: '风格',
  SCENE: '场景',
  PROP: '道具',
  VOICE: '声音',
}

function libraryAssetModality(asset: LibraryAssetDto): ModalityKind {
  if (isAudioAsset(asset)) return 'AUDIO'
  if (isVideoAsset(asset)) return 'VIDEO'
  return 'IMAGE'
}

interface Props {
  nodeId: string
  value: string
  placeholder: string
  /** 提示词 @素材名 引用 → 上游节点映射（支持同时从 upstreams 自动识别） */
  refs: WorkflowPromptRef[]
  /** 已挂载的技能（由后端预载正文，不写入提示词文本） */
  skills: Array<{ id: string; name: string }>
  /** 已连入的上游节点（按 id/title 查缩略图与素材名） */
  upstreams: FlowCanvasNode[]
  /** 当前节点允许 @ 引用的素材模态（缺省时不限制） */
  allowedModalities?: ModalityKind[]
  /** 是否禁用 / 技能挂载（如 audio.tts 节点不消费提示词技能） */
  disableSkills?: boolean
  onChange: (next: string) => void
  onSkillsChange: (next: Array<{ id: string; name: string }>) => void
  /** @ 选中素材（画布节点或素材库正式素材）：返回绑定后的引用条目 */
  onPickRefItem: (item: FlowRefPickItem) => WorkflowPromptRef | null
  /** 空间标注编号 → 标记颜色映射（用于渲染 [区域1] / [框2] / [点3] 彩色行内芯片） */
  annotationColors?: Record<number, string>
  /** 鼠标悬停到空间标注芯片时回传编号，联动高亮主视口对应标记 */
  onHoverAnnotation?: (n: number | null) => void
  /** Ctrl/Cmd+Enter 快捷运行 */
  onSubmitRun?: () => void
  /** 右上角是否留出光圈按钮安全空间 */
  hasCornerButton?: boolean
  /** 外部触发插入某画布节点引用芯片（供上方统一素材条单击插入） */
  insertRefTrigger?: { seq: number; nodeId: string } | null
}

interface ChipThumb {
  url?: string
  media?: 'IMAGE' | 'VIDEO'
}

interface ResolvedRefEntry {
  key: string
  title: string
  aliases: string[]
  thumb: ChipThumb
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function buildChip(tokenKey: string, title: string, thumb: ChipThumb): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = `fc-tok is-ref${thumb.url ? ' has-thumb' : ''}`
  span.contentEditable = 'false'
  span.dataset.tokenType = 'ref'
  span.dataset.tokenKey = tokenKey
  span.dataset.tokenTitle = title
  span.title = `@${title}`

  const rmBtn = document.createElement('button')
  rmBtn.type = 'button'
  rmBtn.className = 'fc-tok-rm'
  rmBtn.title = '移除该参考'
  rmBtn.setAttribute('aria-label', '移除该参考')
  rmBtn.textContent = '×'
  rmBtn.dataset.tokenRemove = '1'

  if (thumb.url) {
    const thumbWrap = document.createElement('span')
    thumbWrap.className = 'fc-tok-thumb'
    if (thumb.media === 'VIDEO') {
      const vid = document.createElement('video')
      vid.src = resolveMediaUrl(thumb.url)
      vid.muted = true
      vid.preload = 'metadata'
      vid.playsInline = true
      vid.setAttribute('draggable', 'false')
      thumbWrap.appendChild(vid)
    } else {
      const img = document.createElement('img')
      img.src = resolveMediaUrl(thumb.url)
      img.alt = ''
      img.draggable = false
      thumbWrap.appendChild(img)
    }
    thumbWrap.appendChild(rmBtn)
    span.appendChild(thumbWrap)
  } else {
    const sigilWrap = document.createElement('span')
    sigilWrap.className = 'fc-tok-sigil'
    const sigilChar = document.createElement('span')
    sigilChar.className = 'fc-tok-sigil-char'
    sigilChar.textContent = '@'
    sigilWrap.appendChild(sigilChar)
    sigilWrap.appendChild(rmBtn)
    span.appendChild(sigilWrap)
  }

  const label = document.createElement('span')
  label.className = 'fc-tok-label'
  label.textContent = title
  span.appendChild(label)

  return span
}

function buildSkillChip(skill: { id: string; name: string }): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = 'fc-tok is-skill'
  span.contentEditable = 'false'
  span.dataset.tokenType = 'skill'
  span.dataset.tokenKey = skill.id
  span.dataset.tokenTitle = skill.name
  span.title = `已挂载技能：${skill.name}`

  const rmBtn = document.createElement('button')
  rmBtn.type = 'button'
  rmBtn.className = 'fc-tok-rm'
  rmBtn.title = '卸载该技能'
  rmBtn.setAttribute('aria-label', '卸载该技能')
  rmBtn.textContent = '×'
  rmBtn.dataset.tokenRemove = '1'

  const sigilWrap = document.createElement('span')
  sigilWrap.className = 'fc-tok-sigil'
  const sigilChar = document.createElement('span')
  sigilChar.className = 'fc-tok-sigil-char'
  sigilChar.textContent = '/'
  sigilWrap.appendChild(sigilChar)
  sigilWrap.appendChild(rmBtn)
  span.appendChild(sigilWrap)

  const label = document.createElement('span')
  label.className = 'fc-tok-label'
  label.textContent = skill.name
  span.appendChild(label)

  return span
}

function buildAnnotationChip(
  kindLabel: '区域' | '框' | '点',
  n: number,
  color?: string,
): HTMLSpanElement {
  const accent = color || '#60a5fa'
  const span = document.createElement('span')
  span.className = 'fc-tok is-annot'
  span.contentEditable = 'false'
  span.dataset.tokenType = 'annot'
  span.dataset.tokenKey = String(n)
  span.dataset.tokenTitle = `${kindLabel}${n}`
  span.style.setProperty('--annot-color', accent)
  span.title = `画布标注：${kindLabel}${n}（退格键可同步删除）`

  const sigilWrap = document.createElement('span')
  sigilWrap.className = 'fc-tok-sigil'
  const dot = document.createElement('span')
  dot.className = 'fc-tok-sigil-char fc-annot-dot'
  dot.style.background = accent
  sigilWrap.appendChild(dot)
  span.appendChild(sigilWrap)

  const label = document.createElement('span')
  label.className = 'fc-tok-label'
  label.textContent = `${kindLabel}${n}`
  span.appendChild(label)

  return span
}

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

function collectSkillIds(root: HTMLElement): string[] {
  const ids: string[] = []
  root.querySelectorAll<HTMLElement>('.fc-tok[data-token-type="skill"]').forEach((el) => {
    const id = el.dataset.tokenKey || ''
    if (id && !ids.includes(id)) ids.push(id)
  })
  return ids
}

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

function itemToThumb(item: FlowRefPickItem): ChipThumb {
  if (!item.thumbUrl) return {}
  if (item.kind === 'VIDEO' || item.kind === 'EDIT') return { url: item.thumbUrl, media: 'VIDEO' }
  if (item.kind === 'IMAGE') return { url: item.thumbUrl, media: 'IMAGE' }
  return {}
}

/**
 * 暗房工具节点富文本提示词输入框（承袭旧版 ToolNodeComposer 交互，升级为纯黑白暗房质感）：
 * - @ 引用画布节点 / 素材库素材 → 渲染带圆角缩略图的行内 chip，悬停原地移除、退格原子删除
 * - / 装载技能 → 挂载为技能 chip，不污染提示词文本
 * - [区域N]/[框N]/[点N] → 彩色空间标注行内芯片，与处理节点画布标注双向联动
 */
export default function FlowToolComposer({
  nodeId,
  value,
  placeholder,
  refs,
  skills,
  upstreams,
  allowedModalities,
  disableSkills = false,
  onChange,
  onSkillsChange,
  onPickRefItem,
  annotationColors,
  onHoverAnnotation,
  onSubmitRun,
  hasCornerButton = false,
  insertRefTrigger = null,
}: Props) {
  const canvasNodes = useCanvasGraphStore((s) => s.nodes)
  const materials = useCanvasVaultStore((s) => s.materials)
  const personalAssets = usePersonalizationStore((s) => s.personalAssets)
  const ensurePersonalizationLoaded = usePersonalizationStore((s) => s.ensureLoaded)

  const editorRef = useRef<HTMLDivElement>(null)
  const composingRef = useRef(false)
  const lastValueRef = useRef<string>(value)
  const lastInsertSeqRef = useRef<number>(0)
  const [hasContent, setHasContent] = useState(Boolean(value))
  const [isDragOver, setIsDragOver] = useState(false)
  const [trigger, setTrigger] = useState<TriggerState | null>(null)
  const [swallowClicks, setSwallowClicks] = useState(false)
  const [popActiveIdx, setPopActiveIdx] = useState(0)
  const [skillItems, setSkillItems] = useState<QuickSkillDto[]>([])
  const [skillLoading, setSkillLoading] = useState(false)
  const [anchorRect, setAnchorRect] = useState<{ left: number; top: number; bottom: number; width: number } | null>(
    null,
  )

  useEffect(() => {
    void ensurePersonalizationLoaded()
  }, [ensurePersonalizationLoaded])

  const triggerRef = useRef<TriggerState | null>(null)
  triggerRef.current = trigger

  // 合并显式 refs 与已连入 upstreams，保证无论哪种方式连线都能渲染带缩略图的行内 chip
  const resolvedRefs = useMemo<ResolvedRefEntry[]>(() => {
    const out: ResolvedRefEntry[] = []
    const seenKeys = new Set<string>()
    for (const r of refs) {
      const up = upstreams.find((u) => u.id === r.wfNodeId) || canvasNodes.find((u) => u.id === r.wfNodeId)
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
      seenKeys.add(r.wfNodeId)
      out.push({ key: r.wfNodeId, title, aliases, thumb })
    }
    for (const up of upstreams) {
      if (seenKeys.has(up.id) || !up.title.trim()) continue
      const thumb: ChipThumb = !up.outputUrl
        ? {}
        : up.kind === 'VIDEO' || up.kind === 'EDIT'
          ? { url: up.outputUrl, media: 'VIDEO' }
          : up.kind === 'IMAGE'
            ? { url: up.outputUrl, media: 'IMAGE' }
            : {}
      seenKeys.add(up.id)
      out.push({ key: up.id, title: up.title.trim(), aliases: [up.title.trim()], thumb })
    }
    return out
  }, [refs, upstreams, canvasNodes])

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

  const syncSkillChips = useCallback((el: HTMLElement, list: Array<{ id: string; name: string }>) => {
    const wanted = new Set(list.map((s) => s.id))
    el.querySelectorAll<HTMLElement>('.fc-tok[data-token-type="skill"]').forEach((chip) => {
      if (!wanted.has(chip.dataset.tokenKey || '')) chip.remove()
    })
    const existing = new Set(
      Array.from(el.querySelectorAll<HTMLElement>('.fc-tok[data-token-type="skill"]')).map(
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

  const caretToStart = useCallback((el: HTMLElement) => {
    const sel = window.getSelection()
    if (!sel) return
    const range = document.createRange()
    range.setStart(el, 0)
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)
  }, [])

  const clearIfBlank = useCallback((el: HTMLElement) => {
    if (el.querySelector('.fc-tok')) return false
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
    const hasChips = el.querySelector('.fc-tok') !== null
    setHasContent(text.trim().length > 0 || hasChips)
    onChange(text)

    if (clearIfBlank(el)) {
      caretToStart(el)
    }

    const currentIds = collectSkillIds(el)
    const prev = skillsRef.current
    const prevIds = prev.map((s) => s.id)
    if (currentIds.length !== prevIds.length || currentIds.some((id, i) => id !== prevIds[i])) {
      onSkillsChange(prev.filter((s) => currentIds.includes(s.id)))
    }
  }, [caretToStart, clearIfBlank, onChange, onSkillsChange])

  useLayoutEffect(() => {
    const el = editorRef.current
    if (!el) return
    if (value === lastValueRef.current) return
    lastValueRef.current = value
    renderValueToDom(el, value, resolvedRefsRef.current, annotColorOf)
    syncSkillChips(el, skillsRef.current)
    clearIfBlank(el)
    setHasContent(value.trim().length > 0 || skillsRef.current.length > 0)
  }, [clearIfBlank, value, syncSkillChips, annotColorOf])

  useLayoutEffect(() => {
    const el = editorRef.current
    if (!el) return
    syncSkillChips(el, skills)
    clearIfBlank(el)
    const text = serializeEditor(el)
    setHasContent(text.trim().length > 0 || skills.length > 0)
  }, [skills, syncSkillChips, clearIfBlank])

  useLayoutEffect(() => {
    const el = editorRef.current
    if (!el) return
    renderValueToDom(el, value, resolvedRefsRef.current, annotColorOf)
    syncSkillChips(el, skillsRef.current)
    setHasContent(value.trim().length > 0 || skillsRef.current.length > 0)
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
        if (mark !== '@' && disableSkills) {
          setTrigger(null)
          return
        }
        setTrigger({ kind: mark === '@' ? 'ref' : 'skill', query, node: textNode, startOffset, endOffset: caret })
        setPopActiveIdx(0)
        return
      }
    }
    setTrigger(null)
  }, [disableSkills])

  const refCandidates = useMemo<FlowRefPickItem[]>(() => {
    if (trigger?.kind !== 'ref') return []
    const kw = trigger.query.trim().toLowerCase()
    const localOut: FlowRefPickItem[] = []
    const libraryOut: FlowRefPickItem[] = []
    const usedCanvasIds = new Set<string>([nodeId])
    const usedVaultIds = new Set<number>()
    const usedLibraryIds = new Set<number>()
    const allowKind = (k: ModalityKind) => {
      if (!allowedModalities?.length) return true
      if (allowedModalities.includes(k)) return true
      return k === 'EDIT' && allowedModalities.includes('VIDEO')
    }

    // 1. 画布上已连入的上游优先，其次画布其他节点
    const orderedCanvas = [
      ...upstreams,
      ...canvasNodes.filter((n) => n.id !== nodeId && !upstreams.some((u) => u.id === n.id)),
    ]
    for (const n of orderedCanvas) {
      if (usedCanvasIds.has(n.id)) continue
      if (!allowKind(n.kind)) continue
      if (!n.outputUrl && n.kind !== 'DOCUMENT') continue
      if (kw && !n.title.toLowerCase().includes(kw)) continue
      usedCanvasIds.add(n.id)
      const vid = getVaultPointerId(n)
      if (vid != null) usedVaultIds.add(vid)
      if (n.libraryAssetId != null) usedLibraryIds.add(n.libraryAssetId)
      localOut.push({
        key: `cn_${n.id}`,
        title: n.title,
        kind: n.kind,
        thumbUrl: n.outputUrl,
        source: 'canvas',
        canvasNode: n,
      })
    }

    // 2. 素材库正式素材
    for (const mat of materials) {
      if (isContainerType(mat.nodeType) || usedVaultIds.has(mat.id)) continue
      if (allowedModalities && !materialMatchesModalities(mat, allowedModalities)) continue
      if (kw && !`${mat.title} ${mat.description || ''}`.toLowerCase().includes(kw)) continue
      const k = getNodeModality(mat)
      const take = getPrimaryTake(mat)
      if (k !== 'DOCUMENT' && !take?.url) continue
      localOut.push({
        key: `vm_${mat.id}`,
        title: mat.title,
        kind: k,
        thumbUrl: take?.url,
        source: 'vault',
        vaultMat: mat,
      })
    }

    // 3. 跨项目个人常驻资产（纯 fileRef 指针复用，不复制到项目 Vault）
    for (const asset of personalAssets) {
      if (usedLibraryIds.has(asset.id)) continue
      if (!asset.fileRef || !asset.fileRef.trim()) continue
      const k = libraryAssetModality(asset)
      if (!allowKind(k)) continue
      const roleLabel = IP_KIND_LABEL[normalizeIpKind(asset)]
      const tags = parseAssetTags(asset.tags)
      const haystack = `${asset.name || ''} ${asset.description || ''} ${roleLabel} ${tags.join(' ')}`.toLowerCase()
      if (kw && !haystack.includes(kw)) continue
      const thumb = k === 'AUDIO' ? undefined : getLibraryAssetUrl(asset) || undefined
      libraryOut.push({
        key: `lib_${asset.id}`,
        title: (asset.name || '').trim() || '常驻资产',
        kind: k,
        thumbUrl: thumb,
        source: 'library',
        libraryAsset: asset,
      })
    }

    return [...localOut.slice(0, 10), ...libraryOut.slice(0, 8)]
  }, [trigger, nodeId, upstreams, canvasNodes, materials, personalAssets, allowedModalities])

  const allowedModalityLabel = useMemo(() => {
    if (!allowedModalities?.length) return ''
    return allowedModalities.map((m) => MODALITY_LABEL[m]).join(' / ')
  }, [allowedModalities])

  useEffect(() => {
    if (trigger?.kind !== 'skill' || disableSkills) return
    let cancelled = false
    setSkillLoading(true)
    const q = trigger.query.trim()
    const timer = window.setTimeout(async () => {
      try {
        const res = await quickSearchSkills({ q, size: 16 })
        if (cancelled) return
        const rawList = Array.isArray(res) ? res : Array.isArray((res as { items?: QuickSkillDto[] })?.items) ? (res as { items: QuickSkillDto[] }).items : []
        setSkillItems(rawList)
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
  }, [trigger?.kind, trigger?.query, disableSkills])

  const activeList = trigger?.kind === 'ref' ? refCandidates : skillItems
  const activeListLen = activeList.length

  useEffect(() => {
    if (popActiveIdx >= activeListLen) setPopActiveIdx(0)
  }, [activeListLen, popActiveIdx])

  useEffect(() => {
    if (!trigger) return
    const update = () => {
      const r = editorRef.current?.getBoundingClientRect()
      if (!r) return
      setAnchorRect({ left: r.left, top: r.top, bottom: r.bottom, width: r.width })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [trigger])

  useEffect(() => {
    if (!trigger) return
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('.fc-tn-pop')) return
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

  const closePop = useCallback(() => {
    setTrigger(null)
    setSwallowClicks(true)
    window.setTimeout(() => setSwallowClicks(false), 240)
  }, [])

  const insertRefByNodeId = useCallback(
    (srcNodeId: string, dropPoint?: { clientX: number; clientY: number }) => {
      const el = editorRef.current
      if (!el || !srcNodeId) return
      const srcNode =
        upstreams.find((u) => u.id === srcNodeId) ||
        canvasNodes.find((n) => n.id === srcNodeId)
      if (!srcNode) return
      const item: FlowRefPickItem = {
        key: `canvas:${srcNode.id}`,
        title: srcNode.title,
        kind: srcNode.kind === 'VIDEO' ? 'VIDEO' : srcNode.kind === 'AUDIO' ? 'AUDIO' : 'IMAGE',
        thumbUrl: srcNode.outputUrl || undefined,
        source: 'canvas',
        canvasNode: srcNode,
      }
      const picked = onPickRefItem(item)
      if (!picked) return
      const alreadyExists = Array.from(el.querySelectorAll<HTMLElement>('.fc-tok[data-token-type="ref"]')).some(
        (tok) => tok.dataset.tokenKey === picked.wfNodeId,
      )
      if (alreadyExists) {
        el.focus()
        return
      }
      const chip = buildChip(picked.wfNodeId, (picked.title || item.title || '素材').trim(), itemToThumb(item))
      const trailing = document.createTextNode(' ')

      if (dropPoint) {
        let range: Range | null = null
        const doc = document as Document & {
          caretRangeFromPoint?: (x: number, y: number) => Range | null
          caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
        }
        if (doc.caretRangeFromPoint) {
          range = doc.caretRangeFromPoint(dropPoint.clientX, dropPoint.clientY)
        } else if (doc.caretPositionFromPoint) {
          const pos = doc.caretPositionFromPoint(dropPoint.clientX, dropPoint.clientY)
          if (pos) {
            range = document.createRange()
            range.setStart(pos.offsetNode, pos.offset)
            range.collapse(true)
          }
        }
        if (range && el.contains(range.startContainer)) {
          range.insertNode(trailing)
          range.insertNode(chip)
          el.focus()
          placeCaretAfter(trailing)
          commit()
          return
        }
      }
      el.focus()
      insertAtCaret(chip, trailing)
      commit()
    },
    [canvasNodes, commit, insertAtCaret, onPickRefItem, placeCaretAfter, upstreams],
  )

  useEffect(() => {
    if (!insertRefTrigger || insertRefTrigger.seq === lastInsertSeqRef.current) return
    lastInsertSeqRef.current = insertRefTrigger.seq
    insertRefByNodeId(insertRefTrigger.nodeId)
  }, [insertRefTrigger, insertRefByNodeId])

  const handlePickRef = useCallback(
    (item: FlowRefPickItem) => {
      const el = editorRef.current
      if (!el) return
      const picked = onPickRefItem(item)
      closePop()
      if (!picked) return
      const refTitle = (picked.title || item.title || '素材').trim()
      const alreadyExists = Array.from(el.querySelectorAll<HTMLElement>('.fc-tok[data-token-type="ref"]')).some(
        (tok) => tok.dataset.tokenKey === picked.wfNodeId,
      )
      if (alreadyExists) {
        replaceTriggerRange()
        commit()
        return
      }
      insertAtCaret(buildChip(picked.wfNodeId, refTitle, itemToThumb(item)), document.createTextNode(' '))
      commit()
    },
    [closePop, commit, insertAtCaret, onPickRefItem, replaceTriggerRange],
  )

  const handlePickSkill = useCallback(
    (sk: QuickSkillDto) => {
      closePop()
      const next = skillsRef.current.some((x) => x.id === sk.externalId)
        ? skillsRef.current
        : [...skillsRef.current, { id: sk.externalId, name: sk.name }]
      skillsRef.current = next
      const el = editorRef.current
      replaceTriggerRange()
      if (el) syncSkillChips(el, next)
      onSkillsChange(next)
      commit()
    },
    [closePop, commit, onSkillsChange, replaceTriggerRange, syncSkillChips],
  )

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (composingRef.current) return

    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && onSubmitRun) {
      e.preventDefault()
      onSubmitRun()
      return
    }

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
        if (trigger.kind === 'ref' && refCandidates[popActiveIdx]) {
          handlePickRef(refCandidates[popActiveIdx])
        } else if (trigger.kind === 'skill' && skillItems[popActiveIdx]) {
          handlePickSkill(skillItems[popActiveIdx])
        } else {
          setTrigger(null)
        }
        return
      }
    }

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
          (adjacent as HTMLElement).classList.contains('fc-tok')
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
        // fallback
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
      rmBtn.closest<HTMLElement>('.fc-tok')?.remove()
      commit()
      editorRef.current?.focus()
      return
    }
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

  const renderModIcon = (kind: ModalityKind) => {
    if (kind === 'VIDEO' || kind === 'EDIT') return <FlatVideoModIcon size={12} />
    if (kind === 'AUDIO') return <FlatAudioModIcon size={12} />
    if (kind === 'DOCUMENT') return <SculptTextIcon size={12} />
    return <FlatImageModIcon size={12} />
  }

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const popW = anchorRect ? Math.min(316, Math.max(228, anchorRect.width)) : 260
  const popMaxH = 264
  const openAbove = Boolean(anchorRect && anchorRect.bottom + 8 + popMaxH > vh - 12 && anchorRect.top > 180)
  const popLeft = anchorRect ? Math.max(10, Math.min(anchorRect.left, vw - popW - 10)) : 10
  const popStyle: React.CSSProperties = openAbove
    ? { position: 'fixed', left: popLeft, bottom: Math.max(10, vh - anchorRect!.top + 8), width: popW }
    : { position: 'fixed', left: popLeft, top: anchorRect ? anchorRect.bottom + 8 : 80, width: popW }

  return (
    <div className="fc-composer">
      <div
        ref={editorRef}
        className={`fc-composer-editor${hasContent ? '' : ' is-empty'}${hasCornerButton ? ' has-corner-btn' : ''}${
          isDragOver ? ' is-drop-ready' : ''
        }`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="提示词输入框"
        data-placeholder={placeholder}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('application/x-flow-ref-node')) {
            e.preventDefault()
            e.stopPropagation()
            e.dataTransfer.dropEffect = 'copy'
            if (!isDragOver) setIsDragOver(true)
          }
        }}
        onDragLeave={() => {
          if (isDragOver) setIsDragOver(false)
        }}
        onDrop={(e) => {
          const srcNodeId = e.dataTransfer.getData('application/x-flow-ref-node')
          setIsDragOver(false)
          if (!srcNodeId) return
          e.preventDefault()
          e.stopPropagation()
          insertRefByNodeId(srcNodeId, { clientX: e.clientX, clientY: e.clientY })
        }}
        onCompositionStart={() => {
          composingRef.current = true
        }}
        onCompositionEnd={() => {
          composingRef.current = false
          handleInput()
        }}
        onInput={handleInput}
        onKeyDown={(e) => {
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
          const chip = (e.target as HTMLElement).closest<HTMLElement>('.fc-tok[data-token-type="annot"]')
          onHoverAnnotation(chip ? Number(chip.dataset.tokenKey) : null)
        }}
        onMouseLeave={() => onHoverAnnotation?.(null)}
        onClick={handleEditorClick}
        onFocus={handleEditorFocus}
        onPaste={handlePaste}
        onWheel={(e) => {
          const el = editorRef.current
          if (el && el.scrollHeight > el.clientHeight) e.stopPropagation()
        }}
      />

      {(trigger || swallowClicks) &&
        createPortal(
          <div
            className="fc-portal-root"
            style={{ position: 'fixed', inset: 0, zIndex: 325, pointerEvents: 'auto' }}
            onMouseDown={(e) => {
              e.stopPropagation()
              if (trigger && !(e.target as HTMLElement).closest('.fc-tn-pop')) setTrigger(null)
            }}
            onMouseUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            {trigger && (
              <div className="fc-tn-pop" style={popStyle}>
                <div className="fc-cpop-head">
                  <span>
                    {trigger.kind === 'ref' ? `引用${allowedModalityLabel}素材` : '装载技能'}
                    {trigger.query ? ` · ${trigger.query}` : ''}
                  </span>
                  <span className="tabular">{activeListLen}</span>
                </div>

                {trigger.kind === 'ref' ? (
                  refCandidates.length > 0 ? (
                    refCandidates.map((item, idx) => {
                      const showLibraryHeader =
                        item.source === 'library' &&
                        (idx === 0 || refCandidates[idx - 1]?.source !== 'library')
                      const roleLabel =
                        item.source === 'library' && item.libraryAsset
                          ? IP_KIND_LABEL[normalizeIpKind(item.libraryAsset)]
                          : MODALITY_LABEL[item.kind]
                      return (
                        <div key={item.key}>
                          {showLibraryHeader && (
                            <div
                              style={{
                                padding: '6px 8px 4px',
                                marginTop: idx > 0 ? 4 : 0,
                                borderTop: idx > 0 ? '1px solid rgba(255, 255, 255, 0.06)' : undefined,
                                fontSize: 10,
                                fontWeight: 600,
                                letterSpacing: '0.04em',
                                color: 'rgba(255, 255, 255, 0.42)',
                              }}
                            >
                              常驻资产
                            </div>
                          )}
                          <button
                            type="button"
                            className={`fc-cpop-row ${idx === popActiveIdx ? 'is-active' : ''}`}
                            onMouseDown={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              handlePickRef(item)
                            }}
                            onMouseEnter={() => setPopActiveIdx(idx)}
                          >
                            <span className="fc-cpop-thumb">
                              {item.kind === 'IMAGE' && item.thumbUrl ? (
                                <img src={resolveMediaUrl(item.thumbUrl)} alt="" loading="lazy" />
                              ) : item.kind === 'VIDEO' && item.thumbUrl ? (
                                <video src={resolveMediaUrl(item.thumbUrl)} muted preload="metadata" playsInline />
                              ) : (
                                renderModIcon(item.kind)
                              )}
                            </span>
                            <span className="fc-cpop-body">
                              <span className="fc-cpop-name">{item.title}</span>
                              <span className="fc-cpop-sub">
                                {roleLabel}
                                {item.source === 'canvas'
                                  ? ' · 画布'
                                  : item.source === 'vault'
                                    ? ' · 素材库'
                                    : ' · 常驻资产'}
                              </span>
                            </span>
                          </button>
                        </div>
                      )
                    })
                  ) : (
                    <div className="fc-cpop-empty">
                      {trigger.query
                        ? `没有匹配的${allowedModalityLabel}素材`
                        : `暂无可引用的${allowedModalityLabel}素材`}
                    </div>
                  )
                ) : skillLoading && skillItems.length === 0 ? (
                  <div className="fc-cpop-empty">
                    <Loader2 size={13} className="fc-spin" />
                    <span>检索技能…</span>
                  </div>
                ) : skillItems.length > 0 ? (
                  skillItems.map((sk, idx) => (
                    <button
                      key={sk.externalId}
                      type="button"
                      className={`fc-cpop-row ${idx === popActiveIdx ? 'is-active' : ''}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        handlePickSkill(sk)
                      }}
                      onMouseEnter={() => setPopActiveIdx(idx)}
                    >
                      <span className="fc-cpop-thumb is-skill">
                        <span>/</span>
                      </span>
                      <span className="fc-cpop-body">
                        <span
                          className="fc-cpop-name"
                          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{sk.name}</span>
                          {sk.isDefaultActive && (
                            <span
                              title="默认生效"
                              aria-label="默认生效"
                              style={{
                                width: 5,
                                height: 5,
                                borderRadius: '50%',
                                background: '#ffffff',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          {sk.isOwned && (
                            <span
                              style={{
                                marginLeft: 'auto',
                                fontSize: 10,
                                fontWeight: 500,
                                color: 'rgba(255, 255, 255, 0.44)',
                                flexShrink: 0,
                              }}
                            >
                              我的
                            </span>
                          )}
                        </span>
                        <span className="fc-cpop-sub">
                          {sk.description || (sk.skillType === 'STYLE' ? '风格配方' : sk.categoryName || '创作技能')}
                        </span>
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="fc-cpop-empty">没有匹配的技能</div>
                )}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}
