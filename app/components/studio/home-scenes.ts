import skillApi from '~/api/skill'
import { useStudioPaged } from '~/composables/useStudioPaged'
import type { Skill } from '~/types/creative'

/** 首页快捷栏与技能库使用同一个公开列表，浏览作品不改变创作上下文。 */
export function useHomeSkills() {
  const skills = useStudioPaged<Skill>({
    pageSize: 48,
    async fetch(page, pageSize) {
      try {
        const res = await skillApi.list({ page, page_size: pageSize })
        return res?.success ? res.data : null
      }
      catch {
        return null
      }
    },
  })
  onMounted(skills.reload)
  return skills
}
