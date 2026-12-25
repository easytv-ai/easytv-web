<script setup lang="ts">
import { tokenRateLabel } from '~/utils/model-price'
import assetApi from '~/api/asset'
import canvasApi from '~/api/canvas'
import projectApi from '~/api/project'
import taskApi from '~/api/task'
import { composeApi, screenplayApi } from '~/api/screenplay'
import type { DialogueShotsRequest, GenerationModel, Project, Screenplay, ScreenplayEstimate, ScreenplayPlan, Work } from '~/types/creative'
import { CREATE_ASPECTS, CREATE_MAX_INPUT, CREATE_SECONDS } from '~/components/create/CreateStepInput.vue'
import { groupLayerNodes, shotNoOf, type LayerFlowNode } from '~/utils/create-layer-nodes'
import { MergeVideoError, type MergeVideoProgress } from '~/utils/canvas-video-merge'
import { effectiveUnitPrice, estimateAudioPoints, estimateImagePoints, isGenerationModel } from '~/utils/model-price'
import { frameVideoPoints, planVideoOutput } from '~/utils/video-output'
import { hasNativeAudio } from '~/utils/canvas-talking'
import { resolveMediaUrl } from '~/utils/media'
import { shortModelName } from '~/utils/model-name'
import { normalizeDialogue, normalizeLangLines, normalizeStates, planForSave } from '~/utils/plan-dialogue'

const CreateLayers = defineAsyncComponent(() => import('~/components/create/CreateLayers.vue'))

const { t } = useI18n()

/**
 * 一句话成片向导（API.md 8.2）：输入 → 策划案 → 分层生成 → 合成 → 完成。
 * 匿名可看第 1 步，点「生成策划案」时 requireLogin；向导状态按策划案 id 存 sessionStorage，刷新 / ?screenplay= 深链可恢复。
 */
definePageMeta({
  layout: 'studio',
  keepalive: false,
})

usePageSeo('create')

const route = useRoute()
const router = useRouter()
const localePath = useLocalePath()
const toast = useToast()
const { confirm } = useConfirm()
const { isLoggedIn, requireLogin } = useRequireLogin()
const { track } = useTrack()
const { balance, isMember, refresh: refreshWallet } = useWallet()
const { openPricing } = usePricingModal()
// growth.compose_*_model：运营配的向导默认模型
const { growth, load: loadAppConfig } = useStudioAppConfig()

// 沿用会话里的步骤编号，合成前预览（4）和发布（5）在同一成片工作区切换。
type Stage = 1 | 2 | 3 | 4
type Step = Stage | 5
const STEPS: { step: Stage, label: string, icon: string }[] = [
  { step: 1, label: 'create.studio.story', icon: 'i-lucide-feather' },
  { step: 2, label: 'create.studio.plan', icon: 'i-lucide-panels-top-left' },
  { step: 3, label: 'create.studio.produce', icon: 'i-lucide-layers' },
  { step: 4, label: 'create.studio.publish', icon: 'i-lucide-film' },
]
const MODELS_KEY = 'easytv-create-models'
const CURRENT_KEY = 'easytv-create-current'

const pageRef = ref<HTMLElement | null>(null)
const step = ref<Step>(1)
const stage = computed(() => step.value === 5 ? 4 : step.value)
const showModels = ref(false)
const error = ref('')

function notify(title: string, color: 'neutral' | 'error' | 'success' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

// ---- 第 1 步：输入 ----
const input = ref('')
const targetSeconds = ref<number>(30)
const style = ref('')
const inputProjectId = ref(0)
const projects = ref<Project[]>([])
const creating = ref(false)
/** 沿用项目的剧集设定（API.md 27.3）：URL 带 use_bible=1（剧集设定页「新建一集」）时默认勾上 */
const useBible = ref(false)
/** 集号，空 = 自动排到项目下一集 */
const episodeNo = ref('')
const queryProjectId = Number(Array.isArray(route.query.project) ? route.query.project[0] : route.query.project) || 0

const DRAFT_KEY = 'easytv-create-draft'
/** 空值沿用模型推荐的画幅，明确选择的画幅在得到策划案后应用。 */
const draftAspect = ref('')

/** 匿名用户点「生成策划案」会跳登录，先把输入存起来，回来后恢复 */
function saveDraft() {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
      input: input.value,
      targetSeconds: targetSeconds.value,
      style: style.value,
      aspect: draftAspect.value || undefined,
      projectId: inputProjectId.value || undefined,
      useBible: useBible.value || undefined,
      episodeNo: episodeNo.value || undefined,
    }))
  }
  catch {
    // 忽略
  }
}

function restoreDraft() {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    if (!raw)
      return
    const draft = JSON.parse(raw) as {
      input?: string
      targetSeconds?: number
      style?: string
      aspect?: string
      projectId?: number
      useBible?: boolean
      episodeNo?: string
    }
    input.value = String(draft.input ?? '')
    if (CREATE_SECONDS.includes(Number(draft.targetSeconds) as (typeof CREATE_SECONDS)[number]))
      targetSeconds.value = Number(draft.targetSeconds)
    style.value = String(draft.style ?? '')
    draftAspect.value = CREATE_ASPECTS.some(item => item === draft.aspect) ? String(draft.aspect) : ''
    const projectId = Math.round(Number(draft.projectId))
    if (Number.isInteger(projectId) && projectId > 0)
      inputProjectId.value = projectId
    if (draft.useBible)
      useBible.value = true
    if (draft.episodeNo)
      episodeNo.value = String(draft.episodeNo)
    sessionStorage.removeItem(DRAFT_KEY)
  }
  catch {
    // 忽略
  }
}

async function loadProjects() {
  if (!isLoggedIn.value)
    return
  const res = await projectApi.list({ page: 1, page_size: 50 })
  if (res?.success && res.data)
    projects.value = res.data.items
  // 从剧集设定页带 ?project= 进来：预选该项目（不在前 50 条里也照选，创建时按 id 挂）
  if (queryProjectId && !inputProjectId.value)
    inputProjectId.value = queryProjectId
}

