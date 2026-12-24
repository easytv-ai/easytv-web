<script setup lang="ts">
import { MEDIA_NAMES } from '~/composables/useCanvasMediaNames'
import { versionTag } from '~/utils/canvas-media-name'
import { Handle, Position, useVueFlow } from '@vue-flow/core'
import type { NodeProps } from '@vue-flow/core'
import {
  CANVAS_NODE_ITEMS,
  canvasFitMediaSize,
  canvasMediaSizeClose,
  canvasRatioSize,
  textCardHeight,
  canvasNodeIcon,
  canvasStageSize,
  hdNodeTag,
  isAudioTrackNode,
  isCropNode,
  videoPlayerCrop,
  isFrameCaptureNode,
  isFramePullNode,
  isDepthMotionNode,
  isHdNode,
  isImageHdNode,
  isRetakeInProgress,
  isSilentNode,
  FRAME_PULL_STAGE_SIZE,
  type CanvasNodeData,
} from '~/utils/canvas-node-kinds'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'
import { matchesRemakeSource } from '~/utils/remake-source'
import { parseViralBreakdown } from '~/utils/canvas-viral'
import { OSS_NODE_IMAGE_QUALITY, OSS_NODE_IMAGE_WIDTH, ossImageDisplayUrl } from '~/utils/canvas-video-frame'
import CanvasVideoPlayer from '~/components/canvas/CanvasVideoPlayer.vue'
import CanvasTimeline from '~/components/canvas/CanvasTimeline.vue'
import CanvasAudioPlayer from '~/components/canvas/CanvasAudioPlayer.vue'
import CanvasFramePanel from '~/components/canvas/CanvasFramePanel.vue'
import { CANVAS_CHANGE_KEY, CANVAS_REMAKE_KEY, CANVAS_RENAME_KEY } from '~/utils/canvas-change'
import { groupTitleColor } from '~/utils/canvas-group'
import { CANVAS_STALE_KEY } from '~/utils/canvas-upstream'
import { CANVAS_RETRY_BLOCK_KEY } from '~/utils/canvas-run-queue'
import { practiceSessionDefault, type PracticeSession } from '~/composables/useCanvasPractice'
import { displayedClickToImage, emptyMarkPick, markDragBox, type CanvasMarkBox, type CanvasMarkPick } from '~/utils/canvas-mark'
import { CANVAS_NODE_VIEW_KEY, CANVAS_ZOOM_KEY, EMPTY_CANVAS_NODE_VIEW } from '~/utils/canvas-node-view'
import { CANVAS_STORYBOARD_KEY, storyboardShotsOf, STORYBOARD_MAX, type StoryboardShot } from '~/utils/canvas-storyboard'

const { t } = useI18n()
/** 语言标签：一稿多版矩阵派生节点的角标要显示语种（与矩阵面板同一份语言表） */
const { langLabel } = useLangs()

const props = defineProps<NodeProps<CanvasNodeData>>()
const { updateNode, updateNodeData, updateNodeInternals, findNode } = useVueFlow('easytv-canvas')
const nodeView = inject(CANVAS_NODE_VIEW_KEY, shallowRef(EMPTY_CANVAS_NODE_VIEW))
const readZoom = inject(CANVAS_ZOOM_KEY, () => 1)
const textRef = ref<HTMLTextAreaElement | null>(null)
const mediaRef = ref<HTMLImageElement | null>(null)
const stagePreset = computed(() => canvasStageSize(props.data.kind) ?? { w: 252, h: 220, minW: 160, minH: 140 })
const stageBox = reactive({
  w: stagePreset.value.w,
  h: stagePreset.value.h,
})
const resizing = ref(false)
const mediaPx = ref('')

const isText = computed(() => props.data.kind === 'text')
// 全景卡片上就是一张 2:1 的图，渲染路径和图片节点一样；查看球面要点卡片上的入口
const isImage = computed(() => props.data.kind === 'image' || props.data.kind === 'panorama')
const isPanorama = computed(() => props.data.kind === 'panorama')
const isDirector = computed(() => props.data.kind === 'director')
const isStage = computed(() => Boolean(canvasStageSize(props.data.kind)))
const isStoryboard = computed(() => props.data.kind === 'storyboard')
const storyboardShots = computed(() => storyboardShotsOf(props.data))
const storyboardReady = computed(() => storyboardShots.value.some(item => item.prompt.trim()))
const storyboardSplit = ref(false)
const remake = inject(CANVAS_REMAKE_KEY, null)
const remakePreview = computed(() => props.data.remakeLocal && !props.data.content
  ? remake?.preview(props.data.remakeLocal.key) : '')
const analyzing = computed(() => Boolean(props.data.viralAnalysisJob || remake?.analyzing.value === props.id))
const reviewedShots = computed(() => {
  const plan = props.data.viralPlan
  return plan && matchesRemakeSource(props.data, plan) ? plan.shots.length : 0
})
const expandStoryboard = inject(CANVAS_STORYBOARD_KEY, null)

watch(() => storyboardShots.value.map(item => `${item.id}\n${item.prompt}\n${item.seconds}`).join('\u0001'), () => {
  storyboardSplit.value = false
})

/**
 * 跟练会话（与 useCanvasPractice 同一份 useState）。本组件拿不到 Workspace 的 practiceLocked，
 * 编辑态的两条路都要在这里直接按会话态拦下：① 双击进编辑态（本组件 stopPropagation，
 * Workspace 的 onNodeDblClick 闸收不到事件，§四 #26）；② 进跟练那一刻已经开着的编辑态
 * （跟练不改图、只挂沙盒，data.mode 还是 'write'，不封 UI 就能接着改字）。
 */
