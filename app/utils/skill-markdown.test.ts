import { describe, expect, it } from 'vitest'
import { composeSkillMarkdown, fillSkillFacing, isGenericSkillHowto, isGenericSkillOutput, isGenericSkillScene, parseSkillMarkdown, patchSkillFrontmatter, skillFlowSteps, stripSkillFrontmatter } from './skill-markdown'

describe('SKILL.md', () => {
  it('读 YAML 头和正文，和导入接口同一套字段', () => {
    const raw = '---\nname: 商品开箱\ndescription: 根据商品图做开箱短片\ncategory: 电商\nexample: 帮我把 [[商品:这件外套]] 做成开箱\nscene: 有商品图要做开箱短片时\nhowto: 准备一张商品图\noutput: 15 秒开箱片\n---\n\n先确认商品再分镜。'
    const draft = parseSkillMarkdown(raw)
    expect(draft).toMatchObject({
      title: '商品开箱',
      description: '根据商品图做开箱短片',
      category: '电商',
      guide: '先确认商品再分镜。',
      example: '帮我把 [[商品:这件外套]] 做成开箱',
      scene: '有商品图要做开箱短片时',
      howto: '准备一张商品图',
      output: '15 秒开箱片',
    })
  })

  it('编辑区去掉 YAML 头，保留手册标题', () => {
    expect(stripSkillFrontmatter('---\nname: 开箱\n---\n\n# 开箱\n\n先拍手。')).toBe('# 开箱\n\n先拍手。')
    expect(stripSkillFrontmatter('# 开箱\n\n先拍手。')).toBe('# 开箱\n\n先拍手。')
  })

  it('没有 YAML 时用首个标题当名称', () => {
    const draft = parseSkillMarkdown('# 液体广告\n\n按产品调性替换液体和品牌字。')
    expect(draft.title).toBe('液体广告')
    expect(draft.guide).toBe('按产品调性替换液体和品牌字。')
  })

  it('拼回去时不把例句写进文件', () => {
    const md = composeSkillMarkdown({
      title: '商品开箱',
      description: '开箱短片',
      category: '电商',
      guide: '先确认商品再分镜。',
      example: '帮我开箱',
    })
    expect(md).toContain('name: 商品开箱')
    expect(md).toContain('先确认商品再分镜。')
    expect(md).not.toContain('example:')
    expect(parseSkillMarkdown(md).guide).toBe('先确认商品再分镜。')
  })

  it('拼回去时带上使用场景、如何使用、输出结果', () => {
    const md = composeSkillMarkdown({
      title: '分镜短片流水线',
      description: '一句话题材，分三段出脚本、资产图、合成视频',
      scene: '从头做一条完整片子时',
      howto: '给一句题材或一句话需求',
      output: '分镜脚本、角色场景图和合成视频',
      guide: '先出分镜再出图。',
    })
    expect(md).toContain('scene: 从头做一条完整片子时')
    expect(md).toContain('howto: 给一句题材或一句话需求')
    expect(md).toContain('output: 分镜脚本、角色场景图和合成视频')
    expect(parseSkillMarkdown(md)).toMatchObject({
      scene: '从头做一条完整片子时',
      howto: '给一句题材或一句话需求',
      output: '分镜脚本、角色场景图和合成视频',
    })
  })

  it('点选分类只改 YAML 头，正文不动', () => {
    const md = composeSkillMarkdown({ title: '复刻', guide: '按原片结构换人。' })
    const next = patchSkillFrontmatter(md, { category: '自媒体创作' })
    expect(parseSkillMarkdown(next)).toMatchObject({ title: '复刻', category: '自媒体创作', guide: '按原片结构换人。' })
  })

  it('步骤视图按标题拆开', () => {
    const md = composeSkillMarkdown({
      title: '开箱',
      guide: '## 何时使用\n有商品图时。\n\n## 步骤\n先拍手再拍产品。\n\n## 交付\n15 秒片子。',
    })
    expect(skillFlowSteps(md)).toEqual([
      { title: '何时使用', body: '有商品图时。' },
      { title: '步骤', body: '先拍手再拍产品。' },
      { title: '交付', body: '15 秒片子。' },
    ])
  })

  it('YAML 没写使用说明时从手册标题补上', () => {
    const draft = parseSkillMarkdown(`---
name: 种草短视频成片
description: 用已有素材剪成一条15秒竖屏种草成片
---

## 需要什么输入
商品口播、产品镜头和字幕稿

## 产出什么
15 秒竖屏种草成片`)
    expect(draft).toMatchObject({
      scene: '用已有素材剪成一条15秒竖屏种草成片',
      howto: '商品口播、产品镜头和字幕稿',
      output: '15 秒竖屏种草成片',
    })
    const filled = fillSkillFacing(parseSkillMarkdown('---\nname: 开箱\n---\n\n先拍手。'))
    expect(filled.scene).toContain('开箱')
    expect(filled.howto).toBeTruthy()
    expect(filled.output).toBeTruthy()
    expect(isGenericSkillHowto(filled.howto)).toBe(true)
    expect(isGenericSkillOutput(filled.output)).toBe(true)
    expect(isGenericSkillScene(filled.scene, '开箱')).toBe(true)
    expect(isGenericSkillHowto('准备一张商品图')).toBe(false)
  })

  it('没有标题时按编号列表拆开', () => {
    expect(skillFlowSteps('1. 确认商品\n拍正面。\n2. 写旁白\n控制在 12 秒。')).toEqual([
      { title: '确认商品', body: '拍正面。' },
      { title: '写旁白', body: '控制在 12 秒。' },
    ])
  })
})
