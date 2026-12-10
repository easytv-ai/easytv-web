import { viralClarity, viralRatio } from '~/utils/canvas-viral'
import type { ViralPlan } from '~/utils/canvas-viral'

/** 输入框里正在输入的 @ 引用或 / 技能 */
export type ComposerTrigger = {
  kind: 'at' | 'slash'
  query: string
  start: number
  end: number
}

export type ChatCreateMode = 'agent' | 'video' | 'image'
export type ChatCreatePace = 'fast' | 'quality' | 'manual'
export type ChatCreateRatio = 'auto' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | '21:9'

export const CHAT_CREATE_RATIOS: ChatCreateRatio[] = ['auto', '16:9', '4:3', '1:1', '3:4', '9:16', '21:9']

/** 光标前若是 @ 或 / 开头的一段，就打开对应菜单。中间已有空格则不算 */
export function composerTrigger(text: string, caret: number): ComposerTrigger | null {
  const end = Math.max(0, Math.min(text.length, caret))
  const before = text.slice(0, end)
  const match = before.match(/(^|[\s\n])([@/])([^\s@/]*)$/)
  if (!match)
    return null
  const query = match[3] || ''
  return {
    kind: match[2] === '@' ? 'at' : 'slash',
    query,
    start: before.length - query.length - 1,
    end,
  }
}

export function replaceComposerToken(text: string, trigger: ComposerTrigger, insert: string) {
  return `${text.slice(0, trigger.start)}${insert}${text.slice(trigger.end)}`
}

export type ViralChatStatus = 'analyzed' | 'noted' | 'submitted' | 'need-video' | 'failed'

export type ViralChatOutcome = {
  status: ViralChatStatus
  title?: string
  ratio?: string
  clarity?: string
  shotCount?: number
  duration?: number
  shots?: { start: number, end: number, text: string }[]
  roles?: string[]
  scenes?: string[]
  elements?: string[]
  extra?: string
  /** 成片要的画幅和清晰度，不是原片自己的尺寸 */
  outputRatio?: string
  outputClarity?: string
  nodeId?: string
}

export type ViralIntake = {
  replace: string
  ratio: string
  clarity: string
}

export function emptyViralIntake(): ViralIntake {
  return { replace: '', ratio: '', clarity: '' }
}

/** 去掉气泡开头的「[参考素材：…]」，剩下的才是用户这句话 */
export function viralUserBody(text: string) {
  return text.replace(/^\[[^\]]{0,120}\]\s*/g, '').trim()
}

export function viralSpecOf(text: string) {
  const ratio = text.match(/21:9|16:9|9:16|4:3|3:4|1:1/)?.[0]
    || (/横屏/.test(text) ? '16:9' : '')
    || (/竖屏/.test(text) ? '9:16' : '')
    || ''
  const clarity = text.match(/4k|2k|1080p|720p|480p/i)?.[0].toLowerCase() || ''
  return { ratio, clarity }
}

function viralSpecOnly(text: string) {
  const stripped = text
    .replace(/21:9|16:9|9:16|4:3|3:4|1:1/g, '')
    .replace(/4k|2k|1080p|720p|480p/gi, '')
    .replace(/横屏|竖屏|推荐|清晰度|比例|画幅|[A-Da-d][.、．]/g, '')
    .replace(/[\s。，,．.、！!？?]/g, '')
  return !stripped
}

/** 助手那句问的是哪一项。靠固定说法认，不靠整句相等 */
export function viralAskKind(text: string): 'replace' | 'ratio' | 'clarity' | null {
  if (text.includes('你想把这段视频里的什么'))
    return 'replace'
  if (text.includes('复刻后的视频比例'))
    return 'ratio'
  if (text.includes('清晰度选哪个'))
    return 'clarity'
  return null
}

export function applyViralUtterance(intake: ViralIntake, text: string, expecting: 'replace' | 'ratio' | 'clarity' | null): ViralIntake {
  const body = viralUserBody(text)
  if (!body)
    return intake
  const spec = viralSpecOf(body)
  const next = { ...intake }
  if (spec.ratio)
    next.ratio = spec.ratio
  if (spec.clarity)
    next.clarity = spec.clarity
  const replaceLike = /换|替换|改成|变成|其余不动|不要动/.test(body)
  if (!viralSpecOnly(body) && (expecting === 'replace' || replaceLike))
    next.replace = body.slice(0, 300)
  return next
}

export function foldViralIntake(turns: { role: string, text: string }[]): ViralIntake {
  let intake = emptyViralIntake()
  let expecting: 'replace' | 'ratio' | 'clarity' | null = null
  for (const turn of turns) {
    if (turn.role === 'assistant') {
      expecting = viralAskKind(turn.text || '')
      continue
    }
    if (turn.role !== 'user')
      continue
    intake = applyViralUtterance(intake, turn.text || '', expecting)
    expecting = null
  }
  return intake
}

/** 替换、画幅、清晰度缺哪项就问哪项。齐了返回空 */
export function nextViralAsk(intake: ViralIntake): 'replace' | 'ratio' | 'clarity' | null {
  if (!intake.replace)
    return 'replace'
  if (!intake.ratio)
    return 'ratio'
  if (!intake.clarity)
    return 'clarity'
  return null
}

export function viralDirection(intake: ViralIntake) {
  return [
    intake.replace ? `替换要求：${intake.replace}` : '',
    intake.ratio ? `成片画幅 ${intake.ratio}` : '',
    intake.clarity ? `成片清晰度 ${intake.clarity}` : '',
  ].filter(Boolean).join('。').slice(0, 300)
}