const practiceSession = useState<PracticeSession>('canvas-practice', practiceSessionDefault)
/** 跟练进行中：上传 / 替换看起来就能点，点了才弹只读提示。这里直接禁用。 */
const practiceLocked = computed(() => practiceSession.value.active)
const nodeLocked = computed(() => Boolean(nodeView.value.locked[props.id]))
/** 跟练或节点（含父组）锁定：卡片上的写入入口一起冻住 */
const writeFrozen = computed(() => practiceLocked.value || nodeLocked.value)
const isMediaCard = computed(() => isStage.value && !isText.value)
// 保留老画布上的原始数据和下游引用，只将结构化拉片结果渲染为分镜列表。
const legacyShots = computed(() => {
  const { tag, content, viralAnalysis } = props.data
  if (!isText.value || tag !== 'Timestamped prompts' || !/["“](?:shots?|镜头)["”]\s*:\s*\[/.test(content))
    return null
  return parseViralBreakdown(content, viralAnalysis?.duration)?.shots ?? []
})
const isWrite = computed(() => isText.value && !legacyShots.value && props.data.mode === 'write' && !writeFrozen.value)
const hasContent = computed(() => {
  if (isDirector.value)
    return Boolean(imageSrc.value)
  const raw = props.data.content?.trim() || ''
  if (!raw)
    return false
  return Boolean(raw.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').trim())
})
const textStyle = computed(() => {
  const style: Record<string, string> = {
    fontSize: `${props.data.fontSize || 16}px`,
  }
  return style
})
const stageTone = computed(() => {
  if (!isText.value || !props.data.color)
    return undefined
  return { background: props.data.color }
})
const imageSrc = computed(() => {
  const value = (isDirector.value ? props.data.previewUrl : props.data.content)?.trim() || ''
  if ((!isImage.value && !isDirector.value) || !value || !isMediaUrl(value))
    return ''
  return resolveMediaUrl(value)
})
/** 缩略图处理失败时退回原图，避免卡片空白 */
const imageThumbBroken = ref(false)
watch(imageSrc, () => {
  imageThumbBroken.value = false
})
const imageDisplaySrc = computed(() => {
  const src = imageSrc.value
  if (!src || imageThumbBroken.value)
    return src
  return ossImageDisplayUrl(src, OSS_NODE_IMAGE_WIDTH, OSS_NODE_IMAGE_QUALITY)
})
/** 正在这张图上画笔标记时先藏起已保存的笔迹，避免和编辑层各画各的 */
const canvasMarkNodeId = useState('canvas-mark-node-id', () => '')
/** 画笔标记的笔迹和文字，盖在原图上 */
const markInkSrc = computed(() => {
  const url = props.data.markInkUrl?.trim() || ''
  if (canvasMarkNodeId.value === props.id || !isImage.value || !imageSrc.value || !url || !isMediaUrl(url))
    return ''
  return resolveMediaUrl(url)
})
const videoSrc = computed(() => {
  if (remakePreview.value)
    return remakePreview.value
  const value = props.data.content?.trim() || ''
  if (props.data.kind !== 'video' || !value || !isMediaUrl(value))
    return ''
  return resolveMediaUrl(value)
})
const audioSrc = computed(() => {
  const value = props.data.content?.trim() || ''
  if (props.data.kind !== 'audio' || !value || !isMediaUrl(value))
    return ''
  return resolveMediaUrl(value)
})
const isBlank = computed(() => isMediaCard.value && !isDirector.value && !isStoryboard.value && !imageSrc.value && !videoSrc.value && !audioSrc.value)
const isHd = computed(() => isHdNode(props.data))
const isImageHd = computed(() => isImageHdNode(props.data))
const isRetake = computed(() => isRetakeInProgress(props.data))
/** 重拍卡片上标出改的是哪几秒，避免看起来像整段又生成了一条 */
const retakeSpanLabel = computed(() => {
  const params = props.data.retakeParams
  const duration = Number(params?.duration) || 0
  if (!params || !(duration > 0) || !(params.end > params.start))
    return ''
  const clock = (sec: number) => {
    const total = Math.max(0, Math.floor(sec))
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
  }
  return `${clock(params.start * duration)}–${clock(params.end * duration)}`
})
const isFramePull = computed(() => isFramePullNode(props.data))
const isDepthMotion = computed(() => isDepthMotionNode(props.data))
const isDepthExtract = computed(() => props.data.tag === '深度提取' || Boolean(props.data.depthParams))
const depthSizeLabel = computed(() => {
  const resolution = props.data.depthParams?.resolution
  if (!isDepthExtract.value)
    return ''
  return resolution === '720p' ? '1280 × 720' : '854 × 480'
})
const isCrop = computed(() => isCropNode(props.data))
const isSilent = computed(() => isSilentNode(props.data))
const isAudioTrack = computed(() => isAudioTrackNode(props.data))
const isFrameCapture = computed(() => isFrameCaptureNode(props.data))
const canvasDirectorOpenId = useState('canvas-director-open-id', () => '')
const canvasFlipNodeId = useState('canvas-flip-node-id', () => '')
const canvasFrameSubmit = useState<{ seq: number, nodeId: string, count: number, analyze: boolean } | null>('canvas-frame-submit', () => null)
/** 节点上的取消按钮：工作区收到后走 POST /user/task/:id/cancel */
const canvasTaskCancel = useState<{ seq: number, nodeId: string, taskId: number } | null>('canvas-task-cancel', () => null)
/** 失败卡片上的重试：工作区收到后走 POST /user/task/:id/retry（与运行队列同一条） */
const canvasTaskRetry = useState<{ seq: number, nodeId: string, taskId: number } | null>('canvas-task-retry', () => null)
/** 节点上的「按当前输入重跑」：工作区收到后选中该节点并按当前参数提交 */
const canvasNodeRerun = useState<{ seq: number, nodeId: string } | null>('canvas-node-rerun', () => null)
const canvasMarkPick = useState<CanvasMarkPick>('canvas-mark-pick', emptyMarkPick)
const canvasMarkTap = useState<{ seq: number, nodeId: string, x: number, y: number, box?: CanvasMarkBox } | null>('canvas-mark-tap', () => null)
const imagePreviewOpen = ref(false)
const markPickOn = computed(() => canvasMarkPick.value.open)
const markAnalyzing = computed(() => markPickOn.value && canvasMarkPick.value.analyzingId === props.id)
const markAble = computed(() => markPickOn.value && isImage.value && Boolean(imageSrc.value))
const markBoxes = computed(() => nodeView.value.marks[props.id] ?? [])

function markBoxStyle(box: CanvasMarkElement['box']) {
  return {
    left: `${box.x * 100}%`,
    top: `${box.y * 100}%`,
    width: `${box.w * 100}%`,
    height: `${box.h * 100}%`,
  }
}

const markDraft = ref<CanvasMarkBox | null>(null)

function markPoint(event: PointerEvent, hit: HTMLElement) {
  const rect = hit.getBoundingClientRect()
  const relX = (event.clientX - rect.left) / Math.max(rect.width, 1)
  const relY = (event.clientY - rect.top) / Math.max(rect.height, 1)
  const img = hit.parentElement?.querySelector('img.cnode__media') as HTMLImageElement | null
  return displayedClickToImage(relX, relY, rect.width, rect.height, img?.naturalWidth || 0, img?.naturalHeight || 0)
}

function onMarkPointerDown(event: PointerEvent) {
  if (!markAble.value || event.button !== 0)
    return
  const hit = event.currentTarget as HTMLElement
  hit.setPointerCapture(event.pointerId)
  const start = markPoint(event, hit)
  const origin = { x: event.clientX, y: event.clientY }
  markDraft.value = null
  const move = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) < 6)
      return
    markDraft.value = markDragBox(start, markPoint(ev, hit))
  }
  const up = (ev: PointerEvent) => {
    hit.removeEventListener('pointermove', move)
    hit.removeEventListener('pointerup', up)
    hit.removeEventListener('pointercancel', up)
    const drafted = markDraft.value
    markDraft.value = null
    const point = markPoint(ev, hit)
    if (drafted && Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) >= 6) {
      canvasMarkTap.value = {
        seq: Date.now(),
        nodeId: props.id,
        x: drafted.x + drafted.w / 2,
        y: drafted.y + drafted.h / 2,
        box: drafted,
      }
      return
    }
    canvasMarkTap.value = { seq: Date.now(), nodeId: props.id, x: point.x, y: point.y }
  }
  hit.addEventListener('pointermove', move)
  hit.addEventListener('pointerup', up)
  hit.addEventListener('pointercancel', up)
}

function onOpenDirector(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  canvasDirectorOpenId.value = props.id
}
const canvasNodeUploadId = useState('canvas-node-upload-id', () => '')
const canvasNodeUploadingId = useState('canvas-node-uploading-id', () => '')
const canvasCommentMarks = useState<Record<string, number>>('canvas-comment-marks', () => ({}))
const canvasCommentFocus = useState('canvas-comment-focus', () => '')
const canvasCommentOpen = useState('canvas-comment-open', () => ({ seq: 0, nodeId: '' }))
const commentCount = computed(() => canvasCommentMarks.value[props.id] || 0)
const commentOn = computed(() => canvasCommentFocus.value === props.id)

