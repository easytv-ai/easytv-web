/** 有独立搜索文案的公开页，对应语言包 seo.<page>.title / description。 */
export type SeoPage = 'home' | 'explore' | 'rank' | 'skills' | 'prompts' | 'create' | 'pricing'

/**
 * 公开页的搜索标题与描述。
 * 页面里的 h1 和导航仍用短名称（「探索」「榜单」），这里给搜索结果和分享卡片用带关键词的长标题。
 * bare：标题里已经带品牌名（首页），不再套「· EasyTV」后缀。
 */
export function usePageSeo(page: SeoPage, options: { bare?: boolean, description?: () => string } = {}) {
  const { t } = useI18n()
  const title = () => t(`seo.${page}.title`)
  const description = options.description ?? (() => t(`seo.${page}.description`))

  useHead({
    title,
    ...(options.bare ? { titleTemplate: '%s' } : {}),
  })
  useSeoMeta({
    description,
    ogTitle: title,
    ogDescription: description,
    twitterTitle: title,
    twitterDescription: description,
  })
}
