import { isContentNode, type CanvasFlowNode } from '~/utils/canvas-group'
import { buildCameraPrompt, normalizeCameraSetup } from '~/utils/canvas-camera'
import {
  appendFxPrompt,
  appendStylePrompt,
  cameraIdsInPrompt,
  cameraMoveLabel,
  expandCameraTokens,
  isPanoramaRatio,
} from '~/utils/canvas-node-kinds'
import { expandMarkTokens } from '~/utils/canvas-mark'
import { nodeRatio } from '~/utils/canvas-node-params'
import { audioUsesVoice, buildAudioPrompt, parseAudioKind } from '~/utils/canvas-audio'
import type { GeneratePayload, GenerationModel, TaskInput, TaskType } from '~/types/creative'

/** 一次批量出图最多几张 */
export const CANVAS_MAX_BATCH = 4

export type CanvasGenerateNotice = {
  key: string
  params?: Record<string, unknown>
  track?: { event: string, props: Record<string, unknown> }
  /** 有这个字段时，调用方把模型记进「本会话已提醒」，避免同一模型反复弹失败率 */
  warnModel?: string
}

export type CanvasGeneratePlan = {
  ok: true
  type: TaskType
  model: string
  prompt: string
  params: Record<string, unknown>
  inputs: TaskInput[]
  subjectIds: number[]
  subjectVersions?: Record<string, number>
  subjectLooks?: Record<string, string>
  lang?: string
  voice?: string
  wanted: number
  notices: CanvasGenerateNotice[]
  /** 图片比例，调用方用来改节点尺寸；全景图不返回 */
  ratio?: string
}

export type CanvasGenerateReject = {
  ok: false
  messageKey: string
}

/** 节点种类对应的任务类型。角色 / 场景 / 编辑 / 全景都出图，导演台出视频。 */
export function canvasGenerateTaskType(kind: string): TaskType | null {
  const type = (
    kind === 'director'
      ? 'video'
      : kind === 'character' || kind === 'scene' || kind === 'edit' || kind === 'panorama'
        ? 'image'
        : kind
  ) as TaskType
  if (!['text', 'image', 'video', 'audio'].includes(type))
    return null
  return type
}

/**
 * 生成能不能提交、请求体长什么样。
 * 不扣点、不调接口：跟练回放和重拍片段由调用方在进这里之前接住。
 */
