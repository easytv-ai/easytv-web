import { viralClarity, viralGenerationPrompt, viralRatio } from '~/utils/canvas-viral'
import type { ViralPlan, ViralShot } from '~/utils/canvas-viral'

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

export type ViralChatStatus = 'analyzed' | 'noted' | 'placed' | 'held' | 'revised' | 'ready' | 'submitted' | 'need-video' | 'failed'

export type ViralChatShot = Pick<ViralShot, 'start' | 'end' | 'text' | 'source' | 'style' | 'size' | 'angle' | 'move' | 'light' | 'sound'>

export type ViralChatOutcome = {
  status: ViralChatStatus
  title?: string
  ratio?: string
  clarity?: string
  shotCount?: number
  duration?: number
  shots?: ViralChatShot[]
  roles?: string[]
  scenes?: string[]
  elements?: string[]
  extra?: string
  /** 成片要的画幅和清晰度，不是原片自己的尺寸 */
  outputRatio?: string
  outputClarity?: string
  nodeId?: string
  /** 已经挂上、还没提交的片段节点名 */
  nodeLabel?: string
  /** 拉片之后用户补的那句调整 */
  adjust?: string
}

export type ViralIntake = {
  replace: string
  ratio: string
  clarity: string
  /** 三项问齐之后的补充，不覆盖最初的替换要求 */
  adjust: string
}

export function emptyViralIntake(): ViralIntake {
  return { replace: '', ratio: '', clarity: '', adjust: '' }
}

/**
 * 去掉气泡开头的「[参考素材：…]」和 @节点「…」引用，剩下的才是用户这句话。
 * 引用已经单独解析过了，留在正文里只会把「替换要求」污染成 `@节点「视频2」 把女主角换成金毛`。
 */
export function viralUserBody(text: string) {
  return stripNodeCites(text.replace(/^\[[^\]]{0,120}\]\s*/g, ''))
}

/** 输入框和 @ 菜单写进去的节点引用。节点角标改名后这里也是同一个字 */
const NODE_CITE_SOURCE = '@节点[「"]([^」"\\n]{1,40})[」"]'

/** 这句话引用了画布上哪些节点（按角标上的名字）。引用只是文本，要用它得先换成节点 */
export function citedNodeNames(text: string) {
  const names: string[] = []
  for (const match of text.matchAll(new RegExp(NODE_CITE_SOURCE, 'g'))) {
    const name = match[1]?.trim()
    if (name && !names.includes(name))
      names.push(name)
  }
  return names
}

