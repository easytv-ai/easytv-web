<script setup lang="ts">
import { useCanvasAssetSource } from '~/composables/useCanvasAssetSource'
import { useStudioRemovalScope } from '~/composables/useStudioRemovalScope'
import { useAssetRemoval } from '~/composables/useAssetRemoval'
import { useAssetWorkspace } from '~/composables/useAssetWorkspace'
import { useAssetPickerSelection } from '~/composables/useAssetPickerSelection'
import { assetFilters, assetInProjectTrash, assetSourceTabs, defaultAssetSource, ownsAsset, type AssetSourceTab } from '~/utils/asset-library'
import { formatAssetDuration } from '~/utils/asset-format'
import assetApi from '~/api/asset'
import AssetProjectSelect from './AssetProjectSelect.vue'
import StudioSelect from '~/components/studio/StudioSelect.vue'
import type { Asset, AssetType } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { MEDIA_NAMES } from '~/composables/useCanvasMediaNames'
import { versionTag, assetBaseName, versionedName } from '~/utils/canvas-media-name'
import { nodeCandidateTime } from '~/utils/canvas-node-history'
import { vMediaHover } from '~/utils/media-hover'

const { t } = useI18n()
const canvasSource = useCanvasAssetSource()
const picking = ref(false)
let fileRequest: ReturnType<typeof capture> | undefined
const localePath = useLocalePath()
const { state: confirmState } = useConfirm()

/**
 * 项目内选择素材时优先展示本项目的生成历史。
 * - accept 限定可选类型
 * - 点卡片多选，确定后提交；删除需二次确认；放大看原图/视频/音频
 */
const props = withDefaults(defineProps<{
  open: boolean
  canvas?: boolean
  projectId?: number
  projectName?: string
  title?: string
  accept?: AssetType[]
  single?: boolean
  /** 打开即弹系统文件选择框 */
  autoUpload?: boolean
  /** 只用于此处新上传的业务附件。选择已有素材不会改变它的来源和用途。upload 走普通上传记录（发布成片）。 */
  uploadSource?: 'cover' | 'skill_video' | 'upload'
}>(), {
  title: '',
  accept: () => ['image', 'video', 'audio'],
  autoUpload: false,
})

const emit = defineEmits<{
  close: []
  pick: [assets: Asset[]]
  uploading: [value: boolean]
  /** 自动上传流程：选完文件即通知（右键上传据此先在画布落「上传中」占位节点） */
  'upload-start': [file: File]
  /** 自动上传失败 / 类型不符：通知工作区撤掉占位节点 */
  'upload-fail': []
}>()

const toast = useToast()
const { check: workspaceCurrent, changed: workspaceChanged } = useAssetWorkspace({
  onVisible() {
    if (!props.open || props.autoUpload) return
    if (!canvasSource.hasSession) selection.markStale()
    void load()
  },
})
const capture = useStudioRemovalScope(() => props.open && !workspaceChanged.value)
const uploading = ref(false)
watch(uploading, value => emit('uploading', value))
const keyword = ref('')
const { user } = useAuth()
const { teamId, canGenerate } = useWorkspace()
const pickerAssetsRev = useState('studio-picker-assets-rev', () => 0)
const canvasProject = inject<Ref<number> | null>('assetPickerProjectId', null)
const currentProject = computed(() => props.projectId || canvasProject?.value || undefined)
const initialSource = computed(() => props.canvas || currentProject.value ? defaultAssetSource : 'library')
const sourceFilter = ref<AssetSourceTab>(initialSource.value)
const projectMenuOpen = ref(false)
const projectChoice = ref(currentProject.value ?? -1)
// project_id=0 专指未关联项目。全部资产要省略这个参数。
const project = computed(() => projectChoice.value > 0 ? projectChoice.value : undefined)
const { remove, removeLabel, removing } = useAssetRemoval(() => props.open && !workspaceChanged.value ? sourceFilter.value : null)
const typeFilter = ref<AssetType | ''>('')
const fileInput = ref<HTMLInputElement | null>(null)
const body = ref<HTMLElement | null>(null)
const PAGE_SIZE_OPTIONS = [15, 20, 30] as const
const pageSize = ref<(typeof PAGE_SIZE_OPTIONS)[number]>(15)
const page = ref(1)
const total = ref(0)
const assets = ref<Asset[]>([])
const currentProjectName = computed(() => assets.value.find(item =>
  currentProject.value && (item.origin_project_id || item.project_id) === currentProject.value && item.origin_project_name,
)?.origin_project_name)
const loading = ref(false)
const jumpPage = ref('1')
const selection = useAssetPickerSelection(() => props.single)
const { selected, preview, selectionOrder, isPicked, togglePick } = selection
const names = inject(MEDIA_NAMES, null)
const grouped = ref(true)
const group = ref<Asset>()
let groupPage = 1
const comparing = ref(false)
const comparable = computed(() => selected.value.filter(item => item.type === 'video' || item.type === 'image'))
const compareBox = ref<HTMLElement>()

