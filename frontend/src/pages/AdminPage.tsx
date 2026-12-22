import { useSearchParams } from 'react-router-dom'
import {
  Users, BookOpen, LayoutGrid, ClipboardCheck, UserCog, SlidersHorizontal, Inbox, Eye,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { DashboardTab } from './admin/DashboardTab'
import { ClassesTab } from './admin/ClassesTab'
import { LedgerTab } from './admin/LedgerTab'
import { ApprovalTab } from './admin/ApprovalTab'
import { UsersTab } from './admin/UsersTab'
import { SystemConfigTab } from './admin/SystemConfigTab'
import { BetaRequestsTab } from './admin/BetaRequestsTab'
import { VisitorsTab } from './admin/VisitorsTab'

export type TabKey = 'dashboard' | 'approval' | 'classes' | 'users' | 'beta' | 'visitors' | 'ledger' | 'system'

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'dashboard', label: '总览', icon: <LayoutGrid size={14} /> },
  { key: 'approval', label: '审批管理', icon: <ClipboardCheck size={14} /> },
  { key: 'classes', label: '班级管理', icon: <Users size={14} /> },
  { key: 'users', label: '用户管理', icon: <UserCog size={14} /> },
  { key: 'beta', label: '内测申请', icon: <Inbox size={14} /> },
  { key: 'visitors', label: '访客记录', icon: <Eye size={14} /> },
  { key: 'ledger', label: '资金流水', icon: <BookOpen size={14} /> },
  { key: 'system', label: '系统配置', icon: <SlidersHorizontal size={14} /> },
]

/** 仅平台控制台（管理员）可见的页签 */
const CONSOLE_ONLY: TabKey[] = ['users', 'beta', 'visitors', 'system']

export default function AdminPage({ plane }: { plane: 'teach' | 'console' }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const basePath = plane === 'console' ? '/console' : '/teach'
  // 用户管理、系统配置仅平台控制台（管理员）可见
  const visibleTabs = TABS.filter((t) => plane === 'console' || !CONSOLE_ONLY.includes(t.key))
  const tabParam = searchParams.get('tab') as TabKey | null
  const activeTab: TabKey = visibleTabs.some((t) => t.key === tabParam) ? tabParam! : 'dashboard'

  const switchTab = (tab: TabKey) => {
    setSearchParams(tab === 'dashboard' ? {} : { tab }, { replace: true })
  }

  const title = plane === 'console' ? '平台控制台' : '教学工作台'
  const subtitle = plane === 'console' ? '班级与课时 / 用户 / 资金流水 / 系统配置' : '审批 / 班级与课时 / 资金流水'

  return (
    <div style={{ position: 'relative', height: '100%', overflow: 'auto' }}>
      <div style={{ position: 'relative', zIndex: 1, padding: 24, minHeight: '100%' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 24, marginBottom: 0 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.03em' }}>
            {title}
          </h1>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {subtitle}
          </div>
        </div>

        <div style={{ height: 1, background: 'var(--border-subtle)', margin: '20px 0' }} />

        {/* Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 2,
            padding: 3,
            background: 'rgba(0,0,0,0.055)',
            borderRadius: 9999,
            width: 'fit-content',
            position: 'relative',
            flexWrap: 'wrap',
          }}
        >
          {visibleTabs.map((tab) => {
            const active = activeTab === tab.key
            return (
              <button
                key={tab.key}
                onClick={() => switchTab(tab.key)}
                style={{
                  position: 'relative',
                  border: 'none',
                  background: 'transparent',
                  padding: '6px 16px',
                  borderRadius: 9999,
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  zIndex: 1,
                  transition: 'color 180ms ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {active && (
                  <motion.span
                    layoutId="admin-seg"
                    transition={{ type: 'spring', damping: 32, stiffness: 420, mass: 0.9 }}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'var(--bg-card)',
                      borderRadius: 9999,
                      boxShadow: '0 1px 3px rgba(0,0,0,0.12), 0 0 0 0.5px rgba(0,0,0,0.04)',
                      zIndex: -1,
                    }}
                  />
                )}
                {tab.icon}
                {tab.label}
              </button>
            )
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            style={{ marginTop: 24 }}
          >
            {activeTab === 'dashboard' && <DashboardTab basePath={basePath} />}
            {activeTab === 'approval' && <ApprovalTab />}
            {activeTab === 'classes' && <ClassesTab />}
            {activeTab === 'users' && plane === 'console' && <UsersTab />}
            {activeTab === 'beta' && plane === 'console' && <BetaRequestsTab />}
            {activeTab === 'visitors' && plane === 'console' && <VisitorsTab />}
            {activeTab === 'ledger' && <LedgerTab />}
            {activeTab === 'system' && plane === 'console' && <SystemConfigTab />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
