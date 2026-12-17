import { describe, expect, it, vi } from 'vitest'
import { cutDependencies, directorContext, planVideos, productionCut, productionIssue, replanBranch, reviewReference, wantsProductionCut } from './canvas-agent-director'
import { renderCutScore } from './canvas-agent-score'
import { productionScope, productionSteps, resumeProductionSteps, runProduction, type ProductionNode } from './canvas-agent-run'
import { buildAssistNodes } from './canvas-assist'
import { composeEstimateSeconds, composeTimeline } from './canvas-compose'
import type { GenerationTask } from '~/types/creative'

function perfume() {
  const nodes = new Map<string, ProductionNode>()
  function add(id: string, kind: ProductionNode['kind'], parents: string[] = []) {
    nodes.set(id, {
      id, kind, label: id, parents, model: 'model', points: 5, prompt: 'gold cap', taskId: 0,
      assetId: 0, ready: false, locked: false, signature: id + '-v1',
    })
  }
  add('bottle', 'image')
  for (let i = 1; i <= 3; i++) {
    add('still' + i, 'image', ['bottle'])
    add('video' + i, 'video', ['still' + i])
  }
  const ids = [...nodes.keys()]
  add('old-video', 'video')
  add('music', 'audio')
  const read = (id: string) => nodes.get(id) ?? null
  const get = (id: string) => nodes.get(id)!
  const steps = productionSteps(ids, read)
  function complete(id: string, taskId: number) {
    Object.assign(get(id), { taskId, assetId: 100 + taskId, taskStatus: 'succeeded', ready: true })
  }
  function finished() {
    ids.forEach((id, i) => complete(id, i + 1))
    return resumeProductionSteps(steps, read)
  }
  return { ids, get, read, steps, complete, finished }
}