function displayName(item: Asset) {
  return names?.assetName(item) || assetBaseName(item)
}
function assetHint(item: Asset) {
  return [...new Set([versionedName(displayName(item), item.node_version), item.name, item.original_name].filter(Boolean))].join(' · ')
}
function assetStatus(item: Asset) {
  return [
    (item.version_count || 0) > 1 && versionTag(item.node_version),
    names?.index.value.unique.has(item.id) && t('canvas.candidates.current'),
    names?.index.value.used.has(item.id) && t('canvas.naming.used'),
    nodeCandidateTime(item.created_at),
  ].filter(Boolean).join(' · ')
}
function changeGroup(item?: Asset) {
  if (item) groupPage = page.value
  group.value = item
  page.value = item ? 1 : groupPage
  assets.value = []
  void load()
}
function comparePlay() {
  for (const video of compareBox.value?.querySelectorAll('video') || []) {
    video.currentTime = 0
    video.muted = true
    void video.play().catch(() => {})
  }
}
function choose(item: Asset) {
  selected.value = [item]
  comparing.value = false
}
let keywordTimer: number | undefined
let seq = 0

const TYPE_LABEL: Record<AssetType, string> = { image: t('图片'), video: t('视频'), audio: t('音频'), text: t('文本'), other: t('文件') }
const typeIcon = {
  image: 'i-lucide-image',
  video: 'i-lucide-video',
  audio: 'i-lucide-music',
  text: 'i-lucide-file-text',
  other: 'i-lucide-file',
}
/** 入口只收一种类型（风格封面只有图片）时，列表按这个类型向接口要满页，不在本地丢掉别的类型 */
const pinnedType = computed(() => props.accept.length === 1 ? props.accept[0] : '')
const tabs = computed(() => {
  if (pinnedType.value)
    return []
  return [
    { value: '' as const, label: t('全部') },
    ...props.accept.map(item => ({ value: item, label: TYPE_LABEL[item] })),
  ]
})
const acceptAttr = computed(() => props.accept.map(item => `${item}/*`).join(','))
const pageSizeItems = computed(() => PAGE_SIZE_OPTIONS.map(n => ({ value: n, label: `${n}${t('条/页')}` })))
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value) || 1))
/** 页码条：页数少时全列出来；多的时候当前页前后各留两页，首尾用省略号隔开 */
const pageTokens = computed(() => {
  const count = pageCount.value
  const current = page.value
  if (count <= 7)
    return Array.from({ length: count }, (_, index) => index + 1)
  const near = new Set<number>([1, count])
  for (let n = current - 2; n <= current + 2; n++) {
    if (n >= 1 && n <= count)
      near.add(n)
  }
  const sorted = [...near].sort((a, b) => a - b)
  const tokens: Array<number | 'gap'> = []
  for (const n of sorted) {
    const prev = tokens[tokens.length - 1]
    if (typeof prev === 'number' && n - prev > 1)
      tokens.push('gap')
    tokens.push(n)
  }
  return tokens
})
const busy = computed(() => loading.value && assets.value.length === 0)
const failed = ref(false)
let loadedPage = 1

