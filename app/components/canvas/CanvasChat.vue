<script setup lang="ts">
import { createSingletonPromise, until } from '@vueuse/core'
import { useCanvasAssetSource } from '~/composables/useCanvasAssetSource'
import { useChatModelMenu } from '~/composables/useChatModelMenu'
import { useToast } from '#imports'
import { useAuth } from '~/composables/useAuth'
import type { ChatGesture, ChatWindowMode } from '~/utils/canvas-chat-window'
import { skillVersions } from '~/utils/skill-versions'
import skillApi, { type SkillDraft } from '~/api/skill'
import { bindSkillAuthorAsk, skillAuthorCardFromMarkdown, skillAuthorFixAsk, skillAuthorFollowUpAsk, skillAuthorIsClosingAsk, skillAuthorSettled, skillAuthorStarterAsk, skillAuthorWantsFix, skillCoachActive, type SkillAuthorCard } from '~/utils/skill-author-ask'
import rawTaskApi from '~/api/task'
import rawCanvasApi from '~/api/canvas'
import { guardPracticeWrites } from '~/utils/canvas-practice-gate'
import { adoptOrphanChatMediaRuns, beginChatMediaRun, chatMediaCardAwaiting, chatMediaReport, endChatMediaRun, findRunningChatMedia, noteChatMediaTask, settleChatMediaMessage, type ChatMediaReport } from '~/utils/canvas-chat-media-report'
import rawAssetApi from '~/api/asset'
import workflowApi from '~/api/workflow'
import subjectApi from '~/api/subject'
import { subjectUse, type SubjectUse } from '~/utils/subject-canvas'
import aiChatApi, { type ChatQuota } from '~/api/ai-chat'
import { agentModeFor, chatQuotaDisabled, chatQuotaExhausted, chatQuotaLabel, isChatQuotaExceeded, normalizeAgentAsk, pickedPoints, type AgentPlan, type AssistBridge } from '~/utils/canvas-assist'
import type { AgentSkill } from '~/components/studio/StudioSkillModal.vue'
import type { GenerationModel, GenerationTask, Skill, Asset } from '~/types/creative'
import { formatCount, resolveMediaUrl } from '~/utils/media'
import { captureVideoFrame, probeMediaDuration, videoCoverUrl } from '~/utils/canvas-video-frame'
import { glanceVideo } from '~/utils/canvas-video-glance'
import { SAY_GENERATE_I18N, SAY_HOLD_I18N, citedNodeNames, composerTrigger, foldViralIntake, formatViralChatReply, nextViralAsk, viralAskText, viralIntakeStarted, viralNote, viralRoute, viralUserBody, viralUtteranceMatters, wantsViralGenerate, wantsViralGo, wantsViralHold, replaceComposerToken, type ComposerTrigger, type ViralChatOutcome, type ViralChatRequest } from '~/utils/canvas-chat-compose'
import { dropChatEntry, stashChatEntry, writeChatEntry, type ChatEntryDraft } from '~/utils/chat-entry'
import { fillSkillExample, nextSkillSlot, parseSkillExample, skillExampleAssets, skillExampleMirror, slotAtCaret, unwrapSkillExample } from '~/utils/skill-example'
import { videoOutput } from '~/utils/video-output'
import { audioTaskSeconds, effectiveUnitPrice, estimateImagePoints, estimateTaskPoints, modelPromoDisplay, priceFactorOf } from '~/utils/model-price'
import { shortModelName, prettyModelSlug } from '~/utils/model-name'
import { pickVisionTextModel } from '~/utils/image-input'
import type { AgentAsk, AgentImage } from '~/utils/canvas-assist'
import { agentContext, agentImages, allowsChatAttachment, mediaRequest } from '~/utils/canvas-agent-media'
import CanvasBoardPicker from './CanvasBoardPicker.vue'
import AgentProduction from './AgentProduction.vue'
import AgentDraftCard from './AgentDraftCard.vue'
import AgentQuestions from './AgentQuestions.vue'
import { activeDraftItems, createDraft, draftBudget, draftChanges, draftPrice, draftReferenceIds, draftSpecs, draftWithoutSlots, editDraft, fitDraftReferences, type AgentDraft, type QuestionGroup } from '~/utils/canvas-agent-draft'
import { canvasRefSupport, imageReferenceLimit } from '~/utils/canvas-reference-support'
import { pauseProduction, productionQuoteChanged, productionRequest, productionScope, productionSteps, regenerationSteps, resumeProductionSteps, runProduction, wantsProductionResume, type AgentDirection, type ProductionAction, type ProductionStep } from '~/utils/canvas-agent-run'
import { reviewProductionTask } from '~/utils/canvas-agent-review'
import { AMBIENT_SCORE, canAssemble, cutDependencies, directorContext, planVideos, productionCut, replanBranch, reviewReference, wantsProductionCut, type ProductionCut } from '~/utils/canvas-agent-director'
import { fetchLobeInlineSvg } from '~/utils/lobe-icon'
import { agentTaskQuestion, savedChatRows, watchTextTask, type TextRun } from '~/utils/canvas-chat-text-run'
import { followChatEnd } from '~/utils/canvas-chat-scroll'
import { CANVAS_AGENT_SETTINGS_KEY } from '~/composables/useCanvasAgentSettings'
import {
  briefAnchorPrompt,
  briefAskPicks,
  briefAskPrompt,
  briefBoardPrompt,
  briefCharacters,
  briefDraftPrompt,
  briefFrameRatio,
  briefHistoryText,
  briefNodeTitle,
  briefPathOf,
  briefProps,
  briefSceneBody,
  briefScenes,
  briefShots,
  briefSpecChips,
  briefTitle,
  briefBatchGenerateInstruction,
  briefGenerateGroups,
  briefUnsubmitted,
  parseBriefGenerateAction,
  stripBriefGenerateAction,
  briefModelsOf,
  briefNeedsImage,
  briefRunGroups,
  chatGenerateInstruction,
  defaultBriefModel,
  parseChatGenerateAction,
  stripChatGenerateAction,
  readCanvasLastModels,
  writeCanvasLastModel,
  briefVoices,
  briefWantsBoard,
  briefWantsFilm,
  characterImagePrompt,
  propImagePrompt,
  sceneImagePrompt,
  shotImagePrompt,
  parseBriefAsk,
  parseBriefDoc,
  plainChatPrompt,
  shouldOpenBrief,
  looksLikeComposeReport,
  voiceAudioPrompt,
  type BriefAskCard,
  type BriefCard,
  type BriefDocCard,
  type BriefGenerateCard,
  type BriefGenerateCounts,
  type BriefGenerateIntent,
  type BriefMediaGroup,
  type BriefMediaKind,
  type BriefMediaModels,
  type ChatFreeMediaKind,
  type BriefComposeOpts,
  type BriefComposeReport,
  type BriefGenerateProgress,
  type BriefGenerateReport,
  type BriefPath,
  type BriefQuestion,
  type BriefVideoCard,
  type BriefVoiceCard,
  type ChatMediaConfirmCard,
} from '~/utils/canvas-chat-brief'
import { fillI18n } from '~/utils/i18n-fill'
import StudioSelect from '~/components/studio/StudioSelect.vue'
const { growth: growthConfig, load: loadAppConfig } = useStudioAppConfig()
const { isMember } = useWallet()
const { gotoPricing } = usePricingModal()
const { settings, save: saveSettings, setPointsRemind, setPointsThreshold, confirmSpend } = useCanvasAgentSettings()

const { t: tRaw, locale } = useI18n()
const localePath = useLocalePath()
const { confirm } = useConfirm()

/** t() 预编译失效时会把 {n} 原样吐出来，再填一遍 */
function t(key: string, vars?: Record<string, string | number>) {
  const raw = vars ? tRaw(key, vars) : tRaw(key)
  return vars ? fillI18n(String(raw), vars) : String(raw)
}

/**
 * 画布右侧「综合助手」：
 * - 发来剧本或长材料时，先出确认卡。成片走创作稿→锚点→分镜→音色→出图→出视频→合成；设定图和只写剧本在对应步停下。
 * - 短句仍走 POST /user/task，带上最近几句上文。
 *   发送前取目录里第一个已定价文本模型随请求带上——通用文本任务接口空 model
 *   会被直接拒（「请选择模型」，controller/task.go），省不掉
 * - 已保存的画布，会话走 /user/canvas/:id/chat，换设备登录同一账号还能看到。没保存的草稿和 Agent 入口仍留在本机。生成仍走现有的文本任务；创作稿落到文本节点，角色和分镜落到图片节点
 * - 顶部 Tab 只是打开中的快捷入口，关掉 Tab 不删记录；删除只在历史里操作
 * - 「添加 / 资产 / 上传」直接操作画布（由页面转发给 CanvasWorkspace）
 */
const props = withDefaults(defineProps<{
  canvasId: number
  windowMode?: ChatWindowMode
  mobileAgent?: boolean
  /** 画布页提供的桥；只读画布不传，就没有「结合画布」 */
  assist?: AssistBridge | null
  /** 当前选中节点的名字 */
  selection?: string[]
  /** Agent 页只放这一块输入：外观与发送前的选择和画布相同，点发送后把草稿交给画布再发 */
  entry?: boolean
  workCategory?: string
  /** 首页按分类换输入提示。有技能示例时仍用技能例句。 */
  entryPlaceholder?: string
  briefQuote?: (groups?: string[], models?: BriefMediaModels) => { count: number, points: number }
  /** 新手跟练进行中：对话栏照常可见，但不能发送、不建任务、不存会话（跟练不扣点、不写真实数据） */
  practice?: boolean
  /** 技能页底栏：试一试只挂技能和示例，发送后新开画布并直接把这句话发出去 */
  skillDock?: boolean
}>(), {
  assist: null,
  windowMode: 'floating',
  selection: () => [],
  entry: false,
  entryPlaceholder: '',
  briefQuote: undefined,
  practice: false,
  skillDock: false,
})

// 对话栏建任务的路径很多（提问 / 剧本流水线 / 结合画布），跟练期间统一在接口这层拦住；查询与取消照常
const practiceBlockedText = () => t('canvas.practice.chatSendBlocked')
const canvasSource = useCanvasAssetSource(() => props.canvasId)
const taskApi = guardPracticeWrites({ ...rawTaskApi, create: canvasSource.task }, ['create'], () => props.practice, practiceBlockedText)
const assetApi = guardPracticeWrites(rawAssetApi, ['upload'], () => props.practice, practiceBlockedText)
const canvasApi = guardPracticeWrites(rawCanvasApi, ['agent', 'agentRetry', 'chat.create', 'chat.update', 'chat.delete', 'chat.clear'], () => props.practice, practiceBlockedText)

/** 爆款拉片复刻交给画布上的拉片条，不走纯文本规划 */
type ViralChatResult = ViralChatOutcome

const emit = defineEmits<{
  close: []
  windowMode: [mode: ChatWindowMode]
  windowGesture: [kind: ChatGesture, event: PointerEvent | KeyboardEvent]
  insertText: [text: string, label?: string]
  /** 角色或分镜：每张图一个节点。有文本时先落文本，再从图接到这张文本上 */
  insertImages: [items: { label: string, prompt: string, ratio?: string, group?: string, tag?: string }[], fromText?: { text: string, label?: string }, subjects?: SubjectUse[]]
  /** 对白音色：每条声线一个音频节点，接到最近的分镜文本上 */
  insertAudios: [items: { label: string, prompt: string, group?: string, tag?: string }[]]
  resetBrief: []
  generateBrief: [groups: string[], opts?: { models?: BriefMediaModels, limit?: number, shouldStop?: () => boolean, onProgress?: (row: BriefGenerateProgress) => void, onDone?: (report: BriefGenerateReport) => void }]
  generateMedia: [req: { kind: ChatFreeMediaKind, prompt: string, model: string, subjects?: SubjectUse[], ratio?: string, seconds?: number, resolution?: string, label?: string, refs?: Array<{ assetId?: number, url: string, name?: string }> }, opts?: { onTask?: (taskId: number, nodeId?: string) => void, onDone?: (report: ChatMediaReport) => void }]
  /** 出片等待到时但任务还在跑：请画布盯着这个节点，后端给出终态再回调（null = 节点已不在，自己问后端） */
  trackMedia: [nodeId: string, taskId: number, done: (report: ChatMediaReport | null) => void]
  placeVideos: [shots?: string[]]
  composeBrief: [opts?: BriefComposeOpts]
  pickAsset: [autoUpload: boolean, kind?: 'image' | 'video']
  /** 资产选择器选中的资产转成对话附件（输入框上方缩略图） */
  chatAssets: [assets: Asset[]]
  /** 打开画布风格库，选中后由页面回写 applyStyle */
  openStyle: []
  /** 已提交一条本画布的任务（文本对话 / 结合画布）：画布的运行队列要立刻知道 */
  taskStarted: []
  /** Agent 页里的「创建 Skill」：留在本页打开编辑器，不做跳转 */
  createSkill: []
  /** 新画布还没有 id。父页面存好后把 id 交回来 */
  ensureSaved: [done: (id: number) => void]
  /** 爆款拉片复刻：把参考视频放上画布并拉片，或把替换说明写上原片 */
  startViral: [req: ViralChatRequest, done: (result: ViralChatResult) => void]
  /** 输入框或消息里的节点芯片：选中并居中到这条节点 */
  locateNode: [nodeId: string]
}>()

const toast = useToast()
const { user } = useAuth()

type ChatMsg = {
  textRun?: TextRun
  direction?: AgentDirection
  production?: ProductionStep[]
  filmNodeId?: string
  filmNote?: string
  draft?: AgentDraft
  group?: QuestionGroup
  images?: AgentImage[]
  /** 发出去时附上的视频，气泡里直接播，不再只留文件名 */
  clips?: { assetId: number, url: string, cover?: string, name: string }[]
  memory?: AgentPlan['memory']
  resetContext?: boolean
  subjects?: SubjectUse[]
  workCategory?: string
  id: number
  role: 'user' | 'assistant'
  text: string
  /** 助手回复进行中 */
  pending?: boolean
  /** 失败提示 */
  error?: boolean
  taskId?: number
  /** 结合画布提问时的修改方案（对话式工作流生成，API.md 32） */
  plan?: AgentPlan
  /** 每条修改是否勾选 */
  picked?: boolean[]
  planState?: 'ready' | 'applying' | 'applied' | 'undone'
  /** 撤销凭据只在本次打开页面内有效，不写进历史 */
  undoToken?: number
  applyNote?: string
  /** 制作流水线卡片（设置 / 邀请 / 风格格），由前端画 */
  card?: BriefCard
  /** 用户选风格时带上封面 */
  thumb?: string
  /** 这次回复是选中技能后的规划：有改动就落到画布 */
  skillDrive?: boolean
  /**
   * 爆款拉片用过的参考视频。附件、@节点 引用、画布选中都会记进这里；
   * 追问画幅时这一轮没有附件，靠它找回原片。
   */
  videoRef?: { assetId: number, url: string, name: string, nodeId?: string, planned?: boolean, pictures?: ViralChatRequest['pictures'] }
  /** 这轮挂上、还没提交的图片或视频节点 */
  placedMediaIds?: string[]
  /** 这些节点已经提交过生成 */
  placedGenerated?: boolean
  /** 这一轮要用户点选。点中一行就发出去，点「其他」再自己写 */
  ask?: AgentAsk & {
    chosen: number
    note: string
    locked: boolean
    /** 询问块是否展开 */
    open?: boolean
  }
  /** 技能教练写好手册后挂在气泡上的草稿卡 */
  skillDraft?: SkillAuthorCard
  /** 技能教练气泡：恢复会话时继续写手册，不走画布创作计划 */
  skillCoach?: boolean
  /** 这一轮查过的工具，收在「思考过程」里 */
  trace?: string[]
  traceOpen?: boolean
  /** 发出去时贴在这句话上的技能和节点。节点芯片能定位回画布 */
  mentions?: ChatMention[]
}

type ChatMention = {
  kind: 'skill' | 'node'
  id: string
  title: string
  cover: string
  /** 节点产物是不是视频，封面不能当图片画 */
  media?: string
}

type ChatSession = {
  id: string
  title: string
  messages: ChatMsg[]
  updatedAt: number
  /** 历史列表先不带正文，条数用服务端的计数 */
  messageCount?: number
}

type ChatSkill = {
  id: number
  title: string
  slug: string
  cover: string
  description: string
  category: string
  hasGuide: boolean
  /** 提示词模板（{{prompt}} 为灵感占位） */
  prompt?: string
  /** 试一试预填的用户口吻例句 */
  example?: string
  exampleAssets?: Array<{ id?: number, asset_id?: number, url: string, name: string }>
}

// ---- Skill 推荐 ----
const homeEntry = computed(() => props.entry && !props.skillDock)
const skills = ref<ChatSkill[]>([])

async function loadSkills() {
  const res = await skillApi.list({ page: 1, page_size: 24 })
  if (!res?.success || !res.data)
    return
  skills.value = (res.data.items ?? []).map(toChatSkill)
}

function toChatSkill(item: Skill): ChatSkill {
  return {
    id: item.id,
    title: item.title,
    slug: item.slug || `/skill/${item.id}`,
    cover: resolveMediaUrl(item.cover_url),
    description: item.description || '',
    category: item.category || '',
    prompt: item.prompt || '',
    example: item.example || '',
    exampleAssets: skillExampleAssets(item.example_assets),
    // 填了执行契约的 Skill 会真正改变 AI 的工作方式，chip 上标出来（API.md 1.6）
    hasGuide: Boolean(item.guide?.trim() || item.output_format?.trim()),
  }
}

// ---- 技能面板：左分类、中列表、右预览；全部 / 我的收藏 / 我的 / 分类懒加载 ----
const { names: skillCats, load: loadSkillCats } = useContentCategories('skill')
const { requireLogin } = useRequireLogin()
const MINE_NAV = '__mine'
const FAV_NAV = '__fav'
const skillNav = ref('')
const skillPanel = ref<ChatSkill[]>([])
const skillPanelLoading = ref(false)
const skillPanelFailed = ref(false)
const skillPreviewId = ref(0)
const skillPanelCache = new Map<string, ChatSkill[]>()

const skillPrimaryNav = computed(() => [
  { key: '', label: t('全部') },
  { key: FAV_NAV, label: t('canvas.shared.myFavorites') },
  { key: MINE_NAV, label: t('我的') },
])
const skillCategoryNav = computed(() =>
  skillCats.value.map(name => ({ key: name, label: t(name) })),
)
const skillPreview = computed(() => skillPanel.value.find(item => item.id === skillPreviewId.value) || null)
const skillPanelEmpty = computed(() => {
  if (skillNav.value === FAV_NAV)
    return t('canvas.chat.noFavSkills')
  if (skillNav.value === MINE_NAV)
    return t('你还没有自己的 Skill')
  if (skillNav.value)
    return t('canvas.chat.skill.emptyCategory')
  return t('还没有可用的 Skill')
})

function skillTags(item: ChatSkill) {
  return item.category.split(/[、,，/]/).map(part => part.trim()).filter(Boolean)
}

const skillDetail = ref<AgentSkill | null>(null)
const skillDetailRaw = ref<Skill | null>(null)
const skillDetailEditor = ref(false)
const skillDetailLoading = ref(false)

function toAgentSkill(item: Skill): AgentSkill {
  return {
    id: item.id,
    title: item.title,
    desc: item.description,
    author: item.author_name || item.author_nickname || 'EasyTV',
    uses: formatCount(item.uses),
    stars: formatCount(item.stars),
    tag: item.category,
    cover: resolveMediaUrl(item.cover_url) || '/images/work-cover.svg',
    guide: item.guide || '',
    example: item.example || '',
    prompt: item.prompt,
    videoUrl: item.video_url || '',
    favorited: item.favorited,
    mine: item.user_id > 0 && item.user_id === user.value?.id,
    reviewStatus: skillVersions(item).status,
    versions: item,
    reviewRemark: item.review_remark || '',
    teamShared: item.team_shared === true,
    sharedAuthor: item.author_nickname || '',
    scene: item.scene || '',
    howto: item.howto || '',
    output: item.output || '',
  }
}

/** 登录后走我的详情，私有和官方都能读，也不会把每次点开都记成一次使用 */
async function loadSkillForModal(id: number) {
  if (user.value) {
    const mine = await skillApi.mineDetail(id).catch(() => null)
    if (mine?.success && mine.data)
      return mine.data
  }
  const pub = await skillApi.get(id).catch(() => null)
  return pub?.success && pub.data ? pub.data : null
}

const skillChange = useSkillChanges()
let panelRequest = 0
watch(skillChange, () => {
  panelRequest++
  skillPanelCache.clear()
  skillPanel.value = []
  skillPanelLoading.value = false
  if (popover.value === 'skill') void loadSkillPanel(skillNav.value)
})

/** 详情直接打开技能库同一个弹窗，不离开当前页 */
async function openSkillDetail(item: ChatSkill) {
  if (skillDetailLoading.value)
    return
  skillDetailLoading.value = true
  popover.value = null
  try {
    const data = await loadSkillForModal(item.id)
    if (!data) {
      notify(t('Skill 加载失败'), 'error')
      return
    }
    skillDetailRaw.value = data
    skillDetail.value = toAgentSkill(data)
  }
  finally {
    skillDetailLoading.value = false
  }
}

function closeSkillDetail() {
  skillDetail.value = null
}

function onSkillReviewed(id: number) {
  if (skillDetailRaw.value?.id === id)
    closeSkillDetail()
}

function onSkillDetailEdit() {
  if (!skillDetailRaw.value || !skillDetail.value?.mine || skillDetailRaw.value.team_shared)
    return
  if (!skillVersions(skillDetailRaw.value).canEdit)
    return
  skillDetail.value = null
  skillDetailEditor.value = true
}

function onSkillDetailSaved() {
  skillDetailEditor.value = false
}

function focusSkillPreview(items: ChatSkill[]) {
  if (items.some(item => item.id === skillPreviewId.value))
    return
  const active = items.find(item => skillRowOn(item))
  skillPreviewId.value = (active || items[0])?.id || 0
}

watch(skillPanel, items => focusSkillPreview(items))

async function loadSkillPanel(nav: string) {
  const request = ++panelRequest
  const cached = skillPanelCache.get(nav)
  if (cached) {
    skillPanelLoading.value = false
    skillPanel.value = cached
    skillPanelFailed.value = false
    return
  }
  skillPanelLoading.value = true
  skillPanelFailed.value = false
  try {
    const res = nav === MINE_NAV
      ? await skillApi.mine({ page: 1, page_size: 30 })
      : nav === FAV_NAV
        ? await skillApi.favorites({ page: 1, page_size: 30 })
        : await skillApi.list({ page: 1, page_size: 30, category: nav || undefined })
    if (request !== panelRequest || skillNav.value !== nav)
      return
    if (!res?.success || !res.data) {
      skillPanel.value = []
      skillPanelFailed.value = true
      notify(res?.message || t('Skill 加载失败'), 'error')
      return
    }
    // 没有收藏时后端会给 items: null，不能当成请求失败
    const items = (res.data.items ?? []).map(toChatSkill)
    skillPanelCache.set(nav, items)
    skillPanel.value = items
    skillPanelFailed.value = false
  }
  catch {
    if (request !== panelRequest || skillNav.value !== nav)
      return
    skillPanel.value = []
    skillPanelFailed.value = true
    notify(t('Skill 加载失败'), 'error')
  }
  finally {
    if (request === panelRequest) skillPanelLoading.value = false
  }
}

function selectSkillNav(nav: string) {
  if ((nav === FAV_NAV || nav === MINE_NAV) && !requireLogin())
    return
  if (skillNav.value === nav)
    return
  skillNav.value = nav
  skillPreviewId.value = 0
  void loadSkillPanel(nav)
}

/** 没封面、或封面加载失败时改用默认场记板图标 */
const hiddenSkillCovers = ref<Record<number, true>>({})

function skillHasCover(item: ChatSkill | null | undefined) {
  return Boolean(item?.cover) && item != null && !hiddenSkillCovers.value[item.id]
}

function hideSkillCover(id: number) {
  hiddenSkillCovers.value = { ...hiddenSkillCovers.value, [id]: true }
  nextTick(measureChips)
}

function skillRowOn(item: ChatSkill) {
  return activeSkills.value.some(skill => skill.id === item.id)
}

/** 首页 / 技能页一次只用一个。画布可以追加多个。已选中的再点就取消。 */
function pickSkillFromPanel(item: ChatSkill) {
  if (skillRowOn(item)) {
    pickSkill(null)
    popover.value = null
    return
  }
  if (props.entry)
    pickSkill(item)
  else
    addSkill(item)
  popover.value = null
  if (props.entry) {
    dockHoldUntil = Date.now() + 500
    keepHomeComposer()
  }
}

const skillCreateMenu = ref(false)
const skillAuthoring = ref(false)
const skillAuthorMd = ref('')
const skillImportOpen = ref(false)
const skillAuthorEditorOpen = ref(false)
const skillAuthorEditorMeta = ref(false)
const skillAuthorPreset = ref<SkillDraft | null>(null)
const skillAuthorSaved = ref<Skill | null>(null)
const skillAuthorSaving = ref(false)

function stopSkillAuthoring() {
  skillAuthoring.value = false
  skillAuthorMd.value = ''
  skillAuthorSaved.value = null
}

function resumeSkillAuthoringFrom(rows: ChatMsg[]) {
  if (!skillCoachActive(rows))
    return
  skillAuthoring.value = true
  const card = [...rows].reverse().find(row => row.skillDraft)?.skillDraft
  if (card?.markdown)
    skillAuthorMd.value = card.markdown
}

function startSkillAuthoring() {
  if (props.practice) {
    notify(t('canvas.practice.chatSendBlocked'))
    return
  }
  if (!requireLogin())
    return
  popover.value = null
  skillCreateMenu.value = false
  if (props.entry) {
    emit('createSkill')
    return
  }
  if (skillAuthoring.value) {
    nextTick(() => inputRef.value?.focus())
    return
  }
  newChat()
  skillAuthoring.value = true
  skillAuthorMd.value = ''
  skillAuthorSaved.value = null
  pickSkill(null)
  void loadSkillCats()
  const hello: ChatMsg = { id: ++seq, role: 'assistant', text: t('studio.skillEditor.authorAsk.intentQ'), skillCoach: true }
  bindSkillAuthorAsk(hello, skillAuthorStarterAsk(t))
  messages.value.push(hello)
  persistSession()
  nextTick(() => inputRef.value?.focus())
}

function openSkillImport() {
  if (!requireLogin())
    return
  popover.value = null
  skillCreateMenu.value = false
  skillImportOpen.value = true
}

function adoptSkillAuthorCard(card?: SkillAuthorCard | null) {
  if (card?.markdown)
    skillAuthorMd.value = card.markdown
  if (card)
    skillAuthoring.value = true
}

function skillAuthorDraft(): SkillDraft | null {
  const card = skillAuthorCardFromMarkdown(skillAuthorMd.value)
  if (!card)
    return null
  return {
    title: card.title,
    description: card.description,
    category: card.category,
    guide: card.guide,
    scene: card.scene,
    howto: card.howto,
    output: card.output,
  }
}

function finishSkillAuthoring(card?: SkillAuthorCard) {
  adoptSkillAuthorCard(card)
  const draft = skillAuthorDraft()
  if (!draft) {
    notify(t('studio.skillEditor.finishNeedMarkdown'), 'error')
    return
  }
  skillAuthorPreset.value = draft
  skillAuthorEditorMeta.value = false
  skillAuthorEditorOpen.value = true
}

async function saveSkillAuthorCard(attach = false, card?: SkillAuthorCard) {
  adoptSkillAuthorCard(card)
  const draft = skillAuthorDraft()
  if (!draft) {
    notify(t('studio.skillEditor.finishNeedMarkdown'), 'error')
    return
  }
  if (!draft.title.trim() || !draft.guide.trim()) {
    finishSkillAuthoring()
    return
  }
  if (skillAuthorSaving.value || busy.value)
    return
  skillAuthorSaving.value = true
  try {
    const payload = {
      title: draft.title,
      description: draft.description,
      category: draft.category || '',
      guide: draft.guide,
      scene: draft.scene || '',
      howto: draft.howto || '',
      output: draft.output || '',
    }
    const savedId = skillAuthorSaved.value?.id
    const res = savedId
      ? await skillApi.update(savedId, payload)
      : await skillApi.create({ ...payload, title: draft.title, ...(props.canvasId ? { canvas_id: props.canvasId } : {}) })
    if (!res?.success) {
      notify(res?.message || t('保存失败'), 'error')
      return
    }
    const saved = (savedId
      ? { ...skillAuthorSaved.value, ...payload, id: savedId } as Skill
      : res.data) as Skill | null
    if (!saved?.id) {
      notify(t('保存失败'), 'error')
      return
    }
    skillAuthorSaved.value = saved
    skillChange.value = { kind: 'save', id: saved.id }
    if (attach) {
      const chatSkill = toChatSkill(saved)
      skillAuthoring.value = false
      skillAuthorMd.value = ''
      addSkill(chatSkill)
      notify(t('studio.skillEditor.cardAttached'))
      return
    }
    notify(t('studio.skillEditor.cardSaved'))
  }
  catch {
    notify(t('保存失败'), 'error')
  }
  finally {
    skillAuthorSaving.value = false
  }
}

function onSkillImported(draft: SkillDraft) {
  skillImportOpen.value = false
  skillAuthorPreset.value = draft
  skillAuthorEditorMeta.value = false
  skillAuthorEditorOpen.value = true
}

function onSkillAuthorSaved(skill: Skill | null) {
  skillAuthorEditorOpen.value = false
  skillAuthorPreset.value = null
  skillAuthorSaved.value = skill?.id ? skill : skillAuthorSaved.value
  const attach = skill?.id ? toChatSkill(skill) : null
  newChat()
  if (attach)
    addSkill(attach)
}

async function sendSkillAuthor(raw: string) {
  messages.value.push({ id: ++seq, role: 'user', text: raw })
  prompt.value = ''
  if (skillAuthorSettled(raw, t)) {
    for (const row of messages.value) {
      if (row.ask && !row.ask.locked) {
        row.ask.locked = true
        row.ask.note = raw
      }
    }
    const reply: ChatMsg = { id: ++seq, role: 'assistant', text: t('studio.skillEditor.authorAsk.accepted'), skillCoach: true }
    messages.value.push(reply)
    persistSession()
    scrollToEnd()
    return
  }
  if (skillAuthorWantsFix(raw, t)) {
    const reply: ChatMsg = { id: ++seq, role: 'assistant', text: t('studio.skillEditor.authorAsk.fixQ'), skillCoach: true }
    bindSkillAuthorAsk(reply, skillAuthorFixAsk(t))
    messages.value.push(reply)
    persistSession()
    scrollToEnd()
    return
  }
  const reply: ChatMsg = { id: ++seq, role: 'assistant', text: '', pending: true, skillCoach: true }
  messages.value.push(reply)
  busy.value = true
  scrollToEnd()
  persistSession()
  const history = messages.value
    .filter(row => row.id !== reply.id && row.text && !row.pending)
    .slice(-16)
    .map(row => ({ role: row.role as 'user' | 'assistant', content: row.text }))
  const lastUser = history.at(-1)
  const prior = lastUser?.role === 'user' ? history.slice(0, -1) : history
  try {
    const res = await skillApi.author({ message: raw, markdown: skillAuthorMd.value, history: prior })
    if (!res?.success || !res.data) {
      reply.pending = false
      reply.error = true
      reply.text = res?.message || t('studio.skillEditor.agentFailed')
      return
    }
    reply.pending = false
    reply.text = res.data.reply
    if (res.data.markdown && !skillAuthorSettled(raw, t)) {
      skillAuthorMd.value = res.data.markdown
      const card = skillAuthorCardFromMarkdown(res.data.markdown)
      if (card)
        reply.skillDraft = card
    }
    bindSkillAuthorAsk(reply, skillAuthorFollowUpAsk(t, raw, res.data))
  }
  catch {
    reply.pending = false
    reply.error = true
    reply.text = t('studio.skillEditor.agentFailed')
  }
  finally {
    busy.value = false
    persistSession()
    scrollToEnd()
  }
}

// ---- 对话额度（免费对话的每日次数；对话模型由平台统一配置，不由用户选）----
const quota = ref<ChatQuota | null>(null)

/** 打开面板与每次发送结束后刷新（两条路径都刷）；请求失败保留上一次的值，不打断对话 */
async function loadQuota() {
  const res = await aiChatApi.quota()
  if (res?.success && res.data)
    quota.value = res.data
}

// ---- 模型能力 ----
const { models, modelsLoading, textModels, textLoading, warmTextModels, loadModels } = useChatModelMenu()
const chatModel = ref('')
const modelGroups = computed(() => {
  const order: { type: GenerationModel['type'], label: string }[] = [
    { type: 'text', label: '文本' },
    { type: 'image', label: '图片' },
    { type: 'video', label: '视频' },
    { type: 'audio', label: '音频' },
  ]
  return order
    .map(group => ({ ...group, items: models.value.filter(item => item.type === group.type) }))
    .filter(group => group.items.length)
})

watch(textModels, (rows) => {
  const saved = readStorage<{ model?: string }>(CANVAS_AGENT_SETTINGS_KEY, {})
  const want = pickedModelId.value || saved.model || chatModel.value
  chatModel.value = rows.find(row => row.model === want)?.model || rows[0]?.model || ''
})

watch(models, (rows) => {
  // 完整清单可能撤下了预览时选中的模型。
  if (pickedModelId.value && !rows.some(row => row.model === pickedModelId.value))
    pickedModelId.value = ''
  // 图片和视频默认值独立初始化，不阻塞对话菜单。
  void seedEntryGenModels()
})

// ---- 模型面板（Agent 弹层）----
const modelTab = ref<GenerationModel['type']>('text')
/**
 * Agent 自动选模型：开着时对话任务不固定用 chatModel——
 * 带图片附件的消息优先用后台看图文本模型（growth.vision_text_model），没配再按 pickVisionTextModel 的偏好挑；
 * 纯文字用第一个已定价文本模型；结合画布（askAgent）则不传 model，
 * 由服务端优先使用平台指定的模型，无法使用时选择兜底模型。
 */
const AGENT_AUTO_MODEL_KEY = 'easytv-chat-agent-auto-model'
const agentAutoModel = ref(false)
/** 关掉自动后，工具栏和列表高亮用的模型；空则沿用当前对话模型 */
const pickedModelId = ref('')
const activeModelGroup = computed(() => modelGroups.value.find(group => group.type === modelTab.value))
const selectedTextModel = computed(() => pickedModelId.value || chatModel.value)
const displayModel = computed(() => {
  const id = selectedTextModel.value
  return models.value.find(item => item.model === id) || textModels.value.find(item => item.model === id) || null
})
/** 画布浮窗在模型选择器的提示里显示配置来源。 */
const modelNote = computed(() => {
  if (!agentAutoModel.value && displayModel.value)
    return t('canvas.chat.settings.modelInUse', { name: shortModelName(displayModel.value) })
  return t('canvas.chat.settings.modelManaged')
})
/**
 * 比例、时长、分辨率不再在工具栏里选，由对话里的 AI 来问。
 * 模型没写明时，仍用这里记住的值兜底，避免出片缺参数。
 */
const showRatio = computed(() => {
  const type = displayModel.value?.type
  return !agentAutoModel.value && (type === 'text' || type === 'image' || type === 'video')
})
const showDuration = computed(() => {
  const type = displayModel.value?.type
  return !agentAutoModel.value && (type === 'text' || type === 'video' || type === 'audio')
})
const PARAM_RATIOS = ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'] as const
const GEN_PARAMS_KEY = 'easytv-chat-gen-params'
const genRatio = ref<(typeof PARAM_RATIOS)[number]>('16:9')
const genSeconds = ref(15)
const genResolution = ref('')
const durationChoices = computed(() => {
  const list = (displayModel.value?.durations || []).filter(n => n > 0)
  return list.length ? list : [5, 10, 15]
})
const resolutionChoices = computed(() => {
  const model = displayModel.value
  if (!model || agentAutoModel.value)
    return []
  const list = (model.resolutions || []).map(item => item.trim()).filter(Boolean)
  if (list.length)
    return list
  if (model.type === 'video')
    return Object.keys(model.price_factors?.resolution || {})
  return []
})
function loadGenParams() {
  const saved = readStorage<{ ratio?: string, seconds?: number, resolution?: string }>(GEN_PARAMS_KEY, {})
  if (PARAM_RATIOS.includes(saved.ratio as (typeof PARAM_RATIOS)[number]))
    genRatio.value = saved.ratio as (typeof PARAM_RATIOS)[number]
  if (typeof saved.seconds === 'number' && saved.seconds > 0)
    genSeconds.value = saved.seconds
  if (saved.resolution)
    genResolution.value = saved.resolution
}

function saveGenParams() {
  writeStorage(GEN_PARAMS_KEY, {
    ratio: genRatio.value,
    seconds: genSeconds.value,
    resolution: genResolution.value,
  })
}

function clampGenParams() {
  if (showDuration.value && !durationChoices.value.includes(genSeconds.value))
    genSeconds.value = durationChoices.value[durationChoices.value.length - 1] ?? 15
  const resolutions = resolutionChoices.value
  if (!resolutions.length) {
    genResolution.value = ''
    return
  }
  const hit = resolutions.find(item => item.toLowerCase() === genResolution.value.trim().toLowerCase())
  genResolution.value = hit || resolutions[0]!
}

/** 选中的风格只跟请求走，不写进对话气泡 */
function styleRequestPrefix() {
  if (!activeStylePrompt.value)
    return ''
  return `${t('风格：{style}', { style: activeStylePrompt.value })}\n`
}

function withoutStylePrefix(text: string) {
  const prefix = styleRequestPrefix()
  return prefix && text.startsWith(prefix) ? text.slice(prefix.length) : text
}
/** 列表上的 icon 是 Lobe 图标名，选择器不再为图标打详情 */
function listedIcon(model: string) {
  const row = models.value.find(item => item.model === model) || textModels.value.find(item => item.model === model)
  return String(row?.icon || '').trim()
}

function modelIconKey(item: { model: string, icon?: string } | null | undefined) {
  if (!item?.model)
    return ''
  return String(item.icon || '').trim() || listedIcon(item.model)
}

function modelMark(item: { model: string, label?: string } | null | undefined) {
  if (!item)
    return '?'
  const name = shortModelName(item as GenerationModel).trim()
  return (name[0] || '?').toUpperCase()
}

/** 对话卡片只带模型标识：从清单里换成展示名，清单没有就按标识生成可读名 */
function modelDisplayNameOf(model: string) {
  const id = String(model || '').trim()
  const row = models.value.find(item => item.model === id)
  return row ? shortModelName(row) : prettyModelSlug(id)
}

/** 当前展示的模型一确定就拉图标，不必等点开模型列表 */
function ensureModelIcon(model: string) {
  const icon = listedIcon(model)
  if (icon)
    void fetchLobeInlineSvg(icon)
}

/** 点开模型菜单后预取这一类的图标文件，名字来自列表 */
function warmModelIcons(type = modelTab.value) {
  const group = modelGroups.value.find(item => item.type === type)
  const ids = (group?.items || []).map(item => item.model)
  if (displayModel.value && !agentAutoModel.value)
    ids.push(displayModel.value.model)
  for (const id of ids) {
    const icon = listedIcon(id)
    if (icon)
      void fetchLobeInlineSvg(icon)
  }
}

watch(displayModel, (model) => {
  if (model?.model && !agentAutoModel.value)
    ensureModelIcon(model.model)
  clampGenParams()
})
watch(agentAutoModel, () => clampGenParams())

/** 文本模型改回自动。已添加的技能留在输入框上。 */
function enableAgentAuto() {
  agentAutoModel.value = true
  writeStorage(AGENT_AUTO_MODEL_KEY, true)
  popover.value = null
}

/** 在模型菜单里拨 Auto：菜单留着，方便接着看模型或再关掉 */
function toggleAgentAutoModel() {
  agentAutoModel.value = !agentAutoModel.value
  writeStorage(AGENT_AUTO_MODEL_KEY, agentAutoModel.value)
}

/** Auto 开关下的实际对话模型：带图优先用后台看图文本模型，纯文字挑第一个已定价的 */
function autoChatModel(attachments: ChatAttachment[] = []) {
  const hasImage = attachments.some(item => item.kind === 'image')
  if (hasImage) {
    const vision = pickVisionTextModel(models.value, growthConfig.value?.vision_text_model)
    if (vision)
      return vision
  }
  const priced = textModels.value.filter(item => item.priced)
  return priced[0]?.model || textModels.value[0]?.model || chatModel.value
}

/** 对话必须走文本模型：自由创作里选了图/视频模型时，不能把图片模型拿去跑对话 */
function dialogueTextModel(attachments: ChatAttachment[] = []) {
  if (agentAutoModel.value)
    return autoChatModel(attachments)
  const hit = textModels.value.find(item => item.model === chatModel.value)
  if (hit?.type === 'text' && chatModel.value)
    return chatModel.value
  return autoChatModel(attachments)
}

// ---- 风格：名字和封面留在底栏按钮上，提示词片段发送时拼在最前面 ----
const styleKey = computed(() => `easytv-chat-style-${props.entry ? 'entry' : (props.canvasId || 'draft')}`)
const activeStyleId = ref(0)
const activeStyleName = ref('')
const activeStylePrompt = ref('')
const activeStyleCover = ref('')
const styleCoverBroken = ref(false)
const styleCoverSrc = computed(() => activeStyleCover.value ? resolveMediaUrl(activeStyleCover.value) : '')

watch(styleCoverSrc, () => {
  styleCoverBroken.value = false
})

function writeActiveStyle(id: number, name: string, prompt: string, cover: string) {
  activeStyleId.value = name ? id : 0
  activeStyleName.value = name
  activeStylePrompt.value = prompt
  activeStyleCover.value = cover
  writeStorage(styleKey.value, { id: activeStyleId.value, name, prompt, cover })
}

function applyStyle(style: { id?: number, name?: string, prompt?: string, cover_url?: string } | null) {
  const name = style?.name || ''
  const id = Number(style?.id) || 0
  const same = id ? activeStyleId.value === id : name === activeStyleName.value
  if (!name || same)
    writeActiveStyle(0, '', '', '')
  else
    writeActiveStyle(id, name, style?.prompt || name, style?.cover_url || '')
}

// ---- 附件：+ 菜单按当前模式给出图片 / 视频 / 音频 / 剧本。剧本读 txt 落到文本节点；其余缩略图放在输入框上方，随消息一起发送 ----
type ChatAttachment = {
  key: string
  /** image / video / audio=资产引用 */
  kind: 'image' | 'video' | 'audio'
  name: string
  content?: string
  assetId?: number
  url?: string
  src?: string
  /** 资产上传中 */
  pending?: boolean
  role?: 'product' | 'reference' | 'person' | 'background'
  width?: number
  height?: number
}
const attachments = ref<ChatAttachment[]>([])
const attachPreview = ref<{ src: string, kind: ChatAttachment['kind'], caption: string } | null>(null)

function openAttachPreview(item: ChatAttachment) {
  if (item.pending)
    return
  const src = item.src || item.url || ''
  if (!src)
    return
  attachPreview.value = { src, kind: item.kind, caption: item.name }
}

type AttachKind = 'image' | 'video' | 'audio'
type AttachMenuKind = AttachKind | 'script'
type AttachMenuItem = {
  kind: AttachMenuKind
  icon: string
  label: string
  hint: string
  accept: string
}

const SCRIPT_MAX = 5000

const attachImage: AttachMenuItem = { kind: 'image', icon: 'i-lucide-image', label: '', hint: 'jpeg, jpg, png', accept: 'image/*' }
const attachVideo: AttachMenuItem = { kind: 'video', icon: 'i-lucide-clapperboard', label: '', hint: '', accept: 'video/*' }
const attachAudio: AttachMenuItem = { kind: 'audio', icon: 'i-lucide-audio-lines', label: '', hint: 'mp3, wav, m4a', accept: 'audio/*' }
const attachScript: AttachMenuItem = { kind: 'script', icon: 'i-lucide-pen-line', label: '', hint: '', accept: '.txt,.text,.md,.markdown,text/plain,text/markdown' }

/** 选了技能：图片、视频、剧本。选了模型：图片、视频、音频。Agent 自动再加剧本 */
const attachMenu = computed<AttachMenuItem[]>(() => {
  const image = { ...attachImage, label: t('图片') }
  const video = { ...attachVideo, label: t('视频'), hint: `mp4, mov，${t('canvas.chat.attach.videoLimit')}` }
  const audio = { ...attachAudio, label: t('音频') }
  const script = { ...attachScript, label: t('canvas.chat.attach.script'), hint: `txt，${t('canvas.chat.attach.scriptLimit')}` }
  if (homeEntry.value)
    return [image, video, audio, script]
  if (activeSkill.value)
    return [image, video, script]
  if (!agentAutoModel.value)
    return [image, video, audio]
  return [image, video, audio, script]
})

const ATTACH_ICON: Record<ChatAttachment['kind'], string> = {
  image: 'i-lucide-image',
  video: 'i-lucide-clapperboard',
  audio: 'i-lucide-audio-lines',
}

function onAttachMenu(item: AttachMenuItem) {
  pickAttachFile(item.kind)
}

function textModelAllows(kind: AttachKind) {
  return allowsChatAttachment(kind, agentAutoModel.value ? null : displayModel.value, {
    visionModel: growthConfig.value?.vision_text_model,
    videoFrames: homeEntry.value || (!!props.assist && !props.entry),
  })
}

function attachKindOf(file: File): AttachMenuKind | '' {
  if (file.type.startsWith('image/'))
    return 'image'
  if (file.type.startsWith('video/'))
    return 'video'
  if (file.type.startsWith('audio/'))
    return 'audio'
  if (isScriptFile(file))
    return 'script'
  return ''
}

function rejectUnsupported(kind: 'image' | 'video' | 'audio') {
  const name = kind === 'image' ? t('图片') : kind === 'video' ? t('视频') : t('音频')
  notify(t('canvas.chat.modelUnsupported', { name }), 'error')
}

function pickLocalFile() {
  popover.value = null
  nextTick(() => {
    const input = rootEl.value?.querySelector<HTMLInputElement>('.canvas-chat__attach-file[data-kind="any"]') ?? null
    beginHomeFilePick(input)
    input?.click()
  })
}

async function onAnyAttachFile(event: Event) {
  endHomeFilePick()
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file)
    return
  const kind = attachKindOf(file)
  if (!kind) {
    notify(t('上传失败，请稍后重试'), 'error')
    return
  }
  const holder = { files: [file], value: '' }
  await onAttachFile({ target: holder } as unknown as Event, kind)
}

function pickAttachFile(kind: AttachMenuKind) {
  popover.value = null
  nextTick(() => {
    const input = rootEl.value?.querySelector<HTMLInputElement>(`.canvas-chat__attach-file[data-kind="${kind}"]`) ?? null
    beginHomeFilePick(input)
    input?.click()
  })
}

function videoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url)
      resolve(video.duration || 0)
    }
    video.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(0)
    }
    video.src = url
  })
}

function scriptFileName(name: string) {
  const base = name.replace(/\.[^.]+$/, '').trim()
  return base || t('canvas.chat.attach.script')
}

function isScriptFile(file: File) {
  return /\.(txt|text|md|markdown)$/i.test(file.name) || file.type.startsWith('text/')
}

/** 剧本不是单独的节点：txt 读进文本节点，超长只留前 5000 字 */
async function placeScriptFile(file: File) {
  if (!isScriptFile(file)) {
    notify(t('上传失败，请稍后重试'), 'error')
    return
  }
  let text = ''
  try {
    text = (await file.text()).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim()
  }
  catch {
    notify(t('上传失败，请稍后重试'), 'error')
    return
  }
  if (!text) {
    notify(t('上传失败，请稍后重试'), 'error')
    return
  }
  if (text.length > SCRIPT_MAX) {
    text = text.slice(0, SCRIPT_MAX)
    notify(t('canvas.chat.attach.scriptTrimmed'))
  }
  if (homeEntry.value) {
    prompt.value = [prompt.value, text].filter(Boolean).join('\n')
    focusAssist()
    return
  }
  emit('insertText', text, scriptFileName(file.name))
}

async function onAttachFile(event: Event, kind: AttachMenuKind) {
  endHomeFilePick()
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file)
    return
  if (kind === 'script') {
    await placeScriptFile(file)
    return
  }
  if (file.type && attachKindOf(file) !== kind) {
    notify(t('上传失败，请稍后重试'), 'error')
    return
  }
  if (!textModelAllows(kind)) {
    rejectUnsupported(kind)
    return
  }
  // reactive 包装后再入列：后续改 pending / url / assetId 才会触发视图更新
  const item = reactive<ChatAttachment>({
    key: `${kind[0]}${Date.now()}`,
    kind,
    name: file.name,
    pending: true,
  })
  attachments.value.push(item)
  if (kind === 'video') {
    const duration = await videoDuration(file)
    if (!attachments.value.includes(item))
      return
    if (duration > 61) {
      notify(t('canvas.chat.attach.videoTooLong'), 'error')
      removeAttachment(item.key)
      return
    }
  }
  const res = await canvasSource.run(canvasId => assetApi.upload(file, { canvasId })).catch(() => null)
  if (!attachments.value.includes(item))
    return
  item.pending = false
  if (!res?.success || !res.data) {
    notify(res?.message || t('上传失败，请稍后重试'), 'error')
    removeAttachment(item.key)
    return
  }
  const asset: Asset = res.data
  item.assetId = asset.id
  fillAttachMedia(item, asset)
}

function fillAttachMedia(item: ChatAttachment, asset: Asset) {
  const src = resolveMediaUrl(asset.url)
  const cover = resolveMediaUrl(asset.cover_url || '')
  item.src = src
  item.url = item.kind === 'video' ? (videoCoverUrl(src, cover) || cover) : (cover || src)
}

function removeAttachment(key: string) {
  attachments.value = attachments.value.filter(item => item.key !== key)
}

/** 资产选择器选中的资产转成附件（与 + 菜单上传同一形态：输入框上方缩略图） */
function addAssetAttachments(assets: Asset[]) {
  const rejected = new Set<AttachKind>()
  for (const asset of assets) {
    const kind = asset.type === 'image' || asset.type === 'video' || asset.type === 'audio' ? asset.type : null
    if (!kind)
      continue
    if (!textModelAllows(kind)) {
      rejected.add(kind)
      continue
    }
    const next: ChatAttachment = {
      key: `a${asset.id}-${Date.now()}`,
      kind,
      name: asset.name,
      assetId: asset.id,
    }
    fillAttachMedia(next, asset)
    attachments.value.push(next)
  }
  rejected.forEach(rejectUnsupported)
  if (attachments.value.length)
    keepHomeComposer()
}

function attachmentSummary(list: ChatAttachment[]) {
  if (!list.length)
    return ''
  return `[${t('参考素材')}：${list.map(item => item.name).join('、')}]`
}

function sentShotCaption(role?: ChatAttachment['role']) {
  if (role === 'product')
    return t('canvas.chat.sentShot.product')
  if (role === 'reference')
    return t('canvas.chat.sentShot.reference')
  if (role === 'person')
    return t('canvas.chat.sentShot.person')
  if (role === 'background')
    return t('canvas.chat.sentShot.background')
  return ''
}

// ---- 会话与历史 ----
// 已保存的画布走账号接口；草稿和 Agent 入口没有画布 id，仍写在本机。
const prompt = ref('')

type ComposeHit = {
  key: string
  kind: 'node' | 'workflow' | 'asset' | 'skill' | 'subject'
  subject?: SubjectUse
  cover?: string
  title: string
  hint: string
  insert: string
  skill?: ChatSkill
  asset?: Asset
  nodeId?: string
}

type ComposerNode = { id: string, label: string, url: string, kind: string }

const composeMenu = ref<'at' | 'slash' | null>(null)
const composeItems = ref<ComposeHit[]>([])
const composeIndex = ref(0)
const composeTrigger = ref<ComposerTrigger | null>(null)
let composeToken = 0
const messages = ref<ChatMsg[]>([])
const project = computed(() => agentContext(messages.value))
const contextStart = computed(() => messages.value.findLastIndex(item => item.resetContext) + 1)
const boardKind = ref<AgentAsk['kind']>()
const boardItems = computed(() => (props.assist?.mediaNodes?.() ?? [])
  .filter(node => node.kind === boardKind.value)
  .map(node => ({ ...node, label: node.name })))

function pickBoardMedia(id: string) {
  const node = boardItems.value.find(item => item.id === id)
  boardKind.value = undefined
  if (!node || busy.value || props.practice || attachments.value.some(item => item.assetId === node.assetId))
    return
  attachments.value.push({ key: `node-${id}`, kind: node.kind, assetId: node.assetId, src: node.url, url: node.url, name: node.name })
}

function resetAgentContext() {
  const last = messages.value.at(-1)
  if (!last || busy.value)
    return
  last.resetContext = true
  if (last.ask)
    last.ask.locked = true
  persistSession()
}
const chatCategory = ref<string>()
function restoreCategory() {
  chatCategory.value = [...messages.value].reverse().find(item => item.role === 'user')?.workCategory
}
const contextCirc = 2 * Math.PI * 6
const contextUsed = computed(() => {
  const chunks = [prompt.value]
  for (const item of messages.value)
    chunks.push(item.text || '', ...(item.trace || []))
  for (const skill of activeSkills.value)
    chunks.push(skill.title || '', skill.description || '')
  const tokens = Math.ceil(chunks.join('').length / 1.6)
  const id = (agentAutoModel.value ? '' : (displayModel.value?.model || '')).toLowerCase()
  const budget = /1m|1000k|long/.test(id) ? 1_000_000 : 128_000
  return Math.max(0, Math.min(100, Math.round((tokens / budget) * 100)))
})
const contextArc = computed(() => (contextCirc * contextUsed.value) / 100)
const briefAuto = ref(false)
const sessions = ref<ChatSession[]>([])
const openTabIds = ref<string[]>([])
const sessionId = ref('')
const inputRef = ref<HTMLTextAreaElement | null>(null)
/** 首页入口共用这一条胶囊：点进去展开，空着点到外面再收回。 */
const homeOpen = ref(false)
/** 技能页「试一试」带上的例句，仅作空发送兜底；输入框里已经预填 */
const skillExample = ref('')
/** 刚点了试一试：这几百毫秒里不要被失焦或滚动收回去 */
let dockHoldUntil = 0

/** 首页入口，画布和对话用同一条输入框。 */
function homeCapsule() {
  return props.entry
}

/** 首页由布局分配剩余高度，只有技能页胶囊需要根据内容调整高度。 */
function fitEntryInput() {
  const el = inputRef.value
  if (!homeCapsule() || !el)
    return
  if (homeEntry.value) {
    syncSkillDockLine()
    return
  }
  if (!homeOpen.value) {
    el.style.height = '34px'
    el.style.overflowY = 'hidden'
    return
  }
  // 长占位在胶囊还没拉宽时会折行，不能用它计算空框高度。
  if (!prompt.value.trim()) {
    el.style.height = '90px'
    el.style.overflowY = 'hidden'
  }
  else {
    const cap = 160
    el.style.height = '26px'
    const content = Math.max(el.scrollHeight, 90)
    el.style.height = `${Math.min(content, cap)}px`
    el.style.overflowY = el.scrollHeight > cap ? 'auto' : 'hidden'
  }
  syncSkillDockLine()
  nextTick(syncSkillDockLine)
}

/** 刚展开的这几百毫秒里，焦点滚进视口会触发滚动，不能据此把胶囊收回去 */
let homeOpenedAt = 0

function setHomeOpen(open: boolean) {
  if (!homeCapsule() || homeOpen.value === open)
    return
  homeOpen.value = open
  if (open)
    homeOpenedAt = Date.now()
  nextTick(fitEntryInput)
}

function homeComposerBusy() {
  return Boolean(prompt.value.trim() || attachments.value.length || composerNodes.value.length || composerSubjects.value.length || popover.value)
}

function skillDockHeld() {
  return Date.now() < dockHoldUntil
}

/** 刷新时浏览器会把焦点还给输入框，这时还不能展开，否则胶囊会带着左侧圆点变成大块。 */
const homeBooted = ref(false)
/** 系统文件框开着时，失焦不要把胶囊收回去 */
let homePickingFile = false
let homeFilePickCleanup: (() => void) | null = null

function settleHomeEntry() {
  if (!homeCapsule())
    return
  homeOpen.value = false
  if (inputRef.value && document.activeElement === inputRef.value)
    inputRef.value.blur()
  fitEntryInput()
}

function onHomeFocusIn() {
  if (!homeBooted.value)
    return
  if (homeCapsule())
    setHomeOpen(true)
}

function onHomeFocusOut(event: FocusEvent) {
  if (!homeCapsule())
    return
  const next = event.relatedTarget
  if (next instanceof Node && rootEl.value?.contains(next))
    return
  window.setTimeout(() => {
    if (!homeCapsule())
      return
    const active = document.activeElement
    if (active && rootEl.value?.contains(active))
      return
    if (homePickingFile || skillDockHeld() || homeComposerBusy())
      return
    if (document.querySelector('.studio-modal-mask'))
      return
    homeOpen.value = false
    nextTick(fitEntryInput)
  }, 80)
}

function onHomePointerDown(event: PointerEvent) {
  if (homePickingFile)
    endHomeFilePick(false)
  if (!homeOpen.value || !homeCapsule())
    return
  const target = event.target
  if (!(target instanceof Node) || rootEl.value?.contains(target))
    return
  if (target instanceof Element && target.closest('.studio-modal-mask, .canvas-chat__pop'))
    return
  if (skillDockHeld() || homeComposerBusy())
    return
  homeOpen.value = false
  nextTick(fitEntryInput)
}

/** 菜单里切选项、选完素材后，输入框继续留在展开态。 */
function keepHomeComposer() {
  if (!homeCapsule())
    return
  setHomeOpen(true)
  nextTick(() => {
    if (homePickingFile)
      return
    inputRef.value?.focus()
  })
}

function endHomeFilePick(refocus = true) {
  if (!homePickingFile)
    return
  homePickingFile = false
  homeFilePickCleanup?.()
  homeFilePickCleanup = null
  if (refocus)
    keepHomeComposer()
}

function beginHomeFilePick(input: HTMLInputElement | null) {
  if (!homeCapsule())
    return
  homePickingFile = true
  setHomeOpen(true)
  if (!input) {
    endHomeFilePick()
    return
  }
  const finish = () => endHomeFilePick()
  homeFilePickCleanup = () => {
    input.removeEventListener('cancel', finish)
    window.removeEventListener('focus', finish)
  }
  input.addEventListener('cancel', finish, { once: true })
  window.setTimeout(() => {
    if (homePickingFile)
      window.addEventListener('focus', finish, { once: true })
  }, 400)
}

function focusEntryField(event: PointerEvent) {
  if (!homeCapsule())
    return
  const target = event.target
  if (target instanceof Element && target.closest('button, a, textarea, input'))
    return
  // 小球和技能芯片本身不能聚焦。不取消这次按下，浏览器会在随后的 mousedown 里把刚放进输入框的焦点收走，胶囊刚展开又被收回。
  event.preventDefault()
  inputRef.value?.focus({ preventScroll: true })
}

watch(prompt, () => nextTick(fitEntryInput))

function addComposerNode(node: { id: string, label: string, url?: string, kind?: string }) {
  const id = node.id.trim()
  const label = node.label.trim()
  if (!id || !label || composerNodes.value.some(item => item.id === id))
    return
  // 文本节点的 content 是原文，音频也没有可直接显示的图片封面。
  const url = node.kind === 'text' || node.kind === 'audio' ? '' : node.url || ''
  composerNodes.value = [...composerNodes.value, { id, label, url, kind: node.kind || '' }]
}

function isVideoCover(url: string, kind = '') {
  return kind === 'video' || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url)
}

function locateMention(id: string) {
  if (id)
    emit('locateNode', id)
}

/** 输入框还聚焦时点中画布节点，收成芯片，不写进占位文字 */
function insertNodeCite(name: string) {
  const node = props.assist?.citedNode?.(name)
  if (node) {
    addComposerNode(node)
    nextTick(() => inputRef.value?.focus())
    return
  }
  const token = `@节点「${name}」 `
  if (prompt.value.includes(token.trim()))
    return
  const el = inputRef.value
  const start = el?.selectionStart ?? prompt.value.length
  const end = el?.selectionEnd ?? start
  prompt.value = `${prompt.value.slice(0, start)}${token}${prompt.value.slice(end)}`
  nextTick(() => {
    const box = inputRef.value
    if (!box)
      return
    box.focus()
    const pos = start + token.length
    box.setSelectionRange(pos, pos)
  })
}

function onCitePointer(event: PointerEvent) {
  const box = inputRef.value
  const el = event.target as HTMLElement | null
  if (!box || !el || props.entry || props.practice || box.disabled)
    return
  if (document.activeElement !== box)
    return
  if (el.closest('.canvas-chat, button, input, textarea, .vue-flow__handle, .cnode-player__bar, .cnode__resize, .cnode__editor'))
    return
  const nodeEl = el.closest('.vue-flow__node')
  if (!nodeEl)
    return
  const marked = nodeEl.querySelector('[data-cite-name]')?.getAttribute('data-cite-name')?.trim()
  const id = nodeEl.getAttribute('data-id') || ''
  const name = marked || props.assist?.context().find(item => item.id === id)?.label?.trim()
  if (!name)
    return
  insertNodeCite(name)
}

onMounted(() => {
  nextTick(() => {
    settleHomeEntry()
    homeBooted.value = true
  })
  document.addEventListener('pointerdown', onCitePointer, true)
  document.addEventListener('pointerdown', onHomePointerDown)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onCitePointer, true)
  document.removeEventListener('pointerdown', onHomePointerDown)
})
const bodyRef = ref<HTMLElement | null>(null)
const busy = ref(false)
/** 正在取消当前这一轮，按钮变灰，避免连点 */
const stopping = ref(false)
/** 这一轮是图片 / 视频 / 音频出片：已经交给模型，停止不会取消任务，也不退积分 */
const mediaBusy = ref(false)
/** 历史删除 / 清空进行中，避免连点打出两次请求 */
const historyBusy = ref(false)
let seq = 0
let stopChatPoll = () => {}
/** 每一轮发送一个编号。停止或离开对话后编号作废，晚到的回包不再改界面 */
let runId = 0
/** 顺序出图这一轮。停止只抬高 stopped，不取消已经提交的那条 */
let briefEpoch = 0
let briefBatchEpoch = 0
let briefStoppedEpoch = 0
let briefProgressId = 0
/** 这一轮已经创建出来的任务。停止时用它取消，不能用消息上可能还留着的上一轮 taskId */
let runTaskId = 0
let runAgent = false
const pendingChatRefs = new Map<number, NonNullable<ChatMediaConfirmCard['refs']>>()
const pendingBriefBatch = new Map<number, { title: string, models?: BriefMediaModels }>()
const CHAT_MEDIA_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9']

function chatMediaTypeOptions() {
  return [
    { value: 'image', label: t('canvas.chat.media.kindImage') },
    { value: 'video', label: t('canvas.chat.media.kindVideo') },
    { value: 'audio', label: t('canvas.chat.media.kindAudio') },
  ]
}

function briefModelOptions(kind: BriefMediaKind, optional = false) {
  const rows = briefCatalog(kind)
  const listed = rows.map(row => ({
    value: row.model,
    label: `${shortModelName(row)} · ${priceHint(row)}`,
  }))
  const skip = { value: '', label: t('canvas.chat.brief.skipAudioModel') }
  if (!rows.length) {
    if (optional)
      return modelsLoading.value
        ? [skip, { value: '__loading', label: t('加载中…'), disabled: true }]
        : [skip]
    return [{ value: '', label: t('加载中…'), disabled: true }]
  }
  return optional ? [skip, ...listed] : listed
}

function chatMediaModelOptions(kind: ChatFreeMediaKind) {
  return briefModelOptions(kind)
}

function chatMediaRatioOptions(current = '') {
  const extra = current && !CHAT_MEDIA_RATIOS.includes(current)
    ? [{ value: current, label: current }]
    : []
  return [...extra, ...CHAT_MEDIA_RATIOS.map(ratio => ({ value: ratio, label: ratio }))]
}
/** 本机临时 id（s…）换成服务端 id 之后，还在排队的保存沿用新 id */
const localToServer = new Map<string, string>()
let chatQueue: Promise<void> = Promise.resolve()
let syncToken = 0

const storageScope = computed(() => props.skillDock ? 'skill-dock' : (props.entry ? 'entry' : (props.canvasId || 'draft')))
const storageKey = computed(() => `easytv-chat-${storageScope.value}`)
const openTabsKey = computed(() => `easytv-chat-open-${storageScope.value}`)
const activeTabKey = computed(() => `easytv-chat-active-${storageScope.value}`)
const skillKey = computed(() => `easytv-chat-skill-${storageScope.value}`)
/**
 * 当前激活的 Skill：激活后整段对话都带 skill_id，服务端据此注入这个 Skill 的
 * 技能指令（API.md 1.6），同时给作者记分成。
 */
const activeSkills = ref<ChatSkill[]>([])
/** 输入框里点名的画布节点。不写进占位文字，悬停可定位 */
const composerNodes = ref<ComposerNode[]>([])
const composerSubjects = ref<SubjectUse[]>([])
const nextCitation = computed(() => props.selection.find(label => !composerNodes.value.some(node => node.label === label)))
const suggestedSkills = computed(() => messages.value.length ? [] : skills.value.slice(0, nextCitation.value ? 2 : 3))
const activeSkill = computed(() => activeSkills.value[0] || null)
/** 技能显示在工具栏按钮上，输入框里不再贴芯片 */
const composerSkillChips = computed(() => [] as ChatSkill[])
const showComposerChips = computed(() => composerSkillChips.value.length + composerNodes.value.length + composerSubjects.value.length > 0)
const chipsEl = ref<HTMLElement | null>(null)
const chipIndent = ref('0px')
const chipPad = ref('0px')

/** 首页和技能页将芯片贴在输入框第一行。画布浮窗单独排一行，以免长文滚动时重叠。 */
function measureChips() {
  if (!props.entry)
    return
  const node = chipsEl.value
  if (!node) {
    chipIndent.value = '0px'
    chipPad.value = '0px'
    return
  }
  const oneLine = node.offsetHeight <= 32
  chipIndent.value = oneLine ? `${node.offsetWidth + 8}px` : '0px'
  chipPad.value = oneLine ? '0px' : `${node.offsetHeight + 6}px`
  syncSkillDockLine()
}

/** 展开后标签跟着输入框第一行走，避免标签和文字各算各的垂直位置。 */
function syncSkillDockLine() {
  const chips = chipsEl.value
  const ta = inputRef.value
  if (!props.entry || !chips || !ta)
    return
  if (!homeOpen.value) {
    chips.style.top = ''
    chips.style.transform = ''
    return
  }
  chips.style.top = `${ta.offsetTop - ta.scrollTop}px`
  chips.style.transform = 'none'
}

let chipObserver: ResizeObserver | undefined
watch(chipsEl, (node) => {
  if (!props.entry)
    return
  chipObserver?.disconnect()
  chipObserver = undefined
  if (!node) {
    measureChips()
    return
  }
  measureChips()
  if (typeof ResizeObserver === 'undefined')
    return
  chipObserver = new ResizeObserver(() => measureChips())
  chipObserver.observe(node)
})
onScopeDispose(() => chipObserver?.disconnect())

/** 这张画布能不能用结合画布：需要已保存（有 id）且可编辑 */
const assistAvailable = computed(() => Boolean(props.assist && props.canvasId))
/**
 * 每日免费次数只覆盖「结合画布」的 agent 对话（服务端 IsFreeChatTask 要求带 params.agent）。
 * 普通对话是普通文本任务，仍按积分计费，所以次数文案与用尽禁用都只在这条免费路径上生效，
 * 否则会出现「界面说免费、实际扣积分」或「0 次时连付费的普通对话也发不出去」。
 */
const freeChatActive = computed(() => false)
/** 平台关掉对话（AgentEnabled=false）：这条路径点了必被后端拒（「对话式工作流生成暂未开启」），直接禁用并提示 */
const chatDisabled = computed(() => freeChatActive.value && chatQuotaDisabled(quota.value))
const quotaLabel = computed(() => (freeChatActive.value && !chatDisabled.value ? chatQuotaLabel(quota.value, (key, params) => t(key, params ?? {})) : null))
const quotaExhausted = computed(() => freeChatActive.value && !chatDisabled.value && chatQuotaExhausted(quota.value))

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as T : fallback
  }
  catch {
    return fallback
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  }
  catch {
    // 私密模式等情况下忽略
  }
}

/** 已保存画布的会话在账号上；草稿和 Agent 入口没有画布 id */
function useRemoteChat() {
  return !props.entry && Number(props.canvasId) > 0
}

/** 服务端是 Unix 秒，历史时间在界面上按毫秒算 */
function chatStamp(ts: number) {
  const n = Number(ts) || 0
  if (n <= 0)
    return Date.now()
  return n < 1e12 ? n * 1000 : n
}

function serverSessionId(id: string) {
  if (!id || id.startsWith('s'))
    return 0
  const n = Number(id)
  return Number.isInteger(n) && n > 0 ? n : 0
}

function resolvedSessionId(id: string) {
  let current = id
  const seen = new Set<string>()
  while (localToServer.has(current) && !seen.has(current)) {
    seen.add(current)
    current = localToServer.get(current) || current
  }
  return current
}

function enqueueChat(job: () => Promise<void>) {
  const run = chatQueue.then(job, job)
  chatQueue = run.then(() => {}, () => {})
  return run
}

function sessionPayload(session: ChatSession) {
  const messages = savedChatRows(session.messages).slice(-200)
  return { title: session.title, messages }
}

/** 思考结束后默认收起。历史里以前展开保存的，打开时也收回去。 */
function foldedTrace(message: ChatMsg): ChatMsg {
  if (message.production)
    pauseProduction(message.production)
  if (message.pending || !message.trace?.length || !message.traceOpen)
    return message
  return { ...message, traceOpen: false }
}

function readChatMessages(data: any): ChatMsg[] {
  const raw = data?.messages
  if (Array.isArray(raw))
    return raw as ChatMsg[]
  if (typeof raw !== 'string' || !raw)
    return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed as ChatMsg[] : []
  }
  catch {
    return []
  }
}

function remapSessionId(from: string, to: string) {
  if (!from || from === to)
    return
  localToServer.set(from, to)
  sessions.value = sessions.value.map(item => item.id === from ? { ...item, id: to } : item)
  openTabIds.value = openTabIds.value.map(tabId => tabId === from ? to : tabId)
  if (sessionId.value === from)
    sessionId.value = to
  persistOpenTabs()
}

function loadChatPrefs() {
  if (props.entry) {
    activeSkills.value = []
  }
  else {
    const savedSkills = readStorage<ChatSkill[] | ChatSkill | null>(skillKey.value, null)
    const loaded = Array.isArray(savedSkills)
      ? savedSkills.filter(item => item && item.id)
      : (savedSkills?.id ? [savedSkills] : [])
    activeSkills.value = loaded.slice(-1)
  }
  updateSkillExample()
  const savedStyle = readStorage<{ id?: number, name?: string, prompt?: string, cover?: string } | string>(styleKey.value, '')
  if (typeof savedStyle === 'string') {
    activeStyleId.value = 0
    activeStyleName.value = savedStyle
    activeStylePrompt.value = savedStyle
    activeStyleCover.value = ''
  }
  else {
    activeStyleId.value = Number(savedStyle?.id) || 0
    activeStyleName.value = savedStyle?.name || ''
    activeStylePrompt.value = savedStyle?.prompt || savedStyle?.name || ''
    activeStyleCover.value = savedStyle?.cover || ''
  }
  agentAutoModel.value = readStorage<boolean>(AGENT_AUTO_MODEL_KEY, false)
}

function loadSessions() {
  loadChatPrefs()
  sessions.value = readStorage<ChatSession[]>(storageKey.value, [])
  const savedOpen = readStorage<string[]>(openTabsKey.value, [])
  openTabIds.value = savedOpen.filter(id => sessions.value.some(session => session.id === id))
}

function persistOpenTabs() {
  if (useRemoteChat())
    return
  writeStorage(openTabsKey.value, openTabIds.value.filter(Boolean))
  writeStorage(activeTabKey.value, sessionId.value)
}

/** 已保存画布的打开标签不留在本机，避免和接口列表各记一份 */
function forgetRemoteTabKeys(canvasId: number) {
  try {
    localStorage.removeItem(`easytv-chat-open-${canvasId}`)
    localStorage.removeItem(`easytv-chat-active-${canvasId}`)
  }
  catch {
    // 私密模式等情况下忽略
  }
}

function readChatList(data: any) {
  if (Array.isArray(data))
    return data as any[]
  if (Array.isArray(data?.items))
    return data.items as any[]
  return []
}

function ensureOpenTab(id: string) {
  if (!id || openTabIds.value.includes(id))
    return
  openTabIds.value = [...openTabIds.value.filter(item => item), id]
  persistOpenTabs()
}

function skillSample(skill: ChatSkill) {
  return fillSkillExample(skill.example)
}

function updateSkillExample() {
  if (!props.entry) {
    skillExample.value = ''
    return
  }
  const skill = activeSkills.value[0]
  skillExample.value = skill ? skillSample(skill) : ''
}

function setSkills(items: ChatSkill[]) {
  activeSkills.value = items
  writeStorage(skillKey.value, items)
  updateSkillExample()
}

function addExampleAttachments(items: ChatSkill['exampleAssets']) {
  for (const item of (items || []).slice(0, 5)) {
    const url = resolveMediaUrl(item.url)
    if (!url)
      continue
    const assetId = item.id || item.asset_id || 0
    attachments.value.push({
      key: `ex${assetId}-${Date.now()}-${attachments.value.length}`,
      kind: 'image',
      name: item.name || t('studio.skillEditor.exampleAssetsLabel'),
      assetId: assetId || undefined,
      src: url,
      url,
    })
  }
}

function selectExampleSlot(caret: number) {
  const slot = nextSkillSlot(prompt.value, caret)
  const el = inputRef.value
  if (!slot || !el)
    return false
  el.focus()
  el.setSelectionRange(slot.innerStart, slot.innerEnd)
  return true
}

/** 技能页点「试一试」：展开底栏、挂芯片、附上示例图。例句先当 placeholder，Tab 再贴进去。 */
function offerSkill(skill: ChatSkill) {
  dockHoldUntil = Date.now() + 500
  pickSkill(skill)
  agentAutoModel.value = true
  writeStorage(AGENT_AUTO_MODEL_KEY, true)
  attachments.value = []
  addExampleAttachments(skill.exampleAssets)
  prompt.value = ''
  popover.value = null
  setHomeOpen(true)
  nextTick(() => {
    inputRef.value?.focus()
    fitEntryInput()
  })
}

/** 技能页滚动、且还没开始写：收回成一行，技能芯片留着 */
function foldDock() {
  if (!props.skillDock || !homeOpen.value || skillDockHeld())
    return
  if (Date.now() - homeOpenedAt < 500)
    return
  if (prompt.value.trim() || attachments.value.length || popover.value)
    return
  if (document.querySelector('.studio-modal-mask'))
    return
  homeOpen.value = false
  if (inputRef.value && document.activeElement === inputRef.value)
    inputRef.value.blur()
  nextTick(fitEntryInput)
}

function addSkill(item: ChatSkill) {
  pickSkill(item)
}

function removeSkill(id: number) {
  setSkills(activeSkills.value.filter(skill => skill.id !== id))
}

function pickSkill(item: ChatSkill | null) {
  setSkills(item ? [item] : [])
}

/** 这张画布留在本机的老会话，逐段交给账号接口，成功一段就从本机拿掉 */
async function uploadLocalChats(canvasId: number) {
  if (props.practice)
    return
  const key = `easytv-chat-${canvasId}`
  let local = readStorage<ChatSession[]>(key, [])
  if (!local.length)
    return
  const ordered = [...local]
    .filter(item => sessionPayload(item).messages.length)
    .sort((a, b) => a.updatedAt - b.updatedAt)
  for (const item of ordered) {
    const res = await canvasApi.chat.create(canvasId, sessionPayload(item))
    if (!res?.success || !res.data?.id) {
      notify(res?.message || t('保存失败'), 'error')
      return
    }
    if (Number(props.canvasId) === canvasId)
      remapSessionId(String(item.id), String(res.data.id))
    local = local.filter(row => row.id !== item.id)
    if (local.length)
      writeStorage(key, local)
    else
      localStorage.removeItem(key)
  }
  const leftover = readStorage<ChatSession[]>(key, []).filter(item => sessionPayload(item).messages.length)
  if (!leftover.length)
    localStorage.removeItem(key)
}

async function fetchRemoteSessions(canvasId: number, token: number) {
  const res = await canvasApi.chat.list(canvasId)
  if (token !== syncToken)
    return
  if (!res?.success) {
    notify(res?.message || t('加载失败'), 'error')
    return
  }
  const items = readChatList(res?.data)
  const prev = new Map(sessions.value.map(item => [item.id, item]))
  const currentId = sessionId.value
  const currentMessages = messages.value.map(item => ({ ...item }))
  sessions.value = items.map((row) => {
    const id = String(row.id)
    const kept = prev.get(id)
    const keptMessages = id === currentId && currentMessages.length ? currentMessages : (kept?.messages || [])
    return {
      id,
      title: String(row.title || t('canvas.chat.history.new')),
      messages: keptMessages,
      updatedAt: chatStamp(row.updated_at),
      messageCount: Number(row.message_count) || keptMessages.length,
    }
  })
  const ids = sessions.value.map(item => item.id)
  const kept = openTabIds.value.filter(id => ids.includes(id))
  openTabIds.value = kept.length ? kept : (ids[0] ? [ids[0]] : [])
  forgetRemoteTabKeys(canvasId)
}

async function syncSessions() {
  const token = ++syncToken
  if (!useRemoteChat()) {
    loadSessions()
    return
  }
  loadChatPrefs()
  const canvasId = Number(props.canvasId)
  forgetRemoteTabKeys(canvasId)
  await enqueueChat(async () => {
    await uploadLocalChats(canvasId)
    if (token !== syncToken || Number(props.canvasId) !== canvasId)
      return
    await fetchRemoteSessions(canvasId, token)
  })
}

async function saveRemoteSession(canvasId: number, requestedId: string, payload: { title: string, messages: unknown[] }) {
  if (!payload.messages.length || props.practice)
    return
  try {
    await uploadLocalChats(canvasId)
    const id = resolvedSessionId(requestedId)
    const stillHere = Number(props.canvasId) === canvasId
      && sessions.value.some(item => item.id === id || item.id === requestedId)
    if (Number(props.canvasId) === canvasId && !stillHere)
      return
    const sid = serverSessionId(id)
    const res = sid
      ? await canvasApi.chat.update(canvasId, sid, payload)
      : await canvasApi.chat.create(canvasId, payload)
    if (!res?.success || !res.data?.id) {
      notify(res?.message || t('保存失败'), 'error')
      return
    }
    if (Number(props.canvasId) !== canvasId)
      return
    const serverId = String(res.data.id)
    if (serverId !== id)
      remapSessionId(id, serverId)
    const saved = sessions.value.find(item => item.id === serverId)
    if (!saved)
      return
    saved.title = String(res.data.title || saved.title)
    saved.updatedAt = chatStamp(res.data.updated_at)
    saved.messageCount = Number(res.data.message_count) || payload.messages.length
  }
  catch (err) {
    notify(err instanceof Error ? err.message : t('保存失败'), 'error')
  }
}

function persistLocalSessions() {
  writeStorage(storageKey.value, sessions.value)
}

function persistSession() {
  // 跟练期间的对话不落库也不写本机
  if (props.practice)
    return
  const clean = savedChatRows(messages.value)
  if (!clean.length)
    return
  const wasDraft = !sessionId.value
  if (!sessionId.value)
    sessionId.value = `s${Date.now().toString(36)}`
  const title = tabTitle(withoutStylePrefix(clean.find(item => item.role === 'user')?.text || '')).slice(0, 40) || t('canvas.chat.history.new')
  const next: ChatSession = { id: sessionId.value, title, messages: clean, updatedAt: Date.now(), messageCount: clean.length }
  sessions.value = [next, ...sessions.value.filter(item => item.id !== next.id)].slice(0, 30)
  if (wasDraft)
    openTabIds.value = [sessionId.value, ...openTabIds.value.filter(id => id && id !== sessionId.value)]
  else
    ensureOpenTab(sessionId.value)
  persistOpenTabs()
  if (useRemoteChat()) {
    const canvasId = Number(props.canvasId)
    const payload = sessionPayload(next)
    void enqueueChat(() => saveRemoteSession(canvasId, next.id, payload))
    return
  }
  persistLocalSessions()
}

async function openSession(item: ChatSession) {
  stopSkillAuthoring()
  dropRun()
  boardKind.value = undefined
  attachments.value = []
  composerNodes.value = []
  composerSubjects.value = []
  chatCategory.value = undefined
  sessionId.value = item.id
  popover.value = null
  ensureOpenTab(item.id)
  persistOpenTabs()
  const guard = runId
  const sid = serverSessionId(item.id)
  const needBody = useRemoteChat() && sid > 0 && !item.messages.length && (item.messageCount || 0) > 0
  if (!needBody) {
    messages.value = item.messages.map(m => foldedTrace({ ...m }))
    restoreCategory()
    resumeSkillAuthoringFrom(messages.value)
    seq = Math.max(0, ...messages.value.map(m => m.id))
    resumeTextReply()
    scrollToEnd()
    return
  }
  messages.value = []
  const canvasId = Number(props.canvasId)
  const res = await canvasApi.chat.detail(canvasId, sid)
  if (!runAlive(guard) || sessionId.value !== item.id || canvasId !== Number(props.canvasId))
    return
  if (!res?.success) {
    notify(res?.message || t('加载失败'), 'error')
    return
  }
  const list = readChatMessages(res.data)
  item.messages = list
  const found = sessions.value.find(session => session.id === item.id)
  if (found)
    found.messages = list
  messages.value = list.map(m => foldedTrace({ ...m }))
  restoreCategory()
  resumeSkillAuthoringFrom(messages.value)
  seq = Math.max(0, ...messages.value.map(m => m.id))
  resumeTextReply()
  scrollToEnd()
}

async function deleteRemoteSession(canvasId: number, id: string) {
  try {
    await enqueueChat(async () => {
      const sid = serverSessionId(resolvedSessionId(id))
      if (!sid)
        return
      const res = await canvasApi.chat.delete(canvasId, sid)
      if (!res?.success)
        throw new Error(res?.message || t('删除失败'))
    })
    return true
  }
  catch (err) {
    notify(err instanceof Error ? err.message : t('删除失败'), 'error')
    return false
  }
}

async function removeSession(item: ChatSession) {
  if (historyBusy.value)
    return
  historyBusy.value = true
  try {
    if (useRemoteChat()) {
      const ok = await deleteRemoteSession(Number(props.canvasId), item.id)
      if (!ok)
        return
    }
    sessions.value = sessions.value.filter(s => s.id !== item.id)
    if (!useRemoteChat())
      persistLocalSessions()
    openTabIds.value = openTabIds.value.filter(id => id !== item.id)
    persistOpenTabs()
    if (sessionId.value === item.id)
      restoreAfterClose()
  }
  finally {
    historyBusy.value = false
  }
}

async function clearSessions() {
  if (historyBusy.value)
    return
  historyBusy.value = true
  try {
    const canvasId = Number(props.canvasId)
    const remote = useRemoteChat()
    sessions.value = []
    openTabIds.value = []
    if (!remote)
      writeStorage(storageKey.value, [])
    persistOpenTabs()
    newChat()
    popover.value = null
    if (remote) {
      await enqueueChat(async () => {
        const res = await canvasApi.chat.clear(canvasId)
        if (!res?.success)
          throw new Error(res?.message || t('删除失败'))
      })
    }
  }
  catch (err) {
    notify(err instanceof Error ? err.message : t('删除失败'), 'error')
    await syncSessions()
    restoreActive()
  }
  finally {
    historyBusy.value = false
  }
}

/** 外面带回的草稿还没发出去：这段时间画布刚拿到 id，也不能把输入框清掉 */
const holdingEntry = ref(false)

watch(() => props.canvasId, (id, prev) => {
  // 新画布第一次存上 id 时，把草稿对话搬过去。发送中不要重载，否则进行中的回复会被清掉
  if (!prev && id)
    adoptDraftChat(id)
  if (holdingEntry.value || (busy.value && !prev && id))
    return
  dropRun()
  if (prev) {
    messages.value = []
    sessions.value = []
    sessionId.value = ''
    openTabIds.value = []
  }
  void (async () => {
    try {
      await syncSessions()
    }
    catch {
      notify(t('加载失败'), 'error')
    }
    if (!busy.value && props.canvasId === id)
      restoreActive()
  })()
  void loadQuota()
})

/** 画布从「还没 id」变成已保存：草稿键上的对话、技能、风格搬到这张画布 */
function adoptDraftChat(id: number) {
  const prefixes = ['easytv-chat-', 'easytv-chat-open-', 'easytv-chat-active-', 'easytv-chat-skill-', 'easytv-chat-style-']
  for (const prefix of prefixes) {
    const nextKey = `${prefix}${id}`
    const prevKey = `${prefix}draft`
    if (localStorage.getItem(nextKey))
      continue
    const raw = localStorage.getItem(prevKey)
    if (!raw)
      continue
    try {
      localStorage.setItem(nextKey, raw)
      localStorage.removeItem(prevKey)
    }
    catch {
      // 写失败就留在草稿键上，下次打开空白画布还能看到
    }
  }
}

let warmChatIdle = 0
let warmChatTimer = 0
// 有首条消息时立即请求模型，与空闲时的预加载复用同一次请求。
const warmModels = createSingletonPromise(loadModels)

onMounted(() => {
  if (homeEntry.value)
    void warmTextModels()
  const initialRun = runId
  void (async () => {
    try {
      await syncSessions()
    }
    catch {
      notify(t('加载失败'), 'error')
    }
    if (!holdingEntry.value && !busy.value && runAlive(initialRun))
      restoreActive()
  })()
  // 完整清单和额度让开首屏资源。提前点开菜单时直接触发并复用同一请求。
  const warmChat = () => {
    warmChatIdle = 0
    warmChatTimer = 0
    if (!homeEntry.value)
      void loadSkills()
    void loadQuota()
    void loadAppConfig()
    void warmModels()
  }
  if (typeof requestIdleCallback === 'function')
    warmChatIdle = requestIdleCallback(warmChat, { timeout: 1200 })
  else
    warmChatTimer = window.setTimeout(warmChat, 400)
})

onUnmounted(() => {
  if (warmChatIdle && typeof cancelIdleCallback === 'function')
    cancelIdleCallback(warmChatIdle)
  if (warmChatTimer)
    window.clearTimeout(warmChatTimer)
  syncToken++
  dropRun()
})

// ---- 顶部弹层 ----
type Popover = 'history' | 'add' | 'skill' | 'model' | 'genmodel' | 'auto'
const popover = ref<Popover | null>(null)
const skillPopup = ref<HTMLElement | null>(null)

onDeactivated(() => {
  popover.value = null
})
const settingsOpen = ref(false)
const rootEl = ref<HTMLElement | null>(null)
const toolsEl = ref<HTMLElement | null>(null)
const toolsOverflow = reactive({ start: false, end: false })
let toolsObserver: ResizeObserver | null = null

function placeChatPop() {
  if (!props.entry && popover.value !== 'skill')
    return
  const floated = skillPopup.value
  if (floated && !props.entry) {
    const trigger = rootEl.value?.querySelector('.canvas-chat__input .canvas-chat__pop-trigger.is-on') as HTMLElement | null
    if (!trigger)
      return
    const triggerRect = trigger.getBoundingClientRect()
    const box = rootEl.value?.querySelector('.canvas-chat__input')?.getBoundingClientRect()
    const skill = floated.classList.contains('canvas-chat__pop--skill')
    const pad = 8
    floated.style.setProperty('--chat-pop-top', '-9999px')
    floated.style.setProperty('--chat-pop-left', '0px')
    const popRect = floated.getBoundingClientRect()
    let width = popRect.width
    let left = triggerRect.left
    if (skill && box) {
      width = Math.min(760, window.innerWidth - 24)
      left = box.right - width
    }
    const limitRight = (skill ? window.innerWidth : (box?.right ?? window.innerWidth)) - pad
    const limitLeft = skill ? pad : (box?.left ?? pad)
    if (left + width > limitRight)
      left = limitRight - width
    if (left < limitLeft)
      left = limitLeft
    let top = triggerRect.top - popRect.height - 8
    if (top < pad)
      top = Math.min(triggerRect.bottom + 8, window.innerHeight - popRect.height - pad)
    floated.style.setProperty('--chat-pop-top', `${Math.round(top)}px`)
    floated.style.setProperty('--chat-pop-left', `${Math.round(left)}px`)
    return
  }
  const wrap = rootEl.value?.querySelector('.canvas-chat__input .canvas-chat__pop-wrap:has(.canvas-chat__pop)') as HTMLElement | null
  const pop = wrap?.querySelector(':scope > .canvas-chat__pop') as HTMLElement | null
  const skill = pop?.classList.contains('canvas-chat__pop--skill')
  if (!skill || props.entry) {
    wrap?.style.removeProperty('--chat-pop-w')
    wrap?.style.removeProperty('--chat-pop-h')
  }
  if (props.entry && !skill) {
    wrap?.style.removeProperty('--chat-pop-x')
    return
  }
  const box = wrap?.closest('.canvas-chat__input') as HTMLElement | null
  if (!wrap || !pop || !box) {
    wrap?.style.removeProperty('--chat-pop-x')
    wrap?.style.removeProperty('--chat-pop-w')
    wrap?.style.removeProperty('--chat-pop-h')
    return
  }
  // 画布侧栏放不下三列：菜单保持完整宽度，右缘对齐输入框，往左挪出侧栏
  if (skill && !props.entry) {
    const boxRect = box.getBoundingClientRect()
    const wrapRect = wrap.getBoundingClientRect()
    const space = Math.max(220, Math.round(boxRect.top - 16))
    const width = Math.min(760, window.innerWidth - 24)
    let left = Math.round(boxRect.right - width - wrapRect.left)
    const minLeft = Math.round(12 - wrapRect.left)
    if (left < minLeft)
      left = minLeft
    wrap.style.removeProperty('--chat-pop-w')
    wrap.style.setProperty('--chat-pop-h', `${Math.min(448, space)}px`)
    wrap.style.setProperty('--chat-pop-x', `${left}px`)
    return
  }
  wrap.style.removeProperty('--chat-pop-w')
  wrap.style.setProperty('--chat-pop-x', '0px')
  const popRect = pop.getBoundingClientRect()
  const boxRect = box.getBoundingClientRect()
  const pad = 8
  // 首页技能浏览器比输入框宽，按视口收边；其它弹层仍收在输入框里
  const limitRight = skill ? window.innerWidth - pad : boxRect.right - pad
  const limitLeft = skill ? pad : boxRect.left + pad
  let left = 0
  if (popRect.right > limitRight)
    left -= popRect.right - limitRight
  if (popRect.left + left < limitLeft)
    left += limitLeft - (popRect.left + left)
  wrap.style.setProperty('--chat-pop-x', `${Math.round(left)}px`)
}

function togglePopover(name: Popover) {
  const next = popover.value === name ? null : name
  popover.value = next
  if (next === 'history' && useRemoteChat())
    void fetchRemoteSessions(Number(props.canvasId), syncToken)
  if (next === 'skill') {
    void loadSkillCats()
    void loadSkillPanel(skillNav.value)
  }
  if (next === 'model' && modelGroups.value.length && !modelGroups.value.some(group => group.type === modelTab.value))
    modelTab.value = modelGroups.value[0]!.type
  if (next === 'model') {
    if (!props.skillDock)
      void warmTextModels()
    void warmModels()
    void warmModelIcons()
  }
}

function openSettings() {
  popover.value = null
  settingsOpen.value = true
}

function closeSettings() {
  settingsOpen.value = false
}

function onDocumentClick(event: MouseEvent) {
  const path = event.composedPath()
  if (path.some(node => node instanceof Element && node.closest('.canvas-chat__pop, .canvas-chat__pop-trigger')))
    return
  popover.value = null
}

function onSettingsKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && settingsOpen.value) {
    event.stopPropagation()
    closeSettings()
  }
  else if (event.key === 'Escape' && popover.value && (!props.skillDock || popover.value === 'genmodel')) {
    event.stopPropagation()
    popover.value = null
  }
}

function clearEntrySkillSlot() {
  const field = rootEl.value?.querySelector('.canvas-chat__field') as HTMLElement | null
  field?.style.removeProperty('min-height')
}

/** 首页 / 技能页：技能面板贴在按钮右侧并垂直居中。 */
function placeEntrySkillPop(retry = 0) {
  if (!props.entry || popover.value !== 'skill')
    return
  const pop = skillPopup.value
  const trigger = rootEl.value?.querySelector('.canvas-chat__input .canvas-chat__pop-trigger.is-on') as HTMLElement | null
  if (!pop || !trigger) {
    if (retry < 8)
      requestAnimationFrame(() => placeEntrySkillPop(retry + 1))
    return
  }
  clearEntrySkillSlot()
  pop.style.width = ''
  pop.style.height = ''
  pop.style.maxHeight = ''
  pop.style.left = '0px'
  pop.style.top = '0px'
  const origin = pop.getBoundingClientRect()
  const triggerRect = trigger.getBoundingClientRect()
  const pad = 12
  const gap = 10
  const width = origin.width || pop.offsetWidth || 760
  const height = origin.height || pop.offsetHeight || 448
  const maxLeft = Math.max(pad, window.innerWidth - width - pad)
  let viewLeft = triggerRect.right + gap
  if (viewLeft > maxLeft)
    viewLeft = maxLeft
  if (viewLeft < pad)
    viewLeft = pad
  const maxTop = Math.max(pad, window.innerHeight - height - pad)
  let viewTop = triggerRect.top + triggerRect.height / 2 - height / 2
  viewTop = Math.min(Math.max(pad, viewTop), maxTop)
  pop.style.left = `${Math.round(viewLeft - origin.left)}px`
  pop.style.top = `${Math.round(viewTop - origin.top)}px`
}

function onEntryGenLayout() {
  if (props.entry && popover.value === 'skill')
    placeEntrySkillPop()
}

watch(popover, async (name) => {
  if (name !== 'skill')
    skillCreateMenu.value = false
  if (props.entry && name !== 'skill')
    clearEntrySkillSlot()
  if (!name || name === 'history')
    return
  if (props.entry && name !== 'skill')
    return
  await nextTick()
  if (props.entry && name === 'skill') {
    placeEntrySkillPop()
    if (props.skillDock)
      window.setTimeout(() => placeEntrySkillPop(), 480)
  }
  else
    placeChatPop()
})

function placeToolTip(event: Event) {
  const tools = rootEl.value?.querySelector('.canvas-chat__tools')
  const host = event.target instanceof Element
    ? event.target.closest('button')
    : tools?.querySelector('button:hover')
  if (!tools || !host || !tools.contains(host))
    return
  const tip = host.querySelector(':scope > .canvas-tip') as HTMLElement | null
  if (!tip)
    return
  const r = host.getBoundingClientRect()
  const pad = 8
  const tw = Math.max(tip.offsetWidth, 48)
  let x = r.left + r.width / 2
  x = Math.min(Math.max(x, pad + tw / 2), window.innerWidth - pad - tw / 2)
  const down = tip.classList.contains('canvas-tip--down')
  tip.style.setProperty('--tip-x', `${Math.round(x)}px`)
  tip.style.setProperty('--tip-y', `${Math.round(down ? r.bottom : r.top)}px`)
}

function toolsNode() {
  return toolsEl.value || rootEl.value?.querySelector('.canvas-chat__tools') as HTMLElement | null
}

function syncToolsOverflow() {
  const el = toolsNode()
  if (!el) {
    toolsOverflow.start = false
    toolsOverflow.end = false
    return
  }
  const ox = getComputedStyle(el).overflowX
  const max = el.scrollWidth - el.clientWidth
  if ((ox !== 'auto' && ox !== 'scroll') || max <= 2) {
    toolsOverflow.start = false
    toolsOverflow.end = false
    return
  }
  toolsOverflow.start = el.scrollLeft > 2
  toolsOverflow.end = max - el.scrollLeft > 2
}

function nudgeTools(dir: -1 | 1) {
  const el = toolsNode()
  if (!el)
    return
  el.scrollBy({ left: dir * Math.max(96, Math.round(el.clientWidth * 0.7)), behavior: 'smooth' })
}

function onToolsWheel(event: WheelEvent) {
  const el = toolsNode()
  if (!el || el.scrollWidth <= el.clientWidth + 1)
    return
  const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX
  if (!delta)
    return
  const max = el.scrollWidth - el.clientWidth
  if ((delta < 0 && el.scrollLeft <= 0) || (delta > 0 && el.scrollLeft >= max - 1))
    return
  event.preventDefault()
  el.scrollLeft = Math.min(Math.max(el.scrollLeft + delta, 0), max)
}

function onToolsScroll() {
  placeChatPop()
  syncToolsOverflow()
  const hovered = toolsNode()?.querySelector('button:hover')
  if (hovered)
    placeToolTip({ target: hovered } as unknown as Event)
}

function onToolsResize() {
  placeChatPop()
  onEntryGenLayout()
  syncToolsOverflow()
}

function bindTools() {
  const el = toolsNode()
  if (!el)
    return
  el.addEventListener('pointerenter', placeToolTip, true)
  el.addEventListener('focusin', placeToolTip)
  el.addEventListener('scroll', onToolsScroll, { passive: true })
  el.addEventListener('wheel', onToolsWheel, { passive: false })
  toolsObserver?.disconnect()
  toolsObserver = new ResizeObserver(syncToolsOverflow)
  toolsObserver.observe(el)
  if (el.parentElement)
    toolsObserver.observe(el.parentElement)
  syncToolsOverflow()
}

function unbindTools() {
  const el = toolsNode()
  el?.removeEventListener('pointerenter', placeToolTip, true)
  el?.removeEventListener('focusin', placeToolTip)
  el?.removeEventListener('scroll', onToolsScroll)
  el?.removeEventListener('wheel', onToolsWheel)
  toolsObserver?.disconnect()
  toolsObserver = null
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  window.addEventListener('keydown', onSettingsKeydown, true)
  window.addEventListener('resize', onToolsResize)
  window.addEventListener('scroll', onEntryGenLayout, true)
  window.visualViewport?.addEventListener('resize', onEntryGenLayout)
  bindTools()
})
onUnmounted(() => {
  document.removeEventListener('click', onDocumentClick)
  window.removeEventListener('keydown', onSettingsKeydown, true)
  window.removeEventListener('resize', onToolsResize)
  window.removeEventListener('scroll', onEntryGenLayout, true)
  window.visualViewport?.removeEventListener('resize', onEntryGenLayout)
  unbindTools()
})

const starterIdeas = computed(() => [
  { icon: 'i-lucide-clapperboard', text: t('canvas.chat.window.video') },
  { icon: 'i-lucide-user-round', text: t('canvas.chat.window.character') },
  { icon: 'i-lucide-panels-top-left', text: t('canvas.chat.window.storyboard') },
  { icon: 'i-lucide-file-text', text: t('canvas.chat.window.script') },
])

function fillIdea(text: string) {
  closeCompose()
  const draft = prompt.value
  if (!draft.trim() || starterIdeas.value.some(item => item.text === draft))
    prompt.value = text
  else if (!draft.endsWith(text))
    prompt.value = draft + '\n' + text
  focusAssist()
}

function changeWindow(mode: ChatWindowMode | 'minimize') {
  popover.value = null
  closeCompose()
  if (mode === 'minimize')
    emit('close')
  else
    emit('windowMode', mode)
}

function handleWindowGesture(kind: ChatGesture, event: PointerEvent | KeyboardEvent) {
  if (props.windowMode !== 'floating')
    return
  if (kind === 'move' && (event.target as Element).closest('button, .canvas-chat__pop'))
    return
  if (event instanceof KeyboardEvent && !event.key.startsWith('Arrow'))
    return
  popover.value = null
  closeCompose()
  emit('windowGesture', kind, event)
}

function notify(title: string, color: 'neutral' | 'error' | 'success' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

function newChat() {
  dropRun()
  boardKind.value = undefined
  attachments.value = []
  chatCategory.value = undefined
  messages.value = []
  prompt.value = ''
  composerNodes.value = []
  composerSubjects.value = []
  sessionId.value = ''
  persistOpenTabs()
  stopSkillAuthoring()
}

function restoreAfterClose() {
  const nextId = openTabIds.value.find(id => id)
  const item = nextId ? sessions.value.find(session => session.id === nextId) : null
  if (item)
    openSession(item)
  else
    newChat()
}

function restoreActive() {
  if (skillAuthoring.value)
    return
  if (useRemoteChat()) {
    const current = sessionId.value ? sessions.value.find(item => item.id === sessionId.value) : null
    const item = current || sessions.value[0]
    if (item && !(current && messages.value.length))
      void openSession(item)
    else if (!item)
      newChat()
    return
  }
  const active = readStorage<string>(activeTabKey.value, '')
  const openId = openTabIds.value.includes(active) ? active : openTabIds.value[0]
  const item = openId ? sessions.value.find(session => session.id === openId) : null
  if (item)
    openSession(item)
  else
    newChat()
}

function tabTitle(raw: string) {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_#>`~\-[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const chatTabs = computed(() => {
  const list = openTabIds.value
    .map((id) => {
      const session = sessions.value.find(item => item.id === id)
      return session
        ? { id: session.id, title: tabTitle(session.title) || t('canvas.chat.history.chat') }
        : null
    })
    .filter((item): item is { id: string, title: string } => Boolean(item))
  if (!sessionId.value)
    return [{ id: '', title: t('canvas.chat.history.new') }, ...list.filter(item => item.id)]
  if (!list.some(item => item.id === sessionId.value))
    return [{ id: sessionId.value, title: t('canvas.chat.history.chat') }, ...list]
  return list
})

const currentTabTitle = computed(() => chatTabs.value.find(item => item.id === sessionId.value)?.title || t('canvas.chat.history.new'))

function openTab(id: string) {
  popover.value = null
  if (String(id) === String(sessionId.value))
    return
  if (!id) {
    newChat()
    return
  }
  const item = sessions.value.find(session => String(session.id) === String(id))
  if (item) {
    void openSession(item)
    return
  }
  if (useRemoteChat() && Number(id) > 0)
    void openSession({ id: String(id), title: t('canvas.chat.history.chat'), messages: [], updatedAt: Date.now(), messageCount: 1 })
}

function closeTab(id: string) {
  const closingCurrent = id === sessionId.value || (!id && !sessionId.value)
  openTabIds.value = openTabIds.value.filter(tabId => tabId !== id)
  persistOpenTabs()
  if (!closingCurrent)
    return
  restoreAfterClose()
}

function scrollToEnd(followOnly = false) {
  if (followOnly) {
    followChatEnd(bodyRef.value)
    return
  }
  nextTick(() => {
    if (bodyRef.value)
      bodyRef.value.scrollTop = bodyRef.value.scrollHeight
  })
}

function stopPolling() {
  stopChatPoll()
  stopChatPoll = () => {}
}

function nextRun() {
  runId += 1
  runTaskId = 0
  mediaBusy.value = false
  return runId
}

function runAlive(id: number) {
  return id === runId
}

/** 切会话或卸载只停本地跟踪。已入队的任务由原会话接回，取消必须由用户点停止。 */
function dropRun() {
  holdingEntry.value = false
  stopProduction()
  const reply = activeReply()
  if (reply)
    stopAgentTrace(reply)
  if (briefBatchEpoch)
    briefStoppedEpoch = briefBatchEpoch
  nextRun()
  stopPolling()
  busy.value = false
  stopping.value = false
  pendingBriefBatch.clear()
  pendingChatRefs.clear()
}

function finishReply(msg: ChatMsg, text: string, error = false, insert = !error) {
  const agent = msg.textRun?.kind === 'agent'
  stopAgentTrace(msg)
  runTaskId = 0
  msg.pending = false
  delete msg.textRun
  if (msg.trace?.length)
    msg.traceOpen = false
  msg.error = error
  const visible = stripChatGenerateAction(text) || text
  msg.text = visible
  busy.value = false
  persistSession()
  scrollToEnd(agent)
  // 每次发送结束都刷新次数：账在服务端，前端不自己减
  void loadQuota()
  if (!error && insert && looksLikeComposeReport(visible)) {
    msg.text = t('canvas.chat.brief.composeStarted')
    persistSession()
    void fulfillComposeFromChat(msg)
    return
  }
  if (insert && settings.value.insertReply && visible && msg.card?.kind !== 'media-confirm')
    emit('insertText', visible, t('canvas.chat.msg.replyLabel'))
}

/** 发送失败：次数用完走 i18n，其它失败写进气泡（配额由 finishReply 统一刷新） */
function failReply(reply: ChatMsg, message: string, data?: { reason?: string } | null) {
  pendingBriefBatch.delete(reply.id)
  const quota = isChatQuotaExceeded(message, data)
  const text = quota ? t('canvas.chat.msg.quota') : message
  if (quota)
    notify(text, 'error')
  finishReply(reply, text, true)
}

/** 真实对话：创建文本任务并轮询。媒体附件已在上传时拿到 asset_id，直接引用（TaskInput.inputs） */
async function ask(value: string, reply: ChatMsg, attachments: ChatAttachment[] = [], id = runId) {
  runTaskId = 0
  if (attachments.some(item => item.kind === 'image')) {
    await loadAppConfig(true)
    const want = String(growthConfig.value?.vision_text_model || '').trim()
    if (!models.value.length || (want && !models.value.some(item => item.type === 'text' && item.model === want)))
      await loadModels()
  }
  if (!runAlive(id))
    return
  const inputs = attachments
    .filter(item => item.assetId)
    .map(item => ({ asset_id: item.assetId!, role: item.kind }))
  await submitTextReply(reply, id, {
    kind: 'dialogue', refs: pendingChatRefs.get(reply.id), batch: pendingBriefBatch.get(reply.id),
  }, taskApi.create({
    type: 'text',
    model: dialogueTextModel(attachments),
    prompt: value,
    inputs: inputs.length ? inputs : undefined,
    canvas_id: props.canvasId || undefined,
    skill_id: activeSkill.value?.id || undefined,
  }))
}

function activeReply() {
  for (let i = messages.value.length - 1; i >= 0; i--) {
    const item = messages.value[i]
    if (item?.role === 'assistant' && (item.pending || item.planState === 'applying'))
      return item
  }
  return null
}

function lockedMediaReply() {
  // 只认确实在「出片中」的那张：已出片成功的卡、还在等后端终态的卡都不算，「停止」的兜底解锁不能碰它们
  return findRunningChatMedia(messages.value)
}

function markStopped(reply: ChatMsg | null) {
  if (!reply) {
    busy.value = false
    const last = lockedMediaReply()
    if (last?.card?.kind === 'media-confirm') {
      last.card.locked = false
      endChatMediaRun(last.card)
    }
    persistSession()
    return
  }
  if (reply.pending) {
    finishReply(reply, t('canvas.chat.msg.stopped'), false, false)
    return
  }
  if (reply.card?.kind === 'media-confirm') {
    reply.card.locked = false
    endChatMediaRun(reply.card)
  }
  if (reply.planState === 'applying')
    reply.planState = 'ready'
  busy.value = false
  persistSession()
}

/** 生成过程中把发送按钮换成停止：先取消任务，取消成功才解锁卡片。 */
async function stopReply() {
  if (!busy.value || stopping.value)
    return
  if (productionController) {
    stopProduction()
    return
  }
  if (mediaBusy.value) {
    notify(t('canvas.chat.submittedNoCancel'))
    return
  }
  if (briefBatchEpoch && briefStoppedEpoch !== briefBatchEpoch) {
    briefStoppedEpoch = briefBatchEpoch
    busy.value = false
    if (briefProgressId)
      writeBriefProgress(briefProgressId, t('canvas.chat.brief.generateStopping'))
    return
  }
  stopping.value = true
  const reply = activeReply() || lockedMediaReply()
  const taskId = runTaskId
  const agent = runAgent
  if (!taskId && submittingText?.id === runId)
    submittingText.stopped = true
  const guard = runId
  try {
    if (taskId) {
      const res = await taskApi.cancel(taskId)
      const poll = res?.success ? null : await taskApi.get(taskId)
      if (!runAlive(guard) || runTaskId !== taskId)
        return
      const task = poll?.success ? poll.data : null
      const status = res?.success ? 'cancelled' : task?.status
      if ((status === 'succeeded' || status === 'failed') && reply?.card?.kind === 'media-confirm' && adoptOrphanChatMediaRuns([reply])) {
        // 取消没成、出片任务已到终态：按后端结果收尾（成功 → 已放到画布、卡保持锁定；失败 → 解锁）
        nextRun()
        stopPolling()
        busy.value = false
        await resumeWaitingMedia()
        return
      }
      if (status === 'succeeded') {
        nextRun()
        stopPolling()
        if (reply && agent)
          await presentAgentPlan(reply, taskId, runId, props.canvasId, true)
        else if (reply)
          finishReply(reply, task?.result_text || t('canvas.chat.msg.empty'))
        else
          markStopped(null)
        return
      }
      if (status === 'failed') {
        nextRun()
        stopPolling()
        if (reply)
          failReply(reply, task?.error_msg || t('生成失败'))
        else
          markStopped(null)
        return
      }
      if (status !== 'cancelled') {
        notify(res?.message || t('取消失败'), 'error')
        if (reply?.card?.kind === 'media-confirm')
          reply.card.locked = true
        return
      }
    }
    nextRun()
    stopPolling()
    markStopped(reply)
  }
  finally {
    stopping.value = false
  }
}

function messageHistoryText(item: ChatMsg) {
  if (item.role === 'user') {
    const nodes = item.mentions?.filter(mention => mention.kind === 'node').map(mention => `@节点「${mention.title}」`)
    return [...(nodes || []), withoutStylePrefix(item.text)].filter(Boolean).join('\n')
  }
  const progress = item.production?.map(step => [step.label, step.state, step.finding].filter(Boolean).join(' ')).join('\n')
  const specs = item.planState === 'ready' && item.draft
    ? [t('canvas.chat.draft.title'), ...activeDraftItems(item.draft, item.plan?.changes || []).map(row => row.label + ' ' + draftSpecs(row))].join('\n')
    : ''
  const base = [progress, specs, item.text || (item.card ? briefHistoryText(item.card, t) : '')].filter(Boolean).join('\n')
  const question = item.ask?.question?.trim()
  if (question && !base.includes(question))
    return `${base}\n${question}`
  return base
}

function historyTurns() {
  return messages.value
    .filter(item => !item.pending && !item.error)
    .slice(0, -1)
    .map(item => ({ role: item.role, text: messageHistoryText(item) }))
    .filter(item => item.text.trim())
}

function defaultBriefQuestions(title = ''): BriefQuestion[] {
  return [{
    ask: t('canvas.chat.brief.askNext', { title: title || t('未命名') }),
    options: [
      t('canvas.chat.brief.optFull'),
      t('canvas.chat.brief.optTeaser'),
      t('canvas.chat.brief.optStills'),
      t('canvas.chat.brief.optScript'),
    ],
  }]
}

function askQuestionOf(raw: unknown, title = ''): BriefQuestion {
  const fallback = defaultBriefQuestions(title)[0]!
  const row = raw as any
  const ask = String(row?.ask || fallback.ask)
  const fromList = Array.isArray(row?.options)
    ? row.options.map((item: unknown) => String(item || '').trim()).filter(Boolean).slice(0, 4)
    : []
  const pick = String(row?.pick || '').trim()
  const options = fromList.length ? fromList : (pick ? [pick, ...fallback.options.filter(item => item !== pick)].slice(0, 4) : fallback.options)
  return {
    ask,
    options,
    chosen: typeof row?.chosen === 'number' ? row.chosen : undefined,
    note: String(row?.note || ''),
  }
}

function askChoices(question?: BriefQuestion | null) {
  const options = askQuestionOf(question).options
  return [...options, t('canvas.chat.brief.other')]
}

function askChosenText(question?: BriefQuestion | null) {
  const row = askQuestionOf(question)
  const index = row.chosen ?? -1
  if (index < 0)
    return ''
  if (index >= row.options.length)
    return row.note?.trim() || t('canvas.chat.brief.other')
  return row.options[index] || ''
}

function defaultVoiceQuestions(): BriefQuestion[] {
  return [{
    ask: t('canvas.chat.brief.askVoice'),
    options: [
      t('canvas.chat.brief.optVoiceYes'),
      t('canvas.chat.brief.optVoiceNo'),
      t('canvas.chat.brief.optVoiceSome'),
      t('canvas.chat.brief.optVoiceLater'),
    ],
  }]
}

function defaultGenerateQuestions(counts: BriefGenerateCounts): BriefQuestion[] {
  const images = (counts.characters || 0) + (counts.scenes || 0) + (counts.props || 0) + (counts.shots || 0)
  return [{
    ask: counts.points
      ? t('canvas.chat.brief.askGeneratePoints', { n: images, p: counts.points })
      : counts.voices
        ? t('canvas.chat.brief.askGenerateAudio', { n: images, m: counts.voices })
        : t('canvas.chat.brief.askGenerate', { n: images }),
    options: [
      t('canvas.chat.brief.optGenerateYes'),
      t('canvas.chat.brief.optGenerateNo'),
      t('canvas.chat.brief.optGenerateStills'),
      t('canvas.chat.brief.optGenerateLater'),
    ],
  }]
}

function defaultVideoQuestions(shots: number): BriefQuestion[] {
  return [{
    ask: t('canvas.chat.brief.askVideoShot', { n: shots }),
    options: [
      t('canvas.chat.brief.optVideoYes'),
      t('canvas.chat.brief.optVideoNo'),
      t('canvas.chat.brief.optVideoSome'),
      t('canvas.chat.brief.optVideoLaterShot'),
    ],
  }]
}

function defaultComposeQuestions(shots: number): BriefQuestion[] {
  return [{
    ask: t('canvas.chat.brief.askCompose', { n: shots }),
    options: [
      t('canvas.chat.brief.optComposeYes'),
      t('canvas.chat.brief.optComposeNo'),
      t('canvas.chat.brief.optComposePreview'),
      t('canvas.chat.brief.optComposeLater'),
    ],
  }]
}

function asChoiceCard(card: BriefCard | undefined): BriefAskCard | BriefVoiceCard | BriefGenerateCard | BriefVideoCard | null {
  return card?.kind === 'ask' || card?.kind === 'voice' || card?.kind === 'generate' || card?.kind === 'video' || card?.kind === 'compose' ? card : null
}

function isDocCard(card: BriefCard | undefined): card is BriefDocCard {
  return card?.kind === 'draft' || card?.kind === 'anchors' || card?.kind === 'board'
}

function currentAsk(card: BriefCard) {
  const ask = asChoiceCard(card)
  if (!ask)
    return askQuestionOf(null)
  const index = ask.step || 0
  const live = ask.questions[index] || ask.questions[0]
  const seed = ask.kind === 'voice'
    ? defaultVoiceQuestions()[0]!
    : ask.kind === 'generate'
      ? defaultGenerateQuestions(ask.counts)[0]!
      : ask.kind === 'video' || ask.kind === 'compose'
        ? (ask.kind === 'video' ? defaultVideoQuestions(ask.shots) : defaultComposeQuestions(ask.shots))[0]!
        : defaultBriefQuestions(ask.title)[0]!
  const next = live && Array.isArray(live.options) && live.options.length
    ? askQuestionOf(live, ask.kind === 'ask' ? ask.title : '')
    : { ...seed, chosen: live?.chosen, note: live?.note || '' }
  if (!live) {
    if (!ask.questions.length)
      ask.questions.push(next)
    return next
  }
  if (!Array.isArray(live.options) || !live.options.length)
    live.options = next.options
  if (!live.ask)
    live.ask = next.ask
  return live
}

function writeAskNote(card: BriefCard, event: Event) {
  const ask = asChoiceCard(card)
  const question = ask?.questions[ask.step || 0] || ask?.questions[0]
  if (question)
    question.note = (event.target as HTMLTextAreaElement).value
}

function showAskNote(card: BriefCard) {
  const question = currentAsk(card)
  if (question.chosen == null)
    return false
  if (question.chosen >= question.options.length)
    return true
  return (card.kind === 'voice' || card.kind === 'video') && question.chosen === 2
}

function canSubmitAsk(card: BriefCard) {
  const question = currentAsk(card)
  if (question.chosen == null)
    return false
  if (question.chosen >= question.options.length || ((card.kind === 'voice' || card.kind === 'video') && question.chosen === 2))
    return Boolean(question.note?.trim())
  return true
}

function parseVoiceNames(note: string) {
  return String(note || '').split(/[,，、;；\s]+/).map(item => item.trim()).filter(Boolean)
}

async function runBriefText(prompt: string, id: number, reply: ChatMsg, run: TextRun) {
  const model = agentAutoModel.value ? autoChatModel() : chatModel.value
  if (!runAlive(id))
    return
  if (!model) {
    failReply(reply, t('生成失败'))
    return
  }
  await submitTextReply(reply, id, run, taskApi.create({
    type: 'text',
    model,
    prompt,
    canvas_id: props.canvasId || undefined,
    skill_id: activeSkill.value?.id || undefined,
  }))
}

async function startBrief(script: string, subjects?: SubjectUse[]) {
  emit('resetBrief')
  const id = nextRun()
  busy.value = true
  const reply: ChatMsg = { id: ++seq, role: 'assistant', text: '', pending: true, subjects }
  messages.value.push(reply)
  persistSession()
  scrollToEnd()
  await runBriefText(briefAskPrompt(script), id, reply, { kind: 'briefAsk', script })
}

function finishBriefAsk(reply: ChatMsg, script: string, raw: string) {
  const parsed = raw ? parseBriefAsk(raw) : null
  const title = parsed?.title || briefTitle(script)
  if (!raw && !parsed) {
    failReply(reply, t('生成失败'))
    return
  }
  reply.pending = false
  reply.text = parsed?.intro || ''
  reply.card = {
    kind: 'ask',
    locked: false,
    title,
    script,
    questions: parsed?.questions?.length ? parsed.questions : defaultBriefQuestions(title),
    step: 0,
  }
  busy.value = false
  runTaskId = 0
  persistSession()
  scrollToEnd()
}

function placeBriefDoc(card: BriefDocCard, subjects?: SubjectUse[]) {
  if (card.placed || props.entry)
    return
  const people = card.characters || []
  const scenes = card.scenes || []
  const goods = card.props || []
  const shots = card.shots || []
  if (!card.body && !people.length && !scenes.length && !goods.length && !shots.length)
    return
  const images = [
    ...people.map(item => ({
      label: briefNodeTitle(item.name, 'character', t('角色锚点')),
      prompt: characterImagePrompt(item, activeStylePrompt.value),
      ratio: '4:3',
      group: 'character',
    })),
    ...scenes.map(item => ({
      label: briefNodeTitle(item.name, 'scene', t('场景锚点')),
      prompt: sceneImagePrompt(item, activeStylePrompt.value),
      ratio: '16:9',
      group: 'scene',
    })),
    ...goods.map(item => ({
      label: briefNodeTitle(item.name, 'prop', t('道具锚点')),
      prompt: propImagePrompt(item, activeStylePrompt.value),
      ratio: '1:1',
      group: 'prop',
    })),
    ...((people.length || scenes.length || goods.length)
      ? []
      : shots.map(item => ({
          label: briefNodeTitle(`镜${item.no}`, 'shot', t('分镜')),
          prompt: shotImagePrompt(item, activeStylePrompt.value),
          ratio: card.frameRatio || '9:16',
          group: 'shot',
        }))),
  ]
  const text = card.body || (shots.length
    ? shots.map(item => `镜${item.no} · ${item.seconds}秒 · ${item.picture}`).join('\n')
    : '')
  if (images.length) {
    emit('insertImages', images, text ? { text, label: card.label } : undefined, subjects)
    card.placed = true
    return
  }
  if (text)
    emit('insertText', text, card.label)
  card.placed = true
}

function placeBriefVoice(card: BriefVoiceCard, names?: string[]) {
  if (card.placed || props.entry)
    return
  const list = names?.length
    ? card.voices.filter(item => names.some(name => item.name.includes(name) || name.includes(item.name)))
    : card.voices
  if (!list.length)
    return
  emit('insertAudios', list.map(item => ({
    label: briefNodeTitle(item.name, 'voice', t('音色锚点')),
    prompt: voiceAudioPrompt(item),
    group: 'voice',
  })))
  card.placed = true
}

function selectAskOption(card: BriefCard, index: number) {
  const ask = asChoiceCard(card)
  const question = currentAsk(card)
  if (!ask || ask.locked || busy.value || !question.options.length)
    return
  question.chosen = index
  if (card.kind === 'generate')
    refreshGenerateQuote(card)
}

function currentBriefPath(): BriefPath {
  const ask = [...messages.value].reverse().find(row => row.card?.kind === 'ask')
  if (ask?.card?.kind === 'ask')
    return ask.card.path || briefPathOf(ask.card.questions[0]?.chosen)
  return 'full'
}

function skipBriefAsk(item: ChatMsg) {
  const card = item.card
  if (!card || !asChoiceCard(card) || card.locked || busy.value)
    return
  card.locked = true
  persistSession()
  if (card.kind === 'voice') {
    pushGenerateCard(card.title)
    return
  }
  if (card.kind === 'generate')
    messages.value.push({ id: ++seq, role: 'assistant', text: t('canvas.chat.brief.generateSkipped') })
  else if (card.kind === 'video')
    messages.value.push({ id: ++seq, role: 'assistant', text: t('canvas.chat.brief.videoSkipped') })
  else if (card.kind === 'compose')
    messages.value.push({ id: ++seq, role: 'assistant', text: t('canvas.chat.brief.composeSkipped') })
  persistSession()
}

function submitBriefAsk(item: ChatMsg) {
  const card = asChoiceCard(item.card)
  if (!card || card.locked || busy.value)
    return
  const step = card.step || 0
  const question = card.questions[step]
  if (!question || question.chosen == null)
    return
  if ((question.chosen >= question.options.length || ((card.kind === 'voice' || card.kind === 'video') && question.chosen === 2)) && !question.note?.trim())
    return
  if (card.kind === 'voice') {
    confirmBriefVoice(item)
    return
  }
  if (card.kind === 'generate') {
    confirmBriefGenerate(item)
    return
  }
  if (card.kind === 'video') {
    confirmBriefVideo(item)
    return
  }
  if (card.kind === 'compose') {
    confirmBriefCompose(item)
    return
  }
  if (step < card.questions.length - 1) {
    card.step = step + 1
    persistSession()
    return
  }
  void confirmBriefAsk(item)
}

function briefGenerateCounts(models?: BriefMediaModels, groups?: string[]): BriefGenerateCounts {
  const anchors = [...messages.value].reverse().find(row => row.card?.kind === 'anchors')
  const board = [...messages.value].reverse().find(row => row.card?.kind === 'board')
  const voice = [...messages.value].reverse().find(row => row.card?.kind === 'voice')
  const counts: BriefGenerateCounts = {
    characters: anchors?.card?.kind === 'anchors' ? (anchors.card.characters?.length || 0) : 0,
    scenes: anchors?.card?.kind === 'anchors' ? (anchors.card.scenes?.length || 0) : 0,
    props: anchors?.card?.kind === 'anchors' ? (anchors.card.props?.length || 0) : 0,
    shots: board?.card?.kind === 'board' ? (board.card.shots?.length || 0) : 0,
    voices: voice?.card?.kind === 'voice' && voice.card.placed ? voice.card.voices.length : 0,
  }
  const quote = props.briefQuote?.(groups, models)
  if (quote?.points)
    counts.points = quote.points
  return counts
}

const lastModelByType = useState<Record<string, string>>('canvas-last-model', () => ({}))
const briefPickedModels = ref<BriefMediaModels>({})

function briefCatalog(type: BriefMediaKind) {
  return briefModelsOf(models.value, type) as GenerationModel[]
}

function seedBriefModels(card: BriefGenerateCard | BriefVideoCard): BriefMediaModels {
  const last = { ...readCanvasLastModels(), ...lastModelByType.value }
  const next: BriefMediaModels = { ...(card.models || {}) }
  if (card.kind === 'generate') {
    if (briefNeedsImage(card.counts) && !next.image)
      next.image = defaultBriefModel(models.value, 'image', last.image, isMember.value)
    if (card.counts.voices && !next.audio && !card.skipAudio)
      next.audio = defaultBriefModel(models.value, 'audio', last.audio, isMember.value)
    if (briefWantsFilm(currentBriefPath()) && card.counts.shots && !next.video)
      next.video = defaultBriefModel(models.value, 'video', last.video, isMember.value)
  }
  else if (card.kind === 'video' && !next.video) {
    next.video = defaultBriefModel(models.value, 'video', last.video, isMember.value)
  }
  card.models = next
  briefPickedModels.value = { ...briefPickedModels.value, ...next }
  return next
}

function quoteGroupsOf(card: BriefGenerateCard) {
  const chosen = card.questions[0]?.chosen
  if (chosen == null)
    return undefined
  const groups = briefGenerateGroups(chosen) || undefined
  if (!groups)
    return undefined
  return briefRunGroups(groups, card.skipAudio ? { ...card.models, audio: '' } : card.models)
}

function refreshGenerateQuote(card: BriefGenerateCard) {
  const counts = briefGenerateCounts(card.models, quoteGroupsOf(card))
  card.counts.points = counts.points
  const live = card.questions[0]
  const seed = defaultGenerateQuestions(card.counts)[0]
  if (live && seed) {
    live.ask = seed.ask
    live.options = seed.options
  }
}

watch(models, () => {
  for (const row of messages.value) {
    const card = row.card
    if (!card || card.locked)
      continue
    if (card.kind === 'generate') {
      seedBriefModels(card)
      refreshGenerateQuote(card)
    }
    else if (card.kind === 'video') {
      seedBriefModels(card)
    }
    else if (card.kind === 'media-confirm') {
      seedChatMediaCard(card)
    }
  }
})

function onBriefModelPick(card: BriefGenerateCard | BriefVideoCard, kind: BriefMediaKind, value: string | number) {
  const id = String(value || '').trim()
  if (card.kind === 'generate' && kind === 'audio')
    card.skipAudio = !id
  card.models = { ...(card.models || {}), [kind]: id }
  briefPickedModels.value = { ...briefPickedModels.value, [kind]: id }
  if (id) {
    writeCanvasLastModel(kind, id)
    lastModelByType.value = { ...readCanvasLastModels(), [kind]: id }
  }
  if (card.kind === 'generate')
    refreshGenerateQuote(card)
  persistSession()
}

function shotCount() {
  return briefGenerateCounts().shots
}

function messagesUpTo(item: ChatMsg) {
  const index = messages.value.findIndex(row => row.id === item.id)
  return index < 0 ? messages.value : messages.value.slice(0, index + 1)
}

function askCardBefore(item: ChatMsg) {
  if (item.card?.kind === 'ask')
    return item.card
  const ask = [...messagesUpTo(item)].reverse().find(row => row.card?.kind === 'ask')
  return ask?.card?.kind === 'ask' ? ask.card : null
}

function specChipsOf(item: ChatMsg) {
  const ask = askCardBefore(item)
  return ask ? briefSpecChips(briefAskPicks(ask, t('canvas.chat.brief.other')), t) : []
}

function briefPromptLinesOf(item: ChatMsg) {
  return briefPendingCatalog(item).map(row => ({ name: row.name, prompt: row.prompt }))
}

function briefPendingCatalog(item: ChatMsg) {
  const before = messagesUpTo(item)
  const anchors = [...before].reverse().find(row => row.card?.kind === 'anchors')
  const board = [...before].reverse().find(row => row.card?.kind === 'board')
  const voice = [...before].reverse().find(row => row.card?.kind === 'voice')
  const style = activeStylePrompt.value
  const lines: { name: string, prompt: string, group: BriefMediaGroup }[] = []
  if (anchors?.card?.kind === 'anchors') {
    for (const row of anchors.card.characters || [])
      lines.push({ name: row.name, prompt: characterImagePrompt(row, style), group: 'character' })
    for (const row of anchors.card.scenes || [])
      lines.push({ name: row.name, prompt: sceneImagePrompt(row, style), group: 'scene' })
    for (const row of anchors.card.props || [])
      lines.push({ name: row.name, prompt: propImagePrompt(row, style), group: 'prop' })
  }
  if (board?.card?.kind === 'board') {
    for (const row of board.card.shots || [])
      lines.push({ name: t('canvas.chat.brief.shotName', { n: row.no }), prompt: shotImagePrompt(row, style), group: 'shot' })
  }
  if (voice?.card?.kind === 'voice' && voice.card.placed) {
    for (const row of voice.card.voices || [])
      lines.push({ name: row.name, prompt: voiceAudioPrompt(row), group: 'voice' })
  }
  return lines
}

function writeBriefProgress(id: number, text: string) {
  const current = messages.value.find(item => item.id === id)
  if (!current)
    return
  current.text = text
  persistSession()
  scrollToEnd()
}

function briefStoppedText(report: BriefGenerateReport) {
  const left = briefUnsubmitted(report)
  return left > 0
    ? t('canvas.chat.brief.generateStopped', { n: left })
    : t('canvas.chat.brief.generateStoppedNone')
}

function runBriefGenerate(groups: string[], mediaModels?: BriefMediaModels, limit?: number) {
  const epoch = ++briefEpoch
  briefBatchEpoch = epoch
  return new Promise<BriefGenerateReport>((resolve) => {
    const row: ChatMsg = {
      id: ++seq,
      role: 'assistant',
      text: t('canvas.chat.brief.generateStarted'),
    }
    briefProgressId = row.id
    messages.value.push(row)
    persistSession()
    scrollToEnd()
    emit('generateBrief', groups, {
      models: mediaModels,
      limit,
      shouldStop: () => briefStoppedEpoch === epoch || briefEpoch !== epoch,
      onProgress: (item) => {
        if (briefStoppedEpoch === epoch)
          return
        writeBriefProgress(row.id, t('canvas.chat.brief.generatingItem', { i: item.index, n: item.total, name: item.label }))
      },
      onDone: (report) => {
        if (briefBatchEpoch === epoch)
          briefBatchEpoch = 0
        writeBriefProgress(row.id, report.stopped
          ? briefStoppedText(report)
          : !report.total
            ? t('canvas.chat.brief.generateEmpty')
            : report.waiting && !report.failed
              ? t('canvas.chat.brief.generateStillQueued', { n: report.waiting })
              : report.ok + report.failed === 0
                ? t('canvas.chat.brief.generateSkipped')
                : report.failed
                  ? t('canvas.chat.brief.generateDoneSome', { ok: report.ok, fail: report.failed, n: report.total })
                  : t('canvas.chat.brief.generateDoneAll', { n: report.ok }))
        persistSession()
        scrollToEnd()
        resolve(report)
      },
    })
  })
}

function finishBriefBusy(seen: number) {
  if (runId === seen)
    busy.value = false
}

async function afterStillsReady(title: string, report: BriefGenerateReport, groups: string[], mediaModels?: BriefMediaModels) {
  if (report.stopped)
    return
  if (!briefWantsFilm(currentBriefPath()) || shotCount() < 1 || !groups.includes('shot') || report.ok < 1)
    return
  const models = mediaModels || briefPickedModels.value
  if (briefAuto.value) {
    await runBriefVideos(title, undefined, models)
    return
  }
  pushVideoCard(title, models)
}

async function runBriefVideos(title: string, shots?: string[], mediaModels?: BriefMediaModels) {
  emit('placeVideos', shots)
  persistSession()
  const report = await runBriefGenerate(['video'], mediaModels)
  if (report.stopped)
    return
  if (report.ok >= 2) {
  if (briefAuto.value) {
    await runBriefCompose()
    return
  }
    pushComposeCard(title, report.ok)
    return
  }
  messages.value.push({
    id: ++seq,
    role: 'assistant',
    text: t('canvas.chat.brief.composeNeedVideos', { n: report.ok }),
  })
  persistSession()
  scrollToEnd()
}

function liveComposeAspect() {
  const ask = [...messages.value].reverse().find(row => row.card?.kind === 'ask')
  const picks = ask?.card?.kind === 'ask' ? briefAskPicks(ask.card, t('canvas.chat.brief.other')) : ''
  return briefFrameRatio(picks)
}

function writeComposeLine(row: ChatMsg | undefined, text: string) {
  if (row) {
    row.text = text
  }
  else {
    messages.value.push({ id: ++seq, role: 'assistant', text })
  }
  persistSession()
  scrollToEnd()
}

function requestCompose(preview = false, cut?: ProductionCut, onStart?: (id: string) => void) {
  return new Promise<BriefComposeReport>((resolve) => {
    emit('composeBrief', {
      preview,
      aspect: cut ? undefined : liveComposeAspect(),
      cut,
      onStart,
      onDone: report => resolve(report),
    })
  })
}

async function runBriefCompose(row?: ChatMsg, preview = false) {
  writeComposeLine(row, t('canvas.chat.brief.composeStarted'))
  const report = await requestCompose(preview)
  writeComposeLine(row, report.ok
    ? t('canvas.chat.brief.composePlaced')
    : report.error === 'needTwo'
      ? t('canvas.chat.brief.composeNeedVideos', { n: report.count ?? 0 })
      : (report.error || t('canvas.chat.brief.composeFailed')))
}

async function fulfillComposeFromChat(row: ChatMsg) {
  busy.value = true
  await runBriefCompose(row)
  busy.value = false
}

function pushGenerateCard(title: string) {
  if (props.entry)
    return
  if (messages.value.some(row => row.card?.kind === 'generate' && !row.card.locked))
    return
  const counts = briefGenerateCounts()
  if (!counts.characters && !counts.scenes && !counts.props && !counts.shots && !counts.voices)
    return
  if (briefAuto.value) {
    void (async () => {
      const seen = runId
      busy.value = true
      const models = seedBriefModels({
        kind: 'generate',
        locked: true,
        title,
        questions: [],
        counts,
        models: {},
      })
      const groups = briefRunGroups(['character', 'scene', 'prop', 'shot', 'voice'], models)
      const report = await runBriefGenerate(groups, models)
      await afterStillsReady(title, report, groups, models)
      finishBriefBusy(seen)
    })()
    return
  }
  const card: BriefGenerateCard = {
    kind: 'generate',
    locked: false,
    title,
    questions: defaultGenerateQuestions(counts),
    counts,
    auto: briefAuto.value,
    models: {},
  }
  seedBriefModels(card)
  refreshGenerateQuote(card)
  messages.value.push({
    id: ++seq,
    role: 'assistant',
    text: t('canvas.chat.brief.generateNext'),
    card,
  })
}

function pushVideoCard(title: string, mediaModels?: BriefMediaModels) {
  if (props.entry || !briefWantsFilm(currentBriefPath()))
    return
  const shots = shotCount()
  if (shots < 1)
    return
  if (messages.value.some(row => row.card?.kind === 'video' && !row.card.locked))
    return
  const card: BriefVideoCard = {
    kind: 'video',
    locked: false,
    title,
    questions: defaultVideoQuestions(shots),
    shots,
    models: { ...(mediaModels || briefPickedModels.value) },
  }
  seedBriefModels(card)
  messages.value.push({
    id: ++seq,
    role: 'assistant',
    text: t('canvas.chat.brief.videoNext'),
    card,
  })
}

function pushComposeCard(title: string, ready = shotCount()) {
  if (props.entry || !briefWantsFilm(currentBriefPath()))
    return
  if (ready < 2)
    return
  if (messages.value.some(row => row.card?.kind === 'compose' && !row.card.locked))
    return
  messages.value.push({
    id: ++seq,
    role: 'assistant',
    text: t('canvas.chat.brief.composeNext', { n: ready }),
    card: {
      kind: 'compose',
      locked: false,
      title,
      questions: defaultComposeQuestions(ready),
      shots: ready,
    },
  })
}

async function confirmBriefGenerate(item: ChatMsg) {
  const card = item.card
  if (!card || card.kind !== 'generate' || card.locked || busy.value)
    return
  const question = card.questions[0]
  if (!question || question.chosen == null)
    return
  const pick = askChosenText(question)
  if (question.chosen >= question.options.length) {
    void confirmBriefGenerateByModel(item, pick)
    return
  }
  const groups = briefGenerateGroups(question.chosen)
  if (!groups?.length) {
    card.locked = true
    messages.value.push({ id: ++seq, role: 'user', text: pick })
    persistSession()
    scrollToEnd()
    messages.value.push({ id: ++seq, role: 'assistant', text: t('canvas.chat.brief.generateSkipped') })
    persistSession()
    return
  }
  await runConfirmedBriefGenerate(card, groups, pick)
}

async function confirmBriefGenerateByModel(item: ChatMsg, pick: string) {
  const card = item.card
  if (!card || card.kind !== 'generate' || card.locked || busy.value)
    return
  seedBriefModels(card)
  if (card.skipAudio && card.models)
    card.models.audio = ''
  card.locked = true
  card.auto = briefAuto.value
  briefPickedModels.value = { ...briefPickedModels.value, ...(card.models || {}) }
  messages.value.push({ id: ++seq, role: 'user', text: pick })
  const reply: ChatMsg = { id: ++seq, role: 'assistant', text: '', pending: true }
  messages.value.push(reply)
  persistSession()
  scrollToEnd()
  pendingBriefBatch.set(reply.id, { title: card.title, models: card.models })
  const hinted = `${pick}\n\n[${briefBatchGenerateInstruction(briefPendingCatalog(item))}]`
  busy.value = true
  stopping.value = false
  void ask(plainChatPrompt({
    current: hinted,
    turns: historyTurns(),
  }), reply, [], nextRun())
}

async function applyBriefGenerateIntent(title: string, intent: BriefGenerateIntent | null, models?: BriefMediaModels) {
  let groups = intent?.groups
  if (!groups?.length) {
    if (!intent) {
      messages.value.push({ id: ++seq, role: 'assistant', text: t('canvas.chat.brief.generateSkipped') })
      persistSession()
      scrollToEnd()
    }
    return
  }
  groups = briefRunGroups(groups, models)
  const wantsImage = groups.some(group => group !== 'voice' && group !== 'video')
  if (wantsImage && !models?.image) {
    notify(t('canvas.chat.brief.needImageModel'), 'error')
    return
  }
  const seen = runId
  busy.value = true
  const report = await runBriefGenerate(groups, models, intent?.limit)
  if (!intent?.limit)
    await afterStillsReady(title, report, groups, models)
  finishBriefBusy(seen)
}

async function runConfirmedBriefGenerate(card: BriefGenerateCard, groups: BriefMediaGroup[], pick: string) {
  seedBriefModels(card)
  if (card.skipAudio && card.models)
    card.models.audio = ''
  groups = briefRunGroups(groups, card.models)
  const wantsImage = groups.some(group => group !== 'voice' && group !== 'video')
  if (wantsImage && !card.models?.image) {
    notify(t('canvas.chat.brief.needImageModel'), 'error')
    return
  }
  card.locked = true
  card.auto = briefAuto.value
  briefPickedModels.value = { ...briefPickedModels.value, ...(card.models || {}) }
  messages.value.push({ id: ++seq, role: 'user', text: pick })
  persistSession()
  scrollToEnd()
  const seen = runId
  busy.value = true
  const report = await runBriefGenerate(groups, card.models)
  await afterStillsReady(card.title, report, groups, card.models)
  finishBriefBusy(seen)
}

async function confirmBriefVideo(item: ChatMsg) {
  const card = item.card
  if (!card || card.kind !== 'video' || card.locked || busy.value)
    return
  const question = card.questions[0]
  if (!question || question.chosen == null)
    return
  const pick = askChosenText(question)
  const nos = parseVoiceNames(question.note || '').flatMap(item => item.match(/\d+/g) || [])
  const some = question.chosen === 2 || (question.chosen >= question.options.length && nos.length > 0)
  const run = question.chosen === 0 || some || (question.chosen >= question.options.length && /生成|视频/.test(question.note || ''))
  if (!run) {
    card.locked = true
    messages.value.push({ id: ++seq, role: 'user', text: pick })
    persistSession()
    scrollToEnd()
    messages.value.push({ id: ++seq, role: 'assistant', text: t('canvas.chat.brief.videoSkipped') })
    persistSession()
    return
  }
  seedBriefModels(card)
  if (!card.models?.video) {
    notify(t('canvas.chat.brief.needVideoModel'), 'error')
    return
  }
  card.locked = true
  briefPickedModels.value = { ...briefPickedModels.value, ...(card.models || {}) }
  messages.value.push({ id: ++seq, role: 'user', text: pick })
  persistSession()
  scrollToEnd()
  const seen = runId
  busy.value = true
  await runBriefVideos(card.title, some ? nos : undefined, card.models)
  finishBriefBusy(seen)
}

async function confirmBriefCompose(item: ChatMsg) {
  const card = item.card
  if (!card || card.kind !== 'compose' || card.locked || busy.value)
    return
  const question = card.questions[0]
  if (!question || question.chosen == null)
    return
  const pick = askChosenText(question)
  const preview = question.chosen === 2
  const run = question.chosen === 0 || preview || (question.chosen >= question.options.length && /合成/.test(question.note || ''))
  card.locked = true
  messages.value.push({ id: ++seq, role: 'user', text: pick })
  persistSession()
  scrollToEnd()
  if (!run) {
    messages.value.push({ id: ++seq, role: 'assistant', text: t('canvas.chat.brief.composeSkipped') })
    persistSession()
    return
  }
  busy.value = true
  await runBriefCompose(undefined, preview)
  busy.value = false
}

function confirmBriefVoice(item: ChatMsg) {
  const card = item.card
  if (!card || card.kind !== 'voice' || card.locked || busy.value)
    return
  const question = card.questions[0]
  if (!question || question.chosen == null)
    return
  const pick = askChosenText(question)
  card.locked = true
  messages.value.push({ id: ++seq, role: 'user', text: pick })
  if (question.chosen === 0)
    placeBriefVoice(card)
  else if (question.chosen === 2 || question.chosen >= question.options.length)
    placeBriefVoice(card, parseVoiceNames(question.note || ''))
  messages.value.push({
    id: ++seq,
    role: 'assistant',
    text: card.placed ? t('canvas.chat.brief.placedVoices') : t('canvas.chat.brief.voiceSkipped'),
  })
  pushGenerateCard(card.title)
  persistSession()
  scrollToEnd()
}

async function confirmBriefAsk(item: ChatMsg) {
  const card = item.card
  if (!card || card.kind !== 'ask' || card.locked || busy.value)
    return
  const picks = briefAskPicks(card, t('canvas.chat.brief.other'))
  if (!picks)
    return
  const path = briefPathOf(card.questions[0]?.chosen)
  card.path = path
  card.locked = true
  const decision = t(
    path === 'stills' ? 'canvas.chat.brief.decisionStills' : path === 'script' ? 'canvas.chat.brief.decisionScript' : 'canvas.chat.brief.decision',
    { picks },
  )
  messages.value.push({ id: ++seq, role: 'user', text: picks })
  const reply: ChatMsg = { id: ++seq, role: 'assistant', text: decision, pending: true, subjects: item.subjects }
  messages.value.push(reply)
  busy.value = true
  persistSession()
  scrollToEnd()
  const id = nextRun()
  const prompt = path === 'stills'
    ? briefAnchorPrompt({ title: card.title, script: card.script, picks, draft: card.script })
    : briefDraftPrompt({
        title: card.title,
        script: card.script,
        picks,
        extra: path === 'teaser' ? t('canvas.chat.brief.teaserExtra') : '',
      })
  await runBriefText(prompt, id, reply, { kind: 'briefDraft', title: card.title, path })
}

function finishBriefDraft(reply: ChatMsg, title: string, path: BriefPath, raw: string) {
  if (path === 'stills') {
    const characters = briefCharacters(raw || '')
    const scenes = briefScenes(raw || '')
    const propItems = briefProps(raw || '')
    const body = briefSceneBody(raw || '', characters, scenes, propItems)
    if (!characters.length && !scenes.length && !propItems.length && !body) {
      failReply(reply, t('生成失败'))
      return
    }
    const next: BriefDocCard = {
      kind: 'anchors',
      locked: true,
      title,
      thinking: parseBriefDoc(raw || '').thinking,
      label: parseBriefDoc(raw || '').label || t('canvas.chat.brief.anchorsLabel', { title }),
      body,
      characters,
      scenes,
      props: propItems,
      placed: false,
    }
    placeBriefDoc(next, reply.subjects)
    reply.pending = false
    reply.card = next
    pushGenerateCard(title)
    busy.value = false
    runTaskId = 0
    persistSession()
    scrollToEnd()
    return
  }
  const doc = parseBriefDoc(raw || '')
  if (!doc.body) {
    failReply(reply, t('生成失败'))
    return
  }
  const next: BriefDocCard = {
    kind: 'draft',
    locked: path === 'script',
    title,
    thinking: doc.thinking,
    label: doc.label || t('canvas.chat.brief.draftLabel', { title }),
    body: doc.body,
    placed: false,
  }
  placeBriefDoc(next, reply.subjects)
  reply.pending = false
  reply.card = next
  busy.value = false
  runTaskId = 0
  persistSession()
  scrollToEnd()
}

async function confirmBriefDoc(item: ChatMsg) {
  const card = item.card
  if (!isDocCard(card) || card.kind === 'board' || card.locked || busy.value)
    return
  card.locked = true
  const ask = [...messages.value].reverse().find(row => row.card?.kind === 'ask')
  const draft = [...messages.value].reverse().find(row => row.card?.kind === 'draft')
  const script = ask?.card?.kind === 'ask' ? ask.card.script : ''
  const picks = ask?.card?.kind === 'ask' ? briefAskPicks(ask.card, t('canvas.chat.brief.other')) : ''
  const draftBody = draft?.card?.kind === 'draft' ? draft.card.body : card.body
  const nextKind = card.kind === 'draft' ? 'anchors' : 'board'
  const lead = t(nextKind === 'anchors' ? 'canvas.chat.brief.anchorsNext' : 'canvas.chat.brief.boardDone')
  messages.value.push({ id: ++seq, role: 'user', text: t('canvas.chat.brief.next') })
  const reply: ChatMsg = { id: ++seq, role: 'assistant', text: lead, pending: true, subjects: item.subjects }
  messages.value.push(reply)
  busy.value = true
  persistSession()
  scrollToEnd()
  const id = nextRun()
  const path = currentBriefPath()
  const anchorCast = card.kind === 'anchors' ? (card.characters || []) : []
  const anchorScenes = card.kind === 'anchors' ? (card.scenes || []) : []
  const anchorProps = card.kind === 'anchors' ? (card.props || []) : []
  const anchorText = [
    anchorCast.length ? `角色\n${anchorCast.map(row => `${row.name}，${row.look}`).join('\n')}` : '',
    anchorScenes.length ? `场景\n${anchorScenes.map(row => `${row.name}，${row.look}`).join('\n')}` : '',
    anchorProps.length ? `道具\n${anchorProps.map(row => `${row.name}，${row.look}`).join('\n')}` : '',
    card.body,
  ].filter(Boolean).join('\n')
  const prompt = nextKind === 'anchors'
    ? briefAnchorPrompt({ title: card.title, script, picks, draft: draftBody })
    : briefBoardPrompt({ title: card.title, picks, draft: draftBody, anchors: anchorText })
  await runBriefText(prompt, id, reply, { kind: 'briefDoc', title: card.title, stage: nextKind, path, picks })
}

function finishBriefDoc(reply: ChatMsg, run: Extract<TextRun, { kind: 'briefDoc' }>, raw: string) {
  const { stage: nextKind, title, path, picks } = run
  const doc = parseBriefDoc(raw || '')
  const characters = nextKind === 'anchors' ? briefCharacters(raw || '') : []
  const scenes = nextKind === 'anchors' ? briefScenes(raw || '') : []
  const propItems = nextKind === 'anchors' ? briefProps(raw || '') : []
  const shots = nextKind === 'board' ? briefShots(raw || '') : []
  const body = nextKind === 'anchors'
    ? briefSceneBody(raw || '', characters, scenes, propItems)
    : (shots.length ? '' : doc.body)
  if (!body && !characters.length && !scenes.length && !propItems.length && !shots.length) {
    failReply(reply, t('生成失败'))
    return
  }
  const stopAtAnchors = nextKind === 'anchors' && !briefWantsBoard(path)
  const next: BriefDocCard = {
    kind: nextKind,
    locked: nextKind === 'board' || stopAtAnchors,
    title,
    thinking: doc.thinking,
    label: doc.label || t(nextKind === 'anchors' ? 'canvas.chat.brief.anchorsLabel' : 'canvas.chat.brief.boardLabel', { title }),
    body,
    characters,
    scenes,
    props: propItems,
    shots,
    frameRatio: nextKind === 'board' ? briefFrameRatio(picks) : undefined,
    placed: false,
  }
  placeBriefDoc(next, reply.subjects)
  reply.pending = false
  reply.card = next
  if (nextKind === 'board') {
    const voices = briefVoices(shots)
    if (voices.length) {
      messages.value.push({
        id: ++seq,
        role: 'assistant',
        text: t('canvas.chat.brief.voiceNext'),
        card: {
          kind: 'voice',
          locked: false,
          title,
          questions: defaultVoiceQuestions(),
          voices,
          placed: false,
        },
      })
    }
    else {
      pushGenerateCard(title)
    }
  }
  else if (stopAtAnchors) {
    pushGenerateCard(title)
  }
  busy.value = false
  runTaskId = 0
  persistSession()
  scrollToEnd()
}

function modelForFreeMedia(kind: ChatFreeMediaKind, wanted = '') {
  if (wanted && models.value.some(item => item.model === wanted && item.type === kind))
    return wanted
  if (!agentAutoModel.value && displayModel.value?.type === kind)
    return displayModel.value.model
  const last = { ...readCanvasLastModels(), ...lastModelByType.value }
  return defaultBriefModel(models.value, kind, last[kind], isMember.value)
}

function dialogueToolHint() {
  const picked = !agentAutoModel.value ? displayModel.value : null
  return chatGenerateInstruction({
    imageModel: picked?.type === 'image' ? picked.model : '',
    videoModel: picked?.type === 'video' ? picked.model : '',
    audioModel: picked?.type === 'audio' ? picked.model : '',
    ratio: '',
    seconds: undefined,
    resolution: '',
  })
}

function chatMediaRefsOf(list: ChatAttachment[] = []) {
  return list
    .filter(item => String(item.url || '').trim() && !item.pending)
    .map(item => ({
      assetId: item.assetId,
      url: String(item.url || '').trim(),
      name: item.name,
    }))
}

function seedChatMediaCard(card: ChatMediaConfirmCard) {
  const model = modelForFreeMedia(card.mediaType, card.model)
  if (model && model !== card.model)
    card.model = model
  card.points = quoteChatMediaPoints(card)
  return card
}

function quoteChatMediaPoints(card: ChatMediaConfirmCard) {
  const row = models.value.find(item => item.model === card.model && item.type === card.mediaType)
  if (!row?.priced)
    return 0
  const references = card.refs?.filter(ref => ref.url.trim()).length || 0
  if (row.type === 'image')
    return estimateImagePoints(row, isMember.value, {}, references)
  if (row.type === 'audio')
    return estimateTaskPoints(effectiveUnitPrice(row, isMember.value), row.unit, 1, audioTaskSeconds({}, styleRequestPrefix() + card.prompt))
  const unit = String(row.unit || '')
  const { resolution, duration } = videoOutput(row, card.seconds || genSeconds.value, card.resolution || genResolution.value)
  const factor = priceFactorOf(row.price_factors, resolution, false, duration, 0, row.model, references)
  return estimateTaskPoints(effectiveUnitPrice(row, isMember.value), unit, 1, duration, factor)
}

function mediaKindLabel(kind: ChatFreeMediaKind) {
  if (kind === 'video')
    return t('canvas.chat.media.kindVideo')
  if (kind === 'audio')
    return t('canvas.chat.media.kindAudio')
  return t('canvas.chat.media.kindImage')
}

function settleDialogueReply(reply: ChatMsg, raw: string, id: number, restored = false) {
  const batch = pendingBriefBatch.get(reply.id)
  if (batch) {
    pendingBriefBatch.delete(reply.id)
    const visible = stripChatGenerateAction(stripBriefGenerateAction(raw)) || raw
    finishReply(reply, visible, false, false)
    if (!restored)
      void applyBriefGenerateIntent(batch.title, parseBriefGenerateAction(raw), batch.models)
    return
  }
  const action = parseChatGenerateAction(raw)
  const visible = stripChatGenerateAction(raw) || raw
  const refs = pendingChatRefs.get(reply.id) || []
  pendingChatRefs.delete(reply.id)
  if (!action) {
    finishReply(reply, visible, false, !restored)
    return
  }
  const card: ChatMediaConfirmCard = seedChatMediaCard({
    kind: 'media-confirm',
    locked: false,
    mediaType: action.type,
    prompt: action.prompt,
    model: modelForFreeMedia(action.type, action.model),
    ratio: action.ratio || (showRatio.value ? genRatio.value : (action.type === 'image' ? '1:1' : '16:9')),
    seconds: action.type === 'video' ? (action.seconds || genSeconds.value || 5) : undefined,
    resolution: genResolution.value || undefined,
    refs: refs.length ? refs : undefined,
  })
  reply.pending = false
  reply.error = false
  reply.text = visible
  reply.card = card
  busy.value = false
  persistSession()
  scrollToEnd()
  void loadQuota()
  if (!runAlive(id))
    return
}

function skipOpenMediaConfirms() {
  for (const row of messages.value) {
    const card = row.card
    if (card?.kind !== 'media-confirm' || card.locked)
      continue
    card.locked = true
    card.skipped = true
  }
}

function onChatMediaTypePick(card: ChatMediaConfirmCard, value: string | number) {
  const type = String(value || '').trim()
  if (type !== 'image' && type !== 'video' && type !== 'audio')
    return
  card.mediaType = type
  card.model = modelForFreeMedia(type)
  card.ratio = card.ratio || (type === 'image' ? '1:1' : '16:9')
  card.seconds = type === 'video' ? (card.seconds || genSeconds.value || 5) : undefined
  seedChatMediaCard(card)
  persistSession()
}

function onChatMediaModelPick(card: ChatMediaConfirmCard, value: string | number) {
  const id = String(value || '').trim()
  card.model = id
  if (id) {
    writeCanvasLastModel(card.mediaType, id)
    lastModelByType.value = { ...readCanvasLastModels(), [card.mediaType]: id }
  }
  seedChatMediaCard(card)
  persistSession()
}

function onChatMediaRatioPick(card: ChatMediaConfirmCard, value: string | number) {
  card.ratio = String(value || '').trim() || undefined
  seedChatMediaCard(card)
  persistSession()
}

function onChatMediaField(card: ChatMediaConfirmCard, key: 'prompt' | 'seconds', event: Event) {
  const raw = String((event.target as HTMLInputElement).value || '')
  if (key === 'prompt')
    card.prompt = raw
  else {
    const n = Math.round(Number(raw))
    card.seconds = Number.isFinite(n) && n > 0 ? Math.min(15, Math.max(1, n)) : 5
  }
  seedChatMediaCard(card)
  persistSession()
}

function skipChatMedia(item: ChatMsg) {
  const card = item.card
  if (!card || card.kind !== 'media-confirm' || card.locked || busy.value)
    return
  card.locked = true
  card.skipped = true
  persistSession()
  messages.value.push({ id: ++seq, role: 'assistant', text: t('canvas.chat.media.skipped') })
  persistSession()
  scrollToEnd()
}

async function confirmChatMedia(item: ChatMsg) {
  const card = item.card
  if (!card || card.kind !== 'media-confirm' || card.locked || busy.value)
    return
  if (props.practice) {
    notify(t('canvas.practice.chatSendBlocked'))
    return
  }
  const prompt = String(card.prompt || '').trim()
  if (!prompt) {
    notify(t('canvas.chat.media.needPrompt'), 'error')
    return
  }
  seedChatMediaCard(card)
  if (!card.model) {
    notify(t('canvas.chat.media.needModel'), 'error')
    return
  }
  item.error = false
  beginChatMediaRun(card)
  persistSession()
  runFreeMedia(card, item, nextRun())
}

function mediaRunningText(kind: ChatFreeMediaKind) {
  if (kind === 'video')
    return t('canvas.chat.media.runningVideo')
  if (kind === 'audio')
    return t('canvas.chat.media.runningAudio')
  return t('canvas.chat.media.runningImage')
}

function mediaPlacedText(kind: ChatFreeMediaKind) {
  if (kind === 'video')
    return t('canvas.chat.media.placedVideo')
  if (kind === 'audio')
    return t('canvas.chat.media.placedAudio')
  return t('canvas.chat.media.placedImage')
}

function runFreeMedia(card: ChatMediaConfirmCard, reply: ChatMsg, id: number) {
  const kind = card.mediaType
  const prompt = String(card.prompt || '').trim()
  const model = modelForFreeMedia(kind, card.model)
  if (!model) {
    card.locked = false
    endChatMediaRun(card)
    failReply(reply, t('canvas.chat.media.needModel'))
    return
  }
  runAgent = false
  busy.value = true
  stopping.value = false
  mediaBusy.value = true
  const thinking = stripChatGenerateAction(String(reply.text || '')).trim()
  reply.text = thinking ? `${thinking}\n\n${mediaRunningText(kind)}` : mediaRunningText(kind)
  persistSession()
  const body = (styleRequestPrefix() + prompt).trim()
  const output = kind === 'video'
    ? videoOutput(models.value.find(item => item.model === model), card.seconds || genSeconds.value, card.resolution || genResolution.value)
    : undefined
  emit('generateMedia', {
    kind,
    subjects: reply.subjects,
    prompt: body,
    model,
    ratio: card.ratio || (kind === 'image' ? '1:1' : '16:9'),
    seconds: output?.duration,
    resolution: output?.resolution,
    label: thinking.slice(0, 24) || prompt.slice(0, 24),
    refs: card.refs,
  }, {
    onTask: (taskId, nodeId) => {
      // 任务 id 记在卡上并落盘：这一轮之后若被丢弃（切会话 / 刷新），回来能按它向后端问终态。
      // 出片不取消：离开对话后任务继续跑，积分不退。
      noteChatMediaTask(card, taskId, nodeId)
      if (!runAlive(id))
        return
      runTaskId = taskId
      persistSession()
    },
    onDone: (report) => {
      if (runAlive(id))
        mediaBusy.value = false
      if (!runAlive(id))
        return
      endChatMediaRun(card)
      if (report.pending) {
        // 等待到时但任务还在排队 / 生成：不是失败。卡片保持锁定，交给画布盯到后端终态再更新
        settleChatMediaMessage(reply, report, chatMediaTexts(kind))
        finishReply(reply, reply.text, false, false)
        watchWaitingMedia(reply)
        return
      }
      if (!report.ok) {
        card.locked = false
        failReply(reply, report.error || t('生成失败'))
        return
      }
      reply.thumb = report.url
      finishReply(reply, thinking ? `${thinking}\n\n${mediaPlacedText(kind)}` : mediaPlacedText(kind), false, false)
    },
  })
}

function chatMediaTexts(kind: ChatFreeMediaKind) {
  return {
    placed: mediaPlacedText(kind),
    waiting: t('canvas.chat.media.stillRunning'),
    failed: t('生成失败'),
    hints: [mediaRunningText(kind), t('canvas.chat.media.runningDetached')],
  }
}

/** 正在盯的任务，同一条不重复挂 */
const waitingMediaTasks = new Set<number>()

/** 后端终态到了：只改这条气泡和它的卡，不动 busy / runTaskId（这时可能正有别的一轮在跑） */
function settleWaitingMedia(taskId: number, report: ChatMediaReport) {
  waitingMediaTasks.delete(taskId)
  const reply = messages.value.find(row => row.card?.kind === 'media-confirm' && row.card.waitingTaskId === taskId)
  const card = reply?.card
  // 这条不在当前会话里了：不处理，下次打开那个会话时 resumeWaitingMedia 会再问一次后端
  if (!reply || card?.kind !== 'media-confirm')
    return
  if (report.pending) {
    // 任务还在跑，但画布上已经跟不到它：卡片继续锁着，告诉用户去哪看结果
    settleChatMediaMessage(reply, report, { ...chatMediaTexts(card.mediaType), waiting: t('canvas.chat.media.runningDetached'), hints: [t('canvas.chat.media.stillRunning')] })
  }
  else {
    settleChatMediaMessage(reply, report, chatMediaTexts(card.mediaType))
  }
  persistSession()
  scrollToEnd()
}

async function askWaitingMedia(nodeId: string, taskId: number) {
  const res = await rawTaskApi.get(taskId)
  if (!res?.success || !res.data)
    return null
  return chatMediaReport(nodeId, {
    taskId,
    status: res.data.status,
    url: res.data.result_url,
    error: res.data.error_msg,
  }, { stopped: t('canvas.chat.msg.stopped'), failed: t('生成失败') })
}

function watchWaitingMedia(reply: ChatMsg) {
  const card = reply.card
  if (card?.kind !== 'media-confirm')
    return
  const taskId = Number(card.waitingTaskId) || 0
  const nodeId = String(card.waitingNodeId || '')
  if (!taskId || waitingMediaTasks.has(taskId))
    return
  waitingMediaTasks.add(taskId)
  emit('trackMedia', nodeId, taskId, async (report) => {
    const final = report ?? await askWaitingMedia(nodeId, taskId)
    if (final)
      settleWaitingMedia(taskId, final)
    else
      waitingMediaTasks.delete(taskId)
  })
}

/** 重新打开会话 / 刷新页面后：卡上还记着在等的任务，先问一次后端，仍在跑就接着让画布盯 */
async function resumeWaitingMedia() {
  // 出片途中被丢弃的那一轮（切会话 / 刷新）：卡上记着任务 id，转成「等后端终态」一并在下面问
  if (adoptOrphanChatMediaRuns(messages.value, busy.value ? runTaskId : 0))
    persistSession()
  for (const row of messages.value) {
    const card = row.card
    if (card?.kind !== 'media-confirm' || !chatMediaCardAwaiting(card))
      continue
    const taskId = Number(card.waitingTaskId)
    if (waitingMediaTasks.has(taskId))
      continue
    const report = await askWaitingMedia(String(card.waitingNodeId || ''), taskId)
    if (report && !report.pending)
      settleWaitingMedia(taskId, report)
    else
      watchWaitingMedia(row)
  }
}

watch(() => messages.value, () => void resumeWaitingMedia())

/** 画布上的对话走导演：先问缺的信息，说清了就改画布。爆款拉片复刻另走拉片。没接上画布时才退回普通文本 */
function dispatchChat(value: string, reply: ChatMsg, attachments: ChatAttachment[] = [], id = runId) {
  persistSession()
  if (props.assist && !props.entry) {
    runAgent = false
    busy.value = true
    stopping.value = false
    void runDirector(value, reply, attachments, id)
    return
  }
  pendingChatRefs.set(reply.id, chatMediaRefsOf(attachments))
  const hinted = styleRequestPrefix() + value + dialogueToolHint()
  runAgent = false
  busy.value = true
  stopping.value = false
  void ask(plainChatPrompt({
    current: hinted,
    turns: historyTurns(),
  }), reply, attachments, id)
}

function isViralRemakeSkill(skill: ChatSkill | null) {
  if (!skill)
    return false
  const slug = skill.slug.replace(/\/+$/, '')
  return slug.endsWith('/viral-remake') || slug.endsWith('viral-remake') || skill.title.includes('爆款拉片')
}

function isViralShopVideo(skill: ChatSkill | null) {
  if (!skill)
    return false
  const slug = skill.slug.replace(/\/+$/, '')
  return slug.endsWith('/viral-shop-video') || skill.title.includes('爆款视频复刻')
}

function viralUserText(value: string, list: ChatAttachment[]) {
  const prefix = list.length ? `[${t('参考素材')}：${list.map(item => item.name).join('、')}]\n` : ''
  const body = prefix && value.startsWith(prefix) ? value.slice(prefix.length) : value
  return body.trim()
}

/**
 * 选中的那条视频，连素材一起取回来。
 * 摘要里只有 id，拉片要记下 assetId / 地址，下一句问画幅时才认得出「已经有一条参考视频」。
 */
function selectedViralVideo() {
  const hit = props.assist?.context().find(item => item.selected && item.kind === 'video' && item.has_media)
  if (!hit)
    return null
  return props.assist?.citedNode?.(hit.label) ?? { id: hit.id, kind: 'video', label: hit.label, assetId: 0, url: '', hasMedia: true }
}

/**
 * 对话里 @节点「视频2」 引到的那条视频。
 * 引用只是提示词里的一段字，这里才换成节点；素材一并记下来，后面说「开始生成」不用再选一次。
 */
function citedViralVideo(text: string) {
  for (const name of citedNodeNames(text)) {
    const node = props.assist?.citedNode?.(name)
    if (node?.kind === 'video' && node.hasMedia)
      return node
  }
  return null
}

function ensureCanvasId() {
  if (props.canvasId)
    return Promise.resolve(props.canvasId)
  return new Promise<number>((resolve) => {
    emit('ensureSaved', (id: number) => resolve(Number(id) || 0))
  })
}

function viralResultText(result: ViralChatResult) {
  return formatViralChatReply(result, t)
}

/**
 * 这段对话已经认下的一条参考视频。
 * 有节点 id 也算——画布上的节点不一定存了 assetId（比如刚生成还没入库的那条），
 * 只要 nodeId 在，startViralFromChat 就能按 id 找回节点。
 */
function rememberedViralVideo() {
  for (let i = messages.value.length - 1; i >= contextStart.value; i--) {
    const ref = messages.value[i]?.videoRef
    if (ref && ((ref.assetId && ref.url) || ref.nodeId))
      return ref
  }
  return null
}

function rememberViralVideo(video: { assetId: number, url: string, name: string }, nodeId?: string) {
  for (let i = messages.value.length - 1; i >= contextStart.value; i--) {
    const item = messages.value[i]
    if (!item?.videoRef)
      continue
    // 同一个节点，或者同一个资产：都是同一条参考视频
    const same = nodeId
      ? item.videoRef.nodeId === nodeId
      : Boolean(video.assetId) && item.videoRef.assetId === video.assetId
    if (!same)
      continue
    item.videoRef = { ...item.videoRef, ...video, nodeId: nodeId || item.videoRef.nodeId }
    return
  }
  for (let i = messages.value.length - 1; i >= 0; i--) {
    const item = messages.value[i]
    if (item?.role !== 'user')
      continue
    item.videoRef = { ...video, nodeId }
    return
  }
}

/** 拉片把参考视频落成了画布节点：补上节点 id，后面说「开始生成」不用再找一次 */
function attachViralNode(nodeId: string) {
  for (let i = messages.value.length - 1; i >= contextStart.value; i--) {
    const ref = messages.value[i]?.videoRef
    if (!ref)
      continue
    ref.nodeId = nodeId
    ref.planned = true
    return
  }
}

function wantsDirectorGenerate(text: string) {
  const raw = text.trim()
  if (/^(开始生成|确认生成)[。！!\s]*$/.test(raw) || new RegExp(`^(${SAY_GENERATE_I18N})[。！!.\\s]*$`, 'i').test(raw))
    return true
  return /直接生成/.test(raw) && !/(不要|别|先不|先别)/.test(raw)
}

function wantsDirectorHold(text: string) {
  const raw = text.trim()
  return /^(先不生成|先别出片|取消生成)[。！!\s]*$/.test(raw) || new RegExp(`^(${SAY_HOLD_I18N})[。！!.\\s]*$`, 'i').test(raw)
}

function pendingPlacedReply() {
  for (let i = messages.value.length - 1; i >= contextStart.value; i--) {
    const item = messages.value[i]
    if (item?.role === 'assistant' && item.placedMediaIds?.length && !item.placedGenerated)
      return item
  }
  return null
}

function currentProduction() {
  const plan = messages.value.slice(contextStart.value).reverse().find(item => item.production?.length || item.draft)
  return plan?.planState === 'applied' && plan.production?.length ? plan : undefined
}

/** 画布对话：爆款拉片复刻先问齐替换、画幅和清晰度再拉片。其余由导演接，改动落到画布 */
async function runDirector(value: string, reply: ChatMsg, attachments: ChatAttachment[], id: number) {
  const ask = viralUserText(value, attachments)
  const video = attachments.find(item => item.kind === 'video' && item.assetId && (item.src || item.url))
  const cited = citedViralVideo(ask)
  const selected = cited ? null : selectedViralVideo()
  // 先记下这句点到的片子。只点名 @节点「视频2」时走导演，技能手册跟这句一起走；
  // 下一句真要拉片时还认得出这条，不用再要一次参考视频。
  if (video?.assetId)
    rememberViralVideo({ assetId: video.assetId, url: video.src || video.url || '', name: video.name || '' })
  else if (cited)
    rememberViralVideo({ assetId: cited.assetId, url: cited.url, name: cited.label }, cited.id)
  else if (selected?.id)
    rememberViralVideo({ assetId: selected.assetId, url: selected.url, name: selected.label }, selected.id)
  const remembered = rememberedViralVideo()
  const intake = foldViralIntake(messages.value.slice(contextStart.value).map(item => ({ role: item.role, text: item.text || '' })))
  const remake = activeSkills.value.some(item => isViralRemakeSkill(item))
  if (remake && remembered) {
    const pictures = [...(remembered.pictures || [])]
    const collect = (assetId: number, url: string, assetName: string) => {
      if (assetId && url && !pictures.some(item => item.assetId === assetId))
        pictures.push({ assetId, url, assetName })
    }
    for (const item of attachments) {
      if (item.kind === 'image')
        collect(item.assetId || 0, item.src || item.url || '', item.name)
    }
    for (const name of citedNodeNames(ask)) {
      const node = props.assist?.citedNode?.(name)
      if (node?.kind === 'image')
        collect(node.assetId, node.url, node.label)
    }
    remembered.pictures = pictures
  }
  const route = remake
    ? viralRoute(ask, {
        hasVideoRef: Boolean(video?.assetId || cited),
        hasSource: Boolean(remembered || cited || selected),
        intakeStarted: viralIntakeStarted(intake),
        planned: Boolean(remembered?.planned || cited?.planned || selected?.planned),
        cited: citedNodeNames(ask).length > 0,
      })
    : 'agent'

  // 除了「确实在说这条视频」的话，其余一律交给导演：技能激活不等于每句话都要拉片
  if (route === 'agent') {
    if (!attachments.length && props.assist?.production && wantsProductionResume(ask)) {
      const plan = currentProduction()
      if (plan?.production?.length && plan.planState === 'applied') {
        const remaining = resumeProductionSteps(plan.production, props.assist.production.read)
        const count = productionScope(remaining, 'resume').size
        if (!count)
          plan.production = remaining
        msgFinish(reply, count ? t('canvas.chat.production.remaining', { n: count }) : productionPauseReason(remaining))
        if (count)
          await startProduction(plan, 'resume')
        return
      }
    }
    const request = !attachments.length && !citedNodeNames(ask).length && productionRequest(ask)
    if (request && props.assist?.production) {
      const plan = messages.value.slice(contextStart.value).reverse().find(item => item.production?.length)
      const steps = plan?.production || []
      const action = request.generate ? 'generateReview' : 'review'
      if (plan && productionScope(steps, action).size) {
        msgFinish(reply, t('canvas.chat.production.follow'))
        await startProduction(plan, action, request.autoFix)
        return
      }
    }
    const pending = attachments.length || citedNodeNames(ask).length ? null : pendingPlacedReply()
    if (pending && wantsDirectorHold(ask)) {
      msgFinish(reply, t('canvas.chat.holdOffNodeKept'))
      return
    }
    if (pending && wantsDirectorGenerate(ask) && props.assist?.generatePlaced) {
      if (pending.production?.length && props.assist.production) {
        msgFinish(reply, t('canvas.chat.production.follow'))
        await startProduction(pending, 'generate')
        return
      }
      const points = planPoints(pending)
      if (!(await confirmSpend(points))) {
        msgFinish(reply, t('canvas.chat.holdOffNodeKept'))
        return
      }
      if (!runAlive(id))
        return
      reply.text = t('canvas.chat.submitStarting')
      const result = await props.assist.generatePlaced(pending.placedMediaIds || [])
      if (!runAlive(id))
        return
      if (result.generated) {
        pending.placedGenerated = true
        msgFinish(reply, t('canvas.chat.submittedCount', { n: result.generated }))
      }
      else {
        msgFinish(reply, t('canvas.chat.submitFailedHint'))
      }
      return
    }
  }
  // 这句在要拉片，可手边没有参考视频：只说这一句，不进拉片问卷
  if (route === 'ask-video') {
    reply.ask = { kind: 'video', question: t('canvas.chat.needRefVideo'), options: [], chosen: -1, note: '', locked: false }
    msgFinish(reply, t('canvas.chat.needRefVideo'))
    return
  }
  if (route === 'viral') {
    const pendingAsk = nextViralAsk(intake)
    // 拉没拉过片看节点上的 viralPlan（或对话里记下的 planned），不看有没有 nodeId：
    // 引用一句就等于认下了节点，那时还没有分镜
    const analyzed = Boolean(remembered?.planned || cited?.planned || selected?.planned)
    if (pendingAsk) {
      msgFinish(reply, viralAskText(pendingAsk, t))
      return
    }
    const hold = wantsViralHold(ask)
    const generate = analyzed && wantsViralGenerate(ask) && !hold
    const place = analyzed && !generate && !hold && wantsViralGo(ask)
    const revise = analyzed && !generate && !place && Boolean(intake.adjust)
    const matters = viralUtteranceMatters(viralUserBody(ask) || ask)
    if (analyzed && !generate && !place && !revise && !hold && !matters) {
      msgFinish(reply, t('canvas.chat.sayStartOrEdit'))
      return
    }
    if (!analyzed) {
      reply.text = t('canvas.chat.allThreeReceived', {
        replace: intake.replace.slice(0, 40),
        ratio: intake.ratio,
        clarity: intake.clarity,
      })
    }
    else if (generate) {
      reply.text = t('canvas.chat.submitStarting')
    }
    else if (place) {
      reply.text = t('canvas.chat.placingClip')
    }
    else if (revise) {
      reply.text = t('canvas.chat.editingClip')
    }
    else if (hold) {
      reply.text = t('canvas.chat.holdingOff')
    }
    else {
      reply.text = t('canvas.chat.breakdownStarting')
    }
    const canvasId = await ensureCanvasId()
    if (!runAlive(id))
      return
    if (!canvasId) {
      failReply(reply, t('canvas.chat.saveCanvasFirst'))
      return
    }
    const nodeId = remembered?.nodeId || ''
    const result = await new Promise<ViralChatOutcome>((resolve) => {
      emit('startViral', {
        nodeId: nodeId || undefined,
        assetId: nodeId ? undefined : remembered?.assetId,
        url: nodeId ? undefined : remembered?.url,
        name: nodeId ? undefined : remembered?.name,
        pictures: remembered?.pictures,
        note: viralNote(intake),
        generate,
        place,
        revise,
        hold,
        outputRatio: intake.ratio,
        outputClarity: intake.clarity,
      }, resolve)
    })
    if (!runAlive(id))
      return
    if (result.nodeId && result.status !== 'failed') {
      if (remembered)
        remembered.pictures = undefined
      attachViralNode(result.nodeId)
      rememberViralVideo(remembered || { assetId: 0, url: '', name: '' }, result.nodeId)
    }
    result.outputRatio ??= intake.ratio
    result.outputClarity ??= intake.clarity
    if (revise)
      result.adjust = intake.adjust
    msgFinish(reply, viralResultText(result))
    return
  }
  const canvasId = await ensureCanvasId()
  if (!runAlive(id))
    return
  if (!canvasId) {
    failReply(reply, t('canvas.chat.saveCanvasFirst'))
    return
  }
  // 引用了画布上的视频、又轮到导演去改图：也抽几帧给它看，不然它会说没看到画面
  const source = cited || (!attachments.length && !citedNodeNames(ask).length ? selected : null)
  const shotSource = video || (source?.url ? { kind: 'video' as const, name: source.label, assetId: source.assetId, src: source.url, url: '' } : null)
  reply.text = shotSource ? t('canvas.chat.watchingRef') : t('canvas.chat.arrangingCanvas')
  const glance = shotSource && project.value.images.length < 4 ? await glanceForDirector(shotSource, id) : null
  if (!runAlive(id))
    return
  reply.skillDrive = true
  const viralShop = activeSkills.value.some(item => isViralShopVideo(item))
  const glanceNote = glance?.note || (shotSource
    ? (viralShop
        ? '【参考视频】这次没抽到画面。不要停下来问用户选图。商品图、指定模特、指定背景，以及平台、复刻方向、配音、字幕、人种、比例、时长、数量都已经写在用户要求里。按这些直接出方案，reply 用一句人话说明打算怎么拍。'
        : t('canvas.chat.refVideoNoFrames'))
    : '')
  const question = `${styleRequestPrefix()}${value}${glanceNote ? `\n\n${glanceNote}` : ''}`
  await askAgent(question, reply, id, canvasId, glance?.imageIds)
}

async function glanceForDirector(video: { name?: string, src?: string, url?: string, assetId?: number }, id: number) {
  const src = video.src || video.url || ''
  const assetId = video.assetId || 0
  if (!src || !runAlive(id))
    return null
  return glanceVideo({
    src,
    name: video.name,
    maxFrames: 4 - project.value.images.length,
    durationOf: async () => {
      const probed = await probeMediaDuration(src).catch(() => 0)
      if (probed > 0 || !(assetId > 0))
        return probed
      const res = await assetApi.get(assetId)
      return Number(res?.success ? res.data?.duration : 0) || 0
    },
    capture: (url, time) => captureVideoFrame(url, time),
    upload: async (file) => {
      const uploaded = await assetApi.upload(file, undefined, 'media')
      return uploaded?.success ? Number(uploaded.data?.id) || 0 : 0
    },
  })
}

function entryDraft(raw: string, autoSend: boolean): ChatEntryDraft {
  return {
    prompt: raw,
    subjects: composerSubjects.value.length ? [...composerSubjects.value] : undefined,
    workCategory: props.workCategory || undefined,
    skill: activeSkill.value,
    agentAuto: agentAutoModel.value,
    model: selectedTextModel.value,
    styleId: activeStyleId.value,
    styleName: activeStyleName.value,
    stylePrompt: activeStylePrompt.value,
    styleCover: activeStyleCover.value,
    attachments: attachments.value
      .filter(item => item.assetId || item.src || item.url)
      .map(item => ({
        key: item.key,
        kind: item.kind,
        name: item.name,
        assetId: item.assetId,
        url: item.url,
        src: item.src,
      })),
    autoSend,
  }
}

/** 新窗口接手本次创作，弹窗被拦截时改在当前页继续。 */
function openCanvasWindow(draft: ChatEntryDraft) {
  const id = stashChatEntry(draft)
  const href = localePath({ path: '/canvas', query: { from: 'agent', entry: id } })
  const opened = window.open(href, '_blank')
  if (!opened) {
    dropChatEntry(id)
    writeChatEntry(draft)
    void navigateTo(localePath({ path: '/canvas', query: { from: 'agent' } }))
    return
  }
  try {
    opened.opener = null
  }
  catch {}
  prompt.value = ''
  attachments.value = []
  composerSubjects.value = []
  homeOpen.value = false
  popover.value = null
  nextTick(fitEntryInput)
}

function send(text?: string, followUpSubjects?: SubjectUse[]) {
  if (holdingEntry.value)
    return
  const typed = (text ?? prompt.value).trim()
  if (skillTryBlocked.value && !typed) {
    focusAssist()
    return
  }
  let raw = unwrapSkillExample(typed)
  if (skillAuthoring.value || skillCoachActive(messages.value)) {
    skillAuthoring.value = true
    if (!raw || busy.value) {
      if (!raw)
        focusAssist()
      return
    }
    const openAsk = [...messages.value].reverse().find(row => row.ask && !row.ask.locked)
    if (openAsk?.ask) {
      openAsk.ask.locked = true
      openAsk.ask.note = raw
    }
    void sendSkillAuthor(raw)
    return
  }
  if (!raw && activeSkill.value && !skillExample.value)
    raw = t('skill.entry.startAs', { name: activeSkill.value.title })
  // 附件加入之后仍可切换模型。发送前按最新声明复核，保留原文和附件供用户切换回来。
  if (!agentAutoModel.value && displayModel.value?.input_modalities?.length) {
    const unsupported = attachments.value.find(item => !textModelAllows(item.kind))
    if (unsupported) {
      rejectUnsupported(unsupported.kind)
      return
    }
  }
  if (props.entry) {
    if (!raw && !attachments.value.length && !composerSubjects.value.length && !(props.skillDock && activeSkills.value.length)) {
      focusAssist()
      return
    }
    if (attachments.value.some(item => item.pending)) {
      notify(t('上传中…'))
      return
    }
    const draft = entryDraft(raw, props.skillDock || Boolean(typed))
    if (!requireLogin())
      return
    openCanvasWindow(draft)
    return
  }
  if (props.practice) {
    notify(t('canvas.practice.chatSendBlocked'))
    return
  }
  if ((!raw && !attachments.value.length && !composerNodes.value.length && !composerSubjects.value.length && !activeSkills.value.length) || busy.value)
    return
  if (attachments.value.some(item => item.pending)) {
    notify(t('上传中…'))
    return
  }
  const openBrief = [...messages.value].reverse().find(row => row.card?.kind === 'ask' && !row.card.locked)
  const openAgentAsk = messages.value.slice(contextStart.value).reverse().find(row => row.ask && !row.ask.locked)
  if (!openBrief && !openAgentAsk && !attachments.value.length && !composerNodes.value.length && !composerSubjects.value.length) {
    const plan = messages.value.at(-1)
    if (plan?.draft && plan.planState === 'ready' && messages.value.indexOf(plan) >= contextStart.value) {
      const edited = editDraft(raw, plan.draft, models.value, props.assist?.production?.estimate)
      const request = productionRequest(raw)
      const confirmDraft = wantsDirectorGenerate(raw) || request?.generate
      if (edited != null || confirmDraft) {
        if (edited === false) {
          notify(t('canvas.chat.draft.invalid'), 'error')
          return
        }
        if (confirmDraft) {
          plan.draft.page = plan.draft.items.length
          if (request?.generate && draftReviewPrice.value != null) {
            plan.draft.review = true
            plan.draft.retry = request.autoFix
          }
        }
        prompt.value = ''
        // 继续用同一份草稿，上一条只保留文字，避免两个可提交的副本。
        const user: ChatMsg = { id: ++seq, role: 'user', text: raw, images: project.value.images }
        const next = { ...plan, id: ++seq, text: t('canvas.chat.draft.updated'), trace: undefined, taskId: undefined }
        delete plan.draft
        delete plan.plan
        delete plan.planState
        delete plan.direction
        messages.value.push(user, next)
        persistSession()
        scrollToEnd()
        return
      }
    }
  }
  const startBriefNow = shouldOpenBrief(raw, !!openAgentAsk || !!attachments.value.length || !!composerNodes.value.length)
  if (chatDisabled.value && !startBriefNow && !openBrief) {
    notify(t('canvas.chat.msg.disabled'))
    return
  }
  if (quotaExhausted.value && !startBriefNow && !openBrief) {
    notify(t('canvas.chat.msg.quota'))
    return
  }
  skipOpenMediaConfirms()
  const uploads = attachments.value.flatMap(item => item.kind === 'image' && item.src
    ? [{ assetId: item.assetId || 0, url: item.src, name: item.name, role: item.role }] : [])
  const clips = attachments.value.flatMap((item) => {
    if (item.kind !== 'video')
      return []
    const url = item.src || ''
    if (!url)
      return []
    return [{ assetId: item.assetId || 0, url, cover: item.url && item.url !== url ? item.url : '', name: item.name }]
  })
  const images = props.assist && !startBriefNow && !openBrief
    ? agentImages(uploads, composerNodes.value.map(node => node.id), props.assist.mediaNodes?.() ?? [],
        attachments.value.length || openAgentAsk?.ask?.kind ? [] : project.value.images, !!props.selection.length)
    : []
  if (images.length > seenImageCap(images)) {
    notify(t('canvas.chat.imageLimit'), 'error')
    return
  }
  const subjects = composerSubjects.value.length ? [...composerSubjects.value] : followUpSubjects ?? openAgentAsk?.subjects
  if (openAgentAsk?.ask) {
    openAgentAsk.ask.chosen = -1
    openAgentAsk.ask.note = raw || attachmentSummary(attachments.value)
    openAgentAsk.ask.locked = true
  }
  const attachText = attachmentSummary(attachments.value.filter(item => item.kind !== 'image' && item.kind !== 'video'))
  const videoNote = attachmentSummary(attachments.value.filter(item => item.kind === 'video'))
  const mentions: ChatMention[] = [
    ...activeSkills.value.map(item => ({
      kind: 'skill' as const,
      id: String(item.id),
      title: item.title,
      cover: skillHasCover(item) ? item.cover : '',
    })),
    ...composerNodes.value.map(item => ({
      kind: 'node' as const,
      id: item.id,
      title: item.label,
      cover: item.url,
      media: item.kind,
    })),
  ]
  const cited = composerNodes.value.map(item => `@节点「${item.label}」`).join(' ')
  const named = subjects?.map(item => `@主体「${item.name}」`).join(' ')
  const visible = [attachText, named, raw].filter(Boolean).join('\n')
  const spoken = [cited, videoNote, visible].filter(Boolean).join('\n') || mentions.filter(item => item.kind === 'skill').map(item => item.title).join('、')
  const value = spoken
  messages.value.push({ id: ++seq, role: 'user', text: visible, images, clips: clips.length ? clips : undefined, subjects, workCategory: chatCategory.value, mentions: mentions.length ? mentions : undefined })
  prompt.value = ''
  composerNodes.value = []
  composerSubjects.value = []
  closeCompose()
  const pendingAttachments = attachments.value
  attachments.value = []
  scrollToEnd()
  if (openBrief) {
    if (subjects?.length)
      openBrief.subjects = subjects
    void confirmBriefAsk(openBrief)
    return
  }
  if (startBriefNow) {
    void startBrief(value, subjects)
    return
  }
  const film = currentProduction()
  if (film?.production && !pendingAttachments.length && wantsProductionCut(value)) {
    const output = film.filmNodeId && props.assist?.production?.read(film.filmNodeId)
    if (output && ((output.ready && !output.stale) || output.taskStatus === 'running' || output.taskStatus === 'pending')) {
      writeComposeLine(undefined, t(output.ready ? 'canvas.chat.brief.composePlaced' : 'canvas.chat.production.assembling'))
      locateMention(output.id)
    }
    else if (canAssemble(planVideos(film.production).length)) {
      void startProduction(film, 'resume', false, undefined, '')
    }
    else {
      writeComposeLine(undefined, t('canvas.compose.needTwo'))
    }
    return
  }
  if (!film && (/^(合成|成片|导出成片|放到画布)/.test(raw) || looksLikeComposeReport(raw))) {
    busy.value = true
    void runBriefCompose().finally(() => { busy.value = false })
    return
  }
  const reply: ChatMsg = { id: ++seq, role: 'assistant', text: '', pending: true, subjects }
  messages.value.push(reply)
  dispatchChat(value, messages.value[messages.value.length - 1]!, pendingAttachments, nextRun())
}

function questionBefore(item: ChatMsg) {
  const index = messages.value.findIndex(message => message.id === item.id)
  if (index < 0)
    return ''
  for (let i = index - 1; i >= 0; i--) {
    const message = messages.value[i]
    if (message?.role === 'user' && message.text.trim())
      return message.text
  }
  return ''
}

/** 刷新：提问重发这句，回复则用它对应的上一条问题再跑一轮 */
async function rerunReply(item: ChatMsg) {
  if (busy.value || item.pending)
    return
  if (props.practice) {
    notify(t('canvas.practice.chatSendBlocked'))
    return
  }
  if (chatDisabled.value) {
    notify(t('canvas.chat.msg.disabled'))
    return
  }
  if (quotaExhausted.value) {
    notify(t('canvas.chat.msg.quota'))
    return
  }
  if (item.card)
    return
  const question = item.role === 'user' ? item.text.trim() : questionBefore(item)
  if (!question) {
    notify(t('canvas.chat.msg.nothingToResend'))
    return
  }
  const index = messages.value.findIndex(message => message.id === item.id)
  const cut = item.role === 'user' ? index + 1 : index
  const hasLater = item.role === 'user' ? messages.value.length > index + 2 : messages.value.length > index + 1
  if (hasLater) {
    const ok = await confirm({
      message: t('canvas.chat.msg.regenerateConfirm'),
      confirmText: t('重新生成'),
      danger: true,
    })
    if (!ok || busy.value)
      return
  }
  messages.value = messages.value.slice(0, cut)
  const replay = withoutStylePrefix(question)
  if (shouldOpenBrief(replay, !!project.value.images.length || !!messages.value.at(-2)?.ask)) {
    void startBrief(replay, item.subjects)
    return
  }
  const reply: ChatMsg = { id: ++seq, role: 'assistant', text: '', pending: true, subjects: item.subjects }
  messages.value.push(reply)
  scrollToEnd()
  dispatchChat(replay, reply, [], nextRun())
}

async function copyReply(item: ChatMsg) {
  const text = messageHistoryText(item).trim()
  if (!text)
    return
  try {
    await navigator.clipboard.writeText(text)
    notify(t('已复制'), 'success')
  }
  catch {
    notify(t('复制失败'), 'error')
  }
}

async function deleteReply(item: ChatMsg) {
  if (item.pending || busy.value)
    return
  const index = messages.value.findIndex(message => message.id === item.id)
  const next = item.role === 'user' ? messages.value[index + 1] : null
  const answer = next?.role === 'assistant' && !next.pending ? next : null
  const ok = await confirm({
    message: item.role === 'user'
      ? (answer ? t('canvas.chat.msg.deletePair') : t('canvas.chat.msg.deleteQuestion'))
      : t('canvas.chat.msg.deleteReply'),
    confirmText: t('删除'),
    danger: true,
  })
  if (!ok)
    return
  const drop = new Set([item.id])
  if (answer)
    drop.add(answer.id)
  const previous = messages.value
  messages.value = messages.value.filter(message => !drop.has(message.id))
  if (!messages.value.length) {
    const id = sessionId.value
    if (useRemoteChat()) {
      const ok = await deleteRemoteSession(Number(props.canvasId), id)
      if (!ok) {
        messages.value = previous
        return
      }
    }
    sessions.value = sessions.value.filter(session => session.id !== id)
    if (!useRemoteChat())
      persistLocalSessions()
    openTabIds.value = openTabIds.value.filter(tabId => tabId !== id)
    sessionId.value = ''
    persistOpenTabs()
    return
  }
  persistSession()
}

/** 空画布技能起步卡 / 欢迎区技能：挂技能、例句写进输入框，不把手册当用户消息 */
function startSkillDraft(skill: ChatSkill) {
  addSkill(skill)
  agentAutoModel.value = true
  writeStorage(AGENT_AUTO_MODEL_KEY, true)
  attachments.value = []
  addExampleAttachments(skill.exampleAssets)
  prompt.value = fillSkillExample(skill.example) ? '' : (skill.prompt || '').replaceAll('{{prompt}}', '').trim()
  popover.value = null
  nextTick(() => inputRef.value?.focus())
}

function applyEntryDraft(draft: ChatEntryDraft) {
  chatCategory.value = draft.workCategory
  composerSubjects.value = draft.subjects?.slice(0, 4) || []
  prompt.value = draft.prompt || ''
  pickSkill(draft.skill ? { ...draft.skill, category: '' } : null)
  agentAutoModel.value = draft.skill ? true : Boolean(draft.agentAuto)
  writeStorage(AGENT_AUTO_MODEL_KEY, agentAutoModel.value)
  if (draft.model) {
    pickedModelId.value = draft.agentAuto ? '' : draft.model
    chatModel.value = draft.model
    ensureModelIcon(draft.model)
  }
  activeStyleId.value = Number(draft.styleId) || 0
  activeStyleName.value = draft.styleName || ''
  activeStylePrompt.value = draft.stylePrompt || ''
  activeStyleCover.value = draft.styleCover || ''
  writeStorage(styleKey.value, {
    id: activeStyleId.value,
    name: activeStyleName.value,
    prompt: activeStylePrompt.value,
    cover: activeStyleCover.value,
  })
  attachments.value = (draft.attachments || []).map((item) => {
    const src = item.src || item.url || ''
    const cover = item.src ? (item.url || '') : ''
    return {
      key: item.key,
      kind: item.kind,
      name: item.name,
      assetId: item.assetId,
      src,
      url: item.kind === 'video' ? (videoCoverUrl(src, cover) || cover) : (item.url || src),
      role: item.role,
      width: item.width,
      height: item.height,
    }
  })
}

/** 已提交的创作从新对话开始。纯草稿只填入输入框，保留编辑机会。 */
async function acceptEntry(draft: ChatEntryDraft) {
  if (!draft.autoSend) {
    await nextTick()
    applyEntryDraft(draft)
    focusAssist()
    return
  }
  newChat()
  const guard = runId
  holdingEntry.value = true
  prompt.value = draft.prompt
  try {
    void warmModels()
    await until(modelsLoading).toBe(false, { timeout: 4000 })
    // 切换会话或离开画布后，不再向新会话补发旧消息。
    if (!runAlive(guard))
      return
    applyEntryDraft(draft)
  }
  finally {
    if (runAlive(guard))
      holdingEntry.value = false
  }
  send()
}

// ---- 结合画布（API.md 16 / 32）----
function assistHistory() {
  return messages.value.slice(contextStart.value)
    .filter(item => !item.pending && !item.error && messageHistoryText(item).trim())
    .slice(0, -1) // 末尾是刚发出的这句（占位回复是 pending，已被滤掉）
    .map(item => ({ role: item.role, content: messageHistoryText(item) }))
}
function agentAskLetter(index: number) {
  return String.fromCharCode(65 + index)
}

function pickAgentLine(item: ChatMsg, index: number) {
  const ask = item.ask
  if (!ask || ask.locked || busy.value)
    return
  ask.chosen = index
}

function skipAgentAsk(item: ChatMsg) {
  const ask = item.ask
  if (!ask || ask.locked || busy.value || attachments.value.length)
    return
  ask.chosen = -1
  ask.locked = true
  const authoring = skillAuthoring.value || skillCoachActive(messages.value)
  if (authoring && (skillAuthorIsClosingAsk(ask, t) || !!skillAuthorMd.value)) {
    ask.note = t('canvas.chat.ignore')
    send(ask.note, item.subjects)
    return
  }
  ask.note = authoring ? t('studio.skillEditor.authorAsk.skip') : ''
  // 用当前语言发出去，聊天记录里看到的才是用户读得懂的；后端提示词认各语种的跳过说法
  send(ask.note || t('canvas.chat.ignore'), item.subjects)
}

function writeAgentNote(item: ChatMsg, event: Event) {
  const ask = item.ask
  if (!ask || ask.locked)
    return
  ask.note = (event.target as HTMLInputElement).value
  ask.chosen = ask.options.length
}

function agentAskAnswer(item: ChatMsg) {
  const ask = item.ask
  if (!ask || ask.chosen == null)
    return ''
  if (ask.chosen < 0)
    return ask.note.trim()
  if (ask.chosen >= ask.options.length)
    return ask.note.trim()
  return ask.options[ask.chosen] || ''
}

function submitAgentAsk(item: ChatMsg) {
  const ask = item.ask
  if (!ask || ask.locked || busy.value || attachments.value.some(item => item.pending))
    return
  if (ask.kind) {
    if (attachments.value.some(item => item.kind === ask.kind && item.assetId))
      send(prompt.value.trim(), item.subjects)
    return
  }
  const text = agentAskAnswer(item)
  if (!text)
    return
  ask.locked = true
  send(text, item.subjects)
}

/** 任务已经成功时补上方案卡。guard 有值时，这一轮已被停止就不再改气泡 */
async function presentAgentPlan(reply: ChatMsg, taskId: number, guard?: number, canvasId = props.canvasId, restored = false) {
  const plan = await canvasApi.agentPlan(canvasId, taskId)
  if (guard != null && !runAlive(guard))
    return
  if (!plan?.success || !plan.data) {
    failReply(reply, plan?.message || t('canvas.chat.plan.loadFail'))
    return
  }
  const data = plan.data
  reply.direction = data.direction
  reply.memory = data.memory
  const noChanges = !data.changes.length
  // 纯问答：changes 为空、校验通过（后端 allowNoChange 豁免，reply 非空）→ 不挂方案卡，按普通消息渲染。
  const plainReply = noChanges && (!data.validate || data.validate.ok)
  const choice = normalizeAgentAsk(data.ask)
  const ask = choice?.kind || !plainReply ? choice : mediaRequest(choice?.question || data.reply) || choice
  if (!noChanges) {
    reply.plan = data
    reply.picked = data.changes.map(() => true)
    reply.planState = 'ready'
  }
  else if (!plainReply) {
    // 本轮没有可用产出：把校验报告留在卡片上，用户可以带着补充说明再跑一轮
    reply.plan = data
    reply.picked = []
    reply.planState = 'ready'
  }
  // 方案卡片自己展示修改，回复里只放说明；不自动写进文本节点
  const fallback = plainReply ? t('canvas.chat.plan.noChanges') : noChanges ? t('canvas.chat.msg.empty') : t('canvas.chat.plan.suggest')
  let text = data.reply || fallback
  const question = questionBefore(reply)
  const hold = /先(?:不|别|出方案)|不要生成|暂不|等我确认|只(?:看|要)方案|do not generate|don't generate/i.test(question)
    || question.trim() === t('canvas.chat.ignore')
  const auto = !restored && !hold && settings.value.autoGenerate
  const generate = !restored && !hold && (auto || wantsDirectorGenerate(question))
  let automaticDraft: AgentDraft | undefined
  if (!noChanges && data.validate?.ok !== false && props.assist?.production?.estimate) {
    if (!models.value.length)
      await loadModels()
    if (guard != null && !runAlive(guard))
      return
    const draft = draftWithoutSlots(createDraft(auto ? pinGenModels(data.changes) : data.changes, models.value, resolvedGenModel, {
      images: agentContext(messagesUpTo(reply)).images, targets: data.reference_nodes,
    }, props.assist.context()), data.image_slots)
    const connections = data.changes.flatMap(change => change.action === 'connect' && change.target
      ? [props.assist?.production?.read(change.target)?.model || ''] : [])
    if (connections.length) {
      await agentModelDetails.prefetch(connections)
      if (guard != null && !runAlive(guard))
        return
    }
    if (draft) {
      const images = draft.items.filter(row => row.kind === 'image' && row.inputs.length)
      await agentModelDetails.prefetch(images.map(row => row.model))
      if (guard != null && !runAlive(guard))
        return
      for (const row of images)
        fitDraftReferences(row, agentModelDetails.peek(row.model), models.value.find(m => m.model === row.model)?.image_input)
      if (auto)
        automaticDraft = draft
      else
        reply.draft = draft
    }
  }
  if (!restored && !noChanges && !reply.draft && data.validate?.ok !== false && (generate || !generationOnly(reply))) {
    await applyPlan(reply, generate, automaticDraft)
    if (guard != null && !runAlive(guard))
      return
    if (reply.planState === 'applied' && reply.applyNote)
      text = `${text}\n\n${reply.applyNote}`
    if (reply.planState === 'applied' && reply.placedMediaIds?.length && !reply.production?.length && !generate && !reply.placedGenerated)
      text = `${text}\n\n${t('canvas.chat.nodeBuiltHint')}`
  }
  else if (data.validate?.ok === false) {
    text = [t('canvas.chat.production.invalid'), ...data.validate.errors.map(issue => issue.message)].join('\n')
  }
  const streamed = data.thinking?.trim()
  const trace = streamed
    ? [streamed]
    : (data.steps || []).map(step => step.summary?.trim()).filter((line): line is string => !!line)
  stopAgentTrace(reply)
  if (trace.length) {
    reply.trace = trace
    reply.traceOpen = false
  }
  if (ask && noChanges)
    reply.ask = { ...ask, chosen: 0, note: '', locked: false, open: true }
  if (ask && noChanges && (ask.multiple || ask.more?.length))
    reply.group = { page: 0, answers: [ask, ...ask.more || []].map(() => ({ picks: [], note: '' })) }
  msgFinish(reply, text)
  if (generate && reply.production?.length && (guard == null || runAlive(guard)))
    await startProduction(reply, generationOnly(reply) ? 'resume' : 'generate')
}

function fitAgentQuestion(text: string) {
  const chars = Array.from(text)
  const limit = chatCategory.value === '短剧' || chatCategory.value === '商业广告' ? 6000 : 1000
  if (chars.length <= limit)
    return text
  notify(t('canvas.chat.attach.questionTrimmed', { n: limit }))
  return chars.slice(0, limit).join('')
}

/** 普通对话一次看 4 张。爆款图复刻要同时看到商品图和最后一张复刻图，最多 6 张。 */
function seenImageCap(list: AgentImage[]) {
  return list.some(image => image.role === 'product' || image.role === 'reference') ? 6 : 4
}

/** 用户明确选的图优先，剩余位置放视频帧。 */
function mergeSeenImages(userIds: number[] | undefined, frameIds: number[], cap = 4) {
  const users = userIds || []
  const frames = frameIds.filter(id => id > 0)
  if (!frames.length)
    return users.length ? users.slice(0, cap) : undefined
  if (!users.length)
    return frames.slice(0, cap)
  const merged = [...new Set([...users, ...frames])].slice(0, cap)
  return merged.length ? merged : undefined
}

/**
 * 结合画布：走对话式工作流生成接口（API.md 32）。服务端在一个文本任务里跑多轮，
 * changes 里除四个旧动作外还可能带 apply_graph（整张图），落图 / 撤销复用同一条方案卡链路。
 * 空画布、或用户在对话栏打开了「从零搭图」→ generate；否则 patch（在现有图上小改）。
 * 选中技能时由 runActiveSkill 进入，并把 skill_id 交给服务端写进规划提示词。
 */
async function askAgent(value: string, reply: ChatMsg, id = runId, canvasId = props.canvasId, frameIds: number[] = []) {
  runTaskId = 0
  const imageModel = resolvedGenModel('image')
  const detail = imageModel ? await agentModelDetails.load(imageModel) : null
  if (!runAlive(id) || canvasId !== props.canvasId)
    return
  const max = imageReferenceLimit(canvasRefSupport({
    kind: 'image', detail, imageInput: detail?.image_input || models.value.find(m => m.model === imageModel)?.image_input,
  }))
  const steps = currentProduction()?.production
  const read = props.assist?.production?.read
  const progress = steps && read && !settings.value.buildFromScratch ? directorContext(steps, read) : undefined
  const nodes = props.assist!.context(progress?.ids)
  const history = assistHistory()
  if (progress)
    history.push({ role: 'assistant', content: progress.text })
  if (max != null)
    history.push({ role: 'assistant', content: `图片模型 ${imageModel} 的每个图片节点最多接收 ${max} 张参考图，上游图片连线和直接绑定图合计。逐镜判断画面实际出现的主体、动作道具、场景和连续性，按对本镜头的重要性从高到低连线，主动舍弃画外、不相关或重复的参考。无需凑满，也不要让用户挑选。不要创建无用途的素材节点。` })
  const mode = agentModeFor(nodes.length, settings.value.buildFromScratch)
  const { images, memory } = project.value
  const imageIds = mergeSeenImages(images.map(image => image.assetId), frameIds, seenImageCap(images))
  const mediaNote = images.length ? `\n[前${images.length}张为创作参考图，按顺序为${JSON.stringify(images.map((item) => {
    const role = item.role === 'product' ? '商品图' : item.role === 'reference' ? '复刻图' : item.role === 'person' ? '指定模特' : item.role === 'background' ? '指定背景' : ''
    return role ? `${role} ${item.name.slice(0, 80)}` : item.name.slice(0, 80)
  }))}。其余为视频抽帧。${images.some(item => item.role === 'person' || item.role === 'background') ? '指定模特是出镜的人，指定背景是场景。' : ''}]` : ''
  await submitTextReply(reply, id, { kind: 'agent' }, canvasApi.agent(canvasId, {
    question: fitAgentQuestion(value + mediaNote),
    work_category: chatCategory.value,
    mode,
    // 后台指定的 AgentModel 仍优先，自动模式有图时优先推荐可看图的模型。
    model: agentAutoModel.value ? (imageIds?.length ? pickVisionTextModel(models.value, growthConfig.value?.vision_text_model) : undefined) : (selectedTextModel.value || undefined),
    nodes,
    memory,
    history,
    skill_id: activeSkill.value?.id || undefined,
    image_ids: imageIds,
    skill_ids: activeSkills.value.map(item => item.id),
    image_model: chosenGenModel('image') || undefined,
    video_model: chosenGenModel('video') || undefined,
  }))
}

const agentTracePump = new Map<number, number>()
const agentTraceGoal = new Map<number, string>()

function stopAgentTrace(reply: ChatMsg) {
  const timer = agentTracePump.get(reply.id)
  if (timer)
    window.clearTimeout(timer)
  agentTracePump.delete(reply.id)
  agentTraceGoal.delete(reply.id)
}

let liveTraceEl: HTMLElement | null = null

function bindLiveTrace(el: unknown) {
  const node = el instanceof HTMLElement ? el : null
  // Vue 每次更新都会调用函数 ref，只有首次展开才直接定位到末尾。
  if (node === liveTraceEl)
    return
  liveTraceEl = node
  if (node)
    node.scrollTop = node.scrollHeight - node.clientHeight
}

function updateAgentTrace(reply: ChatMsg, text: string) {
  const first = !reply.trace?.length
  reply.trace = [text]
  // 思考框高度固定，只有首次出现时才需要移动外层对话。
  if (first)
    followChatEnd(bodyRef.value)
  else
    followChatEnd(liveTraceEl)
}

/** 把已经到达的思考往外补。一次到了一大段就逐字铺开，不要整段砸上来。 */
function showAgentTrace(reply: ChatMsg, full: string) {
  const goal = full.trim()
  if (!goal)
    return
  agentTraceGoal.set(reply.id, goal)
  const have = reply.trace?.[0] || ''
  if (reply.traceOpen == null)
    reply.traceOpen = true
  if (have === goal)
    return
  // 服务端超长时只保留末尾，不能把整段清空再从头打字。
  if (!goal.startsWith(have) || goal.length - have.length < 24) {
    updateAgentTrace(reply, goal)
    return
  }
  if (agentTracePump.has(reply.id))
    return
  const pump = () => {
    agentTracePump.delete(reply.id)
    if (!reply.pending)
      return
    const next = agentTraceGoal.get(reply.id) || ''
    const shown = reply.trace?.[0] || ''
    if (!next || next === shown)
      return
    const step = Math.min(next.length, shown.length + 18)
    updateAgentTrace(reply, next.slice(0, step))
    if (step < next.length && reply.pending)
      agentTracePump.set(reply.id, window.setTimeout(pump, 28))
  }
  pump()
}

/** 记录已受理的任务。正在提交时切走，也只把迟到的任务编号写回原会话。 */
let submittingText: { id: number, stopped: boolean } | undefined

async function submitTextReply(reply: ChatMsg, id: number, run: TextRun, request: ReturnType<typeof taskApi.create>) {
  const ticket = { id, stopped: false }
  submittingText = ticket
  const canvasId = props.canvasId
  const original = sessionId.value
  const res = await request.catch(() => null)
  if (submittingText === ticket)
    submittingText = undefined
  if (!res?.success || !res.data?.id) {
    if (runAlive(id))
      failReply(reply, res?.message || t('canvas.chat.msg.sendFail'), res?.data as { reason?: string } | undefined)
    return
  }
  const taskId = res.data.id
  if (ticket.stopped) {
    void taskApi.cancel(taskId)
    return
  }
  if (!runAlive(id)) {
    const sid = resolvedSessionId(original)
    const session = sessions.value.find(row => row.id === sid)
    if (!session || canvasId !== props.canvasId || session.messages.some(row => row.id >= reply.id))
      return
    const waiting = { ...reply, taskId, textRun: run }
    if (sessionId.value === sid && !busy.value && !messages.value.some(row => row.id >= reply.id)) {
      messages.value.push(waiting)
      seq = Math.max(seq, waiting.id)
      persistSession()
      resumeTextReply()
      return
    }
    session.messages.push(...savedChatRows([waiting]))
    if (useRemoteChat()) {
      const payload = sessionPayload(session)
      void enqueueChat(() => saveRemoteSession(canvasId, sid, payload))
    }
    else {
      persistLocalSessions()
    }
    return
  }
  reply.taskId = taskId
  reply.textRun = run
  persistSession()
  emit('taskStarted')
  followTextReply(reply, run, id, false)
}

function resumeTextReply() {
  const reply = messages.value.at(-1)
  if (busy.value || props.practice || reply?.role !== 'assistant' || !reply.taskId || !reply.textRun)
    return
  reply.pending = true
  reply.error = false
  busy.value = true
  followTextReply(reply, reply.textRun, nextRun(), true)
}

function followTextReply(reply: ChatMsg, run: TextRun, id: number, restored: boolean) {
  const taskId = reply.taskId!
  const canvasId = props.canvasId
  runTaskId = taskId
  runAgent = run.kind === 'agent'
  stopPolling()
  const active = () => runAlive(id) && runTaskId === taskId && reply.pending && props.canvasId === canvasId
  stopChatPoll = watchTextTask({
    taskId, canvasId,
    get: async (key) => {
      const poll = await taskApi.get(key)
      return poll?.success ? poll.data ?? null : null
    },
    progress: run.kind === 'agent' ? (text) => {
      if (active())
        showAgentTrace(reply, text)
    } : undefined,
    settled: (task) => {
      if (!active())
        return
      if (!task) {
        stopAgentTrace(reply)
        runTaskId = 0
        busy.value = false
        reply.pending = false
        reply.error = true
        reply.text = t('加载失败')
        return
      }
      if (task.status === 'cancelled') {
        finishReply(reply, t('canvas.chat.msg.stopped'), false, false)
        return
      }
      if (task.status !== 'succeeded') {
        failReply(reply, task.error_msg || t('生成失败'))
        return
      }
      if (run.kind === 'agent') {
        void presentAgentPlan(reply, taskId, id, canvasId, restored).catch(() => {
          if (active())
            failReply(reply, t('canvas.chat.plan.loadFail'))
        })
        return
      }
      runTaskId = 0
      delete reply.textRun
      const raw = task.result_text || ''
      if (run.kind === 'briefAsk')
        finishBriefAsk(reply, run.script, raw)
      else if (run.kind === 'briefDraft')
        finishBriefDraft(reply, run.title, run.path, raw)
      else if (run.kind === 'briefDoc')
        finishBriefDoc(reply, run, raw)
      else {
        if (run.refs)
          pendingChatRefs.set(reply.id, run.refs)
        if (run.batch)
          pendingBriefBatch.set(reply.id, run.batch)
        settleDialogueReply(reply, raw || t('canvas.chat.msg.empty'), id, restored)
      }
    },
  })
}

function msgFinish(msg: ChatMsg, text: string) {
  const agent = msg.textRun?.kind === 'agent'
  runTaskId = 0
  msg.pending = false
  delete msg.textRun
  msg.error = false
  if (msg.trace?.length)
    msg.traceOpen = false
  msg.text = text
  busy.value = false
  persistSession()
  scrollToEnd(agent)
}

const draftReviewPrice = computed(() => {
  const name = pickVisionTextModel(models.value.filter(m => m.priced), growthConfig.value?.vision_text_model)
  const found = models.value.find(m => m.model === name)
  return found ? effectiveUnitPrice(found, isMember.value) : undefined
})

async function confirmDraftRun(msg: ChatMsg) {
  const draft = msg.draft
  if (!draft)
    return false
  const items = activeDraftItems(draft, msg.plan?.changes || [])
  if (!items.length)
    return false
  const estimate = props.assist?.production?.estimate
  const prices = items.map(row => draftPrice(items, row, estimate))
  const vision = draft.review ? pickVisionTextModel(models.value.filter(item => item.priced), growthConfig.value?.vision_text_model) : ''
  if (draft.review && !vision) {
    notify(t('canvas.chat.production.noVision'), 'error')
    return false
  }
  const budget = draftBudget(prices, items.map(row => row.kind === 'audio'), draft.review ? draftReviewPrice.value : 0, draft.review && draft.retry)
  if (!budget) {
    notify(t('canvas.chat.draft.unpriced'), 'error')
    return false
  }
  const lines = items.map((row, index) => [row.label, row.model, draftSpecs(row), prices[index] == null ? '' : t('canvas.chat.draft.points', { n: prices[index]! })].filter(Boolean).join(' · '))
  const checks = items.filter(row => row.kind !== 'audio').length
  const extra = draft.review && draft.retry ? checks : 0
  const detail = draft.review
    ? t('canvas.chat.production.confirm', { n: items.length, k: checks + extra, r: extra, points: budget.total, model: vision })
    : t('canvas.chat.draft.confirm', { n: items.length, points: budget.total })
  return confirm({
    title: t('canvas.chat.production.title'),
    message: [...lines, detail].join('\n'),
    confirmText: t('继续'),
  })
}

async function acceptDraft(msg: ChatMsg, run: boolean) {
  if (busy.value || props.practice || !msg.draft || msg.planState !== 'ready' || !props.assist?.production)
    return
  const canvas = props.canvasId
  const { review, retry } = msg.draft
  busy.value = true
  try {
    if (run && !await confirmDraftRun(msg))
      return
    if (props.canvasId !== canvas || !messages.value.includes(msg))
      return
    await applyPlan(msg, false)
  }
  catch {
    if (!msg.production?.length) {
      msg.planState = 'ready'
      notify(t('canvas.chat.plan.loadFail'), 'error')
    }
    return
  }
  finally {
    busy.value = false
  }
  if (run && props.canvasId === canvas && msg.production?.length && messages.value.includes(msg))
    await startProduction(msg, review ? 'generateReview' : 'generate', review && retry, undefined, undefined, true)
}

function generationOnly(msg: ChatMsg) {
  return !!msg.plan?.changes.length && msg.plan.changes.every(change => change.action === 'regenerate')
}

function productionPauseReason(steps: ProductionStep[]) {
  if (steps.every(step => step.state === 'done' || step.state === 'passed'))
    return t('canvas.chat.production.complete')
  return steps.some(step => ['running', 'pending'].includes(props.assist?.production?.read(step.id)?.taskStatus || ''))
    ? t('canvas.chat.production.inFlight') : t('canvas.chat.production.changed')
}

async function applyPlan(msg: ChatMsg, generate: boolean, automaticDraft?: AgentDraft) {
  if (!msg.plan || !props.assist || msg.planState === 'applying')
    return
  const draft = msg.draft || automaticDraft
  const base = msg.draft ? msg.plan.changes : pinGenModels(msg.plan.changes)
  const changes = (draft ? draftChanges(base, draft, !!automaticDraft) : base).filter((_, i) => msg.picked?.[i] !== false)
  if (!changes.length) {
    notify(t('canvas.chat.plan.pickOne'))
    return
  }
  // 旧会话也可能只保存了 regenerate。空镜头用画布的真实连线、参数和分步报价续跑。
  const bridge = props.assist.production
  if (generationOnly(msg) && bridge) {
    const steps = regenerationSteps(changes, questionBefore(msg) || msg.plan.question, bridge.read)
    if (steps && !steps.length) {
      notify(t('canvas.chat.plan.nodesGone'), 'error')
      return
    }
    if (steps) {
      msg.production = steps
      msg.placedMediaIds = steps.map(step => step.id)
      msg.planState = 'applied'
      persistSession()
      if (!busy.value)
        await startProduction(msg, 'resume')
      return
    }
  }
  const immediatePoints = props.assist.production ? pickedPoints(changes, changes.map(() => true)) : planPoints(msg)
  if (generate && immediatePoints && !(await confirmSpend(immediatePoints)))
    return
  msg.planState = 'applying'
  const images = agentContext(messagesUpTo(msg)).images
  const result = await props.assist.apply(changes, generate, msg.subjects, {
    images, targets: msg.plan.reference_nodes, slots: msg.plan.image_slots, deferPlaced: !!bridge, selectedIds: draft && draftReferenceIds(draft),
  })
  if (result.placedMediaIds?.length)
    msg.placedMediaIds = result.placedMediaIds
  if (bridge && result.placedMediaIds?.length) {
    await nextTick()
    msg.production = productionSteps(result.placedMediaIds, bridge.read)
  }
  if (generate && result.generated && !msg.production?.length)
    msg.placedGenerated = true
  if (!result.applied && !result.generated) {
    msg.planState = 'ready'
    notify(result.locked ? t('canvas.chat.plan.allLocked') : result.skipped ? t('canvas.chat.plan.nodesGone') : t('canvas.chat.plan.nothing'), 'error')
    return
  }
  msg.planState = 'applied'
  msg.undoToken = result.undoToken || undefined
  const parts = [t('canvas.chat.plan.applied', { n: result.applied })]
  if (result.generated)
    parts.push(t('canvas.chat.plan.generated', { n: result.generated }))
  if (result.skipped)
    parts.push(t('canvas.chat.plan.skipped', { n: result.skipped }))
  if (result.locked)
    parts.push(t('canvas.chat.plan.lockedSkipped', { n: result.locked }))
  msg.applyNote = parts.join(' · ')
  persistSession()
}

function planPoints(msg: ChatMsg) {
  return msg.plan ? pickedPoints(msg.plan.changes, msg.picked ?? []) + (msg.plan.estimate?.points || 0) : 0
}

const agentModelDetails = useGenerationModelDetail()
const agentQueue = shallowRef<{ count: number, stop: () => void }>()
let productionController: AbortController | null = null
const producing = ref<number>()

function stopProduction() {
  if (!productionController)
    return
  productionController.abort()
  agentQueue.value = undefined
  productionController = null
  const msg = messages.value.find(item => item.id === producing.value)
  if (msg?.production)
    pauseProduction(msg.production)
  producing.value = undefined
  busy.value = false
  persistSession()
}

/** 每次授权只针对这批节点。普通「开始生成」只做产物检查，不隐式追加视觉模型费用。 */
async function startProduction(msg: ChatMsg, action: ProductionAction, autoFix = false, target?: ProductionStep, soundtrack?: string, skipConfirm = false) {
  const bridge = props.assist?.production
  // 首次自动执行时传入的可能是 push 前的原始消息，始终通过响应式列表写进度。
  const original = messages.value.find(item => item.id === msg.id)?.production
  const canvasId = props.canvasId
  if (busy.value || props.practice || !bridge || !original?.length || !canvasId || productionController)
    return
  const resume = action === 'resume' || action === 'resumeReview'
  const assemble = soundtrack !== undefined
  const autoScore = soundtrack === AMBIENT_SCORE
  const musicId = autoScore ? '' : soundtrack
  const steps = resume
    ? target ? replanBranch(original, bridge.read, target) : resumeProductionSteps(original, bridge.read)
    : original
  if (action === 'repair' && (!target?.correction || target.state !== 'revise' || target.attempts !== 1 || !steps.includes(target)))
    return
  const visual = action !== 'generate' && action !== 'resume'
  const controller = new AbortController()
  productionController = controller
  const signal = controller.signal
  producing.value = msg.id
  busy.value = true
  try {
    if (!models.value.length)
      await loadModels()
    if (visual)
      await loadAppConfig()
    if (signal.aborted)
      return
    const model = visual ? pickVisionTextModel(models.value.filter(item => item.priced), growthConfig.value?.vision_text_model) : ''
    if (visual && !model) {
      notify(t('canvas.chat.production.noVision'), 'error')
      return
    }
    const scope = productionScope(steps, action, target)
    const shots = assemble ? planVideos(steps, msg.placedMediaIds) : []
    if (assemble) {
      const required = cutDependencies(steps, musicId)
      for (const id of scope) {
        if (!required.has(id))
          scope.delete(id)
      }
      if (!canAssemble(shots.length) || steps.some(row => required.has(row.id) && !scope.has(row.id) && !['passed', 'done'].includes(row.state))) {
        notify(t('canvas.chat.production.cutBlocked'), 'error')
        return
      }
    }
    if (!scope.size && !assemble) {
      if (resume) {
        msg.production = steps
        notify(productionPauseReason(steps))
      }
      return
    }
    const queued = steps.filter(step => scope.has(step.id) && step.state !== 'done')
    await agentModelDetails.prefetch(queued.filter(step => step.kind === 'image').map(step => bridge.read(step.id)?.model || ''))
    if (signal.aborted || canvasId !== props.canvasId)
      return
    const checks = visual ? steps.filter(step => scope.has(step.id) && step.kind !== 'audio') : []
    const price = models.value.find(item => item.model === model)
    const reviewPrice = price ? effectiveUnitPrice(price, isMember.value) : 0
    const ids = new Set(steps.flatMap(step => [step.id, ...step.parents]))
    if (musicId)
      ids.add(musicId)
    const snapshots = new Map([...ids].map(id => [id, bridge.read(id)]))
    const invalid = queued.map(step => snapshots.get(step.id)).find(node => node?.inputIssue)
    if (invalid) {
      notify([invalid.label, invalid.model, invalid.inputIssue].join(' · '), 'error')
      return
    }
    const quote = (step: ProductionStep) => snapshots.get(step.id)?.points || 0
    const points = queued.reduce((sum, row) => sum + quote(row), 0)
    const extra = autoFix ? checks.filter(step => step !== target && step.attempts < 2) : []
    const total = points + reviewPrice * (checks.length + extra.length) + extra.reduce((sum, row) => sum + quote(row), 0)
    if (queued.some(step => {
      const node = snapshots.get(step.id)
      return !node || node.priced === false || !node.model || node.locked
    })) {
      notify(t('canvas.chat.draft.unpriced'), 'error')
      return
    }
    const lines = queued.map((step) => {
      const node = snapshots.get(step.id)!
      return [node.label, node.model, node.specs, t('canvas.chat.draft.points', { n: node.points })].filter(Boolean).join(' · ')
    })
    const detail = visual
      ? t('canvas.chat.production.confirm', { n: queued.length, k: checks.length + extra.length, r: extra.length, points: total, model })
      : t('canvas.chat.draft.confirm', { n: queued.length, points: total })
    if (assemble) {
      const music = musicId ? snapshots.get(musicId) : null
      if (musicId && (!music || music.kind !== 'audio' || music.stale || !music.ready)) {
        notify(t('canvas.chat.production.changed'), 'error')
        return
      }
      lines.push(t('canvas.chat.production.cutOrder', {
        shots: shots.map(row => row.label).join(' → '),
        music: autoScore ? t('canvas.chat.production.score') : music?.label || t('canvas.compose.bgmNone'),
      }))
    }
    if (!skipConfirm) {
      const ok = visual || resume || msg.draft || !settings.value.autoGenerate
        ? await confirm({
            title: t('canvas.chat.production.title'),
            message: [...lines, detail].join('\n'),
            confirmText: t('继续'),
          })
        : await confirmSpend(points)
      if (!ok || signal.aborted || canvasId !== props.canvasId || props.practice)
        return
    }
    else if (signal.aborted || canvasId !== props.canvasId || props.practice) {
      return
    }
    if ([...snapshots].some(([id, before]) => productionQuoteChanged(before, bridge.read(id)))) {
      notify(t('canvas.chat.production.changed'), 'error')
      return
    }
    if (target && action === 'repair')
      target.state = 'ready'
    if (resume)
      original.splice(0, original.length, ...steps)
    msg.placedGenerated = true
    const persist = () => {
      if (!signal.aborted && canvasId === props.canvasId)
        persistSession()
    }
    const stop = () => {
      if (productionController === controller)
        stopProduction()
    }
    await runProduction(original, {
      bridge, canvasId, signal, scope, autoFix: visual && autoFix, persist,
      onRemaining: (remaining) => {
        const count = remaining + Number(assemble)
        agentQueue.value = count ? { count, stop } : undefined
      },
      review: !visual ? undefined : (task, step) => reviewProductionTask(task, step, {
        referenceId: reviewReference(step, original, bridge.read)?.assetId,
        tasks: taskApi, assets: assetApi, model, signal, direction: msg.direction,
        goal: [msg.memory?.goal, msg.memory?.constraints, msg.plan?.question].filter(Boolean).join('\n'),
        locale: locale.value,
        started: () => {
          emit('taskStarted')
          persist()
        },
      }),
    })
    if (assemble && !signal.aborted && canvasId === props.canvasId && !props.practice) {
      agentQueue.value = undefined
      const cut = productionCut(original, msg.placedMediaIds || [], bridge.read, musicId, visual)
      const music = musicId && snapshots.get(musicId)
      const trimmed = shots.some((shot) => {
        const before = snapshots.get(shot.id)
        const live = bridge.read(shot.id)
        return before?.trimIn !== live?.trimIn || before?.trimOut !== live?.trimOut
      })
      if (!cut || trimmed || (music && music.assetId && music.assetId !== cut.music?.assetId)) {
        msg.filmNote = t('canvas.chat.production.cutBlocked')
        return
      }
      const result = await requestCompose(false, { ...cut, autoScore }, (id) => {
        msg.filmNodeId = id
        msg.filmNote = undefined
        persist()
      })
      if (!signal.aborted && canvasId === props.canvasId) {
        msg.filmNote = result.ok ? undefined : (result.error || t('canvas.chat.brief.composeFailed'))
        if (result.ok)
          msg.filmNodeId = result.nodeId
      }
    }
  }
  finally {
    if (productionController === controller) {
      agentQueue.value = undefined
      productionController = null
      producing.value = undefined
      busy.value = false
      persistSession()
      scrollToEnd()
    }
  }
}

/** 节点右键「问助手」：打开对话并聚焦输入框 */
function focusAssist() {
  nextTick(() => inputRef.value?.focus())
}

function selectHomeSkill(item: Skill) {
  pickSkillFromPanel(toChatSkill(item))
  focusAssist()
}

/** 旧版本没有保存任务关联时，只按队列明确选中的 Agent 任务找回，不能猜测归属。 */
async function openAgentTask(task: GenerationTask) {
  const question = agentTaskQuestion(task)
  if (!question || task.canvas_id !== props.canvasId || props.practice || !props.assist)
    return
  const matches = (row: ChatMsg) => row.role === 'assistant' && row.taskId === task.id
  if (!messages.value.some(matches)) {
    const session = sessions.value.find(item => item.messages.some(matches))
    if (session) {
      await openSession(session)
    }
    else {
      if (busy.value && !activeReply()?.textRun)
        return
      const reply: ChatMsg = { id: 2, role: 'assistant', text: '', taskId: task.id, textRun: { kind: 'agent' } }
      await openSession({
        id: 'sagent-' + task.id, title: tabTitle(question), updatedAt: Date.now(),
        messages: [{ id: 1, role: 'user', text: question }, reply],
      })
      if (messages.value.some(matches))
        persistSession()
    }
  }
  else if (messages.value.at(-1)?.textRun && !busy.value) {
    resumeTextReply()
  }
  await nextTick()
  bodyRef.value?.querySelector('[data-chat-task="' + task.id + '"]')?.scrollIntoView({ block: 'nearest' })
}

const draftAssetIds = () => attachments.value.flatMap(row => row.assetId ? [row.assetId] : [])
defineExpose({ draftAssetIds, openAgentTask, focusAssist, activeSkill, selectHomeSkill, addAssetAttachments, startSkillDraft, startSkillAuthoring, offerSkill, foldDock, applyStyle, acceptEntry, activeStyleId, activeStyleName, agentQueue })

/** 向导默认出图 / 出视频模型。没配或不可用时，用该类型第一个已定价模型。 */
function wizardGenModel(kind: string) {
  if (kind !== 'image' && kind !== 'video')
    return ''
  const raw = kind === 'image' ? growthConfig.value?.compose_image_model : growthConfig.value?.compose_video_model
  const wanted = String(raw || '').trim()
  if (wanted && models.value.some(item => item.model === wanted && item.type === kind && item.priced))
    return wanted
  return models.value.find(item => item.type === kind && item.priced)?.model || ''
}

/** 用户手选的出图 / 出视频模型。空表示 Auto。 */
function chosenGenModel(kind: 'image' | 'video') {
  const id = kind === 'image' ? settings.value.imageModel : settings.value.videoModel
  if (id && models.value.some(item => item.model === id && item.type === kind && item.priced))
    return id
  return ''
}

function resolvedGenModel(kind: string) {
  if (kind !== 'image' && kind !== 'video')
    return ''
  return chosenGenModel(kind) || wizardGenModel(kind)
}

const genMediaTab = ref<'image' | 'video'>('video')
/** 外面按钮跟最近一次手选的类型走，智能匹配时仍显示立方体。 */
const genTriggerKind = ref<'image' | 'video'>('video')
const genMediaList = computed(() => models.value.filter(item => item.type === genMediaTab.value && item.priced))
/** 两个都没手选就是智能匹配，出图、出视频用向导默认。 */
const genMatch = computed(() => !chosenGenModel('image') && !chosenGenModel('video'))

const genTriggerModel = computed(() => {
  if (genMatch.value)
    return null
  const order: Array<'image' | 'video'> = genTriggerKind.value === 'image' ? ['image', 'video'] : ['video', 'image']
  for (const kind of order) {
    const id = chosenGenModel(kind)
    if (!id)
      continue
    const row = models.value.find(item => item.model === id && item.type === kind)
    if (row)
      return row
  }
  return null
})

watch(genTriggerModel, (row) => {
  if (row)
    void ensureModelIcon(row.model)
}, { immediate: true })

const genModelTip = computed(() => {
  if (genMatch.value)
    return t('canvas.chat.smartMatch')
  const name = (kind: 'image' | 'video') => {
    const id = chosenGenModel(kind)
    const row = models.value.find(item => item.model === id && item.type === kind)
    return row ? shortModelName(row) : ''
  }
  return [name('video'), name('image')].filter(Boolean).join(' · ') || t('canvas.chat.imageVideoModels')
})

function openGenModels() {
  if (popover.value === 'genmodel') {
    popover.value = null
    return
  }
  void warmModels()
  void warmModelIcons(genMediaTab.value)
  popover.value = 'genmodel'
}

function toggleGenMatch() {
  if (genMatch.value) {
    settings.value.genAuto = false
    settings.value.imageModel = wizardGenModel('image')
    settings.value.videoModel = wizardGenModel('video')
  }
  else {
    settings.value.genAuto = true
    settings.value.imageModel = ''
    settings.value.videoModel = ''
  }
  saveSettings()
}

/** 首页还没选手动模型、也没开过智能匹配时，先落后台默认的出图和出视频模型。 */
async function seedEntryGenModels() {
  if (!props.entry || settings.value.genAuto)
    return
  if (settings.value.imageModel || settings.value.videoModel)
    return
  await loadAppConfig()
  // 配置返回前用户可能已切换到手动模型或智能匹配。
  if (settings.value.genAuto || settings.value.imageModel || settings.value.videoModel)
    return
  const image = wizardGenModel('image')
  const video = wizardGenModel('video')
  if (!image && !video)
    return
  settings.value.imageModel = image
  settings.value.videoModel = video
  saveSettings()
  // 保存图片和视频默认值会重写同一个存储项，保留等待期间已选的对话模型。
  if (pickedModelId.value && pickedModelId.value === chatModel.value)
    saveChatModel()
}

function pickGenModel(item: GenerationModel) {
  if (item.type !== 'image' && item.type !== 'video')
    return
  settings.value.genAuto = false
  if (!settings.value.imageModel)
    settings.value.imageModel = wizardGenModel('image')
  if (!settings.value.videoModel)
    settings.value.videoModel = wizardGenModel('video')
  if (item.type === 'image')
    settings.value.imageModel = item.model
  else
    settings.value.videoModel = item.model
  genTriggerKind.value = item.type
  saveSettings()
  popover.value = null
  keepHomeComposer()
}

function pinGenModels<T extends { action: string, kind?: string, model?: string, graph?: { nodes: { kind: string, data: Record<string, unknown> }[] } }>(changes: T[]) {
  return changes.map((change) => {
    if (change.action === 'add_node') {
      const model = resolvedGenModel(String(change.kind || ''))
      return model ? { ...change, model } : change
    }
    if (change.action !== 'apply_graph' || !change.graph?.nodes?.length)
      return change
    const nodes = change.graph.nodes.map((node) => {
      const model = resolvedGenModel(String(node.kind || ''))
      if (!model)
        return node
      return { ...node, data: { ...node.data, model } }
    })
    return { ...change, graph: { ...change.graph, nodes } }
  })
}

function setAutoGenerate(on: boolean) {
  settings.value.autoGenerate = on
  saveSettings()
  popover.value = null
  keepHomeComposer()
}

function closeCompose() {
  composeToken++
  composeMenu.value = null
  composeItems.value = []
  composeTrigger.value = null
}

function openSkillPicker() {
  if (popover.value === 'skill')
    return
  popover.value = 'skill'
  void loadSkillCats()
  void loadSkillPanel(skillNav.value)
}

function skillChipTitle(title: string) {
  return String(title || '').trim().replace(/^\/+/, '')
}

function onPromptInput() {
  const caret = inputRef.value?.selectionStart ?? prompt.value.length
  const trigger = composerTrigger(prompt.value, caret)
  if (trigger?.kind === 'slash') {
    // 首页 / 技能页用工具栏选技能，斜杠当普通文字
    if (props.entry) {
      closeCompose()
      return
    }
    const nextCaret = trigger.start
    prompt.value = replaceComposerToken(prompt.value, trigger, '')
    closeCompose()
    openSkillPicker()
    nextTick(() => {
      const el = inputRef.value
      if (!el)
        return
      el.focus()
      el.setSelectionRange(nextCaret, nextCaret)
    })
    return
  }
  if (!trigger) {
    closeCompose()
    return
  }
  if (composeTrigger.value?.query !== trigger.query)
    composeItems.value = []
  composeTrigger.value = trigger
  composeMenu.value = trigger.kind
  void loadCompose(trigger)
}

async function loadCompose(trigger: ComposerTrigger) {
  const token = ++composeToken
  const query = trigger.query.trim().toLowerCase()
  const items: ComposeHit[] = []
  if (trigger.kind === 'slash') {
    if (!skills.value.length)
      await loadSkills()
    let pool = skills.value.filter(skill => !query || `${skill.title} ${skill.slug}`.toLowerCase().includes(query))
    if (query) {
      const res = await skillApi.list({ page: 1, page_size: 8, keyword: query }).catch(() => null)
      if (res?.success && res.data?.items?.length)
        pool = (res.data.items ?? []).map(toChatSkill)
    }
    for (const skill of pool) {
      items.push({
        key: `skill-${skill.id}`,
        kind: 'skill',
        title: skill.title,
        hint: skill.description,
        insert: '',
        skill,
      })
      if (items.length >= 8)
        break
    }
  }
  else {
    for (const node of props.assist?.context() ?? []) {
      const title = node.label || node.id
      if (query && !title.toLowerCase().includes(query))
        continue
      items.push({
        key: `node-${node.id}`,
        kind: 'node',
        title,
        hint: t('节点'),
        insert: `@节点「${title}」 `,
      })
      if (items.filter(item => item.kind === 'node').length >= 6)
        break
    }
    const [flows, assets, subjects] = await Promise.all([
      workflowApi.list({ page: 1, page_size: 6, keyword: query || undefined }).catch(() => null),
      assetApi.list({ source: 'library', page: 1, page_size: 8, keyword: query || undefined }).catch(() => null),
      user.value ? subjectApi.list({ page: 1, page_size: 6, keyword: query || undefined }).catch(() => null) : null,
    ])
    if (token !== composeToken)
      return
    const matches = subjects?.success ? (subjects.data?.items ?? []) : []
    const hits: ComposeHit[] = matches.map(row => ({
      key: `subject-${row.id}`,
      kind: 'subject',
      title: row.name,
      hint: t('assets.subject.mentionHint'),
      insert: '',
      cover: resolveMediaUrl(row.cover_url || row.refs?.[0]?.url || ''),
      subject: subjectUse(row),
    }))
    items.unshift(...hits)
    for (const flow of flows?.success ? (flows.data?.items ?? []) : []) {
      items.push({
        key: `flow-${flow.id}`,
        kind: 'workflow',
        title: flow.name,
        hint: t('工作流'),
        insert: `@工作流「${flow.name}」 `,
      })
    }
    for (const asset of assets?.success ? (assets.data?.items ?? []) : []) {
      if (asset.type !== 'image' && asset.type !== 'video' && asset.type !== 'audio')
        continue
      items.push({
        key: `asset-${asset.id}`,
        kind: 'asset',
        title: asset.name || t('未命名'),
        hint: t('canvas.chat.resources'),
        insert: `@资源「${asset.name || t('未命名')}」 `,
        asset,
      })
    }
  }
  if (token !== composeToken)
    return
  composeItems.value = items.slice(0, 12 + items.filter(item => item.subject).length)
  composeIndex.value = 0
}

async function applyCompose(item: ComposeHit) {
  const trigger = composeTrigger.value
  if (!trigger)
    return
  if (item.skill) {
    pickSkillFromPanel(item.skill)
    prompt.value = replaceComposerToken(prompt.value, trigger, '')
  }
  else if (item.subject) {
    if (!composerSubjects.value.some(row => row.id === item.subject?.id)) {
      if (composerSubjects.value.length >= 4) {
        notify(t('assets.subject.mentionLimit'))
        return
      }
      composerSubjects.value = [...composerSubjects.value, item.subject]
    }
    prompt.value = replaceComposerToken(prompt.value, trigger, '')
  }
  else if (item.kind === 'node') {
    const node = props.assist?.citedNode?.(item.title)
    if (node)
      addComposerNode(node)
    prompt.value = replaceComposerToken(prompt.value, trigger, '')
  }
  else {
    if (item.asset && (!await canvasSource.hold([item.asset.id]) || composeTrigger.value !== trigger)) return
    prompt.value = replaceComposerToken(prompt.value, trigger, item.insert)
    if (item.asset)
      addAssetAttachments([item.asset])
  }
  closeCompose()
  nextTick(() => inputRef.value?.focus())
}

function onPromptKey(event: KeyboardEvent) {
  if (event.isComposing)
    return
  if (composeMenu.value && (composeItems.value.length || event.key === 'Escape')) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const size = composeItems.value.length
      if (!size)
        return
      composeIndex.value = event.key === 'ArrowDown'
        ? (composeIndex.value + 1) % size
        : (composeIndex.value - 1 + size) % size
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeCompose()
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      const item = composeItems.value[composeIndex.value]
      if (item)
        applyCompose(item)
      return
    }
  }
  if (event.key === 'Tab' && !event.shiftKey && !composeMenu.value) {
    if (!prompt.value.trim() && skillExample.value) {
      event.preventDefault()
      prompt.value = skillExample.value
      nextTick(() => {
        selectExampleSlot(-1)
        fitEntryInput()
      })
      return
    }
    const caret = inputRef.value?.selectionStart ?? 0
    if (selectExampleSlot(caret)) {
      event.preventDefault()
      return
    }
  }
  if ((event.key === 'Backspace' || event.key === 'Delete') && !composeMenu.value && !prompt.value && (composerSubjects.value.length || composerNodes.value.length || activeSkills.value.length)) {
    event.preventDefault()
    if (composerSubjects.value.length)
      composerSubjects.value = composerSubjects.value.slice(0, -1)
    else if (composerNodes.value.length)
      composerNodes.value = composerNodes.value.slice(0, -1)
    else
      removeSkill(activeSkills.value[activeSkills.value.length - 1]!.id)
    return
  }
  if (event.key === 'Enter' && !event.shiftKey)
    onEnter(event)
}

const promptSlots = computed(() => parseSkillExample(prompt.value))
const promptMirror = computed(() => promptSlots.value.length ? skillExampleMirror(prompt.value) : '')
const skillTryBlocked = computed(() => Boolean((props.entry || props.skillDock) && skillExample.value && !prompt.value.trim()))

function onPromptClick() {
  onPromptInput()
  const el = inputRef.value
  if (!el || !promptSlots.value.length)
    return
  const slot = slotAtCaret(prompt.value, el.selectionStart ?? 0)
  if (slot)
    el.setSelectionRange(slot.innerStart, slot.innerEnd)
}

const inputPlaceholder = computed(() => {
  if (skillAuthoring.value)
    return t('studio.skillEditor.agentPlaceholder')
  if (props.practice)
    return t('canvas.practice.chatSendBlocked')
  if ((props.entry || props.skillDock) && skillExample.value && !prompt.value.trim())
    return t('skill.entry.example', { example: skillExample.value })
  if (props.skillDock && activeSkill.value && !skillExample.value)
    return t('skill.entry.ask')
  if (props.skillDock)
    return t('skill.entry.prompt')
  if (props.mobileAgent && !messages.value.length && !activeSkill.value)
    return t('canvas.chat.emptyHintStart')
  if (props.entry)
    return props.entryPlaceholder || t('canvas.chat.emptyHintStart')
  if (props.assist) {
    const key = 'canvas.chat.emptyHintMention'
    const hint = t(key)
    if (hint && hint !== key)
      return hint
  }
  return !agentAutoModel.value && displayModel.value ? t('canvas.chat.skill.freeHint') : t('canvas.chat.skill.agentHint')
})

function onEnter(event: KeyboardEvent) {
  if (event.shiftKey)
    return
  event.preventDefault()
  send()
}

function formatTime(ts: number) {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function saveChatModel() {
  try {
    const raw = localStorage.getItem(CANVAS_AGENT_SETTINGS_KEY)
    const prev = raw ? JSON.parse(raw) as Record<string, unknown> : {}
    localStorage.setItem(CANVAS_AGENT_SETTINGS_KEY, JSON.stringify({ ...prev, model: chatModel.value }))
  }
  catch {
    // 私密模式等情况下忽略
  }
}

function pickChatModel(model: string) {
  if (!model || model === chatModel.value)
    return
  chatModel.value = model
  saveChatModel()
  const found = textModels.value.find(item => item.model === model)
  if (found)
    notify(t('canvas.chat.model.switched', { name: shortModelName(found) }))
}

loadGenParams()

watch([genRatio, genSeconds, genResolution], saveGenParams)

function pickModel(item: GenerationModel) {
  const current = selectedTextModel.value
  if (!agentAutoModel.value && item.model === current) {
    enableAgentAuto()
    return
  }
  agentAutoModel.value = false
  writeStorage(AGENT_AUTO_MODEL_KEY, false)
  pickedModelId.value = item.model
  ensureModelIcon(item.model)
  if (item.type === 'text')
    pickChatModel(item.model)
  popover.value = null
}

/** 单位文案：积分单价按 second/image/call 三种口径展示 */
const UNIT_LABEL: Record<string, string> = { second: '秒', image: '张', call: '次' }

function priceHint(item: GenerationModel) {
  if (!item.priced)
    return t('未定价')
  return t('{n} 积分/{unit}', { n: effectiveUnitPrice(item, isMember.value), unit: t(UNIT_LABEL[item.unit] || '次') })
}

function promoOf(item: GenerationModel) {
  return item.priced ? modelPromoDisplay(item, isMember.value) : null
}

</script>

<template>
  <aside ref="rootEl" class="canvas-chat" :class="{ 'is-entry': entry, 'is-canvas-home': entry && !homeEntry, 'is-skill-dock': skillDock, 'is-open': entry && homeOpen, 'has-skill': entry && !!activeSkill, 'is-authoring': skillAuthoring }" @focusin="onHomeFocusIn" @focusout="onHomeFocusOut" @chat-assets="addAssetAttachments">
    <header
      v-if="!entry"
      class="canvas-chat__bar"
      :class="{ 'is-movable': windowMode === 'floating' }"
      :tabindex="windowMode === 'floating' ? 0 : undefined"
      :aria-label="windowMode === 'floating' ? t('canvas.chat.window.move') : undefined"
      @pointerdown="handleWindowGesture('move', $event)"
      @keydown.self.stop="handleWindowGesture('move', $event)"
    >
      <button
        type="button"
        class="canvas-chat__session canvas-chat__pop-trigger"
        :aria-expanded="popover === 'history'"
        :aria-label="currentTabTitle + ' · ' + t('历史')"
        :title="currentTabTitle"
        @click.stop="togglePopover('history')"
      >
        <span>{{ skillAuthoring ? t('studio.skillEditor.authoringTitle') : currentTabTitle }}</span>
        <UIcon name="i-lucide-chevron-down" class="size-3.5" />
      </button>
      <div class="canvas-chat__actions">
        <button type="button" :aria-label="t('canvas.chat.history.new')" @click="newChat">
          <UIcon name="i-lucide-circle-plus" class="size-4" />
          <span class="canvas-tip canvas-tip--down">{{ t('canvas.chat.history.new') }}</span>
        </button>
        <button type="button" :class="{ 'is-on': settingsOpen }" :aria-label="t('canvas.chat.settings.title')" @click="openSettings">
          <UIcon name="i-lucide-sliders-horizontal" class="size-4" />
          <span class="canvas-tip canvas-tip--down">{{ t('canvas.chat.settings.title') }}</span>
        </button>
        <button
          v-if="windowMode !== 'docked'"
          type="button"
          class="canvas-chat__desktop"
          :aria-label="windowMode === 'expanded' ? t('canvas.chat.window.restore') : t('canvas.chat.window.expand')"
          @click="changeWindow(windowMode === 'expanded' ? 'floating' : 'expanded')"
        >
          <UIcon :name="windowMode === 'expanded' ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'" class="size-4" />
          <span class="canvas-tip canvas-tip--down">{{ windowMode === 'expanded' ? t('canvas.chat.window.restore') : t('canvas.chat.window.expand') }}</span>
        </button>
        <button
          type="button"
          class="canvas-chat__desktop"
          :aria-label="windowMode === 'docked' ? t('canvas.chat.window.float') : t('canvas.chat.window.dock')"
          @click="changeWindow(windowMode === 'docked' ? 'floating' : 'docked')"
        >
          <UIcon v-if="windowMode === 'docked'" name="i-lucide-panels-top-left" class="size-4" />
          <UIcon v-else name="i-lucide-panel-left" class="size-4 rotate-180" />
          <span class="canvas-tip canvas-tip--down">{{ windowMode === 'docked' ? t('canvas.chat.window.float') : t('canvas.chat.window.dock') }}</span>
        </button>
        <button v-if="mobileAgent" type="button" class="canvas-chat__back" @click="changeWindow('minimize')">
          <UIcon name="i-lucide-workflow" class="size-4" />
          {{ t('canvas.timeline.back') }}
        </button>
        <button v-else type="button" :aria-label="t('canvas.chat.history.collapse')" @click="changeWindow('minimize')">
          <UIcon name="i-lucide-minus" class="size-4" />
          <span class="canvas-tip canvas-tip--end">{{ t('canvas.chat.history.collapse') }}</span>
        </button>
      </div>
      <div v-if="popover === 'history'" class="canvas-chat__pop canvas-chat__pop--top" role="region" :aria-label="t('canvas.chat.history.title')">
        <div class="canvas-chat__pop-head">
          <UIcon name="i-lucide-history" class="size-4" />
          <strong>{{ t('canvas.chat.history.title') }}</strong>
          <button v-if="sessions.length" type="button" :disabled="historyBusy" @click="clearSessions">{{ t('清空') }}</button>
        </div>
        <div v-if="sessionId || chatTabs.length > 1" class="canvas-chat__tab-list">
          <div v-for="tab in chatTabs" :key="tab.id || 'draft'" class="canvas-chat__tab" :class="{ 'is-on': tab.id === sessionId }">
            <button type="button" :title="tab.title" :aria-current="tab.id === sessionId" @click="openTab(tab.id)">{{ tab.title }}</button>
            <button type="button" class="canvas-chat__tab-x" :aria-label="t('关闭') + ' ' + tab.title" @click="closeTab(tab.id)">
              <UIcon name="i-lucide-x" class="size-3" />
            </button>
          </div>
        </div>
        <p v-if="!sessions.length" class="canvas-chat__pop-empty">
          <UIcon name="i-lucide-message-circle" class="size-6" />
          {{ t('canvas.chat.history.empty') }}
        </p>
        <ul v-else class="canvas-chat__pop-list">
          <li v-for="item in sessions" :key="item.id" :class="{ 'is-on': String(item.id) === String(sessionId) }">
            <button type="button" class="canvas-chat__pop-main" :title="tabTitle(item.title) || item.title" :aria-current="String(item.id) === String(sessionId)" @click.stop="openSession(item)">
              <UIcon :name="String(item.id) === String(sessionId) ? 'i-lucide-check' : 'i-lucide-message-square'" class="size-4" />
              <span>{{ tabTitle(item.title) || item.title }}</span>
              <small>{{ formatTime(item.updatedAt) }} · {{ t('canvas.chat.history.count', { n: item.messageCount ?? item.messages.length }) }}</small>
            </button>
            <button type="button" class="canvas-chat__pop-del" :disabled="historyBusy" :aria-label="t('删除') + ' ' + item.title" @click.stop="removeSession(item)">
              <UIcon name="i-lucide-trash-2" class="size-3.5" />
            </button>
          </li>
        </ul>
      </div>

    </header>

    <div ref="bodyRef" class="canvas-chat__body" :inert="practice || undefined">
      <p v-if="skillAuthoring" class="canvas-chat__author-banner">{{ t('studio.skillEditor.authorHint') }}</p>
      <div v-if="!entry && !messages.length" class="canvas-chat__hello">
        <div class="canvas-chat__orb" aria-hidden="true">
          <CanvasAtlasMark />
        </div>
        <h2 v-if="holdingEntry" role="status">{{ t('发送中…') }}</h2>
        <h2 v-else>{{ t('canvas.chat.window.title') }}</h2>
        <div v-if="!holdingEntry" class="canvas-chat__ideas">
          <button v-for="idea in starterIdeas" :key="idea.icon" type="button" @click="fillIdea(idea.text)">
            <UIcon :name="idea.icon" class="size-4" />
            <span>{{ idea.text }}</span>
            <UIcon name="i-lucide-arrow-right" class="size-4" />
          </button>
        </div>
      </div>
      <div v-else-if="!entry" class="canvas-chat__msgs">
        <div
          v-for="item in messages"
          :key="item.id"
          class="canvas-chat__turn"
          :data-chat-task="item.taskId"
          :class="[item.role, { 'is-crew': !!item.card }]"
        >
          <div
            class="canvas-chat__msg"
            :class="[item.role, { 'is-pending': item.pending, 'is-error': item.error, 'is-crew': !!item.card }]"
          >
            <template v-if="item.pending">
              <button
                type="button"
                class="canvas-chat__fold canvas-chat__fold--live"
                :aria-expanded="item.traceOpen !== false && !!item.trace?.length"
                :aria-label="t('canvas.chat.msg.thinking')"
                @click="item.trace?.length && (item.traceOpen = item.traceOpen === false)"
              >
                <span class="canvas-chat__spin" aria-hidden="true" />
                <span class="canvas-chat__shimmer">{{ t('canvas.chat.msg.thinking') }}</span>
                <svg v-if="item.trace?.length" class="canvas-chat__fold-chevron" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M12.9 7.9a.62.62 0 1 1 .88.88l-2.45 2.44c-.74.74-1.92.74-2.66 0L6.22 8.78a.62.62 0 1 1 .89-.89l2.45 2.45c.24.24.64.24.88 0z" fill="currentColor" />
                </svg>
              </button>
              <div
                v-if="item.traceOpen !== false && item.trace?.length"
                :ref="bindLiveTrace"
                class="canvas-chat__trace canvas-chat__trace--live"
              >
                <p v-for="(line, ti) in item.trace" :key="ti">{{ line }}</p>
              </div>
            </template>
            <template v-else>
              <button
                v-if="item.role === 'assistant' && !item.card && !item.error && item.trace?.length"
                type="button"
                class="canvas-chat__fold canvas-chat__fold--think"
                :class="{ 'is-open': item.traceOpen }"
                :aria-expanded="!!item.traceOpen"
                @click="item.traceOpen = !item.traceOpen"
              >
                <svg class="canvas-chat__ico" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M12.33 4.95a1.9 1.9 0 0 0-1.69-1.88l-.35-.04-.08-.34a2.24 2.24 0 0 0-3.04-1.51v2.15C7.17 4.25 7.9 5 8.83 5a.5.5 0 1 1 0 1q-.96-.02-1.66-.59v6.62q.54.3 1.21.3c1.18 0 2.17-.79 2.48-1.87l.07-.23.22-.1a1.9 1.9 0 0 0 .61-3.1l-.36-.36.36-.36c.36-.35.57-.83.57-1.36M1 4.95c0 .53.22 1.01.57 1.36l.36.36-.36.35a1.9 1.9 0 0 0 .6 3.12l.23.09.07.23a2.58 2.58 0 0 0 3.7 1.57V10c0-.92-.75-1.67-1.67-1.67a.5.5 0 1 1 0-1q.96.02 1.67.59V1.18a2.23 2.23 0 0 0-3.05 1.51l-.08.34-.35.04c-.95.1-1.69.9-1.69 1.88m12.33 0c0 .64-.2 1.24-.56 1.72a2.88 2.88 0 0 1-1.02 4.29 3.58 3.58 0 0 1-5.08 1.94 3.57 3.57 0 0 1-5.09-1.94 2.9 2.9 0 0 1-1.02-4.3 2.9 2.9 0 0 1 1.7-4.53A3.24 3.24 0 0 1 6.65.3a3.23 3.23 0 0 1 4.42 1.82 2.9 2.9 0 0 1 2.25 2.82" fill="currentColor" transform="translate(1.335 1.335)" />
                </svg>
                <span>{{ t('canvas.chat.thinking') }}</span>
                <svg class="canvas-chat__fold-chevron" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M12.9 7.9a.62.62 0 1 1 .88.88l-2.45 2.44c-.74.74-1.92.74-2.66 0L6.22 8.78a.62.62 0 1 1 .89-.89l2.45 2.45c.24.24.64.24.88 0z" fill="currentColor" />
                </svg>
              </button>
              <div v-if="item.traceOpen && item.trace?.length" class="canvas-chat__trace">
                <p v-for="(line, ti) in item.trace" :key="ti">{{ line }}</p>
              </div>
              <div v-if="item.role === 'user' && (item.images?.length || item.clips?.length)" class="canvas-chat__sent-shots">
                <figure v-for="(image, index) in item.images" :key="`${image.assetId}-${index}`">
                  <img :src="image.url" :alt="sentShotCaption(image.role) || image.name">
                  <figcaption v-if="sentShotCaption(image.role)">{{ sentShotCaption(image.role) }}</figcaption>
                </figure>
                <figure v-for="(clip, index) in item.clips" :key="`clip-${clip.assetId}-${index}`" class="is-video">
                  <video :src="clip.url" :poster="clip.cover || undefined" muted playsinline preload="metadata" />
                  <figcaption>{{ t('canvas.chat.sentShot.video') }}</figcaption>
                </figure>
              </div>
              <div v-if="item.role === 'user' && item.mentions?.length" class="canvas-chat__mentions">
                <button
                  v-for="mention in item.mentions"
                  :key="`${mention.kind}-${mention.id}`"
                  type="button"
                  class="canvas-chat__skill-chip"
                  :class="{ 'is-node': mention.kind === 'node' }"
                  @click="mention.kind === 'node' && locateMention(mention.id)"
                >
                  <UIcon v-if="mention.media === 'text' || mention.media === 'audio'" :name="mention.media === 'text' ? 'i-lucide-file-text' : ATTACH_ICON.audio" class="size-3.5" />
                  <video v-else-if="mention.cover && isVideoCover(mention.cover, mention.media)" :src="mention.cover" muted playsinline preload="metadata" />
                  <img v-else-if="mention.cover" :src="mention.cover" alt="">
                  <UIcon v-else name="i-lucide-clapperboard" class="size-3.5" />
                  <span>{{ mention.title }}</span>
                  <span v-if="mention.kind === 'node'" class="canvas-chat__locate-tip">{{ t('canvas.chat.skill.locateNode', { name: mention.title }) }}</span>
                  <span v-if="mention.kind === 'node' && mention.cover && mention.media !== 'text' && mention.media !== 'audio'" class="canvas-chat__node-preview">
                    <video v-if="isVideoCover(mention.cover, mention.media)" :src="mention.cover" muted playsinline preload="metadata" />
                    <img v-else :src="mention.cover" alt="">
                  </span>
                </button>
              </div>
              <div v-if="item.thumb && !item.pending" class="canvas-chat__pick">
                <img :src="resolveMediaUrl(item.thumb)" alt="">
                <span>{{ withoutStylePrefix(item.text) }}</span>
              </div>
              <p v-else-if="item.card && item.text && !item.error" class="canvas-crew__lead">{{ item.text }}</p>
              <ClientOnly v-else-if="!item.error && item.text && item.text.trim() !== item.ask?.question?.trim()">
                <v-md-preview
                  class="canvas-chat__md"
                  :text="item.role === 'user' ? withoutStylePrefix(item.text) : item.text"
                />
                <template #fallback>
                  <div class="canvas-chat__plain">{{ item.role === 'user' ? withoutStylePrefix(item.text) : item.text }}</div>
                </template>
              </ClientOnly>
              <div v-else-if="item.error" class="canvas-chat__plain">{{ item.text }}</div>
              <p v-if="item.skillDraft && !item.pending" class="canvas-chat__skill-note">{{ t('studio.skillEditor.draftUpdated') }}</p>
              <article v-if="item.skillDraft && !item.pending" class="canvas-chat__skill-card">
                <div class="canvas-chat__skill-card-head">
                  <span class="canvas-chat__skill-card-icon" aria-hidden="true">
                    <UIcon name="i-lucide-file-text" class="size-5" />
                  </span>
                  <div class="canvas-chat__skill-card-copy">
                    <div class="canvas-chat__skill-card-title">
                      <strong>{{ item.skillDraft.title }}</strong>
                      <em>{{ t('studio.skillEditor.draftBadge') }}</em>
                    </div>
                    <p>{{ item.skillDraft.description || item.skillDraft.scene }}</p>
                  </div>
                </div>
                <div class="canvas-chat__skill-card-actions">
                  <button type="button" :disabled="busy || skillAuthorSaving" @click="finishSkillAuthoring(item.skillDraft)">
                    <UIcon name="i-lucide-pencil" class="size-3.5" />
                    {{ t('studio.skillEditor.cardEdit') }}
                  </button>
                  <button type="button" :disabled="busy || skillAuthorSaving" @click="saveSkillAuthorCard(false, item.skillDraft)">
                    {{ t('studio.skillEditor.cardSave') }}
                  </button>
                  <button type="button" :disabled="busy || skillAuthorSaving" @click="saveSkillAuthorCard(true, item.skillDraft)">
                    {{ t('studio.skillEditor.cardAttach') }}
                  </button>
                </div>
              </article>
            </template>
            <button
              v-if="item.error && item.textRun && item === messages.at(-1)"
              type="button"
              class="canvas-chat__ask-go"
              :disabled="busy || practice"
              @click="resumeTextReply"
            >
              {{ t('canvas.chat.plan.reloadReply') }}
            </button>
            <button
              v-if="!skillAuthoring && !item.pending && !item.draft && item.planState === 'ready' && item.plan?.changes.length && item.plan.validate?.ok !== false && assist"
              type="button"
              class="canvas-chat__ask-go"
              :disabled="busy || practice || messages.indexOf(item) < contextStart"
              @click="applyPlan(item, generationOnly(item))"
            >
              {{ t(generationOnly(item) ? 'canvas.chat.production.confirmRun' : 'canvas.chat.plan.apply') }}
            </button>
            <AgentProduction
              v-if="!skillAuthoring && !item.pending && (item.direction || item.production?.length)"
              :read="assist?.production?.read"
              :direction="item.direction"
              :steps="item.production || []"
              :audio-sources="assist?.production?.audioSources"
              :film-id="item.filmNodeId"
              :film-note="item.filmNote"
              :running="producing === item.id"
              :disabled="busy || practice || !assist || messages.indexOf(item) < contextStart"
              @run="(action, fix, target, music) => startProduction(item, action, fix, target, music)"
              @stop="stopProduction"
              @locate="locateMention"
            />
            <AgentDraftCard
              v-if="!skillAuthoring && item.draft && item.planState === 'ready' && !item.pending"
              :draft="item.draft"
              :changes="item.plan?.changes || []"
              :models="models"
              :estimate="assist?.production?.estimate"
              :review-price="draftReviewPrice"
              :disabled="busy || practice || !assist || messages.indexOf(item) < contextStart"
              @save="persistSession"
              @apply="acceptDraft(item, $event)"
            />
            <AgentQuestions
              v-if="item.ask && !item.ask.locked && item.group && !item.pending"
              :ask="item.ask"
              :group="item.group"
              :disabled="busy || practice || attachments.some(file => file.pending) || messages.indexOf(item) < contextStart"
              @save="persistSession"
              @skip="skipAgentAsk(item)"
              @submit="send($event, item.subjects)"
            />
            <div v-else-if="item.ask && !item.pending" class="canvas-chat__ask">
              <div v-if="!item.ask.locked" class="canvas-chat__live" role="status" :aria-label="t('canvas.chat.asking')">
                <svg class="canvas-chat__ico" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M15.2 2.5c1.73 0 3.13 1.4 3.13 3.13v7.5c0 1.72-1.4 3.12-3.12 3.12h-2.4a.2.2 0 0 0-.13.05l-1.75 1.45c-.54.45-1.33.44-1.86 0L7.34 16.3a.2.2 0 0 0-.13-.05H4.79a3.1 3.1 0 0 1-3.12-3.12v-7.5c0-1.73 1.4-3.13 3.12-3.13zM4.8 3.75c-1.04 0-1.88.84-1.88 1.88v7.5c0 1.03.84 1.87 1.87 1.87h2.42q.52 0 .94.34l1.72 1.44a.2.2 0 0 0 .26 0l1.75-1.44c.26-.22.6-.34.93-.34h2.4c1.03 0 1.87-.84 1.87-1.87v-7.5c0-1.04-.84-1.88-1.87-1.88zM10 12.5a.83.83 0 1 1 0 1.67.83.83 0 0 1 0-1.67m.27-6.73c.54.03 1.09.21 1.52.58.43.38.71.93.71 1.6 0 1.02-.72 1.6-1.15 1.98-.49.42-.72.68-.72 1.11a.63.63 0 0 1-1.25 0c0-1.06.7-1.66 1.14-2.05.52-.45.73-.67.73-1.04q-.02-.44-.28-.65a1.3 1.3 0 0 0-.77-.28c-.66-.04-1.28.29-1.48.89a.63.63 0 0 1-1.19-.4c.43-1.28 1.68-1.8 2.74-1.74" fill="currentColor" />
                </svg>
                <span class="canvas-chat__shimmer">{{ t('canvas.chat.asking') }}</span>
              </div>
              <button
                v-else
                type="button"
                class="canvas-chat__fold canvas-chat__fold--ask"
                :class="{ 'is-open': item.ask.open !== false }"
                :aria-expanded="item.ask.open !== false"
                @click="item.ask.open = item.ask.open === false"
              >
                <svg class="canvas-chat__ico" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M15.2 2.5c1.73 0 3.13 1.4 3.13 3.13v7.5c0 1.72-1.4 3.12-3.12 3.12h-2.4a.2.2 0 0 0-.13.05l-1.75 1.45c-.54.45-1.33.44-1.86 0L7.34 16.3a.2.2 0 0 0-.13-.05H4.79a3.1 3.1 0 0 1-3.12-3.12v-7.5c0-1.73 1.4-3.13 3.12-3.13zM4.8 3.75c-1.04 0-1.88.84-1.88 1.88v7.5c0 1.03.84 1.87 1.87 1.87h2.42q.52 0 .94.34l1.72 1.44a.2.2 0 0 0 .26 0l1.75-1.44c.26-.22.6-.34.93-.34h2.4c1.03 0 1.87-.84 1.87-1.87v-7.5c0-1.04-.84-1.88-1.87-1.88zM10 12.5a.83.83 0 1 1 0 1.67.83.83 0 0 1 0-1.67m.27-6.73c.54.03 1.09.21 1.52.58.43.38.71.93.71 1.6 0 1.02-.72 1.6-1.15 1.98-.49.42-.72.68-.72 1.11a.63.63 0 0 1-1.25 0c0-1.06.7-1.66 1.14-2.05.52-.45.73-.67.73-1.04q-.02-.44-.28-.65a1.3 1.3 0 0 0-.77-.28c-.66-.04-1.28.29-1.48.89a.63.63 0 0 1-1.19-.4c.43-1.28 1.68-1.8 2.74-1.74" fill="currentColor" />
                </svg>
                <span>{{ t('canvas.chat.asked') }}</span>
                <svg class="canvas-chat__fold-chevron" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M12.9 7.9a.62.62 0 1 1 .88.88l-2.45 2.44c-.74.74-1.92.74-2.66 0L6.22 8.78a.62.62 0 1 1 .89-.89l2.45 2.45c.24.24.64.24.88 0z" fill="currentColor" />
                </svg>
              </button>
              <div v-if="item.ask.locked ? item.ask.open !== false : true" class="canvas-chat__ask-box" :class="{ 'is-card': !item.ask.locked }">
                <template v-if="item.ask.locked">
                  <p class="canvas-chat__ask-q">{{ item.ask.question }}</p>
                  <p class="canvas-chat__ask-a">{{ agentAskAnswer(item) || t('canvas.chat.ignore') }}</p>
                </template>
                <template v-else>
                  <div class="canvas-chat__ask-head">
                    <p>{{ item.ask.question }}</p>
                  </div>
                  <div v-if="item.ask.kind" class="agent-media">
                    <div v-if="attachments.some(file => file.kind === item.ask?.kind)" class="agent-media__files">
                      <div v-for="file in attachments.filter(file => file.kind === item.ask?.kind)" :key="file.key" class="agent-media__row">
                        <UIcon v-if="file.pending" name="i-lucide-loader-circle" class="size-4 animate-spin" />
                        <button v-else type="button" :aria-label="t('放大查看')" @click="openAttachPreview(file)">
                          <img v-if="file.kind === 'image'" :src="file.url" :alt="file.name">
                          <video v-else :src="file.src" muted playsinline preload="metadata" />
                        </button>
                        <span class="truncate">{{ file.pending ? t('上传中…') : file.name }}</span>
                        <button type="button" :aria-label="t('移除')" class="ml-auto p-1" @click="removeAttachment(file.key)">
                          <UIcon name="i-lucide-x" class="size-4" />
                        </button>
                      </div>
                    </div>
                    <button type="button" class="agent-media__upload" :disabled="busy || practice" @click="pickAttachFile(item.ask.kind)">
                      <UIcon :name="item.ask.kind === 'image' ? 'i-lucide-image-plus' : 'i-lucide-video'" class="size-5" />
                      {{ t(item.ask.kind === 'image' ? 'canvas.chat.requestImage' : 'canvas.chat.requestVideo') }}
                    </button>
                    <div class="agent-media__sources">
                      <button type="button" :disabled="busy || practice" @click="emit('pickAsset', false, item.ask.kind)">
                        <UIcon name="i-lucide-folder-open" class="size-4 shrink-0" />{{ t('从资产库选择') }}
                      </button>
                      <button type="button" :disabled="busy || practice" @click="boardKind = item.ask.kind">
                        <UIcon name="i-lucide-layout-grid" class="size-4 shrink-0" />{{ t('从画布选择') }}
                      </button>
                    </div>
                  </div>
                  <div v-else class="canvas-chat__ask-list">
                    <button
                      v-for="(choice, ci) in item.ask.options"
                      :key="choice"
                      type="button"
                      class="canvas-chat__ask-opt"
                      :class="{ 'is-on': item.ask.chosen === ci }"
                      :aria-pressed="item.ask.chosen === ci"
                      :disabled="busy"
                      @click="pickAgentLine(item, ci)"
                    >
                      <i :class="{ 'is-on': item.ask.chosen === ci }">{{ agentAskLetter(ci) }}</i>
                      <span>{{ choice }}</span>
                    </button>
                    <div
                      class="canvas-chat__ask-opt canvas-chat__ask-free"
                      :class="{ 'is-on': item.ask.chosen === item.ask.options.length }"
                    >
                      <i :class="{ 'is-on': item.ask.chosen === item.ask.options.length }">{{ agentAskLetter(item.ask.options.length) }}</i>
                      <input
                        :value="item.ask.note"
                        class="canvas-chat__ask-free-input"
                        :placeholder="t('canvas.chat.askOtherPlaceholder')"
                        :disabled="busy"
                        @focus="pickAgentLine(item, item.ask.options.length)"
                        @input="writeAgentNote(item, $event)"
                        @keydown.enter.prevent="submitAgentAsk(item)"
                      >
                    </div>
                  </div>
                  <div class="canvas-chat__ask-foot">
                    <button type="button" class="canvas-chat__ask-skip" :disabled="busy || !!attachments.length" @click="skipAgentAsk(item)">
                      {{ t('canvas.chat.ignore') }}
                    </button>
                    <button type="button" class="canvas-chat__ask-go" :disabled="busy || practice || attachments.some(file => file.pending) || (item.ask.kind ? !attachments.some(file => file.kind === item.ask?.kind && file.assetId) : !agentAskAnswer(item))" @click="submitAgentAsk(item)">
                      {{ skillAuthoring ? t('studio.skillEditor.askSubmit') : t('继续') }}
                    </button>
                  </div>
                </template>
              </div>
            </div>
            <div
              v-if="item.card?.kind === 'ask' || item.card?.kind === 'voice' || item.card?.kind === 'generate' || item.card?.kind === 'video' || item.card?.kind === 'compose'"
              class="canvas-brief"
              :class="`canvas-brief--${item.card.kind}`"
            >
              <div class="canvas-brief__ask-head">
                <p class="canvas-brief__ask">{{ currentAsk(item.card).ask }}</p>
                <span v-if="item.card.questions.length > 1" class="canvas-brief__page">
                  {{ (item.card.step || 0) + 1 }}/{{ item.card.questions.length }}
                </span>
              </div>
              <ul v-if="item.card.kind === 'voice' && item.card.voices.length" class="canvas-brief__cast">
                <li v-for="voice in item.card.voices" :key="voice.name">
                  <strong>{{ voice.name }}</strong> {{ t('canvas.chat.brief.voiceShots', { shots: voice.shots.join('、') }) }}
                </li>
              </ul>
              <div v-if="specChipsOf(item).length" class="canvas-brief__chips">
                <span v-for="chip in specChipsOf(item)" :key="chip" class="canvas-brief__chip">{{ chip }}</span>
              </div>
              <ul v-if="item.card.kind === 'generate'" class="canvas-brief__cast">
                <li v-if="item.card.counts.characters">{{ t('canvas.chat.brief.countCharacters', { n: item.card.counts.characters }) }}</li>
                <li v-if="item.card.counts.scenes">{{ t('canvas.chat.brief.countScenes', { n: item.card.counts.scenes }) }}</li>
                <li v-if="item.card.counts.props">{{ t('canvas.chat.brief.countProps', { n: item.card.counts.props }) }}</li>
                <li v-if="item.card.counts.shots">{{ t('canvas.chat.brief.countShots', { n: item.card.counts.shots }) }}</li>
                <li v-if="item.card.counts.voices">{{ t('canvas.chat.brief.countVoices', { n: item.card.counts.voices }) }}</li>
                <li v-if="item.card.counts.points">{{ t('canvas.chat.brief.countPoints', { n: item.card.counts.points }) }}</li>
              </ul>
              <div v-if="item.card.kind === 'generate' && !item.card.locked" class="canvas-brief__models">
                <p class="canvas-brief__model-hint">{{ t('canvas.chat.brief.pickModelHint') }}</p>
                <label v-if="briefNeedsImage(item.card.counts)" class="canvas-brief__model">
                  <span>{{ t('canvas.chat.brief.pickImageModel') }}</span>
                  <StudioSelect
                    :model-value="item.card.models?.image || ''"
                    :options="briefModelOptions('image')"
                    :sr-label="t('canvas.chat.brief.pickImageModel')"
                    :disabled="busy || !briefCatalog('image').length"
                    size="compact"
                    placement="auto"
                    @update:model-value="onBriefModelPick(item.card, 'image', $event)"
                  />
                </label>
                <label v-if="item.card.counts.voices" class="canvas-brief__model">
                  <span>{{ t('canvas.chat.brief.pickAudioModel') }}</span>
                  <StudioSelect
                    :model-value="item.card.models?.audio || ''"
                    :options="briefModelOptions('audio', true)"
                    :sr-label="t('canvas.chat.brief.pickAudioModel')"
                    :disabled="busy"
                    size="compact"
                    placement="auto"
                    @update:model-value="onBriefModelPick(item.card, 'audio', $event)"
                  />
                </label>
                <label v-if="item.card.models?.video || (briefWantsFilm(currentBriefPath()) && item.card.counts.shots)" class="canvas-brief__model">
                  <span>{{ t('canvas.chat.brief.pickVideoModel') }}</span>
                  <StudioSelect
                    :model-value="item.card.models?.video || ''"
                    :options="briefModelOptions('video')"
                    :sr-label="t('canvas.chat.brief.pickVideoModel')"
                    :disabled="busy || !briefCatalog('video').length"
                    size="compact"
                    placement="auto"
                    @update:model-value="onBriefModelPick(item.card, 'video', $event)"
                  />
                </label>
              </div>
              <div v-if="item.card.kind === 'video' && !item.card.locked" class="canvas-brief__models">
                <p class="canvas-brief__model-hint">{{ t('canvas.chat.brief.pickVideoHint') }}</p>
                <label class="canvas-brief__model">
                  <span>{{ t('canvas.chat.brief.pickVideoModel') }}</span>
                  <StudioSelect
                    :model-value="item.card.models?.video || ''"
                    :options="briefModelOptions('video')"
                    :sr-label="t('canvas.chat.brief.pickVideoModel')"
                    :disabled="busy || !briefCatalog('video').length"
                    size="compact"
                    placement="auto"
                    @update:model-value="onBriefModelPick(item.card, 'video', $event)"
                  />
                </label>
              </div>
              <details v-if="item.card.kind === 'generate' && briefPromptLinesOf(item).length" class="canvas-brief__prompts">
                <summary>{{ t('canvas.chat.brief.viewPrompts') }}</summary>
                <ul>
                  <li v-for="row in briefPromptLinesOf(item)" :key="row.name">
                    <strong>{{ row.name }}</strong> {{ row.prompt }}
                  </li>
                </ul>
              </details>
              <label v-if="item.card.kind === 'generate' && !item.card.locked" class="canvas-brief__auto">
                <input v-model="briefAuto" type="checkbox">
                <span>{{ t('canvas.chat.brief.autoGenerate') }}</span>
              </label>
              <template v-if="item.card.locked">
                <p
                  v-for="(question, qi) in item.card.questions"
                  :key="qi"
                  class="canvas-brief__pick"
                >
                  {{ askChosenText(question) }}
                </p>
                <p v-if="item.card.kind === 'voice' && item.card.placed" class="canvas-brief__note">{{ t('canvas.chat.brief.placedVoices') }}</p>
              </template>
              <template v-else>
                <div class="canvas-brief__choices">
                  <button
                    v-for="(choice, ci) in askChoices(currentAsk(item.card))"
                    :key="ci"
                    type="button"
                    class="canvas-brief__choice"
                    :class="{
                      'is-on': currentAsk(item.card).chosen === ci,
                      'is-other': ci === currentAsk(item.card).options.length,
                    }"
                    :disabled="busy"
                    @click="selectAskOption(item.card, ci)"
                  >
                    <i>{{ ci + 1 }}</i>
                    <span>{{ choice }}</span>
                  </button>
                </div>
                <textarea
                  v-if="showAskNote(item.card)"
                  :value="currentAsk(item.card).note || ''"
                  class="canvas-brief__note-box"
                  :placeholder="(item.card.kind === 'voice' || item.card.kind === 'video') && currentAsk(item.card).chosen === 2 ? t(item.card.kind === 'video' ? 'canvas.chat.brief.optVideoSome' : 'canvas.chat.brief.voiceSomeHint') : t('canvas.chat.brief.otherHint')"
                  rows="2"
                  @input="writeAskNote(item.card, $event)"
                />
                <div class="canvas-brief__ops">
                  <button type="button" class="canvas-brief__skip" :disabled="busy" @click="skipBriefAsk(item)">
                    {{ t('canvas.chat.brief.skip') }}
                  </button>
                  <button
                    type="button"
                    class="canvas-crew__go"
                    :disabled="busy || !canSubmitAsk(item.card)"
                    @click="submitBriefAsk(item)"
                  >
                    {{ t((item.card.step || 0) < item.card.questions.length - 1 ? 'canvas.chat.brief.keep' : 'canvas.chat.brief.submit') }}
                  </button>
                </div>
              </template>
            </div>
            <div v-else-if="isDocCard(item.card)" class="canvas-brief">
              <details v-if="item.card.thinking" class="canvas-brief__think">
                <summary>{{ t('canvas.chat.brief.thinking') }}</summary>
                <p>{{ item.card.thinking }}</p>
              </details>
              <ul v-if="item.card.characters?.length" class="canvas-brief__cast">
                <li v-for="person in item.card.characters" :key="person.name">
                  <strong>{{ person.name }}</strong> {{ person.look }}
                </li>
              </ul>
              <ul v-if="item.card.scenes?.length" class="canvas-brief__cast">
                <li v-for="scene in item.card.scenes" :key="scene.name">
                  <strong>{{ scene.name }}</strong> {{ scene.look }}
                </li>
              </ul>
              <ul v-if="item.card.props?.length" class="canvas-brief__cast">
                <li v-for="itemProp in item.card.props" :key="itemProp.name">
                  <strong>{{ itemProp.name }}</strong> {{ itemProp.look }}
                </li>
              </ul>
              <ul v-if="item.card.shots?.length" class="canvas-brief__cast">
                <li v-for="shot in item.card.shots" :key="shot.no">
                  <strong>{{ t('canvas.chat.brief.shotName', { n: shot.no }) }}</strong> {{ t('canvas.chat.brief.shotSeconds', { n: shot.seconds }) }} {{ shot.picture }}
                </li>
              </ul>
              <pre v-if="item.card.body" class="canvas-brief__doc">{{ item.card.body }}</pre>
              <div
                v-if="item.card.placed && (item.card.characters?.length || item.card.scenes?.length || item.card.props?.length || item.card.shots?.length || item.card.body)"
                class="canvas-brief__notes"
              >
                <p v-if="item.card.characters?.length" class="canvas-brief__note">{{ t('canvas.chat.brief.placedCharacters') }}</p>
                <p v-if="item.card.scenes?.length" class="canvas-brief__note">{{ t('canvas.chat.brief.placedScenes') }}</p>
                <p v-if="item.card.props?.length" class="canvas-brief__note">{{ t('canvas.chat.brief.placedProps') }}</p>
                <p v-if="item.card.shots?.length" class="canvas-brief__note">{{ t('canvas.chat.brief.placedShots') }}</p>
                <p v-if="item.card.body" class="canvas-brief__note">{{ t('canvas.chat.brief.placed') }}</p>
              </div>
              <button
                v-if="!item.card.locked && item.card.kind !== 'board'"
                type="button"
                class="canvas-crew__go"
                :disabled="busy"
                @click="confirmBriefDoc(item)"
              >
                {{ t('canvas.chat.brief.next') }}
              </button>
            </div>
            <div v-else-if="item.card?.kind === 'media-confirm'" class="canvas-brief canvas-brief--media-confirm">
              <p class="canvas-brief__ask">{{ t('canvas.chat.media.confirmTitle') }}</p>
              <p v-if="!item.card.locked" class="canvas-brief__model-hint">{{ t('canvas.chat.media.confirmHint') }}</p>
              <div v-if="item.card.refs?.length" class="canvas-brief__refs">
                <img
                  v-for="(ref, ri) in item.card.refs"
                  :key="`${ref.url}-${ri}`"
                  :src="resolveMediaUrl(ref.url)"
                  :alt="ref.name || ''"
                >
              </div>
              <template v-if="item.card.locked">
                <p class="canvas-brief__pick">{{ mediaKindLabel(item.card.mediaType) }} · {{ modelDisplayNameOf(item.card.model) }}</p>
                <p v-if="item.card.skipped" class="canvas-brief__note">{{ t('canvas.chat.media.skipped') }}</p>
                <p v-else-if="item.card.points" class="canvas-brief__note">{{ t('canvas.chat.brief.countPoints', { n: item.card.points }) }}</p>
              </template>
              <div v-else class="canvas-brief__models">
                <label class="canvas-brief__model">
                  <span>{{ t('canvas.chat.media.type') }}</span>
                  <StudioSelect
                    :model-value="item.card.mediaType"
                    :options="chatMediaTypeOptions()"
                    :sr-label="t('canvas.chat.media.type')"
                    :disabled="busy"
                    size="compact"
                    placement="auto"
                    @update:model-value="onChatMediaTypePick(item.card, $event)"
                  />
                </label>
                <label class="canvas-brief__model">
                  <span>{{ item.card.mediaType === 'video' ? t('canvas.chat.brief.pickVideoModel') : item.card.mediaType === 'audio' ? t('canvas.chat.brief.pickAudioModel') : t('canvas.chat.brief.pickImageModel') }}</span>
                  <StudioSelect
                    :model-value="item.card.model || ''"
                    :options="chatMediaModelOptions(item.card.mediaType)"
                    :sr-label="item.card.mediaType === 'video' ? t('canvas.chat.brief.pickVideoModel') : item.card.mediaType === 'audio' ? t('canvas.chat.brief.pickAudioModel') : t('canvas.chat.brief.pickImageModel')"
                    :disabled="busy || !briefCatalog(item.card.mediaType).length"
                    size="compact"
                    placement="auto"
                    @update:model-value="onChatMediaModelPick(item.card, $event)"
                  />
                </label>
                <label v-if="item.card.mediaType !== 'audio'" class="canvas-brief__model">
                  <span>{{ t('canvas.chat.media.ratio') }}</span>
                  <StudioSelect
                    :model-value="item.card.ratio || ''"
                    :options="chatMediaRatioOptions(item.card.ratio)"
                    :sr-label="t('canvas.chat.media.ratio')"
                    :disabled="busy"
                    size="compact"
                    placement="auto"
                    @update:model-value="onChatMediaRatioPick(item.card, $event)"
                  />
                </label>
                <label v-if="item.card.mediaType === 'video'" class="canvas-brief__model">
                  <span>{{ t('canvas.chat.media.seconds') }}</span>
                  <input
                    type="number"
                    min="1"
                    max="15"
                    :value="item.card.seconds || 5"
                    :disabled="busy"
                    @wheel="holdNumberWheel"
                    @change="onChatMediaField(item.card, 'seconds', $event)"
                  >
                </label>
                <label class="canvas-brief__model">
                  <span>{{ t('canvas.chat.media.prompt') }}</span>
                  <textarea
                    class="canvas-brief__note-box"
                    rows="3"
                    :value="item.card.prompt"
                    :disabled="busy"
                    @input="onChatMediaField(item.card, 'prompt', $event)"
                  />
                </label>
                <p v-if="item.card.points" class="canvas-brief__quote">{{ t('canvas.chat.brief.countPoints', { n: item.card.points }) }}</p>
                <div class="canvas-brief__ops">
                  <button type="button" class="canvas-brief__skip" :disabled="busy" @click="skipChatMedia(item)">
                    {{ t('canvas.chat.media.skip') }}
                  </button>
                  <button
                    type="button"
                    class="canvas-crew__go"
                    :disabled="busy || !item.card.model || !item.card.prompt.trim()"
                    @click="confirmChatMedia(item)"
                  >
                    {{ t('canvas.chat.media.generate') }}
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div v-if="!item.pending && (item.card as any)?.kind !== 'invite'" class="canvas-chat__msg-actions">
            <button v-if="!item.card && (!item.ask || item.ask.locked)" type="button" :disabled="busy" :aria-label="t('刷新')" @click="rerunReply(item)">
              <UIcon name="i-lucide-refresh-cw" class="size-3.5" />
              <span class="canvas-tip canvas-tip--up">{{ t('刷新') }}</span>
            </button>
            <button type="button" :disabled="!messageHistoryText(item).trim()" :aria-label="t('复制')" @click="copyReply(item)">
              <UIcon name="i-lucide-copy" class="size-3.5" />
              <span class="canvas-tip canvas-tip--up">{{ t('复制') }}</span>
            </button>
            <button type="button" :disabled="busy" :aria-label="t('删除')" @click="deleteReply(item)">
              <UIcon name="i-lucide-trash-2" class="size-3.5" />
              <span class="canvas-tip canvas-tip--up">{{ t('删除') }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

      <div class="canvas-chat__dock" :inert="holdingEntry || undefined">
        <input
          v-if="!skillDock"
          type="file"
          class="canvas-chat__attach-file"
          data-kind="any"
          accept="image/*,video/*,audio/*,.txt,.text,.md,.markdown,text/plain,text/markdown"
          hidden
          @change="onAnyAttachFile"
        >
        <input
          v-for="item in attachMenu"
          :key="item.kind"
          type="file"
          class="canvas-chat__attach-file"
          :data-kind="item.kind"
          :accept="item.accept"
          hidden
          @change="onAttachFile($event, item.kind)"
        >
      <div v-if="!entry && !busy && (project.images.length || project.memory?.goal)" class="agent-memory">
        <details>
          <summary>
            <UIcon name="i-lucide-chevron-right" class="size-3.5 shrink-0" />
            <img v-for="image in project.images" :key="image.assetId" :src="image.url" :alt="image.name">
            <span class="truncate">{{ project.memory?.goal || t('参考素材') }}</span>
          </summary>
          <p v-if="project.memory?.constraints">{{ project.memory.constraints }}</p>
          <p v-if="project.memory?.stage">{{ project.memory.stage }}</p>
          <p v-if="project.images.length">{{ project.images.map(image => image.name).join(' · ') }}</p>
          <button type="button" class="underline" @click="resetAgentContext">{{ t('canvas.chat.forgetContext') }}</button>
        </details>
      </div>
      <div v-if="!entry && chatCategory" class="canvas-chat__context">
        <button type="button" class="inline-flex items-center gap-1" :aria-label="t('home.clearCategory', { name: chatCategory })" @click="chatCategory = undefined">
          {{ chatCategory }} <UIcon name="i-lucide-x" class="size-3.5" />
        </button>
      </div>
      <div v-if="practice" class="canvas-chat__context">
        <span>{{ t('canvas.practice.chatSendBlocked') }}</span>
      </div>
      <div v-else-if="chatDisabled" class="canvas-chat__context">
        <span>{{ t('canvas.chat.msg.disabled') }}</span>
      </div>
      <div v-else-if="quotaLabel" class="canvas-chat__context">
        <span>{{ quotaLabel }}</span>
        <template v-if="quotaExhausted">
          <span>{{ t('canvas.chat.msg.quota') }}</span>
          <button type="button" @click="gotoPricing('membership')">
            <UIcon name="i-lucide-crown" class="size-3.5" />
            {{ t('开通会员') }}
          </button>
        </template>
      </div>
      <div v-if="!entry && !practice && !chatDisabled && (nextCitation || suggestedSkills.length)" class="canvas-chat__shortcuts">
        <button v-if="nextCitation" type="button" class="is-cite" @click="insertNodeCite(nextCitation)">
          <UIcon name="i-lucide-link" class="size-3.5" />
          <span>{{ t('canvas.chat.window.cite', { name: nextCitation }) }}</span>
        </button>
        <button
          v-for="skill in suggestedSkills"
          :key="skill.id"
          type="button"
          :title="skill.title"
          :aria-pressed="skillRowOn(skill)"
          @click="pickSkillFromPanel(skill); focusAssist()"
        >
          <UIcon :name="skillRowOn(skill) ? 'i-lucide-check' : 'i-lucide-sparkles'" class="size-3.5" />
          <span>{{ skill.title }}</span>
        </button>
      </div>
      <div class="canvas-chat__input">
        <div v-if="attachments.length" class="canvas-chat__attach-thumbs">
          <span
            v-for="item in attachments"
            :key="item.key"
            class="canvas-chat__attach-thumb"
            :class="{ 'is-pending': item.pending }"
          >
            <button
              type="button"
              class="canvas-chat__attach-thumb-hit"
              :disabled="item.pending || !(item.src || item.url)"
              :aria-label="t('放大查看')"
              @click="openAttachPreview(item)"
            >
              <img v-if="item.kind !== 'video' && item.url" :src="item.url" :alt="item.name">
              <video
                v-else-if="item.kind === 'video' && item.src"
                :src="item.src"
                :poster="item.url || undefined"
                muted
                playsinline
                preload="metadata"
              />
              <UIcon v-else :name="ATTACH_ICON[item.kind]" class="size-4" />
            </button>
            <UIcon v-if="item.pending" name="i-lucide-loader-circle" class="size-3.5 animate-spin canvas-chat__attach-spin" />
            <button type="button" class="canvas-chat__attach-x" :aria-label="t('移除')" @click="removeAttachment(item.key)">
              <UIcon name="i-lucide-x" class="size-3" />
            </button>
          </span>
        </div>
        <div v-if="composeMenu" class="canvas-chat__compose" role="listbox" :aria-label="composeMenu === 'at' ? t('引用') : t('技能')">
          <p v-if="!composeItems.length" class="canvas-chat__compose-empty">{{ composeMenu === 'at' ? t('canvas.chat.noMentionTargets') : t('canvas.chat.noSkillMatch') }}</p>
          <button
            v-for="(item, index) in composeItems"
            :key="item.key"
            type="button"
            role="option"
            :aria-selected="index === composeIndex"
            :class="{ 'is-on': index === composeIndex }"
            @mousedown.prevent="applyCompose(item)"
          >
            <small>{{ item.hint }}</small>
            <img v-if="item.cover" :src="item.cover" class="size-6 rounded object-cover" alt="">
            <strong>{{ item.title }}</strong>
          </button>
        </div>
        <div class="canvas-chat__field" :class="{ 'has-chips': showComposerChips, 'has-slots': promptSlots.length }" :style="{ '--chip-indent': chipIndent }" @pointerdown="focusEntryField">
          <div v-if="showComposerChips" ref="chipsEl" class="canvas-chat__skill-chips">
            <div v-for="item in composerSkillChips" :key="item.id" class="canvas-chat__skill-chip">
              <img
                v-if="skillHasCover(item)"
                :src="item.cover"
                alt=""
                @load="measureChips"
                @error="hideSkillCover(item.id)"
              >
              <UIcon v-else name="i-lucide-clapperboard" class="size-3.5" />
              <span>{{ skillChipTitle(item.title) }}</span>
            </div>
            <button
              v-for="item in composerSubjects"
              :key="'subject-' + item.id"
              type="button"
              class="canvas-chat__skill-chip is-node"
              :aria-label="t('移除') + ' · ' + item.name"
              :title="item.name + ' · v' + item.version"
              @click.stop="composerSubjects = composerSubjects.filter(row => row.id !== item.id)"
            >
              <UIcon name="i-lucide-users-round" class="size-3.5" />
              <span>{{ item.name }}</span>
              <UIcon name="i-lucide-x" class="size-3" />
            </button>
            <button
              v-for="item in composerNodes"
              :key="item.id"
              type="button"
              class="canvas-chat__skill-chip is-node"
              @click="locateMention(item.id)"
            >
              <video v-if="item.url && isVideoCover(item.url, item.kind)" :src="item.url" muted playsinline preload="metadata" @loadeddata="measureChips" />
              <img v-else-if="item.url" :src="item.url" alt="" @load="measureChips">
              <UIcon v-else-if="item.kind === 'text' || item.kind === 'audio'" :name="item.kind === 'text' ? 'i-lucide-file-text' : ATTACH_ICON.audio" class="size-3.5" />
              <UIcon v-else name="i-lucide-clapperboard" class="size-3.5" />
              <span>{{ item.label }}</span>
              <span class="canvas-chat__locate-tip">{{ t('canvas.chat.skill.locateNode', { name: item.label }) }}</span>
              <span v-if="item.url" class="canvas-chat__node-preview">
                <video v-if="isVideoCover(item.url, item.kind)" :src="item.url" muted playsinline preload="metadata" />
                <img v-else :src="item.url" alt="">
              </span>
            </button>
          </div>
          <div
            v-if="promptMirror"
            class="canvas-chat__slot-mirror"
            aria-hidden="true"
            :style="chipPad === '0px' ? undefined : { paddingTop: chipPad }"
            v-html="promptMirror"
          />
          <textarea
            ref="inputRef"
            v-model="prompt"
            rows="3"
            :aria-label="homeEntry ? inputPlaceholder : undefined"
            :disabled="practice"
            :placeholder="skillDock && !prompt.trim() ? inputPlaceholder : (showComposerChips ? '' : inputPlaceholder)"
            :style="chipPad === '0px' ? undefined : { paddingTop: chipPad }"
            @input="onPromptInput"
            @keydown="onPromptKey"
            @click="onPromptClick"
            @focus="onHomeFocusIn"
            @scroll="syncSkillDockLine"
          />
        </div>
        <div class="canvas-chat__input-bar">
          <div class="canvas-chat__tools-wrap" :class="{ 'has-start': toolsOverflow.start, 'has-end': toolsOverflow.end }">
          <button
            v-show="toolsOverflow.start"
            type="button"
            class="canvas-chat__tools-nudge is-start"
            :aria-label="t('更多')"
            @click.stop="nudgeTools(-1)"
          >
            <UIcon name="i-lucide-chevron-left" class="size-3.5" />
          </button>
          <div ref="toolsEl" class="canvas-chat__tools">
            <div class="canvas-chat__pop-wrap canvas-chat__home-agent">
            <button type="button" class="canvas-chat__pop-trigger" :aria-expanded="popover === 'add'" :class="{ 'is-on': popover === 'add' }" :aria-label="t('添加')" @click="togglePopover('add')">
              <UIcon name="i-lucide-plus" class="size-5" />
              <span :class="skillDock ? 'canvas-tip canvas-tip--down' : 'canvas-tip canvas-tip--up'">{{ t('canvas.chat.addAttachment') }}</span>
            </button>
            <div v-if="skillDock && popover === 'add'" class="canvas-chat__pop canvas-chat__pop--bottom">
              <div class="canvas-chat__add-list">
                <button v-for="item in attachMenu" :key="item.kind" type="button" @click="onAttachMenu(item)">
                  <UIcon :name="item.icon" class="size-4" />
                  <span>
                    <strong>{{ item.label }}</strong>
                    <small>{{ item.hint }}</small>
                  </span>
                </button>
              </div>
            </div>
            </div>
            <span class="canvas-chat__bar-split" aria-hidden="true" />
            <div class="canvas-chat__pop-wrap canvas-chat__home-agent canvas-chat__skill-tool">
            <button type="button" class="canvas-chat__pop-trigger" :aria-expanded="popover === 'skill'" :class="{ 'canvas-chat__tool': entry, 'is-on': popover === 'skill', 'is-picked': !!activeSkill }" :aria-label="activeSkill ? skillChipTitle(activeSkill.title) : t('技能')" @click="togglePopover('skill')">
              <UIcon name="i-lucide-sparkles" class="size-5" />
              <template v-if="entry || activeSkill">
                <span class="canvas-chat__model-name">{{ skillChipTitle(activeSkill?.title || '') || t('技能') }}</span>
                <UIcon name="i-lucide-chevron-down" class="canvas-chat__gen-caret" />
              </template>
              <span v-if="!entry" class="canvas-tip canvas-tip--up">{{ skillChipTitle(activeSkill?.title || '') || t('技能') }}</span>
              <span v-else-if="!activeSkill" class="canvas-tip canvas-tip--down">{{ t('技能') }}</span>
            </button>
            <Teleport to="body" :disabled="skillDock">
            <div v-if="popover === 'skill'" ref="skillPopup" class="canvas-chat__pop canvas-chat__pop--bottom canvas-chat__pop--skill" :class="{ 'canvas-chat__pop--float': !skillDock }" role="dialog" :aria-label="t('技能')">
              <div class="canvas-chat__skill-side">
                <nav class="canvas-chat__skill-nav" :aria-label="t('技能分类')">
                  <button
                    v-for="item in skillPrimaryNav"
                    :key="item.key || 'all'"
                    type="button"
                    :class="{ 'is-on': skillNav === item.key }"
                    @click="selectSkillNav(item.key)"
                  >
                    <span class="canvas-chat__skill-nav-mark" aria-hidden="true">
                      <UIcon v-if="skillNav === item.key" name="i-lucide-check" class="size-3.5" />
                    </span>
                    <span>{{ item.label }}</span>
                  </button>
                  <span v-if="skillCategoryNav.length" class="canvas-chat__skill-nav-rule" />
                  <button
                    v-for="item in skillCategoryNav"
                    :key="item.key"
                    type="button"
                    :class="{ 'is-on': skillNav === item.key }"
                    @click="selectSkillNav(item.key)"
                  >
                    <span class="canvas-chat__skill-nav-mark" aria-hidden="true">
                      <UIcon v-if="skillNav === item.key" name="i-lucide-check" class="size-3.5" />
                    </span>
                    <span>{{ item.label }}</span>
                  </button>
                </nav>
                <div class="canvas-chat__skill-create-wrap">
                  <button type="button" class="canvas-chat__skill-create" :aria-expanded="skillCreateMenu" @click.stop="skillCreateMenu = !skillCreateMenu">
                    <UIcon name="i-lucide-plus" class="size-3.5" />
                    {{ t('studio.skillCreate.createAction') }}
                    <UIcon name="i-lucide-chevron-down" class="size-3.5" />
                  </button>
                  <div v-if="skillCreateMenu" class="canvas-chat__skill-create-menu" role="menu" :aria-label="t('studio.skillCreate.menuAria')">
                    <button type="button" role="menuitem" @click="startSkillAuthoring">
                      <UIcon name="i-lucide-message-square-plus" class="size-4" />
                      <span>
                        <strong>{{ t('studio.skillCreate.chatTitle') }}</strong>
                        <small>{{ t('studio.skillCreate.chatDesc') }}</small>
                      </span>
                    </button>
                    <button type="button" role="menuitem" @click="openSkillImport">
                      <UIcon name="i-lucide-folder-up" class="size-4" />
                      <span>
                        <strong>{{ t('studio.skillCreate.importTitle') }}</strong>
                        <small>{{ t('studio.skillCreate.importDesc') }}</small>
                      </span>
                    </button>
                  </div>
                </div>
              </div>
              <div class="canvas-chat__skill-main">
                <div v-if="skillPanelLoading" class="canvas-chat__skill-skel" aria-busy="true" :aria-label="t('加载中…')">
                  <div v-for="n in 6" :key="n" class="canvas-chat__skill-skel-row">
                    <span>
                      <b />
                      <em />
                    </span>
                  </div>
                </div>
                <p v-else-if="skillPanelFailed" class="canvas-chat__pop-empty">{{ t('Skill 加载失败') }}</p>
                <p v-else-if="!skillPanel.length" class="canvas-chat__pop-empty">{{ skillPanelEmpty }}</p>
                <template v-else>
                  <button
                    v-for="item in skillPanel"
                    :key="item.id"
                    type="button"
                    class="canvas-chat__skill-pick"
                    :class="{ 'is-on': skillPreviewId === item.id }"
                    @mouseenter="skillPreviewId = item.id"
                    @focus="skillPreviewId = item.id"
                    @click="pickSkillFromPanel(item)"
                  >
                    <strong>{{ item.title }}</strong>
                    <small>{{ item.description }}</small>
                  </button>
                </template>
              </div>
              <aside v-if="skillPanelLoading" class="canvas-chat__skill-preview" aria-hidden="true">
                <div class="canvas-chat__skill-preview-cover is-skel" />
              </aside>
              <aside v-else-if="skillPreview" class="canvas-chat__skill-preview">
                <div class="canvas-chat__skill-preview-cover">
                  <img v-if="skillHasCover(skillPreview)" :src="skillPreview.cover" alt="" @error="hideSkillCover(skillPreview.id)">
                  <UIcon v-else name="i-lucide-clapperboard" class="size-8" />
                </div>
                <strong>{{ skillPreview.title }}</strong>
                <p v-if="skillPreview.description">{{ skillPreview.description }}</p>
                <div v-if="skillTags(skillPreview).length" class="canvas-chat__skill-tags">
                  <span v-for="tag in skillTags(skillPreview)" :key="tag">{{ t(tag) }}</span>
                </div>
                <div class="canvas-chat__skill-preview-foot">
                  <button v-if="skillPreview && skillRowOn(skillPreview)" type="button" @click="removeSkill(skillPreview.id)">
                    {{ t('canvas.chat.skill.clear') }}
                  </button>
                  <button type="button" :disabled="skillDetailLoading" @click.stop="openSkillDetail(skillPreview)">
                    {{ t('详情') }}
                    <UIcon name="i-lucide-chevron-right" class="size-3.5" />
                  </button>
                </div>
              </aside>
              <aside v-else class="canvas-chat__skill-preview is-empty">
                <p>{{ skillPanelEmpty }}</p>
              </aside>
            </div>
            </Teleport>
            </div>
            <div class="canvas-chat__pop-wrap canvas-chat__home-agent">
            <button type="button" class="canvas-chat__pop-trigger" :aria-expanded="popover === 'genmodel'" :class="{ 'is-on': popover === 'genmodel', 'is-picked': entry || !!genTriggerModel }" :aria-label="genModelTip" @click="openGenModels">
              <CanvasModelIcon v-if="genTriggerModel" :icon="modelIconKey(genTriggerModel)" :fallback="modelMark(genTriggerModel)" />
              <UIcon v-else name="i-lucide-box" class="size-5" />
              <span v-if="genTriggerModel" class="canvas-chat__gen-name">{{ shortModelName(genTriggerModel) }}</span>
              <span v-else-if="entry" class="canvas-chat__gen-name">{{ t('canvas.chat.smartMatch') }}</span>
              <UIcon v-if="entry" name="i-lucide-chevron-down" class="canvas-chat__gen-caret" />
              <span :class="entry ? 'canvas-tip canvas-tip--down' : 'canvas-tip canvas-tip--up'">{{ genModelTip }}</span>
            </button>
            </div>
            <div v-if="skillDock" class="canvas-chat__pop-wrap">
            <button v-if="agentAutoModel && !activeSkill" type="button" class="canvas-chat__pop-trigger" :class="{ 'canvas-chat__tool': entry, 'is-on': popover === 'model' }" :aria-label="t('canvas.chat.skill.agentModel')" @click="togglePopover('model')">
              <UIcon name="i-lucide-bot" class="size-5" />
              <template v-if="entry">
                <span>Auto</span>
                <UIcon name="i-lucide-chevron-down" class="size-4 canvas-chat__tool-caret" />
              </template>
              <span v-else class="canvas-tip canvas-tip--up">Auto</span>
            </button>
            <Teleport to="body" :disabled="entry">
            <div v-if="skillDock && popover === 'model'" class="canvas-chat__pop canvas-chat__pop--bottom canvas-chat__pop--wide" :class="{ 'canvas-chat__pop--float': !entry }">
              <div class="canvas-chat__pop-head">
                <strong>{{ t('模型') }}</strong>
                <span class="canvas-chat__switch">
                  <span>Auto</span>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="agentAutoModel"
                    :class="{ 'is-on': agentAutoModel }"
                    :aria-label="t('canvas.chat.skill.agentModel')"
                    :title="t('canvas.chat.skill.agentModel')"
                    @click="toggleAgentAutoModel"
                  >
                    <i />
                  </button>
                </span>
              </div>
              <div v-if="modelGroups.length" class="canvas-chat__model-tabs" role="tablist">
                <button
                  v-for="group in modelGroups"
                  :key="group.type"
                  type="button"
                  role="tab"
                  :aria-selected="modelTab === group.type"
                  :class="{ 'is-on': modelTab === group.type }"
                  @click="modelTab = group.type; void warmModelIcons(group.type)"
                >
                  {{ t(group.label) }}
                </button>
              </div>
              <div v-if="modelsLoading" class="canvas-chat__skill-skel" aria-busy="true" :aria-label="t('加载中…')">
                <div v-for="n in 4" :key="n" class="canvas-chat__skill-skel-row">
                  <i />
                  <span>
                    <b />
                    <em />
                  </span>
                </div>
              </div>
              <p v-else-if="!modelGroups.length" class="canvas-chat__pop-empty">{{ t('canvas.chat.model.none') }}</p>
              <div v-else-if="activeModelGroup" class="canvas-chat__model-list">
                <button
                  v-for="item in activeModelGroup.items"
                  :key="`${item.type}-${item.model}`"
                  type="button"
                  class="canvas-chat__model-row"
                  :class="{ 'is-on': !agentAutoModel && item.model === (pickedModelId || chatModel) }"
                  :title="shortModelName(item)"
                  @click="pickModel(item)"
                >
                  <CanvasModelIcon :icon="modelIconKey(item)" :fallback="modelMark(item)" />
                  <span>
                    <strong>{{ shortModelName(item) }}</strong>
                    <small class="canvas-chat__model-price" :class="{ 'canvas-promo': promoOf(item) }">
                      <s v-if="promoOf(item)">{{ promoOf(item)!.origin }}</s>
                      {{ priceHint(item) }}
                      <i v-if="promoOf(item)" class="canvas-promo__chip">{{ promoOf(item)!.label || t('促销') }}</i>
                    </small>
                  </span>
                  <UIcon v-if="!agentAutoModel && item.model === (pickedModelId || chatModel)" name="i-lucide-check" class="size-4" />
                </button>
              </div>
              <p v-else class="canvas-chat__pop-empty">{{ t('canvas.chat.model.emptyCategory') }}</p>
            </div>
            </Teleport>
            </div>
            <button type="button" class="canvas-chat__pop-trigger canvas-chat__home-agent" :class="{ 'is-picked': !!activeStyleName }" :aria-label="activeStyleName || t('风格')" @click="popover = null; emit('openStyle')">
              <img v-if="styleCoverSrc && !styleCoverBroken" :src="styleCoverSrc" alt="" class="canvas-chat__style-cover" @error="styleCoverBroken = true">
              <UIcon v-else name="i-lucide-palette" class="size-5" />
              <span v-if="skillDock" class="canvas-chat__model-name">{{ activeStyleName || t('风格') }}</span>
              <UIcon v-if="skillDock" name="i-lucide-chevron-down" class="size-4 canvas-chat__tool-caret" />
              <span :class="skillDock ? 'canvas-tip canvas-tip--down' : 'canvas-tip canvas-tip--up'">{{ activeStyleName || t('风格') }}</span>
            </button>
            <button v-if="entry" type="button" :class="{ 'canvas-chat__tool': skillDock }" :aria-label="t('资产')" @click="popover = null; emit('pickAsset', false)">
              <UIcon name="i-lucide-images" class="size-5" />
              <span v-if="skillDock">{{ t('资产') }}</span>
              <UIcon v-if="skillDock" name="i-lucide-chevron-down" class="size-4 canvas-chat__tool-caret" />
              <span v-else class="canvas-tip canvas-tip--up">{{ t('资产') }}</span>
            </button>
            <div v-if="entry || assist" class="canvas-chat__pop-wrap canvas-chat__home-agent">
              <button
                type="button"
                class="canvas-chat__pop-trigger"
                :class="{ 'is-on': popover === 'auto' }"
                :aria-expanded="popover === 'auto'"
                :aria-label="settings.autoGenerate ? t('canvas.chat.autoGen') : t('canvas.chat.manualGen')"
                @click="togglePopover('auto')"
              >
                <svg class="canvas-chat__hand" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" fill-rule="evenodd" d="M13 10.25v-6a.75.75 0 0 0-1.5 0v6a.75.75 0 0 1-1.5 0v-5a.75.75 0 0 0-1.5 0v6a.75.75 0 0 1-1.5 0v-4a.75.75 0 1 0-1.5 0v6.5a6.75 6.75 0 0 0 13.5 0V8.76c-.68.08-1.26.45-1.62 1Q17 10.3 17 11v1.3c0 .43-.26.81-.65.97A2.9 2.9 0 0 0 14.5 16a.75.75 0 0 1-1.5 0c0-1.7.98-3.26 2.5-4v-1q.01-1.03.5-1.87V5.25a.75.75 0 0 0-1.5 0v5a.75.75 0 0 1-1.5 0m4.5-2.57a4 4 0 0 1 1.75-.43c.69 0 1.25.56 1.25 1.25v5.25a8.25 8.25 0 0 1-16.5 0v-6.5a2.25 2.25 0 0 1 3-2.12 2.25 2.25 0 0 1 3.24-1.9 2.25 2.25 0 0 1 4.01 0q.46-.23 1-.23c1.24 0 2.25 1 2.25 2.25z" />
                </svg>
                <span :class="skillDock ? 'canvas-tip canvas-tip--down' : 'canvas-tip canvas-tip--up'">{{ settings.autoGenerate ? t('canvas.chat.autoGenDesc') : t('canvas.chat.manualGenDesc') }}</span>
              </button>
              <div v-if="skillDock && popover === 'auto'" class="canvas-chat__pop canvas-chat__pop--bottom canvas-chat__pop--genmode">
                <button type="button" class="canvas-chat__genmode" :class="{ 'is-on': !settings.autoGenerate }" @click="setAutoGenerate(false)">
                  <svg class="canvas-chat__hand" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" fill-rule="evenodd" d="M13 10.25v-6a.75.75 0 0 0-1.5 0v6a.75.75 0 0 1-1.5 0v-5a.75.75 0 0 0-1.5 0v6a.75.75 0 0 1-1.5 0v-4a.75.75 0 1 0-1.5 0v6.5a6.75 6.75 0 0 0 13.5 0V8.76c-.68.08-1.26.45-1.62 1Q17 10.3 17 11v1.3c0 .43-.26.81-.65.97A2.9 2.9 0 0 0 14.5 16a.75.75 0 0 1-1.5 0c0-1.7.98-3.26 2.5-4v-1q.01-1.03.5-1.87V5.25a.75.75 0 0 0-1.5 0v5a.75.75 0 0 1-1.5 0m4.5-2.57a4 4 0 0 1 1.75-.43c.69 0 1.25.56 1.25 1.25v5.25a8.25 8.25 0 0 1-16.5 0v-6.5a2.25 2.25 0 0 1 3-2.12 2.25 2.25 0 0 1 3.24-1.9 2.25 2.25 0 0 1 4.01 0q.46-.23 1-.23c1.24 0 2.25 1 2.25 2.25z" />
                  </svg>
                  <span>
                    <strong>{{ t('canvas.chat.manualGen') }}</strong>
                    <small>{{ t('canvas.chat.agentAskFirst') }}</small>
                  </span>
                  <UIcon v-if="!settings.autoGenerate" name="i-lucide-check" class="size-4" />
                </button>
                <button type="button" class="canvas-chat__genmode" :class="{ 'is-on': settings.autoGenerate }" @click="setAutoGenerate(true)">
                  <UIcon name="i-lucide-sparkles" class="size-4" />
                  <span>
                    <strong>{{ t('canvas.chat.autoGen') }}</strong>
                    <small>{{ t('canvas.chat.agentAutoSpend') }}</small>
                  </span>
                  <UIcon v-if="settings.autoGenerate" name="i-lucide-check" class="size-4" />
                </button>
              </div>
            </div>
          </div>
          <button
            v-show="toolsOverflow.end"
            type="button"
            class="canvas-chat__tools-nudge is-end"
            :aria-label="t('更多')"
            @click.stop="nudgeTools(1)"
          >
            <UIcon name="i-lucide-chevron-right" class="size-3.5" />
          </button>
          </div>
          <div class="canvas-chat__input-end">
            <button
              v-if="!entry && contextUsed > 0"
              type="button"
              class="canvas-chat__ctx"
              :aria-label="t('canvas.chat.contextUsed', { n: contextUsed })"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <circle class="canvas-chat__ctx-track" cx="8" cy="8" r="6" />
                <circle
                  v-if="contextUsed > 0"
                  class="canvas-chat__ctx-used"
                  cx="8"
                  cy="8"
                  r="6"
                  :stroke-dasharray="`${contextArc} ${contextCirc}`"
                  :class="{ 'is-full': contextUsed >= 80 }"
                />
              </svg>
              <span class="canvas-tip canvas-tip--up">{{ t('canvas.chat.contextUsed', { n: contextUsed }) }}</span>
            </button>
            <div v-if="!entry || (homeEntry && !activeSkill)" class="canvas-chat__pop-wrap">
              <button
                type="button"
                class="canvas-chat__pop-trigger canvas-chat__text-model"
                :class="{ 'is-on': popover === 'model', 'is-named': !agentAutoModel && !!displayModel }"
                :aria-label="t('canvas.chat.pickTextModel')"
                :aria-expanded="popover === 'model'"
                @click="togglePopover('model')"
              >
                <span>{{ agentAutoModel ? t('自动') : (displayModel ? shortModelName(displayModel) : t('自动')) }}</span>
                <UIcon name="i-lucide-chevron-down" class="size-3.5" />
                <span class="canvas-tip canvas-tip--up canvas-tip--wrap">{{ modelNote }}</span>
              </button>
            </div>
            <button
              type="button"
              class="canvas-chat__send"
              :class="{ 'is-on': stopping || busy || (!skillTryBlocked && (prompt.trim() || composerSubjects.length || (homeEntry && attachments.length) || (skillDock && activeSkill && !skillExample)) && !quotaExhausted && !chatDisabled && !practice), 'is-stop': (busy || stopping) && !mediaBusy }"
              :disabled="stopping || mediaBusy || (!busy && (quotaExhausted || chatDisabled || practice || skillTryBlocked))"
              :aria-label="homeEntry ? t('开始创作') : mediaBusy ? t('生成中') : stopping ? t('canvas.chat.msg.stopping') : busy ? t('停止') : t('发送')"
              @click="busy && !mediaBusy ? stopReply() : send()"
            >
              <span v-if="homeEntry" class="canvas-chat__send-label">{{ t('开始创作') }}</span>
              <i v-if="busy && !stopping && !mediaBusy" class="canvas-chat__stop-mark" />
              <UIcon v-else :name="(stopping || mediaBusy) ? 'i-lucide-loader-circle' : 'i-lucide-arrow-up'" class="size-5" :class="{ 'animate-spin': stopping || mediaBusy }" />
              <span :class="entry ? 'canvas-tip canvas-tip--end' : 'canvas-tip canvas-tip--up'">{{ mediaBusy ? t('canvas.chat.submittedNoCancel') : stopping ? t('canvas.chat.msg.stopping') : busy ? t('停止') : t('发送') }}</span>
            </button>
          </div>
        </div>


      </div>
      <p v-if="skillDock" class="canvas-chat__note">{{ modelNote }}</p>
      <p v-if="!homeEntry" class="canvas-chat__note">{{ t('canvas.chat.msg.disclaimer') }}</p>
    </div>
    <button
      v-if="!entry && windowMode === 'floating'"
      type="button"
      class="canvas-chat__resize"
      :aria-label="t('canvas.chat.window.resize')"
      @pointerdown="handleWindowGesture('resize', $event)"
      @keydown.stop="handleWindowGesture('resize', $event)"
    />
  </aside>

  <CanvasChatMenu
    v-if="popover && popover !== 'skill' && popover !== 'history' && (!skillDock || popover === 'genmodel')"
    :key="popover"
    :kind="popover"
    :home="homeEntry"
    :beside="popover === 'genmodel'"
    :root="rootEl"
    :rows="popover === 'model' ? textModels : genMediaList"
    :price="priceHint"
    :loading="popover === 'model' ? textLoading : modelsLoading"
    :media="genMediaTab"
    :selected="popover === 'model' ? (agentAutoModel ? '' : selectedTextModel) : chosenGenModel(genMediaTab)"
    :smart-match="genMatch"
    :auto-generate="settings.autoGenerate"
    @close="popover = null"
    @upload="pickLocalFile"
    @library="popover = null; emit('pickAsset', false)"
    @media="genMediaTab = $event; void warmModelIcons($event)"
    @smart="toggleGenMatch"
    @automatic-text="enableAgentAuto"
    @select="popover === 'model' ? pickModel($event) : pickGenModel($event)"
    @generate="setAutoGenerate"
    @retry="loadModels"
  />

  <Teleport to="body">
    <div v-if="settingsOpen" class="studio-modal-mask" @click.self="closeSettings" @pointerdown.stop @keydown.stop>
      <div class="studio-modal canvas-agent" role="dialog" aria-modal="true" aria-labelledby="canvas-agent-title">
        <header class="canvas-agent__head">
          <span class="canvas-agent__mark"><UIcon name="i-lucide-sliders-horizontal" class="size-5" /></span>
          <div>
            <h2 id="canvas-agent-title">{{ t('canvas.chat.settings.title') }}</h2>
            <p>{{ t('canvas.chat.settings.lead') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" @click="closeSettings">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <div class="canvas-agent__body">
          <h3 class="canvas-agent__label">
            <UIcon name="i-lucide-layers" class="size-4" />
            {{ t('canvas.chat.settings.collab') }}
          </h3>
          <label class="canvas-agent__row" :class="{ 'is-off': !assistAvailable }">
            <span>
              <strong>{{ t('canvas.chat.settings.autoGenerate') }}</strong>
              <span>{{ t('canvas.chat.settings.autoGenerateHint') }}</span>
            </span>
            <span class="pref-switch" :class="{ 'is-off': !assistAvailable }">
              <input v-model="settings.autoGenerate" type="checkbox" :disabled="!assistAvailable" @change="saveSettings">
              <i />
            </span>
          </label>
          <label class="canvas-agent__row">
            <span>
              <strong>{{ t('canvas.chat.settings.insertReply') }}</strong>
              <span>{{ t('canvas.chat.settings.insertReplyHint') }}</span>
            </span>
            <span class="pref-switch">
              <input v-model="settings.insertReply" type="checkbox" @change="saveSettings">
              <i />
            </span>
          </label>

          <div class="canvas-agent__model">
            <strong>{{ t('对话模型') }}</strong>
            <span>{{ agentAutoModel ? t('canvas.chat.smartMatchDesc') : modelNote }}</span>
          </div>

          <h3 class="canvas-agent__label">
            <UIcon name="i-lucide-coins" class="size-4" />
            {{ t('canvas.chat.settings.pointsPolicy') }}
          </h3>
          <p class="canvas-agent__hint">{{ t('canvas.chat.settings.pointsPolicyHint') }}</p>
          <div class="canvas-agent__choice" :class="{ 'is-on': settings.pointsRemind === 'threshold' }">
            <label class="canvas-agent__choice-head">
              <input
                class="canvas-agent__radio"
                name="canvas-agent-points"
                type="radio"
                :checked="settings.pointsRemind === 'threshold'"
                @change="setPointsRemind('threshold')"
                @keydown.enter.prevent="setPointsRemind('threshold')"
              >
              <span>
                <strong>{{ t('canvas.chat.settings.thresholdRemind') }}</strong>
                <em>{{ t('canvas.chat.settings.recommended') }}</em>
                <span>{{ t('canvas.chat.settings.thresholdHint') }}</span>
              </span>
            </label>
            <label class="canvas-agent__threshold" @click.stop>
              <span>
                <strong>{{ t('canvas.chat.settings.threshold') }}</strong>
                <span>{{ t('canvas.chat.settings.thresholdShort') }}</span>
              </span>
              <span class="canvas-agent__threshold-field">
                <input
                  type="number"
                  min="1"
                  step="10"
                  :value="settings.pointsThreshold"
                  @wheel="holdNumberWheel"
                  @change="setPointsThreshold(($event.target as HTMLInputElement).value)"
                >
                <em>{{ t('积分') }}</em>
              </span>
            </label>
          </div>
          <div class="canvas-agent__choice" :class="{ 'is-on': settings.pointsRemind === 'never' }">
            <label class="canvas-agent__choice-head">
              <input
                class="canvas-agent__radio"
                name="canvas-agent-points"
                type="radio"
                :checked="settings.pointsRemind === 'never'"
                @change="setPointsRemind('never')"
                @keydown.enter.prevent="setPointsRemind('never')"
              >
              <span>
                <strong>{{ t('canvas.chat.settings.neverRemind') }}</strong>
                <span>{{ t('canvas.chat.settings.neverRemindHint') }}</span>
              </span>
            </label>
          </div>
        </div>

        <footer class="canvas-agent__foot">
          <p>{{ t('canvas.chat.settings.localOnly') }}</p>
          <button type="button" class="plan-btn plan-btn--solid" @click="closeSettings">{{ t('canvas.chat.settings.done') }}</button>
        </footer>
      </div>
    </div>
  </Teleport>
  <CanvasMediaPreview
    :open="Boolean(attachPreview)"
    :src="attachPreview?.src || ''"
    :kind="attachPreview?.kind || 'image'"
    :caption="attachPreview?.caption || ''"
    @close="attachPreview = null"
  />
  <CanvasBoardPicker
    v-if="boardKind"
    open
    :items="boardItems"
    @close="boardKind = undefined"
    @pick="pickBoardMedia"
  />
  <StudioSkillModal
    :skill="skillDetail"
    @close="closeSkillDetail"
    @edit="onSkillDetailEdit"
    @review="onSkillReviewed"
  />
  <StudioSkillEditor
    :open="skillDetailEditor"
    :skill="skillDetailRaw"
    @close="skillDetailEditor = false"
    @saved="onSkillDetailSaved"
  />
  <StudioSkillImportModal :open="skillImportOpen" @close="skillImportOpen = false" @ready="onSkillImported" />
  <StudioSkillEditor
    :open="skillAuthorEditorOpen"
    :skill="skillAuthorSaved"
    :preset="skillAuthorPreset"
    :canvas-id="canvasId"
    :meta-only="skillAuthorEditorMeta"
    @close="skillAuthorEditorOpen = false"
    @saved="onSkillAuthorSaved"
  />
</template>

<style scoped>
.agent-media,
.agent-media__files {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.agent-media {
  padding: 0 12px;
}

.agent-media__row,
.agent-media__upload,
.agent-media__sources button,
.agent-memory summary {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
}

.agent-media__row img,
.agent-media__row video {
  width: 44px;
  height: 44px;
  border-radius: 7px;
  object-fit: cover;
}

.agent-media__sources {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.agent-media__upload,
.agent-media__sources button {
  justify-content: center;
  padding: 9px 6px;
  border-radius: 9px;
  background: color-mix(in srgb, currentColor 5%, transparent);
  cursor: pointer;
}

.agent-media__upload {
  min-height: 64px;
  border: 1px dashed color-mix(in srgb, currentColor 28%, transparent);
  font-weight: 600;
}

.agent-media__upload:hover,
.agent-media__sources button:hover {
  background: color-mix(in srgb, currentColor 10%, transparent);
}

.agent-memory {
  margin: 0 12px 6px;
  font-size: 12px;
  overflow-wrap: anywhere;
  max-height: 120px;
  overflow: auto;
}

.agent-memory summary {
  cursor: pointer;
  min-height: 24px;
}

.agent-memory details[open] summary > :first-child {
  transform: rotate(90deg);
}

.agent-memory img {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  object-fit: cover;
}
</style>
