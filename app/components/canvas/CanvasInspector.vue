<script setup lang="ts">
import { tokenRateLabel } from '~/utils/model-price'
import { useVueFlow } from '@vue-flow/core'
import preferenceApi from '~/api/preference'
import subjectApi from '~/api/subject'
import { subjectRefs } from '~/utils/subject-canvas'
import taskApi from '~/api/task'
import CanvasSubjectPicker from '~/components/canvas/CanvasSubjectPicker.vue'
import CanvasNodeCandidates from '~/components/canvas/CanvasNodeCandidates.vue'
import type { GenerationModel, GenerationModelDetail, GeneratePayload, NodeCandidate, Subject } from '~/types/creative'
import { modelKeepInfo } from '~/utils/canvas-reroll'
import { effectiveUnitPrice, modelFreeCovers, freeQuotaLabel, estimateAudioPoints, estimateImagePoints, estimateSecondDuration, estimateTaskPoints, isGenerationModel, modelPromoDisplay, priceFactorOf, smartDurationSeconds, withStyleRefs } from '~/utils/model-price'
import { canvasAudioFields, canvasFieldParams, canvasImageSpec, isPanoramaSizeText, resolveCanvasImageSize, validCustomSize } from '~/utils/canvas-image-spec'
import { canvasVideoExtraFields, canvasVideoSpec, resolveCanvasVideoSelection, videoDurationValues } from '~/utils/canvas-video-spec'
import CanvasImageSize from './CanvasImageSize.vue'
import { nodeRatio } from '~/utils/canvas-node-params'
import { canvasModeLimitText, canvasRefSupport, canvasThumbIssue, canvasVideoModes, canvasVideoSelection, videoReferenceIssue, type CanvasRefRole } from '~/utils/canvas-reference-support'
import { useCanvasReferenceImages } from '~/composables/useCanvasReferenceImages'
import { capturePresetParams, deleteModelPreset, normalizePresetName, parseModelPresets, presetsForModel, upsertModelPreset, type CanvasModelPreset } from '~/utils/canvas-model-presets'
import { prettyModelSlug, shortModelName } from '~/utils/model-name'
import { fetchLobeInlineSvg } from '~/utils/lobe-icon'
import { resolveCatalogModel } from '~/utils/canvas-catalog-model'
import { hasVideoReference } from '~/utils/canvas-viral'
import { canvasFrameThumbs } from '~/utils/canvas-refs'
import CanvasPromptInput from '~/components/canvas/CanvasPromptInput.vue'
import StudioSelect from '~/components/studio/StudioSelect.vue'
import type { RefCandidate } from '~/utils/canvas-autolink'
import { clearSlashQuery, filterSlashItems, moveSlashIndex, slashQueryAt } from '~/utils/canvas-slash'
import { resolveMediaUrl } from '~/utils/media'
import { ossImageDisplayUrl, ossVideoSnapshotUrl } from '~/utils/canvas-video-frame'
import { useToast } from '#imports'
import type { TalkingData } from '~/utils/canvas-talking'
import { buildTalkingPrompt, hasNativeAudio, normalizeTalkingData, TALKING_FRAMINGS, TALKING_PRESET, TALKING_SCRIPT_MAX, TALKING_TONES, talkingDuration, talkingFramingLabel, talkingToneLabel } from '~/utils/canvas-talking'
import {
  AUDIO_KINDS,
  AUDIO_MOODS,
  applyAudioMoodPrompt,
  audioUsesVoice,
  buildAudioPrompt,
  parseAudioKind,
  parseAudioMood,
  type AudioKind,
} from '~/utils/canvas-audio'
const { t } = useI18n()
const toast = useToast()

/** GET /generation/models 的结果，跨实例共享，只拉一次 */
const generationModels = useState<GenerationModel[]>('generation-models', () => [])
const generationModelsLoaded = useState('generation-models-loaded', () => false)
const { isMember } = useWallet()
const { load: loadModelDetail, peek: peekModelDetail } = useGenerationModelDetail()

async function loadGenerationModels() {
  if (generationModelsLoaded.value)
    return
  generationModelsLoaded.value = true
  const res = await taskApi.models()
  if (res?.success && Array.isArray(res.data))
    generationModels.value = res.data
}

function taskTypeOf(kind: string) {
  if (kind === 'director')
    return 'video'
  // 全景走图片生成，尺寸由当前模型能出的 2:1 决定
  if (kind === 'panorama')
    return 'image'
  return kind
}

const LAST_MODEL_KEY = 'easytv-canvas-last-model'
const lastModelByType = useState<Record<string, string>>('canvas-last-model', () => ({}))

function readLastModels() {
  if (Object.keys(lastModelByType.value).length)
    return lastModelByType.value
  if (typeof localStorage === 'undefined')
    return lastModelByType.value
  try {
    const raw = JSON.parse(localStorage.getItem(LAST_MODEL_KEY) || '{}') as Record<string, string>
    if (raw && typeof raw === 'object')
      lastModelByType.value = raw
  }
  catch {
    // 忽略坏数据
  }
  return lastModelByType.value
}

function rememberModel(kind: string, id: string) {
  if (!id)
    return
  lastModelByType.value = { ...readLastModels(), [taskTypeOf(kind)]: id }
  try {
    localStorage.setItem(LAST_MODEL_KEY, JSON.stringify(lastModelByType.value))
  }
  catch {
    // 忽略
  }
}

const IMAGE_CHIPS = [
  { key: 'mark', label: t('标记'), icon: 'i-lucide-scan-search' },
  { key: 'stylelib', label: t('风格库'), icon: 'i-lucide-palette' },
  { key: 'grid', label: t('宫格'), icon: 'i-lucide-layout-grid' },
  { key: 'lens', label: t('镜头'), icon: 'i-lucide-aperture' },
  { key: 'optimize', label: t('优化'), icon: 'i-lucide-sparkles' },
] as const

const VIDEO_CHIPS = [
  { key: 'mark', label: t('标记'), icon: 'i-lucide-scan-search' },
  { key: 'cast', label: t('角色素材'), icon: 'i-lucide-user-round' },
  { key: 'stylelib', label: t('风格库'), icon: 'i-lucide-palette' },
  { key: 'cam', label: t('运镜'), icon: 'i-lucide-video' },
  { key: 'lens', label: t('镜头'), icon: 'i-lucide-aperture' },
] as const

const AUDIO_CHIPS = [
  { key: 'voice', label: t('音色'), icon: 'i-lucide-audio-lines' },
] as const

const DIRECTOR_CHIPS = [
  { key: 'cast', label: t('角色'), icon: 'i-lucide-user-round' },
  { key: 'set', label: t('场景'), icon: 'i-lucide-box' },
  { key: 'lens', label: t('镜头'), icon: 'i-lucide-aperture' },
] as const

const VIDEO_MODES = [
  { id: 't2v', label: t('canvas.shared.textToVideo'), icon: 'i-lucide-type' },
  { id: 'i2v', label: t('canvas.inspector.imageToVideo'), icon: 'i-lucide-image' },
  { id: 'fl2v', label: t('首尾帧'), icon: 'i-lucide-gallery-horizontal-end' },
  { id: 'imageRef', label: t('canvas.inspector.imageRef'), icon: 'i-lucide-image' },
  { id: 'reference', label: t('全能参考'), icon: 'i-lucide-images' },
  { id: 'extend', label: t('canvas.inspector.videoExtend'), icon: 'i-lucide-clapperboard' },
  { id: 'talking', label: t('口播'), icon: 'i-lucide-mic' },
] as const
type VideoModeId = (typeof VIDEO_MODES)[number]['id']

function normalizeVideoMode(mode: unknown): VideoModeId {
  const value = String(mode || 'reference')
  return VIDEO_MODES.some(item => item.id === value) ? value as VideoModeId : 'reference'
}
const EXTRA_THUMB_KEYS = new Set(['style', 'cast', 'set', 'voice'])

const COUNT_ITEMS = [1, 2, 4] as const

function ratioBox(ratio: string) {
  const [rawW, rawH] = ratio.split(':')
  const aw = Number(rawW)
  const ah = Number(rawH)
  if (!Number.isFinite(aw) || !Number.isFinite(ah) || aw <= 0 || ah <= 0)
    return { width: '14px', height: '14px' }
  const w = Math.max(1, aw)
  const h = Math.max(1, ah)
  const scale = Math.min(22 / w, 14 / h)
  return {
    width: `${Math.max(6, Math.round(w * scale))}px`,
    height: `${Math.max(6, Math.round(h * scale))}px`,
  }
}

const UNIT_LABEL: Record<string, string> = { second: '秒', image: '张', call: '次', million_chars: 'canvas.media.millionChars', million_seconds: 'canvas.media.millionSeconds' }

type ModelOption = {
  id: string
  name: string
  desc: string
  /** Lobe 图标名；列表没有时用详情 / 供应商图标，再没有就用名字首字母 */
  icon?: string
  /** 促销中：促销价 / 划线原价 / 标签（会员按会员价对比） */
  promo?: { price: number, origin: number, label: string, unit: string }
  vendorInfo?: string
  /** 近 7 天失败偏多（API.md 37）：名字后带「近期失败多」小标 */
  warn?: boolean
  failRate?: number
  /** 近 30 天留用率（API.md 39.4）：样本够才有，下拉里多一行小字 */
  keep?: { rate: number, pulls: number }
}

function modelIconName(item: { icon?: string } | null | undefined, detail?: GenerationModelDetail | null) {
  return String(item?.icon || detail?.icon || detail?.vendor?.icon || '').trim()
}

function warmModelIcons(rows: readonly { icon?: string }[]) {
  for (const row of rows) {
    const icon = String(row.icon || '').trim()
    if (icon)
      void fetchLobeInlineSvg(icon)
  }
}

function apiModelsFor(kind: string, only?: (item: GenerationModel) => boolean): ModelOption[] {
  const type = taskTypeOf(kind)
  return generationModels.value
    .filter(item => item.type === type && isGenerationModel(item) && (!only || only(item)))
    .map((item) => {
      const detail = peekModelDetail(item.model)
      const info = detail?.gateway_available ? detail : null
      const promo = item.priced && item.unit !== 'million_tokens' ? modelPromoDisplay(item, isMember.value) : null
      const keep = modelKeepInfo(item)
      return {
        id: item.model,
        name: shortModelName(item),
        desc: item.unit === 'million_tokens' ? tokenRateLabel(item, t, true) : info?.description?.trim() || '',
        vendorInfo: [info?.vendor?.name?.trim(), info?.category?.trim()].filter(Boolean).join(' · '),
        icon: modelIconName(item, detail),
        ...(promo ? { promo: { ...promo, unit: UNIT_LABEL[item.unit] || '次' } } : {}),
        ...(item.recent_warn ? { warn: true, failRate: item.recent_fail_rate } : {}),
        ...(keep ? { keep } : {}),
      }
    })
}

function defaultModel(kind: string) {
  const type = taskTypeOf(kind)
  const fromApi = apiModelsFor(kind)
  // 节点自带的模型优先（跟练 / 配方 / AI 建图写下来的 data.model）。
  // 清单 id 大小写对不上就模糊匹配；对不上也绝不回落到上次选的（easytv-canvas-last-model）：
  // 否则卡片写 Kling、面板却是 Seedance。
  const wanted = String(props.model || '').trim()
  if (wanted) {
    const hit = resolveCatalogModel(wanted, generationModels.value, { type, preferPriced: true })
    if (hit)
      return hit
    return wanted
  }
  const last = readLastModels()[type]
  if (last) {
    const hit = resolveCatalogModel(last, generationModels.value, { type, preferPriced: true })
    if (hit)
      return hit
    if (fromApi.some(item => item.id === last))
      return last
  }
  if (fromApi.length)
    return fromApi[0]!.id
  // 列表里一个可用模型都没有就不猜：猜出来的 id 后端多半没有定价，提交只会白跑一趟
  return ''
}

const props = withDefaults(defineProps<{
  prompt: string
  kind?: string
  expanded?: boolean
  panelStyle?: Record<string, string> | null
  /** 涂抹擦除时叠在标记层上面，避免模型菜单被挡住 */
  overMark?: boolean
  /** 已设置的参考素材地址，用于「参考」按钮高亮 */
  refUrl?: string
  chipState?: Partial<Record<string, boolean>>
  /** 已套用的风格库预设名（API.md 34），「风格库」芯片点亮后显示「已选风格：名字」 */
  stylePresetName?: string
  styleRefCount?: number
  /** 提示词区可叉掉的参考缩略图（参考 / 尾帧 / 风格等） */
  attachThumbs?: Array<{ key: string, url: string, label: string, kind: 'image' | 'video' | 'audio', duration?: number }>
  /** 引用的主体 id（API.md 10.2），存在节点 data.subjectIds 上，最多 4 个 */
  subjectIds?: number[]
  /** 锁定的主体版本 */
  subjectVersions?: Record<string, number>
  subjectLooks?: Record<string, string>
  /** 已选运镜预设 id，提示词区显示为可点标签 */
  cameraMove?: string
  /** 元素标记名称，展示在「标记」按钮下方 */
  markElements?: Array<{ id: string, name: string, url?: string }>
  /** 片段重拍：提示词里的来源片段标签 */
  retakeClip?: { label: string, range: string, seconds: string } | null
  /** 视频节点上保存的生成模式（全能参考 / 首尾帧 / 首帧 / 口播） */
  videoMode?: string
  autoVideoMode?: string
  /** 口播预设（API.md 24.9），存在节点 data.talking 上 */
  talking?: TalkingData | null
  /** 可被智能引用的参考素材（API.md 31.2），顺序与提交时的参考顺序一致 */
  refs?: RefCandidate[]
  /**
   * 节点上带下来的模型（data.model，API.md 32：AI 建图 / 工作流模板写入）。
   * 初始化时优先读它，其次才是 localStorage 里记的上次选择。
   */
  model?: string
  /** 节点上保存的面板规格和模型声明的动态参数 */
  params?: Record<string, unknown> | null
  /**
   * 跟练只读（设计 §四 #10）：提示词区与 chips / 模型 / 模式 / 规格 / 主体 / 展开全部禁用，
   * 只保留生成按钮可用（跟练靠它演回放）。写入侧由 Workspace 的 practiceBlocked() 兜底。
   */
  readonly?: boolean
  /** 当前节点已单独锁定 */
  locked?: boolean
  /** 生成请求还没返回：按钮置灰并转圈 */
  submitting?: boolean
  /** 跟练已经成功：生成键禁用，但不转圈（转圈只表示还在跑） */
  sendLocked?: boolean
  /** 节点历史结果（API.md 39.2）：够两条才传进来，工具行上出「历史结果 n」 */
  candidates?: NodeCandidate[]
  /** 节点当前产物，用来在历史结果里标出「当前」 */
  candidateCurrent?: { content?: string, assetId?: number }
  /** 只读画布 / 正在生成：历史结果能看不能切 */
  candidatesDisabled?: boolean
}>(), {
  kind: 'image',
  expanded: false,
  panelStyle: null,
  overMark: false,
  refUrl: '',
  chipState: () => ({}),
  stylePresetName: '',
  styleRefCount: 0,
  attachThumbs: () => [],
  subjectIds: () => [],
  subjectVersions: () => ({}),
  subjectLooks: () => ({}),
  cameraMove: '',
  markElements: () => [],
  retakeClip: null,
  videoMode: 'reference',
  talking: null,
  refs: () => [],
  model: '',
  params: null,
  readonly: false,
  locked: false,
  submitting: false,
  sendLocked: false,
  candidates: () => [],
  candidateCurrent: () => ({}),
  candidatesDisabled: false,
})

/** 跟练只读时给禁用控件的统一悬停说明 */
const readonlyTitle = computed(() => (props.readonly ? t('跟练中不可编辑') : undefined))
/** 跟练或节点锁定：冻住提示词 / chips / 模型 / 生成；锁定芯片仍可点，方便解锁 */
const writeBlocked = computed(() => props.readonly || props.locked)
const writeBlockedTitle = computed(() => {
  if (props.readonly)
    return t('跟练中不可编辑')
  if (props.locked)
    return t('canvas.lock.hint')
  return undefined
})