function notify(title: string, color: 'neutral' | 'error' | 'success' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

async function load() {
  if (!workspaceCurrent()) return
  const current = ++seq
  const requested = page.value
  loading.value = true
  failed.value = false
  try {
    const q = keyword.value.trim()
    const type = typeFilter.value || pinnedType.value
    const res = await assetApi.list({
      page: page.value,
      page_size: pageSize.value,
      ...assetFilters(sourceFilter.value, type, q, project.value),
      group_versions: props.canvas && sourceFilter.value === 'generated' && grouped.value && !group.value ? 1 : undefined,
      versions_of: group.value?.id,
      alias_ids: q ? names?.aliasIDs(q) || undefined : undefined,
    })
    if (current !== seq || !workspaceCurrent())
      return
    if (!res?.success || !res.data) {
      page.value = loadedPage
      jumpPage.value = String(loadedPage)
      failed.value = assets.value.length === 0
      notify(res?.message || t('资产加载失败'), 'error')
      return
    }
    const rows = res.data.items ?? []
    assets.value = type ? rows : rows.filter(item => props.accept.includes(item.type))
    if (preview.value) preview.value = assets.value.find(item => item.id === preview.value?.id) ?? null
    if (body.value)
      body.value.scrollTop = 0
    total.value = res.data.total
    loadedPage = requested
    failed.value = false
    const last = Math.max(1, Math.ceil(total.value / pageSize.value) || 1)
    if (page.value > last) {
      page.value = last
      jumpPage.value = String(last)
      await load()
      return
    }
    jumpPage.value = String(page.value)
  }
  catch {
    if (current !== seq || !workspaceCurrent())
      return
    page.value = loadedPage
    jumpPage.value = String(loadedPage)
    failed.value = assets.value.length === 0
    notify(t('资产加载失败'), 'error')
  }
  finally {
    if (current === seq)
      loading.value = false
  }
}

function gotoPage(next: number) {
  const last = pageCount.value
  const n = Math.min(last, Math.max(1, Math.trunc(next) || 1))
  if (n === page.value && assets.value.length)
    return
  page.value = n
  jumpPage.value = String(n)
  void load()
}

function onPageSize(value: string | number) {
  const n = Number(value)
  if (!PAGE_SIZE_OPTIONS.some(size => size === n))
    return
  pageSize.value = n as (typeof PAGE_SIZE_OPTIONS)[number]
  page.value = 1
  jumpPage.value = '1'
  void load()
}

function onJumpKey(event: KeyboardEvent) {
  if (event.key !== 'Enter')
    return
  event.preventDefault()
  gotoPage(Number(jumpPage.value))
}

async function confirmPick() {
  if (picking.value || removing.value || uploading.value) return
  if (!selected.value.length) return
  const { valid } = capture()
  const items = [...selected.value]
  if (!valid()) return
  picking.value = true
  try {
    if (!canvasSource.hasSession && !await selection.validate(items, valid)) {
      if (valid()) {
        notify(t('assets.lifecycle.reselect'), 'error')
        await load()
      }
      return
    }
    const usable = await canvasSource.hold(items.map(item => item.id))
    if (!valid()) return
    if (!usable) {
      selected.value = []
      await load()
      return
    }
    if (items.length === selected.value.length && items.every((item, i) => selected.value[i]?.id === item.id))
      emit('pick', items)
  }
  finally {
    if (valid()) picking.value = false
  }
}

function pickFiles() {
  const input = fileInput.value
  if (!input)
    return
  fileRequest = capture()
  if (fileRequest.valid()) input.click()
  if (!props.autoUpload)
    return
  // 取消才关。不能靠窗口重新聚焦来判断：文件窗一打开窗口就会失焦再聚焦，
  // 过早 close 会把还没收到文件的 input 拆掉，选中的图就丢了。
  const onCancel = () => {
    window.clearTimeout(timer)
    if (props.open && !uploading.value)
      emit('close')
  }
  input.addEventListener('cancel', onCancel, { once: true })
  const timer = window.setTimeout(() => {
    input.removeEventListener('cancel', onCancel)
  }, 120_000)
}

async function onFilesChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const request = fileRequest
  fileRequest = undefined
  if (!request?.valid()) return
  if (!file) {
    if (props.autoUpload)
      emit('close')
    return
  }
  uploading.value = true
  if (props.autoUpload)
    emit('upload-start', file)
  try {
    const source = file.type.startsWith('video/') && props.uploadSource === 'cover' && props.accept.includes('video')
      ? 'skill_video'
      : props.uploadSource
    const res = source
      ? await assetApi.upload(file, undefined, source)
      : await canvasSource.upload(file)
    if (!source && res?.success && res.data) pickerAssetsRev.value++
    if (!request.valid()) return
    if (!res?.success || !res.data) {
      notify(res?.message || t('上传失败'), 'error')
      if (props.autoUpload) {
        emit('upload-fail')
        emit('close')
      }
      return
    }
    const uploaded = res.data
    if (!props.accept.includes(uploaded.type)) {
      notify(t('已上传，但此处只能使用{types}', { types: props.accept.map(k => TYPE_LABEL[k]).join('、') }), 'error')
      if (props.autoUpload) {
        emit('upload-fail')
        emit('close')
      }
      return
    }
    // 业务附件不会进入上传记录，上传成功直接交给发起表单。
    if (props.autoUpload || props.uploadSource) {
      emit('pick', [uploaded])
      return
    }
    notify(t('上传成功，已加入选中'), 'success')
    if (!isPicked(uploaded.id))
      togglePick(uploaded)
    page.value = 1
    jumpPage.value = '1'
    // 在其他项目中浏览不会改变上传归属，上传后回到实际目标。
    const target = uploaded.project_id === currentProject.value && uploaded.project_id ? uploaded.project_id : -1
    const refresh = projectChoice.value === target && sourceFilter.value === 'upload' && !keyword.value && !typeFilter.value
    projectChoice.value = target
    keyword.value = ''
    typeFilter.value = ''
    sourceFilter.value = 'upload'
    if (refresh) await load()
  }
  finally {
    if (request.valid()) uploading.value = false
  }
}

async function removeAsset(item: Asset) {
  const result = await remove([item])
  if (!result) return
  pickerAssetsRev.value++
  // 并发删除返回 missing 时该行也不能继续被选中；结果不明时由刷新确认列表。
  selection.discard(item.id)
  if (group.value?.id === item.id) {
    changeGroup()
    return
  }
  if (result.complete) assets.value = assets.value.filter(row => row.id !== item.id)
  await load()
}

function onKeydown(event: KeyboardEvent) {
  if (!props.open)
    return
  // 删除确认框开着时 Esc 交给确认框，只关确认框
  if (event.key !== 'Escape' || confirmState.value.open)
    return
  event.stopPropagation()
  if (projectMenuOpen.value) {
    projectMenuOpen.value = false
    return
  }
  if (comparing.value) {
    comparing.value = false
    return
  }
  if (preview.value) {
    preview.value = null
    return
  }
  emit('close')
}

function closeStalePicker() {
  if (!props.open) return
  seq++
  clearTimeout(keywordTimer)
  if (props.autoUpload && uploading.value) emit('upload-fail')
  uploading.value = picking.value = loading.value = false
  fileRequest = undefined
  assets.value = []
  selection.reset()
  notify(t('assets.lifecycle.workspaceChanged'), 'error')
  emit('close')
}
watch(workspaceChanged, (stale) => {
  if (stale) closeStalePicker()
}, { flush: 'sync' })

watch([() => props.open, teamId, () => user.value?.id, canGenerate], () => {
  uploading.value = picking.value = false
  fileRequest = undefined
}, { flush: 'sync' })

