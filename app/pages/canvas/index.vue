<script setup lang="ts">
import { defineAsyncComponent, type Component } from 'vue'
import { whenever } from '@vueuse/core'
import CanvasWorkspace from '~/components/canvas/CanvasWorkspace.vue'
import CanvasGuideTour from '~/components/canvas/CanvasGuideTour.vue'
import type { AssistBridge } from '~/utils/canvas-assist'
import type { BriefComposeOpts } from '~/utils/canvas-chat-brief'
import type { CanvasStartSkill } from '~/utils/canvas-node-kinds'
import type { Asset, CanvasDetail, GenerationTask } from '~/types/creative'
import skillApi from '~/api/skill'
import assetApi from '~/api/asset'
import { useCanvasAssetSession } from '~/composables/useCanvasAssetSession'
import { useAssetWorkspace } from '~/composables/useAssetWorkspace'
import { collectClipAssetIds } from '~/utils/canvas-clip-envelope'
import subjectApi from '~/api/subject'
import { takeSubjectEntry, type SubjectUse } from '~/utils/subject-canvas'
import { remakeAssetId, takeRemakeDraft } from '~/utils/remake-source'
import canvasApi from '~/api/canvas'
import bibleApi from '~/api/bible'
import projectApi from '~/api/project'
import { useProjectTrash } from '~/composables/useProjectTrash'
import type { CanvasGraph } from '~/types/creative'
import { canvasMergeUploading, flushMergeUploads, hasPendingMergeUploads } from '~/utils/canvas-merge-state'
import { personalPromptText, type PersonalPromptEntry } from '~/utils/personal-prompt'
import { takeChatEntry, type ChatEntryDraft } from '~/utils/chat-entry'
import { skillExampleAssets } from '~/utils/skill-example'
import { beginSave,
  createSaveMachine,
  createSerialRunner,
  finishSave,
  hasPendingChanges,
  hasUnsavedChanges,
  isCanvasVersionConflictMessage,
  isSuspiciousWipe,
  markChanged,
  needsFollowUp,
  releaseSave,
  resolveConflict,
  saveStatus,
  autosaveDelayMs,
  gateCanvasSave,
  type SaveMachine,
  type SaveOutcome,
} from '~/utils/canvas-save-machine'
import { graphHeavyNames, isGraphNearLimit, isGraphOverLimit } from '~/utils/director/persist'
import type { PracticeSession } from '~/composables/useCanvasPractice'
import { practiceSessionDefault } from '~/composables/useCanvasPractice'
import { findPracticeScript } from '~/utils/canvas-practice'
import type { ChatMediaReport } from '~/utils/canvas-chat-media-report'
import { CHAT_MIN_WIDTH } from '~/utils/canvas-chat-window'
import { libtvImportEnabled, setLibtvImportEnabled } from '~/utils/libtv-import-switch'

const { t } = useI18n()
const { load: loadAppConfig } = useStudioAppConfig()
void loadAppConfig()

definePageMeta({
  layout: 'studio',
  middleware: 'auth',
  pageTransition: false,
  immersive: true,
  keepalive: false,
})

useHead({ title: t('自由画布') })

const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const { confirm } = useConfirm()
const { canRemove, trashProject } = useProjectTrash()
const { hydrate } = useAuth()
const { refresh: refreshWallet } = useWallet()
const { settingsMounted } = useSettingsModal()

const chatOpen = ref(true)
const { mobile, chatMode, chatStyle, chatInsets, adjustWindow } = useCanvasChatWindow(chatOpen)
const chatLauncher = ref<HTMLButtonElement | null>(null)

function minimizeChat() {
  chatOpen.value = false
  nextTick(() => chatLauncher.value?.focus({ preventScroll: true }))
}

const brandOpen = ref(false)
const editorRoot = ref<HTMLElement | null>(null)
useVisualViewportFit(editorRoot)
const chatMinPct = 36
const chatMaxPct = 42
const chatPct = ref(chatMinPct)
const resizing = ref(false)
const guideOpen = useState('canvas-guide-open', () => false)
const practiceWanted = useState('canvas-practice-open', () => false)
const practiceScript = useState('canvas-practice-script', () => '')

// ---- 新手跟练：沙盒语义。跟练期间不保存、不落库；退出把持久化状态还原回去 ----
const practiceSession = useState<PracticeSession>('canvas-practice', practiceSessionDefault)
/** 进跟练前钉住的持久化状态（画布 id / version / 名字 / 保存机），退出时整体还原 */
let persistedBeforePractice: {
  canvasId: number
  version: number
  draftName: string
  savedName: string
  machine: SaveMachine
  projectId: number
} | null = null

watch(() => practiceSession.value.seq, () => {
  if (practiceSession.value.active) {
    persistedBeforePractice = {
      canvasId: canvasId.value,
      version: version.value,
      draftName: draftName.value,
      savedName: savedName.value,
      machine: saveMachine.value,
      projectId: boundProjectId.value,
    }
    clearAutosave()
    return
  }
  const snap = persistedBeforePractice
  persistedBeforePractice = null
  if (!snap)
    return
  canvasId.value = snap.canvasId
  version.value = snap.version
  draftName.value = snap.draftName
  savedName.value = snap.savedName
  boundProjectId.value = snap.projectId
  // 退出只有「还原」一条路（结束卡没有真跑 / 留画布 / 存模板这类走法）：
  // 保存机也还原——跟练前是"有未保存改动"就继续保持脏，跟练本身不算改动
  saveMachine.value = snap.machine
})

/** 跟练期间这些入口一并让路：跟练数据不进分享/版本/导演台 */
function blockedByPractice() {
  if (!practiceSession.value.active)
    return false
  notify(t('跟练中：先退出跟练（画布会还原）再做这个操作'))
  return true
}

watch(guideOpen, (on) => {
  if (on)
    chatOpen.value = true
}, { immediate: true })

function consumePracticeQuery() {
  const raw = String(route.query.practice || '')
  if (!raw)
    return
  const scriptId = raw === '1' ? '' : (findPracticeScript(raw)?.id || '')
  if (raw !== '1' && !scriptId)
    return
  practiceScript.value = scriptId
  practiceWanted.value = true
  const query = { ...route.query }
  delete query.practice
  void router.replace({ query })
}

function closeGuide() {
  guideOpen.value = false
}
const nameHint = String(route.query.name ?? '').trim()
const draftName = ref(nameHint || t('未命名草稿'))
/** 最近一次成功保存到服务端的名称，改名判脏用 */
const savedName = ref(nameHint)

// ===== 持久化状态 =====

const canvasId = ref(Number(route.query.id) || 0)
const projectIdHint = Number(route.query.project_id) || 0
const boundProjectId = ref(projectIdHint)
// 画布内的风格、发布等子弹窗也使用当前项目筛选素材。
provide('assetPickerProjectId', boundProjectId)
/** 第一次保存时挂到这个项目。「创建新项目」后清掉，避免新画布还写回刚才的项目 */
let attachProjectId = projectIdHint
/** 侧栏「我的项目」只在进站时拉一次。新建项目后通知它重拉 */
const sidebarProjectsRev = useState('studio-sidebar-projects-rev', () => 0)
/** 首页画布卡片和项目页也听这一下 */
const projectsRev = useState('studio-projects-rev', () => 0)
function noteSidebarProjects() {
  sidebarProjectsRev.value += 1
  projectsRev.value += 1
}
const spineOpen = ref(false)
let spineDismissedFor = 0

async function considerSpine(projectId: number) {
  if (!projectId || spineDismissedFor === projectId || loading.value)
    return
  const res = await bibleApi.episodes(projectId)
  if (boundProjectId.value !== projectId || spineDismissedFor === projectId)
    return
  const rows = (res?.data?.episodes ?? []).filter(episode => episode.status !== -1 && episode.status !== 0 && episode.episode_no > 0)
  spineOpen.value = rows.length > 0 && (!canvasId.value || savedNodeCount === 0)
}

function closeSpine() {
  spineDismissedFor = boundProjectId.value
  spineOpen.value = false
}
const promptEntry = useState<PersonalPromptEntry | undefined>('personal-prompt-entry')
const rawPrompt = route.query.from === 'personal-prompt' ? personalPromptText(promptEntry.value) : String(route.query.prompt ?? '').trim()
promptEntry.value = undefined
const skillIdHint = canvasId.value ? 0 : Number(route.query.skill) || 0
const remakeHint = !canvasId.value && !skillIdHint && route.query.from === 'remake'
const timelineHint = !canvasId.value && !skillIdHint && route.query.from === 'timeline'
const assetIdHint = canvasId.value ? 0 : remakeHint ? remakeAssetId(route.query.asset) : Number(route.query.asset) || 0
if (remakeHint || timelineHint)
  chatOpen.value = false
/** 带 skill 时由 applyEntryHints 用模板生成文本节点，这里不重复建 */
const initialPrompt = canvasId.value || skillIdHint ? '' : rawPrompt
const version = ref(1)
/** 恢复后钉住被恢复的版本记录 id，避免「当前」标到备份那条 */
const historyVersionId = ref(0)
/** 队友的画布（API.md 15）：查看者只读（不保存、不开对话）；编辑者可编辑；都不能分享。owner 昵称用于顶栏提示 */
const readonly = ref(false)
const readonlyOwner = ref('')
const teamShared = ref(false)
const canvasOwnerId = ref(0)