const emit = defineEmits<{
  'update:prompt': [value: string]
  'update:expanded': [value: boolean]
  send: []
  generate: [payload: GeneratePayload]
  chip: [key: string]
  'clear-chip': [key: string]
  'remove-mark': [id: string]
  quota: []
  'update:subjectIds': [ids: number[], versions: Record<string, number>, looks: Record<string, string>]
  'update:videoMode': [mode: VideoModeId, automatic?: boolean]
  'update:talking': [data: TalkingData]
  'update:params': [params: Record<string, unknown>]
  'update:model': [model: string]
  'toggle-lock': []
  'pick-candidate': [candidate: NodeCandidate]
}>()

const isText = computed(() => props.kind === 'text')
const isPanorama = computed(() => props.kind === 'panorama')
/** 全景复用图片的模型与配置，只有「比例 / 张数」两项不适用 */
const isImage = computed(() => props.kind === 'image' || isPanorama.value)
const isVideo = computed(() => props.kind === 'video')
const isAudio = computed(() => props.kind === 'audio')
const audioKind = ref<AudioKind>(parseAudioKind(props.params?.audioKind))
const audioMood = ref(parseAudioMood(props.params?.mood) || (parseAudioKind(props.params?.audioKind) === 'bgm' ? 'pulse' : ''))
const kindMenu = ref(false)
const isDirector = computed(() => props.kind === 'director')
const isMedia = computed(() => isImage.value || isVideo.value || isAudio.value || isDirector.value)
const isRoomy = computed(() => isMedia.value)
const CHIP_ON_LABEL: Record<string, string> = {
  ref: t('已选参考'),
  first: t('已选首帧'),
  style: t('已选风格'),
  voice: t('已选音色'),
  cast: t('已选角色'),
  set: t('已选场景'),
  last: t('已选尾帧'),
  cam: t('已选运镜'),
  fx: t('已选特效'),
  lens: t('已配镜头'),
}
/** 口播模式（API.md 24.9）：台词 → 固定机位口播提示词，只列原生带声的模型 */
const isTalkingMode = computed(() => isVideo.value && activeMode.value === 'talking')
/** 全能参考连了参考视频：只列能吃 reference_video 的模型（能力位 video_reference），否则提交到网关才被拒 */
const hasRefVideo = computed(() => isVideo.value && (activeMode.value === 'reference' || activeMode.value === 'extend') && props.attachThumbs.some(item => item.kind === 'video'))
/** 点亮后的文案：风格库带上风格名，其余走静态表 */
function chipOnLabel(chip: { key: string, label: string }) {
  if (chip.key === 'stylelib')
    return props.stylePresetName ? t('已选风格：{name}', { name: props.stylePresetName }) : t('已选风格')
  return CHIP_ON_LABEL[chip.key] || chip.label
}
function chipOn(key: string) {
  if (key === 'mark')
    return false
  if (key === 'ref' || key === 'first')
    return Boolean(props.chipState.ref || props.refUrl)
  return Boolean(props.chipState[key])
}
const isFl2vMode = computed(() => isVideo.value && activeMode.value === 'fl2v')
const isFrameMode = computed(() => isVideo.value && (activeMode.value === 'fl2v' || activeMode.value === 'i2v'))
const refThumbs = computed(() => props.attachThumbs.filter(item => !EXTRA_THUMB_KEYS.has(item.key) && item.key !== 'last'))
const extraThumbs = computed(() => props.attachThumbs.filter(item => EXTRA_THUMB_KEYS.has(item.key)))
const frameSlots = computed(() => isFrameMode.value
  ? canvasFrameThumbs(props.attachThumbs, isFl2vMode.value ? 'fl2v' : 'i2v')
  : null)
const firstThumb = computed(() => {
  if (frameSlots.value)
    return frameSlots.value.first
  return props.attachThumbs.find(item => item.key === 'first') || refThumbs.value[0] || null
})
const lastThumb = computed(() => {
  if (frameSlots.value)
    return frameSlots.value.last
  const explicit = props.attachThumbs.find(item => item.key === 'last')
  if (explicit)
    return explicit
  const firstUrl = firstThumb.value?.url
  return refThumbs.value.find(item => item.url && item.url !== firstUrl) || null
})
const displayThumbs = computed(() => {
  if (!isFrameMode.value)
    return props.attachThumbs.filter(item => item.key !== 'last')
  // 首帧 / 尾帧已经单独占槽，剩下的图、视频留在条上打叉，让人看到这个模式吃不下
  const used = new Set<string>(['first'])
  if (firstThumb.value)
    used.add(firstThumb.value.key)
  if (isFl2vMode.value) {
    used.add('last')
    if (lastThumb.value)
      used.add(lastThumb.value.key)
  }
  return props.attachThumbs.filter(item => !used.has(item.key))
})
const chips = computed(() => {
  if (isVideo.value)
    return VIDEO_CHIPS
  if (isImage.value)
    return IMAGE_CHIPS
  if (isAudio.value)
    return audioUsesVoice(audioKind.value) ? AUDIO_CHIPS : AUDIO_CHIPS.filter(item => item.key !== 'voice')
  if (isDirector.value)
    return DIRECTOR_CHIPS
  return []
})
const models = computed<readonly ModelOption[]>(() => {
  // 依赖 tick：详情预取完成后刷新 description / vendor 副文案
  void modelDetailTick.value
  // 口播只能用原生带声的视频模型；一个都没有就空着，不回落到占位模型
  if (isTalkingMode.value)
    return apiModelsFor(props.kind, hasNativeAudio)
  if (hasRefVideo.value)
    return apiModelsFor(props.kind, hasVideoReference)
  // 模型只认 GET /generation/models 的返回，不设本地兜底：写死的 id 线上不存在或未定价，
  // 选中后提交只会拿到「模型未定价」。空列表就如实空着，由 noModels 拦住提交并提示联系运营开通。
  return apiModelsFor(props.kind)
})
/** 一个可用模型都没有：模型选择器显示占位，提交前拦一道 */
const noModels = computed(() => !models.value.length)
const noModelsHint = useNoModelsHint()
/** 空清单时的文案：管理员看到的是「去后台开通」，其余人看到的是「联系运营」 */
const noModelsText = computed(() => noModelsHint.value.audience === 'admin'
  ? { title: t('canvas.noModels.adminTitle'), desc: t('canvas.noModels.adminDesc'), toast: t('canvas.noModels.adminToast') }
  : { title: t('canvas.noModels.title'), desc: t('canvas.noModels.contact'), toast: t('canvas.noModels.userHint') })
const modelMenu = ref(false)
const modelMenuRef = ref<HTMLElement | null>(null)
/** 模型列表项的 DOM 引用，用于把选中项滚到可见位置 */
const modelMenuItems = ref<HTMLElement[]>([])
/** 检查器根节点：在它上面挂 wheel 监听，区分要自己滚还是放给画布 */
const inspectorRootRef = ref<HTMLElement | null>(null)
const modeMenu = ref(false)
const specMenu = ref(false)
/** 触发 models 计算属性在详情缓存写入后刷新副文案 */
const modelDetailTick = ref(0)
const modelId = ref(defaultModel(props.kind))
/** 具体档位由模型声明决定（如 resolution），这里只挡空值，合法性交给下面的 watch */
function paramText(key: string, fallback: string): string {
  const raw = props.params?.[key]
  const value = typeof raw === 'string' ? raw.trim() : ''
  return value || fallback
}
/** data.params.duration 是秒数（int）。-1 是模型的智能时长，面板上记成 auto */
function paramSeconds(key: string, fallback: string): string {
  const raw = props.params?.[key]
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''))
  if (n === -1)
    return 'auto'
  return Number.isFinite(n) && n > 0 ? `${n}s` : fallback
}
const storedRatio = nodeRatio(props.params)
const ratio = ref(storedRatio || '')
const count = ref<(typeof COUNT_ITEMS)[number]>(1)
const videoRes = ref<string>(paramText('resolution', ''))
const videoDuration = ref<string>(paramSeconds('duration', ''))
const audioDuration = ref<string>(paramSeconds('duration', ''))
const audioLang = ref(paramText('lang', 'zh'))
const audioVoice = ref(typeof props.params?.voice === 'string' ? props.params.voice : '')
const audioOn = ref(typeof props.params?.audio === 'boolean' ? props.params.audio : true)
const promptExtend = ref(typeof props.params?.prompt_extend === 'boolean' ? props.params.prompt_extend : true)
const watermarkOn = ref(typeof props.params?.watermark === 'boolean' ? props.params.watermark : false)
const seedText = ref('')
/** 用户点过的档位不再被模型默认值盖掉；节点上本来就有的值也算点过 */
const ratioTouched = ref(!!storedRatio)
const audioTouched = ref(typeof props.params?.audio === 'boolean')
const promptExtendTouched = ref(typeof props.params?.prompt_extend === 'boolean')
const watermarkTouched = ref(typeof props.params?.watermark === 'boolean')

/** 主体引用（API.md 10.2）：图片 / 视频节点可引用最多 4 个主体，选择结果存回节点 data */
const MAX_SUBJECTS = 4
const subjectPickerOpen = ref(false)
const subjectMention = ref<{ start: number, end: number, text: string } | null>(null)
const subjectCache = ref<Record<number, Subject>>({})
const snapshots = ref<Record<number, Subject>>({})
const canUseSubjects = computed(() => isImage.value || isVideo.value)
const subjectIds = computed(() => (props.subjectIds ?? []).slice(0, MAX_SUBJECTS))
const subjectRows = computed(() => {
  const rows: Record<number, Subject> = {}
  for (const id of subjectIds.value) {
    const locked = props.subjectVersions[id]
    const row = locked && snapshots.value[id]?.version === locked ? snapshots.value[id] : subjectCache.value[id]
    if (row && (!locked || row.version === locked))
      rows[id] = row
  }
  return rows
})
const subjectChips = computed(() => subjectIds.value.map((id) => {
  const row = subjectRows.value[id]
  const locked = Number(props.subjectVersions?.[String(id)]) || 0
  const latest = Number(subjectCache.value[id]?.version) || 0
  const look = props.subjectLooks[id]
  return {
    id,
    name: row?.name || subjectCache.value[id]?.name || t('主体 #{id}', { id }),
    look,
    refs: row ? subjectRefs(row, look) : [],
    voice: isVideo.value && row?.voice_asset_id,
    locked,
    latest,
    /** 锁定的版本落后于主体当前版本 */
    outdated: locked > 0 && latest > locked,
  }
}))
const subjectRefCount = computed(() => canUseSubjects.value ? subjectChips.value.reduce((n, item) => n + item.refs.filter(ref => ref.asset_id > 0).length, 0) : 0)
const showTagRow = computed(() => Boolean(canUseSubjects.value && subjectChips.value.length))

/** 直接按 id 取，避免主体数量超过列表第一页后无法显示。过期版本显示当时的造型和参考图。 */
watch(() => subjectIds.value.map(id => `${id}:${props.subjectVersions[id]}`).join(','), (_, __, onCleanup) => {
  let stale = false
  onCleanup(() => { stale = true })
  for (const id of subjectIds.value) {
    const locked = props.subjectVersions[id]
    void subjectApi.get(id).then(async (res) => {
      if (stale || !res?.success || !res.data)
        return
      subjectCache.value[id] = res.data
      if (!locked || locked >= (res.data.version || 1) || snapshots.value[id]?.version === locked)
        return
      const history = await subjectApi.versions(id)
      const prior = history?.data?.versions?.find(item => item.version === locked)
      if (!stale && prior)
        snapshots.value[id] = { ...prior, id }
    }).catch(() => null)
  }
}, { immediate: true })

/** 选主体时锁定当前版本；已经锁过的保持原版本 */
function lockedVersions(ids: number[]) {
  const out: Record<string, number> = {}
  for (const id of ids) {
    const key = String(id)
    const kept = Number(props.subjectVersions?.[key]) || 0
    const latest = Number(subjectCache.value[id]?.version) || 0
    if (kept || latest)
      out[key] = kept || latest
  }
  return out
}

function onSubjectPick(ids: number[], rows: Subject[], looks: Record<string, string>) {
  if (rows.length) {
    const next = { ...subjectCache.value }
    for (const row of rows) {
      if ((row.version || 1) >= (next[row.id]?.version || 1))
        next[row.id] = row
    }
    subjectCache.value = next
  }
  const picked = ids.slice(0, MAX_SUBJECTS)
  const range = subjectMention.value
  if (range && props.prompt?.slice(range.start, range.end) === '@' + range.text) {
    const added = rows.filter(row => !subjectIds.value.includes(row.id))
    const names = (added.length ? added : rows).map(row => row.name).join('、')
    if (names)
      void promptInputRef.value?.replaceRange(range.start, range.end, names)
  }
  emit('update:subjectIds', picked, lockedVersions(picked), looks)
}

function removeSubject(id: number) {
  const ids = subjectIds.value.filter(item => item !== id)
  const looks = { ...props.subjectLooks }
  delete looks[id]
  emit('update:subjectIds', ids, lockedVersions(ids), looks)
}

function upgradeSubject(id: number) {
  const versions = lockedVersions(subjectIds.value)
  versions[String(id)] = Number(subjectCache.value[id]?.version) || versions[String(id)] || 0
  const looks = { ...props.subjectLooks }
  if (!subjectCache.value[id]?.looks?.some(item => item.name === looks[id]))
    delete looks[id]
  emit('update:subjectIds', subjectIds.value, versions, looks)
}

/** 配音语种与音色（API.md 10.4）：服务端按语种先翻译台词再 TTS；选中结果写回 data.params */
const { langs, load: loadLangs, langLabel } = useLangs()

const currentModel = computed<ModelOption>(() => {
  const hit = models.value.find(item => item.id === modelId.value)
  if (hit)
    return hit
  const fuzzy = resolveCatalogModel(modelId.value, generationModels.value, { type: taskTypeOf(props.kind), preferPriced: true })
  const viaFuzzy = fuzzy ? models.value.find(item => item.id === fuzzy) : null
  if (viaFuzzy)
    return viaFuzzy
  // 节点已经指定了模型但清单对不上：显示这个 id，不要拿列表第一项（上次的 Seedance）顶掉
  if (modelId.value)
    return { id: modelId.value, name: prettyModelSlug(modelId.value) || modelId.value, desc: '', icon: modelIconName(null, peekModelDetail(modelId.value)) }
  return models.value[0] ?? { id: '', name: noModelsText.value.title, desc: noModelsText.value.desc }
})
const currentMode = computed(() => VIDEO_MODES.find(item => item.id === activeMode.value) ?? VIDEO_MODES[0]!)
function ratioLabel(item: string) {
  const key = item.trim().toLowerCase()
  if (key === 'adaptive' || key === 'auto')
    return t('canvas.shared.adaptive')
  return item
}
function durationLabel(seconds: number) {
  if (seconds < 0)
    return t('智能')
  return `${seconds}s`
}
const specSummary = computed(() => {
  if (isVideo.value || isDirector.value) {
    return [
      ratioItems.value.includes(ratio.value) && ratioLabel(ratio.value),
      videoResItems.value.includes(videoRes.value) && videoRes.value,
      videoSeconds.value && durationLabel(videoSeconds.value),
    ].filter(Boolean).join(' · ') || t('canvas.inspector.advanced')
  }
  if (isAudio.value) {
    const mood = AUDIO_MOODS.find(item => item.id === audioMood.value)
    const label = audioUsesVoice(audioKind.value) ? langLabel(audioLang.value) : mood ? t(`canvas.audio.mood.${mood.id}`) : t(`canvas.audio.kind.${audioKind.value}`)
    return [audioDurationItems.value.includes(audioDuration.value) && audioDuration.value, label].filter(Boolean).join(' · ')
  }
  const { size, aspect_ratio: aspect, ratio: shape, clarity, resolution } = imageValues.value
  if (isPanorama.value)
    return panoramaNoSize.value ? t('canvas.inspector.noPanoramaSize') : String(size || t('canvas.inspector.size'))
  return [size, aspect || shape, clarity, resolution, String(count.value) + t('张')].filter(Boolean).join(' · ')
})
/** 详情缓存里只有图标时 peek 会返回半截对象，不能拿来计价 */
function detailHasPricing(detail: GenerationModelDetail | null): detail is GenerationModelDetail {
  return Boolean(detail && typeof (detail as GenerationModel).points_per_unit === 'number' && 'priced' in detail)
}

