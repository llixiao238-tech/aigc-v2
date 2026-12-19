import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion, type Variants } from 'motion/react'
import { BookOpen, Check, ChevronDown, Clock, Film, Sparkles, X } from 'lucide-react'
import { api } from '../../api/client'

export interface SkillLite {
  id?: number
  name: string
  category: 'STYLE' | 'LIGHTING' | 'TEXTURE' | 'OTHER'
  promptFragment: string
  appliesTo?: string | null
  defaultResolution?: string | null
  defaultDuration?: number | null
  description?: string | null
}

/* ============================ Types ============================ */

export type ShowType = 'ANIMATION' | 'LIVE_ACTION'

export interface StyleSelection {
  styleKey: string | null
  styleSkillId: number | null
  lightingSkillId: number | null
  textureSkillId: number | null
  aspectRatio: 'RATIO_16_9' | 'RATIO_9_16'
  /** 总集数（1-100） */
  episodeCount: number
  /** 每集时长（分钟），null = 不限定 */
  episodeDuration: number | null
  /** 核心看点 */
  story: string
}

interface StylePickerModalProps {
  open: boolean
  value?: StyleSelection | null
  /** 是否展示画面比例（项目创建 / 项目 Home 可改比例） */
  showRatio?: boolean
  submitting?: boolean
  /** create：创建项目（弹窗内收集名称与剧目类型）；edit：编辑既有项目画风 */
  mode?: 'create' | 'edit'
  /** 项目名称（创建模式） */
  name?: string
  /** 剧目类型（创建模式） */
  showType?: ShowType
  /** 名称校验提示（创建模式） */
  nameError?: string
  /** 创建失败提示（创建模式） */
  createError?: string
  onNameChange?: (v: string) => void
  onShowTypeChange?: (v: ShowType) => void
  onCancel: () => void
  onConfirm: (value: StyleSelection) => void
}

interface Skill extends SkillLite {
  id: number
  styleKey?: string | null
}

/** 项目信息：内部以字符串管理，确认时转为数值 */
interface ProjectMeta {
  episodeCount: string
  episodeDuration: string
  story: string
}

/* ============================ Constants ============================ */

const FALLBACK_GRADIENT = 'linear-gradient(135deg,#242428 0%,#52525b 55%,#d4d4d8 100%)'
const AUTO_GRADIENT = 'radial-gradient(circle at 32% 26%,#3a3a40 0%,#232326 48%,#111113 100%)'
const AUTO_DOT = 'conic-gradient(from 210deg,#ffffff,#71717a,#ffffff)'

interface StyleFamily {
  key: string
  name: string
  gradient: string
  desc: string
  /** 选中该画风时推荐的核心看点 */
  story: string
}

