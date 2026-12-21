import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, watch } from 'vue'
import { useCanvasImageEdits } from './useCanvasImageEdits'
import { useCanvasTaskSettle } from './useCanvasTaskSettle'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'

const jobs = vi.hoisted(() => ({
  montage: vi.fn(async () => new Blob(['montage'], { type: 'image/jpeg' })),
  action: vi.fn(),
  createCuts: vi.fn(),
  createText: vi.fn(async () => ({ success: true, data: { id: 42 } })),
  readText: vi.fn(async () => ({ success: true, data: { id: 42, status: 'succeeded', result_text: result } })),
  readCuts: vi.fn(),
  upload: vi.fn(async (_file: File) => ({ success: true, data: { id: 12 } })),
  latest: vi.fn(),
  batch: vi.fn(async (_canvas: number, _body: unknown): Promise<{ success: boolean, data?: unknown }> => ({ success: false })),
  trim: vi.fn(async () => new Blob(['clip'], { type: 'video/mp4' })),
  split: vi.fn(async (_src: string, ranges: unknown[], report?: (value: { phase: string, index?: number }) => void) => {
    report?.({ phase: 'reading' })
    return ranges.map((_, i) => {
      report?.({ phase: 'encoding', index: i + 1 })
      return new Blob(['clip'], { type: 'video/mp4' })
    })
  }),
  sourceSeconds: 5,
  clipSeconds: 5,
}))
vi.mock('~/utils/canvas-image-edit', async importOriginal => ({
  ...await importOriginal<typeof import('~/utils/canvas-image-edit')>(),
  montageImages: jobs.montage,
}))
vi.mock('~/api/task', () => ({ default: { create: jobs.createText, get: jobs.readText } }))
vi.mock('~/api/media', () => ({ default: { create: jobs.createCuts, get: jobs.readCuts } }))
vi.mock('~/api/batch', () => ({ batchApi: { latest: jobs.latest, action: jobs.action, create: jobs.batch } }))
vi.mock('~/api/canvas', () => ({ default: { get: async () => ({ data: { graph: { nodes: ['v1', 'v2', 'v3', 'v4'].map(id => ({ id })) } } }) } }))
vi.mock('~/utils/canvas-video-merge.ffmpeg', () => ({ trimVideoBlob: jobs.trim, splitVideoParts: jobs.split }))
vi.mock('~/api/asset', () => ({ default: { upload: jobs.upload, get: async () => ({ data: { width: 1280, height: 720 } }) } }))
vi.mock('~/api/http', () => ({ default: {} }))
vi.mock('~/composables/useGenerationModelDetail', () => ({ useGenerationModelDetail: () => ({
  load: async () => ({ params: { video: { properties: {
    resolution: { enum: ['480p', '720p', '1080p'] }, duration: { min: 4, max: 10 }, aspect_ratio: { enum: ['16:9', '9:16'] },
    input_references: { media_constraints: {
      first_frame: { excludes: ['reference_video', 'reference_image'] },
      reference_image: { min_side_length: 240 },
      reference_video: { min_duration_seconds: 1, max_duration_seconds: 15 },
    } },
  } } } }),
}) }))
vi.mock('~/utils/canvas-video-frame', async (importOriginal) => ({
  ...await importOriginal<typeof import('~/utils/canvas-video-frame')>(),
  probeMediaDuration: async (src: string) => src.startsWith('blob:') ? jobs.clipSeconds : jobs.sourceSeconds,
  captureRemakeSheets: async () => ({ width: 1280, height: 720, sheets: [new Blob(['a']), new Blob(['b'])] }),
  captureVideoFrame: async () => ({ blob: new Blob(), width: 1280, height: 720 }),
}))

const result = '{"shots":[{"start":0,"end":1.3,"text":"男子奔跑","rewrite":"主角奔跑"}],"roles":["男子"]}'

function setup(generate = false, server = false, background = false) {
  vi.stubGlobal('useWallet', () => ({ isMember: ref(false) }))
  vi.stubGlobal('useCanvasCatalog', () => ({
    models: ref(generate ? [{ type: 'text', model: 'vision', priced: true }, { type: 'video', model: 'video-model', priced: true, abilities: ['video_reference'] }] : []),
    growth: ref(null), resolveVisionTextModel: async () => 'vision',
  }))
  const scope = effectScope()
  const video = ref<CanvasNodeData>({ kind: 'video', label: '视频1', mode: 'idle', content: '/videos/test.mp4', prompt: '', assetId: 8 })
  const source = { id: 'video-1', data: video.value, position: { x: 0, y: 0 } }
  const nodes = ref([source])
  const edges = ref<{ source: string, target: string }[]>([])
  const findNode = (id: string) => nodes.value.find(node => node.id === id)
  const spawnDerivedText = () => {
    const id = 'text-1'
    nodes.value.push({ id, position: { x: 320, y: 0 }, data: {
      kind: 'text', tag: 'Timestamped prompts', label: 'Timestamped prompts', mode: 'idle', prompt: '', content: '', taskId: 42, taskStatus: 'running',
    } })
    edges.value.push({ source: source.id, target: id })
    return findNode(id)!
  }
  const settle = scope.run(() => useCanvasTaskSettle((id) => {
    const data = findNode(id)?.data
    return data ? { taskId: data.taskId, status: data.taskStatus, url: data.content } : null
  }))!
  const submitDerivedTask = vi.fn(async () => ({ id: 42, status: 'running' }))
  const viralRatioPick = ref('')
  const viralResolutionPick = ref('')
  const viralStep = ref('')
  const viralOpen = ref(false)
  const viralBusy = ref(false)
  let count = 0
  const estimateSpend = vi.fn(() => 1)
  const gateSpend = vi.fn(async () => true)
  const spawnMediaNode = vi.fn((_from, _kind, _tag, _name, layout) => {
    const node = { id: 'v' + ++count, position: { x: 0, y: 0 }, data: { kind: 'video', ...layout.data } }
    nodes.value.push(node)
    return node
  })
  const pollTask = vi.fn()
  const submitMediaJob = vi.fn(async () => true)
  const notify = vi.fn()
  const saveCanvas = vi.fn()
  const ensureVideo = vi.fn(async () => ({ id: 91, url: '/videos/uploaded.mp4' }))
  const preview = vi.fn(() => 'blob:local')
  const edits = scope.run(() => useCanvasImageEdits({
    mediaActions: ref([{ action: 'trim_ranges', available: server }, { action: 'viral_remake', available: background }, { action: 'viral_analysis', available: background }]),
    remakeUpload: { preview, ensureVideo } as unknown as ReturnType<typeof import('./useCanvasRemakeUpload').useCanvasRemakeUpload>,
    nodes, edges, findNode, selected: ref(source), selectViralSource: vi.fn(),
    updateNodeData: (id: string, patch: Partial<CanvasNodeData>) => Object.assign(findNode(id)!.data, patch),
    viralOpen, viralBusy, viralStep, viralModelId: ref(''), viralNodeId: ref(''),
    viralSourceSeconds: ref(0), viralRatioPick, viralResolutionPick,
    canvasId: () => generate ? 1 : 0, locale: ref('zh'), t: (key: string) => key,
    gateSpend, estimateSpend, spawnMediaNode, submitMediaJob, pollTask, refreshWallet: vi.fn(),
    pushHistory: vi.fn(), closeOverlays: vi.fn(), notify, saveCanvas,
    submitDerivedTask, spawnDerivedText, trackTask: settle.track,
  }))!
  return { edits, scope, preview, ensureVideo, video, nodes, notify, saveCanvas, viralStep, viralOpen, viralBusy, spawnDerivedText, findNode, submitDerivedTask, estimateSpend, gateSpend, spawnMediaNode, submitMediaJob, pollTask }
}

