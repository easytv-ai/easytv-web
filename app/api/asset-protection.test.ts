import { describe, expect, it, vi } from 'vitest'
import assetApi from './asset'
import canvasApi from './canvas'
import styleApi from './style'
import subjectApi from './subject'
import http from './http'
import projectApi from './project'
import skillApi from './skill'
import taskApi from './task'

vi.mock('~/api/http', () => ({ default: { delete: vi.fn(), post: vi.fn(), get: vi.fn(), put: vi.fn() } }))

describe('素材列表移除和项目保护', () => {
  it.each(['library', 'generated', 'upload'] as const)('单条和批量删除仅提交 %s 范围内明确选中的 ID', async (scope) => {
    const data = { removed: [5], missing: [7] }
    const request = vi.mocked(http.post).mockReset().mockResolvedValue({ success: true, data })
    await assetApi.remove(scope, [5], [])
    expect((await assetApi.remove(scope, [5, 7], [5])).data).toEqual(data)
    expect(request.mock.calls).toEqual([
      ['/user/asset/remove', { scope, ids: [5], purge_files: true, purge_ids: [] }],
      ['/user/asset/remove', { scope, ids: [5, 7], purge_files: true, purge_ids: [5] }],
    ])
  })

  it('仅明确取消最后一个收录入口时允许直接复核文件，保留原始分类校验', async () => {
    const put = vi.mocked(http.put).mockReset()
    await assetApi.setLibrary(3, 'scene', '')
    await assetApi.setLibrary(3, 'prop', 'scene', true)
    await assetApi.setLibrary(3, '', 'prop')
    await assetApi.setLibrary(3, '', 'prop', true)
    expect(put.mock.calls).toEqual([
      ['/user/asset/3/library', { category: 'scene', previous_category: '' }],
      ['/user/asset/3/library', { category: 'prop', previous_category: 'scene' }],
      ['/user/asset/3/library', { category: '', previous_category: 'prop' }],
      ['/user/asset/3/library', { category: '', previous_category: 'prop', purge_files: true }],
    ])
  })

  it('统一资产清理仅在确认时请求直接复核，保留服务暂停状态', async () => {
    const data = { removed: [3], missing: [], files_paused: true }
    const post = vi.mocked(http.post).mockReset().mockResolvedValueOnce({ success: true, data })
    await assetApi.previewCleanup(0)
    expect(post).not.toHaveBeenCalled()
    expect((await assetApi.cleanup(['unused'], [3])).data).toEqual(data)
    expect(post.mock.calls).toEqual([['/user/asset/cleanup', { filters: ['unused'], ids: [3], purge_files: true }]])
  })

  it('分别查询生成和上传即将到期的数量', async () => {
    const get = vi.mocked(http.get).mockReset()
    await assetApi.expiring('generated')
    await assetApi.expiring('upload')
    expect(get.mock.calls).toEqual([
      ['/user/asset/expiring', { source: 'generated', page: 1, page_size: 1 }],
      ['/user/asset/expiring', { source: 'upload', page: 1, page_size: 1 }],
    ])
  })

  it('删除项目只移入回收站，保留服务端给出的到期时间', async () => {
    const move = vi.mocked(http.delete).mockReset()
    const post = vi.mocked(http.post).mockReset()
    const data = { items: [{ id: 11, trash_expires_at: 1800513262 }], total: 1 }
    const list = vi.mocked(http.get).mockReset().mockResolvedValueOnce({ success: true, data })
    await projectApi.remove(11)
    expect((await projectApi.trash({ page: 1 })).data).toEqual(data)
    expect(move.mock.calls).toEqual([['/user/project/11']])
    expect(list.mock.calls).toEqual([['/user/project/trash', { page: 1 }]])
    expect(post).not.toHaveBeenCalled()
  })

  it('先请求未收录记录数量，仅明确选择随行时附加参数', async () => {
    const preview = vi.mocked(http.get).mockReset()
    const move = vi.mocked(http.delete).mockReset()
    await projectApi.trashPreview(11)
    expect(preview.mock.calls).toEqual([['/user/project/11/trash-preview']])
    expect(move).not.toHaveBeenCalled()
    await projectApi.remove(11, false)
    await projectApi.remove(12, true)
    expect(move.mock.calls).toEqual([['/user/project/11'], ['/user/project/12?trash_assets=true']])
  })

  it('派生任务使用操作所在画布，重拍即便无重抽原因也会提交来源', async () => {
    const post = vi.mocked(http.post).mockReset()
    const source = { canvas_id: 73 }
    await taskApi.retake(1, source)
    await taskApi.extend(2, source)
    await taskApi.upscale(3, source)
    await taskApi.upscaleAsset(4, source)
    expect(post.mock.calls).toEqual([
      ['/user/task/1/retake', source],
      ['/user/task/2/extend', source],
      ['/user/task/3/upscale', source],
      ['/user/asset/4/upscale', source],
    ])
  })

  it('跨画布粘贴请求原子导入，复用素材暂存到明确画布', async () => {
    const post = vi.mocked(http.post).mockReset()
    await assetApi.importAssets([2, 9], 8)
    await assetApi.hold([3], 8)
    expect(post.mock.calls).toEqual([
      ['/user/asset/import', { asset_ids: [2, 9], canvas_id: 8, atomic: true }],
      ['/user/asset/hold', { ids: [3], canvas_id: 8 }],
    ])
  })

  it('单张画布回收、恢复和历史版本恢复只走画布对应端点', async () => {
    const move = vi.mocked(http.delete).mockReset()
    const get = vi.mocked(http.get).mockReset()
    const post = vi.mocked(http.post).mockReset()
    await canvasApi.remove(37)
    await canvasApi.trash({ page: 2, page_size: 20 })
    await canvasApi.restore(37)
    await canvasApi.restoreVersion(37, 8)
    expect(move.mock.calls).toEqual([['/user/canvas/37']])
    expect(get.mock.calls).toEqual([['/user/canvas/trash', { page: 2, page_size: 20 }]])
    expect(post.mock.calls).toEqual([['/user/canvas/37/restore'], ['/user/canvas/37/versions/8/restore']])
  })

  it('删除主体和风格不调用素材删除或清理端点', async () => {
    const move = vi.mocked(http.delete).mockReset()
    const post = vi.mocked(http.post).mockReset()
    await subjectApi.remove(81)
    await styleApi.remove(92)
    expect(move.mock.calls).toEqual([['/user/subject/81'], ['/user/style/92']])
    expect(post).not.toHaveBeenCalled()
  })

  it('管理员查看团队回收站与清空前仅核对本人列表分开查询', async () => {
    const list = vi.mocked(http.get).mockReset()
    await projectApi.trash({ page: 1, include_managed: true })
    await projectApi.trash({ page: 1 })
    expect(list.mock.calls).toEqual([
      ['/user/project/trash', { page: 1, include_managed: true }],
      ['/user/project/trash', { page: 1 }],
    ])
  })

  it('支持恢复整批画布和手动指定旧项目画布', async () => {
    const post = vi.mocked(http.post).mockReset()
    await projectApi.restore(11)
    await projectApi.restore(12, [4, 7])
    await projectApi.restore(13, undefined, true)
    await projectApi.restore(13, [], true)
    await projectApi.restore(14, [3, 15], true)
    expect(post.mock.calls).toEqual([
      ['/user/project/11/restore', {}],
      ['/user/project/12/restore', { canvas_ids: [4, 7] }],
      ['/user/project/13/restore?choose_independent=true', {}],
      ['/user/project/13/restore?choose_independent=true', { canvas_ids: [] }],
      ['/user/project/14/restore?choose_independent=true', { canvas_ids: [3, 15] }],
    ])
  })

  it('项目彻底删除保留不可删除原因，不连带调用资产删除', async () => {
    const blocked = { success: false, message: 'blocked', data: { reason: 'project_purge_blocked' } }
    const request = vi.mocked(http.delete).mockReset().mockResolvedValueOnce(blocked)
    expect(await projectApi.purge(11, 'a+b')).toEqual(blocked)
    expect(request.mock.calls).toEqual([['/user/project/11/purge?revision=a%2Bb&remove_unused=false']])
  })

  it('项目预览只读，同步清理需显式提交版本及同意', async () => {
    const preview = vi.mocked(http.get).mockReset()
    const purge = vi.mocked(http.delete).mockReset()
    await projectApi.purgePreview(11)
    expect(preview.mock.calls).toEqual([['/user/project/11/purge-preview']])
    expect(purge).not.toHaveBeenCalled()
    await projectApi.purge(11, 'v2', true)
    expect(purge.mock.calls).toEqual([['/user/project/11/purge?revision=v2&remove_unused=true&purge_files=true']])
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