/** 当前模型的定价 / 能力信息：优先用带定价的详情，没有再回落到列表项 */
const currentApiModel = computed(() => {
  void modelDetailTick.value
  const detail = peekModelDetail(modelId.value)
  if (detailHasPricing(detail))
    return detail
  return generationModels.value.find(item => item.model === modelId.value) ?? null
})
const videoSpec = computed(() => {
  void modelDetailTick.value
  const detail = peekModelDetail(modelId.value)
  return canvasVideoSpec(detail?.params ? detail : currentApiModel.value)
})
const imageSpec = computed(() => {
  void modelDetailTick.value
  return canvasImageSpec(isImage.value ? peekModelDetail(modelId.value) : null, isPanorama.value)
})
const panoramaNoSize = computed(() => isPanorama.value && modelOptionsReady.value && !imageSpec.value.fields.some(field => field.name === 'size'))
const panoramaInvalid = computed(() => isPanorama.value && !isPanoramaSizeText(String(imageValues.value.size || '')))
/** 视频参数卡没画的字段（例如返回尾帧），和图片同一套控件 */
const videoExtra = computed(() => {
  void modelDetailTick.value
  if (!isVideo.value && !isDirector.value)
    return []
  const detail = peekModelDetail(modelId.value)
  return canvasVideoExtraFields(detail?.params ? detail : null)
})
/**
 * 参考素材能力。详情里的 input_references 说了算；
 * 图片模型没有这张表时看 image_input。还没加载完时 known 为 false，不打叉。
 */
const refSupport = computed(() => {
  void modelDetailTick.value
  const detail = peekModelDetail(modelId.value)
  const listed = generationModels.value.find(item => item.model === modelId.value)
  return canvasRefSupport({
    kind: isDirector.value ? 'director' : props.kind,
    detail: detail?.params ? detail : null,
    imageInput: detail?.image_input || listed?.image_input,
  })
})
function refMissing(role: CanvasRefRole) {
  const support = refSupport.value
  return support.known && !support.roles.has(role)
}
/** 图片节点按参考图能力算，不走视频节点的全能参考 */
function refCheckMode() {
  return isImage.value ? 'imageRef' : activeMode.value
}
function thumbBan(item: { key: string, kind: 'image' | 'video' | 'audio' }) {
  return imageIssues.value[item.key] || videoIssues.value[item.key] || thumbBanByMode(item)
}
function thumbBanByMode(item: { key: string, kind: 'image' | 'video' | 'audio' }) {
  if (isFrameMode.value && item.kind === 'image' && item.key !== 'first' && item.key !== 'last')
    return t(activeMode.value === 'i2v' ? '图生视频只吃一张图' : '首尾帧最多 2 张图')
  const pool = props.attachThumbs.filter(thumb => thumb.kind === item.kind && !EXTRA_THUMB_KEYS.has(thumb.key))
  const index = pool.findIndex(thumb => thumb.key === item.key)
  const issue = canvasThumbIssue({
    mode: refCheckMode(),
    kind: item.kind,
    key: item.key,
    index: Math.max(0, index),
    support: refSupport.value,
  })
  return issue ? t(issue) : ''
}
/** 再加一张会超上限，或这个模型根本不收这种素材。还有别的类型能加时加号仍可用。 */
const refAddBlocked = computed(() => {
  const kinds: Array<'image' | 'video' | 'audio'> = isAudio.value
    ? ['audio']
    : (isVideo.value || isDirector.value)
        ? ['image', 'video', 'audio']
        : ['image']
  const issues = kinds.map((kind) => {
    const count = props.attachThumbs.filter(thumb => thumb.kind === kind && !EXTRA_THUMB_KEYS.has(thumb.key)).length
    return canvasThumbIssue({
      mode: refCheckMode(),
      kind,
      index: count,
      support: refSupport.value,
    })
  })
  if (issues.some(item => !item))
    return ''
  const issue = issues.find(Boolean) || ''
  return issue ? t(issue) : ''
})
const firstFrameBan = computed(() => isFrameMode.value && refMissing('first_frame') ? t('canvas.inspector.modelNoFirstFrame') : imageIssues.value[firstThumb.value?.key || ''] || '')
const lastFrameBan = computed(() => isFl2vMode.value && refMissing('last_frame') ? t('canvas.inspector.modelNoLastFrame') : imageIssues.value[lastThumb.value?.key || ''] || '')
const imageRefLimit = computed(() => {
  if (!isImage.value || !refSupport.value.known)
    return ''
  const max = refSupport.value.maxCount.reference_image
  if (max == null)
    return ''
  return t('canvas.inspector.refImageMax', { n: max })
})
const refBanNote = computed(() => {
  if (mediaWarning.value)
    return mediaWarning.value
  const titles = new Set<string>()
  if (firstFrameBan.value)
    titles.add(firstFrameBan.value)
  if (lastFrameBan.value)
    titles.add(lastFrameBan.value)
  for (const item of displayThumbs.value) {
    const title = thumbBan(item)
    if (title)
      titles.add(title)
  }
  if (!titles.size)
    return ''
  if (titles.size === 1)
    return t('canvas.inspector.refLeftOutOne', { name: [...titles][0] })
  return t('canvas.inspector.refUnsupportedMixed')
})
function modeSupported(id: string) {
  return visibleModes.value.some(item => item.id === id)
}
const visibleModes = computed(() => {
  const detail = peekModelDetail(modelId.value)
  const listed = generationModels.value.find(item => item.model === modelId.value)
  const model = detail || listed
  const ids = canvasVideoModes({
    support: refSupport.value,
    nativeAudio: hasNativeAudio(model),
    videoReference: hasVideoReference(model),
  })
  return ids.flatMap((id) => {
    const item = VIDEO_MODES.find(mode => mode.id === id)
    return item ? [item] : []
  })
})
const mediaThumbs = computed(() => props.attachThumbs.filter(item => !EXTRA_THUMB_KEYS.has(item.key)))
const modeSelection = computed(() => canvasVideoSelection({
  current: normalizeVideoMode(props.videoMode),
  automatic: props.autoVideoMode,
  modes: visibleModes.value.map(item => item.id),
  support: refSupport.value,
  media: isVideo.value || isDirector.value ? mediaThumbs.value : [],
}))
const activeMode = computed(() => modeSelection.value.mode)
const textModeBlocked = computed(() => mediaThumbs.value.some(item => item.kind === 'image'))
// 详情到达前保留节点原值，避免把尚未加载的模式写成文生视频。
watch([modeSelection, writeBlocked], ([{ mode, automatic }, blocked]) => {
  if (!isVideo.value || blocked || !refSupport.value.known)
    return
  if (mode === props.videoMode && automatic === (props.autoVideoMode === mode))
    return
  emit('update:videoMode', mode, automatic)
}, { immediate: true })
const { issues: imageIssues, warning: imageWarning, pending: checkingImages } = useCanvasReferenceImages(
  () => {
    void modelDetailTick.value
    return peekModelDetail(modelId.value)
  },
  () => {
    const frames = isFrameMode.value || isTalkingMode.value || (isDirector.value && (activeMode.value === 'fl2v' || activeMode.value === 'i2v'))
    const items = props.attachThumbs.filter(item => item.kind === 'image' && item.key !== 'last' && !EXTRA_THUMB_KEYS.has(item.key))
    const refs = frames ? [] : items.filter(item => !thumbBanByMode(item))
    return [
      ...refs,
      ...extraThumbs.value.filter(item => item.kind === 'image'),
      ...(frames && firstThumb.value?.kind === 'image' ? [{ ...firstThumb.value, role: 'first_frame' as const }] : []),
      ...(isFl2vMode.value && lastThumb.value?.kind === 'image' ? [{ ...lastThumb.value, role: 'last_frame' as const }] : []),
    ]
  },
  t, () => props.kind,
)
const extendNeedsVideo = computed(() => activeMode.value === 'extend' && !props.attachThumbs.some(item => item.kind === 'video'))
const audioOnlyRef = computed(() => {
  const items = mediaThumbs.value
  return items.length > 0 && items.every(item => item.kind === 'audio') && !subjectChips.value.some(item => item.refs.length)
})
const imageRefMissing = computed(() => activeMode.value === 'imageRef' && !mediaThumbs.value.some(item => item.kind === 'image') && subjectIds.value.length === 0)
const modeHint = computed(() => {
  if (!isVideo.value)
    return null
  if (extendNeedsVideo.value)
    return { warn: true, text: t('canvas.inspector.extendNeedsVideo') }
  if (activeMode.value === 'reference' && audioOnlyRef.value)
    return { warn: true, text: t('canvas.inspector.omniAudioOnly') }
  if (imageRefMissing.value)
    return { warn: true, text: t('canvas.inspector.imageRefNeedsImage') }
  return null
})
/** 数量和接法说明不占底栏。悬停模式按钮能看到，参数面板里也写着。 */
const modeAside = computed(() => {
  if (!isVideo.value || modeHint.value)
    return ''
  if (activeMode.value === 'i2v')
    return t('canvas.inspector.imageToVideoOneImage')
  if (activeMode.value === 'fl2v')
    return t('canvas.inspector.framesNeedImages')
  return canvasModeLimitText(activeMode.value, refSupport.value)
})
const imageValues = ref<Record<string, string | boolean | number>>({})
const imageTouched = ref<Record<string, boolean>>({})
let pendingImageModel = ''
const imageSizeField = computed(() => imageSpec.value.fields.find(field => field.name === 'size' && (field.sizeSpec || field.kind === 'select')))
const imageOtherFields = computed(() => imageSpec.value.fields.filter(field => field !== imageSizeField.value))
const imageSizeValue = computed(() => String(imageValues.value.size ?? ''))
const invalidSize = computed(() => {
  const field = imageSizeField.value
  const value = imageSizeValue.value
  return !!field?.sizeSpec && !!value && !field.options.includes(value) && !validCustomSize(value, field.sizeSpec)
})
function editImageSize(value: string) {
  imageTouched.value.size = true
  imageValues.value.size = value
}
function commitImageSize(value: string) {
  editImageSize(value)
  if (!invalidSize.value && !panoramaInvalid.value)
    persistImageParam('size', value)
}
function imageStored(name: string): unknown {
  if (name === 'aspect_ratio' || name === 'ratio')
    return nodeRatio(props.params)
  const value = props.params?.[name]
  if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number')
    return value
  return undefined
}
function coerceImageValue(field: { kind: string, options: string[], defaultValue: string | boolean | number, min?: number, max?: number }, raw: unknown): string | boolean | number {
  if (field.kind === 'boolean')
    return typeof raw === 'boolean' ? raw : field.defaultValue
  if (field.kind === 'select') {
    const text = String(raw ?? '').trim()
    const hit = field.options.find(item => item.toLowerCase() === text.toLowerCase())
    return hit || String(field.defaultValue ?? '')
  }
  if (field.kind === 'number') {
    if (raw === '' || raw === undefined || raw === null)
      return typeof field.defaultValue === 'number' ? field.defaultValue : ''
    const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
    if (!Number.isFinite(n))
      return typeof field.defaultValue === 'number' ? field.defaultValue : ''
    let value = n
    if (field.min != null && value < field.min)
      value = field.min
    if (field.max != null && value > field.max)
      value = field.max
    return value
  }
  const text = String(raw ?? '').trim()
  return text || String(field.defaultValue ?? '')
}
function setImageField(name: string, value: string | boolean | number) {
  imageTouched.value = { ...imageTouched.value, [name]: true }
  imageValues.value = { ...imageValues.value, [name]: value }
  persistImageParam(name, value)
}
function onImageTextInput(field: { name: string, kind: string }, event: Event) {
  // 数字也先留着用户正在打的原文。立刻转成 Number 会把输入框的值写回去，光标被浏览器扔到开头。
  imageTouched.value[field.name] = true
  imageValues.value[field.name] = (event.target as HTMLInputElement).value
}
function commitImageText(field: Parameters<typeof coerceImageValue>[0] & { name: string, kind: string }, event: Event) {
  const raw = (event.target as HTMLInputElement).value
  setImageField(field.name, field.kind === 'number' && raw.trim() ? coerceImageValue(field, raw) : raw.trim())
}
function commitVideoExtra(field: Parameters<typeof coerceImageValue>[0] & { name: string, kind: string }, event: Event) {
  if (field.kind !== 'number')
    return
  const raw = (event.target as HTMLInputElement).value
  setVideoExtra(field.name, raw.trim() === '' ? '' : coerceImageValue(field, raw))
}
watch(modelId, () => {
  imageTouched.value = {}
  imageValues.value = {}
})
watch(imageSpec, (spec) => {
  if (!spec.declared) {
    imageValues.value = {}
    return
  }
  const next: Record<string, string | boolean | number> = {}
  const touched = { ...imageTouched.value }
  const switched = pendingImageModel === modelId.value && !!pendingImageModel
  for (const field of spec.fields) {
    const fromNode = imageStored(field.name)
    if (fromNode !== undefined)
      touched[field.name] = true
    const raw = touched[field.name] ? (imageValues.value[field.name] ?? fromNode) : fromNode
    if (field === imageSizeField.value) {
      // 详情缓存刷新时保留输入中的宽高，切换模型时重新校验节点尺寸。
      next.size = !switched && touched.size && imageValues.value.size !== undefined
        ? imageValues.value.size
        : resolveCanvasImageSize(field, switched ? fromNode : raw ?? field.defaultValue, isPanorama.value)
    }
    else {
      next[field.name] = coerceImageValue(field, raw)
    }
  }
  imageTouched.value = touched
  imageValues.value = next
  pendingImageModel = ''
  if (switched && imageSizeField.value && next.size !== undefined)
    persistImageParam('size', next.size)
}, { immediate: true })
const videoExtraValues = ref<Record<string, string | boolean | number>>({})
const videoExtraTouched = ref<Record<string, boolean>>({})
/** 用户改过视频规格后，详情缓存再刷不能把档位打回默认 */
let specDirty = false
let pendingVideoModel = ''
function setVideoExtra(name: string, value: string | boolean | number) {
  videoExtraTouched.value = { ...videoExtraTouched.value, [name]: true }
  videoExtraValues.value = { ...videoExtraValues.value, [name]: value }
  specDirty = true
  persistVideoSpec()
}
watch(videoExtra, (fields) => {
  if (!fields.length) {
    videoExtraValues.value = {}
    return
  }
  const next: Record<string, string | boolean | number> = {}
  const touched = { ...videoExtraTouched.value }
  for (const field of fields) {
    const fromNode = imageStored(field.name)
    if (fromNode !== undefined)
      touched[field.name] = true
    const raw = touched[field.name] ? (videoExtraValues.value[field.name] ?? fromNode) : fromNode
    next[field.name] = coerceImageValue(field, raw)
  }
  videoExtraTouched.value = touched
  videoExtraValues.value = next
}, { immediate: true })
const audioVoiceField = computed(() => {
  void modelDetailTick.value
  if (!isAudio.value)
    return null
  const detail = peekModelDetail(modelId.value)
  return canvasAudioFields(detail).find(field => field.name === 'voice')
})
const audioVoiceOptions = computed(() => audioVoiceField.value?.options || [])
const selectedVoice = computed(() => {
  const field = audioVoiceField.value
  return field ? String(coerceImageValue(field, audioVoice.value)).trim() : ''
})
const audioVoiceSelectOptions = computed(() => audioVoiceOptions.value.map(item => ({ value: item, label: item })))
const ratioItems = computed(() => videoSpec.value.ratios)
const showVideoAudio = computed(() => videoSpec.value.audio === 'show')
const videoResItems = computed(() => videoSpec.value.resolutions)
/**
 * 档位被模型「改掉」的记录（API.md 39.5）：用户选过 / 节点上存着的时长、分辨率，当前模型不支持时会落到第一档。
 * 不静默改：记下从哪档改到哪档，提交时由 planCanvasGenerate 提示一次。
 * 面板默认值（用户没选过）被换掉不算——那不是「改了你的选择」。
 */