/** 空画布点了技能起步卡：不落节点，把技能带进右侧对话（激活 + 预填提示词），描述好内容再发送 */
function onSkillStart(skill: CanvasStartSkill) {
  chatOpen.value = true
  let stop = () => {}
  stop = watch(chat, (pane) => {
    if (!pane)
      return
    stop()
    pane.startSkillDraft(skill)
  }, { immediate: true })
}

// ---- 画布批注（项目评论，API.md 10.10 / 15）：顶栏看整张画布，节点右键定位到节点 ----
const commentOpen = ref(false)
const commentNodeId = ref('')
/** 未解决的节点批注数量，卡片右上角的批注钉读这份 */
const canvasCommentMarks = useState<Record<string, number>>('canvas-comment-marks', () => ({}))
/** 这个项目还没解决的批注，和项目卡片角标同一口径 */
const canvasOpenComments = ref(0)
const canvasCommentFocus = useState('canvas-comment-focus', () => '')
const canvasCommentOpen = useState('canvas-comment-open', () => ({ seq: 0, nodeId: '' }))
const commentProject = computed(() => (boundProjectId.value
  ? ({ id: boundProjectId.value, user_id: canvasOwnerId.value, name: draftName.value } as unknown as import('~/types/creative').Project)
  : null))

function commentNodeHint(nodeId: string) {
  return workspace.value?.commentNodeHint(nodeId) ?? null
}

async function refreshCommentMarks() {
  const projectId = boundProjectId.value
  const id = canvasId.value
  if (!projectId || !id) {
    canvasCommentMarks.value = {}
    canvasOpenComments.value = 0
    return
  }
  const res = await projectApi.comments(projectId, {
    page: 1,
    page_size: 100,
    only_open: 1,
  })
  const items = res?.success && res.data ? res.data.items : []
  const marks: Record<string, number> = {}
  for (const item of items) {
    if (!item.node_id || (item.canvas_id && item.canvas_id !== id))
      continue
    marks[item.node_id] = (marks[item.node_id] || 0) + 1
  }
  canvasCommentMarks.value = marks
  canvasOpenComments.value = res?.success && res.data ? res.data.total : 0
}

function openComments(nodeId = '') {
  if (!canvasId.value || !boundProjectId.value) {
    notify(t('请先保存画布再批注'))
    return
  }
  commentNodeId.value = nodeId
  canvasCommentFocus.value = nodeId
  commentOpen.value = true
  if (nodeId)
    workspace.value?.locateNode(nodeId)
}

function closeComments() {
  commentOpen.value = false
  canvasCommentFocus.value = ''
  void refreshCommentMarks()
}

function onLocateComment(nodeId: string) {
  canvasCommentFocus.value = nodeId
  workspace.value?.locateNode(nodeId)
}

watch(canvasCommentOpen, (payload) => {
  if (payload.seq)
    openComments(payload.nodeId)
})
/** 保存状态机：修改计数 + 独立的进行中标志，见 utils/canvas-save-machine */
const saveMachine = ref<SaveMachine>(createSaveMachine())
const saveState = computed(() => saveStatus(saveMachine.value))
const savedAt = ref(0)
const loading = ref(canvasId.value > 0)
/** 已打开的画布要等图数据写进舞台再揭开，避免先闪一帧空壳 */
const graphHold = ref(canvasId.value > 0)
/** 页面已卸载：加载晚回来的回调不再改名字、不再开跟练 */
let pageLeft = false
const CanvasChat = defineAsyncComponent({
  loader: () => import('~/components/canvas/CanvasChat.vue'),
  suspensible: false,
})

type CanvasChatPane = {
  agentQueue?: { count: number, stop: () => void }
  openAgentTask: (task: GenerationTask) => Promise<void>
  focusAssist: () => void
  draftAssetIds: () => number[]
  addAssetAttachments: (assets: Asset[]) => void
  startSkillDraft: (skill: CanvasStartSkill) => void
  startSkillAuthoring: () => void
  applyStyle: (style: { name?: string, prompt?: string } | null) => void
  acceptEntry: (draft: ChatEntryDraft) => void | Promise<void>
  activeStyleId?: number
  activeStyleName?: string
}

const workspace = ref<InstanceType<typeof CanvasWorkspace> | null>(null)
const { check: workspaceCurrent, changed: workspaceChanged } = useAssetWorkspace({ pin: true })
const assetSession = useCanvasAssetSession({
  id: () => canvasId.value,
  valid: () => !pageLeft && !readonly.value && !practiceSession.value.active && workspaceCurrent(),
  save: async () => {
    const deadline = Date.now() + 4000
    while (!pageLeft && !workspace.value && Date.now() < deadline)
      await new Promise(resolve => window.setTimeout(resolve, 40))
    if (!pageLeft && !canvasId.value && workspace.value) await save(true)
  },
  references: () => [...collectClipAssetIds(workspace.value?.getGraph().nodes ?? []), ...(chat.value?.draftAssetIds() ?? [])],
  warn: () => notify(t('assets.lifecycle.holdFailed'), 'error'),
})
const booting = computed(() => graphHold.value || !workspace.value)
const chat = ref<CanvasChatPane | null>(null)
const entryPending = ref(Boolean(skillIdHint || assetIdHint || remakeHint || timelineHint))
const mobileAgent = computed(() => mobile.value && !booting.value && !entryPending.value
  && !readonly.value && !practiceSession.value.active && !guideOpen.value && workspace.value?.isEmpty)
const showChat = computed(() => chatOpen.value && !practiceSession.value.active && !(mobile.value && spineOpen.value))

// 只在空/非空边界切换。手动收起后，键盘和窗口高度变化都不会重新打开对话。
watch(mobile, (narrow) => {
  if (narrow && !mobileAgent.value)
    chatOpen.value = false
}, { flush: 'sync' })
watch(mobileAgent, (empty, wasEmpty) => {
  if (empty)
    chatOpen.value = true
  else if (wasEmpty && mobile.value && !practiceSession.value.active && !workspace.value?.isEmpty)
    chatOpen.value = false
})
let pendingGraph: CanvasGraph | null = null
let autosaveTimer: ReturnType<typeof setTimeout> | null = null
let autosaveFirstAt = 0
/** 恢复历史版本后的那次保存要保留「当前」版本钉 */
let keepHistoryPinOnce = false
/** 版本冲突弹窗 */
const conflictOpen = ref(false)
const conflictBusy = ref(false)

const saveLabel = computed(() => {
  if (canvasMergeUploading.value && (saveState.value === 'dirty' || saveState.value === 'idle'))
    return t('上传中…')
  switch (saveState.value) {
    case 'dirty': return t('未保存')
    case 'saving': return t('保存中…')
    case 'error': return t('保存失败')
    case 'conflict': return t('版本冲突')
    case 'saved': return `${t('已保存')} ${formatTime(savedAt.value)}`
    default: return canvasId.value ? t('已保存') : t('新草稿')
  }
})