/** 画风目录：动画漫剧与仿真人剧各自独立，互不混用 */
const STYLE_CATALOG: Record<ShowType, StyleFamily[]> = {
  ANIMATION: [
    { key: 'guofeng', name: '国风动漫', gradient: 'linear-gradient(135deg,#1f4d43 0%,#8fae9a 55%,#e6d8b8 100%)', desc: '新国风动漫，细腻线稿与东方配色', story: '世界观奇观' },
    { key: 'anime', name: '日系赛璐璐', gradient: 'linear-gradient(135deg,#2c3e8f 0%,#6ea8e8 55%,#ffd6e7 100%)', desc: '清晰描边与平涂色块的日系 TV 动画', story: '人物成长' },
    { key: 'pixar', name: '皮克斯 3D', gradient: 'linear-gradient(135deg,#3b2a63 0%,#b06ab3 55%,#ffd08a 100%)', desc: '圆润造型与柔和次表层的 3D 动画', story: '人物成长' },
    { key: 'ink', name: '水墨丹青', gradient: 'linear-gradient(135deg,#1c1c1c 0%,#5b5b5b 55%,#e9e4d8 100%)', desc: '留白构图与墨色浓淡的东方水墨', story: '世界观奇观' },
    { key: 'cyberpunk', name: '赛博朋克', gradient: 'linear-gradient(135deg,#14002e 0%,#8b2fd6 50%,#00e5ff 100%)', desc: '高饱和霓虹与潮湿街面的未来都市', story: '身份反转' },
    { key: 'hk-comic', name: '港漫武侠', gradient: 'linear-gradient(135deg,#2a0d0d 0%,#b3352b 52%,#f0c15a 100%)', desc: '硬朗线条与强对比阴影的港漫武侠', story: '复仇虐渣' },
    { key: 'picture-book', name: '治愈绘本', gradient: 'linear-gradient(135deg,#5f4a42 0%,#b98a72 55%,#e6d0b0 100%)', desc: '水彩纸感与柔和笔触的绘本画风', story: '情感关系' },
    { key: 'clay', name: '黏土定格', gradient: 'linear-gradient(135deg,#4a3325 0%,#b8875a 52%,#f0e0c2 100%)', desc: '黏土定格质感，手作痕迹与微缩布景', story: '单元故事' },
  ],
  LIVE_ACTION: [
    { key: 'realistic', name: '写实电影', gradient: 'linear-gradient(135deg,#24272e 0%,#5b6472 55%,#d8c3a5 100%)', desc: '真实肤色与浅景深的电影质感', story: '悬念反转' },
    { key: 'hk-film', name: '港风胶片', gradient: 'linear-gradient(135deg,#0f2a2e 0%,#2f7b7a 50%,#e8a33d 100%)', desc: '港片胶片颗粒与霓虹夜色的复古感', story: '豪门恩怨' },
    { key: 'korean', name: '韩式清透', gradient: 'linear-gradient(135deg,#3f4b5c 0%,#8fa2b5 55%,#e3d3d7 100%)', desc: '清透妆造与柔和打光的韩剧质感', story: '情感关系' },
    { key: 'epic', name: '古装史诗', gradient: 'linear-gradient(135deg,#241a12 0%,#7a4a2b 50%,#d9b26a 100%)', desc: '大体量古装场景与史诗调度', story: '宫斗宅斗' },
    { key: 'noir', name: '悬疑暗调', gradient: 'linear-gradient(135deg,#0d1117 0%,#233246 55%,#6b7f96 100%)', desc: '低调照明与冷色阴影的悬疑质感', story: '悬疑探案' },
    { key: 'urban', name: '都市轻喜', gradient: 'linear-gradient(135deg,#4d453c 0%,#a88f6f 55%,#e6d5bd 100%)', desc: '明亮都市与生活化表演的轻喜剧', story: '人物成长' },
    { key: 'documentary', name: '纪实手持', gradient: 'linear-gradient(135deg,#2b2b2b 0%,#6f6f6a 55%,#cfc7b8 100%)', desc: '手持晃动与自然光的纪实影像', story: '群像冒险' },
    { key: 'action', name: '硬派动作', gradient: 'linear-gradient(135deg,#1a1d21 0%,#4d5b6b 50%,#c9713a 100%)', desc: '硬朗动作设计与实拍爆破质感', story: '复仇虐渣' },
  ],
}

/** 平台预置画风的 styleKey 集合：这些键由目录统一管理，不再作为自定义项重复出现 */
const PRESET_STYLE_KEYS = new Set(
  [...STYLE_CATALOG.ANIMATION, ...STYLE_CATALOG.LIVE_ACTION].map((f) => f.key),
)

/** 目标受众：按行业常用的频道与人群划分 */
export const AUDIENCE_OPTIONS = [
  '全年龄',
  '男频',
  '女频',
  '青少年',
  '亲子家庭',
  'Z世代',
  '都市白领',
  '下沉市场',
  '银发人群',
  '泛二次元',
]
/** 情绪看点：以观众的情绪体验为线索 */
export const EMOTION_OPTIONS = [
  '爽感',
  '热血',
  '治愈',
  '悬疑',
  '虐恋',
  '搞笑',
  '感动',
  '紧张',
  '解压',
  '甜宠',
  '燃向',
  '悲壮',
]
/** 故事看点：以叙事钩子与题材机制为线索 */
export const STORY_OPTIONS = [
  '逆袭打脸',
  '身份反转',
  '复仇虐渣',
  '悬念反转',
  '穿越重生',
  '系统流',
  '悬疑探案',
  '宫斗宅斗',
  '豪门恩怨',
  '末世求生',
  '世界观奇观',
  '人物成长',
  '情感关系',
  '群像冒险',
  '单元故事',
]

/** 集数：1-100 集 */
export const EPISODE_COUNT_OPTIONS = Array.from({ length: 100 }, (_, i) => String(i + 1))
/** 每集时长：约 1-50 分钟，或不限定 */
export const EPISODE_DURATION_OPTIONS = ['不限定', ...Array.from({ length: 50 }, (_, i) => `${i + 1} 分钟`)]

const DEFAULT_META: ProjectMeta = { episodeCount: '12', episodeDuration: '不限定', story: '人物成长' }