const specChosen = {
  duration: props.params?.duration !== undefined && props.params?.duration !== null && props.params?.duration !== '',
  resolution: typeof props.params?.resolution === 'string' && props.params.resolution.trim() !== '',
}
const specAdjusted: Partial<Record<'duration' | 'resolution', { from: string, to: string }>> = {}
function noteSpecAdjusted(key: 'duration' | 'resolution', from: string, to: string) {
  if (!specChosen[key])
    return
  const origin = specAdjusted[key]?.from ?? from
  if (origin === to)
    delete specAdjusted[key]
  else
    specAdjusted[key] = { from: origin, to }
}
/** 用户自己点了档位：这就是他要的，之前的改档记录作废 */
function chooseSpec(key: 'duration' | 'resolution') {
  specChosen[key] = true
  delete specAdjusted[key]
}
function pickVideoRes(item: string) {
  videoRes.value = item
  chooseSpec('resolution')
  specDirty = true
  persistVideoSpec()
}
function pickVideoDuration(item: string) {
  videoDuration.value = item
  chooseSpec('duration')
  specDirty = true
  persistVideoSpec()
}
function pickRatio(item: string) {
  ratio.value = item
  ratioTouched.value = true
  specDirty = true
  persistVideoSpec()
}
/**
 * 视频规格写回节点。检查器按选中节点卸载重装，只留在面板里的分辨率 / 时长会丢。
 * 接一条参考图就会换选区，所以用户改过的规格必须在节点上。
 */
function videoSpecParams(switched = false): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(props.params || {}) }
  if (switched) {
    // 节点还会用于批量生成，不能留下新模型没有的旧档位。
    delete next.aspect_ratio
    if (!ratioItems.value.length)
      delete next.ratio
    if (!videoResItems.value.length)
      delete next.resolution
    if (!videoSpec.value.durationsDeclared)
      delete next.duration
  }
  if (ratioTouched.value && ratioItems.value.includes(ratio.value))
    next.ratio = ratio.value
  if (specChosen.resolution && videoResItems.value.includes(videoRes.value))
    next.resolution = videoRes.value
  if (specChosen.duration && videoSeconds.value)
    next.duration = videoSeconds.value
  if (audioTouched.value && showVideoAudio.value)
    next.audio = audioOn.value
  if (promptExtendTouched.value && videoSpec.value.promptExtendDeclared)
    next.prompt_extend = promptExtend.value
  if (watermarkTouched.value && videoSpec.value.watermarkDeclared)
    next.watermark = watermarkOn.value
  for (const field of videoExtra.value) {
    if (!videoExtraTouched.value[field.name])
      continue
    const value = videoExtraValues.value[field.name]
    if (value === '' || value === undefined) {
      delete next[field.name]
      continue
    }
    if (field.kind === 'number') {
      const n = Number(value)
      if (Number.isFinite(n))
        next[field.name] = n
      continue
    }
    next[field.name] = value
  }
  return next
}
function sameParams(prev: Record<string, unknown> | null | undefined, next: Record<string, unknown>) {
  const before = prev || {}
  const keys = new Set([...Object.keys(before), ...Object.keys(next)])
  for (const key of keys) {
    if (before[key] !== next[key])
      return false
  }
  return true
}
function persistVideoSpec(switched = false) {
  if (writeBlocked.value || (!isVideo.value && !isDirector.value))
    return
  const next = videoSpecParams(switched)
  if (sameParams(props.params, next))
    return
  emit('update:params', next)
}
function persistImageParam(name: string, value: string | boolean | number) {
  if (writeBlocked.value || !isImage.value || name === 'seed')
    return
  const next: Record<string, unknown> = { ...props.params, [name]: value }
  if (name === 'aspect_ratio')
    delete next.ratio
  if (value === '')
    delete next[name]
  if (!sameParams(props.params, next))
    emit('update:params', next)
}
function setAudio(on: boolean) {
  audioOn.value = on
  audioTouched.value = true
  if (isVideo.value || isDirector.value) {
    specDirty = true
    persistVideoSpec()
  }
}
function setPromptExtend(on: boolean) {
  promptExtend.value = on
  promptExtendTouched.value = true
  if (isVideo.value || isDirector.value) {
    specDirty = true
    persistVideoSpec()
  }
}
function setWatermark(on: boolean) {
  watermarkOn.value = on
  watermarkTouched.value = true
  if (isVideo.value || isDirector.value) {
    specDirty = true
    persistVideoSpec()
  }
}
const ratioSelectOptions = computed(() => ratioItems.value.map(item => ({ value: item, label: ratioLabel(item) })))
const videoResOptions = computed(() => videoResItems.value.map(item => ({ value: item, label: item })))
const videoAdvanced = computed(() => (isVideo.value || isDirector.value) && (
  videoSpec.value.promptExtendDeclared || videoSpec.value.watermarkDeclared || videoSpec.value.seedDeclared || videoExtra.value.length > 0
))
const videoDurationOptions = computed(() => videoDurationValues(videoSpec.value).map(value => ({
  value, label: value === 'auto' ? t('智能') : value,
})))
const talkingDurationOptions = computed(() => [
  { value: 'auto', label: `${t('自动')} ${talkingAutoSeconds.value}s` },
  ...videoDurationNumbers.value.map(n => ({ value: String(n), label: `${n}s` })),
])
function onTalkingDuration(value: string | number) {
  if (value === 'auto')
    patchTalking({ duration: undefined })
  else
    patchTalking({ duration: Number(value) })
}
/** 取出并清空改档记录：只在点生成时读一次，免得同一条提示每次生成都弹 */
function takeSpecAdjusted(): NonNullable<GeneratePayload['spec_adjusted']> {
  const out: NonNullable<GeneratePayload['spec_adjusted']> = []
  const current = {
    duration: isAudio.value ? audioDuration.value : videoDuration.value,
    resolution: videoRes.value,
  }
  for (const key of ['duration', 'resolution'] as const) {
    const item = specAdjusted[key]
    delete specAdjusted[key]
    if (!item || item.to !== current[key])
      continue
    if (key === 'resolution' && !(isVideo.value || isDirector.value))
      continue
    if (key === 'duration' && (isTalkingMode.value || !(isVideo.value || isDirector.value || isAudio.value)))
      continue
    out.push({ key, from: item.from, to: item.to })
  }
  return out
}
// 等详情加载完再校验已保存的模型专属档位（如 6 秒、智能时长）。
const loadedModelId = ref('')
const modelOptionsReady = computed(() => Boolean(modelId.value)
  && (loadedModelId.value === modelId.value || !!peekModelDetail(modelId.value)?.params))
const videoDurationItems = computed(() => videoSpec.value.durations.map(n => String(n) + 's'))
const audioDurationItems = computed(() => {
  if (!isAudio.value)
    return []
  const field = canvasAudioFields(peekModelDetail(modelId.value)).find(item => item.name === 'duration')
  const listed = currentApiModel.value?.durations
  const values = listed?.length ? listed : field?.options.length ? field.options.map(Number) : [Number(field?.defaultValue)]
  return values.filter(n => Number.isFinite(n) && n > 0).map(n => String(n) + 's')
})

watch([audioDurationItems, audioDuration, modelOptionsReady], ([items, , ready]) => {
  if (ready && items.length && !items.includes(audioDuration.value)) {
    if (isAudio.value)
      noteSpecAdjusted('duration', audioDuration.value, items[0]!)
    audioDuration.value = items[0]!
  }
}, { immediate: true })

/** 首次打开用本模型默认值，切换时按面板当前值逐项匹配，等详情到齐后一起写回。 */
watch([videoSpec, modelOptionsReady, ratio, videoRes, videoDuration], ([spec, ready], previous) => {
  if (!ready || (!isVideo.value && !isDirector.value))
    return
  const switched = pendingVideoModel === modelId.value
  const next = resolveCanvasVideoSelection(spec, {
    ratio: switched || ratioTouched.value ? ratio.value : spec.ratioDefault,
    resolution: switched || specChosen.resolution ? videoRes.value : spec.resolutionDefault,
    duration: switched || specChosen.duration ? videoDuration.value : spec.durationDefault === -1 ? 'auto' : `${spec.durationDefault}s`,
  })
  if (next.resolution && next.resolution.toLowerCase() !== videoRes.value.toLowerCase())
    noteSpecAdjusted('resolution', videoRes.value, next.resolution)
  if (next.duration && next.duration !== videoDuration.value)
    noteSpecAdjusted('duration', videoDuration.value, next.duration)
  ratio.value = next.ratio
  videoRes.value = next.resolution
  videoDuration.value = next.duration
  if (switched) {
    pendingVideoModel = ''
    ratioTouched.value = spec.ratiosDeclared
    specChosen.resolution = spec.resolutionsDeclared
    specChosen.duration = spec.durationsDeclared
    if (isTalkingMode.value && talking.value.duration && !talkingManualSeconds.value)
      patchTalking({ duration: undefined })
  }
  if (spec.audio === 'show' && !audioTouched.value)
    audioOn.value = spec.audioDefault
  if (spec.promptExtendDeclared && !promptExtendTouched.value)
    promptExtend.value = spec.promptExtendDefault
  if (spec.watermarkDeclared && !watermarkTouched.value)
    watermarkOn.value = spec.watermarkDefault
  if (switched || (specDirty && spec !== previous[0]))
    persistVideoSpec(switched)
}, { immediate: true })

/** 口播配置：以节点 data.talking 为准，改动即时写回节点 */
const talking = computed(() => normalizeTalkingData(props.talking))
function patchTalking(patch: Partial<TalkingData>) {
  if (writeBlocked.value)
    return
  const next: TalkingData = { ...talking.value, ...patch }
  if (patch.duration === undefined && 'duration' in patch)
    delete next.duration
  emit('update:talking', next)
}
function onTalkingScript(event: Event) {
  keepCaret(event, value => patchTalking({ script: value.slice(0, TALKING_SCRIPT_MAX) }))
}
/** 自动时长档：按台词长度落到当前模型的 durations 档位（API.md 24.9） */
const talkingAutoSeconds = computed(() => talkingDuration(talking.value.script, videoSpec.value.durations))
const videoDurationNumbers = computed(() => videoDurationItems.value.map(item => Number.parseInt(item)).filter(n => n > 0))
/** 手动改过的档位仍在当前模型档位里才生效，换模型后档位没了就回到自动 */
const talkingManualSeconds = computed(() => {
  const n = talking.value.duration
  return n && videoDurationNumbers.value.includes(n) ? n : null
})
/** 实际提交的视频秒数：口播按台词档，智能时长是 -1，其余按面板档 */
const videoSeconds = computed(() => {
  if (isTalkingMode.value)
    return videoDurationNumbers.value.length ? (talkingManualSeconds.value ?? talkingAutoSeconds.value) : 0
  if (videoDuration.value === 'auto' && videoSpec.value.smartDuration)
    return -1
  return videoDurationItems.value.includes(videoDuration.value) ? Number.parseInt(videoDuration.value) : 0
})
const videoIssues = computed(() => {
  const issues: Record<string, string> = {}
  if (!hasRefVideo.value)
    return issues
  void modelDetailTick.value
  const detail = peekModelDetail(modelId.value)
  const durations: number[] = []
  for (const item of props.attachThumbs) {
    if (item.kind !== 'video' || thumbBanByMode(item))
      continue
    const seconds = Number(item.duration) || 0
    const issue = videoReferenceIssue(detail, [...durations, seconds], videoSeconds.value)
    if (issue)
      issues[item.key] = t(issue.key, issue.params || {})
    else
      durations.push(seconds)
  }
  return issues
})
const mediaWarning = computed(() => invalidSize.value ? t('canvas.inspector.invalidSize') : imageWarning.value || Object.values(videoIssues.value)[0] || '')
const talkingNoModel = computed(() => isTalkingMode.value && !models.value.length)
const talkingScriptEmpty = computed(() => isTalkingMode.value && !talking.value.script.trim())

function matchListedModel(list: readonly ModelOption[], wanted: string) {
  if (!wanted)
    return null
  const exact = list.find(item => item.id === wanted)
  if (exact)
    return exact
  const fuzzy = resolveCatalogModel(wanted, list.map(item => ({ model: item.id })))
  return fuzzy ? list.find(item => item.id === fuzzy) ?? null : null
}

// 口播需要原生带声的模型：当前模型不在列表里就切到第一个并提示；一个都没有时由 talkingNoModel 禁掉生成。
// 跟练只读时不抢：prepare 已经写过模型，切走会让卡片和节点对不上。
watch([isTalkingMode, models], ([on, list]) => {
  if (!on || !list.length || list.some(item => item.id === modelId.value))
    return
  const hit = matchListedModel(list, String(props.model || modelId.value || ''))
  if (hit) {
    applyModel(hit.id, { persist: !writeBlocked.value })
    return
  }
  if (writeBlocked.value)
    return
  const next = list[0]!
  applyModel(next.id)
  toast.add({ title: t('口播需要原生带声的模型，已切换到 {model}', { model: next.name }), color: 'neutral', close: false, progress: false, orientation: 'horizontal' })
}, { immediate: true })

watch([hasRefVideo, models], ([on, list]) => {
  if (!on)
    return
  if (!list.length) {
    toast.add({ title: t('暂无支持参考视频的模型，请联系运营开通'), color: 'neutral', close: false, progress: false, orientation: 'horizontal' })
    return
  }
  if (list.some(item => item.id === modelId.value))
    return
  const hit = matchListedModel(list, String(props.model || modelId.value || ''))
  if (hit) {
    applyModel(hit.id, { persist: !writeBlocked.value })
    return
  }
  if (writeBlocked.value)
    return
  const next = list[0]!
  applyModel(next.id)
  toast.add({ title: t('连了参考视频，已切换到支持参考视频的 {model}', { model: next.name }), color: 'neutral', close: false, progress: false, orientation: 'horizontal' })
}, { immediate: true })

/** 积分预估：按 GET /generation/models 附带的单价 × 参数；运营未定价显示「未定价」 */
const zapCost = computed<number | string>(() => {
  const m = currentApiModel.value
  if (!m)
    return t('未定价')
  if (!m.priced)
    return t('未定价')
  // 与服务端 EstimateTaskPoints 一致：促销期内按 effective_* 单价（会员取会员实际价）
  const quota = generationModels.value.find(item => item.model === m.model) ?? m
  const prompt = isAudio.value ? buildAudioPrompt(audioKind.value, props.prompt, audioMood.value) : props.prompt
  if (modelFreeCovers(quota, props.params ?? {}, prompt))
    return freeQuotaLabel(quota, t)
  const unitPrice = effectiveUnitPrice(m, isMember.value)
  const inputImages = props.attachThumbs.filter(item => item.kind === 'image').length + subjectRefCount.value
  // 图片：输出尺寸档 + 输入图数量，与服务端 ImageChargeFactor 同一口径
  if (isImage.value) {
    const params = generationParams()
    return estimateImagePoints(m, isMember.value, params, withStyleRefs(inputImages, props.styleRefCount), Number(params.count))
  }
  // 智能时长（-1）服务端按模型最长一档预扣
  const seconds = videoSeconds.value === -1 ? (m.smart_duration_seconds || smartDurationSeconds(m.durations)) : videoSeconds.value < 1 ? estimateSecondDuration(videoSeconds.value) : videoSeconds.value
  if (isAudio.value)
    return estimateAudioPoints(unitPrice, m.unit, props.params ?? {}, prompt)
  const resolution = (isVideo.value || isDirector.value) && videoResItems.value.includes(videoRes.value) ? videoRes.value : ''
  const inputSeconds = hasRefVideo.value
    ? props.attachThumbs.reduce((sum, item) => sum + (item.kind === 'video' ? Number(item.duration) || 0 : 0), 0)
    : 0
  const images = inputImages || Number(props.attachThumbs.some(item => item.key === 'first'))
  const hasAudioOut = isTalkingMode.value || ((isVideo.value || isDirector.value) && showVideoAudio.value && audioOn.value)
  const factor = priceFactorOf(m.price_factors, resolution, hasRefVideo.value, seconds, inputSeconds, m.model, images, hasAudioOut)
  return estimateTaskPoints(unitPrice, m.unit, 1, seconds, factor)
})
/** 把「预计扣 {n} 积分」拆开，数字单独占一位，文案本身不跟着卸载 */
const COST_SLOT = '\uE000'
const costPhrase = computed(() => {
  const text = t(currentApiModel.value?.unit === 'million_tokens' ? 'tokenBilling.cap' : '预计扣 {n} 积分', { n: COST_SLOT })
  const at = text.indexOf(COST_SLOT)
  if (at < 0)
    return { before: text, after: '' }
  return { before: text.slice(0, at), after: text.slice(at + COST_SLOT.length) }
})
/**
 * 列表价还是 0、详情还没到：数字先空着。
 * 详情到了仍是 0（真免费）才把 0 显示出来。整句文案不卸。
 */
