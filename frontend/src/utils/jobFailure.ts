export type GenFailKind =
  | 'TOKEN_INSUFFICIENT'
  | 'BAD_REFERENCE'
  | 'CONTENT_REJECTED'
  | 'INVALID_PARAM'
  | 'MODEL_UNAVAILABLE'
  | 'PLATFORM_UNAVAILABLE'
  | 'UNKNOWN'

/**
 * 生成失败类型的中文名。
 *
 * 后端 JobFailureKind 会随任务下发 failureKind / failureLabel，正常情况下优先用后端值；
 * 这里只做两件事：给类型名提供本地副本（旧后端也能显示），以及接口缺字段时兜底分类。
 */
export const FAIL_LABEL: Record<GenFailKind, string> = {
  TOKEN_INSUFFICIENT: '积分不足',
  BAD_REFERENCE: '参考素材不合格',
  CONTENT_REJECTED: '内容审核未通过',
  INVALID_PARAM: '参数超出范围',
  MODEL_UNAVAILABLE: '模型不可用',
  PLATFORM_UNAVAILABLE: '平台暂时不可用',
  UNKNOWN: '生成失败',
}

/**
 * 兜底分类，规则与后端 JobFailureTranslator 保持一致（顺序敏感）。
 * 后端已下发 failureKind 时不要调用它，避免两边判断出现分歧。
 */
export function classifyJobError(error?: string | null): GenFailKind {
  const text = error || ''
  if (!text) return 'UNKNOWN'
  if (/model_disabled|模型已暂停服务/i.test(text)) return 'MODEL_UNAVAILABLE'
  if (/积分余额不足|insufficient_token/i.test(text)) return 'TOKEN_INSUFFICIENT'
  // 供应商的「积分不足」是平台账户余额，不是学生的平台积分，归平台故障
  if (/空间已满|226639|accountoverdue|欠费|interrupted by process restart|doctype html|上传到 zealman|生成超时|限流|积分不足/i.test(text)) {
    return 'PLATFORM_UNAVAILABLE'
  }
  if (/内容审查|内容审核|审核未通过|未通过平台|blocked|违规|敏感|sensitive|violation|policy/i.test(text)) {
    return 'CONTENT_REJECTED'
  }
  if (/参考图|参考素材|referenceimage|unsupportedimageformat|无法识别|文件可能损坏|params \[height|params \[width|宽高比|像素/i.test(text)) {
    return 'BAD_REFERENCE'
  }
  if (/params \[|参数|should be in|duration|resolution/i.test(text)) return 'INVALID_PARAM'
  if (/model must be/i.test(text)) return 'MODEL_UNAVAILABLE'
  return 'UNKNOWN'
}

/** 统一取展示用类型名：后端 label 优先，缺失时本地兜底 */
export function failLabel(kind?: string | null, label?: string | null, error?: string | null): string {
  if (label) return label
  if (kind && kind in FAIL_LABEL) return FAIL_LABEL[kind as GenFailKind]
  return FAIL_LABEL[classifyJobError(error)]
}
