import { describe, expect, it } from 'vitest'
import { assetTrashPreview } from './asset-trash-preview'

const empty = { trashed: [], missing: [], in_use: [], protected: [], legacy_bytes: 0, retained_bytes: 0, unresolved_count: 0, releasable_bytes: 0 }

describe('移到回收站前的预览', () => {
  it('去重、分批，不把缺失、受保护和旧接口的使用中素材提交给删除接口', async () => {
    const calls: number[][] = []
    const ids = Array.from({ length: 103 }, (_, i) => i + 1)
    const result = await assetTrashPreview([...ids, 1, 102], async batch => {
      calls.push(batch)
      if (batch.length === 100)
        return { ...empty, trashed: batch, legacy_bytes: 1000 }
      return { ...empty, protected: [101], in_use: [{ id: 102, name: '' }], missing: [103], legacy_bytes: 200, retained_bytes: 200, unresolved_count: 1 }
    })
    expect(calls.map(batch => batch.length)).toEqual([100, 3])
    expect(result).toEqual({ eligible: ids.slice(0, 100), protectedCount: 2, missing: 1, legacy: 1200, retained: 200, unresolved: 1, releasable: 0 })
  })

  it('预览不可用、不完整或自相矛盾时不展示错误的容量或数量', async () => {
    expect(await assetTrashPreview([1], async () => null)).toBeNull()
    expect(await assetTrashPreview([1], async () => empty)).toBeNull()
    expect(await assetTrashPreview([1], async () => ({ ...empty, trashed: [1], protected: [1] }))).toBeNull()
  })
})