function openNodeComment(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  canvasCommentOpen.value = { seq: canvasCommentOpen.value.seq + 1, nodeId: props.id }
}
const nodeUploading = computed(() => canvasNodeUploadingId.value === props.id)
const taskBusy = computed(() => props.data.taskStatus === 'pending' || props.data.taskStatus === 'running')
const taskFailed = computed(() => props.data.taskStatus === 'failed')
/** 已有画面时，生成中要盖一层，避免转圈压在图上看不清 */
const generatingCover = computed(() => Boolean(imageSrc.value || videoSrc.value || audioSrc.value || (isText.value && (isWrite.value || hasContent.value))))
// 图片接口没有实时进度，按服务端开始时间计时，刷新画布后也能接着显示。
const imageElapsed = ref(0)
watchEffect((onCleanup) => {
  const started = props.data.taskStartedAt
  if (!import.meta.client || !isImage.value || props.data.taskStatus !== 'running' || !started || props.data.mediaJobId || props.data.composeJobId) {
    imageElapsed.value = 0
    return
  }
  const tick = () => { imageElapsed.value = Math.max(0, Math.floor(Date.now() / 1000) - started) }
  tick()
  const timer = window.setInterval(tick, 1000)
  onCleanup(() => window.clearInterval(timer))
})
const generatingLabel = computed(() => {
  if (props.data.taskStatus === 'running' && !props.data.mediaJobId && !props.data.composeJobId) {
    if (props.data.taskPhase === 'saving')
      return t('canvas.deliverySaving')
    if (props.data.taskPhase === 'confirming')
      return t('canvas.deliveryConfirming')
  }
  const label = props.data.mediaJobId || props.data.composeJobId ? t('处理中') : t('生成中')
  const progress = Number(props.data.taskProgress)
  if (imageElapsed.value > 0 && !progress)
    return `${label} · ${t('{n} 秒', { n: imageElapsed.value })}`
  return progress > 0 ? `${label} ${Math.round(progress)}%` : label
})
const kindLabel = computed(() => CANVAS_NODE_ITEMS.find(item => item.kind === props.data.kind)?.label ?? '')
/** 一稿多版矩阵派生节点的角标：比例（· 语种） */
const matrixTag = computed(() => {
  const matrix = props.data.matrix
  if (!matrix)
    return ''
  return [matrix.ratio, matrix.lang ? langLabel(matrix.lang) : ''].filter(Boolean).join(' · ')
})
const tagIcon = computed(() => {
  if (props.data.tag === '打光')
    return 'i-lucide-sun'
  if (isHd.value || props.data.tag === '高清' || props.data.tag === '图片高清')
    return 'i-lucide-scan-search'
  if (isRetake.value)
    return 'i-lucide-clapperboard'
  if (isFramePull.value || props.data.tag === '逐帧拉片')
    return 'i-lucide-gem'
  if (props.data.tag === '深度提取')
    return 'i-lucide-layers-2'
  if (isDepthMotion.value || props.data.tag === '深度动作捕捉')
    return 'i-lucide-activity'
  if (isAudioTrack.value || props.data.kind === 'audio')
    return 'i-lucide-music'
  if (isFrameCapture.value)
    return 'i-lucide-image'
  if (props.data.tag && (props.data.tag !== '片段重拍' || isRetake.value))
    return 'i-lucide-layers'
  return canvasNodeIcon(props.data.kind)
})
const mediaNames = inject(MEDIA_NAMES, null)
const mediaInfo = computed(() => mediaNames?.cache.get(props.data.assetId || 0))
const syncing = ref(false)
const nameToast = useToast()
const { confirm: confirmUploadName } = useConfirm()
async function syncUploadName() {
  const title = props.data.title?.trim()
  if (!title || !props.data.assetId || writeFrozen.value || syncing.value) return
  syncing.value = true
  try {
    const id = props.data.assetId
    if (!await confirmUploadName({ message: t('canvas.naming.syncHint', { name: title }), confirmText: t('canvas.naming.sync') })
      || id !== props.data.assetId || title !== props.data.title?.trim() || writeFrozen.value) return
    const ok = await mediaNames?.sync(id, title)
    nameToast.add({ title: t(ok ? 'canvas.naming.synced' : 'canvas.naming.syncFailed'), color: ok ? 'success' : 'error' })
  }
  finally {
    syncing.value = false
  }
}
const baseTagText = computed(() => {
  if (props.data.kind === 'timeline')
    return props.data.label
  if (isHd.value)
    return hdNodeTag(props.data.hdParams?.resolution)
  if (isRetake.value) {
    const source = props.data.retakeParams?.sourceLabel
    return source ? `${source}-${t('片段重拍')}` : t('片段重拍')
  }
  if (isFramePull.value) {
    const source = props.data.frameParams?.sourceLabel
    return source ? `${source}-${t('逐帧拉片')}` : t('逐帧拉片')
  }
  if (isDepthMotion.value) {
    const source = props.data.depthMotionParams?.sourceLabel
    return source ? `${t('深度动作捕捉')}-${source}` : t('深度动作捕捉')
  }
  if (isCrop.value) {
    const source = props.data.cropRect?.sourceLabel
    return source ? `${source}_${t('裁剪')}` : t('裁剪')
  }
  if (isAudioTrack.value || isSilent.value || isFrameCapture.value)
    return props.data.label || t(props.data.tag || '')
  if (props.data.tag === '图片高清')
    return props.data.label || t('图片高清')
  const mediaName = mediaNames?.base(props.id, props.data)
  if (mediaName) return mediaName
  if (props.data.tag && (props.data.tag !== '片段重拍' || isRetake.value))
    return t(props.data.tag)
  return kindLabel.value ? `${t(kindLabel.value)}${kindNo.value || ''}` : ''
})
const tagText = computed(() => props.data.title?.trim() || baseTagText.value)
const tagColor = computed(() => props.parentNodeId
  ? groupTitleColor(findNode(props.parentNodeId)?.data?.color)
  : undefined)
const TITLE_MAX = 40
const titleEditing = ref(false)
const titleDraft = ref('')
let initialTitle = ''
const titleInput = ref<HTMLInputElement | null>(null)
const renameTargetId = inject(CANVAS_RENAME_KEY, null)

function startTitleEdit() {
  if (writeFrozen.value || titleEditing.value)
    return
  titleDraft.value = isStage.value ? tagText.value : (props.data.title?.trim() || props.data.label)
  initialTitle = titleDraft.value
  titleEditing.value = true
  nextTick(() => {
    titleInput.value?.focus()
    titleInput.value?.select()
  })
}

function commitTitle() {
  if (!titleEditing.value)
    return
  titleEditing.value = false
  // 资产原名可能超过输入上限，未编辑就失焦时保留自动命名。
  if (titleDraft.value === initialTitle || writeFrozen.value)
    return
  const name = titleDraft.value.trim().slice(0, TITLE_MAX)
  const fallback = isStage.value ? baseTagText.value : props.data.label
  const next = !name || name === fallback ? '' : name
  if ((props.data.title || '') === next)
    return
  updateNodeData(props.id, { title: next })
  canvasChange?.commit()
}

