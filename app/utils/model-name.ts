import type { GenerationModel } from '~/types/creative'

/** 从模型 id 抽出可读短名：provider/gpt-image-2.5 → Gpt Image 2.5 */
export function prettyModelSlug(id: string) {
  const slug = id.split(/[/:]/).pop() || id
  return slug.replace(/[-_]+/g, ' ').replace(/\b([a-z])/g, c => c.toUpperCase())
}

/**
 * 用户可见的模型名：后台「模型定价 → 展示名」配的 label 优先，
 * 没配（空或与模型标识相同）时回退到模型标识的可读形式。
 * 不再按长度丢弃 label——长名字交给界面截断，不能悄悄换回模型标识。
 */
export function shortModelName(item: Pick<GenerationModel, 'model' | 'label'>) {
  const id = String(item.model || '').trim()
  const label = String(item.label || '').trim()
  if (label && label !== id)
    return label
  return prettyModelSlug(id) || label
}