/** 去掉节点引用。拉片问卷按「剩下这句在说什么」判断，引用字串不能被当成替换要求 */
export function stripNodeCites(text: string) {
  return text.replace(new RegExp(NODE_CITE_SOURCE, 'g'), ' ').replace(/\s+/g, ' ').trim()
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

function viralIntakeReady(intake: ViralIntake) {
  return Boolean(intake.replace && intake.ratio && intake.clarity)
}

/**
 * 口令在各语种里的说法。界面提示译成了外语，口令也得认外语，不然照着提示说没有反应。
 * 每组第一项是语言包译文里引号中的原话，改译文时这里要跟着改；后面是常见的同义说法。
 */
export const SAY_GENERATE_I18N = [
  '開始生成|按分鏡生成|開始複刻|出片吧',
  'start generating|generate now|go ahead and generate|start the remake|generate from the storyboard',
  'lancer la génération|générer maintenant|lance la génération',
  '生成開始|生成して|生成スタート',
  'начать генерацию|запускай генерацию|генерируй',
  'bắt đầu tạo|tạo ngay|tạo đi',
].join('|')
export const SAY_HOLD_I18N = [
  '先別出片|別出片|先別生成',
  'don[\'’]t generate|do not generate|hold off|not yet',
  'ne pas générer|ne génère pas|pas encore',
  'まだ生成しない|生成しないで|まだ出さない',
  'пока не генерир|не генерируй|не надо генерировать',
  'chưa tạo|đừng tạo|khoan tạo',
].join('|')
/** 「把 A 换成 B」这类替换要求的说法 */
const SAY_REPLACE_I18N = [
  '換|替換|變成|其餘不動|不要動',
  '\\breplace|\\bswap|\\bchange\\b.*\\b(?:to|into)\\b|\\bturn\\b.*\\binto\\b|keep the rest',
  'remplace|à la place|garde le reste',
  '置き換え|差し替え|に変えて|に変更',
  'замени|поменяй|вместо',
  'thay thế|thay bằng|đổi thành|đổi sang|giữ nguyên phần còn lại',
].join('|')
const SAY_GENERATE_RE = new RegExp(SAY_GENERATE_I18N, 'i')
const SAY_HOLD_RE = new RegExp(SAY_HOLD_I18N, 'i')
const SAY_REPLACE_RE = new RegExp(SAY_REPLACE_I18N, 'i')

/** 是不是在提替换要求（把什么换成什么、其余不动） */
function saysReplace(body: string) {
  return /换|替换|改成|变成|其余不动|不要动/.test(body) || SAY_REPLACE_RE.test(body)
}

export function wantsViralGenerate(text: string) {
  const body = viralUserBody(text)
  if (SAY_HOLD_RE.test(body))
    return false
  return /开始生成|按分镜生成|开始复刻|直接生成|出片吧/.test(body) || SAY_GENERATE_RE.test(body)
}

export function wantsViralHold(text: string) {
  const body = viralUserBody(text)
  return /先不生成|先别出片|别出片|不要生成|先别生成|先别出/.test(body) || SAY_HOLD_RE.test(body)
}

/** 拉片结果已经给出之后，把片段挂上画布，但先不出片 */
export function wantsViralGo(text: string) {
  const body = viralUserBody(text)
  if (!body || wantsViralHold(body) || wantsViralGenerate(body))
    return false
  return /直接弄吧|直接弄|就这样|可以了|挂上画布|建节点|弄吧|开始吧/.test(body)
}

/** 这句话本身是不是在要求拉片。没有参考视频时，只有它在要拉片才回「请先附上一条参考视频」 */
export function wantsViralStart(text: string) {
  const body = viralUserBody(text)
  if (!body)
    return false
  if (/拉片|拆解这|拆这条|扒这条/.test(body))
    return true
  if (/复刻|仿|照着/.test(body) && /这条|这个视频|原片|短视频/.test(body))
    return true
  return /爆款/.test(body)
}

/** 这一轮该走哪条路 */
export type ViralRoute = 'viral' | 'ask-video' | 'agent'

export type ViralRouteState = {
  /** 这句本身带着视频：提交框附件，或 @节点 引到了一条视频 */
  hasVideoRef: boolean
  /** 这段对话里已经有一条参考视频（附件、引用、画布选中都算） */
  hasSource: boolean
  /** 替换 / 画幅 / 清晰度已经答了一部分，问卷问到一半。三项都空不算 */
  intakeStarted: boolean
  /** 已经拉过片，分镜写在节点上 */
  planned: boolean
  /** 这句话用 @节点 点了画布上的某个节点。点了名就不要再回「请先附上一条参考视频」 */
  cited?: boolean
}

/** 问卷已经问到一半：至少答过替换、画幅、清晰度里的一项。一项都没有时，下一问还是「替换」，不能当成已经开问 */
export function viralIntakeStarted(intake: ViralIntake) {
  return Boolean(intake.replace || intake.ratio || intake.clarity)
}

/**
 * 技能激活不等于每句话都要拉片。
 * 只有这句话确实在要拉片、并且手边已经有参考视频时，才走本地拉片。
 * 只点名 @节点「视频2」、或在改画布时，交给导演，技能手册跟这句一起发出去。
 * 点了节点却解析不成视频时也交给导演，不要回「请先附上一条参考视频」。
 */
export function viralRoute(text: string, state: ViralRouteState): ViralRoute {
  const body = viralUserBody(text)
  const hasVideo = state.hasVideoRef || state.hasSource
  // 只点了节点、正文被引用剥光：这就是在告诉导演用哪条片子
  if (!body)
    return 'agent'
  // 说的是「节点 / 画布」就是在改图。话里同时在要拉片时不从这里走
  if (/(节点|画布)/.test(body) && !wantsViralStart(text))
    return 'agent'
  if (state.intakeStarted)
    return hasVideo ? 'viral' : 'agent'
  if (state.planned)
    return hasVideo && (viralUtteranceMatters(body) || wantsViralGo(body) || wantsViralHold(body)) ? 'viral' : 'agent'
  if (!wantsViralStart(text))
    return 'agent'
  if (hasVideo)
    return 'viral'
  // 点了名但没解析成视频：画布上下文里还有这条节点，让导演按技能看，别再要一条
  return state.cited ? 'agent' : 'ask-video'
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
  const replaceLike = saysReplace(body)
  if (viralIntakeReady(intake) && !expecting) {
    if (!viralSpecOnly(body) && replaceLike)
      next.adjust = body.slice(0, 300)
    return next
  }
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

/** 写回拉片说明：最初的替换要求还在，后面的补充另起一句 */
export function viralNote(intake: ViralIntake) {
  return [viralDirection(intake), intake.adjust ? `补充：${intake.adjust}` : ''].filter(Boolean).join('。').slice(0, 500)
}

export function viralAskText(kind: 'replace' | 'ratio' | 'clarity', t: Translate) {
  if (kind === 'replace') {
    return t('canvas.chat.askReplaceIntro')
  }
  if (kind === 'ratio')
    return t('canvas.chat.askRatio')
  return t('canvas.chat.askClarity')
}

export function viralUtteranceMatters(text: string) {
  const body = viralUserBody(text)
  if (!body)
    return false
  if (/开始生成|按分镜生成|开始复刻|直接生成|出片吧/.test(body) || SAY_GENERATE_RE.test(body))
    return true
  if (saysReplace(body))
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
      source: shot.source?.trim() || undefined,
      style: shot.style?.trim() || undefined,
      size: shot.size?.trim() || undefined,
      angle: shot.angle?.trim() || undefined,
      move: shot.move?.trim() || undefined,
      light: shot.light?.trim() || undefined,
      sound: shot.sound?.trim() || undefined,
    })).filter(shot => shot.text),
    roles: names('role'),
    scenes: names('scene'),
    elements: names('element'),
    extra: (plan.extra || extra).trim(),
  }
}

