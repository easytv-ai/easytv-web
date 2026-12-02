import taskApi from '~/api/task'
import type { GenerationModel } from '~/types/creative'
import { prettyModelSlug, shortModelName } from '~/utils/model-name'

/**
 * 模型标识 → 用户可见名称。
 *
 * 名称的唯一来源是后台「模型定价 → 展示名」（model_price.label）：
 * 配了就用配置值，没配就回退到模型标识的可读形式。模型清单只拉一次，
 * 和画布共用 generation-models 这组 state。
 */
export function useModelDisplayName() {
  const models = useState<GenerationModel[]>('generation-models', () => [])
  const loaded = useState('generation-models-loaded', () => false)
  // 独立 loading 标记：画布自己的 loadGenerationModels 也用 loaded，不能抢它的语义
  const loading = useState('generation-models-loading', () => false)

  /** 需要展示历史任务 / 画布节点里的模型名时调用；失败不阻塞页面，回退模型标识 */
  async function ensure() {
    if (loaded.value || models.value.length)
      return models.value
    // 占位去重：同页多个组件同时 ensure 时只打一次接口
    if (loading.value)
      return models.value
    loading.value = true
    try {
      const res = await taskApi.models()
      if (res?.success && Array.isArray(res.data)) {
        models.value = res.data
        loaded.value = true
      }
    }
    catch {
      // 清单拿不到就按模型标识展示，不影响页面主体
    }
    finally {
      loading.value = false
    }
    return models.value
  }

  const byModel = computed(() => {
    const map = new Map<string, GenerationModel>()
    for (const item of models.value) {
      map.set(item.model, item)
      // 活动价的旧配置会把模型名转小写，查名时兼容一下
      map.set(item.model.toLowerCase(), item)
    }
    return map
  })

  /** 只有模型标识时用：清单里没有（历史 / 已下架）就按标识生成可读名 */
  function displayName(model: string) {
    const id = String(model || '').trim()
    if (!id)
      return ''
    const hit = byModel.value.get(id)
    return hit ? shortModelName(hit) : prettyModelSlug(id)
  }

  /** 清单条目本身已经有 label 时用 */
  function displayNameOf(item: Pick<GenerationModel, 'model' | 'label'> | null | undefined) {
    return item ? shortModelName(item) : ''
  }

  return { models, loaded, ensure, displayName, displayNameOf }
}
