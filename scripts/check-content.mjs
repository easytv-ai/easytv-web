// 内容校验：frontmatter、篇幅、固定小节、禁用词、站内链接。发文章前跑 pnpm check:content。
// 规则含义见 content/guides/README.md。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import process from 'node:process'

const ROOT = new URL('../content/guides/', import.meta.url)
const LOCALES = ['zh']
const REQUIRED_LOCALES = ['zh']
const CATEGORIES = ['start', 'tips', 'models', 'cases', 'billing']
const SELF_PREFIX = '/guides/'
const DOCS_DIR = null
const RULES = {
  zh: { description: [40, 130], body: [600, 4000], headings: ['关键要点', '常见问题', '小结'], minFaqs: 3 },
}
/** 小技巧是短文：只要求讲清一个点，不强求固定骨架 */
const LOOSE_CATEGORIES = ['tips']

const LOOSE_BODY = { zh: [250, 1500], en: [600, 4000] }

// 广告法绝对化用语，以及约定不在对外内容里出现的名称
const BANNED = [
  '最佳', '最好的', '最便宜', '最稳定', '全网最低', '顶级', '国内领先', '行业领先', '遥遥领先',
  /(行业|国内|全球|全网|排名)第一/, /唯一(的选择|一家)/, '100%', /永久(有效|免费)/, '绝对安全', '绝对稳定',
  /new[\s-]?api/i, /\bbest[- ]in[- ]class\b/i, /\bworld'?s (first|best|leading)\b/i, /\bindustry[- ]leading\b/i,
]

const errors = []
const fail = (file, message) => errors.push(`${file}: ${message}`)
const today = new Date().toISOString().slice(0, 10)

function parse(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) return null
  const fm = {}
  for (const line of match[1].split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i === -1) continue
    fm[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '')
  }
  return { fm, body: match[2].trim() }
}

const slugsByLocale = {}
for (const locale of LOCALES) {
  const dir = new URL(`${locale}/`, ROOT)
  slugsByLocale[locale] = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3)) : []
}
const allSlugs = new Set(Object.values(slugsByLocale).flat())
const docSlugs = DOCS_DIR && existsSync(DOCS_DIR) ? new Set(readdirSync(DOCS_DIR).map(f => f.replace(/\.md$/, ''))) : null

for (const slug of allSlugs) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(slug, '文件名只能用英文小写、数字和短横线')
  for (const locale of REQUIRED_LOCALES) {
    if (!slugsByLocale[locale].includes(slug)) fail(`${locale}/${slug}.md`, '缺少这个语种的版本')
  }
}

let count = 0
for (const locale of LOCALES) {
  const rules = RULES[locale]
  for (const slug of slugsByLocale[locale]) {
    count++
    const file = `${locale}/${slug}.md`
    const raw = readFileSync(new URL(`${locale}/${slug}.md`, ROOT), 'utf8')
    const parsed = parse(raw)
    if (!parsed) {
      fail(file, '缺少 frontmatter')
      continue
    }
    const { fm, body } = parsed
    for (const key of ['title', 'description', 'category', 'tags', 'date', 'updated']) {
      if (!fm[key]) fail(file, `frontmatter 缺少 ${key}`)
    }
    if (fm.category && !CATEGORIES.includes(fm.category)) fail(file, `category 只能是 ${CATEGORIES.join(' / ')}`)
    for (const key of ['date', 'updated']) {
      if (fm[key] && !/^\d{4}-\d{2}-\d{2}$/.test(fm[key])) fail(file, `${key} 要写成 YYYY-MM-DD`)
      if (fm[key] > today) fail(file, `${key} 不能晚于今天`)
    }
    if (fm.date && fm.updated && fm.updated < fm.date) fail(file, 'updated 不能早于 date')

    const loose = LOOSE_CATEGORIES.includes(fm.category)
    const [dMin, dMax] = rules.description
    const dLen = [...(fm.description || '')].length
    if (dLen < dMin || dLen > dMax) fail(file, `description 长度 ${dLen}，应在 ${dMin}–${dMax}`)
    const [bMin, bMax] = loose ? LOOSE_BODY[locale] : rules.body
    const bLen = [...body].length
    if (bLen < bMin || bLen > bMax) fail(file, `正文长度 ${bLen}，应在 ${bMin}–${bMax}`)

    if (/^#\s/m.test(body.replace(/```[\s\S]*?```/g, ''))) fail(file, '正文不写一级标题，标题由 title 生成')
    const h2 = [...body.replace(/```[\s\S]*?```/g, '').matchAll(/^##\s+(.+?)\s*$/gm)].map(m => m[1])
    if (!loose) {
      for (const heading of rules.headings) {
        if (!h2.includes(heading)) fail(file, `缺少小节「${heading}」`)
      }
      const faqStart = body.search(new RegExp(`^##\\s+${rules.headings[1]}\\s*$`, 'm'))
      if (faqStart !== -1) {
        const rest = body.slice(faqStart).split(/\r?\n/).slice(1)
        const end = rest.findIndex(line => /^##\s/.test(line))
        const faqs = (end === -1 ? rest : rest.slice(0, end)).filter(line => /^###\s/.test(line)).length
        if (faqs < rules.minFaqs) fail(file, `常见问题只有 ${faqs} 个，至少 ${rules.minFaqs} 个`)
      }
    }

    const text = `${fm.title}\n${fm.description}\n${body}`
    for (const word of BANNED) {
      const hit = typeof word === 'string' ? (text.includes(word) ? word : '') : (text.match(word)?.[0] || '')
      if (hit) fail(file, `出现禁用词「${hit}」`)
    }

    for (const [, href] of body.matchAll(/\]\((\/[^)\s#]*)(?:#[^)]*)?\)/g)) {
      if (href.startsWith(SELF_PREFIX)) {
        const target = href.slice(SELF_PREFIX.length).replace(/\/$/, '')
        if (target && !slugsByLocale[locale].includes(target)) fail(file, `站内链接 ${href} 指向不存在的文章`)
      }
      else if (docSlugs && href.startsWith('/docs/')) {
        const target = href.slice('/docs/'.length).replace(/\/$/, '')
        if (target && !docSlugs.has(target)) fail(file, `文档链接 ${href} 不存在`)
      }
    }
  }
}

if (errors.length) {
  console.error(errors.map(e => `✗ ${e}`).join('\n'))
  console.error(`\n${errors.length} 处问题，${count} 篇文章`)
  process.exit(1)
}
console.log(`✓ ${count} 篇文章通过校验`)
