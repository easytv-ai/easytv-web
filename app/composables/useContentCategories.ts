import contentApi from '~/api/content'
import { WORK_CATEGORIES } from '~/utils/work-categories'

/**
 * 前台分类标签（GET /category?scope=），运营在后台「内容分类」维护。
 * 技能分类只显示后台启用的项，作品分类保留内置标签作为兜底。
 */
export function useContentCategories(scope: 'work' | 'skill') {
  const names = useState<string[]>(`content-categories-${scope}`, () => scope === 'work' ? [...WORK_CATEGORIES] : [])
  const loaded = useState<boolean>(`content-categories-${scope}-loaded`, () => false)

  async function load() {
    if (loaded.value)
      return
    try {
      const res = await contentApi.categories(scope)
      if (!res?.success)
        return
      if (Array.isArray(res.data) && (scope === 'skill' || res.data.length))
        names.value = res.data.map(item => item.name)
      loaded.value = true
    }
    catch {
      // 保持当前列表，下次打开时重试
    }
  }

  return { names, load }
}
