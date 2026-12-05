/* ============================ 管理后台共享类型 ============================ */

export interface ClassGroup {
  id: number
  name: string
  tokenBalance: number
  createdBy: number
  createdAt: string
  updatedAt: string
}

export interface ClassStudent {
  id: number
  classId: number
  studentId: number
  studentName: string
}

export interface Course {
  id: number
  classId: number
  name: string
  description: string | null
  createdBy?: number
  /** 课时总数（列表接口返回） */
  lessonCount?: number
  /** 已发放课时数（列表接口返回） */
  dispatchedCount?: number
  createdAt?: string
  updatedAt?: string
}

export interface UserAccount {
  id: number
  username: string
  role: string
  tokenBalance: number
}

export interface Lesson {
  id: number
  classId: number
  courseId: number
  lessonNo: number
  title: string
  amountPerStudent: number
  status: 'PLANNED' | 'DISPATCHED' | 'SETTLED'
  dispatchedAt: string | null
  dispatchedCount: number
  settledAt?: string | null
  settledAmount?: number
  createdAt: string
}

export interface TransferRecord {
  id: number
  type: TransferType
  classId: number | null
  lessonId: number | null
  userId: number | null
  username: string | null
  amount: number
  note: string | null
  operatorId: number | null
  createdAt: string
}

export type TransferType =
  | 'TRANSFER_OUT'
  | 'RECYCLE_IN'
  | 'LESSON_DISPATCH'
  | 'TEMP_TOKEN_OUT'
  | 'TEMP_TOKEN_RECYCLE'
  | 'REQUEST_GRANT'
  | 'ADMIN_ADJUST'

export const TRANSFER_TYPE_LABELS: Record<TransferType, string> = {
  TRANSFER_OUT: '划拨到班级',
  RECYCLE_IN: '从班级回收',
  LESSON_DISPATCH: '课时发放',
  TEMP_TOKEN_OUT: '临时 Token',
  TEMP_TOKEN_RECYCLE: '临时回收',
  REQUEST_GRANT: '申请发放',
  ADMIN_ADJUST: '管理员调整',
}

export interface ClassStats {
  classId: number
  className: string
  classBalance: number
  studentCount: number
  totalStudentBalance: number
  activeTempTokens: number
  students: StudentDetail[]
  todayConsumed: number
  totalConsumed: number
  dailyTrend: DailyConsumption[]
  sceneBreakdown: SceneConsumption[]
  jobTotal: number
  jobSucceeded: number
  jobFailed: number
  jobRunning: number
}

export interface StudentDetail {
  userId: number
  username: string
  balance: number
  activeTempToken: number
  todayConsumed: number
  recentConsumed: number
}

export interface DailyConsumption {
  date: string
  tokens: number
}

export interface SceneConsumption {
  scene: string
  tokens: number
  count: number
}

/* ============================ 班级作业看板 ============================ */

export type JobStage = 'QUEUED' | 'EXECUTING' | 'DONE' | 'FAILED' | 'CANCELLED'

export type JobErrorLayer = 'PLATFORM' | 'SCHEDULER' | 'PROVIDER' | 'ARTIFACT' | 'OTHER'

export interface ClassJobRow {
  jobId: number
  studentId: number | null
  studentName: string
  type: string | null
  status: 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED'
  stage: JobStage
  shotId: number | null
  shotTitle: string | null
  episodeId: number | null
  episodeName: string | null
  projectId: number | null
  projectName: string | null
  model: string | null
  resolution: string | null
  duration: number | null
  promptBrief: string | null
  submittedAt: string | null
  startedAt: string | null
  finishedAt: string | null
  queueWaitMs: number | null
  execMs: number | null
  retryCount: number | null
  queuePosition: number | null
  platformTokens: number | null
  outputId: number | null
  outputRef: string | null
  outputBytes: number | null
  outputUrl: string | null
  error: string | null
  errorLayer: JobErrorLayer | null
  errorHint: string | null
}

/** 一次课堂提交形成的一批任务 */
export interface ClassJobBatch {
  index: number
  startAt: string | null
  endAt: string | null
  total: number
  succeeded: number
  failed: number
  cancelled: number
  latest: boolean
}

export interface ClassJobBoard {
  classId: number
  className: string
  classBalance: number
  studentCount: number
  maxConcurrent: number
  executing: number
  queued: number
  total: number
  succeeded: number
  failed: number
  cancelled: number
  platformTokens: number
  wallClockMs: number | null
  generatedAt: string
  /** 当前生效范围：batch=单批（默认最近一批） / all=全部历史 */
  scope: 'batch' | 'all'
  /** 当前批次序号（1-based），scope=all 时为 null */
  batchIndex: number | null
  /** 该班全部历史任务数 */
  allTotal: number
  batches: ClassJobBatch[]
  jobs: ClassJobRow[]
}

/* ============================ Helpers ============================ */

export function formatTime(t?: string | null): string {
  if (!t) return '—'
  const d = new Date(t)
  if (isNaN(d.getTime())) return String(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