function cancelTitleEdit() {
  titleEditing.value = false
}

watch(() => renameTargetId?.value, (id) => {
  if (!renameTargetId || id !== props.id)
    return
  renameTargetId.value = ''
  startTitleEdit()
})
const kindNo = computed(() => {
  const kind = props.data.kind
  if (kind !== 'text' && kind !== 'image' && kind !== 'video' && kind !== 'audio')
    return 0
  if (isHd.value || isRetake.value || isFramePull.value || isDepthMotion.value || isCrop.value || isAudioTrack.value || isSilent.value || isFrameCapture.value)
    return 0
  return nodeView.value.kindNo[props.id] || 0
})
const stageSize = computed(() => {
  if (!isStage.value)
    return null
  const style: Record<string, string> = {
    width: `${stageBox.w}px`,
    height: `${stageBox.h}px`,
  }
  if (isImage.value || props.data.kind === 'video')
    style.aspectRatio = `${stageBox.w} / ${stageBox.h}`
  return style
})

const canvasChange = inject(CANVAS_CHANGE_KEY, null)
/** 生成输入是否变化：由工作区算好 provide 下来（上游产物 / 本节点参数跟提交时不一致） */
const canvasStale = inject(CANVAS_STALE_KEY, null)

function onFrameParamsUpdate(params: NonNullable<CanvasNodeData['frameParams']>) {
  // 跟练期间画布只读：拉片参数也是画布数据编辑，静默早退（本组件没有 toast；拉片节点的创建与提交
  // 在跟练里都已拦下，能走到这里的只有画布上本来就存在的拉片节点）
  if (practiceSession.value.active)
    return
  updateNodeData(props.id, { frameParams: params })
  canvasChange?.change()
}

function onFrameSubmit(payload: { count: number, analyze: boolean }) {
  if (writeFrozen.value)
    return
  canvasFrameSubmit.value = { seq: Date.now(), nodeId: props.id, ...payload }
}

/** 图片 / 视频 / 音频 / 全景图交给模型后不能取消，也不退积分。文本任务仍可取消。 */
const mediaCommitKind = computed(() => {
  const kind = props.data.kind
  return kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'panorama'
})
const canCancelTask = computed(() => taskBusy.value && Number(props.data.taskId) > 0 && !writeFrozen.value && !mediaCommitKind.value)
const retryBlocks = inject(CANVAS_RETRY_BLOCK_KEY, null)
const retryBlock = computed(() => retryBlocks?.get(Number(props.data.taskId)))
const canRetryTask = computed(() =>
  taskFailed.value && Number(props.data.taskId) > 0 && !writeFrozen.value && !retryBlock.value)

/** 输入变化提示只在有结果、且不是「生成中 / 失败」时露出来 */
const staleReason = computed(() => (taskBusy.value || taskFailed.value ? null : canvasStale?.value?.[props.id] ?? null))
const staleTitle = computed(() => (staleReason.value === 'upstream'
  ? t('canvas.node.referencesChanged')
  : t('canvas.node.settingsChanged')))

function onRerunStale(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  if (writeFrozen.value)
    return
  canvasNodeRerun.value = { seq: Date.now(), nodeId: props.id }
}

function onCancelTask(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  const taskId = Number(props.data.taskId)
  if (!(taskId > 0) || writeFrozen.value)
    return
  canvasTaskCancel.value = { seq: Date.now(), nodeId: props.id, taskId }
}

function onRetryTask(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  const taskId = Number(props.data.taskId)
  if (!canRetryTask.value)
    return
  canvasTaskRetry.value = { seq: Date.now(), nodeId: props.id, taskId }
}

/** 受控文本框把内容写回节点后，浏览器会把光标放到开头。记下位置，渲染后再放回去。 */
function keepCaret(event: Event, apply: (value: string) => void) {
  const el = event.target as HTMLTextAreaElement
  const start = el.selectionStart
  const end = el.selectionEnd
  apply(el.value)
  nextTick(() => {
    if (document.activeElement !== el || start == null || end == null)
      return
    if (el.selectionStart === start && el.selectionEnd === end)
      return
    const max = el.value.length
    el.setSelectionRange(Math.min(start, max), Math.min(end, max))
  })
}

function onPrompt(event: Event) {
  if (writeFrozen.value)
    return
  textUserSized = false
  keepCaret(event, (value) => {
    updateNodeData(props.id, { content: value })
    // 节点内打字只标脏触发自动保存，不逐字压撤销历史
    canvasChange?.change()
  })
}

function writeStoryboard(next: StoryboardShot[]) {
  if (writeFrozen.value)
    return
  updateNodeData(props.id, { storyboardShots: next })
  canvasChange?.change()
}

function onStoryboardPrompt(index: number, event: Event) {
  keepCaret(event, (value) => {
    writeStoryboard(storyboardShots.value.map((item, i) => i === index ? { ...item, prompt: value } : item))
  })
}

function onStoryboardSeconds(index: number, event: Event) {
  const seconds = Math.min(15, Math.max(1, Math.round(Number((event.target as HTMLInputElement).value) || 5)))
  writeStoryboard(storyboardShots.value.map((item, i) => i === index ? { ...item, seconds } : item))
}

function onStoryboardAdd() {
  if (storyboardShots.value.length >= STORYBOARD_MAX)
    return
  writeStoryboard([...storyboardShots.value, { id: `s${Date.now()}`, prompt: '', seconds: 5 }])
}

function onStoryboardRemove(index: number) {
  if (storyboardShots.value.length <= 1)
    return
  writeStoryboard(storyboardShots.value.filter((_, i) => i !== index))
}

function onStoryboardExpand() {
  if (writeFrozen.value || !storyboardReady.value || storyboardSplit.value)
    return
  if (expandStoryboard?.(props.id))
    storyboardSplit.value = true
}

function applyStageSize(w: number, h: number, syncFlow = true) {
  stageBox.w = w
  stageBox.h = h
  if (!syncFlow)
    return
  updateNode(props.id, {
    width: w,
    height: h,
    style: { width: `${w}px`, height: `${h}px` },
  })
}

/** 文本节点以节点记录的宽高为准，避免 markdown 预览异步测量把卡片撑歪 */
function textStageTarget() {
  const node = findNode(props.id)
  const w = Number(props.dimensions?.width) || Number(node?.width) || stagePreset.value.w
  const h = Number(props.dimensions?.height) || Number(node?.height) || stagePreset.value.h
  return {
    w: w > 0 ? w : stagePreset.value.w,
    h: h > 0 ? h : stagePreset.value.h,
  }
}

/** 用户拖过右下角之后，不再把卡片收回默认高度 */
let textUserSized = false
/** 刚打开画布时的校正不标脏，避免两个标签页互相保存 */
let textFitReady = false

/**
 * 反推结果曾经按字数把卡片拉到很高，文字会溢出盖住连着的图片。
 * 高度如果还是那次自动拉高的值，就收回来，多出来的文字在卡片里滚动。
 */
function containTextCard(persist: boolean) {
  if (!isText.value || resizing.value || textUserSized || isWrite.value)
    return
  const content = props.data.content?.trim() || ''
  if (!content)
    return
  const box = textStageTarget()
  const estimated = textCardHeight(content, box.w, props.data.fontSize || 16)
  const cap = Math.max(stagePreset.value.h, 320)
  if (box.h <= cap + 2 || Math.abs(box.h - estimated) > 24)
    return
  applyStageSize(box.w, cap)
  nextTick(() => updateNodeInternals([props.id]))
  if (persist)
    canvasChange?.change()
}