const episodeNoValue = computed(() => {
  const n = Math.round(Number(episodeNo.value))
  return Number.isFinite(n) && n > 0 ? Math.min(999, n) : 0
})

async function createPlan() {
  if (navigationBusy.value)
    return
  const text = input.value.trim()
  if (!text) {
    error.value = t('请先输入一句话或粘贴剧本')
    return
  }
  if (text.length > CREATE_MAX_INPUT) {
    error.value = t('最多 {n} 字', { n: CREATE_MAX_INPUT })
    return
  }
  track('create_start', { target_seconds: targetSeconds.value, style: style.value.trim() || undefined })
  if (!requireLogin()) {
    saveDraft()
    return
  }
  if (planDirty.value && !(await savePlan())) {
    await goStep(2)
    return
  }
  creating.value = true
  error.value = ''
  try {
    const res = await screenplayApi.create({
      input: text,
      target_seconds: targetSeconds.value,
      style: style.value.trim() || undefined,
      project_id: inputProjectId.value || undefined,
      ...(inputProjectId.value && useBible.value ? { use_bible: true } : {}),
      ...(inputProjectId.value && episodeNoValue.value ? { episode_no: episodeNoValue.value } : {}),
    })
    if (!res?.success || !res.data) {
      error.value = res?.message || t('生成失败')
      return
    }
    adoptScreenplay(res.data)
    if (draftAspect.value && plan.value && plan.value.aspect !== draftAspect.value) {
      // 接口仅接受故事和时长等字段，画幅随编辑后的策划案一起保存。
      plan.value.aspect = draftAspect.value
      planDirty.value = true
    }
    try {
      sessionStorage.removeItem(DRAFT_KEY)
    }
    catch {
      // 浏览器禁用存储时，仍可继续当前创作。
    }
    void refreshWallet()
    await goStep(2)
    await router.replace({ query: { ...route.query, screenplay: String(res.data.id) } })
  }
  finally {
    creating.value = false
  }
}

// ---- 第 2 步：策划案 ----
const screenplay = ref<Screenplay | null>(null)
const plan = ref<ScreenplayPlan | null>(null)
const planDirty = ref(false)
const saving = ref(false)
const building = ref(false)
const estimate = ref<ScreenplayEstimate | null>(null)
const translating = ref(false)
const models = reactive({ image: '', video: '', audio: '' })

const generationModels = useState<GenerationModel[]>('generation-models', () => [])

/**
 * 所选模型支持的时长（秒，API.md 6.1）；没声明就返回空数组，由 CreateLayers 用通用档位。
 * 不按模型限制会直接撞网关的 400 unsupported duration。
 */
function modelDurations(type: 'video' | 'audio'): number[] {
  const id = type === 'video' ? models.video : models.audio
  return generationModels.value.find(m => m.model === id)?.durations ?? []
}

/** 所选模型支持的分辨率；空数组表示没声明，按 720P 走 */
function modelResolutions(type: 'video'): string[] {
  const id = type === 'video' ? models.video : ''
  return generationModels.value.find(m => m.model === id)?.resolutions ?? []
}
const generationModelsLoaded = useState('generation-models-loaded', () => false)

function normalizePlan(raw: unknown): ScreenplayPlan {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<ScreenplayPlan>
  return {
    title: String(p.title ?? ''),
    style: String(p.style ?? ''),
    aspect: String(p.aspect ?? '16:9') || '16:9',
    // voice / voice_style（API.md 25.1）：空串保留为字段，保存时后端去空白
    characters: Array.isArray(p.characters)
      ? p.characters.map((c, i) => ({ key: String(c?.key || `c${i + 1}`), name: String(c?.name ?? ''), look: String(c?.look ?? ''), voice: String(c?.voice ?? ''), voice_style: String(c?.voice_style ?? '') }))
      : [],
    // 场次表三栏（API.md 27.1）：老数据没有时为空串，保存时后端去空白
    scenes: Array.isArray(p.scenes)
      ? p.scenes.map((s, i) => ({ key: String(s?.key || `s${i + 1}`), name: String(s?.name ?? ''), look: String(s?.look ?? ''), objective: String(s?.objective ?? ''), conflict: String(s?.conflict ?? ''), turn: String(s?.turn ?? '') }))
      : [],
    shots: Array.isArray(p.shots)
      ? p.shots.map((s, i) => ({
          id: String(s?.id || ''),
          no: Number(s?.no) || i + 1,
          scene: String(s?.scene ?? ''),
          characters: Array.isArray(s?.characters) ? s.characters.map(String) : [],
          prompt: String(s?.prompt ?? ''),
          motion: String(s?.motion ?? ''),
          line: String(s?.line ?? ''),
          lines: normalizeLangLines(s?.lines),
          // 对白条目与本镜人物状态（API.md 25.1 / 25.2）：老数据没有 dialogue 时为 []，编辑器把 line 显示成一条旁白
          dialogue: normalizeDialogue(s?.dialogue),
          states: normalizeStates(s?.states),
          seconds: Number(s?.seconds) > 0 ? Number(s?.seconds) : 5,
        }))
      : [],
  }
}

function adoptScreenplay(row: Screenplay) {
  const switched = !!screenplay.value && screenplay.value.id !== row.id
  screenplay.value = row
  plan.value = normalizePlan(row.plan)
  planDirty.value = false
  if (switched) {
    canvasId.value = row.canvas_id || 0
    projectId.value = row.project_id || 0
    videoOrder.value = []
    mergeClips.value = []
    outputUrl.value = ''
    outputAssetId.value = 0
    return
  }
  if (row.canvas_id && !canvasId.value)
    canvasId.value = row.canvas_id
  if (row.project_id && !projectId.value)
    projectId.value = row.project_id
}

async function loadGenerationModels() {
  // 默认模型来自 /app/config，先确保它已到手再算默认值
  await loadAppConfig()
  if (!generationModelsLoaded.value) {
    generationModelsLoaded.value = true
    const res = await taskApi.models()
    if (res?.success && Array.isArray(res.data))
      generationModels.value = res.data
  }
  applyDefaultModels()
}

function modelsOf(type: 'image' | 'video' | 'audio') {
  return generationModels.value.filter(m => m.type === type && m.priced && isGenerationModel(m))
}