watch(() => props.open, (open) => {
  comparing.value = false
  group.value = undefined
  projectMenuOpen.value = false
  if (!open) {
    seq++
    clearTimeout(keywordTimer)
    return
  }
  if (workspaceChanged.value) {
    closeStalePicker()
    return
  }
  if (props.autoUpload) {
    nextTick(() => { if (props.open && workspaceCurrent()) pickFiles() })
    return
  }
  keyword.value = ''
  projectChoice.value = currentProject.value ?? -1
  sourceFilter.value = initialSource.value
  typeFilter.value = ''
  pageSize.value = 15
  selection.reset()
}, { immediate: true })

watch(currentProject, (id, previous) => {
  if (previous) selection.reset()
  if (previous || projectChoice.value === -1) projectChoice.value = id ?? -1
})

watch([() => props.open, typeFilter, sourceFilter, keyword, teamId, () => user.value?.id, project], ([open, type, source, , team, account, scope], [wasOpen, oldType, oldSource, , oldTeam, oldAccount, oldScope]) => {
  clearTimeout(keywordTimer)
  if (!open || props.autoUpload || workspaceChanged.value) return
  group.value = undefined
  comparing.value = false
  page.value = 1
  jumpPage.value = '1'
  const changedSpace = team !== oldTeam || account !== oldAccount
  if (changedSpace) selection.reset()
  if (!wasOpen || changedSpace || type !== oldType || source !== oldSource || scope !== oldScope) {
    // 切换来源时立即清空旧结果，避免加载中或请求失败后显示其他来源的素材。
    assets.value = []
    total.value = 0
    loadedPage = 1
    void load()
  }
  else {
    seq++
    keywordTimer = window.setTimeout(() => void load(), 320)
  }
}, { immediate: true })

onMounted(() => window.addEventListener('keydown', onKeydown, true))
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, true)
  window.clearTimeout(keywordTimer)
})
</script>