/* 球体内文字：随画风切换逐行浮现 */
const orbTextVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
  exit: { transition: { staggerChildren: 0.03, staggerDirection: -1 } },
}
const orbLineVariants: Variants = {
  hidden: { opacity: 0, y: 10, filter: 'blur(5px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.34, ease: 'easeOut' } },
  exit: { opacity: 0, y: -8, filter: 'blur(5px)', transition: { duration: 0.18, ease: 'easeIn' } },
}

/* ============================ Component ============================ */

export default function StylePickerModal({
  open,
  value,
  showRatio = false,
  submitting = false,
  mode = 'edit',
  name = '',
  showType = 'ANIMATION',
  nameError,
  createError,
  onNameChange,
  onShowTypeChange,
  onCancel,
  onConfirm,
}: StylePickerModalProps) {
  const isCreate = mode === 'create'
  const { data: skills = [] } = useQuery({
    queryKey: ['workshop-skills'],
    queryFn: () => api<Skill[]>('/api/workshop/skills'),
    enabled: open,
    staleTime: 30_000,
  })

  const styleSkills = useMemo(() => skills.filter((s) => s.category === 'STYLE'), [skills])

  /** 当前剧目类型可选的画风列表 */
  const catalog = useMemo(() => STYLE_CATALOG[showType] || STYLE_CATALOG.ANIMATION, [showType])

  /** 画风族：平台目录 + 用户自建的画风技能（仅 styleKey 不在任一目录中的自定义项） */
  const families = useMemo(() => {
    const preset = catalog.map((f) => ({ ...f, skill: styleSkills.find((s) => s.styleKey === f.key) || null }))
    const custom = styleSkills
      .filter((s) => s.styleKey && !PRESET_STYLE_KEYS.has(s.styleKey))
      .filter((s, i, arr) => arr.findIndex((x) => x.styleKey === s.styleKey) === i)
      .map((s) => ({
        key: s.styleKey as string,
        name: s.name,
        gradient: FALLBACK_GRADIENT,
        desc: s.description || '自定义画风',
        story: DEFAULT_META.story,
        skill: s,
      }))
    return [...preset, ...custom]
  }, [catalog, styleSkills])

  const [familyKey, setFamilyKey] = useState<string>('auto')
  const [styleSkillId, setStyleSkillId] = useState<number | null>(null)
  const [ratio, setRatio] = useState<'RATIO_16_9' | 'RATIO_9_16'>('RATIO_16_9')
  const [meta, setMeta] = useState<ProjectMeta>(DEFAULT_META)
  /** 创建模式下用户是否尝试过提交（用于名称必填提示） */
  const [nameTouched, setNameTouched] = useState(false)
  const touchedRef = useRef<Record<keyof ProjectMeta, boolean>>({
    episodeCount: false,
    episodeDuration: false,
    story: false,
  })

  // 打开时按传入值回填
  useEffect(() => {
    if (!open) return
    setNameTouched(false)
    setStyleSkillId(value?.styleSkillId ?? null)
    setRatio(value?.aspectRatio || 'RATIO_16_9')
    setMeta({
      episodeCount: value?.episodeCount ? String(value.episodeCount) : DEFAULT_META.episodeCount,
      episodeDuration: value?.episodeDuration ? `${value.episodeDuration} 分钟` : DEFAULT_META.episodeDuration,
      story: value?.story || DEFAULT_META.story,
    })
    touchedRef.current = {
      episodeCount: !!value?.episodeCount,
      episodeDuration: value?.episodeDuration != null,
      story: !!value?.story,
    }
    if (value?.styleKey) setFamilyKey(value.styleKey)
    else if (value?.styleSkillId != null) {
      const found = styleSkills.find((s) => s.id === value.styleSkillId)
      setFamilyKey(found?.styleKey || `skill-${value.styleSkillId}`)
    } else setFamilyKey('auto')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value])

  /** 切换剧目类型后，若原画风不属于当前列表则回到自动适配 */
  useEffect(() => {
    if (familyKey === 'auto') return
    if (!families.some((f) => f.key === familyKey)) {
      setFamilyKey('auto')
      setStyleSkillId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showType])

  const activeFamily = families.find((f) => f.key === familyKey) || null
  const activeStyleSkill = styleSkills.find((s) => s.id === styleSkillId) || (activeFamily ? activeFamily.skill : null)
  const gradient = familyKey === 'auto' ? AUTO_GRADIENT : activeFamily?.gradient || FALLBACK_GRADIENT
  /** 名称必填的本地提示，优先展示外部传入的错误 */
  const shownNameError = nameError || (isCreate && nameTouched && !name.trim() ? '请输入项目名称' : '')

  // 切换画风族时同步推荐的核心看点（用户手动改过则不覆盖）
  const applyStoryPreset = (key: string) => {
    const preset = key === 'auto' ? DEFAULT_META.story : families.find((f) => f.key === key)?.story || DEFAULT_META.story
    setMeta((prev) => ({
      ...prev,
      story: touchedRef.current.story ? prev.story : preset,
    }))
  }

  const handleFamily = (key: string) => {
    setFamilyKey(key)
    if (key === 'auto') {
      setStyleSkillId(null)
    } else {
      const family = families.find((f) => f.key === key)
      setStyleSkillId(family?.skill?.id ?? null)
    }
    applyStoryPreset(key)
  }

  const setMetaField = (field: keyof ProjectMeta, val: string) => {
    touchedRef.current[field] = true
    setMeta((prev) => ({ ...prev, [field]: val }))
  }

  const handleConfirm = () => {
    if (isCreate && !name.trim()) {
      setNameTouched(true)
      return
    }
    setNameTouched(false)
    const count = Math.min(100, Math.max(1, parseInt(meta.episodeCount, 10) || 1))
    const duration = meta.episodeDuration === '不限定' ? null : parseInt(meta.episodeDuration, 10) || null
    onConfirm({
      styleKey: familyKey === 'auto' ? null : familyKey,
      styleSkillId,
      lightingSkillId: value?.lightingSkillId ?? null,
      textureSkillId: value?.textureSkillId ?? null,
      aspectRatio: ratio,
      episodeCount: count,
      episodeDuration: duration,
      story: meta.story,
    })
  }

  // Escape 键快速关闭弹窗
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onCancel])

  if (!open) return null

  return createPortal(
    <div
      className="spm-root wp-spm-darkroom"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(4, 4, 5, 0.78)',
        backdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={isCreate ? '创建项目' : '画风与项目信息'}
        initial={{ opacity: 0, scale: 0.965, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', damping: 28, stiffness: 320 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(960px, 100%)',
          height: 'min(640px, 100%)',
          background: 'var(--spm-bg)',
          color: 'var(--spm-text)',
          borderRadius: 24,
          border: '1px solid var(--spm-border)',
          boxShadow: 'var(--spm-shadow)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {/* 暗房光学柔光（纯黑白，零色偏） */}
        <div
          style={{
            position: 'absolute',
            width: 560,
            height: 560,
            right: -180,
            top: -260,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(255,255,255,0.06) 0%, transparent 66%)',
            pointerEvents: 'none',
          }}
        />
        <div
          style={{
            position: 'absolute',
            width: 420,
            height: 420,
            left: -180,
            bottom: -220,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(255,255,255,0.035) 0%, transparent 70%)',
            pointerEvents: 'none',
          }}
        />

        {/* Header */}
        <div style={{ padding: '18px 28px 0', flexShrink: 0, position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em' }}>
                  {isCreate ? '创建项目' : '画风与项目信息'}
                </div>
              </div>
            </div>
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
              {showRatio && (
                <div style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 9999, background: 'var(--spm-chip)' }}>
                  {([
                    { v: 'RATIO_16_9', t: '16:9' },
                    { v: 'RATIO_9_16', t: '9:16' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.v}
                      onClick={() => setRatio(opt.v)}
                      style={{
                        border: 'none',
                        cursor: 'pointer',
                        padding: '5px 14px',
                        borderRadius: 9999,
                        fontSize: 12,
                        fontWeight: 650,
                        background: ratio === opt.v ? 'var(--spm-pill)' : 'transparent',
                        color: ratio === opt.v ? 'var(--spm-pill-text)' : 'var(--spm-text-60)',
                        transition: 'background 160ms ease, color 160ms ease',
                      }}
                    >
                      {opt.t}
                    </button>
                  ))}
                </div>
              )}
              <button
                onClick={onCancel}
                style={{ border: 'none', background: 'transparent', color: 'var(--spm-text-50)', cursor: 'pointer', display: 'flex', padding: 5 }}
                title="关闭"
              >
                <X size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 16, padding: '14px 28px 10px', position: 'relative' }}>
          {/* 左：剧目类型 + 画风族 */}
          <div
            style={{
              width: 208,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              borderRadius: 18,
              border: '1px solid var(--spm-border)',
              background: 'var(--spm-panel)',
              padding: '12px 8px 10px',
            }}
          >
            {isCreate && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: '0 8px 12px', flexShrink: 0 }}>
                <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.16em', color: 'var(--spm-text-40)' }}>
                  剧目类型
                </span>
                <div style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 9999, background: 'var(--spm-chip)' }}>
                  {([
                    { v: 'ANIMATION', t: '动画漫剧' },
                    { v: 'LIVE_ACTION', t: '仿真人剧' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.v}
                      onClick={() => onShowTypeChange?.(opt.v)}
                      style={{
                        flex: 1,
                        border: 'none',
                        cursor: 'pointer',
                        padding: '7px 0',
                        borderRadius: 9999,
                        fontSize: 11.5,
                        fontWeight: 650,
                        background: showType === opt.v ? 'var(--spm-pill)' : 'transparent',
                        color: showType === opt.v ? 'var(--spm-pill-text)' : 'var(--spm-text-60)',
                        transition: 'background 160ms ease, color 160ms ease',
                      }}
                    >
                      {opt.t}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, padding: '0 8px 9px' }}>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.16em', color: 'var(--spm-text-40)' }}>
                画风族
              </span>
              <span style={{ fontSize: 10, color: 'var(--spm-text-30)', marginLeft: 'auto' }}>
                {families.length + 1}
              </span>
            </div>
            <div
              style={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                paddingRight: 2,
                scrollbarWidth: 'thin',
                scrollbarColor: 'rgba(255,255,255,0.22) transparent',
                maskImage: 'linear-gradient(180deg,#000 0%,#000 92%,transparent 100%)',
                WebkitMaskImage: 'linear-gradient(180deg,#000 0%,#000 92%,transparent 100%)',
              }}
            >
              <FamilyButton
                label="自动适配"
                accent={AUTO_DOT}
                active={familyKey === 'auto'}
                onClick={() => handleFamily('auto')}
              />
              {families.map((f) => (
                <FamilyButton
                  key={f.key}
                  label={f.name}
                  accent={f.gradient}
                  active={familyKey === f.key}
                  onClick={() => handleFamily(f.key)}
                />
              ))}
            </div>
          </div>

          {/* 右：项目名称 + 球体预览 */}
          <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {isCreate && (
              <div style={{ flexShrink: 0, width: '100%' }}>
                <style>{`
                  .spm-name { position: relative; width: 100%; }
                  .spm-name input {
                    width: 100%;
                    height: 48px;
                    padding: 0 18px;
                    border: none;
                    border-bottom: 1px solid transparent;
                    background: transparent;
                    outline-style: solid;
                    outline-color: transparent;
                    color: var(--spm-text);
                    font-size: 23px;
                    font-weight: 700;
                    letter-spacing: -0.015em;
                    text-align: center;
                    transition: border-color 180ms ease;
                  }
                  .spm-name input:focus,
                  .spm-name input:focus-visible {
                    outline-style: solid;
                    outline-color: transparent;
                    border-bottom-color: rgba(255, 255, 255, 0.16);
                  }
                  .spm-name input::placeholder { color: transparent; }
                  /* 空值时用自绘光标，避免和原生光标重叠 */
                  .spm-name input:placeholder-shown { caret-color: transparent; }
                  .spm-name-hint {
                    position: absolute;
                    inset: 0;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 7px;
                    font-size: 23px;
                    font-weight: 700;
                    letter-spacing: -0.015em;
                    color: var(--spm-text-40);
                    pointer-events: none;
                    user-select: none;
                  }
                  .spm-name-hint.is-error { color: rgba(248, 113, 113, 0.85); }
                  .spm-name-caret {
                    width: 2px;
                    height: 23px;
                    border-radius: 2px;
                    background: var(--spm-text);
                    animation: spm-caret-blink 1.1s steps(1, end) infinite;
                  }
                  @keyframes spm-caret-blink {
                    0%, 49% { opacity: 1; }
                    50%, 100% { opacity: 0; }
                  }
                  @media (prefers-reduced-motion: reduce) {
                    .spm-name-caret { animation: none; }
                  }
                `}</style>
                <div className="spm-name">
                  <input
                    value={name}
                    onChange={(e) => onNameChange?.(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleConfirm()}
                    placeholder="项目名称"
                    aria-label="项目名称"
                    autoFocus
                  />
                  {!name && (
                    <span className={`spm-name-hint${shownNameError ? ' is-error' : ''}`} aria-hidden="true">
                      项目名称
                      <i className="spm-name-caret" />
                    </span>
                  )}
                </div>
                {(shownNameError || createError) && (
                  <div style={{ marginTop: 2, textAlign: 'center', fontSize: 11.5, color: '#f87171' }}>{shownNameError || createError}</div>
                )}
              </div>
            )}
            <div
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                padding: '6px',
              }}
            >
              <motion.div
              animate={{ y: [0, -4, 0] }}
              transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                position: 'relative',
                height: '100%',
                maxHeight: 296,
                maxWidth: '100%',
                aspectRatio: '1',
                flexShrink: 0,
              }}
            >
              {/* 旋转光环（纯白光学暗房微光） */}
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 26, repeat: Infinity, ease: 'linear' }}
                style={{
                  position: 'absolute',
                  inset: -14,
                  borderRadius: '50%',
                  background:
                    'conic-gradient(from 0deg, rgba(255,255,255,0) 0deg, rgba(255,255,255,0.38) 70deg, rgba(255,255,255,0.18) 150deg, rgba(255,255,255,0) 260deg, rgba(255,255,255,0.22) 330deg, rgba(255,255,255,0) 360deg)',
                  filter: 'blur(9px)',
                }}
              />
              {/* 轨道光点 */}
              <motion.div
                animate={{ rotate: -360 }}
                transition={{ duration: 17, repeat: Infinity, ease: 'linear' }}
                style={{ position: 'absolute', inset: -5, pointerEvents: 'none' }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: '50%',
                    width: 5,
                    height: 5,
                    marginLeft: -2.5,
                    borderRadius: '50%',
                    background: '#ffffff',
                    boxShadow: '0 0 12px 2px rgba(255,255,255,0.65)',
                  }}
                />
              </motion.div>

              {/* 球体 */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '50%',
                  overflow: 'hidden',
                  background: gradient,
                  boxShadow:
                    'inset 0 -30px 70px rgba(0,0,0,0.5), inset 0 12px 40px var(--spm-border-strong), 0 26px 64px rgba(0,0,0,0.58)',
                }}
              >
                <motion.div
                  animate={{ opacity: [0.2, 0.44, 0.2], scale: [1, 1.07, 1] }}
                  transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'radial-gradient(circle at 30% 22%, rgba(255,255,255,0.55) 0%, transparent 52%)',
                  }}
                />
                {/* 底部压暗，保证文字可读 */}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(180deg, rgba(0,0,0,0) 34%, rgba(0,0,0,0.34) 100%)',
                  }}
                />

                <AnimatePresence mode="wait">
                  <motion.div
                    key={familyKey}
                    variants={orbTextVariants}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      zIndex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      padding: '0 26px',
                      color: '#fff',
                    }}
                  >
                    {familyKey === 'auto' ? (
                      <>
                        <motion.div variants={orbLineVariants} style={{ display: 'flex' }}>
                          <Sparkles size={24} color="#fff" />
                        </motion.div>
                        <motion.div
                          variants={orbLineVariants}
                          style={{ fontSize: 18, fontWeight: 700, marginTop: 8, whiteSpace: 'nowrap' }}
                        >
                          自动适配
                        </motion.div>
                        <motion.div
                          variants={orbLineVariants}
                          style={{
                            fontSize: 10.5,
                            lineHeight: 1.5,
                            color: 'rgba(255,255,255,0.7)',
                            marginTop: 5,
                            maxWidth: 158,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          根据剧本与剧目类型自动匹配画风
                        </motion.div>
                      </>
                    ) : (
                      <>
                        <motion.div
                          variants={orbLineVariants}
                          style={{
                            fontSize: 8.5,
                            fontWeight: 800,
                            letterSpacing: '0.18em',
                            color: 'rgba(255,255,255,0.56)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          STYLE FAMILY
                        </motion.div>
                        <motion.div
                          variants={orbLineVariants}
                          style={{
                            fontSize: 19,
                            fontWeight: 700,
                            marginTop: 6,
                            letterSpacing: '-0.01em',
                            lineHeight: 1.2,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {activeFamily?.name || activeStyleSkill?.name || '画风'}
                        </motion.div>
                        {(activeFamily?.desc || activeStyleSkill?.description) && (
                          <motion.div
                            variants={orbLineVariants}
                            style={{
                              fontSize: 11,
                              lineHeight: 1.55,
                              color: 'rgba(255,255,255,0.74)',
                              marginTop: 6,
                              maxWidth: 188,
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }}
                          >
                            {activeFamily?.desc || activeStyleSkill?.description}
                          </motion.div>
                        )}
                      </>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
            </div>
          </div>
        </div>

        {/* Bottom: 项目信息（独立分区，与上方列表清晰分隔） */}
        <div style={{ flexShrink: 0, padding: '0 28px', position: 'relative' }}>
          <div style={{ borderTop: '1px solid var(--spm-border)', paddingTop: 10 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', marginBottom: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--spm-text-80)' }}>项目信息</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              <SliderCard
                icon={<Film size={15} />}
                label="集数"
                display={`${meta.episodeCount} 集`}
                min={1}
                max={100}
                value={parseInt(meta.episodeCount, 10) || 1}
                unit="集"
                onChange={(n) => setMetaField('episodeCount', String(n))}
              />
              <SliderCard
                icon={<Clock size={15} />}
                label="每集时长"
                display={meta.episodeDuration}
                min={1}
                max={50}
                value={meta.episodeDuration === '不限定' ? 1 : parseInt(meta.episodeDuration, 10) || 1}
                unit="分钟"
                unlimited={meta.episodeDuration === '不限定'}
                onToggleUnlimited={() =>
                  setMetaField('episodeDuration', meta.episodeDuration === '不限定' ? '12 分钟' : '不限定')
                }
                onChange={(n) => setMetaField('episodeDuration', `${n} 分钟`)}
              />
              <OutlookCard
                icon={<BookOpen size={15} />}
                label="核心看点"
                options={STORY_OPTIONS}
                value={meta.story}
                onChange={(v) => setMetaField('story', v)}
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding: '10px 28px 14px', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <div style={{ fontSize: 11.5, color: 'var(--spm-text-40)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {ratio === 'RATIO_16_9' ? '16:9 横屏' : '9:16 竖屏'} · {activeFamily?.name || activeStyleSkill?.name || '自动适配'}
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, flexShrink: 0 }}>
            <motion.button
              whileHover={{ scale: submitting ? 1 : 1.02 }}
              whileTap={{ scale: submitting ? 1 : 0.98 }}
              onClick={handleConfirm}
              disabled={submitting}
              style={{
                height: 40,
                padding: '0 28px',
                borderRadius: 9999,
                border: 'none',
                background: 'var(--spm-cta-bg, #ffffff)',
                color: 'var(--spm-cta-ink, #060606)',
                fontSize: 13,
                fontWeight: 700,
                cursor: submitting ? 'default' : 'pointer',
                opacity: submitting ? 0.7 : 1,
                boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
              }}
            >
              {submitting ? (isCreate ? '创建中…' : '保存中…') : isCreate ? '创建项目' : '保存'}
            </motion.button>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  )
}

/* ============================ Sub Components ============================ */

function FamilyButton({
  label,
  accent,
  active,
  onClick,
}: {
  label: string
  accent: string
  active: boolean
  onClick: () => void
}) {
  return (
    <motion.button
      whileHover={{ x: active ? 0 : 2 }}
      whileTap={{ scale: 0.985 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      onClick={onClick}
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        width: '100%',
        height: 38,
        flexShrink: 0,
        border: 'none',
        background: 'transparent',
        borderRadius: 12,
        padding: '0 12px',
        fontSize: 12.5,
        fontWeight: active ? 700 : 500,
        cursor: 'pointer',
        textAlign: 'left',
        color: active ? 'var(--spm-pill-text)' : 'var(--spm-text-60)',
        transition: 'color 160ms ease',
      }}
    >
      {active && (
        <motion.span
          layoutId="family-active-pill"
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          style={{ position: 'absolute', inset: 0, borderRadius: 12, background: 'var(--spm-pill)' }}
        />
      )}
      <span
        style={{
          position: 'relative',
          zIndex: 1,
          width: 9,
          height: 9,
          borderRadius: '50%',
          background: accent,
          boxShadow: active ? '0 0 0 3px var(--spm-ring)' : '0 0 0 1px var(--spm-border-strong)',
          flexShrink: 0,
          opacity: active ? 1 : 0.85,
        }}
      />
      <span style={{ position: 'relative', zIndex: 1, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {label}
      </span>
      {active && <Check size={13} style={{ position: 'relative', zIndex: 1 }} />}
    </motion.button>
  )
}

function OutlookCard({
  icon,
  label,
  options,
  value,
  display,
  onChange,
}: {
  icon: ReactNode
  label: string
  options: string[]
  value: string
  /** 值展示文案（如 “12 集”），默认直接展示 value */
  display?: string
  onChange: (v: string) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <motion.div
      ref={rootRef}
      whileHover={{ borderColor: 'var(--spm-border-strong)' }}
      transition={{ duration: 0.18 }}
      style={{
        position: 'relative',
        border: '1px solid var(--spm-border)',
        borderRadius: 13,
        background: 'var(--spm-panel)',
        padding: '9px 11px',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        minWidth: 0,
        zIndex: open ? 30 : 'auto',
        boxShadow: open ? '0 14px 34px rgba(0, 0, 0, 0.18)' : 'none',
        transition: 'box-shadow 0.18s ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <span
          style={{
            width: 20,
            height: 20,
            borderRadius: 7,
            background: 'rgba(255,255,255,0.09)',
            color: 'rgba(255,255,255,0.88)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {icon}
        </span>
        <span style={{ fontSize: 10.5, letterSpacing: 0.2, color: 'var(--spm-text-40)' }}>{label}</span>
      </div>

      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={(e) => {
          if (!open) e.currentTarget.style.background = 'var(--spm-hover)'
        }}
        onMouseLeave={(e) => {
          if (!open) e.currentTarget.style.background = 'transparent'
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          margin: '0 -5px',
          padding: '3px 5px',
          width: 'calc(100% + 10px)',
          borderRadius: 8,
          border: 'none',
          background: open ? 'var(--spm-hover)' : 'transparent',
          color: 'var(--spm-text)',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span
          style={{
            fontSize: 13,
            fontWeight: 650,
            lineHeight: 1.5,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {display ?? value}
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.18 }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 18,
            height: 18,
            borderRadius: '50%',
            background: 'var(--spm-chip)',
            color: 'var(--spm-text-50)',
            flexShrink: 0,
          }}
        >
          <ChevronDown size={11} />
        </motion.span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: 'absolute',
              left: 8,
              right: 8,
              bottom: 'calc(100% + 6px)',
              padding: 4,
              borderRadius: 12,
              border: '1px solid var(--spm-border-strong)',
              background: 'var(--spm-option-bg)',
              boxShadow: '0 18px 40px rgba(0, 0, 0, 0.28)',
              zIndex: 40,
              maxHeight: 252,
              overflowY: 'auto',
            }}
          >
            {options.map((opt) => {
              const active = opt === value
              return (
                <button
                  key={opt}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(opt)
                    setOpen(false)
                  }}
                  onMouseEnter={(e) => {
                    if (!active) e.currentTarget.style.background = 'var(--spm-hover)'
                  }}
                  onMouseLeave={(e) => {
                    if (!active) e.currentTarget.style.background = 'transparent'
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    width: '100%',
                    padding: '7px 9px',
                    borderRadius: 8,
                    border: 'none',
                    background: active ? 'var(--spm-chip)' : 'transparent',
                    color: active ? 'var(--spm-text)' : 'var(--spm-text-60)',
                    fontSize: 12.5,
                    fontWeight: active ? 650 : 500,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span>{opt}</span>
                  {active && <Check size={13} style={{ color: '#ffffff', flexShrink: 0 }} />}
                </button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

/** 集数 / 每集时长：点击展开拉动槽，可选「不限定」 */
function SliderCard({
  icon,
  label,
  display,
  min,
  max,
  value,
  unit,
  unlimited = false,
  onChange,
  onToggleUnlimited,
}: {
  icon: ReactNode
  label: string
  display: string
  min: number
  max: number
  value: number
  unit: string
  unlimited?: boolean
  onChange: (n: number) => void
  onToggleUnlimited?: () => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <motion.div
      ref={rootRef}
      whileHover={{ borderColor: 'var(--spm-border-strong)' }}
      transition={{ duration: 0.18 }}
      style={{
        position: 'relative',
        border: '1px solid var(--spm-border)',
        borderRadius: 13,
        background: 'var(--spm-panel)',
        padding: '9px 11px',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        minWidth: 0,
        zIndex: open ? 30 : 'auto',
        boxShadow: open ? '0 14px 34px rgba(0, 0, 0, 0.18)' : 'none',
        transition: 'box-shadow 0.18s ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <span
          style={{
            width: 20,
            height: 20,
            borderRadius: 7,
            background: 'rgba(255,255,255,0.09)',
            color: 'rgba(255,255,255,0.88)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {icon}
        </span>
        <span style={{ fontSize: 10.5, letterSpacing: 0.2, color: 'var(--spm-text-40)' }}>{label}</span>
      </div>

      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={(e) => {
          if (!open) e.currentTarget.style.background = 'var(--spm-hover)'
        }}
        onMouseLeave={(e) => {
          if (!open) e.currentTarget.style.background = 'transparent'
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          margin: '0 -5px',
          padding: '3px 5px',
          width: 'calc(100% + 10px)',
          borderRadius: 8,
          border: 'none',
          background: open ? 'var(--spm-hover)' : 'transparent',
          color: 'var(--spm-text)',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span
          style={{
            fontSize: 13,
            fontWeight: 650,
            lineHeight: 1.5,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {display}
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.18 }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 18,
            height: 18,
            borderRadius: '50%',
            background: 'var(--spm-chip)',
            color: 'var(--spm-text-50)',
            flexShrink: 0,
          }}
        >
          <ChevronDown size={11} />
        </motion.span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: 'absolute',
              left: 8,
              right: 8,
              bottom: 'calc(100% + 6px)',
              padding: '12px 12px 10px',
              borderRadius: 12,
              border: '1px solid var(--spm-border-strong)',
              background: 'var(--spm-option-bg)',
              boxShadow: '0 18px 40px rgba(0, 0, 0, 0.28)',
              zIndex: 40,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 9, color: 'var(--spm-text)' }}>
              {unlimited ? '不限定' : `${value} ${unit}`}
            </div>
            <input
              type="range"
              min={min}
              max={max}
              value={value}
              disabled={unlimited}
              onChange={(e) => onChange(Number(e.target.value))}
              style={{
                width: '100%',
                accentColor: '#ffffff',
                cursor: unlimited ? 'default' : 'pointer',
                opacity: unlimited ? 0.35 : 1,
              }}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 10,
                color: 'var(--spm-text-30)',
                marginTop: 2,
              }}
            >
              <span>
                {min} {unit}
              </span>
              <span>
                {max} {unit}
              </span>
            </div>
            {onToggleUnlimited && (
              <button
                type="button"
                onClick={onToggleUnlimited}
                style={{
                  marginTop: 9,
                  width: '100%',
                  height: 30,
                  borderRadius: 9,
                  border: `1px solid ${unlimited ? 'rgba(255,255,255,0.68)' : 'var(--spm-border)'}`,
                  background: unlimited ? 'rgba(255,255,255,0.14)' : 'var(--spm-chip)',
                  color: unlimited ? '#ffffff' : 'var(--spm-text-60)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                不限定
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