function syncTextStageSize() {
  if (!isText.value || resizing.value)
    return
  const next = textStageTarget()
  if (canvasMediaSizeClose(next, stageBox))
    return
  applyStageSize(next.w, next.h)
  nextTick(() => updateNodeInternals([props.id]))
}

// 打开画布时已有的图片/视频按自身比例适配只是显示层面的校正，不标脏：
// 否则什么都没改也会弹未保存、触发自动保存，两个标签页开同一画布还会互相冲突。
// 换了新素材（生成 / 替换）后的适配才需要保存。
const initialImageSrc = imageSrc.value
const initialVideoSrc = videoSrc.value
/** 视频元数据里的真实像素。有它就以成片为准，不用 params.ratio 猜比例。 */
const videoMeasured = ref<{ width: number, height: number } | null>(null)

function fitStageToMedia(width: number, height: number, dirty: boolean, label = true) {
  if (resizing.value || !width || !height)
    return
  if (label)
    mediaPx.value = `${Math.round(width)} × ${Math.round(height)}`
  const next = canvasFitMediaSize(width, height)
  if (canvasMediaSizeClose(next, stageBox))
    return
  applyStageSize(next.w, next.h)
  nextTick(() => updateNodeInternals([props.id]))
  if (dirty)
    canvasChange?.change()
}

function fitImageNode(img: { naturalWidth: number, naturalHeight: number }) {
  if (!isImage.value)
    return
  fitStageToMedia(img.naturalWidth, img.naturalHeight, imageSrc.value !== initialImageSrc)
}

function onImageError() {
  if (imageThumbBroken.value || imageDisplaySrc.value === imageSrc.value)
    return
  imageThumbBroken.value = true
}

function videoRatioPixels() {
  const ratio = typeof props.data.params?.ratio === 'string' ? props.data.params.ratio.trim() : ''
  const matched = ratio.match(/^(\d+(?:\.\d+)?)\s*[:：]\s*(\d+(?:\.\d+)?)$/)
  if (!matched)
    return null
  const width = Number(matched[1])
  const height = Number(matched[2])
  if (!width || !height)
    return null
  return { width, height }
}

/** 卡片比例：裁切框优先，其次成片像素，最后才用生成参数里的比例。 */
function videoDisplayPixels(measured?: { width: number, height: number } | null) {
  const crop = props.data.cropRect
  if (crop?.width && crop?.height)
    return { width: crop.width, height: crop.height, label: true }
  const pixels = measured?.width && measured.height ? measured : null
  if (pixels)
    return { width: pixels.width, height: pixels.height, label: true }
  const ratio = videoRatioPixels()
  if (!ratio)
    return null
  return { width: ratio.width, height: ratio.height, label: false }
}

/** 还没出片时按已选比例占位。全景固定 2:1，其它没选过就用 16:9。 */
function blankMediaBox() {
  if (isPanorama.value)
    return canvasRatioSize('2:1')
  const size = typeof props.data.params?.size === 'string' ? props.data.params.size : ''
  const matched = size.toLowerCase().match(/^(\d+)x(\d+)$/)
  if (matched)
    return canvasFitMediaSize(Number(matched[1]), Number(matched[2]))
  const ratio = typeof props.data.params?.ratio === 'string' ? props.data.params.ratio : ''
  return canvasRatioSize(ratio || '16:9')
}

function fitBlankMedia() {
  const next = blankMediaBox()
  if (canvasMediaSizeClose(next, stageBox))
    return
  applyStageSize(next.w, next.h)
  nextTick(() => updateNodeInternals([props.id]))
}

/** 图片和视频的卡片只跟成片像素或所选比例走，不用节点上存的旧宽高 */
function usesMediaRatio() {
  return (isImage.value || props.data.kind === 'video') && !isFramePull.value
}

function syncMediaCard() {
  if (!usesMediaRatio())
    return
  if (isImage.value) {
    const img = mediaRef.value
    if (imageSrc.value && img?.complete && img.naturalWidth) {
      fitImageNode(img)
      return
    }
    fitBlankMedia()
    return
  }
  fitVideoNode()
}

function fitVideoNode(measured?: { width: number, height: number } | null) {
  if (props.data.kind !== 'video' || isFramePull.value)
    return
  const size = videoDisplayPixels(measured)
  if (!size) {
    if (!videoSrc.value)
      fitBlankMedia()
    return
  }
  const dirty = Boolean(videoSrc.value) && videoSrc.value !== initialVideoSrc
  fitStageToMedia(size.width, size.height, dirty, Boolean(videoSrc.value) && size.label)
}

function onVideoMeta(size: { width: number, height: number }) {
  if (!size.width || !size.height)
    return
  videoMeasured.value = size
  fitVideoNode(size)
}

function onMediaLoad(event: Event) {
  fitImageNode(event.target as HTMLImageElement)
}

function onResizeStart(event: PointerEvent) {
  if (!isText.value || writeFrozen.value)
    return
  event.preventDefault()
  event.stopPropagation()
  resizing.value = true
  const startX = event.clientX
  const startY = event.clientY
  const startW = stageBox.w
  const startH = stageBox.h
  const el = event.currentTarget as HTMLElement
  el.setPointerCapture(event.pointerId)

  function onMove(move: PointerEvent) {
    const z = readZoom()
    const w = Math.max(stagePreset.value.minW, startW + (move.clientX - startX) / z)
    const h = Math.max(stagePreset.value.minH, startH + (move.clientY - startY) / z)
    applyStageSize(w, h, false)
  }

  function onUp() {
    resizing.value = false
    textUserSized = true
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', onUp)
    el.removeEventListener('pointercancel', onUp)
    applyStageSize(stageBox.w, stageBox.h)
    updateNodeInternals([props.id])
    canvasChange?.commit()
  }
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
}

function onStageDblClick(event: MouseEvent) {
  if (isDirector.value) {
    event.preventDefault()
    event.stopPropagation()
    canvasDirectorOpenId.value = props.id
    return
  }
  if (!isText.value || legacyShots.value)
    return
  // 跟练中画布只读：文本节点是跟练的教具（角色设定 / 分镜脚本），双击进编辑态就是能改画布内容。
  // 提前 return 且不吞事件：冒泡到 Workspace 的 onNodeDblClick，由它弹「跟练中画布是只读的」提示。
  if (practiceSession.value.active)
    return
  if (nodeLocked.value)
    return
  event.preventDefault()
  event.stopPropagation()
  updateNodeData(props.id, { mode: 'write' })
}

function onUploadClick(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  if (nodeUploading.value || writeFrozen.value)
    return
  canvasNodeUploadId.value = props.id
}

watch(isWrite, async (on) => {
  if (!on) {
    containTextCard(true)
    return
  }
  // 进入编辑时再对齐一次尺寸：预览态下 markdown 测量常把卡片撑偏，双击后才「恢复正常」
  syncTextStageSize()
  await nextTick()
  textRef.value?.focus()
})

watch(() => props.selected, (on) => {
  if (!on && isText.value && props.data.mode === 'write')
    updateNodeData(props.id, { mode: 'idle' })
})