/** 运营配的向导默认模型（GET /app/config → growth.compose_*_model），空串表示没配 */
function configuredModel(type: 'image' | 'video' | 'audio') {
  const g = growth.value
  if (!g)
    return ''
  return type === 'image' ? g.compose_image_model : type === 'video' ? g.compose_video_model : g.compose_audio_model
}

function applyDefaultModels() {
  let saved: Partial<typeof models> = {}
  try {
    saved = JSON.parse(localStorage.getItem(MODELS_KEY) || '{}') as Partial<typeof models>
  }
  catch {
    saved = {}
  }
  // 优先级：本次已选 → 上次记住的 → 运营配的默认 → 清单第一个。
  // 运营配的默认排在清单第一个之前：定价行顺序只是 id 先后，
  // 某个模型在网关侧不可用时（如 seedance 图生视频回 500）运营要能换掉默认。
  for (const type of ['image', 'video', 'audio'] as const) {
    const list = modelsOf(type)
    const inList = (id: string) => Boolean(id) && list.some(m => m.model === id)
    const wanted = models[type] || String(saved[type] || '')
    if (inList(wanted)) {
      models[type] = wanted
      continue
    }
    const configured = configuredModel(type)
    models[type] = inList(configured) ? configured : (list[0]?.model ?? '')
  }
}

function rememberModels() {
  try {
    localStorage.setItem(MODELS_KEY, JSON.stringify({ image: models.image, video: models.video, audio: models.audio }))
  }
  catch {
    // 忽略
  }
}

function modelLabel(m: GenerationModel) {
  const price = effectiveUnitPrice(m, isMember.value)
  if (m.unit === 'million_tokens')
    return `${shortModelName(m)} · ${tokenRateLabel(m, t)} · ${t('tokenBilling.cap', { n: price })}`
  if (m.unit === 'million_chars' || m.unit === 'million_seconds')
    return `${shortModelName(m)} · ${t('{n} 积分/{unit}', { n: price, unit: m.unit === 'million_chars' ? t('canvas.media.millionChars') : t('canvas.media.millionSeconds') })}`
  const unit = m.unit === 'second' ? t('积分/秒') : t('积分/次')
  return `${shortModelName(m)} · ${price} ${unit}`
}

const projectOptions = computed(() => [
  { value: 0, label: t('新建同名项目') },
  ...projects.value.map(item => ({ value: item.id, label: item.name })),
  ...(inputProjectId.value && !projects.value.some(item => item.id === inputProjectId.value)
    ? [{ value: inputProjectId.value, label: `${t('项目')} #${inputProjectId.value}` }]
    : []),
])

function modelSelectOptions(type: 'image' | 'video' | 'audio') {
  return modelsOf(type).map(item => ({ value: item.model, label: modelLabel(item) }))
}

function onLayerModel(payload: { type: 'image' | 'video' | 'audio', model: string }) {
  if (!payload?.model)
    return
  models[payload.type] = payload.model
}

function quotePlan(): ScreenplayEstimate | null {
  const current = plan.value
  if (!current)
    return null
  const image = generationModels.value.find(item => item.model === models.image)
  const video = generationModels.value.find(item => item.model === models.video)
  const audio = generationModels.value.find(item => item.model === models.audio)
  const member = isMember.value
  const characters = image && current.characters.length
    ? estimateImagePoints(image, member, {}, 0, current.characters.length)
    : 0
  // 预计角色图都已生成，每镜最多带四张，与分层生成一致。
  const keys = new Set(current.characters.map(item => item.key))
  const shotsImage = image
    ? current.shots.reduce((sum, shot) => {
        const refs = new Set((shot.characters || []).filter(key => keys.has(key)))
        return sum + estimateImagePoints(image, member, {}, Math.min(4, refs.size))
      }, 0)
    : 0
  let shotsVideo = 0
  if (video) {
    for (const shot of current.shots)
      shotsVideo += frameVideoPoints(video, member, planVideoOutput(video, shot.seconds), hasNativeAudio(video))
  }
  // 配音：按秒计费按分段文本估秒，按次计费按段数放大，与服务端 EstimateTaskPoints 一致
  let voice = 0
  if (audio) {
    const audioUnit = effectiveUnitPrice(audio, member)
    for (const shot of current.shots) {
      const lines = (shot.dialogue ?? []).filter(line => line.text?.trim())
      const segments = lines.length
        ? lines.map(line => ({ text: line.text }))
        : (shot.line?.trim() ? [{ text: shot.line }] : [])
      if (!segments.length)
        continue
      voice += estimateAudioPoints(audioUnit, audio.unit, { segments }, segments[0]!.text)
    }
  }
  return {
    characters,
    shots_image: shotsImage,
    shots_video: shotsVideo,
    voice,
    total: characters + shotsImage + shotsVideo + voice,
    image_model: models.image,
    video_model: models.video,
    audio_model: models.audio,
  }
}

function refreshEstimate() {
  if (step.value !== 2)
    return
  estimate.value = quotePlan()
}

watch(() => [models.image, models.video, models.audio, isMember.value], () => {
  rememberModels()
  refreshEstimate()
  persistState()
})

watch(plan, () => {
  if (step.value === 2)
    refreshEstimate()
}, { deep: true })

async function savePlan(): Promise<boolean> {
  if (!screenplay.value || !plan.value || saving.value)
    return false
  saving.value = true
  error.value = ''
  try {
    const res = await screenplayApi.update(screenplay.value.id, planForSave(plan.value))
    if (!res?.success) {
      // 超限 / 引用不存在等原因原样给用户（API.md 24.2），本地修改保留
      error.value = res?.message || t('保存失败')
      notify(error.value, 'error')
      return false
    }
    if (res.data)
      adoptScreenplay(res.data)
    else
      planDirty.value = false
    notify(t('策划案已保存'), 'success')
    refreshEstimate()
    return true
  }
  finally {
    saving.value = false
  }
}

const canvasId = ref(0)
const projectId = ref(0)

// ---- 改稿后同步到画布（API.md 24.1）----
const syncing = ref(false)
const planStale = computed(() => Boolean(screenplay.value?.stale && canvasId.value))

