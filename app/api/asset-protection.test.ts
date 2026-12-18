import { describe, expect, it, vi } from 'vitest'
import assetApi from './asset'
import http from './http'
import projectApi from './project'
import skillApi from './skill'

vi.mock('~/api/http', () => ({ default: { delete: vi.fn(), post: vi.fn(), get: vi.fn() } }))

describe('素材回收保护', () => {
  it('仅对确认过的 ID 发起单项或批量彻底删除，保留保护原因和文件结果', async () => {
    const blocked = { success: false, message: 'protected', data: { reason: 'asset_protected' } }
    const partial = { success: true, data: { purged: [5], retained: [5], protected: [7] } }
    const one = vi.mocked(http.delete).mockReset().mockResolvedValueOnce(blocked)
    const many = vi.mocked(http.post).mockReset().mockResolvedValueOnce(partial)
    expect(await assetApi.purge(7)).toEqual(blocked)
    expect(await assetApi.purgeMany([5, 7])).toEqual(partial)
    expect(one.mock.calls).toEqual([['/user/asset/7/purge']])
    expect(many.mock.calls).toEqual([['/user/asset/batch-purge', { ids: [5, 7] }]])
  })

  it('项目彻底删除保留不可删除原因，不连带调用资产删除', async () => {
    const blocked = { success: false, message: 'blocked', data: { reason: 'project_purge_blocked' } }
    const request = vi.mocked(http.delete).mockReset().mockResolvedValueOnce(blocked)
    expect(await projectApi.purge(11)).toEqual(blocked)
    expect(request.mock.calls).toEqual([['/user/project/11/purge']])
  })

  it.each(['asset_protected', 'in_use'])('保留 %s 原因，不附加强制删除参数或重试', async (reason) => {
    const request = vi.mocked(http.delete).mockReset()
    const response = { success: false, data: { reason } }
    request.mockResolvedValueOnce(response)
    expect(await assetApi.remove(13)).toEqual(response)
    expect(request.mock.calls).toEqual([['/user/asset/13']])
  })

  it('容量和移入预览仅调用只读接口', async () => {
    const preview = vi.mocked(http.post).mockReset()
    const summary = vi.mocked(http.get).mockReset()
    await assetApi.deletePreview([1, 2])
    await assetApi.storageSummary()
    expect(summary.mock.calls).toEqual([['/user/asset/storage-summary']])
    expect(preview.mock.calls).toEqual([['/user/asset/delete-preview', { ids: [1, 2] }]])
  })

  it('区分撤回送审和下架，回传打开弹窗时看到的版本', async () => {
    const action = vi.mocked(http.post).mockReset()
    await skillApi.withdraw(13, 'pending', 7)
    await skillApi.withdraw(13, 'published', 6, 7)
    await skillApi.withdraw(13, 'published')
    await skillApi.withdraw(13, 'pending')
    expect(action.mock.calls).toEqual([
      ['/user/skill/13/withdraw?target=pending&pending_version_id=7'],
      ['/user/skill/13/withdraw?target=published&published_version_id=6&pending_version_id=7'],
      ['/user/skill/13/withdraw?target=published&published_version_id=0&pending_version_id=0'],
      ['/user/skill/13/withdraw?target=pending&pending_version_id=0'],
    ])
  })

  it('批量移到回收站时保留新旧保护结果和未找到项', async () => {
    const data = { trashed: [1], in_use: [{ id: 2, name: 'A' }], protected: [3], missing: [4] }
    const request = vi.mocked(http.post).mockReset().mockResolvedValueOnce({ success: true, data })
    const ids = [1, 2, 3, 4]
    expect((await assetApi.trashMany(ids)).data).toEqual(data)
    expect(request.mock.calls).toEqual([['/user/asset/delete', { ids }]])
  })
})
