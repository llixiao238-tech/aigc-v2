import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  ArrowUp,
  AtSign,
  Box,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  LayoutGrid,
  Library,
  ListOrdered,
  Loader2,
  Music,
  Plus,
  SlidersHorizontal,
  Square,
  Upload,
  Video,
} from 'lucide-react'
import type { ChatRefItem, WorkspaceNode } from './types'
import { getPrimaryTake } from './types'
import type { QuickSkillItem } from './agentTypes'

export interface PinnedSkillRef {
  externalId: string
  name: string
  coverUrl?: string
}

export interface InlineComposerPayload {
  text: string
  refKeys: string[]
  skillIds: string[]
}

export interface InlineRichComposerHandle {
  focus: () => void
  clear: () => void
  insertRefToken: (ref: ChatRefItem, replaceActiveTrigger?: boolean) => void
  insertSkillToken: (skill: PinnedSkillRef, replaceActiveTrigger?: boolean) => void
  removeTokenByKey: (kind: 'ref' | 'skill', key: string) => void
  getPayload: () => InlineComposerPayload
  setText: (text: string) => void
}

interface InlineTriggerState {
  kind: 'ref' | 'skill'
  query: string
  node: Text
  startOffset: number
  endOffset: number
}

interface InlineRichComposerProps {
  nodes: WorkspaceNode[]
  chatRefs: ChatRefItem[]
  pinnedSkills: PinnedSkillRef[]
  recommendedSkills: QuickSkillItem[]
  skillSearchItems: QuickSkillItem[]
  skillSearchLoading: boolean
  onSkillSearchQueryChange: (q: string) => void
  sending: boolean
  isRunning: boolean
  disabled: boolean
  modelMenuOpen: boolean
  permLabel: string
  onToggleModelMenu: () => void
  onOpenFullAtPicker: () => void
  onOpenFullSkillPicker: () => void
  onOpenUserLibrary: () => void
  onUploadLocalFiles: (files: File[]) => Promise<void>
  onDropWorkspaceNode: (nodeId: number) => void
  onSyncTokens: (presentRefKeys: string[], presentSkillIds: string[]) => void
  onAddRefFromInline: (node: WorkspaceNode) => ChatRefItem | null
  onAddSkillFromInline: (skill: QuickSkillItem) => PinnedSkillRef
  onSend: (payload: InlineComposerPayload) => void
  onCancelRun: () => void
  onFocusChange?: (focused: boolean) => void
  onTypeBeat?: () => void
  onTriggerPulse?: () => void
  onHasContentChange?: (hasContent: boolean) => void
}

/** 构造无边框、带圆角正方形小图（如有）与特殊字体的行内 @ / 令牌 DOM 节点 */
function buildTokenElement(opts: {
  kind: 'ref' | 'skill'
  key: string
  title: string
  thumbUrl?: string
  thumbMedia?: 'IMAGE' | 'VIDEO'
}): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = `ic-token ${opts.kind === 'skill' ? 'is-skill' : 'is-ref'}${opts.thumbUrl ? ' has-thumb' : ''}`
  span.contentEditable = 'false'
  span.dataset.tokenType = opts.kind
  span.dataset.tokenKey = opts.key
  span.dataset.tokenTitle = opts.title
  if (opts.thumbUrl) span.dataset.thumbUrl = opts.thumbUrl

  const createRemoveBtn = () => {
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'ic-token-rm'
    closeBtn.title = opts.kind === 'skill' ? '移除技能' : '移除引用'
    closeBtn.setAttribute('aria-label', closeBtn.title)
    closeBtn.textContent = '×'
    closeBtn.dataset.tokenRemove = '1'
    return closeBtn
  }

  const sigilWrap = document.createElement('span')
  sigilWrap.className = 'ic-token-sigil'
  const sigilChar = document.createElement('span')
  sigilChar.className = 'ic-token-sigil-char'
  sigilChar.textContent = opts.kind === 'skill' ? '/' : '@'
  sigilWrap.appendChild(sigilChar)

  if (opts.thumbUrl) {
    const thumbWrap = document.createElement('span')
    thumbWrap.className = 'ic-token-thumb'
    const fallbackToSigilRemove = () => {
      thumbWrap.remove()
      span.classList.remove('has-thumb')
      if (!sigilWrap.querySelector('[data-token-remove="1"]')) {
        sigilWrap.appendChild(createRemoveBtn())
      }
    }
    if (opts.thumbMedia === 'VIDEO') {
      const vid = document.createElement('video')
      vid.src = opts.thumbUrl
      vid.muted = true
      vid.preload = 'metadata'
      vid.playsInline = true
      vid.setAttribute('draggable', 'false')
      vid.onerror = fallbackToSigilRemove
      thumbWrap.appendChild(vid)
    } else {
      const img = document.createElement('img')
      img.src = opts.thumbUrl
      img.alt = ''
      img.draggable = false
      img.onerror = fallbackToSigilRemove
      thumbWrap.appendChild(img)
    }
    thumbWrap.appendChild(createRemoveBtn())
    span.appendChild(thumbWrap)
  } else {
    sigilWrap.appendChild(createRemoveBtn())
  }

  span.appendChild(sigilWrap)

  const label = document.createElement('span')
  label.className = 'ic-token-label'
  label.textContent = opts.title
  span.appendChild(label)

  return span
}

