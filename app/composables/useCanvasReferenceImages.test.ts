import { afterEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import { checkReferenceImages, useCanvasReferenceImages } from './useCanvasReferenceImages'
import type { GenerationModelDetail } from '~/types/creative'

function model(min: number) {
  return { params: { video: { properties: { input_references: { media_constraints: {
    first_frame: { min_side_length: 100 },
    last_frame: { min_side_length: 300 },
    reference_image: { min_side_length: min, max_side_length: 8000, max_aspect_ratio: 8 },
  } } } } } } as unknown as GenerationModelDetail
}
const t = (key: string, params: Record<string, number>) => [key, params.width, params.height, params.limit].join(' ')
afterEach(() => { vi.unstubAllGlobals() })

it('分别按首帧、尾帧和参考图的边长、比例判定，缺少模型限制或像素时不误报', async () => {
  const issues = await checkReferenceImages(model(240), [
    { key: 'first', role: 'first_frame', width: 120, height: 500 },
    { key: 'last', role: 'last_frame', width: 299, height: 500 },
    { key: 'min', width: 239, height: 400 },
    { key: 'max', width: 2000, height: 8001 },
    { key: 'wide', width: 1921, height: 240 },
    { key: 'tall', width: 240, height: 1920 },
    { key: 'unknown' },
  ], t)
  expect(issues).toEqual({
    last: 'canvas.shared.imageMinSide 299 500 300',
    min: 'canvas.shared.imageMinSide 239 400 240',
    max: 'canvas.shared.imageMaxSide 2000 8001 8000',
    wide: 'canvas.shared.imageMaxRatio 1921 240 8',
  })
  expect(await checkReferenceImages(null, [{ key: 'unknown', width: 1, height: 1 }], t)).toEqual({})
})

it('替换图超过模型张数上限时只标记多出的素材，模型不收参考图时逐张提示', async () => {
  const pictures = [{ key: 'role' }, { key: 'scene' }]
  const detail = (max: number) => ({ params: { video: { properties: { input_references: {
    media_constraints: { reference_image: { max_count: max } },
  } } } } } as unknown as GenerationModelDetail)
  const translate = (key: string) => key
  expect(await checkReferenceImages(detail(1), pictures, translate)).toEqual({ scene: 'canvas.inspector.refImageMax' })
  expect(await checkReferenceImages(detail(0), pictures, translate)).toEqual({
    role: 'canvas.workspace.modelNoRefImage', scene: 'canvas.workspace.modelNoRefImage',
  })
})

it('切换模型后移除旧叉号，旧图加载晚到不覆盖当前结果', async () => {
  const probes: Array<{ onload(): void }> = []
  vi.stubGlobal('Image', class {
    naturalWidth = 120
    naturalHeight = 480
    onload() {}
    constructor() { probes.push(this) }
  })
  const detail = shallowRef(model(240))
  const scope = effectScope()
  const state = scope.run(() => useCanvasReferenceImages(() => detail.value, () => [{ key: 'a', url: '/original' }], t))!
  probes[0]!.onload()
  await vi.waitFor(() => expect(state.warning.value).toContain('120 480 240'))
  detail.value = model(300)
  await nextTick()
  detail.value = model(120)
  await nextTick()
  probes[2]!.onload()
  await vi.waitFor(() => expect(state.pending.value).toBe(false))
  probes[1]!.onload()
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(state.issues.value).toEqual({})
  scope.stop()
})