export function viralAskText(kind: 'replace' | 'ratio' | 'clarity', t: Translate) {
  if (kind === 'replace') {
    return t('我先把替换要求、画幅和清晰度问齐，再开始拉片。\n\n你想把这段视频里的什么，替换成什么？例如把「咖啡杯」换成「我们的矿泉水瓶」，或把「男主角」换成「一只柴犬」。音乐和环境音没特别说，就按原片保留。')
  }
  if (kind === 'ratio')
    return t('复刻后的视频比例选哪个？16:9 横屏、9:16 竖屏、1:1、4:3、3:4、21:9。')
  return t('清晰度选哪个？720p（推荐）、1080p、480p。')
}

export function viralUtteranceMatters(text: string) {
  const body = viralUserBody(text)
  if (!body)
    return false
  if (/开始生成|按分镜生成|开始复刻|直接生成|出片吧/.test(body))
    return true
  if (/换|替换|改成|变成|其余不动|不要动/.test(body))
    return true
  const spec = viralSpecOf(body)
  return Boolean(spec.ratio || spec.clarity)
}

export function viralOutcomeFromPlan(status: ViralChatStatus, plan: ViralPlan | null | undefined, title = '', extra = ''): ViralChatOutcome {
  if ((status !== 'analyzed' && status !== 'noted') || !plan)
    return { status }
  const names = (kind: ViralPlan['entities'][number]['kind']) =>
    plan.entities.filter(item => item.kind === kind).map(item => item.name.trim()).filter(Boolean)
  return {
    status,
    title: title.trim(),
    ratio: viralRatio(plan.width, plan.height),
    clarity: viralClarity(plan.width, plan.height),
    shotCount: plan.shots.length,
    duration: plan.duration > 0 ? Math.round(plan.duration * 10) / 10 : undefined,
    shots: plan.shots.slice(0, 8).map(shot => ({
      start: shot.start,
      end: shot.end,
      text: shot.text.trim(),
    })).filter(shot => shot.text),
    roles: names('role'),
    scenes: names('scene'),
    elements: names('element'),
    extra: (plan.extra || extra).trim(),
  }
}

type Translate = (key: string, vars?: Record<string, string | number>) => string

/** 拉片之后的回复：先说画布上已经有什么，再列出能改的点，等用户说开始生成 */
export function formatViralChatReply(result: ViralChatOutcome, t: Translate) {
  if (result.status === 'need-video')
    return t('请先附上一条参考视频，或在画布上选中一条视频。')
  if (result.status === 'failed')
    return t('这次没能拉片。可以在视频节点上再点一次爆款复刻。')
  if (result.status === 'submitted')
    return t('开始按分镜出视频。确认积分后，每个镜头会单独一条。')
  const title = result.title?.trim() || t('参考视频')
  const source = [result.ratio, result.clarity].filter(Boolean).join(' / ')
  const output = [result.outputRatio, result.outputClarity].filter(Boolean).join('、')
  const replace = [...(result.roles || []), ...(result.scenes || []), ...(result.elements || [])].slice(0, 6)
  const lines = [
    t('原片「{title}」已经拉完{source}{count}。', {
      title,
      source: source ? t('（原片 {spec}）', { spec: source }) : '',
      count: result.shotCount ? t('，{n} 个镜头', { n: result.shotCount }) : '',
    }),
  ]
  if (output)
    lines.push(t('成片按 {spec}。', { spec: output }))
  if (result.extra?.trim())
    lines.push(result.extra.trim())
  const shotLines = (result.shots || []).map((shot, index) => {
    const span = `${shot.start}–${shot.end}s`
    return t('镜头 {i}｜{span}\n{text}', { i: index + 1, span, text: shot.text })
  })
  if (shotLines.length)
    lines.push(shotLines.join('\n\n'))
  else if (result.shotCount)
    lines.push(t('已拆成 {n} 个镜头。', { n: result.shotCount }))
  if (replace.length)
    lines.push(t('画面里可换的还有：{names}。', { names: replace.join('、') }))
  lines.push(t('确认后说「开始生成」我就按这些镜头出片。要改动作、神态或画面里的文字，直接说。'))
  return lines.join('\n\n')
}

/** 首页「对话创作」交给导演的补充说明。不写进用户看见的那一句 */
export function entryCreateNote(input: { mode: ChatCreateMode, pace: ChatCreatePace, ratio: ChatCreateRatio, model?: string }) {
  const lines: string[] = []
  if (input.mode === 'video')
    lines.push('【创作模式】只做一条视频，不要拆成整部短片。')
  else if (input.mode === 'image')
    lines.push('【创作模式】只做一张图片，不要拆成整部短片。')
  if (input.pace === 'fast')
    lines.push('【偏好】速度优先，模型选生成更快、更省的那档。')
  else if (input.pace === 'quality')
    lines.push('【偏好】质量优先，模型选画质更好的那档。')
  if (input.model)
    lines.push(`【模型】请用 ${input.model}。`)
  if (input.ratio !== 'auto')
    lines.push(`【画幅】${input.ratio}`)
  return lines.join('\n')
}

/** 快速取单价更低的已定价模型，质量取单价更高的。没有定价就返回空 */
export function pickPaceModel(models: Array<{ model: string, type: string, points_per_unit: number, priced: boolean }>, type: 'video' | 'image', pace: 'fast' | 'quality') {
  const list = models.filter(item => item.type === type && item.priced && item.points_per_unit > 0)
  if (!list.length)
    return ''
  const sorted = [...list].sort((a, b) => a.points_per_unit - b.points_per_unit)
  return pace === 'quality' ? sorted[sorted.length - 1]!.model : sorted[0]!.model
}
