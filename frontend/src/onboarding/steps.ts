export type OnboardingRole = 'CREATOR' | 'TEACHER'
export type StepStatus = 'DONE' | 'SKIPPED' | 'PENDING'

export interface OnboardingStep {
  key: string
  /** 步骤标题，动词开头 */
  title: string
  /** 一句话说明，讲清「为什么」而不是复述按钮 */
  desc: string
  /** 匹配的路由，决定什么时候可以引导 */
  route: RegExp
  /** 页面上的高亮目标；找不到时降级为居中气泡 */
  selector?: string
}

export const CREATOR_STEPS: OnboardingStep[] = [
  {
    key: 'create_project',
    title: '立一个项目',
    desc: '片名、画幅、集数定下来，后面的剧本、分镜、素材都会挂在这个项目下。',
    route: /^\/workshop\/?$/,
    selector: '[data-tour="create-project"]',
  },
  {
    key: 'outline',
    title: '先让 AI 写大纲',
    desc: '把故事想法说清楚，AI 会给出剧情大纲和分集梗概，你可以直接改。',
    route: /^\/workshop\/\d+\/?$/,
    selector: '[data-tour="outline-generate"]',
  },
  {
    key: 'script',
    title: '生成第一集剧本',
    desc: '大纲满意后，用剧本创作台把它展开成可拍摄的正文。',
    route: /^\/workshop\/\d+\/?$/,
    selector: '[data-tour="script-agent"]',
  },
  {
    key: 'split_shots',
    title: 'AI 拆分镜',
    desc: '把剧本正文拆成一条条分镜。列表顶部按钮和画布右键文本节点，是同一个功能。',
    route: /^\/workshop\/\d+\/episodes\/\d+\/?$/,
    selector: '[data-tour="split-shots"]',
  },
  {
    key: 'first_video',
    title: '生成第一个视频',
    desc: '选中一条分镜，挑好参考图与时长，就能生成视频；整条链路到此闭环。',
    route: /^\/workshop\/\d+\/episodes\/\d+\/?$/,
    selector: '[data-tour="generate-video"]',
  },
]

export const TEACHER_STEPS: OnboardingStep[] = [
  {
    key: 'create_class',
    title: '建一个班级',
    desc: '班级是学生、课程与作业的容器，先有班级才能批量开通账号。',
    route: /^\/teach\/?$/,
  },
  {
    key: 'add_students',
    title: '批量开通学生账号',
    desc: '把学生名单导入班级，系统会生成可登录的账号与初始密码。',
    route: /^\/teach\/?$/,
  },
  {
    key: 'assign_and_review',
    title: '布置并查看作业',
    desc: '发布一次作业、收到学生提交，你就能在班级里统一查看与评分。',
    route: /^\/teach\/?$/,
  },
]

export function stepsFor(role: OnboardingRole): OnboardingStep[] {
  return role === 'TEACHER' ? TEACHER_STEPS : CREATOR_STEPS
}