function formatTime(ts: number) {
  if (!ts)
    return ''
  const d = new Date(ts * 1000)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function notify(title: string, color: 'neutral' | 'error' | 'warning' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

function isPlaceholderName(name: string) {
  const n = name.trim()
  return !n || n === '未命名草稿' || n === t('未命名草稿')
}

function pickName(...candidates: unknown[]) {
  for (const item of candidates) {
    if (typeof item === 'string' && item.trim())
      return item.trim()
  }
  return ''
}

function nameFromCanvas(data: CanvasDetail & { title?: string, project_name?: string, project?: { name?: string } }) {
  return pickName(data.name, data.title, data.project_name, data.project?.name)
}

async function fetchProjectName(projectId: number) {
  if (!projectId)
    return ''
  const res = await projectApi.get(projectId)
  if (!res?.success || !res.data)
    return ''
  return pickName(res.data.project?.name, (res.data as { name?: string }).name)
}

async function dropTransientQuery() {
  if (route.query.name == null && route.query.project_id == null)
    return
  await router.replace({ query: { ...route.query, name: undefined, project_id: canvasId.value ? undefined : route.query.project_id } })
}

async function resolveDisplayName(canvasName: string, projectId: number) {
  if (!isPlaceholderName(canvasName))
    return canvasName
  if (nameHint)
    return nameHint
  const projectName = await fetchProjectName(projectId)
  return projectName || canvasName || t('未命名草稿')
}

async function load() {
  readonly.value = false
  teamShared.value = false
  if (!canvasId.value) {
    if (projectIdHint) {
      const projectName = nameHint || await fetchProjectName(projectIdHint)
      if (projectName) {
        draftName.value = projectName
        savedName.value = projectName
      }
    }
    await dropTransientQuery()
    void considerSpine(boundProjectId.value)
    return
  }
  loading.value = true
  const res = await canvasApi.get(canvasId.value)
  if (!res?.success || !res.data) {
    loading.value = false
    graphHold.value = false
    notify(res?.message || t('画布不存在或已删除'), 'error')
    canvasId.value = 0
    await router.replace({ query: {} })
    return
  }
  readonly.value = Boolean(res.data.readonly)
  readonlyOwner.value = res.data.owner_nickname || ''
  teamShared.value = Boolean(res.data.team_shared)
  canvasOwnerId.value = Number(res.data.user_id) || 0
  if (readonly.value)
    chatOpen.value = false
  boundProjectId.value = res.data.project_id || boundProjectId.value
  const canvasName = nameFromCanvas(res.data)
  if (canvasName) {
    draftName.value = canvasName
    if (!isPlaceholderName(canvasName))
      savedName.value = canvasName
  }
  version.value = res.data.version
  historyVersionId.value = 0
  savedAt.value = res.data.updated_at
  saveMachine.value = createSaveMachine({ persisted: true })
  pendingGraph = res.data.graph || { nodes: [], edges: [] }
  if (pendingGraph.nodes?.some(node => node?.data?.requiresMediaSelection))
    notify(t('assets.lifecycle.reselect'), 'error')
  rememberNodeCount(res.data.graph)
  flushPendingGraph()
  loading.value = false
  const nextName = await resolveDisplayName(canvasName, boundProjectId.value)
  if (pageLeft)
    return
  draftName.value = nextName
  savedName.value = canvasName
  void considerSpine(boundProjectId.value)
  void refreshCommentMarks()
  await dropTransientQuery()
  if (nextName !== canvasName && !isPlaceholderName(nextName))
    markDirty()
}

/** ClientOnly 内的 workspace 可能晚于数据到达，两边就绪后再灌入 */
function flushPendingGraph() {
  if (!pendingGraph || !workspace.value)
    return
  workspace.value.loadGraph(pendingGraph)
  pendingGraph = null
  graphHold.value = false
}

watch(workspace, () => flushPendingGraph())

// 等旧图载入、Vue Flow 就绪后才落图，避免节点被 loadGraph 覆盖。
if (route.query.from === 'subject') {
  const target = canvasId.value
  const entry = String(route.query.entry || '')
  watch(booting, async (busy) => {
    if (busy)
      return
    const data = takeSubjectEntry(entry, target)
    if (route.query.entry === entry)
      void router.replace({ query: { ...route.query, from: undefined, entry: undefined } })
    if (!data || target !== canvasId.value || readonly.value || practiceSession.value.active) {
      notify(t('assets.subject.canvasOpenFailed'), 'error')
      return
    }
    const res = await subjectApi.get(data.id).catch(() => null)
    if (pageLeft || target !== canvasId.value)
      return
    const row = res?.success && res.data
    if (!row || (row.version || 1) < data.version || !workspace.value?.insertSubjectNode(data.kind, {
      id: row.id, name: row.name, version: data.version, lookName: data.lookName,
    })) {
      notify(t('assets.subject.canvasOpenFailed'), 'error')
      return
    }
    if (!target && !nameHint)
      draftName.value = row.name
    markDirty()
    notify(t('assets.subject.canvasAdded'))
  }, { flush: 'post', once: true })
}

/** Agent 页带 skill / asset 进入：有画布模板就整块载入，否则激活对话里的技能 */
let entryHintsApplied = false
async function applyEntryHints() {
  if (entryHintsApplied || !workspace.value || (!skillIdHint && !assetIdHint && !remakeHint && !timelineHint))
    return
  entryHintsApplied = true
  if (timelineHint) {
    await router.replace({ query: { ...route.query, from: undefined } })
    if (!pageLeft && workspace.value) {
      if (!nameHint)
        draftName.value = t('home.hero.edit')
      workspace.value.startTimeline()
    }
    return
  }
  if (skillIdHint) {
    // 私有 Skill 只能通过 /user/skill/:id 读；官方的两个接口都可以
    const res = await skillApi.mineDetail(skillIdHint).then(r => (r?.success ? r : skillApi.get(skillIdHint)))
    const skill = res?.success ? res.data : null
    if (skill?.graph && skill.graph_nodes > 0) {
      // 画布模板：整块载入，并把节点里的 {{prompt}} 换成灵感
      const hasPlaceholder = JSON.stringify(skill.graph).includes('{{prompt}}')
      workspace.value?.loadGraph(fillGraphPrompt(skill.graph, rawPrompt))
      if (!hasPlaceholder && rawPrompt)
        workspace.value?.insertTextNode(rawPrompt, t('灵感'))
      markDirty()
    }
    else if (skill) {
      onSkillStart({
        id: skill.id,
        title: skill.title,
        slug: skill.slug || `/skill/${skill.id}`,
        cover: skill.cover_url || '',
        description: skill.description || '',
        prompt: rawPrompt,
        example: skill.example || '',
        exampleAssets: skillExampleAssets(skill.example_assets),
        hasGuide: Boolean(skill.guide?.trim() || skill.output_format?.trim()),
      })
    }
    else if (rawPrompt) {
      workspace.value?.insertTextNode(rawPrompt, t('灵感'))
    }
    if (skill && draftName.value === t('未命名草稿')) {
      draftName.value = skill.title
      markDirty()
    }
  }
  if (remakeHint) {
    const draft = takeRemakeDraft(route.query.entry)
    await router.replace({ query: { ...route.query, from: undefined, entry: undefined, asset: undefined, prompt: undefined } })
    if (pageLeft || !workspace.value)
      return
    if (draft) {
      if (!nameHint)
        draftName.value = t('home.hero.remake')
      if (!workspace.value.prepareViralRemake(draft))
        notify(t('home.hero.remakeUnavailable'), 'error')
      return
    }
    // 旧链接只引入已保存的原片，不发起付费分析。
    const result = assetIdHint ? await assetApi.get(assetIdHint).catch(() => null) : null
    if (pageLeft || !workspace.value)
      return
    if (!result?.success || !result.data || !await assetSession.hold([result.data.id]) || !await workspace.value.openRemakeAsset(result.data)) {
      notify(t('home.hero.remakeUnavailable'), 'error')
    }
    else if (!nameHint) {
      draftName.value = t('home.hero.remake')
      markDirty()
    }
    return
  }
  else if (assetIdHint) {
    const res = await assetApi.get(assetIdHint)
    if (res?.success && res.data) {
      if (await assetSession.hold([res.data.id])) workspace.value?.addAssetNodeAtCenter(res.data)
    }
    else notify(t('assets.lifecycle.reselect'), 'error')
  }
  await router.replace({ query: { ...route.query, skill: undefined, asset: undefined, prompt: undefined } })
}
watch(workspace, async () => {
  try {
    await applyEntryHints()
  }
  finally {
    entryPending.value = false
  }
})

function markDirty() {
  if (loading.value || readonly.value)
    return
  // 跟练期间画布上的改动全是练习数据：不标脏、不自动保存（退出时整张还原）
  if (practiceSession.value.active)
    return
  saveMachine.value = markChanged(saveMachine.value)
  // 冲突期间不自动存：拿旧 version 只会一直失败，等用户在弹窗里选
  if (!saveMachine.value.conflict)
    scheduleAutosave()
}

function clearAutosave() {
  if (autosaveTimer)
    clearTimeout(autosaveTimer)
  autosaveTimer = null
}

/** 空画布保护：服务端上这张画布最近一次载入 / 保存有多少节点；变成 0 个时自动保存只暂停不覆盖 */
let savedNodeCount = 0
let wipeWarned = false
let graphSizeWarned = false
let graphNearWarned = false
let blobSaveWarned = false
function rememberNodeCount(graph?: { nodes?: unknown[] } | null) {
  savedNodeCount = Array.isArray(graph?.nodes) ? graph!.nodes!.length : 0
  wipeWarned = false
}

/** 防抖 AUTOSAVE_DELAY_MS，但连续改动时从第一次改动算起最多等 AUTOSAVE_MAX_WAIT_MS */
function scheduleAutosave() {
  const now = Date.now()
  if (autosaveTimer)
    clearTimeout(autosaveTimer)
  else
    autosaveFirstAt = now
  const delay = autosaveDelayMs(now, autosaveFirstAt)
  autosaveTimer = setTimeout(() => {
    autosaveTimer = null
    void save()
  }, delay)
}

/** 保存串行化：同一时刻只有一个请求在飞，途中再触发的合并成完成后的下一次（新建画布也不会建出两张） */
const saver = createSerialRunner(runSave)

function save(manual = false, keepHistoryPin = false): Promise<void> {
  if (manual && booting.value) {
    notify(t('加载中…'))
    return Promise.resolve()
  }
  const gate = gateCanvasSave({
    loading: loading.value,
    readonly: readonly.value,
    practice: practiceSession.value.active,
    conflict: saveMachine.value.conflict,
  })
  if (gate.action === 'skip')
    return Promise.resolve()
  // 跟练期间不落库：手点保存只提示一句，跟练数据不进画布版本
  if (gate.action === 'practice') {
    if (manual)
      notify(t('跟练中不会保存：退出会把画布还原到跟练前的样子'))
    return Promise.resolve()
  }
  if (gate.action === 'conflict') {
    if (manual)
      conflictOpen.value = true
    return Promise.resolve()
  }
  if (keepHistoryPin)
    keepHistoryPinOnce = true
  return saver.request(manual)
}

/**
 * 本地片段还在时不能把画布写成「已保存」：刷新后 blob 地址会失效。
 * 上传中就等它结束；已经失败的再补传一次。仍然传不上就停住并说明原因。
 */
async function settleLocalMedia(manual: boolean) {
  if (hasPendingMergeUploads() || canvasMergeUploading.value) {
    try {
      await flushMergeUploads()
    }
    catch {
      // 某一段失败了，下面再补传还留在节点上的本地地址
    }
  }
  if (workspace.value?.hasBlobMedia()) {
    try {
      await workspace.value.replaceBlobMedia()
    }
    catch {
      // 补传自己吞掉单段失败，这里只防它抛出后把保存流程打断
    }
  }
  if (!workspace.value?.hasBlobMedia()) {
    blobSaveWarned = false
    return true
  }
  if (manual || !blobSaveWarned) {
    blobSaveWarned = true
    notify(t('canvas.media.localClipBlocked'), 'error')
  }
  return false
}

/** 保存失败时判断是否乐观锁冲突：后端只给文案，文案对不上时再比一次服务端 version */
async function detectVersionConflict(message?: string) {
  if (isCanvasVersionConflictMessage(message))
    return true
  if (!canvasId.value)
    return false
  const latest = await canvasApi.get(canvasId.value)
  return Boolean(latest?.success && latest.data && latest.data.version !== version.value)
}

// 另一标签切换空间时保留本地画布和修改计数，切回原账号和空间后继续保存。
watch(workspaceChanged, (changed) => {
  if (changed) {
    clearAutosave()
    notify(t('assets.lifecycle.workspaceChanged'), 'warning')
  }
  else if (hasPendingChanges(saveMachine.value)) scheduleAutosave()
})

async function runSave(manual: boolean) {
  if (!workspaceCurrent()) {
    if (manual) notify(t('assets.lifecycle.workspaceChanged'), 'warning')
    return
  }
  if (loading.value || saveMachine.value.conflict)
    return
  // 自动保存只在确有改动时发；手动保存没改动也发（新建画布 / 记一条版本快照）
  if (!manual && !hasPendingChanges(saveMachine.value))
    return
  // 分割 / 裁剪先是本地地址。先等正在传的，再把没传上的补传一次，然后才写画布。
  if (!await settleLocalMedia(manual))
    return
  saveMachine.value = beginSave(saveMachine.value)
  const graph = workspace.value?.getGraph()
  if (!graph) {
    saveMachine.value = releaseSave(saveMachine.value)
    return
  }
  // graph 2MB 硬上限（API.md 1.2）：超了后端会拒，这里先拦并说明原因
  if (isGraphOverLimit(graph)) {
    if (manual || !graphSizeWarned) {
      graphSizeWarned = true
      const names = graphHeavyNames(graph)
      notify(names ? t('canvas.graph.tooLargeDetail', { names }) : t('canvas.graph.tooLarge'), 'error')
    }
    saveMachine.value = releaseSave(saveMachine.value)
    return
  }
  graphSizeWarned = false
  if (isGraphNearLimit(graph)) {
    if (manual || !graphNearWarned) {
      graphNearWarned = true
      const names = graphHeavyNames(graph)
      notify(names ? t('canvas.graph.nearLimitDetail', { names }) : t('canvas.graph.nearLimit'), 'warning')
    }
  }
  else {
    graphNearWarned = false
  }
  // 空画布保护：曾有内容的画布现在一个节点都没有——自动保存只暂停并提示，手动保存要确认
  if (canvasId.value && isSuspiciousWipe(savedNodeCount, graph.nodes?.length ?? 0)) {
    if (!manual) {
      if (!wipeWarned) {
        wipeWarned = true
        notify(t('画布几乎空了，已暂停自动保存；确定要清空请手动保存'), 'error')
      }
      saveMachine.value = releaseSave(saveMachine.value)
      return
    }
    const ok = await confirm({
      message: t('画布几乎空了，保存会覆盖服务端上的 {n} 个节点，确定要清空吗？', { n: savedNodeCount }),
      confirmText: t('清空并保存'),
      danger: true,
    })
    if (!ok) {
      saveMachine.value = releaseSave(saveMachine.value)
      return
    }
  }
  // 等待本地媒体或清空确认期间，发请求的账号和空间可能已经变化。
  if (!workspaceCurrent()) {
    saveMachine.value = releaseSave(saveMachine.value)
    return
  }
  clearAutosave()
  const snapshot = manual
  const keepHistoryPin = keepHistoryPinOnce
  keepHistoryPinOnce = false
  const name = draftName.value.trim() || t('未命名草稿')
  // 只提交实际发生的改名。项目名是否随画布联动，由服务端按作者和项目状态判断。
  const renamed = !!canvasId.value && name !== savedName.value
  let outcome: SaveOutcome = 'ok'
  let createdNewProject = false
  try {
    if (!canvasId.value) {
      const creatingProject = !attachProjectId
      const res = await canvasApi.create({
        name,
        graph,
        ...(attachProjectId ? { project_id: attachProjectId } : {}),
      })
      if (!res?.success || !res.data)
        throw new Error(res?.message || t('创建画布失败'))
      if (creatingProject)
        createdNewProject = true
      canvasId.value = res.data.id
      version.value = res.data.version
      historyVersionId.value = 0
      savedAt.value = res.data.updated_at
      savedName.value = name
      boundProjectId.value = res.data.project_id || boundProjectId.value
      await router.replace({ query: { ...route.query, id: String(res.data.id), project_id: undefined, name: undefined } })
    }
    else {
      const res = await canvasApi.save(canvasId.value, { ...(renamed ? { name } : {}), graph, version: version.value, ...(snapshot ? { snapshot: true } : {}) })
      if (!res?.success || !res.data) {
        if (!await detectVersionConflict(res?.message))
          throw new Error(res?.message || t('保存失败'))
        outcome = 'conflict'
      }
      else {
        version.value = res.data.version
        if (res.data.frozen_works)
          notify(t('studio.publish.autoFrozen', { n: res.data.frozen_works }))
        if (!keepHistoryPin)
          historyVersionId.value = 0
        savedAt.value = res.data.updated_at
        savedName.value = name
      }
    }
    if (outcome === 'ok') assetSession.saved(collectClipAssetIds(graph.nodes ?? []))
    rememberNodeCount(graph)
  }
  catch (error) {
    outcome = 'error'
    notify((error as Error).message || t('保存失败'), 'error')
  }
  saveMachine.value = finishSave(saveMachine.value, outcome)
  if (outcome === 'conflict') {
    clearAutosave()
    conflictOpen.value = true
    return
  }
  if (outcome === 'ok' && (createdNewProject || (renamed && !teamShared.value)))
    noteSidebarProjects()
  // 保存途中又有改动、而对应的定时器已经在途中触发过（被合并掉了）时，补排一次
  if (needsFollowUp(saveMachine.value) && !autosaveTimer)
    scheduleAutosave()
}

/** 别人刚保存，自己这边没有未落库的改动：悄悄换成新版本，不打断正在看的位置 */
let peerAdoptSerial = 0
async function onPeerSaved(remoteVersion: number) {
  if (!workspaceCurrent() || !canvasId.value || !Number.isFinite(remoteVersion))
    return
  const machine = saveMachine.value
  if (hasPendingChanges(machine) || machine.inFlight || machine.conflict)
    return
  if (remoteVersion <= version.value)
    return
  const serial = ++peerAdoptSerial
  const res = await canvasApi.get(canvasId.value)
  if (serial !== peerAdoptSerial)
    return
  const again = saveMachine.value
  if (hasPendingChanges(again) || again.inFlight || again.conflict)
    return
  if (!res?.success || !res.data?.graph || res.data.version === version.value)
    return
  clearAutosave()
  version.value = res.data.version
  historyVersionId.value = 0
  savedAt.value = res.data.updated_at
  const canvasName = nameFromCanvas(res.data)
  if (!isPlaceholderName(canvasName)) {
    draftName.value = canvasName
    savedName.value = canvasName
  }
  workspace.value?.loadGraph({ ...res.data.graph, viewport: undefined }, { rebaseHistory: true })
  rememberNodeCount(res.data.graph)
}

/** 冲突：放弃本地改动，载入服务端最新版本 */
async function reloadLatestVersion() {
  if (conflictBusy.value || !canvasId.value)
    return
  conflictBusy.value = true
  try {
    const res = await canvasApi.get(canvasId.value)
    if (!res?.success || !res.data) {
      notify(res?.message || t('加载最新版本失败'), 'error')
      return
    }
    clearAutosave()
    version.value = res.data.version
    historyVersionId.value = 0
    savedAt.value = res.data.updated_at
    const canvasName = nameFromCanvas(res.data)
    if (!isPlaceholderName(canvasName)) {
      draftName.value = canvasName
      savedName.value = canvasName
    }
    workspace.value?.loadGraph(res.data.graph)
    rememberNodeCount(res.data.graph)
    saveMachine.value = resolveConflict(saveMachine.value, 'reload')
    conflictOpen.value = false
    notify(t('已载入最新版本'))
  }
  finally {
    conflictBusy.value = false
  }
}

/** 冲突：拉最新 version，用本地画布覆盖保存（记一条手动版本，对方的版本仍可在历史里找回） */
async function overwriteWithMine() {
  if (conflictBusy.value || !canvasId.value)
    return
  conflictBusy.value = true
  try {
    const res = await canvasApi.get(canvasId.value)
    if (!res?.success || !res.data) {
      notify(res?.message || t('获取最新版本失败'), 'error')
      return
    }
    version.value = res.data.version
    saveMachine.value = resolveConflict(saveMachine.value, 'overwrite')
    conflictOpen.value = false
    await save(true)
    if (saveState.value === 'saved')
      notify(t('已用你的版本覆盖'))
  }
  finally {
    conflictBusy.value = false
  }
}

function commitDraftName() {
  const value = draftName.value.trim()
  const next = value || t('未命名草稿')
  draftName.value = next
  if (next !== savedName.value)
    markDirty()
}

function onTitleKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' && event.key !== 'Escape')
    return
  event.preventDefault()
  if (event.key === 'Enter')
    commitDraftName()
  ;(event.target as HTMLInputElement).blur()
}

function onGlobalKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && brandOpen.value) {
    brandOpen.value = false
    return
  }
  if (event.key === 'Escape' && conflictOpen.value && !conflictBusy.value) {
    conflictOpen.value = false
    return
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    void save(true)
  }
}