function resolveRefThumb(ref: ChatRefItem, nodes: WorkspaceNode[]): { url?: string; media?: 'IMAGE' | 'VIDEO' } {
  const node = nodes.find((n) => n.id === ref.nodeId)
  const primary = node ? getPrimaryTake(node) : undefined
  const url = ref.url || primary?.url
  const kind = (ref.kind || primary?.kind || node?.mediaKind || '').toUpperCase()
  if (url && kind === 'IMAGE') return { url, media: 'IMAGE' }
  if (url && kind === 'VIDEO') return { url, media: 'VIDEO' }
  if (url && primary?.kind === 'IMAGE') return { url, media: 'IMAGE' }
  if (url && primary?.kind === 'VIDEO') return { url, media: 'VIDEO' }
  return {}
}

function serializeEditor(root: HTMLElement): InlineComposerPayload {
  const refKeys: string[] = []
  const skillIds: string[] = []
  let out = ''

  const walk = (node: Node, isFirstChild: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.textContent || '').replace(/\u00A0/g, ' ')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement
    const tokenType = el.dataset.tokenType
    if (tokenType === 'ref' || tokenType === 'skill') {
      const key = el.dataset.tokenKey || ''
      const title = el.dataset.tokenTitle || ''
      if (tokenType === 'ref' && key && !refKeys.includes(key)) refKeys.push(key)
      if (tokenType === 'skill' && key && !skillIds.includes(key)) skillIds.push(key)
      const prefix = tokenType === 'skill' ? '/' : '@'
      if (out.length > 0 && !/[\s\n]$/.test(out)) out += ' '
      out += `${prefix}${title}`
      return
    }
    if (el.tagName === 'BR') {
      out += '\n'
      return
    }
    const isBlock = el.tagName === 'DIV' || el.tagName === 'P'
    if (isBlock && !isFirstChild && out.length > 0 && !out.endsWith('\n')) {
      out += '\n'
    }
    el.childNodes.forEach((child, idx) => walk(child, idx === 0))
  }

  root.childNodes.forEach((child, idx) => walk(child, idx === 0))
  // 去掉末尾 Chrome 自动残留的单个 <br> 换行
  const text = out.replace(/\u200B/g, '').replace(/\n+$/, '').trim()
  return { text, refKeys, skillIds }
}

