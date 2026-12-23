import { describe, expect, it } from 'vitest'
import { bindSkillAuthorAsk, skillAuthorAskState, skillAuthorCardFromMarkdown, skillAuthorFixAsk, skillAuthorFollowUpAsk, skillAuthorIsClosingAsk, skillAuthorReviewAsk, skillAuthorSettled, skillAuthorStarterAsk, skillAuthorWantsFix, skillCoachActive } from './skill-author-ask'

const labels: Record<string, string> = {
  'studio.skillEditor.authorAsk.intentQ': '你想做什么？',
  'studio.skillEditor.authorAsk.intentCreate': '从零聊出一个 Skill',
  'studio.skillEditor.authorAsk.intentUpdate': '更新我的 Skill',
  'studio.skillEditor.authorAsk.intentTest': '自测我的 Skill',
  'studio.skillEditor.authorAsk.reviewQ': '你看下这份 Skill 满意吗？',
  'studio.skillEditor.authorAsk.reviewOk': '满意，就这样',
  'studio.skillEditor.authorAsk.reviewNo': '有地方不是我的意思（我来说）',
  'canvas.chat.ignore': '忽略',
  'studio.skillEditor.authorAsk.fixQ': '具体是哪里不是你的意思？',
  'studio.skillEditor.authorAsk.fixSteps': '链路环节或顺序不对',
  'studio.skillEditor.authorAsk.fixOutput': '每段的产出内容不对',
  'studio.skillEditor.authorAsk.fixPause': '确认门的停顿不对',
  'studio.skillEditor.authorAsk.fixConstraint': '硬约束不对',
  'studio.skillEditor.authorAsk.fixSpec': '默认规格不对',
}

function t(key: string) {
  return labels[key] || key
}

describe('skillCoachActive', () => {
  it('有教练标记或手册草稿就视为仍在创建技能', () => {
    expect(skillCoachActive([])).toBe(false)
    expect(skillCoachActive([{}])).toBe(false)
    expect(skillCoachActive([{ skillCoach: true }])).toBe(true)
    expect(skillCoachActive([{ skillDraft: { title: '开箱' } }])).toBe(true)
  })
})

describe('skillAuthorStarterAsk', () => {
  it('开场就是从零 / 更新 / 自测，不必先打字', () => {
    const ask = skillAuthorStarterAsk(t)
    expect(ask.question).toBe('你想做什么？')
    expect(ask.options).toEqual(['从零聊出一个 Skill', '更新我的 Skill', '自测我的 Skill'])
    expect(ask.more).toBeUndefined()
    const state = skillAuthorAskState(ask)
    expect(state.group).toBeUndefined()
    expect(state.ask.locked).toBe(false)
  })
})

describe('bindSkillAuthorAsk', () => {
  it('把接口返回的选项挂到气泡上', () => {
    const msg = { text: '先选' }
    bindSkillAuthorAsk(msg, { question: '产出什么？', options: ['成片视频', '分镜脚本'] })
    expect(msg).toMatchObject({
      ask: { question: '产出什么？', options: ['成片视频', '分镜脚本'], locked: false },
    })
  })
})

describe('skillAuthorReviewAsk', () => {
  it('手册写好后先问满不满意，不对再问哪里改', () => {
    expect(skillAuthorReviewAsk(t).options).toEqual(['满意，就这样', '有地方不是我的意思（我来说）'])
    expect(skillAuthorFixAsk(t).options).toHaveLength(5)
    expect(skillAuthorWantsFix('有地方不是我的意思（我来说）')).toBe(true)
    expect(skillAuthorWantsFix('从零聊出一个 Skill')).toBe(false)
  })

  it('选满意或忽略确认后不再追问、也不再出卡片题', () => {
    expect(skillAuthorSettled('满意，就这样', t)).toBe(true)
    expect(skillAuthorSettled('你看下这份 Skill 满意吗？ 满意，就这样', t)).toBe(true)
    expect(skillAuthorSettled('忽略', t)).toBe(true)
    expect(skillAuthorSettled('不满意', t)).toBe(false)
    expect(skillAuthorFollowUpAsk(t, '满意，就这样', { markdown: '---\nname: 开箱\n---\n\n先拍手。' })).toBeNull()
    expect(skillAuthorFollowUpAsk(t, '忽略', { markdown: '---\nname: 开箱\n---\n\n先拍手。' })).toBeNull()
    expect(skillAuthorIsClosingAsk({ question: '你看下这份 Skill 满意吗？' }, t)).toBe(true)
    expect(skillAuthorFollowUpAsk(t, '从零聊出一个 Skill', {
      markdown: '---\nname: 开箱\n---\n\n先拍手。',
      ask: { question: '还要不要改分类？', options: ['要', '不要'] },
    })).toEqual(skillAuthorReviewAsk(t))
  })

  it('选不满意时立刻给出哪里不对，不把作者丢去打字', () => {
    const ask = skillAuthorFollowUpAsk(t, '有地方不是我的意思（我来说）', {
      markdown: '---\nname: 开箱\n---\n\n先拍手。',
      ask: { question: '你直接说说要改哪部分', options: ['画面', '时长'] },
    })
    expect(ask).toEqual(skillAuthorFixAsk(t))
  })
})

describe('skillAuthorCardFromMarkdown', () => {
  it('从手册抽出卡片标题、简介和使用说明', () => {
    const card = skillAuthorCardFromMarkdown(`---
name: 分镜短片流水线
description: 一句话题材，分三段出脚本、资产图、合成视频
scene: 从头做一条完整片子时
howto: 给一句题材或一句话需求
output: 分镜脚本、角色场景图和合成视频
---

先出分镜再出图。`)
    expect(card).toMatchObject({
      title: '分镜短片流水线',
      description: '一句话题材，分三段出脚本、资产图、合成视频',
      scene: '从头做一条完整片子时',
      howto: '给一句题材或一句话需求',
      output: '分镜脚本、角色场景图和合成视频',
    })
  })

  it('YAML 没写使用说明时从手册正文补上', () => {
    const card = skillAuthorCardFromMarkdown(`---
name: 种草短视频成片
description: 用已有素材剪成一条15秒竖屏种草成片
---

## 需要什么输入
口播、产品镜头

## 产出什么
15 秒竖屏成片`)
    expect(card).toMatchObject({
      scene: '用已有素材剪成一条15秒竖屏种草成片',
      howto: '口播、产品镜头',
      output: '15 秒竖屏成片',
    })
  })
})
