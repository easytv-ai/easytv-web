import { describe, expect, it } from 'vitest'
import { composeSkillMarkdown, parseSkillMarkdown, patchSkillFrontmatter } from './skill-markdown'

describe('SKILL.md', () => {
  it('读 YAML 头和正文，和导入接口同一套字段', () => {
    const raw = '---\nname: 商品开箱\ndescription: 根据商品图做开箱短片\ncategory: 电商\nexample: 帮我把 [[商品:这件外套]] 做成开箱\nhowto: 准备一张商品图\noutput: 15 秒开箱片\n---\n\n先确认商品再分镜。'
    const draft = parseSkillMarkdown(raw)
    expect(draft).toMatchObject({
      title: '商品开箱',
      description: '根据商品图做开箱短片',
      category: '电商',
      guide: '先确认商品再分镜。',
      example: '帮我把 [[商品:这件外套]] 做成开箱',
      howto: '准备一张商品图',
      output: '15 秒开箱片',
    })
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

  it('点选分类只改 YAML 头，正文不动', () => {
    const md = composeSkillMarkdown({ title: '复刻', guide: '按原片结构换人。' })
    const next = patchSkillFrontmatter(md, { category: '自媒体创作' })
    expect(parseSkillMarkdown(next)).toMatchObject({ title: '复刻', category: '自媒体创作', guide: '按原片结构换人。' })
  })
})