const costNumberPending = computed(() => {
  if (typeof zapCost.value !== 'number' || zapCost.value > 0)
    return false
  void modelDetailTick.value
  return !detailHasPricing(peekModelDetail(modelId.value))
})
/** 当前模型促销中（生成按钮旁的预估高亮） */
const zapPromo = computed(() => {
  const m = currentApiModel.value
  return Boolean(m?.priced && modelPromoDisplay(m, isMember.value))
})
const countUnit = computed(() => {
  if (isAudio.value)
    return t('条')
  if (isImage.value)
    return t('张')
  return t('个')
})

// 节点 data.params / model 被跟练备好、工作流落图改写时同步面板。
watch(() => props.params, (params) => {
  if (!params)
    return
  const nextRatio = nodeRatio(params)
  if (nextRatio && !isImage.value && ratioItems.value.includes(nextRatio)) {
    ratioTouched.value = true
    ratio.value = nextRatio
  }
  if (params.duration !== undefined && params.duration !== null && params.duration !== '')
    specChosen.duration = true
  if (typeof params.resolution === 'string' && params.resolution.trim())
    specChosen.resolution = true
  if (typeof params.audio === 'boolean') {
    audioTouched.value = true
    audioOn.value = params.audio
  }
  if (typeof params.prompt_extend === 'boolean') {
    promptExtendTouched.value = true
    promptExtend.value = params.prompt_extend
  }
  if (typeof params.watermark === 'boolean') {
    watermarkTouched.value = true
    watermarkOn.value = params.watermark
  }
  if (imageSpec.value.declared) {
    const next = { ...imageValues.value }
    const touched = { ...imageTouched.value }
    for (const field of imageSpec.value.fields) {
      const stored = imageStored(field.name)
      if (typeof stored !== 'string' && typeof stored !== 'boolean' && typeof stored !== 'number')
        continue
      touched[field.name] = true
      next[field.name] = field === imageSizeField.value
        ? resolveCanvasImageSize(field, stored, isPanorama.value)
        : coerceImageValue(field, stored)
    }
    imageTouched.value = touched
    imageValues.value = next
  }
  if (videoExtra.value.length) {
    const next = { ...videoExtraValues.value }
    const touched = { ...videoExtraTouched.value }
    for (const field of videoExtra.value) {
      const stored = params[field.name]
      if (typeof stored !== 'string' && typeof stored !== 'boolean' && typeof stored !== 'number')
        continue
      touched[field.name] = true
      next[field.name] = coerceImageValue(field, stored)
    }
    videoExtraTouched.value = touched
    videoExtraValues.value = next
  }
  videoRes.value = paramText('resolution', videoRes.value)
  videoDuration.value = paramSeconds('duration', videoDuration.value)
  audioDuration.value = paramSeconds('duration', audioDuration.value)
  audioLang.value = paramText('lang', audioLang.value) || 'zh'
  audioVoice.value = typeof params.voice === 'string' ? params.voice : ''
  audioKind.value = parseAudioKind(params.audioKind)
  audioMood.value = parseAudioMood(params.mood) || (audioKind.value === 'bgm' ? 'pulse' : '')
}, { deep: true })

watch(() => String(props.model || ''), () => {
  syncModelFromNode()
})

watch(() => props.kind, (kind) => {
  syncModelFromNode(kind)
  closeMenus()
  if (kind !== 'image')
    count.value = 1
  if (kind === 'audio')
    void loadLangs()
})

watch(generationModels, () => {
  const wanted = String(props.model || '').trim()
  if (wanted || !models.value.some(item => item.id === modelId.value))
    syncModelFromNode()
})

onMounted(() => {
  void loadGenerationModels()
  if (isAudio.value)
    void loadLangs()
})


/** 生成参数：透传给 POST /user/task 的 params（API.md 1.4） */
function generationParams() {
  const params: Record<string, unknown> = { count: isImage.value && !isPanorama.value ? count.value : 1 }
  if (isImage.value)
    Object.assign(params, canvasFieldParams(imageSpec.value.fields, imageValues.value))
  if (isVideo.value || isDirector.value) {
    if (ratioItems.value.includes(ratio.value))
      params.ratio = ratio.value
    if (videoResItems.value.includes(videoRes.value))
      params.resolution = videoRes.value
    if (videoSeconds.value)
      params.duration = videoSeconds.value
  }
  if (isTalkingMode.value) {
    // 口播（API.md 24.9）：有首帧图（连线的图片 / 角色 / 主体）按首帧提交，否则走全能参考；强制带声
    const hasFrame = firstThumb.value?.kind === 'image' || extraThumbs.value.some(item => item.key === 'cast') || subjectIds.value.length > 0
    Object.assign(params, { mode: hasFrame ? 'i2v' : 'reference', audio: true, preset: TALKING_PRESET })
  }
  else if (isVideo.value || isDirector.value) {
    const spec = videoSpec.value
    params.mode = activeMode.value
    if (spec.audio === 'show')
      params.audio = audioOn.value
    if (spec.promptExtendDeclared)
      params.prompt_extend = promptExtend.value
    if (spec.watermarkDeclared)
      params.watermark = watermarkOn.value
    const seedRaw = seedText.value.trim()
    const seed = Number.parseInt(seedRaw)
    if (spec.seedDeclared && seedRaw !== '' && Number.isFinite(seed))
      params.seed = seed
    Object.assign(params, canvasFieldParams(videoExtra.value, videoExtraValues.value))
  }
  if (isAudio.value) {
    params.audioKind = audioKind.value
    if (audioDurationItems.value.includes(audioDuration.value))
      params.duration = Number.parseInt(audioDuration.value)
    if (audioKind.value === 'bgm' && audioMood.value)
      params.mood = audioMood.value
    if (audioUsesVoice(audioKind.value)) {
      if (audioLang.value)
        params.lang = audioLang.value
      const voice = selectedVoice.value
      if (voice)
        params.voice = voice
    }
  }
  return params
}

function generatePayload(): GeneratePayload {
  const payload: GeneratePayload = { model: modelId.value, params: generationParams() }
  if (isTalkingMode.value) {
    payload.prompt = buildTalkingPrompt({
      script: talking.value.script,
      tone: talking.value.tone,
      framing: talking.value.framing,
      subject: subjectChips.value[0]?.name,
      extra: props.prompt,
    })
  }
  if (canUseSubjects.value && subjectIds.value.length) {
    payload.subject_ids = [...subjectIds.value]
    const versions = lockedVersions(subjectIds.value)
    if (Object.keys(versions).length)
      payload.subject_versions = versions
    if (Object.keys(props.subjectLooks).length)
      payload.subject_looks = { ...props.subjectLooks }
  }
  if (isAudio.value && audioUsesVoice(audioKind.value)) {
    if (audioLang.value)
      payload.lang = audioLang.value
    const voice = selectedVoice.value
    if (voice)
      payload.voice = voice
  }
  const adjusted = takeSpecAdjusted()
  if (adjusted.length)
    payload.spec_adjusted = adjusted
  return payload
}

const promptInputRef = ref<{
  insertCameraMove: (id: string) => void
  focus: () => void
  replaceRange: (start: number, end: number, text?: string) => Promise<void>
  caretOffset: () => number
  setCaret: (offset: number) => void
} | null>(null)

function caretOffset() {
  return promptInputRef.value?.caretOffset() ?? (props.prompt || '').length
}

function setCaret(offset: number) {
  promptInputRef.value?.setCaret(offset)
}

function insertCameraMove(id: string) {
  promptInputRef.value?.insertCameraMove(id)
}

// ===== Slash 快捷入口 =====
const slashQuery = ref<string | null>(null)
const slashIndex = ref(0)
const slashOpen = computed({
  get: () => slashQuery.value !== null && slashItems.value.length > 0,
  set: (value: boolean) => {
    if (!value)
      slashQuery.value = null
  },
})
const slashItems = computed(() => filterSlashItems(props.kind, slashQuery.value || ''))

function onSlash(query: string | null) {
  slashQuery.value = query
  slashIndex.value = 0
}

function onSlashMove(delta: number) {
  slashIndex.value = moveSlashIndex(slashIndex.value, delta, slashItems.value.length)
}

function onSlashConfirm() {
  const item = slashItems.value[slashIndex.value] || slashItems.value[0]
  if (item)
    void pickSlash(item.key)
}

/** 挑中后先把 "/查询词" 从提示词里删掉，再走 chip 那条通道 */
async function pickSlash(key: string) {
  const input = promptInputRef.value
  slashQuery.value = null
  if (input) {
    const caret = input.caretOffset()
    const hit = slashQueryAt(props.prompt || '', caret)
    if (hit) {
      const next = clearSlashQuery(props.prompt || '', hit.start, caret)
      if (next.prompt !== props.prompt)
        await input.replaceRange(hit.start, caret)
    }
  }
  emit('chip', key)
}

/**
 * 重抽建议的落点（utils/canvas-reroll 的动作码）：换模型 / 改时长 / 挂主体 / 切模式都是面板里现成的入口，
 * 这里只是替用户把它打开。锁定 / 跟练时与手点一样不生效。
 */
function openModelMenu() {
  if (writeBlocked.value || noModels.value)
    return false
  if (!modelMenu.value)
    toggleModel()
  return true
}
function openSpecMenu() {
  if (writeBlocked.value || isText.value)
    return false
  if (!specMenu.value)
    toggleSpec()
  return true
}
function openSubjectPicker() {
  if (writeBlocked.value || !canUseSubjects.value)
    return false
  subjectPickerOpen.value = true
  return true
}
function pickSubjectAt(range: { start: number, end: number, text: string }) {
  if (openSubjectPicker())
    subjectMention.value = range
}
function closeSubjectPicker() {
  subjectPickerOpen.value = false
  subjectMention.value = null
}
function setVideoMode(id: string) {
  if (writeBlocked.value || !isVideo.value || !VIDEO_MODES.some(item => item.id === id))
    return false
  pickMode(id as VideoModeId)
  return true
}

defineExpose({ generatePayload: () => invalidSize.value ? undefined : generatePayload(), subjectRefCount, videoMode: activeMode, insertCameraMove, openModelMenu, openSpecMenu, openSubjectPicker, setVideoMode, caretOffset, setCaret })

watch(() => props.expanded, () => {
  closeMenus()
})

const talkingMenu = ref<'tone' | 'framing' | null>(null)

function closeMenus() {
  modelMenu.value = false
  modeMenu.value = false
  specMenu.value = false
  kindMenu.value = false
  talkingMenu.value = null
}

function toggleExpand() {
  closeMenus()
  emit('update:expanded', !props.expanded)
}

/** 把模型列表里当前选中项滚到中间：上下留白，滚动条不贴底 */
function scrollModelMenuToSelected() {
  const container = modelMenuRef.value
  if (!container)
    return
  const idx = models.value.findIndex(item => item.id === modelId.value)
  const el = idx >= 0 ? modelMenuItems.value[idx] : null
  if (!el)
    return
  const top = el.offsetTop
  const bottom = top + el.offsetHeight
  // 选中项刚好在可见区里就不动，避免每次打开都跳一下
  if (top >= container.scrollTop && bottom <= container.scrollTop + container.clientHeight)
    return
  // 居中：选中项中心对齐容器中心
  container.scrollTop = top + el.offsetHeight / 2 - container.clientHeight / 2
}

/** 选中模型再拉它的详情：列表里每项的副文案按缓存命中即时展示，没有就先空着，点中后再补 */
function toggleTalkingMenu(which: 'tone' | 'framing') {
  if (writeBlocked.value)
    return
  const next = talkingMenu.value === which ? null : which
  closeMenus()
  talkingMenu.value = next
}

function pickTalkingTone(id: TalkingData['tone']) {
  patchTalking({ tone: id })
  talkingMenu.value = null
}

function pickTalkingFraming(id: TalkingData['framing']) {
  patchTalking({ framing: id })
  talkingMenu.value = null
}

function toggleModel() {
  modeMenu.value = false
  specMenu.value = false
  kindMenu.value = false
  talkingMenu.value = null
  modelMenu.value = !modelMenu.value
  if (modelMenu.value) {
    warmModelIcons(models.value)
    nextTick(scrollModelMenuToSelected)
  }
}

watch(() => currentModel.value.icon, (icon) => {
  if (icon)
    void fetchLobeInlineSvg(icon)
}, { immediate: true })

watch(modelId, (id) => {
  loadedModelId.value = ''
  if (!id)
    return
  // 只拉选中模型的详情，不把整张列表的详情都拉一遍
  void loadModelDetail(id).then(() => {
    if (modelId.value !== id)
      return
    loadedModelId.value = id
    modelDetailTick.value += 1
  })
}, { immediate: true })

function toggleMode() {
  modelMenu.value = false
  specMenu.value = false
  kindMenu.value = false
  talkingMenu.value = null
  modeMenu.value = !modeMenu.value
}

function toggleSpec() {
  modelMenu.value = false
  modeMenu.value = false
  kindMenu.value = false
  talkingMenu.value = null
  specMenu.value = !specMenu.value
  if (specMenu.value)
    void pullModelPresets()
}

const PRESET_LOCAL = 'easytv-canvas-model-presets'
const PRESET_PREF = 'canvas.modelPresets'
const { isLoggedIn } = useAuth()
const modelPresetsAll = ref<CanvasModelPreset[]>([])
const presetName = ref('')
const presetNote = ref('')
const modelPresets = computed(() => presetsForModel(modelPresetsAll.value, modelId.value))

function readLocalPresets() {
  if (typeof localStorage === 'undefined')
    return []
  try {
    return parseModelPresets(localStorage.getItem(PRESET_LOCAL) || '') || []
  }
  catch {
    return []
  }
}

function writeLocalPresets(list: CanvasModelPreset[]) {
  try {
    localStorage.setItem(PRESET_LOCAL, JSON.stringify(list))
  }
  catch {
    // 忽略写不进的情况
  }
}

function persistModelPresets(list: CanvasModelPreset[]) {
  modelPresetsAll.value = list
  writeLocalPresets(list)
  if (!isLoggedIn.value)
    return
  preferenceApi.set(PRESET_PREF, list.length ? JSON.stringify(list) : '').catch(() => {})
}

async function pullModelPresets() {
  modelPresetsAll.value = readLocalPresets()
  if (!isLoggedIn.value)
    return
  try {
    const res = await preferenceApi.all()
    if (!res?.success || !res.data)
      return
    const cloud = parseModelPresets(res.data[PRESET_PREF])
    if (cloud) {
      modelPresetsAll.value = cloud
      writeLocalPresets(cloud)
      return
    }
    if (modelPresetsAll.value.length)
      preferenceApi.set(PRESET_PREF, JSON.stringify(modelPresetsAll.value)).catch(() => {})
  }
  catch {
    // 拉不到就用本机的
  }
}

function presetMeta(item: CanvasModelPreset) {
  const parts: string[] = []
  const ratio = nodeRatio(item.params)
  const resolution = item.params.resolution
  const duration = item.params.duration
  const quality = item.params.quality
  if (typeof ratio === 'string')
    parts.push(ratio)
  if (typeof resolution === 'string')
    parts.push(resolution)
  if (duration === -1)
    parts.push(t('智能'))
  else if (typeof duration === 'number' && duration > 0)
    parts.push(`${duration}s`)
  if (typeof quality === 'string')
    parts.push(quality)
  return parts.join(' · ')
}

function saveModelPreset() {
  const name = normalizePresetName(presetName.value)
  const model = modelId.value.trim()
  if (!name || !model) {
    presetNote.value = t('canvas.inspector.presetNameRequired')
    return
  }
  const params = capturePresetParams(generatePayload().params)
  if (!Object.keys(params).length) {
    presetNote.value = t('canvas.inspector.presetNothingToSave')
    return
  }
  const saved = upsertModelPreset(modelPresetsAll.value, {
    name,
    model,
    params,
    ...(isVideo.value ? { videoMode: activeMode.value } : {}),
  })
  persistModelPresets(saved.list)
  presetName.value = ''
  presetNote.value = saved.replaced ? t('canvas.inspector.presetUpdated', { name }) : t('canvas.inspector.presetSaved', { name })
}