function shotList(nos: number[]) {
  return nos.join('、')
}

async function syncCanvas() {
  if (!screenplay.value || syncing.value)
    return
  if (planDirty.value && !(await savePlan()))
    return
  syncing.value = true
  try {
    const res = await screenplayApi.sync(screenplay.value.id, { image_model: models.image, video_model: models.video, audio_model: models.audio })
    if (!res?.success || !res.data) {
      notify(res?.message || t('同步失败'), 'error')
      return
    }
    const parts: string[] = []
    if (res.data.synced_shots.length)
      parts.push(t('已同步镜头 {list}', { list: shotList(res.data.synced_shots) }))
    if (res.data.added_shots.length)
      parts.push(t('新增镜头 {list}', { list: shotList(res.data.added_shots) }))
    if (res.data.removed_shots.length)
      parts.push(t('剧本已删除镜头 {list}（画布节点保留）', { list: shotList(res.data.removed_shots) }))
    notify(parts.length ? parts.join('；') : t('画布已是最新'), 'success')
    const fresh = await screenplayApi.get(screenplay.value.id)
    if (fresh?.success && fresh.data)
      adoptScreenplay(fresh.data)
    else
      screenplay.value = { ...screenplay.value, built_revision: res.data.revision, stale: false }
    layersRef.value?.reload()
  }
  finally {
    syncing.value = false
  }
}

async function buildCanvas() {
  if (!screenplay.value || !plan.value || building.value)
    return
  if (!plan.value.shots.length) {
    error.value = t('至少保留一个镜头')
    return
  }
  if (planDirty.value && !(await savePlan()))
    return
  building.value = true
  error.value = ''
  try {
    const res = await screenplayApi.build(screenplay.value.id, { image_model: models.image, video_model: models.video, audio_model: models.audio })
    if (!res?.success || !res.data) {
      error.value = res?.message || t('操作失败')
      return
    }
    canvasId.value = res.data.canvas_id
    projectId.value = res.data.project_id
    track('create_plan_ok', { screenplay_id: screenplay.value.id, canvas_id: res.data.canvas_id, estimate_points: res.data.estimate_points })
    await goStep(3)
  }
  finally {
    building.value = false
  }
}

// ---- 第 3 步：分层生成 ----
const videoOrder = ref<string[]>([])
const layersRef = ref<{ reload: () => Promise<void> } | null>(null)
const layersRunning = ref(false)

function onVideos(ids: string[]) {
  videoOrder.value = ids
}

// ---- 多语言（API.md 10.4）：策划案翻译与成片字幕共用同一个语种 ----
const DEFAULT_LANG = 'zh'
const lang = ref(DEFAULT_LANG)
const { load: loadLangs } = useLangs()

// ---- 正反打模板（API.md 25.3）：弹窗收集两人台词，后端生成一组镜头插进策划案 ----
const dialogueOpen = ref(false)
const dialogueSubmitting = ref(false)
const dialogueError = ref('')

function openDialogue() {
  dialogueError.value = ''
  dialogueOpen.value = true
}

async function insertDialogueShots(body: DialogueShotsRequest) {
  if (!screenplay.value || dialogueSubmitting.value)
    return
  dialogueSubmitting.value = true
  dialogueError.value = ''
  try {
    // 本地有未保存改动先落库，否则服务端会基于旧稿插镜头、把本地改动冲掉
    if (planDirty.value && !(await savePlan())) {
      dialogueError.value = error.value || t('保存失败')
      return
    }
    const res = await screenplayApi.dialogueShots(screenplay.value.id, body)
    if (!res?.success || !res.data?.screenplay) {
      // 超过 12 镜 / 说话人不对等原因原样给用户，策划案不动
      dialogueError.value = res?.message || t('插入失败')
      notify(dialogueError.value, 'error')
      return
    }
    adoptScreenplay(res.data.screenplay)
    dialogueOpen.value = false
    notify(t('已插入 {n} 个镜头', { n: res.data.added }), 'success')
    refreshEstimate()
  }
  finally {
    dialogueSubmitting.value = false
  }
}

function onLocalized(row: Screenplay) {
  adoptScreenplay(row)
}

watch(lang, () => persistState())

// ---- 第 4 步：合成 ----
/** 成片在浏览器拼接，上传后的素材可直接发布。 */
type MergeClip = { id: string, url: string, shot: number, assetId: number, seconds: number }
const mergeClips = ref<MergeClip[]>([])
const missingShots = computed(() => Math.max(0, (plan.value?.shots.length ?? 0) - mergeClips.value.length))
const clipsLoading = ref(false)
const composing = ref(false)
const mergeProgress = ref(0)
const mergePhase = ref<MergeVideoProgress['phase'] | ''>('')
const mergeRead = ref({ n: 0, total: 0 })
const outputUrl = ref('')
const outputAssetId = ref(0)

function clipSeconds(node: LayerFlowNode) {
  const own = Number(node.data.seconds)
  if (own > 0)
    return own
  const sp = Number((node.data.sp as { seconds?: unknown } | undefined)?.seconds)
  return sp > 0 ? sp : 0
}

function videoReady(node: LayerFlowNode) {
  const status = node.data.taskStatus
  if (status === 'pending' || status === 'running')
    return false
  if (status === 'succeeded')
    return Boolean(node.data.content)
  return Boolean(node.data.content) && (Number(node.data.assetId) || 0) > 0
}

async function loadMergeClips() {
  if (!canvasId.value) {
    mergeClips.value = []
    return
  }
  clipsLoading.value = true
  mergeClips.value = []
  error.value = ''
  try {
    const requestedCanvas = canvasId.value
    const res = await canvasApi.get(requestedCanvas)
    if (canvasId.value !== requestedCanvas || step.value !== 4)
      return
    if (!res?.success || !res.data) {
      error.value = res?.message || t('画布不存在或已删除')
      mergeClips.value = []
      return
    }
    const graph = res.data.graph ?? { nodes: [], edges: [] }
    const groups = groupLayerNodes(graph.nodes as LayerFlowNode[], (graph.edges ?? []) as { source?: unknown, target?: unknown }[])
    mergeClips.value = groups.video.filter(videoReady).flatMap((node) => {
      const url = resolveMediaUrl(String(node.data.content || ''))
      if (!url)
        return []
      return [{ id: node.id, url, shot: shotNoOf(node), assetId: Number(node.data.assetId) || 0, seconds: clipSeconds(node) }]
    })
    videoOrder.value = mergeClips.value.map(clip => clip.id)
  }
  finally {
    clipsLoading.value = false
  }
}

