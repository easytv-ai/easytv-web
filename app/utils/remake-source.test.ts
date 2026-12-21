import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyRemakePictures, fetchRemakeVideo, isRemakeFile, matchesRemakeSource, remakeAssetId, remakeAssetPatch } from './remake-source'
import type { RemakeOptions } from './remake-source'
import type { CanvasNodeData } from './canvas-node-kinds'

afterEach(() => { vi.unstubAllGlobals() })

describe('首页视频复刻', () => {
  it('只接收单条参考视频，拒绝多个资产参数及无效编号', () => {
    expect(remakeAssetId('7')).toBe(7)
    for (const value of [['7', '3'], ['7'], '7,3', '0', '-1', '1.2', '9007199254740992', null])
      expect(remakeAssetId(value)).toBe(0)
  })

  it('原片传到线上后仍能对上这次导入，分析完成后再摘掉本地文件', () => {
    const local = {
      kind: 'video', label: '原片', mode: 'idle', prompt: '', content: '',
      remakeLocal: { key: 'local-1', name: 'a.mp4', size: 4, duration: 5 },
    } as CanvasNodeData
    const identity = { sourceKey: 'local-1', sourceAssetId: 0 }
    expect(matchesRemakeSource(local, identity)).toBe(true)
    const uploading = { ...local, ...remakeAssetPatch(local, { id: 9, url: '/videos/a.mp4' }) }
    expect(uploading).toMatchObject({
      content: '/videos/a.mp4', assetId: 9,
      remakeLocal: { key: 'local-1', name: 'a.mp4', size: 4, duration: 5 },
    })
    expect(matchesRemakeSource(uploading, identity)).toBe(true)
    const analyzed = {
      ...uploading,
      viralPlan: { sourceKey: 'local-1', sourceAssetId: 9, duration: 5, width: 720, height: 1280, extra: '', shots: [{ start: 0, end: 5, text: '跑' }], entities: [] },
    } as CanvasNodeData
    expect(remakeAssetPatch(analyzed, { id: 9, url: '/videos/a.mp4' }).remakeLocal).toBeUndefined()
  })

  it('选定的角色图只替换首个人物，未识别到场景也保留场景参考', () => {
    const people = ['甲', '乙'].map(name => ({ id: name, kind: 'role' as const, name, note: '' }))
    const settings: RemakeOptions = {
      direction: '', videoModel: '', visionModel: '', resolution: '',
      pictures: {
        role: { assetId: 3, assetName: '主角', url: '/hero.png' },
        scene: { assetId: 4, assetName: '海边', url: '/sea.png' },
      },
    }
    const result = applyRemakePictures(people, settings)
    expect(result.map(e => e.assetId)).toEqual([3, undefined, 4])
    expect(result[2]?.kind).toBe('scene')
    expect(people[0]).not.toHaveProperty('assetId')
    expect(applyRemakePictures(people)).toBe(people)
  })

  it('直链有长度时给出总量，缺少长度时仍报告实际下载字节', async () => {
    const progress = vi.fn()
    for (const total of [5, 0]) {
      const headers = new Headers({ 'Content-Type': 'video/mp4' })
      if (total)
        headers.set('Content-Length', String(total))
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('video', { headers })))
      await fetchRemakeVideo('https://example.org/one.mp4', new AbortController().signal, progress)
      expect(progress).toHaveBeenLastCalledWith(5, total)
    }
  })

  it('直链不带站点凭据，拒绝网页和超限文件', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(new Response('video', { headers: { 'Content-Type': 'video/mp4' } }))
      .mockResolvedValueOnce(new Response('page', { headers: { 'Content-Type': 'text/html' } }))
      .mockResolvedValueOnce(new Response('video', { headers: { 'Content-Type': 'video/mp4', 'Content-Length': '250000000' } }))
    vi.stubGlobal('fetch', request)
    const read = (link: string) => fetchRemakeVideo(link, new AbortController().signal)
    const video = await read('https://example.org/v?id=test')
    expect(isRemakeFile(video)).toBe(true)
    expect(request.mock.calls[0]?.[1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
    await expect(read('https://example.org/share')).rejects.toThrow()
    await expect(read('https://example.org/big.mp4')).rejects.toThrow()
    await expect(read('file:///v.mp4')).rejects.toThrow()
    expect(request).toHaveBeenCalledTimes(3)
  })
})
