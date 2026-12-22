import { beforeEach, describe, expect, it, vi } from 'vitest'
import assetApi from '~/api/asset'
import type { Asset } from '~/types/creative'
import { useAssetPickerSelection } from './useAssetPickerSelection'

vi.mock('~/api/asset', () => ({ default: { get: vi.fn() } }))
const a = { id: 1, url: 'a' } as Asset
const b = { id: 2, url: 'b' } as Asset

describe('素材选择器的并发删除保护', () => {
  beforeEach(() => { vi.mocked(assetApi.get).mockReset() })

  it('并发移除后同时丢弃选中和预览，保留其他页的选择', () => {
    const ui = useAssetPickerSelection(() => false)
    ui.togglePick(a)
    ui.togglePick(b)
    ui.preview.value = a
    ui.discard(a.id)
    expect(ui.preview.value).toBeNull()
    expect(ui.isPicked(a.id)).toBe(false)
    expect(ui.selected.value).toEqual([b])
    expect(ui.selectionOrder.value.get(b.id)).toBe(1)
  })

  it('附件返回原标签后校验旧勾选，失去最后入口的素材不可提交', async () => {
    const ui = useAssetPickerSelection(() => false)
    ui.togglePick(a)
    expect(await ui.validate(ui.selected.value, () => true)).toBe(true)
    expect(assetApi.get).not.toHaveBeenCalled()
    ui.markStale()
    ui.togglePick(b)
    vi.mocked(assetApi.get).mockResolvedValueOnce({ success: true, data: { ...a, source_removed_at: 171 } })
    expect(await ui.validate(ui.selected.value, () => true)).toBe(false)
    expect(ui.selected.value).toEqual([b])
    expect(assetApi.get).toHaveBeenCalledExactlyOnceWith(1)
  })

  it('有收录入口可继续选择，中途切换空间不会清除新会话同一项', async () => {
    const ui = useAssetPickerSelection(() => true)
    ui.togglePick(a)
    ui.markStale()
    vi.mocked(assetApi.get).mockResolvedValueOnce({ success: true, data: { ...a, source_removed_at: 73, library_category: 'video' } })
    expect(await ui.validate(ui.selected.value, () => true)).toBe(true)
    ui.markStale()
    let active = true
    vi.mocked(assetApi.get).mockResolvedValueOnce({ success: false })
    const late = ui.validate(ui.selected.value, () => active)
    active = false
    ui.reset()
    ui.togglePick(a)
    expect(await late).toBe(false)
    expect(ui.selected.value).toEqual([a])
  })
})
