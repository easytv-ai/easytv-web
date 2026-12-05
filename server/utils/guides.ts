import { parseGuide, sortGuides, type ParsedGuide } from '../../app/utils/guides-parse'

// 服务端路由（sitemap、llms.txt）读创作指南正文走 nitro.serverAssets，构建时打进产物。
export async function readGuides(locale = 'zh'): Promise<ParsedGuide[]> {
  const storage = useStorage('assets:guides')
  const keys = (await storage.getKeys()).filter(key => key.startsWith(`${locale}:`) && key.endsWith('.md'))
  const guides = await Promise.all(keys.map(async (key) => {
    const raw = await storage.getItem(key)
    return parseGuide(key.slice(locale.length + 1, -3), String(raw ?? ''))
  }))
  return sortGuides(guides)
}
