import type { ReactNode } from 'react'
import { feedback, FeedbackHost } from './ui/feedback'

/* ============================================================
   Toast 兼容层
   平台统一反馈已迁移到 components/ui/feedback：
     - feedback.success / error / info / warning / confirm / prompt
     - useToast() 仍保留旧接口，内部直连全局反馈系统
   ============================================================ */

interface ToastContextValue {
  success: (msg: string) => void
  error: (msg: string) => void
  info: (msg: string) => void
}

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <FeedbackHost />
    </>
  )
}

export function useToast(): ToastContextValue {
  return { success: feedback.success, error: feedback.error, info: feedback.info }
}
