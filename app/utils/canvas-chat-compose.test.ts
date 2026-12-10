import { describe, expect, it } from 'vitest'
import { composerTrigger, entryCreateNote, foldViralIntake, formatViralChatReply, nextViralAsk, pickPaceModel, replaceComposerToken, viralAskKind, viralDirection, viralNote, viralOutcomeFromPlan, wantsViralGenerate, wantsViralGo, wantsViralHold } from './canvas-chat-compose'
import type { ViralPlan } from './canvas-viral'

const t = (key: string, vars?: Record<string, string | number>) => {
  if (!vars)
    return key
  return key.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''))
}

describe('composerTrigger', () => {
  it('认出光标前的 @ 和 /', () => {
    expect(composerTrigger('看一下 @金', 7)).toMatchObject({ kind: 'at', query: '金', start: 4 })
    expect(composerTrigger('/爆款', 3)).toMatchObject({ kind: 'slash', query: '爆款', start: 0 })
  })

  it('空格后面的词不再算菜单', () => {
    expect(composerTrigger('@金毛 再换', 6)).toBeNull()
  })
})

describe('replaceComposerToken', () => {
  it('只换掉触发的那一段', () => {
    const trigger = composerTrigger('请改 @金', 6)!
    expect(replaceComposerToken('请改 @金', trigger, '@节点「金毛」 ')).toBe('请改 @节点「金毛」 ')
  })
})

describe('formatViralChatReply', () => {
  it('拉片完成后写出原片参数和可改的点', () => {
    const plan: ViralPlan = {
      sourceAssetId: 1,
      duration: 12,
      width: 1280,
      height: 720,
      shots: [
        { start: 0, end: 6, text: '金毛站在路牌旁', source: '女子站在路牌旁', size: '中全景', move: '推镜' },
        { start: 6, end: 12, text: 'b' },
      ],
      entities: [
        { id: 'r1', kind: 'role', name: '路牌旁的女子', note: '' },
        { id: 's1', kind: 'scene', name: '街边', note: '' },
      ],
      extra: '',
    }
    const text = formatViralChatReply({
      ...viralOutcomeFromPlan('analyzed', plan, '金毛复刻-片段A'),
      outputRatio: '16:9',
      outputClarity: '720p',
    }, t)
    expect(text).toContain('原片拉片完成（12s / 16:9 / 720p，2 个镜头）')
    expect(text).toContain('【Step 2 拉片结果】')
    expect(text).toContain('Shot-01')
    expect(text).toContain('女子站在路牌旁')
    expect(text).toContain('景别：中全景')
    expect(text).toContain('【Step 3 改写后脚本】')
    expect(text).toContain('金毛站在路牌旁')
    expect(text).toContain('画幅 16:9')
    expect(text).toContain('清晰度 720p')
    expect(text).toContain('路牌旁的女子')
    expect(text).toContain('合并为一条')
    expect(text).toContain('开始生成')
    expect(text).not.toContain('焦距')
  })

  it('改提示词但先不出片时，只回当前参数', () => {
    const text = formatViralChatReply({
      status: 'revised',
      duration: 5,
      outputRatio: '16:9',
      outputClarity: '720p',
      adjust: '金毛改成坐着歪头看镜头',
    }, t)
    expect(text).toContain('已改好，没有出片')
    expect(text).toContain('坐着歪头')
    expect(text).toContain('不产生消耗')
    expect(text).not.toContain('【Step 2')
  })
})

describe('viral intake', () => {
  it('先问替换，再问比例，再问清晰度，齐了才拉片', () => {
    const turns: { role: string, text: string }[] = [
      { role: 'user', text: '[参考素材：原片.mp4]' },
    ]
    expect(nextViralAsk(foldViralIntake(turns))).toBe('replace')
    turns.push(
      { role: 'assistant', text: '你想把这段视频里的什么，替换成什么？' },
      { role: 'user', text: '把视频中的女主角换成一只金毛' },
    )
    expect(nextViralAsk(foldViralIntake(turns))).toBe('ratio')
    turns.push(
      { role: 'assistant', text: '复刻后的视频比例选哪个？' },
      { role: 'user', text: 'B. 16:9（横屏）' },
    )
    expect(nextViralAsk(foldViralIntake(turns))).toBe('clarity')
    turns.push(
      { role: 'assistant', text: '清晰度选哪个？' },
      { role: 'user', text: 'A. 720p（推荐）' },
    )
    const intake = foldViralIntake(turns)
    expect(nextViralAsk(intake)).toBeNull()
    expect(intake.replace).toContain('金毛')
    expect(viralDirection(intake)).toContain('成片画幅 16:9')
    expect(viralDirection(intake)).toContain('成片清晰度 720p')
    turns.push(
      { role: 'assistant', text: '原片拉片完成' },
      { role: 'user', text: '金毛改成坐着歪头看镜头，路牌不要动，先别出片' },
    )
    const after = foldViralIntake(turns)
    expect(after.replace).toContain('女主角')
    expect(after.adjust).toContain('坐着歪头')
    expect(viralNote(after)).toContain('补充：')
    expect(wantsViralHold(turns[turns.length - 1]!.text)).toBe(true)
    expect(wantsViralGenerate('直接弄吧')).toBe(false)
    expect(wantsViralGo('直接弄吧')).toBe(true)
  })

  it('一句话里三项都有就不用再问', () => {
    const intake = foldViralIntake([
      { role: 'user', text: '把女主角换成金毛，16:9，720p' },
    ])
    expect(nextViralAsk(intake)).toBeNull()
    expect(viralAskKind('清晰度选哪个？720p（推荐）、1080p。')).toBe('clarity')
  })
})

describe('entryCreateNote', () => {
  it('视频模式带上偏好和画幅', () => {
    const note = entryCreateNote({ mode: 'video', pace: 'fast', ratio: '9:16' })
    expect(note).toContain('只做一条视频')
    expect(note).toContain('速度优先')
    expect(note).toContain('【画幅】9:16')
  })

  it('Agent 且画幅自动时不额外加说明', () => {
    expect(entryCreateNote({ mode: 'agent', pace: 'manual', ratio: 'auto' })).toBe('')
  })
})

describe('pickPaceModel', () => {
  const models = [
    { model: 'cheap', type: 'video', points_per_unit: 7, priced: true },
    { model: 'rich', type: 'video', points_per_unit: 20, priced: true },
    { model: 'pic', type: 'image', points_per_unit: 4, priced: true },
  ]

  it('快速取更便宜的视频模型，质量取更贵的', () => {
    expect(pickPaceModel(models, 'video', 'fast')).toBe('cheap')
    expect(pickPaceModel(models, 'video', 'quality')).toBe('rich')
  })
})