watch(
  () => [props.dimensions?.width, props.dimensions?.height, props.data.kind, props.data.content, props.data.fontSize, audioSrc.value, isFramePull.value] as const,
  ([width, height, , content, fontSize], prev) => {
    if (!isStage.value || resizing.value)
      return
    if (isText.value) {
      if (prev && (content !== prev[3] || fontSize !== prev[4]))
        textUserSized = false
      syncTextStageSize()
      containTextCard(textFitReady)
      return
    }
    if (usesMediaRatio())
      return
    if (width)
      stageBox.w = width
    if (height)
      stageBox.h = height
    // 音轨节点有内容时压到紧凑尺寸
    if (props.data.kind === 'audio' && audioSrc.value) {
      const compact = canvasStageSize('audio') || { w: 280, h: 118 }
      const nextW = Math.max(compact.w, Math.min(stageBox.w || compact.w, 300))
      const nextH = compact.h
      if (!canvasMediaSizeClose({ w: nextW, h: nextH }, stageBox)) {
        applyStageSize(nextW, nextH)
        nextTick(() => updateNodeInternals([props.id]))
      }
    }
    if (isFramePull.value) {
      const next = FRAME_PULL_STAGE_SIZE
      if (!canvasMediaSizeClose(next, stageBox)) {
        applyStageSize(next.w, next.h)
        nextTick(() => updateNodeInternals([props.id]))
      }
    }
  },
  { immediate: true },
)

watch(
  () => props.data.cropRect,
  (rect) => {
    if (rect?.width && rect?.height)
      mediaPx.value = `${Math.round(rect.width)} × ${Math.round(rect.height)}`
    if (props.data.kind === 'video')
      fitVideoNode(videoMeasured.value)
  },
  { immediate: true },
)

watch(imageSrc, async (src) => {
  if (!src) {
    mediaPx.value = ''
    imagePreviewOpen.value = false
    if (!isImage.value || resizing.value)
      return
    fitBlankMedia()
    return
  }
  await nextTick()
  const img = mediaRef.value
  if (img?.complete && img.naturalWidth)
    fitImageNode(img)
})

watch(videoSrc, (src) => {
  if (props.data.kind !== 'video' || isFramePull.value)
    return
  videoMeasured.value = null
  if (!src) {
    mediaPx.value = ''
    fitBlankMedia()
    return
  }
  fitVideoNode()
})

watch(
  () => [
    typeof props.data.params?.ratio === 'string' ? props.data.params.ratio : '',
    typeof props.data.params?.size === 'string' ? props.data.params.size : '',
  ],
  () => {
    if (isImage.value && !imageSrc.value) {
      fitBlankMedia()
      return
    }
    if (props.data.kind === 'video' && !videoMeasured.value)
      fitVideoNode()
  },
)

onMounted(() => {
  if (!isStage.value)
    return
  if (isText.value) {
    syncTextStageSize()
    containTextCard(false)
    textFitReady = true
    nextTick(() => updateNodeInternals([props.id]))
    return
  }
  if (usesMediaRatio()) {
    syncMediaCard()
    return
  }
  const w = props.dimensions?.width || stagePreset.value.w
  const h = props.dimensions?.height || stagePreset.value.h
  stageBox.w = w
  stageBox.h = h
  if (!props.dimensions?.width || !props.dimensions?.height)
    applyStageSize(w, h)
})
</script>

