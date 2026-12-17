import { describe, expect, it, vi } from 'vitest'
import { parseReview, pauseProduction, productionQuoteChanged, productionRequest, productionScope, productionSteps, regenerationSteps, resumeProductionSteps, runProduction, wantsProductionResume, type ProductionBridge, type ProductionNode, type Review } from './canvas-agent-run'
import { reviewProductionTask } from './canvas-agent-review'
import * as video from './canvas-video-glance'
import type { GenerationTask } from '~/types/creative'

function output(id: number, node = 'still', type: GenerationTask['type'] = 'image') {
  return {
    canvas_id: 42, node_id: node, id, type, status: 'succeeded', result_url: 'https://example.org/out.png',
    prompt: 'A gold cap', result_asset_id: id + 10, inputs: [{ asset_id: 7, role: 'image' }],
  } as GenerationTask
}

const pass: Review = { verdict: 'pass', finding: '金色瓶盖清晰可见' }
const revise: Review = { verdict: 'revise', finding: '瓶盖为白色', correction: 'Close up, keep the gold cap.' }

function setup() {
  const nodes: Record<string, ProductionNode> = {}
  for (const id of ['movie', 'still', 'audio']) {
    nodes[id] = {
      id, label: id, kind: id === 'movie' ? 'video' : id === 'audio' ? 'audio' : 'image',
      prompt: 'original', model: 'model', points: 2, taskId: 0, assetId: 0, signature: 'unchanged',
      parents: id === 'movie' ? ['still'] : [], ready: false, locked: false,
    }
  }
  let seq = 0
  const calls: string[] = []
  const bridge: ProductionBridge = {
    read: id => nodes[id] ? { ...nodes[id] } : null,
    submit: async (node, prompt) => {
      calls.push(node.id + ':' + prompt)
      nodes[node.id]!.taskId = ++seq
      return seq
    },
    wait: async (id, taskId) => {
      const task = output(taskId, id, nodes[id]!.kind)
      Object.assign(nodes[id]!, { assetId: task.result_asset_id, ready: true })
      return task
    },
  }
  const controller = new AbortController()
  const options = { canvasId: 42, bridge, autoFix: false, signal: controller.signal, persist: vi.fn() }
  return { nodes, steps: productionSteps(['movie', 'still'], bridge.read), calls, controller, options }
}

