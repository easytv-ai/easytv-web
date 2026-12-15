/**
 * 画布上的图片编辑、视频处理条和分镜拼接。
 */
import { computed, nextTick, onScopeDispose, reactive, ref, watch, type ComputedRef, type Ref } from 'vue'
import assetApi from '~/api/asset'
import { batchApi } from '~/api/batch'
import canvasApi from '~/api/canvas'
import taskApi from '~/api/task'
import { hasNativeAudio } from '~/utils/canvas-talking'
import { applyRemakePictures } from '~/utils/remake-source'
import { buildViralShotPrompt, parseViralBreakdown, pickViralModel, viralAnalysisInstruction, viralEffectiveRatio, viralEffectiveResolution, viralGenerationPrompt, viralInputsForChain, viralMappedEntities, viralModels, viralParamOptions, viralRatio, viralShotBatchItems, viralShotSeconds, VIRAL_BATCH_LAYER, type ViralPlan } from '~/utils/canvas-viral'
import { effectiveUnitPrice } from '~/utils/model-price'
import { shortModelName } from '~/utils/model-name'
import { useGenerationModelDetail } from '~/composables/useGenerationModelDetail'
import { canvasRefSupport, firstFrameExcludedRoles } from '~/utils/canvas-reference-support'
import { batchActive, batchFrameAssetId, batchNodePatches } from '~/utils/create-batch'
import { canvasAssetIsImage, canvasSyncRefFields, nodeHasUploadedImage } from '~/utils/canvas-refs'
import { startHiddenAwarePoll } from '~/utils/hidden-poll'
import type { GenerationBatch, GenerationModelDetail } from '~/types/creative'
import {
  IMAGE_EDIT_PROMPTS,
  outpaintPrompt,
  framePullInstruction,
  promptReverseInstruction,
  promptReverseVideoInstruction,
  upscaleClarity,
  upscalePrompt,
  upscaleRatio,
  upscaleTierSize,
  cropImageFraction,
  montageImages,
  sliceImageFractions,
} from '~/utils/canvas-image-edit'
import {
  captureVideoFrame,
  formatFrameClock,
  probeMediaDuration,
  pickKnownDuration,
  planStripFrameTimes,
  promptReverseFrameRanges,
  samplePromptReverseTimes,
} from '~/utils/canvas-video-frame'
import { isGptImageModel, isImageEditModel, pickImageEditModel, pickImageUpscaleModel, pickLightModel, pickRemoveBgModel, pickVisionTextModel, preferredImageModel, shownImageUpscaleModel } from '~/utils/image-input'
import { splitBoardLayout, type GridCell } from '~/utils/canvas-grid-split'
import { MONTAGE_CELL, montageCellAspect, montageNodeSize, type MontageOptions, type MontageSource } from '~/utils/canvas-montage'
import { applyOptimizedPrompt, canOptimizePrompt, cleanOptimizedPrompt, promptOptimizeInstruction } from '~/utils/canvas-prompt-optimize'
import { mediaGridLayout } from '~/utils/canvas-media-job'
import { expandPromptTokens } from '~/utils/canvas-mark'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'
import { canvasLocalUrl } from '~/utils/canvas-local-url'
import { canvasMergeRunning, publishMergeProgress, trackMergeUpload } from '~/utils/canvas-merge-state'
import { clampCropRect, MergeVideoError } from '~/utils/canvas-video-merge'
import {
  canvasFitMediaSize,
  canvasKindIndex,
  canvasNodeTitle,
  isDepthMotionNode,
  isFramePullNode,
  isImageHdNode,
} from '~/utils/canvas-node-kinds'
import {
  defaultGroupColor,
  isContentNode,
  isGroupNode,
  isNodeLocked,
  layoutGroupChildren,
  nodeSize,
  nodesBounds,
  storyboardCols,
  type CanvasFlowNode,
} from '~/utils/canvas-group'
import type { Asset, MediaAction, TaskInput } from '~/types/creative'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'