export function planCanvasGenerate(input: {
  node: CanvasFlowNode | null | undefined
  payload?: GeneratePayload
  connectedText?: string
  plainText?: string
  inputs?: TaskInput[]
  unlinkedRefs?: number
  canvasId?: number
  translate?: (key: string) => string
  alreadyWarned?: boolean
  recentWarn?: Pick<GenerationModel, 'recent_warn' | 'recent_fail_rate'> | null
}): CanvasGeneratePlan | CanvasGenerateReject {
  const node = input.node
  if (!node || !isContentNode(node))
    return { ok: false, messageKey: '请先选择节点' }
  const kind = node.data.kind
  const type = canvasGenerateTaskType(kind)
  if (!type)
    return { ok: false, messageKey: '请先选择节点' }
  const payload = input.payload
  if (!payload?.model)
    return { ok: false, messageKey: '请在节点面板里选择模型后点击生成' }

  let prompt = (payload.prompt || node.data.prompt || '').trim()
  if (!prompt && (type === 'image' || type === 'video' || kind === 'director'))
    prompt = String(input.connectedText || '').trim()
  if (!prompt && type !== 'audio')
    return { ok: false, messageKey: '请先填写提示词' }
  if (type === 'text') {
    const existing = String(input.plainText || '')
    if (existing && existing !== prompt)
      prompt = `${prompt}\n\n【当前文本】\n${existing}`
  }
  if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running')
    return { ok: false, messageKey: '该节点正在生成中' }

  const params = { ...payload.params }
  const notices: CanvasGenerateNotice[] = []
  const unlinkedRefs = input.unlinkedRefs || 0
  if (unlinkedRefs) {
    notices.push({
      key: 'assets.library.missingReferences',
      params: { n: unlinkedRefs },
      track: {
        event: 'ref_missing',
        props: { source: 'canvas_unlinked', count: unlinkedRefs, canvas_id: input.canvasId || 0, type },
      },
    })
  }

  // 少抽卡（API.md 39.5）：首帧 / 首尾帧模式却没有任何可当首帧的图，提交了也是白花钱，先拦下。
  // 只管视频节点；引用了主体或挂了角色素材的不拦（服务端会把主体图并进 inputs，口播就是这么走的）。
  const videoMode = typeof params.mode === 'string' ? params.mode : ''
  const given = input.inputs || []
  if (kind === 'video' && videoMode === 'extend' && !given.some(item => item.role === 'reference_video')) {
    return { ok: false, messageKey: '先接一段视频，再续写' }
  }
  if (kind === 'video' && videoMode === 'imageRef') {
    const hasImage = given.some(item => item.role === 'reference' || item.role === 'image' || item.role === 'character')
    const hasSubject = (payload.subject_ids ?? node.data.subjectIds ?? []).length > 0
    if (!hasImage && !hasSubject)
      return { ok: false, messageKey: '图片参考至少接一张图' }
  }
  if (kind === 'video' && videoMode === 'reference') {
    const visual = given.some(item => item.role === 'reference' || item.role === 'image' || item.role === 'reference_video' || item.role === 'character')
    const audio = given.some(item => item.role === 'reference_audio')
    const hasSubject = (payload.subject_ids ?? node.data.subjectIds ?? []).length > 0
    if (audio && !visual && !hasSubject)
      return { ok: false, messageKey: '全能参考不能只有音频，再接一张图或一段视频' }
  }
  if (kind === 'video' && (videoMode === 'i2v' || videoMode === 'fl2v')) {
    const hasFrame = given.some(item => item.role === 'first_frame' || item.role === 'character')
    const hasSubject = (payload.subject_ids ?? node.data.subjectIds ?? []).length > 0
    if (!hasFrame && !hasSubject) {
      return {
        ok: false,
        messageKey: unlinkedRefs
          ? 'canvas.gate.firstFrameUnlinked'
          : videoMode === 'fl2v' ? 'canvas.gate.needFirstFrameFl2v' : 'canvas.gate.needFirstFrame',
      }
    }
  }
  // 时长 / 分辨率被面板按模型支持的档位改过时，明确告诉用户改成了什么，不静默改
  for (const item of payload.spec_adjusted ?? []) {
    if (!item || item.from === item.to)
      continue
    notices.push({
      key: item.key === 'resolution' ? 'canvas.gate.resolutionAdjusted' : 'canvas.gate.durationAdjusted',
      params: { from: item.from, to: item.to },
    })
  }

  const camIds = cameraIdsInPrompt(prompt)
  if (camIds.length)
    prompt = expandCameraTokens(prompt)
  prompt = expandMarkTokens(prompt, node.data.markElements)
  const camId = camIds.at(-1) || node.data.cameraMove
  if (camId) {
    params.camera = camId
    if (!camIds.length) {
      const camText = input.translate?.(cameraMoveLabel(camId) || '') || ''
      if (camText && type === 'video' && !prompt.includes(camText))
        prompt = prompt ? `${prompt}\n\n${camText}` : camText
    }
  }
  if (node.data.fxPreset) {
    params.fx = node.data.fxPreset
    if (type === 'image' || type === 'video')
      prompt = appendFxPrompt(prompt, node.data.fxPreset)
  }
  if (node.data.stylePreset && (type === 'image' || type === 'video')) {
    prompt = appendStylePrompt(prompt, node.data.stylePreset)
    params.style_preset = node.data.stylePreset.id
  }
  const cameraPrompt = buildCameraPrompt(node.data.camera)
  if (cameraPrompt && (type === 'image' || type === 'video')) {
    prompt = `${prompt}\n\n${cameraPrompt}`
    params.camera_setup = normalizeCameraSetup(node.data.camera)
  }
  const audioKind = type === 'audio' ? parseAudioKind(params.audioKind ?? payload.params?.audioKind) : 'narration'
  if (type === 'audio') {
    prompt = buildAudioPrompt(audioKind, prompt, typeof params.mood === 'string' ? params.mood : '')
    if (!prompt)
      return { ok: false, messageKey: '请先填写提示词' }
    if (!audioUsesVoice(audioKind)) {
      delete params.lang
      delete params.voice
    }
  }

  const subjectIds = (payload.subject_ids ?? node.data.subjectIds ?? []).slice(0, 4)
  if (kind === 'panorama') {
    const [w = 0, h = 0] = String(params.size || '').split(/[xX*×]/).map(Number)
    if (!isPanoramaRatio(w, h))
      return { ok: false, messageKey: '当前模型出不了 2:1 全景，换一个图片模型' }
    if (!String(params.size).includes('*'))
      params.size = `${w}x${h}`
    delete params.ratio
  }
  const wanted = type === 'image' && kind !== 'panorama'
    ? Math.max(1, Math.min(CANVAS_MAX_BATCH, Number(params.count) || 1))
    : 1
  params.count = 1

  const info = input.recentWarn
  if (info?.recent_warn && payload.model && !input.alreadyWarned) {
    notices.push({
      key: '这个模型近 7 天失败率 {rate}%，可以换一个再试',
      params: { rate: Math.round(Number(info.recent_fail_rate) || 0) },
      warnModel: payload.model,
    })
  }

  const ratio = (type === 'image' || type === 'video') && kind !== 'panorama'
    ? nodeRatio(params)
    : undefined

  return {
    ok: true,
    type,
    model: payload.model,
    prompt,
    params,
    inputs: input.inputs || [],
    subjectIds,
    subjectVersions: payload.subject_versions ?? node.data.subjectVersions,
    subjectLooks: payload.subject_looks ?? node.data.subjectLooks,
    lang: type === 'audio' && !audioUsesVoice(audioKind) ? undefined : payload.lang,
    voice: type === 'audio' && !audioUsesVoice(audioKind) ? undefined : payload.voice,
    wanted,
    notices,
    ratio,
  }
}