<template>
  <Teleport to="body">
    <input ref="fileInput" type="file" :accept="acceptAttr" hidden @change="onFilesChosen">
    <div v-if="open && !autoUpload" class="studio-modal-mask asset-picker-mask is-canvas" @click.self="emit('close')" @pointerdown.stop @keydown.stop>
      <div class="studio-modal asset-picker" role="dialog" aria-modal="true" aria-labelledby="asset-picker-title">
        <header class="picker-toolbar">
          <h2 id="asset-picker-title" class="picker-title">
            <UIcon name="i-lucide-images" class="size-5 shrink-0" />
            <span>{{ title || t('从资产库选择') }}</span>
          </h2>
          <div class="picker-scope">
            <AssetProjectSelect
              v-model="projectChoice"
              v-model:open="projectMenuOpen"
              class="picker-project"
              :current="currentProject"
              :current-name="projectName || currentProjectName"
              :workspace-current="workspaceCurrent"
            />
          </div>
          <div class="picker-filters">
            <div class="asset-picker__tabs picker-sources">
              <button
                v-for="tab in assetSourceTabs"
                :key="tab.source"
                type="button"
                :aria-pressed="sourceFilter === tab.source"
                :class="{ 'is-on': sourceFilter === tab.source }"
                @click="sourceFilter = tab.source"
              >
                {{ t(tab.source === 'library' && teamId ? 'assets.library.team' : tab.label) }}
              </button>
            </div>
            <div v-if="tabs.length" class="picker-types show-tags show-tags--filters show-tags--scroll">
              <button
                v-for="tab in tabs"
                :key="tab.value"
                type="button"
                :aria-pressed="typeFilter === tab.value"
                :class="{ 'is-on': typeFilter === tab.value }"
                @click="typeFilter = tab.value"
              >
                <UIcon :name="tab.value ? typeIcon[tab.value] : 'i-lucide-layout-grid'" class="size-3.5" />
                {{ tab.label }}
              </button>
            </div>
            <button
              v-if="canvas && sourceFilter === 'generated' && !group"
              type="button"
              class="group-toggle"
              :aria-label="t('canvas.naming.group')"
              :title="t('canvas.naming.group')"
              :aria-pressed="grouped"
              @click="grouped = !grouped; groupPage = 1; changeGroup()"
            >
              <UIcon name="i-lucide-layers" class="size-4" />
              <span>{{ t('canvas.naming.group') }}</span>
              <UIcon v-if="grouped" name="i-lucide-check" class="size-3.5" />
            </button>
          </div>
          <label class="projects-search asset-picker__search">
            <UIcon name="i-lucide-search" class="size-4" />
            <input v-model="keyword" type="search" autocomplete="off" :placeholder="t('搜索资产')" :aria-label="t('搜索资产')">
          </label>
          <NuxtLink :to="localePath({ path: '/assets', query: { source: sourceFilter } })" target="_blank" class="asset-picker__manage" :aria-label="t('管理资产')" :title="t('管理资产')">
            <UIcon name="i-lucide-external-link" class="size-4" />
            <span>{{ t('管理资产') }}</span>
          </NuxtLink>
          <button type="button" class="asset-picker__upload" :disabled="uploading" :aria-label="uploading ? t('上传中…') : t('上传')" @click="pickFiles">
            <UIcon name="i-lucide-upload" class="size-4" />
            <span>{{ uploading ? t('上传中…') : t('上传') }}</span>
          </button>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>
        <p v-if="uploadSource" class="picker-note">{{ t('assets.library.attachmentHint') }}</p>

        <div ref="body" class="asset-picker__body" :aria-busy="loading">
          <div v-if="group" class="version-tools">
            <button type="button" @click="changeGroup()">
              <UIcon name="i-lucide-arrow-left" />{{ t('canvas.naming.back') }}
            </button>
            <strong class="truncate">{{ group.node_name || displayName(group) }}</strong>
          </div>
          <div v-if="busy" class="asset-picker__grid" role="status" aria-busy="true">
            <div v-for="n in pageSize" :key="n" class="asset-picker__item asset-picker__item--skeleton" aria-hidden="true">
              <USkeleton class="asset-picker__thumb" />
              <USkeleton class="h-4 w-3/5" />
            </div>
          </div>
          <div v-else-if="failed && !assets.length" class="asset-picker__empty">
            <span class="asset-picker__empty-mark">
              <UIcon name="i-lucide-images" class="size-8" />
            </span>
            <strong>{{ t('资产加载失败') }}</strong>
            <button type="button" class="asset-picker__cta" @click="load">{{ t('重试') }}</button>
          </div>
          <div v-else-if="!assets.length" class="asset-picker__empty">
            <span class="asset-picker__empty-mark">
              <UIcon name="i-lucide-images" class="size-8" />
            </span>
            <template v-if="keyword.trim() || typeFilter">
              <strong>{{ t('common.shared.noMatch') }}</strong>
              <button type="button" class="asset-picker__cta" @click="keyword = ''; typeFilter = ''">{{ t('assets.library.clear') }}</button>
            </template>
            <template v-else-if="sourceFilter === 'library'">
              <strong>{{ t('assets.library.emptySaved') }}</strong>
              <p>{{ t('assets.library.emptyHint') }}</p>
            </template>
            <strong v-else-if="sourceFilter === 'generated'">{{ t('assets.library.noGenerated') }}</strong>
            <strong v-else>{{ t('assets.library.empty') }}</strong>
            <button v-if="project" type="button" class="asset-picker__cta" @click="projectChoice = -1">
              {{ t('全部资产') }}<UIcon name="i-lucide-arrow-right" class="size-4" />
            </button>
            <button v-if="sourceFilter === 'upload' && !keyword.trim() && !typeFilter" type="button" class="asset-picker__cta" :disabled="uploading" @click="pickFiles">
              <UIcon name="i-lucide-upload" class="size-4" />
              {{ uploading ? t('上传中…') : t('上传素材') }}
            </button>
          </div>
          <div v-else class="asset-picker__grid">
            <div
              v-for="item in assets"
              v-media-hover="item.type === 'video' ? resolveMediaUrl(item.url) : ''"
              :key="item.id"
              class="asset-picker__item"
              :class="{ 'is-on': isPicked(item.id) }"
              :title="assetHint(item)"
              @click="togglePick(item)"
            >
              <button type="button" class="picker-toggle" :aria-label="assetHint(item)" :aria-pressed="isPicked(item.id)" @click.stop="togglePick(item)" />
              <div class="asset-picker__thumb">
                <img v-if="item.type === 'image'" :src="resolveMediaUrl(item.url)" :alt="item.name" loading="lazy">
                <img v-else-if="item.type === 'video' && item.cover_url" :src="resolveMediaUrl(item.cover_url)" :alt="item.name" loading="lazy">
                <video v-else-if="item.type === 'video'" :src="resolveMediaUrl(item.url)" muted preload="metadata" />
                <UIcon v-else :name="item.type === 'audio' ? 'i-lucide-music' : 'i-lucide-file'" class="size-8" />
                <button v-if="canvas && (item.version_count || 0) > 1" type="button" class="version-mark version-stack" @click.stop="changeGroup(item)">
                  <UIcon name="i-lucide-layers" />{{ t('canvas.naming.count', { n: item.version_count }) }}
                </button>
                <span v-else-if="canvas && item.node_version" class="version-mark">{{ versionTag(item.node_version) }}</span>
                <em v-if="formatAssetDuration(item.duration)" class="asset-picker__time">{{ formatAssetDuration(item.duration) }}</em>
                <span class="asset-picker__check" :class="{ 'is-on': isPicked(item.id) }">
                  <template v-if="!single">{{ selectionOrder.get(item.id) }}</template>
                  <UIcon v-else-if="isPicked(item.id)" name="i-lucide-check" class="size-3.5" />
                </span>
                <span class="asset-picker__actions">
                  <button
                    v-if="canGenerate && removeLabel && ownsAsset(item, Number(user?.id), teamId)" type="button"
                    :disabled="removing || picking || assetInProjectTrash(item)"
                    :aria-label="assetInProjectTrash(item) ? t('assets.removal.recovering') : removeLabel"
                    :title="assetInProjectTrash(item) ? t('assets.removal.recovering') : removeLabel" @click.stop="removeAsset(item)"
                  >
                    <UIcon :name="assetInProjectTrash(item) ? 'i-lucide-lock' : sourceFilter === 'library' ? 'i-lucide-bookmark-minus' : 'i-lucide-trash-2'" class="size-3.5" />
                  </button>
                  <button type="button" :aria-label="t('放大')" @click.stop="preview = item">
                    <UIcon name="i-lucide-maximize-2" class="size-3.5" />
                  </button>
                </span>
              </div>
              <span class="asset-picker__name">
                <UIcon v-if="!pinnedType" :name="typeIcon[item.type]" class="size-3.5 shrink-0" />
                <span>{{ (item.version_count || 0) > 1 && item.name_manual ? item.node_name || displayName(item) : displayName(item) }}</span>
              </span>
              <span v-if="canvas || (!project && item.origin_project_name)" class="version-detail truncate">
                {{ [!project && item.origin_project_name, canvas && assetStatus(item)].filter(Boolean).join(' · ') }}
              </span>
            </div>
          </div>
        </div>

        <footer class="asset-picker__pager">
          <div class="picker-selection">
            <span class="asset-picker__count" aria-live="polite">{{ t('已选 {n}', { n: selected.length }) }}</span>
            <button v-if="canvas && comparable.length >= 2 && comparable.length <= 4" type="button" class="compare-action" @click="comparing = true">
              <UIcon name="i-lucide-columns-2" />{{ t('canvas.naming.compare') }}
            </button>
            <button v-if="selected.length" type="button" :aria-label="t('canvas.styleLibrary.deselect')" :title="t('canvas.styleLibrary.deselect')" @click="selected = []">
              <UIcon name="i-lucide-x" class="size-3.5" />
            </button>
          </div>
          <div class="asset-picker__pager-nav">
            <button type="button" :disabled="page <= 1 || loading" :aria-label="t('上一页')" @click="gotoPage(page - 1)">
              <UIcon name="i-lucide-chevron-left" class="size-4" />
            </button>
            <template v-for="(item, index) in pageTokens" :key="item === 'gap' ? `gap-${index}` : item">
              <span v-if="item === 'gap'" class="asset-picker__gap" aria-hidden="true">…</span>
              <button
                v-else
                type="button"
                class="asset-picker__page"
                :class="{ 'is-on': item === page }"
                :disabled="loading"
                :aria-current="item === page ? 'page' : undefined"
                @click="gotoPage(item)"
              >
                {{ item }}
              </button>
            </template>
            <button type="button" :disabled="page >= pageCount || loading" :aria-label="t('下一页')" @click="gotoPage(page + 1)">
              <UIcon name="i-lucide-chevron-right" class="size-4" />
            </button>
            <StudioSelect
              :model-value="pageSize"
              :options="pageSizeItems"
              :sr-label="t('每页条数')"
              size="compact"
              placement="up"
              @update:model-value="onPageSize"
            />
            <label class="asset-picker__jump">
              <span>{{ t('跳至') }}</span>
              <input
                v-model="jumpPage"
                type="text"
                inputmode="numeric"
                :aria-label="t('页码')"
                @keydown="onJumpKey"
              >
              <span>{{ t('页') }}</span>
              <span class="picker-position">/ {{ pageCount }}</span>
            </label>
          </div>
          <button type="button" class="asset-picker__ok" :disabled="!selected.length || picking || removing || uploading" @click="confirmPick">
            {{ t('确定') }}
          </button>
        </footer>
      </div>

      <div v-if="comparing" ref="compareBox" class="asset-picker__preview comparison" @click.self="comparing = false" @pointerdown.stop>
        <button type="button" class="asset-picker__preview-x" :aria-label="t('关闭')" @click="comparing = false"><UIcon name="i-lucide-x" /></button>
        <div class="compare-grid">
          <figure v-for="item in comparable" :key="item.id">
            <video v-if="item.type === 'video'" :src="resolveMediaUrl(item.url)" muted playsinline controls preload="metadata" />
            <img v-else :src="resolveMediaUrl(item.url)" :alt="displayName(item)">
            <figcaption>
              <span class="truncate">{{ versionedName(displayName(item), item.node_version) }}</span>
              <button type="button" @click="choose(item)">{{ t('canvas.naming.choose') }}</button>
            </figcaption>
          </figure>
        </div>
        <button v-if="comparable.some(row => row.type === 'video')" type="button" @click="comparePlay">{{ t('canvas.naming.replay') }}</button>
      </div>
      <div v-if="preview" class="asset-picker__preview" @click.self="preview = null" @pointerdown.stop>
        <button type="button" class="asset-picker__preview-x" :aria-label="t('关闭')" @click="preview = null">
          <UIcon name="i-lucide-x" class="size-5" />
        </button>
        <img v-if="preview.type === 'image'" :src="resolveMediaUrl(preview.url)" :alt="preview.name">
        <video v-else-if="preview.type === 'video'" :src="resolveMediaUrl(preview.url)" controls autoplay />
        <audio v-else-if="preview.type === 'audio'" :src="resolveMediaUrl(preview.url)" controls autoplay />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.version-tools, .version-tools button, .version-mark, .comparison figcaption { display:flex; align-items:center; gap:6px; }