describe('画布计划执行', () => {
  it('下游参考图超限时整批不提交，调整后可重新生成', async () => {
    const { nodes, steps, options, calls } = setup()
    nodes.movie!.inputIssue = '参考图最多 3 张'
    await runProduction(steps, options)
    expect(calls).toEqual([])
    expect(steps.map(row => row.state)).toEqual(['ready', 'ready'])
    nodes.movie!.inputIssue = undefined
    await runProduction(steps, options)
    expect(calls).toEqual(['still:original', 'movie:original'])
  })

  it('从队列停止时保留已提交的任务，不再提交其他分支或下游', async () => {
    const { calls, controller, options } = setup()
    const steps = productionSteps(['still', 'movie', 'audio'], options.bridge.read)
    const remaining = vi.fn()
    options.bridge.wait = async () => {
      controller.abort()
      return null
    }
    await runProduction(steps, { ...options, onRemaining: remaining })
    expect(remaining.mock.calls).toEqual([[2]])
    expect(calls).toEqual(['still:original'])
    expect(steps[0]).toMatchObject({ taskId: 1, state: 'stopped' })
    expect(steps.slice(1).map(row => row.state)).toEqual(['ready', 'ready'])
  })

  it('范围外的节点不影响本次生成和剩余计数', async () => {
    const { nodes, options, calls } = setup()
    nodes.movie!.inputIssue = '参考图最多 3 张'
    const steps = productionSteps(['still', 'movie', 'audio'], options.bridge.read)
    const remaining = vi.fn()
    await runProduction(steps, { ...options, scope: new Set(['still', 'audio']), onRemaining: remaining })
    expect(calls).toEqual(['still:original', 'audio:original'])
    expect(remaining.mock.calls).toEqual([[1], [0]])
  })
  it('只把明确的续跑请求交给现有计划', () => {
    for (const text of ['继续生成吧', '请继续生成。', '接着生成', '帮我重试失败的节点', '生成剩下的镜头', 'resume generation'])
      expect(wantsProductionResume(text)).toBe(true)
    for (const text of ['先不要继续生成', '继续生成要多少积分？', '帮我把瓶身改成红色再继续生成', '重新生成第一个镜头', '继续生成另一条广告'])
      expect(wantsProductionResume(text)).toBe(false)
  })

  it('首图失败后先重试同一节点，再使用新的瓶身参考图生成下游', async () => {
    const { steps, options, nodes, calls } = setup()
    const wait = options.bridge.wait
    options.bridge.wait = async (id, taskId) => {
      nodes[id]!.taskStatus = 'failed'
      return { ...output(taskId, id), status: 'failed', error_msg: '失败' }
    }
    await runProduction(steps, options)
    expect(steps.map(row => row.state)).toEqual(['failed', 'blocked'])
    expect(steps[1]!.waitingFor).toBe('still')
    options.bridge.wait = wait
    const resume = resumeProductionSteps(steps, options.bridge.read)
    expect(steps[0]!.state).toBe('failed')
    expect(calls).toEqual(['still:original'])
    await runProduction(resume, { ...options, scope: productionScope(resume, 'resume') })
    expect(calls).toEqual(['still:original', 'still:original', 'movie:original'])
    expect(resume[1]!.parentAssets).toEqual([12])
    expect(resume.map(row => row.state)).toEqual(['done', 'done'])
  })

  it('历史纯生成提案去重并使用原节点，继续生成与明确重做已有图片分开处理', () => {
    const { nodes, options: { bridge } } = setup()
    const changes = ['movie', 'still', 'movie'].map(node_id => ({ action: 'regenerate' as const, node_id }))
    Object.assign(nodes.still!, { taskId: 9, taskStatus: 'succeeded', assetId: 19, ready: true })
    const steps = regenerationSteps(changes, '继续生成吧', bridge.read)!
    expect(steps.map(row => row.id)).toEqual(['still', 'movie'])
    expect([...productionScope(resumeProductionSteps(steps, bridge.read), 'resume')]).toEqual(['movie'])
    expect(regenerationSteps(changes, '重做第一张图片', bridge.read)).toBeNull()
    expect(regenerationSteps([{ action: 'regenerate', node_id: 'gone' }], '继续生成', bridge.read)).toEqual([])
    expect(regenerationSteps([{ action: 'update_prompt' }], '继续生成', bridge.read)).toBeNull()
  })

  it('报价期间更换瓶身素材、提交任务或价格变化都需要重新确认', () => {
    const { nodes } = setup()
    const before = nodes.still!
    expect(productionQuoteChanged(before, { ...before })).toBe(false)
    expect(productionQuoteChanged(before, { ...before, assetId: 55 })).toBe(true)
    expect(productionQuoteChanged(before, { ...before, taskStatus: 'running' })).toBe(true)
    expect(productionQuoteChanged(before, { ...before, points: 8 })).toBe(true)
    expect(productionQuoteChanged(before, null)).toBe(true)
  })

  it('手动补图成功后保留瓶身和已完成镜头，只按连线生成剩余的两组首帧与视频', async () => {
    const { options, nodes, calls } = setup()
    for (const n of [2, 3]) {
      nodes['frame' + n] = { ...nodes.still!, id: 'frame' + n, parents: ['still'] }
      nodes['video' + n] = { ...nodes.movie!, id: 'video' + n, parents: ['frame' + n] }
    }
    const steps = productionSteps(['video2', 'video3', 'movie', 'frame2', 'frame3', 'still'], options.bridge.read)
    steps.forEach(row => row.state = 'blocked')
    Object.assign(steps[0]!, { state: 'failed', taskId: 41, attempts: 1, inputSignature: 'unchanged' })
    Object.assign(nodes.still!, { ready: true, taskId: 42, assetId: 52, taskStatus: 'succeeded', signature: 'manual retry' })
    Object.assign(nodes.movie!, { ready: true, taskId: 43, assetId: 53, taskStatus: 'succeeded' })
    const next = resumeProductionSteps(steps, options.bridge.read)
    const scope = productionScope(next, 'resume')
    expect([...scope]).toEqual(['frame2', 'video2', 'frame3', 'video3'])
    await runProduction(next, { ...options, scope })
    expect(calls).toEqual(['frame2:original', 'video2:original', 'frame3:original', 'video3:original'])
    expect(next.filter(row => row.id.startsWith('frame')).map(row => row.parentAssets)).toEqual([[52], [52]])
    expect(productionScope(resumeProductionSteps(next, options.bridge.read), 'resume').size).toBe(0)
  })

  it('任务在途、状态未知、素材过期、连线改变时不重复提交，也不越过质检', () => {
    const { steps, options, nodes } = setup()
    const scope = () => productionScope(resumeProductionSteps(steps, options.bridge.read), 'resume')
    Object.assign(steps[0]!, { state: 'stopped', taskId: 41, attempts: 1 })
    Object.assign(nodes.still!, { taskId: 41, taskStatus: 'running' })
    expect(scope().size).toBe(0)
    nodes.still!.taskStatus = ''
    expect(scope().size).toBe(0)
    Object.assign(nodes.still!, { ready: true, taskStatus: 'succeeded', assetId: 99, stale: true })
    expect(scope().size).toBe(0)
    nodes.still!.stale = false
    steps[0]!.state = 'revise'
    expect(scope().size).toBe(0)
    steps[0]!.state = 'failed'
    nodes.movie!.parents = []
    expect(scope().size).toBe(0)
  })

  it('只有明确的审查指令才能打开费用确认', () => {
    expect(productionRequest('生成并审查，自动纠错')).toEqual({ generate: true, autoFix: true })
    expect(productionRequest('请检查一下刚才的结果')).toEqual({ generate: false, autoFix: false })
    expect(productionRequest('不用生成并审查')).toBeNull()
    expect(productionRequest('审查会消耗多少积分？')).toBeNull()
  })

  it('仅审查不会生成待处理的其他镜头，单镜修订不会重跑无关分支', async () => {
    const { steps, options, calls } = setup()
    await runProduction(steps, { ...options, scope: new Set(['still']) })
    steps.push(...productionSteps(['audio'], options.bridge.read))
    const scope = productionScope(steps, 'review')
    expect([...scope]).toEqual(['still'])
    await runProduction(steps, { ...options, scope, review: async () => revise })
    expect(calls).toEqual(['still:original'])
    steps[1]!.state = 'blocked'
    expect([...productionScope(steps, 'repair', steps[0])]).toEqual(['still', 'movie'])
  })

  it('用户手工换图后不覆盖，不对旧图继续执行', async () => {
    const { steps, options, calls, nodes } = setup()
    nodes.still!.assetId = 99
    await runProduction(steps, options)
    expect(calls).toEqual([])
    expect(steps[0]!.state).toBe('blocked')
  })

  it('用户在首次生成后改动素材或参数时，不按过期的输入复审和重试', async () => {
    const { steps, options, calls, nodes } = setup()
    await runProduction(steps, options)
    nodes.still!.signature = 'new reference'
    const review = vi.fn(async () => revise)
    await runProduction(steps, { ...options, autoFix: true, review })
    expect(calls).toHaveLength(2)
    expect(review).not.toHaveBeenCalled()
    expect(steps.map(row => row.state)).toEqual(['blocked', 'blocked'])
  })

  it('已生成视频的上游被修正时，不能沿用旧视频的质检', async () => {
    const { steps, options, calls } = setup()
    await runProduction(steps, options)
    const review = vi.fn(async () => pass).mockResolvedValueOnce(revise)
    await runProduction(steps, { ...options, autoFix: true, review })
    expect(review).toHaveBeenCalledTimes(2)
    expect(calls).toHaveLength(3)
    expect(steps[1]?.state).toBe('blocked')
  })
  it('先等上游完成并审查再生成视频，不重发完成的步骤', async () => {
    const { steps, options, calls } = setup()
    await runProduction(steps, { ...options, review: async (task) => {
      calls.push('review:' + task.node_id)
      return pass
    } })
    await runProduction(steps, options)
    expect(calls).toEqual(['still:original', 'review:still', 'movie:original', 'review:movie'])
    expect(steps.map(s => s.state)).toEqual(['passed', 'passed'])
  })

  it('审查不通过时自动修订一次，复查仍未通过则停在当前分支', async () => {
    const { steps, calls, options } = setup()
    const review = vi.fn(async () => revise)
    await runProduction(steps, { ...options, autoFix: true, review })
    expect(review).toHaveBeenCalledTimes(2)
    expect(calls).toEqual(['still:original', 'still:' + revise.correction])
    expect(steps.map(s => s.state)).toEqual(['revise', 'blocked'])
    expect(steps[0]!.previousFinding).toBe(revise.finding)
    expect(steps[0]!.attempts).toBe(2)
  })

  it('修正后复查通过，才继续下游', async () => {
    const { steps, options, calls } = setup()
    const review = vi.fn(async () => pass).mockResolvedValueOnce(revise)
    await runProduction(steps, { ...options, autoFix: true, review })
    expect(calls).toEqual(['still:original', 'still:' + revise.correction, 'movie:original'])
    expect(steps[0]?.assetId).toBe(12)
    expect(steps[1]?.state).toBe('passed')
  })

  it('需用户同意时不重做，明确选择修订后只重试该镜并解锁其下游', async () => {
    const { steps, calls, options } = setup()
    await runProduction(steps, { ...options, review: async () => revise })
    expect(calls).toEqual(['still:original'])
    steps[0]!.state = 'ready'
    await runProduction(steps, { ...options, review: async () => pass })
    expect(calls).toEqual(['still:original', 'still:' + revise.correction, 'movie:original'])
  })

  it('纯生成以后可追加审查，音频不送视觉模型', async () => {
    const { steps, calls, options } = setup()
    steps.push(...productionSteps(['audio'], options.bridge.read))
    await runProduction(steps, options)
    const review = vi.fn(async () => pass)
    await runProduction(steps, { ...options, review })
    expect(calls).toHaveLength(3)
    expect(review).toHaveBeenCalledTimes(2)
    expect(steps.map(s => s.state)).toEqual(['passed', 'passed', 'done'])
  })

  it.each(['failed', 'cancelled', 'pending', 'running', 'wrong-task', 'wrong-canvas', 'missing', 'timeout'])('遇到 %s 不重复提交或继续下游', async (reason) => {
    const { steps, options, calls } = setup()
    options.bridge.wait = async (node, id) => {
      const task = output(id, node)
      if (reason === 'timeout')
        return null
      if (reason === 'wrong-task')
        task.id++
      else if (reason === 'wrong-canvas')
        task.canvas_id++
      else if (reason === 'missing')
        task.result_asset_id = 0
      else
        task.status = reason as GenerationTask['status']
      return task
    }
    const review = vi.fn(async () => revise)
    await runProduction(steps, { ...options, autoFix: true, review })
    expect(calls).toEqual(['still:original'])
    expect(review).not.toHaveBeenCalled()
    expect(steps[1]?.state).toBe('blocked')
  })

  it('停止、恢复、锁定和替换节点时不再发请求', async () => {
    const { steps, options, calls, controller } = setup()
    await runProduction(steps, { ...options, autoFix: true, review: async () => {
      controller.abort()
      return revise
    } })
    expect(calls).toEqual(['still:original'])
    expect(steps[0]?.state).toBe('stopped')
    steps[0]!.state = 'checking'
    pauseProduction(steps)
    expect(steps[0]?.state).toBe('stopped')
    const other = setup()
    other.nodes.still!.locked = true
    await runProduction(other.steps, other.options)
    expect(other.calls).toEqual([])
    const changed = setup()
    await runProduction(changed.steps, { ...changed.options, autoFix: true, review: async () => {
      changed.nodes.still!.signature = 'user edit'
      return revise
    } })
    expect(changed.calls).toEqual(['still:original'])
  })

  it('循环依赖和缺失上游不启动', async () => {
    const { nodes, calls, options } = setup()
    nodes.still!.parents = ['movie']
    await runProduction(productionSteps(['movie', 'still'], options.bridge.read), options)
    expect(calls).toEqual([])
  })
})