function mergeFailText(error: unknown) {
  if (error instanceof MergeVideoError) {
    if (error.code === 'load')
      return t('canvas.merge.loadFail')
    if (error.code === 'fetch')
      return t('canvas.merge.fetchFail', { status: error.detail ?? '' })
    if (error.code === 'read')
      return t('canvas.merge.unreadable', { n: error.detail ?? '' })
    if (error.code === 'encode')
      return t('canvas.merge.encodeFail')
    if (error.code === 'needTwo')
      return t('canvas.merge.needTwo')
    if (error.code === 'browser')
      return t('canvas.merge.browserOnly')
  }
  return error instanceof Error && error.message ? error.message : t('canvas.merge.fail')
}

const mergePhaseLabel = computed(() => {
  switch (mergePhase.value) {
    case 'loading': return t('canvas.merge.loading')
    case 'reading': return t('canvas.merge.reading', { n: mergeRead.value.n, total: mergeRead.value.total })
    case 'encoding': return t('canvas.merge.encoding')
    case 'uploading': return t('canvas.merge.uploading')
    default: return t('合成中…')
  }
})

async function finishFilm(url: string, assetId: number) {
  outputUrl.value = url
  outputAssetId.value = assetId
  track('create_compose_ok', { screenplay_id: screenplay.value?.id, canvas_id: canvasId.value, clips: mergeClips.value.length })
  await goStep(5)
}

// 只查询升级前已提交的任务，新的合成不再创建服务端作业。
const filmJob = ref(0)
let filmClosed = false
onBeforeUnmount(() => { filmClosed = true })

async function followFilm() {
  const id = filmJob.value
  const canvas = canvasId.value
  composing.value = true
  mergePhase.value = 'encoding'
  try {
    while (!filmClosed && id === filmJob.value && canvas === canvasId.value) {
      const res = await composeApi.get(id)
      if (filmClosed || id !== filmJob.value || canvas !== canvasId.value)
        return
      if (res?.success && res.data) {
        const job = res.data
        mergeProgress.value = job.progress
        if (job.status === -1 || job.status === 2) {
          filmJob.value = 0
          persistState()
          if (job.status === 2 && job.output_url)
            await finishFilm(resolveMediaUrl(job.output_url), job.output_asset_id)
          else
            error.value = job.error || t('canvas.compose.failed')
          return
        }
      }
      else if (res?.success === false) {
        error.value = res.message || t('canvas.compose.failed')
        return
      }
      await new Promise(resolve => setTimeout(resolve, 3000))
    }
  }
  catch (cause) {
    error.value = mergeFailText(cause)
  }
  finally {
    composing.value = false
  }
}

async function startCompose() {
  if (!canvasId.value || composing.value)
    return
  if (filmJob.value)
    return followFilm()
  const canvas = canvasId.value
  const current = () => !filmClosed && canvasId.value === canvas && step.value === 4
  if (!mergeClips.value.length)
    await loadMergeClips()
  if (!current() || composing.value) return
  if (!mergeClips.value.length) {
    error.value = t('还没有生成成功的镜头视频')
    return
  }
  composing.value = true
  error.value = ''
  mergeProgress.value = 2
  mergePhase.value = 'loading'
  try {
    if (mergeClips.value.length === 1) {
      const only = mergeClips.value[0]!
      await finishFilm(only.url, only.assetId)
      return
    }
    const { renderStudioFilm } = await import('~/utils/create-film')
    if (!current()) return
    const watermark = !!growth.value?.compose_watermark && !isMember.value
    const blob = await renderStudioFilm(mergeClips.value, plan.value?.aspect, watermark, (progress) => {
      if (!current()) return
      mergePhase.value = progress.phase
      mergeProgress.value = Math.max(mergeProgress.value, Math.round(progress.progress * 0.9))
      if (progress.index)
        mergeRead.value = { n: progress.index, total: progress.total || mergeClips.value.length }
    })
    if (!current()) return
    mergePhase.value = 'uploading'
    mergeProgress.value = 90
    const file = new File([blob], `${plan.value?.title || 'film'}.mp4`, { type: 'video/mp4' })
    const uploaded = await assetApi.upload(file, { canvasId: canvas }, 'compose', undefined, (percent) => {
      if (current()) mergeProgress.value = Math.min(99, 90 + Math.round(percent / 10))
    })
    if (!current()) return
    if (!uploaded?.success || !uploaded.data?.url) {
      error.value = uploaded?.message || t('canvas.merge.uploadFail')
      return
    }
    mergeProgress.value = 100
    await finishFilm(resolveMediaUrl(uploaded.data.url), uploaded.data.id)
  }
  catch (cause) {
    if (current()) error.value = mergeFailText(cause)
  }
  finally {
    composing.value = false
  }
}

// ---- 第 5 步：完成 ----
const publishOpen = ref(false)
const outputAsset = computed(() => {
  if (!outputUrl.value || !outputAssetId.value)
    return null
  return { id: outputAssetId.value, name: plan.value?.title || t('一句话成片'), url: outputUrl.value }
})

function openPublish() {
  if (!outputAsset.value)
    return
  publishOpen.value = true
}

function onSubmitted(work: Work) {
  track('create_publish', { screenplay_id: screenplay.value?.id, work_id: work.id })
}

const canvasHref = computed(() => canvasId.value ? localePath(`/canvas?id=${canvasId.value}`) : '')
/** 策划案挂在项目下时，第 2 步顶部给剧集设定页入口（API.md 27） */
const bibleHref = computed(() => screenplay.value?.project_id ? localePath(`/bible?project=${screenplay.value.project_id}`) : '')