type Translate = (key: string, vars?: Record<string, string | number>) => string

function viralSpecLine(result: ViralChatOutcome) {
  const ratio = result.outputRatio || result.ratio || ''
  const clarity = result.outputClarity || result.clarity || ''
  const duration = result.duration ? `${result.duration}s` : ''
  return [duration, ratio, clarity].filter(Boolean).join(' / ')
}

function viralShotLines(shot: ViralChatShot, index: number) {
  const no = String(index + 1).padStart(2, '0')
  const lines = [
    `镜号：Shot-${no}`,
    `时间：${shot.start}s–${shot.end}s`,
    `画面描述：${shot.source || shot.text}`,
  ]
  const fields: Array<[string, string | undefined]> = [
    ['画面风格', shot.style],
    ['景别', shot.size],
    ['摄像机角度', shot.angle],
    ['摄像机运动', shot.move],
    ['光线', shot.light],
    ['声音', shot.sound],
  ]
  for (const [label, value] of fields) {
    if (value?.trim())
      lines.push(`${label}：${value.trim()}`)
  }
  return lines.join('\n')
}

/** 拉片之后的回复。故事板、改写和合并方案只写拉片真正给出的字段 */
export function formatViralChatReply(result: ViralChatOutcome, t: Translate) {
  if (result.status === 'need-video')
    return t('canvas.chat.needRefVideo')
  if (result.status === 'failed')
    return t('canvas.chat.continueFailedHint')
  const spec = viralSpecLine(result)
  if (result.status === 'submitted') {
    return result.nodeLabel
      ? t('canvas.chat.submitClipStart', { label: result.nodeLabel, spec: spec || t('canvas.chat.specFromBreakdown') })
      : t('canvas.chat.startByShots')
  }
  if (result.status === 'placed') {
    return [
      t('canvas.chat.clipNodeBuilt', {
        label: result.nodeLabel || t('canvas.chat.clipA'),
        spec: spec || t('canvas.chat.specFromBreakdown'),
      }),
      t('canvas.chat.startOrHoldHint'),
    ].join('\n\n')
  }
  if (result.status === 'held') {
    return [
      t('canvas.chat.holdOffWithNode', {
        node: result.nodeLabel
          ? t('canvas.chat.clipReadyNotRun', { label: result.nodeLabel, spec: spec || t('canvas.chat.specFromBreakdown') })
          : t('canvas.chat.notSubmittedYet'),
      }),
      t('canvas.chat.noCostEditHint'),
      t('canvas.chat.sayStartWhenReady'),
    ].join('\n\n')
  }
  if (result.status === 'revised') {
    return [
      t('canvas.chat.editedNoRender', {
        line: result.adjust?.trim()
          ? t('canvas.chat.adjustInPrompt', { adjust: result.adjust.trim() })
          : t('canvas.chat.promptUpdated'),
      }),
      t('canvas.chat.specNotSubmitted', { spec: spec || t('canvas.chat.specFromBreakdown') }),
    ].join('\n\n')
  }
  if (result.status === 'ready') {
    return t('canvas.chat.over15sSplitHint', {
      n: result.shotCount || result.shots?.length || 0,
    })
  }
  const source = [result.ratio, result.clarity].filter(Boolean).join(' / ')
  const outputRatio = result.outputRatio || ''
  const outputClarity = result.outputClarity || ''
  const shots = result.shots || []
  const duration = result.duration || (shots.length ? shots[shots.length - 1]!.end : 0)
  const header = t('canvas.chat.breakdownDone', {
    spec: [duration ? `${duration}s` : '', source].filter(Boolean).join(' / ') || t('canvas.chat.durationUnmarked'),
    n: result.shotCount || shots.length,
  })
  const story = shots.map((shot, index) => viralShotLines(shot, index)).join('\n\n')
  const rewritten = shots.filter(shot => shot.source && shot.source !== shot.text)
  const prompt = viralGenerationPrompt({
    shots,
    extra: result.extra,
    duration,
    ratio: outputRatio,
    clarity: outputClarity,
  })
  const lines = [header, t('canvas.chat.step2Breakdown'), story || t('canvas.chat.noShotsFound')]
  if (rewritten.length) {
    lines.push(t('canvas.chat.step3Script'))
    lines.push(shots.flatMap((shot, index) => {
      if (!shot.source || shot.source === shot.text)
        return []
      const seconds = Math.round((shot.end - shot.start) * 10) / 10
      return [t('canvas.chat.shotLine', {
        n: String(index + 1).padStart(2, '0'),
        seconds,
        text: shot.text,
      })]
    }).join('\n\n'))
  }
  if (prompt)
    lines.push(t('canvas.chat.videoPromptLine', { prompt }))
  if (result.extra?.trim())
    lines.push(t('canvas.chat.replaceNote', { extra: result.extra.trim() }))
  const replace = [...(result.roles || []), ...(result.scenes || []), ...(result.elements || [])].slice(0, 6)
  if (replace.length)
    lines.push(t('canvas.chat.otherReplaceable', { names: replace.join('、') }))
  const merge = shots.length <= 1 || (duration > 0 && duration <= 15)
  lines.push(t('canvas.chat.step4MergePlan'))
  if (merge) {
    lines.push(t('canvas.chat.mergeWithin15s', { duration: duration || 0 }))
    lines.push(t('canvas.chat.clipAHeader', {
      duration: duration || 0,
      ratio: outputRatio || result.ratio || t('canvas.chat.sourceRatio'),
      clarity: outputClarity || result.clarity || t('canvas.chat.sourceClarity'),
    }))
    lines.push(t('canvas.chat.oneClipConfirm'))
  }
  else {
    lines.push(t('canvas.chat.splitOver15s', { duration }))
    lines.push(t('canvas.chat.clipsCountHint', { n: shots.length }))
  }
  return lines.filter(Boolean).join('\n\n')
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
