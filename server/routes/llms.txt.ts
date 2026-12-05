import { GUIDE_CATEGORIES } from '../../app/utils/guides-parse'
import { readGuides } from '../utils/guides'

const CATEGORY_NAMES: Record<string, string> = {
  start: '入门教程',
  tips: '小技巧',
  models: '模型选用',
  cases: '案例拆解',
  billing: '积分与账号',
}

// 给 AI 抓取用的站点索引。创作指南全文在 /llms-full.txt。
export default defineEventHandler(async (event) => {
  const siteUrl = String(useRuntimeConfig().public.siteUrl || 'http://localhost:3005').replace(/\/$/, '')
  const guides = await readGuides()
  setHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=3600')

  const sections: string[] = []
  for (const category of GUIDE_CATEGORIES) {
    const group = guides.filter(g => g.category === category)
    if (!group.length)
      continue
    sections.push(`## 创作指南 · ${CATEGORY_NAMES[category]}`, '', ...group.map(g => `- [${g.title}](${siteUrl}/guides/${g.slug}): ${g.description}`), '')
  }

  return `# EasyTV

> EasyTV 是 AI 视频创作平台：在自由画布上组合文本、图片、视频、音频节点，调用大模型生成成片，并发布到首页信息流。

## 主要页面

- 首页: ${siteUrl}/agent
- 精选成片: ${siteUrl}/studio
- 一句话成片: ${siteUrl}/create
- 定价（会员与积分）: ${siteUrl}/pricing
- 创作指南（教程、小技巧、案例拆解）: ${siteUrl}/guides
- 作品播放页: ${siteUrl}/watch/{id}
- 用户服务协议: ${siteUrl}/legal/terms
- 隐私政策: ${siteUrl}/legal/privacy
- AI 生成内容规范: ${siteUrl}/legal/ai-guidelines

${sections.join('\n')}
## 说明

- 创作台需要登录，页面内容为用户生成内容，包含 AI 生成的图片与视频。
- 创作指南全文: ${siteUrl}/llms-full.txt
- 站点地图: ${siteUrl}/sitemap.xml
`
})