afterEach(() => {
  jobs.sourceSeconds = jobs.clipSeconds = 5
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('爆款复刻分镜弹窗', () => {
  function localSource(data: CanvasNodeData) {
    data.assetId = undefined
    data.content = ''
    data.remakeLocal = { key: 'local-1', name: 'original.mp4', size: 400, duration: 5 }
    data.remakeOptions = { visionModel: 'vision', direction: '', resolution: '720p', videoModel: 'video-model', pictures: {} }
    data.remakeVersions = { index: 0, count: 3, saved: {} }
  }

  it('即使 Worker 在线，本地三版本只交一份图像分析，原片后台上传后创意生成仍不带参考视频', async () => {
    const { edits, video, scope, ensureVideo, nodes, submitDerivedTask } = setup(true, true, true)
    localSource(video.value)
    video.value.remakeOptions!.pendingPictures = ['role']
    edits.openViralBar()
    await Promise.all([edits.startRemakeAnalysis('video-1', 1), edits.startRemakeAnalysis('video-1', 1)])
    expect(jobs.createCuts).not.toHaveBeenCalled()
    expect(jobs.upload.mock.calls.map(([f]) => f.type)).toEqual(['image/jpeg', 'image/jpeg'])
    expect(jobs.createText).toHaveBeenCalledOnce()
    expect(ensureVideo).toHaveBeenCalled()
    expect(video.value).toMatchObject({ assetId: 91, content: '/videos/uploaded.mp4' })
    expect(nodes.value).toHaveLength(1)
    expect(JSON.stringify(video.value)).not.toContain('blob:')
    expect(edits.viralPlan.value?.useSourceVideo).toBe(false)
    edits.onViralShot(0, '版本一')
    edits.switchViralVersion(1)
    expect(edits.viralPlan.value?.shots[0]?.text).toBe('主角奔跑')
    edits.onViralShot(0, '版本二')
    edits.switchViralVersion(0)
    expect(edits.viralPlan.value?.shots[0]?.text).toBe('版本一')
    await edits.onViralSubmit()
    expect(jobs.batch).not.toHaveBeenCalled()
    video.value.remakeOptions!.pendingPictures = []
    await edits.onViralSubmit()
    expect(submitDerivedTask).not.toHaveBeenCalled()
    expect(jobs.batch).toHaveBeenCalledOnce()
    expect(JSON.stringify(jobs.batch.mock.calls)).not.toContain('reference_video')
    scope.stop()
  })

  it('高相似模式拉片就开始传原片，失败不误提交，成功后各版本复用资产', async () => {
    const { edits, video, scope, ensureVideo, submitDerivedTask } = setup(true)
    localSource(video.value)
    edits.openViralBar()
    ensureVideo.mockRejectedValueOnce(new Error('network'))
    ensureVideo.mockRejectedValueOnce(new Error('network'))
    await edits.startRemakeAnalysis('video-1', 1)
    edits.onViralUseSource(true)
    expect(video.value.remakeLocal?.key).toBe('local-1')
    expect(video.value.assetId).toBeUndefined()
    ensureVideo.mockRejectedValueOnce(new Error('network'))
    await edits.onViralSubmit()
    expect(submitDerivedTask).not.toHaveBeenCalled()
    expect(video.value.remakeLocal?.key).toBe('local-1')
    await edits.onViralSubmit()
    expect(submitDerivedTask).toHaveBeenCalledOnce()
    expect(JSON.stringify(submitDerivedTask.mock.calls)).toContain('"asset_id":91')
    expect(video.value).toMatchObject({ assetId: 91, content: '/videos/uploaded.mp4' })
    edits.switchViralVersion(2)
    expect(edits.viralPlan.value).toMatchObject({ sourceAssetId: 91, useSourceVideo: false })
    expect(ensureVideo).toHaveBeenCalledTimes(4)
    scope.stop()
  })

  it('后台拉片只发送时间点和预算，模型返回后停在分镜审核', async () => {
    jobs.sourceSeconds = 60
    const { edits, scope, video, nodes, submitDerivedTask, saveCanvas, gateSpend } = setup(true, true, true)
    video.value.remakeOptions = { visionModel: 'vision', direction: '换主角', resolution: '720p', videoModel: 'video-model', pictures: { role: { assetId: 55, url: '/a.jpg', assetName: '角色' } } }
    video.value.remakeGroup = 'video-1'
    for (const id of ['video-2', 'video-3'])
      nodes.value.push({ id, position: { x: 0, y: 1 }, data: { ...video.value } })
    nodes.value.push({ id: 'unrelated', position: { x: 0, y: 2 }, data: { ...video.value, remakeGroup: undefined } })
    jobs.createCuts.mockResolvedValueOnce({ success: true, data: { id: 65 } })
    jobs.readCuts.mockResolvedValueOnce({ success: true, data: { id: 65, status: 2, result_text: result } })
    edits.openViralBar()
    await Promise.all([edits.startRemakeAnalysis('video-1', 1), edits.startRemakeAnalysis('video-1', 1)])
    await edits.startRemakeAnalysis('video-1', 1)
    expect(jobs.createCuts).toHaveBeenCalledExactlyOnceWith({
      action: 'viral_analysis', canvas_id: 1, asset_id: 8, params: expect.objectContaining({
        model: 'vision', times: expect.arrayContaining([0, 1, 2]), budget_points: 1,
      }),
    })
    expect(jobs.readCuts).toHaveBeenCalledExactlyOnceWith(65)
    expect(saveCanvas).toHaveBeenCalledOnce()
    expect(gateSpend).not.toHaveBeenCalled()
    expect(nodes.value).toHaveLength(4)
    expect(nodes.value[3]!.data.viralPlan).toBeUndefined()
    for (const node of nodes.value.slice(0, 3)) {
      expect(node.data.viralPlan?.entities[0]?.assetId).toBe(55)
      expect(node.data.viralAnalysisJob).toBeUndefined()
      expect(node.data.content).toBe('/videos/test.mp4')
    }
    edits.onViralShot(0, '独立修改')
    expect(nodes.value[1]!.data.viralPlan?.shots[0]?.text).toBe('主角奔跑')
    expect(jobs.montage).not.toHaveBeenCalled()
    expect(jobs.upload).not.toHaveBeenCalled()
    expect(submitDerivedTask).not.toHaveBeenCalled()
    expect(edits.viralPlan.value).toMatchObject({ width: 1280, height: 720, extra: '换主角', shots: [{ text: '独立修改' }] })
    expect(jobs.batch).not.toHaveBeenCalled()
    scope.stop()
  })

  it('上传期间用户改选了别的节点，仍按原片信息分析且不抢回焦点', async () => {
    const { edits, scope, video, viralOpen } = setup(true, true, true)
    video.value.remakeOptions = { visionModel: 'vision', direction: '黄昏', videoModel: '', resolution: '', pictures: {} }
    jobs.createCuts.mockResolvedValueOnce({ success: true, data: { id: 71 } })
    jobs.readCuts.mockResolvedValueOnce({ success: true, data: { id: 71, status: 2, result_text: result } })
    await edits.startRemakeAnalysis('video-1', 1, { duration: 12, width: 640, height: 960 })
    expect(video.value.viralPlan).toMatchObject({ duration: 12, width: 640, height: 960, extra: '黄昏' })
    expect(viralOpen.value).toBe(false)
    expect(jobs.createCuts).toHaveBeenCalledOnce()
    scope.stop()
  })

  it('首次保存未成功时不提交分析任务', async () => {
    const { edits, scope, notify } = setup()
    edits.openViralBar()
    await edits.startRemakeAnalysis('video-1', 1)
    expect(notify).toHaveBeenCalledWith('canvas.imageEdit.remakeCanvasUnsaved', 'error')
    expect(jobs.createCuts).not.toHaveBeenCalled()
    expect(jobs.createText).not.toHaveBeenCalled()
    scope.stop()
  })

  it('首页报价失效或超过预算时不自动提交', async () => {
    const { edits, scope, video, notify } = setup(true, true, true)
    edits.openViralBar()
    await edits.startRemakeAnalysis('video-1', 1)
    expect(notify).toHaveBeenCalledWith('暂无看图模型，暂时不能拉片', 'error')
    video.value.remakeOptions = { visionModel: 'vision', direction: '', videoModel: '', resolution: '', pictures: {} }
    await edits.startRemakeAnalysis('video-1', 0)
    expect(notify).toHaveBeenCalledWith('home.hero.remakeReprice', 'error')
    expect(jobs.createCuts).not.toHaveBeenCalled()
    expect(jobs.createText).not.toHaveBeenCalled()
    scope.stop()
  })

  it('浏览器抽帧也只分析一次，关闭面板后完成不会重新打开', async () => {
    const { edits, video, nodes, viralOpen, scope } = setup(true)
    video.value.remakeOptions = { visionModel: 'vision', direction: '换背景', videoModel: '', resolution: '', pictures: {} }
    video.value.remakeGroup = 'first'
    nodes.value.push({ id: 'video-2', position: { x: 0, y: 1 }, data: { ...video.value } })
    edits.openViralBar()
    const pending = edits.startRemakeAnalysis('video-1', 1)
    viralOpen.value = false
    await pending
    expect(jobs.createText).toHaveBeenCalledOnce()
    expect(jobs.readText).toHaveBeenCalledOnce()
    expect(viralOpen.value).toBe(false)
    expect(nodes.value.every(node => node.data.viralPlan?.extra === '换背景')).toBe(true)
    expect(nodes.value).toHaveLength(2)
    expect(jobs.batch).not.toHaveBeenCalled()
    scope.stop()
  })

  it('无法解析时保留原片和版本组，用户主动重试后共用结果', async () => {
    const { edits, video, nodes, notify, gateSpend, scope } = setup(true, true, true)
    video.value.remakeOptions = { visionModel: 'vision', direction: '', videoModel: '', resolution: '', pictures: {} }
    video.value.remakeGroup = 'first'
    nodes.value.push({ id: 'video-2', position: { x: 0, y: 1 }, data: { ...video.value } })
    jobs.createCuts.mockResolvedValueOnce({ success: true, data: { id: 80 } })
    jobs.readCuts.mockResolvedValueOnce({ success: true, data: { id: 80, status: 2, result_text: '{"shots":[]}' } })
    edits.openViralBar()
    await edits.startRemakeAnalysis('video-1', 1)
    expect(notify).toHaveBeenCalledExactlyOnceWith('拉片没有得到分镜，请重试', 'error')
    expect(jobs.createCuts).toHaveBeenCalledOnce()
    for (const node of nodes.value) {
      expect(node.data.viralAnalysisJob).toBeUndefined()
      expect(node.data.viralPlan).toBeUndefined()
      expect(node.data.content).toBe('/videos/test.mp4')
    }
    jobs.createCuts.mockResolvedValueOnce({ success: true, data: { id: 81 } })
    jobs.readCuts.mockResolvedValueOnce({ success: true, data: { id: 81, status: 2, result_text: result } })
    await edits.onViralSubmit()
    expect(gateSpend).toHaveBeenCalledExactlyOnceWith(1)
    expect(jobs.createCuts).toHaveBeenCalledTimes(2)
    expect(nodes.value.every(node => node.data.viralPlan?.shots.length === 1 && !node.data.remakeGroup)).toBe(true)
    expect(jobs.batch).not.toHaveBeenCalled()
    scope.stop()
  })

  it('刷新后多个版本按同一任务号恢复，不创建文本节点或再次提交', async () => {
    const { edits, scope, video, nodes } = setup()
    video.value.viralAnalysisJob = { kind: 'task', id: 42, analysis: { sourceAssetId: 8, width: 720, height: 1280, duration: 5, extra: '恢复' } }
    nodes.value.push({ id: 'video-2', position: { x: 0, y: 1 }, data: { ...video.value } })
    nodes.value.push({ id: 'video-3', position: { x: 0, y: 2 }, data: { ...video.value, assetId: 10 } })
    edits.openViralBar()
    await edits.onViralSubmit()
    await vi.waitFor(() => expect(video.value.viralPlan?.extra).toBe('恢复'))
    expect(nodes.value[1]?.data.viralPlan?.extra).toBe('恢复')
    expect(nodes.value[2]?.data.viralPlan).toBeUndefined()
    expect(jobs.readText).toHaveBeenCalledExactlyOnceWith(42)
    expect(jobs.createText).not.toHaveBeenCalled()
    expect(nodes.value).toHaveLength(3)
    scope.stop()
  })

  it('后台复刻只提交一个有预算的批次，重开后回填成片', async () => {
    jobs.sourceSeconds = 17
    const { edits, scope, video, findNode } = setup(true, true, true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 17, width: 1280, height: 720, entities: [], extra: '',
      shots: [{ start: 0, end: 7.7, text: '跑步' }, { start: 7.7, end: 17, text: '挥手' }],
    }
    const batch = { id: 10, canvas_id: 1, status: 'running', remake_stage: 'trimming', merge_node_id: 'v3',
      items: ['v1', 'v2'].map(node_id => ({ node_id, layer: 'viral_shot', status: 'waiting' })) }
    jobs.batch.mockResolvedValueOnce({ success: true, data: batch })
    edits.openViralBar()
    await edits.onViralSubmit()
    expect(jobs.createCuts).not.toHaveBeenCalled()
    expect(jobs.split).not.toHaveBeenCalled()
    expect(jobs.batch.mock.calls[0]?.[1]).toMatchObject({
      budget_points: 2, remake: { source_asset_id: 8, merge_node_id: 'v3', cuts: [
        { node_id: 'v1', start: 0, end: 7.7 }, { node_id: 'v2', start: 7.7, end: 17 },
      ] },
      items: [{ inputs: [{ asset_id: 8, role: 'reference_video' }] }, { inputs: [{ asset_id: 8, role: 'reference_video' }] }],
    })
    expect(findNode('v1')?.data.viralAssembly).toBeUndefined()
    jobs.latest.mockResolvedValueOnce({ success: true, data: { ...batch, status: 'done', remake_stage: 'done', output_url: '/movie.mp4', output_asset_id: 90 } })
    await edits.restoreViralBatch()
    expect(findNode('v3')?.data).toMatchObject({ assetId: 90, content: '/movie.mp4', taskStatus: 'succeeded' })
    scope.stop()
  })

  it('改为 480P 后关闭重开仍沿用手选规格，报价与提交均使用 480P', async () => {
    const { edits, scope, video, viralOpen, estimateSpend, submitDerivedTask } = setup(true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 5, width: 1280, height: 720, entities: [], extra: '',
      outputClarity: '1080p', outputRatio: '16:9', shots: [{ start: 0, end: 5, text: '跑步' }],
    }
    edits.openViralBar()
    await vi.waitFor(() => expect(edits.viralResolutionValue.value).toBe('1080p'))
    edits.onViralOutput('resolution', '480p')
    edits.onViralOutput('ratio', '9:16')
    expect(edits.viralResolutionValue.value).toBe('480p')
    viralOpen.value = false
    edits.openViralBar()
    expect(edits.viralResolutionValue.value).toBe('480p')
    expect(edits.viralRatioValue.value).toBe('9:16')
    expect(video.value.viralPlan).toMatchObject({ outputClarity: '480p', outputRatio: '9:16' })
    await edits.onViralSubmit()
    const params = expect.objectContaining({ resolution: '480p', ratio: '9:16' })
    expect(estimateSpend).toHaveBeenCalledWith('video-model', params, 1, expect.any(Array))
    expect(submitDerivedTask).toHaveBeenCalledWith(expect.anything(), '爆款复刻', expect.objectContaining({ params }), { confirm: false })
    scope.stop()
  })

  it('换狗后四镜的节点和请求都只带替换图，依次等待，但不继承原人物或上一镜末帧', async () => {
    const { edits, scope, video, spawnMediaNode } = setup(true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 24, width: 1280, height: 720, extra: '',
      shots: ['黑衣男子在天台张开双臂奔跑', '黑衣男子侧身奔跑', '黑衣男子摆拳', '黑衣男子挥手'].map((text, i) => ({ start: i * 6, end: (i + 1) * 6, text })),
      entities: [{ id: 'dog', kind: 'role', name: '黑衣男子', note: '', assetId: 42, url: '/dog.png', width: 480, height: 480 }],
    }
    edits.openViralBar()
    expect(edits.viralReviewPlan.value?.shots[0]?.text).toContain('参考图1')
    edits.onViralTarget('dog', '白色小狗')
    expect(edits.viralReviewPlan.value?.shots[0]?.text).toContain('参考图1中的白色小狗')
    expect(await edits.onViralSubmit()).toBeFalsy()
    const batch = jobs.batch.mock.calls[0]?.[1] as { items: Array<{ prompt: string, depends: unknown, inputs: unknown }> }
    expect(batch.items).toHaveLength(4)
    for (const [i, item] of batch.items.entries()) {
      expect(item.inputs).toEqual([{ role: 'reference', asset_id: 42 }])
      expect(item.depends).toEqual(i ? [{ node_id: 'v' + i, role: '' }] : [])
      expect(item.prompt).not.toMatch(/黑衣男子|用户本人|深色外套|最后一帧/)
      expect(item.prompt).toContain('参考图1')
      expect(item.prompt).toContain('白色小狗')
      expect(spawnMediaNode.mock.calls[i]?.[4]).toMatchObject({
        link: false, data: { refItems: [{ assetId: 42, url: '/dog.png' }], prompt: item.prompt },
      })
    }
    expect(jobs.trim).not.toHaveBeenCalled()
    edits.onViralShot(0, '狗狗沿着栏杆跑')
    expect(edits.viralReviewPlan.value?.shots[0]?.text).toBe('狗狗沿着栏杆跑')
    edits.onViralClear('dog')
    expect(edits.viralReviewPlan.value?.shots[1]?.text).toBe('黑衣男子侧身奔跑')
    scope.stop()
  })

  it('聊天图片、画幅和清晰度进入实际请求，8 秒 4 镜报价和提交均为一段', async () => {
    jobs.sourceSeconds = 8
    const { edits, scope, video, submitDerivedTask, gateSpend } = setup(true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 8, width: 1280, height: 720, extra: '',
      shots: [0, 2, 4, 6].map(start => ({ start, end: start + 2, text: '主持人挥手' })),
      entities: [{ id: 'r1', kind: 'role', name: '主持人', note: '' }],
    }
    edits.openViralBar()
    await edits.applyViralOptions('video-1', {
      pictures: [{ assetId: 77, assetName: '女主播', url: '' }], note: '替换主持人',
      outputRatio: '9:16', outputClarity: '1080P',
    })
    expect(edits.viralClipSeconds.value).toEqual([8])
    expect(edits.viralGeneratePoints.value).toBe(1)
    gateSpend.mockResolvedValueOnce(false)
    expect(await edits.onViralSubmit()).toBeFalsy()
    expect(submitDerivedTask).not.toHaveBeenCalled()
    expect(await edits.onViralSubmit()).toBe(true)
    expect(submitDerivedTask).toHaveBeenCalledExactlyOnceWith(expect.anything(), '爆款复刻', expect.objectContaining({
      inputs: [{ role: 'reference', asset_id: 77 }],
      params: expect.objectContaining({ duration: 8, ratio: '9:16', resolution: '1080p' }),
      prompt: expect.stringContaining('[6–8s] 参考图1中的主体挥手'),
    }), { confirm: false })
    expect(jobs.batch).not.toHaveBeenCalled()
    scope.stop()
  })

  it('多段复刻按聊天规格报价和提交，批次失败不会返回成功', async () => {
    jobs.sourceSeconds = 24
    const { edits, scope, video, gateSpend } = setup(true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 24, width: 1280, height: 720, extra: '',
      shots: [{ start: 0, end: 24, text: '主持人挥手' }],
      entities: [{ id: 'r1', kind: 'role', name: '主持人', note: '' }],
    }
    edits.openViralBar()
    await edits.applyViralOptions('video-1', {
      pictures: [{ assetId: 78, assetName: '主播照', url: '' }], note: '替换主持人',
      outputRatio: '9:16', outputClarity: '1080P',
    })
    expect(edits.viralClipSeconds.value).toEqual([8, 8, 8])
    expect(edits.viralGeneratePoints.value).toBe(3)
    expect(await edits.onViralSubmit()).toBeFalsy()
    expect(gateSpend).toHaveBeenCalledExactlyOnceWith(3)
    expect(jobs.batch.mock.calls[0]?.[1]).toMatchObject({
      items: Array.from({ length: 3 }, () => ({
        inputs: [{ role: 'reference', asset_id: 78 }],
        params: { duration: 8, ratio: '9:16', resolution: '1080p' },
      })),
    })
    scope.stop()
  })

  it('按镜头分配图片，分组、报价、节点素材、提示词与引用编号一致', async () => {
    jobs.sourceSeconds = 8
    const { edits, scope, video, findNode } = setup(true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 8, width: 1280, height: 720, extra: '', accents: [1, 5.25],
      shots: [{ start: 0, end: 4, text: '主持人走近' }, { start: 4, end: 8, text: '茶壶特写', dialogue: '新款上市' }],
      entities: [
        { id: 'a', kind: 'role', name: '主持人', note: '', assetId: 52, url: '/a.png', width: 480, height: 480 },
        { id: 'b', kind: 'element', name: '茶壶', note: '', assetId: 53, url: '/b.png', width: 480, height: 480 },
      ],
    }
    edits.openViralBar()
    await edits.applyViralOptions('video-1', {})
    expect(edits.viralClipSeconds.value).toEqual([8])
    edits.onViralBind(0, ['a'])
    edits.onViralBind(1, ['b'])
    expect(edits.viralClipSeconds.value).toEqual([4, 4])
    expect(edits.viralGeneratePoints.value).toBe(2)
    await edits.onViralSubmit()
    expect(jobs.batch.mock.calls[0]?.[1]).toMatchObject({ items: [
      { inputs: [{ asset_id: 52 }], prompt: expect.stringContaining('参考图1中的主体走近') },
      { inputs: [{ asset_id: 53 }], prompt: expect.stringMatching(/1.25[\s\S]*参考图1中的元素特写[\s\S]*新款上市/) },
    ] })
    expect(findNode('v1')?.data.viralAssembly).toEqual({ canvasId: 1, ids: ['v1', 'v2'] })
    expect(findNode('v2')?.data.refItems).toMatchObject([{ assetId: 53 }])
    scope.stop()
  })

  it('高相似模式带原片，创意模式空绑定只发脚本', async () => {
    for (const faithful of [true, false]) {
      const { edits, scope, video, submitDerivedTask } = setup(true)
      video.value.viralPlan = {
        sourceAssetId: 8, duration: 5, width: 1280, height: 720, extra: '',
        shots: [{ start: 0, end: 5, text: '茶壶特写' }],
        entities: [{ id: 'b', kind: 'element', name: '茶壶', note: '', assetId: 53, width: 480, height: 480 }],
      }
      edits.openViralBar()
      edits.onViralUseSource(faithful)
      if (!faithful)
        edits.onViralBind(0, [])
      await edits.onViralSubmit()
      expect(submitDerivedTask).toHaveBeenCalledWith(expect.anything(), '爆款复刻', expect.objectContaining({
        inputs: faithful ? [{ asset_id: 8, role: 'reference_video' }, { asset_id: 53, role: 'reference' }] : [],
        params: expect.objectContaining({ mode: faithful ? 'reference' : 't2v' }),
      }), { confirm: false })
      scope.stop()
    }
  })

  it('重进画布后旧批次不能把已删除的镜头或成片挂到同编号的普通视频', async () => {
    const { edits, scope, video, pollTask } = setup(true)
    Object.assign(video.value, { content: '', assetId: undefined })
    const batch = { id: 8, canvas_id: 1, status: 'done', remake_stage: 'done',
      items: [{ layer: 'viral_shot', node_id: 'video-1', status: 'succeeded', task_id: 45 }] }
    jobs.latest.mockResolvedValueOnce({ success: true, data: batch })
    await edits.restoreViralBatch()
    expect(video.value.taskId).toBeUndefined()
    expect(pollTask).not.toHaveBeenCalled()
    jobs.latest.mockResolvedValueOnce({ success: true, data: {
      ...batch, items: [{ ...batch.items[0], node_id: 'removed' }],
      merge_node_id: 'video-1', output_url: '/old.mp4', output_asset_id: 90,
    } })
    await edits.restoreViralBatch()
    expect(video.value.content).toBe('')
    expect(video.value.assetId).toBeUndefined()
    scope.stop()
  })

  it('停止后续只请求当前批次，继续接收已提交镜头的结果', async () => {
    const { edits, scope, pollTask, video } = setup(true)
    Object.assign(video.value, { viralSourceAssetId: 8, content: '', assetId: undefined })
    const first = { layer: 'viral_shot', node_id: 'video-1', status: 'submitted', task_id: 45 }
    const rest = [2, 3, 4].map(i => ({ layer: 'viral_shot', node_id: 'v' + i, status: 'cancelled', task_id: 0 }))
    jobs.action.mockResolvedValueOnce({ success: true, data: { id: 7, canvas_id: 1, status: 'cancelled', items: [first, ...rest] } })
    await edits.stopPendingBatch(7)
    expect(jobs.action).toHaveBeenCalledWith(7, 'stop-pending')
    expect(edits.trackedBatch.value?.items?.filter(x => x.status === 'cancelled')).toHaveLength(3)
    expect(pollTask).toHaveBeenCalledExactlyOnceWith('video-1', 45)
    scope.stop()
  })

  it('小图只标记对应角色，确认积分和创建分镜前拦截，换成合规图后解除', async () => {
    const { edits, scope, video, gateSpend, submitDerivedTask } = setup(true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 5, width: 1280, height: 720, extra: '',
      shots: [{ start: 0, end: 5, text: '跑步' }],
      entities: [
        { id: 'a', kind: 'role', name: '主角', note: '', assetId: 42, width: 239, height: 480 },
        { id: 'b', kind: 'scene', name: '背景', note: '', assetId: 43, width: 240, height: 480 },
      ],
    }
    edits.openViralBar()
    await vi.waitFor(() => expect(edits.viralImageIssues.value).toEqual({ a: 'canvas.shared.imageMinSide' }))
    await edits.onViralSubmit()
    expect(gateSpend).not.toHaveBeenCalled()
    expect(submitDerivedTask).not.toHaveBeenCalled()
    expect(jobs.batch).not.toHaveBeenCalled()
    video.value.viralPlan.entities[0]!.width = 240
    await vi.waitFor(() => expect(edits.viralImageIssues.value).toEqual({}))
    scope.stop()
  })

  it('完成转写后按时间分配口播，保留用户已改的台词', async () => {
    const { edits, scope, video, spawnDerivedText } = setup(true)
    const text = spawnDerivedText()
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 5, width: 1280, height: 720, entities: [], extra: '', transcriptId: text.id,
      shots: [{ start: 0, end: 2, text: '开门' }, { start: 2, end: 5, text: '招手', dialogue: '改过的台词' }],
    }
    edits.openViralBar()
    await nextTick()
    expect(edits.viralTranscribing.value).toBe(true)
    text.data.content = '1\n00:00:00,200 --> 00:00:01,400\n你好\n\n2\n00:00:03,000 --> 00:00:04,000\n再见'
    text.data.taskStatus = 'succeeded'
    await nextTick()
    expect(video.value.viralPlan.shots.map(s => s.dialogue)).toEqual(['你好', '改过的台词'])
    expect(video.value.viralPlan.transcriptId).toBeUndefined()
    scope.stop()
  })

  it('长原片与首帧互斥时各段均使用原片，长镜头口播只提示一次', async () => {
    jobs.sourceSeconds = 28
    const { edits, scope, video, estimateSpend } = setup(true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 28, width: 1280, height: 720, entities: [], extra: '',
      shots: [{ start: 0, end: 5, text: '跑步' }, { start: 5, end: 28, text: '挥手', dialogue: '欢迎光临' }],
    }
    edits.openViralBar()
    await edits.onViralSubmit()
    expect(jobs.split).toHaveBeenCalledExactlyOnceWith('/videos/test.mp4', [
      { start: 0, end: 5, trim: true }, { start: 5, end: 12.667, trim: true },
      { start: 12.667, end: 20.333, trim: true }, { start: 20.333, end: 28, trim: true },
    ], expect.any(Function), 'reference')
    expect(JSON.stringify(jobs.batch.mock.calls[0]?.[1]).match(/欢迎光临/g)).toHaveLength(1)
    expect(jobs.batch).toHaveBeenCalledOnce()
    expect(jobs.batch.mock.calls[0]?.[1]).toMatchObject({ items: [
      { inputs: [{ asset_id: 12, role: 'reference_video' }], params: { duration: 5, resolution: '720p', mode: 'reference' } },
      ...[1, 2, 3].map(i => ({ inputs: [{ asset_id: 12, role: 'reference_video' }], params: { duration: 8, mode: 'reference' }, depends: [{ node_id: 'v' + i, role: '' }] })),
    ] })
    expect(estimateSpend).toHaveBeenCalledWith('video-model', expect.any(Object), 1, [{ asset_id: 12, role: 'reference_video', duration: 5 }])
    scope.stop()
  })

  it('Worker 在线时只提交一次时间表，按返回顺序使用已保存的片段', async () => {
    jobs.sourceSeconds = 17
    const { edits, scope, video } = setup(true, true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 17, width: 1280, height: 720, entities: [], extra: '',
      shots: [{ start: 0, end: 7.7, text: '跑步' }, { start: 7.7, end: 17, text: '挥手' }],
    }
    const job = { id: 71, action: 'trim_ranges', source_asset_id: 8, canvas_id: 1, node_id: 'video-1' }
    jobs.createCuts.mockResolvedValueOnce({ success: true, data: { ...job, status: 0 } })
    jobs.readCuts.mockResolvedValueOnce({ success: true, data: { ...job, status: 2, outputs: [
      { type: 'video', url: '/videos/a.mp4', asset_id: 31, duration: 7.71, size_bytes: 1800 },
      { type: 'video', url: '/videos/b.mp4', asset_id: 32, duration: 9.33, size_bytes: 1900 },
    ] } })
    edits.openViralBar()
    await edits.onViralSubmit()
    expect(jobs.createCuts).toHaveBeenCalledExactlyOnceWith({
      action: 'trim_ranges', asset_id: 8, canvas_id: 1, node_id: 'video-1',
      params: { ranges: [{ start: 0, end: 7.7 }, { start: 7.7, end: 17 }] },
    })
    expect(jobs.readCuts).toHaveBeenCalledExactlyOnceWith(71)
    expect(jobs.split).not.toHaveBeenCalled()
    expect(jobs.upload).not.toHaveBeenCalled()
    expect(video.value.viralPlan.trimJob).toBeUndefined()
    expect(jobs.batch.mock.calls[0]?.[1]).toMatchObject({ items: [
      { inputs: [{ asset_id: 31, role: 'reference_video' }] }, { inputs: [{ asset_id: 32, role: 'reference_video' }] },
    ] })
    scope.stop()
  })

  it('刷新后恢复同一个裁剪任务，失败时不重复上传或生成', async () => {
    jobs.sourceSeconds = 17
    const { edits, scope, video } = setup(true, true)
    const key = JSON.stringify([1, 'video-1', 8, [{ start: 0, end: 7.7 }, { start: 7.7, end: 17 }]])
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 17, width: 1280, height: 720, entities: [], extra: '', trimJob: { id: 71, key },
      shots: [{ start: 0, end: 7.7, text: '跑步' }, { start: 7.7, end: 17, text: '挥手' }],
    }
    jobs.readCuts.mockResolvedValueOnce({ success: true, data: {
      id: 71, action: 'trim_ranges', source_asset_id: 8, canvas_id: 1, node_id: 'video-1', status: -1, error: 'failed',
    } })
    edits.openViralBar()
    await edits.onViralSubmit()
    expect(jobs.readCuts).toHaveBeenCalledExactlyOnceWith(71)
    expect(jobs.createCuts).not.toHaveBeenCalled()
    expect(jobs.batch).not.toHaveBeenCalled()
    expect(jobs.upload).not.toHaveBeenCalled()
    expect(video.value.viralPlan.trimJob).toBeUndefined()
    scope.stop()
  })

  it('17 秒原片并行上传两段，后段先完成仍按原始顺序提交并显示进度', async () => {
    jobs.sourceSeconds = 17
    const { edits, scope, video, viralStep } = setup(true)
    const steps: string[] = []
    scope.run(() => watch(viralStep, step => steps.push(step), { flush: 'sync' }))
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 17, width: 1280, height: 720, entities: [], extra: '',
      shots: [{ start: 0, end: 7.7, text: '跑步' }, { start: 7.7, end: 17, text: '挥手' }],
    }
    let finish!: () => void
    const first = new Promise<void>((resolve) => { finish = resolve })
    jobs.upload.mockImplementationOnce(async () => {
      await first
      return { success: true, data: { id: 41 } }
    }).mockResolvedValueOnce({ success: true, data: { id: 42 } })
    edits.openViralBar()
    const pending = edits.onViralSubmit()
    await vi.waitFor(() => expect(jobs.upload).toHaveBeenCalledTimes(2))
    expect(viralStep.value).toBe('canvas.remix.uploading')
    expect(jobs.batch).not.toHaveBeenCalled()
    finish()
    await pending
    expect(jobs.batch.mock.calls[0]?.[1]).toMatchObject({ items: [
      { inputs: [{ asset_id: 41 }] }, { inputs: [{ asset_id: 42 }] },
    ] })
    expect(steps).toEqual([
      'canvas.remix.checking', 'canvas.cut.loading', 'canvas.cut.reading',
      'canvas.cut.trimming 1/2', 'canvas.cut.trimming 2/2', 'canvas.remix.uploading',
      'canvas.remix.saving', '正在按分镜提交…', '',
    ])
    scope.stop()
  })

  it('有一段上传失败时不提交生成，解除忙碌状态', async () => {
    jobs.sourceSeconds = 17
    const { edits, scope, video, viralBusy, viralStep, spawnMediaNode } = setup(true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 17, width: 1280, height: 720, entities: [], extra: '',
      shots: [{ start: 0, end: 17, text: '奔跑' }],
    }
    jobs.upload.mockRejectedValueOnce(new Error('upload failed'))
    edits.openViralBar()
    await edits.onViralSubmit()
    expect(jobs.upload).toHaveBeenCalledTimes(2)
    expect(spawnMediaNode).not.toHaveBeenCalled()
    expect(jobs.batch).not.toHaveBeenCalled()
    expect(viralBusy.value).toBe(false)
    expect(viralStep.value).toBe('')
    scope.stop()
  })

  it('裁剪产物复测仍超限时不提交原片兜底', async () => {
    jobs.sourceSeconds = 24
    jobs.clipSeconds = 15.04
    const { edits, scope, video, submitDerivedTask } = setup(true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 24, width: 1280, height: 720, entities: [], extra: '',
      shots: [{ start: 0, end: 24, text: '跑步' }],
    }
    edits.openViralBar()
    await edits.onViralSubmit()
    expect(jobs.split).toHaveBeenCalledOnce()
    expect(submitDerivedTask).not.toHaveBeenCalled()
    expect(jobs.batch).not.toHaveBeenCalled()
    scope.stop()
  })
  it('复刻提交响应丢失时按分镜节点接回原批次，不重复提交', async () => {
    const { edits, scope, video } = setup(true, true, true)
    video.value.viralPlan = {
      sourceAssetId: 8, duration: 5, width: 1280, height: 720, entities: [], extra: '',
      shots: [{ start: 0, end: 5, text: '挥手' }],
    }
    jobs.latest.mockResolvedValueOnce({ success: true, data: null }).mockResolvedValueOnce({
      success: true, data: { id: 25, canvas_id: 1, status: 'running', remake_stage: 'generating', items: [{ node_id: 'v1', layer: 'viral_shot', status: 'waiting' }] },
    })
    edits.openViralBar()
    await edits.onViralSubmit()
    expect(jobs.batch).toHaveBeenCalledOnce()
    expect(edits.trackedBatch.value?.id).toBe(25)
    scope.stop()
  })

  it('60 秒拉片将首尾 16 帧拼成 4 张，保留开场动作和结尾', async () => {
    jobs.sourceSeconds = 60
    const { edits, scope, nodes } = setup()
    edits.openViralBar()
    await edits.onViralSubmit()
    expect(jobs.montage).toHaveBeenCalledTimes(4)
    expect(jobs.createText).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      inputs: Array.from({ length: 4 }, () => ({ asset_id: 12, role: 'image' })),
      params: { reverse: 'timestamped', frames: 16 },
      prompt: expect.stringMatching(/图1第2格：约 1.0s[\s\S]*图4第4格：约 60.0s/),
    }))
    expect(nodes.value).toHaveLength(1)
    expect(edits.viralPlan.value?.shots[0]?.text).toBe('主角奔跑')
    scope.stop()
  })

  it('后台轮询晚到的成功文本仍进入分镜编辑，不再次拉片', async () => {
    const { edits, scope, viralOpen, viralBusy } = setup()
    const delayed = Promise.withResolvers<Awaited<ReturnType<typeof jobs.readText>>>()
    jobs.readText.mockReturnValueOnce(delayed.promise)
    edits.openViralBar()
    const pending = edits.onViralSubmit('换主角')
    await vi.waitFor(() => expect(jobs.readText).toHaveBeenCalledOnce())
    delayed.resolve({ success: true, data: { id: 42, status: 'succeeded', result_text: result } })
    await pending
    expect(viralBusy.value).toBe(false)
    expect(viralOpen.value).toBe(true)
    expect(edits.viralPlan.value).toMatchObject({ width: 1280, height: 720, extra: '换主角', shots: [{ text: '主角奔跑' }] })
    expect(jobs.createText).toHaveBeenCalledOnce()
    scope.stop()
  })

  it('重新打开原视频时复用已有分镜，主动重新拉片后不再恢复旧结果', async () => {
    const { edits, scope, spawnDerivedText, submitDerivedTask } = setup()
    Object.assign(spawnDerivedText().data, { taskStatus: 'succeeded', content: result })
    edits.openViralBar()
    await nextTick()
    expect(edits.viralPlan.value?.shots[0]?.text).toBe('主角奔跑')
    edits.onViralReset()
    edits.openViralBar()
    edits.openViralBar()
    await nextTick()
    expect(edits.viralPlan.value).toBeNull()
    expect(submitDerivedTask).not.toHaveBeenCalled()
    scope.stop()
  })

  it('同名的普通视频反推文本不会触发复刻弹窗', async () => {
    const { edits, scope, spawnDerivedText } = setup()
    Object.assign(spawnDerivedText().data, { taskStatus: 'succeeded', content: '_Timestamped prompts_\n- 0-5s：奔跑' })
    edits.openViralBar()
    await nextTick()
    expect(edits.viralPlan.value).toBeNull()
    scope.stop()
  })

  it('刷新后接着等待已提交的任务，保留原片尺寸和改写要求', async () => {
    const { edits, scope, viralBusy, spawnDerivedText, submitDerivedTask } = setup()
    const text = spawnDerivedText()
    text.data.viralAnalysis = { sourceAssetId: 8, duration: 5, width: 720, height: 1280, extra: '竖屏' }
    edits.openViralBar()
    expect(viralBusy.value).toBe(true)
    await edits.onViralSubmit()
    Object.assign(text.data, { taskStatus: 'succeeded', content: result })
    await vi.waitFor(() => expect(viralBusy.value).toBe(false))
    expect(edits.viralPlan.value).toMatchObject({ width: 720, height: 1280, extra: '竖屏' })
    expect(submitDerivedTask).not.toHaveBeenCalled()
    scope.stop()
  })

  it('同一节点换了视频后不套用旧任务的分镜', async () => {
    const { edits, scope, video, spawnDerivedText } = setup()
    const text = spawnDerivedText()
    text.data.viralAnalysis = { sourceAssetId: 8, duration: 5, width: 720, height: 1280, extra: '' }
    edits.openViralBar()
    video.value.assetId = 9
    Object.assign(text.data, { taskStatus: 'succeeded', content: result })
    await nextTick()
    await nextTick()
    expect(edits.viralPlan.value).toBeNull()
    scope.stop()
  })
})