export function useCanvasImageEdits(opts: { blocked?: () => boolean, selectViralSource: (node: CanvasFlowNode) => Promise<void> } & Record<string, any>) {
  const {
    selected,
    selectedGroup,
    notify,
    t,
    locale,
    closeOverlays,
    updateNodeData,
    pushHistory,
    counts,
    addNodes,
    addEdges,
    addSelectedNodes,
    defaultEdgeOptions,
    ensureMediaAction,
    mediaSourceOf,
    mediaSourceNode,
    spawnMediaNode,
    spawnDerivedImage,
    spawnDerivedText,
    submitDerivedTask,
    submitMediaJob,
    gateSpend,
    estimateSpend,
    imageHdSourcePx,
    applyTaskToNode,
    pollTask,
    refreshWallet,
    waitTask,
    applyMediaNodeSize,
    openAssetPicker,
    canvasId,
    spawnDepthNode,
    runSubjectAction,
    relabelGroups,
    groupNodeList,
    updateNode,
    editSrc,
    montageOpen,
    gridSplitOpen,
    gridSplitNodeId,
    groupCount,
    angleBusy,
    angleNodeId,
    angleOpen,
    angleSrc,
    cropNodeId,
    cropOpen,
    cropVariant,
    depthBusy,
    depthResolution,
    depthModel,
    depthNodeId,
    depthOpen,
    eraseMode,
    eraseNodeId,
    eraseOpen,
    flipNodeId,
    flipOpen,
    lightBusy,
    lightNodeId,
    lightOpen,
    lightSrc,
    mattingBusy,
    mattingNodeId,
    mattingOpen,
    optimizeBusy,
    optimizeError,
    optimizeModel,
    optimizeNodeId,
    optimizeOpen,
    optimizeOriginal,
    optimizePoints,
    optimizeResult,
    outpaintBusy,
    outpaintNodeId,
    outpaintOpen,
    smartEditAssetId,
    smartEditBusy,
    smartEditNodeId,
    smartEditOpen,
    smartEditPick,
    smartEditSrc,
    viralBusy,
    viralModelId,
    viralNodeId,
    viralOpen,
    viralRatioPick,
    viralResolutionPick,
    viralSourceSeconds,
    viralStep,
  } = opts
  const nodes = opts.nodes as Ref<CanvasFlowNode[]>
  const { models: generationModelList, growth: growthConfig, ensureModels, resolveVisionTextModel } = useCanvasCatalog()
  const findNode = opts.findNode as (id: string) => CanvasFlowNode | undefined
  function nodeFrozen(node: CanvasFlowNode | undefined | null) {
    return isNodeLocked(node, nodes.value)
  }
  const smartEditRefs = opts.smartEditRefs as Ref<Array<{ assetId: number, url: string }>>
  const mediaActions = opts.mediaActions as Ref<MediaAction[]>
  const montageSources = opts.montageSources as ComputedRef<MontageSource[]>
  const nodeImageUrl = opts.nodeImageUrl as (node: CanvasFlowNode) => string
  let optimizeSeq = 0

function currentImageSrc(node = selected.value) {
  if (!node || !isContentNode(node))
    return ''
  const content = node.data.content?.trim() || ''
  if (content && isMediaUrl(content))
    return resolveMediaUrl(content)
  if (node.data.refUrl && isMediaUrl(node.data.refUrl))
    return resolveMediaUrl(node.data.refUrl)
  return ''
}

/** 多视角和去除背景共用后台指定的图片模型；面板报价必须读同一份 */
const imageEditModel = computed(() => pickRemoveBgModel(generationModelList.value, growthConfig.value?.remove_bg_model) || '')
/** 打光固定 qwen-image-3.0-pro；报价和提交读同一份 */
const lightModel = computed(() => pickLightModel(generationModelList.value) || '')

function defaultImageModel() {
  return preferredImageModel(generationModelList.value) || 'lib-image'
}

function openSmartEdit() {
  const node = selected.value
  const src = currentImageSrc(node)
  if (!node || !isContentNode(node) || !src) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (nodeFrozen(node))
    return
  closeOverlays(['depth', 'light', 'angle', 'crop', 'outpaint', 'flip', 'mark'])
  smartEditNodeId.value = node.id
  smartEditSrc.value = src
  smartEditAssetId.value = Number(node.data.assetId || node.data.refAssetId || 0)
  smartEditRefs.value = []
  smartEditOpen.value = true
}

const depthExtractModels = computed(() => (mediaActions.value.find(item => item.action === 'depth_extract')?.models || []).map(String).filter(Boolean))

function openDepthBar() {
  const node = selected.value
  if (!node || !isContentNode(node) || !currentImageSrc(node)) {
    notify(t('请先生成或添加素材'), 'error')
    return
  }
  if (nodeFrozen(node))
    return
  if (node.data.kind !== 'image' && node.data.kind !== 'video' && node.data.kind !== 'director') {
    notify(t('请先选择图片或视频节点'), 'error')
    return
  }
  if (!ensureMediaAction('depth_extract'))
    return
  if (depthOpen.value && depthNodeId.value === node.id) {
    depthOpen.value = false
    return
  }
  closeOverlays(['smartEdit', 'light', 'angle', 'crop', 'outpaint', 'flip', 'mark', 'erase', 'matting', 'viral', 'extendStrip', 'clipStrip', 'splitStrip'])
  depthNodeId.value = node.id
  depthResolution.value = '480p'
  depthModel.value = depthExtractModels.value[0] || ''
  depthOpen.value = true
}

const reverseBusy = ref(false)

/**
 * 视频时长：先直接读 metadata（不设 crossOrigin，存储没配 CORS 也读得到），读不到再用资产库里记的时长；都没有返回 0。
 */
async function resolveVideoDuration(src: string, assetId = 0): Promise<number> {
  const probed = await probeMediaDuration(src).catch(() => 0)
  if (probed > 0 || !(assetId > 0))
    return pickKnownDuration(probed)
  try {
    const res = await assetApi.get(assetId)
    return pickKnownDuration(res?.success ? res.data?.duration : 0)
  }
  catch {
    return 0
  }
}

type VideoReverseMaterial = {
  inputs: TaskInput[]
  ranges: ReturnType<typeof promptReverseFrameRanges>
  duration: number
  width: number
  height: number
}

/**
 * 视频反推的原料：浏览器抽关键帧 → 上传成图片素材，顺带带回原片时长与像素尺寸。
 * 读不到像素（跨域）时返回 null，不回退到服务端 ffmpeg。
 */
async function collectVideoReverseInputs(src: string, assetId = 0): Promise<VideoReverseMaterial | null> {
  notify(t('正在抽取关键帧…'))
  const duration = await resolveVideoDuration(src, assetId)
  if (!(duration > 0)) {
    // 没有时长只能抽到首帧，反推出来的分镜时间轴是假的，不如直说
    notify(t('canvas.videoTool.durationUnknown'), 'error')
    return null
  }
  const times = samplePromptReverseTimes(duration)
  const ranges = promptReverseFrameRanges(times, duration)
  const inputs: TaskInput[] = []
  let width = 0
  let height = 0
  try {
    for (const frame of ranges) {
      const snapped = await captureVideoFrame(src, frame.timeSec)
      width ||= snapped.width
      height ||= snapped.height
      const file = new File([snapped.blob], `reverse-frame-${frame.index}.jpg`, { type: 'image/jpeg' })
      const uploaded = await assetApi.upload(file, undefined, 'media')
      if (!uploaded?.success || !uploaded.data?.id) {
        notify(uploaded?.message || t('关键帧上传失败'), 'error')
        return null
      }
      inputs.push({ asset_id: uploaded.data.id, role: 'image' })
    }
  }
  catch {
    notify(t('抽取关键帧失败，请确认视频可跨域读取'), 'error')
    return null
  }
  if (!inputs.length)
    return null
  return { inputs, ranges, duration, width, height }
}

/** 视频反推：浏览器抽关键帧 → 上传 → 看图模型输出 Timestamped prompts */
async function runVideoPromptReverse(
  from: CanvasFlowNode & { data: CanvasNodeData },
  model: string,
) {
  const src = currentImageSrc(from)
  if (!src) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  const material = await collectVideoReverseInputs(src, Number(from.data.assetId) || 0)
  if (!material)
    return
  await submitDerivedTask(spawnDerivedText(from, 'Timestamped prompts'), '反推提示词', {
    type: 'text',
    model,
    prompt: promptReverseVideoInstruction(locale.value, material.ranges, material.duration),
    params: { reverse: 'timestamped', frames: material.ranges.length },
    inputs: material.inputs,
  })
}

/** 反推提示词：图片一段词；视频抽多帧，按时间戳分段 */
async function runPromptReverse() {
  const from = selected.value
  if (!from || !isContentNode(from) || reverseBusy.value)
    return
  const isVideo = from.data.kind === 'video' || from.data.kind === 'director'
  if (!currentImageSrc(from)) {
    notify(isVideo ? t('请先生成或添加一段视频') : t('请先生成或添加一张图片'), 'error')
    return
  }
  const model = await resolveVisionTextModel()
  if (!model) {
    notify(t('暂无能识别图片的文本模型，请联系运营开通'), 'error')
    return
  }
  reverseBusy.value = true
  try {
    if (isVideo) {
      await runVideoPromptReverse(from, model)
      return
    }
    const assetId = await ensureNodeImageAsset(from)
    if (!assetId) {
      notify(t('原图无法读取，请先把图片上传到资产库再编辑'), 'error')
      return
    }
    await submitDerivedTask(spawnDerivedText(from, '反推提示词'), '反推提示词', {
      type: 'text',
      model,
      prompt: promptReverseInstruction(locale.value),
      params: {},
      inputs: [{ asset_id: assetId, role: 'image' }],
    })
  }
  finally {
    reverseBusy.value = false
  }
}

function openLightPanel() {
  const node = selected.value
  const src = currentImageSrc(node)
  if (!node || !isContentNode(node) || !src) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (nodeFrozen(node))
    return
  if (lightOpen.value && lightNodeId.value === node.id) {
    lightOpen.value = false
    return
  }
  closeOverlays(['smartEdit', 'depth', 'crop', 'outpaint', 'flip', 'mark', 'angle'])
  lightNodeId.value = node.id
  lightSrc.value = src
  lightOpen.value = true
  void ensureModels()
}

async function onLightSubmit(payload: { prompt: string }) {
  const from = findNode(lightNodeId.value) as CanvasFlowNode | undefined
  if (!from || !isContentNode(from) || nodeFrozen(from) || lightBusy.value)
    return
  if (!currentImageSrc(from)) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  await ensureModels()
  const model = lightModel.value
  if (!model) {
    notify(t('暂无支持图片编辑的模型，请联系运营开通'), 'error')
    return
  }
  lightBusy.value = true
  try {
    const assetId = await ensureNodeImageAsset(from)
    if (!assetId) {
      notify(t('原图无法读取，请先把图片上传到资产库再编辑'), 'error')
      return
    }
    await submitDerivedTask(spawnDerivedImage(from, '打光', payload.prompt), '打光', {
      type: 'image',
      model,
      prompt: payload.prompt,
      params: {},
      inputs: [{ asset_id: assetId, role: 'image' }],
    })
  }
  finally {
    lightBusy.value = false
  }
}

async function runUpscale(scale: import('~/utils/canvas-image-edit').UpscaleScale, fromNode?: CanvasFlowNode) {
  const from = fromNode || selected.value
  if (!from || !isContentNode(from))
    return
  if (!currentImageSrc(from)) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (from.data.taskStatus === 'pending' || from.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return
  }
  const models = await ensureModels()
  const model = pickImageUpscaleModel(models, defaultImageModel())
  if (!model) {
    notify(t('暂无支持图片编辑的模型，请联系运营开通'), 'error')
    return
  }
  if (isGptImageModel(model)) {
    notify(t('当前图片模型无法输出 2K / 4K，图片高清需要支持更大尺寸的图片模型'), 'error')
    return
  }
  const assetId = await ensureNodeImageAsset(from)
  if (!assetId) {
    notify(t('原图无法读取，请先把图片上传到资产库再编辑'), 'error')
    return
  }
  const px = await imagePixelSize(currentImageSrc(from))
  const size = upscaleTierSize(px.width, px.height, scale)
  const clarity = upscaleClarity(scale)
  const ratio = upscaleRatio(px.width, px.height)
  const prompt = upscalePrompt(scale)
  const label = `${t('高清')} ${scale}x`
  const sibling = spawnDerivedImage(from, '图片高清', prompt, { label })
  if (isContentNode(sibling)) {
    sibling.data.model = model
    sibling.data.params = { ratio, clarity, size }
  }
  await submitDerivedTask(sibling, label, {
    type: 'image',
    model,
    prompt,
    params: { edit: 'upscale', mode: 'i2i', scale, size, clarity, ratio, width: px.width, height: px.height },
    inputs: [{ asset_id: assetId, role: 'image' }],
  })
}

function imagePixelSize(src: string) {
  return new Promise<{ width: number, height: number }>((resolve) => {
    if (!src || typeof Image === 'undefined') {
      resolve({ width: 0, height: 0 })
      return
    }
    const img = new Image()
    img.onload = () => resolve({
      width: img.naturalWidth || 0,
      height: img.naturalHeight || 0,
    })
    img.onerror = () => resolve({ width: 0, height: 0 })
    img.src = src
  })
}

/** 高清面板报价用的原图像素。切倍数不用重测，换原图或换节点才重测。 */
let imageHdPxSeq = 0
watch(
  () => {
    const node = selected.value
    if (!node || !isContentNode(node) || !isImageHdNode(node.data))
      return ''
    const from = mediaSourceNode(node)
    if (!from || from.id === node.id)
      return ''
    return `${from.id}\n${currentImageSrc(from)}`
  },
  (key) => {
    const seq = ++imageHdPxSeq
    const target = imageHdSourcePx as Ref<{ width: number, height: number }> | undefined
    if (!target)
      return
    const src = key.slice(key.indexOf('\n') + 1)
    if (!src) {
      target.value = { width: 0, height: 0 }
      return
    }
    void imagePixelSize(src).then((px) => {
      if (seq === imageHdPxSeq)
        target.value = px
    })
  },
  { immediate: true },
)

/** 图片高清：在原图下方挂一个空的「高清」节点。倍数和模型在节点底下的面板里，点发送再提交。 */
async function openImageHd() {
  const from = selected.value
  if (!from || !isContentNode(from) || from.data.kind !== 'image' || !currentImageSrc(from)) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (nodeFrozen(from))
    return
  if (from.data.taskStatus === 'pending' || from.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return
  }
  closeOverlays(['smartEdit', 'depth', 'light', 'angle', 'crop', 'erase', 'outpaint', 'flip', 'mark', 'extendStrip', 'clipStrip', 'splitStrip', 'matting', 'viral'])
  const list = await ensureModels()
  const model = pickImageUpscaleModel(list, defaultImageModel())
  const size = nodeSize(from)
  counts.image += 1
  const id = `image-${counts.image}`
  const sibling: CanvasFlowNode = {
    id,
    type: 'easytv',
    position: { x: from.position.x, y: from.position.y + size.h + 80 },
    width: size.w,
    height: size.h,
    style: {
      ...(typeof from.style === 'object' && from.style ? from.style : {}),
      width: `${size.w}px`,
      height: `${size.h}px`,
    },
    selected: true,
    data: {
      kind: 'image',
      label: t('高清'),
      tag: '高清',
      content: '',
      prompt: '',
      mode: 'idle',
      imageHdParams: { model, scale: 2 },
    },
  }
  if (from.parentNode) {
    sibling.parentNode = from.parentNode
    sibling.extent = 'parent'
    sibling.expandParent = true
  }
  for (const node of nodes.value)
    node.selected = false
  addNodes(sibling)
  addEdges({
    id: `e-${from.id}-${id}-${Date.now()}`,
    source: from.id,
    target: id,
    sourceHandle: 'out',
    targetHandle: 'in',
    ...defaultEdgeOptions,
  })
  pushHistory()
  nextTick(() => {
    const created = findNode(id)
    if (created)
      addSelectedNodes([created])
  })
}

function onImageHdParamsUpdate(params: NonNullable<import('~/utils/canvas-node-kinds').CanvasNodeData['imageHdParams']>) {
  const node = selected.value
  if (!node || !isContentNode(node) || !isImageHdNode(node.data) || nodeFrozen(node))
    return
  updateNodeData(node.id, { imageHdParams: params })
}

async function onImageHdSubmit() {
  const node = selected.value
  if (!node || !isContentNode(node) || !isImageHdNode(node.data) || nodeFrozen(node))
    return
  if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return
  }
  const from = mediaSourceNode(node)
  if (!from || from.id === node.id || !currentImageSrc(from)) {
    notify(t('canvas.imageEdit.hdNeedsImage'), 'error')
    return
  }
  const list = await ensureModels()
  const model = shownImageUpscaleModel(list, node.data.imageHdParams?.model)
  if (!model) {
    notify(t('暂无支持图片编辑的模型，请联系运营开通'), 'error')
    return
  }
  if (isGptImageModel(model)) {
    notify(t('当前图片模型无法输出 2K / 4K，图片高清需要支持更大尺寸的图片模型'), 'error')
    return
  }
  const scale = node.data.imageHdParams?.scale === 4 || node.data.imageHdParams?.scale === 6
    ? node.data.imageHdParams.scale
    : 2
  const assetId = await ensureNodeImageAsset(from)
  if (!assetId) {
    notify(t('原图无法读取，请先把图片上传到资产库再编辑'), 'error')
    return
  }
  const px = await imagePixelSize(currentImageSrc(from))
  const size = upscaleTierSize(px.width, px.height, scale)
  const clarity = upscaleClarity(scale)
  const ratio = upscaleRatio(px.width, px.height)
  const prompt = upscalePrompt(scale)
  const params = { edit: 'upscale', mode: 'i2i', scale, size, clarity, ratio, width: px.width, height: px.height }
  if (!await gateSpend(estimateSpend(model, params)))
    return
  updateNodeData(node.id, {
    prompt,
    model,
    params: { ratio, clarity, size },
    imageHdParams: { model, scale },
  })
  const res = await taskApi.create({
    type: 'image',
    model,
    prompt,
    params,
    inputs: [{ asset_id: assetId, role: 'image' }],
    canvas_id: canvasId() || undefined,
    node_id: node.id,
  })
  if (!res?.success || !res.data) {
    notify(res?.message || t('提交失败'), 'error')
    return
  }
  applyTaskToNode(node.id, res.data)
  pushHistory()
  void refreshWallet()
  if (res.data.status === 'pending' || res.data.status === 'running') {
    notify(t('已提交编辑任务'))
    pollTask(node.id, res.data.id)
  }
  else if (res.data.status === 'failed') {
    notify(res.data.error_msg || t('生成失败'), 'error')
  }
}

async function runRemoveBg(action: 'bg-object' | 'bg-person') {
  const from = selected.value
  if (!from || !isContentNode(from))
    return
  if (!currentImageSrc(from)) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (from.data.taskStatus === 'pending' || from.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return
  }
  const models = await ensureModels()
  const model = pickRemoveBgModel(models, growthConfig.value?.remove_bg_model)
  if (!model) {
    notify(t('暂无支持图片编辑的模型，请联系运营开通'), 'error')
    return
  }
  const assetId = await ensureNodeImageAsset(from)
  if (!assetId) {
    notify(t('原图无法读取，请先把图片上传到资产库再编辑'), 'error')
    return
  }
  const tag = action === 'bg-person' ? '保留人物' : '保留物品'
  const prompt = IMAGE_EDIT_PROMPTS[action]
  await submitDerivedTask(spawnDerivedImage(from, tag, prompt), tag, {
    type: 'image',
    model,
    prompt,
    params: { edit: action, mode: 'i2i' },
    inputs: [{ asset_id: assetId, role: 'image' }],
  })
}

const THREE_VIEW_TAG = {
  'view-char': '角色三视图设定图',
  'view-face': '脸部三视图设定图',
  'view-prop': '道具三视图设定图',
} as const

async function runThreeView(action: 'view-char' | 'view-face' | 'view-prop') {
  const from = selected.value
  if (!from || !isContentNode(from))
    return
  if (!currentImageSrc(from)) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (from.data.taskStatus === 'pending' || from.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return
  }
  const models = await ensureModels()
  const model = pickImageEditModel(models, defaultImageModel(), false)
  if (!model) {
    notify(t('暂无支持图片编辑的模型，请联系运营开通'), 'error')
    return
  }
  const assetId = await ensureNodeImageAsset(from)
  if (!assetId) {
    notify(t('原图无法读取，请先把图片上传到资产库再编辑'), 'error')
    return
  }
  const tag = THREE_VIEW_TAG[action]
  const prompt = IMAGE_EDIT_PROMPTS[action]
  const size = nodeSize(from)
  await submitDerivedTask(spawnDerivedImage(from, tag, prompt, {
    place: 'down',
    w: Math.round(size.w * 2.35),
    h: Math.round(size.h * 0.82),
  }), tag, {
    type: 'image',
    model,
    prompt,
    params: { edit: action, mode: 'i2i' },
    inputs: [{ asset_id: assetId, role: 'image' }],
  })
}

function openAnglePanel() {
  const node = selected.value
  const src = currentImageSrc(node)
  if (!node || !isContentNode(node) || !src) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (nodeFrozen(node))
    return
  if (angleOpen.value && angleNodeId.value === node.id) {
    angleOpen.value = false
    return
  }
  closeOverlays(['smartEdit', 'depth', 'light', 'crop', 'outpaint', 'flip', 'mark'])
  angleNodeId.value = node.id
  angleSrc.value = src
  angleOpen.value = true
  void ensureModels()
}

async function onAngleSubmit(payload: { prompt: string }) {
  const from = findNode(angleNodeId.value) as CanvasFlowNode | undefined
  if (!from || !isContentNode(from) || nodeFrozen(from) || angleBusy.value)
    return
  if (!currentImageSrc(from)) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  await ensureModels()
  const model = imageEditModel.value
  if (!model) {
    notify(t('暂无支持图片编辑的模型，请联系运营开通'), 'error')
    return
  }
  angleBusy.value = true
  try {
    const assetId = await ensureNodeImageAsset(from)
    if (!assetId) {
      notify(t('原图无法读取，请先把图片上传到资产库再编辑'), 'error')
      return
    }
    await submitDerivedTask(spawnDerivedImage(from, '多视角', payload.prompt), '多视角', {
      type: 'image',
      model,
      prompt: payload.prompt,
      params: {},
      inputs: [{ asset_id: assetId, role: 'image' }],
    })
  }
  finally {
    angleBusy.value = false
  }
}

