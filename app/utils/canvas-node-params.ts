/**
 * 生成时把模型与参数记回节点（批量生成落到画布的是带参生成器组，不是空节点）。
 * 只留 Inspector 初始化会读的那几个键（API.md 32.7 的 data.params 消费链）。
 * 有声、智能改写、水印，以及图片参数表里的尺寸和输出格式会跟着节点走；种子是一次性的，记了会让下一次生成带上旧值。
 */

export const NODE_PARAM_KEYS = ['ratio', 'clarity', 'quality', 'size', 'resolution', 'duration', 'mode', 'lang', 'voice', 'audioKind', 'mood', 'audio', 'prompt_extend', 'watermark', 'output_format', 'sequential_image_generation', 'background', 'moderation', 'output_compression', 'aspect_ratio'] as const

type ModelFields = readonly { name: string }[]

/** 画布统一用 ratio，部分模型的动态参数表只提供 aspect_ratio。 */
export function nodeRatio(params?: Record<string, unknown> | null): string | undefined {
  for (const value of [params?.ratio, params?.aspect_ratio]) {
    if (typeof value === 'string' && value.trim())
      return value.trim()
  }
}

export function pickNodeParams(params: Record<string, unknown> | null | undefined, fields: ModelFields = []): Record<string, unknown> | undefined {
  if (!params)
    return undefined
  const out: Record<string, unknown> = {}
  for (const key of NODE_PARAM_KEYS) {
    const value = params[key]
    if (value === undefined || value === null || value === '')
      continue
    out[key] = value
  }
  // 模型动态控件只记参数表声明的标量。种子和批次数量只对本次生成生效。
  for (const { name } of fields) {
    if (name === 'seed' || name === 'count' || name === 'n')
      continue
    const value = params[name]
    if ((typeof value === 'string' && value !== '') || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)))
      out[name] = value
  }
  return Object.keys(out).length ? out : undefined
}

/** 写回节点的补丁：模型 + 白名单参数；没有可记的参数时保留节点上原有的 */
export function nodeGeneratePatch(model: string, params: Record<string, unknown> | null | undefined, fields?: ModelFields) {
  const picked = pickNodeParams(params, fields)
  const patch: { model?: string, params?: Record<string, unknown> } = {}
  if (model)
    patch.model = model
  if (picked)
    patch.params = picked
  return patch
}