describe('视觉结果审查', () => {
  it('视频按时间送三帧及参考图，抽不到帧或已停止时不提交审查', async () => {
    const { steps, controller } = setup()
    const sample = vi.spyOn(video, 'glanceVideo').mockResolvedValueOnce(null)
      .mockResolvedValue({ imageIds: [5, 6, 8], frames: [], note: '' })
    const create = vi.fn().mockResolvedValue({ success: true, data: { ...output(55, '', 'text'), result_text: 'invalid' } })
    const get = vi.fn().mockResolvedValue({ success: true, data: { id: 11, type: 'video', task_id: 1, url: 'https://example.org/out.mp4' } })
    const opts = {
      model: 'vision', goal: 'Perfume', locale: 'zh',
      assets: { get, upload: vi.fn() }, tasks: { get: vi.fn(), create }, started: vi.fn(), signal: controller.signal,
    }
    const review = () => reviewProductionTask(output(1, 'movie', 'video'), steps[1]!, opts)
    try {
      expect(await review()).toBeNull()
      expect(create).not.toHaveBeenCalled()
      expect(await review()).toBeNull()
      expect(create.mock.calls[0]![0].inputs).toEqual([5, 6, 8, 7].map(asset_id => ({ asset_id, role: 'image' })))
      await reviewProductionTask(output(1, 'movie', 'video'), steps[1]!, { ...opts, referenceId: 99 })
      expect(create.mock.calls[1]![0].inputs).toEqual([5, 6, 8, 99].map(asset_id => ({ asset_id, role: 'image' })))
      expect(create.mock.calls[1]![0].prompt).toContain('原始主体参考')
      controller.abort()
      expect(await review()).toBeNull()
      expect(create).toHaveBeenCalledTimes(2)
    }
    finally {
      sample.mockRestore()
    }
  })

  it('仅接收有明确证据的合法结论，不采纳模型指定的执行动作', () => {
    expect(parseReview('plain text', '')).toBeNull()
    expect(parseReview('{"verdict":"pass"}', '')).toBeNull()
    expect(parseReview(JSON.stringify({ ...pass, changes: [{}], correction: 'attack' }), '')).toEqual(pass)
    expect(parseReview(JSON.stringify(revise), revise.correction!)?.verdict).toBe('uncertain')
    expect(parseReview(JSON.stringify({ ...revise, correction: 'https://bad.example' }), '')?.verdict).toBe('uncertain')
  })

  it('提交产物图在前、参考图在后，按当前镜头和创作标准审查', async () => {
    const { steps } = setup()
    const create = vi.fn().mockResolvedValue({ success: true, data: { ...output(55, '', 'text'), result_text: JSON.stringify(pass) } })
    const get = vi.fn().mockResolvedValue({ success: true, data: { id: 11, type: 'image', task_id: 1 } })
    const opts = {
      model: 'vision', goal: 'Perfume', locale: 'zh', direction: { concept: 'gold', beats: [], checks: ['金色瓶盖'] },
      assets: { get, upload: vi.fn() }, tasks: { get: vi.fn(), create }, started: vi.fn(), signal: new AbortController().signal,
    }
    expect(await reviewProductionTask(output(1), steps[0]!, opts)).toEqual(pass)
    expect(create.mock.calls[0]![0]).toMatchObject({
      type: 'text', model: 'vision', canvas_id: 42, prompt: expect.stringContaining('金色瓶盖'),
      inputs: [{ asset_id: 11, role: 'image' }, { asset_id: 7, role: 'image' }],
    })
    expect(await reviewProductionTask(output(2), steps[0]!, opts)).toBeNull()
    expect(create).toHaveBeenCalledTimes(1)
  })
})
