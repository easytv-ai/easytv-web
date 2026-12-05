import { readGuides } from '../utils/guides'

// 创作指南的全文，一篇接一篇，供 AI 一次读完。
export default defineEventHandler(async (event) => {
  const siteUrl = String(useRuntimeConfig().public.siteUrl || 'http://localhost:3005').replace(/\/$/, '')
  const guides = await readGuides()
  const parts = ['# EasyTV 创作指南全文', '']
  for (const g of guides)
    parts.push(`# ${g.title}`, '', `来源：${siteUrl}/guides/${g.slug}`, `更新日期：${g.updated}`, '', g.description, '', g.body, '', '---', '')
  setHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=3600')
  return `${parts.join('\n').trim()}\n`
})
