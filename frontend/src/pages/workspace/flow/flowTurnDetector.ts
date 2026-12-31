/**
 * AI-Native 语音轮次辅助工具（已移除全部业务同音补丁、悬垂子句正则与投机匹配器）：
 * 仅保留极简填充词过滤、显式停止词检测与 ASR 领域热词构建。
 */

export function normalizeTranscript(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/[，。！？、,.!?;；:：~～…·"'“”‘’()（）\[\]【】\s]+/g, '')
    .toLowerCase()
}

// 仅过滤纯无意义气声/咳嗽/单音犹豫词；严禁吞掉「这个/那个/然后呢/嗯/嗯嗯/嗯哼/就是」等指代或肯定应答
const FILLER_SET = new Set([
  '啊', '啊啊', '呃', '额', '哦', '哦哦', '噢', '哎', '哎呀',
  '嘶', '咳', '啧', '哈', '哈哈', '哼', '嘿', '就是说',
  'uh', 'um', 'er', 'ah', 'oh', 'hm', 'hmm',
])

export function isFillerOnly(raw: string): boolean {
  const c = normalizeTranscript(raw)
  if (!c) return true
  if (FILLER_SET.has(c)) return true
  if (/^(啊|呃|额|哦|噢|哈|哎|嘶|咳|啧)+$/.test(c)) return true
  return false
}

const ABORT_COMMAND_SET = new Set([
  '停', '停下', '停一下', '停止', '别动', '取消执行', '算了别弄了', 'stop', 'abort',
])

/**
 * 仅在存在在途执行或待确认态时作为显式打断词；
 * 传入 hasInterruptibleWork=false 时直接放行（避免空闲态播控“停/停下”或创作对白被误杀）。
 */
export function isAbortCommand(raw: string, hasInterruptibleWork?: boolean): boolean {
  if (hasInterruptibleWork === false) return false
  return ABORT_COMMAND_SET.has(normalizeTranscript(raw))
}

const CORE_HOTWORDS = [
  '画布', '节点', '图像节点', '视频节点', '图像处理', '视频处理', '语音节点', '文本卡', '分镜', '剧本', '展板',
  '清空画布', '清空', '删除', '全选', '运行', '分组', '编组', '解散分组',
  '提示词', '连线', '连接', '断开', '复制', '接入点', '槽位', '端口',
  '首帧', '尾帧', '参考图', '底图', '源视频', '参考视频', '参考音频',
  '竖屏', '横屏', '分辨率', '撤销', '重做', '全览', '聚焦', '放大', '缩小', '标记', '确认', '取消',
  '灵感图', '剪辑台', '局部编辑', '涂抹蒙版', '扩图', '超分', '调色', '重打光', '口型同步',
  '即梦', '海螺', '通义万相', '豆包', 'Seedance 2.5', 'Seedream 5.5', 'MiniMax H3', 'HappyWan', '万相3.0', 'Qwen-Image',
]

const GENERIC_TITLES = new Set([
  '图像生成', '视频生成', '图像处理', '视频处理', '语音合成', '新建节点', '未命名', 'AGENTS.md',
])

export function buildAsrHotwordCorpus(nodeTitles: string[], materialTitles: string[]): string {
  const terms: string[] = [...CORE_HOTWORDS]
  const seen = new Set<string>(CORE_HOTWORDS)
  let addedProject = 0
  for (const raw of [...nodeTitles, ...materialTitles]) {
    if (addedProject >= 20) break
    const t = (raw || '').trim().replace(/\s+/g, '')
    if (!t || t.length < 2 || t.length > 16 || GENERIC_TITLES.has(t) || seen.has(t)) continue
    seen.add(t)
    terms.push(t)
    addedProject++
  }
  // 按整词预算拼装，避免 .slice(0, 420) 在多字节点标题中间腰斩
  const out: string[] = []
  let totalLen = 0
  for (const term of terms) {
    const addLen = out.length === 0 ? term.length : term.length + 1
    if (totalLen + addLen > 420) break
    out.push(term)
    totalLen += addLen
  }
  return out.join(' ')
}
