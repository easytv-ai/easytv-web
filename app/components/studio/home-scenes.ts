import skillApi from '~/api/skill'
import type { Skill } from '~/types/creative'
import { isCommerceHome, otherHomeSkills } from './home-commerce'

// 成片和技能分类有几组名称不同，其余按同名匹配。
const skillCategories = new Map([
  ['电影美学', '专业影视'],
  ['短剧', '短剧漫剧'],
  ['动画游戏', '动漫游戏'],
  ['音乐 MV', '音乐MV'],
])

export function useHomeSkills(activeTag: () => string) {
  const items = shallowRef<Skill[]>([])
  const loading = ref(true)
  const failed = ref(false)
  const cache = new Map<string, Skill[]>()
  let revision = 0
  const shortcuts = computed(() => otherHomeSkills(items.value, activeTag()))

  async function refresh(tag: string) {
    const request = ++revision
    const category = skillCategories.get(tag) ?? tag
    failed.value = false
    items.value = cache.get(category) ?? []
    loading.value = !cache.has(category)
    if (!loading.value)
      return
    try {
      const result = await skillApi.list({
        page: 1,
        page_size: isCommerceHome(tag) ? 24 : 8,
        category: category || undefined,
      })
      if (request !== revision)
        return
      if (!result?.success || !result.data) {
        failed.value = true
        return
      }
      items.value = result.data.items
      cache.set(category, items.value)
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
  return { shortcuts, items, loading, failed }
}
