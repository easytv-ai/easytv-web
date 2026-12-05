import { marked } from 'marked'
import { guideContentLocale, parseGuide, slugifyHeading, sortGuides, type GuideMeta, type ParsedGuide } from './guides-parse'

// 正文在 content/guides/<语种>/<slug>.md；文件名即地址里的 slug，发布后不改名。
// 只有创作指南的两个页面引用本文件，正文不会进创作台其它页面的包。
const sources = import.meta.glob('../../content/guides/*/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const parsed = new Map<string, ParsedGuide>()
for (const [key, raw] of Object.entries(sources)) {
  const match = key.replaceAll('\\', '/').match(/\/content\/guides\/([^/]+)\/([^/]+)\.md$/)
  if (!match)
    continue
  parsed.set(`${match[1]}/${match[2]}`, parseGuide(match[2]!, raw))
}

export interface GuideTocItem {
  id: string
  text: string
}

export interface RenderedGuide extends ParsedGuide {
  html: string
  toc: GuideTocItem[]
}

/** 这个语种是否有自己的正文；没有的语种照常能看中文原文，但不让搜索引擎收录 */
export function guideLocaleIsNative(locale: string): boolean {
  return locale === guideContentLocale(locale)
}

export function listGuides(locale: string): GuideMeta[] {
  const prefix = `${guideContentLocale(locale)}/`
  const guides: GuideMeta[] = []
  for (const [key, guide] of parsed) {
    if (!key.startsWith(prefix))
      continue
    const { body: _body, faqs: _faqs, ...meta } = guide
    guides.push(meta)
  }
  return sortGuides(guides)
}

/** 站内链接补上语种前缀；默认语种不带前缀 */
function localizeLinks(html: string, locale: string): string {
  if (locale === 'zh')
    return html
  return html.replace(/href="\/(?!\/)/g, `href="/${locale}/`)
}

export function loadGuide(locale: string, slug: string): RenderedGuide | null {
  const guide = parsed.get(`${guideContentLocale(locale)}/${slug}`)
  if (!guide)
    return null
  const toc: GuideTocItem[] = []
  let html = marked.parse(guide.body, { gfm: true, async: false }) as string
  html = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (_m, depth: string, inner: string) => {
    const text = inner.replace(/<[^>]+>/g, '').trim()
    const id = slugifyHeading(text)
    if (depth === '2')
      toc.push({ id, text })
    return `<h${depth} id="${id}">${inner}</h${depth}>`
  })
  html = html.replace(/<table>/g, '<div class="guide-table"><table>').replace(/<\/table>/g, '</table></div>')
  html = html.replace(/<img /g, '<img loading="lazy" decoding="async" ')
  html = html.replace(/<a href="(https?:\/\/[^"]+)"/g, '<a href="$1" target="_blank" rel="noopener"')
  html = localizeLinks(html, locale)
  return { ...guide, html, toc }
}

export function guideNeighbors(locale: string, slug: string) {
  const guides = listGuides(locale)
  const i = guides.findIndex(g => g.slug === slug)
  return {
    newer: i > 0 ? guides[i - 1]! : null,
    older: i >= 0 && i < guides.length - 1 ? guides[i + 1]! : null,
  }
}
