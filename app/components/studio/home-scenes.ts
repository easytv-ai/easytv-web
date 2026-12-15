import contentApi, { type Industry, type IndustryTool } from '~/api/content'
import skillApi from '~/api/skill'
import type { Skill } from '~/types/creative'

const defaultTools: IndustryTool[] = ['remake', 'canvas', 'edit']

// 仅兼容尚未提供 /industry 的 API。临时编号不会传给画布或服务端。
function legacyIndustries(): Industry[] {
  const preset = (id: number, name: string, icon: string, input: Industry['input_kind'], skill: string, work: string, title: string, placeholder: string, tools = defaultTools): Industry => ({
    id, name, icon, input_kind: input, skill_category: skill, work_category: work,
    title, placeholder, tools, background: '', text_model: '', ratio: '',
  })
  return [
    preset(-1, '全能创作', 'sparkles', 'image', '', '', '', ''),
    preset(-2, '短剧漫剧', 'clapperboard', 'script', '短剧漫剧', '短剧', '今天，想讲个什么故事？', '粘贴故事梗概，或上传 TXT、Markdown 剧本。', ['canvas', 'edit', 'remake']),
    preset(-3, '电商带货', 'shopping-bag', 'image', '商业广告', '商业广告', '今天，想展示哪款商品？', '上传商品图，描述核心卖点、目标人群和使用场景。', ['remake', 'edit', 'canvas']),
    preset(-4, '品牌广告', 'aperture', 'image', '商业广告', '商业广告', '想让观众记住什么？', '说说品牌、受众和想传达的信息，或上传视觉参考图。', ['canvas', 'remake', 'edit']),
    preset(-5, '音乐 MV', 'music', 'audio', '音乐MV', '音乐 MV', '给这首歌配一幅画面', '上传音乐，描述歌曲情绪、节奏和你想看到的画面。', ['edit', 'canvas', 'remake']),
    preset(-6, '游戏宣传', 'gamepad-2', 'video', '动漫游戏', '动画游戏', '想展示哪段游戏高光？', '上传游戏片段，描述玩法亮点、角色和宣传片风格。', ['edit', 'remake', 'canvas']),
    preset(-7, '动画短片', 'film', 'image', '动漫游戏', '动画游戏', '想让谁动起来？', '上传角色参考图，描述故事、动作和动画风格。', ['canvas', 'edit', 'remake']),
  ]
}

export function useHomeIndustries() {
  const industries = shallowRef<Industry[]>([])
  const selected = ref<number>()
  const current = computed(() => industries.value.find(item => item.id === selected.value) ?? industries.value[0])
  const tools = computed(() => current.value ? current.value.tools ?? [] : defaultTools)
  const shortcuts = shallowRef<Skill[]>([])
  const loading = ref(true)
  const failed = ref(false)
  const cache = new Map<number, Skill[]>()
  let revision = 0

  async function refresh(id = 0) {
    const request = ++revision
    failed.value = false
    shortcuts.value = cache.get(id) ?? []
    loading.value = !cache.has(id)
    if (!loading.value)
      return
    try {
      const result = id > 0
        ? await contentApi.industrySkills(id)
        : await skillApi.list({ page: 1, page_size: 4, category: current.value?.skill_category || undefined })
      if (request !== revision)
        return
      if (!result?.success || !result.data) {
        failed.value = true
        return
      }
      const items = Array.isArray(result.data) ? result.data : result.data.items
      shortcuts.value = items
      cache.set(id, items)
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

  onMounted(async () => {
    const res = await contentApi.industries().catch(() => null)
    if (res?.success && Array.isArray(res.data))
      industries.value = res.data
    else if (res?.statusCode === 404)
      industries.value = legacyIndustries()
    if (!industries.value.length)
      void refresh()
  })
  watch(current, item => refresh(item?.id))
  return { industries, selected, current, tools, shortcuts, loading, failed }
}
