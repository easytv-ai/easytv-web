import { describe, expect, it } from 'vitest'
import { extractFaqs, parseGuide, sortGuides } from './guides-parse'

const raw = `---
title: 标题
description: 摘要
category: start
tags: [画布, 一句话成片]
date: 2026-12-05
---

开头。

## 步骤

### 这不是问答

正文。

## 常见问题

### 第一问？

回答 **一**，见[定价](/pricing)。

### 第二问？

\`\`\`
## 代码里的井号不算标题
\`\`\`

回答二。

## 小结

收尾。
`

describe('parseGuide', () => {
  it('读出 frontmatter，updated 缺省时等于 date', () => {
    const guide = parseGuide('demo', raw)
    expect(guide.title).toBe('标题')
    expect(guide.category).toBe('start')
    expect(guide.tags).toEqual(['画布', '一句话成片'])
    expect(guide.updated).toBe('2026-12-05')
    expect(guide.body.startsWith('开头。')).toBe(true)
  })

  it('未知栏目落到小技巧', () => {
    expect(parseGuide('x', '---\ncategory: nope\n---\n正文').category).toBe('tips')
  })
})

describe('extractFaqs', () => {
  it('只取「常见问题」下的三级标题，回答去掉 Markdown 记号', () => {
    const faqs = extractFaqs(parseGuide('demo', raw).body)
    expect(faqs.map(f => f.question)).toEqual(['第一问？', '第二问？'])
    expect(faqs[0]?.answer).toBe('回答 一，见定价。')
    expect(faqs[1]?.answer).toBe('回答二。')
  })
})

describe('sortGuides', () => {
  it('按发布日期倒序，同日按 slug', () => {
    const sorted = sortGuides([
      { slug: 'b', date: '2026-12-01' },
      { slug: 'a', date: '2026-12-05' },
      { slug: 'c', date: '2026-12-05' },
    ])
    expect(sorted.map(g => g.slug)).toEqual(['a', 'c', 'b'])
  })
})
