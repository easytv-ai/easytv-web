/**
 * 画布上的图片编辑、视频处理条和分镜拼接。
 */
import { computed, nextTick, onScopeDispose, reactive, ref, watch, type ComputedRef, type Ref } from 'vue'
import { canvasNodeId } from '~/utils/canvas-node-id'
import assetApi from '~/api/asset'
import mediaApi from '~/api/media'
import { batchApi } from '~/api/batch'
import canvasApi from '~/api/canvas'
import { useCanvasAssetSource } from '~/composables/useCanvasAssetSource'
import { waitCanvasText } from '~/utils/canvas-text-wait'
import { hasNativeAudio } from '~/utils/canvas-talking'
import { matchesRemakeSource, remakeAssetPatch, remakeSourceUploaded } from '~/utils/remake-source'
import type { useCanvasRemakeUpload } from './useCanvasRemakeUpload'
import { analysisPlan, useCanvasViralAnalysis } from './useCanvasViralAnalysis'
import { viralAccentTimes, viralAssignDialogue, viralAudioAccents, viralCuesFromSrt } from '~/utils/canvas-viral-audio'
import { viralBindShot, viralShotEntities, buildViralShotPrompt, pickViralModel, viralAnalysisInstruction, viralAttachPictures, viralChangeEntities, viralEffectiveRatio, viralEffectiveResolution, viralInputsForChain, viralMappedEntities, viralModels, viralParamOptions, viralRatio, viralReviewShots, viralSegmentLimit, viralSegments, viralSegmentTiming, viralShotBatchItems, viralUseSource, VIRAL_BATCH_LAYER, type ViralPicture, type ViralPlan } from '~/utils/canvas-viral'
import { effectiveUnitPrice } from '~/utils/model-price'
import { shortModelName } from '~/utils/model-name'
import { useGenerationModelDetail } from '~/composables/useGenerationModelDetail'
import { checkReferenceImages, imagePixelSize, useCanvasReferenceImages } from '~/composables/useCanvasReferenceImages'
import type { useCanvasTaskSettle, TaskSettleResult } from '~/composables/useCanvasTaskSettle'
import { canvasRefSupport, firstFrameExcludedRoles, videoReferenceLimits } from '~/utils/canvas-reference-support'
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
  captureRemakeSheets,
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
import { clampCropRect, MergeVideoError, type MergeVideoProgress } from '~/utils/canvas-video-merge'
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
import type { Asset, GenerationModel, MediaAction, TaskInput } from '~/types/creative'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'

