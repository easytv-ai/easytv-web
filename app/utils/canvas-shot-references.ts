import type { AssistChange } from './canvas-assist'

export type ShotReference = { label: string, prompt?: string, imageNumber?: number }

// 镜头里点名的主体优先。中文用相邻双字，其他文字按词，避免把整段共同的画风当成主体。
function terms(text: string) {
  const words = new Set<string>()
  for (const part of text.toLowerCase().match(/\p{Script=Han}+|[\p{L}\p{N}]+/gu) || []) {
    if (/\p{Script=Han}/u.test(part)) {
      for (let i = 1; i < part.length; i++)
        words.add(part.slice(i - 1, i + 1))
    }
    else if (part.length > 1) {
      words.add(part)
    }
  }
  return words
}

/** 规划模型先按重要性给出连线。模型仍超额或换模型时按本镜头重排，同分沿用原顺序。 */
export function rankShotReferences(shot: string, refs: ShotReference[]) {
  const text = shot.toLowerCase()
  const wanted = terms(text)
  const frequency = new Map<string, number>()
  const candidates = refs.map((ref, index) => {
    const name = ref.label.toLowerCase().replace(/\.(?:png|jpe?g|webp|gif)$/i, '')
      .replace(/(?:角色|人物|场景|道具|产品|服装|参考图|锚点|定妆照|设定图|三视图)/g, ' ').trim()
    const names = name.split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 1 && !/^\d+$/.test(word))
    const named = names.some(word => /\p{Script=Han}/u.test(word) ? text.includes(word) : wanted.has(word))
    const numbered = ref.imageNumber && new RegExp('(?:参考图|图片|image|ref)\\s*#?\\s*' + ref.imageNumber + '(?!\\d)', 'i').test(text)
    const words = terms(name + ' ' + (ref.prompt || '').slice(0, 600))
    for (const word of words)
      frequency.set(word, (frequency.get(word) || 0) + 1)
    return { index, words, priority: numbered ? 2 : named ? 1 : 0 }
  })
  return candidates.map(({ index, words, priority }) => {
    let score = 0
    for (const word of words) {
      if (wanted.has(word) && frequency.get(word)! < refs.length)
        score += 1 / frequency.get(word)!
    }
    return { index, priority, score }
  }).sort((a, b) => b.priority - a.priority || b.score - a.score || a.index - b.index).map(row => row.index)
}

/** 修改已有画布时只筛选本轮新增的图片连线，已有连线和上传图已从剩余名额里扣除。 */
export function fitAgentConnections(changes: AssistChange[], source: (id: string) => ShotReference | undefined,
  target: (id: string) => { shot: string, remaining: number, existing: Set<string> } | undefined) {
  const groups = new Map<string, Map<string, ShotReference>>()
  for (const change of changes) {
    if (change.action !== 'connect' || !change.target || !change.source)
      continue
    const image = source(change.source)
    if (!image)
      continue
    const group = groups.get(change.target) || new Map<string, ShotReference>()
    group.set(change.source, image)
    groups.set(change.target, group)
  }
  const omitted = new Map<string, Set<string>>()
  for (const [id, group] of groups) {
    const info = target(id)
    if (!info)
      continue
    const candidates = [...group].filter(([source]) => !info.existing.has(source))
    if (candidates.length <= info.remaining)
      continue
    const shot = changes.findLast(row => row.action === 'update_prompt' && row.node_id === id)?.prompt || info.shot
    const order = rankShotReferences(shot, candidates.map(([, ref]) => ref))
    omitted.set(id, new Set(order.slice(Math.max(0, info.remaining)).map(index => candidates[index]![0])))
  }
  return changes.filter(change => change.action !== 'connect' || !omitted.get(change.target || '')?.has(change.source || ''))
}
