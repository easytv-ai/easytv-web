import { computed, ref, shallowRef } from 'vue'
import { isGenerationModel } from '~/utils/model-price'
import taskApi from '~/api/task'
import type { GenerationModel } from '~/types/creative'

const cacheKey = 'easytv-chat-models-v1'
const cacheMs = 60_000

// 仅用于菜单首屏。图片输入能力、视频参数和生成校验始终使用完整清单。
function cachedRows(): GenerationModel[] {
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null')
    if (cached?.expires > Date.now() && Array.isArray(cached.rows))
      return cached.rows.filter((row: GenerationModel) => row?.type === 'text' && typeof row.model === 'string' && typeof row.label === 'string')
  }
  catch { /* 禁用存储时直接请求 */ }
  return []
}

export function useChatModelMenu() {
  const full = shallowRef<GenerationModel[] | null>(null)
  const catalog = import.meta.client ? useState<GenerationModel[]>('generation-models', () => []) : null
  const models = computed(() => full.value && catalog?.value.length ? catalog.value.filter(isGenerationModel) : full.value ?? [])
  const preview = shallowRef<GenerationModel[]>([])
  const modelsLoading = ref(true)
  const previewLoading = ref(false)
  const textModels = computed(() => full.value ? models.value.filter(row => row.type === 'text') : preview.value)
  const textLoading = computed(() => !textModels.value.length && ((!full.value && previewLoading.value) || modelsLoading.value))

  function remember(rows: GenerationModel[]) {
    try {
      if (rows.some(row => row.free_enabled))
        return
      sessionStorage.setItem(cacheKey, JSON.stringify({ expires: Date.now() + cacheMs, rows }))
    }
    catch { /* 存储不可用不影响选择 */ }
  }

  async function warmTextModels() {
    if (previewLoading.value || full.value || preview.value.length)
      return
    preview.value = cachedRows()
    if (preview.value.length)
      return
    previewLoading.value = true
    try {
      const res = await taskApi.models('chat')
      if (res?.success && Array.isArray(res.data) && !full.value) {
        // 兼容尚未支持 view 参数的服务端。
        preview.value = res.data.filter(row => row.type === 'text')
        remember(preview.value)
      }
    }
    finally {
      previewLoading.value = false
    }
  }

  async function loadModels() {
    modelsLoading.value = true
    try {
      const res = await taskApi.models()
      if (res?.success && Array.isArray(res.data)) {
        if (catalog)
          catalog.value = res.data
        full.value = res.data.filter(isGenerationModel)
        preview.value = []
        remember(textModels.value)
      }
    }
    finally {
      modelsLoading.value = false
    }
  }

  return { models, modelsLoading, textModels, textLoading, warmTextModels, loadModels }
}