async function restart() {
  if (navigationBusy.value || !await canLeaveLayers())
    return
  if (planDirty.value && !(await confirm({
    title: t('create.studio.restartTitle'),
    message: t('create.studio.restartHint'),
    confirmText: t('create.input.fresh'),
    cancelText: t('取消'),
  })))
    return
  screenplay.value = null
  plan.value = null
  planDirty.value = false
  estimate.value = null
  canvasId.value = 0
  projectId.value = 0
  videoOrder.value = []
  mergeClips.value = []
  filmJob.value = 0
  outputUrl.value = ''
  outputAssetId.value = 0
  error.value = ''
  input.value = ''
  style.value = ''
  draftAspect.value = ''
  targetSeconds.value = 30
  inputProjectId.value = 0
  useBible.value = false
  episodeNo.value = ''
  lang.value = DEFAULT_LANG
  try {
    sessionStorage.removeItem(CURRENT_KEY)
    sessionStorage.removeItem(DRAFT_KEY)
  }
  catch {
    // 忽略
  }
  await goStep(1)
  await router.replace({ query: { ...route.query, screenplay: undefined, prompt: undefined, project: undefined, use_bible: undefined } })
}

// ---- 步骤与状态持久化 ----
type WizardState = {
  filmJob?: number
  step: Step
  canvasId: number
  projectId: number
  outputUrl: string
  outputAssetId: number
  models: { image: string, video: string, audio: string }
  lang: string
}

function stateKey(id: number) {
  return `easytv-create-${id}`
}

function persistState() {
  if (!import.meta.client || !screenplay.value)
    return
  const state: WizardState = {
    filmJob: filmJob.value,
    step: step.value,
    canvasId: canvasId.value,
    projectId: projectId.value,
    outputUrl: outputUrl.value,
    outputAssetId: outputAssetId.value,
    models: { image: models.image, video: models.video, audio: models.audio },
    lang: lang.value,
  }
  try {
    sessionStorage.setItem(stateKey(screenplay.value.id), JSON.stringify(state))
    sessionStorage.setItem(CURRENT_KEY, String(screenplay.value.id))
  }
  catch {
    // 忽略
  }
}

function readState(id: number): Partial<WizardState> | null {
  try {
    const raw = sessionStorage.getItem(stateKey(id))
    return raw ? JSON.parse(raw) as Partial<WizardState> : null
  }
  catch {
    return null
  }
}

function stageTarget(target: Stage): Step {
  if (target === 4 && outputUrl.value && !canGoTo(4))
    return 5
  return target
}

async function canLeaveLayers() {
  if (step.value !== 3 || !layersRunning.value || resuming.value) return true
  return confirm({
    title: t('create.leave.title'), message: t('create.leave.message'),
    confirmText: t('create.leave.confirm'), cancelText: t('create.leave.stay'),
  })
}

async function goStep(next: Step) {
  if (next !== 3 && canvasId.value && !await canLeaveLayers()) return
  showModels.value = false
  error.value = ''
  step.value = next
  persistState()
  await nextTick()
  pageRef.value?.closest('.studio-content')?.scrollTo({ top: 0 })
  if (next === 2) {
    await loadGenerationModels()
    void loadLangs()
    refreshEstimate()
  }
  if (next === 4)
    void loadMergeClips()
}

function canGoTo(target: Step) {
  if (target === 1)
    return true
  if (!screenplay.value)
    return false
  if (target === 2)
    return true
  if (planDirty.value)
    return false
  if (target === 3)
    return canvasId.value > 0
  if (target === 4)
    return canvasId.value > 0 && !clipsLoading.value && (videoOrder.value.length > 0 || step.value >= 4)
  return Boolean(outputUrl.value)
}

const resuming = ref(false)

async function resume(id: number) {
  resuming.value = true
  try {
    const res = await screenplayApi.get(id)
    if (!res?.success || !res.data) {
      notify(res?.message || t('策划案不存在'), 'error')
      return
    }
    adoptScreenplay(res.data)
    input.value = res.data.input || ''
    targetSeconds.value = CREATE_SECONDS.find(n => n === res.data?.target_seconds) ?? 30
    style.value = plan.value?.style || ''
    draftAspect.value = CREATE_ASPECTS.find(a => a === plan.value?.aspect) ?? ''
    inputProjectId.value = res.data.project_id || 0
    episodeNo.value = res.data.episode_no ? String(res.data.episode_no) : ''
    const saved = readState(id)
    if (saved?.models) {
      models.image = saved.models.image || ''
      models.video = saved.models.video || ''
      models.audio = saved.models.audio || ''
    }
    if (saved?.canvasId)
      canvasId.value = saved.canvasId
    if (saved?.projectId)
      projectId.value = saved.projectId
    lang.value = String(saved?.lang || DEFAULT_LANG)
    outputUrl.value = String(saved?.outputUrl || '')
    outputAssetId.value = Number(saved?.outputAssetId) || 0
    await loadGenerationModels()
    let target: Step = saved?.step ?? (res.data.status === 2 && canvasId.value ? 3 : 2)
    // 待确认：从集目录进来就是改这一集的策划，不要停在「一句话成片」
    if (res.data.status === 1)
      target = 2
    if (target >= 3 && !canvasId.value)
      target = 2
    if (target === 5 && !outputUrl.value)
      target = 4
    filmJob.value = target === 4 ? Number(saved?.filmJob) || 0 : 0
    await goStep(target)
    if (filmJob.value)
      void followFilm()
  }
  finally {
    resuming.value = false
  }
}

const navigationBusy = computed(() => resuming.value || creating.value || saving.value
  || syncing.value || building.value || composing.value || dialogueSubmitting.value || translating.value)

const generatingInFlight = computed(() =>
  creating.value || building.value || (composing.value && !filmJob.value) || layersRunning.value,
)

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (!generatingInFlight.value)
    return
  event.preventDefault()
  event.returnValue = ''
}

onBeforeRouteLeave(async () => {
  if (!generatingInFlight.value)
    return true
  return confirm({
    title: composing.value ? t('create.studio.localLeaveTitle') : t('create.leave.title'),
    message: composing.value ? t('create.studio.localLeaveHint') : t('create.leave.message'),
    confirmText: t('create.leave.confirm'),
    cancelText: t('create.leave.stay'),
  })
})