function applyModelPreset(item: CanvasModelPreset) {
  if (writeBlocked.value)
    return
  const next: Record<string, unknown> = { ...(props.params || {}), ...item.params }
  if (typeof item.params.ratio === 'string') {
    const ratios = ratioItems.value
    const ratioNext = !modelOptionsReady.value || ratios.includes(item.params.ratio) ? item.params.ratio : (ratios[0] || item.params.ratio)
    ratio.value = ratioNext
    ratioTouched.value = true
    next.ratio = ratioNext
  }
  else if (typeof item.params.aspect_ratio === 'string') {
    delete next.ratio
  }
  if (typeof item.params.resolution === 'string') {
    const items = videoResItems.value
    const requested = item.params.resolution.trim()
    const resolution = items.find(value => value.toLowerCase() === requested.toLowerCase()) || (modelOptionsReady.value ? items[0] : '') || requested
    videoRes.value = resolution
    specChosen.resolution = true
    next.resolution = resolution
  }
  if (typeof item.params.duration === 'number') {
    const label = item.params.duration === -1 ? 'auto' : `${item.params.duration}s`
    const items = isAudio.value ? audioDurationItems.value : videoDurationValues(videoSpec.value)
    const duration = !modelOptionsReady.value || (label === 'auto' && videoSpec.value.smartDuration) || items.includes(label)
      ? label
      : (items[0] || label)
    if (isAudio.value)
      audioDuration.value = duration
    else
      videoDuration.value = duration
    specChosen.duration = true
    next.duration = duration === 'auto' ? -1 : Number.parseInt(duration) || item.params.duration
  }
  if (typeof next.audio === 'boolean') {
    audioTouched.value = true
    audioOn.value = next.audio
  }
  if (typeof next.prompt_extend === 'boolean') {
    promptExtendTouched.value = true
    promptExtend.value = next.prompt_extend
  }
  if (typeof next.watermark === 'boolean') {
    watermarkTouched.value = true
    watermarkOn.value = next.watermark
  }
  if (typeof item.params.audioKind === 'string')
    audioKind.value = parseAudioKind(item.params.audioKind)
  if (typeof item.params.mood === 'string')
    audioMood.value = parseAudioMood(item.params.mood) || audioMood.value
  if (typeof item.params.lang === 'string')
    audioLang.value = item.params.lang
  if (typeof item.params.voice === 'string')
    audioVoice.value = item.params.voice
  const sheets = Number(next.count)
  if (sheets === 1 || sheets === 2 || sheets === 4)
    count.value = sheets
  emit('update:params', next)
  if (item.videoMode && isVideo.value && modeSupported(item.videoMode))
    pickMode(item.videoMode as VideoModeId)
  presetNote.value = t('canvas.inspector.presetApplied', { name: item.name })
}

function removeModelPreset(id: string) {
  persistModelPresets(deleteModelPreset(modelPresetsAll.value, id))
  presetNote.value = ''
}

/** 把面板选中的模型写回节点；生成和估价都以节点上这一份为准 */
function applyModel(id: string, opts?: { persist?: boolean, remember?: boolean }) {
  if (!id)
    return
  if (id !== modelId.value && (isVideo.value || isDirector.value))
    pendingVideoModel = opts?.remember !== false && !writeBlocked.value ? id : ''
  modelId.value = id
  if (opts?.remember !== false)
    rememberModel(props.kind, id)
  if (opts?.persist === false || writeBlocked.value)
    return
  if (id !== String(props.model || '').trim())
    emit('update:model', id)
}

function syncModelFromNode(kind = props.kind) {
  const next = defaultModel(kind)
  if (!next) {
    modelId.value = ''
    return
  }
  applyModel(next, { persist: !writeBlocked.value && next !== String(props.model || '').trim(), remember: false })
}

function pickModel(id: string) {
  if (writeBlocked.value)
    return
  specDirty = true
  if (isImage.value && id !== modelId.value)
    pendingImageModel = id
  applyModel(id)
  modelMenu.value = false
}

function pickMode(id: VideoModeId) {
  if (writeBlocked.value)
    return
  if (isVideo.value && visibleModes.value.length && !modeSupported(id))
    return
  if (id === 't2v' && textModeBlocked.value)
    return
  modeMenu.value = false
  emit('update:videoMode', id)
}

/** 音频语种 / 音色 / 时长随画布保存：改完立刻写回 data.params，不只在点生成时才记 */
function onAudioVoice(value: string | number) {
  audioVoice.value = String(value)
  persistAudioParams()
}
function persistAudioParams() {
  if (writeBlocked.value || !isAudio.value)
    return
  const next: Record<string, unknown> = { ...(props.params || {}) }
  const duration = Number.parseInt(audioDuration.value)
  if (audioDurationItems.value.includes(audioDuration.value))
    next.duration = duration
  else
    delete next.duration
  next.audioKind = audioKind.value
  if (audioKind.value === 'bgm' && audioMood.value)
    next.mood = audioMood.value
  else
    delete next.mood
  if (audioUsesVoice(audioKind.value)) {
    if (audioLang.value)
      next.lang = audioLang.value
    const voice = selectedVoice.value
    if (voice)
      next.voice = voice
    else
      delete next.voice
  }
  else {
    delete next.lang
    delete next.voice
  }
  emit('update:params', next)
}

function setAudioDuration(item: string) {
  audioDuration.value = item
  chooseSpec('duration')
  persistAudioParams()
}

function setAudioLang(code: string) {
  audioLang.value = code
  persistAudioParams()
}

function toggleKind() {
  modelMenu.value = false
  specMenu.value = false
  talkingMenu.value = null
  kindMenu.value = !kindMenu.value
}

function setAudioKind(kind: AudioKind) {
  const prev = audioKind.value
  if (prev === kind) {
    kindMenu.value = false
    return
  }
  audioKind.value = kind
  if (kind === 'bgm') {
    if (!audioMood.value)
      audioMood.value = 'pulse'
    const nextPrompt = applyAudioMoodPrompt(props.prompt, audioMood.value)
    if (nextPrompt && nextPrompt !== props.prompt)
      emit('update:prompt', nextPrompt)
  }
  else {
    audioMood.value = ''
  }
  kindMenu.value = false
  persistAudioParams()
}

function setAudioMood(id: (typeof AUDIO_MOODS)[number]['id']) {
  const nextPrompt = applyAudioMoodPrompt(props.prompt, id, audioMood.value)
  audioMood.value = id
  if (nextPrompt !== props.prompt)
    emit('update:prompt', nextPrompt)
  persistAudioParams()
}

function onSend() {
  if (props.submitting || props.locked || props.sendLocked)
    return
  if (noModels.value) {
    toast.add({ title: noModelsText.value.toast, color: 'neutral', close: false, progress: false, orientation: 'horizontal' })
    return
  }
  if (talkingNoModel.value) {
    toast.add({ title: t('暂无原生带声的视频模型，请联系运营'), color: 'neutral', close: false, progress: false, orientation: 'horizontal' })
    return
  }
  if (talkingScriptEmpty.value) {
    toast.add({ title: t('请先填写口播台词'), color: 'neutral', close: false, progress: false, orientation: 'horizontal' })
    return
  }
  if (panoramaInvalid.value || mediaWarning.value || checkingImages.value)
    return
  emit('generate', generatePayload())
}

function onPanelPointer(event: PointerEvent) {
  const el = event.target as HTMLElement
  if (!el.closest('.canvas-inspector__model'))
    modelMenu.value = false
  if (!el.closest('.canvas-inspector__mode'))
    modeMenu.value = false
  if (!el.closest('.canvas-inspector__spec'))
    specMenu.value = false
  if (!el.closest('.canvas-inspector__talking-pick'))
    talkingMenu.value = null
}