async function onDepthSubmit() {
  const from = findNode(depthNodeId.value) as CanvasFlowNode | undefined
  if (!from || !isContentNode(from) || nodeFrozen(from) || depthBusy.value)
    return
  if (!currentImageSrc(from)) {
    notify(t('请先生成或添加素材'), 'error')
    return
  }
  if (!ensureMediaAction('depth_extract'))
    return
  const source = mediaSourceOf(from)
  if (!source)
    return
  const node = spawnDepthNode(from)
  if (!node || !isContentNode(node))
    return
  depthBusy.value = true
  depthOpen.value = false
  try {
    await submitMediaJob(node, 'depth_extract', source, {
      resolution: depthResolution.value,
    }, {
      label: '深度提取',
      model: depthModel.value || undefined,
      dropOnFail: [node.id],
    })
  }
  finally {
    depthBusy.value = false
  }
}

function onSmartEditCite() {
  smartEditPick.value = true
  openAssetPicker({
    mode: 'attach',
    attach: 'ref',
    title: t('选择参考图片'),
    accept: ['image'],
    nodeId: smartEditNodeId.value,
  })
}

async function onSmartEditSubmit(payload: { prompt: string, mask: Blob | null, model: string }) {
  const node = findNode(smartEditNodeId.value) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node) || nodeFrozen(node))
    return
  smartEditBusy.value = true
  try {
    let maskAssetId: number | null = null
    const models = await ensureModels()
    const picked = models.find(item => item.model === payload.model)
    // 蒙版只有 edits 会收。Seedream / Qwen 的选区已经写在提示词的 <bbox> 里，再传蒙版任务会直接失败。
    if (payload.mask && picked?.image_input === 'edits') {
      const file = new File([payload.mask], 'smart-edit-mask.png', { type: 'image/png' })
      const res = await assetApi.upload(file, undefined, 'media')
      if (!res?.success || !res.data) {
        notify(res?.message || t('标记上传失败'), 'error')
        return
      }
      // 蒙版只作本次编辑的输入，不写回节点：写回后检查器里的普通生成会一直带着它
      maskAssetId = res.data.id
    }
    const ok = await runImageEdit('smart-edit', payload.prompt, payload.model, node, {
      maskAssetId,
      extraImageIds: smartEditRefs.value.map(item => item.assetId),
    })
    if (ok)
      smartEditOpen.value = false
  }
  finally {
    smartEditBusy.value = false
  }
}

function openCropEditor() {
  const node = selected.value
  const src = currentImageSrc(node)
  if (!node || !isContentNode(node) || !src) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (nodeFrozen(node))
    return
  closeOverlays(['smartEdit', 'depth', 'light', 'angle', 'outpaint', 'flip', 'mark', 'erase'])
  cropNodeId.value = node.id
  cropVariant.value = 'image'
  editSrc.value = src
  cropOpen.value = true
}

function openFrameCropEditor() {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'video' || nodeFrozen(node))
    return
  const content = node.data.content?.trim() || ''
  if (!content || !isMediaUrl(content)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  closeOverlays(['smartEdit', 'depth', 'light', 'outpaint', 'flip', 'mark', 'extendStrip', 'erase'])
  cropNodeId.value = node.id
  cropVariant.value = 'video'
  editSrc.value = resolveMediaUrl(content)
  cropOpen.value = true
}

function openEraseBar(mode: 'smart' | 'box') {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'video' || nodeFrozen(node))
    return
  const content = node.data.content?.trim() || ''
  if (!content || !isMediaUrl(content)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  if (eraseOpen.value && eraseNodeId.value === node.id && eraseMode.value === mode) {
    eraseOpen.value = false
    return
  }
  closeOverlays(['smartEdit', 'depth', 'light', 'crop', 'outpaint', 'flip', 'mark', 'extendStrip', 'clipStrip', 'splitStrip', 'matting', 'viral'])
  eraseNodeId.value = node.id
  eraseMode.value = mode
  eraseOpen.value = true
}

function openMattingBar() {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'video' || nodeFrozen(node))
    return
  if (isFramePullNode(node.data) || isDepthMotionNode(node.data))
    return
  const content = node.data.content?.trim() || ''
  if (!content || !isMediaUrl(content)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  if (mattingOpen.value && mattingNodeId.value === node.id) {
    mattingOpen.value = false
    return
  }
  closeOverlays(['smartEdit', 'depth', 'light', 'angle', 'crop', 'erase', 'outpaint', 'flip', 'mark', 'extendStrip', 'clipStrip', 'splitStrip', 'matting', 'viral'])
  mattingNodeId.value = node.id
  mattingOpen.value = true
}

async function onMattingSubmit() {
  if (mattingBusy.value || nodeFrozen(findNode(mattingNodeId.value)))
    return
  mattingBusy.value = true
  mattingOpen.value = false
  try {
    await runSubjectAction('smart-matting', mattingNodeId.value)
  }
  finally {
    mattingBusy.value = false
  }
}

/** 原片时长读完才允许点拉片；读的过程中积分显示为省略号 */
const viralDurationReady = ref(false)

/** 当前原片上的拉片结果。没有分镜就当还没拉过 */
const viralPlan = computed(() => {
  const node = findNode(viralNodeId.value) as CanvasFlowNode | undefined
  const plan = node && isContentNode(node) ? node.data.viralPlan : null
  return plan?.shots?.length ? plan : null
})

function remakeVision(node: ReturnType<typeof currentViralNode>) {
  const preferred = node?.data.remakeOptions?.visionModel
  return preferred && generationModelList.value.some(item => item.type === 'text' && item.model === preferred) ? preferred : ''
}

const viralAnalyzePoints = computed(() => {
  const vision = remakeVision(currentViralNode()) || pickVisionTextModel(generationModelList.value, growthConfig.value?.vision_text_model)
  return vision ? estimateSpend(vision, {}) : 0
})

const { isMember } = useWallet()
const { load: loadViralModelDetail } = useGenerationModelDetail()
const viralDetail = ref<GenerationModelDetail | null>(null)
const viralDetailStatus = ref<'idle' | 'loading' | 'ready' | 'missing'>('idle')
let viralDetailWait: Promise<void> = Promise.resolve()

function viralActiveModel() {
  return viralModels(generationModelList.value).find(item => item.model === viralModelId.value) || null
}

function viralActiveOptions() {
  return viralParamOptions(viralDetail.value, viralActiveModel())
}

function viralActiveResolution() {
  return viralEffectiveResolution(viralResolutionPick.value, viralActiveOptions(), viralActiveModel()?.resolutions)
}

function viralActiveRatio(plan: ViralPlan | null | undefined) {
  return viralEffectiveRatio(viralRatioPick.value, viralRatio(plan?.width || 0, plan?.height || 0), viralActiveOptions())
}

/** 每一镜按原片时长落到模型允许的档，条上不另选时间 */
function viralActiveShotSeconds(sourceSeconds: number) {
  return viralShotSeconds(sourceSeconds, 0, viralActiveOptions().durations)
}

let viralDetailModel = ''

/** 读这个模型的参数表。清晰度默认值在这里，报价和提交都等它回来 */
function loadViralDetail(id = viralModelId.value) {
  const name = String(id || '').trim()
  if (!name) {
    viralDetail.value = null
    viralDetailModel = ''
    viralDetailStatus.value = 'missing'
    viralDetailWait = Promise.resolve()
    return viralDetailWait
  }
  if (viralDetailModel === name && viralDetailStatus.value !== 'idle')
    return viralDetailWait
  viralDetailModel = name
  viralDetail.value = null
  viralDetailStatus.value = 'loading'
  const wait = loadViralModelDetail(name).then((detail) => {
    if (String(viralModelId.value || '').trim() !== name)
      return
    viralDetail.value = detail
    viralDetailStatus.value = detail ? 'ready' : 'missing'
  }).catch(() => {
    if (String(viralModelId.value || '').trim() !== name)
      return
    viralDetail.value = null
    viralDetailStatus.value = 'missing'
  })
  viralDetailWait = wait
  return wait
}

const viralSpecReady = computed(() => viralDetailStatus.value === 'ready' || viralDetailStatus.value === 'missing')
const viralRatioValue = computed(() => viralActiveRatio(viralPlan.value))
const viralResolutionValue = computed(() => viralSpecReady.value ? viralActiveResolution() : '')
const viralRatioOptions = computed(() => viralSpecReady.value ? viralActiveOptions().ratios : [])
const viralResolutionOptions = computed(() => viralSpecReady.value ? viralActiveOptions().resolutions : [])
const viralModelChoices = computed(() => viralModels(generationModelList.value).map((item) => {
  const price = effectiveUnitPrice(item, isMember.value)
  const unit = item.unit === 'second' ? t('秒') : item.unit === 'image' ? t('张') : t('次')
  return {
    id: item.model,
    label: shortModelName(item),
    price: price > 0 ? t('{p} 积分/{unit}', { p: price, unit }) : '',
  }
}))

const viralGeneratePoints = computed(() => {
  const plan = viralPlan.value
  if (!plan)
    return 0
  const model = viralActiveModel()
  if (!model)
    return 0
  if (!viralSpecReady.value)
    return null
  const resolution = viralActiveResolution()
  const excluded = firstFrameExcludedRoles(viralDetail.value)
  const sourceSeconds = viralSourceSeconds.value
  // 报价和真提交一样带上替换参考图（reference）与输出音频，参考图 / 音频倍率才算得进
  const baseInputs: TaskInput[] = [
    { asset_id: 0, role: 'reference_video' },
    ...viralMappedEntities(plan.entities).map(item => ({ asset_id: Number(item.assetId), role: 'reference' as const })),
  ]
  return plan.shots.reduce((sum, shot, index) => {
    const seconds = viralActiveShotSeconds(Math.max(0, shot.end - shot.start))
    const mine = index > 0 ? viralInputsForChain(baseInputs, excluded) : baseInputs
    const inputs = mine.map(ref => ref.role === 'reference_video' ? { ...ref, duration: sourceSeconds } : ref)
    return sum + estimateSpend(model.model, {
      duration: seconds,
      resolution,
      audio: hasNativeAudio(model),
    }, 1, inputs)
  }, 0)
})

/** 爆款复刻：在源视频右侧挂悬浮条，参考素材数量 + 一键按原片结构复刻 */
function openViralBar() {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'video' || nodeFrozen(node))
    return
  const content = node.data.content?.trim() || ''
  if (!content || !isMediaUrl(content)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  if (viralOpen.value && viralNodeId.value === node.id) {
    viralOpen.value = false
    return
  }
  closeOverlays(['smartEdit', 'depth', 'light', 'angle', 'crop', 'erase', 'outpaint', 'flip', 'mark', 'extendStrip', 'clipStrip', 'splitStrip', 'matting'])
  viralNodeId.value = node.id
  viralOpen.value = true
  const preset = node.data.remakeOptions
  if (!node.data.viralPlan && preset?.videoModel && viralModels(generationModelList.value).some(item => item.model === preset.videoModel)) {
    viralModelId.value = preset.videoModel
    viralResolutionPick.value = preset.resolution
  }
  ensureViralModel()
  void loadViralDetail()
  void loadViralDuration(node)
}

/** 原片时长：悬浮条按它估复刻扣分；只读 metadata 不用跨域（带 crossOrigin 在 OSS 没 CORS 头时要等满 12 秒），读不到用资产库的时长兜底 */
async function loadViralDuration(node: CanvasFlowNode & { data: CanvasNodeData }) {
  viralDurationReady.value = false
  viralSourceSeconds.value = 0
  try {
    const src = currentImageSrc(node)
    if (src) {
      try {
        const probed = await probeMediaDuration(src)
        if (probed > 0) {
          viralSourceSeconds.value = probed
          return
        }
      }
      catch {
        // 读不到时走资产库
      }
    }
    const assetId = Number(node.data.assetId)
    if (!(assetId > 0))
      return
    const res = await assetApi.get(assetId)
    if (res?.success && res.data)
      viralSourceSeconds.value = Number(res.data.duration) || 0
  }
  finally {
    viralDurationReady.value = true
  }
}

const VIRAL_MODEL_STORAGE_KEY = 'easytv:viral-model'

function rememberedViralModel() {
  try {
    return localStorage.getItem(VIRAL_MODEL_STORAGE_KEY) || ''
  }
  catch {
    return ''
  }
}

function rememberViralModel(id: string) {
  try {
    localStorage.setItem(VIRAL_MODEL_STORAGE_KEY, id)
  }
  catch {}
}

/** 自动挑的复刻模型：只列能吃参考视频的视频模型（能力位 video_reference），当前选中的还在清单里就不动 */
function ensureViralModel() {
  const usable = viralModels(generationModelList.value)
  if (viralModelId.value && usable.some(item => item.model === viralModelId.value))
    return
  viralModelId.value = pickViralModel(usable, {
    remembered: rememberedViralModel(),
    configModel: growthConfig.value?.compose_video_model,
  })?.model || ''
}