export function useCanvasImageEdits(opts: {
  blocked?: () => boolean
  remakeUpload?: ReturnType<typeof useCanvasRemakeUpload>
  selectViralSource: (node: CanvasFlowNode) => Promise<void>
  trackTask: ReturnType<typeof useCanvasTaskSettle>['track']
} & Record<string, any>) {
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
    trackTask,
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
  const canvasSource = useCanvasAssetSource(canvasId)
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
async function collectVideoReverseInputs(src: string, assetId = 0, remake = false, knownDuration = 0): Promise<VideoReverseMaterial | null> {
  if (!remake)
    notify(t('正在抽取关键帧…'))
  const duration = knownDuration || await resolveVideoDuration(src, assetId)
  if (!(duration > 0)) {
    // 没有时长只能抽到首帧，反推出来的分镜时间轴是假的，不如直说
    notify(t('canvas.videoTool.durationUnknown'), 'error')
    return null
  }
  const { times, ranges } = reverseSamples(duration, remake)
  const groupSize = remake ? Math.ceil(times.length / 4) : 1
  const inputs: TaskInput[] = []
  let width = 0
  let height = 0
  try {
    for (let i = 0; i < ranges.length; i += groupSize) {
      const frames: Blob[] = []
      for (const frame of ranges.slice(i, i + groupSize)) {
        const snapped = await captureVideoFrame(src, frame.timeSec)
        width ||= snapped.width
        height ||= snapped.height
        frames.push(snapped.blob)
      }
      let blob = frames[0]!
      if (frames.length > 1) {
        const urls = frames.map(frame => URL.createObjectURL(frame))
        try {
          const scale = 768 / Math.max(width, height, 1)
          blob = await montageImages(urls, { cols: 2, gap: 4, number: true, cellW: width * scale, cellH: height * scale })
        }
        finally {
          for (const url of urls)
            URL.revokeObjectURL(url)
        }
      }
      const file = new File([blob], `reverse-frame-${i + 1}.jpg`, { type: 'image/jpeg' })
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
  return { inputs, duration, width, height, ranges }
}

function reverseSamples(duration: number, remake: boolean) {
  // EasyAPI 文本任务最多看 4 张图。复刻额外采样开头，整条最多 16 帧。
  const times = samplePromptReverseTimes(duration, remake ? 14 : 8)
  if (remake && duration > 8) {
    for (const sec of [1, 2]) {
      if (times.every(time => Math.abs(time - sec) > 0.35))
        times.push(sec)
    }
    times.sort((a, b) => a - b)
  }
  return { times, ranges: promptReverseFrameRanges(times, duration) }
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
      notify(t('assets.library.imageUnreadable'), 'error')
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
      notify(t('assets.library.imageUnreadable'), 'error')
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
    notify(t('assets.library.imageUnreadable'), 'error')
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
  const id = canvasNodeId('image', counts.image)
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
    notify(t('assets.library.imageUnreadable'), 'error')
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
  const res = await canvasSource.task({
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
    notify(t('assets.library.imageUnreadable'), 'error')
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
    notify(t('assets.library.imageUnreadable'), 'error')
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
      notify(t('assets.library.imageUnreadable'), 'error')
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
let viralDurationWait = Promise.resolve()

function viralVideoUrl(node: ReturnType<typeof currentViralNode>) {
  if (node?.data.remakeLocal && !node.data.content)
    return opts.remakeUpload?.preview(node.data.remakeLocal.key) || ''
  return currentImageSrc(node)
}

const viralVersions = computed(() => currentViralNode()?.data.remakeVersions)
const viralPicturesPending = computed(() => !!currentViralNode()?.data.remakeOptions?.pendingPictures?.length)
function skipViralPictures() {
  const node = currentViralNode()
  const options = node?.data.remakeOptions
  if (!node || !options || nodeFrozen(node) || opts.remakeUpload?.pictureBusy.value)
    return
  updateNodeData(node.id, { remakeOptions: { ...options, pendingPictures: [] } })
  pushHistory()
}

function switchViralVersion(index: number) {
  const node = currentViralNode()
  const versions = viralVersions.value
  const plan = viralPlan.value
  const next = versions?.saved[index]
  if (!node || !versions || !plan || !next || nodeFrozen(node) || viralBusy.value || viralAudioBusy.value || viralTranscribing.value || !matchesRemakeSource(node.data, next))
    return
  const saved = { ...versions.saved, [versions.index]: plan }
  delete saved[index]
  updateNodeData(node.id, { viralPlan: next, remakeVersions: { ...versions, index, saved } })
  applyViralSettings(node)
  pushHistory()
}

/** 当前原片上的拉片结果。没有分镜就当还没拉过 */
const viralPlan = computed(() => {
  const node = findNode(viralNodeId.value) as CanvasFlowNode | undefined
  if (!isContentNode(node))
    return null
  const plan = node.data.viralPlan
  return plan?.shots?.length && matchesRemakeSource(node.data, plan) ? plan : null
})

const viralAnalysisPending = computed(() => Boolean(currentViralNode()?.data.viralAnalysisJob))
const viralSourceUrl = computed(() => viralVideoUrl(currentViralNode()))
const viralReviewPlan = computed(() => {
  const plan = viralPlan.value
  return plan ? { ...plan, shots: viralReviewShots(plan, locale.value) } : null
})

/** 只在用户操作时写回分镜，避免打开弹窗或加载模型时把临时默认值写回画布。 */
function onViralOutput(field: 'model' | 'ratio' | 'resolution', value: string) {
  const plan = viralPlan.value
  if (!plan || viralBusy.value || !value)
    return
  if (field === 'model')
    viralModelId.value = value
  else if (field === 'ratio')
    viralRatioPick.value = value
  else
    viralResolutionPick.value = value
  writeViralPlan({
    ...plan, outputModel: viralModelId.value,
    outputRatio: viralRatioPick.value, outputClarity: viralResolutionPick.value,
  })
}

function onViralUseSource(useSourceVideo: boolean) {
  const plan = viralPlan.value
  if (plan)
    writeViralPlan({ ...plan, useSourceVideo })
}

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

function viralPictures(plan?: ViralPlan | null) {
  const used = new Set(plan?.shots.flatMap(shot => viralShotEntities(plan.entities, shot).map(e => e.id)))
  return viralMappedEntities(plan?.entities || []).filter(item => used.has(item.id)).map(item => ({
    key: item.id, url: item.url, width: item.width, height: item.height,
  }))
}
const { issues: viralImageIssues, pending: viralCheckingImages } = useCanvasReferenceImages(
  () => viralDetail.value, () => viralPictures(viralPlan.value), t,
)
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
    icon: item.icon,
    price: price > 0 ? t('{p} 积分/{unit}', { p: price, unit }) : '',
  }
}))

/** 预估、确认和提交共用每镜的参考片段、模型档位和互斥规则。 */
function viralRequests(plan: ViralPlan, model: GenerationModel, detail: GenerationModelDetail | null) {
  const options = viralParamOptions(detail, model)
  const limits = videoReferenceLimits(detail)
  const duration = viralSourceSeconds.value || plan.duration
  const excluded = firstFrameExcludedRoles(detail)
  const support = canvasRefSupport({ kind: 'video', detail })
  const useSource = viralUseSource(plan)
  // 只有模型允许同时使用首帧与原片时才续帧，避免后续镜头丢失原片参考。
  const waitOnly = !useSource || plan.entities.some(item => item.assetId)
    || !!excluded?.has('reference_video') || (support.known && !support.roles.has('first_frame'))
  const resolution = viralEffectiveResolution(viralResolutionPick.value, options, model.resolutions)
  const ratio = viralEffectiveRatio(viralRatioPick.value, viralRatio(plan.width, plan.height), options)
  const audio = hasNativeAudio(model)
  const zh = locale.value.startsWith('zh')
  const reviewed = viralReviewShots(plan, locale.value).map(shot => ({
    ...shot, entityIds: viralShotEntities(plan.entities, shot).map(item => item.id),
  }))
  const shots = viralSegments(reviewed, viralSegmentLimit(options.durations, limits, useSource), locale.value)
  return shots.map((shot, index) => {
    const mapped = viralShotEntities(plan.entities, shot)
    const base: TaskInput[] = [
      ...(useSource ? [{ asset_id: plan.sourceAssetId, role: 'reference_video' }] : []),
      ...mapped.map(item => ({ asset_id: Number(item.assetId), role: 'reference' })),
    ]
    const inputs = index && !waitOnly ? viralInputsForChain(base, excluded) : base
    const video = inputs.some(item => item.role === 'reference_video')
    const frameOnly = index > 0 && !waitOnly && !inputs.length
    const mode = frameOnly ? 'fl2v' : inputs.length ? 'reference' : 't2v'
    const { seconds, window } = viralSegmentTiming(duration, shot, options.durations, limits, video)
    const params = {
      mode, duration: seconds,
      ...(options.ratiosDeclared || !detail?.params ? { ratio } : {}),
      ...(resolution ? { resolution } : {}),
      ...(options.audio || !detail?.params ? { audio } : {}),
    }
    const relative = (n: number) => Math.max(0, Math.round((n - (window?.start || 0)) * 1000) / 1000)
    const accents = viralAccentTimes(plan.accents, shot)
    const rhythm = accents.length ? (zh ? '动作重音（片段内秒数）：' : 'Action accents in seconds: ') + accents.join(', ') : ''
    const prompt = buildViralShotPrompt({
      locale: locale.value, entities: mapped, extra: [plan.extra, rhythm].filter(Boolean).join('\n'),
      shot: { ...shot, start: relative(shot.start), end: relative(shot.end) },
      continues: index > 0 && !waitOnly, imageOnly: waitOnly && !video, frameOnly,
    })
    return { prompt, inputs, mapped, params, waitOnly, window, video, videoUrl: '', referenceSeconds: window ? window.end - window.start : 0 }
  })
}

type ViralRequests = ReturnType<typeof viralRequests>

/** 把实际送给模型的图片和裁剪片段写回节点。换图模式不再连入整条原片。 */
function viralNodeRefs(request: ViralRequests[number], sourceUrl: string) {
  const refs = request.mapped.map(item => ({
    assetId: item.assetId, url: item.url || '', name: item.assetName || item.name,
  }))
  const video = request.inputs.find(item => item.role === 'reference_video')
  if (video)
    refs.push({ assetId: video.asset_id, url: request.videoUrl || sourceUrl, name: t('canvas.workspace.refVideo') })
  return canvasSyncRefFields(refs)
}

function viralCost(model: string, requests: ViralRequests) {
  return requests.reduce((sum, item) => sum + estimateSpend(model, item.params, 1,
    item.inputs.map(ref => ref.role === 'reference_video' ? { ...ref, duration: item.referenceSeconds } : ref)), 0)
}

const viralPreview = computed(() => {
  const plan = viralPlan.value
  const model = viralActiveModel()
  return plan && model && viralSpecReady.value ? viralRequests(plan, model, viralDetail.value) : []
})
const viralClipSeconds = computed(() => viralPreview.value.map(item => item.params.duration))
const viralGeneratePoints = computed(() => {
  const model = viralActiveModel()
  return model && viralPreview.value.length ? viralCost(model.model, viralPreview.value) : null
})

let viralDisposed = false
onScopeDispose(() => { viralDisposed = true })

async function prepareServerCuts(from: CanvasFlowNode & { data: CanvasNodeData }, cuts: ViralRequests, plan: ViralPlan, limits: ReturnType<typeof videoReferenceLimits>) {
  const canvas = Number(canvasId()) || 0
  const source = plan.sourceAssetId
  const millis = (s: number) => Math.round(s * 1000) / 1000
  const ranges = cuts.map(({ window }) => ({ start: millis(window!.start), end: millis(window!.end) }))
  const key = JSON.stringify([canvas, from.id, source, ranges])
  const current = () => !viralDisposed && (Number(canvasId()) || 0) === canvas
    && viralNodeId.value === from.id && currentViralNode()?.data.assetId === source
    && !!viralPlan.value && !nodeFrozen(currentViralNode() || undefined)
  const record = (id?: number) => {
    const latest = viralPlan.value
    if (current() && latest)
      writeViralPlan({ ...latest, trimJob: id ? { id, key } : undefined })
  }
  viralStep.value = t('canvas.remix.trimQueued')
  const existing = plan.trimJob?.key === key ? plan.trimJob.id : 0
  let res = existing
    ? await mediaApi.get(existing)
    : await canvasSource.media({ action: 'trim_ranges', asset_id: source, canvas_id: canvas, node_id: from.id, params: { ranges } })
  if (!res.success || !res.data?.id) {
    if (existing && !res.success)
      record()
    notify(res.message || t('提交失败'), 'error')
    return false
  }
  const id = res.data.id
  if (!existing)
    record(id)
  const deadline = Date.now() + 15 * 60_000
  while (current()) {
    const job = res.data
    if (!res.success || !job || job.id !== id || job.action !== 'trim_ranges' || job.source_asset_id !== source || job.canvas_id !== canvas || job.node_id !== from.id) {
      notify(res.message || t('canvas.shared.referenceClipInvalid'), 'error')
      return false
    }
    if (job.status === -1 || job.status === 2) {
      record()
      if (job.status !== 2 || job.outputs?.length !== cuts.length) {
        notify(job.error || t('canvas.shared.referenceClipInvalid'), 'error')
        return false
      }
      for (const [i, item] of cuts.entries()) {
        const output = job.outputs[i]!
        const seconds = Number(output.duration)
        const bytes = Number(output.size_bytes)
        if (output.type !== 'video' || !(output.asset_id > 0) || !output.url || !(seconds > 0) || seconds < limits.min
          || seconds > limits.max || seconds + item.params.duration > limits.combined || !(bytes > 0) || bytes > limits.maxBytes) {
          notify(t('canvas.shared.referenceClipInvalid'), 'error')
          return false
        }
        item.referenceSeconds = seconds
        item.videoUrl = resolveMediaUrl(output.url) || output.url
        item.inputs = item.inputs.map(ref => ref.role === 'reference_video' ? { ...ref, asset_id: output.asset_id } : ref)
      }
      return true
    }
    if (Date.now() >= deadline) {
      notify(t('canvas.remix.trimTimeout'), 'error')
      return false
    }
    viralStep.value = job.status === 0 ? t('canvas.remix.trimQueued') : t('canvas.remix.trimRunning', { n: job.progress })
    await new Promise(resolve => setTimeout(resolve, 2000))
    if (!current())
      return false
    res = await mediaApi.get(id)
  }
  return false
}

async function prepareViralInputs(from: CanvasFlowNode & { data: CanvasNodeData }, model: GenerationModel, detail: GenerationModelDetail | null, requests: ViralRequests, plan: ViralPlan, background: boolean) {
  const support = canvasRefSupport({ kind: 'video', detail })
  if (requests.some(item => item.video) && support.known && !support.roles.has('reference_video')) {
    notify(t('canvas.shared.modelNoVideoInput'), 'error')
    return false
  }
  if (requests.length > 1 && !requests[0]?.waitOnly && support.known && !support.roles.has('first_frame')) {
    notify(t('canvas.imageEdit.remakeNoFirstFrame'), 'error')
    return false
  }
  const limits = videoReferenceLimits(detail)
  if (requests.some(item => item.video && !item.window)) {
    notify(Number.isFinite(limits.max) ? t('canvas.shared.referenceDuration', { min: limits.min, max: limits.max }) : t('canvas.shared.referenceClipInvalid'), 'error')
    return false
  }
  const pictures = viralPictures(plan)
  const issues = await checkReferenceImages(detail, pictures, t)
  const invalid = plan.entities.find(item => issues[item.id])
  if (invalid) {
    notify(invalid.name + ' · ' + issues[invalid.id], 'error')
    return false
  }
  const total = viralCost(model.model, requests)
  if (!await gateSpend(total))
    return false
  if (background)
    return true
  const cuts = requests.filter(item => item.window?.trim)
  if (!cuts.length)
    return true
  // 一旦提交给 Worker，只查询该任务，避免网络波动时重复裁剪和上传。
  if (plan.trimJob || mediaActions?.value.some(action => action.action === 'trim_ranges' && action.available)) {
    try {
      if (!await prepareServerCuts(from, cuts, plan, limits))
        return false
    }
    catch {
      notify(t('提交失败'), 'error')
      return false
    }
    const actual = viralCost(model.model, requests)
    return actual <= total || await gateSpend(actual)
  }
  if (canvasMergeRunning.value) {
    notify(t('canvas.cut.busy'))
    return false
  }
  canvasMergeRunning.value = true
  try {
    const src = currentImageSrc(from)
    viralStep.value = t('canvas.cut.loading')
    const { trimVideoBlob, splitVideoParts } = await import('~/utils/canvas-video-merge.ffmpeg')
    const ranges = cuts.map(item => item.window!)
    const report = ({ phase, index }: MergeVideoProgress) => {
      if (phase === 'reading')
        viralStep.value = t('canvas.cut.reading')
      if (phase === 'encoding')
        viralStep.value = t('canvas.cut.trimming') + ' ' + (index || 1) + '/' + ranges.length
    }
    const blobs = ranges.length > 1
      ? await splitVideoParts(src, ranges, report, 'reference')
      : [await trimVideoBlob(src, ranges[0]!.start, ranges[0]!.end, report, 'reference')]

    // 每次最多并行两段，按原下标回填，避免上传完成顺序影响镜头顺序。
    let uploadedCount = 0
    const showUploads = () => {
      viralStep.value = t('canvas.remix.uploading', { n: uploadedCount, total: cuts.length })
    }
    for (let start = 0; start < cuts.length; start += 2) {
      const pair = cuts.slice(start, start + 2)
      const valid = await Promise.all(pair.map(async (item, i) => {
        const blob = blobs[start + i]!
        const url = URL.createObjectURL(blob)
        try {
          item.referenceSeconds = await probeMediaDuration(url)
        }
        finally {
          URL.revokeObjectURL(url)
        }
        const seconds = item.referenceSeconds
        return seconds > 0 && seconds >= limits.min && seconds <= limits.max
          && seconds + item.params.duration <= limits.combined && blob.size <= limits.maxBytes
      }))
      if (valid.includes(false)) {
        notify(t('canvas.shared.referenceClipInvalid'), 'error')
        return false
      }
      showUploads()
      const uploads = await Promise.allSettled(pair.map(async (item, i) => {
        const index = start + i
        const file = new File([blobs[index]!], 'remake-reference-' + (index + 1) + '.mp4', { type: 'video/mp4' })
        const uploaded = await assetApi.upload(file, undefined, 'media')
        if (!uploaded?.success || !uploaded.data?.id)
          return uploaded?.message || t('提交失败')
        const asset_id = uploaded.data.id
        item.videoUrl = resolveMediaUrl(uploaded.data.url || '') || uploaded.data.url || ''
        item.inputs = item.inputs.map(ref => ref.role === 'reference_video' ? { ...ref, asset_id } : ref)
        uploadedCount++
        showUploads()
        return ''
      }))
      for (const result of uploads) {
        if (result.status === 'rejected' || result.value) {
          notify(result.status === 'rejected' ? t('提交失败') : result.value, 'error')
          return false
        }
      }
    }
  }
  catch {
    notify(t('canvas.shared.videoReadFail'), 'error')
    return false
  }
  finally {
    canvasMergeRunning.value = false
  }
  const actual = viralCost(model.model, requests)
  return actual <= total || await gateSpend(actual)
}

/** 爆款复刻：在源视频右侧挂悬浮条，参考素材数量 + 一键按原片结构复刻 */
function openViralBar() {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'video' || nodeFrozen(node))
    return
  if (!viralVideoUrl(node) && !node.data.remakeLocal) {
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
  applyViralSettings(node)
  viralDurationWait = loadViralDuration(node)
  restoreViralAnalysis(node)
  if (node.data.viralPlan?.rhythmJobId)
    void onViralRhythm()
}

function applyViralSettings(node: CanvasFlowNode & { data: CanvasNodeData }) {
  const preset = node.data.remakeOptions
  const preferredModel = node.data.viralPlan?.outputModel || preset?.videoModel
  if (preferredModel && viralModels(generationModelList.value).some(item => item.model === preferredModel))
    viralModelId.value = preferredModel
  ensureViralModel()
  viralRatioPick.value = node.data.viralPlan?.outputRatio || ''
  viralResolutionPick.value = node.data.viralPlan?.outputClarity ?? (preset?.videoModel === viralModelId.value ? preset?.resolution || '' : '')
  void loadViralDetail()
}

/** 原片时长：悬浮条按它估复刻扣分；只读 metadata 不用跨域（带 crossOrigin 在 OSS 没 CORS 头时要等满 12 秒），读不到用资产库的时长兜底 */
async function loadViralDuration(node: CanvasFlowNode & { data: CanvasNodeData }) {
  viralDurationReady.value = false
  viralSourceSeconds.value = 0
  const assetId = Number(node.data.assetId) || 0
  const duration = node.data.remakeLocal?.duration || await resolveVideoDuration(currentImageSrc(node), assetId)
  if (viralNodeId.value !== node.id || (Number(node.data.assetId) || 0) !== assetId)
    return
  viralSourceSeconds.value = duration
  viralDurationReady.value = true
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

type ViralAnalysis = NonNullable<CanvasNodeData['viralAnalysis']>
useCanvasViralAnalysis({ nodes, updateNodeData, pushHistory, refreshWallet, notify, t })

type LegacyAnalysisJob = { textId: string, taskId: number, analysis: ViralAnalysis, media?: boolean }
let stopAnalysis = () => {}
onScopeDispose(() => stopAnalysis())

function waitForAnalysis(textId: string) {
  return new Promise<string>((resolve) => {
    const read = () => {
      const node = findNode(textId)
      return isContentNode(node) ? node.data.taskStatus : ''
    }
    const stop = watch(read, check)
    stopAnalysis = () => { stop(); resolve('') }
    function check() {
      const status = read()
      if (status === 'pending' || status === 'running')
        return
      stop()
      const node = findNode(textId)
      resolve(status === 'succeeded' && isContentNode(node) ? node.data.content : '')
    }
    check()
  })
}

function applyViralAnalysis(nodeId: string, analysis: ViralAnalysis, text: string) {
  const node = findNode(nodeId)
  if (!isContentNode(node) || node.data.kind !== 'video' || node.data.viralPlan?.shots?.length || Number(node.data.assetId) !== analysis.sourceAssetId)
    return false
  const plan = analysisPlan(analysis, text, node.data.remakeOptions)
  if (!plan)
    return false
  writeViralPlan(plan, true, nodeId)
  return true
}

/** 旧画布可能只有拉片文本。null 是用户主动点过「重新拉片」，不能再捡回旧结果。 */
function restoreViralAnalysis(node: CanvasFlowNode & { data: CanvasNodeData }) {
  if (viralBusy.value || node.data.viralAnalysisJob || node.data.viralPlan !== undefined || !node.data.assetId)
    return
  const edges = opts.edges.value as Array<{ source: string, target: string }>
  for (const edge of edges.toReversed()) {
    if (edge.source !== node.id)
      continue
    const text = findNode(edge.target)
    if (!isContentNode(text) || text.data.kind !== 'text' || text.data.tag !== 'Timestamped prompts')
      continue
    const { viralAnalysis, content, taskStatus, taskId } = text.data
    if (viralAnalysis && viralAnalysis.sourceAssetId !== Number(node.data.assetId))
      continue
    if (viralAnalysis && text.data.mediaAction === 'viral_analysis' && (taskStatus === 'pending' || taskStatus === 'running')) {
      void resumeLegacyAnalysis(node, { textId: text.id, taskId: 0, analysis: viralAnalysis, media: true })
      return
    }
    if (viralAnalysis && taskId && (taskStatus === 'pending' || taskStatus === 'running')) {
      void resumeLegacyAnalysis(node, { textId: text.id, taskId, analysis: viralAnalysis })
      return
    }
    // 旧版普通反推也用同一个标题，只恢复有分镜数组的结构化结果。
    if (!viralAnalysis && !/["“](?:shots?|镜头)["”]\s*:\s*\[/.test(content))
      continue
    if (taskStatus === 'succeeded') {
      const { w, h } = nodeSize(node)
      applyViralAnalysis(node.id, viralAnalysis ?? {
        sourceAssetId: Number(node.data.assetId), width: w, height: h, duration: 0,
        extra: node.data.remakeOptions?.direction?.trim().slice(0, 300) || '',
      }, content)
    }
    return
  }
}

/** 老画布仍通过已有文本任务恢复。新分析不再创建文本节点。 */
async function resumeLegacyAnalysis(from: CanvasFlowNode & { data: CanvasNodeData }, job: LegacyAnalysisJob) {
  viralBusy.value = true
  try {
    if (!findNode(job.textId))
      return
    const { textId, taskId, analysis } = job
    let content = ''
    if (job.media) {
      content = await waitForAnalysis(textId)
      void refreshWallet()
      if (!content)
        return
    }
    else {
      const result = await new Promise<TaskSettleResult>(resolve => trackTask(textId, taskId, resolve))
      if (result.state !== 'settled' || result.view.status !== 'succeeded')
        return
      content = result.view.url || ''
    }
    if (!applyViralAnalysis(from.id, analysis, content)) {
      notify(t('拉片没有得到分镜，请重试'), 'error')
      return
    }
    if (viralOpen.value && currentViralNode()?.id === from.id)
      await opts.selectViralSource(from)
  }
  finally {
    viralBusy.value = false
    viralStep.value = ''
  }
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
  const shots = plan.shots.map((item, itemIndex) => itemIndex === index ? { ...item, source: item.source || item.text, edited: true, text: text.slice(0, 400) } : item)
  writeViralPlan({ ...plan, shots }, false)
}

function onViralBind(index: number, entityIds?: string[]) {
  const plan = viralPlan.value
  if (plan && !viralBusy.value)
    writeViralPlan(viralBindShot(plan, index, entityIds))
}

function onViralMerge(autoMerge: boolean) {
  const plan = viralPlan.value
  if (plan)
    writeViralPlan({ ...plan, autoMerge })
}

function onViralDialogue(index: number, text: string) {
  const plan = viralPlan.value
  if (plan)
    writeViralPlan({ ...plan, shots: plan.shots.map((shot, i) => i === index ? { ...shot, dialogue: text.slice(0, 400) } : shot) }, false)
}

function onViralCommit() {
  if (viralPlan.value)
    pushHistory()
}

function onViralTarget(entityId: string, target: string) {
  const plan = viralPlan.value
  if (plan)
    writeViralPlan({ ...plan, entities: plan.entities.map(item => item.id === entityId ? { ...item, target: target.slice(0, 80) } : item) }, false)
}

function onViralClear(entityId: string) {
  const plan = viralPlan.value
  if (!plan)
    return
  writeViralPlan(viralChangeEntities(plan, plan.entities.map(item => item.id === entityId
    ? { id: item.id, kind: item.kind, name: item.name, note: item.note }
    : item)))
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
      writeViralPlan(viralChangeEntities(latest, latest.entities.map(item => item.id === entityId
        ? {
            ...item, assetId: asset.id, target: undefined, width: asset.width, height: asset.height,
            url: resolveMediaUrl(asset.url || '') || asset.url || '',
            assetName: String(asset.name || '').trim(),
          }
        : item)))
    },
  })
}

/**
 * 爆款复刻分两段，对齐「先拉片、再替换、后逐镜出片」：
 * 1. 还没有拉片结果时，抽帧交给看图模型拆镜头和可替换对象，写回原片节点，悬浮条留在替换面板；
 * 2. 已有拉片结果时，按模型能力合并短镜头、拆分长镜头，预览、报价和提交共用同一套参数。
 * 拉片失败就不进入出片。
 */
async function onViralSubmit(extra?: string) {
  const from = currentViralNode()
  if (!from || nodeFrozen(from) || viralBusy.value)
    return
  if (viralPlan.value) {
    if (viralAudioBusy.value || viralTranscribing.value)
      return false
    return generateViralShots(from)
  }
  await analyzeViral(from, (typeof extra === 'string' && extra.trim()) || from.data.remakeOptions?.direction || '')
}

/** 首页只允许发起分析，绝不通过会切换到出片的 onViralSubmit 自动提交。 */
type RemakeMetadata = { width: number, height: number, duration: number }
const analyzingSource = ref('')

async function startRemakeAnalysis(id: string, quote: number, metadata?: RemakeMetadata) {
  const source = findNode(id)
  if (!isContentNode(source) || source.data.kind !== 'video' || !Number.isFinite(quote) || quote < 0)
    return
  await analyzeViral(source, source.data.remakeOptions?.direction || '', quote, metadata)
}

async function analyzeViral(from: CanvasFlowNode & { data: CanvasNodeData }, direction: string, quote?: number, metadata?: RemakeMetadata) {
  if (viralBusy.value || from.data.viralPlan?.shots?.length || from.data.viralAnalysisJob || opts.blocked?.() || nodeFrozen(from))
    return
  const identity = { sourceAssetId: Number(from.data.assetId) || 0, sourceKey: from.data.remakeLocal?.key }
  const group = from.data.remakeGroup
  const sameSource = (node: CanvasFlowNode & { data: CanvasNodeData }) => matchesRemakeSource(node.data, identity)
    || (node.id === from.id && remakeSourceUploaded(node.data, identity))
  // 首页分析跟随原片，用户可以在上传期间切换选区、移动或新增其他节点。
  const current = () => {
    const node = findNode(from.id)
    return !viralDisposed && !opts.blocked?.() && isContentNode(node) && !nodeFrozen(node)
      && (quote !== undefined || currentViralNode()?.id === from.id)
      && sameSource(node) && node.data.remakeGroup === group
      && !node.data.viralPlan?.shots?.length && !node.data.viralAnalysisJob
  }
  analyzingSource.value = from.id
  viralBusy.value = true
  viralStep.value = t('home.hero.remakeAnalyzing')
  void persistRemakeVideo(from)
  try {
    const local = from.data.remakeLocal
    const src = local && viralVideoUrl(from)
    // 本地解码与新画布保存并行，只有保存成功才发送图片并提交计费任务。
    const capture = local && src ? captureLocalRemake(src, local.duration, current) : undefined
    if (quote !== undefined) {
      await opts.prepareRemake?.(!!identity.sourceKey)
      if (!current())
        return
      if (!canvasId()) {
        notify(t('canvas.imageEdit.remakeCanvasUnsaved'), 'error')
        return
      }
    }
    const job = await submitViralAnalysis(from, direction, current, quote, metadata, capture)
    if (!job || viralDisposed)
      return
    for (const node of nodes.value) {
      if (!isContentNode(node) || node.data.kind !== 'video' || !sameSource(node))
        continue
      if (node.id !== from.id && (!group || node.data.remakeGroup !== group))
        continue
      if (!node.data.viralAnalysisJob && !node.data.viralPlan?.shots?.length)
        updateNodeData(node.id, { viralAnalysisJob: job, viralPlan: undefined })
    }
    pushHistory()
    opts.analysisSubmitted?.()
    void refreshWallet()
    await opts.saveCanvas?.()
    // 对话入口会等待分镜。关闭面板不会取消任务，也不会在完成时抢回焦点。
    const pendingJob = () => {
      const node = findNode(from.id)
      return isContentNode(node) ? node.data.viralAnalysisJob : undefined
    }
    if (!viralDisposed && pendingJob()) {
      await new Promise<void>((resolve) => {
        const stop = watch(pendingJob, (pending) => {
          if (pending?.kind !== job.kind || pending.id !== job.id)
            stopAnalysis()
        })
        stopAnalysis = () => { stop(); resolve() }
      })
    }
    const done = findNode(from.id)
    if (isContentNode(done) && done.data.remakeLocal)
      void persistRemakeVideo(done)
  }
  catch {
    if (!viralDisposed)
      notify(t('提交失败'), 'error')
  }
  finally {
    analyzingSource.value = ''
    viralBusy.value = false
    viralStep.value = ''
  }
}

async function captureLocalRemake(src: string, duration: number, current: () => boolean) {
  // 短视频加密采样，长视频保留开场及首尾，总帧数与模型输入上限不变。
  const times = duration < 24 ? samplePromptReverseTimes(duration, 16, 0.7) : reverseSamples(duration, true).times
  const frames = await captureRemakeSheets(src, times, current).catch(() => null)
  return { frames, ranges: promptReverseFrameRanges(times, duration), duration }
}

async function collectRemakeInputs(capture: ReturnType<typeof captureLocalRemake>, current: () => boolean): Promise<VideoReverseMaterial | null> {
  const { frames, ranges, duration } = await capture
  if (!current())
    return null
  if (!frames) {
    notify(t('canvas.shared.videoReadFail'), 'error')
    return null
  }
  const inputs: TaskInput[] = []
  // 最多两路并行上传，结果按原始时间顺序提交，任意一张失败都不扣分析积分。
  for (let i = 0; i < frames.sheets.length; i += 2) {
    const results = await Promise.all(frames.sheets.slice(i, i + 2).map((blob, index) =>
      assetApi.upload(new File([blob], 'remake-' + (i + index + 1) + '.jpg', { type: 'image/jpeg' }), undefined, 'media')))
    if (!current())
      return null
    for (const res of results) {
      if (!res?.success || !res.data?.id) {
        notify(res?.message || t('关键帧上传失败'), 'error')
        return null
      }
      inputs.push({ asset_id: res.data.id, role: 'image' })
    }
  }
  return { width: frames.width, height: frames.height, inputs, duration, ranges }
}

async function submitViralAnalysis(from: CanvasFlowNode & { data: CanvasNodeData }, direction: string, current: () => boolean, quote?: number, metadata?: RemakeMetadata, capture?: ReturnType<typeof captureLocalRemake>): Promise<CanvasNodeData['viralAnalysisJob']> {
  const sourceAssetId = Number(from.data.assetId) || 0
  const local = from.data.remakeLocal
  if (!sourceAssetId && !local) {
    notify(t('assets.library.selectVideo'), 'error')
    return
  }
  const src = viralVideoUrl(from)
  if (!src) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  const preferred = remakeVision(from)
  if (quote !== undefined && !generationModelList.value.some(item => item.model === preferred && item.priced)) {
    notify(t('暂无看图模型，暂时不能拉片'), 'error')
    return
  }
  const vision = preferred || await resolveVisionTextModel()
  if (!vision) {
    notify(t('暂无看图模型，暂时不能拉片'), 'error')
    return
  }
  const authorize = async (params: Record<string, unknown>, inputs?: TaskInput[]) => {
    const budget = Math.ceil(estimateSpend(vision, params, 1, inputs))
    if (quote !== undefined && budget > quote) {
      notify(t('home.hero.remakeReprice'), 'error')
      return
    }
    // 首页已按展示的价格执行过用户设置的积分提醒。
    if (current() && (quote !== undefined || await gateSpend(budget)) && current())
      return budget
  }
  const extra = direction.trim().slice(0, 300)
  if (sourceAssetId > 0 && !capture && workerAvailable('viral_analysis')) {
    if (!metadata)
      await viralDurationWait
    const duration = metadata?.duration || viralSourceSeconds.value
    if (!(duration > 0)) {
      notify(t('canvas.videoTool.durationUnknown'), 'error')
      return
    }
    const { times, ranges } = reverseSamples(duration, true)
    const budget = await authorize({ reverse: 'timestamped', frames: times.length })
    if (budget === undefined)
      return
    const asset = metadata ?? (await assetApi.get(sourceAssetId)).data
    if (!current())
      return
    const { w, h } = nodeSize(from)
    const analysis = { sourceAssetId, duration, width: asset?.width || w, height: asset?.height || h, extra }
    const res = await canvasSource.media({
      action: 'viral_analysis', asset_id: sourceAssetId, canvas_id: canvasId() || undefined,
      params: { times, prompt: viralAnalysisInstruction(locale.value, ranges, duration, direction), model: vision, budget_points: budget },
    })
    if (res?.success && res.data?.id)
      return { kind: 'media', id: res.data.id, analysis }
    notify(res?.message || t('提交失败'), 'error')
    return
  }
  const material = capture
    ? await collectRemakeInputs(capture, current)
    : await collectVideoReverseInputs(src, sourceAssetId, true, metadata?.duration)
  if (!material || !current())
    return
  const { duration, width, height, ranges, inputs } = material
  const params = { reverse: 'timestamped', frames: ranges.length }
  if (await authorize(params, inputs) === undefined)
    return
  const res = await canvasSource.task({
    type: 'text', model: vision, canvas_id: canvasId() || undefined, params, inputs,
    prompt: viralAnalysisInstruction(locale.value, ranges, duration, direction),
  })
  if (res?.success && res.data?.id)
    return { kind: 'task', id: res.data.id, analysis: { sourceAssetId, sourceKey: local?.key, duration, width, height, extra } }
  notify(res?.message || t('提交失败'), 'error')
}

const workerAvailable = (action: string) => !!mediaActions?.value.some(a => a.action === action && a.available)
const viralBackground = computed(() => workerAvailable('viral_remake') && !viralPlan.value?.trimJob)
const trackedBatch = ref<GenerationBatch | null>(null)
let batchRevision = 0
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
    const current = findNode(item.node_id)?.data
    if (current?.kind !== 'video' || !current.viralSourceAssetId || nodeHasUploadedImage(current))
      continue
    updateNodeData(item.node_id, {
      ...canvasSyncRefFields([{ assetId: asset.id, url: asset.url, name: asset.name }]),
      videoMode: 'fl2v',
    })
  }
}

