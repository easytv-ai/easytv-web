// 创作指南文章的纯解析逻辑：页面（import.meta.glob）和服务端路由（serverAssets）共用。

/** 栏目顺序即列表页与 llms.txt 的展示顺序 */
export const GUIDE_CATEGORIES = ['start', 'tips', 'models', 'cases', 'billing'] as const
export type GuideCategory = typeof GUIDE_CATEGORIES[number]

/** 目前只写简体中文；以后加语种就在 content/guides/ 下加同名目录并补进这里 */
export const GUIDE_LOCALES = ['zh'] as const

export function guideContentLocale(locale: string): string {
  return (GUIDE_LOCALES as readonly string[]).includes(locale) ? locale : 'zh'
}

export interface GuideFaq {
  question: string
  answer: string
}

export interface GuideMeta {
  slug: string
  title: string
  description: string
  category: GuideCategory
  tags: string[]
  /** 首次发布日期 YYYY-MM-DD */
  date: string
  /** 最后修改日期 YYYY-MM-DD */
  updated: string
  /** 视频教程地址；有就在正文前放播放器，文字步骤仍然必须写全 */
  video: string
  videoPoster: string
}

export interface ParsedGuide extends GuideMeta {
  body: string
  faqs: GuideFaq[]
}

function parseList(value: string): string[] {
  return value
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map(item => item.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean)
}

export function parseGuide(slug: string, raw: string): ParsedGuide {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  const fm: Record<string, string> = {}
  for (const line of (match?.[1] ?? '').split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i === -1)
      continue
    fm[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '')
  }
  const body = (match ? match[2] ?? '' : raw).trim()
  const category = (GUIDE_CATEGORIES as readonly string[]).includes(fm.category || '')
    ? fm.category as GuideCategory
    : 'tips'
  return {
    slug,
    title: fm.title || slug,
    description: fm.description || '',
    category,
    tags: parseList(fm.tags || ''),
    date: fm.date || '',
    updated: fm.updated || fm.date || '',
    video: fm.video || '',
    videoPoster: fm.videoPoster || '',
    body,
    faqs: extractFaqs(body),
  }
}

const FAQ_HEADING = /^(常见问题|FAQ)$/i

/** 「## 常见问题」下的每个三级标题算一问，到下一个标题为止的文字算回答 */
export function extractFaqs(body: string): GuideFaq[] {
  const faqs: GuideFaq[] = []
  let inFaq = false
  let inFence = false
  let current: { question: string, lines: string[] } | null = null
  const flush = () => {
    if (!current)
      return
    const answer = plainText(current.lines.join('\n'))
    if (answer)
      faqs.push({ question: current.question, answer })
    current = null
  }
  for (const line of body.split(/\r?\n/)) {
    if (line.trimStart().startsWith('```'))
      inFence = !inFence
    if (!inFence) {
      const h2 = line.match(/^##\s+(.+?)\s*$/)
      if (h2) {
        flush()
        inFaq = FAQ_HEADING.test(h2[1] || '')
        continue
      }
      const h3 = line.match(/^###\s+(.+?)\s*$/)
      if (h3 && inFaq) {
        flush()
        current = { question: plainText(h3[1] || ''), lines: [] }
        continue
      }
    }
    if (current)
      current.lines.push(line)
  }
  flush()
  return faqs
}

/** 去掉 Markdown 记号，留给结构化数据用 */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function slugifyHeading(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export function sortGuides<T extends { date: string, slug: string }>(guides: T[]): T[] {
  return [...guides].sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug))
}

export function guidePath(slug?: string): string {
  return slug ? `/guides/${slug}` : '/guides'
}
