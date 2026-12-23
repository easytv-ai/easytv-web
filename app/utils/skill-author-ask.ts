import type { AgentAsk } from './canvas-assist'
import { normalizeAgentAsk } from './canvas-assist'
import type { QuestionGroup } from './canvas-agent-draft'
import { fillSkillFacing, parseSkillMarkdown } from './skill-markdown'

export type SkillAuthorCard = {
  title: string
  description: string
  markdown: string
  scene: string
  howto: string
  output: string
  category: string
  guide: string
}

/** 手册写好后挂在气泡上的草稿卡。 */
export function skillAuthorCardFromMarkdown(raw: string): SkillAuthorCard | null {
  const draft = fillSkillFacing(parseSkillMarkdown(raw))
  const title = draft.title.trim()
  const guide = (draft.guide || raw).trim()
  if (!title || !guide)
    return null
  return {
    title,
    description: draft.description.trim(),
    markdown: raw,
    scene: draft.scene.trim(),
    howto: draft.howto.trim(),
    output: draft.output.trim(),
    category: draft.category.trim(),
    guide,
  }
}

export function skillAuthorReviewAsk(t: Translate): AgentAsk {
  return {
    question: t('studio.skillEditor.authorAsk.reviewQ'),
    options: [
      t('studio.skillEditor.authorAsk.reviewOk'),
      t('studio.skillEditor.authorAsk.reviewNo'),
    ],
  }
}

export function skillAuthorFixAsk(t: Translate): AgentAsk {
  return {
    question: t('studio.skillEditor.authorAsk.fixQ'),
    options: [
      t('studio.skillEditor.authorAsk.fixSteps'),
      t('studio.skillEditor.authorAsk.fixOutput'),
      t('studio.skillEditor.authorAsk.fixPause'),
      t('studio.skillEditor.authorAsk.fixConstraint'),
      t('studio.skillEditor.authorAsk.fixSpec'),
    ],
  }
}

export function skillAuthorWantsFix(message: string, t?: Translate) {
  const text = String(message || '').trim()
  if (!text)
    return false
  if (t && text === t('studio.skillEditor.authorAsk.reviewNo'))
    return true
  return text.includes('不是我的意思') || text.includes('不满意') || /not what I meant|aren't what I meant|not quite right/i.test(text)
}

function lastAskLine(message: string) {
  const lines = String(message || '').split(/\n/)
  return (lines.at(-1) || '').trim()
}

function matchesAskLabel(message: string, label: string) {
  const text = String(message || '').trim()
  const tag = String(label || '').trim()
  if (!text || !tag)
    return false
  if (text === tag || text.endsWith(tag) || text.includes(tag))
    return true
  return lastAskLine(text) === tag || lastAskLine(text).endsWith(tag)
}

export function skillAuthorAccepted(message: string, t?: Translate) {
  const text = String(message || '').trim()
  if (!text || skillAuthorWantsFix(message, t))
    return false
  const labels = [t?.('studio.skillEditor.authorAsk.reviewOk'), '满意，就这样', '滿意，就這樣'].filter(Boolean) as string[]
  if (labels.some(label => matchesAskLabel(text, label)))
    return true
  return /yes,\s*keep it|looks good|oui,\s*on garde/i.test(text)
}

export function skillAuthorIgnored(message: string, t?: Translate) {
  const text = String(message || '').trim()
  if (!text)
    return false
  const labels = [t?.('canvas.chat.ignore'), '忽略', '忽略確認'].filter(Boolean) as string[]
  if (labels.some(label => text === label || lastAskLine(text) === label))
    return true
  return /^ignore$/i.test(text) || /^ignore$/i.test(lastAskLine(text))
}

export function skillAuthorSettled(message: string, t?: Translate) {
  return skillAuthorAccepted(message, t) || skillAuthorIgnored(message, t)
}

export function skillAuthorIsClosingAsk(ask: { question?: string } | null | undefined, t?: Translate) {
  const q = String(ask?.question || '').trim()
  if (!q)
    return false
  if (t && (q === t('studio.skillEditor.authorAsk.reviewQ') || q === t('studio.skillEditor.authorAsk.fixQ')))
    return true
  return q.includes('满意吗') || q.includes('满意嗎') || q.includes('哪里不是你的意思') || q.includes('哪裡不是你的意思')
}

/** 不满意时固定出「哪里不对」；已经满意或忽略确认则不再追问。手册写好后只用满意度两选项，避免模型再夹一页题。 */
export function skillAuthorFollowUpAsk(
  t: Translate,
  message: string,
  data?: { ask?: Parameters<typeof normalizeAgentAsk>[0] | AgentAsk | null, markdown?: string } | null,
): AgentAsk | null {
  if (skillAuthorSettled(message, t))
    return null
  if (skillAuthorWantsFix(message, t))
    return skillAuthorFixAsk(t)
  if (data?.markdown)
    return skillAuthorReviewAsk(t)
  const ready = isReadyAsk(data?.ask) ? data.ask : normalizeAgentAsk(data?.ask)
  return ready
}

type Translate = (key: string) => string

/** 会话里出现过教练气泡或手册草稿，就还在写 Skill，不能交给画布创作计划。 */
export function skillCoachActive(messages: Array<{ skillCoach?: boolean, skillDraft?: unknown }>) {
  return messages.some(row => row.skillCoach || row.skillDraft)
}

/** 进「对话创建技能」时先抛出的点选题，不必等模型、也不必先打字。 */
export function skillAuthorStarterAsk(t: Translate, _categories?: string[]): AgentAsk {
  return {
    question: t('studio.skillEditor.authorAsk.intentQ'),
    options: [
      t('studio.skillEditor.authorAsk.intentCreate'),
      t('studio.skillEditor.authorAsk.intentUpdate'),
      t('studio.skillEditor.authorAsk.intentTest'),
    ],
  }
}

export function skillAuthorAskState(ask: AgentAsk): {
  ask: AgentAsk & { chosen: number, note: string, locked: boolean, open: boolean }
  group?: QuestionGroup
} {
  const bound = { ...ask, chosen: 0, note: '', locked: false, open: true }
  if (!ask.multiple && !ask.more?.length)
    return { ask: bound }
  return {
    ask: bound,
    group: { page: 0, answers: [ask, ...ask.more || []].map(() => ({ picks: [] as number[], note: '' })) },
  }
}

export function bindSkillAuthorAsk<T extends { ask?: unknown, group?: QuestionGroup }>(
  msg: T,
  raw: Parameters<typeof normalizeAgentAsk>[0] | AgentAsk | null | undefined,
) {
  const ready = isReadyAsk(raw) ? raw : normalizeAgentAsk(raw)
  if (!ready)
    return msg
  Object.assign(msg, skillAuthorAskState(ready))
  return msg
}

function isReadyAsk(raw: unknown): raw is AgentAsk {
  if (!raw || typeof raw !== 'object')
    return false
  const ask = raw as AgentAsk
  return typeof ask.question === 'string' && ask.question.trim().length > 0 && Array.isArray(ask.options) && ask.options.length >= 2
}
