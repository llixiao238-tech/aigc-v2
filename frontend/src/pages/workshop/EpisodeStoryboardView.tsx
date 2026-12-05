import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, Film } from 'lucide-react'
import { api } from '../../api/client'
import './episode-storyboard.css'

interface StoryboardShot {
  id: number
  sortOrder: number
  title?: string | null
  description?: string | null
  action?: string | null
  status: string
  shotSize?: string | null
  cameraAngle?: string | null
  cameraMove?: string | null
  dialogue?: string | null
  narration?: string | null
  durationSec?: number | null
}

interface ScriptItem {
  id: number
  title?: string | null
  content?: string | null
}

export interface EpisodeStoryboardViewProps {
  shots: StoryboardShot[]
  projectId?: string | number
  scriptId?: number
  episodeNo?: number
  episodeName?: string
}

const STATUS_DOT: Record<string, string> = {
  DRAFT: 'var(--text-muted, #9ca3af)',
  READY: '#38bdf8',
  GENERATING: '#f59e0b',
  COMPLETED: '#a78bfa',
}

export default function EpisodeStoryboardView({
  shots,
  projectId,
  scriptId,
  episodeNo,
  episodeName,
}: EpisodeStoryboardViewProps) {
  const sortedShots = useMemo(
    () => [...shots].sort((a, b) => a.sortOrder - b.sortOrder),
    [shots],
  )

  const { data: script } = useQuery({
    queryKey: ['storyboard-script', scriptId],
    enabled: !!scriptId,
    staleTime: 60_000,
    queryFn: () => api<ScriptItem>('/api/workshop/scripts/' + scriptId),
  })

  /* 分集未绑定剧本时，按「第 N 集」在项目剧本里兜底匹配，保证编排页始终有正文可读 */
  const { data: projectScripts } = useQuery({
    queryKey: ['storyboard-project-scripts', projectId],
    enabled: !scriptId && !!projectId,
    staleTime: 60_000,
    queryFn: () => api<ScriptItem[]>('/api/workshop/projects/' + projectId + '/scripts'),
  })

  const fallbackScript = useMemo(() => {
    const list = projectScripts || []
    if (!list.length) return null
    if (episodeNo) {
      const matched = list.find((s) => (s.title || '').includes(`第${episodeNo}集`))
      if (matched) return matched
    }
    return list[list.length - 1]
  }, [projectScripts, episodeNo])

  const content = (script?.content || fallbackScript?.content || '').trim()
  const charCount = content.replace(/\s/g, '').length

  const totalSec = sortedShots.reduce((acc, s) => acc + (s.durationSec || 0), 0)

  return (
    <div className="sb-view">
      <section className="sb-script">
        <header className="sb-panel-head">
          <BookOpen size={14} />
          <span className="sb-panel-title">剧本正文</span>
          {episodeNo ? <span className="sb-chip">第 {String(episodeNo).padStart(2, '0')} 集</span> : null}
          <span className="sb-chip muted">只读</span>
          <span className="sb-meta">{charCount} 字</span>
        </header>
        <div className="sb-script-body">
          {content ? (
            <div className="sb-script-text">{content}</div>
          ) : (
            <div className="sb-empty">
              <BookOpen size={18} />
              <span>{episodeName ? `「${episodeName}」暂无可读剧本正文` : '暂无可读剧本正文'}</span>
            </div>
          )}
        </div>
      </section>

      <section className="sb-list">
        <header className="sb-panel-head">
          <Film size={14} />
          <span className="sb-panel-title">镜头列表</span>
          <span className="sb-meta">
            {sortedShots.length} 镜，{Math.round(totalSec)} 秒
          </span>
        </header>

        <div className="sb-rows">
          <div className="sb-row sb-row-head">
            <span>编号</span>
            <span>场景</span>
            <span>镜头内容</span>
            <span className="sb-col-dialogue">对白</span>
            <span className="sb-col-duration">时长</span>
          </div>

          {sortedShots.map((shot, index) => {
            const tags = [shot.shotSize, shot.cameraAngle, shot.cameraMove].filter(Boolean)
            const body = shot.description || shot.action || ''
            const dialogue = shot.dialogue || shot.narration || ''
            return (
              <div className="sb-row" key={shot.id}>
                <span className="sb-no">
                  <i
                    className="sb-dot"
                    style={{ background: STATUS_DOT[shot.status] || STATUS_DOT.DRAFT }}
                  />
                  {String(index + 1).padStart(2, '0')}
                </span>

                <div className="sb-scene">
                  <div className="sb-scene-title">{shot.title || `分镜 ${index + 1}`}</div>
                </div>

                <div className="sb-content">
                  {tags.length > 0 && (
                    <div className="sb-tags">
                      {tags.map((tag) => (
                        <span className="sb-tag" key={tag}>
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className={'sb-desc' + (body ? '' : ' empty')}>{body || '暂无镜头描述'}</div>
                </div>

                <div className={'sb-dialogue sb-col-dialogue' + (dialogue ? '' : ' empty')}>
                  {dialogue || '—'}
                </div>

                <div className="sb-duration sb-col-duration">
                  {shot.durationSec ? `${shot.durationSec.toFixed(1)}s` : '—'}
                </div>
              </div>
            )
          })}

          {sortedShots.length === 0 && (
            <div className="sb-empty" style={{ padding: '60px 20px' }}>
              <Film size={18} />
              <span>本集暂无分镜</span>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