<template>
  <div
    class="cnode"
    :data-cite-name="isStage ? tagText : (data.title?.trim() || data.label)"
    :class="{
      'is-on': selected,
      'is-stage': isStage,
      'is-text': isText,
      'is-image': isImage,
      'is-panorama': isPanorama,
      'is-video': data.kind === 'video',
      'is-depth': isDepthExtract,
      'is-audio': data.kind === 'audio',
      'is-storyboard': isStoryboard,
      'is-director': data.kind === 'director',
      'is-write': isWrite,
      'has-prompt': hasContent,
      'is-blank': isBlank,
      'is-hd': isHd,
      'is-retake': isRetake,
      'is-frame': isFramePull,
      'is-flip-ghost': canvasFlipNodeId === id,
      'is-mark-able': markAble,
      'has-note': commentCount,
    }"
    :style="stageSize ?? undefined"
  >
    <button
      v-if="commentCount"
      type="button"
      class="cnode__note"
      :class="{ 'is-on': commentOn }"
      :aria-label="t('{n} 条批注', { n: commentCount })"
      @pointerdown.stop
      @click.stop="openNodeComment"
    >
      <UIcon name="i-lucide-message-square" class="size-3" />
      {{ commentCount }}
    </button>
    <p v-if="isStage && !isFramePull" class="cnode__tag" :style="{ color: tagColor }">
      <span
        class="cnode__tag-name nodrag nopan nowheel"
        :class="{ 'is-editing': titleEditing }"
        :title="titleEditing ? undefined : tagText + ' · ' + t('canvas.shared.dblClickRename')"
        @pointerdown.stop
        @click.stop
        @dblclick.stop.prevent="startTitleEdit"
      >
        <UIcon :name="tagIcon" class="size-3.5" />
        <input
          v-if="titleEditing"
          ref="titleInput"
          v-model="titleDraft"
          class="cnode__title-input"
          :maxlength="TITLE_MAX"
          :aria-label="t('名称')"
          @pointerdown.stop
          @dblclick.stop
          @keydown.enter.prevent="commitTitle"
          @keydown.esc.stop.prevent="cancelTitleEdit"
          @blur="commitTitle"
        >
        <span v-else class="truncate">{{ tagText }}</span>
        <small v-if="mediaInfo?.node_version && !titleEditing" class="shrink-0 text-xs">{{ versionTag(mediaInfo.node_version) }}</small>
      </span>
      <button
        v-if="selected && !titleEditing && !writeFrozen && data.title && mediaNames?.canSync(data.assetId) && mediaInfo?.name !== data.title"
        type="button" class="nodrag nopan pointer-events-auto inline-flex shrink-0 cursor-pointer items-center"
        :disabled="syncing" :title="t('canvas.naming.sync')" :aria-label="t('canvas.naming.sync')"
        @pointerdown.stop @click.stop="syncUploadName"
      ><UIcon name="i-lucide-cloud-upload" class="size-4" /></button>
      <span v-if="data.kind === 'video' && data.videoMode === 'talking'" class="cnode__tag-talking">
        <UIcon name="i-lucide-mic" class="size-3" />
        {{ t('口播') }}
      </span>
      <span v-if="data.practiceShowcase" class="cnode__tag-practice">
        <UIcon name="i-lucide-graduation-cap" class="size-3" />
        {{ t('跟练成片') }}
      </span>
      <span v-if="nodeLocked" class="cnode__tag-lock" :title="t('canvas.lock.hint')">
        <UIcon name="i-lucide-lock" class="size-3" />
      </span>
      <span v-if="data.previewControl" class="cnode__tag-control" :title="t('canvas.director.preview.controlTag')">
        {{ t('控制图') }}
      </span>
      <span v-if="data.matrix" class="cnode__tag-matrix" :title="t('一稿多版')">
        <UIcon name="i-lucide-layout-grid" class="size-3" />
        {{ matrixTag }}
      </span>
      <span v-if="mediaPx || depthSizeLabel" class="cnode__tag-size">{{ mediaPx || depthSizeLabel }}</span>
    </p>

    <!-- 左侧只接进来的线，不画出加号，也不能从这里往外拖 -->
    <Handle
      id="in"
      type="target"
      :position="Position.Left"
      :connectable="true"
      :connectable-start="false"
      :connectable-end="true"
    />

    <template v-if="isStage">
      <div class="cnode__stage" :style="stageTone" @dblclick="onStageDblClick">
        <CanvasTimeline
          v-if="data.kind === 'timeline'"
          :id="id"
          :label="tagText"
          :clips="data.editClips || []"
          :layers="data.editLayers || []"
        />
        <textarea
          v-else-if="isWrite"
          ref="textRef"
          class="cnode__editor nodrag nowheel"
          :value="data.content"
          :style="textStyle"
          :placeholder="t('输入文本内容')"
          @input="onPrompt"
          @pointerdown.stop
          @dblclick.stop
        />
        <div v-else-if="legacyShots" class="cnode__preview nowheel" :style="textStyle">
          <p v-for="(shot, i) in legacyShots" :key="i" class="mb-2">
            <strong>{{ shot.start }}–{{ shot.end }}s</strong> {{ shot.text }}
          </p>
          <span v-if="!legacyShots.length">{{ t('拉片没有得到分镜，请重试') }}</span>
        </div>
        <ClientOnly v-else-if="isText && hasContent">
          <v-md-preview
            class="cnode__preview is-rich nowheel"
            :style="textStyle"
            :text="data.content"
          />
          <template #fallback>
            <div class="cnode__preview nowheel" :style="textStyle">{{ data.content }}</div>
          </template>
        </ClientOnly>
        <img
          v-else-if="imageDisplaySrc"
          ref="mediaRef"
          class="cnode__media"
          :src="imageDisplaySrc"
          alt=""
          loading="lazy"
          decoding="async"
          draggable="false"
          @load="onMediaLoad"
          @error="onImageError"
        >
        <CanvasFramePanel
          v-else-if="isFramePull"
          :src="videoSrc || resolveMediaUrl(data.content || '')"
          :params="data.frameParams"
          :submitting="taskBusy"
          @update:params="onFrameParamsUpdate"
          @submit="onFrameSubmit"
        />
        <CanvasVideoPlayer
          v-else-if="videoSrc"
          :src="videoSrc"
          :poster-src="videoSrc === '/images/tutorial/clip.mp4' ? '/images/tutorial/frame.jpg' : undefined"
          :crop="videoPlayerCrop(data)"
          :muted-forced="isSilent"
          @meta="onVideoMeta"
        />
        <CanvasAudioPlayer
          v-else-if="audioSrc"
          :src="audioSrc"
        />
        <div
          v-else-if="isStoryboard"
          class="cnode__shots nowheel"
        >
          <div v-for="(shot, index) in storyboardShots" :key="shot.id" class="cnode__shot">
            <span>{{ t('镜头') }} {{ index + 1 }}</span>
            <input
              class="nodrag"
              type="number"
              min="1"
              max="15"
              :value="shot.seconds"
              :disabled="writeFrozen"
              :aria-label="t('秒数')"
              @pointerdown.stop
              @wheel="holdNumberWheel"
              @change="onStoryboardSeconds(index, $event)"
            >
            <button
              type="button"
              class="nodrag nopan"
              :disabled="writeFrozen || storyboardShots.length <= 1"
              :aria-label="t('删除这一镜')"
              @pointerdown.stop
              @click.stop="onStoryboardRemove(index)"
            >
              <UIcon name="i-lucide-x" class="size-3.5" />
            </button>
            <textarea
              class="nodrag nowheel"
              :value="shot.prompt"
              :placeholder="t('这一镜的提示词')"
              :disabled="writeFrozen"
              @pointerdown.stop
              @input="onStoryboardPrompt(index, $event)"
            />
          </div>
          <div class="cnode__shot-actions nodrag">
            <button
              type="button"
              class="nodrag nopan"
              :disabled="writeFrozen || storyboardShots.length >= STORYBOARD_MAX"
              @click.stop="onStoryboardAdd"
            >
              {{ t('加一镜') }}
            </button>
            <button
              type="button"
              class="nodrag nopan is-primary"
              :disabled="writeFrozen || !storyboardReady || storyboardSplit"
              @click.stop="onStoryboardExpand"
            >
              {{ storyboardSplit ? t('已拆成视频') : t('拆成视频') }}
            </button>
          </div>
        </div>
        <template v-else>
          <span v-if="isImageHd && !taskBusy" class="cnode__hd-hint">
            {{ t('canvas.node.hdHint') }}
          </span>
          <span v-else-if="isHd && !taskBusy" class="cnode__hd-hint">
            {{ t('配置参数生成高清视频') }}
          </span>
          <div v-else-if="isMediaCard && nodeUploading && !taskBusy" class="cnode__uploading nodrag nopan nowheel">
            <UIcon name="i-lucide-loader-circle" class="size-7 animate-spin" />
            <span>{{ t('上传中…') }}</span>
          </div>
          <template v-else-if="!isDepthExtract && !taskBusy">
            <span class="cnode__glyph" :class="{ 'is-media': isMediaCard }">
              <UIcon :name="canvasNodeIcon(data.kind)" :class="isMediaCard ? 'size-10' : 'size-12'" />
            </span>
            <button
              v-if="isDirector"
              type="button"
              class="cnode__upload nodrag nopan nowheel"
              @pointerdown.stop
              @click.stop="onOpenDirector"
              @dblclick.stop
            >
              <UIcon name="i-lucide-clapperboard" class="size-3.5" />
              {{ t('打开导演台') }}
            </button>
            <button
              v-else-if="data.remakeLocal && !data.content && !practiceLocked"
              type="button" class="cnode__upload nodrag nopan nowheel" :disabled="writeFrozen"
              @pointerdown.stop @dblclick.stop @click.stop="remake?.relink(id)"
            >
              <UIcon name="i-lucide-link" class="size-3.5" />
              {{ t('home.hero.remakeRelink') }}
            </button>
            <button
              v-else-if="isMediaCard && !practiceLocked"
              type="button"
              class="cnode__upload nodrag nopan nowheel"
              :disabled="nodeUploading || writeFrozen"
              :aria-label="nodeLocked ? t('canvas.lock.lock') : undefined"
              @pointerdown.stop
              @click.stop="onUploadClick"
              @dblclick.stop
            >
              <UIcon
                :name="nodeUploading ? 'i-lucide-loader-circle' : 'i-lucide-upload'"
                class="size-3.5"
                :class="{ 'animate-spin': nodeUploading }"
              />
              {{ nodeUploading ? t('上传中…') : t('上传') }}
            </button>
            <span v-if="isText" class="cnode__hint">{{ t('双击编辑') }}</span>
          </template>
        </template>
        <img
          v-if="markInkSrc"
          class="cnode__mark-ink"
          :src="markInkSrc"
          alt=""
          draggable="false"
        >
        <span v-if="analyzing" class="cnode__analysis" role="status">
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
          {{ t('home.hero.remakeAnalyzing') }}
        </span>
        <button
          v-else-if="remake && (reviewedShots || (videoSrc && data.remakeOptions)) && !markPickOn"
          type="button" class="cnode__analysis nodrag nopan nowheel" :disabled="writeFrozen"
          @pointerdown.stop @dblclick.stop @click.stop="remake.open(id)"
        >
          <UIcon name="i-lucide-clapperboard" class="size-3.5" />
          {{ reviewedShots ? t('home.hero.remakeReview', { n: reviewedShots }) : t('home.hero.remake') }}
          <UIcon name="i-lucide-chevron-right" class="size-3" />
        </button>
        <span v-if="isRetake && data.retakeParams?.sourceLabel && videoSrc" class="cnode__src-chip">
          <UIcon name="i-lucide-film" class="size-3" />
          {{ data.retakeParams.sourceLabel }}<template v-if="retakeSpanLabel"> · {{ retakeSpanLabel }}</template>
        </span>
        <button
          v-if="isDirector && imageSrc"
          type="button"
          class="cnode__upload nodrag nopan nowheel"
          @pointerdown.stop
          @click.stop="onOpenDirector"
          @dblclick.stop
        >
          <UIcon name="i-lucide-clapperboard" class="size-3.5" />
          {{ t('打开导演台') }}
        </button>
        <div
          v-if="isImage && imageSrc && !markPickOn"
          class="cnode-player__tools nodrag nopan nowheel"
        >
          <button
            type="button"
            class="cnode-player__full"
            :disabled="writeFrozen"
            :aria-label="practiceLocked ? t('跟练中画布是只读的：先退出跟练再编辑') : (nodeLocked ? t('canvas.lock.lock') : t('替换图片'))"
            @pointerdown.stop
            @pointerup.stop
            @click.stop="onUploadClick"
            @dblclick.stop
          >
            <UIcon name="i-lucide-upload" class="size-4" />
            <span class="canvas-tip canvas-tip--down">{{ t('替换图片') }}</span>
          </button>
          <button
            type="button"
            class="cnode-player__full"
            :aria-label="t('查看大图')"
            @pointerdown.stop
            @pointerup.stop
            @click.stop="imagePreviewOpen = true"
            @dblclick.stop
          >
            <UIcon name="i-lucide-maximize-2" class="size-4" />
            <span class="canvas-tip canvas-tip--down">{{ t('查看大图') }}</span>
          </button>
        </div>
        <div
          v-else-if="!remakePreview && ((data.kind === 'video' && videoSrc) || (data.kind === 'audio' && audioSrc)) && !markPickOn"
          class="cnode-player__tools nodrag nopan nowheel"
        >
          <button
            type="button"
            class="cnode-player__full"
            :disabled="writeFrozen"
            :aria-label="practiceLocked ? t('跟练中画布是只读的：先退出跟练再编辑') : (nodeLocked ? t('canvas.lock.lock') : t(data.kind === 'video' ? '替换视频' : '替换音频'))"
            @pointerdown.stop
            @pointerup.stop
            @click.stop="onUploadClick"
            @dblclick.stop
          >
            <UIcon name="i-lucide-upload" class="size-4" />
            <span class="canvas-tip canvas-tip--down">{{ t(data.kind === 'video' ? '替换视频' : '替换音频') }}</span>
          </button>
        </div>
        <button
          v-if="markAble"
          type="button"
          class="cnode__mark-hit nodrag nopan nowheel"
          :aria-label="t('选择局部元素')"
          @pointerdown.stop="onMarkPointerDown"
        />
        <span v-if="markAnalyzing" class="cnode__mark-busy">
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
          {{ t('分析中…') }}
        </span>
        <div
          v-if="markDraft"
          class="cnode__mark-box is-draft nodrag nopan nowheel"
          :style="markBoxStyle(markDraft)"
        />
        <div
          v-for="item in markBoxes"
          :key="item.id"
          class="cnode__mark-box nodrag nopan nowheel"
          :style="markBoxStyle(item.box)"
        >
          <div class="cnode__mark-tag-wrap">
            <span class="cnode__mark-tag">
              <UIcon name="i-lucide-sparkles" class="size-3.5" />
              {{ item.name }}
            </span>
          </div>
        </div>
        <CanvasMediaPreview
          :open="imagePreviewOpen"
          :src="imageSrc"
          kind="image"
          @close="imagePreviewOpen = false"
        />
        <div v-if="taskBusy && !isFramePull" class="cnode__generating nodrag nopan nowheel" :class="{ 'is-cover': generatingCover }">
          <UIcon name="i-lucide-loader-circle" class="size-7 animate-spin" />
          <span>{{ generatingLabel }}</span>
          <button
            v-if="canCancelTask"
            type="button"
            class="cnode__generating-cancel nodrag nopan"
            @pointerdown.stop
            @click="onCancelTask"
          >
            {{ t('取消') }}
          </button>
        </div>
        <span v-else-if="taskFailed" class="cnode__task is-error" :title="data.taskError">
          <UIcon name="i-lucide-circle-alert" class="size-3.5" />
          {{ retryBlock ? t(retryBlock) : data.taskError || t('生成失败') }}
          <button
            v-if="canRetryTask"
            type="button"
            class="cnode__task-cancel nodrag nopan"
            :title="t('重试')"
            :aria-label="t('重试')"
            @pointerdown.stop
            @click="onRetryTask"
          >
            <UIcon name="i-lucide-refresh-cw" class="size-3" />
          </button>
        </span>
        <span v-else-if="staleReason" class="cnode__task is-stale" :title="staleTitle">
          <UIcon name="i-lucide-history" class="size-3.5" />
          {{ t('canvas.node.inputsChanged') }}
          <button
            v-if="!writeFrozen"
            type="button"
            class="cnode__task-cancel nodrag nopan"
            :title="t('按当前输入重跑')"
            :aria-label="t('按当前输入重跑')"
            @pointerdown.stop
            @click="onRerunStale"
          >
            <UIcon name="i-lucide-refresh-cw" class="size-3" />
          </button>
        </span>
        <button
          v-if="isText && !writeFrozen"
          type="button"
          class="cnode__resize nodrag nopan nowheel"
          :aria-label="t('调整大小')"
          @pointerdown.stop="onResizeStart"
          @click.stop
          @dblclick.stop
        />
      </div>
    </template>

    <template v-else>
      <header class="cnode__head">
        <span class="cnode__icon">
          <UIcon :name="canvasNodeIcon(data.kind)" class="size-3.5" />
        </span>
        <strong
          class="nodrag nopan nowheel"
          :title="titleEditing ? undefined : t('canvas.shared.dblClickRename')"
          @pointerdown.stop
          @click.stop
          @dblclick.stop.prevent="startTitleEdit"
        >
          <input
            v-if="titleEditing"
            ref="titleInput"
            v-model="titleDraft"
            class="cnode__title-input"
            :maxlength="TITLE_MAX"
            :aria-label="t('名称')"
            @pointerdown.stop
            @dblclick.stop
            @keydown.enter.prevent="commitTitle"
            @keydown.esc.stop.prevent="cancelTitleEdit"
            @blur="commitTitle"
          >
          <template v-else>{{ data.title?.trim() || data.label }}</template>
        </strong>
      </header>
      <div class="cnode__body">
        <span class="cnode__mark">
          <UIcon :name="canvasNodeIcon(data.kind)" class="size-5" />
        </span>
      </div>
    </template>

    <Handle
      id="out"
      type="source"
      :position="Position.Right"
      :connectable="true"
    >
      <span class="cnode__port">
        <UIcon name="i-lucide-plus" class="size-3.5" />
      </span>
    </Handle>

  </div>
</template>