.version-tools { margin-bottom:14px; gap:12px; }
.version-tools button, .comparison button:not(.asset-picker__preview-x) { padding:6px 10px; border-radius:8px; background:var(--st-hover); flex:none; font-size:12px; cursor:pointer; }
.group-toggle {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  height: 34px;
  padding-inline: 10px;
  cursor: pointer;
  font-size: 13px;
  color: var(--st-text-soft);
  border: 1px solid var(--st-border);
  border-radius: 8px;
}
.group-toggle:hover, .group-toggle[aria-pressed=true] {
  color: var(--st-text);
  background: var(--st-hover);
}
.version-mark { position:absolute; z-index:2; top:7px; right:7px; background:#0c1015c9; color:white; border-radius:7px; padding:3px 6px; font-size:11px; font-variant-numeric:tabular-nums; }
.version-stack { cursor:pointer; min-height:28px; }
.version-stack:hover, .version-stack:focus-visible { background:var(--st-on); color:var(--st-on-text); }
.version-detail { font-size:11px; color:var(--st-muted); margin-top:-5px; line-height:16px; }
.picker-selection button.compare-action { display:inline-flex; align-items:center; gap:4px; width:auto; padding:0 8px; white-space:nowrap; }
.comparison { display:flex; flex-direction:column; gap:16px; color:white; overflow:auto; }
.comparison button:not(.asset-picker__preview-x) { background:#f7f7f7; color:#181818; }
.compare-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); width:min(94vw,1200px); gap:14px; }
.compare-grid figure { margin:0; min-width:0; }
.compare-grid :is(img,video) { width:100%; height:30vh; max-width:100%; object-fit:contain; background:black; border-radius:10px; }
.comparison figcaption { justify-content:space-between; margin-top:6px; }
@media (max-width:640px) {
  .comparison { justify-content:flex-start; padding:48px 12px; }
  .compare-grid { grid-template-columns:1fr; }
}
.asset-picker__tabs { max-width: 100%; overflow-x: auto; scrollbar-width: none; }
.asset-picker__tabs button { flex: none; white-space: nowrap; }
.asset-picker__ok:disabled { opacity: .4; cursor: default; }
.picker-note { margin: 12px var(--gutter) 0; color: var(--st-text-soft); font-size: 12px; }
.asset-picker-mask.is-canvas {
  --gutter: clamp(14px, 2.2vw, 26px);
  padding: 12px;
  background: rgb(0 0 0 / 58%);
  backdrop-filter: none;
}

