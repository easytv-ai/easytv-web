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
  const shortcuts = shallowRef<Skill[]>([])

  // 快请求直接替换技能，慢请求再切到骨架。等待期间旧技能不可点击。
  watch(loading, (busy, _, onCleanup) => {
    if (!busy || !shortcuts.value.length)
      return
    const timer = setTimeout(() => { shortcuts.value = [] }, 160)
    onCleanup(() => clearTimeout(timer))
  })

  async function refresh(tag: string) {
    const request = ++revision
    const category = skillCategories.get(tag) ?? tag
    failed.value = false
    const cached = cache.get(category)
    loading.value = !cached
    if (cached) {
      items.value = cached
      shortcuts.value = otherHomeSkills(cached, tag)
      return
    }
    items.value = []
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
      shortcuts.value = otherHomeSkills(items.value, tag)
      cache.set(category, items.value)
    }
    catch {
      if (request === revision)
        failed.value = true
    }
    finally {
      if (request === revision) {
        if (failed.value)
          shortcuts.value = []
        loading.value = false
      }
    }
  }

  onMounted(() => refresh(activeTag()))
  watch(activeTag, refresh)
  return { shortcuts, items, loading, failed, retry: () => refresh(activeTag()) }
}