watch(isLoggedIn, (loggedIn) => {
  if (loggedIn)
    void loadProjects()
})

onMounted(async () => {
  window.addEventListener('beforeunload', onBeforeUnload)
  restoreDraft()
  // 首页等入口带过来的需求（?prompt=）：草稿优先，没有草稿才用它
  const fromPrompt = String(Array.isArray(route.query.prompt) ? route.query.prompt[0] : route.query.prompt ?? '').trim()
  if (fromPrompt && !input.value.trim())
    input.value = fromPrompt.slice(0, CREATE_MAX_INPUT)
  // 深链（剧集设定「新建一集」）覆盖草稿里的项目 / 沿用剧集设定
  if (String(Array.isArray(route.query.use_bible) ? route.query.use_bible[0] : route.query.use_bible ?? '') === '1')
    useBible.value = true
  if (queryProjectId)
    inputProjectId.value = queryProjectId
  void loadProjects()
  if (!isLoggedIn.value)
    return
  const fromQuery = Number(Array.isArray(route.query.screenplay) ? route.query.screenplay[0] : route.query.screenplay) || 0
  let id = fromQuery
  // 新故事和登录草稿优先于上一次制作进度。显式策划案深链仍优先恢复。
  if (!id && !queryProjectId && !input.value.trim()) {
    try {
      id = Number(sessionStorage.getItem(CURRENT_KEY)) || 0
    }
    catch {
      id = 0
    }
  }
  if (id) {
    await resume(id)
    if (!fromQuery && screenplay.value)
      await router.replace({ query: { ...route.query, screenplay: String(id) } })
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
})

const primaryLabel = computed(() => {
  switch (step.value) {
    case 2: return building.value ? t('创建中…') : t('create.studio.enterProduction')
    case 3: return t('create.studio.compose')
    case 4: return composing.value ? t('合成中…') : t('开始合成')
    default: return t('发布为作品')
  }
})

const docked = computed(() => !resuming.value && step.value > 1 && step.value < 5)

const primaryDisabled = computed(() => {
  if (navigationBusy.value)
    return true
  switch (step.value) {
    case 2: return !plan.value
    case 3: return clipsLoading.value || !videoOrder.value.length
    case 4: return clipsLoading.value || !mergeClips.value.length
    default: return !outputAsset.value
  }
})

function onPrimary() {
  switch (step.value) {
    case 2: return void buildCanvas()
    case 3: return void goStep(4)
    case 4: return void startCompose()
    default: return openPublish()
  }
}
</script>

<template>
  <section ref="pageRef" class="create-page create-wizard" :class="{ 'is-dock': docked }">
    <header class="creation-bar">
      <div class="creation-name">
        <UIcon name="i-lucide-clapperboard" class="size-5 shrink-0" />
        {{ t('create.studio.workspace') }}
      </div>
      <ol class="creation-steps" :aria-label="t('步骤')">
        <li v-for="s in STEPS" :key="s.step">
          <button
            type="button"
            :aria-current="s.step === stage ? 'step' : undefined"
            :disabled="navigationBusy || s.step === stage || !canGoTo(stageTarget(s.step))"
            @click="goStep(stageTarget(s.step))"
          >
            <UIcon :name="s.icon" class="size-4 shrink-0" />
            {{ t(s.label) }}
          </button>
        </li>
      </ol>
      <div v-if="screenplay && step !== 5" class="creation-actions">
        <NuxtLink v-if="canvasHref" :to="canvasHref" :aria-label="t('在画布中打开')" :title="t('在画布中打开')">
          <UIcon name="i-lucide-layout-grid" class="size-4" />
        </NuxtLink>
        <button type="button" :disabled="navigationBusy" :aria-label="t('create.input.fresh')" :title="t('create.input.fresh')" @click="restart">
          <UIcon name="i-lucide-plus" class="size-4" />
          <span class="action-label">{{ t('create.input.fresh') }}</span>
        </button>
      </div>
    </header>

    <div v-if="stage === 4 && outputUrl" class="creation-cuts">
      <button type="button" :aria-pressed="step === 4" :disabled="navigationBusy || step === 4" @click="goStep(4)">
        {{ t('create.studio.compose') }}
      </button>
      <button type="button" :aria-pressed="step === 5" :disabled="navigationBusy || step === 5" @click="goStep(5)">
        {{ t('create.studio.publish') }}
      </button>
    </div>

    <!-- 剧本改过但画布还是旧稿（API.md 24.1） -->
    <div v-if="!resuming && planStale" class="create-stale" role="status">
      <UIcon name="i-lucide-refresh-cw" class="size-4" />
      <span>{{ t('剧本已修改，画布仍是第 {n} 稿', { n: screenplay?.built_revision ?? 0 }) }}</span>
      <button type="button" class="studio-chip" :disabled="navigationBusy" @click="syncCanvas">
        {{ syncing ? t('同步中…') : t('同步到画布') }}
      </button>
    </div>

    <StudioLoading v-if="resuming" />

    <div v-else class="create-body">
    <CreateStepInput
      v-if="step === 1"
      v-model:input="input"
      v-model:target-seconds="targetSeconds"
      v-model:aspect="draftAspect"
      v-model:style="style"
      v-model:project-id="inputProjectId"
      v-model:use-bible="useBible"
      v-model:episode-no="episodeNo"
      :logged-in="isLoggedIn"
      :project-options="projectOptions"
      :error="error"
      :submitting="navigationBusy"
      @submit="createPlan"
    />

    <!-- 2 策划案 -->
    <div v-else-if="step === 2 && plan" class="create-plan" :class="{ 'is-inspecting': showModels }">
      <div class="create-card create-plan__main">
        <!-- 挂在项目下的策划案：去剧集设定页看人物 / 关系 / 线索，改完可查影响 -->
        <div v-if="bibleHref" class="create-plan__bible">
          <NuxtLink :to="bibleHref" class="studio-chip">
            <UIcon name="i-lucide-book-open" class="size-4" />
            {{ t('剧集设定') }}
          </NuxtLink>
          <span v-if="screenplay?.episode_no">{{ t('第 {n} 集', { n: screenplay.episode_no }) }}</span>
        </div>
        <CreatePlanEditor
          :plan="plan"
          :disabled="navigationBusy"
          :dirty="planDirty"
          :screenplay-id="screenplay?.id"
          :lang="lang"
          @translating="translating = $event"
          @change="planDirty = true"
          @update:lang="lang = $event"
          @localized="onLocalized"
          @insert-dialogue="openDialogue"
        />
        <CreateDialogueModal
          :open="dialogueOpen"
          :plan="plan"
          :submitting="dialogueSubmitting"
          :error="dialogueError"
          @close="dialogueOpen = false"
          @submit="insertDialogueShots"
        />
        <p v-if="error" class="publish-error">{{ error }}</p>
      </div>
      <CreatePlanSide
        v-if="showModels"
        v-model:image="models.image"
        v-model:video="models.video"
        v-model:audio="models.audio"
        :image-options="modelSelectOptions('image')"
        :video-options="modelSelectOptions('video')"
        :audio-options="modelSelectOptions('audio')"
        :estimate="estimate"
        :estimating="!estimate"
        :balance="balance"
        @recharge="openPricing('points')"
      />
    </div>

    <!-- 3 生成 -->
    <div v-else-if="step === 3" class="create-card">
      <CreateLayers
        ref="layersRef"
        :canvas-id="canvasId"
        :project-id="projectId"
        :models="models"
        :model-options="{ image: modelSelectOptions('image'), video: modelSelectOptions('video'), audio: modelSelectOptions('audio') }"
        :catalog="generationModels"
        :image-input="generationModels.find(m => m.model === models.image)?.image_input ?? ''"
        :video-durations="modelDurations('video')"
        :audio-durations="modelDurations('audio')"
        :video-resolutions="modelResolutions('video')"
        :plan="plan"
        @videos="onVideos"
        @running="layersRunning = $event"
        @update:model="onLayerModel"
      />
    </div>

    <!-- 4 按镜头顺序合成 -->
    <div v-else-if="step === 4" class="create-card create-compose">
      <StudioLoading v-if="clipsLoading" />
      <template v-else-if="mergeClips.length">
        <p v-if="missingShots" class="create-stale" role="status">
          <UIcon name="i-lucide-info" class="size-4" />
          <span>{{ t('create.studio.partial', { n: missingShots }) }}</span>
        </p>
        <CreateClipReview :clips="mergeClips" :aspect="plan?.aspect" :disabled="composing" />
      </template>
      <div v-else class="create-error">
        <p v-if="!error">{{ t('还没有生成成功的镜头视频') }}</p>
        <button type="button" class="studio-chip" @click="loadMergeClips">{{ t('重试') }}</button>
      </div>
      <div v-if="composing" class="create-progress">
        <div class="create-progress__bar"><i :style="{ width: `${mergeProgress}%` }" /></div>
        <span>{{ mergePhaseLabel }} {{ mergeProgress }}%</span>
      </div>
      <p v-if="error" class="publish-error">{{ error }}</p>
    </div>

    <!-- 5 完成 -->
    <template v-else-if="step === 5 && outputUrl">
      <CreateDone
        :output-url="outputUrl"
        :aspect="plan?.aspect"
        :title="plan?.title || ''"
        :canvas-href="canvasHref"
        :can-publish="Boolean(outputAsset)"
        @publish="openPublish"
        @restart="restart"
      />
      <!-- 制片报表（API.md 26.3） -->
      <div v-if="canvasId" class="create-card create-report">
        <CreateProductionReport :canvas-id="canvasId" />
      </div>
    </template>
    </div>

    <footer v-if="docked" class="create-foot">
      <div v-if="step === 2 && plan" class="create-plan__save">
        <button type="button" class="studio-chip" :disabled="navigationBusy || !planDirty" @click="savePlan">
          <UIcon name="i-lucide-save" class="size-4" />
          {{ saving ? t('保存中…') : t('保存') }}
        </button>
        <small role="status">{{ planDirty ? t('create.studio.unsaved') : t('create.studio.saved') }}</small>
        <button
          type="button"
          class="creation-quote"
          :aria-expanded="showModels"
          :disabled="navigationBusy"
          :title="t('模型与预估')"
          @click="showModels = !showModels"
        >
          <UIcon name="i-lucide-settings-2" class="size-4 shrink-0" />
          <span>{{ t('模型与预估') }}</span>
          <b v-if="estimate" :class="{ 'is-over': estimate.total > balance }">{{ t('预计扣 {n} 积分', { n: estimate.total }) }}</b>
          <UIcon :name="showModels ? 'i-lucide-x' : 'i-lucide-chevron-up'" class="size-4 shrink-0" />
        </button>
      </div>
      <p v-else-if="plan" class="creation-ready" role="status">
        <UIcon name="i-lucide-video" class="size-4" />
        {{ t('create.studio.ready', { n: videoOrder.length, total: plan.shots.length }) }}
      </p>
      <button type="button" class="plan-btn plan-btn--ghost create-foot__back" :title="step === 2 ? t('create.studio.editStory') : undefined" :disabled="navigationBusy" @click="goStep((step - 1) as Step)">
        <UIcon name="i-lucide-arrow-left" class="size-4" />
        {{ t('上一步') }}
      </button>
      <button type="button" class="plan-btn plan-btn--solid create-foot__primary" :disabled="primaryDisabled" @click="onPrimary">
        {{ primaryLabel }}
        <UIcon :name="building || composing ? 'i-lucide-loader-circle' : 'i-lucide-arrow-right'" class="size-4" :class="{ 'animate-spin': building || composing }" />
      </button>
    </footer>

    <StudioPublishModal
      :open="publishOpen"
      :asset="outputAsset"
      :project-id="projectId || undefined"
      :canvas-id="canvasId || undefined"
      @close="publishOpen = false"
      @submitted="onSubmitted"
    />
  </section>
</template>

<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
@import '~/assets/css/studio.css';
</style>