.is-canvas .asset-picker {
  width: min(1120px, 100vw - 24px);
  height: min(760px, 100dvh - 32px);
  border-radius: 20px;
  border: 1px solid var(--st-border);
  background: var(--st-pop);
  color: var(--st-text);
}

.picker-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(156px, 22%) minmax(160px, 27%) repeat(3, auto);
  align-items: center;
  gap: 8px 10px;
  padding: 20px var(--gutter) 0;
  border-bottom: 1px solid var(--st-border);
}

.picker-toolbar .picker-scope {
  min-width: 0;
  --ui-bg: var(--st-pop);
  --ui-bg-elevated: var(--st-hover);
  --ui-bg-accented: var(--st-border);
  --ui-border: var(--st-border);
  --ui-text: var(--st-text);
  --ui-text-highlighted: var(--st-text);
  --ui-text-dimmed: var(--st-text-soft);
}
.picker-toolbar .picker-title {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.35;
}

.picker-title > span:last-child, .is-canvas .asset-picker__name > span:last-child {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.picker-toolbar .asset-picker__search,
.picker-toolbar .asset-picker__manage,
.picker-toolbar .asset-picker__upload,
.picker-toolbar .trash-modal__close,
.is-canvas .asset-picker__ok {
  height: 36px;
  border-radius: 10px;
}

.picker-toolbar .asset-picker__search {
  width: 100%;
  order: 0;
  padding-inline: 12px;
}

.picker-toolbar .asset-picker__search:focus-within {
  border-color: var(--st-text-soft);
  box-shadow: none;
}

.picker-toolbar .asset-picker__search input { font-size: 13px; }
.picker-toolbar .asset-picker__manage { color: var(--st-text-soft); }
.picker-toolbar .trash-modal__close { width: 36px; }

.picker-toolbar .picker-filters {
  display: flex;
  grid-row: 2;
  grid-column: 1 / -1;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-width: 0;
}

.picker-toolbar .picker-sources {
  flex: 1;
  gap: 24px;
  min-width: 0;
  padding: 0;
  border-radius: 0;
  background: none;
}

.picker-toolbar .asset-picker__tabs button:not(.is-on) {
  color: var(--st-text-soft);
}

.picker-toolbar .picker-sources button {
  height: 52px;
  padding: 0;
  border-radius: 0;
  background: none;
  font-size: 14px;
}

.picker-toolbar .picker-sources button.is-on {
  color: var(--st-text);
  box-shadow: inset 0 -2px currentColor;
}

.picker-toolbar .picker-types {
  max-width: 48%;
  margin-bottom: 6px;
}

.picker-toolbar .picker-types button {
  display: flex;
  align-items: center;
  gap: 6px;
}

.picker-toolbar .asset-picker__tabs button:hover, .picker-toolbar .asset-picker__manage:hover {
  color: var(--st-text);
}

.is-canvas :is(button, a):focus-visible {
  outline: 2px solid var(--st-text);
  outline-offset: -2px;
}

.is-canvas .asset-picker__body {
  padding: 18px var(--gutter) 22px;
}

.is-canvas .asset-picker__grid {
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 18px 16px;
}

.asset-picker__item {
  position: relative;
  min-width: 0;
}

.picker-toggle {
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: 12px;
  background: transparent;
  cursor: pointer;
}

.is-canvas .asset-picker__item .asset-picker__thumb {
  aspect-ratio: 3 / 2;
  border-radius: 12px;
}

.is-canvas .asset-picker__item:not(.is-on) .asset-picker__thumb {
  box-shadow: 0 0 0 1px var(--st-border);
}

.is-canvas .asset-picker__item:not(.is-on):hover .asset-picker__thumb {
  box-shadow: 0 0 0 1px var(--st-text-soft);
}

.is-canvas .asset-picker__check {
  color: #111;
  font-size: 12px;
  font-weight: 600;
}

.is-canvas .asset-picker__check.is-on {
  background: white;
}

.is-canvas .asset-picker__time { pointer-events: none; }

@media (hover: hover) and (pointer: fine) {
  .is-canvas .asset-picker__item:not(:hover, :focus-within) .asset-picker__actions {
    visibility: hidden;
  }
}

.is-canvas .asset-picker__name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding-inline: 1px;
  line-height: 18px;
}

