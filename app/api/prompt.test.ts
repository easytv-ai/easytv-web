import { beforeEach, describe, expect, it, vi } from 'vitest'
import http from './http'
import promptApi from './prompt'

vi.mock('./http', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

describe('提示词库', () => {
  beforeEach(() => vi.clearAllMocks())

  it('公共库与个人库使用独立的列表、标签和详情接口，即使 ID 相同', async () => {
    const query = { keyword: '雨夜', tag: '外景', page: 2, page_size: 24 }
    await promptApi.list(query)
    await promptApi.tags()
    await promptApi.get(7)
    await promptApi.list(query, true)
    await promptApi.tags(true)
    await promptApi.get(7, true)
    expect(vi.mocked(http.get).mock.calls).toEqual([
      ['/prompt', query], ['/prompt/tags'], ['/prompt/7'],
      ['/user/prompt', query], ['/user/prompt/tags'], ['/user/prompt/7'],
    ])
  })

  it('另存只创建个人副本，编辑和删除只操作个人库', async () => {
    const draft = { title: '雨夜', content: '长镜头', tags: ['外景'] }
    await promptApi.save(draft)
    expect(http.post).toHaveBeenCalledWith('/user/prompt', draft)
    expect(http.put).not.toHaveBeenCalled()
    await promptApi.save(draft, 7)
    await promptApi.remove(7)
    expect(http.put).toHaveBeenCalledWith('/user/prompt/7', draft)
    expect(http.delete).toHaveBeenCalledWith('/user/prompt/7')
  })
})
