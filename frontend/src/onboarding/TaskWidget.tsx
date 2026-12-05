import { Check, ChevronDown, Minus, Sparkles } from 'lucide-react'
import { useOnboarding } from './OnboardingProvider'

function Ring({ done, total, size = 38 }: { done: number; total: number; size?: number }) {
  const stroke = 3
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const ratio = total > 0 ? done / total : 0
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--ob-accent)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${circumference * ratio} ${circumference}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray .5s cubic-bezier(.22,1,.36,1)' }}
      />
    </svg>
  )
}

export default function TaskWidget() {
  const { progress, steps, statusOf, collapsed, setCollapsed, openStep, current } = useOnboarding()

  if (!progress || progress.done >= progress.total) return null
  // 引导进行中时把清单压暗，避免和气泡抢注意力
  const dimmed = Boolean(current)

  if (collapsed) {
    return (
      <button
        type="button"
        className={`ob-pill${dimmed ? ' is-dimmed' : ''}`}
        onClick={() => setCollapsed(false)}
        aria-label={`新手任务，已完成 ${progress.done} / ${progress.total}`}
      >
        <Ring done={progress.done} total={progress.total} size={24} />
        <span className="ob-pill-text">{progress.done}/{progress.total}</span>
      </button>
    )
  }

  return (
    <aside className={`ob-widget${dimmed ? ' is-dimmed' : ''}`} aria-label="新手任务清单">
      <header className="ob-widget-head">
        <div className="ob-widget-title">
          <Sparkles size={14} strokeWidth={2.2} />
          <span>启程</span>
          <span className="ob-widget-count">{progress.done}/{progress.total}</span>
        </div>
        <button
          type="button"
          className="ob-icon-btn"
          onClick={() => setCollapsed(true)}
          aria-label="收起新手任务"
        >
          <ChevronDown size={15} />
        </button>
      </header>

      <div className="ob-widget-sub">做出你的第一集，五步闭环</div>

      <ol className="ob-step-list">
        {steps.map((step, index) => {
          const status = statusOf(step.key)
          const active = status === 'PENDING' && !dimmed
          return (
            <li key={step.key} className={`ob-step ${status.toLowerCase()}${active ? ' is-active' : ''}`}>
              <button
                type="button"
                className="ob-step-btn"
                onClick={() => status === 'PENDING' && openStep(step.key)}
                disabled={status !== 'PENDING'}
              >
                <span className="ob-step-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="ob-step-body">
                  <span className="ob-step-title">{step.title}</span>
                  {active && <span className="ob-step-desc">{step.desc}</span>}
                </span>
                <span className="ob-step-mark" aria-hidden="true">
                  {status === 'DONE' ? <Check size={13} strokeWidth={2.6} /> : status === 'SKIPPED' ? <Minus size={13} /> : null}
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      <footer className="ob-widget-foot">
        <button type="button" className="ob-link" onClick={() => setCollapsed(true)}>
          稍后再说
        </button>
      </footer>
    </aside>
  )
}