/** 受控输入把值写回去时，浏览器会把光标放到开头。记下位置，渲染后再放回去。 */
function keepCaret(event: Event, apply: (value: string) => void) {
  const el = event.target as HTMLInputElement | HTMLTextAreaElement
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

function onInput(event: Event) {
  keepCaret(event, value => emit('update:prompt', value))
}

function focusPrompt(event: MouseEvent) {
  const target = event.target as HTMLElement
  if (target.closest('button') || target.tagName === 'TEXTAREA' || target.closest('[contenteditable="true"]'))
    return
  const el = (event.currentTarget as HTMLElement).querySelector('textarea, [contenteditable="true"]') as HTMLElement | null
  el?.focus()
}

function thumbSrc(url: string) {
  return ossImageDisplayUrl(resolveMediaUrl(url), 240)
}

function videoThumb(url: string) {
  return ossVideoSnapshotUrl(resolveMediaUrl(url), 0.04, 240)
}

function onThumbError(event: Event, url: string) {
  const img = event.target as HTMLImageElement | null
  const raw = resolveMediaUrl(url)
  if (img && img.getAttribute('src') !== raw)
    img.src = raw
}

const videoThumbMiss = ref<Record<string, boolean>>({})
function onVideoThumbError(key: string) {
  videoThumbMiss.value = { ...videoThumbMiss.value, [key]: true }
}

function onEsc(event: KeyboardEvent) {
  if (event.key !== 'Escape' || (!specMenu.value && !modelMenu.value && !modeMenu.value && !kindMenu.value && !talkingMenu.value))
    return
  event.stopPropagation()
  closeMenus()
}

/**
 * 节点检查器里除了能自己滚动的区域（提示词输入框、缩略图列表、各级下拉）之外，
 * 滚轮直接平移画布，不在检查器上卡住导致画布滚不动。
 */
const { panBy } = useVueFlow('easytv-canvas')
function onWheel(event: WheelEvent) {
  const el = event.target as HTMLElement | null
  if (!el)
    return
  // 这些元素自己吃滚轮：文本输入、自带滚动条的下拉 / 列表
  const lead = el.closest('.canvas-inspector__bar-lead')
  if (lead instanceof HTMLElement && lead.scrollWidth > lead.clientWidth + 1 && Math.abs(event.deltaX) >= Math.abs(event.deltaY))
    return
  if (el.closest('textarea, [contenteditable="true"], .canvas-inspector__models, .canvas-inspector__specs, .canvas-inspector__slash, .canvas-inspector__attach, .canvas-inspector__subjects, .canvas-inspector__talking-script'))
    return
  // 其余区域：阻止默认行为，把滚轮交给画布平移
  event.preventDefault()
  const zoom = 1
  // deltaY 正值是向下滚 → 画布向上（y 减）平移，与 pan-on-scroll 方向一致
  void panBy({ x: -event.deltaX / zoom, y: -event.deltaY / zoom })
}

onMounted(() => {
  window.addEventListener('keydown', onEsc, true)
  const root = inspectorRootRef.value
  if (root)
    root.addEventListener('wheel', onWheel, { passive: false })
})
onUnmounted(() => {
  window.removeEventListener('keydown', onEsc, true)
  const root = inspectorRootRef.value
  if (root)
    root.removeEventListener('wheel', onWheel)
})

const placeholder = computed(() => {
  if (isText.value)
    return t('描述你想要生成或修改的内容')
  if (isTalkingMode.value)
    return t('补充画面描述（可选），如：穿白衬衫，办公室背景')
  if (isVideo.value)
    return t('描述你想要生成的画面内容，{at}引用素材', { at: '@' })
  if (isAudio.value)
    return t(`canvas.audio.placeholder.${audioKind.value}`)
  if (isDirector.value)
    return t('描述镜头、角色走位和场景调度，如：角色从门口走向窗边')
  return t('可直接文字生图，或上传图片输入文字指令对图片进行编辑，如：将背景改为雪夜')
})
</script>

<template>
  <Teleport to="body" :disabled="!expanded">
  <div
    v-if="expanded"
    class="canvas-inspector-mask"
    @pointerdown="emit('update:expanded', false)"
  />
  <div
    ref="inspectorRootRef"
    class="canvas-inspector nodrag nopan"
    data-guide="inspector"
    :class="{ 'is-open': expanded, 'is-media': isMedia, 'is-roomy': isRoomy, 'is-video': isVideo, 'is-image': isImage, 'is-audio': isAudio, 'is-director': isDirector, 'is-text': isText, 'is-over-mark': overMark, 'is-write-blocked': writeBlocked, 'is-locked': locked }"
    :style="expanded ? undefined : panelStyle ?? undefined"
    @pointerdown.stop="onPanelPointer"
    @dblclick.stop
  >
    <div class="canvas-inspector__tools">
      <button
        type="button"
        class="canvas-inspector__chip"
        :class="{ 'is-on': locked }"
        :disabled="readonly"
        :title="readonlyTitle || t('canvas.lock.hint')"
        @click="emit('toggle-lock')"
      >
        <UIcon :name="locked ? 'i-lucide-lock' : 'i-lucide-lock-open'" class="size-3.5" />
        {{ locked ? t('canvas.lock.unlock') : t('canvas.lock.lock') }}
      </button>
      <!-- 运镜 chip 单独走一条静态锚点分支：跟练的 inspector-cam 要落在它身上（设计 §四 #10） -->
      <template v-for="chip in chips" :key="chip.key">
        <button
          v-if="chip.key === 'cam'"
          type="button"
          class="canvas-inspector__chip"
          data-guide="inspector-cam"
          :class="{ 'is-on': chipOn(chip.key) }"
          :disabled="writeBlocked"
          :title="writeBlockedTitle"
          @click="emit('chip', chip.key)"
        >
          <UIcon :name="chipOn(chip.key) ? 'i-lucide-check' : chip.icon" class="size-3.5" />
          {{ chipOn(chip.key) ? chipOnLabel(chip) : chip.label }}
        </button>
        <button
          v-else
          type="button"
          class="canvas-inspector__chip"
          :class="{ 'is-on': chipOn(chip.key) }"
          :disabled="writeBlocked"
          :title="writeBlockedTitle"
          @click="emit('chip', chip.key)"
        >
          <UIcon :name="chipOn(chip.key) ? 'i-lucide-check' : chip.icon" class="size-3.5" />
          {{ chipOn(chip.key) ? chipOnLabel(chip) : chip.label }}
        </button>
      </template>
      <button
        v-if="canUseSubjects"
        type="button"
        class="canvas-inspector__chip"
        data-guide="inspector-subject"
        :class="{ 'is-on': subjectIds.length > 0 }"
        :disabled="writeBlocked"
        :title="writeBlockedTitle"
        @click="subjectPickerOpen = true"
      >
        <UIcon :name="subjectIds.length ? 'i-lucide-check' : 'i-lucide-users-round'" class="size-3.5" />
        {{ subjectIds.length ? t('已引用 {n} 个主体', { n: subjectIds.length }) : t('主体') }}
      </button>
      <CanvasNodeCandidates
        v-if="candidates.length"
        :items="candidates"
        :kind="kind"
        :current="candidateCurrent"
        :disabled="candidatesDisabled || writeBlocked"
        :disabled-title="writeBlockedTitle || (candidatesDisabled ? t('canvas.candidates.blocked') : undefined)"
        @pick="emit('pick-candidate', $event)"
      />
      <button
        type="button"
        class="canvas-inspector__expand"
        :aria-label="expanded ? t('收起') : t('展开')"
        :disabled="readonly"
        @click="toggleExpand"
      >
        <UIcon :name="expanded ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'" class="size-3.5" />
      </button>
    </div>

    <div class="canvas-inspector__body">
      <div v-if="isMedia" class="canvas-inspector__attach">
        <span v-if="isFrameMode" class="canvas-inspector__frame" :class="{ 'is-unsupported': Boolean(firstFrameBan) }">
          <span v-if="firstThumb" class="canvas-inspector__thumb" :class="{ 'is-unsupported': Boolean(firstFrameBan) }" :title="firstFrameBan || t('首帧')">
            <button type="button" class="canvas-inspector__thumb-hit" :aria-label="firstFrameBan || t('首帧')" @click="refMissing('first_frame') ? undefined : emit('chip', 'first')">
              <img :src="thumbSrc(firstThumb.url)" alt="" draggable="false" @error="onThumbError($event, firstThumb.url)">
            </button>
            <i v-if="firstFrameBan" class="canvas-inspector__ban" aria-hidden="true"><UIcon name="i-lucide-x" class="size-3.5" /></i>
            <button type="button" class="canvas-inspector__thumb-x" :aria-label="t('移除')" @click.stop="emit('clear-chip', firstThumb.key)">
              <UIcon name="i-lucide-x" class="size-3" />
            </button>
          </span>
          <button v-else type="button" class="canvas-inspector__add" :class="{ 'is-unsupported': Boolean(firstFrameBan) }" :disabled="Boolean(firstFrameBan)" :aria-label="firstFrameBan || t('选择首帧')" :title="firstFrameBan || t('选择首帧')" @click="emit('chip', 'first')">
            <UIcon name="i-lucide-plus" class="size-5" />
            <i v-if="firstFrameBan" class="canvas-inspector__ban" aria-hidden="true"><UIcon name="i-lucide-x" class="size-3.5" /></i>
          </button>
          <em>{{ firstFrameBan ? t('canvas.inspector.noFirstFrame') : t('首帧') }}</em>
        </span>
        <span v-if="isFl2vMode" class="canvas-inspector__frame" :class="{ 'is-unsupported': Boolean(lastFrameBan) }">
          <span v-if="lastThumb" class="canvas-inspector__thumb" :class="{ 'is-unsupported': Boolean(lastFrameBan) }" :title="lastFrameBan || t('尾帧')">
            <button type="button" class="canvas-inspector__thumb-hit" :aria-label="lastFrameBan || t('尾帧')" @click="refMissing('last_frame') ? undefined : emit('chip', 'last')">
              <img :src="thumbSrc(lastThumb.url)" alt="" draggable="false" @error="onThumbError($event, lastThumb.url)">
            </button>
            <i v-if="lastFrameBan" class="canvas-inspector__ban" aria-hidden="true"><UIcon name="i-lucide-x" class="size-3.5" /></i>
            <button type="button" class="canvas-inspector__thumb-x" :aria-label="t('移除')" @click.stop="emit('clear-chip', lastThumb.key)">
              <UIcon name="i-lucide-x" class="size-3" />
            </button>
          </span>
          <button v-else type="button" class="canvas-inspector__add" :class="{ 'is-unsupported': Boolean(lastFrameBan) }" :disabled="Boolean(lastFrameBan)" :aria-label="lastFrameBan || t('选择尾帧')" :title="lastFrameBan || t('选择尾帧')" @click="emit('chip', 'last')">
            <UIcon name="i-lucide-plus" class="size-5" />
            <i v-if="lastFrameBan" class="canvas-inspector__ban" aria-hidden="true"><UIcon name="i-lucide-x" class="size-3.5" /></i>
          </button>
          <em>{{ lastFrameBan ? t('canvas.inspector.noLastFrame') : t('尾帧') }}</em>
        </span>
        <span
          v-for="item in displayThumbs"
          :key="item.key"
          class="canvas-inspector__thumb"
          :class="{ 'is-unsupported': Boolean(thumbBan(item)) }"
          :title="thumbBan(item) || item.label"
        >
          <button
            type="button"
            class="canvas-inspector__thumb-hit"
            :aria-label="item.label"
            @click="emit('chip', item.key)"
          >
            <img
              v-if="item.kind === 'image'"
              :src="thumbSrc(item.url)"
              alt=""
              draggable="false"
              @error="onThumbError($event, item.url)"
            >
            <img
              v-else-if="item.kind === 'video' && videoThumb(item.url) && !videoThumbMiss[item.key]"
              :src="videoThumb(item.url)"
              alt=""
              draggable="false"
              @error="onVideoThumbError(item.key)"
            >
            <video
              v-else-if="item.kind === 'video'"
              :src="resolveMediaUrl(item.url)"
              muted
              playsinline
              preload="none"
            />
            <span v-else class="canvas-inspector__thumb-audio">
              <UIcon name="i-lucide-audio-lines" class="size-5" />
            </span>
          </button>
          <i v-if="thumbBan(item)" class="canvas-inspector__ban" aria-hidden="true"><UIcon name="i-lucide-x" class="size-3.5" /></i>
          <button
            type="button"
            class="canvas-inspector__thumb-x"
            :aria-label="t('移除')"
            @click.stop="emit('clear-chip', item.key)"
          >
            <UIcon name="i-lucide-x" class="size-3" />
          </button>
        </span>
        <span
          v-if="!isFrameMode"
          class="canvas-inspector__add-wrap"
          :class="{ 'is-full': Boolean(refAddBlocked) }"
        >
          <button
            type="button"
            class="canvas-inspector__add"
            :class="{ 'is-full': Boolean(refAddBlocked) }"
            :disabled="Boolean(refAddBlocked)"
            :aria-label="refAddBlocked || t('添加参考')"
            :title="refAddBlocked || t('添加参考')"
            @click="emit('chip', 'ref-local')"
          >
            <UIcon name="i-lucide-plus" class="size-5" />
          </button>
          <div v-if="!refAddBlocked" class="canvas-inspector__add-menu nowheel" @pointerdown.stop>
            <button type="button" @click.stop="emit('chip', 'ref-local')">
              <UIcon name="i-lucide-upload" class="size-3.5" />
              {{ t('从本地上传') }}
            </button>
            <button type="button" @click.stop="emit('chip', 'ref-asset')">
              <UIcon name="i-lucide-folder-input" class="size-3.5" />
              {{ t('从资产选择') }}
            </button>
            <button type="button" @click.stop="emit('chip', 'ref-canvas')">
              <UIcon name="i-lucide-layout-grid" class="size-3.5" />
              {{ t('从画布选择') }}
            </button>
          </div>
        </span>
        <p v-if="refAddBlocked && !refBanNote" class="canvas-inspector__note">{{ refAddBlocked }}</p>
        <p v-else-if="imageRefLimit && !refBanNote" class="canvas-inspector__note">{{ imageRefLimit }}</p>
        <p v-if="refBanNote" class="canvas-inspector__note is-warn">{{ refBanNote }}</p>
      </div>
      <div v-if="showTagRow" class="canvas-inspector__subjects">
        <span v-for="item in subjectChips" :key="item.id" class="canvas-inspector__subject" :title="item.name">
          <img v-for="ref in item.refs" :key="ref.asset_id || ref.url" :src="thumbSrc(ref.url)" :title="ref.label || t('assets.subject.selectedRefs')" :alt="ref.label" draggable="false">
          <UIcon v-if="!item.refs.length" name="i-lucide-users-round" class="size-3.5" />
          <b>{{ item.name }}{{ item.look ? ' · ' + item.look : '' }}</b>
          <UIcon v-if="item.voice" name="i-lucide-audio-lines" class="size-3.5" :title="t('assets.subject.voiceHint')" />
          <small v-if="item.locked" class="canvas-inspector__subject-ver">v{{ item.locked }}</small>
          <button v-if="item.outdated" type="button" class="canvas-inspector__subject-up" :title="t('主体已更新到 v{n}，点击改用新版本', { n: item.latest })" @click.stop="upgradeSubject(item.id)">
            {{ t('更新到 v{n}', { n: item.latest }) }}
          </button>
          <button type="button" :aria-label="t('移除')" @click.stop="removeSubject(item.id)">
            <UIcon name="i-lucide-x" class="size-3" />
          </button>
        </span>
        <em v-if="canUseSubjects && subjectChips.length">{{ t('引用主体后会自动带上参考图并补充描述') }}</em>
      </div>
      <div v-if="isTalkingMode" class="canvas-inspector__talking">
        <div class="canvas-inspector__talking-script-wrap">
          <textarea
            class="canvas-inspector__talking-script nowheel"
            data-guide="inspector-talking"
            :value="talking.script"
            :maxlength="TALKING_SCRIPT_MAX"
            :rows="expanded ? 6 : 3"
            :placeholder="t('输入要说的台词（必填，最多 {n} 字）', { n: TALKING_SCRIPT_MAX })"
            :readonly="writeBlocked"
            @input="onTalkingScript"
          />
          <em class="canvas-inspector__talking-count">{{ talking.script.length }}/{{ TALKING_SCRIPT_MAX }}</em>
        </div>
        <div class="canvas-inspector__talking-row">
          <div class="canvas-inspector__talking-pick">
            <button type="button" class="canvas-inspector__talking-chip" :class="{ 'is-on': talkingMenu === 'tone' }" :disabled="writeBlocked" @click="toggleTalkingMenu('tone')">
              <span>{{ t('语气') }}</span>
              {{ t(talkingToneLabel(talking.tone)) }}
              <UIcon :name="talkingMenu === 'tone' ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3" />
            </button>
            <div v-if="talkingMenu === 'tone'" class="canvas-inspector__models is-menu nowheel" @pointerdown.stop @wheel.stop>
              <button
                v-for="item in TALKING_TONES"
                :key="item.id"
                type="button"
                :class="{ 'is-on': talking.tone === item.id }"
                @click="pickTalkingTone(item.id)"
              >
                {{ t(item.label) }}
              </button>
            </div>
          </div>
          <div class="canvas-inspector__talking-pick">
            <button type="button" class="canvas-inspector__talking-chip" :class="{ 'is-on': talkingMenu === 'framing' }" :disabled="writeBlocked" @click="toggleTalkingMenu('framing')">
              <span>{{ t('景别') }}</span>
              {{ t(talkingFramingLabel(talking.framing)) }}
              <UIcon :name="talkingMenu === 'framing' ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3" />
            </button>
            <div v-if="talkingMenu === 'framing'" class="canvas-inspector__models is-menu nowheel" @pointerdown.stop @wheel.stop>
              <button
                v-for="item in TALKING_FRAMINGS"
                :key="item.id"
                type="button"
                :class="{ 'is-on': talking.framing === item.id }"
                @click="pickTalkingFraming(item.id)"
              >
                {{ t(item.label) }}
              </button>
            </div>
          </div>
          <button type="button" class="canvas-inspector__talking-chip" :title="writeBlocked ? (writeBlockedTitle || t('点击改时长档')) : t('点击改时长档')" :disabled="writeBlocked" @click="toggleSpec">
            <UIcon name="i-lucide-clock-3" class="size-3.5" />
            {{ talkingManualSeconds ? t('时长 {n} 秒（手动）', { n: talkingManualSeconds }) : t('自动时长 {n} 秒', { n: talkingAutoSeconds }) }}
          </button>
        </div>
        <p v-if="talkingNoModel" class="canvas-inspector__note is-warn">{{ t('暂无原生带声的视频模型，请联系运营') }}</p>
      </div>
      <div class="canvas-inspector__compose" @click="focusPrompt">
        <p v-if="retakeClip" class="canvas-inspector__retake-line">
          {{ t('把') }}
          <span class="canvas-inspector__retake-chip">{{ retakeClip.label }}</span>
          {{ t('中') }}
          <span class="canvas-inspector__retake-chip">
            <UIcon name="i-lucide-clock-3" class="size-3.5" />
            {{ retakeClip.range }}
          </span>
        </p>
        <CanvasPromptInput
          v-if="isVideo || isImage"
          ref="promptInputRef"
          data-guide="inspector-prompt"
          v-model:slash-open="slashOpen"
          :model-value="prompt"
          :placeholder="placeholder"
          :readonly="writeBlocked"
          :camera-move="cameraMove"
          :marks="markElements"
          :refs="refs"
          @update:model-value="emit('update:prompt', $event)"
          @open-cam="emit('chip', 'cam')"
          @remove-mark="emit('remove-mark', $event)"
          @slash="onSlash"
          @slash-move="onSlashMove"
          @slash-confirm="onSlashConfirm"
          @pick-ref="emit('chip', $event === 'canvas' ? 'ref-canvas' : 'ref-asset')"
          @pick-subject="pickSubjectAt"
        />
        <textarea
          v-else
          data-canvas-inspector-input
          data-guide="inspector-prompt"
          :value="prompt"
          :rows="expanded ? 10 : isText || isRoomy ? 5 : 3"
          :placeholder="placeholder"
          :readonly="writeBlocked"
          @input="onInput"
        />
        <!-- Slash 面板：打 "/" 唤起当前节点能用的能力 -->
        <div v-if="slashOpen" class="canvas-inspector__slash nowheel" @pointerdown.stop @wheel.stop>
          <p>{{ t('快捷能力，↑↓ 选择，回车确认') }}</p>
          <button
            v-for="(item, index) in slashItems"
            :key="item.key"
            type="button"
            :class="{ 'is-on': index === slashIndex }"
            @mouseenter="slashIndex = index"
            @pointerdown.prevent="pickSlash(item.key)"
          >
            <UIcon :name="item.icon" class="size-4" />
            <span>
              <strong>{{ t(item.label) }}</strong>
              <em>{{ t(item.hint) }}</em>
            </span>
          </button>
        </div>
      </div>
    </div>

    <div class="canvas-inspector__bar">
      <div class="canvas-inspector__bar-lead">
      <div v-if="!noModels" class="canvas-inspector__model">
        <button type="button" class="canvas-inspector__model-btn" data-guide="inspector-model" :disabled="writeBlocked" :title="writeBlockedTitle" @click="toggleModel">
          <CanvasModelIcon :icon="currentModel.icon" :fallback="currentModel.name" />
          <span class="canvas-inspector__model-name">{{ currentModel.name }}</span>
          <i v-if="currentModel.warn" class="canvas-inspector__model-warn">{{ t('近期失败多') }}</i>
          <UIcon :name="expanded || modelMenu ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
          <span v-if="!modelMenu && !specMenu && currentModel.desc" class="canvas-tip canvas-tip--up canvas-tip--model">
            <span>{{ currentModel.desc }}</span>
          </span>
        </button>
        <div v-if="modelMenu" ref="modelMenuRef" class="canvas-inspector__models nowheel" @pointerdown.stop @wheel.stop>
          <p v-if="talkingNoModel" class="canvas-inspector__note is-warn">{{ t('暂无原生带声的视频模型，请联系运营') }}</p>
          <button
            v-for="item in models"
            :key="item.id"
            ref="modelMenuItems"
            type="button"
            :class="{ 'is-on': modelId === item.id }"
            @click="pickModel(item.id)"
          >
            <CanvasModelIcon :icon="item.icon" :fallback="item.name" />
            <span>
              <strong>{{ item.name }}</strong>
              <i v-if="item.warn" class="canvas-inspector__model-warn">{{ t('近期失败多') }}</i>
              <em v-if="item.desc">{{ item.desc }}</em>
              <small v-if="item.vendorInfo" class="canvas-inspector__model-vendor">{{ item.vendorInfo }}</small>
              <small v-if="item.keep" class="canvas-inspector__model-vendor">
                {{ t('canvas.keep.line', { rate: item.keep.rate, n: item.keep.pulls }) }}
              </small>
              <small v-if="item.promo" class="canvas-promo">
                <s>{{ item.promo.origin }}</s>
                {{ t('{n} 积分/{unit}', { n: item.promo.price, unit: t(item.promo.unit) }) }}
                <i class="canvas-promo__chip">{{ item.promo.label || t('促销') }}</i>
              </small>
            </span>
          </button>
        </div>
      </div>
      <CanvasNoModelsHint v-else />

      <i v-if="isVideo && !noModels && visibleModes.length" class="canvas-inspector__split" />
      <div v-if="isVideo && visibleModes.length" class="canvas-inspector__mode">
        <button type="button" class="canvas-inspector__meta" data-guide="inspector-mode" :disabled="writeBlocked" :title="writeBlockedTitle" @click="toggleMode">
          <UIcon :name="currentMode.icon" class="size-3.5" />
          {{ currentMode.label }}
          <UIcon :name="modeMenu ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
          <span v-if="!modeMenu && modeAside" class="canvas-tip canvas-tip--up canvas-tip--wrap">{{ modeAside }}</span>
        </button>
        <div v-if="modeMenu" class="canvas-inspector__models is-menu nowheel" @pointerdown.stop @wheel.stop>
          <p class="canvas-inspector__mode-title">{{ t('canvas.inspector.videoModeTitle') }}</p>
          <button
            v-for="item in visibleModes"
            :key="item.id"
            type="button"
            :class="{ 'is-on': activeMode === item.id }"
            :disabled="item.id === 't2v' && textModeBlocked"
            :title="item.id === 't2v' && textModeBlocked ? t('canvas.inspector.removeImagesForText') : undefined"
            class="disabled:cursor-not-allowed disabled:opacity-50"
            @click="pickMode(item.id)"
          >
            <UIcon :name="item.icon" class="size-3.5" />
            {{ item.label }}
          </button>
        </div>
      </div>
      <i v-if="isAudio && !noModels" class="canvas-inspector__split" />
      <div v-if="isAudio" class="canvas-inspector__mode">
        <button type="button" class="canvas-inspector__meta" data-guide="inspector-audio-kind" :disabled="writeBlocked" :title="writeBlockedTitle" @click="toggleKind">
          {{ t(`canvas.audio.kind.${audioKind}`) }}
          <UIcon :name="kindMenu ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
        </button>
        <div v-if="kindMenu" class="canvas-inspector__models is-menu nowheel" @pointerdown.stop @wheel.stop>
          <button
            v-for="item in AUDIO_KINDS"
            :key="item"
            type="button"
            :class="{ 'is-on': audioKind === item }"
            @click="setAudioKind(item)"
          >
            {{ t(`canvas.audio.kind.${item}`) }}
          </button>
        </div>
      </div>

      <i v-if="isMedia && (!noModels || isVideo || isAudio)" class="canvas-inspector__split" />
      <div v-if="isMedia" class="canvas-inspector__spec">
        <button type="button" class="canvas-inspector__meta" data-guide="inspector-audio" :class="{ 'is-on': specMenu }" :disabled="writeBlocked" :title="writeBlockedTitle || specSummary" @click="toggleSpec">
          <i v-if="(isVideo || isDirector) && ratioItems.length" class="canvas-inspector__ratio-mini" :style="ratioBox(ratio)" />
          <span class="canvas-inspector__spec-text">{{ specSummary }}</span>
          <UIcon
            v-if="isVideo && showVideoAudio"
            :name="audioOn || isTalkingMode ? 'i-lucide-volume-2' : 'i-lucide-volume-x'"
            class="size-3.5"
          />
          <UIcon :name="specMenu ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
        </button>
        <div v-if="specMenu" class="canvas-inspector__specs" @pointerdown.stop>
          <template v-if="isImage">
            <p v-if="panoramaNoSize" class="canvas-inspector__note">{{ t('canvas.inspector.modelNoPanoramaSize') }}</p>
            <p v-else-if="panoramaInvalid" class="canvas-inspector__note">{{ t('canvas.inspector.noPanoramaSize') }}</p>
            <CanvasImageSize
              v-if="imageSizeField"
              :field="imageSizeField"
              :value="imageSizeValue"
              :invalid="invalidSize"
              @input="editImageSize"
              @change="commitImageSize"
            />
            <div v-if="imageOtherFields.length" class="canvas-inspector__rows">
              <div v-for="field in imageOtherFields" :key="field.name" class="canvas-inspector__row">
                <span>{{ t(field.label) }}</span>
                <StudioSelect
                  v-if="field.kind === 'select'"
                  :model-value="String(imageValues[field.name] ?? field.defaultValue)"
                  :options="field.options.map(item => ({ value: item, label: item }))"
                  :sr-label="t(field.label)"
                  size="compact"
                  placement="up"
                  @update:model-value="setImageField(field.name, String($event))"
                />
                <button
                  v-else-if="field.kind === 'boolean'"
                  type="button"
                  class="canvas-inspector__switch"
                  role="switch"
                  :aria-label="t(field.label)"
                  :aria-checked="imageValues[field.name] === true"
                  :class="{ 'is-on': imageValues[field.name] === true }"
                  @click="setImageField(field.name, imageValues[field.name] !== true)"
                >
                  <i />
                </button>
                <input
                  v-else
                  class="canvas-inspector__text"
                  type="text"
                  :inputmode="field.kind === 'number' ? 'decimal' : 'text'"
                  :placeholder="field.kind === 'text' ? String(field.defaultValue || '') : undefined"
                  :value="imageValues[field.name] ?? ''"
                  @input="onImageTextInput(field, $event)"
                  @change="commitImageText(field, $event)"
                >
              </div>
            </div>
          </template>
          <template v-if="isVideo || isDirector">
            <div class="canvas-inspector__rows">
              <div v-if="ratioSelectOptions.length" class="canvas-inspector__row">
                <span>{{ t('比例') }}</span>
                <StudioSelect
                  :model-value="ratio"
                  :options="ratioSelectOptions"
                  :sr-label="t('比例')"
                  size="compact"
                  placement="up"
                  @update:model-value="pickRatio(String($event))"
                />
              </div>
              <div v-if="videoResOptions.length" class="canvas-inspector__row">
                <span>{{ t('分辨率') }}</span>
                <StudioSelect
                  :model-value="videoRes"
                  :options="videoResOptions"
                  :sr-label="t('分辨率')"
                  size="compact"
                  placement="up"
                  @update:model-value="pickVideoRes(String($event))"
                />
              </div>
              <div v-if="isTalkingMode && videoDurationNumbers.length" class="canvas-inspector__row">
                <span>{{ t('时长') }}</span>
                <StudioSelect
                  :model-value="talkingManualSeconds == null ? 'auto' : String(talkingManualSeconds)"
                  :options="talkingDurationOptions"
                  :sr-label="t('时长')"
                  size="compact"
                  placement="up"
                  @update:model-value="onTalkingDuration"
                />
              </div>
              <div v-else-if="!isTalkingMode && videoDurationOptions.length" class="canvas-inspector__row">
                <span>{{ t('时长') }}</span>
                <StudioSelect
                  :model-value="videoDuration"
                  :options="videoDurationOptions"
                  :sr-label="t('时长')"
                  size="compact"
                  placement="up"
                  @update:model-value="pickVideoDuration(String($event))"
                />
              </div>
              <div v-if="isVideo && !isTalkingMode && showVideoAudio" class="canvas-inspector__row">
                <span>{{ t('canvas.inspector.generateAudio') }}</span>
                <button
                  type="button"
                  class="canvas-inspector__switch"
                  role="switch"
                  :aria-label="t('canvas.inspector.generateAudio')"
                  :aria-checked="audioOn"
                  :class="{ 'is-on': audioOn }"
                  @click="setAudio(!audioOn)"
                >
                  <i />
                </button>
              </div>
            </div>
            <p v-if="modeAside" class="canvas-inspector__note">{{ modeAside }}</p>
            <p v-if="isTalkingMode" class="canvas-inspector__note">{{ t('按台词长度自动算档，口播固定带声') }}</p>
            <details v-if="videoAdvanced" class="canvas-inspector__advanced">
              <summary>
                <UIcon name="i-lucide-sliders-horizontal" class="size-4" />
                {{ t('canvas.inspector.advanced') }}
                <UIcon name="i-lucide-chevron-down" class="size-4 canvas-inspector__chevron" />
              </summary>
              <div class="canvas-inspector__rows">
                <div v-if="videoSpec.promptExtendDeclared" class="canvas-inspector__row">
                  <span>{{ t('canvas.inspector.smartRewrite') }}</span>
                  <button
                    type="button"
                    class="canvas-inspector__switch"
                    role="switch"
                    :aria-label="t('canvas.inspector.smartRewrite')"
                    :aria-checked="promptExtend"
                    :class="{ 'is-on': promptExtend }"
                    @click="setPromptExtend(!promptExtend)"
                  >
                    <i />
                  </button>
                </div>
                <div v-if="videoSpec.watermarkDeclared" class="canvas-inspector__row">
                  <span>{{ t('canvas.inspector.watermark') }}</span>
                  <button
                    type="button"
                    class="canvas-inspector__switch"
                    role="switch"
                    :aria-label="t('canvas.inspector.watermark')"
                    :aria-checked="watermarkOn"
                    :class="{ 'is-on': watermarkOn }"
                    @click="setWatermark(!watermarkOn)"
                  >
                    <i />
                  </button>
                </div>
                <label v-if="videoSpec.seedDeclared" class="canvas-inspector__row">
                  <span>{{ t('canvas.inspector.seed') }}</span>
                  <input
                    v-model="seedText"
                    class="canvas-inspector__text"
                    type="text"
                    inputmode="numeric"
                    :placeholder="t('canvas.inspector.emptyForAuto')"
                  >
                </label>
                <div v-for="field in videoExtra" :key="field.name" class="canvas-inspector__row">
                  <span>{{ t(field.label) }}</span>
                  <StudioSelect
                    v-if="field.kind === 'select'"
                    :model-value="String(videoExtraValues[field.name] ?? field.defaultValue)"
                    :options="field.options.map(item => ({ value: item, label: item }))"
                    :sr-label="t(field.label)"
                    size="compact"
                    placement="up"
                    @update:model-value="setVideoExtra(field.name, String($event))"
                  />
                  <button
                    v-else-if="field.kind === 'boolean'"
                    type="button"
                    class="canvas-inspector__switch"
                    role="switch"
                    :aria-label="t(field.label)"
                    :aria-checked="videoExtraValues[field.name] === true"
                    :class="{ 'is-on': videoExtraValues[field.name] === true }"
                    @click="setVideoExtra(field.name, videoExtraValues[field.name] !== true)"
                  >
                    <i />
                  </button>
                  <input
                    v-else
                    class="canvas-inspector__text"
                    type="text"
                    :inputmode="field.kind === 'number' ? 'decimal' : 'text'"
                    :value="videoExtraValues[field.name] ?? ''"
                    @input="setVideoExtra(field.name, ($event.target as HTMLInputElement).value)"
                    @change="commitVideoExtra(field, $event)"
                  >
                </div>
              </div>
            </details>
          </template>
          <template v-else-if="isAudio">
            <section v-if="audioDurationItems.length">
              <h4>{{ t('时长') }}</h4>
              <div class="canvas-inspector__picks">
                <button
                  v-for="item in audioDurationItems"
                  :key="item"
                  type="button"
                  :class="{ 'is-on': audioDuration === item }"
                  @click="setAudioDuration(item)"
                >
                  {{ item }}
                </button>
              </div>
            </section>
            <section v-if="audioKind === 'bgm'">
              <h4>{{ t('canvas.audio.mood.title') }}</h4>
              <div class="canvas-inspector__picks">
                <button
                  v-for="item in AUDIO_MOODS"
                  :key="item.id"
                  type="button"
                  :class="{ 'is-on': audioMood === item.id }"
                  @click="setAudioMood(item.id)"
                >
                  {{ t(`canvas.audio.mood.${item.id}`) }}
                </button>
              </div>
              <p class="canvas-inspector__note">{{ t('canvas.audio.noteBgm') }}</p>
            </section>
            <section v-if="audioUsesVoice(audioKind)">
              <h4>{{ t('语种') }}</h4>
              <div class="canvas-inspector__picks">
                <button
                  v-for="item in langs"
                  :key="item.code"
                  type="button"
                  :class="{ 'is-on': audioLang === item.code }"
                  @click="setAudioLang(item.code)"
                >
                  {{ item.label }}
                </button>
              </div>
              <p class="canvas-inspector__note">{{ t('非中文时服务端会先把台词翻译成该语种再配音') }}</p>
            </section>
            <section v-if="audioUsesVoice(audioKind) && audioVoiceField">
              <h4>{{ t('音色') }}</h4>
              <StudioSelect
                v-if="audioVoiceOptions.length"
                :model-value="selectedVoice"
                :options="audioVoiceSelectOptions"
                :sr-label="t('音色')"
                size="compact"
                placement="up"
                @update:model-value="onAudioVoice"
              />
              <input
                v-else
                v-model="audioVoice"
                class="canvas-inspector__text"
                maxlength="60"
                :placeholder="t('音色名，留空用模型默认音色')"
                @change="persistAudioParams"
                @blur="persistAudioParams"
              >
            </section>
            <p v-if="audioKind === 'sfx'" class="canvas-inspector__note">{{ t('canvas.audio.noteBgm') }}</p>
          </template>
          <section v-if="isImage && !isPanorama">
            <h4>{{ t('生成数量') }}</h4>
            <div class="canvas-inspector__picks">
              <button
                v-for="item in COUNT_ITEMS"
                :key="item"
                type="button"
                :class="{ 'is-on': count === item }"
                @click="count = item"
              >
                {{ item }}{{ countUnit }}
              </button>
            </div>
          </section>
          <section class="canvas-inspector__preset">
            <h4>{{ t('canvas.inspector.presetTitle') }}</h4>
            <p class="canvas-inspector__note">{{ t('canvas.inspector.presetHint') }}</p>
            <div v-if="modelPresets.length" class="canvas-inspector__preset-list">
              <div v-for="item in modelPresets" :key="item.id" class="canvas-inspector__preset-item">
                <button type="button" :disabled="writeBlocked" @click="applyModelPreset(item)">
                  <strong>{{ item.name }}</strong>
                  <small v-if="presetMeta(item)">{{ presetMeta(item) }}</small>
                </button>
                <button type="button" :aria-label="t('删除')" :disabled="writeBlocked" @click="removeModelPreset(item.id)">×</button>
              </div>
            </div>
            <form class="canvas-inspector__preset-save" @submit.prevent="saveModelPreset">
              <input
                v-model="presetName"
                class="canvas-inspector__text"
                maxlength="20"
                :placeholder="t('canvas.inspector.presetName')"
                :disabled="writeBlocked"
              >
              <button type="submit" class="canvas-inspector__meta" :disabled="writeBlocked || !presetName.trim()">{{ t('保存') }}</button>
            </form>
            <p v-if="presetNote" class="canvas-inspector__note">{{ presetNote }}</p>
          </section>
        </div>
      </div>
      </div>

      <div class="canvas-inspector__bar-tail">
      <button type="button" class="canvas-inspector__icon" :disabled="writeBlocked" :title="writeBlockedTitle" @click="emit('chip', 'prompt')">
        <UIcon name="i-lucide-quote" class="size-3.5" />
        <span class="canvas-inspector__icon-label">{{ t('提示词库') }}</span>
        <span class="canvas-tip canvas-tip--up canvas-inspector__icon-tip">{{ t('提示词库') }}</span>
      </button>
      <button
        v-if="(isVideo || isDirector) && !noModels"
        type="button"
        class="canvas-inspector__meta"
        :disabled="writeBlocked"
        :title="writeBlockedTitle || t('canvas.inspector.tuneHint')"
        @click="emit('chip', 'optimize')"
      >
        <UIcon name="i-lucide-sparkles" class="size-3.5" />
        <span class="canvas-inspector__icon-label">{{ t('canvas.inspector.tune') }}</span>
        <span class="canvas-tip canvas-tip--up canvas-inspector__icon-tip">{{ writeBlockedTitle || t('canvas.inspector.tune') }}</span>
      </button>
      <button v-if="!noModels && !readonly" type="button" class="canvas-inspector__icon canvas-inspector__cost" :class="{ 'is-promo': zapPromo }" :aria-label="t('额度')" @click="emit('quota')">
        <UIcon name="i-lucide-zap" class="size-4" />
        <span class="canvas-inspector__cost-text">
          <template v-if="typeof zapCost === 'number'">{{ costPhrase.before }}<span class="canvas-inspector__cost-num" :class="{ 'is-blank': costNumberPending }">{{ costNumberPending ? '' : zapCost }}</span>{{ costPhrase.after }}</template>
          <template v-else>{{ zapCost }}</template>
        </span>
        <i v-if="zapPromo" class="canvas-promo__chip">{{ currentModel.promo?.label || t('促销') }}</i>
        <span class="canvas-tip canvas-tip--up">{{ t('额度') }}</span>
      </button>
      <button
        type="button"
        class="canvas-inspector__send"
        data-guide="inspector-run"
        :aria-label="submitting ? t('生成中…') : panoramaNoSize ? t('canvas.inspector.modelNoPanoramaSize') : t('生成')"
        :disabled="noModels || talkingNoModel || submitting || locked || sendLocked || panoramaInvalid || checkingImages || Boolean(mediaWarning)"
        :title="mediaWarning"
        @click="onSend"
      >
        <UIcon :name="submitting ? 'i-lucide-loader-circle' : 'i-lucide-arrow-up'" class="size-4" :class="{ 'animate-spin': submitting }" />
        <span class="canvas-tip canvas-tip--up" :class="{ 'canvas-tip--wrap': panoramaNoSize }">{{ submitting ? t('生成中…') : panoramaNoSize ? t('canvas.inspector.modelNoPanoramaSize') : t('生成') }}</span>
      </button>
      </div>
    </div>
    <p v-if="modeHint" class="canvas-inspector__note is-warn">{{ modeHint.text }}</p>
  </div>
  <CanvasSubjectPicker
    :open="subjectPickerOpen"
    :selected="subjectIds"
    :rows="subjectRows"
    :looks="subjectLooks"
    :initial-keyword="subjectMention?.text"
    :max="MAX_SUBJECTS"
    @close="closeSubjectPicker"
    @update:selected="onSubjectPick"
  />
  </Teleport>
</template>
