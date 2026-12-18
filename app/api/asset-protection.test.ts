import { describe, expect, it, vi } from 'vitest'
import assetApi from './asset'
import http from './http'
import projectApi from './project'
import skillApi from './skill'

vi.mock('~/api/http', () => ({ default: { delete: vi.fn(), post: vi.fn(), get: vi.fn() } }))

describe('素材列表移除和项目保护', () => {
  it.each(['library', 'generated', 'upload'] as const)('单条和批量删除仅提交 %s 范围内明确选中的 ID', async (scope) => {
    const data = { removed: [5], missing: [7] }
    const request = vi.mocked(http.post).mockReset().mockResolvedValue({ success: true, data })
    await assetApi.remove(scope, [5])
    expect((await assetApi.remove(scope, [5, 7])).data).toEqual(data)
    expect(request.mock.calls).toEqual([
      ['/user/asset/remove', { scope, ids: [5] }],
      ['/user/asset/remove', { scope, ids: [5, 7] }],
    ])
  })

  it('项目彻底删除保留不可删除原因，不连带调用资产删除', async () => {
    const blocked = { success: false, message: 'blocked', data: { reason: 'project_purge_blocked' } }
    const request = vi.mocked(http.delete).mockReset().mockResolvedValueOnce(blocked)
    expect(await projectApi.purge(11)).toEqual(blocked)
    expect(request.mock.calls).toEqual([['/user/project/11/purge']])
  })

  it('容量查询继续调用只读接口', async () => {
    const summary = vi.mocked(http.get).mockReset()
    await assetApi.storageSummary()
    expect(summary.mock.calls).toEqual([['/user/asset/storage-summary']])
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
})