.is-canvas .asset-picker__name .iconify { color: var(--st-muted); }
.is-canvas .asset-picker__item.is-on .asset-picker__name { color: var(--st-text); }

.is-canvas .asset-picker__pager {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 10px;
  padding: 14px var(--gutter);
}

.is-canvas .picker-selection {
  display: flex;
  align-items: center;
  gap: 6px;
}

.picker-selection:has(button) .asset-picker__count { color: var(--st-text); }
.picker-selection button {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 8px;
  color: var(--st-text-soft);
  background: var(--st-hover);
  cursor: pointer;
}

.is-canvas .asset-picker__pager-nav { gap: 6px; }
.is-canvas .asset-picker__pager-nav .studio-select {
  width: 114px;
  min-width: 0;
  margin-inline: 8px;
}

.picker-position { display: none; }
.is-canvas .asset-picker__pager-nav > button.asset-picker__page.is-on {
  background: var(--st-on);
  color: var(--st-on-text);
}

.is-canvas .asset-picker__ok { justify-self: end; min-width: 82px; }

@media (max-width: 980px) {
  .is-canvas .asset-picker__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .is-canvas .asset-picker__pager-nav > .asset-picker__page,
  .is-canvas .asset-picker__gap,
  .is-canvas .asset-picker__jump span:not(.picker-position) { display: none; }
  .is-canvas .asset-picker__pager-nav > button:first-child { order: -2; }
  .is-canvas .asset-picker__jump { order: -1; margin-inline: 4px; }
  .picker-position { display: block; font-variant-numeric: tabular-nums; }
}

@media (max-width: 920px) {
  .group-toggle > span:not(.iconify) { display: none; }
  .picker-toolbar .picker-filters { gap: 8px; }
  .picker-toolbar .asset-picker__manage { padding-inline: 10px; }
  .picker-toolbar .asset-picker__manage span:last-child { display: none; }
}
@media (max-width: 760px) {
  .picker-toolbar { grid-template-columns: minmax(0, 1fr) repeat(3, auto); gap: 10px 6px; padding-top: 12px; }
  .picker-toolbar .picker-filters { grid-row: 3; }
  .picker-toolbar .picker-scope { grid-row: 2; grid-column: 1 / -1; width: 42%; justify-self: start; }
  .picker-toolbar .asset-picker__search { grid-row: 2; grid-column: 1 / -1; justify-self: end; width: 56%; }
  .picker-toolbar .picker-sources { gap: 16px; }
  .picker-toolbar .picker-types button { padding-inline: 8px; }
  .picker-toolbar .picker-types .iconify { display: none; }
  .is-canvas .asset-picker__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 12px; }
}

@media (max-width: 580px) {
  .picker-toolbar { grid-template-columns: minmax(0, 1fr) repeat(3, auto); }
  .picker-toolbar .picker-title { font-size: 16px; gap: 6px; }
  .picker-toolbar .asset-picker__upload { padding-inline: 10px; }
  .picker-toolbar .asset-picker__upload span:last-child { display: none; }
  .picker-toolbar .asset-picker__search input { font-size: 16px; }
  .picker-toolbar .picker-filters { grid-row: 3; flex-wrap: wrap; }
  .picker-toolbar .picker-sources { flex: none; }
  .picker-toolbar .picker-sources, .picker-toolbar .picker-types { width: 100%; max-width: 100%; }
  .picker-toolbar .picker-sources { justify-content: space-between; gap: 12px; }
  .picker-toolbar .picker-sources button { height: 32px; font-size: 13px; }
  .picker-toolbar .picker-types { flex: 1; margin-bottom: 12px; }
  .group-toggle { margin-bottom: 12px; margin-inline-start: auto; }
  .picker-toolbar .picker-types button { flex: 1 0 auto; justify-content: center; }
  .is-canvas .asset-picker__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .is-canvas .asset-picker__body { padding-block: 14px; }
  .is-canvas .asset-picker__pager { grid-template-columns: 1fr auto; padding-block: 10px; }
  .is-canvas .asset-picker__pager-nav { grid-row: 1; grid-column: 1 / -1; justify-content: center; }
  .is-canvas .asset-picker__pager-nav .studio-select { margin-inline: auto 0; }
}
</style>