/** 把模板 graph 里所有 {{prompt}} 占位换成灵感文本（先经 JSON 转义，避免破坏结构） */
function fillGraphPrompt(graph: CanvasGraph, prompt: string): CanvasGraph {
  const escaped = JSON.stringify(prompt).slice(1, -1)
  try {
    return JSON.parse(JSON.stringify(graph).replaceAll('{{prompt}}', escaped)) as CanvasGraph
  }
  catch {
    return graph
  }
}

// ---- 更多：导出 / 导入 / 存为 Skill ----
const moreOpen = ref(false)
const importInput = ref<HTMLInputElement | null>(null)
const skillEditorOpen = ref(false)
const skillPreset = ref<{ title: string, prompt: string, cover_url: string, cover_asset_id?: number, description: string } | null>(null)
const skillNodeCount = ref(0)

const devLibtv = import.meta.dev
const CanvasLibtvImport: Component | null = devLibtv
  ? defineAsyncComponent(() => import('~/components/canvas/CanvasLibtvImport.vue'))
  : null
const libtvImportOn = ref(devLibtv && import.meta.client ? libtvImportEnabled(localStorage) : true)
const libtvOpen = ref(false)

function toggleLibtvImport() {
  libtvImportOn.value = !libtvImportOn.value
  setLibtvImportEnabled(localStorage, libtvImportOn.value)
  if (!libtvImportOn.value)
    libtvOpen.value = false
}