/** 模型换了就清掉手选参数，清晰度回到这个模型参数表的默认档 */
watch(viralModelId, (id) => {
  viralRatioPick.value = ''
  viralResolutionPick.value = ''
  if (id)
    rememberViralModel(id)
  if (viralOpen.value)
    void loadViralDetail(id)
}, { flush: 'sync' })

function currentViralNode() {
  const node = findNode(viralNodeId.value) as CanvasFlowNode | undefined
  return node && isContentNode(node) ? node : null
}

function writeViralPlan(plan: ViralPlan | null, history = true, nodeId = viralNodeId.value) {
  if (!nodeId || !findNode(nodeId))
    return
  updateNodeData(nodeId, { viralPlan: plan })
  if (history)
    pushHistory()
}

function onViralReset() {
  writeViralPlan(null)
}

function onViralExtra(text: string) {
  const plan = viralPlan.value
  if (!plan)
    return
  writeViralPlan({ ...plan, extra: text.slice(0, 300) }, false)
}

function onViralShot(index: number, text: string) {
  const plan = viralPlan.value
  const shot = plan?.shots[index]
  if (!plan || !shot)
    return
  const shots = plan.shots.map((item, itemIndex) => itemIndex === index ? { ...item, text: text.slice(0, 400) } : item)
  writeViralPlan({ ...plan, shots }, false)
}

function onViralCommit() {
  if (viralPlan.value)
    pushHistory()
}

function onViralClear(entityId: string) {
  const plan = viralPlan.value
  if (!plan)
    return
  writeViralPlan({
    ...plan,
    entities: plan.entities.map(item => item.id === entityId
      ? { id: item.id, kind: item.kind, name: item.name, note: item.note }
      : item),
  })
}

function onViralPick(entityId: string) {
  const plan = viralPlan.value
  const entity = plan?.entities.find(item => item.id === entityId)
  if (!plan || !entity)
    return
  openAssetPicker({
    mode: 'attach',
    accept: ['image'],
    title: t('选择替换素材'),
    chatPick: (assets: Asset[]) => {
      const asset = assets[0]
      if (!asset?.id)
        return
      const latest = viralPlan.value
      if (!latest)
        return
      writeViralPlan({
        ...latest,
        entities: latest.entities.map(item => item.id === entityId
          ? {
              ...item,
              assetId: asset.id,
              url: resolveMediaUrl(asset.url || '') || asset.url || '',
              assetName: String(asset.name || '').trim(),
            }
          : item),
      })
    },
  })
}

/**
 * 爆款复刻分两段，对齐「先拉片、再替换、后逐镜出片」：
 * 1. 还没有拉片结果时，抽帧交给看图模型拆镜头和可替换对象，写回原片节点，悬浮条留在替换面板；
 * 2. 已有拉片结果时，每个镜头一条视频。多镜交给批量编排：后一镜等前一镜成片，用它的末帧当首帧。
 * 拉片失败就不进入出片。
 */
async function onViralSubmit(extra?: string) {
  const from = currentViralNode()
  if (!from || nodeFrozen(from) || viralBusy.value)
    return
  if (from.data.viralPlan?.shots?.length) {
    await generateViralShots(from)
    return
  }
  await analyzeViral(from, (typeof extra === 'string' && extra.trim()) || from.data.remakeOptions?.direction || '')
}

async function analyzeViral(from: CanvasFlowNode & { data: CanvasNodeData }, direction = '') {
  const sourceAssetId = Number(from.data.assetId)
  if (!(sourceAssetId > 0)) {
    notify(t('请先把视频保存到资产库'), 'error')
    return
  }
  const src = currentImageSrc(from)
  if (!src) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  const vision = remakeVision(from) || await resolveVisionTextModel()
  if (!vision) {
    notify(t('暂无看图模型，暂时不能拉片'), 'error')
    return
  }
  viralBusy.value = true
  viralStep.value = 'analyze'
  try {
    const material = await collectVideoReverseInputs(src, sourceAssetId)
    if (!material || !findNode(from.id))
      return
    const textNode = spawnDerivedText(from, 'Timestamped prompts')
    const task = await submitDerivedTask(textNode, '拉片', {
      type: 'text',
      model: vision,
      prompt: viralAnalysisInstruction(locale.value, material.ranges, material.duration, direction),
      params: { reverse: 'timestamped', frames: material.ranges.length },
      inputs: material.inputs,
    })
    if (!task)
      return
    const done = task.status === 'pending' || task.status === 'running'
      ? await waitTask(textNode.id, task.id)
      : task
    if (!findNode(from.id))
      return
    const parsed = done?.status === 'succeeded' ? parseViralBreakdown(done.result_text || '', material.duration) : null
    if (!parsed) {
      notify(t('拉片没有得到分镜，请重试'), 'error')
      return
    }
    let duration = material.duration
    let width = material.width
    let height = material.height
    if (!duration) {
      const asset = await assetApi.get(sourceAssetId)
      if (asset?.success && asset.data) {
        duration = Number(asset.data.duration) || 0
        width = width || Number(asset.data.width) || 0
        height = height || Number(asset.data.height) || 0
      }
    }
    writeViralPlan({
      sourceAssetId,
      duration,
      width,
      height,
      shots: parsed.shots,
      entities: applyRemakePictures(parsed.entities, from.data.remakeOptions),
      extra: direction.trim().slice(0, 300),
    }, true, from.id)
    // 选中右侧拉片文本会收起原片工具条。复用入口恢复编辑，不再次提交任务。
    const source = currentViralNode()
    if (source?.id === from.id && !nodeFrozen(source) && (viralOpen.value || selected.value?.id === textNode.id)) {
      await opts.selectViralSource(source)
    }
    else {
      notify(t('拉片完成。替换角色、场景或元素后再生成，每个镜头会单独出一条视频'))
    }
  }
  finally {
    viralBusy.value = false
    viralStep.value = ''
  }
}

let viralPollOn = false
let viralPolling = false
let stopViralPoll = () => {}
const chainFrameFilled = new Set<string>()

/** 上一镜末帧抽成图片后，填进下一镜的首帧槽。节点上已经有图就不再盖。 */
async function placeViralFrames(items: Array<{ node_id: string, frame_asset_id?: number }>) {
  for (const item of items) {
    const assetId = batchFrameAssetId(item)
    if (!assetId)
      continue
    const key = `${item.node_id}:${assetId}`
    if (chainFrameFilled.has(key))
      continue
    const data = findNode(item.node_id)?.data
    if (!data || data.kind !== 'video')
      continue
    if (nodeHasUploadedImage(data)) {
      chainFrameFilled.add(key)
      continue
    }
    chainFrameFilled.add(key)
    const res = await assetApi.get(assetId)
    const asset = res?.success ? res.data : null
    if (!canvasAssetIsImage(asset)) {
      chainFrameFilled.delete(key)
      continue
    }
    if (!findNode(item.node_id) || nodeHasUploadedImage(findNode(item.node_id)?.data))
      continue
    updateNodeData(item.node_id, {
      ...canvasSyncRefFields([{ assetId: asset.id, url: asset.url, name: asset.name }]),
      videoMode: 'fl2v',
    })
  }
}

function applyViralBatch(batch: GenerationBatch | null | undefined) {
  const items = (batch?.items ?? []).filter(item => item.layer === VIRAL_BATCH_LAYER)
  if (!items.length)
    return
  void placeViralFrames(items)
  const patches = batchNodePatches(items, (id) => {
    const data = findNode(id)?.data
    return !data || data.kind === 'group' ? 0 : Number(data.taskId) || 0
  })
  // 还在等上一镜末帧的镜头没有任务，卡片保持空白，不要转圈
  for (const item of items) {
    if (item.status !== 'waiting' || item.task_id)
      continue
    const data = findNode(item.node_id)?.data
    if (!data || data.kind === 'group' || !data.taskStatus || data.taskId)
      continue
    updateNodeData(item.node_id, { taskStatus: '', taskProgress: 0, taskError: '' })
  }
  for (const { nodeId, patch } of patches) {
    updateNodeData(nodeId, patch)
    const taskId = Number(patch.taskId) || 0
    if (taskId > 0)
      pollTask(nodeId, taskId)
  }
}

function stopViralPolling() {
  stopViralPoll()
  stopViralPoll = () => {}
  viralPollOn = false
}

async function pollViralBatch() {
  if (viralPolling)
    return
  viralPolling = true
  try {
    const id = Number(canvasId()) || 0
    if (!id)
      return
    const res = await batchApi.latest(id)
    const batch = res?.success ? res.data : null
    applyViralBatch(batch)
    if (!batchActive(batch)) {
      stopViralPolling()
      void refreshWallet()
    }
  }
  finally {
    viralPolling = false
  }
}

function ensureViralPolling() {
  if (viralPollOn)
    return
  viralPollOn = true
  stopViralPoll = startHiddenAwarePoll(() => { void pollViralBatch() }, 3000)
}

/** 刷新或换页后，把还在跑的逐镜复刻接回节点。服务端批次自己会跑完。 */
async function restoreViralBatch() {
  const id = Number(canvasId()) || 0
  if (!id)
    return
  const res = await batchApi.latest(id)
  const batch = res?.success ? res.data : null
  const items = (batch?.items ?? []).filter(item => item.layer === VIRAL_BATCH_LAYER)
  if (!batch || !items.length)
    return
  applyViralBatch(batch)
  if (batchActive(batch))
    ensureViralPolling()
}

onScopeDispose(stopViralPolling)
watch(() => Number(canvasId()) || 0, (id) => {
  if (id)
    void restoreViralBatch()
}, { immediate: true })