const InlineRichComposer = forwardRef<InlineRichComposerHandle, InlineRichComposerProps>(
  function InlineRichComposer(
    {
      nodes,
      chatRefs,
      pinnedSkills,
      recommendedSkills,
      skillSearchItems,
      skillSearchLoading,
      onSkillSearchQueryChange,
      sending,
      isRunning,
      disabled,
      modelMenuOpen,
      permLabel,
      onToggleModelMenu,
      onOpenFullAtPicker,
      onOpenFullSkillPicker,
      onOpenUserLibrary,
      onUploadLocalFiles,
      onDropWorkspaceNode,
      onSyncTokens,
      onAddRefFromInline,
      onAddSkillFromInline,
      onSend,
      onCancelRun,
      onFocusChange,
      onTypeBeat,
      onTriggerPulse,
      onHasContentChange,
    },
    ref,
  ) {
    const boxRef = useRef<HTMLDivElement>(null)
    const editorRef = useRef<HTMLDivElement>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const composingRef = useRef(false)
    const typeCountRef = useRef(0)
    const nodesRef = useRef(nodes)
    nodesRef.current = nodes

    const [isExpanded, setIsExpanded] = useState(false)
    const [hasContent, setHasContent] = useState(false)
    const [isDragOver, setIsDragOver] = useState(false)
    const [plusMenuOpen, setPlusMenuOpen] = useState(false)
    const [trigger, setTrigger] = useState<InlineTriggerState | null>(null)
    const [popActiveIdx, setPopActiveIdx] = useState(0)
    const [brokenSkillThumbs, setBrokenSkillThumbs] = useState<Record<string, boolean>>({})

    const triggerRef = useRef<InlineTriggerState | null>(null)
    triggerRef.current = trigger

    const parentTitleMap = useRef<Map<number, string>>(new Map())
    useEffect(() => {
      const m = new Map<number, string>()
      for (const n of nodes) m.set(n.id, n.title)
      parentTitleMap.current = m
    }, [nodes])

    const measureLayout = useCallback(() => {
      const el = editorRef.current
      const box = boxRef.current
      if (!el) return

      const tokens = el.querySelectorAll<HTMLElement>('.ic-token')
      const rawText = (el.textContent || '').replace(/\u00A0/g, ' ').replace(/\u200B/g, '')
      const empty = tokens.length === 0 && rawText.trim().length === 0

      if (empty) {
        // 清理浏览器残留的孤立 <br>，确保 placeholder 精准回归
        if (el.innerHTML !== '') el.innerHTML = ''
        setHasContent(false)
        onHasContentChange?.(false)
        setIsExpanded(false)
        return
      }

      setHasContent(true)
      onHasContentChange?.(true)

      const hasExplicitNewline =
        rawText.includes('\n') ||
        el.querySelector('br, div, p') !== null
      if (hasExplicitNewline) {
        setIsExpanded(true)
        return
      }

      setIsExpanded((prev) => {
        if (!prev) {
          // 单行胶囊 -> 超过单行高度时平滑切换为多行卡片
          return el.scrollHeight > 31
        }
        // 已展开态 -> 用 Range 实测内容单行宽度，带迟滞缓冲防止临界闪烁
        if (el.scrollHeight <= 31 && box) {
          try {
            const range = document.createRange()
            range.selectNodeContents(el)
            const contentRect = range.getBoundingClientRect()
            const singleLineBudget = Math.max(120, box.clientWidth - 138)
            if (contentRect.width < singleLineBudget) {
              return false
            }
          } catch {
            // ignore
          }
        }
        return true
      })
    }, [onHasContentChange])

    const syncPresentTokensToParent = useCallback(() => {
      const el = editorRef.current
      if (!el) return
      const presentRefs: string[] = []
      const presentSkills: string[] = []
      el.querySelectorAll<HTMLElement>('.ic-token').forEach((tok) => {
        const t = tok.dataset.tokenType
        const k = tok.dataset.tokenKey
        if (!k) return
        if (t === 'ref' && !presentRefs.includes(k)) presentRefs.push(k)
        if (t === 'skill' && !presentSkills.includes(k)) presentSkills.push(k)
      })
      onSyncTokens(presentRefs, presentSkills)
    }, [onSyncTokens])

    const placeCaretAfter = useCallback((node: Node) => {
      const sel = window.getSelection()
      if (!sel) return
      const range = document.createRange()
      if (node.nodeType === Node.TEXT_NODE) {
        range.setStart(node, (node.textContent || '').length)
      } else {
        range.setStartAfter(node)
      }
      range.collapse(true)
      sel.removeAllRanges()
      sel.addRange(range)
    }, [])

    const insertTokenAtRange = useCallback(
      (
        opts: {
          kind: 'ref' | 'skill'
          key: string
          title: string
          thumbUrl?: string
          thumbMedia?: 'IMAGE' | 'VIDEO'
        },
        replaceActiveTrigger = false,
      ) => {
        const el = editorRef.current
        if (!el) return

        // 如果编辑器内已存在同一令牌，先移除重复项或直接复用，避免同一素材重复塞满
        const existing = Array.from(el.querySelectorAll<HTMLElement>('.ic-token')).find(
          (t) => t.dataset.tokenType === opts.kind && t.dataset.tokenKey === opts.key,
        )

        const activeTrig = replaceActiveTrigger ? triggerRef.current : null
        let range: Range | null = null

        if (activeTrig && el.contains(activeTrig.node)) {
          range = document.createRange()
          const maxLen = activeTrig.node.textContent?.length ?? 0
          range.setStart(activeTrig.node, Math.min(activeTrig.startOffset, maxLen))
          range.setEnd(activeTrig.node, Math.min(activeTrig.endOffset, maxLen))
          range.deleteContents()
          setTrigger(null)
        } else {
          const sel = window.getSelection()
          if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
            range = sel.getRangeAt(0).cloneRange()
            range.deleteContents()
          }
        }

        if (existing) {
          // 如果是从行内触发器选择的已存在项，仅清掉触发词并把光标留原位
          if (range) {
            const sel = window.getSelection()
            if (sel) {
              sel.removeAllRanges()
              sel.addRange(range)
            }
          }
          measureLayout()
          return
        }

        const tokEl = buildTokenElement(opts)
        const trailingSpace = document.createTextNode(' ')

        if (range) {
          range.insertNode(trailingSpace)
          range.insertNode(tokEl)
          placeCaretAfter(trailingSpace)
        } else {
          // 外部点选“添加到对话”等场景，顺滑追加到输入框末尾
          if (el.lastChild && el.lastChild.nodeType === Node.TEXT_NODE) {
            const txt = el.lastChild.textContent || ''
            if (txt.length > 0 && !/\s$/.test(txt)) {
              el.appendChild(document.createTextNode(' '))
            }
          }
          el.appendChild(tokEl)
          el.appendChild(trailingSpace)
          if (document.activeElement === el) {
            placeCaretAfter(trailingSpace)
          }
        }

        measureLayout()
      },
      [measureLayout, placeCaretAfter],
    )

    const removeTokenByKey = useCallback(
      (kind: 'ref' | 'skill', key: string) => {
        const el = editorRef.current
        if (!el) return
        let changed = false
        el.querySelectorAll<HTMLElement>('.ic-token').forEach((tok) => {
          if (tok.dataset.tokenType === kind && tok.dataset.tokenKey === key) {
            tok.remove()
            changed = true
          }
        })
        if (changed) {
          measureLayout()
        }
      },
      [measureLayout],
    )

    // 双向同步：外部（如左侧素材右键“添加到对话”、预览弹窗“添加到对话”、外部清空、技能面板挂载）变更 chatRefs / pinnedSkills 时自动同步进输入框
    useLayoutEffect(() => {
      const el = editorRef.current
      if (!el) return

      const domRefEls = Array.from(el.querySelectorAll<HTMLElement>('.ic-token[data-token-type="ref"]'))
      const domRefKeys = new Set(domRefEls.map((x) => x.dataset.tokenKey || ''))
      const storeRefKeys = new Set(chatRefs.map((r) => r.key))

      let changed = false
      // 移除 store 中已清空的 ref 令牌
      for (const tok of domRefEls) {
        const k = tok.dataset.tokenKey || ''
        if (k && !storeRefKeys.has(k)) {
          tok.remove()
          changed = true
        }
      }
      // 追加外部新增的 ref 令牌到输入框内
      for (const r of chatRefs) {
        if (!domRefKeys.has(r.key)) {
          const thumb = resolveRefThumb(r, nodesRef.current)
          const tokEl = buildTokenElement({
            kind: 'ref',
            key: r.key,
            title: r.title,
            thumbUrl: thumb.url,
            thumbMedia: thumb.media,
          })
          if (el.lastChild && el.lastChild.nodeType === Node.TEXT_NODE) {
            const txt = el.lastChild.textContent || ''
            if (txt.length > 0 && !/\s$/.test(txt)) {
              el.appendChild(document.createTextNode(' '))
            }
          }
          el.appendChild(tokEl)
          el.appendChild(document.createTextNode(' '))
          changed = true
        }
      }

      const domSkillEls = Array.from(el.querySelectorAll<HTMLElement>('.ic-token[data-token-type="skill"]'))
      const domSkillIds = new Set(domSkillEls.map((x) => x.dataset.tokenKey || ''))
      const storeSkillIds = new Set(pinnedSkills.map((s) => s.externalId))

      for (const tok of domSkillEls) {
        const k = tok.dataset.tokenKey || ''
        if (k && !storeSkillIds.has(k)) {
          tok.remove()
          changed = true
        }
      }
      for (const sk of pinnedSkills) {
        if (!domSkillIds.has(sk.externalId)) {
          const tokEl = buildTokenElement({
            kind: 'skill',
            key: sk.externalId,
            title: sk.name,
            thumbUrl: sk.coverUrl,
            thumbMedia: sk.coverUrl ? 'IMAGE' : undefined,
          })
          if (el.lastChild && el.lastChild.nodeType === Node.TEXT_NODE) {
            const txt = el.lastChild.textContent || ''
            if (txt.length > 0 && !/\s$/.test(txt)) {
              el.appendChild(document.createTextNode(' '))
            }
          }
          el.appendChild(tokEl)
          el.appendChild(document.createTextNode(' '))
          changed = true
        } else {
          // 同步异步解析回来的真实技能中文名 / 封面
          const existingTok = domSkillEls.find((x) => x.dataset.tokenKey === sk.externalId)
          if (existingTok && existingTok.dataset.tokenTitle !== sk.name) {
            existingTok.dataset.tokenTitle = sk.name
            const lbl = existingTok.querySelector('.ic-token-label')
            if (lbl) lbl.textContent = sk.name
            changed = true
          }
        }
      }

      if (changed) {
        measureLayout()
      }
    }, [chatRefs, pinnedSkills, measureLayout])

    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          const el = editorRef.current
          if (!el) return
          el.focus()
          const sel = window.getSelection()
          if (sel) {
            const range = document.createRange()
            range.selectNodeContents(el)
            range.collapse(false)
            sel.removeAllRanges()
            sel.addRange(range)
          }
        },
        clear: () => {
          const el = editorRef.current
          if (el) el.innerHTML = ''
          setTrigger(null)
          setHasContent(false)
          onHasContentChange?.(false)
          setIsExpanded(false)
        },
        insertRefToken: (r, replaceActiveTrigger = false) => {
          const thumb = resolveRefThumb(r, nodesRef.current)
          insertTokenAtRange(
            {
              kind: 'ref',
              key: r.key,
              title: r.title,
              thumbUrl: thumb.url,
              thumbMedia: thumb.media,
            },
            replaceActiveTrigger,
          )
        },
        insertSkillToken: (sk, replaceActiveTrigger = false) => {
          insertTokenAtRange(
            {
              kind: 'skill',
              key: sk.externalId,
              title: sk.name,
              thumbUrl: sk.coverUrl,
              thumbMedia: sk.coverUrl ? 'IMAGE' : undefined,
            },
            replaceActiveTrigger,
          )
        },
        removeTokenByKey,
        getPayload: () => {
          if (!editorRef.current) return { text: '', refKeys: [], skillIds: [] }
          return serializeEditor(editorRef.current)
        },
        setText: (text: string) => {
          const el = editorRef.current
          if (!el) return
          el.innerHTML = ''
          if (text) el.appendChild(document.createTextNode(text))
          measureLayout()
        },
      }),
      [insertTokenAtRange, measureLayout, onHasContentChange, removeTokenByKey],
    )

    // 检测光标前是否处于 @ 或 / 触发词
    const detectInlineTrigger = useCallback(() => {
      if (composingRef.current) return
      const el = editorRef.current
      const sel = window.getSelection()
      if (!el || !sel || !sel.isCollapsed || sel.rangeCount === 0) {
        setTrigger(null)
        return
      }
      const range = sel.getRangeAt(0)
      if (!el.contains(range.startContainer)) {
        setTrigger(null)
        return
      }
      if (range.startContainer.nodeType !== Node.TEXT_NODE) {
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
        const tokenText = mark + query
        const startOffset = caret - tokenText.length
        const prevChar = startOffset > 0 ? before[startOffset - 1] : ''
        const isUrlSlash = (mark === '/' || mark === '／') && (prevChar === ':' || prevChar === '/' || /[a-zA-Z0-9.]/.test(prevChar))
        const isEmailAt = mark === '@' && /[a-zA-Z0-9._-]/.test(prevChar)
        if (!isUrlSlash && !isEmailAt) {
          const kind: 'ref' | 'skill' = mark === '@' ? 'ref' : 'skill'
          const prevKind = triggerRef.current?.kind
          setTrigger({ kind, query, node: textNode, startOffset, endOffset: caret })
          setPopActiveIdx(0)
          setPlusMenuOpen(false)
          if (!prevKind) onTriggerPulse?.()
          if (kind === 'skill') onSkillSearchQueryChange(query)
          return
        }
      }
      setTrigger(null)
    }, [onSkillSearchQueryChange, onTriggerPulse])

    // 行内 @ 候选列表（按文档/视频/图片优先级排序，最多 10 条）
    const inlineRefItems = (() => {
      if (trigger?.kind !== 'ref') return []
      const kw = trigger.query.trim().toLowerCase()
      const rank = (n: WorkspaceNode) => {
        if (n.nodeType === 'DOCUMENT') return 0
        if (n.mediaKind === 'VIDEO') return 1
        if (n.mediaKind === 'IMAGE' || n.mediaKind === 'MIXED') return 2
        if (n.mediaKind === 'AUDIO' || n.mediaKind === 'MUSIC') return 3
        if (n.nodeType === 'EDIT') return 4
        if (n.nodeType === 'SCENE_3D') return 5
        return 6
      }
      return nodes
        .filter((n) => {
          if (!kw) return true
          const pName = n.parentId ? parentTitleMap.current.get(n.parentId) || '' : ''
          return `${n.title} ${n.description || ''} ${pName}`.toLowerCase().includes(kw)
        })
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, 10)
    })()

    const inlineSkillItems = trigger?.kind === 'skill' ? skillSearchItems.slice(0, 10) : []
    const activeListLen = trigger?.kind === 'ref' ? inlineRefItems.length : inlineSkillItems.length

    useEffect(() => {
      if (popActiveIdx >= activeListLen) setPopActiveIdx(0)
    }, [activeListLen, popActiveIdx])

    // 点击空白处收起 + 菜单和行内联想浮层
    useEffect(() => {
      if (!plusMenuOpen && !trigger) return
      const onDocMouseDown = (e: MouseEvent) => {
        const target = e.target as HTMLElement | null
        if (!target) return
        if (boxRef.current?.contains(target)) return
        setPlusMenuOpen(false)
        setTrigger(null)
      }
      document.addEventListener('mousedown', onDocMouseDown)
      return () => document.removeEventListener('mousedown', onDocMouseDown)
    }, [plusMenuOpen, trigger])

    const handlePickInlineRef = useCallback(
      (node: WorkspaceNode) => {
        const added = onAddRefFromInline(node)
        if (!added) return
        const thumb = resolveRefThumb(added, nodesRef.current)
        insertTokenAtRange(
          {
            kind: 'ref',
            key: added.key,
            title: added.title,
            thumbUrl: thumb.url,
            thumbMedia: thumb.media,
          },
          true,
        )
        editorRef.current?.focus()
      },
      [insertTokenAtRange, onAddRefFromInline],
    )

    const handlePickInlineSkill = useCallback(
      (sk: QuickSkillItem) => {
        const added = onAddSkillFromInline(sk)
        insertTokenAtRange(
          {
            kind: 'skill',
            key: added.externalId,
            title: added.name,
            thumbUrl: added.coverUrl,
            thumbMedia: added.coverUrl ? 'IMAGE' : undefined,
          },
          true,
        )
        editorRef.current?.focus()
      },
      [insertTokenAtRange, onAddSkillFromInline],
    )

    const triggerSubmit = useCallback(() => {
      const el = editorRef.current
      if (!el || sending || isRunning || disabled) return
      const payload = serializeEditor(el)
      if (!payload.text && payload.refKeys.length === 0 && payload.skillIds.length === 0) return
      setTrigger(null)
      setPlusMenuOpen(false)
      onSend(payload)
    }, [disabled, isRunning, onSend, sending])

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (composingRef.current) return

      // 行内 @ / 浮层键盘导航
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
          if (trigger.kind === 'ref' && inlineRefItems[popActiveIdx]) {
            handlePickInlineRef(inlineRefItems[popActiveIdx])
          } else if (trigger.kind === 'skill' && inlineSkillItems[popActiveIdx]) {
            handlePickInlineSkill(inlineSkillItems[popActiveIdx])
          } else {
            setTrigger(null)
          }
          return
        }
      }

      if (e.key === 'Escape') {
        setPlusMenuOpen(false)
        setTrigger(null)
        return
      }

      // 增强 Backspace / Delete 对不可编辑令牌的原子删除，彻底避免光标卡死
      if (e.key === 'Backspace' || e.key === 'Delete') {
        const el = editorRef.current
        const sel = window.getSelection()
        if (el && sel && sel.isCollapsed && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0)
          const { startContainer, startOffset } = range
          let adjacent: Node | null = null
          if (e.key === 'Backspace') {
            if (startContainer === el && startOffset > 0) {
              adjacent = el.childNodes[startOffset - 1]
            } else if (startContainer.nodeType === Node.TEXT_NODE && startOffset === 0) {
              adjacent = startContainer.previousSibling
            }
            while (adjacent && adjacent.nodeType === Node.TEXT_NODE && !(adjacent.textContent || '').length) {
              adjacent = adjacent.previousSibling
            }
          } else {
            if (startContainer === el && startOffset < el.childNodes.length) {
              adjacent = el.childNodes[startOffset]
            } else if (
              startContainer.nodeType === Node.TEXT_NODE &&
              startOffset === (startContainer.textContent || '').length
            ) {
              adjacent = startContainer.nextSibling
            }
            while (adjacent && adjacent.nodeType === Node.TEXT_NODE && !(adjacent.textContent || '').length) {
              adjacent = adjacent.nextSibling
            }
          }
          if (adjacent && adjacent.nodeType === Node.ELEMENT_NODE && (adjacent as HTMLElement).classList.contains('ic-token')) {
            e.preventDefault()
            adjacent.parentNode?.removeChild(adjacent)
            measureLayout()
            syncPresentTokensToParent()
            return
          }
        }
      }

      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        triggerSubmit()
      }
    }

    const handleInput = () => {
      if (!composingRef.current) {
        typeCountRef.current += 1
        if (typeCountRef.current % 3 === 1) onTypeBeat?.()
      }
      measureLayout()
      syncPresentTokensToParent()
      detectInlineTrigger()
    }

    const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null
      const rmBtn = target?.closest<HTMLElement>('[data-token-remove="1"]')
      if (rmBtn) {
        e.preventDefault()
        e.stopPropagation()
        const tok = rmBtn.closest<HTMLElement>('.ic-token')
        if (tok) {
          tok.remove()
          measureLayout()
          syncPresentTokensToParent()
          editorRef.current?.focus()
        }
        return
      }
      detectInlineTrigger()
    }

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      const files = Array.from(e.clipboardData?.files || [])
      if (files.length > 0) {
        e.preventDefault()
        void onUploadLocalFiles(files)
        return
      }
      e.preventDefault()
      const plain = e.clipboardData?.getData('text/plain') || ''
      if (!plain) return
      const sel = window.getSelection()
      if (!sel || sel.rangeCount === 0) return
      const range = sel.getRangeAt(0)
      range.deleteContents()
      const frag = document.createDocumentFragment()
      const lines = plain.split(/\r?\n/)
      let lastInserted: Node | null = null
      lines.forEach((line, i) => {
        if (i > 0) {
          const br = document.createElement('br')
          frag.appendChild(br)
          lastInserted = br
        }
        if (line.length > 0) {
          const tn = document.createTextNode(line)
          frag.appendChild(tn)
          lastInserted = tn
        }
      })
      range.insertNode(frag)
      if (lastInserted) placeCaretAfter(lastInserted)
      measureLayout()
      detectInlineTrigger()
    }

    const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      if (!isDragOver) setIsDragOver(true)
    }

    const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
      if (!boxRef.current?.contains(e.relatedTarget as Node | null)) {
        setIsDragOver(false)
      }
    }

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setIsDragOver(false)
      const files = Array.from(e.dataTransfer?.files || [])
      if (files.length > 0) {
        void onUploadLocalFiles(files)
        return
      }
      const rawNodeId =
        e.dataTransfer?.getData('application/x-ws-node-id') ||
        e.dataTransfer?.getData('text/res-id')
      const nid = Number(rawNodeId)
      if (Number.isFinite(nid) && nid > 0) {
        onDropWorkspaceNode(nid)
      }
    }

    const renderNodeIcon = (n: WorkspaceNode) => {
      if (n.nodeType === 'GROUP') return <Folder size={13.5} style={{ color: 'var(--c-folder)' }} />
      if (n.nodeType === 'SEQUENCE') return <ListOrdered size={13.5} style={{ color: 'var(--c-mint)' }} />
      if (n.nodeType === 'DOCUMENT') return <FileText size={13.5} style={{ color: 'var(--c-brown)' }} />
      if (n.nodeType === 'SCENE_3D') return <Box size={13.5} style={{ color: 'var(--c-violet)' }} />
      if (n.nodeType === 'EDIT') return <Film size={13.5} style={{ color: 'var(--c-pink)' }} />
      if (n.mediaKind === 'AUDIO' || n.mediaKind === 'MUSIC') return <Music size={13.5} style={{ color: 'var(--c-green)' }} />
      if (n.mediaKind === 'VIDEO') return <Video size={13.5} style={{ color: 'var(--c-mint)' }} />
      return <ImageIcon size={13.5} style={{ color: 'var(--c-blue)' }} />
    }

    const canSend = hasContent && !sending && !disabled

    return (
      <div className="ws-composer-outer">
        <div
          ref={boxRef}
          className={`composer-box ${isExpanded ? 'is-expanded' : ''} ${isDragOver ? 'is-dragover' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {/* 行内 @ 引用 / / 装载技能就地检索浮层（原型 composer-pop） */}
          {trigger && (
            <div className="composer-pop is-open" role="listbox">
              <div className="cpop-head">
                <span>
                  {trigger.kind === 'ref' ? '引用项目素材' : '装载技能'}
                  {trigger.query ? ` · ${trigger.query}` : ''}
                </span>
                <button
                  type="button"
                  className="cpop-more-link"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const kind = trigger.kind
                    // 清除行内残留触发字符，再打开完整面板
                    if (editorRef.current?.contains(trigger.node)) {
                      const r = document.createRange()
                      const maxLen = trigger.node.textContent?.length ?? 0
                      r.setStart(trigger.node, Math.min(trigger.startOffset, maxLen))
                      r.setEnd(trigger.node, Math.min(trigger.endOffset, maxLen))
                      r.deleteContents()
                    }
                    setTrigger(null)
                    measureLayout()
                    if (kind === 'ref') onOpenFullAtPicker()
                    else onOpenFullSkillPicker()
                  }}
                >
                  {trigger.kind === 'ref' ? '按类型筛选' : '全部技能库'}
                </button>
              </div>

              {trigger.kind === 'ref' ? (
                inlineRefItems.length > 0 ? (
                  inlineRefItems.map((n, idx) => {
                    const primary = getPrimaryTake(n)
                    const parentName = n.parentId ? parentTitleMap.current.get(n.parentId) : null
                    const picked = chatRefs.some((r) => r.nodeId === n.id)
                    return (
                      <button
                        key={n.id}
                        type="button"
                        className={`cpop-row ${idx === popActiveIdx ? 'is-active' : ''} ${picked ? 'is-picked' : ''}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setPopActiveIdx(idx)}
                        onClick={() => handlePickInlineRef(n)}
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
                            {parentName || (n.nodeType === 'DOCUMENT' ? '文档' : n.mediaKind || n.nodeType)}
                            {n.takes.length > 1 ? ` · ${n.takes.length} 版` : ''}
                          </span>
                        </span>
                        {picked && <span className="cpop-picked-tag">已引用</span>}
                      </button>
                    )
                  })
                ) : (
                  <div className="cpop-empty">没有匹配的素材，换个关键词试试</div>
                )
              ) : skillSearchLoading && inlineSkillItems.length === 0 ? (
                <div className="cpop-empty" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <Loader2 size={13} className="fws-spin" style={{ color: 'var(--c-mint)' }} />
                  <span>正在检索技能…</span>
                </div>
              ) : inlineSkillItems.length > 0 ? (
                inlineSkillItems.map((sk, idx) => {
                  const hasCover = Boolean(sk.coverUrl) && !brokenSkillThumbs[sk.externalId]
                  const picked = pinnedSkills.some((p) => p.externalId === sk.externalId)
                  return (
                    <button
                      key={sk.externalId}
                      type="button"
                      className={`cpop-row ${idx === popActiveIdx ? 'is-active' : ''} ${picked ? 'is-picked' : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setPopActiveIdx(idx)}
                      onClick={() => handlePickInlineSkill(sk)}
                    >
                      <span className="cpop-thumb is-skill">
                        <span>/</span>
                        {hasCover && (
                          <img
                            src={sk.coverUrl}
                            alt=""
                            loading="lazy"
                            onLoad={(e) => e.currentTarget.classList.add('is-loaded')}
                            onError={() => setBrokenSkillThumbs((m) => ({ ...m, [sk.externalId]: true }))}
                          />
                        )}
                      </span>
                      <span className="cpop-body">
                        <span className="cpop-name">{sk.name}</span>
                        <span className="cpop-sub">{sk.description || sk.categoryName || '创作技能'}</span>
                      </span>
                      {picked && <span className="cpop-picked-tag is-skill">已装载</span>}
                    </button>
                  )
                })
              ) : (
                <div className="cpop-empty">没有匹配的技能，换个关键词或打开全部技能库</div>
              )}
            </div>
          )}

          {/* 原型「+」菜单：本地导入 · 用户资源库 · 引用素材 · 推荐技能 · 更多技能 */}
          {plusMenuOpen && (
            <div className="composer-menu is-open">
              <div className="cm-label">素材</div>
              <button
                type="button"
                className="cm-item"
                onClick={() => {
                  setPlusMenuOpen(false)
                  fileInputRef.current?.click()
                }}
              >
                <span className="cm-item-icon">
                  <Upload size={14} />
                </span>
                <span className="cm-body">
                  <span className="cm-title">本地导入</span>
                  <span className="cm-sub">图片 / 视频 / 文档，也可直接拖进输入框</span>
                </span>
              </button>
              <button
                type="button"
                className="cm-item"
                onClick={() => {
                  setPlusMenuOpen(false)
                  onOpenUserLibrary()
                }}
              >
                <span className="cm-item-icon">
                  <Library size={14} />
                </span>
                <span className="cm-body">
                  <span className="cm-title">用户资源库</span>
                  <span className="cm-sub">从个人资产库挑选素材引用</span>
                </span>
              </button>
              <button
                type="button"
                className="cm-item"
                onClick={() => {
                  setPlusMenuOpen(false)
                  onOpenFullAtPicker()
                }}
              >
                <span className="cm-item-icon">
                  <AtSign size={14} />
                </span>
                <span className="cm-body">
                  <span className="cm-title">引用项目素材</span>
                  <span className="cm-sub">浏览本项目资产，或直接输入 @ 检索</span>
                </span>
              </button>

              <div className="cm-divider" />
              <div className="cm-label">技能</div>
              {recommendedSkills.slice(0, 3).map((sk) => {
                const hasCover = Boolean(sk.coverUrl) && !brokenSkillThumbs[sk.externalId]
                return (
                  <button
                    key={sk.externalId}
                    type="button"
                    className="cm-skill"
                    onClick={() => {
                      setPlusMenuOpen(false)
                      const added = onAddSkillFromInline(sk)
                      insertTokenAtRange(
                        {
                          kind: 'skill',
                          key: added.externalId,
                          title: added.name,
                          thumbUrl: added.coverUrl,
                          thumbMedia: added.coverUrl ? 'IMAGE' : undefined,
                        },
                        false,
                      )
                      editorRef.current?.focus()
                    }}
                  >
                    <span className="cm-slash">
                      <span>/</span>
                      {hasCover && (
                        <img
                          src={sk.coverUrl}
                          alt=""
                          onLoad={(e) => e.currentTarget.classList.add('is-loaded')}
                          onError={() => setBrokenSkillThumbs((m) => ({ ...m, [sk.externalId]: true }))}
                        />
                      )}
                    </span>
                    <span className="cm-body">
                      <span className="cm-skill-name">{sk.name}</span>
                      {sk.description && <span className="cm-skill-why">{sk.description}</span>}
                    </span>
                  </button>
                )
              })}
              <button
                type="button"
                className="cm-item"
                onClick={() => {
                  setPlusMenuOpen(false)
                  onOpenFullSkillPicker()
                }}
              >
                <span className="cm-item-icon">
                  <LayoutGrid size={14} />
                </span>
                <span className="cm-body">
                  <span className="cm-title">更多技能</span>
                  <span className="cm-sub">打开技能库浏览全部、上传或新建</span>
                </span>
              </button>
            </div>
          )}

          {/* 隐藏本地文件上传 input */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,audio/*,.md,.txt,.pdf,.doc,.docx"
            style={{ display: 'none' }}
            onChange={(e) => {
              const files = Array.from(e.target.files || [])
              e.currentTarget.value = ''
              if (files.length) void onUploadLocalFiles(files)
            }}
          />

          {/* 富文本行内编辑区：@素材与/技能直接嵌入行内，有图展示圆角正方形小图、无边框、特殊字体 */}
          <div
            ref={editorRef}
            className={`composer-input composer-rich-editor ${!hasContent ? 'is-empty' : ''}`}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="对话输入框"
            data-placeholder="描述你想拍什么 · @ 引用素材 · / 装载技能"
            onFocus={() => onFocusChange?.(true)}
            onBlur={() => onFocusChange?.(false)}
            onCompositionStart={() => {
              composingRef.current = true
            }}
            onCompositionEnd={() => {
              composingRef.current = false
              handleInput()
            }}
            onInput={handleInput}
            onKeyDown={handleKeyDown}
            onKeyUp={() => {
              if (!composingRef.current) detectInlineTrigger()
            }}
            onClick={handleEditorClick}
            onPaste={handlePaste}
          />

          {/* 单行态 display:contents 参与胶囊水平排布；多行态归位到底部工具栏 */}
          <div className="composer-tools">
            <button
              type="button"
              className={`composer-plus-btn ${plusMenuOpen ? 'is-active' : ''}`}
              onClick={() => {
                setTrigger(null)
                setPlusMenuOpen((v) => !v)
              }}
              title="本地导入 · 用户资源库 · 推荐技能"
              aria-label="添加素材或技能"
            >
              <Plus size={16} strokeWidth={2.1} />
            </button>

            <div className="composer-right-tools">
              <button
                type="button"
                className={`composer-settings-btn ${modelMenuOpen ? 'is-active' : ''}`}
                onClick={() => {
                  setPlusMenuOpen(false)
                  setTrigger(null)
                  onToggleModelMenu()
                }}
                title={`模型配置与自动化档位（当前：${permLabel}）`}
                aria-label="模型配置与自动化档位"
              >
                <SlidersHorizontal size={13.5} />
              </button>

              {isRunning ? (
                <button
                  type="button"
                  className="composer-send-circle is-stop"
                  onClick={onCancelRun}
                  title="停止当前执行"
                  aria-label="停止当前执行"
                >
                  <Square size={11} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="button"
                  className="composer-send-circle"
                  disabled={!canSend}
                  onClick={triggerSubmit}
                  title="发送 (Enter)"
                  aria-label="发送"
                >
                  {sending ? <Loader2 size={14} className="fws-spin" /> : <ArrowUp size={15} strokeWidth={2.4} />}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  },
)

export default InlineRichComposer