function openLibtvImport() {
  moreOpen.value = false
  if (blockedByPractice())
    return
  libtvOpen.value = true
}

async function beforeLibtvImport() {
  if (saveMachine.value.inFlight) {
    notify(t('保存中…'))
    return false
  }
  if (blockedByPractice())
    return false
  return confirmLeaveCanvas()
}

function openImportedCanvas(id: number) {
  saveMachine.value = createSaveMachine()
  window.location.assign(localePath({ path: '/canvas', query: { id: String(id) } }))
}

function onDocumentClick(event: MouseEvent) {
  const target = event.target as HTMLElement
  if (!target.closest('.canvas-more'))
    moreOpen.value = false
  if (!target.closest('.canvas-brand'))
    brandOpen.value = false
}

/** 离开当前画布前确认。回到主页、全部项目走路由守卫；创建新项目停在本页，要自己问一次 */
async function confirmLeaveCanvas() {
  const m = saveMachine.value
  if (!hasUnsavedChanges(m) && !workspace.value?.remakeUploading)
    return true
  return await confirm({
    title: t('离开画布'),
    message: m.conflict
      ? t('画布与其他地方的修改冲突，本地修改尚未保存，确定离开？')
      : t('画布还有未保存的修改，确定离开？'),
    confirmText: t('离开'),
    danger: true,
  })
}

function goCanvasHome() {
  brandOpen.value = false
  void navigateTo(localePath('/'))
}

function goAllProjects() {
  brandOpen.value = false
  void navigateTo(localePath('/projects'))
}