async function viralNodesPersisted(ids: string[]) {
  try {
    await opts.saveCanvas?.()
  }
  catch {
    // 保存失败的提示由页面给，这里只看节点有没有进库
  }
  for (let i = 0; i < 12; i++) {
    const id = Number(canvasId()) || 0
    if (id) {
      const res = await canvasApi.get(id)
      const saved = new Set<string>()
      const graph = res?.data?.graph as { nodes?: Array<{ id?: unknown }> } | null | undefined
      for (const node of graph?.nodes ?? [])
        saved.add(String(node?.id ?? ''))
      if (ids.every(nodeId => saved.has(nodeId)))
        return true
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  return false
}

function mergedViralClip(sourceAssetId: number) {
  if (!(sourceAssetId > 0))
    return undefined
  return nodes.value.find((node) => {
    if (!isContentNode(node) || node.data.kind !== 'video' || !node.data.viralClip)
      return false
    return Number(node.data.viralSourceAssetId) === sourceAssetId && !node.data.taskId
  })
}

function mergedClipPrompt(plan: ViralPlan, ratio: string, clarity: string) {
  return viralGenerationPrompt({
    shots: plan.shots,
    extra: plan.extra,
    duration: plan.duration > 0 ? Math.round(plan.duration * 10) / 10 : undefined,
    ratio,
    clarity,
  })
}

/** 15 秒以内合并成一条挂在画布上，不提交。已经挂过就只改提示词 */
async function ensureMergedViralClip(from: CanvasFlowNode & { data: CanvasNodeData }, plan: ViralPlan, ratio: string, clarity: string) {
  const sourceAssetId = Number(plan.sourceAssetId) || Number(from.data.assetId)
  if (!(sourceAssetId > 0))
    return null
  const prompt = mergedClipPrompt(plan, ratio, clarity)
  const existing = mergedViralClip(sourceAssetId)
  if (existing) {
    updateNodeData(existing.id, { prompt })
    return existing
  }
  ensureViralModel()
  await loadViralDetail()
  const model = viralActiveModel()
  if (!model) {
    notify(t('暂无支持参考视频的模型，请联系运营开通'), 'error')
    return null
  }
  rememberViralModel(model.model)
  const seconds = viralActiveShotSeconds(Math.max(plan.duration, plan.shots[plan.shots.length - 1]?.end || 0))
  const activeRatio = ratio || viralActiveRatio(plan)
  const resolution = viralActiveResolution()
  const size = nodeSize(from)
  const label = `${(from.data.label || t('视频')).slice(0, 18)}-片段A`
  const sibling = spawnMediaNode(from, 'video', '爆款复刻', label, {
    at: { x: from.position.x + size.w + 420, y: from.position.y },
    data: {
      prompt,
      model: model.model,
      videoMode: 'reference',
      params: {
        mode: 'reference',
        ratio: activeRatio,
        duration: seconds,
        audio: hasNativeAudio(model),
        ...(resolution ? { resolution } : {}),
      },
      viralSourceAssetId: sourceAssetId,
      viralClip: true,
    },
  })
  pushHistory()
  return sibling
}

function refreshMergedViralClip(plan: ViralPlan, ratio: string, clarity: string) {
  const existing = mergedViralClip(Number(plan.sourceAssetId))
  if (!existing)
    return undefined
  updateNodeData(existing.id, { prompt: mergedClipPrompt(plan, ratio, clarity) })
  return existing
}

/** 提交已经挂上的那一条。积分确认取消时节点留着，不删 */
async function submitMergedViralClip(from: CanvasFlowNode & { data: CanvasNodeData }, clip: CanvasFlowNode, plan: ViralPlan) {
  const data = clip.data
  if (!data || data.kind === 'group')
    return false
  const sourceAssetId = Number(plan.sourceAssetId) || Number(from.data.assetId)
  const modelName = String(data.model || '')
  if (!(sourceAssetId > 0) || !modelName)
    return false
  const inputs: TaskInput[] = [
    { asset_id: sourceAssetId, role: 'reference_video' },
    ...viralMappedEntities(plan.entities).map(item => ({ asset_id: Number(item.assetId), role: 'reference' as const })),
  ]
  const params = { ...(data.params || {}) }
  const seconds = Number(params.duration) || viralActiveShotSeconds(plan.duration)
  const resolution = typeof params.resolution === 'string' ? params.resolution : viralActiveResolution()
  const model = viralModels(generationModelList.value).find(item => item.model === modelName)
  const total = estimateSpend(modelName, {
    duration: seconds,
    resolution,
    audio: model ? hasNativeAudio(model) : Boolean(params.audio),
  }, 1, inputs.map(ref => ref.role === 'reference_video' ? { ...ref, duration: viralSourceSeconds.value } : ref))
  if (!await gateSpend(total))
    return false
  const task = await submitDerivedTask(clip, '爆款复刻', {
    type: 'video',
    model: modelName,
    prompt: String(data.prompt || ''),
    params,
    inputs,
  }, { confirm: false })
  return Boolean(task)
}

async function generateViralShots(from: CanvasFlowNode & { data: CanvasNodeData }) {
  const plan = from.data.viralPlan
  if (!plan?.shots.length)
    return
  const sourceAssetId = Number(plan.sourceAssetId) || Number(from.data.assetId)
  if (!(sourceAssetId > 0)) {
    notify(t('请先把视频保存到资产库'), 'error')
    return
  }
  ensureViralModel()
  await loadViralDetail()
  const model = viralActiveModel()
  if (!model) {
    notify(t('暂无支持参考视频的模型，请联系运营开通'), 'error')
    return
  }
  rememberViralModel(model.model)
  const mapped = viralMappedEntities(plan.entities)
  const inputs: TaskInput[] = [
    { asset_id: sourceAssetId, role: 'reference_video' },
    ...mapped.map(item => ({ asset_id: Number(item.assetId), role: 'reference' as const })),
  ]
  const prepared = plan.shots.map(shot => ({
    shot,
    seconds: viralActiveShotSeconds(Math.max(0, shot.end - shot.start)),
  }))
  let excluded: Set<string> | null = null
  if (prepared.length > 1) {
    const detail = await taskApi.modelDetail(model.model)
    const data = detail?.success ? detail.data : null
    const support = canvasRefSupport({ kind: 'video', detail: data })
    if (support.known && !support.roles.has('first_frame')) {
      notify(t('canvas.imageEdit.remakeNoFirstFrame'), 'error')
      return
    }
    excluded = firstFrameExcludedRoles(data)
  }
  const chainInputs = (index: number) => index > 0 ? viralInputsForChain(inputs, excluded) : inputs
  const resolution = viralActiveResolution()
  const total = prepared.reduce((sum, item, index) => sum + estimateSpend(model.model, {
    duration: item.seconds,
    resolution,
    audio: hasNativeAudio(model),
  }, 1, chainInputs(index).map(ref => ref.role === 'reference_video'
    ? { ...ref, duration: viralSourceSeconds.value }
    : ref)), 0)
  if (!await gateSpend(total))
    return
  const ratio = viralActiveRatio(plan)
  const size = nodeSize(from)
  viralBusy.value = true
  viralStep.value = 'generate'
  try {
    if (prepared.length === 1) {
      const item = prepared[0]!
      const prompt = buildViralShotPrompt({
        locale: locale.value,
        shot: item.shot,
        entities: plan.entities,
        extra: plan.extra,
      })
      const params: Record<string, unknown> = {
        mode: 'reference',
        ratio,
        duration: item.seconds,
        audio: hasNativeAudio(model),
      }
      if (resolution)
        params.resolution = resolution
      const sibling = spawnMediaNode(from, 'video', '爆款复刻', `${from.data.label || t('视频')}_${t('镜头')}1`, {
        at: { x: from.position.x + size.w + 420, y: from.position.y },
        data: {
          prompt,
          model: model.model,
          videoMode: 'reference',
          params: { mode: 'reference', ratio, duration: item.seconds, audio: hasNativeAudio(model), ...(resolution ? { resolution } : {}) },
          viralSourceAssetId: sourceAssetId,
        },
      })
      const task = await submitDerivedTask(sibling, '爆款复刻', {
        type: 'video',
        model: model.model,
        prompt,
        params,
        inputs,
      }, { confirm: false })
      if (task) {
        viralOpen.value = false
        notify(t('已按 {n} 个镜头提交复刻', { n: 1 }))
      }
      return
    }
    const spawned: Array<{ nodeId: string, prompt: string, params: Record<string, unknown>, inputs?: TaskInput[] }> = []
    for (let index = 0; index < prepared.length; index++) {
      const item = prepared[index]!
      const mine = chainInputs(index)
      const frameOnly = index > 0 && !mine.some(ref => ref.role === 'reference_video' || ref.role === 'reference' || ref.role === 'reference_image')
      const mode = frameOnly ? 'fl2v' : 'reference'
      const prompt = buildViralShotPrompt({
        locale: locale.value,
        shot: item.shot,
        entities: plan.entities,
        extra: plan.extra,
        continues: index > 0,
        frameOnly,
      })
      const params: Record<string, unknown> = {
        mode,
        ratio,
        duration: item.seconds,
        audio: hasNativeAudio(model),
      }
      if (resolution)
        params.resolution = resolution
      const sibling = spawnMediaNode(from, 'video', '爆款复刻', `${from.data.label || t('视频')}_${t('镜头')}${index + 1}`, {
        at: { x: from.position.x + size.w + 420, y: from.position.y + index * (size.h + 36) },
        // 后一镜只接上一镜末帧，不再从原视频拉一条参考线。那条线会在首帧槽旁边放一个视频参考。
        ...(index > 0 ? { link: false } : {}),
        data: {
          prompt,
          model: model.model,
          videoMode: mode,
          params: { mode, ratio, duration: item.seconds, audio: hasNativeAudio(model), ...(resolution ? { resolution } : {}) },
          viralSourceAssetId: sourceAssetId,
          // 只有第一镜马上就交；后面的镜等上一镜末帧，先别显示生成中
          ...(index === 0 ? { taskStatus: 'pending' as const, taskProgress: 0, taskError: '' } : {}),
        },
      })
      spawned.push({ nodeId: sibling.id, prompt, params, inputs: mine })
    }
    const abandonSpawned = async () => {
      for (const shot of spawned)
        opts.dropNode?.(shot.nodeId)
      await nextTick()
      try {
        await opts.saveCanvas?.()
      }
      catch {
        // 撤不掉服务端那份时，刷新还能看到节点，但没有批次在跑
      }
    }
    await nextTick()
    pushHistory()
    if (!await viralNodesPersisted(spawned.map(shot => shot.nodeId))) {
      await abandonSpawned()
      notify(t('canvas.imageEdit.remakeCanvasUnsaved'), 'error')
      return
    }
    const canvas = Number(canvasId()) || 0
    const latest = await batchApi.latest(canvas)
    if (latest?.success && batchActive(latest.data)) {
      await abandonSpawned()
      notify(t('canvas.imageEdit.remakeBatchRunning'), 'error')
      return
    }
    const res = await batchApi.create(canvas, { items: viralShotBatchItems(model.model, spawned, inputs) })
    if (!res?.success || !res.data) {
      await abandonSpawned()
      notify(res?.message || t('提交失败'), 'error')
      return
    }
    applyViralBatch(res.data)
    ensureViralPolling()
    viralOpen.value = false
    void refreshWallet()
    notify(t('canvas.imageEdit.remakeSubmitted', { n: spawned.length }))
  }
  finally {
    viralBusy.value = false
    viralStep.value = ''
  }
}

/** 智能 / 框选去字幕：模型动作 remove_subtitle，框选区域原样透传（归一化 0~1） */
async function onEraseSubmit(regions: Array<{ x: number, y: number, w: number, h: number }>) {
  const from = findNode(eraseNodeId.value) as CanvasFlowNode | undefined
  if (!from || !isContentNode(from) || from.data.kind !== 'video' || nodeFrozen(from))
    return
  if (!ensureMediaAction('remove_subtitle'))
    return
  const source = mediaSourceOf(from)
  if (!source)
    return
  eraseOpen.value = false
  const params: Record<string, unknown> = { regions, mode: eraseMode.value }
  if (regions[0])
    params.rect = regions[0]
  const sourceLabel = from.data.label || t('视频节点')
  const sibling = spawnMediaNode(from, 'video', '去字幕', `${sourceLabel}_${t('去字幕')}`, { select: true })
  await submitMediaJob(sibling, 'remove_subtitle', source, params, { label: '智能去字幕', dropOnFail: [sibling.id] })
}

function browserMediaFailText(error: unknown) {
  if (error instanceof MergeVideoError) {
    if (error.code === 'load')
      return t('canvas.merge.loadFail')
    if (error.code === 'fetch')
      return t('canvas.merge.fetchFail', { status: error.detail ?? '' })
    if (error.code === 'read')
      return t('canvas.merge.unreadable', { n: error.detail ?? '' })
    if (error.code === 'encode')
      return t('canvas.merge.encodeFail')
    if (error.code === 'browser')
      return t('canvas.merge.browserOnly')
    if (error.code === 'noAudio')
      return t('canvas.videoTool.noAudio')
  }
  return error instanceof Error && error.message ? error.message : t('canvas.merge.fail')
}

function browserEditData(content: string, prompt: string, operation: string): Partial<CanvasNodeData> {
  return {
    content,
    prompt,
    taskStatus: 'succeeded',
    taskProgress: 100,
    taskError: '',
    params: { videoEditOperation: operation },
  }
}

async function uploadBrowserMedia(nodeId: string, blob: Blob, filename: string, mime: string) {
  try {
    const file = new File([blob], filename, { type: mime })
    const uploaded = await assetApi.upload(file, undefined, 'media')
    if (!uploaded?.success || !uploaded.data?.url)
      throw new Error(uploaded?.message || '')
    updateNodeData(nodeId, { content: uploaded.data.url, assetId: uploaded.data.id })
    pushHistory()
  }
  catch {
    notify(t('canvas.cut.uploadFail'))
    throw new Error('cut-upload')
  }
}

async function withBrowserMediaJob<T>(job: 'split-av' | 'silence' | 'mix' | 'crop' | 'frames', work: () => Promise<T>) {
  if (canvasMergeRunning.value) {
    notify(t('canvas.cut.busy'))
    return null
  }
  canvasMergeRunning.value = true
  publishMergeProgress({ phase: 'loading', progress: 0, job })
  try {
    const result = await work()
    publishMergeProgress(null)
    return result
  }
  catch (error) {
    notify(browserMediaFailText(error), 'error')
    return null
  }
  finally {
    canvasMergeRunning.value = false
    window.setTimeout(() => {
      if (!canvasMergeRunning.value)
        publishMergeProgress(null)
    }, 700)
  }
}

/**
 * 音视频分离 / 人声提取 / 背景音提取（API.md 23.3）：
 * 音轨走浏览器 ffmpeg，一次出音轨 + 无声视频；
 * 人声 / 背景音走模型动作 vocal_separation / bgm_separation。
 */
async function onSeparateAv(audioTag: '音轨' | '人声' | '背景音' = '音轨') {
  const from = selected.value
  if (!from || !isContentNode(from) || from.data.kind !== 'video' || nodeFrozen(from))
    return
  const src = from.data.content?.trim() || ''
  if (!src || !isMediaUrl(src)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  const action = audioTag === '人声' ? 'vocal_separation' : audioTag === '背景音' ? 'bgm_separation' : 'split_av'
  const index = canvasKindIndex(nodes.value, from.id, 'video')
  const sourceLabel = from.data.label || canvasNodeTitle('video', index, t)
  const audioLabel = t(audioTag)

  if (action !== 'split_av') {
    if (!ensureMediaAction(action))
      return
    const source = mediaSourceOf(from)
    if (!source)
      return
    const audioNode = spawnMediaNode(from, 'audio', audioTag, `${sourceLabel}_${audioLabel}`, { select: true })
    await submitMediaJob(audioNode, action, source, {}, {
      label: audioTag === '人声' ? '人声提取' : '背景音提取',
      dropOnFail: [audioNode.id],
    })
    return
  }

  const url = resolveMediaUrl(src)
  const parts = await withBrowserMediaJob('split-av', async () => {
    const { splitAvBlobs } = await import('~/utils/canvas-video-merge.ffmpeg')
    return splitAvBlobs(url, publishMergeProgress)
  })
  if (!parts)
    return
  const audioUrl = canvasLocalUrl(parts.audio)
  const videoUrl = canvasLocalUrl(parts.video)
  const prompt = String(from.data.prompt || '')
  const audioNode = spawnMediaNode(from, 'audio', audioTag, `${sourceLabel}_${audioLabel}`, {
    place: 'up',
    data: browserEditData(audioUrl, '', 'split_av'),
  })
  const silentNode = spawnMediaNode(from, 'video', '无声', `${sourceLabel}_${t('无声')}`, {
    data: { ...browserEditData(videoUrl, prompt, 'split_av'), silent: true },
    select: true,
  })
  pushHistory()
  notify(t('canvas.videoTool.splitAvOk'))
  const task = Promise.all([
    uploadBrowserMedia(audioNode.id, parts.audio, 'audio.m4a', 'audio/mp4'),
    uploadBrowserMedia(silentNode.id, parts.video, 'mute.mp4', 'video/mp4'),
  ]).then(() => undefined)
  trackMergeUpload(task)
  void task.catch(() => undefined)
}

/** 选中的视频 / 音频节点作为媒体动作的源：内容得是已落资产库的媒体 */
function selectedMediaSource() {
  const from = selected.value
  if (!from || !isContentNode(from) || (from.data.kind !== 'video' && from.data.kind !== 'audio'))
    return null
  const src = String(from.data.content || '').trim()
  if (!src || !isMediaUrl(src)) {
    notify(t('请先生成或添加一段视频或音频'), 'error')
    return null
  }
  const source = mediaSourceOf(from)
  if (!source)
    return null
  return { from, source, src }
}

/**
 * 语音转字幕（API.md 35.2）：模型动作 transcribe，派生一个文本节点承接 SRT。
 * 先弹小窗选语种 / 区分说话人并显示预估积分（弹窗里已经给了花费，不再走二次确认）。
 */
const transcribeDialog = reactive({ open: false, sourceId: '', sourceLabel: '', duration: 0 })
const transcribeModels = computed(() => (mediaActions.value.find(item => item.action === 'transcribe')?.models || []).map(String))

function transcribeEstimate(model: string) {
  const duration = transcribeDialog.duration
  return estimateSpend(model || transcribeModels.value[0] || '', duration > 0 ? { duration: Math.ceil(duration) } : {})
}

async function onTranscribe() {
  if (!ensureMediaAction('transcribe'))
    return
  const picked = selectedMediaSource()
  if (!picked)
    return
  const { from, src } = picked
  // 弹窗先开，时长读到后再补上预估积分
  Object.assign(transcribeDialog, {
    open: true,
    sourceId: from.id,
    sourceLabel: from.data.label || t(from.data.kind === 'audio' ? '音频' : '视频'),
    duration: 0,
  })
  const duration = await probeMediaDuration(src)
  if (transcribeDialog.sourceId === from.id)
    transcribeDialog.duration = duration
}

async function onTranscribeConfirm(opts: { language: string, diarize: boolean, model: string }) {
  transcribeDialog.open = false
  const from = findNode(transcribeDialog.sourceId) as CanvasFlowNode | undefined
  if (!from || !isContentNode(from))
    return
  const raw = String(from.data.content || '').trim()
  if (!raw || !isMediaUrl(raw))
    return
  const url = resolveMediaUrl(raw)
  const blob = await withBrowserMediaJob('split-av', async () => {
    const { extractSpeechBlob } = await import('~/utils/canvas-video-merge.ffmpeg')
    return extractSpeechBlob(url, publishMergeProgress)
  })
  if (!blob)
    return
  const file = new File([blob], 'speech.m4a', { type: 'audio/mp4' })
  const uploaded = await assetApi.upload(file, undefined, 'media')
  if (!uploaded?.success || !uploaded.data?.id) {
    notify(uploaded?.message || t('提交失败'), 'error')
    return
  }
  const textNode = spawnDerivedText(from, '字幕') as CanvasFlowNode & { data: CanvasNodeData }
  updateNodeData(textNode.id, { label: `${transcribeDialog.sourceLabel}_${t('字幕')}` })
  const params: Record<string, unknown> = {
    language: opts.language,
    prepared: true,
    duration: transcribeDialog.duration > 0 ? transcribeDialog.duration : undefined,
  }
  if (opts.diarize)
    params.diarize = true
  await submitMediaJob(textNode, 'transcribe', { asset_id: uploaded.data.id }, params, { label: '语音转字幕', model: opts.model, dropOnFail: [textNode.id] })
}

/** 去停顿：浏览器 ffmpeg 剪掉长静音，音画同步。 */
async function onRemoveSilence() {
  const picked = selectedMediaSource()
  if (!picked)
    return
  const { from, src } = picked
  if (nodeFrozen(from))
    return
  const kind = from.data.kind === 'audio' ? 'audio' : 'video'
  const sourceLabel = from.data.label || t(kind === 'audio' ? '音频' : '视频')
  const url = resolveMediaUrl(src)
  const duration = await probeMediaDuration(url)
  const result = await withBrowserMediaJob('silence', async () => {
    const { removeSilenceBlob } = await import('~/utils/canvas-video-merge.ffmpeg')
    return removeSilenceBlob(url, duration, kind, publishMergeProgress)
  })
  if (!result)
    return
  const localUrl = canvasLocalUrl(result.blob)
  const mime = kind === 'audio' ? 'audio/mp4' : 'video/mp4'
  const filename = kind === 'audio' ? 'desilence.m4a' : 'desilence.mp4'
  const sibling = spawnMediaNode(from, kind, '去停顿', `${sourceLabel}_${t('去停顿')}`, {
    data: browserEditData(localUrl, String(from.data.prompt || ''), 'remove_silence'),
    select: true,
  })
  pushHistory()
  notify(result.warning === 'no_silence' ? t('canvas.videoTool.silenceNone') : t('canvas.videoTool.silenceOk'))
  const task = uploadBrowserMedia(sibling.id, result.blob, filename, mime)
  trackMergeUpload(task.then(() => undefined))
  void task.catch(() => undefined)
}

function readNodeVideoTime(nodeId: string) {
  const el = document.querySelector(`.vue-flow__node[data-id="${nodeId}"] video`) as HTMLVideoElement | null
  if (!el || !Number.isFinite(el.currentTime))
    return 0
  return Math.max(0, el.currentTime)
}

async function onCaptureVideoFrame(kind: 'current' | 'first' | 'last') {
  const from = selected.value
  if (!from || !isContentNode(from) || from.data.kind !== 'video')
    return
  const raw = from.data.content?.trim() || ''
  if (!raw || !isMediaUrl(raw)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  const src = resolveMediaUrl(raw)
  let time = 0
  if (kind === 'current')
    time = readNodeVideoTime(from.id)
  else if (kind === 'last')
    time = Number.POSITIVE_INFINITY

  notify(t('正在截取画面，请稍候...'))
  try {
    const frame = await captureVideoFrame(src, time)
    const file = new File([frame.blob], `frame-${kind}.jpg`, { type: 'image/jpeg' })
    const res = await assetApi.upload(file, undefined, 'media')
    if (!res?.success || !res.data) {
      notify(res?.message || t('截取失败'), 'error')
      return
    }
    const tag = kind === 'current' ? '截图' : kind === 'first' ? '首帧' : '尾帧'
    const label = kind === 'current'
      ? `${t('截图')} ${formatFrameClock(frame.time)}`
      : t(tag)
    const size = nodeSize(from)
    const next = canvasFitMediaSize(res.data.width || frame.width, res.data.height || frame.height)
    const gap = 80
    const y = kind === 'current'
      ? from.position.y - next.h - 48
      : kind === 'first'
        ? from.position.y
        : from.position.y + size.h + 48
    counts.image += 1
    const id = `image-${counts.image}`
    const sibling: CanvasFlowNode = {
      id,
      type: 'easytv',
      position: { x: from.position.x + size.w + gap, y },
      width: next.w,
      height: next.h,
      style: {
        width: `${next.w}px`,
        height: `${next.h}px`,
      },
      data: {
        kind: 'image',
        label,
        tag,
        content: res.data.url,
        assetId: res.data.id,
        prompt: '',
        mode: 'idle',
      },
    }
    if (from.parentNode) {
      sibling.parentNode = from.parentNode
      sibling.extent = 'parent'
      sibling.expandParent = true
    }
    for (const node of nodes.value)
      node.selected = false
    sibling.selected = true
    addNodes(sibling)
    addEdges({
      id: `e-${from.id}-${id}-${Date.now()}`,
      source: from.id,
      target: id,
      sourceHandle: 'out',
      targetHandle: 'in',
      ...defaultEdgeOptions,
    })
    pushHistory()
    notify(t('已截取画面'))
    nextTick(() => {
      const created = findNode(id)
      if (created)
        addSelectedNodes([created])
    })
  }
  catch {
    notify(t('截取失败，视频可能无法跨域读取'), 'error')
  }
}

function openOutpaintEditor() {
  const node = selected.value
  const src = currentImageSrc(node)
  if (!node || !isContentNode(node) || !src) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (nodeFrozen(node))
    return
  if (outpaintOpen.value && outpaintNodeId.value === node.id) {
    outpaintOpen.value = false
    return
  }
  closeOverlays(['smartEdit', 'depth', 'light', 'angle', 'crop', 'flip', 'mark'])
  outpaintNodeId.value = node.id
  editSrc.value = src
  outpaintOpen.value = true
}

async function onOutpaintSubmit(payload: { model: string, ratio: string }) {
  const from = selected.value
  if (!from || !isContentNode(from) || nodeFrozen(from) || outpaintBusy.value)
    return
  if (!currentImageSrc(from)) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  const models = await ensureModels()
  const model = pickImageEditModel(models, payload.model || defaultImageModel(), false)
  if (!model) {
    notify(t('暂无支持图片编辑的模型，请联系运营开通'), 'error')
    return
  }
  outpaintBusy.value = true
  try {
    const assetId = await ensureNodeImageAsset(from)
    if (!assetId) {
      notify(t('原图无法读取，请先把图片上传到资产库再编辑'), 'error')
      return
    }
    const prompt = outpaintPrompt(payload.ratio)
    const sibling = spawnDerivedImage(from, 'AI图像扩展', prompt)
    const [aw, ah] = payload.ratio.split(':').map(Number)
    if (aw && ah)
      applyMediaNodeSize(sibling.id, aw, ah)
    const ok = await submitDerivedTask(sibling, 'AI图像扩展', {
      type: 'image',
      model,
      prompt,
      params: { edit: 'outpaint', mode: 'i2i', ratio: payload.ratio },
      inputs: [{ asset_id: assetId, role: 'image' }],
    })
    if (ok)
      outpaintOpen.value = false
  }
  finally {
    outpaintBusy.value = false
  }
}

function openFlipEditor() {
  const node = selected.value
  const src = currentImageSrc(node)
  if (!node || !isContentNode(node) || !src) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (nodeFrozen(node))
    return
  if (flipOpen.value && flipNodeId.value === node.id) {
    flipOpen.value = false
    return
  }
  closeOverlays(['smartEdit', 'depth', 'light', 'angle', 'crop', 'outpaint', 'mark'])
  flipNodeId.value = node.id
  editSrc.value = src
  flipOpen.value = true
}

async function applyLocalImage(blob: Blob, name: string) {
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  const file = new File([blob], name, { type: blob.type || 'image/jpeg' })
  const res = await assetApi.upload(file, undefined, 'media')
  if (!res?.success || !res.data) {
    notify(res?.message || t('处理失败'), 'error')
    return
  }
  const sourceLabel = node.data.label || t('图片')
  const sibling = spawnMediaNode(node, 'image', '旋转与镜像', `${sourceLabel}_${t('旋转与镜像')}`, {
    place: 'right',
    select: true,
    data: {
      content: res.data.url,
      assetId: res.data.id,
      prompt: String(node.data.prompt || ''),
      taskStatus: 'succeeded',
      taskProgress: 100,
      taskError: '',
    },
  })
  applyMediaNodeSize(sibling.id, res.data.width, res.data.height)
  pushHistory()
  notify(t('canvas.imageEdit.imageCreated'))
}

/**
 * 等一个文本任务跑完，拿 result_text；超时或失败抛错。每 2 秒问一次，最多 60 次。
 * alive 判定这次等待是否还有效（默认绑提示词优化的 optimizeSeq），被新一轮取代就抛 cancelled
 */
async function waitTextTask(taskId: number, seq: number, alive: () => boolean = () => seq === optimizeSeq) {
  for (let i = 0; i < 60; i++) {
    await new Promise(resolve => setTimeout(resolve, 2000))
    if (!alive())
      throw new Error('cancelled')
    const res = await taskApi.get(taskId)
    const task = res?.data
    if (!res?.success || !task)
      continue
    if (task.status === 'succeeded')
      return String(task.result_text || '')
    if (task.status === 'failed' || task.status === 'cancelled')
      throw new Error(task.error_msg || t('改写失败'))
  }
  throw new Error(t('改写超时，请稍后再试'))
}

/**
 * 提示词优化：把当前节点的提示词交给文本模型改写成结构化版本，弹对照由用户决定填回。
 * 模型选型与反推提示词同一套（growth.vision_text_model → 已定价看图模型）；走普通文本任务计费。
 */
async function runPromptOptimize() {
  // 跟练期间画布只读：这条是真提交（taskApi.create），回放拦不到它，先退出跟练
  if (opts.blocked?.()) {
    notify(t('跟练中不能派生：先退出跟练'), 'error')
    return
  }
  const node = selected.value
  if (!node || !isContentNode(node) || nodeFrozen(node) || optimizeBusy.value)
    return
  const current = expandPromptTokens(String(node.data.prompt || ''), node.data.markElements).trim()
  if (!canOptimizePrompt(current)) {
    notify(current ? t('提示词太长了，先精简到 2000 字以内') : t('先写一句想要的画面，再让 AI 帮你补全'), 'error')
    return
  }
  const model = await resolveVisionTextModel()
  if (!model) {
    notify(t('暂无可用的文本模型，请联系运营开通'), 'error')
    return
  }
  const points = estimateSpend(model, {})
  if (!await gateSpend(points))
    return
  const kind = node.data.kind === 'video' || node.data.kind === 'director' ? 'video' : 'image'
  const seq = ++optimizeSeq
  optimizeNodeId.value = node.id
  optimizeOriginal.value = current
  optimizeResult.value = ''
  optimizeError.value = ''
  optimizeModel.value = model
  optimizePoints.value = points
  optimizeBusy.value = true
  optimizeOpen.value = true
  try {
    const res = await taskApi.create({
      type: 'text',
      model,
      prompt: promptOptimizeInstruction(kind, current, locale.value),
      params: { optimize: kind },
      canvas_id: canvasId() || undefined,
    })
    if (!res?.success || !res.data)
      throw new Error(res?.message || t('提交失败'))
    void refreshWallet()
    const text = res.data.status === 'succeeded' ? String(res.data.result_text || '') : await waitTextTask(res.data.id, seq)
    if (seq !== optimizeSeq)
      return
    const cleaned = cleanOptimizedPrompt(text)
    if (!cleaned)
      throw new Error(t('模型没有返回内容'))
    optimizeResult.value = cleaned
  }
  catch (error) {
    if (seq !== optimizeSeq)
      return
    const message = error instanceof Error ? error.message : String(error)
    if (message !== 'cancelled')
      optimizeError.value = message
  }
  finally {
    if (seq === optimizeSeq)
      optimizeBusy.value = false
  }
}

function closeOptimize() {
  optimizeSeq++
  optimizeOpen.value = false
  optimizeBusy.value = false
}

function onOptimizeApply(mode: OptimizeApplyMode) {
  const node = findNode(optimizeNodeId.value) as CanvasFlowNode | undefined
  const result = optimizeResult.value
  closeOptimize()
  if (!node || !isContentNode(node) || !result)
    return
  updateNodeData(node.id, { prompt: applyOptimizedPrompt(mode, String(node.data.prompt || ''), result) })
  pushHistory()
  notify(mode === 'replace' ? t('已替换为优化后的提示词') : t('已追加优化后的提示词'))
}

/**
 * 分镜组拼接：在浏览器里把选中的图拼成一张宫格，结果落在选区右侧。
 */
async function onMontageConfirm(opts: MontageOptions) {
  const ordered = montageSources.value
  montageOpen.value = false
  if (ordered.length < 2)
    return
  if (ordered.some(item => nodeFrozen(findNode(item.id))))
    return
  const first = findNode(ordered[0]!.id) as CanvasFlowNode | undefined
  if (!first || !isContentNode(first))
    return
  const urls = ordered.map(item => item.url).filter(Boolean)
  if (urls.length < 2) {
    notify(t('请先把图片保存到资产库'), 'error')
    return
  }
  const right = Math.max(...ordered.map(item => item.x + item.w))
  const top = Math.min(...ordered.map(item => item.y))
  const size = montageNodeSize(ordered.length, opts, ordered[0])
  let blob: Blob
  try {
    const aspect = montageCellAspect(opts.ratio, ordered[0])
    blob = await montageImages(urls, {
      cols: opts.cols,
      gap: opts.gap,
      number: opts.number,
      cellW: MONTAGE_CELL,
      cellH: Math.max(2, Math.round(MONTAGE_CELL / aspect)),
    })
  }
  catch {
    notify(t('canvas.imageEdit.stitchFail'), 'error')
    return
  }
  const localUrl = canvasLocalUrl(blob)
  const sibling = spawnMediaNode(first, 'image', t('分镜组'), t('分镜组 {n} 张', { n: ordered.length }), {
    at: { x: right + 80, y: top },
    w: size.w,
    h: size.h,
    select: true,
    data: {
      content: localUrl,
      prompt: '',
      taskStatus: 'succeeded',
      taskProgress: 100,
      taskError: '',
    },
  })
  groupStoryboard(ordered.map(item => item.id), opts.cols)
  void uploadBrowserMedia(sibling.id, blob, 'montage.jpg', 'image/jpeg').catch(() => undefined)
}

/**
 * 把一串图片节点（已按阅读顺序）打成分镜组：grid 排版按 cols 铺开。
 * 任一节点已经在组里就跳过（不重挂父节点），返回 false。
 */
function groupStoryboard(ids: string[], cols?: number) {
  const picked = ids
    .map(id => findNode(id) as CanvasFlowNode | undefined)
    .filter((node): node is CanvasFlowNode => Boolean(node))
  if (picked.length < 2 || picked.some(node => node.parentNode || nodeFrozen(node)))
    return false
  const box = nodesBounds(picked, nodes.value)
  if (!box)
    return false
  const pad = 28
  groupCount.value += 1
  const id = `group-${groupCount.value}`
  const group: CanvasFlowNode = {
    id,
    type: 'group',
    position: { x: box.x - pad, y: box.y - pad },
    data: {
      kind: 'group',
      label: t('分镜组'),
      color: defaultGroupColor(),
      layout: 'grid',
      storyboard: { cols: storyboardCols(picked.length, cols) },
    },
    selectable: true,
    draggable: true,
    zIndex: 0,
    width: box.w + pad * 2,
    height: box.h + pad * 2,
    style: { width: `${box.w + pad * 2}px`, height: `${box.h + pad * 2}px` },
  }
  addNodes(group)
  nextTick(() => {
    const created = findNode(id) as CanvasFlowNode | undefined
    if (!created || !isGroupNode(created))
      return
    for (const node of picked) {
      node.parentNode = id
      node.extent = 'parent'
      node.expandParent = true
      node.selected = false
    }
    relabelGroups()
    // 先让 vue-flow 把 parentNode 变更消化掉（这一拍里它还会按旧的绝对坐标处理子节点），下一拍再按列数排
    nextTick(() => {
      const kids = nodes.value.filter(node => node.parentNode === id)
      layoutGroupChildren(created, kids, 'grid')
      pushHistory()
    })
  })
  return true
}

/** 分镜组工具条：改列数（夹到 1..n）后立刻按阅读顺序重排 */
function onStoryboardCols(cols: number) {
  const group = selectedGroup.value
  if (!group || !isGroupNode(group) || !group.data.storyboard || nodeFrozen(group))
    return
  const kids = nodes.value.filter(node => node.parentNode === group.id)
  const next = storyboardCols(Math.max(1, kids.length), cols)
  if (next === group.data.storyboard.cols)
    return
  group.data.storyboard = { cols: next }
  group.data.layout = 'grid'
  if (!group.data.collapsed)
    layoutGroupChildren(group, kids, 'grid', next)
  pushHistory()
}

/** 分镜组转普通组：只摘掉 storyboard 标记，排版仍是 grid、名字不动 */
function onStoryboardOff() {
  const group = selectedGroup.value
  if (!group || !isGroupNode(group) || !group.data.storyboard || nodeFrozen(group))
    return
  delete group.data.storyboard
  pushHistory()
}

function onGridSplit() {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'image' || nodeFrozen(node))
    return
  if (!nodeImageUrl(node)) {
    notify(t('这个节点还没有图片'), 'error')
    return
  }
  gridSplitNodeId.value = node.id
  gridSplitOpen.value = true
}

/**
 * 宫格切分：浏览器按分割线把原图裁开。跨域图走本站代理读像素。
 * 原图留在左边。切片按真实像素做成普通图片卡，按原来的行列排到右侧，打成一组。
 * 不连线，避免四张卡和原图之间拉出一堆线。
 */
async function onGridSplitConfirm(cells: GridCell[]) {
  const node = findNode(gridSplitNodeId.value) as CanvasFlowNode | undefined
  gridSplitOpen.value = false
  if (!node || !isContentNode(node) || !cells.length || nodeFrozen(node))
    return
  const src = nodeImageUrl(node)
  if (!src) {
    notify(t('这个节点还没有图片'), 'error')
    return
  }
  let slices: Blob[]
  try {
    slices = await sliceImageFractions(src, cells)
  }
  catch {
    notify(t('canvas.imageEdit.splitFail'), 'error')
    return
  }
  const box = nodeSize(node)
  const source = { x: node.position.x, y: node.position.y, w: box.w, h: box.h }
  const label = node.data.label || t('图片')
  const prompt = String(node.data.prompt || '')
  const measured: Array<{ cell: GridCell, blob: Blob, w: number, h: number }> = []
  for (let i = 0; i < slices.length; i++) {
    const cell = cells[i]
    const blob = slices[i]
    if (!cell || !blob)
      continue
    const bitmap = await createImageBitmap(blob).catch(() => null)
    const pixels = bitmap ? { w: bitmap.width, h: bitmap.height } : { w: 1, h: 1 }
    bitmap?.close()
    measured.push({ cell, blob, ...canvasFitMediaSize(pixels.w, pixels.h) })
  }
  const layouts = splitBoardLayout(measured.map(item => item.cell), source, measured)
  const ids: string[] = []
  measured.forEach((item, i) => {
    const layout = layouts[i]
    if (!layout)
      return
    const localUrl = canvasLocalUrl(item.blob)
    const sibling = spawnMediaNode(node, 'image', t('宫格切分'), `${label}_${item.cell.index}`, {
      at: { x: layout.x, y: layout.y },
      w: layout.w,
      h: layout.h,
      select: false,
      link: false,
      parent: false,
      data: {
        content: localUrl,
        prompt,
        taskStatus: 'succeeded',
        taskProgress: 100,
        taskError: '',
      },
    })
    ids.push(sibling.id)
    void uploadBrowserMedia(sibling.id, item.blob, `grid-${item.cell.index}.jpg`, 'image/jpeg').catch(() => undefined)
  })
  if (ids.length > 1)
    nextTick(() => groupNodeList?.(ids, { label: `${label} ${t('组')}`, layout: 'grid' }))
}

async function onCropConfirm(box: {
  x: number
  y: number
  w: number
  h: number
  rect?: { x: number, y: number, w: number, h: number }
}) {
  if (nodeFrozen(findNode(cropNodeId.value)))
    return
  const isVideo = cropVariant.value === 'video'
  const nodeId = cropNodeId.value
  cropOpen.value = false
  if (isVideo) {
    await runVideoCrop(nodeId, box)
    return
  }
  await submitImageCrop(nodeId, box)
}

/**
 * 图片裁剪在浏览器里完成。跨域图走本站代理读像素。
 * 原图留着，裁切结果落到下方新节点。
 */
async function submitImageCrop(nodeId: string, box: {
  x: number
  y: number
  w: number
  h: number
  rect?: { x: number, y: number, w: number, h: number }
}) {
  const from = findNode(nodeId) as CanvasFlowNode | undefined
  if (!from || !isContentNode(from) || from.data.kind !== 'image')
    return
  const src = nodeImageUrl(from)
  if (!src) {
    notify(t('这个节点还没有图片'), 'error')
    return
  }
  const rect = box.rect
  if (!rect || !(rect.w > 0) || !(rect.h > 0))
    return
  let blob: Blob
  try {
    blob = await cropImageFraction(src, rect)
  }
  catch {
    notify(t('canvas.imageEdit.cropFail'), 'error')
    return
  }
  const index = canvasKindIndex(nodes.value, from.id, 'image')
  const sourceLabel = from.data.label || canvasNodeTitle('image', index, t)
  const next = canvasFitMediaSize(Math.max(8, box.w), Math.max(8, box.h))
  const localUrl = canvasLocalUrl(blob)
  const sibling = spawnMediaNode(from, 'image', '裁剪', `${sourceLabel}_${t('裁剪')}`, {
    place: 'down',
    w: next.w,
    h: next.h,
    select: true,
    data: {
      content: localUrl,
      prompt: String(from.data.prompt || ''),
      taskStatus: 'succeeded',
      taskProgress: 100,
      taskError: '',
      cropRect: {
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        width: Math.max(8, Math.round(box.w)),
        height: Math.max(8, Math.round(box.h)),
        sourceLabel,
      },
    },
  })
  void uploadBrowserMedia(sibling.id, blob, 'crop.jpg', 'image/jpeg').catch(() => undefined)
}

async function runVideoCrop(nodeId: string, box: {
  x: number
  y: number
  w: number
  h: number
  rect?: { x: number, y: number, w: number, h: number }
}) {
  const from = findNode(nodeId) as CanvasFlowNode | undefined
  if (!from || !isContentNode(from) || from.data.kind !== 'video' || nodeFrozen(from))
    return
  const src = from.data.content?.trim() || ''
  if (!src || !isMediaUrl(src)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  const size = nodeSize(from)
  const rect = clampCropRect(box.rect || {
    x: size.w ? box.x / size.w : 0,
    y: size.h ? box.y / size.h : 0,
    w: size.w ? box.w / size.w : 1,
    h: size.h ? box.h / size.h : 1,
  })
  const cropW = Math.max(8, Math.round(box.w))
  const cropH = Math.max(8, Math.round(box.h))
  const blob = await withBrowserMediaJob('crop', async () => {
    const { cropVideoBlob } = await import('~/utils/canvas-video-merge.ffmpeg')
    return cropVideoBlob(resolveMediaUrl(src), rect, publishMergeProgress)
  })
  if (!blob)
    return
  const localUrl = canvasLocalUrl(blob)
  const index = canvasKindIndex(nodes.value, from.id, 'video')
  const sourceLabel = from.data.label || canvasNodeTitle('video', index, t)
  const next = canvasFitMediaSize(cropW, cropH)
  const sibling = spawnMediaNode(from, 'video', '裁剪', `${sourceLabel}_${t('裁剪')}`, {
    place: 'down',
    w: next.w,
    h: next.h,
    select: true,
    data: {
      ...browserEditData(localUrl, String(from.data.prompt || ''), 'crop'),
      cropRect: {
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        width: cropW,
        height: cropH,
        sourceLabel,
      },
    },
  })
  pushHistory()
  notify(t('canvas.videoTool.cropOk'))
  const task = uploadBrowserMedia(sibling.id, blob, 'crop.mp4', 'video/mp4')
  trackMergeUpload(task.then(() => undefined))
  void task.catch(() => undefined)
}

type StripFrameAsset = {
  url: string
  assetId: number
  width: number
  height: number
  time: number
}

/** 返回 'no-duration' 表示要抽多帧却拿不到时长，调用方提示用户，不去抽 N 张相同的首帧 */
async function captureStripBrowser(src: string, count: number, assetId = 0): Promise<StripFrameAsset[] | 'no-duration' | null> {
  const times = planStripFrameTimes(await resolveVideoDuration(src, assetId), count)
  if (!times)
    return 'no-duration'
  const out: StripFrameAsset[] = []
  for (let i = 0; i < times.length; i++) {
    publishMergeProgress({ phase: 'encoding', progress: 12 + Math.round(((i + 1) / times.length) * 70), job: 'frames' })
    const frame = await captureVideoFrame(src, times[i]!)
    const file = new File([frame.blob], `frame-${i + 1}.jpg`, { type: 'image/jpeg' })
    const uploaded = await assetApi.upload(file, undefined, 'media')
    if (!uploaded?.success || !uploaded.data?.url)
      return null
    out.push({
      url: uploaded.data.url,
      assetId: uploaded.data.id,
      width: uploaded.data.width || frame.width,
      height: uploaded.data.height || frame.height,
      time: frame.time,
    })
  }
  return out.length ? out : null
}

function placeStripFrames(
  anchor: CanvasFlowNode & { data: CanvasNodeData },
  frames: StripFrameAsset[],
  tag: string,
  labelPrefix: string,
) {
  const size = nodeSize(anchor)
  const first = frames[0]!
  const ratio = (first.height || size.h) / Math.max(1, first.width || size.w)
  const cell = { w: 320, h: Math.max(120, Math.min(640, Math.round(320 * ratio))) }
  const origin = { x: anchor.position.x + size.w + 80, y: anchor.position.y }
  const { positions } = mediaGridLayout(frames.length, origin, cell, 24)
  const ids: string[] = []
  frames.forEach((frame, index) => {
    const clock = frame.time > 0 ? ` · ${formatFrameClock(frame.time)}` : ''
    const node = spawnMediaNode(anchor, 'image', tag, `${labelPrefix} ${index + 1}${clock}`, {
      at: positions[index],
      w: cell.w,
      h: cell.h,
      select: index === 0,
      data: {
        content: frame.url,
        assetId: frame.assetId > 0 ? frame.assetId : undefined,
        prompt: '',
        taskStatus: 'succeeded',
        taskProgress: 100,
        taskError: '',
      },
    })
    ids.push(node.id)
  })
  if (ids.length > 1)
    nextTick(() => groupNodeList?.(ids))
  else
    pushHistory()
  return { ids, cell, origin }
}

async function analyzeStripFrames(
  anchor: CanvasFlowNode & { data: CanvasNodeData },
  frames: StripFrameAsset[],
  layout: { cell: { w: number, h: number }, origin: { x: number, y: number } },
) {
  const model = await resolveVisionTextModel()
  if (!model) {
    notify(t('暂无能识别图片的文本模型，请联系运营开通'), 'error')
    return
  }
  const inputs = frames.slice(0, 4).filter(item => item.assetId > 0).map(item => ({ asset_id: item.assetId, role: 'image' as const }))
  if (!inputs.length) {
    notify(t('canvas.videoTool.framesPending'), 'error')
    return
  }
  const { cols } = mediaGridLayout(frames.length, { x: 0, y: 0 }, layout.cell, 24)
  const textNode = spawnDerivedText(anchor, '拉片解读')
  updateNode?.(textNode.id, {
    position: { x: layout.origin.x + cols * (layout.cell.w + 24), y: layout.origin.y },
  })
  await submitDerivedTask(textNode, '拉片解读', {
    type: 'text',
    model,
    prompt: framePullInstruction(locale.value, inputs.length),
    params: { reverse: 'frame-pull', frames: inputs.length },
    inputs,
  })
}

async function extractVideoFrames(
  from: CanvasFlowNode & { data: CanvasNodeData },
  count: number,
  opts: { anchor: CanvasFlowNode & { data: CanvasNodeData }, tag: string, label: string, analyze: boolean },
) {
  const src = String(from.data.content || '').trim()
  if (!src || !isMediaUrl(src)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  const n = Math.max(1, Math.floor(count) || 6)
  const frames = await withBrowserMediaJob('frames', async () => {
    try {
      return await captureStripBrowser(resolveMediaUrl(src), n, Number(from.data.assetId) || 0)
    }
    catch {
      return null
    }
  })
  if (frames === 'no-duration') {
    notify(t('canvas.videoTool.durationUnknown'), 'error')
    return
  }
  if (!frames?.length) {
    notify(t('canvas.videoTool.framesFail'), 'error')
    return
  }
  const layout = placeStripFrames(opts.anchor, frames, opts.tag, opts.label)
  notify(t('canvas.videoTool.framesOk', { n: frames.length }))
  if (opts.analyze)
    await analyzeStripFrames(opts.anchor, frames, layout)
}

async function onExtractFrames(count: number) {
  const from = selected.value
  if (!from || !isContentNode(from) || from.data.kind !== 'video' || nodeFrozen(from))
    return
  await extractVideoFrames(from, count, {
    anchor: from,
    tag: '抽帧',
    label: t('canvas.videoTool.framesLabel'),
    analyze: false,
  })
}

async function runFramePullSubmit(nodeId: string, payload: { count: number, analyze: boolean }) {
  if (payload.analyze && opts.blocked?.()) {
    notify(t('跟练中不能派生：先退出跟练'), 'error')
    return
  }
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node) || !isFramePullNode(node.data) || nodeFrozen(node))
    return
  if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return
  }
  const source = mediaSourceNode(node, node.data.frameParams?.sourceId) as CanvasFlowNode & { data: CanvasNodeData }
  if (!source || !isContentNode(source))
    return
  updateNodeData(node.id, {
    frameParams: { sourceId: '', sourceLabel: '', ...node.data.frameParams, count: payload.count, analyze: payload.analyze },
  })
  await extractVideoFrames(source, payload.count, {
    anchor: node,
    tag: '拉片帧',
    label: t('拉片帧'),
    analyze: payload.analyze,
  })
}

async function onFlipSave(blob: Blob) {
  if (nodeFrozen(findNode(flipNodeId.value)))
    return
  flipOpen.value = false
  try {
    await applyLocalImage(blob, 'flip.jpg')
  }
  catch {
    notify(t('处理失败，图片可能无法跨域读取'), 'error')
  }
}

async function ensureNodeImageAsset(node: CanvasFlowNode & { data: import('~/utils/canvas-node-kinds').CanvasNodeData }) {
  if (node.data.assetId)
    return node.data.assetId
  if (node.data.refAssetId)
    return node.data.refAssetId
  const src = currentImageSrc(node)
  if (!src)
    return 0
  try {
    const blob = await fetch(src).then(r => r.blob())
    const file = new File([blob], 'source.jpg', { type: blob.type || 'image/jpeg' })
    const res = await assetApi.upload(file, undefined, 'media')
    if (res?.success && res.data) {
      updateNodeData(node.id, { assetId: res.data.id })
      return res.data.id
    }
  }
  catch {
    // 跨域失败时仍用提示词 + 已有参考提交
  }
  return 0
}

async function runImageEdit(
  action: import('~/utils/canvas-image-edit').ImageEditAction,
  promptOverride?: string,
  preferredModel?: string,
  target?: CanvasFlowNode,
  extra?: { maskAssetId?: number | null, extraImageIds?: number[], scale?: number, count?: number },
) {
  // 跟练期间画布只读：这条是真提交（taskApi.create），回放拦不到它，先退出跟练
  if (opts.blocked?.()) {
    notify(t('跟练中不能派生：先退出跟练'), 'error')
    return false
  }
  const node = target ?? selected.value
  if (!node || !isContentNode(node) || nodeFrozen(node))
    return false
  if (!currentImageSrc(node)) {
    notify(t('请先生成或添加一张图片'), 'error')
    return false
  }
  if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return false
  }
  // 原图交给能吃参考图的模型。蒙版只挂给 edits；url 模型的选区在提示词 <bbox> 里。
  const maskId = extra && 'maskAssetId' in extra ? extra.maskAssetId : node.data.markAssetId
  const models = await ensureModels()
  const picked = models.find(item => item.model === preferredModel)
  const pickedOk = Boolean(picked && isImageEditModel(picked, false))
  const needMask = Boolean(maskId) && !pickedOk
  const editModel = pickedOk ? picked!.model : pickImageEditModel(models, preferredModel || defaultImageModel(), needMask)
  if (!editModel) {
    notify(needMask ? t('暂无支持局部修改的图片模型，请联系运营开通 gpt-image 系模型') : t('暂无支持图片编辑的模型，请联系运营开通'), 'error')
    return false
  }
  const assetId = await ensureNodeImageAsset(node)
  if (!assetId) {
    notify(t('原图无法读取，请先把图片上传到资产库再编辑'), 'error')
    return false
  }
  const inputs: TaskInput[] = [{ asset_id: assetId, role: 'image' }]
  const seen = new Set<number>([assetId])
  const editRow = models.find(item => item.model === editModel)
  if (maskId && editRow?.image_input === 'edits')
    inputs.push({ asset_id: maskId, role: 'mask' })
  for (const id of extra?.extraImageIds || []) {
    if (!id || seen.has(id))
      continue
    seen.add(id)
    inputs.push({ asset_id: id, role: 'image' })
  }
  const prompt = expandPromptTokens((promptOverride || node.data.prompt || IMAGE_EDIT_PROMPTS[action]).trim(), node.data.markElements)
  const label = action === 'smart-edit' ? '智能编辑' : action === 'inpaint' ? '移除物体' : '图片编辑'
  const sibling = spawnDerivedImage(node, label, prompt)
  const task = await submitDerivedTask(sibling, label, {
    type: 'image',
    model: editModel,
    prompt,
    params: {
      edit: action,
      mode: 'i2i',
      ...(extra?.scale ? { scale: extra.scale } : {}),
    },
    inputs,
  })
  return Boolean(task)
}


  return {
    currentImageSrc,
    imageEditModel,
    lightModel,
    defaultImageModel,
    openSmartEdit,
    openDepthBar,
    runPromptReverse,
    openLightPanel,
    onLightSubmit,
    runUpscale,
    openImageHd,
    onImageHdParamsUpdate,
    onImageHdSubmit,
    runRemoveBg,
    runThreeView,
    openAnglePanel,
    onAngleSubmit,
    onDepthSubmit,
    depthExtractModels,
    onSmartEditCite,
    onSmartEditSubmit,
    openCropEditor,
    openFrameCropEditor,
    openEraseBar,
    openMattingBar,
    onMattingSubmit,
    viralPlan,
    viralDurationReady,
    viralAnalyzePoints,
    viralGeneratePoints,
    viralSpecReady,
    viralModelChoices,
    viralRatioValue,
    viralRatioOptions,
    viralResolutionValue,
    viralResolutionOptions,
    openViralBar,
    onViralSubmit,
    ensureMergedViralClip,
    refreshMergedViralClip,
    submitMergedViralClip,
    onViralReset,
    onViralPick,
    onViralClear,
    onViralExtra,
    onViralShot,
    onViralCommit,
    onEraseSubmit,
    onSeparateAv,
    transcribeDialog,
    transcribeModels,
    transcribeEstimate,
    onTranscribe,
    onTranscribeConfirm,
    onRemoveSilence,
    onCaptureVideoFrame,
    onExtractFrames,
    runFramePullSubmit,
    openOutpaintEditor,
    onOutpaintSubmit,
    openFlipEditor,
    waitTextTask,
    runPromptOptimize,
    closeOptimize,
    onOptimizeApply,
    onMontageConfirm,
    onStoryboardCols,
    onStoryboardOff,
    onGridSplit,
    onGridSplitConfirm,
    onCropConfirm,
    onFlipSave,
    ensureNodeImageAsset,
    runImageEdit,
  }
}
