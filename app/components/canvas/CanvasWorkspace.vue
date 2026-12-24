<script setup lang="ts">
import { useCanvasAssetSource } from '~/composables/useCanvasAssetSource'
import { defineComponent, h } from 'vue'
import { canvasNodeNumber } from '~/utils/canvas-node-id'
import { subjectPatch, type SubjectUse } from '~/utils/subject-canvas'
import { ConnectionLineType, ConnectionMode, Position, SelectionMode, VueFlow, getBezierPath, useVueFlow } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import type { Connection, Edge, EdgeChange, NodeChange, NodeDragEvent, NodeMouseEvent } from '@vue-flow/core'
import { CANVAS_CHANGE_KEY, CANVAS_REMAKE_KEY, CANVAS_RENAME_KEY } from '~/utils/canvas-change'
import {
  CANVAS_NODE_VIEW_KEY,
  CANVAS_ZOOM_KEY,
  EMPTY_CANVAS_NODE_VIEW,
  buildCanvasNodeView,
  canvasNodeViewStamp,
} from '~/utils/canvas-node-view'
import { CANVAS_STORYBOARD_KEY, storyboardExpandPlan, storyboardShotsOf } from '~/utils/canvas-storyboard'
import { pickImageEditModel, preferredImageModel, shownImageUpscaleModel } from '~/utils/image-input'
import { hasNativeAudio } from '~/utils/canvas-talking'
import { audioTaskSeconds, countInputImages, effectiveUnitPrice, estimateImagePoints, estimateSecondDuration, estimateTaskPoints, estimateUpscalePoints, paramBool, priceFactorOf, smartDurationSeconds, videoBillResolution, withStyleRefs } from '~/utils/model-price'
import { resolveCatalogModel } from '~/utils/canvas-catalog-model'
import { defineAsyncComponent } from 'vue'
import '@vue-flow/core/dist/style.css'
import CanvasNode from '~/components/canvas/CanvasNode.vue'
import CanvasGroupNode from '~/components/canvas/CanvasGroupNode.vue'
import CanvasSelBar from '~/components/canvas/CanvasSelBar.vue'
import CanvasConnectLine from '~/components/canvas/CanvasConnectLine.vue'
import CanvasInspector from '~/components/canvas/CanvasInspector.vue'
import type { StylePreset } from '~/components/canvas/CanvasStyleEditModal.vue'
import styleApi from '~/api/style'
import assetApi from '~/api/asset'
import { useCanvasMediaNames } from '~/composables/useCanvasMediaNames'
import { versionedName } from '~/utils/canvas-media-name'
import subjectApi from '~/api/subject'
import { IMAGE_EDIT_PROMPTS, compositeMarkImage, cropImageFraction } from '~/utils/canvas-image-edit'
import {
  absPosition,
  alignFlowNodes,
  defaultGroupColor,
  distributeFlowNodes,
  fitBoxZoom,
  isContentNode,
  isGroupNode,
  isNodeLocked,
  isSelfLocked,
  nudgeFlowNodes,
  layoutGroupChildren,
  nodeSize,
  nodesBounds,
  collapsedGroupSize,
  collapseLayoutForKids,
  setGroupSize,
  stabilizeLoadedNode,
  type CanvasFlowNode,
} from '~/utils/canvas-group'
import type { NodeAlignMode } from '~/utils/canvas-align'
import {
  cameraIdsInPrompt,
  cameraMovesOf,
  canvasCommentNodeHint,
  expandCameraTokens,
  hasCameraToken,
  FX_PRESET_ITEMS,
  isDepthMotionNode,
  isFramePullNode,
  isQuietImageResult,
  isHdNode,
  isImageHdNode,
  pickHdUpscaleModel,
  isRetakeInProgress,
  settledRetakePatch,
  canvasFitMediaSize,
  canvasNodeShownName,
  canvasStageSize,
  isPanoramaRatio,
  stripCameraTokens,
  type CanvasEmptyStart,
  type CanvasMenuKind,
  type CanvasNodeData,
  type CanvasNodeKind,
  type CanvasStartSkill,
} from '~/utils/canvas-node-kinds'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'
import { emptyMarkPick, expandMarkTokens, insertMarkToken, markHitInstruction, markRegionInstruction, newMarkId, parseMarkHit, parseMarkName, placeMarkBox, stripMarkToken, type CanvasMarkBox, type CanvasMarkPick } from '~/utils/canvas-mark'
import { renderMarkdown } from '~/utils/markdown'
import { fillI18n } from '~/utils/i18n-fill'
import { sanitizeGraphForSave } from '~/utils/canvas-graph-save'
import { chatMediaReport, type ChatMediaReport, type NodeTaskView } from '~/utils/canvas-chat-media-report'
import { useCanvasTaskSettle } from '~/composables/useCanvasTaskSettle'
import { briefNodeTitle, briefPickShotRefs, briefTitleHead, defaultBriefModel, readCanvasLastModels, writeCanvasLastModel, SHOT_REF_HINT, type BriefComposeOpts, type BriefGenerateOpts, type BriefGenerateReport, type BriefMediaModels } from '~/utils/canvas-chat-brief'
import { useToast } from '#imports'
import type { Asset, AssetType, CanvasGraph, GeneratePayload, GenerationModel, GenerationTask, MediaJob, NodeCandidate, Style } from '~/types/creative'
import taskApi from '~/api/task'
import { waitCanvasText } from '~/utils/canvas-text-wait'
import mediaApi from '~/api/media'
import { rangeToSeconds, retakeChargeSeconds } from '~/utils/canvas-media-job'
import { composeRetakePrompt } from '~/utils/canvas-extend-studio'
import { clipStripMetrics } from '~/utils/canvas-strip-keys'
import { addNodeDataPatch, buildAssistNodes, orderAssistChanges, updatePromptPatch, type AssistChange, type AssistNodeSummary, type CitedNode } from '~/utils/canvas-assist'
import { CANVAS_STALE_KEY, computeStaleMap, hashSignature, snapshotNodeInput, type InputSnapshot } from '~/utils/canvas-upstream'
import { nodeGeneratePatch, nodeRatio, pickNodeParams } from '~/utils/canvas-node-params'
import { splitAssistChangesByLock } from '~/utils/canvas-assist-lock'
import type { AgentMediaNode, AgentReferences } from '~/utils/canvas-assist'
import { agentReferenceTargets } from '~/utils/canvas-agent-media'
import type { ProductionNode } from '~/utils/canvas-agent-run'
import { fetchDownloadBlob } from '~/utils/canvas-download'
import { useCanvasPracticeHost } from '~/composables/useCanvasPracticeHost'
import { findPracticeScript, PRACTICE_COMPACT_QUERY } from '~/utils/canvas-practice'
import { useMediaQuery } from '@vueuse/core'
import { useCanvasVideoOps } from '~/composables/useCanvasVideoOps'
import { useCanvasImageEdits } from '~/composables/useCanvasImageEdits'
import { useCanvasNodeCandidates } from '~/composables/useCanvasNodeCandidates'
import CanvasRerollPanel from '~/components/canvas/CanvasRerollPanel.vue'
import { nodeHasResult, readRerollAsk, rerollNodeType, shouldAskReroll, writeRerollAsk, type RerollAction, type RerollContext, type RerollReason, type RerollTrigger } from '~/utils/canvas-reroll'
import { canPickNodeCandidate, nodeCandidatePatch } from '~/utils/canvas-node-history'
import { useCanvasVideoTools } from '~/composables/useCanvasVideoTools'
import { useCanvasMatrix } from '~/composables/useCanvasMatrix'
import { useCanvasCompose } from '~/composables/useCanvasCompose'
import { useCanvasViralAssembly } from '~/composables/useCanvasViralAssembly'
import { useCanvasVideoMerge } from '~/composables/useCanvasVideoMerge'
import { useCanvasTimeline } from '~/composables/useCanvasTimeline'
import { useCanvasRunQueue } from '~/composables/useCanvasRunQueue'
import { useTaskActivity } from '~/composables/useTaskActivity'
import type { MatrixPlan, MatrixSource } from '~/utils/canvas-matrix'
import type { WorkflowPreset } from '~/utils/canvas-workflow-presets'
import { gridPresetById, gridPresetPatch, gridPresetsFor } from '~/utils/canvas-grid-presets'
import { montageOrder, montageReady, type MontageSource } from '~/utils/canvas-montage'
import { audioKindParams, audioKindTag, audioMoodPrompt, isPreferredComposeBgm } from '~/utils/canvas-audio'
import { applyComposeTrims, composeClipDuration, composeGuessAspect, composeOrder, composeReady, type ComposeAudioSource, type ComposeOptions, type ComposeSource } from '~/utils/canvas-compose'
import { isMergeResult, MergeVideoError, mergeShotIndex, mergeVideoOrder } from '~/utils/canvas-video-merge'
import { canvasLocalUrl, releaseCanvasLocalUrls } from '~/utils/canvas-local-url'
import { canvasMergeRunning, flushMergeUploads, publishMergeProgress, trackMergeUpload } from '~/utils/canvas-merge-state'
import { probeMediaDuration } from '~/utils/canvas-video-frame'
import { applyRemakePictures, isRemakeFile, remakeFingerprint, updateRemakePlans, type RemakeDraft } from '~/utils/remake-source'
import { useCanvasRemakeUpload } from '~/composables/useCanvasRemakeUpload'
import { hasVideoReference } from '~/utils/canvas-viral'
import { waitingNodeIds } from '~/utils/create-batch'
import { viralOutcomeFromPlan, type ViralChatOutcome, type ViralChatRequest } from '~/utils/canvas-chat-compose'
import { canvasViewportSettled } from '~/utils/canvas-viewport-tween'
import { startCanvasTouch } from '~/utils/canvas-touch'
import { VISUAL_VIEWPORT_NARROW_PX } from '~/composables/useVisualViewportFit'
import { subtitleSourceNodes } from '~/utils/timeline'
import { parseStyleExtract, styleExtractInstruction } from '~/utils/canvas-style-extract'
import { dedupeRefNames, type RefCandidate } from '~/utils/canvas-autolink'
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  CANVAS_WHEEL_IDLE_MS,
  CANVAS_WHEEL_PAN_HALF_LIFE_MS,
  canvasViewportAtFlowPoint,
  canvasWheelPanDelta,
  canvasWheelPanFollow,
  canvasWheelPanHalfLife,
  canvasWheelPanTarget,
  canvasWheelZoomDelta,
  clampCanvasZoom,
} from '~/utils/canvas-wheel-zoom'
import { CANVAS_RETRY_BLOCK_KEY, runQueueBadge } from '~/utils/canvas-run-queue'
import { agentTaskQuestion } from '~/utils/canvas-chat-text-run'
import { canvasMediaFilesFromDataTransfer } from '~/utils/canvas-drop-files'
import { canvasRefSupport, canvasThumbIssue, imageReferenceLimit, videoReferenceIssue } from '~/utils/canvas-reference-support'
import { fitAgentConnections, rankShotReferences } from '~/utils/canvas-shot-references'
import { prepareViralImageGraph } from '~/utils/canvas-viral-image'
import { prepareProductSetGraph } from '~/utils/canvas-product-set'
import { canvasFlowPaneRect, canvasFlowToClient, canvasPanelBelowNode } from '~/utils/canvas-panel-layout'
import { canvasLivePositionUpdates } from '~/utils/canvas-live-collab'
import { canvasBarMode } from '~/utils/canvas-bar-mode'
import { dispatchCanvasSelAction } from '~/utils/canvas-sel-actions'
import { dispatchCanvasShortcut } from '~/utils/canvas-shortcuts'
import { matchingNodes, findKindLabel, stepFindableIndex } from '~/utils/canvas-find'
import { canvasNodePlainText } from '~/utils/canvas-node-text'
import {
  CANVAS_ATTACH_FIELD,
  type CanvasAttachKey,
  canvasAssetNodeKind as assetNodeKind,
  canvasAttachThumbKind as attachThumbKind,
  canvasConnectedRefs,
  canvasMediaKindOfUrl as mediaKindOfUrl,
  canvasNodeImageUrl as nodeImageUrl,
  canvasNodeLibraryAsset,
  canvasNodeMediaUrl as nodeMediaUrl,
  canvasRefAcceptFor as refAcceptFor,
  canvasSyncRefFields as syncRefFields,
  canvasUploadedRefList as uploadedRefList,
} from '~/utils/canvas-refs'
import { snapNodeAlign, type AlignGuide } from '~/utils/canvas-align'
import { canvasCenterFlowPoint, canvasClampMenu, canvasFitPadding, canvasOrganizePositions, canvasSlotsLeftOf, canvasVisibleSpan, type CanvasInsets } from '~/utils/canvas-viewport'
import {
  applyCanvasLiveHud,
  applyCanvasPaneTransform,
  canvasLiveHudTransform,
  copyCanvasLiveViewport,
  sameCanvasLiveViewport,
  type CanvasLiveViewport,
} from '~/utils/canvas-live-viewport'
import { paintCanvasEdgeCamera, publishCanvasEdgeCamera } from '~/utils/canvas-edge-camera'
import {
  CANVAS_CULL_FRAME_BUDGET,
  CANVAS_CULL_MARGIN_SCREENS,
  CANVAS_CULL_MIN_NODES,
  CANVAS_CULL_REVEAL_PAD,
  applyCanvasCullDom,
  canvasAbsBoxes,
  canvasCullFromIndex,
  canvasCullNeedsReveal,
  canvasFlowViewRect,
  revealCanvasCullDom,
  type CanvasCullElements,
  type CanvasCullInput,
  type CanvasCullPlan,
  type CanvasCullRect,
} from '~/utils/canvas-viewport-cull'
import {
  buildCanvasSpatialIndex,
  queryCanvasSpatialNodes,
  type CanvasSpatialIndex,
} from '~/utils/canvas-spatial-index'
import CanvasEmpty from '~/components/canvas/CanvasEmpty.vue'
import CanvasToolsRail from '~/components/canvas/CanvasToolsRail.vue'
import CanvasNodeAtlas from '~/components/canvas/CanvasNodeAtlas.vue'
import CanvasDock from '~/components/canvas/CanvasDock.vue'
import CanvasMergeToast from '~/components/canvas/CanvasMergeToast.vue'
import {
  buildWorkflowGraph,
  defaultWorkflowName,
  applyWorkflowGraph,
  isUsableWorkflowGraph,
  WORKFLOW_NODE_MAX,
  workflowCover,
  type CanvasWorkflowGraph,
} from '~/utils/canvas-workflow'
import workflowApi from '~/api/workflow'
import { parseClipEnvelope } from '~/utils/canvas-clip-envelope'

/** 弹层第一次打开才拉代码，并且不挂起整页（Nuxt 页面包在 Suspense 里）。 */
function lazyOverlay(loader: () => Promise<{ default: object }>) {
  return defineAsyncComponent({
    loader: () => loader().then(mod => mod.default),
    suspensible: false,
  })
}

const CanvasTextEditor = lazyOverlay(() => import('~/components/canvas/CanvasTextEditor.vue'))
const CanvasAssetPicker = lazyOverlay(() => import('~/components/canvas/CanvasAssetPicker.vue'))
const CanvasBoardPicker = lazyOverlay(() => import('~/components/canvas/CanvasBoardPicker.vue'))
const CanvasMarkModal = lazyOverlay(() => import('~/components/canvas/CanvasMarkModal.vue'))
const CanvasSmartEdit = lazyOverlay(() => import('~/components/canvas/CanvasSmartEdit.vue'))
const CanvasDepthBar = lazyOverlay(() => import('~/components/canvas/CanvasDepthBar.vue'))
const CanvasLightPanel = lazyOverlay(() => import('~/components/canvas/CanvasLightPanel.vue'))
const CanvasAnglePanel = lazyOverlay(() => import('~/components/canvas/CanvasAnglePanel.vue'))
const CanvasHdPanel = lazyOverlay(() => import('~/components/canvas/CanvasHdPanel.vue'))
const CanvasDepthMotionPanel = lazyOverlay(() => import('~/components/canvas/CanvasDepthMotionPanel.vue'))
const CanvasExtendStrip = lazyOverlay(() => import('~/components/canvas/CanvasExtendStrip.vue'))
const CanvasExtendStudio = lazyOverlay(() => import('~/components/canvas/CanvasExtendStudio.vue'))
const CanvasChipPresets = lazyOverlay(() => import('~/components/canvas/CanvasChipPresets.vue'))
const CanvasCameraLibrary = lazyOverlay(() => import('~/components/canvas/CanvasCameraLibrary.vue'))
const CanvasStyleLibrary = lazyOverlay(() => import('~/components/canvas/CanvasStyleLibrary.vue'))
const CanvasCameraModal = lazyOverlay(() => import('~/components/canvas/CanvasCameraModal.vue'))
const CanvasPanoramaViewer = lazyOverlay(() => import('~/components/canvas/CanvasPanoramaViewer.vue'))
const CanvasCropModal = lazyOverlay(() => import('~/components/canvas/CanvasCropModal.vue'))
const CanvasEraseBar = lazyOverlay(() => import('~/components/canvas/CanvasEraseBar.vue'))
const CanvasMattingBar = lazyOverlay(() => import('~/components/canvas/CanvasMattingBar.vue'))
const CanvasViralBar = lazyOverlay(() => import('~/components/canvas/CanvasViralBar.vue'))
const CanvasOutpaintModal = lazyOverlay(() => import('~/components/canvas/CanvasOutpaintModal.vue'))
const CanvasFlipModal = lazyOverlay(() => import('~/components/canvas/CanvasFlipModal.vue'))
const CanvasTextPickModal = lazyOverlay(() => import('~/components/canvas/CanvasTextPickModal.vue'))
const CanvasHelpModal = lazyOverlay(() => import('~/components/canvas/CanvasHelpModal.vue'))
const StudioAssetSaveModal = lazyOverlay(() => import('~/components/studio/StudioAssetSaveModal.vue'))
const StudioPublishModal = lazyOverlay(() => import('~/components/studio/StudioPublishModal.vue'))
const CanvasWorkflowPanel = lazyOverlay(() => import('~/components/canvas/CanvasWorkflowPanel.vue'))
const CanvasMatrixPanel = lazyOverlay(() => import('~/components/canvas/CanvasMatrixPanel.vue'))
const CanvasRunQueuePanel = lazyOverlay(() => import('~/components/canvas/CanvasRunQueuePanel.vue'))
const CanvasGridSplitModal = lazyOverlay(() => import('~/components/canvas/CanvasGridSplitModal.vue'))
const CanvasTranscribeModal = lazyOverlay(() => import('~/components/canvas/CanvasTranscribeModal.vue'))
const CanvasMontageModal = lazyOverlay(() => import('~/components/canvas/CanvasMontageModal.vue'))
const CanvasComposePanel = lazyOverlay(() => import('~/components/canvas/CanvasComposePanel.vue'))
const CanvasPromptOptimizeModal = lazyOverlay(() => import('~/components/canvas/CanvasPromptOptimizeModal.vue'))
const CanvasVideoTuneModal = lazyOverlay(() => import('~/components/canvas/CanvasVideoTuneModal.vue'))
const CanvasStyleEditModal = lazyOverlay(() => import('~/components/canvas/CanvasStyleEditModal.vue'))
const CanvasMarkPickBar = lazyOverlay(() => import('~/components/canvas/CanvasMarkPickBar.vue'))
const CanvasPracticeTour = lazyOverlay(() => import('~/components/canvas/CanvasPracticeTour.vue'))
const CanvasPaneMenu = lazyOverlay(() => import('~/components/canvas/CanvasPaneMenu.vue'))

const { t, locale } = useI18n()
const { ensureModels, resolveVisionTextModel } = useCanvasCatalog()
const { confirm } = useConfirm()
const { confirmSpend, settings: agentSettings } = useCanvasAgentSettings()
const { growth: growthConfig } = useStudioAppConfig()
const { track } = useTrack()

const toast = useToast()
const { refresh: refreshWallet, isMember, balance: walletBalance } = useWallet()
const { gotoPricing } = usePricingModal()
const generationModels = useState<GenerationModel[]>('generation-models', () => [])
const { peek: peekModelDetail, load: loadModelDetail } = useGenerationModelDetail()
/** 模型清单是否已拉过（与 Inspector / 各弹窗同一份 useState 键）：一稿多版面板打开时会补拉一次 */
const generationModelsLoaded = useState('generation-models-loaded', () => false)
// 对话助手和分镜连跑由浏览器逐个提交。每次操作独立停止，已发请求继续由任务轮询接收。
const localRuns = reactive(new Set<{ remaining: number, stopped: boolean }>())
function beginLocalRun(total: number) {
  const run = reactive({ remaining: total, stopped: false })
  localRuns.add(run)
  return run
}
/** 剧本批量生成排队：同时只跑一条，上一条结束再交下一条 */
let briefGenerateTail = Promise.resolve()
let localRunEpoch = 0
function stopLocalRuns() {
  localRunEpoch++
  for (const run of localRuns)
    run.stopped = true
  pendingCopies.value = 0
  pendingExtensions.value = 0
}

/** 已探到的视频时长（秒），按资产 id 和地址记。报价要把参考视频的秒数加进去 */
const mediaSeconds = ref<Record<string, number>>({})

function rememberMediaSeconds(key: string, seconds: number) {
  if (!key || !(seconds > 0) || mediaSeconds.value[key] === seconds)
    return
  mediaSeconds.value = { ...mediaSeconds.value, [key]: seconds }
}

function estimateSpend(model: string, params?: Record<string, unknown>, count = 1, inputs?: Array<{ role?: string, asset_id?: number, duration?: number }>) {
  const id = resolveCatalogModel(model, generationModels.value) || model
  const found = generationModels.value.find(item => item.model === id)
  if (!found?.priced)
    return 0
  const price = effectiveUnitPrice(found, isMember.value)
  if (params?.edit === 'upscale')
    return estimateUpscalePoints(price, Number(params.width), Number(params.height), Number(params.scale), count)
  const inputList = inputs ?? []
  const inputImages = countInputImages(inputList) + (Number(params?.subjectRefCount) || 0)
  // 图片（非高清）：输出尺寸档 + 输入图数量，与服务端 ImageChargeFactor 同一口径
  if (found.type === 'image')
    return estimateImagePoints(found, isMember.value, params, withStyleRefs(inputImages, inputList.some(item => item.role === 'mask') ? 0 : Number(params?.styleRefCount)), count)
  const raw = Number(params?.duration)
  const seconds = found.type === 'audio'
    ? audioTaskSeconds(params, String(params?.text || ''))
    : raw === -1 && found.type === 'video' ? (found.smart_duration_seconds || smartDurationSeconds(found.durations)) : estimateSecondDuration(raw)
  const hasVideo = inputList.some(item => item.role === 'reference_video')
  const inputSeconds = inputList.reduce((sum, item) => {
    if (item.role !== 'reference_video')
      return sum
    const given = Number(item.duration)
    if (given > 0)
      return sum + given
    const assetId = Number(item.asset_id)
    const cached = assetId > 0 ? Number(mediaSeconds.value[`asset:${assetId}`]) : 0
    return sum + (cached > 0 ? cached : 0)
  }, 0)
  const hasAudioOut = paramBool(params?.audio) || paramBool(params?.generate_audio)
  const factor = priceFactorOf(found.price_factors, videoBillResolution(params) || found.default_resolution, hasVideo, seconds, inputSeconds, found.model, inputImages, hasAudioOut)
  return estimateTaskPoints(price, found.unit, count, seconds, factor)
}

const gateSpend = confirmSpend
const inspectorRef = ref<{
  generatePayload?: () => GeneratePayload
  videoMode?: string
  insertCameraMove?: (id: string) => void
  openModelMenu?: () => boolean
  openSpecMenu?: () => boolean
  openSubjectPicker?: () => boolean
  setVideoMode?: (id: string) => boolean
  caretOffset?: () => number
  setCaret?: (offset: number) => void
} | null>(null)
const markModalRef = ref<{ confirm: () => void } | null>(null)
const props = withDefaults(defineProps<{
  /** 当前画布 id（已保存过才有），生成任务会挂到该画布 */
  canvasId?: number
  projectId?: number
  /** 新画布进入时自动创建一个文本节点并填入该内容（Agent 页跳转） */
  initialPrompt?: string
  /** 只读（队友的画布）：锁定画布、不能加节点 / 右键菜单 / 快捷键编辑 */
  readonly?: boolean
  /**
   * 让页面把画布存一次（新画布会在这里被建出来）。
   * 一稿多版交服务端批量前要用：服务端建批次要求条目 node_id 已在库里的画布 graph 上。
   */
  requestSave?: () => Promise<unknown>
  /** 对话栏当前风格，风格库从对话打开时用来点亮已选卡片 */
  chatStyleId?: number
  chatStyleName?: string
  agentQueue?: { count: number, stop: () => void }
  /** 浮窗遮住的舞台宽度，只影响主动定位和新建节点。 */
  chatInsets?: CanvasInsets
}>(), {
  canvasId: 0,
  initialPrompt: '',
  readonly: false,
  chatStyleId: 0,
  chatStyleName: '',
})
// watch 注册时会同步执行 getter。必须放在 defineProps 之后，否则会在初始化前访问 props。
// 首存只是给当前画布分配 ID，保留正在提交的生成队列。
watch(() => props.canvasId, (_, old) => { if (old) stopLocalRuns() }, { flush: 'sync' })
const canvasSource = useCanvasAssetSource(() => props.canvasId)
const {
  addNodes,
  addEdges,
  addSelectedNodes,
  getIntersectingNodes,
  removeSelectedElements,
  screenToFlowCoordinate,
  zoomTo,
  zoomIn,
  zoomOut,
  fitView,
  setCenter,
  viewport,
  setViewport,
  dimensions,
  findNode,
  updateNode,
  updateNodeData,
  updateNodeInternals,
  removeNodes,
  removeEdges,
  $destroy,
} = useVueFlow('easytv-canvas')

/**
 * 背景点不用 @vue-flow/background 自带的函数式圆点。
 * 那个圆点在缩放时被反复打补丁，旧实例已经是 null，Vue 会在 shouldUpdateComponent 里读 emitsOptions 直接抛错。
 */
const CanvasFlowDot = defineComponent({
  name: 'CanvasFlowDot',
  setup() {
    const { viewport: flowViewport } = useVueFlow('easytv-canvas')
    return () => {
      const r = 1.15 * (flowViewport.value.zoom || 1) / 2
      return h('circle', { cx: r, cy: r, r, fill: 'var(--st-dot)' })
    }
  },
})

/** 平移中不写这个，工具条 / 小地图跟 committed 走，避免每帧重绘整棵工作区 */
const committedViewport = shallowRef<CanvasLiveViewport>(copyCanvasLiveViewport(viewport.value))
const liveHudRef = ref<HTMLElement | null>(null)
let liveHudStart: CanvasLiveViewport | null = null
let liveHudOrigin = { left: 0, top: 0 }
let liveHudWheelIdle = 0
let wheelPanRaf = 0
let wheelPanLastTs = 0
let wheelPanEventAt = 0
let wheelPanHalfLife = CANVAS_WHEEL_PAN_HALF_LIFE_MS
let wheelPanShown: CanvasLiveViewport | null = null
let wheelPanTarget: CanvasLiveViewport | null = null

const nodes = ref<CanvasFlowNode[]>([])
const isEmpty = computed(() => nodes.value.length === 0)
const edges = ref<Edge[]>([])
const laterConnect = {
  syncConnectedPrompt: (_id: string, _force?: boolean) => {},
  followConnectedText: (_id: string, _prev: string, _next: string) => {},
}
const laterText = {
  nodePlainText: canvasNodePlainText,
}
const counts = reactive<Record<CanvasNodeKind, number>>({
  character: 0,
  scene: 0,
  director: 0,
  panorama: 0,
  text: 0,
  image: 0,
  video: 0,
  audio: 0,
  storyboard: 0,
  edit: 0,
  timeline: 0,
})

const menu = ref<{
  x: number
  y: number
  bottom?: number
  flowX: number
  flowY: number
  variant: 'add' | 'connect'
  fromAdd?: boolean
  source?: string | null
  target?: string | null
  sourceHandle?: string | null
  targetHandle?: string | null
} | null>(null)

const paneMenu = ref<{
  x: number
  y: number
  flowX: number
  flowY: number
} | null>(null)

const nodeMenu = ref<{
  nodeId: string
  x: number
  y: number
  deleteOnly?: boolean
} | null>(null)

const isMac = computed(() => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent))

const pending = ref<{
  nodeId: string
  handleId: string | null
  handleType: 'source' | 'target'
} | null>(null)
const menuBox = ref<{ width: number, height: number } | null>(null)
let didConnect = false
let ignorePaneClick = false

const connectGhostPath = computed(() => {
  const current = menu.value
  if (!current || !(current.source || current.target))
    return null
  const fromSource = Boolean(current.source)
  const nodeId = fromSource ? current.source : current.target
  if (!nodeId)
    return null
  const node = nodes.value.find(item => item.id === nodeId)
  if (!node)
    return null
  const abs = absPosition(node, nodes.value)
  const box = nodeSize(node)
  const handle = flowToClient(abs.x + (fromSource ? box.w : 0), abs.y + box.h / 2)
  const width = menuBox.value?.width ?? 240
  const height = menuBox.value?.height ?? 236
  const menuPoint = fromSource
    ? { x: current.x, y: current.y + height / 2 }
    : { x: current.x + width, y: current.y + height / 2 }
  return getBezierPath({
    sourceX: fromSource ? handle.x : menuPoint.x,
    sourceY: fromSource ? handle.y : menuPoint.y,
    targetX: fromSource ? menuPoint.x : handle.x,
    targetY: fromSource ? menuPoint.y : handle.y,
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    curvature: 0.4,
  })[0]
})

watch(() => [menu.value?.source, menu.value?.target], async ([source, target]) => {
  if (!source && !target) {
    menuBox.value = null
    return
  }
  await nextTick()
  const el = document.querySelector('.canvas-menu') as HTMLElement | null
  if (el) {
    menuBox.value = {
      width: el.offsetWidth,
      height: el.offsetHeight,
    }
  }
}, { flush: 'post' })

const lastTextPlain = new Map<string, string>()
watch(
  () => {
    const texts: string[] = []
    const images: string[] = []
    for (const node of nodes.value) {
      if (!isContentNode(node))
        continue
      if (node.data.kind === 'text')
        texts.push(`${node.id}:${node.data.content}`)
      else if (node.data.kind === 'image')
        images.push(`${node.id}:${node.data.content}:${node.data.assetId || ''}:${node.data.label}`)
    }
    const links: string[] = []
    for (const edge of edges.value)
      links.push(`${edge.source}:${edge.target}`)
    return `${texts.join('\x1f')}#${images.join('\x1f')}#${links.join('|')}`
  },
  () => {
    const seen = new Set<string>()
    for (const node of nodes.value) {
      if (!isContentNode(node) || node.data.kind !== 'text')
        continue
      seen.add(node.id)
      const next = laterText.nodePlainText(node)
      const prev = lastTextPlain.get(node.id)
      lastTextPlain.set(node.id, next)
      if (prev !== undefined && prev !== next)
        laterConnect.followConnectedText(node.id, prev, next)
    }
    for (const id of [...lastTextPlain.keys()]) {
      if (!seen.has(id))
        lastTextPlain.delete(id)
    }
    // 软同步一次就会读取该节点的全部邻居，按首次出现的顺序去重。
    const connected = new Set<string>()
    for (const edge of edges.value) {
      connected.add(edge.target)
      connected.add(edge.source)
    }
    for (const id of connected)
      laterConnect.syncConnectedPrompt(id)
  },
  { flush: 'post', immediate: true },
)

const selectedNodes = computed(() => nodes.value.filter(node => node.selected && isContentNode(node)))
const selectedGroup = computed(() => nodes.value.find(node => node.selected && isGroupNode(node)) ?? null)
const selected = computed(() => selectedNodes.value[0] ?? null)
const selectedId = computed(() => selected.value?.id)
const {
  markOpen,
  markMode,
  markSrc,
  markExisting,
  markInk,
  markNodeId,
  inpaintBusy,
  smartEditOpen,
  smartEditSrc,
  smartEditNodeId,
  smartEditAssetId,
  smartEditRefs,
  smartEditBusy,
  smartEditPick,
  depthOpen,
  depthNodeId,
  depthBusy,
  depthResolution,
  depthModel,
  lightOpen,
  lightNodeId,
  lightBusy,
  lightSrc,
  angleOpen,
  angleNodeId,
  angleBusy,
  angleSrc,
  cropOpen,
  cropNodeId,
  cropVariant,
  eraseOpen,
  eraseNodeId,
  eraseMode,
  mattingOpen,
  mattingNodeId,
  mattingBusy,
  imageHdOpen,
  imageHdNodeId,
  viralOpen,
  viralNodeId,
  viralBusy,
  viralStep,
  viralModelId,
  outpaintOpen,
  outpaintNodeId,
  outpaintBusy,
  flipOpen,
  flipNodeId,
  extendStripOpen,
  extendStripNodeId,
  clipStripOpen,
  clipStripSrc,
  clipStripNodeId,
  splitStripOpen,
  splitStripSrc,
  splitStripNodeId,
  splitBusy,
  stripAssetDuration,
  editSrc,
  closeOverlays,
  closeOverlaysForNodes,
} = useCanvasToolOverlays({ selectedId })
const nodeTypes = { easytv: markRaw(CanvasNode), group: markRaw(CanvasGroupNode) }
/**
 * 类型必须留着。缺了它，Vue Flow 会退回默认 SVG 贝塞尔。线本身画在 CanvasEdgeLayer。
 * 不能写成 `() => null`：那是函数式组件，节点一移动或一删除，Vue 会拿着已经是 null 的实例去打补丁，
 * shouldUpdateComponent 读 emitsOptions 直接抛错，删除也就停在半路，卡片还留在画布上。
 */
const CanvasFlowEdge = defineComponent({
  name: 'CanvasFlowEdge',
  inheritAttrs: false,
  setup() {
    return () => null
  },
})
const edgeTypes = { easytv: markRaw(CanvasFlowEdge) } as any
const remakeUpload = useCanvasRemakeUpload(t, () => props.canvasId)
const remakeUploading = remakeUpload.uploading
const selectingUpload = computed(() => selectedNodes.value.some(node => isContentNode(node) && !!node.data.remakeLocal && !node.data.content))
const showInspector = computed(() => {
  const node = selected.value
  if (!node || selectedNodes.value.length !== 1 || !isContentNode(node) || node.data.kind === 'director' || node.data.kind === 'timeline')
    return false
  // 右键上传的占位节点：上传中只显示卡片本身，成功后才弹功能检查器
  if (canvasNodeUploadingId.value === node.id || selectingUpload.value)
    return false
  // 上传 / 资产库素材只留上方工具条，底部生成框留给还要写提示词或重跑的节点
  if (isSourceAssetNode(node) || isQuietImageResult(node.data))
    return false
  // 高清 / 逐帧拉片节点用专用参数面板，不走普通 Inspector
  if (isHdNode(node.data) || isImageHdNode(node.data) || isFramePullNode(node.data) || isDepthMotionNode(node.data))
    return false
  // 片段重拍还在出片时改选中的几秒，不走全能参考生成栏；成片之后就是普通视频
  if (isRetakeInProgress(node.data))
    return false
  // 浏览器拼接的成片已经是视频，不再弹出模型生成栏
  if (isMergeResult(node.data))
    return false
  return !barMode.value || barMode.value === 'text' || barMode.value === 'image' || barMode.value === 'video' || barMode.value === 'audio'
})
const showImageHdPanel = computed(() => {
  const node = selected.value
  return Boolean(node && selectedNodes.value.length === 1 && isContentNode(node) && isImageHdNode(node.data) && !canvasLocked.value && !nodeLocked(node))
})
const showHdPanel = computed(() => {
  const node = selected.value
  return Boolean(node && selectedNodes.value.length === 1 && isContentNode(node) && isHdNode(node.data) && !canvasLocked.value && !nodeLocked(node))
})
const showDepthMotionPanel = computed(() => {
  const node = selected.value
  return Boolean(node && selectedNodes.value.length === 1 && isContentNode(node) && isDepthMotionNode(node.data) && !canvasLocked.value && !nodeLocked(node))
})
/** 高清 / 深度捕捉：节点已经在跑就禁用提交，避免连点 */
const mediaPanelSubmitting = computed(() => {
  const node = selected.value
  if (!node || !isContentNode(node))
    return false
  return node.data.taskStatus === 'pending' || node.data.taskStatus === 'running'
})
const showRetakeStrip = computed(() => {
  const node = selected.value
  return Boolean(node && selectedNodes.value.length === 1 && isContentNode(node) && isRetakeInProgress(node.data) && !canvasLocked.value && !nodeLocked(node))
})
/**
 * 画布舞台尺寸 / 屏幕位置变化（窗口 resize、侧栏开合）时由 ResizeObserver bump 一下，
 * 触发依赖它的面板位置 computed 重算：canvasFlowPaneRect() 读的是 getBoundingClientRect，本身不响应式。
 */
const flowPaneRectTick = ref(0)
const hdPanelStyle = computed(() => {
  if (!showHdPanel.value && !showDepthMotionPanel.value && !showImageHdPanel.value)
    return null
  void flowPaneRectTick.value
  const box = selectedNodeBox()
  if (!box)
    return null
  const panelW = showDepthMotionPanel.value ? Math.max(280, box.w * (committedViewport.value.zoom || 1)) : 360
  return canvasPanelBelowNode(box, committedViewport.value, {
    paneRect: canvasFlowPaneRect(),
    panelW,
  })
})
const inspectorStyle = computed(() => {
  const node = selected.value
  if (!showInspector.value || !node)
    return null
  void flowPaneRectTick.value
  const kind = node.data?.kind
  const panelW = kind === 'image' || kind === 'video' ? 760 : 680
  const stripGap = clipStripOpen.value
    ? clipStripMetrics(overlay.value?.width || 0).filmHeight + 28
    : (showRetakeStrip.value || extendStripOpen.value || splitStripOpen.value ? 68 : 16)
  const paneRect = canvasFlowPaneRect()
  // 多镜头课程要将参数放在整组节点下方，不能遮住第二个镜头。
  const placement = canvasPanelBelowNode(lessonVisible.value ? lessonBounds.value : selectedNodeBox(), committedViewport.value, {
    paneRect,
    panelW,
    gap: stripGap,
  })
  // 日常编辑时面板跟随节点。跟练时保留两侧留白，让最右侧的生成按钮始终可见。
  if (!placement || !lessonVisible.value || !paneRect.width || !paneRect.height)
    return placement
  const width = Math.min(panelW, paneRect.width - 24)
  const inset = width / 2 + 12
  const left = Math.max(paneRect.left + inset, Math.min(parseFloat(placement.left), paneRect.left + paneRect.width - inset))
  const top = Math.min(parseFloat(placement.top), paneRect.top + paneRect.height - 270)
  return { left: `${left}px`, top: `${top}px`, width: `${width}px` }
})
const depthBarStyle = computed(() => {
  if (!depthOpen.value)
    return null
  void flowPaneRectTick.value
  return canvasPanelBelowNode(nodeBoxById(depthNodeId.value), committedViewport.value, { paneRect: canvasFlowPaneRect() })
})
/** 拉片确认条跟随源视频。分镜编辑器在视口内居中。 */
const viralBarStyle = computed(() => {
  if (!viralOpen.value || viralPlan.value)
    return null
  void flowPaneRectTick.value
  return canvasPanelBelowNode(nodeBoxById(viralNodeId.value), committedViewport.value, { paneRect: canvasFlowPaneRect() })
})
const lightPanelStyle = computed(() => {
  if (!lightOpen.value)
    return null
  void flowPaneRectTick.value
  return canvasPanelBelowNode(nodeBoxById(lightNodeId.value), committedViewport.value, { paneRect: canvasFlowPaneRect() })
})
const anglePanelStyle = computed(() => {
  if (!angleOpen.value)
    return null
  void flowPaneRectTick.value
  return canvasPanelBelowNode(nodeBoxById(angleNodeId.value), committedViewport.value, { paneRect: canvasFlowPaneRect() })
})
const inspectorKind = computed(() => {
  const kind = selected.value?.data?.kind
  return typeof kind === 'string' ? kind : 'image'
})
const inspectorOpen = ref(false)
const textEditorOpen = ref(false)

watch(() => selected.value?.id, (id) => {
  inspectorOpen.value = false
  textEditorOpen.value = false
  if (id) {
    laterConnect.syncConnectedPrompt(id)
    void backfillRefNames(id)
  }
})

/** 资产 id → 资产名，回填老参考的名字时用；查过一次（含查不到）就不再查 */
const refNameCache = new Map<number, string>()
const refNamePending = new Set<number>()

/**
 * 老的上传参考没有 name（refItems.name 是 9-24 才开始记的），智能引用里只能显示 OSS 文件名。
 * 选中节点时按 assetId 回查一次资产名补上；查不到（已删 / 不是自己的）就留空，照旧回退到文件名。
 */
async function backfillRefNames(nodeId: string) {
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node) || !Array.isArray(node.data.refItems))
    return
  const todo = node.data.refItems
    .map(item => Number(item?.assetId) || 0)
    .filter(id => id > 0 && !String(node.data.refItems!.find(item => Number(item?.assetId) === id)?.name || '').trim() && !refNameCache.has(id) && !refNamePending.has(id))
  for (const id of [...new Set(todo)]) {
    refNamePending.add(id)
    try {
      const res = await assetApi.get(id)
      refNameCache.set(id, res?.success && res.data?.name ? String(res.data.name).trim() : '')
    }
    catch {
      refNameCache.set(id, '')
    }
    finally {
      refNamePending.delete(id)
    }
  }
  const fresh = findNode(nodeId) as CanvasFlowNode | undefined
  if (!fresh || !isContentNode(fresh) || !Array.isArray(fresh.data.refItems))
    return
  let changed = false
  const items = fresh.data.refItems.map((item) => {
    const id = Number(item?.assetId) || 0
    const name = id > 0 ? refNameCache.get(id) : ''
    if (!item || String(item.name || '').trim() || !name)
      return item
    changed = true
    return { ...item, name }
  })
  if (changed)
    updateNodeData(nodeId, { refItems: items })
}
const showHelp = ref(false)
const atlasOpen = ref(false)
const atlasPanel = ref<InstanceType<typeof CanvasNodeAtlas>>()
const browsingNodeId = ref('')
const browsingNodes = computed(() => !!browsingNodeId.value && browsingNodeId.value === (selectedId.value || selectedGroup.value?.id))
const findQuery = ref('')
const findItems = computed(() => nodes.value.map((node) => {
  const kind = isContentNode(node) ? node.data.kind : isGroupNode(node) ? 'group' : ''
  const text = kind === 'text' ? canvasNodePlainText(node) : ''
  return {
    node,
    id: node.id,
    label: isContentNode(node) ? shownNodeName(node) : node.data?.label || t('组'),
    alias: node.data?.label,
    kind,
    kindLabel: findKindLabel(kind, t),
    prompt: isContentNode(node) ? [node.data.prompt, text].filter(Boolean).join(' ') : '',
  }
}))
const {
  canvasTool,
  spacePan,
  isPanning,
  toolMenu,
  showMinimap,
  zoomMenu,
  zoomDraft,
  zoomPct,
  zoomCmd,
  viewRect,
  mini,
  setTool,
  beginSpacePan,
  endSpacePan,
  toggleToolMenu,
  toggleZoomMenu,
  applyZoomPct,
  applyZoomDraft,
  onDockPointer,
} = useCanvasChrome({
  nodes,
  viewport: committedViewport,
  dimensions,
  zoomTo,
  isMac,
  menu,
  showHelp,
})
const addInto = ref<string | null>(null)
const groupCount = ref(0)
const snapOn = ref(false)
const canvasLocked = ref(false)
watch(() => props.readonly, (value) => {
  if (value)
    canvasLocked.value = true
}, { immediate: true })
const hideEdges = ref(false)
/** 平移和框选都不走 Vue Flow。它每一帧都改视口或选中态，卡片和连线会整片重画。 */
const panOnDrag = false
/** 多选虚线框离卡片留出的屏幕间距 */
const SEL_BOX_PAD = 20
const barMode = computed(() => selectingUpload.value ? null : canvasBarMode(selectedNodes.value, selectedGroup.value))
const overlay = computed(() => {
  void flowPaneRectTick.value
  const z = committedViewport.value.zoom || 1
  // 悬浮条自己的节点优先：点画布空白取消选中后，条还挂着，定位要跟着它的源节点
  const overlayNodeId = gridSplitOpen.value
    ? gridSplitNodeId.value
    : cropOpen.value
      ? cropNodeId.value
      : eraseOpen.value
        ? eraseNodeId.value
        : mattingOpen.value
          ? mattingNodeId.value
          : imageHdOpen.value
            ? imageHdNodeId.value
            : viralOpen.value
              ? viralNodeId.value
              : extendStripOpen.value
                ? extendStripNodeId.value
                : clipStripOpen.value
                  ? clipStripNodeId.value
                  : splitStripOpen.value
                    ? splitStripNodeId.value
                    : ''
  if (overlayNodeId) {
    const node = findNode(overlayNodeId) as CanvasFlowNode | undefined
    if (node) {
      const box = nodesBounds([node], nodes.value)
      if (box) {
        const origin = flowToClient(box.x, box.y)
        return {
          left: origin.x,
          top: origin.y,
          width: box.w * z,
          height: box.h * z,
        }
      }
    }
  }
  if (!barMode.value)
    return null
  const group = selectedGroup.value
  if (barMode.value === 'group' && group && isGroupNode(group)) {
    const kids = nodes.value.filter(node => node.parentNode === group.id)
    const size = group.data.collapsed ? collapsedGroupSize(kids.length, collapseLayoutForKids(kids, group.data.layout)) : nodeSize(group)
    const origin = flowToClient(group.position.x, group.position.y)
    return {
      left: origin.x,
      top: origin.y,
      width: size.w * z,
      height: size.h * z,
    }
  }
  const list = selectedNodes.value
  if (!list.length)
    return null
  const box = nodesBounds(list, nodes.value)
  if (!box)
    return null
  const origin = flowToClient(box.x, box.y)
  const pad = barMode.value === 'pick' ? SEL_BOX_PAD : 0
  return {
    left: origin.x - pad,
    top: origin.y - pad,
    width: box.w * z + pad * 2,
    height: box.h * z + pad * 2,
  }
})

function flowToClient(x: number, y: number) {
  return canvasFlowToClient(committedViewport.value, x, y, canvasFlowPaneRect())
}

function beginLiveViewport() {
  if (settleFrame) {
    cancelAnimationFrame(settleFrame)
    settleFrame = 0
  }
  if (cullPump) {
    cancelAnimationFrame(cullPump)
    cullPump = 0
  }
  if (!liveHudStart) {
    liveHudStart = copyCanvasLiveViewport(viewport.value)
    // 舞台矩形在一次手势里不变，别在每个滚轮事件上读布局
    liveHudOrigin = canvasFlowPaneRect()
  }
  document.documentElement.classList.add('canvas-is-interacting')
}

let paneEl: HTMLElement | null = null
function canvasTransformPane() {
  if (paneEl?.isConnected)
    return paneEl
  paneEl = document.querySelector('.canvas-flow .vue-flow__transformationpane') as HTMLElement | null
  return paneEl
}

function paintLiveCursorLayer(vp: CanvasLiveViewport) {
  const el = liveCursorLayer.value
  if (!el)
    return
  const zoom = vp.zoom || 1
  el.style.transformOrigin = '0 0'
  el.style.transform = canvasPaneTransform({ x: vp.x, y: vp.y, zoom })
  const inv = 1 / zoom
  for (const node of el.children) {
    const item = node as HTMLElement
    const x = item.dataset.x
    const y = item.dataset.y
    if (x == null || y == null)
      continue
    item.style.transformOrigin = '0 0'
    item.style.transform = `translate(${x}px, ${y}px) scale(${inv})`
  }
}

function paintLiveViewport(shown: CanvasLiveViewport) {
  applyCanvasPaneTransform(canvasTransformPane(), shown)
  paintLiveCursorLayer(shown)
  publishCanvasEdgeCamera(shown, true)
  paintCanvasEdgeCamera()
  if (!liveHudStart)
    return
  applyCanvasLiveHud(
    liveHudRef.value,
    canvasLiveHudTransform(liveHudStart, shown, liveHudOrigin),
    true,
  )
}

/**
 * 视口外卡片用 content-visibility 跳过绘制，组件不卸载。
 * 拖动过程中不改样式。停稳后用格子表查出这一屏要画的，再分批写上。
 * 卡片位置没变就不重建格子表，同一屏也不重复决定。
 */
type CullLayout = {
  stamp: string
  index: CanvasSpatialIndex
  boxes: ReturnType<typeof canvasAbsBoxes>
  sizes: Map<string, { w: number, h: number }>
  nodeById: Map<string, CanvasFlowNode>
}
type CullJob = {
  key: string
  plan: CanvasCullPlan
  rect: CanvasCullRect
  shownNodes: Set<string>
  sizes: Map<string, { w: number, h: number }>
  applied: boolean
}
let layoutCache: CullLayout | null = null
let cullJob: CullJob | null = null
let cullElements: { stamp: string, nodes: HTMLElement[], edges: SVGElement[] } | null = null
let cullPrepared: CanvasCullRect | null = null
let cullTimer = 0
let cullPump = 0
let settleFrame = 0
let nodeDragging = false
let collabSendCursor: (x: number, y: number) => void = () => {}
let collabSendNodes: (items: { id: string, x: number, y: number }[]) => void = () => {}
const localDragIds = new Set<string>()
let liveCursorAt = 0
const liveCursorLayer = ref<HTMLElement | null>(null)

function mixStamp(hash: number, value: number) {
  return Math.imul(hash ^ value, 16777619)
}

function mixStampId(hash: number, id: string) {
  for (let i = 0; i < id.length; i++)
    hash = mixStamp(hash, id.charCodeAt(i))
  return mixStamp(hash, 31)
}

function pinIds() {
  return [
    gridSplitNodeId.value,
    cropNodeId.value,
    eraseNodeId.value,
    mattingNodeId.value,
    viralNodeId.value,
    extendStripNodeId.value,
    clipStripNodeId.value,
    splitStripNodeId.value,
    lightNodeId.value,
    angleNodeId.value,
    pending.value?.nodeId || '',
  ]
}

function layoutStamp() {
  let hash = mixStamp(2166136261, nodes.value.length)
  for (const node of nodes.value) {
    const size = nodeSize(node)
    hash = mixStampId(hash, node.id)
    hash = mixStamp(hash, Math.round(node.position.x))
    hash = mixStamp(hash, Math.round(node.position.y))
    hash = mixStamp(hash, Math.round(size.w))
    hash = mixStamp(hash, Math.round(size.h))
    hash = mixStamp(hash, node.hidden ? 1 : 2)
    hash = mixStampId(hash, node.parentNode || '')
  }
  for (const id of pinIds())
    hash = mixStampId(hash, id)
  return (hash >>> 0).toString(36)
}

function ensureLayout() {
  const stamp = layoutStamp()
  if (layoutCache?.stamp === stamp)
    return layoutCache
  const pins = new Set(pinIds().filter(Boolean))
  const nodeById = new Map<string, CanvasFlowNode>()
  const inputs: CanvasCullInput[] = []
  for (const node of nodes.value) {
    nodeById.set(node.id, node)
    const size = nodeSize(node)
    inputs.push({
      id: node.id,
      parentId: node.parentNode,
      x: node.position.x,
      y: node.position.y,
      w: size.w,
      h: size.h,
      pin: pins.has(node.id),
      skip: Boolean(node.hidden),
    })
  }
  const boxes = canvasAbsBoxes(inputs)
  // 连线由 CanvasEdgeLayer 做可见性判断。这里只索引和裁剪节点 DOM。
  layoutCache = {
    stamp,
    index: buildCanvasSpatialIndex(boxes, []),
    boxes,
    sizes: new Map(boxes.map(box => [box.id, { w: box.w, h: box.h }])),
    nodeById,
  }
  cullJob = null
  cullElements = null
  return layoutCache
}

function scheduleCullPump() {
  if (cullPump || typeof window === 'undefined')
    return
  cullPump = requestAnimationFrame(() => {
    cullPump = 0
    if (liveHudStart || nodeDragging)
      return
    if (revealCull(committedViewport.value) === 'partial')
      return
    fullCull(committedViewport.value)
  })
}

function cullViewSize() {
  return {
    width: dimensions.value.width || 0,
    height: dimensions.value.height || 0,
  }
}

function rectKey(rect: CanvasCullRect) {
  return `${Math.round(rect.left)}:${Math.round(rect.top)}:${Math.round(rect.right)}:${Math.round(rect.bottom)}`
}

/** 同一布局、同一屏只决定一次。分批写样式时不再扫全部卡片 */
function ensureCullJob(vp: CanvasLiveViewport) {
  const view = cullViewSize()
  if (view.width < 10 || view.height < 10)
    return null
  const layout = ensureLayout()
  const margin = Math.max(view.width, view.height) * CANVAS_CULL_MARGIN_SCREENS
  const rect = canvasFlowViewRect(vp, view, margin)
  const key = `${layout.stamp}|${rectKey(rect)}`
  if (cullJob?.key === key)
    return cullJob
  if (nodes.value.length < CANVAS_CULL_MIN_NODES) {
    cullJob = {
      key,
      plan: { hiddenNodes: new Set(), hiddenEdges: new Set() },
      rect,
      shownNodes: new Set(nodes.value.map((node: { id: string }) => node.id)),
      sizes: layout.sizes,
      applied: false,
    }
    return cullJob
  }
  const built = canvasCullFromIndex(layout.index, vp, view, margin)
  const shownNodes = new Set<string>()
  for (const box of layout.boxes) {
    if (!built.plan.hiddenNodes.has(box.id))
      shownNodes.add(box.id)
  }
  cullJob = {
    key,
    plan: built.plan,
    rect: built.rect,
    shownNodes,
    sizes: layout.sizes,
    applied: false,
  }
  return cullJob
}

function elementsFor(root: ParentNode, stamp: string): CanvasCullElements | undefined {
  const expect = layoutCache?.stamp === stamp ? layoutCache.boxes.length : 0
  const first = cullElements?.nodes[0]
  const ready = Boolean(cullElements && cullElements.stamp === stamp && first?.isConnected && cullElements.nodes.length >= expect)
  if (!ready) {
    const nodes = [...root.querySelectorAll<HTMLElement>('.vue-flow__node')]
    const edges: SVGElement[] = []
    if (nodes.length >= expect)
      cullElements = { stamp, nodes, edges }
    else
      cullElements = null
    if (!nodes.length)
      return undefined
    return { nodes, edges }
  }
  return cullElements || undefined
}

function revealCull(vp: CanvasLiveViewport) {
  if (nodeDragging)
    return 'skip' as const
  const view = cullViewSize()
  if (view.width < 10 || view.height < 10)
    return 'skip' as const
  if (cullPrepared && !canvasCullNeedsReveal(cullPrepared, vp, view, CANVAS_CULL_REVEAL_PAD))
    return 'done' as const
  const job = ensureCullJob(vp)
  const root = document.querySelector('.canvas-flow')
  if (!job || !root)
    return 'skip' as const
  const els = layoutCache ? elementsFor(root, layoutCache.stamp) : undefined
  if (layoutCache && !cullElements) {
    scheduleCullPump()
    return 'partial' as const
  }
  const status = revealCanvasCullDom(
    root,
    job.shownNodes,
    new Set<string>(),
    CANVAS_CULL_FRAME_BUDGET,
    els,
  )
  if (status === 'partial') {
    scheduleCullPump()
    return 'partial' as const
  }
  cullPrepared = job.rect
  return 'done' as const
}

function fullCull(vp: CanvasLiveViewport) {
  if (liveHudStart || nodeDragging)
    return 'skip' as const
  const job = ensureCullJob(vp)
  const root = document.querySelector('.canvas-flow')
  if (!job || !root)
    return 'skip' as const
  if (job.applied)
    return 'done' as const
  const els = layoutCache ? elementsFor(root, layoutCache.stamp) : undefined
  if (layoutCache && !cullElements) {
    scheduleCullPump()
    return 'partial' as const
  }
  const status = applyCanvasCullDom(
    root,
    job.plan,
    job.sizes,
    CANVAS_CULL_FRAME_BUDGET,
    els,
  )
  if (status === 'partial') {
    scheduleCullPump()
    return 'partial' as const
  }
  if (status !== 'done') {
    cullElements = null
    return 'skip' as const
  }
  job.applied = true
  cullPrepared = job.rect
  return 'done' as const
}

function scheduleFullCull() {
  if (typeof window === 'undefined')
    return
  window.clearTimeout(cullTimer)
  cullTimer = window.setTimeout(() => {
    cullTimer = 0
    if (liveHudStart || nodeDragging) {
      scheduleFullCull()
      return
    }
    fullCull(committedViewport.value)
  }, 240)
}

watch(() => nodes.value.length, () => {
  scheduleFullCull()
})

watch(() => [dimensions.value.width, dimensions.value.height] as const, () => {
  if ((dimensions.value.width || 0) < 10 || (dimensions.value.height || 0) < 10)
    return
  scheduleFullCull()
})

type DragPan = {
  pointerId: number
  x: number
  y: number
  origin: CanvasLiveViewport
  shown: CanvasLiveViewport
}
let dragPan: DragPan | null = null

function dragPanBlocked(event: PointerEvent) {
  if (canvasLocked.value || canvasMarkPick.value.open)
    return true
  if (event.button === 0) {
    if (!isPanning.value)
      return true
  }
  else if (event.button !== 1) {
    return true
  }
  const el = event.target instanceof Element ? event.target : null
  if (!el?.closest('.canvas-flow'))
    return true
  if (el.closest('button, a, input, textarea, select, .nowheel, .vue-flow__handle, .canvas-tools, .canvas-minimap'))
    return true
  return false
}

function stopWheelPanMotion() {
  if (wheelPanRaf) {
    cancelAnimationFrame(wheelPanRaf)
    wheelPanRaf = 0
  }
  wheelPanTarget = null
  wheelPanShown = null
  wheelPanLastTs = 0
}

function onDragPanDown(event: PointerEvent) {
  if (dragPan || dragPanBlocked(event))
    return
  event.preventDefault()
  event.stopPropagation()
  if (liveHudWheelIdle) {
    window.clearTimeout(liveHudWheelIdle)
    liveHudWheelIdle = 0
  }
  const origin = copyCanvasLiveViewport(wheelPanShown || viewport.value)
  stopWheelPanMotion()
  beginLiveViewport()
  dragPan = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    origin,
    shown: origin,
  }
}

function onDragPanMove(event: PointerEvent) {
  if (!dragPan || event.pointerId !== dragPan.pointerId)
    return
  const shown = {
    x: dragPan.origin.x + event.clientX - dragPan.x,
    y: dragPan.origin.y + event.clientY - dragPan.y,
    zoom: dragPan.origin.zoom || 1,
  }
  dragPan.shown = shown
  paintLiveViewport(shown)
}

function finishDragPan(event?: PointerEvent) {
  if (!dragPan)
    return
  if (event && event.pointerId !== dragPan.pointerId)
    return
  const shown = dragPan.shown
  dragPan = null
  setViewport({ x: shown.x, y: shown.y, zoom: shown.zoom || 1 })
  endLiveViewport()
}

const marqueeEl = ref<HTMLElement | null>(null)
let marqueeAteClick = false
type MarqueeDrag = {
  pointerId: number
  anchorLeft: number
  anchorTop: number
  left: number
  top: number
  width: number
  height: number
  moved: boolean
}
let marqueeDrag: MarqueeDrag | null = null

function marqueeBlocked(event: PointerEvent) {
  if (canvasLocked.value || practiceLocked.value || canvasMarkPick.value.open || isPanning.value)
    return true
  if (event.button !== 0)
    return true
  const el = event.target instanceof Element ? event.target : null
  if (!el?.closest('.canvas-flow'))
    return true
  if (el.closest('button, a, input, textarea, select, .nowheel, .vue-flow__handle, .vue-flow__node, .vue-flow__edge, .vue-flow__nodesselection, .canvas-tools, .canvas-minimap, .canvas-sel-layer'))
    return true
  return false
}

function paintMarquee(box: { left: number, top: number, width: number, height: number }) {
  const el = marqueeEl.value
  if (!el)
    return
  el.style.display = 'block'
  el.style.transform = `translate3d(${box.left}px, ${box.top}px, 0)`
  el.style.width = `${box.width}px`
  el.style.height = `${box.height}px`
}

function hideMarquee() {
  const el = marqueeEl.value
  if (!el)
    return
  el.style.display = 'none'
}

function onMarqueeDown(event: PointerEvent) {
  if (dragPan || marqueeDrag || marqueeBlocked(event))
    return
  const host = marqueeEl.value?.parentElement
  if (!host)
    return
  event.preventDefault()
  event.stopPropagation()
  const rect = host.getBoundingClientRect()
  const left = event.clientX - rect.left
  const top = event.clientY - rect.top
  marqueeDrag = {
    pointerId: event.pointerId,
    anchorLeft: left,
    anchorTop: top,
    left,
    top,
    width: 0,
    height: 0,
    moved: false,
  }
}

function onMarqueeMove(event: PointerEvent) {
  const drag = marqueeDrag
  if (!drag || event.pointerId !== drag.pointerId)
    return
  const host = marqueeEl.value?.parentElement
  if (!host)
    return
  const rect = host.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top
  drag.left = Math.min(drag.anchorLeft, x)
  drag.top = Math.min(drag.anchorTop, y)
  drag.width = Math.abs(x - drag.anchorLeft)
  drag.height = Math.abs(y - drag.anchorTop)
  if (drag.width > 3 || drag.height > 3)
    drag.moved = true
  if (drag.moved)
    paintMarquee(drag)
}

/** 框选松手只在视口格子里找卡片，不再把整张画布逐张测一遍 */
function marqueePool(area: { x: number, y: number, width: number, height: number }) {
  if (nodes.value.length < CANVAS_CULL_MIN_NODES)
    return undefined
  const layout = ensureLayout()
  const hits = queryCanvasSpatialNodes(layout.index, {
    left: area.x,
    top: area.y,
    right: area.x + area.width,
    bottom: area.y + area.height,
  })
  const pool: CanvasFlowNode[] = []
  for (const hit of hits) {
    const node = layout.nodeById.get(hit.id)
    if (node && !node.hidden)
      pool.push(node)
  }
  return pool
}

function finishMarquee(event?: PointerEvent, commit = true) {
  const drag = marqueeDrag
  if (!drag)
    return
  if (event && event.pointerId !== drag.pointerId)
    return
  marqueeDrag = null
  hideMarquee()
  if (!commit || !drag.moved) {
    if (commit && !drag.moved)
      removeSelectedElements()
    return
  }
  marqueeAteClick = true
  const host = marqueeEl.value?.parentElement
  if (!host)
    return
  const rect = host.getBoundingClientRect()
  const x1 = rect.left + drag.left
  const y1 = rect.top + drag.top
  const x2 = x1 + drag.width
  const y2 = y1 + drag.height
  const a = screenToFlowCoordinate({ x: x1, y: y1 })
  const b = screenToFlowCoordinate({ x: x2, y: y2 })
  const area = {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  }
  const hits = getIntersectingNodes(area, true, marqueePool(area) as Parameters<typeof getIntersectingNodes>[2]).filter(node => !node.hidden)
  requestAnimationFrame(() => {
    addSelectedNodes(hits)
  })
}

function onMarqueeClick(event: MouseEvent) {
  if (!marqueeAteClick)
    return
  marqueeAteClick = false
  event.preventDefault()
  event.stopPropagation()
}

function selectionGapHit(event: PointerEvent) {
  if (barMode.value !== 'pick')
    return false
  const box = overlay.value
  if (!box)
    return false
  const x = event.clientX
  const y = event.clientY
  if (x < box.left || y < box.top || x > box.left + box.width || y > box.top + box.height)
    return false
  const el = event.target instanceof Element ? event.target : null
  if (!el?.closest('.canvas-flow'))
    return false
  if (el.closest('button, a, input, textarea, select, .nowheel, .vue-flow__handle, .vue-flow__node, .canvas-selbar, .canvas-tools, .canvas-minimap'))
    return false
  return true
}

type SelGapDrag = {
  pointerId: number
  x: number
  y: number
  zoom: number
  origins: { id: string, x: number, y: number }[]
  moved: boolean
}
let selGapDrag: SelGapDrag | null = null

function onSelGapDown(event: PointerEvent) {
  if (event.button !== 0 || selGapDrag || dragPan || canvasLocked.value || practiceLocked.value)
    return false
  if (!selectionGapHit(event))
    return false
  const selectedIds = new Set(nodes.value.filter(node => node.selected).map(node => node.id))
  const origins = nodes.value.flatMap((node) => {
    if (!node.selected || nodeLocked(node))
      return []
    if (node.parentNode && selectedIds.has(node.parentNode))
      return []
    return [{ id: node.id, x: node.position.x, y: node.position.y }]
  })
  if (!origins.length)
    return false
  event.preventDefault()
  event.stopPropagation()
  nodeDragging = true
  selGapDrag = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    zoom: viewport.value.zoom || 1,
    origins,
    moved: false,
  }
  document.documentElement.classList.add('canvas-sel-dragging')
  document.documentElement.classList.remove('canvas-sel-gap')
  return true
}

function onSelGapMove(event: PointerEvent) {
  const drag = selGapDrag
  if (!drag || event.pointerId !== drag.pointerId)
    return
  const dx = (event.clientX - drag.x) / drag.zoom
  const dy = (event.clientY - drag.y) / drag.zoom
  if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 3)
    return
  drag.moved = true
  for (const origin of drag.origins)
    updateNode(origin.id, { position: { x: origin.x + dx, y: origin.y + dy } })
}

function finishSelGap(event?: PointerEvent) {
  const drag = selGapDrag
  if (!drag)
    return
  if (event && event.pointerId !== drag.pointerId)
    return
  selGapDrag = null
  document.documentElement.classList.remove('canvas-sel-dragging')
  nodeDragging = false
  if (!drag.moved)
    return
  refreshCanvasNodeView()
  scheduleFullCull()
  pushHistory()
}

function syncSelectionGapCursor(event: PointerEvent) {
  document.documentElement.classList.toggle('canvas-sel-gap', !selGapDrag && selectionGapHit(event))
}

// 触屏只在空白处单指平移，节点单指拖动仍由 Vue Flow 接管。
// 双指从节点上起手也能缩放。让 touchend 到达原节点，以便结束已有的拖动。
let touchPan: ReturnType<typeof startCanvasTouch> | null = null
let touchShown: CanvasLiveViewport | null = null
let touchFrame = 0

function rebaseTouch(fingers: TouchList) {
  touchPan = startCanvasTouch(
    fingers,
    liveHudStart ? liveHudOrigin : canvasFlowPaneRect(),
    touchShown || wheelPanShown || viewport.value,
  )
}

function onCanvasTouchStart(event: TouchEvent) {
  if (dragPan || marqueeDrag || canvasMarkPick.value.open)
    return
  const fingers = event.touches
  if (!touchPan) {
    for (const finger of Array.from(fingers)) {
      const el = finger.target
      if (!(el instanceof Element) || !el.closest('.canvas-flow') || el.closest('button, a, input, textarea, select, [contenteditable="true"], .vue-flow__handle, .nodrag, .cnode__resize'))
        return
      if (fingers.length === 1 && !isPanning.value && !canvasLocked.value && el.closest('.vue-flow__node, .vue-flow__nodesselection'))
        return
    }
  }
  rebaseTouch(fingers)
  if (fingers.length > 1)
    event.preventDefault()
  event.stopPropagation()
}

function onCanvasTouchMove(event: TouchEvent) {
  if (!touchPan || !event.touches.length)
    return
  event.preventDefault()
  event.stopPropagation()
  const next = touchPan(event.touches)
  if (!touchShown) {
    if (event.touches.length === 1 && Math.hypot(next.x - viewport.value.x, next.y - viewport.value.y) < 4)
      return
    practiceCamera.cancel()
    window.clearTimeout(liveHudWheelIdle)
    liveHudWheelIdle = 0
    stopWheelPanMotion()
    beginLiveViewport()
  }
  touchShown = next
  if (!touchFrame) {
    touchFrame = requestAnimationFrame(() => {
      touchFrame = 0
      if (touchShown)
        paintLiveViewport(touchShown)
    })
  }
}

function finishCanvasTouch(event?: TouchEvent) {
  if (!touchPan)
    return
  if (event?.touches.length) {
    rebaseTouch(event.touches)
    return
  }
  touchPan = null
  if (touchFrame) {
    cancelAnimationFrame(touchFrame)
    touchFrame = 0
  }
  if (touchShown) {
    setViewport(touchShown)
    touchShown = null
    endLiveViewport()
  }
}

function onCanvasPointerDown(event: PointerEvent) {
  if (event.pointerType === 'touch' || touchPan)
    return
  if ((event.target as HTMLElement)?.closest?.('.cut-dock'))
    return
  onDragPanDown(event)
  if (dragPan)
    return
  if (onSelGapDown(event))
    return
  onMarqueeDown(event)
}

function publishLiveCursor(event: PointerEvent) {
  if (!event.isPrimary)
    return
  const now = performance.now()
  if (now - liveCursorAt < 40)
    return
  const el = event.target
  if (!(el instanceof Element) || !el.closest('.canvas-workspace'))
    return
  liveCursorAt = now
  const live = dragPan?.shown || wheelPanShown || viewport.value
  const pane = canvasFlowPaneRect()
  const zoom = live.zoom || 1
  collabSendCursor((event.clientX - pane.left - live.x) / zoom, (event.clientY - pane.top - live.y) / zoom)
}

function onCanvasPointerMove(event: PointerEvent) {
  if (event.pointerType === 'touch') {
    if (nodeDragging && !touchPan)
      publishLiveCursor(event)
    return
  }
  onDragPanMove(event)
  onMarqueeMove(event)
  onSelGapMove(event)
  syncSelectionGapCursor(event)
  publishLiveCursor(event)
}

function onCanvasPointerUp(event: PointerEvent) {
  if (event.pointerType === 'touch')
    return
  finishDragPan(event)
  finishMarquee(event, true)
  finishSelGap(event)
  syncSelectionGapCursor(event)
}

function onCanvasPointerCancel(event: PointerEvent) {
  finishDragPan(event)
  finishMarquee(event, false)
  finishSelGap(event)
  document.documentElement.classList.remove('canvas-sel-gap')
}

function tickWheelPan(now: number) {
  if (!wheelPanShown || !wheelPanTarget)
    return
  const dt = wheelPanLastTs ? Math.min(32, now - wheelPanLastTs) : 16
  wheelPanLastTs = now
  wheelPanShown = canvasWheelPanFollow(wheelPanShown, wheelPanTarget, dt, wheelPanHalfLife)
  paintLiveViewport(wheelPanShown)
  if (canvasViewportSettled(wheelPanShown, wheelPanTarget)) {
    wheelPanRaf = 0
    return
  }
  wheelPanRaf = requestAnimationFrame(tickWheelPan)
}

function commitWheelPan() {
  if (wheelPanRaf) {
    cancelAnimationFrame(wheelPanRaf)
    wheelPanRaf = 0
  }
  const next = wheelPanTarget || wheelPanShown
  wheelPanTarget = null
  wheelPanShown = null
  wheelPanLastTs = 0
  if (!next)
    return
  applyCanvasPaneTransform(canvasTransformPane(), next)
  paintLiveCursorLayer(next)
  setViewport({ x: next.x, y: next.y, zoom: next.zoom || 1 })
}

function pulseLiveViewport() {
  practiceCamera.cancel()
  beginLiveViewport()
  window.clearTimeout(liveHudWheelIdle)
  liveHudWheelIdle = window.setTimeout(() => {
    liveHudWheelIdle = 0
    endLiveViewport()
  }, CANVAS_WHEEL_IDLE_MS)
}

function endLiveViewport() {
  if (liveHudWheelIdle) {
    window.clearTimeout(liveHudWheelIdle)
    liveHudWheelIdle = 0
  }
  commitWheelPan()
  liveHudStart = null
  const settled = copyCanvasLiveViewport(viewport.value)
  if (!sameCanvasLiveViewport(committedViewport.value, settled))
    committedViewport.value = settled
  applyCanvasLiveHud(liveHudRef.value, '', false)
  publishCanvasEdgeCamera(viewport.value, false)
  paintCanvasEdgeCamera()
  scheduleSettleViewport()
}

/** 松手后先让这一帧画完，再揭开卡片和连线，避免和视口提交叠在同一次点击里 */
function scheduleSettleViewport() {
  if (typeof window === 'undefined')
    return
  if (settleFrame)
    cancelAnimationFrame(settleFrame)
  settleFrame = requestAnimationFrame(() => {
    settleFrame = requestAnimationFrame(() => {
      settleFrame = 0
      if (liveHudStart || dragPan || marqueeDrag) {
        scheduleSettleViewport()
        return
      }
      document.documentElement.classList.remove('canvas-is-interacting')
      const next = copyCanvasLiveViewport(viewport.value)
      if (!sameCanvasLiveViewport(committedViewport.value, next))
        committedViewport.value = next
      refreshCanvasNodeView()
      scheduleCullPump()
    })
  })
}

function onFlowMoveStart() {
  practiceCamera.cancel()
  beginLiveViewport()
}

function onFlowMoveEnd() {
  endLiveViewport()
}

watch(
  () => [viewport.value.x, viewport.value.y, viewport.value.zoom] as const,
  (next) => {
    const live = { x: next[0], y: next[1], zoom: next[2] || 1 }
    if (liveHudStart) {
      applyCanvasLiveHud(
        liveHudRef.value,
        canvasLiveHudTransform(liveHudStart, live, liveHudOrigin),
        true,
      )
      publishCanvasEdgeCamera(live, true)
      paintCanvasEdgeCamera()
      return
    }
    publishCanvasEdgeCamera(live, false)
    paintCanvasEdgeCamera()
    if (!sameCanvasLiveViewport(committedViewport.value, live)) {
      committedViewport.value = live
      revealCull(live)
      scheduleFullCull()
    }
  },
)

function selectedNodeBox() {
  const node = selected.value
  if (!node)
    return null
  return nodesBounds([node], nodes.value)
}

/** 悬浮条锚点：按源节点 id 取画布盒，取消选中后条还跟着它 */
function nodeBoxById(nodeId: string) {
  const node = nodeId ? findNode(nodeId) as CanvasFlowNode | undefined : undefined
  if (!node)
    return null
  return nodesBounds([node], nodes.value)
}

const SNAP_GRID: [number, number] = [22, 22]

const defaultEdgeOptions = {
  type: 'easytv',
  animated: false,
}
// 保留 Vue Flow 的连接管理，跳过其 SVG 边的端点测量、坐标回写和绘制。
const flowEdgeOptions = { ...defaultEdgeOptions, hidden: true }

function clampMenu(x: number, y: number, width = 248, height = 460) {
  return canvasClampMenu(x, y, width, height)
}

function openMenu(event: MouseEvent, extra: Partial<typeof menu.value> = {}) {
  toolMenu.value = false
  paneMenu.value = null
  const flow = screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  const pos = clampMenu(event.clientX + 8, event.clientY + 8)
  menu.value = {
    x: pos.x,
    y: pos.y,
    flowX: flow.x,
    flowY: flow.y,
    variant: extra?.variant ?? 'add',
    source: extra?.source ?? null,
    target: extra?.target ?? null,
    sourceHandle: extra?.sourceHandle ?? null,
    targetHandle: extra?.targetHandle ?? null,
  }
}

function openMenuAtAdd(event?: MouseEvent) {
  // 工具轨的加号：菜单本身是「加节点 / 上传」的入口，跟练期间不开（面板照旧可见，只是点了会被拦）
  if (practiceBlocked())
    return
  toolMenu.value = false
  showHelp.value = false
  paneMenu.value = null
  if (menu.value?.fromAdd) {
    menu.value = null
    return
  }
  const btn = (event?.currentTarget as HTMLElement | undefined)?.getBoundingClientRect()
    ?? document.querySelector('.canvas-tools__add')?.getBoundingClientRect()
  if (!btn) {
    const x = window.innerWidth / 2
    const y = window.innerHeight / 2
    const flow = screenToFlowCoordinate({ x, y })
    const pos = clampMenu(x - 80, y - 80)
    menu.value = {
      x: pos.x,
      y: pos.y,
      flowX: flow.x,
      flowY: flow.y,
      variant: 'add',
    }
    return
  }
  const width = 248
  const x = Math.max(12, Math.min(btn.right + 20, window.innerWidth - width - 12))
  const y = Math.max(12, Math.min(btn.top - 8, window.innerHeight - 390))
  const flow = screenToFlowCoordinate({
    x: btn.right + 80,
    y: btn.top + btn.height / 2,
  })
  menu.value = {
    x,
    y,
    flowX: flow.x,
    flowY: flow.y,
    variant: 'add',
    fromAdd: true,
  }
}

function toggleHelp() {
  showHelp.value = !showHelp.value
  zoomMenu.value = false
  if (showHelp.value)
    menu.value = null
}

function closeAtlas() {
  atlasOpen.value = false
  browsingNodeId.value = ''
}

function openFind() {
  if (practiceLocked.value || props.readonly)
    return
  dismissMenus()
  workflowPanelOpen.value = false
  matrixPanelOpen.value = false
  runQueueOpen.value = false
  atlasOpen.value = true
  void nextTick(() => atlasPanel.value?.focusSearch())
}

function findStep(delta: number) {
  if (practiceLocked.value || props.readonly)
    return
  if (atlasPanel.value) {
    atlasPanel.value.step(delta)
    return
  }
  const hits = matchingNodes(findItems.value, findQuery.value)
  const hit = hits[stepFindableIndex(hits, selectedId.value || selectedGroup.value?.id, delta)]
  if (hit)
    locateNode(hit.id)
  else
    openFind()
}

function nudgeSelection(key: string, shift: boolean, repeat: boolean) {
  if (props.readonly || canvasLocked.value || practiceBlocked())
    return
  const list = selectedNodes.value.filter(item => !nodeLocked(item))
  if (!list.length)
    return
  const cell = SNAP_GRID[0]
  const step = snapOn.value ? (shift ? cell * 4 : cell) : (shift ? 10 : 1)
  const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0
  const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0
  if (!dx && !dy)
    return
  nudgeFlowNodes(list, nodes.value, dx, dy)
  if (!repeat)
    pushHistory()
}

function isTyping(event: KeyboardEvent) {
  return Boolean((event.target as HTMLElement | null)?.closest('input, textarea, [contenteditable="true"]'))
}

const emit = defineEmits<{
  change: []
  /** 顶部「历史」按钮：由页面打开版本历史面板 */
  history: []
  /** 节点右键「批注」：由页面打开批注面板并定位到该节点 */
  comment: [nodeId: string]
  /** 节点右键「问助手」：由页面打开对话栏并切到结合画布 */
  assist: [nodeId: string]
  'chat-task': [task: GenerationTask]
  /** 打开 3D 导演台独立页 */
  'open-director': [nodeId: string]
  /** 对话附件模式：资产选择器选中的资产交给对话区（输入框上方缩略图） */
  'chat-assets': [assets: Asset[]]
  /** 空画布点了技能起步卡：由页面打开右侧抽屉配置生成，不落节点 */
  'skill-start': [skill: CanvasStartSkill]
  /** 对话栏选风格：风格库点中后交给页面写回对话 */
  'chat-style': [style: Style | null]
  /** 别人把这张画布存上了。页面在自己没有未保存改动时悄悄载入 */
  'peer-saved': [version: number]
}>()

const {
  historySnaps,
  historyIndex,
  canUndo,
  canRedo,
  gate,
  pushHistory,
  notifyChange,
  restoreHistory,
  undo,
  redo,
  resetHistory,
  rebaseHistory,
  snapshot: historySnapshot,
  suspended,
} = useCanvasHistory({
  nodes: nodes as { value: unknown },
  edges: edges as { value: unknown },
  emitChange: () => emit('change'),
})

provide('assetUploadCanvasId', () => props.canvasId)
provide(CANVAS_CHANGE_KEY, { change: notifyChange, commit: pushHistory })
const renameTargetId = ref('')
provide(CANVAS_RENAME_KEY, renameTargetId)

const { teamId: workspaceTeamId } = useWorkspace()
const mediaNames = useCanvasMediaNames(nodes, () => props.canvasId, () => workspaceTeamId.value, () => !props.readonly && !canvasLocked.value)

const {
  canPaste,
  duplicateSelected,
  copySelected,
  pasteClip,
  pasteEnvelope,
} = useCanvasClipboard({
  nodes,
  edges,
  counts,
  addNodes: list => addNodes(list as any),
  addEdges: edge => addEdges(edge as any),
  defaultEdgeOptions,
  pushHistory,
  paneMenu,
  canvasId: () => props.canvasId,
  teamId: () => workspaceTeamId.value,
  notify,
  t: tx,
})

/**
 * 原生 paste 事件：readText 权限被拒时，Ctrl+V 仍会带着 clipboardData 到这里。
 * 只在画布获得焦点（没在输入框里）且弹层没开时处理；同一份信封由 pasteEnvelope 按 at 去重，keydown 路径不会再贴一次。
 * 没有信封时再看系统剪贴板里的图片 / 视频 / 音频文件。
 */
function onWindowPaste(event: ClipboardEvent) {
  const target = event.target as HTMLElement | null
  // 先让输入框里的粘贴归输入框（画布名、节点里的输入）：它们本来就不进画布，别拿只读提示去打断
  if (target?.closest('input, textarea, [contenteditable="true"]'))
    return
  // ⌘V 的原生粘贴走的是浏览器默认行为，不经过 dispatchCanvasShortcut：
  // 快捷键闸拦不住它，而信封可能是进跟练之前复制的（会建节点、还会走网络导入素材）
  if (props.readonly || practiceBlocked())
    return
  if (smartEditOpen.value || markOpen.value || cropOpen.value || eraseOpen.value || outpaintOpen.value || flipOpen.value)
    return
  const envelope = parseClipEnvelope(event.clipboardData?.getData('text/plain'))
  if (envelope) {
    event.preventDefault()
    void pasteEnvelope(envelope)
    return
  }
  const files = canvasMediaFilesFromDataTransfer(event.clipboardData)
  if (!files.length)
    return
  event.preventDefault()
  void placeDroppedFiles(files)
}

const dropBusy = ref(false)

function onCanvasDragOver(event: DragEvent) {
  if (!event.dataTransfer?.types?.includes('Files'))
    return
  event.preventDefault()
  event.dataTransfer.dropEffect = (props.readonly || practiceLocked.value) ? 'none' : 'copy'
}

function onCanvasDrop(event: DragEvent) {
  if (props.readonly || practiceBlocked())
    return
  if (!event.dataTransfer?.types?.includes('Files'))
    return
  event.preventDefault()
  const files = canvasMediaFilesFromDataTransfer(event.dataTransfer)
  if (!files.length) {
    notify(t('canvas.drop.none'), 'error')
    return
  }
  const at = screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  void placeDroppedFiles(files, at)
}

async function placeDroppedFiles(files: File[], at?: { x: number, y: number }) {
  if (!files.length || dropBusy.value)
    return
  if (!canEditCanvas('放入'))
    return
  dropBusy.value = true
  const origin = at ?? centerFlowPoint()
  let placed = 0
  try {
    for (const [index, file] of files.entries()) {
      const res = await canvasSource.upload(file)
      if (!res?.success || !res.data) {
        notify(res?.message || t('上传失败'), 'error')
        continue
      }
      const id = addAssetNodeAt(res.data, origin.x + index * 40, origin.y + index * 40)
      if (id)
        placed += 1
    }
    if (placed)
      notify(t('canvas.drop.ok'))
  }
  finally {
    dropBusy.value = false
  }
}

const {
  relabelGroups,
  groupSelected,
  ungroupSelected,
  setGroupKidsVisible,
  toggleGroupCollapse,
  onBarColor,
  scaleTextNode,
  setGroupLayout,
} = useCanvasGroups({
  nodes,
  selectedNodes,
  selectedGroup,
  selected,
  barMode,
  groupCount,
  addNodes: node => addNodes(node),
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  addSelectedNodes: list => addSelectedNodes(list as any),
  updateNode,
  updateNodeData,
  pushHistory,
  t: (key, params) => String(params ? t(key, params) : t(key)),
  onGrouped: id => { renameTargetId.value = id },
})

const {
  isSourceAssetNode,
  connectedTextPrompt,
  syncConnectedPrompt,
  followConnectedText,
  detachLinkedRef,
  linkNodes,
  isValidConnection,
  connectSelected,
} = useCanvasConnect({
  nodes,
  edges,
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  updateNodeData,
  addEdges: edge => addEdges(edge as any),
  defaultEdgeOptions,
  pushHistory,
  nodePlainText: n => laterText.nodePlainText(n),
  onPromptAppended: () => notify(t('已把上游文本追加到提示词末尾，Ctrl+Z 可撤销')),
})
laterConnect.syncConnectedPrompt = syncConnectedPrompt
laterConnect.followConnectedText = followConnectedText

const {
  nextId,
  nextInsertOrigin,
  addNode,
  addNodeAtCenter,
  addEmptyStart,
  insertTextNode,
  insertImageNodes: placeImageNodes,
  insertAudioNodes: placeAudioNodes,
  insertVideoNodes: placeVideoNodes,
  applyMediaNodeSize,
  addAssetNodeAt,
  addAssetNodeAtCenter,
} = useCanvasAddNode({
  nodes,
  counts,
  menu,
  addInto,
  canvasLocked,
  readonly: () => props.readonly,
  // 箭头里读 practiceLocked：它声明在 useCanvasAddNode 之后，直接取值会踩 TDZ；
  // addEmptyStart 只在点击时调用，那时早已初始化
  practiceLocked: () => practiceLocked.value,
  t: key => String(t(key)),
  addNodes: node => addNodes(node),
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  addSelectedNodes: list => addSelectedNodes(list as any),
  updateNode,
  updateNodeData,
  updateNodeInternals,
  pushHistory,
  centerFlowPoint,
})

const briefPlaced: { id: string, group: string }[] = []

function resetBriefPlaced() {
  briefPlaced.length = 0
}

function rememberBriefPlaced(ids: string[], items: { group?: string }[]) {
  items.forEach((item, index) => {
    const id = ids[index]
    if (id && item.group)
      briefPlaced.push({ id, group: item.group })
  })
}

type BriefNode = CanvasFlowNode & { data: CanvasNodeData }

function briefGroupNodes(group: string): BriefNode[] {
  const marked = briefPlaced
    .filter(item => item.group === group)
    .map(item => findNode(item.id) as any)
    .filter((node): node is BriefNode => isContentNode(node))
  if (marked.length)
    return marked
  if (group === 'video') {
    return nodes.value.filter((node): node is BriefNode => {
      if (!isContentNode(node) || node.data.kind !== 'video')
        return false
      const label = String(node.data.label || '')
      return /分镜视频/.test(label) || /^镜\d+/.test(label)
    })
  }
  const suffix = group === 'character'
    ? '角色锚点'
    : group === 'scene'
      ? '场景锚点'
      : group === 'prop'
        ? '道具锚点'
        : group === 'shot'
          ? '分镜'
          : ''
  if (!suffix)
    return []
  return nodes.value.filter((node): node is BriefNode => {
    if (!isContentNode(node) || node.data.kind !== 'image')
      return false
    const label = String(node.data.label || '')
    if (group === 'shot')
      return /分镜$/.test(label) && !label.includes('分镜视频')
    return label.includes(suffix)
  })
}

function briefAnchorName(node: BriefNode) {
  return briefTitleHead(String(node.data.label || ''))
}

function briefParentIds(nodeId: string) {
  const ids = new Set<string>()
  for (const edge of edges.value) {
    if (edge.target === nodeId)
      ids.add(edge.source)
  }
  return ids
}

/** 分镜接到角色/场景/道具图上，出图才带参考，脸和道具才跟锚点一致 */
function linkBriefShotAnchors(targets: Set<string>, model?: string) {
  const shots = briefGroupNodes('shot').filter(shot => targets.has(shot.id) && !nodeLocked(shot))
  if (!shots.length)
    return
  const people = briefGroupNodes('character')
  const scenes = briefGroupNodes('scene')
  const props = briefGroupNodes('prop')
  if (!people.length && !scenes.length && !props.length)
    return
  const names = {
    characters: people.map(briefAnchorName).filter(Boolean),
    scenes: scenes.map(briefAnchorName).filter(Boolean),
    props: props.map(briefAnchorName).filter(Boolean),
  }
  for (const shot of shots) {
    const hits = briefPickShotRefs(`${shot.data.label}\n${shot.data.prompt}`, names)
    const candidates = [
      ...people.filter(node => hits.characters.includes(briefAnchorName(node))),
      ...scenes.filter(node => hits.scenes.includes(briefAnchorName(node))),
      ...props.filter(node => hits.props.includes(briefAnchorName(node))),
    ]
    // 保留已连素材，只在空余位置补本镜头需要的锚点。不能在每次提交前重连整张画布。
    const existing = briefParentIds(shot.id)
    const max = imageReferenceLimit(refSupportFor(shot, model))
    const free = Math.max(0, (max ?? Infinity) - refKindCount(shot, 'image'))
    const available = candidates.filter(node => !existing.has(node.id))
    const order = rankShotReferences([shot.data.label, shot.data.prompt].join(' ').replace(SHOT_REF_HINT, ''),
      available.map(node => ({ label: briefAnchorName(node), prompt: node.data.prompt })))
    const sources = order.slice(0, free).map(index => available[index]!)
    if (!sources.length)
      continue
    for (const src of sources)
      linkNodes({ source: src.id, target: shot.id, sourceHandle: 'out', targetHandle: 'in' }, { force: false, allowLocked: true })
    const prompt = String(shot.data.prompt || '')
    if (prompt && !prompt.includes('参考图中的角色'))
      updateNodeData(shot.id, { prompt: `${SHOT_REF_HINT}${prompt}` })
    let castId = 0
    let setId = 0
    const patch: Record<string, unknown> = {}
    for (const src of sources) {
      const assetId = Number(src.data.assetId) || 0
      if (!assetId)
        continue
      const group = briefPlaced.find(item => item.id === src.id)?.group || inferBriefGroup(src)
      if (group === 'character' && !castId) {
        castId = assetId
        patch.castAssetId = assetId
      }
      if (group === 'scene' && !setId) {
        setId = assetId
        patch.setAssetId = assetId
      }
    }
    if (Object.keys(patch).length)
      updateNodeData(shot.id, patch)
  }
}

function inferBriefGroup(node: CanvasFlowNode) {
  if (!isContentNode(node))
    return ''
  if (node.data.kind === 'audio')
    return 'voice'
  const label = String(node.data.label || '')
  if (node.data.kind === 'video')
    return 'video'
  if (/^镜\d+/.test(label))
    return 'shot'
  const ratio = String((node.data.params as { ratio?: string } | undefined)?.ratio || '')
  if (ratio === '1:1')
    return 'prop'
  if (ratio === '16:9')
    return 'scene'
  return 'character'
}

function idleBriefNode(node: CanvasFlowNode) {
  if (!isContentNode(node))
    return false
  if (node.data.kind !== 'image' && node.data.kind !== 'audio' && node.data.kind !== 'video')
    return false
  if (!String(node.data.prompt || '').trim())
    return false
  if (node.data.content)
    return false
  return node.data.taskStatus !== 'pending' && node.data.taskStatus !== 'running'
}

function briefNodesToGenerate(groups?: string[]) {
  const allow = groups?.length ? new Set(groups) : null
  const fromPlaced = briefPlaced
    .filter(item => !allow || allow.has(item.group))
    .map(item => findNode(item.id) as any)
    .filter((node): node is CanvasFlowNode => Boolean(node && idleBriefNode(node)))
  if (fromPlaced.length)
    return fromPlaced
  if (allow) {
    const fromGroups = [...allow].flatMap(group => briefGroupNodes(group)).filter(node => idleBriefNode(node))
    if (fromGroups.length)
      return fromGroups
  }
  return nodes.value.filter(node => idleBriefNode(node) && (!allow || allow.has(inferBriefGroup(node))))
}

function preferredAudioModel() {
  return generationModels.value.find(item => item.type === 'audio' && item.priced)?.model
    || generationModels.value.find(item => item.type === 'audio')?.model
    || ''
}

function preferredVideoModel() {
  return generationModels.value.find(item => item.type === 'video' && item.priced)?.model
    || generationModels.value.find(item => item.type === 'video')?.model
    || ''
}

function preferredBriefModel(kind: 'image' | 'audio' | 'video', overrides?: BriefMediaModels) {
  const picked = String(overrides?.[kind] || '').trim()
  if (picked)
    return resolveCatalogModel(picked, generationModels.value, { type: kind, preferPriced: true }) || picked
  const last = String(readCanvasLastModels()[kind] || '').trim()
  const fallback = kind === 'audio'
    ? preferredAudioModel()
    : kind === 'video'
      ? preferredVideoModel()
      : preferredImageModel(generationModels.value)
  return defaultBriefModel(generationModels.value, kind, last, isMember.value) || fallback
}

function briefModelOf(node: CanvasFlowNode, overrides?: BriefMediaModels) {
  if (!isContentNode(node))
    return ''
  if (node.data.kind === 'audio')
    return preferredBriefModel('audio', overrides)
  if (node.data.kind === 'video')
    return preferredBriefModel('video', overrides)
  return preferredBriefModel('image', overrides)
}

async function ensureGenerationModels() {
  if (generationModels.value.length)
    return
  const res = await taskApi.models()
  if (res?.success && Array.isArray(res.data)) {
    generationModels.value = res.data
    generationModelsLoaded.value = true
  }
}

function limitBriefTargets(nodes: CanvasFlowNode[], limit?: number) {
  if (!limit || limit < 1)
    return nodes
  return nodes.slice(0, limit)
}

function briefQuoteFor(node: CanvasFlowNode, model: string) {
  if (!model || !isContentNode(node))
    return 0
  const inputs = buildTaskInputs(node, String(node.data.params?.mode || node.data.videoMode || ''), model)
  const pending = [...briefParentIds(node.id)].flatMap((id) => {
    const src = findNode(id) as CanvasFlowNode | undefined
    return isContentNode(src) && src.data.kind === 'image' && !src.data.assetId ? [{ role: 'reference_image' }] : []
  })
  return estimateSpend(model, { ...node.data.params, text: node.data.prompt, styleRefCount: node.data.stylePreset?.refUrls?.length }, 1, [...inputs, ...pending])
}

function estimateBriefPlaced(groups?: string[], models?: BriefMediaModels, limit?: number) {
  const targets = limitBriefTargets(briefNodesToGenerate(groups), limit)
  let points = 0
  for (const node of targets) {
    const model = briefModelOf(node, models)
    if (!model)
      continue
    points += briefQuoteFor(node, model)
  }
  return { count: targets.length, points }
}

function emptyBriefReport(): BriefGenerateReport {
  return { ok: 0, failed: 0, total: 0 }
}

/** 这条已经交给模型：记入已提交，停止时不要把它算进「不再提交」 */
function noteBriefSubmitted(report: BriefGenerateReport, taskId: number, status: string) {
  if (status === 'succeeded')
    report.ok++
  else if (taskId > 0 && (status === 'pending' || status === 'running' || !status))
    report.waiting = (report.waiting || 0) + 1
  else
    report.failed++
}

async function generateBriefPlaced(groups?: string[], opts?: BriefGenerateOpts) {
  const epoch = localRunEpoch
  const run = () => generateBriefPlacedNow(groups, { ...opts, shouldStop: () => epoch !== localRunEpoch || !!opts?.shouldStop?.() })
  const next = briefGenerateTail.then(run, run)
  briefGenerateTail = next.then(() => undefined, () => undefined)
  return next
}

async function generateBriefPlacedNow(groups?: string[], opts?: BriefGenerateOpts): Promise<BriefGenerateReport> {
  const report = emptyBriefReport()
  if (props.readonly || canvasLocked.value || practiceLocked.value || opts?.shouldStop?.())
    return report
  await ensureGenerationModels()
  const targets = limitBriefTargets(briefNodesToGenerate(groups), opts?.limit)
  report.total = targets.length
  if (!targets.length) {
    notify(t('没有可以生成的节点'))
    return report
  }
  if (!groups?.length || groups.includes('shot')) {
    const model = preferredBriefModel('image', opts?.models)
    if (model)
      await loadModelDetail(model)
    if (opts?.shouldStop?.())
      return { ...report, stopped: true }
    linkBriefShotAnchors(new Set(targets.map(node => node.id)), model)
    await nextTick()
  }
  if (targets.some(node => isContentNode(node) && !briefModelOf(node, opts?.models))) {
    notify(t('canvas.chat.brief.needModelInChat'), 'error')
    report.failed = targets.length
    return report
  }
  if (opts?.shouldStop?.()) {
    report.stopped = true
    return report
  }
  const quotes = targets.map((node) => {
    const model = briefModelOf(node, opts?.models)
    return { model, points: briefQuoteFor(node, model) }
  })
  if (!await gateSpend(quotes.reduce((sum, quote) => sum + quote.points, 0)))
    return report
  const run = beginLocalRun(targets.length)
  const shouldStop = () => run.stopped || props.readonly || canvasLocked.value || practiceLocked.value || Boolean(opts?.shouldStop?.())
  try {
    if (opts?.shouldStop?.()) {
      report.stopped = true
      return report
    }
    notify(tx('开始按顺序生成 {n} 条，同时只跑一条', { n: targets.length }))
    let index = 0
    for (const node of targets) {
      if (shouldStop()) {
        report.stopped = true
        break
      }
      run.remaining--
      index++
      const label = isContentNode(node) ? String(node.data.label || node.data.tag || node.id) : node.id
      opts?.onProgress?.({ index, total: targets.length, label, status: 'start' })
      const { model, points } = quotes[index - 1]!
      const valid = () => !shouldStop() && findNode(node.id)?.data === node.data && !nodeLocked(node) && idleBriefNode(node)
        && ![...briefParentIds(node.id)].some((id) => {
          const parent = readProductionNode(id)
          return parent && (!parent.ready || parent.stale)
        })
      if (!model || !isContentNode(node) || !valid()) {
        report.failed++
        opts?.onProgress?.({ index, total: targets.length, label, status: 'fail' })
        continue
      }
      if (node.data.kind === 'image' || node.data.kind === 'audio' || node.data.kind === 'video')
        writeCanvasLastModel(node.data.kind, model)
      let taskId = 0
      await onGenerate({
        model,
        params: { ...(node.data.params || {}), count: 1 },
      }, node, { valid, quotedPoints: points, accepted: (id) => { taskId = id } })
      if (!taskId || node.data.taskId !== taskId) {
        if (shouldStop()) {
          report.stopped = true
          break
        }
        report.failed++
        opts?.onProgress?.({ index, total: targets.length, label, status: 'fail' })
        continue
      }
      let status = String(node.data.taskStatus || '')
      if (shouldStop()) {
        report.stopped = true
        noteBriefSubmitted(report, taskId, status)
        break
      }
      if (taskId > 0 && (status === 'pending' || status === 'running')) {
        const timeout = node.data.kind === 'video' ? 600_000 : node.data.kind === 'audio' ? 360_000 : 180_000
        const task = await waitTask(node.id, taskId, timeout, shouldStop)
        if (shouldStop()) {
          report.stopped = true
          noteBriefSubmitted(report, taskId, String(task?.status || node.data.taskStatus || status))
          break
        }
        status = nodeTaskView(node.id)?.taskId === taskId ? String(task?.status || node.data.taskStatus || '') : ''
      }
      if (status === 'pending' || status === 'running') {
        report.waiting = (report.waiting || 0) + 1
        opts?.onProgress?.({ index, total: targets.length, label, status: 'start' })
        continue
      }
      const ok = status === 'succeeded'
      if (ok)
        report.ok++
      else
        report.failed++
      opts?.onProgress?.({ index, total: targets.length, label, status: ok ? 'ok' : 'fail' })
    }
    if (report.ok && !report.stopped)
      notify(tx('已完成 {n} 条生成', { n: report.ok }))
  }
  finally {
    localRuns.delete(run)
  }
  return report
}

function frameChatInsert(ids: string[]) {
  if (ids.length < 3 || practiceLocked.value)
    return
  nextTick(() => fitVisibleCanvas(0.16, 280))
}

/** 从主体库只放一个可编辑的节点，等用户填写提示词并主动生成。 */
function insertSubjectNode(kind: 'image' | 'video', subject: SubjectUse) {
  if (props.readonly || canvasLocked.value || practiceLocked.value)
    return false
  const { x, y } = nextInsertOrigin()
  const id = addNode(kind, x, y, null, { label: subject.name, ...subjectPatch(kind, [subject]) })
  if (id)
    nextTick(() => locateNode(id))
  return Boolean(id)
}

export type ChatMediaGenerateRequest = {
  subjects?: SubjectUse[]
  kind: 'image' | 'video' | 'audio'
  prompt: string
  model: string
  ratio?: string
  seconds?: number
  resolution?: string
  label?: string
  refs?: Array<{ assetId?: number, url: string, name?: string }>
}

export type ChatMediaGenerateOpts = {
  onTask?: (taskId: number, nodeId: string) => void
}

export type ChatMediaGenerateReport = ChatMediaReport

/** 对话栏自由创作：落一个节点并立刻生成，结果写回画布 */
async function generateFromChat(req: ChatMediaGenerateRequest, extra?: ChatMediaGenerateOpts): Promise<ChatMediaGenerateReport> {
  if (props.readonly)
    return { ok: false, error: t('canvas.chat.media.readonly') }
  const prompt = String(req.prompt || '').trim()
  const model = String(req.model || '').trim()
  if (!prompt)
    return { ok: false, error: t('请先填写提示词') }
  if (!model)
    return { ok: false, error: t('canvas.chat.media.pickModel') }
  await ensureGenerationModels()
  const label = String(req.label || '').trim() || prompt.slice(0, 24)
  const ratio = String(req.ratio || '').trim() || (req.kind === 'image' ? '1:1' : '16:9')
  const ids = req.kind === 'audio'
    ? insertAudioNodes([{ label, prompt }])
    : req.kind === 'video'
      ? insertVideoNodes([{ label, prompt, ratio, seconds: req.seconds }])
      : insertImageNodes([{ label, prompt, ratio }])
  const node = findNode(ids[0] || '') as CanvasFlowNode | undefined
  if (!node || !isContentNode(node))
    return { ok: false, error: t('没有可以生成的节点') }
  const params: Record<string, unknown> = { ...(node.data.params || {}) }
  params.ratio = ratio
  if (req.kind === 'video' && req.seconds)
    params.duration = req.seconds
  if (req.resolution)
    params.resolution = req.resolution
  const refs = (req.refs || []).filter(item => String(item.url || '').trim())
  updateNodeData(node.id, { params, ...(refs.length ? { refItems: refs } : {}), ...subjectPatch(req.kind, req.subjects) })
  writeCanvasLastModel(req.kind, model)
  const stopTaskWatch = watch(
    () => {
      const live = findNode(node.id) as CanvasFlowNode | undefined
      return live && isContentNode(live) ? Number(live.data.taskId) || 0 : 0
    },
    (taskId) => {
      if (taskId > 0)
        extra?.onTask?.(taskId, node.id)
    },
    { immediate: true },
  )
  try {
    await onGenerate({ model, params, prompt }, node)
  }
  finally {
    stopTaskWatch()
  }
  // 等待到时但任务仍在排队 / 生成时报 pending（不是失败）：对话栏据此保持卡片锁定，再用 trackChatMedia 等终态
  return chatMediaReport(node.id, nodeTaskView(node.id) ?? {}, chatMediaTexts())
}

function chatMediaTexts() {
  return { stopped: t('canvas.chat.msg.stopped'), failed: t('生成失败') }
}

function nodeTaskView(id: string): NodeTaskView | null {
  const live = findNode(id) as CanvasFlowNode | undefined
  if (!live || !isContentNode(live))
    return null
  return {
    taskId: Number(live.data.taskId) || 0,
    status: String(live.data.taskStatus || ''),
    url: String(live.data.content || ''),
    error: String(live.data.taskError || ''),
  }
}

const { track: trackTask } = useCanvasTaskSettle(nodeTaskView)

/**
 * 对话栏那条出片还没到终态：盯着节点等后端结果（状态由已有的任务轮询写回，这里不另起定时器）。
 * 回 null = 节点被删或换了任务，画布上已经看不到这条，对话栏自己去问后端。
 */
function trackChatMedia(nodeId: string, taskId: number, done: (report: ChatMediaGenerateReport | null) => void) {
  return trackTask(nodeId, taskId, (result) => {
    done(result.state === 'settled' ? chatMediaReport(nodeId, result.view, chatMediaTexts()) : null)
  })
}

/** 从文本落到角色或分镜图时，每张图接一条线；不改已经写好的提示词 */
function insertImageNodes(items: { label: string, prompt: string, ratio?: string, group?: string, tag?: string }[], fromId?: string, subjects?: SubjectUse[]) {
  const ready = items.filter(item => item.label.trim() && item.prompt.trim()).slice(0, 28)
  const ids = placeImageNodes(ready, fromId, subjects)
  rememberBriefPlaced(ids, ready)
  if (fromId) {
    ids.forEach((id) => {
      linkNodes({ source: fromId, target: id, sourceHandle: 'out', targetHandle: 'in' }, { force: false, allowLocked: true })
    })
  }
  if (ready.some(item => item.group === 'shot')) {
    const model = preferredBriefModel('image')
    const epoch = localRunEpoch
    void loadModelDetail(model).then(() => {
      if (epoch === localRunEpoch && !props.readonly && !canvasLocked.value)
        linkBriefShotAnchors(new Set(ids), model)
    })
  }
  frameChatInsert(ids)
  return ids
}

function lastTextNodeId() {
  const list = nodes.value.filter(node => isContentNode(node) && node.data.kind === 'text')
  return list[list.length - 1]?.id
}

function insertAudioNodes(items: { label: string, prompt: string, group?: string }[], fromId?: string) {
  const ready = items.filter(item => item.label.trim() && item.prompt.trim()).slice(0, 8)
  const source = fromId || lastTextNodeId()
  const ids = placeAudioNodes(ready, source)
  rememberBriefPlaced(ids, ready)
  if (source) {
    ids.forEach((id) => {
      linkNodes({ source, target: id, sourceHandle: 'out', targetHandle: 'in' }, { force: false, allowLocked: true })
    })
  }
  frameChatInsert(ids)
  return ids
}

function insertVideoNodes(items: { label: string, prompt: string, ratio?: string, seconds?: number, group?: string }[], fromId?: string) {
  const ready = items.filter(item => item.label.trim() && item.prompt.trim()).slice(0, 16)
  const ids = placeVideoNodes(ready, fromId)
  rememberBriefPlaced(ids, ready)
  if (fromId) {
    ids.forEach((id) => {
      linkNodes({ source: fromId, target: id, sourceHandle: 'out', targetHandle: 'in' }, { force: false, allowLocked: true })
    })
  }
  frameChatInsert(ids)
  return ids
}

function shotHasVideo(shotId: string) {
  return nodes.value.some((node) => {
    if (!isContentNode(node) || node.data.kind !== 'video')
      return false
    return edges.value.some(edge => edge.source === shotId && edge.target === node.id)
  })
}

function placeBriefVideos(only?: string[]) {
  const shots = briefGroupNodes('shot')
  const ids: string[] = []
  const filter = (only || []).map(item => String(item || '').trim()).filter(Boolean)
  for (const node of shots) {
    if (!isContentNode(node))
      continue
    const label = String(node.data.label || '')
    if (filter.length && !filter.some(item => label.includes(item) || label.includes(`镜${item}`)))
      continue
    if (shotHasVideo(node.id))
      continue
    const seconds = Number((node.data.params as { duration?: number } | undefined)?.duration)
      || Number(String(node.data.prompt || '').match(/约(\d+)秒/)?.[1])
      || 4
    const ratio = nodeRatio(node.data.params) || '9:16'
    const prompt = String(node.data.prompt || '')
      .replace('分镜静帧，单镜头画面', '把这一镜做成视频，单镜头，动作连贯')
      .replace('生成图片的风格', '生成视频的风格')
    ids.push(...insertVideoNodes([{
      label: briefNodeTitle(briefTitleHead(label) || `镜${ids.length + 1}`, 'video', t('分镜视频')),
      prompt: prompt || String(node.data.label || '分镜视频'),
      ratio,
      seconds,
      group: 'video',
    }], node.id))
  }
  frameChatInsert(ids)
  return ids
}

function briefVideoSources(cut?: BriefComposeOpts['cut']): ComposeSource[] {
  const marked = cut ? [] : briefGroupNodes('video')
  const candidates = cut ? cut.shots.map(shot => findNode(shot.id) as CanvasFlowNode | undefined) : marked.length ? marked : nodes.value
  const list = candidates.filter((node): node is BriefNode => Boolean(node && isContentNode(node) && node.data.kind === 'video' && Number(node.data.assetId) > 0))
  if (cut && (list.length !== cut.shots.length || cut.shots.some((shot, i) => {
    const node = readProductionNode(shot.id)
    return !node?.ready || node.stale || node.id !== list[i]?.id || node.taskId !== shot.taskId || node.assetId !== shot.assetId
  })))
    return []
  const sources = list.map((node) => {
    const abs = absPosition(node, nodes.value)
    const size = nodeSize(node)
    return {
      id: node.id,
      assetId: Number(node.data.assetId),
      url: nodeMediaUrl(node),
      label: shownNodeName(node),
      x: abs.x,
      y: abs.y,
      w: size.w,
      h: size.h,
      duration: composeClipDuration(node.data.params),
      trimIn: Number(node.data.trimIn) || 0,
      trimOut: Number(node.data.trimOut) || 0,
      ratio: nodeRatio(node.data.params),
    }
  })
  return cut ? sources : composeOrder(sources)
}

function composeReadyVideos(cut?: BriefComposeOpts['cut']) {
  const ordered = briefVideoSources(cut)
  return composeReady(ordered.map(item => ({ kind: 'video', assetId: item.assetId }))) ? ordered : []
}

/** 分镜静帧 → 图生视频 → 合成一条成片。没有现成视频时先按镜1/镜2这些图出视频。 */
async function composeBrief(opts?: BriefComposeOpts) {
  if (props.readonly) {
    opts?.onDone?.({ ok: false, error: 'readonly' })
    return false
  }
  let ordered = composeReadyVideos(opts?.cut)
  const music = opts?.cut?.music
  const audio = music ? readProductionNode(music.id) : null
  // 指定了计划就严格按该计划交付，禁止回退到全画布或额外生成视频。
  if (opts?.cut && (!ordered.length || (music && (!audio?.ready || audio.stale || audio.kind !== 'audio' || audio.assetId !== music.assetId)))) {
    opts.onDone?.({ ok: false, error: t('canvas.chat.production.changed') })
    return false
  }
  if (!ordered.length) {
    placeBriefVideos()
    if (briefNodesToGenerate(['video']).length) {
      const report = await generateBriefPlaced(['video'])
      ordered = composeReadyVideos()
      if (!ordered.length) {
        notify(t('canvas.compose.needTwo'), 'error')
        opts?.onDone?.({ ok: false, error: 'needTwo', count: report.ok })
        return false
      }
    }
    else {
      notify(t('canvas.compose.needTwo'), 'error')
      opts?.onDone?.({ ok: false, error: 'needTwo', count: 0 })
      return false
    }
  }
  const aspect = composeGuessAspect(opts?.aspect || ordered[0]?.ratio)
  void submitCompose(ordered, {
    aspect,
    resolution: '1080p',
    subtitles: false,
    voice: true,
    lang: 'zh',
    bgmAssetId: music?.assetId || 0,
    autoScore: opts?.cut?.autoScore,
    bgmVolume: 0.2,
    preview: Boolean(opts?.preview),
    package: !opts?.preview,
  }, {
    onNode: opts?.onStart,
    onDone: opts?.onDone,
  })
  return true
}

/**
 * 空画布起步卡在跟练里会露出来（选场景卡与 welcome 步都没有 prepare，画布确实是空的），
 * 卡片上的固定预设卡点一下会真的 addNodeAtCenter 落一个不在基线里的节点——先给只读提示再早退。
 * 不能假设「跟练中必有节点」：空画布开场时不成立。
 */
function onEmptyStart(item: CanvasEmptyStart) {
  if (practiceBlocked())
    return
  addEmptyStart(item)
}

/** 技能卡走对话栏：跟练期间对话栏可见但不能发送（CanvasChat 的 practice），技能带过去也发不出，同样先提示再早退 */
function onEmptyStartSkill(skill: CanvasStartSkill) {
  if (practiceBlocked())
    return
  emit('skill-start', skill)
}

/**
 * 通过 vue-flow API 删节点 / 连线（右键删除、连线上的剪刀、批量副本回滚）不会经过 pushHistory，
 * 这里兜底：本轮有 remove 就在变更落地后压一条历史（节点和连线一起删时只压一次）。
 */
let removalCommitQueued = false
function onFlowElementsChange(changes: Array<NodeChange | EdgeChange>) {
  if (gate.lock || !changes.some(change => change.type === 'remove'))
    return
  // 这一刻边还在：先按被剪掉的线清掉接收节点上抄来的参考，再让 vue-flow 把边删掉
  for (const change of changes) {
    if (change.type !== 'remove')
      continue
    const edge = (edges.value as Edge[]).find(item => item.id === change.id)
    if (edge)
      detachLinkedRef(edge)
  }
  // 其他途径（快捷键、vue-flow 自带删除）删掉组时，把留下的子节点一起清掉
  const removed = new Set(changes.filter(change => change.type === 'remove').map(change => (change as { id: string }).id))
  const orphans = nodes.value.filter(node => node.parentNode && removed.has(node.parentNode) && !removed.has(node.id))
  if (orphans.length)
    nextTick(() => removeNodes(orphans.map(node => node.id), true, true))
  if (removalCommitQueued)
    return
  removalCommitQueued = true
  // remove 事件早于 Vue Flow 更新 store。先等这一轮同步删除落地，再等 v-model 回写，
  // 否则剪线后的快照仍含旧边，撤销后再重做会把线留在画布上。
  nextTick(async () => {
    await nextTick()
    removalCommitQueued = false
    pushHistory()
  })
}

function hasBlobMedia() {
  return nodes.value.some(node => isContentNode(node) && String(node.data.content || '').startsWith('blob:'))
}

/** 分割 / 裁剪先落成本地地址。保存前把还没传上的片段补传到资产库，失败的个数返回给页面。 */
async function replaceBlobMedia() {
  const pending = nodes.value.filter(node => isContentNode(node) && String(node.data.content || '').startsWith('blob:'))
  let failed = 0
  let uploaded = 0
  for (const node of pending) {
    if (!isContentNode(node))
      continue
    const src = String(node.data.content || '')
    const kind = node.data.kind === 'audio' ? 'audio' : node.data.kind === 'image' ? 'image' : 'video'
    const ext = kind === 'audio' ? 'm4a' : kind === 'image' ? 'png' : 'mp4'
    const mime = kind === 'audio' ? 'audio/mp4' : kind === 'image' ? 'image/png' : 'video/mp4'
    try {
      const res = await fetch(src)
      if (!res.ok)
        throw new Error('blob')
      const blob = await res.blob()
      const file = new File([blob], `${node.id}.${ext}`, { type: blob.type || mime })
      const uploadedAsset = await assetApi.upload(file, undefined, 'media')
      if (!uploadedAsset?.success || !uploadedAsset.data?.url)
        throw new Error(uploadedAsset?.message || 'upload')
      updateNodeData(node.id, { content: uploadedAsset.data.url, assetId: uploadedAsset.data.id })
      uploaded += 1
    }
    catch {
      failed += 1
    }
  }
  if (uploaded)
    pushHistory()
  return failed
}

/** 导出当前画布（供页面保存）：摘掉 Vue Flow 运行时拷贝和 data URL，参考线只留两端 id。 */
function getGraph(): CanvasGraph {
  return sanitizeGraphForSave({
    nodes: nodes.value,
    edges: edges.value,
    viewport: {
      x: viewport.value.x,
      y: viewport.value.y,
      zoom: viewport.value.zoom || 1,
    },
  })
}

/** 载入画布（供页面读取后调用）：重置历史与计数，不触发 change。 */
function loadGraph(graph: CanvasGraph | null | undefined, opts: { keepHistory?: boolean, rebaseHistory?: boolean } = {}) {
  // rebaseHistory：队友保存后换成新版本。记下换图前的样子，稍后把差异补进自己的撤销栈
  const beforeLoad = opts.rebaseHistory ? historySnapshot() : null
  if (!opts.rebaseHistory)
    remakeUpload.clear()
  gate.suppress = true
  gate.lock = true
  const loaded = (Array.isArray(graph?.nodes) ? graph!.nodes : []).map((node) => {
    const data = (node as CanvasFlowNode).data
    let next = (!data || (data as { kind?: string }).kind !== 'script')
      ? node
      : { ...node, data: { ...data, kind: 'text' } }
    const flow = next as CanvasFlowNode
    if (isContentNode(flow)) {
      const patch = settledRetakePatch(flow.data)
      if (patch)
        next = { ...flow, data: { ...flow.data, ...patch } }
    }
    return next as CanvasFlowNode
  })
  const stabilized = loaded.map(node => stabilizeLoadedNode(node))
  const loadedLayout = stabilized.map(node => ({
    id: node.id,
    x: node.position.x,
    y: node.position.y,
    w: node.width,
    h: node.height,
  }))
  nodes.value = stabilized.map((node) => {
    const frozen = isNodeLocked(node, loaded)
    return { ...node, draggable: !frozen, connectable: !frozen }
  })
  edges.value = Array.isArray(graph?.edges) ? graph!.edges : []
  for (const key of Object.keys(counts) as CanvasNodeKind[])
    counts[key] = 0
  groupCount.value = 0
  for (const node of nodes.value) {
    const number = canvasNodeNumber(node.id)
    if (!number)
      continue
    const { kind: kindKey, index: n } = number
    if (kindKey === 'group')
      groupCount.value = Math.max(groupCount.value, n)
    else if (kindKey in counts)
      counts[kindKey as CanvasNodeKind] = Math.max(counts[kindKey as CanvasNodeKind], n)
  }
  for (const node of nodes.value) {
    if (!isGroupNode(node))
      continue
    const kids = nodes.value.filter(item => item.parentNode === node.id)
    setGroupKidsVisible(kids, !node.data.collapsed)
    if (node.data.collapsed) {
      const box = collapsedGroupSize(kids.length, collapseLayoutForKids(kids, node.data.layout))
      setGroupSize(node, box.w, box.h)
    }
  }
  // 折叠切换会把 expandParent 开回去。载入阶段父组尺寸还是 0，开着它组就会被撑大
  for (const node of nodes.value) {
    if (node.parentNode)
      node.expandParent = false
  }
  function restoreLoadedLayout() {
    const byId = new Map(loadedLayout.map(item => [item.id, item]))
    for (const node of nodes.value) {
      const saved = byId.get(node.id)
      if (!saved)
        continue
      if (node.parentNode)
        node.expandParent = false
      if (node.position.x !== saved.x || node.position.y !== saved.y)
        node.position = { x: saved.x, y: saved.y }
      if (isGroupNode(node) && saved.w && saved.h && (node.width !== saved.w || node.height !== saved.h))
        setGroupSize(node, saved.w, saved.h)
    }
  }
  relabelGroups()
  // keepHistory：跟练退出还原走这条路——恢复的是"进去之前的那张图"，撤销栈要一起留着
  if (beforeLoad)
    rebaseHistory(beforeLoad)
  else if (!opts.keepHistory)
    resetHistory()
  nextTick(() => {
    restoreLoadedLayout()
    requestAnimationFrame(restoreLoadedLayout)
    const vp = graph?.viewport
    if (vp && Number.isFinite(vp.x) && Number.isFinite(vp.y) && vp.zoom > 0)
      setViewport({ x: vp.x, y: vp.y, zoom: vp.zoom })
    gate.lock = false
    gate.suppress = false
    resumePolling()
    resumeRetakeStitches()
  })
}

/** 对话栏 / 左侧工具条「资产 / 上传」 */
function pickAssetFromChat(autoUpload = false, kind?: 'image' | 'video') {
  openAssetPicker({
    mode: 'add',
    accept: kind ? [kind] : undefined,
    autoUpload,
    title: autoUpload ? t('上传素材') : t('从资产库选择'),
    chatPick: assets => emit('chat-assets', assets),
  })
}

// ---- 画布助手（API.md 16）----
/** 和节点角标同一个字：改过名用 title，否则「视频2」这种，不用内部 label */
function shownNodeName(node: CanvasFlowNode) {
  if (!isContentNode(node))
    return node.id
  const name = node.data.title?.trim() || mediaNames.base(node.id, node.data) || canvasNodeShownName(node.data, canvasNodeView.value.kindNo[node.id] || 0, t)
  return name || node.id
}

/** 选中节点的名字，对话栏据此提示「围绕哪些节点提问」 */
const selectionLabels = computed(() => selectedNodes.value.map(node => shownNodeName(node)))

/** 仅列出有资产 id 的可用画面，列表供本地选择，不把整张画布发给模型。 */
function assistMediaNodes(): AgentMediaNode[] {
  const items: AgentMediaNode[] = []
  for (const node of nodes.value) {
    if (!isContentNode(node) || (node.data.kind !== 'image' && node.data.kind !== 'video'))
      continue
    const url = nodeMediaUrl(node)
    const assetId = Number(node.data.assetId)
    if (assetId > 0 && url)
      items.push({ id: node.id, name: shownNodeName(node), assetId, kind: node.data.kind, url: resolveMediaUrl(url), selected: !!node.selected })
  }
  return items
}

function assistContext(planIds?: string[]): AssistNodeSummary[] {
  const rows = buildAssistNodes(nodes.value as Parameters<typeof buildAssistNodes>[0], edges.value, node => nodePlainText(node as CanvasFlowNode), undefined, planIds)
  return rows.map((row) => {
    const node = findNode(row.id) as CanvasFlowNode | undefined
    return node ? { ...row, label: shownNodeName(node) } : row
  })
}

/**
 * 对话里 @节点「视频2」引到的那一个节点。
 * 必须扫全部节点：assistContext 在有选中时会按上下游切片，被引用的节点可能根本不在里面；
 * 也不能看 selected —— 引用是打字的动作，从来不会改变选区。
 */
function citedNode(name: string): CitedNode | null {
  const wanted = name.trim()
  if (!wanted)
    return null
  const hit = nodes.value.find(node => isContentNode(node) && shownNodeName(node as CanvasFlowNode) === wanted) as CanvasFlowNode | undefined
  if (!hit || !isContentNode(hit))
    return null
  const url = nodeMediaUrl(hit) || String(hit.data.content || '').trim()
  return {
    id: hit.id,
    kind: hit.data.kind,
    label: wanted,
    assetId: Number(hit.data.assetId) || 0,
    url,
    hasMedia: Boolean(url),
    planned: Boolean(hit.data.viralPlan?.shots?.length),
  }
}

/** 每次应用前后的历史快照，撤销时按对象找回位置（历史满 40 条会从头挤掉，下标不可靠） */
const assistUndo = new Map<number, { before: { nodes: string, edges: string }, after: { nodes: string, edges: string } }>()
let assistSeq = 0

/**
 * 应用助手方案：连线 / 加节点 / 改提示词合成一步撤销历史；generate=true 时再对「重新生成」逐个提交任务。
 * 返回撤销凭据（0 表示没有可撤销的改动）与各项计数。
 */
async function applyAssistChanges(changes: AssistChange[], generate: boolean, subjects?: SubjectUse[], refs?: AgentReferences) {
  const result = { undoToken: 0, applied: 0, skipped: 0, generated: 0, locked: 0, placedMediaIds: [] as string[] }
  const mediaKind = new Set(['image', 'video', 'audio', 'panorama', 'director'])
  if (props.readonly || canvasLocked.value) {
    notify(props.readonly ? t('只读画布不能修改') : t('画布已锁定，解锁后再应用'), 'error')
    return result
  }
  // 涉及锁定节点（含父组锁定）的改动整条跳过：不改提示词、不连线、不重新生成，数量回给对话栏告诉用户
  const byLock = splitAssistChangesByLock(changes, nodes.value)
  result.locked = byLock.locked.length
  const fitted = fitAgentConnections(byLock.open, (id) => {
    const node = findNode(id) as CanvasFlowNode | undefined
    if (isContentNode(node) && node.data.kind === 'image')
      return node.data
  }, (id) => {
    const node = findNode(id) as CanvasFlowNode | undefined
    if (!isContentNode(node) || node.data.kind !== 'image')
      return
    const model = byLock.open.find(change => change.action === 'regenerate' && change.node_id === id)?.model
    const max = imageReferenceLimit(refSupportFor(node, model))
    if (max != null)
      return { shot: node.data.label + ' ' + node.data.prompt, remaining: max - refKindCount(node, 'image'), existing: briefParentIds(id) }
  })
  const before = historySnaps.value[historyIndex.value]
  const regenerate: AssistChange[] = []
  const targets = agentReferenceTargets(changes, refs)
  const incomplete = new Set<string>()
  const sourceSlots = new Set<string>()
  const placeImageSlots = (idMap: Map<string, string>) => {
    for (const slot of refs?.slots || []) {
      const id = idMap.get(slot.node)
      const image = slot.index > 0 ? refs?.images[slot.index - 1] : undefined
      if (!id || !image?.assetId || !image.url)
        continue
      updateNodeData(id, { content: image.url, assetId: image.assetId, prompt: '', model: '' })
      sourceSlots.add(id)
    }
  }
  const bindImages = (id: string, key: string) => {
    if (!refs || !targets.has(key))
      return
    const node = findNode(id) as CanvasFlowNode | undefined
    if (!node || !isContentNode(node) || !['image', 'video'].includes(node.data.kind))
      return
    const items = uploadedRefList(node.data)
    const upstream = connectedRefThumbs(id).filter(item => item.kind === 'image')
    if (upstream.length && !refs.targets)
      return
    let added = 0
    for (const image of refs.images) {
      const selected = refs.selectedIds?.get(key)
      if (selected && !selected.has(image.assetId))
        continue
      if ([...items, ...upstream].some(item => item.assetId === image.assetId || item.url === image.url))
        continue
      const issue = refAddIssue(node, 'image', added)
      if (issue) {
        notify(issue, 'error')
        incomplete.add(id)
        break
      }
      items.push(image)
      added++
    }
    if (added)
      updateNodeData(id, syncRefFields(items))
  }
  gate.lock = true
  try {
    for (const change of orderAssistChanges(fitted)) {
      if (change.action === 'apply_graph') {
        // 契约 3.5：整张图落到「选区右侧 / 视口中心」，id 全部重建，整批只占一步撤销（循环后统一 pushHistory）
        if (!isUsableWorkflowGraph(change.graph)) {
          result.skipped++
          continue
        }
        const placed = applyWorkflowGraph(prepareViralImageGraph(prepareProductSetGraph(change.graph)), graphOriginPoint(), kind => nextId(kind))
        for (const node of placed.nodes)
          Object.assign(node.data, subjectPatch(node.data.kind, subjects))
        addNodes(placed.nodes as any)
        addEdges(placed.edges.map(edge => ({ ...edge, ...defaultEdgeOptions })) as any)
        for (const [original, id] of placed.idMap)
          bindImages(id, original)
        placeImageSlots(placed.idMap)
        for (const node of placed.nodes) {
          const kind = String(node.data?.kind || '')
          if (mediaKind.has(kind) && !sourceSlots.has(node.id))
            result.placedMediaIds.push(node.id)
        }
        result.applied++
      }
      else if (change.action === 'connect') {
        const ok = change.source && change.target && findNode(change.source) && findNode(change.target)
        if (!ok) {
          result.skipped++
          continue
        }
        if (!edges.value.some(edge => edge.source === change.source && edge.target === change.target))
          linkNodes({ source: change.source!, target: change.target!, sourceHandle: 'out', targetHandle: 'in' })
        result.applied++
      }
      else if (change.action === 'add_node') {
        const from = change.from ? findNode(change.from) as CanvasFlowNode | undefined : undefined
        let at = centerFlowPoint(change.kind as CanvasNodeKind)
        if (from) {
          const abs = absPosition(from, nodes.value)
          at = { x: abs.x + nodeSize(from).w + 80, y: abs.y }
        }
        const id = addNode(change.kind as CanvasNodeKind, at.x, at.y)
        if (!id) {
          result.skipped++
          continue
        }
        // 先连线再写提示词：连线会把上游文本同步成下游提示词，顺序反了助手写的就被盖掉
        if (from)
          linkNodes({ source: from.id, target: id, sourceHandle: 'out', targetHandle: 'in' })
        // model / params / content 也一并写进新节点（契约 3.2），Inspector 初始化时读它们
        updateNodeData(id, { ...addNodeDataPatch(change), ...subjectPatch(change.kind || '', subjects) })
        bindImages(id, change.label || '')
        if (mediaKind.has(String(change.kind || '')))
          result.placedMediaIds.push(id)
        result.applied++
      }
      else if (change.action === 'update_prompt') {
        const node = change.node_id ? findNode(change.node_id) as CanvasFlowNode | undefined : undefined
        if (!node || !isContentNode(node)) {
          result.skipped++
          continue
        }
        // 文本节点显示 / 下游取用的是 data.content，写 prompt 用户看不到变化
        updateNodeData(node.id, { ...updatePromptPatch(change, node.data.kind, node.data.params), ...subjectPatch(node.data.kind, subjects) })
        bindImages(node.id, node.id)
        result.applied++
      }
      else if (change.action === 'regenerate') {
        regenerate.push(change)
      }
    }
  }
  finally {
    gate.lock = false
  }
  if (result.applied) {
    pushHistory()
    const after = historySnaps.value[historyIndex.value]
    if (before && after && before !== after) {
      result.undoToken = ++assistSeq
      assistUndo.set(result.undoToken, { before, after })
    }
  }
  if (incomplete.size) {
    result.skipped += incomplete.size
    result.placedMediaIds = []
    return result
  }
  const immediate = refs?.deferPlaced ? [] : result.placedMediaIds
  if (generate && (immediate.length || regenerate.length)) {
    const run = beginLocalRun(immediate.length + regenerate.length)
    try {
      await nextTick()
      for (const id of immediate) {
        if (run.stopped)
          break
        run.remaining--
        const node = findNode(id) as CanvasFlowNode | undefined
        if (!node || !isContentNode(node) || !node.data.model) {
          result.skipped++
          continue
        }
        if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running') {
          result.skipped++
          continue
        }
        const previous = node.data.taskId
        await onGenerate({ model: node.data.model, params: { ...(node.data.params || {}), count: 1 } }, node, { valid: () => !run.stopped && !nodeLocked(node) })
        if (node.data.taskId && node.data.taskId !== previous)
          result.generated++
        else
          result.skipped++
      }
      for (const change of regenerate) {
        if (run.stopped)
          break
        run.remaining--
        const node = change.node_id ? findNode(change.node_id) as CanvasFlowNode | undefined : undefined
        if (!node || !isContentNode(node) || !change.model) {
          result.skipped++
          continue
        }
        if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running') {
          result.skipped++
          continue
        }
        // 上次是图片编辑（智能编辑 / 局部修改等）：在当前图片上再编辑一次，不能按文生图重来
        if (subjects?.length)
          updateNodeData(node.id, subjectPatch(node.data.kind, subjects))
        const edit = change.params?.edit
        const previous = node.data.taskId
        const valid = () => !run.stopped && !props.readonly && !canvasLocked.value && !practiceLocked.value
          && !nodeLocked(node) && node.data.taskId === previous && findNode(node.id)?.data === node.data
        if (typeof edit === 'string' && edit) {
          const ok = await runImageEdit(edit as import('~/utils/canvas-image-edit').ImageEditAction, node.data.prompt, change.model, node, { valid, quotedPoints: change.points })
          if (ok)
            result.generated++
          else
            result.skipped++
          continue
        }
        await onGenerate({ model: change.model, params: { ...(change.params || {}), count: 1 } }, node, { valid, quotedPoints: change.points })
        if (node.data.taskId && node.data.taskId !== previous)
          result.generated++
        else
          result.skipped++
      }
    }
    finally {
      if (run.stopped)
        result.skipped += run.remaining
      localRuns.delete(run)
    }
  }
  return result
}

function estimateProduction(model: string, params: Record<string, unknown>, inputs: { role: string, duration?: number }[]) {
  if (generationModels.value.some(row => row.model === model && row.priced))
    return estimateSpend(model, params, 1, inputs)
}

function readProductionNode(id: string): ProductionNode | null {
  const node = findNode(id) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node))
    return null
  const { data } = node
  const kind = data.kind === 'director' ? 'video' : data.kind === 'panorama' ? 'image' : data.kind
  if (kind !== 'image' && kind !== 'video' && kind !== 'audio')
    return null
  const parents: string[] = []
  for (const edge of edges.value) {
    if (edge.target !== id)
      continue
    const parent = findNode(edge.source) as CanvasFlowNode | undefined
    if (!parent || (isContentNode(parent) && ['image', 'video', 'audio', 'panorama', 'director'].includes(parent.data.kind)))
      parents.push(edge.source)
  }
  const model = String(data.model || '')
  const prompt = String(data.prompt || '')
  const mode = data.params?.mode
  const inputs = buildTaskInputs(node, String(mode || data.videoMode || ''), model)
  // 上游尚未生成时也计入参考素材，否则确认价会漏掉参考图倍率。
  const queuedInputs = parents.flatMap((parentId) => {
    const node = findNode(parentId) as CanvasFlowNode | undefined
    if (!node || !isContentNode(node) || node.data.assetId)
      return []
    if (node.data.kind === 'image' || node.data.kind === 'panorama')
      return [{ role: 'reference_image', duration: 0 }]
    if (node.data.kind === 'video' || node.data.kind === 'director')
      return [{ role: 'reference_video', duration: Number(node.data.params?.duration) || 0 }]
    return []
  })
  return {
    id, label: data.label || shownNodeName(node), model, kind, prompt, parents,
    specs: [nodeRatio(data.params), data.params?.resolution, data.params?.duration && String(data.params.duration) + 's'].filter(Boolean).join(' · '),
    priced: generationModels.value.some(row => row.model === model && row.priced),
    taskId: Number(data.taskId) || 0, assetId: Number(data.assetId) || 0,
    taskStatus: data.taskStatus, stale: !!staleMap.value[id],
    inputIssue: agentInputIssue(node),
    error: data.taskError,
    trimIn: Number(data.trimIn) || 0, trimOut: Number(data.trimOut) || 0,
    points: estimateSpend(model, { ...data.params, text: prompt, styleRefCount: data.stylePreset?.refUrls?.length }, 1, [...inputs, ...queuedInputs]),
    ready: !!data.assetId && !!nodeMediaUrl(node) && (!data.taskStatus || data.taskStatus === 'succeeded'),
    locked: !!(props.readonly || practiceLocked.value || canvasLocked.value || nodeLocked(node)
      || data.taskStatus === 'running' || data.taskStatus === 'pending'),
    signature: hashSignature(JSON.stringify([
      kind, model, prompt, parents, pickNodeParams(data.params), data.videoMode, data.subjectIds,
      data.refItems?.map(item => item.assetId), data.lastAssetId, data.styleAssetId, data.castAssetId, data.setAssetId,
    ])),
  }
}

async function submitProductionNode(snapshot: ProductionNode, prompt: string, signal: AbortSignal) {
  const node = findNode(snapshot.id) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node) || !snapshot.model)
    return 0
  const canvasId = props.canvasId
  const parentAssets = snapshot.parents.map(id => readProductionNode(id)?.assetId)
  const valid = () => {
    const live = readProductionNode(snapshot.id)
    return !signal.aborted && canvasId === props.canvasId && !!live && !live.locked
      && live.taskId === snapshot.taskId && live.assetId === snapshot.assetId && live.signature === snapshot.signature
      && live.parents.every((id, i) => {
        const upstream = readProductionNode(id)
        return upstream?.ready && upstream.assetId === parentAssets[i]
      })
  }
  let accepted = 0
  await onGenerate({ model: snapshot.model, prompt, params: { ...node.data.params, count: 1 } }, node, {
    valid,
    quotedPoints: snapshot.points,
    accepted: (taskId) => {
      accepted = taskId
      if (prompt !== snapshot.prompt && node.data.prompt === snapshot.prompt && canvasId === props.canvasId)
        updateNodeData(node.id, { prompt })
    },
  })
  return accepted
}

/** 复用画布的轮询，终态再核对一次任务归属及产物，旧结果不能冒充新结果。 */
async function waitProductionNode(id: string, taskId: number, signal: AbortSignal) {
  if (signal.aborted || nodeTaskView(id)?.taskId !== taskId)
    return null
  const settled = await new Promise<boolean>((resolve) => {
    let stop: (() => void) | undefined
    const abort = () => finish(false)
    const timer = setTimeout(abort, 20 * 60_000)
    function finish(ok: boolean) {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      stop?.()
      resolve(ok)
    }
    signal.addEventListener('abort', abort, { once: true })
    stop = trackTask(id, taskId, result => finish(result.state === 'settled'))
  })
  if (!settled || signal.aborted)
    return null
  const res = await taskApi.get(taskId)
  return res?.success ? res.data ?? null : null
}

/** 手动确认之后，提交刚才挂上、还没跑的媒体节点。积分确认由对话栏先做 */
async function generatePlacedMedia(ids: string[]) {
  const changes: AssistChange[] = []
  for (const id of ids) {
    const node = findNode(id) as CanvasFlowNode | undefined
    if (!node || !isContentNode(node))
      continue
    const kind = node.data.kind
    const picked = kind === 'image' ? agentSettings.value.imageModel : kind === 'video' ? agentSettings.value.videoModel : ''
    const pickedOk = picked && generationModels.value.some(item => item.model === picked && item.type === kind && item.priced)
    const configured = kind === 'image'
      ? growthConfig.value?.compose_image_model
      : kind === 'video' ? growthConfig.value?.compose_video_model : ''
    const pinned = String((pickedOk ? picked : configured) || '').trim()
    const model = pinned || node.data.model
    if (!model)
      continue
    if (pinned && pinned !== node.data.model)
      updateNodeData(id, { model: pinned })
    if (node.data.taskId || node.data.taskStatus === 'pending' || node.data.taskStatus === 'running' || node.data.taskStatus === 'succeeded')
      continue
    changes.push({ action: 'regenerate', node_id: id, model, params: node.data.params, reason: '开始生成' })
  }
  if (!changes.length)
    return { undoToken: 0, applied: 0, skipped: ids.length, generated: 0, placedMediaIds: [] as string[] }
  return applyAssistChanges(changes, true)
}

/** 撤销一次助手修改；之后画布又有别的改动时不直接跳回去，免得把那些改动一起丢掉 */
function undoAssistChanges(token: number): 'ok' | 'stale' | 'missing' {
  const entry = assistUndo.get(token)
  if (!entry)
    return 'missing'
  if (historySnaps.value[historyIndex.value] !== entry.after)
    return 'stale'
  const index = historySnaps.value.indexOf(entry.before)
  if (index < 0)
    return 'missing'
  restoreHistory(index)
  assistUndo.delete(token)
  return 'ok'
}

/** 落图前的两道闸：只读画布 / 锁定画布。两处入口（存模板、发回画布）口径一致 */
function canEditCanvas(action: '保存' | '放入' | '生成') {
  if (props.readonly) {
    notify(t('只读画布不能修改'), 'error')
    return false
  }
  // '保存' / '放入' 都是往画布上落真实数据（存模板、工作流落图、矩阵回滚），跟练期间一并挡下；
  // '生成' 放行——跟练的主动作就是点生成看回放，回放拦截在扣点确认之前。
  if (action !== '生成' && practiceBlocked())
    return false
  if (canvasLocked.value) {
    notify(action === '保存'
      ? t('画布已锁定，解锁后再保存')
      : action === '生成' ? t('画布已锁定，解锁后再生成') : t('画布已锁定，解锁后再放入'), 'error')
    return false
  }
  return true
}

/** 官方预设：前端常量，不回后端取；落图走与「我的工作流」同一条路径（applyWorkflowToCanvas） */
function useWorkflowPreset(preset: WorkflowPreset) {
  // 工作流落图同样是往画布上放真实节点：跟练期间只读（面板能开、列表能看，只是落不进去）
  if (practiceBlocked())
    return
  if (!canEditCanvas('放入'))
    return
  if (!isUsableWorkflowGraph(preset.graph)) {
    notify(t('这条工作流是空的，放不进画布'), 'error')
    return
  }
  workflowPanelOpen.value = false
  applyWorkflowToCanvas(preset.graph as unknown as CanvasWorkflowGraph)
  if (preset.teachingPoint)
    notify(t(preset.teachingPoint))
}

// ---- 节点级重跑与「输入已变化」（utils/canvas-upstream）----
/** 提交任务成功时盖一份输入快照；失败不盖，免得标出一个其实没跑过的结果 */
function stampInputSnapshot(id: string, snapshot: InputSnapshot) {
  updateNodeData(id, { inputSnapshot: snapshot })
}

/** 与生成时相同，只有节点未填提示词时才使用相连的文本。 */
const staleMap = computed(() => computeStaleMap(nodes.value, edges.value, connectedTextPrompt))
provide(CANVAS_STALE_KEY, staleMap)

/** 节点卡片上的「按当前输入重跑」按钮：走 useState 通知 workspace（与取消任务同一条路子） */
const canvasNodeRerun = useState<{ seq: number, nodeId: string } | null>('canvas-node-rerun', () => null)

watch(canvasNodeRerun, (payload) => {
  if (!payload)
    return
  canvasNodeRerun.value = null
  void rerunCanvasNode(payload.nodeId)
})

/** 重跑单个节点：先选中它（Inspector 与 ⌘Enter 都跟着切过去），再走和手动点「生成」同一条路径 */
async function rerunCanvasNode(id: string) {
  if (!canEditCanvas('生成') || idLocked(id))
    return
  const node = findNode(id) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node))
    return
  for (const item of nodes.value)
    item.selected = false
  node.selected = true
  inspectorOpen.value = true
  await nextTick()
  void onGenerate(inspectorRef.value?.generatePayload?.(), node)
}

/**
 * 跟练要引用主体时的解析器（宿主注入点）：取该 kind 的第一个主体，连同当前版本一起给宿主。
 * 主体库为空（或接口失败）返回 null——宿主据此把这一步降级成「不引用主体」并写 session.notice，
 * 绝不为了「看起来完整」而假装引用了一个不存在的主体。
 */
async function resolvePracticeSubject(kind: 'character' | 'scene' | 'prop') {
  const res = await subjectApi.list({ kind, page_size: 1 })
  const item = res?.success ? res.data?.items?.[0] : null
  if (!item?.id)
    return null
  return { id: item.id, version: item.version ?? 1 }
}

/**
 * 口播步的模型解析（宿主注入点）：清单里第一个带原生出声能力位的视频模型。
 * 解析不到返回 null——宿主会退回首帧驱动（不写 videoMode:'talking'）并写 session.notice，
 * 因为口播下拉只列带 native_audio 的模型，硬写一个不带的模型会让这一步的生成按钮被 disabled 卡死。
 */
function resolvePracticeTalkingModel(): string | null {
  return generationModels.value.find(item => item.type === 'video' && hasNativeAudio(item))?.model ?? null
}

// 跟练宿主：开会话、快照、兜底布景、退出还原。见 composables/useCanvasPracticeHost.ts
// viewport / inspectorOpen / historySuspended 三个必须是 ref（宿主里要写 .value、reveal 要读当前缩放）：
// 传 `.value` 或布尔快照不报错，只是跟练的 reveal / 面板展开 / 历史挂起整段静默失效。
const practice = useCanvasPracticeHost({
  nodes,
  edges,
  updateNodeData,
  notify,
  t: tx,
  canEditCanvas,
  getGraph,
  loadGraph,
  addNode,
  addNodeAtCenter,
  findNode,
  // 跟练搭图是程序在练习范围内接线，不受用户锁定影响
  linkNodes: edge => void linkNodes(edge, { allowLocked: true }),
  isContentNode,
  setCenter,
  setViewport,
  viewport,
  inspectorOpen,
  historySuspended: suspended,
  resolveSubject: resolvePracticeSubject,
  resolveTalkingModel: resolvePracticeTalkingModel,
})
const practiceSession = practice.session
const practiceView = practice.view
/**
 * 跟练中画布只读的总开关（不并入 canvasLocked：那个还管 Dock 锁按钮与 panOnDrag，
 * 构成跟练的场景必须保留平移与缩放这两条读操作）。
 */
const practiceLocked = computed(() => practiceSession.value.active)
const lessonVisible = computed(() => practiceLocked.value && !!practiceSession.value.scriptId && !practiceSession.value.minimized)
const lessonCompact = useMediaQuery(PRACTICE_COMPACT_QUERY)
const lessonBounds = computed(() => {
  const ids = new Set(practiceView.value.nodes.map(node => node.id))
  return nodesBounds(nodes.value.filter(node => ids.has(node.id)), nodes.value)
})
const lessonAllowsInspector = computed(() => {
  if (!practiceLocked.value)
    return true
  const { scriptId, stepIndex } = practiceSession.value
  const step = findPracticeScript(scriptId)?.steps[stepIndex]
  return !lessonCompact.value && !!step?.anchor?.startsWith('inspector')
})

watch(practiceLocked, (active) => {
  if (active) {
    closeAtlas()
    dismissMenus()
  }
})

function applyRemoteNodes(items: { id: string, x: number, y: number }[]) {
  const updates = canvasLivePositionUpdates(
    items,
    nodes.value.map(node => ({ id: node.id, x: node.position.x, y: node.position.y })),
    localDragIds,
  )
  for (const item of updates)
    updateNode(item.id, { position: { x: item.x, y: item.y } })
}

const liveCollab = useCanvasCollab({
  canvasId: () => props.canvasId,
  enabled: () => !practiceLocked.value,
  onNodes: applyRemoteNodes,
  onSaved: (version) => {
    if (nodeDragging || localDragIds.size)
      return
    emit('peer-saved', version)
  },
})
collabSendCursor = liveCollab.sendCursor
collabSendNodes = liveCollab.sendNodes
const livePeople = computed(() => liveCollab.peers.value)

function liveFace(name: string) {
  if (/^\d{3}\*+\d{2,4}$/.test(name))
    return name.replace(/\D/g, '').slice(-2)
  return Array.from(name)[0] || ''
}

function liveCursorName(name: string) {
  if (/^\d{3}\*+\d{2,4}$/.test(name))
    return name.slice(-4)
  return name
}

const liveCursors = computed(() => {
  const now = liveCollab.clock.value
  return liveCollab.peers.value.filter(peer => peer.seen && now - peer.at < 8000)
})
watch(() => [viewport.value.x, viewport.value.y, viewport.value.zoom] as const, () => {
  const vp = viewport.value
  paintLiveCursorLayer({ x: vp.x, y: vp.y, zoom: vp.zoom || 1 })
})

/**
 * 只读闸的统一出口：被跟练拦下时提示一句并返回 true，调用方一行早退即可。
 * 为什么不用 props.readonly / canvasLocked 那两个开关：跟练的写入只允许两路——跟练自己的
 * prepare（走 addNode / linkNodes / updateNodeData，与用户入口共用同一批函数，不能在手底下关掉）
 * 与被回放接管的生成，所以闸必须落在「用户可点的入口」上，而不是落在底层写入函数上。
 */
function nodeLocked(node: CanvasFlowNode | undefined | null) {
  return isNodeLocked(node, nodes.value)
}

function idLocked(id?: string | null) {
  return Boolean(id) && nodeLocked(findNode(id) as CanvasFlowNode | undefined)
}

/** 选区里的内容节点和编组全部锁定时，工具条才整段冻住。混选时未锁的仍可对齐、删除。 */
const selectionLocked = computed(() => {
  const picked = nodes.value.filter(item => item.selected && (isContentNode(item) || isGroupNode(item)))
  return picked.length > 0 && picked.every(item => nodeLocked(item))
})

function selectionWriteBlocked() {
  if (practiceBlocked())
    return true
  return selectionLocked.value
}

function practiceBlocked() {
  if (!practiceLocked.value)
    return false
  notify(t('跟练中画布是只读的：先退出跟练再编辑'))
  return true
}

/** 分镜节点上的多条提示词，拆成右侧一镜一条视频。生成仍走单条视频那条路径。 */
function expandStoryboard(nodeId: string) {
  if (practiceBlocked() || props.readonly || canvasLocked.value)
    return false
  const source = findNode(nodeId) as CanvasFlowNode | undefined
  if (!source || !isContentNode(source) || source.data.kind !== 'storyboard')
    return false
  const abs = absPosition(source, nodes.value)
  const box = nodeSize(source)
  const plan = storyboardExpandPlan(storyboardShotsOf(source.data), {
    x: abs.x,
    y: abs.y,
    w: box.w,
    h: box.h,
  })
  if (!plan.length) {
    notify(t('先写至少一条镜头提示词'), 'error')
    return false
  }
  let made = 0
  for (const item of plan) {
    const id = addNode('video', item.x, item.y, null, {
      label: item.label,
      prompt: item.prompt,
      params: { duration: item.seconds },
    })
    if (!id)
      continue
    made += 1
    linkNodes({ source: nodeId, target: id, sourceHandle: 'out', targetHandle: 'in' }, { force: false, allowLocked: true })
  }
  if (!made)
    return false
  pushHistory()
  notify(t('已拆成 {n} 条视频，到各条上点生成', { n: made }))
  return true
}

provide(CANVAS_STORYBOARD_KEY, expandStoryboard)

/**
 * 顶层别名，不能直接在模板里写 `practice.camera.tweening`：宿主返回的是普通对象，
 * 模板只对顶层绑定做 ref 拆包，链式取值会把 Ref 对象本身当 prop 传下去
 * （Tour 的 directFall 恒为真、聚光永远直落，属静默失效）。
 */
const practiceCamera = practice.camera

const startPractice = practice.start
const exitPractice = practice.exit
/** 场景选择卡上挑了一条剧本（同样是顶层别名：模板里不能写 practice.selectScript） */
const selectPracticeScript = practice.selectScript


function onBlankContext(event: MouseEvent) {
  if (props.readonly || practiceBlocked())
    return
  const el = event.target as HTMLElement
  if (el.closest('input, textarea, [contenteditable="true"]'))
    return
  event.preventDefault()
  if (el.closest('.vue-flow__node, .vue-flow__edge, .canvas-menu, .canvas-ctx, .canvas-inspector, .canvas-hd, .canvas-tools, .canvas-dock, .canvas-help, .cnode'))
    return
  toolMenu.value = false
  showHelp.value = false
  menu.value = null
  nodeMenu.value = null
  const flow = screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  const pos = clampMenu(event.clientX + 4, event.clientY + 4, 220, 280)
  paneMenu.value = {
    x: pos.x,
    y: pos.y,
    flowX: flow.x,
    flowY: flow.y,
  }
}

function onNodeContextMenu({ event, node }: NodeMouseEvent) {
  if (props.readonly || !('clientX' in event))
    return
  // 节点右键菜单里全是编辑动作（删除 / 副本 / 重拍 / 扩展 / 高清 / 发布）：跟练期间整张菜单不开，只提示
  if (practiceBlocked())
    return
  event.preventDefault()
  const target = node as CanvasFlowNode
  if (!isContentNode(target))
    return
  menu.value = null
  paneMenu.value = null
  toolMenu.value = false
  showHelp.value = false
  if (!node.selected) {
    for (const item of nodes.value)
      item.selected = false
    node.selected = true
  }
  // 视频节点还有重拍、续写、超分和发布，给保存入口留足空间。
  const height = target.data.kind === 'video' ? 480 : 320
  const pos = clampMenu(event.clientX + 4, event.clientY + 4, 220, Math.min(height, window.innerHeight - 24))
  nodeMenu.value = {
    nodeId: target.id,
    x: pos.x,
    y: pos.y,
    deleteOnly: target.data.kind === 'director',
  }
}

function onNodeMenuCopy() {
  copySelected()
  nodeMenu.value = null
}

function onNodeMenuDuplicate() {
  duplicateSelected()
  nodeMenu.value = null
}

// 只保存右键命中的当前产物。旧画布的候选结果可能只换了 URL，弹窗还会核对地址、空间和所属人。
const nodeMenuAsset = computed(() => {
  const id = nodeMenu.value?.nodeId
  if (!id || props.readonly || practiceLocked.value || canvasLocked.value)
    return null
  if (selectedGroup.value || selectionLocked.value || canvasNodeUploadingId.value === id)
    return null
  return canvasNodeLibraryAsset(selectedNodes.value, id)
})
const assetSaveTarget = ref<{ id: number, url: string } | null>(null)

function onNodeMenuSaveAsset() {
  assetSaveTarget.value = nodeMenuAsset.value
  nodeMenu.value = null
}

watch([workspaceTeamId, () => props.canvasId, () => props.readonly, practiceLocked], () => {
  assetSaveTarget.value = null
})

/** 视频节点且内容来自资产（上传/生成产物）时可直接发布 */
const publishTarget = ref<{ id: number, name: string, url: string } | null>(null)
/** 组折叠成叠卡时按位置取首张当封面，所以「设为组封面」= 把它排到组内第一位 */
const coverTarget = computed(() => {
  const node = selected.value
  if (!node?.parentNode || !isContentNode(node))
    return null
  const group = nodes.value.find(item => item.id === node.parentNode)
  if (!isGroupNode(group))
    return null
  const kids = nodes.value.filter(item => item.parentNode === group.id)
  if (kids.length < 2)
    return null
  // 排序规则必须和 CanvasGroupNode 的缩略图一致，否则「第一位」和封面显示的不是同一张
  const layout = collapseLayoutForKids(kids, group.data.layout)
  const first = [...kids].sort((a, b) => (layout === 'col'
    ? (a.position.y === b.position.y ? a.position.x - b.position.x : a.position.y - b.position.y)
    : (a.position.x === b.position.x ? a.position.y - b.position.y : a.position.x - b.position.x)))[0]
  return first?.id === node.id ? null : { group, kids, node }
})

const canSetCover = computed(() => {
  const target = coverTarget.value
  return Boolean(target && !nodeLocked(target.node) && !nodeLocked(target.group))
})

// ---- 全景预览 ----
const panoOpen = ref(false)
const panoSrc = ref('')
const panoTitle = ref('')

const panoTarget = computed(() => {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'panorama')
    return null
  const raw = String(node.data.content || '').trim()
  return isMediaUrl(raw) ? { node, url: resolveMediaUrl(raw) } : null
})

const canViewPano = computed(() => Boolean(panoTarget.value))

function openPanorama() {
  nodeMenu.value = null
  const target = panoTarget.value
  if (!target)
    return
  panoSrc.value = target.url
  panoTitle.value = shownNodeName(target.node)
  panoOpen.value = true
}

function onNodeMenuSetCover() {
  nodeMenu.value = null
  const target = coverTarget.value
  if (!target || nodeLocked(target.node) || nodeLocked(target.group))
    return
  const rest = target.kids.filter(item => item.id !== target.node.id)
  layoutGroupChildren(target.group, [target.node, ...rest], target.group.data.layout)
  pushHistory()
}

const canPublishSelected = computed(() => {
  const node = selected.value
  return Boolean(node && isContentNode(node) && (node.data.kind === 'video' || node.data.kind === 'director') && node.data.assetId && node.data.content)
})

function onNodeMenuPublish() {
  const node = selected.value
  nodeMenu.value = null
  if (!node || !isContentNode(node) || !node.data.assetId)
    return
  publishTarget.value = { id: node.data.assetId, name: shownNodeName(node), url: node.data.content }
}

function onNodeMenuRemove() {
  nodeMenu.value = null
  removeSelectedNodes()
}

function selectedRemovableIds() {
  return nodes.value
    .filter(item => item.selected && (isContentNode(item) || isGroupNode(item)) && !nodeLocked(item))
    .map(item => item.id)
}

function syncLockHandles() {
  const list = nodes.value
  for (const node of list) {
    const frozen = isNodeLocked(node, list)
    updateNode(node.id, { draggable: !frozen, connectable: !frozen })
  }
}

function toggleLockSelected() {
  if (props.readonly || canvasLocked.value || practiceBlocked())
    return
  const picked = new Map<string, CanvasFlowNode>()
  for (const node of selectedNodes.value)
    picked.set(node.id, node)
  if (selectedGroup.value)
    picked.set(selectedGroup.value.id, selectedGroup.value)
  const list = [...picked.values()].filter(item => isContentNode(item) || isGroupNode(item))
  if (!list.length)
    return
  const next = !list.every(item => isSelfLocked(item))
  for (const node of list) {
    if (next && isContentNode(node) && node.data.kind === 'text')
      updateNodeData(node.id, { locked: next, mode: 'idle' })
    else
      updateNodeData(node.id, { locked: next })
  }
  syncLockHandles()
  if (next)
    closeOverlaysForNodes(nodes.value.filter(item => nodeLocked(item)).map(item => item.id))
  pushHistory()
}

async function removeSelectedNodes() {
  // 硬闸（不只靠右键菜单的早退）：别的调用点（快捷键、助手、成片失败清理）漏进来时也删不动
  if (canvasLocked.value || practiceLocked.value)
    return
  const ids = selectedRemovableIds()
  if (!ids.length)
    return
  const ok = await confirm({
    title: t('删除节点'),
    message: ids.length === 1
      ? t('确定删除该节点？')
      : t('确定删除这 {n} 个节点？', { n: ids.length }),
    confirmText: t('删除'),
    danger: true,
  })
  if (!ok)
    return
  // 第三个参数连带删掉组里的子节点；不传的话删了组，子节点会变成悬空的孤儿留在画布上
  removeNodes(ids, true, true)
}

// ===== 资产进画布：上传 / 资产库 / 参考 / 风格 / 角色… =====
const picker = reactive({
  open: false,
  mode: 'add' as 'add' | 'attach',
  attach: 'ref' as CanvasAttachKey,
  autoUpload: false,
  title: t('从资产库选择'),
  accept: ['image', 'video', 'audio'] as AssetType[],
  flowX: 0,
  flowY: 0,
  nodeId: '',
  /** 对话附件模式：选中的资产交给回调（输入框上方缩略图），不落画布节点 */
  chatPick: false,
  /** 右键上传的「上传中」占位节点：选完文件先落空节点，上传成功填充、失败撤掉 */
  pendingNodeId: '',
  link: null as null | { source?: string | null, target?: string | null, sourceHandle?: string | null, targetHandle?: string | null },
})

/** 对话附件模式下的资产回调 */
let chatPickHandler: ((assets: Asset[]) => void) | null = null

const canvasMarkPick = useState<CanvasMarkPick>('canvas-mark-pick', emptyMarkPick)
const canvasMarkTap = useState<{ seq: number, nodeId: string, x: number, y: number, box?: CanvasMarkBox } | null>('canvas-mark-tap', () => null)
const canvasNodeView = shallowRef(EMPTY_CANVAS_NODE_VIEW)
let canvasNodeViewStampSeen = ''
function refreshCanvasNodeView() {
  const stamp = canvasNodeViewStamp(nodes.value, canvasMarkPick.value)
  if (stamp === canvasNodeViewStampSeen)
    return
  canvasNodeViewStampSeen = stamp
  canvasNodeView.value = buildCanvasNodeView(nodes.value, canvasMarkPick.value)
}
watch(
  () => canvasNodeViewStamp(nodes.value, canvasMarkPick.value),
  () => {
    if (liveHudStart)
      return
    refreshCanvasNodeView()
    scheduleFullCull()
  },
  { immediate: true },
)
provide(CANVAS_NODE_VIEW_KEY, canvasNodeView)
provide(CANVAS_ZOOM_KEY, () => viewport.value.zoom || 1)
/** 原片时长（秒），悬浮条估复刻扣分用 */
const viralSourceSeconds = ref(0)
/** 用户在悬浮条上手动选的画幅和清晰度；空串表示用原片比例和模型默认清晰度。时长跟分镜走，不在这里选 */
const viralRatioPick = ref('')
const viralResolutionPick = ref('')
const textPickOpen = ref(false)
const helpOpen = ref(false)
const presetOpen = ref(false)
/** 宫格与故事板预设：需要参考图的那几条在没有上游图时不列出来 */
const gridOpen = ref(false)
/** 宫格切分：拖分割线把一张宫格图拆成切片 */
const gridSplitOpen = ref(false)
const gridSplitNodeId = ref('')
/** 提示词优化：文本任务改写后弹对照，用户决定填回 */
const optimizeOpen = ref(false)
const optimizeBusy = ref(false)
const optimizeNodeId = ref('')
const optimizeOriginal = ref('')
const optimizeResult = ref('')
const optimizeError = ref('')
const optimizeModel = ref('')
/** 这次改写预计扣的积分（按文本模型单价估），弹窗里给用户看一眼 */
const optimizePoints = ref(0)
const tuneOpen = ref(false)
const tuneNodeId = ref('')
const tunePrompt = ref('')
const tuneTarget = ref('')
const tuneVideoMode = ref('t2v')
const tuneParams = ref<Record<string, unknown>>({})
const tuneMedia = ref<Array<{ id: string, kind: 'image' | 'video' | 'audio', role: string, url?: string, name?: string, assetId?: number }>>([])

/** 分镜组拼接：多选的图片按阅读顺序拼成一张宫格图 */
const montageOpen = ref(false)
const montageSources = computed<MontageSource[]>(() => {
  const picked = selectedNodes.value.filter(isContentNode).filter(node => node.data.kind === 'image' && Number(node.data.assetId) > 0)
  return montageOrder(picked.map((node) => {
    const abs = absPosition(node, nodes.value)
    const size = nodeSize(node)
    return {
      id: node.id,
      assetId: Number(node.data.assetId),
      url: nodeImageUrl(node),
      label: shownNodeName(node),
      x: abs.x,
      y: abs.y,
      w: size.w,
      h: size.h,
    }
  }))
})
const montageAvailable = computed(() => montageReady(selectedNodes.value.filter(isContentNode).map(node => ({ kind: node.data.kind, assetId: node.data.assetId }))))

/** 多段合成一条：多选的视频按阅读顺序排，确认后走 compose 接口 */
const composeOpen = ref(false)
const composeSources = computed<ComposeSource[]>(() => {
  const picked = selectedNodes.value.filter(isContentNode).filter(node => node.data.kind === 'video' && Number(node.data.assetId) > 0)
  return composeOrder(picked.map((node) => {
    const abs = absPosition(node, nodes.value)
    const size = nodeSize(node)
    return {
      id: node.id,
      assetId: Number(node.data.assetId),
      url: nodeMediaUrl(node),
      label: shownNodeName(node),
      x: abs.x,
      y: abs.y,
      w: size.w,
      h: size.h,
      duration: composeClipDuration(node.data.params),
      trimIn: Number(node.data.trimIn) || 0,
      trimOut: Number(node.data.trimOut) || 0,
      ratio: nodeRatio(node.data.params),
    }
  }))
})
const composeAvailable = computed(() =>
  composeReady(selectedNodes.value.filter(isContentNode).map(node => ({ kind: node.data.kind, assetId: node.data.assetId }))))

/** 浏览器拼接：至少两段已经有画面的视频，不看合成接口开没开 */
const mergeClipList = computed(() => {
  const picked = selectedNodes.value.filter(isContentNode).filter(node => node.data.kind === 'video' && nodeMediaUrl(node))
  return mergeVideoOrder(picked.map((node) => {
    const abs = absPosition(node, nodes.value)
    const size = nodeSize(node)
    return {
      id: node.id,
      url: nodeMediaUrl(node),
      x: abs.x,
      y: abs.y,
      w: size.w,
      h: size.h,
      shotIndex: mergeShotIndex(node.data),
      parentId: node.parentNode,
    }
  }))
})
const mergeReady = computed(() => mergeClipList.value.length >= 2)
const composeAudioSources = computed(() => {
  const out: ComposeAudioSource[] = []
  for (const node of nodes.value) {
    if (!isContentNode(node) || node.data.kind !== 'audio')
      continue
    const assetId = Number(node.data.assetId) || 0
    if (assetId <= 0)
      continue
    out.push({
      id: node.id,
      assetId,
      label: shownNodeName(node),
      preferred: isPreferredComposeBgm(node.data.params),
    })
  }
  out.sort((a, b) => Number(b.preferred) - Number(a.preferred))
  return out
})
const composeSubtitleSources = computed(() => subtitleSourceNodes(nodes.value))
const gridItems = computed(() => {
  const node = selected.value
  const hasRef = Boolean(node && isContentNode(node)
    && (connectedRefThumbs(node.id).length || uploadedRefList(node.data).length))
  return gridPresetsFor(hasRef).map(item => ({ id: item.id, label: t(item.label), hint: t(item.hint), meta: item.ratio }))
})
const camLibOpen = ref(false)
/** 风格库（API.md 34）：选一个运营配好的整体风格，生成时片段接在提示词末尾 */
const styleLibOpen = ref(false)
/** 风格库这次是给谁选的：空 = 当前节点，extend = 续写弹窗，chat = 对话栏 */
const stylePickFor = ref<'' | 'extend' | 'chat'>('')
/** 我的风格（API.md 34.5）：编辑弹窗由工作区托管，风格库弹窗留在底下 */
const styleEditOpen = ref(false)
const styleEditTarget = ref<Style | null>(null)
const styleEditPreset = ref<StylePreset | null>(null)
/** 这次编辑弹窗是「从当前图定风格」打开的：保存后直接套用到节点 */
const styleEditFromExtract = ref(false)
/** 保存 / 编辑后递增，风格库据此重拉「我的」 */
const styleMineVersion = ref(0)
const styleExtractBusy = ref(false)
let styleExtractSeq = 0
/** 风格库「从当前图定风格」的来源：当前选中的有图图片节点 */
const styleSourceImage = computed(() => {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'image')
    return null
  const url = currentImageSrc(node)
  return url ? { url, assetId: Number(node.data.assetId) || undefined } : null
})
const cameraOpen = ref(false)
const boardPickOpen = ref(false)
const FX_PRESETS = computed(() => [
  { id: '', label: t('无特效') },
  ...FX_PRESET_ITEMS.map(item => ({ id: item.id, label: t(item.label) })),
])

const inspectorChipState = computed(() => {
  const node = selected.value
  const data = node && isContentNode(node) ? node.data : null
  const hasLinkedRef = Boolean(node && isContentNode(node) && connectedRefThumbs(node.id).length)
  return {
    ref: Boolean(hasLinkedRef || uploadedRefList(data).length),
    style: Boolean(data?.styleUrl),
    mark: Boolean(data?.markUrl || data?.markElements?.length),
    voice: Boolean(data?.voiceUrl),
    cast: Boolean(data?.castUrl),
    set: Boolean(data?.setUrl),
    last: Boolean(data?.lastUrl),
    cam: Boolean(cameraMovesOf(data).length || hasCameraToken(data?.prompt)),
    fx: Boolean(data?.fxPreset),
    stylelib: Boolean(data?.stylePreset),
    lens: Boolean(data?.camera?.on),
  }
})

const ATTACH_THUMB_LABEL: Record<CanvasAttachKey, string> = {
  ref: t('参考'),
  first: t('首帧'),
  last: t('尾帧'),
  style: t('风格'),
  voice: t('音色'),
  cast: t('角色'),
  set: t('场景'),
}

const boardPickItems = computed(() => {
  const current = selected.value
  if (!current || !isContentNode(current))
    return []
  const wantAudio = current.data.kind === 'audio'
  const items: Array<{ id: string, label: string, url: string, kind: 'image' | 'video' | 'audio' }> = []
  for (const node of nodes.value) {
    if (node.id === current.id || !isContentNode(node))
      continue
    if (wantAudio) {
      if (node.data.kind !== 'audio')
        continue
    }
    else if (node.data.kind !== 'image' && node.data.kind !== 'video' && node.data.kind !== 'audio') {
      continue
    }
    const raw = nodeMediaUrl(node)
    if (!raw)
      continue
    const kind = node.data.kind === 'audio' ? 'audio' as const : node.data.kind === 'video' ? 'video' as const : 'image' as const
    if (refAddIssue(current, kind))
      continue
    items.push({
      id: node.id,
      label: shownNodeName(node),
      url: resolveMediaUrl(raw),
      kind,
    })
  }
  return items
})

type RefMediaKind = 'image' | 'video' | 'audio'

function refModeFor(node: CanvasFlowNode & { data: CanvasNodeData }, kind: RefMediaKind) {
  // 自动选中的帧模式继续按图片总数判断，分次连线和一次多选使用同一上限。
  const { videoMode, autoVideoMode, lastUrl } = node.data
  if (kind === 'image' && autoVideoMode && autoVideoMode === videoMode && !lastUrl)
    return 't2v'
  return node.data.kind === 'image' ? 'imageRef' : String(node.data.videoMode || 'reference')
}

function refSupportFor(node: CanvasFlowNode & { data: CanvasNodeData }, model = node.data.model) {
  const name = String(model || '').trim()
  const detail = peekModelDetail(name)
  const listed = generationModels.value.find(item => item.model === name)
  return canvasRefSupport({
    kind: node.data.kind,
    detail: detail?.params ? detail : null,
    imageInput: detail?.image_input || listed?.image_input,
  })
}

async function ensureRefDetail(node: CanvasFlowNode & { data: CanvasNodeData }) {
  const name = String(node.data.model || '').trim()
  if (!name)
    return
  if (!peekModelDetail(name)?.params)
    await loadModelDetail(name)
}

/** 已经挂上的同类参考：连线（含还没地址的占位）和 refItems，尾帧也占一张图 */
function refKindCount(node: CanvasFlowNode & { data: CanvasNodeData }, kind: RefMediaKind) {
  const urls = new Set<string>()
  let count = 0
  for (const edge of edges.value) {
    if (edge.target !== node.id)
      continue
    const src = findNode(edge.source) as CanvasFlowNode | undefined
    if (!src || !isContentNode(src) || src.data.kind !== kind)
      continue
    const url = nodeMediaUrl(src)
    if (url) {
      if (urls.has(url))
        continue
      urls.add(url)
    }
    count += 1
  }
  for (const item of uploadedRefList(node.data)) {
    if (mediaKindOfUrl(item.url) !== kind || urls.has(item.url))
      continue
    urls.add(item.url)
    count += 1
  }
  if (kind === 'image') {
    const last = String(node.data.lastUrl || '').trim()
    if (last && !urls.has(last))
      count += 1
  }
  return count
}

function refAddIssue(node: CanvasFlowNode & { data: CanvasNodeData }, kind: RefMediaKind, extra = 0) {
  return canvasThumbIssue({
    mode: refModeFor(node, kind),
    kind,
    index: refKindCount(node, kind) + extra,
    support: refSupportFor(node),
  })
}

/** 图片、视频、音频都满了或都不支持时，加号不再打开。还有一种能加就留着。 */
function refAddBlocked(node: CanvasFlowNode & { data: CanvasNodeData }) {
  const issues = refAcceptFor(node.data.kind).map(kind => refAddIssue(node, kind))
  if (issues.some(item => !item))
    return ''
  return issues.find(Boolean) || ''
}

function refAcceptOpen(node: CanvasFlowNode & { data: CanvasNodeData }) {
  return refAcceptFor(node.data.kind).filter(kind => !refAddIssue(node, kind))
}

function keepWithinRefLimit<T extends { kind: RefMediaKind }>(node: CanvasFlowNode & { data: CanvasNodeData }, list: T[]) {
  const extra: Record<RefMediaKind, number> = { image: 0, video: 0, audio: 0 }
  const kept: T[] = []
  let dropped = ''
  for (const item of list) {
    const issue = refAddIssue(node, item.kind, extra[item.kind])
    if (issue) {
      dropped = dropped || issue
      continue
    }
    extra[item.kind] += 1
    kept.push(item)
  }
  return { kept, dropped }
}

async function onBoardNodePick(id: string) {
  boardPickOpen.value = false
  const target = selected.value
  const source = findNode(id) as CanvasFlowNode | undefined
  if (!target || !isContentNode(target) || !source || !isContentNode(source))
    return
  if (source.data.kind !== 'image' && !refAcceptFor(target.data.kind).includes(source.data.kind as 'video' | 'audio')) {
    notify(t('这个节点只能用图片作参考'), 'error')
    return
  }
  await ensureRefDetail(target)
  const live = findNode(target.id) as CanvasFlowNode | undefined
  if (!live || !isContentNode(live))
    return
  const mediaKind: RefMediaKind = source.data.kind === 'video' ? 'video' : source.data.kind === 'audio' ? 'audio' : 'image'
  const issue = refAddIssue(live, mediaKind)
  if (issue) {
    notify(t(issue), 'error')
    return
  }
  if (source.data.kind === 'image') {
    if (edges.value.some(edge => (edge.source === source.id && edge.target === target.id) || (edge.source === target.id && edge.target === source.id))) {
      notify(t('该参考已添加'))
      return
    }
    // 加参考只是多一条线，用户写好的提示词不能被上游文本冲掉（手拖连线才是 force 同步）
    linkNodes({
      source: source.id,
      target: target.id,
      sourceHandle: 'out',
      targetHandle: 'in',
    }, { force: false, allowLocked: true })
    pushHistory()
    notify(t('已从画布添加参考：{name}', { name: source.data.label || t('节点') }))
    return
  }
  const url = nodeMediaUrl(source)
  if (!url)
    return
  const items = uploadedRefList(target.data)
  if (items.some(item => item.url === url)) {
    notify(t('该参考已添加'))
    return
  }
  items.push({ assetId: source.data.assetId, url })
  updateNodeData(target.id, syncRefFields(items))
  pushHistory()
  notify(t('已从画布添加参考：{name}', { name: source.data.label || t('节点') }))
}

function refPeer(id: string) {
  const other = findNode(id) as CanvasFlowNode | undefined
  if (!other || !isContentNode(other))
    return null
  return {
    id: other.id,
    kind: other.data.kind,
    assetId: other.data.assetId,
    url: nodeMediaUrl(other),
  }
}

/** 加号上的参考：连进来的图片，以及视频节点上连进来的视频 / 音频（爆款复刻的原片走这里） */
function connectedRefThumbs(nodeId: string) {
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  const targetKind = node && isContentNode(node) ? node.data.kind : undefined
  return canvasConnectedRefs(nodeId, targetKind, edges.value, refPeer).map(item => ({
    key: `edge:${item.edgeId}`,
    url: item.url,
    label: t('参考'),
    kind: item.kind,
    assetId: item.assetId,
    duration: item.kind === 'video'
      ? (Number(mediaSeconds.value[item.assetId ? `asset:${item.assetId}` : '']) || Number(mediaSeconds.value[item.url]) || 0)
      : 0,
  }))
}

const inspectorAttachThumbs = computed(() => {
  const node = selected.value
  if (!node || !isContentNode(node))
    return []
  const data = node.data as any
  const connected = connectedRefThumbs(node.id)
  const linked = new Set(connected.map(item => item.url))
  const uploaded = uploadedRefList(data)
    .filter(item => !linked.has(item.url))
    .map(item => ({
      key: `upload:${item.url}`,
      url: item.url,
      label: t('参考'),
      kind: attachThumbKind('ref', item.url),
      assetId: 0,
      duration: attachThumbKind('ref', item.url) === 'video' ? Number(mediaSeconds.value[item.url]) || 0 : 0,
    }))
  const extras: Array<{ key: string, url: string, label: string, kind: 'image' | 'video' | 'audio', assetId: number, duration: number }> = []
  const seen = new Set(connected.map(item => item.url).concat(uploaded.map(item => item.url)))
  for (const key of ['style', 'cast', 'set', 'voice', 'last'] as CanvasAttachKey[]) {
    const url = String(data[CANVAS_ATTACH_FIELD[key].url] || '').trim()
    if (!url || seen.has(url))
      continue
    seen.add(url)
    const kind = attachThumbKind(key, url)
    extras.push({
      key,
      url,
      label: ATTACH_THUMB_LABEL[key],
      kind,
      assetId: 0,
      duration: kind === 'video' ? Number(mediaSeconds.value[url]) || 0 : 0,
    })
  }
  const thumbs = [...connected, ...uploaded, ...extras]
  // 复刻重试发的是已裁片段。连线保留原片，只能用片段的时长校验。
  if (data.viralReferenceAssetId && data.viralReferenceAssetId !== data.viralSourceAssetId) {
    const source = connected.find(item => item.kind === 'video' && item.assetId === data.viralSourceAssetId)
    if (source)
      source.duration = Number(mediaSeconds.value[`asset:${data.viralReferenceAssetId}`]) || 0
  }
  const uniq = new Set<string>()
  return thumbs.filter((item) => {
    const mark = item.url || item.key
    if (!mark || uniq.has(mark))
      return false
    uniq.add(mark)
    return true
  })
})

watch(inspectorAttachThumbs, (thumbs) => {
  for (const thumb of thumbs) {
    if (thumb.kind !== 'video' || !thumb.url)
      continue
    const assetKey = thumb.assetId ? `asset:${thumb.assetId}` : ''
    if (((assetKey && mediaSeconds.value[assetKey]) || 0) > 0 || (mediaSeconds.value[thumb.url] || 0) > 0)
      continue
    void probeMediaDuration(thumb.url).then((seconds) => {
      if (!(seconds > 0))
        return
      rememberMediaSeconds(thumb.url, seconds)
      if (assetKey)
        rememberMediaSeconds(assetKey, seconds)
    }).catch(() => {})
  }
})

/** 上传素材的名字：从地址里取文件名，没有就留空交给 dedupeRefNames 兜底 */
function refNameOfUrl(url: string) {
  const path = String(url || '').split('?')[0] || ''
  const file = path.split('/').pop() || ''
  return decodeURIComponent(file.replace(/\.[a-z0-9]+$/i, '')).slice(0, 20)
}

/**
 * 智能引用候选（API.md 31.2）：顺序与 buildTaskInputs 里的参考顺序一致，
 * 提示词里打到素材名就能 Tab 引用，@ 选回来的素材也靠它落标签。
 * 这段和模板里的 :refs 绑定缺一不可：丢了 AutoLink 就没有候选。
 */
const inspectorRefs = computed<RefCandidate[]>(() => {
  const node = selected.value
  if (!node || !isContentNode(node))
    return []
  const items: Array<{ name: string, kind: RefCandidate['kind'], url?: string }> = []
  for (const item of canvasConnectedRefs(node.id, node.data.kind, edges.value, refPeer)) {
    const src = findNode(item.id) as CanvasFlowNode | undefined
    const name = src && isContentNode(src) ? shownNodeName(src) : ''
    items.push({ name, kind: item.kind, url: item.kind === 'image' ? item.url : undefined })
  }
  for (const item of uploadedRefList(node.data)) {
    const kind = mediaKindOfUrl(item.url)
    const name = String((item as { name?: string }).name || '').trim().slice(0, 20) || refNameOfUrl(item.url)
    items.push({ name, kind, url: kind === 'image' ? item.url : undefined })
  }
  return dedupeRefNames(items)
})

/** 手机左侧工具栏占到 92px，新增节点和适应屏幕都以剩余区域为准。 */
const mobileStage = useMediaQuery(`(max-width: ${VISUAL_VIEWPORT_NARROW_PX}px)`)
const stageInsets = computed(() => mobileStage.value ? { left: 92, right: 0 } : props.chatInsets)

function centerFlowPoint(kind?: CanvasNodeKind) {
  const size = mobileStage.value && kind ? canvasStageSize(kind) : null
  const offset = size ? { x: size.w / 2, y: size.h / 2 } : undefined
  return canvasCenterFlowPoint(viewport.value, dimensions.value, offset, stageInsets.value)
}

/**
 * 整图落点（契约 3.5）：有选中节点 → 选中节点包围盒右侧 80px（与 add_node 的落点口径一致）；
 * 空画布 / 有内容但没选中 → 视口中心。
 */
function graphOriginPoint() {
  const picked = selectedNodes.value.filter(isContentNode)
  if (!picked.length)
    return centerFlowPoint()
  let right = Number.NEGATIVE_INFINITY
  let top = Number.POSITIVE_INFINITY
  for (const node of picked) {
    const abs = absPosition(node, nodes.value)
    const box = nodeSize(node)
    right = Math.max(right, abs.x + box.w)
    top = Math.min(top, abs.y)
  }
  return { x: right + 80, y: top }
}

// ===== 工作流模板（API.md 31.1）=====
const workflowPanelOpen = ref(false)
const workflowSaving = ref(false)
/** 存完一条就让面板重新拉列表 */
const workflowRefreshAt = ref(0)

/** 存为工作流的选区：打组时取组内节点，否则取多选中的内容节点 */
function workflowPicked(): Array<CanvasFlowNode & { data: CanvasNodeData }> {
  const group = selectedGroup.value
  if (group && isGroupNode(group))
    return nodes.value.filter((node): node is CanvasFlowNode & { data: CanvasNodeData } => node.parentNode === group.id && isContentNode(node))
  return nodes.value.filter((node): node is CanvasFlowNode & { data: CanvasNodeData } => Boolean(node.selected) && isContentNode(node))
}

async function saveWorkflow(pickedOverride?: Array<CanvasFlowNode & { data: CanvasNodeData }>) {
  if (workflowSaving.value)
    return
  const picked = pickedOverride ?? workflowPicked()
  if (picked.length < 2) {
    notify(t('请先选中两个以上有连线的节点'), 'error')
    return
  }
  if (picked.length > WORKFLOW_NODE_MAX) {
    notify(t('一个工作流最多 {n} 个节点', { n: WORKFLOW_NODE_MAX }), 'error')
    return
  }
  const ids = new Set(picked.map(node => node.id))
  const graph = buildWorkflowGraph(
    picked.map((node) => {
      const abs = absPosition(node, nodes.value)
      const size = nodeSize(node)
      return {
        id: node.id,
        kind: node.data.kind,
        x: abs.x,
        y: abs.y,
        width: size.w,
        height: size.h,
        data: cloneContentNodeData(node.data) as unknown as Record<string, any>,
      }
    }),
    (edges.value as Array<{ source: string, target: string, sourceHandle?: string | null, targetHandle?: string | null }>)
      .filter(edge => ids.has(edge.source) && ids.has(edge.target))
      .map(edge => ({
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle || 'out',
        targetHandle: edge.targetHandle || 'in',
      })),
  )
  if (!graph.edges.length) {
    notify(t('选中的节点之间还没有连线，连起来才是工作流'), 'error')
    return
  }
  workflowSaving.value = true
  try {
    const res = await workflowApi.create({
      name: defaultWorkflowName(graph.nodes, t),
      cover_url: workflowCover(graph.nodes),
      graph,
    })
    if (!res?.success) {
      notify(res?.message || t('保存失败'), 'error')
      return
    }
    notify(t('已存为工作流，可在左侧「工作流」里改名或发送到画布'))
    workflowRefreshAt.value = Date.now()
  }
  finally {
    workflowSaving.value = false
  }
}

/** 发送到画布：整套节点与连线落到视口中心 */
function applyWorkflowToCanvas(graph: CanvasWorkflowGraph) {
  if (!isUsableWorkflowGraph(graph)) {
    notify(t('这个工作流是空的'), 'error')
    return
  }
  const origin = centerFlowPoint()
  // applyWorkflowGraph 会把节点 kind 写进 data。只拷 data 的话，跟练和卡片都认不出这是图片还是视频。
  const placed = applyWorkflowGraph(graph, origin, nextId)
  const created: CanvasFlowNode[] = placed.nodes.map(node => ({
    ...node,
    selected: true,
    data: cloneContentNodeData(node.data as any),
  }))
  for (const node of nodes.value)
    node.selected = false
  addNodes(created)
  let n = 0
  for (const edge of placed.edges) {
    addEdges({
      ...defaultEdgeOptions,
      id: `e-${edge.source}-${edge.target}-${Date.now()}-${n++}`,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle || 'out',
      targetHandle: edge.targetHandle || 'in',
    })
  }
  pushHistory()
  notify(t('工作流已发送到画布'))
}

async function onWorkflowUse(id: number) {
  if (practiceBlocked())
    return
  const res = await workflowApi.detail(id)
  if (!res?.success || !res.data?.graph) {
    notify(res?.message || t('加载失败'), 'error')
    return
  }
  workflowPanelOpen.value = false
  applyWorkflowToCanvas(res.data.graph)
}

function openAssetPicker(opts: Partial<Omit<typeof picker, 'chatPick' | 'open'>> & { mode: 'add' | 'attach', chatPick?: (assets: Asset[]) => void }) {
  // 上传 / 资产落图的唯一收口：对话栏、检查器 chips、工具轨、右键菜单四路都过它，
  // 所以闸放在这一处就够（跟练期间连上传框都不打开）
  if (practiceBlocked())
    return
  const center = centerFlowPoint()
  picker.mode = opts.mode ?? 'add'
  picker.attach = opts.attach ?? 'ref'
  picker.autoUpload = opts.autoUpload ?? false
  picker.title = opts.title ?? (picker.mode === 'attach' ? t('选择参考资产') : t('从资产库选择'))
  picker.accept = opts.accept ?? ['image', 'video', 'audio']
  picker.flowX = opts.flowX ?? center.x
  picker.flowY = opts.flowY ?? center.y
  picker.nodeId = opts.nodeId ?? ''
  picker.link = opts.link ?? null
  picker.pendingNodeId = ''
  chatPickHandler = opts.chatPick ?? null
  picker.chatPick = Boolean(opts.chatPick)
  if (picker.open) {
    picker.open = false
    nextTick(() => {
      picker.open = true
    })
    return
  }
  picker.open = true
}

function refNodeSize(kind: 'image' | 'video' | 'audio', asset: { width?: number, height?: number }) {
  if ((kind === 'image' || kind === 'video') && Number(asset.width) > 0 && Number(asset.height) > 0)
    return canvasFitMediaSize(Number(asset.width), Number(asset.height))
  const stage = canvasStageSize(kind)
  return stage ? { w: stage.w, h: stage.h } : { w: 320, h: kind === 'audio' ? 118 : 180 }
}

function fileRefKind(file: File): 'image' | 'video' | 'audio' | '' {
  if (file.type.startsWith('video/'))
    return 'video'
  if (file.type.startsWith('audio/'))
    return 'audio'
  if (file.type.startsWith('image/'))
    return 'image'
  return ''
}

/** 参考节点落在目标左侧。目标所在的组不参与避让，避免整组把新卡片挤到很远 */
function refUploadSlots(node: CanvasFlowNode, sizes: Array<{ w: number, h: number }>) {
  const abs = absPosition(node, nodes.value)
  const box = nodeSize(node)
  const ancestors = new Set<string>()
  let parentId = node.parentNode
  while (parentId && !ancestors.has(parentId)) {
    ancestors.add(parentId)
    parentId = findNode(parentId)?.parentNode
  }
  const occupied = nodes.value
    .filter(item => item.id !== node.id && !ancestors.has(item.id))
    .map((item) => {
      const pos = absPosition(item, nodes.value)
      const size = nodeSize(item)
      return { x: pos.x, y: pos.y, w: size.w, h: size.h }
    })
  return canvasSlotsLeftOf({ x: abs.x, y: abs.y, w: box.w, h: box.h }, sizes, occupied)
}

/** 这张素材已经是当前节点的参考（上游连线，或资产库挂在 refItems 上的） */
function refAlreadyAttached(node: CanvasFlowNode & { data: CanvasNodeData }, asset: Asset) {
  for (const edge of edges.value) {
    if (edge.target !== node.id)
      continue
    const peer = findNode(edge.source) as CanvasFlowNode | undefined
    if (!peer || !isContentNode(peer))
      continue
    if ((asset.id > 0 && peer.data.assetId === asset.id) || (asset.url && peer.data.content === asset.url))
      return true
  }
  return uploadedRefList(node.data).some(item => item.url === asset.url || (asset.id > 0 && item.assetId === asset.id))
}

/** 选完文件立刻在左侧放一个空节点并连上，上传中的转圈画在这张卡片上 */
function beginAttachedRefUpload(file: File) {
  const target = findNode(picker.nodeId) as CanvasFlowNode | undefined
  if (!target || !isContentNode(target))
    return
  const kind = fileRefKind(file)
  if (!kind || !refAcceptFor(target.data.kind).includes(kind))
    return
  const issue = refAddIssue(target, kind)
  if (issue) {
    notify(t(issue), 'error')
    return
  }
  const slot = refUploadSlots(target, [refNodeSize(kind, {})])[0]
  if (!slot)
    return
  let id: string | null = null
  gate.lock = true
  try {
    id = addNode(kind, slot.x, slot.y, null, { label: file.name })
    if (id) {
      linkNodes({
        source: id,
        target: target.id,
        sourceHandle: 'out',
        targetHandle: 'in',
      }, { force: false, allowLocked: true })
    }
  }
  finally {
    gate.lock = false
  }
  if (!id)
    return
  picker.pendingNodeId = id
  canvasNodeUploadingId.value = id
  const keepId = target.id
  const createdId = id
  nextTick(() => {
    if (findNode(createdId))
      pushHistory()
    nextTick(() => {
      const createdNode = findNode(createdId)
      if (createdNode)
        createdNode.selected = false
      const stay = findNode(keepId)
      if (stay)
        stay.selected = true
    })
  })
}

function linkRefNode(sourceId: string, targetId: string) {
  if (edges.value.some(edge => edge.source === sourceId && edge.target === targetId))
    return
  linkNodes({
    source: sourceId,
    target: targetId,
    sourceHandle: 'out',
    targetHandle: 'in',
  }, { force: false, allowLocked: true })
}

/**
 * 本地上传的参考：左侧占位节点在选文件时已经连上，这里只把传完的素材填进去。
 * 没有占位（或占位已被撤掉）时再补一张节点。当前节点收不了的类型仍写进 refItems。
 */
function attachUploadedRefs(node: CanvasFlowNode & { data: CanvasNodeData }, picked: Asset[]) {
  const accept = refAcceptFor(node.data.kind)
  const linked: Asset[] = []
  const loose: Asset[] = []
  for (const asset of picked) {
    const kind = assetNodeKind(asset)
    if ((kind !== 'image' && kind !== 'video' && kind !== 'audio') || !accept.includes(kind)) {
      loose.push(asset)
      continue
    }
    if (refAlreadyAttached(node, asset))
      continue
    linked.push(asset)
  }
  const pendingId = picker.pendingNodeId
  if (pendingId)
    picker.pendingNodeId = ''
  const pending = pendingId ? findNode(pendingId) as CanvasFlowNode | undefined : undefined
  const pendingReady = Boolean(pending && isContentNode(pending))
  const fresh = (pendingReady ? linked.slice(1) : linked).flatMap((asset) => {
    const kind = assetNodeKind(asset)
    if (kind !== 'image' && kind !== 'video' && kind !== 'audio')
      return []
    return [{ asset, kind }]
  })
  const { kept, dropped } = keepWithinRefLimit(node, fresh)
  const keptAssets = kept.map(item => item.asset)
  if (pendingReady && linked[0])
    linked.splice(0, linked.length, linked[0], ...keptAssets)
  else
    linked.splice(0, linked.length, ...keptAssets)
  const extra: Record<RefMediaKind, number> = { image: 0, video: 0, audio: 0 }
  for (const asset of (pendingReady ? linked.slice(1) : linked)) {
    const kind = assetNodeKind(asset)
    if (kind === 'image' || kind === 'video' || kind === 'audio')
      extra[kind] += 1
  }
  let limitNote = dropped
  const looseKept: Asset[] = []
  for (const asset of loose) {
    const kind = assetNodeKind(asset)
    if (kind !== 'image' && kind !== 'video' && kind !== 'audio') {
      looseKept.push(asset)
      continue
    }
    const over = refAddIssue(node, kind, extra[kind])
    if (over) {
      limitNote = limitNote || over
      continue
    }
    extra[kind] += 1
    looseKept.push(asset)
  }
  loose.splice(0, loose.length, ...looseKept)
  const created: string[] = []
  const attachedNames: string[] = []
  if (pending && isContentNode(pending)) {
    const asset = linked.shift()
    if (!asset) {
      onPickerUploadFail(pending.id)
    }
    else {
      const kind = assetNodeKind(asset)
      applyMediaNodeSize(pending.id, asset.width, asset.height)
      updateNodeData(pending.id, {
        ...(kind && kind !== pending.data.kind ? { kind } : {}),
        label: asset.name,
        content: asset.url,
        assetId: asset.id,
      })
      linkRefNode(pending.id, node.id)
      attachedNames.push(asset.name)
    }
  }
  if (!linked.length && !loose.length && !attachedNames.length) {
    notify(limitNote ? t(limitNote) : t('该参考素材已添加'), limitNote ? 'error' : 'neutral')
    return
  }
  const sizes = linked.map((asset) => {
    const kind = assetNodeKind(asset)
    return refNodeSize(kind === 'video' || kind === 'audio' ? kind : 'image', asset)
  })
  const slots = linked.length ? refUploadSlots(node, sizes) : []
  gate.lock = true
  try {
    linked.forEach((asset, index) => {
      const kind = assetNodeKind(asset)
      if (kind !== 'image' && kind !== 'video' && kind !== 'audio')
        return
      const slot = slots[index]
      if (!slot)
        return
      const id = addNode(kind, slot.x, slot.y, null, {
        label: asset.name,
        content: asset.url,
        assetId: asset.id,
      })
      if (!id)
        return
      applyMediaNodeSize(id, asset.width, asset.height)
      linkRefNode(id, node.id)
      created.push(id)
      attachedNames.push(asset.name)
    })
    if (loose.length) {
      const items = uploadedRefList(node.data)
      let added = 0
      for (const asset of loose) {
        if (items.some(item => item.url === asset.url || item.assetId === asset.id))
          continue
        items.push({ assetId: asset.id, url: asset.url, name: asset.name })
        attachedNames.push(asset.name)
        added += 1
      }
      if (added)
        updateNodeData(node.id, syncRefFields(items))
    }
  }
  finally {
    gate.lock = false
  }
  if (!attachedNames.length) {
    notify(limitNote ? t(limitNote) : t('该参考素材已添加'), limitNote ? 'error' : 'neutral')
    return
  }
  pushHistory()
  const keepId = node.id
  // addNode 会在下一拍把新节点选中；再等一拍把选区还回当前节点，检查器不用跟着跳走
  nextTick(() => {
    nextTick(() => {
      for (const id of created) {
        const createdNode = findNode(id)
        if (createdNode)
          createdNode.selected = false
      }
      const target = findNode(keepId)
      if (target)
        target.selected = true
    })
  })
  if (limitNote)
    notify(t(limitNote), 'error')
  else {
    notify(attachedNames.length === 1
      ? t('已设置参考素材：{name}', { name: attachedNames[0] })
      : t('已添加 {n} 个参考素材', { n: attachedNames.length }))
  }
}

async function onAssetPicked(list: Asset[]) {
  picker.open = false
  canvasNodeUploadingId.value = ''
  const picked = (list || []).filter(Boolean)
  if (!picked.length)
    return
  // 对话附件模式：资产交给对话区做输入框上方缩略图，不落画布
  if (picker.chatPick && chatPickHandler) {
    const handler = chatPickHandler
    chatPickHandler = null
    picker.chatPick = false
    handler(picked)
    return
  }
  if (smartEditPick.value) {
    smartEditPick.value = false
    const images = picked.filter(item => item.type === 'image')
    if (!images.length) {
      notify(t('请选择图片'), 'error')
      return
    }
    const next = [...smartEditRefs.value]
    let added = 0
    for (const asset of images) {
      if (next.some(item => item.assetId === asset.id || item.url === asset.url))
        continue
      next.push({ assetId: asset.id, url: asset.url })
      added++
    }
    if (!added) {
      notify(t('该参考图已添加'))
      return
    }
    smartEditRefs.value = next
    return
  }
  if (picker.mode === 'attach') {
    const node = findNode(picker.nodeId) as CanvasFlowNode | undefined
    if (!node || !isContentNode(node))
      return
    const field = CANVAS_ATTACH_FIELD[picker.attach]
    await ensureRefDetail(node)
    const live = findNode(node.id) as CanvasFlowNode | undefined
    if (!live || !isContentNode(live))
      return
    if (picker.attach === 'first' || picker.attach === 'last') {
      const support = refSupportFor(live)
      const role = picker.attach === 'last' ? 'last_frame' : 'first_frame'
      if (support.known && !support.roles.has(role)) {
        notify(t(picker.attach === 'last' ? '当前模型不支持尾帧' : '当前模型不支持首帧'), 'error')
        return
      }
    }
    if (picker.attach === 'first') {
      const asset = picked[picked.length - 1]!
      updateNodeData(live.id, syncRefFields([{ assetId: asset.id, url: asset.url }]))
      pushHistory()
      notify(t('已设置首帧：{name}', { name: asset.name }))
      return
    }
    if (picker.attach === 'ref') {
      // 本地上传：落成上游节点再连进来。参考关系只认连线，和从画布选图是同一条路
      if (picker.autoUpload) {
        attachUploadedRefs(live, picked)
        return
      }
      const candidates = picked.flatMap((asset) => {
        const kind = assetNodeKind(asset)
        if (kind !== 'image' && kind !== 'video' && kind !== 'audio')
          return []
        if (!refAcceptFor(live.data.kind).includes(kind))
          return []
        return [{ asset, kind }]
      })
      const { kept, dropped } = keepWithinRefLimit(live, candidates)
      const items = uploadedRefList(live.data)
      const names: string[] = []
      for (const { asset } of kept) {
        if (items.some(item => item.url === asset.url || item.assetId === asset.id))
          continue
        // 名字一起记：智能引用的标签用它，比从 OSS 地址里抠出来的一串 key 好认
        items.push({ assetId: asset.id, url: asset.url, name: asset.name })
        names.push(asset.name)
      }
      if (!names.length) {
        notify(dropped ? t(dropped) : t('该参考素材已添加'), dropped ? 'error' : 'neutral')
        return
      }
      updateNodeData(live.id, syncRefFields(items))
      pushHistory()
      if (dropped)
        notify(t(dropped), 'error')
      else {
        notify(names.length === 1
          ? t('已设置参考素材：{name}', { name: names[0] })
          : t('已添加 {n} 个参考素材', { n: names.length }))
      }
      return
    }
    const asset = picked[picked.length - 1]!
    updateNodeData(node.id, { [field.id]: asset.id, [field.url]: asset.url })
    pushHistory()
    const done = picker.attach === 'style'
      ? t('已设置风格：{name}', { name: asset.name })
      : picker.attach === 'voice'
        ? t('已设置音色：{name}', { name: asset.name })
        : picker.attach === 'cast'
          ? t('已设置角色：{name}', { name: asset.name })
          : picker.attach === 'set'
            ? t('已设置场景：{name}', { name: asset.name })
            : picker.attach === 'last'
              ? t('已设置尾帧：{name}', { name: asset.name })
            : t('已设置参考素材：{name}', { name: asset.name })
    notify(done)
    return
  }
  if (picker.nodeId) {
    const asset = picked[picked.length - 1]!
    const node = findNode(picker.nodeId) as CanvasFlowNode | undefined
    if (!node || !isContentNode(node))
      return
    applyMediaNodeSize(node.id, asset.width, asset.height)
    const replacing = Boolean(node.data.content?.trim() && isMediaUrl(node.data.content))
    updateNodeData(node.id, {
      content: asset.url, assetId: asset.id, label: asset.name,
      ...(node.data.kind === 'video' && node.data.assetId !== asset.id
        ? { viralPlan: undefined, viralAnalysisJob: undefined, remakeGroup: undefined, remakeLocal: undefined, remakeVersions: undefined, remakeOptions: undefined }
        : {}),
    })
    pushHistory()
    notify(replacing
      ? (asset.type === 'image'
          ? t('已替换图片')
          : asset.type === 'video'
            ? t('已替换视频')
            : asset.type === 'audio' ? t('已替换音频') : t('已添加到节点'))
      : t('已添加到节点'))
    nextTick(() => {
      const found = findNode(node.id)
      if (found)
        addSelectedNodes([found])
    })
    return
  }
  const link = picker.link
  const ids: string[] = []
  let offset = 0
  // 右键上传已经先落了「上传中」占位节点：填充它，不再新建
  const placeholderId = picked.length === 1 ? picker.pendingNodeId : ''
  if (placeholderId)
    picker.pendingNodeId = ''
  for (const asset of picked) {
    let kind = assetNodeKind(asset)
    if (!kind)
      continue
    if (kind === 'image' && picked.length === 1 && isPanoramaRatio(asset.width, asset.height)) {
      const asPano = await confirm({
        title: t('这是一张全景图吗？'),
        message: t('这张图是 {w}×{h}，正好 2:1。作为全景导入可以进球面预览；作为普通图片导入就当一张宽图用。', { w: asset.width, h: asset.height }),
        confirmText: t('作为全景导入'),
        cancelText: t('作为普通图片'),
      })
      if (asPano)
        kind = 'panorama'
    }
    const id = placeholderId || addNode(kind, picker.flowX + offset, picker.flowY, addInto.value)
    if (!id)
      continue
    if (placeholderId) {
      const existing = findNode(placeholderId) as CanvasFlowNode | undefined
      if (existing && isContentNode(existing) && existing.data.kind !== kind)
        updateNodeData(placeholderId, { kind })
    }
    applyMediaNodeSize(id, asset.width, asset.height)
    updateNodeData(id, { content: asset.url, assetId: asset.id, label: asset.name })
    ids.push(id)
    offset += 280
  }
  if (!ids.length) {
    if (placeholderId)
      onPickerUploadFail(placeholderId)
    notify(t('该类型素材暂不能放到画布'), 'error')
    return
  }
  pushHistory()
  const first = ids[0]!
  if (link && (link.source || link.target)) {
    nextTick(() => {
      if (link.source)
        linkNodes({ source: link.source, target: first, sourceHandle: link.sourceHandle || 'out', targetHandle: 'in' }, { mode: 'append' })
      else if (link.target)
        linkNodes({ source: first, target: link.target, sourceHandle: 'out', targetHandle: link.targetHandle || 'in' }, { mode: 'append' })
    })
  }
}

function onNodeUpload(nodeId: string) {
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node))
    return
  const kind = node.data.kind
  const imageLike = kind === 'image' || kind === 'panorama'
  const accept: AssetType[] = imageLike
    ? ['image']
    : kind === 'audio'
      ? ['audio']
      : kind === 'video' || kind === 'director'
        ? ['video']
        : ['image', 'video', 'audio']
  const hasMedia = Boolean(node.data.content?.trim() && isMediaUrl(node.data.content))
  // 已有内容时标题按类型说「替换」，空节点保持「上传」
  const replaceTitle = imageLike
    ? t('替换图片')
    : kind === 'audio'
      ? t('替换音频')
      : kind === 'video' || kind === 'director'
        ? t('替换视频')
        : ''
  openAssetPicker({
    mode: 'add',
    autoUpload: true,
    nodeId,
    title: hasMedia ? (replaceTitle || t('替换素材')) : t('上传'),
    accept,
  })
}

const canvasNodeUploadId = useState('canvas-node-upload-id', () => '')
const canvasNodeUploadingId = useState('canvas-node-uploading-id', () => '')
watch(canvasNodeUploadId, (id) => {
  if (!id)
    return
  canvasNodeUploadId.value = ''
  onNodeUpload(id)
})

function onPickerUploading(on: boolean) {
  // 参考图上传的转圈在左侧占位节点上，不能盖到当前节点。
  // 右键上传的占位节点由 onPickerUploadStart 挂状态——这个 watcher 在 upload-start
  // 之后才异步触发，且此时 picker.nodeId 为空，不挡一下会把转圈状态冲掉
  if (picker.pendingNodeId)
    return
  if (picker.mode === 'attach' && picker.attach === 'ref') {
    if (!on)
      canvasNodeUploadingId.value = ''
    return
  }
  canvasNodeUploadingId.value = on && picker.autoUpload && picker.nodeId ? picker.nodeId : ''
}

/** 关掉资产库弹窗：右键上传的占位节点还在上传时保留「上传中」，完成后由 onAssetPicked 填充 */
function onPickerClose() {
  picker.open = false
  smartEditPick.value = false
  if (!picker.pendingNodeId)
    canvasNodeUploadingId.value = ''
}

/**
 * 选完文件先放一个「上传中」空节点，上传完成由 onAssetPicked 填充，失败则撤掉。
 * 空白处上传落在右键位置；给节点加参考则落在它左侧，并立刻连上。
 */
function onPickerUploadStart(file: File) {
  if (picker.chatPick || !picker.autoUpload)
    return
  if (picker.mode === 'attach' && picker.attach === 'ref' && picker.nodeId) {
    beginAttachedRefUpload(file)
    return
  }
  if (picker.mode !== 'add' || picker.nodeId)
    return
  const kind = fileRefKind(file)
  if (!kind)
    return
  const id = addNode(kind, picker.flowX, picker.flowY, addInto.value, { label: file.name })
  if (!id)
    return
  picker.pendingNodeId = id
  canvasNodeUploadingId.value = id
}

function onPickerUploadFail(targetId = picker.pendingNodeId) {
  picker.pendingNodeId = ''
  canvasNodeUploadingId.value = ''
  if (!targetId)
    return
  const node = findNode(targetId)
  if (!node)
    return
  const edgeIds = (edges.value as { id: string, source: string, target: string }[])
    .filter(edge => edge.source === targetId || edge.target === targetId)
    .map(edge => edge.id)
  if (edgeIds.length)
    removeEdges(edgeIds)
  removeNodes([node])
  pushHistory()
}

const canvasDirectorOpenId = useState('canvas-director-open-id', () => '')
watch(canvasDirectorOpenId, (id) => {
  if (!id)
    return
  canvasDirectorOpenId.value = ''
  const node = findNode(id) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node) || node.data.kind !== 'director')
    return
  emit('open-director', id)
})

function onCtxUpload() {
  const origin = paneMenu.value
  paneMenu.value = null
  openAssetPicker({ mode: 'add', autoUpload: true, flowX: origin?.flowX, flowY: origin?.flowY })
}

function onCtxAdd() {
  const origin = paneMenu.value
  paneMenu.value = null
  if (!origin)
    return
  const pos = clampMenu(origin.x, origin.y)
  menu.value = {
    x: pos.x,
    y: pos.y,
    flowX: origin.flowX,
    flowY: origin.flowY,
    variant: 'add',
  }
}

function dismissMenus() {
  menu.value = null
  paneMenu.value = null
  nodeMenu.value = null
  showHelp.value = false
  toolMenu.value = false
  zoomMenu.value = false
  addInto.value = null
}

function onPaneClick() {
  if (ignorePaneClick)
    return
  closeAtlas()
  dismissMenus()
}

const nodePress = { id: '', selected: false, x: 0, y: 0 }

function onWorkspacePointerDown(event: PointerEvent) {
  if (event.button !== 0)
    return
  const el = event.target as HTMLElement | null
  const nodeEl = el?.closest('.vue-flow__node') as HTMLElement | null
  const id = nodeEl?.dataset.id || ''
  const node = id ? nodes.value.find(item => item.id === id) : null
  nodePress.id = id
  nodePress.selected = Boolean(node?.selected)
  nodePress.x = event.clientX
  nodePress.y = event.clientY
  if (!menu.value && !paneMenu.value && !nodeMenu.value && !toolMenu.value && !showHelp.value && !zoomMenu.value)
    return
  if (el?.closest('.canvas-menu, .canvas-ctx, .canvas-help, .canvas-zoom-pop, .canvas-dock__zoom-wrap, .canvas-tools'))
    return
  dismissMenus()
}

/** 点节点本体收起它挂着的工具悬浮条（复刻 / 深度 / 打光 / 多视角 / 抠像 / 三条胶片条）；有关掉才返回 true */
function closeNodeBars(nodeId: string) {
  let closed = false
  const close = (open: { value: boolean }, owner: { value: string }) => {
    if (open.value && owner.value === nodeId) {
      open.value = false
      closed = true
    }
  }
  close(viralOpen, viralNodeId)
  close(depthOpen, depthNodeId)
  close(lightOpen, lightNodeId)
  close(angleOpen, angleNodeId)
  close(mattingOpen, mattingNodeId)
  close(imageHdOpen, imageHdNodeId)
  close(extendStripOpen, extendStripNodeId)
  close(clipStripOpen, clipStripNodeId)
  close(splitStripOpen, splitStripNodeId)
  return closed
}

function onNodeClick({ event, node }: NodeMouseEvent) {
  // 用户自己点了节点（跟练的选中是程序化写的，不走这里）：相机补间让位，不再把画面拖回锚点
  practiceCamera.cancel()
  if (canvasMarkPick.value.open) {
    const kind = (node as any)?.data?.kind
    if (kind !== 'image' && kind !== 'panorama')
      notify(t('只有图片能标记'))
    return
  }
  if (canvasLocked.value || isPanning.value)
    return
  if (node.data?.kind === 'timeline') {
    if (!event.shiftKey)
      timeline.open(node.id)
    return
  }
  timeline.active.value = ''
  // 从星图回到舞台编辑时，保留刚刚定位到的节点选区。
  if (atlasOpen.value || browsingNodeId.value) {
    closeAtlas()
    return
  }
  if (!('clientX' in event))
    return
  const el = event.target as HTMLElement
  if (el.closest('button, input, textarea, .vue-flow__handle, .cnode-player__bar, .cnode-player__full, .cnode__resize, .cnode__editor'))
    return
  // 该节点挂着工具悬浮条（爆款复刻 / 深度提取 / 打光…）：点节点先把条收起来、选中态保留，
  // 让上下的功能条出来；不走下面的取消选中 toggle
  if (closeNodeBars(node.id))
    return
  if (nodePress.id !== node.id || !nodePress.selected)
    return
  if (Math.hypot(event.clientX - nodePress.x, event.clientY - nodePress.y) > 6)
    return
  // vue-flow 的 Partial<Node> 没有 selected 字段，但运行时接受
  updateNode(node.id, { selected: false } as Parameters<typeof updateNode>[1])
}

function dragIdsOf(event: NodeDragEvent) {
  const list = event.nodes?.length ? event.nodes : event.node ? [event.node] : []
  return list.map(item => item.id).filter((id): id is string => Boolean(id))
}

function publishDragPositions(ids: string[]) {
  if (props.readonly || practiceLocked.value || !ids.length)
    return
  const items: { id: string, x: number, y: number }[] = []
  for (const id of ids) {
    const node = nodes.value.find(item => item.id === id)
    if (!node)
      continue
    const x = node.position.x
    const y = node.position.y
    if (!Number.isFinite(x) || !Number.isFinite(y))
      continue
    items.push({ id, x, y })
  }
  if (items.length)
    collabSendNodes(items)
}

const timelineDrag = new Map<string, { x: number, y: number }>()
function onNodeDragStart(event: NodeDragEvent) {
  timelineDrag.clear()
  if (timeline.active.value) {
    for (const node of event.nodes) {
      if (node.data?.kind === 'video' || node.data?.kind === 'image' || node.data?.kind === 'audio')
        timelineDrag.set(node.id, { ...node.position })
    }
  }
  nodeDragging = true
  localDragIds.clear()
  for (const id of dragIdsOf(event))
    localDragIds.add(id)
  practiceCamera.cancel()
  alignGuides.value = []
  dragAlignOthers = null
  dragAlignKey = ''
  pendingDragAlign = null
  if (dragAlignRaf) {
    cancelAnimationFrame(dragAlignRaf)
    dragAlignRaf = 0
  }
}

const ALIGN_SCREEN_PX = 6
const alignGuides = ref<AlignGuide[]>([])
type DragAlignBox = { id: string, x: number, y: number, w: number, h: number }
let dragAlignOthers: DragAlignBox[] | null = null
let dragAlignKey = ''
let dragAlignRaf = 0
let pendingDragAlign: NodeDragEvent | null = null

function applyNodeDragAlign({ node, nodes: dragging }: NodeDragEvent) {
  const dragIds = new Set(dragging.map(item => item.id))
  const grabbed = node as CanvasFlowNode
  const parentAlso = Boolean(grabbed.parentNode && dragIds.has(grabbed.parentNode))
  const target = ((parentAlso
    ? dragging.find(item => item.id === grabbed.parentNode)
    : grabbed) ?? grabbed) as CanvasFlowNode
  const liveAt = (item: CanvasFlowNode) => {
    const pos = { x: item.position.x, y: item.position.y }
    let pid = item.parentNode
    const seen = new Set<string>()
    while (pid && !seen.has(pid)) {
      seen.add(pid)
      const parent = dragging.find(entry => entry.id === pid) ?? nodes.value.find(entry => entry.id === pid)
      if (!parent)
        break
      pos.x += parent.position.x
      pos.y += parent.position.y
      pid = parent.parentNode
    }
    return pos
  }
  const abs = liveAt(target)
  const size = nodeSize(target)
  const key = [...dragIds].sort().join('\0')
  if (dragAlignKey !== key || !dragAlignOthers) {
    dragAlignKey = key
    dragAlignOthers = nodes.value
      .filter(item => !dragIds.has(item.id) && !item.hidden)
      .map((item) => {
        const pos = absPosition(item, nodes.value)
        const box = nodeSize(item)
        return { id: item.id, x: pos.x, y: pos.y, w: box.w, h: box.h }
      })
  }
  const zoom = viewport.value.zoom || 1
  const snapped = snapNodeAlign(
    { id: target.id, x: abs.x, y: abs.y, w: size.w, h: size.h },
    dragAlignOthers,
    ALIGN_SCREEN_PX / zoom,
  )
  const dx = snapped.x - abs.x
  const dy = snapped.y - abs.y
  if (dx || dy) {
    const roots = dragging.filter(item => !item.parentNode || !dragIds.has(item.parentNode))
    for (const item of roots) {
      updateNode(item.id, {
        position: { x: item.position.x + dx, y: item.position.y + dy },
      })
    }
  }
  alignGuides.value = snapped.guides
  publishDragPositions(dragging.map(item => item.id))
}

function onNodeDrag(event: NodeDragEvent) {
  pendingDragAlign = event
  if (dragAlignRaf)
    return
  dragAlignRaf = requestAnimationFrame(() => {
    dragAlignRaf = 0
    const next = pendingDragAlign
    pendingDragAlign = null
    if (next)
      applyNodeDragAlign(next)
  })
}

function onNodeDragStop(event: NodeDragEvent) {
  if (dragAlignRaf) {
    cancelAnimationFrame(dragAlignRaf)
    dragAlignRaf = 0
  }
  const leftover = pendingDragAlign
  pendingDragAlign = null
  if (leftover)
    applyNodeDragAlign(leftover)
  dragAlignOthers = null
  dragAlignKey = ''
  alignGuides.value = []
  const pointer = 'changedTouches' in event.event ? event.event.changedTouches[0] : event.event
  if (timeline.active.value && pointer && timelineDrag.size && document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest('.cut-dock')) {
    const sources = nodes.value.filter(node => timelineDrag.has(node.id))
    for (const node of sources)
      node.position = timelineDrag.get(node.id)!
    void timeline.fromNodes(timeline.active.value, sources)
  }
  timelineDrag.clear()
  publishDragPositions(dragIdsOf(event))
  localDragIds.clear()
  nodeDragging = false
  refreshCanvasNodeView()
  scheduleFullCull()
  pushHistory()
}

const alignLines = computed(() => {
  const zoom = viewport.value.zoom || 1
  const pad = 10
  const originX = viewport.value.x
  const originY = viewport.value.y
  return alignGuides.value.map((guide) => {
    const at = guide.at * zoom + (guide.dir === 'v' ? originX : originY)
    const from = guide.from * zoom + (guide.dir === 'v' ? originY : originX) - pad
    const to = guide.to * zoom + (guide.dir === 'v' ? originY : originX) + pad
    if (guide.dir === 'v')
      return { x1: at, y1: from, x2: at, y2: to }
    return { x1: from, y1: at, x2: to, y2: at }
  })
})

function onStageDblClick(event: MouseEvent) {
  if (props.readonly || practiceBlocked())
    return
  const el = event.target as HTMLElement
  if (el.closest('.vue-flow__node, .canvas-menu, .canvas-ctx, .canvas-inspector, .canvas-tools, .canvas-dock, .canvas-help, .cnode'))
    return
  event.preventDefault()
  openMenu(event, { variant: 'add' })
}

/**
 * 跟练期间在路由之前拦掉编辑类快捷键：Delete / Backspace / ⌘C / ⌘V / ⌘D / ⌘G / ⌘L / ⌘Z（含 ⇧）/ Tab / Alt+⇧+F。
 *
 * dispatchCanvasShortcut 自己也认 practiceReadonly 位（见下面 onKeydown 的传参），这里是入口侧的保险：
 * 键盘粘贴（⌘V）会先把浏览器默认粘贴的 paste 事件放出来，只靠原生粘贴那道闸（onWindowPaste）
 * 属于事后拦截，而 ⌘V 的 keydown 一旦被路由到 pasteClip 就已经在跟练里建节点了。
 * 放行的读操作一个都不碰：空格平移、⌘±、⌘0、⌘Enter（生成→回放）、? 帮助、V 选工具、Escape 关浮层；
 * 正在输入框里打字时一律放行（否则画布名输入框里的退格都会被吃掉）。
 */
function practiceBlocksShortcut(event: KeyboardEvent) {
  if (!practiceLocked.value || isTyping(event))
    return false
  const key = event.key
  const cmd = event.ctrlKey || event.metaKey
  if (event.altKey && event.shiftKey && key.toLowerCase() === 'f')
    return true
  // Tab 不 preventDefault：跟练里它只是不加节点，别顺手把键盘焦点导航也锁死
  if (key === 'Tab')
    return true
  if (key === 'Delete' || key === 'Backspace')
    return true
  return cmd && 'cvdglz'.includes(key.toLowerCase())
}

function onKeydown(event: KeyboardEvent) {
  if (timeline.active.value && event.key === 'Escape' && !picker.open && !isTyping(event)) {
    timeline.active.value = ''
    return
  }
  if (practiceBlocksShortcut(event)) {
    if (event.key !== 'Tab')
      event.preventDefault()
    // 长按不重复弹提示：一次按键一句就够
    if (!event.repeat)
      practiceBlocked()
    return
  }
  dispatchCanvasShortcut(event, {
    markPickOpen: canvasMarkPick.value.open,
    closeMarkPick,
    smartEditOpen: smartEditOpen.value,
    markOpen: markOpen.value,
    cropOpen: cropOpen.value,
    eraseOpen: eraseOpen.value,
    outpaintOpen: outpaintOpen.value,
    flipOpen: flipOpen.value,
    depthOpen: depthOpen.value,
    lightOpen: lightOpen.value,
    angleOpen: angleOpen.value,
    viralOpen: viralOpen.value,
    closeDepth: () => { depthOpen.value = false },
    closeLight: () => { lightOpen.value = false },
    closeAngle: () => { angleOpen.value = false },
    closeViral: () => { viralOpen.value = false },
    dismissChrome: () => {
      menu.value = null
      paneMenu.value = null
      nodeMenu.value = null
      pending.value = null
      showHelp.value = false
      closeAtlas()
      toolMenu.value = false
      zoomMenu.value = false
      inspectorOpen.value = false
    },
    isTyping: isTyping(event),
    readonly: props.readonly,
    // 跟练期间只读：Delete / ⌘C / ⌘V / ⌘D / ⌘G / ⌘L / ⌘Z / Tab 全拦；
    // 空格平移、⌘±、⌘0、⌘Enter（生成→回放）、? 一律放行（由 dispatchCanvasShortcut 决定走哪条）
    practiceReadonly: practiceLocked.value || props.readonly,
    organizeCanvas,
    toggleHelp,
    openMenuAtAdd,
    setToolSelect: () => setTool('select'),
    beginSpacePan,
    groupSelected,
    ungroupSelected,
    copySelected,
    pasteClip: () => { void pasteClip() },
    duplicateSelected,
    connectSelected,
    onGenerate: () => {
      if (selected.value && nodeLocked(selected.value)) {
        notify(t('节点已锁定'))
        return
      }
      requestGenerate('shortcut')
    },
    zoomIn: onUserZoomIn,
    zoomOut: onUserZoomOut,
    fitView: onUserFitView,
    findOpen: atlasOpen.value,
    openFind,
    closeFind: closeAtlas,
    undo,
    redo,
    removeSelectedNodes,
    alignSelection: applySelectionAlign,
    toggleLockSelected,
    findStep,
    nudgeSelection,
  })
}

function onKeyup(event: KeyboardEvent) {
  if (event.key !== ' ')
    return
  if (spacePan.value)
    event.preventDefault()
  endSpacePan(true)
}

function onWindowBlur() {
  finishCanvasTouch()
  finishDragPan()
  finishMarquee(undefined, false)
  finishSelGap()
  document.documentElement.classList.remove('canvas-sel-gap')
  nodeDragging = false
  endSpacePan(false)
}

/**
 * 用户主动改视口的命令入口（Dock 缩放条 / 小地图拖动 / ⌘0 / ⌘±）都先停掉在飞的相机补间（§6.3「打断与取消」）：
 * 这些入口走 Vue Flow 的程序化 setViewport / setCenter / zoomTo，没有 sourceEvent，d3 的 start 事件不触发，
 * @move-start 收不到；不在这里取消的话，补间每帧会把用户刚缩的 zoom 写回插值起点，看起来就是缩放没生效。
 * 取消只挂用户入口：跟练自己的补间也走 setViewport，把取消下沉到 setViewport 会变成补间自己取消自己。
 */
function onUserZoomIn() {
  practiceCamera.cancel()
  zoomIn()
}

function onUserZoomOut() {
  practiceCamera.cancel()
  zoomOut()
}

function fitVisibleCanvas(padding: number, duration = 0) {
  return fitView({ padding: canvasFitPadding(dimensions.value.width, padding, stageInsets.value), duration })
}

function onUserFitView() {
  practiceCamera.cancel()
  const picked = nodes.value.filter(node => node.selected)
  const box = picked.length ? nodesBounds(picked, nodes.value) : null
  if (box) {
    const span = canvasVisibleSpan(dimensions.value.width, stageInsets.value)
    const zoom = clampCanvasZoom(fitBoxZoom(box, { w: span.width, h: dimensions.value.height }))
    setCenter(box.x + box.w / 2 - span.offsetX / zoom, box.y + box.h / 2, { zoom })
  }
  else {
    fitVisibleCanvas(0.2)
  }
  zoomMenu.value = false
}

/** Dock 缩放菜单里选档（50 / 100 / 800）与输入框里手输百分比 */
function onUserZoomPct(value: number) {
  practiceCamera.cancel()
  applyZoomPct(value, true)
}

function onUserZoomDraft() {
  practiceCamera.cancel()
  applyZoomDraft()
}

/**
 * Ctrl / ⌘ + 滚轮：卡片上大量 nowheel（文本预览、播放条、按钮）会让 Vue Flow 放过事件，
 * 浏览器就去改页面缩放。捕获阶段拦下来，整张画布（含节点）都按指针位置缩放。
 */
function onWindowWheel(event: WheelEvent) {
  if (document.fullscreenElement)
    return
  const el = event.target instanceof Element ? event.target : null
  if (event.ctrlKey || event.metaKey) {
    if (!el?.closest('.canvas-workspace'))
      return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!event.deltaY)
      return
    // 捕获阶段截走事件后 Vue Flow 的 @move-start 收不到：跟练的相机补间若在飞，
    // 不在这里取消的话它会每帧把用户刚缩的 zoom 写回补间起点（§6.3「打断与取消」的滚轮一路）
    pulseLiveViewport()
    const current = viewport.value
    const zoom = current.zoom || 1
    const nextZoom = clampCanvasZoom(zoom * 2 ** canvasWheelZoomDelta(event, isMac.value))
    if (Math.abs(nextZoom - zoom) < 1e-6)
      return
    const flowPoint = screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
    setViewport(canvasViewportAtFlowPoint({ ...current, zoom }, flowPoint, nextZoom))
    return
  }
  if (!canvasWheelPanTarget(event.target))
    return
  event.preventDefault()
  event.stopImmediatePropagation()
  const delta = canvasWheelPanDelta(event)
  if (!delta.x && !delta.y)
    return
  pulseLiveViewport()
  const wheelAt = performance.now()
  wheelPanHalfLife = canvasWheelPanHalfLife(event, wheelPanEventAt ? wheelAt - wheelPanEventAt : Number.POSITIVE_INFINITY)
  wheelPanEventAt = wheelAt
  if (!wheelPanShown || !wheelPanTarget) {
    const current = copyCanvasLiveViewport(viewport.value)
    wheelPanShown = current
    wheelPanTarget = copyCanvasLiveViewport(current)
    wheelPanLastTs = 0
  }
  wheelPanTarget.x += delta.x
  wheelPanTarget.y += delta.y
  if (wheelPanRaf)
    return
  wheelPanRaf = requestAnimationFrame(tickWheelPan)
}

function toggleHideEdges() {
  hideEdges.value = !hideEdges.value
  try {
    localStorage.setItem('easytv-hide-edges', hideEdges.value ? '1' : '0')
  }
  catch {
    // ignore
  }
}

/** 观察画布舞台尺寸变化（侧栏开合 / 窗口 resize），bump tick 让所有面板 computed 重算位置 */
let flowPaneResizeObserver: ResizeObserver | null = null

onMounted(() => {
  paintLiveCursorLayer(viewport.value)
  try {
    hideEdges.value = localStorage.getItem('easytv-hide-edges') === '1'
  }
  catch {
    // ignore
  }
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('keyup', onKeyup)
  window.addEventListener('paste', onWindowPaste)
  window.addEventListener('blur', onWindowBlur)
  window.addEventListener('wheel', onWindowWheel, { capture: true, passive: false })
  window.addEventListener('pointerdown', onCanvasPointerDown, true)
  window.addEventListener('pointermove', onCanvasPointerMove)
  window.addEventListener('pointerup', onCanvasPointerUp)
  window.addEventListener('pointercancel', onCanvasPointerCancel)
  // 舞台尺寸 / 屏幕位置变化时（对话栏开合、窗口 resize），面板位置要跟着重新计算
  const flowEl = document.querySelector('.canvas-flow') as HTMLElement | null
  if (flowEl) {
    flowPaneResizeObserver = new ResizeObserver(() => {
      flowPaneRectTick.value++
    })
    flowPaneResizeObserver.observe(flowEl)
  }
  pushHistory()
  gate.suppress = false
  if (props.initialPrompt) {
    const id = addNode('text', 120, 140)
    if (id) {
      updateNodeData(id, { content: props.initialPrompt })
      pushHistory()
    }
  }
  mediaActionsReady = loadMediaActions()
  resumePolling()
  scheduleFullCull()
})

onUnmounted(() => {
  stopLocalRuns()
  releaseCanvasLocalUrls()
  if (dragAlignRaf) {
    cancelAnimationFrame(dragAlignRaf)
    dragAlignRaf = 0
  }
  pendingDragAlign = null
  dragAlignOthers = null
  // 这两个是跨组件的全局 useState：离开画布不清，下一张画布会带着「选元素模式 / 翻转中的节点 id」打开
  canvasMarkPick.value = emptyMarkPick()
  canvasMarkTap.value = null
  flipNodeId.value = ''
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('keyup', onKeyup)
  window.removeEventListener('paste', onWindowPaste)
  window.removeEventListener('blur', onWindowBlur)
  finishCanvasTouch()
  window.removeEventListener('wheel', onWindowWheel, true)
  window.removeEventListener('pointerdown', onCanvasPointerDown, true)
  window.removeEventListener('pointermove', onCanvasPointerMove)
  window.removeEventListener('pointerup', onCanvasPointerUp)
  window.removeEventListener('pointercancel', onCanvasPointerCancel)
  if (settleFrame)
    cancelAnimationFrame(settleFrame)
  settleFrame = 0
  if (cullPump)
    cancelAnimationFrame(cullPump)
  cullPump = 0
  document.documentElement.classList.remove('canvas-sel-gap', 'canvas-sel-dragging')
  endLiveViewport()
  window.clearTimeout(cullTimer)
  cullTimer = 0
  if (flowPaneResizeObserver) {
    flowPaneResizeObserver.disconnect()
    flowPaneResizeObserver = null
  }
  endSpacePan(false)
  $destroy()
})

async function onConnect(connection: Connection) {
  if (!connection.source || !connection.target || connection.source === connection.target)
    return
  if (connection.sourceHandle !== 'out' || connection.targetHandle !== 'in')
    return
  if (idLocked(connection.source) || idLocked(connection.target))
    return
  didConnect = true
  if (edges.value.some(edge => edge.source === connection.source && edge.target === connection.target))
    return
  const sourceNode = findNode(connection.source) as CanvasFlowNode | undefined
  const targetNode = findNode(connection.target) as CanvasFlowNode | undefined
  if (targetNode?.data?.kind === 'timeline' && sourceNode) {
    void timeline.fromNodes(targetNode.id, [sourceNode])
    return
  }
  if (sourceNode && targetNode && isContentNode(sourceNode) && isContentNode(targetNode)) {
    const mediaKind = sourceNode.data.kind
    const targetKind = targetNode.data.kind
    if (
      (mediaKind === 'image' || mediaKind === 'video' || mediaKind === 'audio')
      && (targetKind === 'image' || targetKind === 'video' || targetKind === 'audio' || targetKind === 'director')
    ) {
      await ensureRefDetail(targetNode)
      const live = findNode(connection.target) as CanvasFlowNode | undefined
      if (!live || !isContentNode(live))
        return
      const issue = refAddIssue(live, mediaKind)
      if (issue) {
        notify(t(issue), 'error')
        return
      }
    }
  }
  // 手拖连线走追加模式：用户写过的提示词不盖，上游文本追到末尾（按段去重）；
  // linkNodes 会在下一拍再同步一次（vue-flow 的边不是同步落地的），追加成功才提示可撤销
  linkNodes(connection, {
    mode: 'append',
    onLater: (result) => {
      pushHistory()
      if (result === 'appended')
        notify(t('已把上游文本追加到提示词末尾，Ctrl+Z 可撤销'))
    },
  })
  pushHistory()
  // 从参考图拖到视频上时，起点图片会被选中，检查器卸掉再装就会把刚改的模型配置打回默认
  const source = findNode(connection.source) as CanvasFlowNode | undefined
  const target = findNode(connection.target) as CanvasFlowNode | undefined
  if (
    source && target && isContentNode(source) && isContentNode(target)
    && source.data.kind === 'image'
    && (target.data.kind === 'video' || target.data.kind === 'director')
  ) {
    const keepId = target.id
    nextTick(() => {
      for (const node of nodes.value) {
        if (node.id !== keepId && node.selected)
          node.selected = false
      }
      const live = findNode(keepId)
      if (live)
        live.selected = true
    })
  }
}

function onConnectStart({ nodeId, handleId, handleType }: {
  nodeId?: string
  handleId: string | null
  handleType?: 'source' | 'target'
}) {
  didConnect = false
  if (!nodeId || !handleType)
    return
  if (idLocked(nodeId))
    return
  pending.value = { nodeId, handleId, handleType }
}

function onConnectEnd(event?: MouseEvent | TouchEvent) {
  if (didConnect || !pending.value || !event || !('clientX' in event)) {
    pending.value = null
    return
  }
  const el = event.target as HTMLElement | null
  if (el?.closest('.vue-flow__handle, .vue-flow__node, .cnode')) {
    pending.value = null
    return
  }
  const from = pending.value
  pending.value = null
  ignorePaneClick = true
  window.setTimeout(() => {
    ignorePaneClick = false
  }, 250)
  openMenu(event, {
    variant: 'add',
    source: from.handleType === 'source' ? from.nodeId : null,
    target: from.handleType === 'target' ? from.nodeId : null,
    sourceHandle: from.handleType === 'source' ? (from.handleId || 'out') : 'out',
    targetHandle: from.handleType === 'target' ? (from.handleId || 'in') : 'in',
  })
}

function downloadTextNode() {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'text')
    return
  const text = canvasNodePlainText(node) || t('文本')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${String(node.data.label || 'text').replace(/[\\/:*?"<>|]/g, '_')}.txt`
  a.click()
  URL.revokeObjectURL(url)
}

function nodePlainText(node: CanvasFlowNode) {
  return canvasNodePlainText(node)
}

function mediaDownloadName(label: string, href: string, mime: string) {
  const base = label.replace(/[\\/:*?"<>|]/g, '_').trim() || 'media'
  if (/\.[a-z0-9]{2,5}$/i.test(base))
    return base
  const fromUrl = href.split('?')[0]?.match(/\.([a-z0-9]{2,5})$/i)?.[1]
  if (fromUrl)
    return `${base}.${fromUrl.toLowerCase()}`
  const rawMime = mime.split('/')[1]?.split(';')[0]?.toLowerCase() || ''
  const ext = rawMime === 'jpeg' ? 'jpg' : rawMime
  if (ext && /^[a-z0-9]{2,5}$/.test(ext))
    return `${base}.${ext}`
  return base
}

async function downloadMediaNode() {
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  const raw = node.data.content?.trim() || node.data.refUrl || ''
  if (!raw || !isMediaUrl(raw)) {
    notify(t('还没有可下载的内容'), 'error')
    return
  }
  const href = resolveMediaUrl(raw)
  try {
    // 直连（OSS 没有 CORS 头时必失败）→ 同源代理 → 都拿不到字节就新窗口打开原地址让用户另存
    const got = await fetchDownloadBlob(href, window.location.origin, url => fetch(url))
    if (got.via === 'open') {
      const win = window.open(href, '_blank')
      if (!win)
        throw new Error('popup blocked')
      win.opener = null
      notify(t('canvas.download.opened'))
      return
    }
    const blob = got.blob
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = mediaDownloadName(versionedName(shownNodeName(node), mediaNames.cache.get(node.data.assetId || 0)?.node_version), href, blob.type)
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
    notify(t('已开始下载'))
  }
  catch {
    notify(t('canvas.download.failed'), 'error')
  }
}

function onTextEditorSave(html: string) {
  if (selectionWriteBlocked()) {
    textEditorOpen.value = false
    return
  }
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'text')
    return
  updateNodeData(node.id, { content: html, mode: 'idle' })
  textEditorOpen.value = false
  pushHistory()
}

function applySelectionAlign(name: string) {
  if (props.readonly || canvasLocked.value || practiceBlocked())
    return
  const list = selectedNodes.value.filter(item => !nodeLocked(item))
  if (name === 'distribute-h')
    distributeFlowNodes(list, nodes.value, 'horizontal')
  else if (name === 'distribute-v')
    distributeFlowNodes(list, nodes.value, 'vertical')
  else if (name.startsWith('align-'))
    alignFlowNodes(list, nodes.value, name.slice('align-'.length) as NodeAlignMode)
  else
    return
  pushHistory()
}

function onSelAction(name: string) {
  // 选中浮动条在跟练期间本来就不渲染（见模板的 v-if）：这里再兜一道，
  // 因为它是媒体动作 / 派生任务 / 图片编辑的入口（反推提示词 / 高清 / 三视图 / 续写 / 分离音轨…全是真提交）
  if (practiceBlocked())
    return
  if (name === 'lock') {
    toggleLockSelected()
    return
  }
  // 下载是读操作：锁定条上 data-keep 仍可点，不能被写入闸提前 return
  const allowWhenLocked = name === 'download'
  if (!allowWhenLocked && selectionWriteBlocked())
    return
  if (name === 'timeline') {
    const sources = mergeClipList.value.map(clip => findNode(clip.id) as CanvasFlowNode)
    startTimeline(sources)
    return
  }
  if (name === 'grid-split') {
    onGridSplit()
    return
  }
  if (name === 'montage') {
    if (!montageAvailable.value) {
      notify(t('请先选中两张以上带图的图片节点'), 'error')
      return
    }
    montageOpen.value = true
    return
  }
  if (name === 'compose') {
    if (!composeReady(selectedNodes.value.filter(isContentNode).map(node => ({ kind: node.data.kind, assetId: node.data.assetId })))) {
      notify(t('canvas.compose.needTwo'), 'error')
      return
    }
    if (!canEditCanvas('放入'))
      return
    composeOpen.value = true
    return
  }
  if (name === 'merge-videos') {
    const clips = mergeClipList.value
    if (clips.length < 2) {
      notify(t('canvas.merge.needTwo'), 'error')
      return
    }
    if (clips.some(item => nodeLocked(findNode(item.id) as CanvasFlowNode | undefined))) {
      notify(t('canvas.merge.locked'), 'error')
      return
    }
    if (!canEditCanvas('放入'))
      return
    const sources = new Map(composeSources.value.map(item => [item.id, item]))
    if (props.canvasId && clips.length <= 24 && clips.every(clip => sources.has(clip.id)) && mediaActions.value.some(a => a.action === 'compose' && a.available)) {
      const ordered = clips.map(clip => ({ ...sources.get(clip.id)!, trimIn: 0, trimOut: 0 }))
      const first = ordered[0]!
      const aspect = composeGuessAspect(first.ratio || (first.w < first.h ? '9:16' : first.w === first.h ? '1:1' : '16:9'))
      void submitCompose(ordered, {
        aspect, resolution: '720p', subtitles: false, voice: false, lang: 'zh', bgmAssetId: 0, bgmVolume: 0, preview: false, package: false,
      })
      return
    }
    void mergeSelectedVideos(clips)
    return
  }
  if (name.startsWith('align-') || name.startsWith('distribute-')) {
    applySelectionAlign(name)
    return
  }
  if (name === 'add-bgm') {
    addBgmForSelected()
    return
  }
  if (name === 'save-workflow') {
    void saveWorkflow()
    return
  }
  if (name === 'rename') {
    const id = selectedGroup.value?.id || (selectedNodes.value.length === 1 ? selectedNodes.value[0]?.id : '')
    if (id)
      renameTargetId.value = id
    return
  }
  dispatchCanvasSelAction(name, {
    group: groupSelected,
    ungroup: ungroupSelected,
    collapse: toggleGroupCollapse,
    duplicate: duplicateSelected,
    shrink: () => scaleTextNode(0.85),
    grow: () => scaleTextNode(1.15),
    download: () => {
      if (barMode.value === 'text')
        downloadTextNode()
      else
        downloadMediaNode()
    },
    expand: () => { textEditorOpen.value = true },
    regen: () => { requestGenerate('selbar', inspectorRef.value?.generatePayload?.()) },
    brush: () => openMarkEditor(selected.value, 'mark'),
    inpaint: () => openMarkEditor(selected.value, 'erase'),
    smartEdit: openSmartEdit,
    depth: openDepthBar,
    light: openLightPanel,
    multiview: openAnglePanel,
    promptReverse: () => { void runPromptReverse() },
    crop: openCropEditor,
    frameCrop: openFrameCropEditor,
    removeSubtitles: () => openEraseBar('smart'),
    boxSubtitles: () => openEraseBar('box'),
    separate: () => { void onSeparateAv('音轨') },
    extractVoice: () => { void onSeparateAv('人声') },
    extractBgm: () => { void onSeparateAv('背景音') },
    transcribe: () => { void onTranscribe() },
    removeSilence: () => { void onRemoveSilence() },
    outpaint: openOutpaintEditor,
    flip: openFlipEditor,
    runUpscale: scale => { void runUpscale(scale) },
    openUpscale: openImageHd,
    runRemoveBg: name => { void runRemoveBg(name) },
    runThreeView: name => { void runThreeView(name) },
    hd: onNodeMenuHd,
    viral: openViralBar,
    videoSplit: openSplitStrip,
    retake: onNodeMenuRetake,
    smartExtend: openExtendStudio,
    clipCut: openClipStrip,
    frameByFrame: onNodeMenuFramePull,
    depthMotion: onNodeMenuDepthMotion,
    smartMatting: openMattingBar,
    captureFrame: () => { void onCaptureVideoFrame('current') },
    captureFirst: () => { void onCaptureVideoFrame('first') },
    captureLast: () => { void onCaptureVideoFrame('last') },
    extractFrames: count => { void onExtractFrames(count) },
    runSubject: name => { void runSubjectAction(name) },
    runImageEdit: name => { void runImageEdit(name) },
    saveWorkflow: () => { void saveWorkflow() },
    // 走到这儿说明按钮发了个没人接的动作（漏收尾的入口）：如实说「暂不可用」，
    // 说「请先选择节点」会把真实原因盖掉。dev 下把动作名打出来，便于定位漏接的按钮。
    fallback: () => {
      if (import.meta.dev)
        console.warn('[canvas] 未处理的选区动作：', name)
      notify(t('这个操作暂不可用'), 'error')
    },
  })
}

const bgmPending = new Set<string>()
const bgmMixStarted = new Set<string>()

async function ensureCanvasAudioModel() {
  if (!generationModels.value.some(item => item.type === 'audio')) {
    const res = await taskApi.models()
    if (res?.success && Array.isArray(res.data)) {
      generationModels.value = res.data
      generationModelsLoaded.value = true
    }
  }
  return generationModels.value.find(item => item.type === 'audio')?.model || ''
}

/** 配乐已经生成过、还没混进去时，再点一次直接混，不再重新生成 */
function readyBgmNode(videoId: string, videoAssetId: number) {
  return nodes.value.find(item =>
    isContentNode(item)
    && item.data.kind === 'audio'
    && item.data.bgmMix?.videoNodeId === videoId
    && item.data.bgmMix.videoAssetId === videoAssetId
    && Number(item.data.assetId) > 0
    && item.data.taskStatus === 'succeeded',
  )
}

async function finishBgmMix(audioId: string, audioAssetId?: number) {
  if (bgmMixStarted.has(audioId))
    return
  const audio = findNode(audioId) as CanvasFlowNode | undefined
  if (!audio || !isContentNode(audio) || !audio.data.bgmMix)
    return
  const plan = audio.data.bgmMix
  const assetId = Number(audioAssetId || audio.data.assetId || 0)
  const audioUrl = resolveMediaUrl(String(audio.data.content || ''))
  if (!plan.videoAssetId || (!assetId && !audioUrl)) {
    bgmPending.delete(plan.videoNodeId)
    return
  }
  const source = findNode(plan.videoNodeId) as CanvasFlowNode | undefined
  const from = source && isContentNode(source) && source.data.kind === 'video' ? source : audio
  const videoUrl = resolveMediaUrl(String(from.data.content || ''))
  if (!videoUrl || !audioUrl) {
    bgmPending.delete(plan.videoNodeId)
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  if (canvasMergeRunning.value) {
    notify(t('canvas.cut.busy'))
    return
  }
  bgmMixStarted.add(audioId)
  if (assetId && mediaActions.value.some(a => a.action === 'mix_bgm' && a.available)) {
    try {
      const mixed = spawnMediaNode(from, 'video', '配乐成片', t('配乐成片'), {
        at: from.id === audio.id ? undefined : { x: audio.position.x, y: audio.position.y + (Number(audio.height) || 140) + 36 },
        data: { prompt: from.data.prompt }, select: true, link: true,
      })
      if (await submitMediaJob(mixed, 'mix_bgm', { asset_id: plan.videoAssetId }, { audio_asset_id: assetId, volume: 0.2 }, { label: '配乐成片', dropOnFail: [mixed.id] }))
        updateNodeData(audioId, { bgmMix: null })
      else
        bgmMixStarted.delete(audioId)
    }
    finally {
      bgmPending.delete(plan.videoNodeId)
    }
    return
  }
  canvasMergeRunning.value = true
  publishMergeProgress({ phase: 'loading', progress: 0, job: 'mix' })
  try {
    const duration = await probeMediaDuration(videoUrl)
    const { mixBgmBlobs } = await import('~/utils/canvas-video-merge.ffmpeg')
    const blob = await mixBgmBlobs(videoUrl, audioUrl, duration, 0.2, publishMergeProgress)
    const localUrl = canvasLocalUrl(blob)
    const mixed = spawnMediaNode(from, 'video', '配乐成片', t('配乐成片'), {
      at: from.id === audio.id
        ? undefined
        : { x: audio.position.x, y: audio.position.y + (Number(audio.height) || 140) + 36 },
      data: {
        content: localUrl,
        prompt: from.data.prompt || '',
        taskStatus: 'succeeded',
        taskProgress: 100,
        taskError: '',
        params: { videoEditOperation: 'mix_bgm' },
      },
      select: true,
      link: true,
    })
    updateNodeData(audioId, { bgmMix: null })
    pushHistory()
    notify(t('canvas.videoTool.mixOk'))
    publishMergeProgress(null)
    const file = new File([blob], 'mix-bgm.mp4', { type: 'video/mp4' })
    const task = assetApi.upload(file, undefined, 'media').then((uploaded) => {
      if (!uploaded?.success || !uploaded.data?.url)
        throw new Error(uploaded?.message || '')
      updateNodeData(mixed.id, { content: uploaded.data.url, assetId: uploaded.data.id })
      pushHistory()
    }).catch(() => {
      notify(t('canvas.cut.uploadFail'))
    })
    trackMergeUpload(task.then(() => undefined))
  }
  catch (error) {
    bgmMixStarted.delete(audioId)
    const message = error instanceof MergeVideoError && error.code === 'encode'
      ? t('canvas.merge.encodeFail')
      : error instanceof MergeVideoError && error.code === 'load'
        ? t('canvas.merge.loadFail')
        : error instanceof MergeVideoError && error.code === 'fetch'
          ? t('canvas.merge.fetchFail', { status: error.detail ?? '' })
          : t('canvas.merge.fail')
    notify(message, 'error')
  }
  finally {
    bgmPending.delete(plan.videoNodeId)
    canvasMergeRunning.value = false
    window.setTimeout(() => {
      if (!canvasMergeRunning.value)
        publishMergeProgress(null)
    }, 700)
  }
}

async function addBgmForSelected() {
  const node = selected.value
  if (!node || !isContentNode(node) || node.data.kind !== 'video') {
    notify(t('请先选择节点'))
    return
  }
  if (practiceBlocked() || !canEditCanvas('放入'))
    return
  if (!node.data.assetId) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  if (bgmPending.has(node.id)) {
    notify(t('这段视频正在配乐'))
    return
  }
  const ready = readyBgmNode(node.id, node.data.assetId)
  if (ready && isContentNode(ready)) {
    bgmPending.add(node.id)
    await finishBgmMix(ready.id, ready.data.assetId)
    bgmPending.delete(node.id)
    return
  }
  let model = ''
  try {
    model = await ensureCanvasAudioModel()
  }
  catch {
    notify(t('提交失败'), 'error')
    return
  }
  if (!model) {
    notify(t('暂无音频模型，暂时不能配乐'), 'error')
    return
  }
  const mood = 'pulse'
  const videoId = node.id
  bgmPending.add(videoId)
  const audio = spawnMediaNode(node, 'audio', audioKindTag('bgm'), t('canvas.audio.kind.bgm'), {
    data: {
      prompt: audioMoodPrompt(mood),
      params: audioKindParams('bgm', mood),
      bgmMix: { videoNodeId: videoId, videoAssetId: node.data.assetId },
    },
    link: false,
  })
  try {
    const task = await submitDerivedTask(audio, '配乐', {
      type: 'audio',
      model,
      prompt: audioMoodPrompt(mood),
      params: audioKindParams('bgm', mood),
    })
    if (!task || task.status === 'failed' || task.status === 'cancelled') {
      bgmPending.delete(videoId)
      return
    }
    if (task.status === 'succeeded') {
      await finishBgmMix(audio.id, task.result_asset_id)
      return
    }
    const done = await waitTask(audio.id, task.id, 360_000)
    if (done?.status === 'succeeded') {
      await finishBgmMix(audio.id, done.result_asset_id)
      return
    }
    if (!done) {
      notify(t('配乐还在生成，完成后会自动混进当前视频'))
      return
    }
    bgmPending.delete(videoId)
  }
  catch (err) {
    bgmPending.delete(videoId)
    notify(err instanceof Error ? err.message : t('提交失败'), 'error')
  }
}

function onPick(kind: CanvasMenuKind) {
  if (kind === 'timeline') {
    const origin = menu.value
    const source = origin?.source ? findNode(origin.source) as CanvasFlowNode | undefined : undefined
    startTimeline(source ? [source] : [], origin && !origin.fromAdd ? { x: origin.flowX, y: origin.flowY } : undefined)
    return
  }
  if (kind === 'upload' || kind === 'library') {
    const origin = menu.value
    menu.value = null
    openAssetPicker({
      mode: 'add',
      autoUpload: kind === 'upload',
      title: kind === 'upload' ? t('上传素材') : t('从资产库选择'),
      flowX: origin ? origin.flowX - 20 : undefined,
      flowY: origin ? origin.flowY - 40 : undefined,
      link: origin && (origin.source || origin.target)
        ? { source: origin.source, target: origin.target, sourceHandle: origin.sourceHandle, targetHandle: origin.targetHandle }
        : null,
    })
    return
  }
  const origin = menu.value
  const parentId = addInto.value
  const id = addNode(kind, (origin?.flowX ?? 0) - 20, (origin?.flowY ?? 0) - 40, parentId)
  if (!id || !origin || !(origin.source || origin.target))
    return
  if (idLocked(origin.source || origin.target))
    return
  nextTick(() => {
    if (origin.source) {
      linkNodes({
        source: origin.source,
        target: id,
        sourceHandle: origin.sourceHandle || 'out',
        targetHandle: 'in',
      }, { mode: 'append' })
      return
    }
    if (origin.target) {
      linkNodes({
        source: id,
        target: origin.target,
        sourceHandle: 'out',
        targetHandle: origin.targetHandle || 'in',
      }, { mode: 'append' })
    }
  })
}

function onInspectorPrompt(value: string) {
  // 提示词框本体是 contenteditable，HTML 的 readonly 对它无效：写入侧必须自己再拦一道
  if (selectionWriteBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  const ids = cameraIdsInPrompt(value)
  node.data.prompt = value
  node.data.cameraMoves = ids.length ? [...new Set(ids)] : undefined
  node.data.cameraMove = ids.at(-1) || undefined
  notifyChange()
}

function onInspectorGenerate(payload?: GeneratePayload) {
  if (selected.value && nodeLocked(selected.value)) {
    notify(t('节点已锁定'))
    return
  }
  requestGenerate('inspector', payload)
}

function onInspectorSend() {
  // send 与 generate 是两条 emit：跟练的主动作（点生成看回放）走的是 @generate，必须放行；
  // send 属编辑侧出口，跟练期间一并拦下
  if (selectionWriteBlocked())
    return
  requestGenerate('inspector')
}

/** 主体引用（API.md 10.2）：记在节点 data.subjectIds 上，随画布保存 */
function onInspectorSubjects(ids: number[], versions: Record<string, number> = {}, looks: Record<string, string> = {}) {
  if (selectionWriteBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  updateNodeData(node.id, { subjectIds: ids.slice(0, 4), subjectVersions: versions, subjectLooks: looks })
  pushHistory()
}

/** 检查器选中的模型写回 data.model，生成 / 估价 / 跟练卡片都跟这一份走 */
function onInspectorModel(model: string) {
  if (selectionWriteBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  const id = String(model || '').trim()
  if (!id || id === String(node.data.model || ''))
    return
  updateNodeData(node.id, { model: id })
  notifyChange()
}

/** 视频生成模式记在节点 data.videoMode 上，重新选中或刷新后面板仍是原来的模式 */
function onInspectorVideoMode(mode: NonNullable<CanvasNodeData['videoMode']>, automatic = false) {
  if (selectionWriteBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  const params = node.data.params
  updateNodeData(node.id, {
    videoMode: mode,
    autoVideoMode: automatic ? mode : undefined,
    // 已生成过的节点还保存着上次的 mode，估价和批量生成会读它。口播由提交时按素材决定。
    ...(params?.mode && mode !== 'talking' ? { params: { ...params, mode } } : {}),
  })
  notifyChange()
}

/** 口播预设（API.md 24.9）：台词 / 语气 / 景别 / 手动时长记在节点 data.talking 上，随画布保存 */
function onInspectorTalking(data: import('~/utils/canvas-talking').TalkingData) {
  if (selectionWriteBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  updateNodeData(node.id, { talking: { ...data } })
  notifyChange()
}

/** 检查器规格（含音频语种 / 音色）写回 data.params，随画布保存 */
function onInspectorParams(params: Record<string, unknown>) {
  if (selectionWriteBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  updateNodeData(node.id, { params: { ...params } })
  notifyChange()
}

function organizeCanvas() {
  // 整理会把所有节点重新排版（真写节点坐标）：跟练的写入白名单里没有它，跟练期间不放
  if (practiceBlocked())
    return
  const list = nodes.value.filter(node => !node.parentNode && !nodeLocked(node))
  if (!list.length) {
    fitVisibleCanvas(0.24)
    return
  }
  const byId = new Map(list.map(node => [node.id, node]))
  const payload = list.map((node) => {
    const size = nodeSize(node)
    return { id: node.id, width: size.w, height: size.h }
  })
  for (const item of canvasOrganizePositions(payload, edges.value)) {
    const node = byId.get(item.id)
    if (node)
      node.position = { x: item.x, y: item.y }
  }
  nextTick(() => {
    fitVisibleCanvas(0.24, 220)
    pushHistory()
  })
}

function panMinimapTo(el: HTMLElement, event: PointerEvent) {
  // 小地图拖动同样是程序化 setCenter（没有 sourceEvent，@move-start 收不到）：先停掉在飞的相机补间（§6.3）
  practiceCamera.cancel()
  const rect = el.getBoundingClientRect()
  const box = mini.value
  const flowX = box.x + ((event.clientX - rect.left) / Math.max(1, rect.width)) * box.w
  const flowY = box.y + ((event.clientY - rect.top) / Math.max(1, rect.height)) * box.h
  setCenter(flowX, flowY, { zoom: viewport.value.zoom })
}

function onMinimapPointer(event: PointerEvent) {
  const el = event.currentTarget as HTMLElement
  el.setPointerCapture(event.pointerId)
  panMinimapTo(el, event)
  function onMove(move: PointerEvent) {
    panMinimapTo(el, move)
  }
  function onUp() {
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', onUp)
    el.removeEventListener('pointercancel', onUp)
  }
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
}

function onNodeMenuAssist() {
  const node = selected.value
  nodeMenu.value = null
  if (node)
    emit('assist', node.id)
}

function onNodeMenuComment() {
  const node = selected.value
  nodeMenu.value = null
  if (node)
    emit('comment', node.id)
}

function onHelp() {
  helpOpen.value = true
}

function onNodeDblClick({ node }: NodeMouseEvent) {
  // 双击文本节点会把它切成编辑态（mode:'write'）：文本节点正是跟练自己建的教具（角色设定 / 分镜脚本），
  // 能改字就是「能编辑画布内容」，跟练期间直接不进编辑态
  if (practiceBlocked())
    return
  if (nodeLocked(node as CanvasFlowNode))
    return
  if (!isContentNode(node as CanvasFlowNode) || node.data.kind !== 'text')
    return
  updateNodeData(node.id, { mode: 'write' })
}

function notify(title: string, color: 'neutral' | 'error' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

function tx(key: string, params?: Record<string, unknown>) {
  const raw = String(params ? t(key, params) : t(key))
  if (!params)
    return raw
  const vars: Record<string, string | number> = {}
  for (const [name, value] of Object.entries(params)) {
    if (typeof value === 'string' || typeof value === 'number')
      vars[name] = value
  }
  return fillI18n(raw, vars)
}

const applyMediaJobToNodeRef = { fn: (_nodeId: string, _job: MediaJob) => {} }
/** 运行队列实例建在后面：提交任务的路径先从这里通知它（与本文件 laterFns / applyMediaJobToNodeRef 同一手法） */
const runQueueNotify = { submitted: () => {} }
const laterFns = {
  dropNode: (_id: string) => {},
  groupNodeList: (_ids: string[], _options?: { label?: string, layout?: import('~/utils/canvas-group').CanvasGroupLayout }): string => '',
  joinGroup: (_group: CanvasFlowNode & { data: import('~/utils/canvas-group').CanvasGroupData }, _ids: string[]) => {},
}

const {
  applyTaskToNode,
  pollTask: pollTaskRaw,
  stopPolling,
  pollMediaJob: pollMediaJobRaw,
  resumePolling,
  waitMediaJob,
  waitTask,
} = useCanvasJobPolling({
  findNode,
  nodes,
  updateNodeData,
  pushHistory,
  notify,
  t: tx,
  applyMediaJobToNode: (id, job) => applyMediaJobToNodeRef.fn(id, job),
  onTaskSucceeded: (nodeId, task) => {
    void finishBgmMix(nodeId, task.result_asset_id)
    void finishRetakeStitch(nodeId, task.result_url)
  },
})

/** 提交过新任务的节点：它的历史结果缓存已经旧了，下次选中且跑完时强制重拉（API.md 39.2） */
const candidateStale = new Set<string>()

/**
 * 所有提交路径都从这里开始轮询（节点生成 / 节点重跑 / 一稿多版 / 视频重拍续写 / 媒体作业的模型动作），
 * 顺手通知运行队列查一次：不然面板关着、当前又一条进行中的都没有时不会轮询，
 * 新任务与工具轨角标要等手动打开面板才出现。
 */
function pollTask(nodeId: string, taskId: number) {
  runQueueNotify.submitted()
  pollTaskRaw(nodeId, taskId)
  candidateStale.add(nodeId)
}

/** 媒体作业同理：模型动作会在服务端起一条生成任务，队列也要立刻看到（本地动作没有任务，最多白查一次） */
function pollMediaJob(nodeId: string, jobId: number) {
  runQueueNotify.submitted()
  pollMediaJobRaw(nodeId, jobId)
}

let mediaActionsReady: Promise<void> | undefined
const {
  mediaActions,
  loadMediaActions,
  ensureMediaAction,
  mediaSourceOf,
  mediaSourceNode,
  spawnMediaNode,
  spawnDerivedImage,
  spawnDerivedText,
  applyMediaJobToNode,
  submitMediaJob,
  submitDerivedTask,
} = useCanvasMediaJobs({
  requestSave: async () => { await props.requestSave?.() },
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  updateNodeData,
  updateNode,
  addNodes: node => addNodes(node),
  addEdges: edge => addEdges(edge as any),
  addSelectedNodes: list => addSelectedNodes(list as any),
  nodes,
  edges,
  counts,
  defaultEdgeOptions,
  pushHistory,
  notify,
  t: tx,
  canvasId: () => props.canvasId,
  refreshWallet,
  pollMediaJob,
  pollTask,
  applyTaskToNode,
  dropNode: id => laterFns.dropNode(id),
  groupNodeList: ids => laterFns.groupNodeList(ids),
  gateSpend,
  estimateSpend,
  // 真提交点的最后一道闸（媒体作业 / 派生任务：submitMediaJob 与 submitDerivedTask 两条都会先问它）：
  // 这里只回答「现在是不是跟练中」，提示由真提交点自己给，免得同一动作弹两次 toast
  blocked: () => practiceLocked.value,
})

/** 高清源视频时长：节点参数 / 资产库 / 探测，供报价和提交共用 */
const hdSourceSeconds = ref(0)
/** 图片高清原图像素：面板报价用，提交时会再量一次并写进任务参数 */
const imageHdSourcePx = ref({ width: 0, height: 0 })

/**
 * 视频高清面板单价：和提交用的超分模型同一条。
 * 按秒计价用源视频时长；还没读到时按 5 秒估，和服务端 EstimateTaskPoints 回落一致。
 */
const hdCost = computed(() => {
  const node = selected.value
  if (!node || !isContentNode(node) || !isHdNode(node.data))
    return undefined
  const models = mediaActions.value.find(item => item.action === 'upscale')?.models || []
  const model = pickHdUpscaleModel(node.data.hdParams, models)
  if (!model)
    return undefined
  return estimateSpend(model, { duration: estimateSecondDuration(hdSourceSeconds.value) }) || undefined
})

const imageHdCost = computed(() => {
  const node = selected.value
  if (!node || !isContentNode(node) || !isImageHdNode(node.data))
    return undefined
  const model = shownImageUpscaleModel(generationModels.value, node.data.imageHdParams?.model)
  if (!model)
    return undefined
  const px = imageHdSourcePx.value
  const points = estimateSpend(model, {
    edit: 'upscale',
    mode: 'i2i',
    scale: node.data.imageHdParams?.scale || 2,
    width: px.width,
    height: px.height,
  })
  return points > 0 ? points : undefined
})

const { running: mergeRunning, mergeClips: mergeSelectedVideos } = useCanvasVideoMerge({
  canvasId: () => props.canvasId,
  nodes,
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  spawnMediaNode,
  addEdges: edge => addEdges({ ...edge, ...defaultEdgeOptions } as any),
  updateNodeData,
  pushHistory,
  notify,
  t: tx,
  blocked: () => practiceLocked.value,
})

const timeline = useCanvasTimeline({
  names: mediaNames,
  subtitles: () => composeSubtitleSources.value.map(source => ({ ...source, content: String(findNode(source.id)?.data.content || '') })),
  transcribe: (id, index) => void onTranscribe(id, index),
  media: () => nodes.value.filter(isContentNode).filter(node => !node.hidden && !nodeLocked(node)
    && ['video', 'image', 'audio'].includes(node.data.kind) && isMediaUrl(nodeMediaUrl(node))),
  find: id => findNode(id) as CanvasFlowNode | undefined,
  blocked: id => props.readonly || canvasLocked.value || practiceLocked.value || idLocked(id),
  select(id) {
    for (const node of nodes.value)
      node.selected = node.id === id
  },
  pick: (receive, audio) => openAssetPicker({ mode: 'add', accept: audio ? ['audio'] : ['image', 'video'], chatPick: receive, title: t('canvas.timeline.add') }),
  commit(id, clips, layers) {
    updateNodeData(id, { editClips: clips, editLayers: layers })
    pushHistory()
  },
  link(source, target) {
    if (findNode(source) && !idLocked(source) && !edges.value.some(edge => edge.source === source && edge.target === target))
      linkNodes({ source, target, sourceHandle: 'out', targetHandle: 'in' }, { force: false })
  },
  render(id, clips) {
    const node = timeline.editable(id)
    if (!node || !clips.length)
      return
    const anchor = { id, ...absPosition(node, nodes.value), ...nodeSize(node), parentId: node.parentNode, url: '' }
    void mergeSelectedVideos([anchor], () => Boolean(timeline.editable(id)), clips, node.data.editLayers)
  },
  notify, canUndo, canRedo, undo, redo, running: mergeRunning,
})
const { host: timelineHost, active: timelineId } = timeline

function toggleTimeline() {
  if (timelineId.value) {
    timelineId.value = ''
    return
  }
  const sources = timeline.media().filter(node => node.selected && node.data?.kind !== 'audio')
  const existing = nodes.value.find(node => node.selected && timeline.editable(node.id))
    ?? nodes.value.findLast(node => timeline.editable(node.id))
  if (sources.length || !existing)
    startTimeline(sources)
  else {
    timeline.open(existing.id)
    locateNode(existing.id)
  }
}

function startTimeline(sources: CanvasFlowNode[] = [], at?: { x: number, y: number }) {
  if (!canEditCanvas('放入'))
    return
  const point = at || (sources.length ? graphOriginPoint() : centerFlowPoint())
  const id = addNode('timeline', point.x, point.y, addInto.value, { editClips: [] })
  if (!id)
    return
  nextTick(() => {
    const node = timeline.editable(id)
    if (!node)
      return
    timeline.open(id)
    const box = nodeSize(node)
    const abs = absPosition(node, nodes.value)
    const span = canvasVisibleSpan(dimensions.value.width, props.chatInsets, 76)
    const zoom = clampCanvasZoom(Math.min(1, (span.width - 56) / box.w, (dimensions.value.height - 264) / box.h))
    setCenter(abs.x + box.w / 2 - span.offsetX / zoom, abs.y + box.h / 2 + 84 / zoom, { zoom })
    if (sources.length)
      void timeline.fromNodes(id, sources)
  })
}

useCanvasViralAssembly({
  nodes,
  canvasId: () => Number(props.canvasId),
  blocked: () => props.readonly || canvasLocked.value || practiceLocked.value,
  running: mergeRunning,
  merge: mergeSelectedVideos,
  finish: (id) => {
    updateNodeData(id, { viralAssembly: undefined })
    pushHistory()
  },
})

const { run: composeRun, submit: submitCompose, resume: composeResume } = useCanvasCompose({
  canvasId: () => props.canvasId,
  serverAvailable: () => mediaActions.value.some(a => a.action === 'compose' && a.available),
  nodes,
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  updateNodeData,
  spawnMediaNode,
  dropNode: id => laterFns.dropNode(id),
  requestSave: async () => { await props.requestSave?.() },
  pushHistory,
  notify,
  t: tx,
  track,
  blocked: () => practiceLocked.value,
})

/** 面板关闭 / 确认时交回入出点：有实际变更才写，整批入一次撤销栈（pushHistory 同时触发自动保存） */
function persistComposeTrims(items: ComposeSource[]) {
  applyComposeTrims(items, {
    lookup: (id) => {
      const node = findNode(id) as CanvasFlowNode | undefined
      return node && isContentNode(node) ? { trimIn: node.data.trimIn, trimOut: node.data.trimOut, locked: nodeLocked(node) } : null
    },
    update: (id, patch) => updateNodeData(id, patch),
    commit: pushHistory,
  })
}

function onComposeConfirm(options: ComposeOptions, ordered: ComposeSource[]) {
  if (!canEditCanvas('放入'))
    return
  persistComposeTrims(ordered)
  composeOpen.value = false
  void submitCompose(ordered, options)
}

function spawnDepthNode(from: CanvasFlowNode & { data: CanvasNodeData }) {
  // 深度提取会真提交 media job：跟练期间连节点都不落，别留下一张跑不起来的空壳
  if (practiceBlocked())
    return
  const size = nodeSize(from)
  const scale = depthResolution.value === '720p' ? 1 : 854 / 1280
  const w = Math.max(240, Math.round(size.w * scale))
  const kind = from.data.kind === 'image' ? 'image' : 'video'
  const h = kind === 'image'
    ? Math.max(136, Math.round(size.h * scale))
    : Math.max(136, Math.round(w * 9 / 16))
  return spawnMediaNode(from, kind, '深度提取', t('深度提取'), {
    w,
    h,
    link: false,
    data: {
      depthParams: {
        sourceId: from.id,
        resolution: depthResolution.value,
        model: depthModel.value,
      },
    },
  })
}

applyMediaJobToNodeRef.fn = applyMediaJobToNode

function onBarUnavailable(_name: string, reason: string) {
  notify(reason || t('该功能暂未开放'), 'error')
}

const retakeReason = computed(() => '')

/** 主体消除 / 修改 / 替换 / 智能抠像：模型动作，按清单可用性放行；修改 / 替换要提示词 */
async function runSubjectAction(name: 'remove-subject' | 'edit-subject' | 'replace-subject' | 'smart-matting', targetId = '') {
  // 这四个都是模型动作（会真提交任务并扣点）
  if (practiceBlocked())
    return
  const from = (targetId ? findNode(targetId) : selected.value) as CanvasFlowNode | null
  if (!from || !isContentNode(from) || from.data.kind !== 'video')
    return
  const action = name === 'remove-subject'
    ? 'subject_remove'
    : name === 'edit-subject'
      ? 'subject_modify'
      : name === 'replace-subject'
        ? 'subject_replace'
        : 'matting'
  const tag = name === 'remove-subject' ? '主体消除' : name === 'edit-subject' ? '主体修改' : name === 'replace-subject' ? '主体替换' : '智能抠像'
  if (!ensureMediaAction(action))
    return
  const src = String(from.data.content || '').trim()
  if (!src || !isMediaUrl(src)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  const source = mediaSourceOf(from)
  if (!source)
    return
  const params: Record<string, unknown> = {}
  if (action === 'subject_modify' || action === 'subject_replace') {
    let prompt = stripCameraTokens(String(from.data.prompt || '')).trim()
    if (!prompt) {
      const typed = typeof window !== 'undefined'
        ? window.prompt(action === 'subject_modify' ? t('描述要把主体改成什么') : t('描述要把主体替换成什么'), '')
        : ''
      prompt = String(typed || '').trim()
    }
    if (!prompt) {
      notify(t('请先填写提示词'))
      return
    }
    params.prompt = prompt
  }
  const sourceLabel = from.data.label || t('视频节点')
  const sibling = spawnMediaNode(from, 'video', tag, `${sourceLabel}_${t(tag)}`, {
    data: { prompt: typeof params.prompt === 'string' ? params.prompt : '' },
    select: true,
  })
  await submitMediaJob(sibling, action, source, params, { label: tag, dropOnFail: [sibling.id] })
}

/** 拉片节点点「开始拉片」→ 浏览器抽帧，可选视觉模型解读 */
const canvasFrameSubmit = useState<{ seq: number, nodeId: string, count: number, analyze: boolean } | null>('canvas-frame-submit', () => null)
watch(canvasFrameSubmit, (payload) => {
  if (!payload)
    return
  canvasFrameSubmit.value = null
  void onFrameSubmit(payload.nodeId, { count: payload.count, analyze: payload.analyze })
})

async function onFrameSubmit(nodeId: string, payload: { count: number, analyze: boolean }) {
  if (idLocked(nodeId) || (payload.analyze && practiceBlocked()))
    return
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node) || !isFramePullNode(node.data) || canvasLocked.value)
    return
  if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return
  }
  await runFramePullSubmit(nodeId, payload)
}

/** 节点上的取消按钮：模型动作 / 生成任务都走 POST /user/task/:id/cancel，状态由轮询带回来 */
const canvasTaskCancel = useState<{ seq: number, nodeId: string, taskId: number } | null>('canvas-task-cancel', () => null)
watch(canvasTaskCancel, (payload) => {
  if (!payload)
    return
  canvasTaskCancel.value = null
  void cancelNodeTask(payload.nodeId, payload.taskId)
})

async function cancelNodeTask(nodeId: string, taskId: number) {
  if (idLocked(nodeId))
    return
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node) || !(taskId > 0))
    return
  const res = await taskApi.cancel(taskId)
  if (!res?.success) {
    notify(res?.message || t('取消失败'), 'error')
    return
  }
  notify(t('已取消任务'))
  void refreshWallet()
  if (node.data.mediaJobId) {
    // 作业接口会把任务取消映射成失败，这里只提前查一次让节点别再转圈
    const job = await mediaApi.get(node.data.mediaJobId)
    if (job?.success && job.data)
      applyMediaJobToNode(nodeId, job.data)
    return
  }
  const task = await taskApi.get(taskId)
  if (task?.success && task.data) {
    applyTaskToNode(nodeId, task.data)
    if (task.data.status !== 'pending' && task.data.status !== 'running')
      stopPolling(nodeId)
  }
}

/** 片段重拍：把选中的那段视频交给模型重拍，生成成功后再把头、新片段、尾拼回原片 */
/** 正在提交重拍的节点。量时长、扣点确认、裁参考片段都是异步的，节点状态要到很后面才变成 pending，连点会出两条任务 */
const retakeSubmitting = new Set<string>()

async function submitRetakeSegment(node: CanvasFlowNode & { data: CanvasNodeData }, payload?: GeneratePayload) {
  if (retakeSubmitting.has(node.id))
    return
  retakeSubmitting.add(node.id)
  try {
    await submitRetakeSegmentOnce(node, payload)
  }
  finally {
    retakeSubmitting.delete(node.id)
  }
}

async function trimReference(assetId: number, start: number, end: number): Promise<number | null> {
  if (!assetId || end - start < 0.3 || !mediaActions.value.some(a => a.action === 'trim' && a.available))
    return null
  const canvas = await canvasSource.ensure()
  if (!canvas) throw new Error(t('保存失败'))
  const res = await mediaApi.create({
    action: 'trim', asset_id: assetId, canvas_id: canvas || undefined, params: { start, end, accurate: true },
  })
  if (!res?.success || !res.data?.id) {
    notify(res?.message || t('提交失败'), 'error')
    return 0
  }
  const job = await waitMediaJob(res.data.id, 900000)
  if (canvas !== props.canvasId || !job || job.status !== 2 || !job.output_asset_id || job.source_asset_id !== assetId) {
    notify(job?.error || t('处理失败'), 'error')
    return 0
  }
  return job.output_asset_id
}

async function submitRetakeSegmentOnce(node: CanvasFlowNode & { data: CanvasNodeData }, payload?: GeneratePayload) {
  if (practiceBlocked())
    return
  const params = node.data.retakeParams
  if (!params)
    return
  if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return
  }
  const sourceNode = mediaSourceNode(node, params.sourceId)
  const raw = isContentNode(sourceNode) ? String(sourceNode.data.content || '').trim() : ''
  if (!raw || !isMediaUrl(raw)) {
    notify(t('请先生成或添加一段视频'), 'error')
    return
  }
  const src = resolveMediaUrl(raw)
  let duration = Number(params.duration) || 0
  if (!(duration > 0))
    duration = await probeMediaDuration(src)
  const seconds = duration > 0
    ? rangeToSeconds({ start: params.start, end: params.end }, duration, 0.5)
    : null
  if (!seconds) {
    notify(t('请在胶片条上圈选至少 0.5 秒的片段'), 'error')
    return
  }
  let model = String(payload?.model || '').trim()
  const picked = generationModels.value.find(item => item.model === model)
  if (model && !hasVideoReference(picked)) {
    notify(t('canvas.shared.modelNoVideoInput'), 'error')
    return
  }
  if (!model)
    model = generationModels.value.find(item => item.type === 'video' && item.priced && hasVideoReference(item))?.model || ''
  if (!model) {
    notify(t('canvas.shared.noRefVideoModel'), 'error')
    return
  }
  const pickedDuration = Number(payload?.params?.duration)
  const span = pickedDuration > 0 ? pickedDuration : retakeChargeSeconds(seconds.end - seconds.start)
  const wholeClip = seconds.start <= 0.15 && duration - seconds.end <= 0.15
  const inputSeconds = wholeClip ? duration : seconds.end - seconds.start
  const issue = videoReferenceIssue(await loadModelDetail(model), [inputSeconds], span)
  if (issue) {
    notify(issue.params ? t(issue.key, issue.params) : t(issue.key), 'error')
    return
  }
  const resolution = typeof payload?.params?.resolution === 'string' ? payload.params.resolution.trim() : ''
  const ratio = typeof payload?.params?.ratio === 'string' ? payload.params.ratio.trim() : ''
  const audio = typeof payload?.params?.audio === 'boolean' ? payload.params.audio : undefined
  // 报价和下面真正提交的参数同一份：分辨率、有声、参考视频（就是圈出来的这一段）都影响扣点
  const taskParams = {
    mode: 'reference' as const,
    duration: span,
    count: 1,
    ...(resolution ? { resolution } : {}),
    ...(ratio && ratio !== '智能' ? { ratio } : {}),
    ...(audio !== undefined ? { audio } : {}),
  }
  if (!await gateSpend(estimateSpend(model, taskParams, 1, [{ role: 'reference_video', duration: inputSeconds }])))
    return
  // 裁参考片段和上传都在创建任务之前。先转起来，避免节点先播着原片干等。
  updateNodeData(node.id, {
    ...nodeGeneratePatch(model, taskParams),
    videoMode: taskParams.mode,
    taskStatus: 'pending', taskProgress: 0, taskError: '',
  })
  const clearRetakePending = () => {
    updateNodeData(node.id, { taskStatus: '', taskProgress: 0, retakeStitch: undefined })
  }
  // 改动框里写的是「这一段要改成什么」。源视频上的镜头描述另带给模型，不能被兜底句换掉。
  let change = stripCameraTokens(String(payload?.prompt || node.data.prompt || '')).trim()
  if (change)
    change = expandMarkTokens(expandCameraTokens(change), node.data.markElements)
  let sourcePrompt = ''
  if (isContentNode(sourceNode) && sourceNode.id !== node.id) {
    sourcePrompt = stripCameraTokens(String(sourceNode.data.prompt || '')).trim()
    if (sourcePrompt)
      sourcePrompt = expandMarkTokens(expandCameraTokens(sourcePrompt), sourceNode.data.markElements)
  }
  const prompt = composeRetakePrompt({
    change,
    sourcePrompt,
    start: seconds.start,
    end: seconds.end,
    fallback: t('canvas.workspace.reshootPrompt'),
  })
  const sourceAssetId = isContentNode(sourceNode) ? Number(sourceNode.data.assetId) || 0 : 0
  let videoId = wholeClip && sourceAssetId > 0 ? sourceAssetId : await trimReference(sourceAssetId, seconds.start, seconds.end)
  if (videoId === 0 || !findNode(node.id)) {
    clearRetakePending()
    return
  }
  if (!videoId) {
    if (canvasMergeRunning.value) {
      clearRetakePending()
      notify(t('canvas.cut.busy'))
      return
    }
    canvasMergeRunning.value = true
    try {
      const { trimVideoBlob } = await import('~/utils/canvas-video-merge.ffmpeg')
      const blob = await trimVideoBlob(src, seconds.start, seconds.end)
      const file = new File([blob], 'retake-source.mp4', { type: 'video/mp4' })
      const uploaded = await assetApi.upload(file, undefined, 'media')
      if (!uploaded?.success || !uploaded.data?.id) {
        clearRetakePending()
        notify(uploaded?.message || t('提交失败'), 'error')
        return
      }
      videoId = Number(uploaded.data.id)
    }
    catch {
      clearRetakePending()
      notify(t('canvas.shared.videoReadFail'), 'error')
      return
    }
    finally {
      canvasMergeRunning.value = false
    }
  }
  updateNodeData(node.id, {
    prompt: change,
    retakeStitch: { sourceUrl: src, start: seconds.start, end: seconds.end, duration },
  })
  const res = await canvasSource.task({
    type: 'video',
    model,
    prompt,
    params: taskParams,
    inputs: [{ asset_id: videoId, role: 'reference_video' }],
    canvas_id: props.canvasId || undefined,
    node_id: node.id,
  })
  if (!res?.success || !res.data) {
    clearRetakePending()
    notify(res?.message || t('提交失败'), 'error')
    return
  }
  applyTaskToNode(node.id, res.data)
  pushHistory()
  void refreshWallet()
  if (sourceAssetId && res.data.status !== 'failed' && res.data.status !== 'cancelled'
    && mediaActions.value.some(a => a.action === 'retake_stitch' && a.available)) {
    const accepted = await submitMediaJob(node, 'retake_stitch', { asset_id: sourceAssetId }, {
      clip_task_id: res.data.id, start: seconds.start, end: seconds.end, duration,
    }, { label: '片段重拍' })
    if (accepted) {
      updateNodeData(node.id, { retakeStitch: undefined })
      await props.requestSave?.()
      return
    }
  }
  if (res.data.status === 'pending' || res.data.status === 'running') {
    notify(t('已提交 {label}', { label: t('片段重拍') }))
    pollTask(node.id, res.data.id)
  }
  else if (res.data.status === 'succeeded') {
    void finishRetakeStitch(node.id, res.data.result_url)
  }
  else if (res.data.status === 'failed') {
    updateNodeData(node.id, { retakeStitch: undefined, taskStatus: 'failed', taskError: res.data.error_msg || '' })
    notify(res.data.error_msg || t('生成失败'), 'error')
  }
}

/** 重拍已经出片：摘掉标记，这张卡片之后就是普通视频 */
function releaseSettledRetake(nodeId: string) {
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node))
    return
  const patch = settledRetakePatch(node.data)
  if (patch)
    updateNodeData(nodeId, patch)
}

/** 等浏览器里正在跑的裁剪 / 合成结束。ffmpeg 一次只能跑一个作业。 */
function waitMergeIdle() {
  return new Promise<void>((resolve) => {
    if (!canvasMergeRunning.value) {
      resolve()
      return
    }
    const stop = watch(canvasMergeRunning, (busy) => {
      if (!busy) {
        stop()
        resolve()
      }
    })
  })
}

/** 正在排队或正在拼的重拍节点，避免同一个节点被拼两次 */
const retakeStitching = new Set<string>()

/**
 * 重拍片段生成完后，在浏览器里把头、新片段、尾拼回一条。
 * 新片段是花了积分出的：别的作业占着 ffmpeg 就排队等，拼失败就把片段地址留在节点上，可以不花钱重拼。
 */
async function finishRetakeStitch(nodeId: string, clipUrl?: string) {
  const first = findNode(nodeId) as CanvasFlowNode | undefined
  const pending = first && isContentNode(first) ? first.data.retakeStitch : undefined
  const clip = String(clipUrl || pending?.clip || (first && isContentNode(first) ? first.data.content : '') || '').trim()
  if (!pending?.sourceUrl || !clip || !isMediaUrl(clip)) {
    releaseSettledRetake(nodeId)
    return
  }
  if (retakeStitching.has(nodeId))
    return
  retakeStitching.add(nodeId)
  // 先把片段地址记到节点上：排队期间刷新页面，回来还能接着拼
  updateNodeData(nodeId, { retakeStitch: { ...pending, clip }, taskStatus: 'running', taskProgress: 90, taskError: '' })
  while (canvasMergeRunning.value)
    await waitMergeIdle()
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  const stitch = node && isContentNode(node) ? node.data.retakeStitch : undefined
  if (!stitch?.sourceUrl) {
    // 等的时候节点被删了或换了内容
    retakeStitching.delete(nodeId)
    return
  }
  canvasMergeRunning.value = true
  try {
    const { stitchRetakeBlob } = await import('~/utils/canvas-video-merge.ffmpeg')
    const blob = await stitchRetakeBlob(stitch.sourceUrl, resolveMediaUrl(clip), stitch, publishMergeProgress)
    const localUrl = URL.createObjectURL(blob)
    updateNodeData(nodeId, {
      content: localUrl,
      taskStatus: 'succeeded',
      taskProgress: 100,
      taskError: '',
      tag: '',
      retakeParams: undefined,
      retakeStitch: undefined,
    })
    const file = new File([blob], 'retake.mp4', { type: 'video/mp4' })
    const uploaded = await assetApi.upload(file, undefined, 'media')
    if (uploaded?.success && uploaded.data?.url) {
      URL.revokeObjectURL(localUrl)
      updateNodeData(nodeId, { content: uploaded.data.url, assetId: uploaded.data.id })
    }
    pushHistory()
    notify(t('{label} 处理完成', { label: node?.data && isContentNode(node) ? node.data.label : t('片段重拍') }))
  }
  catch {
    // 节点先放新片段，拼接标记和片段地址留着：点提示里的按钮或刷新页面都会重拼，不再出片
    updateNodeData(nodeId, { content: clip, taskStatus: 'succeeded', taskProgress: 100, retakeStitch: { ...stitch, clip } })
    toast.add({
      title: t('canvas.retake.stitchFailed'),
      color: 'error',
      close: true,
      progress: false,
      orientation: 'horizontal',
      actions: [{ label: t('canvas.retake.stitchRetry'), onClick: () => { void finishRetakeStitch(nodeId, clip) } }],
    })
  }
  finally {
    canvasMergeRunning.value = false
    publishMergeProgress(null)
    retakeStitching.delete(nodeId)
  }
}

/** 画布加载后：新片段已出、还没拼回去的重拍节点接着拼（上次排队时刷新了，或拼失败过） */
function resumeRetakeStitches() {
  for (const node of nodes.value) {
    if (!isContentNode(node))
      continue
    const stitch = node.data.retakeStitch
    // 同一个节点不会拼两次：任务轮询也可能把它接回来，finishRetakeStitch 里按节点去重
    if (stitch?.clip)
      void finishRetakeStitch(node.id, stitch.clip)
  }
}

const promptEditorContent = computed(() => {
  const node = selected.value
  if (!node || !isContentNode(node))
    return ''
  return node.data.kind === 'text' ? node.data.content : node.data.prompt
})

function onTextPicked(text: string, title?: string) {
  textPickOpen.value = false
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  const body = text.trim()
  if (!body)
    return
  if (node.data.kind !== 'text') {
    const prev = String(node.data.prompt || '').trimEnd()
    const next = prev ? `${prev}\n${body}` : body
    const ids = cameraIdsInPrompt(next)
    updateNodeData(node.id, {
      prompt: next,
      cameraMoves: ids.length ? [...new Set(ids)] : undefined,
      cameraMove: ids.at(-1),
    })
  }
  else {
    const prev = (node.data.content || '').trimEnd()
    updateNodeData(node.id, { content: prev ? `${prev}\n${body}` : body })
  }
  pushHistory()
  notify(title ? t('已插入「{name}」', { name: title }) : t('已插入'))
}

function markSourceOf(node: CanvasFlowNode) {
  if (!isContentNode(node))
    return ''
  if (node.data.kind === 'image' || node.data.kind === 'panorama') {
    const content = node.data.content?.trim() || ''
    if (content && isMediaUrl(content))
      return content
  }
  if (node.data.refUrl && isMediaUrl(node.data.refUrl))
    return node.data.refUrl
  return ''
}

function openMarkEditor(node = selected.value, kind: 'mark' | 'erase' = 'mark') {
  if (!node || !isContentNode(node) || nodeLocked(node))
    return
  const src = markSourceOf(node)
  if (!src) {
    notify(t('请先添加参考图或生成一张图，再标记区域'), 'error')
    return
  }
  markNodeId.value = node.id
  markSrc.value = resolveMediaUrl(src)
  markInk.value = false
  markExisting.value = ''
  if (kind === 'mark') {
    const ink = node.data.markInkUrl?.trim() || ''
    const mask = node.data.markUrl?.trim() || ''
    if (ink && isMediaUrl(ink)) {
      markExisting.value = resolveMediaUrl(ink)
      markInk.value = true
    }
    else if (mask && isMediaUrl(mask)) {
      markExisting.value = resolveMediaUrl(mask)
    }
  }
  markMode.value = kind
  closeOverlays(['smartEdit', 'depth', 'light', 'angle', 'crop', 'outpaint', 'flip'])
  markOpen.value = true
  canvasMarkNodeId.value = kind === 'mark' ? node.id : ''
}

const canvasMarkNodeId = useState('canvas-mark-node-id', () => '')
watch(markOpen, (on) => {
  if (!on)
    canvasMarkNodeId.value = ''
})

function startMarkPick(node = selected.value) {
  if (!node || !isContentNode(node) || nodeLocked(node))
    return
  canvasMarkPick.value = {
    open: true,
    ownerId: node.id,
    analyzingId: '',
    // 本轮只画新点的框，旧标记留在提示词里，画面上不带出来
    baselineIds: (node.data.markElements ?? []).map(item => item.id),
  }
  notify(t('canvas.mark.clickHint'))
}

let markHitEpoch = 0
onUnmounted(() => { markHitEpoch++ })

function closeMarkPick() {
  markHitEpoch++
  const ownerId = canvasMarkPick.value.ownerId
  canvasMarkPick.value = emptyMarkPick()
  canvasMarkTap.value = null
  if (!ownerId)
    return
  const owner = findNode(ownerId)
  if (owner)
    addSelectedNodes([owner])
}

let markHitPending = 0

function commitMark(ownerId: string, sourceNodeId: string, name: string, box: CanvasMarkBox, media?: { assetId?: number, url?: string }) {
  if (!canvasMarkPick.value.open || canvasMarkPick.value.ownerId !== ownerId)
    return
  const owner = findNode(ownerId) as CanvasFlowNode | undefined
  if (!owner || !isContentNode(owner) || nodeLocked(owner))
    return
  const items = [...(owner.data.markElements ?? [])]
  const row = {
    id: newMarkId(),
    name: name || t('canvas.mark.label', { n: items.length + 1 }),
    sourceNodeId,
    box,
    assetId: media?.assetId,
    url: media?.url,
  }
  items.push(row)
  const placed = insertMarkToken(owner.data.prompt || '', row.id, inspectorRef.value?.caretOffset?.())
  updateNodeData(owner.id, {
    markElements: items,
    prompt: placed.prompt,
  })
  inspectorRef.value?.setCaret?.(placed.caret)
  pushHistory()
}

function finishMarkHit() {
  markHitPending = Math.max(0, markHitPending - 1)
  if (markHitPending === 0 && canvasMarkPick.value.open)
    canvasMarkPick.value = { ...canvasMarkPick.value, analyzingId: '' }
}

/** 点在图上的物体：看图模型认出名称和范围，再把这块裁下来放进提示词 */
async function placeMark(nodeId: string, x: number, y: number, drawn?: CanvasMarkBox) {
  const owner = findNode(canvasMarkPick.value.ownerId) as CanvasFlowNode | undefined
  const image = findNode(nodeId) as CanvasFlowNode | undefined
  if (!owner || !isContentNode(owner) || !image || !isContentNode(image) || nodeLocked(owner))
    return
  if (image.data.kind !== 'image' && image.data.kind !== 'panorama') {
    notify(t('只有图片能标记'))
    return
  }
  const src = resolveMediaUrl(markSourceOf(image))
  if (!src) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  if (practiceBlocked())
    return
  const ownerId = owner.id
  const epoch = markHitEpoch
  const alive = () => epoch === markHitEpoch && canvasMarkPick.value.open && canvasMarkPick.value.ownerId === ownerId
  if (!alive())
    return
  markHitPending++
  canvasMarkPick.value = { ...canvasMarkPick.value, analyzingId: nodeId }
  try {
    const drawnBox = drawn && drawn.w > 0 && drawn.h > 0 ? drawn : null
    let name = ''
    let box: CanvasMarkBox | null = drawnBox
    const model = await resolveVisionTextModel()
    if (!alive())
      return
    if (model) {
      if (!await gateSpend(estimateSpend(model, {})))
        return
      if (!alive())
        return
      try {
        // 原图在 CDN 上，浏览器跨域读不了像素。只把已有资产 id 交给看图任务，由服务端自己取图。
        let assetId = Number(image.data.assetId || image.data.refAssetId || 0)
        if (!assetId)
          assetId = await ensureNodeImageAsset(image)
        if (!alive())
          return
        if (assetId) {
          const res = await canvasSource.task({
            type: 'text',
            model,
            prompt: drawnBox ? markRegionInstruction(drawnBox, locale.value) : markHitInstruction(x, y, locale.value),
            params: { mark_hit: true },
            inputs: [{ asset_id: assetId, role: 'image' }],
            canvas_id: props.canvasId || undefined,
          })
          if (!alive())
            return
          if (!res?.success || !res.data)
            throw new Error(res?.message || t('识别失败，请稍后重试'))
          void refreshWallet()
          const text = res.data.status === 'succeeded'
            ? String(res.data.result_text || '')
            : await waitCanvasText(res.data.id, alive, t('识别失败，请稍后重试'))
          if (!alive())
            return
          if (drawnBox) {
            name = parseMarkName(text)
          }
          else {
            const hit = parseMarkHit(text, x, y)
            if (hit) {
              name = hit.name
              box = hit.box
            }
          }
        }
      }
      catch (error) {
        if (!alive())
          return
        const message = error instanceof Error ? error.message : String(error)
        if (message === 'cancelled')
          return
      }
    }
    if (!alive())
      return
    if (!box)
      box = placeMarkBox(x, y)
    const blob = await cropImageFraction(src, box)
    if (!alive())
      return
    const uploaded = await assetApi.upload(new File([blob], 'mark.jpg', { type: 'image/jpeg' }), undefined, 'media')
    if (!alive())
      return
    if (!uploaded?.success || !uploaded.data?.id || !uploaded.data.url)
      throw new Error(uploaded?.message || t('标记上传失败'))
    commitMark(ownerId, nodeId, name, box, { assetId: uploaded.data.id, url: uploaded.data.url })
  }
  catch (error) {
    if (!alive())
      return
    const message = error instanceof Error ? error.message : String(error)
    if (message === 'cancelled')
      return
    const unreadable = message === 'image' || message === 'ctx' || message === 'blob'
    notify(unreadable ? t('assets.library.imageUnreadable') : (message || t('标记上传失败')), 'error')
  }
  finally {
    finishMarkHit()
  }
}

function onRemoveMark(id: string) {
  if (selectionWriteBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  const items = (node.data.markElements ?? []).filter(item => item.id !== id)
  updateNodeData(node.id, {
    markElements: items.length ? items : undefined,
    prompt: stripMarkToken(node.data.prompt || '', id),
  })
  pushHistory()
}

watch(() => canvasMarkTap.value?.seq, () => {
  const tap = canvasMarkTap.value
  if (!tap || !canvasMarkPick.value.open)
    return
  placeMark(tap.nodeId, tap.x, tap.y, tap.box)
})

async function onMarkConfirm(blob: Blob, model?: string, ink?: Blob) {
  if (markMode.value === 'erase') {
    await runInpaint(blob, model)
    return
  }
  const node = findNode(markNodeId.value) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node))
    return
  if (!ink) {
    notify(t('canvas.shared.strokeExportFail'), 'error')
    return
  }
  const src = markSrc.value
  if (!src) {
    notify(t('assets.library.imageUnreadable'), 'error')
    return
  }
  inpaintBusy.value = true
  try {
    const flat = await compositeMarkImage(src, ink)
    const uploaded = await assetApi.upload(new File([flat], 'mark.jpg', { type: 'image/jpeg' }), undefined, 'media')
    if (!uploaded?.success || !uploaded.data?.url) {
      notify(uploaded?.message || t('标记上传失败'), 'error')
      return
    }
    const size = nodeSize(node)
    const id = nextId('image')
    const sibling: CanvasFlowNode = {
      id,
      type: 'easytv',
      position: { x: node.position.x + size.w + 80, y: node.position.y },
      width: size.w,
      height: size.h,
      style: { width: `${size.w}px`, height: `${size.h}px` },
      selected: true,
      data: {
        kind: 'image',
        label: t('canvas.workspace.annotation'),
        tag: '标注',
        content: uploaded.data.url,
        assetId: uploaded.data.id,
        prompt: '',
        mode: 'idle',
      },
    }
    if (node.parentNode) {
      sibling.parentNode = node.parentNode
      sibling.extent = 'parent'
      sibling.expandParent = true
    }
    for (const item of nodes.value)
      item.selected = false
    if (node.data.markInkUrl || node.data.markUrl) {
      updateNodeData(node.id, {
        markAssetId: undefined,
        markUrl: '',
        markInkAssetId: undefined,
        markInkUrl: '',
      })
    }
    addNodes(sibling)
    addEdges({
      id: `e-${node.id}-${id}-${Date.now()}`,
      source: node.id,
      target: id,
      sourceHandle: 'out',
      targetHandle: 'in',
      ...defaultEdgeOptions,
    })
    pushHistory()
    markOpen.value = false
    notify(t('canvas.workspace.annotationAdded'))
    nextTick(() => {
      const created = findNode(id)
      if (created)
        addSelectedNodes([created])
    })
  }
  catch {
    notify(t('canvas.shared.strokeExportFail'), 'error')
  }
  finally {
    inpaintBusy.value = false
  }
}

async function runInpaint(blob: Blob, preferredModel?: string) {
  const from = findNode(markNodeId.value) as CanvasFlowNode | undefined
  if (!from || !isContentNode(from))
    return
  if (from.data.taskStatus === 'pending' || from.data.taskStatus === 'running') {
    notify(t('该节点正在生成中'))
    return
  }
  const models = await ensureModels()
  const model = pickImageEditModel(models, preferredModel || defaultImageModel(), true)
  if (!model) {
    notify(t('暂无支持局部修改的图片模型，请联系运营开通 gpt-image 系模型'), 'error')
    return
  }
  inpaintBusy.value = true
  try {
    const assetId = await ensureNodeImageAsset(from)
    if (!assetId) {
      notify(t('assets.library.imageUnreadable'), 'error')
      return
    }
    const file = new File([blob], 'inpaint-mask.png', { type: 'image/png' })
    const uploaded = await assetApi.upload(file, undefined, 'media')
    if (!uploaded?.success || !uploaded.data) {
      notify(uploaded?.message || t('标记上传失败'), 'error')
      return
    }
    const prompt = IMAGE_EDIT_PROMPTS.inpaint
    await submitDerivedTask(spawnDerivedImage(from, '移除物体', prompt), '移除物体', {
      type: 'image',
      model,
      prompt,
      params: { edit: 'inpaint', mode: 'i2i' },
      inputs: [
        { asset_id: assetId, role: 'image' },
        { asset_id: uploaded.data.id, role: 'mask' },
      ],
    })
    markOpen.value = false
  }
  finally {
    inpaintBusy.value = false
  }
}

function onCamPick(id: string) {
  const node = selected.value
  camLibOpen.value = false
  if (!node || !isContentNode(node))
    return
  inspectorRef.value?.insertCameraMove?.(id)
  pushHistory()
}

/** 选中宫格预设：提示词接到用户已写的内容后面，比例写进 data.params（Inspector 优先读它） */
function onGridPick(id: string) {
  const node = selected.value
  gridOpen.value = false
  const preset = gridPresetById(id)
  if (!node || !isContentNode(node) || !preset)
    return
  updateNodeData(node.id, gridPresetPatch(preset, node.data.prompt, node.data.params))
  pushHistory()
  notify(t('已套用「{name}」，可以直接生成', { name: t(preset.label) }))
}

function onPresetPick(id: string) {
  const node = selected.value
  presetOpen.value = false
  if (!node || !isContentNode(node))
    return
  updateNodeData(node.id, { fxPreset: id })
  pushHistory()
}

/** 风格库：再点同一个风格即取消，弹窗留着。新选中由风格库自己关掉。套用即 POST /style/:id/use 记一次，失败静默。 */
function onStyleLibPick(style: Style) {
  if (stylePickFor.value === 'extend') {
    extendStudioRef.value?.applyStyle?.(style)
    return
  }
  if (stylePickFor.value === 'chat') {
    emit('chat-style', style)
    return
  }
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  if (node.data.stylePreset?.id === style.id) {
    updateNodeData(node.id, { stylePreset: undefined })
    pushHistory()
    notify(t('已清除风格'))
    return
  }
  updateNodeData(node.id, {
    stylePreset: {
      id: style.id,
      name: style.name,
      prompt: style.prompt,
      negative: style.negative || undefined,
      refUrls: style.ref_urls?.length ? [...style.ref_urls] : undefined,
    },
  })
  pushHistory()
  styleApi.use(style.id).catch(() => {})
  notify(t('已套用风格「{name}」', { name: style.name }))
}

function onStyleLibClear() {
  if (stylePickFor.value === 'extend') {
    extendStudioRef.value?.clearStyle?.()
    return
  }
  if (stylePickFor.value === 'chat') {
    emit('chat-style', null)
    return
  }
  const node = selected.value
  if (!node || !isContentNode(node) || !node.data.stylePreset)
    return
  updateNodeData(node.id, { stylePreset: undefined })
  pushHistory()
  notify(t('已清除风格'))
}

function openStyleLibrary(target: '' | 'extend' | 'chat' = '') {
  stylePickFor.value = target
  styleLibOpen.value = true
}

async function selectViralSource(node: CanvasFlowNode) {
  for (const item of nodes.value)
    item.selected = false
  node.selected = true
  await nextTick()
  if (!(viralOpen.value && viralNodeId.value === node.id))
    openViralBar()
}

provide(CANVAS_REMAKE_KEY, {
  preview: remakeUpload.preview,
  relink: relinkRemake,
  analyzing: computed(() => analyzingSource.value),
  open(id) {
    const node = findNode(id) as CanvasFlowNode | undefined
    if (isContentNode(node) && !props.readonly && !canvasLocked.value && !practiceLocked.value && !nodeLocked(node))
      void selectViralSource(node)
  },
})

async function openRemakeAsset(asset: Asset) {
  if (props.readonly || canvasLocked.value || practiceLocked.value || asset.type !== 'video' || !isMediaUrl(asset.url))
    return false
  const id = addAssetNodeAtCenter(asset)
  const node = id ? findNode(id) as CanvasFlowNode | undefined : undefined
  if (!isContentNode(node))
    return false
  await selectViralSource(node)
  return viralOpen.value && viralNodeId.value === node.id
}

function relinkRemake(id: string) {
  const node = findNode(id) as CanvasFlowNode | undefined
  if (props.readonly || canvasLocked.value || practiceLocked.value || !isContentNode(node) || nodeLocked(node))
    return
  const local = node.data.remakeLocal
  if (!local)
    return
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.mp4,.mov,.webm'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file)
      return
    if (!isRemakeFile(file) || file.size !== local.size || (local.fingerprint
      ? await remakeFingerprint(file).catch(() => '') !== local.fingerprint : file.name !== local.name)) {
      notify(t('home.hero.remakeMismatch'), 'error')
      return
    }
    const latest = findNode(id) as CanvasFlowNode | undefined
    if (isContentNode(latest) && latest.data.remakeLocal?.key === local.key)
      remakeUpload.attach(local.key, file)
  }
  input.click()
}

/** 一个原片节点承载多个可独立编辑的版本。只交接这次点击授权的分析，不自动出片。 */
function prepareViralRemake(draft: RemakeDraft) {
  if (props.readonly || canvasLocked.value || practiceLocked.value || remakeUploading.value || viralBusy.value)
    return false
  const id = nextId('video')
  const { x, y } = centerFlowPoint()
  const { w, h } = refNodeSize('video', draft)
  const { width, height, duration, media, versions } = draft
  const video = media.video
  const key = crypto.randomUUID?.() || id + '-' + Date.now()
  if (!('id' in video))
    remakeUpload.attach(key, video)
  addNodes({
    id, type: 'easytv',
    position: { x: x - w / 2, y: y - h / 2 },
    width: w, height: h, style: { width: w + 'px', height: h + 'px' },
    data: {
      kind: 'video', mode: 'idle', label: video.name, prompt: '',
      ...('id' in video ? { content: video.url, assetId: video.id } : {
        content: '', remakeLocal: { key, name: video.name, size: video.size, duration },
      }),
      remakeVersions: versions > 1 ? { count: versions, index: 0, saved: {} } : undefined,
      remakeOptions: { ...draft.options, pictures: {}, pendingPictures: (['role', 'scene'] as const).filter(k => media[k]) },
    },
  })
  const first = findNode(id)
  if (first)
    addSelectedNodes([first])
  pushHistory()
  if (!('id' in video)) {
    void remakeFingerprint(video).then((fingerprint) => {
      const node = findNode(id) as CanvasFlowNode | undefined
      if (isContentNode(node) && node.data.remakeLocal?.key === key) {
        updateNodeData(id, { remakeLocal: { ...node.data.remakeLocal, fingerprint } })
        pushHistory()
      }
    }).catch(() => {}) // 非安全上下文不支持 Web Crypto，重连时仍校验文件名与大小。
  }
  remakeUpload.startPictures(media, (pictures) => {
    const node = findNode(id) as CanvasFlowNode | undefined
    if (!isContentNode(node) || !node.data.remakeOptions)
      return
    const options = node.data.remakeOptions
    const pending = options.pendingPictures || []
    if (!pending.some(kind => pictures[kind]))
      return
    const remakeOptions = { ...options, pictures: { ...options.pictures, ...pictures }, pendingPictures: pending.filter(k => !pictures[k]) }
    updateNodeData(id, {
      remakeOptions,
      ...updateRemakePlans(node.data, (plan) => {
        const incoming = { ...pictures }
        for (const entity of plan.entities) {
          if ((entity.assetId || entity.target) && (entity.kind === 'role' || entity.kind === 'scene'))
            delete incoming[entity.kind]
        }
        return { ...plan, entities: applyRemakePictures(plan.entities, { ...options, pictures: incoming }) }
      }),
    })
    pushHistory()
  })
  if (selectedId.value === id && !viralOpen.value)
    openViralBar()
  void startRemakeAnalysis(id, draft.analysisPoints, { width, height, duration })
  return true
}

/**
 * 对话栏的爆款拉片复刻：新视频先落成节点再拉片；已有分镜时记下替换说明，用户说开始生成才出片。
 * 和视频节点上的爆款复刻是同一条：先看画面拆镜头，再替换，再逐镜出视频。
 */
async function startViralFromChat(req: ViralChatRequest): Promise<ViralChatOutcome> {
  if (props.readonly || canvasLocked.value)
    return { status: 'failed' }
  let node: CanvasFlowNode | undefined
  if (req.assetId && req.url) {
    const id = addAssetNodeAtCenter({
      id: req.assetId,
      type: 'video',
      url: req.url,
      name: req.name || t('canvas.workspace.refVideo'),
    } as Asset)
    node = id ? findNode(id) as CanvasFlowNode | undefined : undefined
  }
  else if (req.nodeId) {
    const found = findNode(req.nodeId) as CanvasFlowNode | undefined
    if (found && isContentNode(found) && found.data.kind === 'video')
      node = found
  }
  if (!node) {
    const selectedVideo = selectedNodes.value.find(item => isContentNode(item) && item.data.kind === 'video' && item.data.content?.trim())
    const planned = nodes.value.filter((item): item is CanvasFlowNode => isContentNode(item) && item.data.kind === 'video' && Boolean(item.data.viralPlan?.shots?.length))
    node = (selectedVideo as CanvasFlowNode | undefined) || (planned.length === 1 ? planned[0] : undefined)
  }
  if (!node || !isContentNode(node) || node.data.kind !== 'video')
    return { status: 'need-video' }
  await selectViralSource(node)
  const note = (req.note || '').trim().slice(0, 500)
  if (viralNodeId.value !== node.id || viralBusy.value || nodeLocked(node))
    return { status: 'failed' }
  const hadPlan = Boolean(node.data.viralPlan?.shots?.length)
  if (!hadPlan)
    await onViralSubmit(note)
  const plan = await applyViralOptions(node.id, req)
  if (!plan)
    return { status: 'failed' }
  const base = {
    ...viralOutcomeFromPlan(note ? 'noted' : 'analyzed', plan, node.data.label, note), nodeId: node.id,
    outputRatio: viralRatioValue.value, outputClarity: viralResolutionValue.value,
    clipSeconds: viralClipSeconds.value,
  }
  if (!hadPlan)
    return base
  if (req.generate) {
    const submitted = await onViralSubmit()
    return { ...base, status: submitted ? 'submitted' : 'failed' }
  }
  if (req.place || req.revise || req.hold) {
    const single = base.clipSeconds.length === 1
    const clip = single ? ensureMergedViralClip(node, plan, Boolean(req.place)) : null
    if (req.place && !clip)
      return { ...base, status: base.clipSeconds.length > 1 ? 'ready' : 'failed' }
    return { ...base, status: req.place ? 'placed' : req.hold ? 'held' : 'revised', nodeLabel: clip?.data?.label }
  }
  return base
}

defineExpose({ isEmpty, getGraph, loadGraph, flushMergeUploads, hasBlobMedia, replaceBlobMedia, addNodeAtCenter, startTimeline, insertSubjectNode, insertTextNode, insertImageNodes, insertAudioNodes, insertVideoNodes, resetBriefPlaced, generateBriefPlaced, generateFromChat, trackChatMedia, estimateBriefPlaced, placeBriefVideos, composeBrief, composeAudioSources, pickAssetFromChat, addAssetNodeAtCenter, selectionLabels, assistContext, assistMediaNodes, estimateProduction, readProductionNode, submitProductionNode, waitProductionNode, citedNode, applyAssistChanges, generatePlacedMedia, undoAssistChanges, openStyleLibrary, refreshRunQueue, locateNode, commentNodeHint, prepareViralRemake, openRemakeAsset, remakeUploading, startViralFromChat })

function commentNodeHint(nodeId: string) {
  const hint = canvasCommentNodeHint(nodes.value, nodeId, t)
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  if (hint && isContentNode(node)) hint.title = node.data.title?.trim() || mediaNames.base(nodeId, node.data) || hint.title
  return hint
}

/** 我的风格：新建 / 编辑都走同一个弹窗，风格库留在底下，保存后只刷新「我的」列表 */
function onStyleLibCreate() {
  styleEditTarget.value = null
  styleEditPreset.value = null
  styleEditFromExtract.value = false
  styleEditOpen.value = true
}

function onStyleLibEdit(style: Style) {
  styleEditTarget.value = style
  styleEditPreset.value = null
  styleEditFromExtract.value = false
  styleEditOpen.value = true
}

function closeStyleEdit() {
  styleEditOpen.value = false
  styleEditFromExtract.value = false
}

function onStyleEditSaved(style: Style) {
  styleMineVersion.value++
  if (!styleEditFromExtract.value)
    return
  styleEditFromExtract.value = false
  // 「从当前图定风格」保存即套用：节点上如果已是别的风格，直接换成新的
  const node = selected.value
  if (node && isContentNode(node) && node.data.stylePreset?.id === style.id)
    return
  onStyleLibPick(style)
}

/**
 * 从当前图定风格（API.md 34.5）：让看图文本模型只输出一段风格描述，
 * 回填到保存表单（名字取片段开头、封面取节点图、留痕来源资产）。
 * 模型选型与反推提示词 / 提示词优化同一套；走普通文本任务计费。
 */
async function runStyleExtract() {
  // 「从当前图定风格」会真提交一个识图文本任务（不经回放拦截），跟练期间必须挡在提交之前
  if (practiceBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node) || styleExtractBusy.value)
    return
  const src = currentImageSrc(node)
  if (node.data.kind !== 'image' || !src) {
    notify(t('请先生成或添加一张图片'), 'error')
    return
  }
  const model = await resolveVisionTextModel()
  if (!model) {
    notify(t('暂无能识别图片的文本模型，请联系运营开通'), 'error')
    return
  }
  if (!await gateSpend(estimateSpend(model, {})))
    return
  const seq = ++styleExtractSeq
  styleExtractBusy.value = true
  try {
    const assetId = await ensureNodeImageAsset(node)
    if (!assetId)
      throw new Error(t('assets.library.imageUnreadable'))
    const res = await canvasSource.task({
      type: 'text',
      model,
      prompt: styleExtractInstruction(locale.value),
      params: { style_extract: true },
      inputs: [{ asset_id: assetId, role: 'image' }],
      canvas_id: props.canvasId || undefined,
    })
    if (!res?.success || !res.data)
      throw new Error(res?.message || t('提交失败'))
    void refreshWallet()
    const text = res.data.status === 'succeeded'
      ? String(res.data.result_text || '')
      : await waitTextTask(res.data.id, seq, () => seq === styleExtractSeq && styleLibOpen.value)
    if (seq !== styleExtractSeq)
      return
    const { name, prompt } = parseStyleExtract(text)
    if (!prompt)
      throw new Error(t('模型没有返回内容'))
    styleEditTarget.value = null
    styleEditPreset.value = {
      name,
      prompt,
      cover_url: src,
      source_asset_id: assetId,
      kinds: [],
    }
    styleEditFromExtract.value = true
    styleEditOpen.value = true
  }
  catch (error) {
    if (seq !== styleExtractSeq)
      return
    const message = error instanceof Error ? error.message : String(error)
    if (message !== 'cancelled')
      notify(message || t('定风格失败'), 'error')
  }
  finally {
    if (seq === styleExtractSeq)
      styleExtractBusy.value = false
  }
}

function onCameraApply(setup: import('~/utils/canvas-camera').CameraSetup) {
  const node = selected.value
  cameraOpen.value = false
  if (selectionWriteBlocked())
    return
  if (!node || !isContentNode(node))
    return
  updateNodeData(node.id, { camera: setup })
  pushHistory()
  notify(setup.on ? t('已应用摄影配置') : t('已保存摄影配置（未启用）'))
}

function onCameraClear() {
  const node = selected.value
  cameraOpen.value = false
  if (selectionWriteBlocked())
    return
  if (!node || !isContentNode(node))
    return
  updateNodeData(node.id, { camera: undefined })
  pushHistory()
}

function onClearChip(key: string) {
  // chips 上的叉（参考 / 首帧 / 风格 / 主体 / 运镜 / 连线）每一个都是在改节点数据
  if (selectionWriteBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  if (key.startsWith('edge:')) {
    const edgeId = key.slice('edge:'.length)
    removeEdges([edgeId])
    pushHistory()
    return
  }
  if (key.startsWith('upload:')) {
    const url = key.slice('upload:'.length)
    const items = uploadedRefList(node.data).filter(item => item.url !== url)
    updateNodeData(node.id, syncRefFields(items))
    pushHistory()
    return
  }
  if (key === 'lens') {
    updateNodeData(node.id, { camera: undefined })
    pushHistory()
    return
  }
  if (key === 'cam') {
    node.data.prompt = stripCameraTokens(node.data.prompt)
    updateNodeData(node.id, { cameraMove: undefined, cameraMoves: undefined, prompt: node.data.prompt })
    pushHistory()
    return
  }
  const field = CANVAS_ATTACH_FIELD[key as CanvasAttachKey]
  if (!field)
    return
  updateNodeData(node.id, { [field.id]: undefined, [field.url]: '' })
  pushHistory()
}

function confirmTuneSpend(model: string) {
  return gateSpend(estimateSpend(model, {}))
}

function openVideoTune(node: CanvasFlowNode & { data: CanvasNodeData }) {
  const media: Array<{ id: string, kind: 'image' | 'video' | 'audio', role: string, url?: string, name?: string, assetId?: number }> = []
  const seen = new Set<string>()
  connectedRefThumbs(node.id).forEach((item, index) => {
    if (!item.url || seen.has(item.url))
      return
    seen.add(item.url)
    const role = item.kind === 'video'
      ? 'reference_video'
      : item.kind === 'audio'
        ? 'reference_audio'
        : (index === 0 && (node.data.videoMode === 'i2v' || node.data.videoMode === 'fl2v') ? 'first_frame' : 'reference_image')
    media.push({ id: item.key, kind: item.kind, role, url: item.url, name: item.label, assetId: item.assetId })
  })
  for (const item of uploadedRefList(node.data)) {
    if (seen.has(item.url))
      continue
    seen.add(item.url)
    const kind = mediaKindOfUrl(item.url)
    media.push({
      id: item.url,
      kind,
      role: kind === 'video' ? 'reference_video' : kind === 'audio' ? 'reference_audio' : 'reference_image',
      url: item.url,
      name: item.name,
      assetId: item.assetId,
    })
  }
  const lastUrl = String(node.data.lastUrl || '').trim()
  if (lastUrl)
    media.push({ id: lastUrl, kind: 'image', role: 'last_frame', url: lastUrl, name: t('尾帧'), assetId: node.data.lastAssetId })
  tuneNodeId.value = node.id
  tunePrompt.value = String(node.data.prompt || '')
  tuneTarget.value = String(node.data.model || '')
  tuneVideoMode.value = String(node.data.videoMode || 't2v')
  tuneParams.value = { ...(node.data.params || {}) }
  tuneMedia.value = media
  tuneOpen.value = true
}

function onTuneApply(prompt: string) {
  const node = findNode(tuneNodeId.value)
  tuneOpen.value = false
  if (!node || !isContentNode(node as CanvasFlowNode) || !prompt.trim())
    return
  updateNodeData(node.id, { prompt: prompt.trim() })
  pushHistory()
  notify(t('canvas.workspace.tunedPromptApplied'))
}

async function onInspectorChip(key: string) {
  // chips 与面板按钮（参考 / 标记 / 运镜 / 风格库 / 宫格 / 优化 / 提示词库）都是编辑入口；
  // 跟练自己写进去的这些字段照常渲染（只读查看），但点不动
  if (selectionWriteBlocked())
    return
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  const kind = node.data.kind
  if (key === 'first' || key === 'last') {
    await ensureRefDetail(node)
    const live = findNode(node.id) as CanvasFlowNode | undefined
    if (!live || !isContentNode(live))
      return
    const support = refSupportFor(live)
    const role = key === 'last' ? 'last_frame' : 'first_frame'
    if (support.known && !support.roles.has(role)) {
      notify(t(key === 'last' ? '当前模型不支持尾帧' : '当前模型不支持首帧'), 'error')
      return
    }
    openAssetPicker({
      mode: 'attach',
      attach: key,
      nodeId: live.id,
      title: t(key === 'last' ? '选择尾帧' : '选择首帧'),
      accept: ['image'],
    })
    return
  }
  if (key === 'ref' || key === 'ref-asset' || key === 'ref-local' || key === 'ref-canvas') {
    await ensureRefDetail(node)
    const live = findNode(node.id) as CanvasFlowNode | undefined
    if (!live || !isContentNode(live))
      return
    const blocked = refAddBlocked(live)
    if (blocked) {
      notify(t(blocked), 'error')
      return
    }
    if (key === 'ref-canvas') {
      boardPickOpen.value = true
      return
    }
    const accept = refAcceptOpen(live)
    if (!accept.length) {
      notify(t('canvas.workspace.modelNoRefImage'), 'error')
      return
    }
    openAssetPicker({
      mode: 'attach',
      attach: 'ref',
      nodeId: live.id,
      autoUpload: key === 'ref-local',
      title: key === 'ref-local' ? t('上传参考') : (kind === 'audio' ? t('选择参考音频') : t('选择参考素材')),
      accept,
    })
    return
  }
  if (key === 'style') {
    openAssetPicker({
      mode: 'attach',
      attach: 'style',
      nodeId: node.id,
      title: t('选择风格'),
      accept: ['image'],
    })
    return
  }
  if (key === 'voice') {
    openAssetPicker({
      mode: 'attach',
      attach: 'voice',
      nodeId: node.id,
      title: t('选择音色'),
      accept: ['audio'],
    })
    return
  }
  if (key === 'cast') {
    openAssetPicker({
      mode: 'attach',
      attach: 'cast',
      nodeId: node.id,
      title: t('选择角色'),
      accept: ['image', 'video', 'audio'],
    })
    return
  }
  if (key === 'set') {
    openAssetPicker({
      mode: 'attach',
      attach: 'set',
      nodeId: node.id,
      title: t('选择场景'),
      accept: ['image'],
    })
    return
  }
  if (key === 'mark') {
    startMarkPick(node)
    return
  }
  if (key === 'cam') {
    camLibOpen.value = true
    return
  }
  if (key === 'lens') {
    cameraOpen.value = true
    return
  }
  if (key === 'fx') {
    presetOpen.value = true
    return
  }
  if (key === 'stylelib') {
    openStyleLibrary('')
    return
  }
  if (key === 'grid') {
    gridOpen.value = true
    return
  }
  if (key === 'optimize') {
    if (node.data.kind === 'video' || node.data.kind === 'director')
      openVideoTune(node)
    else
      void runPromptOptimize()
    return
  }
  if (key === 'prompt')
    textPickOpen.value = true
}

function dropNode(id: string) {
  // 跟练里节点是教具，删掉它这一步就再也演示不了：与 removeSelectedNodes 同一道硬闸
  if (practiceLocked.value)
    return
  removeNodes([id], true)
}

function joinGroup(group: CanvasFlowNode & { data: import('~/utils/canvas-group').CanvasGroupData }, ids: string[]) {
  const picked = ids
    .map(id => findNode(id) as CanvasFlowNode | undefined)
    .filter((node): node is CanvasFlowNode => Boolean(node))
  if (!picked.length)
    return
  const origin = absPosition(group, nodes.value)
  for (const node of picked) {
    const abs = absPosition(node, nodes.value)
    node.parentNode = group.id
    node.extent = 'parent'
    node.expandParent = true
    node.position = { x: abs.x - origin.x, y: abs.y - origin.y }
    node.hidden = Boolean(group.data.collapsed)
  }
  nextTick(() => {
    const kids = nodes.value.filter(item => item.parentNode === group.id)
    if (group.data.collapsed) {
      const box = collapsedGroupSize(kids.length, collapseLayoutForKids(kids, group.data.layout))
      setGroupSize(group, box.w, box.h)
    }
    else {
      layoutGroupChildren(group, kids, group.data.layout)
    }
    pushHistory()
  })
}

/** 返回新组 id（没打成组返回空串）：addNodes 不是同步落地的，调用方别去 nodes 里找刚加的组 */
function groupNodeList(ids: string[], options?: { label?: string, layout?: import('~/utils/canvas-group').CanvasGroupLayout }): string {
  const picked = ids
    .map(id => findNode(id) as CanvasFlowNode | undefined)
    .filter((node): node is CanvasFlowNode => Boolean(node))
  if (picked.length < 2)
    return ''
  const box = nodesBounds(picked, nodes.value)
  if (!box)
    return ''
  const pad = options?.label ? 40 : 28
  groupCount.value += 1
  const id = `group-${groupCount.value}`
  const group: CanvasFlowNode = {
    id,
    type: 'group',
    position: { x: box.x - pad, y: box.y - pad },
    data: {
      kind: 'group',
      label: options?.label || `${t('组')} ${nodes.value.filter(isGroupNode).length + 1}`,
      color: defaultGroupColor(),
      layout: options?.layout || 'row',
      ...(options?.label ? { named: true } : {}),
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
    for (const node of picked) {
      const abs = absPosition(node, nodes.value)
      node.parentNode = id
      node.extent = 'parent'
      node.expandParent = true
      node.position = { x: abs.x - group.position.x, y: abs.y - group.position.y }
    }
    relabelGroups()
    pushHistory()
  })
  return id
}

const {
  collectRefImages,
  agentInputIssue,
  buildTaskInputs,
  onGenerate,
  submitting: generating,
  pendingCopies,
} = useCanvasGenerate({
  names: mediaNames,
  runEpoch: () => localRunEpoch,
  mediaDuration: id => Number(mediaSeconds.value[`asset:${id}`]) || 0,
  selected,
  inspectorRef,
  canvasId: () => props.canvasId,
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  nodes,
  edges,
  counts,
  addNodes: node => addNodes(node),
  addEdges: edge => addEdges(edge as any),
  defaultEdgeOptions,
  applyMediaNodeSize,
  applyTaskToNode,
  stampInputSnapshot,
  replaySubmit: (node, req) => practice.replaySubmit(node, req),
  pollTask,
  beforeGenerate: node => linkBriefShotAnchors(new Set([node.id])),
  pushHistory,
  notify,
  t: tx,
  track,
  gateSpend,
  estimateSpend,
  modelInfo: model => generationModels.value.find(item => item.model === model),
  refreshWallet,
  submitRetakeSegment,
  connectedTextPrompt,
  nodePlainText,
  groupNodeList: ids => laterFns.groupNodeList(ids),
  joinGroup: (group, ids) => laterFns.joinGroup(group, ids),
  dropNode: id => laterFns.dropNode(id),
})

/** 检查器生成键转圈：提交中、跟练回放中、节点在跑。成功后不转圈，改走 sendLocked */
const inspectorSubmitting = computed(() => {
  if (generating.value || practiceSession.value.replayBusy)
    return true
  const node = selected.value
  if (!node || !isContentNode(node))
    return false
  const status = String(node.data.taskStatus || '')
  return status === 'pending' || status === 'running'
})

/** 跟练已经成功：生成键禁用但不转圈（失败演练仍能再点） */
const inspectorSendLocked = computed(() => {
  if (!practiceLocked.value)
    return false
  const node = selected.value
  return Boolean(node && isContentNode(node) && String(node.data.taskStatus || '') === 'succeeded')
})

laterFns.dropNode = dropNode
laterFns.groupNodeList = groupNodeList
laterFns.joinGroup = joinGroup

// ===== 少抽卡（API.md 39）：重抽前先问哪里不满意、建议改走局部修复、历史结果切回 =====

/** 正在等用户回答的那次重抽：面板确认后才真正走 onGenerate */
const rerollAsk = ref<{ nodeId: string, payload: GeneratePayload } | null>(null)

/** 这些节点的「生成」其实是派生动作（片段重拍 / 高清 / 逐帧拉片 / 深度捕捉），不算重抽 */
function isDerivedNode(data: CanvasNodeData) {
  return isRetakeInProgress(data) || isHdNode(data) || isFramePullNode(data) || isDepthMotionNode(data)
}

/**
 * 用户亲手点的生成（检查器按钮 / ⌘Enter / 工具条重新生成）都从这里进：
 * 节点已有结果就先弹询问面板，其余情况原样走 onGenerate。
 * 批量 / 对话 / 助手方案 / 输入变化后重跑不经过这里，直接调 onGenerate，所以不会弹。
 */
function requestGenerate(trigger: RerollTrigger, payload?: GeneratePayload) {
  // 询问面板开着：这次生成等面板的确认，别让 ⌘Enter 再从旁边漏一条出去
  if (rerollAsk.value)
    return
  if (inspectorSubmitting.value || inspectorSendLocked.value)
    return
  const node = selected.value || undefined
  if (node && isContentNode(node) && !props.readonly && !canvasLocked.value && !generating.value) {
    const draft = payload ?? inspectorRef.value?.generatePayload?.()
    const input = {
      kind: node.data.kind,
      data: node.data,
      trigger,
      derived: isDerivedNode(node.data),
      practice: practiceLocked.value,
    }
    if (draft?.model && shouldAskReroll({ ...input, ask: readRerollAsk() })) {
      rerollAsk.value = { nodeId: node.id, payload: draft }
      return
    }
    // 勾过「不再询问」的重抽照样记一笔，口径才对得上：skipped 且 muted
    if (draft?.model && shouldAskReroll(input))
      track('canvas_reroll', { kind: node.data.kind, model: draft.model, reasons: [], skipped: true, muted: true })
    void onGenerate(draft ?? payload, node)
    return
  }
  void onGenerate(payload, node)
}

/** 面板给建议用的上下文：节点类型、挂了什么、哪些入口现在真能走 */
const rerollContext = computed<RerollContext | null>(() => {
  const ask = rerollAsk.value
  const node = ask ? findNode(ask.nodeId) as CanvasFlowNode | undefined : undefined
  if (!node || !isContentNode(node))
    return null
  const type = rerollNodeType(node.data.kind)
  if (!type)
    return null
  const data = node.data
  const src = String(data.content || '').trim()
  const hasPrompt = Boolean(String(data.prompt || '').trim())
  const available: RerollAction[] = ['model', 'spec', 'ref']
  if (type === 'image') {
    available.push('subject', 'style_ref', 'stylelib')
    if (src)
      available.push('smart_edit')
  }
  if (type === 'video') {
    available.push('subject', 'stylelib', 'camera', 'talking', 'first_last')
      if (src) {
      available.push('extend', 'retake')
    }
  }
  if (type === 'audio')
    available.push('voice')
  if (type !== 'audio' && hasPrompt)
    available.push('optimize')
  return {
    type,
    hasRef: Boolean(connectedRefThumbs(node.id).length || uploadedRefList(data).length || data.castUrl),
    hasSubject: Boolean(data.subjectIds?.length),
    hasFirstFrame: type === 'video' && collectRefImages(node).length > 0,
    videoMode: type === 'video' ? String(ask?.payload.params?.mode || data.videoMode || 'reference') : undefined,
    available,
  }
})

const rerollLabel = computed(() => {
  const node = rerollAsk.value ? findNode(rerollAsk.value.nodeId) as CanvasFlowNode | undefined : undefined
  return node && isContentNode(node) ? shownNodeName(node) : ''
})

function closeRerollAsk() {
  rerollAsk.value = null
}

function onRerollConfirm(reasons: RerollReason[], dontAsk: boolean) {
  const ask = rerollAsk.value
  rerollAsk.value = null
  if (!ask)
    return
  if (dontAsk)
    writeRerollAsk(false)
  const node = findNode(ask.nodeId) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node))
    return
  track('canvas_reroll', { kind: node.data.kind, model: ask.payload.model, reasons, skipped: reasons.length === 0 })
  void onGenerate(reasons.length ? { ...ask.payload, reroll_reason: reasons } : ask.payload, node)
}

/** 点了建议上的按钮：不重抽，改走现成的局部修复 / 调整入口 */
function onRerollDivert(action: RerollAction, reasons: RerollReason[], dontAsk: boolean) {
  const ask = rerollAsk.value
  rerollAsk.value = null
  if (!ask)
    return
  if (dontAsk)
    writeRerollAsk(false)
  const node = findNode(ask.nodeId) as CanvasFlowNode | undefined
  if (!node || !isContentNode(node))
    return
  track('canvas_reroll_divert', { kind: node.data.kind, model: ask.payload.model, reasons, action })
  // 询问面板是独立浮层：等它卸掉再开目标入口，免得两个浮层叠在一起
  void nextTick(() => runRerollAction(action))
}

function runRerollAction(action: RerollAction) {
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  if (action === 'ref')
    onInspectorChip('ref')
  else if (action === 'style_ref')
    onInspectorChip('style')
  else if (action === 'stylelib')
    onInspectorChip('stylelib')
  else if (action === 'optimize')
    onInspectorChip('optimize')
  else if (action === 'camera')
    onInspectorChip('cam')
  else if (action === 'voice')
    onInspectorChip('voice')
  else if (action === 'smart_edit')
    openSmartEdit()
  else if (action === 'retake')
    onNodeMenuRetake()
  else if (action === 'extend')
    openExtendStudio()
  else if (action === 'subject')
    inspectorRef.value?.openSubjectPicker?.()
  else if (action === 'model')
    inspectorRef.value?.openModelMenu?.()
  else if (action === 'spec')
    inspectorRef.value?.openSpecMenu?.()
  else if (action === 'talking')
    inspectorRef.value?.setVideoMode?.('talking')
  else if (action === 'first_last')
    inspectorRef.value?.setVideoMode?.('fl2v')
}

/** 节点历史结果（API.md 39.2）：选中有结果的图片 / 视频 / 音频节点时按需拉，任务成功后刷新 */
const nodeCandidates = useCanvasNodeCandidates({ canvasId: () => props.canvasId })

const candidateTarget = computed(() => {
  const node = selected.value
  if (!node || selectedNodes.value.length !== 1 || !isContentNode(node) || !rerollNodeType(node.data.kind) || isDerivedNode(node.data))
    return null
  return {
    id: node.id,
    status: String(node.data.taskStatus || ''),
    ready: nodeHasResult(node.data),
  }
})

watch(candidateTarget, (now) => {
  if (!now)
    return
  if (now.status === 'pending' || now.status === 'running') {
    candidateStale.add(now.id)
    return
  }
  if (!now.ready)
    return
  const force = candidateStale.delete(now.id)
  void nodeCandidates.load([now.id], force)
}, { immediate: true })

watch(() => props.canvasId, () => {
  candidateStale.clear()
  nodeCandidates.reset()
})

const selectedCandidates = computed(() => (candidateTarget.value ? nodeCandidates.listOf(candidateTarget.value.id) : []))

const selectedCandidateCurrent = computed(() => {
  const node = selected.value
  if (!node || !isContentNode(node))
    return {}
  return { content: String(node.data.content || ''), assetId: Number(node.data.assetId) || 0 }
})

const selectedCandidatesDisabled = computed(() => {
  const node = selected.value
  return props.readonly || canvasLocked.value || !node || !isContentNode(node) || !canPickNodeCandidate(node.data)
})

/** 把节点切回某条历史结果：只改节点上的产物字段，不产生任务、不扣分；标脏走正常保存 */
function onPickCandidate(candidate: NodeCandidate) {
  const node = selected.value
  if (!node || !isContentNode(node))
    return
  if (!canEditCanvas('放入') || selectionWriteBlocked())
    return
  if (!canPickNodeCandidate(node.data)) {
    notify(t('该节点正在生成中'))
    return
  }
  updateNodeData(node.id, nodeCandidatePatch(candidate))
  pushHistory()
  track('node_candidate_pick', {
    kind: node.data.kind,
    model: candidate.model,
    task_id: candidate.task_id,
    canvas_id: props.canvasId || 0,
  })
  notify(t('canvas.candidates.switched'))
}

// ===== 一稿多版矩阵（平台规格 × 多语言派生）：面板选与算，这里落图 + 交服务端批量 =====

const matrixPanelOpen = ref(false)
/** 面板打开时若模型清单还没拉过就先拉一次（同一份 useState 与 Inspector / 各弹窗共用） */
const matrixModelsLoading = ref(false)

// ===== 运行队列（这幅画布正在跑 / 刚跑完的任务）：面板只渲染，数据在 useCanvasRunQueue =====

const runQueueOpen = ref(false)

/** 连到某个节点上的图片节点（派生版本沿用同一批连线，与 useCanvasGenerate.spawnBatchSibling 同口径） */
function matrixSourceImages(nodeId: string): Array<{ id: string, assetId: number }> {
  const out: Array<{ id: string, assetId: number }> = []
  for (const edge of edges.value) {
    if (edge.target !== nodeId)
      continue
    const src = nodes.value.find(item => item.id === edge.source)
    if (!src || !isContentNode(src) || src.data.kind !== 'image')
      continue
    out.push({ id: src.id, assetId: Number(src.data.assetId) || 0 })
  }
  return out
}

/**
 * 面板的源节点清单：画布上的图片 / 视频节点（没出片的也列出来，选中时面板会说明为什么不能派生）。
 * 用显式循环而不是链式 filter/map：链式在 computed 里会被 vue 与联合类型一起推得过深（TS2589）。
 */
const matrixSources = computed<MatrixSource[]>(() => {
  const out: MatrixSource[] = []
  for (const node of nodes.value) {
    if (!isContentNode(node))
      continue
    const kind = node.data.kind
    if (kind !== 'image' && kind !== 'video')
      continue
    out.push({
      id: node.id,
      kind,
      label: String(node.data.label || node.id),
      prompt: String(node.data.prompt || ''),
      model: String(node.data.model || ''),
      params: node.data.params,
      data: node.data as unknown as Record<string, unknown>,
      assetId: Number(node.data.assetId) || 0,
      content: String(node.data.content || ''),
      images: matrixSourceImages(node.id),
      talking: node.data.talking,
    })
  }
  return out
})

/** 面板的估价：与 Inspector 同口径（定价表 + 会员价，图片按张、视频按秒） */
function matrixEstimate(model: string, params: Record<string, unknown>) {
  return estimateSpend(model, params, 1)
}

/** 目标模型声明的时长 / 分辨率档（封面版按它收敛，与 Inspector 的档位下拉同源） */
function matrixModelDurations(model: string) {
  return generationModels.value.find(item => item.model === model)?.durations || []
}

function matrixModelResolutions(model: string) {
  return generationModels.value.find(item => item.model === model)?.resolutions || []
}

/** 「去充值」：定价弹窗的积分页（与钱包入口同一条路） */
function onMatrixRecharge() {
  gotoPricing('points')
}

const {
  run: matrixRun,
  derive: matrixDerive,
  resubmit: matrixResubmit,
  rollback: matrixRollback,
  action: matrixAction,
  restore: matrixRestore,
} = useCanvasMatrix({
  canvasId: () => props.canvasId,
  nodes,
  counts,
  addNodes: list => addNodes(list),
  addEdges: edge => addEdges(edge as any),
  defaultEdgeOptions,
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  updateNodeData,
  removeNodes: ids => removeNodes(ids, true, true),
  groupNodeList,
  pollTask,
  saveCanvas: async () => { await props.requestSave?.() },
  pushHistory,
  notify,
  t: tx,
  track,
  refreshWallet,
  sourceOf: id => matrixSources.value.find(item => item.id === id) ?? null,
  estimate: matrixEstimate,
  snapshotOf: id => snapshotNodeInput(id, nodes.value, edges.value),
})

/**
 * 打开一稿多版面板：与工作流面板同一个位置，开一个就关另一个；
 * 顺手把模型清单拉一次（没有它估价永远是 0，面板会一直卡在「定价清单还没加载好」）。
 */
function toggleMatrixPanel() {
  matrixPanelOpen.value = !matrixPanelOpen.value
  if (!matrixPanelOpen.value)
    return
  workflowPanelOpen.value = false
  runQueueOpen.value = false
  if (generationModels.value.length || matrixModelsLoading.value)
    return
  matrixModelsLoading.value = true
  void taskApi.models()
    .then((res) => {
      if (res?.success && Array.isArray(res.data)) {
        generationModels.value = res.data
        generationModelsLoaded.value = true
      }
    })
    .finally(() => { matrixModelsLoading.value = false })
}

// 进画布 / 新建画布后把服务端还在跑的矩阵批次接回来（刷新、换页都不丢结果）
onMounted(() => {
  void matrixRestore()
  composeResume()
  // 进画布先对齐后台看图模型和定价清单，工具条报价不用再各读一份过期配置
  void resolveVisionTextModel()
})
watch(() => props.canvasId, (id) => {
  if (id) {
    void matrixRestore()
    composeResume()
  }
})

/** 打开工作流面板：同理，把一稿多版 / 运行队列面板让开 */
function openWorkflowPanel() {
  workflowPanelOpen.value = !workflowPanelOpen.value
  if (workflowPanelOpen.value) {
    matrixPanelOpen.value = false
    runQueueOpen.value = false
  }
}

/**
 * 运行队列：这幅画布正在跑 / 刚跑完的任务。与工作流 / 一稿多版同一个位置，开一个就关另一个。
 * 数据与取消 / 重试在 useCanvasRunQueue 里（接既有端点，刷新沿用画布的 hidden-aware 轮询写法）。
 */
/** 取消 / 重试后顶栏的任务角标要跟着变（与钱包同一个全局 state） */
const { refreshActivity } = useTaskActivity()
const runQueue = useCanvasRunQueue({
  canvasId: () => props.canvasId,
  open: () => runQueueOpen.value,
  t: tx,
  notify,
  refreshWallet,
  refreshActivity: () => refreshActivity(),
  pollTask,
  canRetryNode: (id, taskId) => nodeTaskView(id)?.taskId === taskId && !idLocked(id) && !practiceLocked.value,
  applyTaskToNode: (id, task, retryOf) => {
    // 队列可重试同一节点更早的任务，当前快照只属于当前任务。
    if (retryOf && nodeTaskView(id)?.taskId !== retryOf)
      updateNodeData(id, { inputSnapshot: undefined })
    applyTaskToNode(id, task)
  },
  confirm: options => confirm(options),
})
provide(CANVAS_RETRY_BLOCK_KEY, runQueue.retryBlocks)
const runQueueActive = computed(() => runQueue.activeCount.value + pendingCount.value + localStops.value.reduce((n, item) => n + item.count, 0))
/** 画布内刚提交了任务就查一次队列（提交路径见上面的 pollTask，对话栏走 refreshRunQueue） */
runQueueNotify.submitted = () => { void runQueue.noteSubmitted() }
/** 工具轨入口上的角标：超过 99 显示 99+ */
const queueBadge = computed(() => runQueueBadge(runQueueActive.value))
/**
 * 顶层别名，不能直接在模板里写 `runQueue.tasks`：模板只对顶层绑定做 ref 拆包，
 * 普通对象上的 ref 得写 `.value`（见跟练那段同样的注记）。
 */
const runQueueTasks = runQueue.tasks
const runQueueLoading = runQueue.loading
const runQueueError = runQueue.error
const runQueueBusyId = runQueue.busyId
const runQueueRefreshedAt = runQueue.refreshedAt
/** 任务挂的节点还在不在：被删的那条只能看不能点（原因在面板里写） */
const runQueueNodeIds = computed(() => nodes.value.map(node => node.id))

function toggleRunQueue() {
  runQueueOpen.value = !runQueueOpen.value
  if (!runQueueOpen.value)
    return
  workflowPanelOpen.value = false
  matrixPanelOpen.value = false
  // 打开就查一次：面板不能停在进画布那次的旧数据上
  void runQueue.refresh()
  void restoreViralBatch()
}

/** 对话栏提交了任务（文本 / 结合画布）：页面从这里通知队列（与提交路径的 pollTask 同一个出口） */
function refreshRunQueue() {
  return runQueue.noteSubmitted()
}

/** 队列「重试」会真提交任务：跟练期间只读。取消不封——在飞的任务不可能是跟练产生的（回放不挂真任务 id） */
function onRunQueueRetry(task: GenerationTask | Pick<GenerationTask, 'id' | 'node_id'>) {
  if (practiceBlocked() || idLocked(task.node_id))
    return
  void runQueue.retryTask(task)
}

/** 失败卡片上的重试：与运行队列同一条 POST /user/task/:id/retry */
const canvasTaskRetry = useState<{ seq: number, nodeId: string, taskId: number } | null>('canvas-task-retry', () => null)
watch(canvasTaskRetry, (payload) => {
  if (!payload)
    return
  canvasTaskRetry.value = null
  onRunQueueRetry({ id: payload.taskId, node_id: payload.nodeId })
})
/** 把折叠在分组里的分组逐层展开：不然「居中」到的是一个看不见的节点 */
function expandRunQueueAncestors(nodeId: string) {
  const seen = new Set<string>()
  let parentId = (findNode(nodeId) as CanvasFlowNode | undefined)?.parentNode
  let changed = false
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId)
    const group = findNode(parentId) as CanvasFlowNode | undefined
    if (!group || !isGroupNode(group))
      break
    if (group.data.collapsed) {
      const kids = nodes.value.filter(node => node.parentNode === group.id)
      setGroupKidsVisible(kids, true)
      group.data.collapsed = false
      const w = group.data.expandedW
      const h = group.data.expandedH
      if (w && h)
        setGroupSize(group, w, h)
      else
        layoutGroupChildren(group, kids, group.data.layout)
      changed = true
    }
    parentId = group.parentNode
  }
  return changed
}

/** 点队列里的一条：选中它挂的节点并居中（复用画布既有的选中 / setCenter） */
function onRunQueueLocate(task: GenerationTask) {
  if (agentTaskQuestion(task)) {
    runQueueOpen.value = false
    emit('chat-task', task)
    return
  }
  if (task.node_id)
    locateNode(task.node_id)
}

function toggleAtlas() {
  if (atlasOpen.value) {
    closeAtlas()
    return
  }
  dismissMenus()
  browsingNodeId.value = ''
  findQuery.value = ''
  atlasOpen.value = true
}

const otherPanelOpen = computed(() => Boolean(menu.value || paneMenu.value || nodeMenu.value || toolMenu.value
  || zoomMenu.value || showHelp.value || workflowPanelOpen.value || matrixPanelOpen.value || runQueueOpen.value || picker.open || props.readonly))
watch(otherPanelOpen, (open) => {
  if (open)
    closeAtlas()
})

function locateFromAtlas(id: string, inset: number) {
  // 剩余空间放不下一张普通节点卡片时，点选后让出整个画布。
  if (canvasVisibleSpan(dimensions.value.width, props.chatInsets, inset).width < 360) {
    atlasOpen.value = false
    browsingNodeId.value = id
  }
  locateNode(id, atlasOpen.value ? inset : 0)
}

/** 选中节点并在可见区域居中，缩得太远时至少拉到能看见。 */
function locateNode(nodeId: string, leftInset = 0) {
  const node = findNode(nodeId) as CanvasFlowNode | undefined
  if (!node)
    return
  practiceCamera.cancel()
  const expanded = expandRunQueueAncestors(node.id)
  for (const item of nodes.value)
    item.selected = false
  node.selected = true
  const abs = absPosition(node, nodes.value)
  const box = nodeSize(node)
  const zoom = clampCanvasZoom(Math.max(viewport.value.zoom || 1, 0.5))
  const span = canvasVisibleSpan(dimensions.value.width, props.chatInsets, leftInset)
  setCenter(abs.x + box.w / 2 - span.offsetX / zoom, abs.y + box.h / 2, { zoom })
  if (expanded)
    pushHistory()
}

/** 面板确认派生：先过只读 / 锁定与跟练态（跟练期间的节点不进画布版本），再落图 + 提交批量 */
function onMatrixDerive(plan: MatrixPlan, points: number) {
  if (!canEditCanvas('生成'))
    return
  if (practiceSession.value.active) {
    notify(t('跟练中不能派生：先退出跟练'))
    return
  }
  void matrixDerive(plan, points)
}

/** 回滚派生节点：同样是画布改动，只读 / 锁定时不放手 */
function onMatrixRollback() {
  if (!canEditCanvas('放入'))
    return
  void matrixRollback()
}

const {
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
  onSmartEditCite,
  onSmartEditSubmit,
  openCropEditor,
  openFrameCropEditor,
  openEraseBar,
  openMattingBar,
  onMattingSubmit,
  viralPlan,
  viralAnalysisPending,
  viralVersions,
  switchViralVersion,
  viralPicturesPending,
  skipViralPictures,
  viralReviewPlan,
  viralSourceUrl,
  viralAudioBusy,
  viralTranscribing,
  onViralTranscribe,
  onViralRhythm,
  onViralBind,
  onViralMerge,
  onViralDialogue,
  onViralOutput,
  onViralUseSource,
  onViralTarget,
  trackedBatch,
  viralBackground,
  retryViralBatch,
  stopPendingBatch,
  restoreViralBatch,
  viralDurationReady,
  viralAnalyzePoints,
  viralGeneratePoints,
  viralSpecReady,
  viralImageIssues,
  viralCheckingImages,
  viralModelChoices,
  viralRatioValue,
  viralRatioOptions,
  viralResolutionValue,
  viralResolutionOptions,
  openViralBar,
  startRemakeAnalysis,
  analyzingSource,
  onViralSubmit,
  ensureMergedViralClip,
  applyViralOptions,
  viralClipSeconds,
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
  depthExtractModels,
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
} = useCanvasImageEdits({
  waitMediaJob,
  selected,
  remakeUpload,
  prepareRemake: async (local: boolean) => {
    await nextTick()
    await Promise.all([local ? undefined : mediaActionsReady, props.requestSave?.()])
  },
  analysisSubmitted: () => runQueueNotify.submitted(),
  selectViralSource,
  selectedGroup,
  notify,
  t,
  locale,
  closeOverlays,
  updateNodeData,
  pushHistory,
  findNode,
  nodes,
  edges,
  counts,
  addNodes,
  addEdges,
  addSelectedNodes,
  defaultEdgeOptions,
  ensureMediaAction,
  mediaSourceOf,
  mediaSourceNode,
  mediaActions,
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
  canvasId: () => props.canvasId,
  connectedRefThumbs,
  collectRefImages,
  uploadedRefList,
  mediaKindOfUrl,
  nodeImageUrl,
  spawnDepthNode,
  runSubjectAction,
  relabelGroups,
  groupNodeList: (ids: string[], options?: { label?: string, layout?: import('~/utils/canvas-group').CanvasGroupLayout }) => laterFns.groupNodeList(ids, options),
  updateNode,
  editSrc,
  montageOpen,
  montageSources,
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
  imageHdOpen,
  imageHdNodeId,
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
  smartEditRefs,
  smartEditSrc,
  viralBusy,
  viralModelId,
  viralNodeId,
  viralOpen,
  viralRatioPick,
  viralResolutionPick,
  viralSourceSeconds,
  viralStep,
  saveCanvas: async () => { await props.requestSave?.() },
  dropNode: (id: string) => laterFns.dropNode(id),
  // 图片编辑 / 视频派生自己的两处 taskApi.create 也吃这道闸（回放拦不到它们，会真花点数）
  blocked: () => props.readonly || canvasLocked.value || practiceLocked.value,
})

const {
  openClipStrip,
  loadStripDuration,
  openSplitStrip,
  onSplitStripSubmit,
  onNodeMenuFramePull,
  onClipStripSubmit,
  onNodeMenuHd,
  onHdParamsUpdate,
  onHdSubmit,
  onNodeMenuDepthMotion,
  onDepthMotionParamsUpdate,
  onDepthMotionSubmit,
} = useCanvasVideoTools({
  selected,
  nodeMenu,
  nodes,
  counts,
  ensureMediaAction,
  notify,
  t,
  closeOverlays,
  currentImageSrc,
  clipStripOpen,
  clipStripNodeId,
  clipStripSrc,
  splitStripOpen,
  splitStripNodeId,
  splitStripSrc,
  splitBusy,
  stripAssetDuration,
  hdSourceSeconds,
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  mediaSourceOf,
  mediaSourceNode,
  spawnMediaNode,
  submitMediaJob,
  mediaActions,
  addNodes: node => addNodes(node),
  addEdges: edge => addEdges(edge as any),
  defaultEdgeOptions,
  pushHistory,
  groupNodeList,
  addSelectedNodes: list => addSelectedNodes(list as any),
  updateNodeData,
  notifyChange,
})

const {
  canVideoOps,
  canRetake,
  onNodeMenuRetake,
  onNodeMenuExtend,
  extendStudioOpen,
  extendStudioRef,
  extendStudioVariant,
  extendStudioSrc,
  extendStudioPrompt,
  extendStudioModels,
  extendStudioRefs,
  extendStudioBusy,
  pendingExtensions,
  extendStudioTotal,
  extendStudioRange,
  extendStudioSettings,
  openExtendStudio,
  pickExtendStudioRefs,
  onExtendStudioSubmit,
  onNodeMenuUpscale,
  retakeClip,
} = useCanvasVideoOps({
  runEpoch: () => localRunEpoch,
  trimReference,
  selected,
  canvasLocked,
  nodeMenu,
  nodes,
  counts,
  ensureMediaAction,
  notify,
  t: tx,
  addNodes: node => addNodes(node),
  addEdges: edge => addEdges(edge as any),
  defaultEdgeOptions,
  pushHistory,
  findNode: id => findNode(id) as CanvasFlowNode | undefined,
  addSelectedNodes: list => addSelectedNodes(list as any),
  showRetakeStrip,
  closeOverlays,
  currentImageSrc,
  loadStripDuration,
  openAssetPicker,
  generationModels,
  updateNodeData,
  submitRetakeSegment,
  addNode,
  submitDerivedTask,
  applyTaskToNode,
  refreshWallet,
  pollTask,
  confirm,
  removeNodes: ids => removeNodes(ids),
  extendStripOpen,
  canvasId: () => props.canvasId,
})

const styleLibValue = computed(() => {
  if (stylePickFor.value === 'extend')
    return Number(extendStudioRef.value?.styleId) || 0
  if (stylePickFor.value === 'chat')
    return props.chatStyleId || 0
  const node = selected.value
  return node && isContentNode(node) ? node.data.stylePreset?.id || 0 : 0
})

const styleLibName = computed(() => stylePickFor.value === 'chat' ? props.chatStyleName || '' : '')

const pendingBatch = computed(() => {
  const matrix = matrixRun.value?.batch
  const tracked = trackedBatch.value
  if (matrix && matrix.canvas_id === Number(props.canvasId) && (!tracked || matrix.id > tracked.id))
    return matrix
  if (matrix && matrix.id === tracked?.id && matrix.status !== 'running' && matrix.status !== 'paused')
    return matrix
  return tracked
})
const pendingCount = computed(() => waitingNodeIds(pendingBatch.value).size)
const localStops = computed(() => {
  const stops = [...localRuns].filter(run => !run.stopped && run.remaining > 0).map(run => ({
    count: run.remaining, stop: () => { run.stopped = true },
  }))
  for (const pending of [pendingCopies, pendingExtensions]) {
    if (pending.value > 0)
      stops.push({ count: pending.value, stop: () => { pending.value = 0 } })
  }
  return [
    ...(props.agentQueue ? [{ ...props.agentQueue, label: 'canvas.shared.stopAgent' }] : []),
    ...stops.map(entry => ({ ...entry, label: 'canvas.shared.stopCopies' })),
  ]
})
const remakeStatus = computed(() => {
  const b = pendingBatch.value
  if (!b?.remake_stage || b.status === 'cancelled' || (b.status === 'done' && !b.failed))
    return ''
  if (b.status === 'paused')
    return b.pause_reason || t('canvas.remix.failed')
  if (b.status === 'done')
    return b.remake_error || b.items?.find(item => item.error)?.error || t('canvas.remix.failed')
  if (b.remake_stage === 'generating')
    return t('canvas.remix.generating') + ' ' + b.succeeded + '/' + b.total
  return (b.remake_stage === 'trimming' ? t('canvas.remix.trimming') : t('canvas.remix.composing')) + ' ' + (b.remake_progress || 0) + '%'
})
const stoppingBatch = ref(false)
async function resumeRemake() {
  const batch = pendingBatch.value
  if (!batch?.remake_stage || stoppingBatch.value)
    return
  stoppingBatch.value = true
  try {
    const amount = batch.status === 'paused' && batch.estimate_points > batch.budget_points ? batch.estimate_points : undefined
    if (amount && !await confirm({ message: t('canvas.remix.approve', { n: amount }) }))
      return
    await retryViralBatch(batch, amount)
  }
  catch {
    notify(t('提交失败'), 'error')
    void restoreViralBatch()
  }
  finally {
    stoppingBatch.value = false
  }
}
async function stopFollowing() {
  const batch = pendingBatch.value
  if (!batch || !pendingCount.value || stoppingBatch.value)
    return
  stoppingBatch.value = true
  try {
    if (await confirm({ message: t('canvas.shared.queueTip'), confirmText: t('canvas.shared.stopPending', { n: pendingCount.value }), danger: true }))
      await stopPendingBatch(batch.id)
  }
  catch {
    notify(t('取消失败'), 'error')
    void restoreViralBatch()
  }
  finally {
    stoppingBatch.value = false
  }
}
</script>

<template>
  <div
    class="canvas-workspace"
    :class="{ 'is-lesson': lessonVisible }"
    :style="{ '--canvas-zoom': String(viewport.zoom || 1) }"
    @pointerdown.capture="onWorkspacePointerDown"
    @touchstart.capture="onCanvasTouchStart"
    @touchmove.capture="onCanvasTouchMove"
    @touchend.capture="finishCanvasTouch"
    @touchcancel.capture="finishCanvasTouch"
    @click.capture="onMarqueeClick"
    @dblclick="onStageDblClick"
    @contextmenu="onBlankContext"
    @dragover="onCanvasDragOver"
    @drop="onCanvasDrop"
  >
    <div ref="marqueeEl" class="canvas-marquee" />
    <div ref="liveCursorLayer" class="canvas-live-cursors">
      <div
        v-for="cursor in liveCursors"
        :key="cursor.id"
        class="canvas-live-cursor"
        :data-x="cursor.x"
        :data-y="cursor.y"
        :style="{ transform: `translate(${cursor.x}px, ${cursor.y}px) scale(${1 / (viewport.zoom || 1)})` }"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2.2 1.2 13.6 8.1 8.4 9.1 6.6 14.4Z" :fill="cursor.color" />
        </svg>
        <span :style="{ background: cursor.color }">{{ liveCursorName(cursor.name) }}</span>
      </div>
    </div>
    <Teleport to="#canvas-faces-slot">
      <div v-if="livePeople.length" class="canvas-faces" :aria-label="livePeople.map(person => person.name).join('、')">
        <span
          v-for="person in livePeople.slice(0, 3)"
          :key="person.id"
          class="canvas-faces__person"
          :style="{ background: person.color }"
          :title="person.name"
        >{{ liveFace(person.name) }}</span>
        <span v-if="livePeople.length > 3" class="canvas-faces__more">+{{ livePeople.length - 3 }}</span>
      </div>
    </Teleport>
    <VueFlow
      id="easytv-canvas"
      v-model:nodes="nodes"
      v-model:edges="edges"
      :node-types="nodeTypes"
      :edge-types="edgeTypes"
      :default-edge-options="flowEdgeOptions"
      :min-zoom="CANVAS_MIN_ZOOM"
      :max-zoom="CANVAS_MAX_ZOOM"
      :connection-radius="36"
      :snap-to-grid="snapOn"
      :snap-grid="SNAP_GRID"
      :zoom-on-scroll="false"
      :pan-on-scroll="false"
      :zoom-on-pinch="true"
      :zoom-activation-key-code="['Control', 'Meta']"
      :prevent-scrolling="true"
      :pan-on-drag="panOnDrag"
      :pan-activation-key-code="null"
      :selection-key-code="null"
      :selection-mode="SelectionMode.Partial"
      :select-nodes-on-drag="false"
      :nodes-draggable="!canvasLocked && !practiceLocked && !isPanning && !canvasMarkPick.open"
      :nodes-connectable="!canvasLocked && !practiceLocked && !canvasMarkPick.open"
      :elements-selectable="!canvasLocked && !isPanning && !canvasMarkPick.open"
      :delete-key-code="null"
      :zoom-on-double-click="false"
      :connection-mode="ConnectionMode.Strict"
      :is-valid-connection="isValidConnection"
      :connection-line-type="ConnectionLineType.Bezier"
      :only-render-visible-elements="false"
      class="canvas-flow"
      :class="{
        'is-pan': isPanning,
        'is-select': !isPanning,
        'is-connecting': Boolean(pending) || menu?.source || menu?.target,
        'is-edges-hidden': hideEdges,
        'is-mark-pick': canvasMarkPick.open,
      }"
      @connect="onConnect"
      @connect-start="onConnectStart"
      @connect-end="onConnectEnd"
      @pane-click="onPaneClick"
      @move-start="onFlowMoveStart"
      @move-end="onFlowMoveEnd"
      @node-click="onNodeClick"
      @node-double-click="onNodeDblClick"
      @node-context-menu="onNodeContextMenu"
      @node-drag="onNodeDrag"
      @node-drag-stop="onNodeDragStop"
      @node-drag-start="onNodeDragStart"
      @edges-delete="pushHistory"
      @nodes-change="onFlowElementsChange"
      @edges-change="onFlowElementsChange"
    >
      <template #connection-line="{ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }">
        <CanvasConnectLine
          :source-x="sourceX"
          :source-y="sourceY"
          :target-x="targetX"
          :target-y="targetY"
          :source-position="sourcePosition"
          :target-position="targetPosition"
        />
      </template>
      <Background variant="dots" :gap="22" :size="1.15">
        <template #pattern>
          <CanvasFlowDot />
        </template>
      </Background>
    </VueFlow>

    <CanvasEdgeLayer
      :nodes="nodes"
      :edges="edges"
      :hide-edges="hideEdges"
      :can-cut="!readonly && !canvasLocked && !practiceLocked"
    />

    <svg v-if="alignLines.length" class="canvas-align" aria-hidden="true">
      <line
        v-for="(line, index) in alignLines"
        :key="index"
        :x1="line.x1"
        :y1="line.y1"
        :x2="line.x2"
        :y2="line.y2"
      />
    </svg>

    <CanvasEmpty
      v-if="isEmpty && !menu && !canvasMarkPick.open"
      :readonly="readonly"
      :canvas-locked="canvasLocked"
      @start="onEmptyStart"
      @start-skill="onEmptyStartSkill"
      @workflow="workflowPanelOpen = true"
      @practice="startPractice()"
    />

    <CanvasMarkPickBar
      :open="canvasMarkPick.open"
      @back="closeMarkPick"
      @close="closeMarkPick"
    />

    <CanvasShortcutsModal :open="showHelp" @close="showHelp = false" />

    <div
      v-if="!readonly && !runQueueOpen && (remakeStatus || pendingCount || localStops.length)"
      class="absolute top-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/15 bg-zinc-900 px-4 py-2 text-xs text-white shadow-lg"
      @pointerdown.stop
    >
      <button type="button" class="flex items-center gap-1.5" @click="toggleRunQueue()">
        <UIcon name="i-lucide-list-checks" class="size-4" />{{ t('运行队列') }}
      </button>
      <template v-if="remakeStatus">
        <span class="max-w-[35vw] truncate" :title="remakeStatus">{{ remakeStatus }}</span>
        <button v-if="pendingBatch?.status === 'paused' || pendingBatch?.status === 'done'" type="button" class="text-amber-300" :disabled="stoppingBatch" @click="resumeRemake">
          {{ pendingBatch.status === 'paused' ? t('canvas.remix.resume') : t('canvas.remix.retry') }}
        </button>
      </template>
      <button v-if="pendingCount" type="button" class="text-rose-300" :disabled="stoppingBatch" :title="t('canvas.shared.queueTip')" @click="stopFollowing">
        {{ t('canvas.shared.stopPending', { n: pendingCount }) }}
      </button>
      <button v-for="(entry, index) in localStops" :key="index" type="button" class="text-rose-300" :title="t('canvas.shared.queueTip')" @click="entry.stop()">{{ t(entry.label, { n: entry.count }) }}</button>
    </div>
    <CanvasToolsRail
      v-if="!readonly && !practiceLocked"
      :is-mac="isMac"
      :atlas-open="atlasOpen"
      :node-count="nodes.length"
      :menu-from-add="Boolean(menu?.fromAdd)"
      :picker-open="picker.open"
      :timeline-open="Boolean(timelineId)"
      @timeline="toggleTimeline"
      :tool-menu="toolMenu"
      :canvas-tool="canvasTool"
      :show-help="showHelp"
      :workflow-open="workflowPanelOpen"
      :matrix-open="matrixPanelOpen"
      :queue-open="runQueueOpen"
      :queue-active="runQueueActive"
      :queue-badge="queueBadge"
      @atlas="toggleAtlas"
      @add="openMenuAtAdd"
      @assets="openAssetPicker({ mode: 'add', title: t('从资产库选择') })"
      @practice="startPractice()"
      @toggle-tool="toggleToolMenu"
      @set-tool="setTool"
      @workflow="openWorkflowPanel()"
      @matrix="toggleMatrixPanel()"
      @queue="toggleRunQueue()"
      @history="closeAtlas(); emit('history')"
      @shortcuts="toggleHelp"
      @help="closeAtlas(); onHelp()"
    />

    <CanvasNodeAtlas
      v-if="atlasOpen && !readonly"
      ref="atlasPanel"
      v-model:query="findQuery"
      :items="findItems"
      :edges="edges"
      :active-id="selectedId || selectedGroup?.id"
      @pick="locateFromAtlas"
      @close="closeAtlas"
      @add="openMenuAtAdd()"
    />

    <CanvasWorkflowPanel
      v-if="workflowPanelOpen"
      :open="workflowPanelOpen"
      :refresh-at="workflowRefreshAt"
      @close="workflowPanelOpen = false"
      @use="onWorkflowUse"
      @use-preset="useWorkflowPreset"
    />

    <CanvasMatrixPanel
      v-if="matrixPanelOpen"
      :open="matrixPanelOpen"
      :sources="matrixSources"
      :selected-id="selectedId || ''"
      :estimate="matrixEstimate"
      :model-durations="matrixModelDurations"
      :model-resolutions="matrixModelResolutions"
      :priced="Boolean(generationModels.length)"
      :balance="walletBalance"
      :run="matrixRun"
      :busy="Boolean(matrixRun?.busy)"
      @close="matrixPanelOpen = false"
      @derive="onMatrixDerive"
      @resubmit="matrixResubmit"
      @rollback="onMatrixRollback"
      @action="matrixAction"
      @recharge="onMatrixRecharge()"
    />

    <CanvasRunQueuePanel
      v-if="runQueueOpen"
      :open="runQueueOpen"
      :tasks="runQueueTasks"
      :node-ids="runQueueNodeIds"
      :loading="runQueueLoading"
      :error="runQueueError"
      :busy-id="runQueueBusyId"
      :unsaved="!canvasId"
      :refreshed-at="runQueueRefreshedAt"
      @close="runQueueOpen = false"
      @refresh="runQueue.refresh(); restoreViralBatch()"
      @locate="onRunQueueLocate"
      @cancel="runQueue.cancelTask"
      @retry="onRunQueueRetry"
    >
      <template v-if="pendingCount || localStops.length" #pending>
        <div class="mx-4 mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-white/5 p-3 text-xs">
          <span class="flex-1">{{ t('canvas.shared.queueTip') }}</span>
          <button v-if="pendingCount" type="button" class="studio-chip" :disabled="stoppingBatch" @click="stopFollowing">{{ t('canvas.shared.stopPending', { n: pendingCount }) }}</button>
          <button v-for="(entry, index) in localStops" :key="index" type="button" class="studio-chip" @click="entry.stop()">{{ t(entry.label, { n: entry.count }) }}</button>
        </div>
      </template>
    </CanvasRunQueuePanel>

    <div ref="timelineHost" />
    <CanvasDock
      v-show="!lessonVisible && !timelineId"
      :show-minimap="showMinimap"
      :nodes="nodes"
      :view-rect="viewRect"
      :mini="mini"
      :hide-edges="hideEdges"
      :canvas-locked="canvasLocked"
      :readonly="readonly"
      :snap-on="snapOn"
      :zoom-menu="zoomMenu"
      :zoom-pct="zoomPct"
      :zoom-draft="zoomDraft"
      :zoom-cmd="zoomCmd"
      @organize="organizeCanvas"
      @toggle-minimap="showMinimap = !showMinimap"
      @toggle-edges="toggleHideEdges"
      @toggle-lock="canvasLocked = !canvasLocked"
      @toggle-snap="snapOn = !snapOn"
      @toggle-zoom="toggleZoomMenu"
      @apply-zoom-draft="onUserZoomDraft"
      @zoom-in="onUserZoomIn"
      @zoom-out="onUserZoomOut"
      @fit="onUserFitView"
      @apply-zoom="onUserZoomPct($event)"
      @update:zoom-draft="zoomDraft = $event"
      @dock-pointer="onDockPointer"
      @minimap-pointer="onMinimapPointer"
    />

    <div ref="liveHudRef" class="canvas-live-hud">
    <CanvasInspector
      v-if="lessonAllowsInspector && !atlasOpen && !browsingNodes && showInspector && inspectorStyle && !smartEditOpen && !depthOpen && !lightOpen && !angleOpen && !cropOpen && !eraseOpen && !mattingOpen && !viralOpen && !outpaintOpen && !flipOpen && !markOpen && !extendStudioOpen && !extendStripOpen && !clipStripOpen && !splitStripOpen"
      :key="selected?.id"
      ref="inspectorRef"
      :prompt="(selected && isContentNode(selected) ? selected.data.prompt : '') ?? ''"
      :kind="inspectorKind"
      :expanded="inspectorOpen"
      :panel-style="inspectorStyle"
      @update:prompt="onInspectorPrompt"
      @update:expanded="inspectorOpen = $event"
      :ref-url="selected && isContentNode(selected) ? selected.data.refUrl : ''"
      :readonly="practiceLocked"
      :locked="Boolean(selected && nodeLocked(selected))"
      :chip-state="inspectorChipState"
      :style-ref-count="selected && isContentNode(selected) ? selected.data.stylePreset?.refUrls?.length || 0 : 0"
      :style-preset-name="selected && isContentNode(selected) ? selected.data.stylePreset?.name || '' : ''"
      :attach-thumbs="inspectorAttachThumbs"
      :refs="inspectorRefs"
      :subject-ids="selected && isContentNode(selected) ? selected.data.subjectIds ?? [] : []"
      :subject-versions="selected && isContentNode(selected) ? selected.data.subjectVersions ?? {} : {}"
      :subject-looks="selected && isContentNode(selected) ? selected.data.subjectLooks ?? {} : {}"
      :camera-move="selected && isContentNode(selected) ? selected.data.cameraMove || '' : ''"
      :mark-elements="selected && isContentNode(selected) ? selected.data.markElements ?? [] : []"
      :retake-clip="retakeClip"
      :video-mode="selected && isContentNode(selected) ? selected.data.videoMode || String(selected.data.params?.mode || 'reference') : 'reference'"
      :auto-video-mode="selected && isContentNode(selected) ? selected.data.autoVideoMode : undefined"
      :talking="selected && isContentNode(selected) ? selected.data.talking ?? null : null"
      :model="selected && isContentNode(selected) ? selected.data.model || '' : ''"
      :params="selected && isContentNode(selected) ? selected.data.params ?? null : null"
      :submitting="inspectorSubmitting"
      :send-locked="inspectorSendLocked"
      :candidates="selectedCandidates"
      :candidate-current="selectedCandidateCurrent"
      :candidates-disabled="selectedCandidatesDisabled"
      @pick-candidate="onPickCandidate"
      @update:model="onInspectorModel"
      @update:subject-ids="onInspectorSubjects"
      @update:video-mode="onInspectorVideoMode"
      @update:talking="onInspectorTalking"
      @update:params="onInspectorParams"
      @send="onInspectorSend"
      @generate="onInspectorGenerate"
      @chip="onInspectorChip"
      @clear-chip="onClearChip"
      @remove-mark="onRemoveMark"
      @toggle-lock="toggleLockSelected"
      @quota="gotoPricing('points')"
    />

    <CanvasHdPanel
      v-if="showHdPanel && hdPanelStyle"
      :open="showHdPanel"
      :params="selected && isContentNode(selected) ? selected.data.hdParams : null"
      :panel-style="hdPanelStyle"
      :submitting="mediaPanelSubmitting"
      :cost="hdCost"
      @update:params="onHdParamsUpdate"
      @submit="onHdSubmit"
    />

    <CanvasImageHdPanel
      v-if="showImageHdPanel && hdPanelStyle"
      :open="showImageHdPanel"
      :params="selected && isContentNode(selected) ? selected.data.imageHdParams : null"
      :panel-style="hdPanelStyle"
      :submitting="mediaPanelSubmitting"
      :cost="imageHdCost"
      @update:params="onImageHdParamsUpdate"
      @submit="onImageHdSubmit"
    />

    <CanvasDepthMotionPanel
      v-if="showDepthMotionPanel && hdPanelStyle"
      :open="showDepthMotionPanel"
      :params="selected && isContentNode(selected) ? selected.data.depthMotionParams : null"
      :panel-style="hdPanelStyle"
      :submitting="mediaPanelSubmitting"
      @update:params="onDepthMotionParamsUpdate"
      @submit="onDepthMotionSubmit"
    />

    <CanvasSelBar
      v-if="overlay && barMode && !browsingNodes && !practiceLocked && !showHelp && !smartEditOpen && !depthOpen && !lightOpen && !angleOpen && !cropOpen && !eraseOpen && !mattingOpen && !viralOpen && !outpaintOpen && !flipOpen && !markOpen && !extendStudioOpen && !extendStripOpen && !clipStripOpen"
      :mode="barMode"
      :left="overlay.left"
      :top="overlay.top"
      :width="overlay.width"
      :height="overlay.height"
      :color="barMode === 'text' && selected && isContentNode(selected)
        ? (selected.data.color || '#ffffff')
        : (selectedGroup && isGroupNode(selectedGroup) ? selectedGroup.data.color : '#ececee')"
      :layout="selectedGroup && isGroupNode(selectedGroup) ? selectedGroup.data.layout : 'grid'"
      :collapsed="Boolean(selectedGroup && isGroupNode(selectedGroup) && selectedGroup.data.collapsed)"
      :storyboard-cols="selectedGroup && isGroupNode(selectedGroup) && selectedGroup.data.storyboard ? selectedGroup.data.storyboard.cols : 0"
      :storyboard-max="selectedGroup ? Math.max(1, nodes.filter(node => node.parentNode === selectedGroup!.id).length) : 1"
      :show-box="barMode === 'pick'"
      :lift="barMode === 'group' ? Math.round(22 * (committedViewport.zoom || 1) + 14) : 0"
      :font-size="barMode === 'text' && selected && isContentNode(selected) ? (selected.data.fontSize || 16) : 16"
      :montage-ready="barMode === 'pick' && montageAvailable"
      :compose-ready="barMode === 'pick' && composeAvailable"
      :merge-ready="barMode === 'pick' && mergeReady"
      :merge-count="mergeClipList.length"
      :merging-videos="mergeRunning"
      :locked="selectionLocked"
      @action="onSelAction"
      @unavailable="onBarUnavailable"
      @color="onBarColor"
      @layout="setGroupLayout"
      @storyboard-cols="onStoryboardCols"
      @storyboard-off="onStoryboardOff"
    />

    <CanvasViralBar
      :background="viralBackground"
      v-if="viralOpen && (viralPlan || (!viralBusy && !viralAnalysisPending))"
      :open="viralOpen"
      :panel-style="viralBarStyle"
      :stage="viralPlan ? 'review' : 'confirm'"
      :points="viralPlan ? viralGeneratePoints : (viralDurationReady ? viralAnalyzePoints : null)"
      :duration-ready="viralDurationReady"
      :spec-ready="viralSpecReady && !viralCheckingImages"
      :image-issues="viralImageIssues"
      :plan="viralReviewPlan"
      :clip-seconds="viralClipSeconds"
      :source-url="viralSourceUrl"
      :versions="viralVersions"
      :pictures-pending="viralPicturesPending"
      :pictures-busy="remakeUpload.pictureBusy.value"
      :picture-error="remakeUpload.pictureError.value"
      @relink="relinkRemake(viralNodeId)"
      @retry-pictures="remakeUpload.retry"
      @skip-pictures="skipViralPictures"
      @version="switchViralVersion"
      :audio-busy="viralAudioBusy"
      :transcribing="viralTranscribing"
      @bind="onViralBind"
      @merge="onViralMerge"
      @rhythm="onViralRhythm"
      @transcribe="onViralTranscribe"
      @dialogue="onViralDialogue"
      @source="onViralUseSource"
      @target="onViralTarget"
      :submitting="viralBusy"
      :step="viralStep"
      :models="viralModelChoices"
      :model-id="viralModelId"
      :ratio="viralRatioValue"
      :ratios="viralRatioOptions"
      :resolution="viralResolutionValue"
      :resolutions="viralResolutionOptions"
      @update:model-id="onViralOutput('model', $event)"
      @update:ratio="onViralOutput('ratio', $event)"
      @update:resolution="onViralOutput('resolution', $event)"
      @close="viralOpen = false"
      @submit="onViralSubmit"
      @reset="onViralReset"
      @pick="onViralPick"
      @clear="onViralClear"
      @extra="onViralExtra"
      @shot="onViralShot"
      @commit="onViralCommit"
    />
    </div>

    <CanvasVideoTuneModal
      v-if="tuneOpen"
      :open="tuneOpen"
      :prompt="tunePrompt"
      :target-model="tuneTarget"
      :video-mode="tuneVideoMode"
      :params="tuneParams"
      :media="tuneMedia"
      :confirm-spend="confirmTuneSpend"
      @close="tuneOpen = false"
      @apply="onTuneApply"
    />

    <CanvasPromptOptimizeModal
      v-if="optimizeOpen"
      :open="optimizeOpen"
      :original="optimizeOriginal"
      :optimized="optimizeResult"
      :busy="optimizeBusy"
      :error="optimizeError"
      :model="optimizeModel"
      :points="optimizePoints"
      @close="closeOptimize"
      @apply="onOptimizeApply"
    />

    <CanvasRerollPanel
      v-if="rerollAsk && rerollContext"
      :open="Boolean(rerollAsk)"
      :context="rerollContext"
      :label="rerollLabel"
      @close="closeRerollAsk"
      @confirm="onRerollConfirm"
      @divert="onRerollDivert"
    />

    <CanvasMontageModal
      v-if="montageOpen"
      :open="montageOpen"
      :items="montageSources"
      @close="montageOpen = false"
      @confirm="onMontageConfirm"
    />

    <CanvasComposePanel
      v-if="composeOpen"
      :open="composeOpen"
      :items="composeSources"
      :audios="composeAudioSources"
      :subtitles="composeSubtitleSources"
      :run="composeRun"
      @close="composeOpen = false"
      @persist="persistComposeTrims"
      @confirm="onComposeConfirm"
    />

    <CanvasTranscribeModal
      v-if="transcribeDialog.open"
      :open="transcribeDialog.open"
      :source-label="transcribeDialog.sourceLabel"
      :duration="transcribeDialog.duration"
      :models="transcribeModels"
      :estimate="transcribeEstimate"
      @close="transcribeDialog.open = false"
      @confirm="onTranscribeConfirm"
    />
    <CanvasGridSplitModal
      v-if="gridSplitOpen"
      :open="gridSplitOpen"
      :box="overlay"
      @close="gridSplitOpen = false"
      @confirm="onGridSplitConfirm"
    />

    <CanvasCropModal
      v-if="cropOpen"
      :open="cropOpen"
      :src="editSrc"
      :variant="cropVariant"
      :box="overlay"
      @close="cropOpen = false"
      @confirm="onCropConfirm"
    />

    <CanvasEraseBar
      v-if="eraseOpen"
      :open="eraseOpen"
      :mode="eraseMode"
      :box="overlay"
      @close="eraseOpen = false"
      @submit="onEraseSubmit"
    />

    <CanvasMattingBar
      v-if="mattingOpen"
      :open="mattingOpen"
      :box="overlay"
      :cost="2"
      :submitting="mattingBusy"
      @close="mattingOpen = false"
      @submit="onMattingSubmit"
    />

    <CanvasOutpaintModal
      v-if="outpaintOpen"
      :open="outpaintOpen"
      :src="editSrc"
      :box="overlay"
      :submitting="outpaintBusy"
      @close="outpaintOpen = false"
      @submit="onOutpaintSubmit"
    />

    <CanvasFlipModal
      v-if="flipOpen"
      :open="flipOpen"
      :src="editSrc"
      :box="overlay"
      @close="flipOpen = false"
      @save="onFlipSave"
    />

    <CanvasTextPickModal
      v-if="textPickOpen"
      :open="textPickOpen"
      mode="prompt"
      :initial-content="promptEditorContent"
      @close="textPickOpen = false"
      @pick="onTextPicked"
    />

    <CanvasHelpModal
      v-if="helpOpen"
      :open="helpOpen"
      @close="helpOpen = false"
    />

    <CanvasPracticeTour
      v-if="!readonly"
      :session="practiceSession"
      :view="practiceView"
      :compact="lessonCompact"
      @replay="practice.runLessonReplay()"
      @exit="exitPractice"
      @next="practice.next()"
      @goto="practice.gotoStep($event)"
      @minimize="practice.minimize()"
      @restore="practice.restore()"
      @pick-script="selectPracticeScript($event)"
      @skip="practice.skipStep()"
    />

    <CanvasMarkModal
      v-if="markOpen"
      ref="markModalRef"
      :open="markOpen"
      :mode="markMode"
      :src="markSrc"
      :mask-url="markExisting"
      :preserve-colors="markInk"
      :node-id="markNodeId"
      :box="overlay"
      :submitting="inpaintBusy"
      @close="markOpen = false"
      @confirm="onMarkConfirm"
    />

    <CanvasSmartEdit
      v-if="smartEditOpen"
      :open="smartEditOpen"
      :readonly="practiceLocked"
      :src="smartEditSrc"
      :asset-id="smartEditAssetId"
      :box="overlay"
      :panel-style="inspectorStyle"
      :refs="smartEditRefs"
      :submitting="smartEditBusy"
      @close="smartEditOpen = false"
      @cite="onSmartEditCite"
      @update:refs="smartEditRefs = $event"
      @submit="onSmartEditSubmit"
    />

    <CanvasDepthBar
      v-if="depthOpen"
      :open="depthOpen"
      :panel-style="depthBarStyle"
      :resolution="depthResolution"
      :model="depthModel"
      :models="depthExtractModels"
      :submitting="depthBusy"
      @close="depthOpen = false"
      @update:resolution="depthResolution = $event"
      @update:model="depthModel = $event"
      @submit="onDepthSubmit"
    />

    <CanvasLightPanel
      v-if="lightOpen"
      :open="lightOpen"
      :model="lightModel"
      :src="lightSrc"
      :panel-style="lightPanelStyle"
      :submitting="lightBusy"
      @close="lightOpen = false"
      @submit="onLightSubmit"
    />

    <CanvasAnglePanel
      v-if="angleOpen"
      :open="angleOpen"
      :model="imageEditModel"
      :src="angleSrc"
      :panel-style="anglePanelStyle"
      :submitting="angleBusy"
      @close="angleOpen = false"
      @submit="onAngleSubmit"
    />

    <CanvasPanoramaViewer
      v-if="panoOpen"
      :open="panoOpen"
      :src="panoSrc"
      :title="panoTitle"
      @close="panoOpen = false"
    />

    <CanvasCameraModal
      v-if="cameraOpen"
      :open="cameraOpen"
      :value="selected && isContentNode(selected) ? (selected.data.camera ?? null) : null"
      @close="cameraOpen = false"
      @apply="onCameraApply"
      @clear="onCameraClear"
    />

    <CanvasCameraLibrary
      v-if="camLibOpen"
      :open="camLibOpen"
      :value="selected && isContentNode(selected) ? selected.data.cameraMove || '' : ''"
      @close="camLibOpen = false"
      @pick="onCamPick"
    />

    <CanvasStyleLibrary
      v-if="styleLibOpen"
      :open="styleLibOpen"
      :from-chat="stylePickFor === 'chat'"
      :value="styleLibValue"
      :selected-name="styleLibName"
      :kind="selected && isContentNode(selected) && (selected.data.kind === 'image' || selected.data.kind === 'video') ? selected.data.kind : undefined"
      :model="selected && isContentNode(selected) ? selected.data.model || '' : ''"
      :source-image="styleSourceImage"
      :extracting="styleExtractBusy"
      :locked="styleEditOpen"
      :mine-version="styleMineVersion"
      @close="styleLibOpen = false; stylePickFor = ''"
      @pick="onStyleLibPick"
      @clear="onStyleLibClear"
      @create="onStyleLibCreate"
      @edit="onStyleLibEdit"
      @extract="runStyleExtract"
    />

    <CanvasStyleEditModal
      v-if="styleEditOpen"
      :open="styleEditOpen"
      :editing="styleEditTarget"
      :preset="styleEditPreset"
      @close="closeStyleEdit"
      @saved="onStyleEditSaved"
    />

    <CanvasChipPresets
      v-if="gridOpen"
      :open="gridOpen"
      :title="t('宫格与故事板')"
      :hint="t('套用一段拍法提示词并锁好画幅，直接生成即可')"
      :items="gridItems"
      @close="gridOpen = false"
      @pick="onGridPick"
    />

    <CanvasChipPresets
      v-if="presetOpen"
      :open="presetOpen"
      :title="t('特效')"
      :hint="t('选择画面特效，会随生成任务一起提交')"
      :items="FX_PRESETS"
      :value="selected && isContentNode(selected) ? selected.data.fxPreset : ''"
      @close="presetOpen = false"
      @pick="onPresetPick"
    />

    <CanvasAssetPicker
      canvas
      :project-id="projectId"
      :open="picker.open"
      :title="picker.title"
      :accept="picker.accept"
      :auto-upload="picker.autoUpload"
      @close="onPickerClose"
      @pick="onAssetPicked"
      @uploading="onPickerUploading"
      @upload-start="onPickerUploadStart"
      @upload-fail="onPickerUploadFail"
    />

    <CanvasBoardPicker
      v-if="boardPickOpen"
      :open="boardPickOpen"
      :items="boardPickItems"
      @close="boardPickOpen = false"
      @pick="onBoardNodePick"
    />

    <CanvasMergeToast />

    <CanvasTextEditor
      v-if="textEditorOpen"
      :open="textEditorOpen"
      :html="selected && isContentNode(selected) ? renderMarkdown(selected.data.content || '') : ''"
      @close="textEditorOpen = false"
      @save="onTextEditorSave"
    />

    <CanvasPaneMenu
      v-if="paneMenu"
      :x="paneMenu.x"
      :y="paneMenu.y"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :can-paste="canPaste"
      :is-mac="isMac"
      @upload="onCtxUpload"
      @add="onCtxAdd"
      @undo="undo(); paneMenu = null"
      @redo="redo(); paneMenu = null"
      @paste="void pasteClip({ x: paneMenu.flowX, y: paneMenu.flowY })"
    />

    <CanvasNodeMenu
      v-if="nodeMenu"
      :x="nodeMenu.x"
      :y="nodeMenu.y"
      :is-mac="isMac"
      :save-destination="nodeMenuAsset ? (workspaceTeamId ? 'team' : 'personal') : undefined"
      :can-publish="canPublishSelected"
      :can-retake="canRetake"
      :retake-reason="retakeReason"
      :can-extend="canVideoOps"
      :can-upscale="canVideoOps"
      :can-set-cover="canSetCover"
      :can-view-pano="canViewPano"
      :delete-only="Boolean(nodeMenu.deleteOnly)"
      :locked="selectionLocked"
      @view-pano="openPanorama"
      @lock="toggleLockSelected(); nodeMenu = null"
      @set-cover="onNodeMenuSetCover"
      @copy="onNodeMenuCopy"
      @duplicate="onNodeMenuDuplicate"
      @remove="onNodeMenuRemove"
      @save-asset="onNodeMenuSaveAsset"
      @publish="onNodeMenuPublish"
      @retake="onNodeMenuRetake"
      @extend="onNodeMenuExtend"
      @upscale="onNodeMenuUpscale"
      @comment="onNodeMenuComment"
      @assist="onNodeMenuAssist"
      @unavailable="onBarUnavailable"
    />

    <CanvasExtendStudio
      v-if="extendStudioOpen"
      ref="extendStudioRef"
      :open="extendStudioOpen"
      :variant="extendStudioVariant"
      :src="extendStudioSrc"
      :prompt="extendStudioPrompt"
      :models="extendStudioModels"
      :refs="extendStudioRefs"
      :submitting="extendStudioBusy"
      :pending-copies="pendingExtensions"
      @stop-pending="pendingExtensions = 0"
      :fallback-duration="stripAssetDuration"
      :total="extendStudioTotal"
      :initial-range="extendStudioRange"
      :initial-settings="extendStudioSettings"
      @close="extendStudioOpen = false"
      @open-style="openStyleLibrary('extend')"
      @pick-refs="pickExtendStudioRefs"
      @remove-ref="extendStudioRefs.splice($event, 1)"
      @submit="onExtendStudioSubmit"
    />

    <CanvasExtendStrip
      v-if="clipStripOpen"
      :open="clipStripOpen"
      variant="clip"
      :src="clipStripSrc"
      :box="overlay"
      :fallback-duration="stripAssetDuration"
      @close="clipStripOpen = false"
      @submit="onClipStripSubmit"
    />

    <CanvasExtendStrip
      v-if="splitStripOpen"
      :open="splitStripOpen"
      variant="split"
      :src="splitStripSrc"
      :box="overlay"
      :fallback-duration="stripAssetDuration"
      :submitting="splitBusy"
      @close="splitStripOpen = false"
      @submit="onSplitStripSubmit"
    />

    <StudioAssetSaveModal
      v-if="assetSaveTarget"
      :asset-id="assetSaveTarget.id"
      :expected-url="assetSaveTarget.url"
      @close="assetSaveTarget = null"
    />

    <StudioPublishModal
      v-if="publishTarget"
      :open="!!publishTarget"
      :canvas-id="props.canvasId"
      :asset="publishTarget"
      @close="publishTarget = null"
    />

    <svg
      v-if="connectGhostPath"
      class="canvas-connect-ghost"
      aria-hidden="true"
    >
      <path class="canvas-edge__line" :d="connectGhostPath" fill="none" />
      <CanvasEdgeFlow :d="connectGhostPath" />
    </svg>

    <CanvasAddMenu
      v-if="menu"
      :x="menu.x"
      :y="menu.y"
      :bottom="menu.bottom"
      @pick="onPick"
    />
  </div>
</template>