describe('导演根据画布结果推进制作', () => {
  it('自动配乐按裁切后时长生成 15 秒 WAV，含有效信号及淡出', async () => {
    const score = renderCutScore([{ duration: 5 }, { duration: 8, trimIn: 1, trimOut: 6 }, { duration: 5 }])!
    expect(score.type).toBe('audio/wav')
    const buffer = await score.arrayBuffer()
    const header = new DataView(buffer)
    expect(header.getUint32(24, true)).toBe(24000)
    expect(header.getUint32(40, true)).toBe(15 * 24000 * 2)
    const pcm = new Int16Array(buffer, 44)
    expect(pcm[0]).toBe(0)
    expect(pcm.at(-1)).toBe(0)
    for (const start of [0, 5, 10])
      expect(pcm.subarray(start * 24000, (start + 1) * 24000).some(n => Math.abs(n) > 2000)).toBe(true)
    expect(renderCutScore([{ duration: 181 }])).toBeNull()
  })

  it('只处理成片所需依赖，不因合成而重复生成无关素材', () => {
    const { ids, read } = perfume()
    const rows = productionSteps([...ids, 'music'], read)
    expect(cutDependencies(rows)).toEqual(new Set(ids))
    expect(cutDependencies(rows, 'music')).toEqual(new Set([...ids, 'music']))
  })

  it('选中节点优先，也把计划中的失败节点带给导演，不拼入错误原文', () => {
    const { get, read, steps, ids } = perfume()
    Object.assign(get('video3'), { taskStatus: 'failed', error: 'timeout private-error' })
    const context = directorContext(steps, read)
    expect(context.text).toContain('"video3"=timeout')
    expect(context.text).not.toContain('private-error')
    expect(context.text.length).toBeLessThanOrEqual(500)
    const nodes = ['other', ...ids].map(id => ({ id, selected: id === 'other', data: { kind: 'video' } }))
    expect(buildAssistNodes(nodes, [], () => '', 2, context.ids).map(n => n.id)).toEqual(['other', 'video3'])
  })

  it.each([
    ['积分不足', 'balance'], ['服务重启中断', 'timeout'], ['内容审核未通过', 'policy'],
    ['429', 'capacity'], ['参考图缺失', 'reference'], ['分辨率不支持', 'settings'], ['其他', 'unknown'],
  ])('诊断 %s', (error, issue) => {
    const { get, steps } = perfume()
    expect(productionIssue(steps[0]!, { ...get('bottle'), taskStatus: 'failed', error })).toBe(issue)
  })

  it('只按修改后的分支重算报价，等待重试成功才发视频，其他分支不扣分', async () => {
    const { steps, read, get, complete } = perfume()
    const target = steps.find(row => row.id === 'still2')!
    Object.assign(target, { state: 'failed', attempts: 1, taskId: 55, inputSignature: 'v0' })
    Object.assign(get('still2'), { taskId: 55, taskStatus: 'failed', points: 8 })
    complete('bottle', 45)
    const next = replanBranch(steps, read, target)
    const scope = productionScope(next, 'resume', target)
    expect([...scope]).toEqual(['still2', 'video2'])
    expect(next.find(row => row.id === 'still2')?.points).toBe(8)
    const calls: string[] = []
    await runProduction(next, {
      canvasId: 5, signal: new AbortController().signal, autoFix: false, scope, persist: vi.fn(),
      bridge: {
        read,
        submit: async (node) => {
          calls.push(node.id)
          return 60 + calls.length
        },
        wait: async (id, taskId) => {
          complete(id, taskId)
          return { id: taskId, canvas_id: 5, node_id: id, status: 'succeeded', type: get(id).kind, result_asset_id: get(id).assetId, result_url: 'url' } as GenerationTask
        },
      },
    })
    expect(calls).toEqual(['still2', 'video2'])
    expect(next.find(row => row.id === 'video2')?.parentAssets).toEqual([161])
  })

  it('每组视频通过首帧找到同一瓶身，参考变化后不沿用旧质检', () => {
    const { read, get, finished } = perfume()
    const rows = finished()
    for (const video of planVideos(rows))
      expect(reviewReference(video, rows, read)?.assetId).toBe(101)
    get('bottle').assetId = 222
    expect(reviewReference(planVideos(rows)[0]!, rows, read)).toBeUndefined()
    expect(productionCut(rows, [], read)).toBeNull()
  })

  it('三段 5 秒视频按计划合成 15 秒成片，保留指定配乐，不混入其他视频', () => {
    const { read, complete, finished } = perfume()
    complete('music', 50)
    complete('old-video', 51)
    const rows = finished()
    const cut = productionCut(rows, ['video2', 'video1', 'video3'], read, 'music')!
    expect(cut.shots.map(row => row.id)).toEqual(['video2', 'video1', 'video3'])
    const clips = cut.shots.map(row => ({ ...row, x: 0, y: 0, w: 80, h: 50, url: 'url', label: row.id, duration: 5 }))
    const film = composeTimeline(clips, {
      aspect: '16:9', resolution: '1080p', subtitles: false, voice: true, lang: 'zh',
      bgmAssetId: cut.music!.assetId, bgmVolume: 0.2, preview: false, package: true,
    })
    expect(composeEstimateSeconds(clips)).toBe(15)
    expect(film.clips.map(row => row.asset_id)).toEqual([105, 103, 107])
    expect(film.bgm_asset_id).toBe(150)
    expect(productionCut(rows, [], read, 'old-video')).toBeNull()
  })

  it('审查模式等待全部通过，漏镜头、过期及换素材均拒绝交付', () => {
    const { read, get, finished } = perfume()
    const rows = finished()
    expect(productionCut(rows, [], read, '', true)).toBeNull()
    rows.forEach(row => row.state = 'passed')
    expect(productionCut(rows, [], read, '', true)?.shots).toHaveLength(3)
    get('video2').stale = true
    expect(productionCut(rows, [], read)).toBeNull()
    get('video2').stale = false
    rows[2]!.state = 'failed'
    expect(productionCut(rows, [], read)).toBeNull()
    expect(wantsProductionCut('帮我合成成片吧')).toBe(true)
    expect(wantsProductionCut('不要合成成片')).toBe(false)
    expect(wantsProductionCut('合成成片要多少积分？')).toBe(false)
  })
})
