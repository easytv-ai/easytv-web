import type { Prompt } from '~/types/creative'

/** 列表只需要缩略图，公共条目优先展示封面，详情优先展示效果图。 */
export function promptCover(item: Prompt) {
  return item.thumbnail_url || item.cover_url || item.result_url || ''
}

/** 私有配图随保存请求发送。选图和取消均不写入个人或团队资产库。 */
export async function preparePromptImage(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024)
    throw new Error('invalid image')
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx)
      throw new Error('canvas unavailable')
    for (const edge of [2048, 1536, 1024, 768]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const src = canvas.toDataURL('image/jpeg', 0.86)
      const prefix = 'data:image/jpeg;base64,'
      if (src.startsWith(prefix) && src.length - prefix.length <= 1024 * 1024)
        return src
    }
    throw new Error('image too large')
  }
  finally {
    image.close()
  }
}

export type PromptImages = { cover_url: string, result_url: string }

/** 编辑未变的图省略，空串明确移除。另存时只用公共条目 ID 校验已有图片。 */
export function promptImageFields(item: Prompt | undefined, editing: boolean, images: PromptImages) {
  const fields: Partial<PromptImages> & { from_prompt_id?: number } = {}
  for (const key of ['cover_url', 'result_url'] as const) {
    if (editing && images[key] === (item?.[key] || ''))
      continue
    fields[key] = images[key]
    if (!editing && item && images[key] && images[key] === item[key])
      fields.from_prompt_id = item.id
  }
  return fields
}