function applyViralBatch(batch: GenerationBatch | null | undefined) {
  if (batch && batch.canvas_id !== Number(canvasId()))
    return
  trackedBatch.value = batch ?? null
  const shots = (batch?.items ?? []).filter(item => item.layer === VIRAL_BATCH_LAYER)
  if (!shots.length)
    return
  if (batch?.merge_node_id) {
    const id = batch.merge_node_id
    const data = findNode(id)?.data
    // 旧画布靠合成标签识别占位节点，不能把同编号的普通空视频当成成片。
    if (data?.kind === 'video' && (data.viralMerge || data.tag === t('canvas.merge.tag')) && !data.taskId && !data.assetId && !data.content) {
      const complete = batch.output_asset_id && batch.output_url
      const error = batch.remake_error || shots.find(it => it.error)?.error
      const status = complete ? 'succeeded' : batch.status === 'cancelled' ? '' : batch.status === 'done' ? 'failed' : batch.remake_stage === 'composing' ? 'running' : 'pending'
      const progress = complete ? 100 : batch.remake_stage === 'composing' ? batch.remake_progress || 0 : 0
      if (data.taskStatus !== status || data.taskProgress !== progress)
        updateNodeData(id, {
          taskStatus: status, taskProgress: progress, taskError: status === 'failed' ? error || t('canvas.remix.failed') : '',
          ...(complete ? { content: batch.output_url, assetId: batch.output_asset_id } : {}),
        })
    }
  }
  // 旧版画布删除节点、重新进入后可能复用 video-1。只接回确实属于复刻的分镜。
  const items = shots.filter((item) => {
    const data = findNode(item.node_id)?.data
    return data?.kind === 'video' && !!data.viralSourceAssetId && (!data.taskId || data.taskId <= item.task_id)
  })
  for (const it of items) {
    if (!it.trim_asset_id || !it.trim_url)
      continue
    const data = findNode(it.node_id)?.data
    if (data?.kind !== 'video' || data.viralReferenceAssetId !== data.viralSourceAssetId || (data.taskId && data.taskId !== it.task_id))
      continue
    const refs = (data.refItems || []).map(ref => ref.assetId === data.viralSourceAssetId ? { ...ref, assetId: it.trim_asset_id, url: it.trim_url! } : ref)
    updateNodeData(it.node_id, { ...canvasSyncRefFields(refs), viralReferenceAssetId: it.trim_asset_id })
  }
  void placeViralFrames(items)
  const patches = batchNodePatches(items, (id) => {
    const data = findNode(id)?.data
    return !data || data.kind === 'group' ? 0 : Number(data.taskId) || 0
  })
  // 还在等上一镜末帧的镜头没有任务，卡片保持空白，不要转圈
  for (const item of items) {
    if ((item.status !== 'waiting' && item.status !== 'cancelled') || item.task_id)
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
    const revision = batchRevision
    const res = await batchApi.latest(id)
    if (revision !== batchRevision || id !== Number(canvasId()) || !res?.success)
      return
    const batch = res.data
    applyViralBatch(batch)
    if (!batchActive(batch) && !batch?.items?.some(item => item.status === 'submitted' && !item.task_id)) {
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
  const revision = ++batchRevision
  const res = await batchApi.latest(id)
  if (revision !== batchRevision || id !== Number(canvasId()) || !res?.success)
    return
  const batch = res.data
  applyViralBatch(batch)
  if (batchActive(batch) || batch?.items?.some(item => item.status === 'submitted' && !item.task_id))
    ensureViralPolling()
}

// 批次查询和画布加载并行时，已完结批次没有下一次轮询，等节点装载后再回填。
watch(() => {
  const batch = trackedBatch.value
  if (!batch?.remake_stage || !batch.items?.length)
    return false
  return !!findNode(batch.merge_node_id || batch.items[0]!.node_id)
}, (ready) => {
  if (ready && trackedBatch.value?.status === 'done')
    applyViralBatch(trackedBatch.value)
})

async function retryViralBatch(batch: GenerationBatch, approvedPoints?: number) {
  const res = await batchApi.action(batch.id, batch.status === 'paused' ? 'resume' : 'retry-failed', approvedPoints)
  if (batch.canvas_id !== Number(canvasId()) || trackedBatch.value?.id !== batch.id)
    return
  if (!res?.success || !res.data) {
    notify(res?.message || t('提交失败'), 'error')
    void restoreViralBatch()
    return
  }
  batchRevision++
  applyViralBatch(res.data)
  ensureViralPolling()
}

async function stopPendingBatch(id: number) {
  const current = canvasId()
  const res = await batchApi.action(id, 'stop-pending')
  if (current !== canvasId())
    return
  if (!res?.success || !res.data) {
    notify(res?.message || t('取消失败'), 'error')
    void restoreViralBatch()
    return
  }
  batchRevision++
  applyViralBatch(res.data)
  if (res.data.items?.some(item => item.status === 'submitted' && !item.task_id))
    ensureViralPolling()
  const n = res.data.items?.filter(item => item.status === 'cancelled').length || 0
  notify(t('canvas.shared.queueStopped', { n }))
  void refreshWallet()
}

onScopeDispose(stopViralPolling)
watch(() => Number(canvasId()) || 0, (id) => {
  stopViralPolling()
  trackedBatch.value = null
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

/** 聊天确认的选项落到当前原片，节点入口和对话共用同一份分镜与报价。 */
async function applyViralOptions(nodeId: string, opts: { pictures?: ViralPicture[], note?: string, outputRatio?: string, outputClarity?: string }) {
  ensureViralModel()
  await Promise.all([loadViralDetail(), viralDurationWait])
  const plan = viralPlan.value
  if (viralBusy.value || viralNodeId.value !== nodeId || !plan)
    return null
  viralRatioPick.value = opts.outputRatio || viralRatioPick.value
  viralResolutionPick.value = opts.outputClarity || viralResolutionPick.value
  const next = opts.pictures?.length ? viralAttachPictures(plan, opts.pictures, opts.note || '') : plan
  writeViralPlan({
    ...next, outputModel: viralModelId.value, extra: opts.note?.trim().slice(0, 300) || plan.extra,
    outputRatio: viralRatioPick.value, outputClarity: viralResolutionPick.value,
  })
  return viralReviewPlan.value
}

// 同一原片先后生成的不同版本纵向排列，避免新镜头盖住上一版。
function viralOutputY(from: CanvasFlowNode & { data: CanvasNodeData }) {
  let y = from.position.y
  if (from.data.remakeVersions) {
    for (const node of nodes.value) {
      if (isContentNode(node) && node.data.viralParentId === from.id && node.parentNode === from.parentNode)
        y = Math.max(y, node.position.y + nodeSize(node).h + 80)
    }
  }
  return y
}

function viralVersionLabel(data: CanvasNodeData) {
  const name = (data.label || t('视频')).slice(0, 18)
  return data.remakeVersions ? name + ' · V' + (data.remakeVersions.index + 1) : name
}

function mergedViralClip(from: CanvasFlowNode) {
  if (!isContentNode(from))
    return undefined
  return nodes.value.find(node => isContentNode(node) && node.data.kind === 'video'
    && node.data.viralClip && node.data.viralParentId === from.id
    && node.data.viralSourceAssetId === (Number(from.data.assetId) || 0)
    && node.data.viralVersion === from.data.remakeVersions?.index && !node.data.taskId)
}

/** 预放和实际提交复用同一个片段，避免不同版本的同一原片互相覆盖。 */
function ensureMergedViralClip(from: CanvasFlowNode & { data: CanvasNodeData }, plan: ViralPlan, place = true, item = viralPreview.value[0]) {
  const model = viralActiveModel()
  if (!item || !model || !(matchesRemakeSource(from.data, plan) || remakeSourceUploaded(from.data, plan)) || (viralUseSource(plan) && !plan.sourceAssetId && !from.data.assetId))
    return null
  const existing = mergedViralClip(from)
  const data = {
    prompt: item.prompt, model: model.model, videoMode: item.params.mode === 't2v' ? 't2v' as const : 'reference' as const, params: item.params,
    viralSourceAssetId: plan.sourceAssetId, viralParentId: from.id, viralVersion: from.data.remakeVersions?.index, viralClip: true,
    viralReferenceAssetId: item.inputs.find(ref => ref.role === 'reference_video')?.asset_id,
    ...viralNodeRefs(item, currentImageSrc(from)),
  }
  if (existing) {
    updateNodeData(existing.id, data)
    return existing
  }
  if (!place)
    return null
  const label = viralVersionLabel(from.data) + '-片段A'
  const sibling = spawnMediaNode(from, 'video', '爆款复刻', label, {
    link: false, at: { x: from.position.x + nodeSize(from).w + 420, y: viralOutputY(from) }, data,
  })
  pushHistory()
  return sibling
}

function applyRemakeAsset(node: CanvasFlowNode & { data: CanvasNodeData }, asset: { id: number, url: string }) {
  updateNodeData(node.id, remakeAssetPatch(node.data, asset))
  pushHistory()
}

/** 进画布后后台传原片，不阻塞拉片。已上传的资产由所有版本共享。 */
async function persistRemakeVideo(from: CanvasFlowNode & { data: CanvasNodeData }) {
  const key = from.data.remakeLocal?.key
  if (!key || !opts.remakeUpload)
    return
  const existingId = Number(from.data.assetId) || 0
  const existingUrl = String(from.data.content || '').trim()
  if (existingId > 0 && existingUrl) {
    if (from.data.viralPlan?.shots?.length && from.data.remakeLocal)
      applyRemakeAsset(from, { id: existingId, url: existingUrl })
    return currentViralNode() || from
  }
  try {
    const asset = await opts.remakeUpload.ensureVideo(key)
    const node = findNode(from.id)
    if (!asset || viralDisposed || !isContentNode(node) || nodeFrozen(node) || node.data.remakeLocal?.key !== key)
      return
    applyRemakeAsset(node, asset)
    void opts.saveCanvas?.()
    return currentViralNode() || node
  }
  catch {
    // 预览还在，刷新后走重新关联。
  }
}

/** 出片前确保原片已在资产库。没有本地文件时提示重新关联。 */
async function uploadViralSource(from: CanvasFlowNode & { data: CanvasNodeData }, plan: ViralPlan) {
  const key = from.data.remakeLocal?.key
  if (!key || !opts.remakeUpload?.preview(key)) {
    notify(t('home.hero.remakeRelink'), 'error')
    return
  }
  viralStep.value = t('上传中…')
  try {
    const asset = await opts.remakeUpload.ensureVideo(key)
    const node = currentViralNode()
    if (!asset || viralDisposed || !node || node.id !== from.id || nodeFrozen(node)
      || (!matchesRemakeSource(node.data, plan) && !remakeSourceUploaded(node.data, plan) && node.data.remakeLocal?.key !== key))
      return
    applyRemakeAsset(node, asset)
    return currentViralNode()
  }
  catch (error) {
    notify(error instanceof Error ? error.message : t('上传失败，请稍后重试'), 'error')
  }
}

async function generateViralShots(from: CanvasFlowNode & { data: CanvasNodeData }) {
  let plan = from.data.viralPlan
  if (!plan?.shots.length || !(matchesRemakeSource(from.data, plan) || remakeSourceUploaded(from.data, plan)) || viralPicturesPending.value)
    return
  ensureViralModel()
  await Promise.all([loadViralDetail(), viralDurationWait])
  if (viralBusy.value || from.id !== viralNodeId.value || !viralSpecReady.value)
    return
  const model = viralActiveModel()
  if (!model) {
    notify(t('暂无支持参考视频的模型，请联系运营开通'), 'error')
    return
  }
  rememberViralModel(model.model)
  const latest = currentViralNode()
  if (!latest || latest.id !== from.id || !latest.data.viralPlan?.shots.length)
    return
  from = latest
  plan = latest.data.viralPlan
  const detail = viralDetail.value
  const size = nodeSize(from)
  viralBusy.value = true
  viralStep.value = t('canvas.remix.checking')
  try {
    if (from.data.remakeLocal && !from.data.assetId) {
      const uploaded = await uploadViralSource(from, plan)
      if (!uploaded?.data.viralPlan)
        return
      from = uploaded
      plan = uploaded.data.viralPlan
    }
    const sourceAssetId = plan.sourceAssetId
    const prepared = viralRequests(plan, model, detail)
    if (!prepared.length)
      return false
    const background = viralBackground.value
    const budget = Math.ceil(viralCost(model.model, prepared))
    if (!await prepareViralInputs(from, model, detail, prepared, plan, background))
      return
    if (prepared.length === 1 && !background) {
      const item = prepared[0]!
      const { params, inputs, prompt } = item
      const sibling = ensureMergedViralClip(from, plan, true, item)
      if (!sibling)
        return false
      viralStep.value = t('正在按分镜提交…')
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
      return Boolean(task)
    }
    const outputY = viralOutputY(from)
    const spawned: Array<{ nodeId: string, prompt: string, params: Record<string, unknown>, inputs?: TaskInput[], waitOnly: boolean }> = []
    const created: string[] = []
    for (let index = 0; index < prepared.length; index++) {
      const item = prepared[index]!
      const { inputs: mine, params, prompt } = item
      if (prepared.length === 1) {
        const existing = mergedViralClip(from)
        const sibling = ensureMergedViralClip(from, plan, true, item)
        if (!sibling)
          return false
        if (!existing)
          created.push(sibling.id)
        spawned.push({ nodeId: sibling.id, prompt, params, inputs: mine, waitOnly: item.waitOnly })
        continue
      }
      const mode = params.mode
      const sibling = spawnMediaNode(from, 'video', '爆款复刻', `${viralVersionLabel(from.data)}_${t('镜头')}${index + 1}`, {
        at: { x: from.position.x + size.w + 420, y: outputY + index * (size.h + 36) },
        link: index === 0 && !item.waitOnly,
        data: {
          prompt,
          model: model.model,
          videoMode: mode,
          params,
          ...(item.waitOnly ? viralNodeRefs(item, currentImageSrc(from)) : {}),
          viralReferenceAssetId: mine.find(ref => ref.role === 'reference_video')?.asset_id,
          viralSourceAssetId: sourceAssetId,
          viralParentId: from.id, viralVersion: from.data.remakeVersions?.index,
          // 只有第一镜马上就交；后面的镜等上一镜末帧，先别显示生成中
          ...(index === 0 ? { taskStatus: 'pending' as const, taskProgress: 0, taskError: '' } : {}),
        },
      })
      created.push(sibling.id)
      spawned.push({ nodeId: sibling.id, prompt, params, inputs: mine, waitOnly: item.waitOnly })
    }
    const abandonSpawned = async () => {
      for (const id of created)
        opts.dropNode?.(id)
      await nextTick()
      try {
        await opts.saveCanvas?.()
      }
      catch {
        // 撤不掉服务端那份时，刷新还能看到节点，但没有批次在跑
      }
    }
    let mergeNodeId = ''
    if (background && spawned.length > 1 && plan.autoMerge !== false) {
      mergeNodeId = spawnMediaNode(from, 'video', t('canvas.merge.tag'), t('canvas.merge.label', { n: spawned.length }), {
        link: false, select: false, at: { x: from.position.x + 2 * (size.w + 420), y: outputY },
        data: { viralMerge: true, viralParentId: from.id, viralVersion: from.data.remakeVersions?.index, taskStatus: 'pending', taskProgress: 0 },
      }).id
      created.push(mergeNodeId)
    }
    else if (!background && plan.autoMerge !== false) {
      updateNodeData(spawned[0]!.nodeId, {
        viralAssembly: { canvasId: Number(canvasId()), ids: spawned.map(item => item.nodeId) },
      })
    }
    await nextTick()
    pushHistory()
    viralStep.value = t('canvas.remix.saving')
    if (!await viralNodesPersisted([...spawned.map(shot => shot.nodeId), mergeNodeId].filter(Boolean))) {
      await abandonSpawned()
      notify(t('canvas.imageEdit.remakeCanvasUnsaved'), 'error')
      return
    }
    const canvas = Number(canvasId()) || 0
    viralStep.value = t('正在按分镜提交…')
    const latest = await batchApi.latest(canvas)
    if (latest?.success && batchActive(latest.data)) {
      await abandonSpawned()
      notify(t('canvas.imageEdit.remakeBatchRunning'), 'error')
      return
    }
    const remake = background ? {
      source_asset_id: sourceAssetId,
      merge_node_id: mergeNodeId,
      cuts: prepared.flatMap(({ window }, index) => window?.trim
        ? [{ node_id: spawned[index]!.nodeId, start: Number(window.start.toFixed(3)), end: Number(window.end.toFixed(3)) }]
        : []),
    } : undefined
    const res = await batchApi.create(canvas, {
      items: viralShotBatchItems(model.model, spawned, []),
      ...(remake ? { remake, budget_points: budget } : {}),
    })
    let batch = res?.success ? res.data : null
    if (!batch && remake) {
      // 响应丢失时只查询，绝不重复发起有积分消费的批次。
      const lookup = await batchApi.latest(canvas)
      const candidate = lookup?.data
      if (!lookup?.success) {
        notify(res?.message || t('提交失败'), 'error')
        void restoreViralBatch()
        return
      }
      if (candidate?.remake_stage && candidate.id !== latest?.data?.id && candidate.items?.length === spawned.length
        && candidate.items.every((item, i) => item.node_id === spawned[i]?.nodeId))
        batch = candidate
    }
    if (viralDisposed || canvas !== Number(canvasId()))
      return
    if (!batch) {
      await abandonSpawned()
      notify(res?.message || t('提交失败'), 'error')
      return
    }
    batchRevision++
    applyViralBatch(batch)
    ensureViralPolling()
    viralOpen.value = false
    void refreshWallet()
    notify(batch.remake_stage ? t('canvas.remix.accepted') : t('canvas.imageEdit.remakeSubmitted', { n: spawned.length }))
    return true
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
 * 音轨优先交 Worker，一次出音轨 + 无声视频；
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

  if (from.data.assetId && workerAvailable('split_av')) {
    const audio = spawnMediaNode(from, 'audio', audioTag, `${sourceLabel}_${audioLabel}`, { place: 'up', data: { taskStatus: 'pending' } })
    const silent = spawnMediaNode(from, 'video', '无声', `${sourceLabel}_${t('无声')}`, {
      data: { prompt: from.data.prompt, silent: true }, select: true,
    })
    await submitMediaJob(silent, action, { asset_id: from.data.assetId }, {}, {
      label: '音视频分离', linkedId: audio.id, dropOnFail: [silent.id, audio.id],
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
const transcribeDialog = reactive({ open: false, sourceId: '', sourceLabel: '', duration: 0, remakeAssetId: 0, remakeKey: '', clipUrl: '' })
const viralAudioBusy = ref(false)

async function onViralRhythm() {
  const from = currentViralNode()
  const plan = viralPlan.value
  if (!from || !plan || viralBusy.value || viralAudioBusy.value || nodeFrozen(from))
    return
  if (plan.accents) {
    writeViralPlan({ ...plan, accents: undefined })
    return
  }
  const url = viralVideoUrl(from)
  if (!url) {
    notify(t('home.hero.remakeRelink'), 'error')
    return
  }
  viralAudioBusy.value = true
  try {
    if (plan.rhythmJobId || (plan.sourceAssetId && workerAvailable('viral_accents') && plan.duration <= 1200)) {
      let id = plan.rhythmJobId
      if (!id) {
        const res = await canvasSource.media({ action: 'viral_accents', asset_id: plan.sourceAssetId, canvas_id: Number(canvasId()), node_id: from.id })
        if (!res.success || !res.data?.id) {
          notify(res.message || t('提交失败'), 'error')
          return
        }
        id = res.data.id
        if (currentViralNode()?.id !== from.id || viralPlan.value?.sourceAssetId !== plan.sourceAssetId)
          return
        writeViralPlan({ ...viralPlan.value, rhythmJobId: id })
        await opts.saveCanvas?.()
      }
      const job = await opts.waitMediaJob(id, 900000)
      const latest = viralPlan.value
      if (viralDisposed || !latest || latest.rhythmJobId !== id || currentViralNode()?.id !== from.id)
        return
      if (!job || job.status !== 2 || job.source_asset_id !== plan.sourceAssetId) {
        if (job)
          writeViralPlan({ ...latest, rhythmJobId: undefined })
        notify(job?.error || t('处理失败'), 'error')
        return
      }
      const accents = JSON.parse(job.outputs[0]?.text || '[]')
      writeViralPlan({ ...latest, rhythmJobId: undefined, accents })
      return
    }
    const accents = await withBrowserMediaJob('split-av', async () => {
      const { extractSpeechBlob } = await import('~/utils/canvas-video-merge.ffmpeg')
      const audio = await extractSpeechBlob(url, publishMergeProgress)
      const context = new OfflineAudioContext(1, 1, 16000)
      const buffer = await context.decodeAudioData(await audio.arrayBuffer())
      return viralAudioAccents(buffer.getChannelData(0), buffer.sampleRate)
    })
    const latest = viralPlan.value
    if (accents && latest && from.id === viralNodeId.value && latest.sourceAssetId === plan.sourceAssetId)
      writeViralPlan({ ...latest, accents })
  }
  finally {
    viralAudioBusy.value = false
  }
}

function onViralTranscribe() {
  const from = currentViralNode()
  const plan = viralPlan.value
  if (!from || !plan || nodeFrozen(from) || viralAudioBusy.value || !ensureMediaAction('transcribe'))
    return
  Object.assign(transcribeDialog, {
    open: true, sourceId: from.id, sourceLabel: from.data.label || t('视频'),
    duration: plan.duration, remakeAssetId: plan.sourceAssetId, remakeKey: plan.sourceKey || '', clipUrl: '',
  })
}

const viralTranscript = computed(() => {
  const id = viralPlan.value?.transcriptId
  const node = id ? findNode(id) as CanvasFlowNode | undefined : undefined
  return isContentNode(node) && node.data.kind === 'text' ? node.data : null
})
const viralTranscribing = computed(() => ['pending', 'running'].includes(viralTranscript.value?.taskStatus || ''))
watch(() => [viralPlan.value?.transcriptId, viralTranscript.value?.taskStatus] as const, () => {
  const plan = viralPlan.value
  const transcript = viralTranscript.value
  if (!plan?.transcriptId || !transcript || transcript.taskStatus !== 'succeeded')
    return
  const cues = transcript.transcriptCues?.length ? transcript.transcriptCues : viralCuesFromSrt(transcript.content)
  if (!cues.length)
    notify(t('canvas.media.transcribeNoTimestamps'))
  writeViralPlan({ ...plan, transcriptId: undefined, shots: cues.length ? viralAssignDialogue(plan.shots, cues) : plan.shots })
}, { flush: 'post' })
const transcribeModels = computed(() => (mediaActions.value.find(item => item.action === 'transcribe')?.models || []).map(String))

function transcribeEstimate(model: string) {
  return estimateSpend(model || transcribeModels.value[0] || '', { transcribe: true, duration: transcribeDialog.duration })
}

async function onTranscribe(timelineId?: string, index?: number) {
  if (!ensureMediaAction('transcribe'))
    return
  if (timelineId && index !== undefined) {
    const node = findNode(timelineId) as CanvasFlowNode | undefined
    if (!isContentNode(node) || nodeFrozen(node)) return
    const clip = node.data.editClips?.[index]
    if (clip?.kind !== 'video') return
    Object.assign(transcribeDialog, {
      open: true, sourceId: timelineId, sourceLabel: clip.name, duration: clip.duration,
      clipUrl: clip.url, remakeAssetId: 0, remakeKey: '',
    })
    return
  }
  const picked = selectedMediaSource()
  if (!picked)
    return
  const { from, src } = picked
  // 弹窗先开，时长读到后再补上预估积分
  Object.assign(transcribeDialog, {
    open: true, remakeAssetId: 0, remakeKey: '', clipUrl: '',
    sourceId: from.id,
    sourceLabel: from.data.label || t(from.data.kind === 'audio' ? '音频' : '视频'),
    duration: 0,
  })
  const duration = await probeMediaDuration(src)
  if (transcribeDialog.sourceId === from.id)
    transcribeDialog.duration = duration
}

async function onTranscribeConfirm(opts: { language: string, diarize: boolean, model: string }) {
  const request = { ...transcribeDialog }
  transcribeDialog.open = false
  if (request.remakeAssetId || request.remakeKey)
    viralAudioBusy.value = true
  try {
    await submitTranscription(request, opts)
  }
  finally {
    if (request.remakeAssetId || request.remakeKey)
      viralAudioBusy.value = false
  }
}

async function submitTranscription(request: typeof transcribeDialog, opts: { language: string, diarize: boolean, model: string }) {
  const from = findNode(request.sourceId) as CanvasFlowNode | undefined
  if (!from || !isContentNode(from) || nodeFrozen(from) || (request.remakeAssetId && request.remakeAssetId !== from.data.assetId))
    return
  if (request.remakeKey && request.remakeKey !== from.data.remakeLocal?.key)
    return
  const clip = request.clipUrl ? from.data.editClips?.find(item => item.kind === 'video' && item.url === request.clipUrl) : undefined
  if (request.clipUrl && !clip) return
  const raw = request.remakeKey ? viralVideoUrl(from) : clip?.url || String(from.data.content || '').trim()
  if (!raw || (!request.remakeKey && !isMediaUrl(raw)))
    return
  let audioId = clip ? clip.assetId : from.data.assetId
  const server = !!audioId && workerAvailable('transcribe') && workerAvailable('trim')
  if (!server) {
    const url = request.remakeKey ? raw : resolveMediaUrl(raw)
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
    audioId = uploaded.data.id
  }
  if ((request.remakeAssetId || request.remakeKey) && currentViralNode()?.id !== from.id)
    return
  const textNode = spawnDerivedText(from, '字幕') as CanvasFlowNode & { data: CanvasNodeData }
  updateNodeData(textNode.id, { label: `${request.sourceLabel}_${t('字幕')}` })
  const params: Record<string, unknown> = {
    language: opts.language,
    prepared: !server,
    duration: request.duration > 0 ? request.duration : undefined,
  }
  if (opts.diarize)
    params.diarize = true
  const accepted = await submitMediaJob(textNode, 'transcribe', { asset_id: audioId }, params, { label: '语音转字幕', model: opts.model, dropOnFail: [textNode.id] })
  if (accepted && (request.remakeAssetId || request.remakeKey)) {
    const source = findNode(request.sourceId) as CanvasFlowNode | undefined
    if (isContentNode(source) && source.data.viralPlan?.sourceAssetId === request.remakeAssetId
      && (!request.remakeKey || request.remakeKey === source.data.remakeLocal?.key))
      writeViralPlan({ ...source.data.viralPlan, transcriptId: textNode.id }, true, source.id)
  }
}

/** 去停顿： 剪掉长静音，音画同步。 */
async function onRemoveSilence() {
  const picked = selectedMediaSource()
  if (!picked)
    return
  const { from, src } = picked
  if (nodeFrozen(from))
    return
  const kind = from.data.kind === 'audio' ? 'audio' : 'video'
  const sourceLabel = from.data.label || t(kind === 'audio' ? '音频' : '视频')
  if (from.data.assetId && workerAvailable('remove_silence')) {
    const result = spawnMediaNode(from, kind, '去停顿', `${sourceLabel}_${t('去停顿')}`, { select: true, data: { prompt: from.data.prompt } })
    await submitMediaJob(result, 'remove_silence', { asset_id: from.data.assetId }, {}, { label: '去停顿', dropOnFail: [result.id] })
    return
  }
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
    const id = canvasNodeId('image', counts.image)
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
      notify(t('assets.library.imageUnreadable'), 'error')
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

let textWaitDisposed = false
onScopeDispose(() => { textWaitDisposed = true })

function waitTextTask(taskId: number, seq: number, alive: () => boolean = () => seq === optimizeSeq) {
  return waitCanvasText(taskId, () => !textWaitDisposed && alive(), t('改写失败'))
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
    const res = await canvasSource.task({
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
    notify(t('assets.library.selectImage'), 'error')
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
  if (from.data.assetId && workerAvailable('crop')) {
    const label = from.data.label || canvasNodeTitle('video', canvasKindIndex(nodes.value, from.id, 'video'), t)
    const result = spawnMediaNode(from, 'video', '裁剪', `${label}_${t('裁剪')}`, {
      place: 'down', ...canvasFitMediaSize(cropW, cropH), select: true,
      data: { prompt: from.data.prompt, cropRect: { ...rect, width: cropW, height: cropH, sourceLabel: label } },
    })
    await submitMediaJob(result, 'crop', { asset_id: from.data.assetId }, { rect }, { label: '裁剪', dropOnFail: [result.id] })
    return
  }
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
  extra?: { maskAssetId?: number | null, extraImageIds?: number[], scale?: number, count?: number, valid?: () => boolean, quotedPoints?: number },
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
    notify(t('assets.library.imageUnreadable'), 'error')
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
  if (extra?.valid && !extra.valid())
    return false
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
  }, { valid: extra?.valid, quotedPoints: extra?.quotedPoints })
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
    viralAnalysisPending,
    viralReviewPlan,
    viralSourceUrl,
    viralAudioBusy,
    viralTranscribing,
    onViralRhythm,
    onViralTranscribe,
    onViralBind,
    onViralMerge,
    onViralDialogue,
    viralBackground,
    retryViralBatch,
    trackedBatch,
    stopPendingBatch,
    restoreViralBatch,
    onViralOutput,
    onViralUseSource,
    onViralTarget,
    viralImageIssues,
    viralCheckingImages,
    viralDurationReady,
    viralAnalyzePoints,
    viralGeneratePoints,
    viralClipSeconds,
    viralSpecReady,
    viralModelChoices,
    viralRatioValue,
    viralRatioOptions,
    viralResolutionValue,
    viralResolutionOptions,
    openViralBar,
    startRemakeAnalysis,
    viralVersions,
    switchViralVersion,
    viralPicturesPending,
    skipViralPictures,
    analyzingSource,
    onViralSubmit,
    ensureMergedViralClip,
    applyViralOptions,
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
