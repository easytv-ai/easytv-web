import { computed, shallowRef, watch } from 'vue'
import { canvasRefSupport, imageReferenceIssue, imageReferenceRule, type ImageSlot } from '~/utils/canvas-reference-support'
import type { GenerationModelDetail } from '~/types/creative'

type Picture = { key: string, url?: string, width?: number, height?: number, role?: ImageSlot }
type Translate = (key: string, params: Record<string, number>) => string

/** 只测原图。缩略图可能经过 CDN 缩放，不能当作网关收到的像素。 */
export function imagePixelSize(src: string) {
  return new Promise<{ width: number, height: number }>((resolve) => {
    const unknown = () => resolve({ width: 0, height: 0 })
    if (!src || typeof Image === 'undefined')
      return unknown()
    const img = new Image()
    const timer = setTimeout(unknown, 10000)
    img.onload = () => {
      clearTimeout(timer)
      resolve({ width: img.naturalWidth, height: img.naturalHeight })
    }
    img.onerror = () => {
      clearTimeout(timer)
      unknown()
    }
    img.src = src
  })
}

export async function checkReferenceImages(detail: GenerationModelDetail | null | undefined, pictures: Picture[], t: Translate, kind = 'video') {
  const issues: Record<string, string> = {}
  const support = canvasRefSupport({ kind, detail })
  const max = support.maxCount.reference_image
  let referenceCount = 0
  const probes = new Map<string, ReturnType<typeof imagePixelSize>>()
  await Promise.all(pictures.map(async (item) => {
    if (!item.role || item.role === 'reference_image') {
      referenceCount++
      if (support.known && !support.roles.has('reference_image')) {
        issues[item.key] = t('canvas.workspace.modelNoRefImage', {})
        return
      }
      if (max != null && referenceCount > max) {
        issues[item.key] = t('canvas.inspector.refImageMax', { n: max })
        return
      }
    }
    const rule = imageReferenceRule(detail, item.role || 'reference_image', kind)
    if (!rule?.min_side_length && !rule?.max_side_length && !rule?.max_aspect_ratio)
      return
    let { width = 0, height = 0 } = item
    if (item.url && !(width > 0 && height > 0)) {
      const probe = probes.get(item.url) || imagePixelSize(item.url)
      probes.set(item.url, probe)
      const pixels = await probe
      width = pixels.width
      height = pixels.height
    }
    const issue = imageReferenceIssue(rule, width, height)
    if (issue)
      issues[item.key] = t(issue.key, issue.params)
  }))
  return issues
}

export function useCanvasReferenceImages(
  detail: () => GenerationModelDetail | null | undefined,
  pictures: () => Picture[],
  t: Translate,
  kind: () => string = () => 'video',
) {
  const issues = shallowRef<Record<string, string>>({})
  const pending = shallowRef(false)
  watch([detail, pictures, kind] as const, async ([model, items, type], _, onCleanup) => {
    let stale = false
    onCleanup(() => { stale = true })
    issues.value = {}
    pending.value = true
    const next = await checkReferenceImages(model, items, t, type)
    if (!stale) {
      issues.value = next
      pending.value = false
    }
  }, { immediate: true })
  const warning = computed(() => Object.values(issues.value)[0] || '')
  return { issues, warning, pending }
}
