import skillApi from '~/api/skill'
import type { Skill } from '~/types/creative'

// 成片和技能分类有几组名称不同，其余按同名匹配。
const skillCategories = new Map([
  ['电影美学', '专业影视'],
  ['短剧', '短剧漫剧'],
  ['动画游戏', '动漫游戏'],
  ['音乐 MV', '音乐MV'],
])

export function useHomeSkills(activeTag: () => string) {
  const shortcuts = shallowRef<Skill[]>([])
  const loading = ref(true)
  const failed = ref(false)
  const cache = new Map<string, Skill[]>()
  let revision = 0

  async function refresh(tag: string) {
    const request = ++revision
    const category = skillCategories.get(tag) ?? tag
    failed.value = false
    shortcuts.value = cache.get(category) ?? []
    loading.value = !cache.has(category)
    if (!loading.value)
      return
    try {
      const result = await skillApi.list({ page: 1, page_size: 4, category: category || undefined })
      if (request !== revision)
        return
      if (!result?.success || !result.data) {
        failed.value = true
        return
      }
      shortcuts.value = result.data.items
      cache.set(category, shortcuts.value)
    }
    catch {
      if (request === revision)
        failed.value = true
    }
    finally {
      if (request === revision)
        loading.value = false
    }
  }

  onMounted(() => refresh(activeTag()))
  watch(activeTag, refresh)
  return { shortcuts, loading, failed }
}