function exportCanvas() {
  moreOpen.value = false
  const graph = workspace.value?.getGraph()
  if (!graph)
    return
  const payload = { format: 'easytv-canvas', version: 1, name: draftName.value, exported_at: new Date().toISOString(), graph }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${(draftName.value || 'canvas').replace(/[\\/:*?"<>|]/g, '_')}.easytv.json`
  a.click()
  URL.revokeObjectURL(url)
  notify(t('已导出画布文件'))
}

function pickImport() {
  moreOpen.value = false
  importInput.value?.click()
}

async function onImportFile(event: Event) {
  // 导入会整张替换画布，跟练的沙盒快照（进跟练那一刻的图）会被一起丢掉：跟练中不许导入
  if (blockedByPractice())
    return
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file)
    return
  let graph: CanvasGraph | null = null
  try {
    const parsed = JSON.parse(await file.text()) as { format?: string, graph?: CanvasGraph, nodes?: unknown[] }
    const candidate = parsed.format === 'easytv-canvas' ? parsed.graph : (Array.isArray(parsed.nodes) ? parsed as unknown as CanvasGraph : null)
    if (candidate && Array.isArray(candidate.nodes) && Array.isArray(candidate.edges))
      graph = candidate
  }
  catch {
    graph = null
  }
  if (!graph) {
    notify(t('不是有效的画布文件'), 'error')
    return
  }
  const current = workspace.value?.getGraph()
  if (current && current.nodes.length) {
    const ok = await confirm({ message: t('导入会替换当前画布的全部内容，继续？'), confirmText: t('替换'), danger: true })
    if (!ok)
      return
  }
  // 去掉别人账号里的任务状态与资产 ID，只保留内容、提示词与媒体地址
  for (const node of graph.nodes as Array<{ data?: Record<string, unknown> }>) {
    if (node.data) {
      for (const k of ['taskId', 'taskStatus', 'taskProgress', 'taskError', 'assetId', 'refAssetId', 'styleAssetId', 'markAssetId', 'markInkAssetId', 'voiceAssetId', 'castAssetId', 'setAssetId'])
        delete node.data[k]
    }
  }
  workspace.value?.loadGraph(graph)
  markDirty()
  notify(t('已导入 {n} 个节点', { n: graph.nodes.length }))
}

async function saveAsSkill() {
  moreOpen.value = false
  if (!canvasId.value || hasPendingChanges(saveMachine.value))
    await save(true)
  if (!canvasId.value)
    return
  const graph = workspace.value?.getGraph()
  const nodes = (graph?.nodes ?? []) as Array<{ data?: { kind?: string, assetId?: number, content?: string, prompt?: string, label?: string } }>
  const lines = nodes
    .filter(n => n.data && n.data.kind !== 'group')
    .map(n => (n.data!.kind === 'text' ? n.data!.content : n.data!.prompt) || '')
    .filter(Boolean)
  const firstImage = nodes.find(n => n.data?.kind === 'image' && n.data.content && /^(https?:)?\/|^\//.test(n.data.content))
  skillPreset.value = {
    title: draftName.value,
    prompt: lines.length ? `${lines.join('\n')}\n{{prompt}}` : '{{prompt}}',
    cover_url: firstImage?.data?.content || '',
    cover_asset_id: firstImage?.data?.assetId || undefined,
    description: t('由画布「{name}」生成的模板', { name: draftName.value }),
  }
  skillNodeCount.value = nodes.filter(n => n.data && n.data.kind !== 'group').length
  skillEditorOpen.value = true
}

// ---- 只读分享 ----
const shareOpen = ref(false)
const publishOpen = ref(false)

async function openShare() {
  if (blockedByPractice())
    return
  if (!canvasId.value) {
    await save(true)
    if (!canvasId.value)
      return
  }
  shareOpen.value = true
}

async function openPublish() {
  if (blockedByPractice())
    return
  if (!canvasId.value)
    await save(true)
  publishOpen.value = true
}

// ---- 版本历史 ----
const historyOpen = ref(false)

function openHistory() {
  if (blockedByPractice())
    return
  if (!canvasId.value) {
    notify(t('画布保存后才会有版本记录'))
    return
  }
  historyOpen.value = true
}

function onRestored(detail: CanvasDetail, from?: { id: number }) {
  historyVersionId.value = from?.id ?? 0
  const restoredName = nameFromCanvas(detail)
  draftName.value = isPlaceholderName(restoredName)
    ? (draftName.value || restoredName || t('未命名草稿'))
    : restoredName
  workspace.value?.loadGraph(detail.graph)
  clearAutosave()
  // 恢复出来的内容还没落库：记一次改动，保存失败时离开页面也会被拦住
  saveMachine.value = markChanged(saveMachine.value)
  void nextTick(() => save(false, true))
}

/** 回到一张空白画布，第一次保存时再生成新项目 */
function resetToNewProject() {
  if (mobile.value)
    chatOpen.value = true
  assetSession.reset()
  clearAutosave()
  attachProjectId = 0
  canvasId.value = 0
  boundProjectId.value = 0
  version.value = 1
  historyVersionId.value = 0
  savedAt.value = 0
  const blank = t('未命名草稿')
  draftName.value = blank
  savedName.value = blank
  readonly.value = false
  readonlyOwner.value = ''
  teamShared.value = false
  canvasOwnerId.value = 0
  spineOpen.value = false
  spineDismissedFor = 0
  commentOpen.value = false
  commentNodeId.value = ''
  canvasOpenComments.value = 0
  canvasCommentMarks.value = {}
  shareOpen.value = false
  publishOpen.value = false
  historyOpen.value = false
  skillEditorOpen.value = false
  conflictOpen.value = false
  moreOpen.value = false
  loading.value = false
  graphHold.value = false
  pendingGraph = null
  rememberNodeCount(null)
  wipeWarned = false
  graphSizeWarned = false
  graphNearWarned = false
  blobSaveWarned = false
  saveMachine.value = createSaveMachine()
  workspace.value?.loadGraph({ nodes: [], edges: [] })
  void nextTick(() => {
    if (!canvasId.value)
      saveMachine.value = createSaveMachine()
  })
}

async function createNewProject() {
  brandOpen.value = false
  if (blockedByPractice())
    return
  if (saveMachine.value.inFlight) {
    notify(t('保存中…'))
    return
  }
  if (!(await confirmLeaveCanvas()))
    return
  resetToNewProject()
  const path = localePath('/canvas')
  if (route.path !== path || Object.keys(route.query).length > 0)
    await router.replace({ path, query: {} })
}

async function deleteCurrentProject() {
  brandOpen.value = false
  if (blockedByPractice())
    return
  if (saveMachine.value.inFlight) {
    notify(t('保存中…'))
    return
  }
  const pid = boundProjectId.value
  if (!pid) {
    notify(t('canvas.page.saveBeforeDelete'))
    return
  }
  if (!workspaceCurrent()) return
  const detail = await projectApi.get(pid)
  if (!workspaceCurrent()) return
  const project = detail?.data?.project
  if (!detail?.success || !project) {
    notify(detail?.message || t('删除失败'), 'error')
    return
  }
  if (!canRemove(project)) {
    notify(t('canvas.page.deleteOwnOnly'), 'error')
    return
  }
  const name = project.name || draftName.value.trim() || t('未命名草稿')
  if (!(await trashProject({ ...project, name })))
    return
  notify(t('已移到回收站'))
  clearAutosave()
  saveMachine.value = createSaveMachine()
  await navigateTo(localePath('/projects'))
}

// ---- 对话栏与画布联动 ----
function onChatInsertText(text: string, label?: string) {
  if (blockedByPractice())
    return
  workspace.value?.insertTextNode(text, label)
}

function onChatInsertImages(items: { label: string, prompt: string, ratio?: string, group?: string }[], fromText?: { text: string, label?: string }, subjects?: SubjectUse[]) {
  if (blockedByPractice())
    return
  const fromId = fromText?.text
    ? workspace.value?.insertTextNode(fromText.text, fromText.label) || undefined
    : undefined
  workspace.value?.insertImageNodes(items, fromId, subjects)
}

function onChatInsertAudios(items: { label: string, prompt: string, group?: string }[]) {
  if (blockedByPractice())
    return
  workspace.value?.insertAudioNodes(items)
}

function onChatResetBrief() {
  workspace.value?.resetBriefPlaced()
}

async function onChatGenerateMedia(req: { kind: 'image' | 'video' | 'audio', prompt: string, model: string, subjects?: SubjectUse[], ratio?: string, seconds?: number, resolution?: string, label?: string, refs?: Array<{ assetId?: number, url: string, name?: string }> }, opts?: { onTask?: (taskId: number, nodeId?: string) => void, onDone?: (report: ChatMediaReport) => void }) {
  // 跟练期间对话栏不出片（CanvasChat 已禁用发送，这里是第二道）：回失败即可，没有任务被创建
  if (blockedByPractice()) {
    opts?.onDone?.({ ok: false })
    return
  }
  try {
    const result = await workspace.value?.generateFromChat(req, { onTask: opts?.onTask })
    opts?.onDone?.(result || { ok: false })
  }
  catch {
    opts?.onDone?.({ ok: false })
  }
}

/** 出片等待到时但任务还在跑：让画布盯着节点，后端给出终态再回调对话栏 */
function onChatTrackMedia(nodeId: string, taskId: number, done: (report: ChatMediaReport | null) => void) {
  workspace.value?.trackChatMedia(nodeId, taskId, done)
}

async function onChatGenerateBrief(groups: string[], opts?: { models?: { image?: string, audio?: string, video?: string }, limit?: number, shouldStop?: () => boolean, onProgress?: (row: { index: number, total: number, label: string, status: 'start' | 'ok' | 'fail' }) => void, onDone?: (report: { ok: number, failed: number, total: number, stopped?: boolean }) => void }) {
  if (blockedByPractice()) {
    opts?.onDone?.({ ok: 0, failed: 0, total: 0 })
    return
  }
  try {
    const result = await workspace.value?.generateBriefPlaced(groups, { onProgress: opts?.onProgress, models: opts?.models, limit: opts?.limit, shouldStop: opts?.shouldStop })
    opts?.onDone?.(result || { ok: 0, failed: 0, total: 0 })
  }
  catch {
    opts?.onDone?.({ ok: 0, failed: 1, total: 1 })
  }
}

function onChatPlaceVideos(shots?: string[]) {
  if (blockedByPractice())
    return
  workspace.value?.placeBriefVideos(shots)
}

function onChatComposeBrief(opts?: BriefComposeOpts) {
  if (!workspace.value || blockedByPractice()) {
    opts?.onDone?.({ ok: false, error: 'needTwo' })
    return
  }
  void workspace.value.composeBrief(opts)
}

function briefQuote(groups?: string[], models?: { image?: string, audio?: string, video?: string }) {
  return workspace.value?.estimateBriefPlaced(groups, models) || { count: 0, points: 0 }
}

function onChatLocateNode(nodeId: string) {
  workspace.value?.locateNode(nodeId)
}

function onChatPickAsset(autoUpload: boolean, kind?: 'image' | 'video') {
  workspace.value?.pickAssetFromChat(autoUpload, kind)
}

/** 资产选择器（对话附件模式）选中的资产转成对话输入框上方缩略图 */
function onChatAssets(assets: Asset[]) {
  chat.value?.addAssetAttachments(assets)
}

function onChatStyle(style: { name?: string, prompt?: string } | null) {
  chat.value?.applyStyle(style)
}

// 画布助手（API.md 16）：对话栏读选中节点、把方案应用到画布
const assistSelection = computed(() => workspace.value?.selectionLabels ?? [])
const assistBridge: AssistBridge = {
  production: {
    audioSources: () => workspace.value?.composeAudioSources ?? [],
    estimate: (model, params, inputs) => workspace.value?.estimateProduction(model, params, inputs),
    read: id => workspace.value?.readProductionNode(id) ?? null,
    submit: async (node, prompt, signal) => workspace.value?.submitProductionNode(node, prompt, signal) ?? 0,
    wait: async (id, taskId, signal) => workspace.value?.waitProductionNode(id, taskId, signal) ?? null,
  },
  context: planIds => workspace.value?.assistContext(planIds) ?? [],
  mediaNodes: () => workspace.value?.assistMediaNodes() ?? [],
  apply: async (changes, generate, subjects, refs) => workspace.value
    ? await workspace.value.applyAssistChanges(changes, generate, subjects, refs)
    : { undoToken: 0, applied: 0, skipped: 0, generated: 0 },
  undo: token => workspace.value?.undoAssistChanges(token) ?? 'missing',
  citedNode: name => workspace.value?.citedNode(name) ?? null,
  generatePlaced: async ids => workspace.value
    ? await workspace.value.generatePlacedMedia(ids)
    : { undoToken: 0, applied: 0, skipped: ids.length, generated: 0 },
}

function onChatTask(task: GenerationTask) {
  chatOpen.value = true
  void nextTick(() => chat.value?.openAgentTask(task))
}

function onWorkspaceAssist() {
  chatOpen.value = true
  void nextTick(() => chat.value?.focusAssist())
}

async function onOpenDirector(nodeId: string) {
  if (!nodeId)
    return
  if (!readonly.value) {
    // 已存过的画布只在有改动时存（不为每次进导演台都记一条手动版本快照）；新草稿要先建出来
    await save(!canvasId.value)
    if (saveMachine.value.conflict || saveState.value === 'error')
      return
  }
  if (!canvasId.value) {
    notify(t('请先保存画布再打开导演台'), 'error')
    return
  }
  await navigateTo(localePath({
    path: '/canvas/director',
    query: { id: String(canvasId.value), node: nodeId },
  }))
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (hasUnsavedChanges(saveMachine.value) || workspace.value?.remakeUploading) {
    event.preventDefault()
    event.returnValue = ''
  }
}

/** 对话栏在新画布上选了技能：先把画布存下来，规划任务和拉片任务才挂得上这张画布 */
async function onChatEnsureSaved(done: (id: number) => void) {
  done(await assetSession.ensure())
}

/** 爆款拉片复刻：参考视频放到画布上，走和视频节点同一条拉片 */
async function onChatStartViral(
  req: import('~/utils/canvas-chat-compose').ViralChatRequest,
  done: (result: import('~/utils/canvas-chat-compose').ViralChatOutcome) => void,
) {
  await nextTick()
  try {
    done(workspace.value ? await workspace.value.startViralFromChat(req) : { status: 'failed' })
  }
  catch {
    done({ status: 'failed' })
  }
}

/** 技能库 / 首页「通过与 Agent 对话创建」：进画布后直接开技能教练 */
function consumeCreateSkill() {
  if (String(route.query.createSkill || '') !== '1')
    return
  const query = { ...route.query }
  delete query.createSkill
  void router.replace({ query })
  chatOpen.value = true
  let stop = () => {}
  stop = watch(chat, (instance) => {
    if (!instance)
      return
    stop()
    instance.startSkillAuthoring()
  }, { immediate: true, flush: 'post' })
}

/** 等画布和异步对话栏都就绪后，只交接一次。 */
function consumeChatEntry() {
  if (String(route.query.from || '') !== 'agent')
    return
  const draft = takeChatEntry(String(route.query.entry || ''))
  const query = { ...route.query }
  delete query.from
  delete query.entry
  void router.replace({ query })
  if (!draft)
    return
  chatOpen.value = true
  whenever(() => !booting.value && chat.value, (instance) => {
    void instance.acceptEntry(draft)
  }, { immediate: true, once: true, flush: 'post' })
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('beforeunload', onBeforeUnload)
  if (String(route.query.guide) === '1')
    guideOpen.value = true
  // 带 id 打开时跟练要等画布载完再进：跟练一进就给当前图拍快照、退出时按快照还原，
  // 抢在加载前拍到的是空图，退出会把用户的画布「还原」成空白。
  const practiceAfterLoad = canvasId.value > 0
  if (!practiceAfterLoad)
    consumePracticeQuery()
  hydrate()
  void refreshWallet()
  void load().finally(() => {
    if (practiceAfterLoad && !pageLeft)
      consumePracticeQuery()
  })
  consumeChatEntry()
  consumeCreateSkill()
})

onBeforeUnmount(() => {
  pageLeft = true
  document.removeEventListener('click', onDocumentClick)
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('beforeunload', onBeforeUnload)
  clearAutosave()
})

onBeforeRouteLeave(async (to) => {
  const toDirector = String(to.path).includes('/canvas/director')
    && Number(to.query.id) === canvasId.value
  if (toDirector)
    return true
  return await confirmLeaveCanvas()
})

function onResizeStart(event: PointerEvent) {
  event.preventDefault()
  const el = event.currentTarget as HTMLElement
  const editor = el.closest('.canvas-editor') as HTMLElement | null
  const total = editor?.clientWidth || window.innerWidth
  const startX = event.clientX
  const startPct = chatPct.value
  resizing.value = true
  el.setPointerCapture(event.pointerId)

  function onMove(move: PointerEvent) {
    const next = startPct - ((move.clientX - startX) / total) * 100
    chatPct.value = Math.min(chatMaxPct, Math.max(chatMinPct, next))
  }

  function onUp() {
    resizing.value = false
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', onUp)
    el.removeEventListener('pointercancel', onUp)
  }

  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
}
</script>

<template>
  <div
    ref="editorRoot"
    class="canvas-editor"
    :class="{ 'is-resizing': resizing, 'is-spine': spineOpen }"
    :style="{
      '--canvas-chat-pct': `${chatPct}%`,
      '--canvas-chat-min-width': `${CHAT_MIN_WIDTH}px`,
      '--chat-inset-left': `${chatInsets.left}px`,
      '--chat-inset-right': `${chatInsets.right}px`,
    }"
    :aria-busy="booting"
  >
    <Transition name="canvas-boot">
      <div v-if="booting" class="canvas-boot" role="status" :aria-label="t('加载中…')">
        <div class="canvas-boot__body">
          <span class="canvas-boot__spin" aria-hidden="true" />
          <p class="canvas-boot__label">{{ t('加载中…') }}</p>
        </div>
      </div>
    </Transition>
    <div class="canvas-editor__main">
      <header class="canvas-editor__bar">
        <div class="canvas-brand">
          <button
            type="button"
            class="canvas-editor__brand"
            :aria-expanded="brandOpen"
            aria-haspopup="menu"
            @click="brandOpen = !brandOpen"
          >
            <img src="/images/logo.svg" alt="" width="22" height="22">
            EasyTV
            <UIcon name="i-lucide-chevron-down" class="canvas-editor__brand-chevron" :class="{ 'is-open': brandOpen }" />
          </button>
          <div v-if="brandOpen" class="canvas-brand__menu" role="menu">
            <button type="button" role="menuitem" @click="goCanvasHome">{{ t('canvas.page.backHome') }}</button>
            <button type="button" role="menuitem" @click="goAllProjects">{{ t('全部项目') }}</button>
            <button type="button" role="menuitem" @click="createNewProject">{{ t('canvas.page.createProject') }}</button>
            <span class="canvas-brand__rule" />
            <button type="button" role="menuitem" @click="deleteCurrentProject">{{ t('canvas.page.deleteProject') }}</button>
          </div>
        </div>
        <span class="canvas-editor__sep" />
        <input
          v-model="draftName"
          class="canvas-editor__title"
          maxlength="40"
          :aria-label="t('草稿名称')"
          :readonly="readonly"
          @keydown.stop="onTitleKeydown"
          @blur="commitDraftName"
        >
        <span v-if="readonly" class="canvas-editor__save" data-state="readonly">
          {{ readonlyOwner ? t('只读 · {name} 的画布', { name: readonlyOwner }) : t('只读 · 队友的画布') }}
        </span>
        <template v-else>
          <span class="canvas-editor__sep" />
          <button
            v-if="boundProjectId"
            type="button"
            class="canvas-editor__save-btn"
            :aria-pressed="spineOpen"
            :aria-label="t('canvas.page.episodeCanvases')"
            @click="spineOpen ? closeSpine() : (spineOpen = true)"
          >
            <UIcon name="i-lucide-layout-grid" class="size-4" />
            <span class="canvas-tip canvas-tip--down">{{ t('canvas.page.episodeCanvases') }}</span>
          </button>
          <span v-if="teamShared" class="canvas-editor__save" data-state="team">
            {{ readonlyOwner ? t('{name} 的画布 · 可编辑', { name: readonlyOwner }) : t('队友的画布 · 可编辑') }}
          </span>
          <span v-if="workspaceChanged" class="canvas-editor__save" data-state="error" role="alert" :title="t('assets.lifecycle.workspaceChanged')">{{ t('assets.lifecycle.workspaceChanged') }}</span>
          <span v-else class="canvas-editor__save" :data-state="saveState">{{ saveLabel }}</span>
          <button
            type="button"
            class="canvas-editor__save-btn"
            :disabled="workspaceChanged || saveState === 'saving' || loading || booting"
            :aria-label="t('保存（Ctrl+S）')"
            @click="save(true)"
          >
            <UIcon name="i-lucide-save" class="size-3.5" />
            <span class="canvas-tip canvas-tip--down">{{ t('保存') }} <kbd>Ctrl+S</kbd></span>
          </button>
        </template>
      </header>
      <div class="canvas-editor__end">
        <button
          v-if="!chatOpen && !readonly && !practiceSession.active"
          ref="chatLauncher"
          type="button"
          class="canvas-editor__agent"
          :aria-label="t('打开对话')"
          @click="onWorkspaceAssist"
        >
          <UIcon name="i-lucide-sparkles" class="size-4" />
          Agent
          <span class="canvas-tip canvas-tip--down">{{ t('打开对话') }}</span>
        </button>
        <button
          v-if="!readonly && !practiceSession.active"
          type="button"
          class="canvas-editor__publish"
          :disabled="loading || booting"
          :aria-label="t('发布作品')"
          @click="openPublish"
        >
          <UIcon name="i-lucide-send" class="size-4" />
          {{ t('发布作品') }}
        </button>
        <div class="canvas-editor__tools">
          <div id="canvas-faces-slot" class="canvas-faces-slot" />
          <template v-if="!readonly">
            <button
              v-if="!teamShared"
              type="button"
              class="canvas-editor__save-btn"
              :disabled="loading"
              :aria-label="t('分享画布')"
              @click="openShare"
            >
              <UIcon name="i-lucide-share-2" class="size-4" />
              <span class="canvas-tip canvas-tip--down">{{ t('分享画布') }}</span>
            </button>
            <div class="canvas-more">
              <button type="button" class="canvas-editor__save-btn" :aria-label="t('更多')" :disabled="loading" @click="moreOpen = !moreOpen">
                <UIcon name="i-lucide-ellipsis" class="size-4" />
                <span class="canvas-tip canvas-tip--down">{{ t('更多') }}</span>
              </button>
              <div v-if="moreOpen" class="canvas-more__menu" :class="{ 'is-wide': devLibtv }">
                <button type="button" @click="saveAsSkill"><UIcon name="i-lucide-sparkles" class="size-4" />{{ t('存为 Skill') }}</button>
                <button type="button" @click="exportCanvas"><UIcon name="i-lucide-download" class="size-4" />{{ t('导出画布文件') }}</button>
                <button type="button" @click="pickImport"><UIcon name="i-lucide-upload" class="size-4" />{{ t('导入画布文件') }}</button>
                <ClientOnly v-if="devLibtv">
                  <span class="canvas-more__rule" />
                  <div class="canvas-more__switch">
                    <span>{{ t('canvas.page.libtvToggle') }}</span>
                    <button
                      type="button"
                      class="canvas-switch"
                      role="switch"
                      :aria-checked="libtvImportOn"
                      :aria-label="t('canvas.page.libtvToggle')"
                      :title="t('canvas.page.libtvLocal')"
                      @click.stop="toggleLibtvImport"
                    >
                      <span />
                    </button>
                  </div>
                  <button v-if="libtvImportOn" type="button" @click="openLibtvImport">
                    <UIcon name="i-lucide-clipboard-paste" class="size-4" />{{ t('canvas.page.libtvImport') }}
                  </button>
                </ClientOnly>
              </div>
              <input ref="importInput" type="file" accept="application/json,.json" hidden @change="onImportFile">
            </div>
          </template>
          <button
            v-if="canvasId"
            type="button"
            class="canvas-editor__save-btn"
            :class="{ 'is-count': canvasOpenComments > 0 }"
            :aria-label="canvasOpenComments ? t('{n} 条批注', { n: canvasOpenComments }) : t('批注')"
            @click="openComments()"
          >
            <UIcon name="i-lucide-message-square-text" class="size-4" />
            <span v-if="canvasOpenComments">{{ canvasOpenComments }}</span>
            <span class="canvas-tip canvas-tip--down">{{ t('查看和发表这张画布的批注') }}</span>
          </button>
          <span class="canvas-editor__sep" />
          <ClientOnly>
            <StudioUserMenu />
            <template #fallback>
              <span class="user-menu__trigger"><span class="user-menu__avatar user-menu__avatar--letter" /></span>
            </template>
          </ClientOnly>
        </div>
      </div>
      <BibleSpineBoard
        v-if="spineOpen && boundProjectId"
        class="canvas-spine"
        :project-id="boundProjectId"
        @close="closeSpine"
      />
      <ClientOnly>
        <CanvasWorkspace ref="workspace" :canvas-id="canvasId" :project-id="boundProjectId" :agent-queue="chat?.agentQueue" :chat-insets="chatInsets" :initial-prompt="initialPrompt" :readonly="readonly" :request-save="save" :chat-style-id="chat?.activeStyleId || 0" :chat-style-name="chat?.activeStyleName || ''" :inert="spineOpen" @change="markDirty" @history="openHistory" @comment="openComments" @assist="onWorkspaceAssist" @chat-task="onChatTask" @open-director="onOpenDirector" @chat-assets="onChatAssets" @chat-style="onChatStyle" @skill-start="onSkillStart" @peer-saved="onPeerSaved" />
        <template #fallback>
          <div class="canvas-editor__stage" />
        </template>
      </ClientOnly>
    </div>
    <div
      v-if="showChat && chatMode === 'docked' && !readonly"
      class="canvas-splitter"
      role="separator"
      aria-orientation="vertical"
      :aria-label="t('调整对话栏宽度')"
      @pointerdown="onResizeStart"
    />
    <!-- 收起只隐藏，保留草稿和进行中的回复，避免卸载触发任务取消。 -->
    <Transition v-if="!readonly" name="chat-panel">
      <div
        v-show="showChat"
        class="canvas-editor__chat-panel"
        :class="{ 'is-floating': chatMode !== 'docked', 'is-mobile-agent': mobileAgent }"
        :style="chatStyle"
      >
        <div class="canvas-editor__chat" data-guide="chat">
          <CanvasChat
            ref="chat"
            :canvas-id="canvasId"
            :assist="readonly ? null : assistBridge"
            :selection="assistSelection"
            :brief-quote="briefQuote"
            :practice="practiceSession.active"
            :mobile-agent="mobileAgent"
            :window-mode="chatMode"
            @window-mode="chatMode = $event"
            @window-gesture="adjustWindow"
            @close="minimizeChat"
            @insert-text="onChatInsertText"
            @insert-images="onChatInsertImages"
            @insert-audios="onChatInsertAudios"
            @reset-brief="onChatResetBrief"
            @generate-brief="onChatGenerateBrief"
            @generate-media="onChatGenerateMedia"
            @track-media="onChatTrackMedia"
            @place-videos="onChatPlaceVideos"
            @compose-brief="onChatComposeBrief"
            @pick-asset="onChatPickAsset"
            @open-style="workspace?.openStyleLibrary('chat')"
            @task-started="workspace?.refreshRunQueue()"
            @ensure-saved="onChatEnsureSaved"
            @start-viral="onChatStartViral"
            @locate-node="onChatLocateNode"
          />
        </div>
      </div>
    </Transition>
    <ClientOnly>
      <CanvasShareModal :open="shareOpen" :canvas-id="canvasId" @close="shareOpen = false" />
      <StudioPublishModal
        :open="publishOpen"
        :asset="null"
        :project-id="boundProjectId || undefined"
        :canvas-id="canvasId || undefined"
        @close="publishOpen = false"
      />
      <CanvasLibtvImport
        v-if="devLibtv && CanvasLibtvImport"
        :open="libtvOpen"
        :before-import="beforeLibtvImport"
        @close="libtvOpen = false"
        @imported="openImportedCanvas"
      />
      <StudioSkillEditor :open="skillEditorOpen" :skill="null" :preset="skillPreset" :canvas-id="canvasId" :canvas-nodes="skillNodeCount" @close="skillEditorOpen = false" />
      <CanvasHistoryPanel
        :open="historyOpen"
        :canvas-id="canvasId"
        :current-version="version"
        :current-version-id="historyVersionId"
        @close="historyOpen = false"
        @restored="onRestored"
      />
      <Teleport to="body">
        <div
          v-if="conflictOpen"
          class="studio-modal-mask studio-confirm-mask"
          @click.self="conflictOpen = false"
          @pointerdown.stop
        >
          <div class="studio-confirm" role="alertdialog" aria-modal="true" aria-labelledby="canvas-conflict-title">
            <header class="studio-confirm__head">
              <span class="studio-confirm__icon is-danger" aria-hidden="true">
                <UIcon name="i-lucide-alert-circle" class="size-4" />
              </span>
              <h2 id="canvas-conflict-title">{{ t('画布已在其他地方修改') }}</h2>
              <button type="button" class="studio-confirm__close" :aria-label="t('关闭')" :disabled="conflictBusy" @click="conflictOpen = false">
                <UIcon name="i-lucide-x" class="size-4" />
              </button>
            </header>
            <p>{{ t('这张画布在别的窗口或设备上保存过，自动保存已暂停。你可以载入最新版本（放弃本页未保存的修改），或用本页的内容覆盖（对方的版本仍可在版本历史里找回）。') }}</p>
            <div class="studio-confirm__actions is-wrap">
              <button type="button" class="studio-confirm__btn" :disabled="conflictBusy" @click="reloadLatestVersion">
                {{ t('重新加载最新版本') }}
              </button>
              <button type="button" class="studio-confirm__btn is-danger" :disabled="conflictBusy" @click="overwriteWithMine">
                {{ t('用我的版本覆盖') }}
              </button>
            </div>
          </div>
        </div>
      </Teleport>
    </ClientOnly>
    <ClientOnly>
      <CanvasGuideTour :open="guideOpen && !readonly" @close="closeGuide" />
    </ClientOnly>
    <ProjectCommentPanel
      :open="commentOpen"
      :project="commentProject"
      :canvas-id="commentNodeId ? canvasId : 0"
      :node-id="commentNodeId"
      :node-hint="commentNodeHint"
      @close="closeComments"
      @open-count-change="refreshCommentMarks"
      @locate="onLocateComment"
    />
    <StudioWalletPanel />
    <StudioPricingModal />
    <ClientOnly>
      <LazyStudioSettingsModal v-if="settingsMounted" />
    </ClientOnly>
  </div>
</template>

<style>
@import '~/assets/css/studio-parts/shell.css';
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
@import '~/assets/css/studio.css';
</style>
