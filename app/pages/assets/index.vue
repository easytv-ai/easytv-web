<script setup lang="ts">
import { useStudioRemovalScope } from '~/composables/useStudioRemovalScope'
import { useAssetRemoval } from '~/composables/useAssetRemoval'
import { useAssetBrowser } from '~/composables/useAssetBrowser'
import { useAssetExpiry } from '~/composables/useAssetExpiry'
import { assetDaysLeft } from '~/utils/asset-format'
import { useAssetWorkspace } from '~/composables/useAssetWorkspace'
import assetApi, { type AssetRetention, type AssetSort } from '~/api/asset'
import projectApi from '~/api/project'
import CanvasStyleEditModal, { type StylePreset } from '~/components/canvas/CanvasStyleEditModal.vue'
import { assetCategories, assetFilters, assetInProjectTrash, assetTab, canGroupSubject, defaultLibraryCategory, ownsAsset, type AssetProjectFilter } from '~/utils/asset-library'
import StudioAssetSaveModal from '~/components/studio/StudioAssetSaveModal.vue'
import StudioAssetCleanup from '~/components/studio/StudioAssetCleanup.vue'
import StudioAssetGrid from '~/components/studio/StudioAssetGrid.vue'
import { downloadAssets } from '~/utils/asset-download'
import subjectApi from '~/api/subject'
import StudioPublishModal from '~/components/studio/StudioPublishModal.vue'
import { resolveMediaUrl } from '~/utils/media'
import type { Asset, AssetType, SubjectKind, AssetRef, AssetLibraryCategory } from '~/types/creative'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()

definePageMeta({
  layout: 'studio',
  middleware: 'auth',
  // 保留用户的筛选与视图选择，返回时重新同步当前空间的素材。
  keepalive: true,
})

const toast = useToast()
function notify(title: string, color: 'neutral' | 'error' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

const keyword = ref('')
const typeFilter = ref<AssetType | ''>('')
const { user } = useAuth()
const { teamId, canGenerate } = useWorkspace()
const sourceFilter = computed(() => assetTab(route.query.source))
const libraryOpen = computed(() => sourceFilter.value === 'library')
const stylesOpen = computed(() => route.query.source === 'styles')
const saveTarget = ref<Asset | null>(null)
const category = ref<AssetLibraryCategory | ''>('')
const categoryOptions = computed(() => [
  { value: 'all' as const, label: t('assets.library.categories') },
  ...assetCategories.map(({ value, label, icon }) => ({ value, label: t(label), icon })),
])
const categoryChoice = computed<AssetLibraryCategory | 'all'>({
  get: () => category.value || 'all',
  set: (value) => { category.value = value === 'all' ? '' : value },
})
const uploadCategory = computed(() => libraryOpen.value && category.value
  ? categoryOptions.value.find(option => option.value === category.value)?.label
  : undefined)
const uploadLabel = computed(() => {
  if (uploadCategory.value) return t('assets.library.uploadToCategory', { name: uploadCategory.value })
  return libraryOpen.value ? t('assets.lifecycle.uploadSave') : t('上传素材')
})
const searchPlaceholder = computed(() => {
  if (stylesOpen.value) return t('assets.library.searchStyles')
  return sourceFilter.value === 'upload' ? t('assets.library.searchUploads') : t('assets.library.search')
})
const { check: workspaceCurrent, changed: workspaceChanged } = useAssetWorkspace({
  onVisible() {
    if (!active || !showMedia.value) return
    updateToday()
    void listing.value.reload()
    void loadProjects()
    void refreshExpiryEntry()
  },
})
const showMedia = computed(() => !stylesOpen.value && !workspaceChanged.value)
const { remove, removeLabel, removing } = useAssetRemoval(() => showMedia.value ? sourceFilter.value : null)
const stylesKeyword = ref('')
const search = computed({
  get: () => stylesOpen.value ? stylesKeyword.value : keyword.value,
  set: value => {
    if (stylesOpen.value) stylesKeyword.value = value
    else keyword.value = value
  },
})
const isList = ref(false)
const project = ref<AssetProjectFilter>()
const { sourceTotal, badge: expiryBadge, total: expiringCount, policy, refresh: refreshNotices, clear: clearNotices } = useAssetExpiry(
  () => showMedia.value && !libraryOpen.value
    ? assetFilters(sourceFilter.value, typeFilter.value, keyword.value, project.value)
    : undefined,
  () => active && showMedia.value && workspaceCurrent(),
)
const retentionHint = computed(() => {
  const p = policy.value
  if (!p?.enabled || libraryOpen.value || !showMedia.value) return ''
  if (sourceFilter.value === 'generated' && p.generated_days !== p.compose_days)
    return t('assets.lifecycle.generatedRetention', { generated: p.generated_days, compose: p.compose_days })
  const days = sourceFilter.value === 'upload' ? p.upload_days : p.generated_days
  return t('assets.lifecycle.unassignedRetention', { days })
})
const statusOptions = computed(() => [
  { value: 'all', label: t('assets.lifecycle.all') },
  { value: 'in_use', label: t('assets.lifecycle.in_use') },
  { value: 'unused', label: t('assets.lifecycle.unused') },
  ...(expiringCount.value ? [{
    value: 'expiring' as const,
    label: t('assets.lifecycle.expiringCount', { n: expiringCount.value }),
  }] : []),
] satisfies { value: AssetRetention | 'all', label: string }[])
const retention = ref<(typeof statusOptions.value)[number]['value']>('all')
watch(expiringCount, (count) => {
  if (count === 0 && retention.value === 'expiring') retention.value = 'all'
})
const sort = ref<AssetSort>('newest')
const projectOptions = ref<{ id: number, name: string, can_edit?: boolean }[]>([])
const uploadToProject = ref(false)
const uploadProject = computed(() => projectOptions.value.find(row => row.id === project.value && row.can_edit !== false))
watch([project, sourceFilter], () => { uploadToProject.value = false }, { flush: 'sync' })
let projectRequest = 0
const projectFailed = ref(false)
const projectLabels = computed(() => {
  const counts = new Map<string, number>()
  for (const { name } of projectOptions.value)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  return new Map(projectOptions.value.map(({ id, name }) => [id, (counts.get(name) ?? 0) > 1 ? `${name} · #${id}` : name]))
})
const uploadProjectId = computed(() => uploadToProject.value ? uploadProject.value?.id || 0 : 0)
const uploadProjectLabel = computed(() => uploadProject.value
  ? t('assets.library.uploadToProject', { name: projectLabels.value.get(uploadProject.value.id) })
  : '')
function projectName(item: Asset) {
  const id = item.origin_project_id || item.project_id
  const name = projectLabels.value.get(id) || item.origin_project_name || (id ? '#' + id : '')
  if (item.project_recovering && item.project_state !== 'trashed')
    return [name, t('assets.lifecycle.inTrash')].filter(Boolean).join(' · ')
  if (item.project_state === 'deleted' || item.project_state === 'trashed')
    return [name, item.project_state === 'deleted' ? t('assets.lifecycle.archived') : t('assets.lifecycle.trashed')].filter(Boolean).join(' · ')
  return name || t('assets.library.unassigned')
}
function statusLabel(item: Asset, detailed = false) {
  if (item.retention_status === 'expired') return t('assets.lifecycle.expired')
  if (item.library_category || item.retention_status === 'library')
    return libraryOpen.value && !detailed ? '' : t('assets.lifecycle.library')
  if (item.retention_status === 'recovering') return t('assets.lifecycle.recovering')
  if (item.retention_status === 'in_use' || item.in_use || item.protected) return t('assets.lifecycle.in_use')
  if (item.retention_status === 'project')
    return t(detailed ? 'assets.lifecycle.projectHint' : 'assets.lifecycle.project')
  if (item.source_expires_at && !detailed && item.retention_status === 'expiring') {
    const days = assetDaysLeft(item.source_expires_at, today.value)
    if (days > 1) return t('剩余 {n} 天', { n: days })
    if (days === 1) return t('assets.lifecycle.expiresTomorrow')
    if (days === 0) return t('assets.lifecycle.expiresToday')
  }
  if (item.source_expires_at && (detailed || item.retention_status === 'expiring'))
    return t('assets.lifecycle.expiresOn', { date: formatDate(item.source_expires_at) })
  return ''
}
const projectChoice = computed({
  get: () => project.value ?? -1,
  set: (id: AssetProjectFilter) => { project.value = id === -1 ? undefined : id },
})
const projectItems = computed(() => [
  { value: -1, label: t('assets.library.projects') },
  { value: 0, label: t('assets.cleanup.unassigned') },
  { value: 'trashed' as const, label: t('assets.lifecycle.trashed') },
  ...Array.from(projectLabels.value, ([value, label]) => ({ value, label })),
])
const sortOptions = computed<{ value: AssetSort, label: string }[]>(() => [
  { value: 'newest', label: t('assets.library.newest') },
  { value: 'oldest', label: t('assets.library.oldest') },
  { value: 'largest', label: t('assets.library.largest') },
  { value: 'smallest', label: t('assets.library.smallest') },
])
const filterMenu = {
  base: 'asset-filter-trigger',
  content: 'asset-filter-popup',
  group: 'p-1.5',
  item: 'cursor-pointer rounded-lg px-2.5 py-2 text-[13px]',
  itemLabel: 'whitespace-normal wrap-anywhere',
  viewport: 'overscroll-contain',
  leadingIcon: 'size-4 text-current',
  trailingIcon: 'size-3.5 text-current transition-transform group-data-[state=open]:rotate-180',
}
const filtered = computed(() => !!(typeFilter.value || keyword.value.trim() || retention.value !== 'all' || project.value !== undefined || (libraryOpen.value && category.value)))

async function loadProjects() {
  if (!workspaceCurrent()) return
  const token = ++projectRequest
  projectFailed.value = false
  try {
    const rows: { id: number, name: string, can_edit?: boolean }[] = []
    for (let page = 1; ; page++) {
      const res = await projectApi.list({ page, page_size: 100 })
      if (token !== projectRequest || !workspaceCurrent()) return
      if (!res?.success || !res.data) {
        projectFailed.value = true
        break
      }
      const batch = res.data.items ?? []
      rows.push(...batch.map(({ id, name, can_edit }) => ({ id, name, can_edit })))
      if (!batch.length || rows.length >= res.data.total) break
    }
    projectOptions.value = rows
    if (typeof project.value === 'number' && project.value > 0 && !rows.some(row => row.id === project.value))
      project.value = undefined
  }
  catch {
    if (token === projectRequest) projectFailed.value = true
  }
}

function mine(item: Asset) {
  return ownsAsset(item, Number(user.value?.id), teamId.value)
}

const title = computed(() => {
  if (stylesOpen.value) return t('canvas.styleLibrary.myStyles')
  if (sourceFilter.value === 'upload') return t('assets.library.uploads')
  if (sourceFilter.value === 'generated') return t('common.shared.generationHistory')
  return teamId.value ? t('assets.library.team') : t('assets.library.personal')
})
useHead({ title })
const stylePreset = ref<StylePreset | null>(null)
const dragDepth = ref(0)
const failedUploads = shallowRef<File[]>([])
const retryCategory = ref<AssetLibraryCategory | '' | 'auto'>()
const retryProject = ref<number>(0)
const captureUpload = useStudioRemovalScope(() => showMedia.value)
const captureBatch = useStudioRemovalScope(() => showMedia.value ? sourceFilter.value : null)

const styles = ref<{ openEditor: () => void } | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const canUpload = computed(() => showMedia.value && canGenerate.value && !uploading.value)
const uploadProgress = ref({ done: 0, total: 0 })
const publishAsset = ref<Asset | null>(null)
const refsAsset = ref<Asset | null>(null)
const refs = ref<AssetRef[]>([])
const refsBusy = ref(false)
const refsFailed = ref(false)
let keywordTimer: number | undefined

const { listing, assets, loadPreviewMore, clear, reload } = useAssetBrowser({
  workspaceCurrent,
  filters: () => ({
    ...assetFilters(sourceFilter.value, typeFilter.value, keyword.value, project.value, sort.value, retention.value === 'all' ? undefined : retention.value),
    category: libraryOpen.value && category.value ? category.value : undefined,
  }),
  onError: message => notify(message || t('资产列表加载失败'), 'error'),
})

function openPublish(item: Asset) {
  preview.value = null
  publishAsset.value = item
}

// ---- 存为主体（API.md 10.2 POST /user/subject/from-asset）----
const SUBJECT_KINDS: { value: SubjectKind, label: string }[] = [
  { value: 'character', label: t('角色') },
  { value: 'scene', label: t('场景') },
  { value: 'prop', label: t('道具') },
]
const subjectSelection = ref<Asset[]>([])
const subjectAsset = computed(() => subjectSelection.value[0])
const subjectSaving = ref(false)
const subjectError = ref('')
const subjectForm = reactive<{ kind: SubjectKind, name: string, look: string }>({ kind: 'character', name: '', look: '' })

function openSubject(items: Asset[]) {
  const item = items[0]
  if (!item || !canGroupSubject(items) || !items.every(mine)) return
  preview.value = null
  subjectError.value = ''
  Object.assign(subjectForm, {
    kind: 'character' as SubjectKind,
    name: item.name.replace(/\.[^.]+$/, '').slice(0, 30),
    look: '',
  })
  subjectSelection.value = items
}

function closeSubject() {
  if (subjectSaving.value)
    return
  subjectSelection.value = []
}

async function saveSubject() {
  const item = subjectAsset.value
  if (!item || subjectSaving.value)
    return
  const name = subjectForm.name.trim()
  if (!name) {
    subjectError.value = t('请填写主体名称')
    return
  }
  subjectSaving.value = true
  subjectError.value = ''
  try {
    const fields = { kind: subjectForm.kind, name, look: subjectForm.look.trim() || undefined }
    const res = subjectSelection.value.length === 1
      ? await subjectApi.fromAsset({ ...fields, asset_id: item.id })
      : await subjectApi.create({
          ...fields,
          cover_asset_id: item.id,
          refs: subjectSelection.value.map(({ id, url }) => ({ asset_id: id, url, label: '' })),
        })
    if (!res?.success) {
      subjectError.value = res?.message || t('保存失败')
      return
    }
    subjectSelection.value = []
    clearPicked()
    toast.add({
      title: t('已存为主体'),
      description: name,
      color: 'success',
      close: false,
      progress: false,
      orientation: 'horizontal',
      actions: [{ label: t('去主体库'), onClick: () => void navigateTo(localePath('/subjects')) }],
    })
  }
  finally {
    subjectSaving.value = false
  }
}

const picked = ref<number[]>([])
const allPicked = computed(() => assets.value.length > 0 && picked.value.length === assets.value.length)

watch(assets, (list) => {
  if (preview.value) preview.value = list.find(item => item.id === preview.value?.id) ?? null
  const ids = new Set(list.map(item => item.id))
  if (picked.value.some(id => !ids.has(id)))
    picked.value = picked.value.filter(id => ids.has(id))
})

function togglePicked(id: number) {
  picked.value = picked.value.includes(id)
    ? picked.value.filter(item => item !== id)
    : [...picked.value, id]
}

function toggleAllPicked() {
  picked.value = allPicked.value ? [] : assets.value.map(item => item.id)
}

function clearPicked() {
  picked.value = []
}

async function removeAssets(items: Asset[]) {
  const result = await remove(items)
  if (!result) return
  void refreshNotices()
  for (const id of result.removed) listing.value.removeById(id)
  if (!result.complete || listing.value.loading || listing.value.loadingMore || (!assets.value.length && listing.value.hasMore))
    await reload()
}

watch(useProjectChanges().change, (event) => {
  if (!active) return
  void loadProjects()
  if (showMedia.value && event?.kind !== 'rename') refreshAssets()
})
watch(useState('studio-picker-assets-rev', () => 0), () => {
  if (active && showMedia.value) refreshAssets()
})

function refreshAssets() {
  clearPicked()
  void refreshNotices()
  void reload()
}

const TYPE_TABS = computed(() => [
  { value: '', label: t('全部'), icon: 'i-lucide-layout-grid' },
  { value: 'image', label: t('图片'), icon: 'i-lucide-image' },
  { value: 'video', label: t('视频'), icon: 'i-lucide-video' },
  { value: 'audio', label: t('音频'), icon: 'i-lucide-audio-lines' },
] as const)

function resetFilters() {
  retention.value = 'all'
  category.value = ''
  keyword.value = ''
  typeFilter.value = ''
  project.value = undefined
}

const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  month: 'short', day: 'numeric',
}))
function formatDate(ts: number) {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  return d.getFullYear() === new Date().getFullYear() ? dateFormat.value.format(d) : d.toLocaleDateString(locale.value)
}

function assetUrl(item: Asset) {
  return resolveMediaUrl(item.url)
}

const today = ref(new Date())
let midnightTimer: number | undefined
function updateToday() {
  window.clearTimeout(midnightTimer)
  const now = new Date()
  today.value = now
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  midnightTimer = window.setTimeout(() => {
    updateToday()
    void refreshNotices()
  }, midnight.getTime() - now.getTime())
}

function viewExpiring() {
  if (!active || !sourceTotal.value) return
  resetFilters()
  retention.value = 'expiring'
}

// 站内消息是一次性入口。重新核对数量后只在对应空间打开，不沿用上次搜索。
async function refreshExpiryEntry() {
  const source = sourceFilter.value
  const link = route.fullPath
  const count = await refreshNotices()
  if (count === undefined || !active || route.fullPath !== link || route.query.retention !== 'expiring' || source === 'library') return
  if (Number(route.query.team_id) !== teamId.value) return
  if (count) viewExpiring()
  else notify(t('assets.lifecycle.noExpiring'))
  await router.replace({ query: { source } })
}

let active = false
function scheduleLoad(delay = 0) {
  if (!active || !showMedia.value) return
  window.clearTimeout(keywordTimer)
  clearPicked()
  keywordTimer = window.setTimeout(() => {
    if (active && showMedia.value) void reload()
  }, delay)
}

watch(keyword, () => scheduleLoad(300))
watch(() => route.query.retention, (value) => {
  if (active && route.path.endsWith('/assets') && showMedia.value && value === 'expiring')
    void refreshExpiryEntry()
}, { flush: 'post' })
watch([sourceFilter, stylesOpen], () => {
  if (active && route.path.endsWith('/assets') && showMedia.value && route.query.retention !== 'expiring')
    void refreshNotices()
})
watch([typeFilter, project, sort, category, retention], () => scheduleLoad())
watch([sourceFilter, stylesOpen, teamId, () => user.value?.id, workspaceChanged], () => {
  if (!active || !route.path.endsWith('/assets')) return
  category.value = ''
  retention.value = 'all'
  saveTarget.value = null
  window.clearTimeout(keywordTimer)
  clearPicked()
  preview.value = null
  dragDepth.value = 0
  clear()
  if (showMedia.value) scheduleLoad()
})

watch([teamId, () => user.value?.id, workspaceChanged], () => {
  clear()
  subjectSelection.value = []
  publishAsset.value = null
  stylePreset.value = null
  renaming.value = null
  failedUploads.value = []
  clearNotices()
  projectRequest++
  if (active && showMedia.value) void refreshExpiryEntry()
  closeRefs()
  projectOptions.value = []
  project.value = undefined
  if (active) void loadProjects()
})

function pickFiles() {
  fileInput.value?.click()
}

function onFilesChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  void uploadFiles(files)
}

function onDragEnter(event: DragEvent) {
  if (event.dataTransfer?.types.includes('Files') && canUpload.value)
    dragDepth.value++
}

function onDrop(event: DragEvent) {
  dragDepth.value = 0
  if (canUpload.value)
    void uploadFiles(Array.from(event.dataTransfer?.files ?? []))
}

async function uploadFiles(
  files: File[],
  saveAs: AssetLibraryCategory | '' | 'auto' = libraryOpen.value ? category.value || 'auto' : '',
  projectId = uploadProjectId.value,
) {
  const { valid } = captureUpload()
  if (!files.length || uploading.value || !valid()) return
  const accepted = files.filter(f => /^(image|video|audio)\//.test(f.type))
  if (accepted.length !== files.length) notify(t('assets.library.fileTypes'), 'error')
  if (!accepted.length) return
  const failed: File[] = []
  uploading.value = true
  failedUploads.value = []
  retryCategory.value = saveAs
  retryProject.value = projectId
  uploadProgress.value = { done: 0, total: accepted.length }
  try {
    for (const file of accepted) {
      if (!valid()) return
      const libraryCategory = saveAs === 'auto' ? defaultLibraryCategory(file.type.split('/')[0] || '') : saveAs || undefined
      const res = await assetApi.upload(file, { libraryCategory, projectId }).catch(() => null)
      if (!valid()) return
      if (!res?.success) {
        failed.push(file)
        if (failed.length === 1) notify(res?.message || t('上传失败'), 'error')
      }
      uploadProgress.value.done++
    }
    const n = accepted.length - failed.length
    if (n) {
      notify(projectId
        ? t('assets.library.uploadedTo', { n, name: projectLabels.value.get(projectId) || '#' + projectId })
        : t('assets.library.uploadedUnassigned', { n }))
      if (!active || !showMedia.value) return
      resetFilters()
      sort.value = 'newest'
      const target = saveAs ? 'library' : 'upload'
      if (sourceFilter.value !== target)
        await router.replace({ query: { source: target } })
      else
        void refreshNotices()
      if (saveAs && saveAs !== 'auto') category.value = saveAs
      if (projectId) project.value = projectId
      scheduleLoad()
      document.querySelector('.studio-content')?.scrollTo({ top: 0 })
    }
  }
  finally {
    failedUploads.value = valid() ? failed : []
    uploading.value = false
  }
}

const selected = computed(() => {
  const byId = new Map(assets.value.map(item => [item.id, item]))
  return picked.value.map(id => byId.get(id)).filter((item): item is Asset => !!item)
})
const allMine = computed(() => selected.value.every(mine))
const allInTrash = computed(() => !!selected.value.length && selected.value.every(assetInProjectTrash))
const selectionRemovalLabel = computed(() => allInTrash.value ? t('assets.removal.recovering') : removeLabel.value)
const savingBatch = ref(false)
const unsaved = computed(() => selected.value.filter(item => !item.library_category && item.retention_status !== 'expired'))
const batchSaveLabel = computed(() => t('assets.lifecycle.batch', { n: unsaved.value.length }))
async function saveToLibrary(items: Asset[]) {
  const { valid, owns } = captureBatch()
  if (!items.length || savingBatch.value || removing.value || !valid() || !items.every(owns)) return
  const page = listing.value
  savingBatch.value = true
  let saved = 0
  try {
    for (const item of items) {
      if (!valid()) return
      const target = defaultLibraryCategory(item.type)
      const res = await assetApi.setLibrary(item.id, target, '').catch(() => null)
      if (!valid()) return
      if (res?.success) {
        saved++
        item.library_category = target
        item.retention_status = 'library'
        if (page === listing.value && (retention.value === 'expiring' || retention.value === 'unused'))
          page.removeById(item.id)
      }
    }
    if (!valid()) return
    if (items.length === 1)
      notify(saved ? t('assets.library.saved') : t('保存失败'), saved ? 'neutral' : 'error')
    else
      notify(t('assets.lifecycle.batchSaved', { n: saved, total: items.length }), saved === items.length ? 'neutral' : 'error')
    clearPicked()
    void refreshNotices()
    if (saved !== items.length || page !== listing.value || page.loading || page.loadingMore || (!page.items.length && page.hasMore))
      await reload()
  }
  finally { savingBatch.value = false }
}

const downloading = ref(false)
const progress = ref('')
async function download(items: Asset[]) {
  if (downloading.value || !items.length) return
  downloading.value = true
  progress.value = '0/' + items.length
  try {
    const result = await downloadAssets(items, done => { progress.value = done + '/' + items.length })
    if (result.failed) notify(t('assets.library.downloadFailed', { n: result.failed }), 'error')
    else if (result.opened) notify(t('canvas.download.opened'))
    else notify(t('已开始下载'))
  }
  catch (error) {
    if ((error as Error)?.name !== 'AbortError') notify(t('canvas.download.failed'), 'error')
  }
  finally { downloading.value = false }
}

const renaming = ref<Asset | null>(null)
const newName = ref('')
const renameBusy = ref(false)
const renameInput = ref<HTMLInputElement>()
function rename(item: Asset) {
  preview.value = null
  renaming.value = item
  newName.value = item.name
  nextTick(() => {
    const input = renameInput.value
    input?.focus()
    const dot = item.name.lastIndexOf('.')
    input?.setSelectionRange(0, dot > 0 ? dot : item.name.length)
  })
}
async function saveName() {
  const item = renaming.value
  const name = newName.value.trim()
  if (renameBusy.value || !item || !name || !mine(item)) return
  renameBusy.value = true
  try {
    const res = await assetApi.rename(item.id, name)
    if (!res?.success) {
      notify(res?.message || t('重命名失败'), 'error')
      return
    }
    item.name = res.data?.name || name
    const row = assets.value.find(asset => asset.id === item.id)
    if (row) row.name = item.name
    renaming.value = null
    if (keyword.value.trim() || listing.value.loading || listing.value.loadingMore) scheduleLoad()
  }
  finally { renameBusy.value = false }
}

function makeStyle(item: Asset) {
  stylePreset.value = {
    name: item.name.replace(/\.[^.]+$/, '').slice(0, 50),
    source_asset_id: item.id, cover_url: item.url, ref_urls: [item.url],
  }
}

function useAsset(item: Asset) {
  preview.value = null
  void navigateTo(localePath({ path: '/canvas', query: { asset: item.id } }))
}

function refLabel(ref: AssetRef) {
  switch (ref.type) {
    case 'canvas': return t('画布「{name}」的 {n} 个节点', { name: ref.name || `#${ref.id}`, n: ref.node_ids?.length ?? 1 })
    case 'subject': return t('主体「{name}」', { name: ref.name || `#${ref.id}` })
    case 'work': return t('作品「{name}」', { name: ref.name || `#${ref.id}` })
    case 'timeline': return t('画布 #{id} 的成片时间线', { id: ref.id })
    case 'version': return ref.count ? t('assets.lifecycle.versionCount', { n: ref.count }) : t('assets.lifecycle.version')
    default: return t('assets.lifecycle.other')
  }
}

const preview = ref<Asset | null>(null)
const previewIndex = computed(() => assets.value.findIndex(row => row.id === preview.value?.id))
function movePreview(step: number) {
  const item = assets.value[previewIndex.value + step]
  if (item) preview.value = item
}
watch(preview, (item) => {
  if (item) void loadPreviewMore(item.id)
})

function refHref(ref: AssetRef) {
  if (ref.type === 'work')
    return localePath(`/watch/${ref.id}`)
  if (ref.type === 'subject')
    return localePath('/subjects')
  return localePath({ path: '/canvas', query: { id: String(ref.id) } })
}

async function openRefs(item: Asset) {
  preview.value = null
  refsAsset.value = item
  refs.value = []
  refsFailed.value = false
  refsBusy.value = true
  try {
    const res = await assetApi.refs(item.id)
    if (refsAsset.value?.id !== item.id) return
    if (!res?.success || !res.data) {
      refsFailed.value = true
      notify(res?.message || t('加载失败，请稍后重试'), 'error')
      return
    }
    refs.value = res.data.refs ?? []
  }
  catch {
    if (refsAsset.value?.id !== item.id) return
    refsFailed.value = true
    notify(t('加载失败，请稍后重试'), 'error')
  }
  finally {
    if (refsAsset.value?.id === item.id) refsBusy.value = false
  }
}

function closeRefs() {
  refsAsset.value = null
  refs.value = []
  refsFailed.value = false
}

function onModalKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[role="alertdialog"], [role="menu"]'))
    return
  if (refsAsset.value) closeRefs()
  else if (subjectAsset.value) closeSubject()
  else if (renaming.value && !renameBusy.value) renaming.value = null
  else if (!preview.value && !publishAsset.value && !stylePreset.value) clearPicked()
}

function activate() {
  if (active) return
  active = true
  updateToday()
  window.addEventListener('keydown', onModalKeydown)
  if (showMedia.value) {
    void refreshExpiryEntry()
    scheduleLoad()
  }
  void loadProjects()
}

function deactivate() {
  active = false
  window.clearTimeout(midnightTimer)
  clearNotices()
  clear()
  saveTarget.value = null
  window.removeEventListener('keydown', onModalKeydown)
  window.clearTimeout(keywordTimer)
  dragDepth.value = 0
  preview.value = null
  clearPicked()
  closeRefs()
  if (!renameBusy.value) renaming.value = null
  closeSubject()
}
onMounted(activate)
onActivated(activate)
onDeactivated(deactivate)
onBeforeUnmount(deactivate)
</script>

<template>
  <section
    class="projects-page asset-library"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave.prevent="dragDepth = Math.max(0, dragDepth - 1)"
    @drop.prevent="onDrop"
  >
    <div class="show-page__inner">
      <div class="projects-stick">
        <StudioLibraryHeader v-model="search" :placeholder="searchPlaceholder">
          <StudioAssetCleanup v-if="showMedia && !libraryOpen && canGenerate" @cleaned="refreshAssets" />
          <button v-if="stylesOpen && !workspaceChanged" type="button" class="library-primary" @click="styles?.openEditor()">
            <UIcon name="i-lucide-plus" class="size-4" />{{ t('新建风格') }}
          </button>
          <button v-else-if="showMedia" type="button" class="library-primary" :disabled="!canUpload" :aria-busy="uploading" @click="pickFiles">
            <UIcon :name="uploading ? 'i-lucide-loader-circle' : 'i-lucide-upload'" class="size-4" :class="{ 'animate-spin': uploading }" />
            {{ uploading ? t('上传中') + ' ' + uploadProgress.done + '/' + uploadProgress.total : uploadLabel }}
          </button>
        </StudioLibraryHeader>
        <input ref="fileInput" type="file" multiple accept="image/*,video/*,audio/*" hidden @change="onFilesChosen">
        <div v-if="showMedia" class="media-tools">
          <div class="show-tags media-kinds" role="group" :aria-label="t('类型')">
            <button
              v-for="tab in TYPE_TABS" :key="tab.value" type="button" :aria-label="tab.label" :title="tab.label"
              :class="{ 'is-on': typeFilter === tab.value }" :aria-pressed="typeFilter === tab.value" @click="typeFilter = tab.value"
            >
              <UIcon :name="tab.icon" class="size-4 shrink-0" /><span class="truncate">{{ tab.label }}</span>
            </button>
            <span v-if="!listing.busy && !listing.loading && !listing.failed" class="media-total">{{ t('assets.library.count', { n: listing.total }) }}</span>
          </div>
          <div class="media-display">
            <button
              v-if="filtered && assets.length" type="button" class="media-control"
              :aria-label="t('assets.library.clear')" :title="t('assets.library.clear')" @click="resetFilters"
            >
              <UIcon name="i-lucide-funnel-x" class="size-4" /><span>{{ t('assets.library.clear') }}</span>
            </button>
            <button
              v-if="projectFailed" type="button" class="media-control"
              :aria-label="t('assets.library.projectFailed')" :title="t('assets.library.projectFailed')" @click="loadProjects"
            >
              <UIcon name="i-lucide-refresh-cw" class="size-4" /><span>{{ t('assets.library.projectFailed') }}</span>
            </button>
            <USelectMenu
              v-else
              v-model="projectChoice"
              :items="projectItems"
              value-key="value"
              :aria-label="t('assets.library.projects')"
              :title="projectItems.find(item => item.value === projectChoice)?.label"
              :search-input="{ placeholder: t('搜索项目'), icon: 'i-lucide-search', autocomplete: 'off' }"
              icon="i-lucide-folder"
              trailing-icon="i-lucide-chevron-down"
              variant="none"
              size="sm"
              :class="{ filtered: project !== undefined }"
              :content="{ align: 'start', sideOffset: 6, collisionPadding: 12 }"
              :ui="{ ...filterMenu, content: 'asset-filter-popup asset-project-popup' }"
            >
              <template #empty>{{ t('common.shared.noMatch') }}</template>
            </USelectMenu>
            <USelectMenu
              v-if="libraryOpen" v-model="categoryChoice" :items="categoryOptions" value-key="value"
              :title="uploadCategory || t('assets.library.categories')"
              :aria-label="t('assets.library.categories')" :search-input="false" icon="i-lucide-tag"
              trailing-icon="i-lucide-chevron-down" variant="none" size="sm" :class="{ filtered: !!category }"
              :content="{ align: 'start', sideOffset: 6, collisionPadding: 12 }" :ui="filterMenu"
            />
            <USelectMenu
              v-else v-model="retention" :items="statusOptions" value-key="value"
              :title="statusOptions.find(item => item.value === retention)?.label"
              :placeholder="t('assets.lifecycle.expiring')"
              :aria-label="t('assets.lifecycle.status')" :search-input="false" icon="i-lucide-shield-check"
              trailing-icon="i-lucide-chevron-down" variant="none" size="sm" :class="{ filtered: retention !== 'all' }"
              :content="{ align: 'start', sideOffset: 6, collisionPadding: 12 }" :ui="filterMenu"
            />
            <USelectMenu
              v-model="sort"
              class="media-sort"
              :title="sortOptions.find(item => item.value === sort)?.label"
              :items="sortOptions"
              value-key="value"
              :aria-label="t('assets.library.sort')"
              :search-input="false"
              icon="i-lucide-arrow-down-up"
              trailing-icon="i-lucide-chevron-down"
              variant="none"
              size="sm"
              :content="{ align: 'end', sideOffset: 6, collisionPadding: 12 }"
              :ui="filterMenu"
            />
            <div class="media-views">
              <button type="button" :aria-pressed="!isList" :title="t('assets.library.grid')" :aria-label="t('assets.library.grid')" @click="isList = false">
                <UIcon name="i-lucide-grid-2x2" class="size-4" />
              </button>
              <button type="button" :aria-pressed="isList" :title="t('assets.library.list')" :aria-label="t('assets.library.list')" @click="isList = true">
                <UIcon name="i-lucide-list" class="size-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <p v-if="workspaceChanged" role="alert" class="py-8 text-sm text-muted">{{ t('assets.lifecycle.workspaceChanged') }}</p>
      <StudioMyStyles v-else-if="stylesOpen" ref="styles" v-model:keyword="stylesKeyword" />
      <div v-else class="media-body">
        <p v-if="retentionHint" class="mb-3 text-xs leading-5 text-muted">
          {{ retentionHint }}
        </p>
        <label v-if="uploadProject && canGenerate" class="mb-2 flex w-fit max-w-full cursor-pointer items-start gap-2 py-1.5 text-sm leading-5 text-default has-disabled:cursor-default has-disabled:opacity-60">
          <input v-model="uploadToProject" type="checkbox" :disabled="uploading" class="mt-0.5 size-4 shrink-0 cursor-pointer accent-current disabled:cursor-default">
          <span class="min-w-0 wrap-anywhere">{{ uploadProjectLabel }}</span>
        </label>
        <div v-if="sourceTotal && retention !== 'expiring'" role="status" class="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <UIcon name="i-lucide-clock-alert" class="size-4 text-warning" />
          {{ t('assets.lifecycle.expiring') }}
          <button
            type="button" class="cursor-pointer underline underline-offset-4"
            :title="t('assets.lifecycle.expiringCount', { n: sourceTotal })" @click="viewExpiring"
          >
            {{ title }} ({{ expiryBadge }})
          </button>
        </div>
        <p v-if="retention === 'expiring' && canGenerate && assets.some(mine)" class="mb-3 text-sm text-muted">
          {{ t('assets.lifecycle.expiringHint') }}
        </p>
        <div v-if="failedUploads.length && !uploading" class="upload-retry" role="alert">
          <UIcon name="i-lucide-circle-alert" class="size-4" />
          <span class="truncate">{{ failedUploads.map(file => file.name).join(' · ') }}</span>
          <button v-if="canUpload" type="button" @click="uploadFiles(failedUploads, retryCategory, retryProject)">{{ t('assets.library.retryUploads', { n: failedUploads.length }) }}</button>
          <button type="button" :aria-label="t('关闭')" @click="failedUploads = []"><UIcon name="i-lucide-x" /></button>
        </div>

        <StudioPaging
          :loading="listing.busy || listing.loading" :error="listing.failed" :loading-more="listing.loadingMore"
          :has-more="listing.hasMore" :count="listing.items.length" :load-more="listing.loadMore"
          grid-class="media-placeholder" hide-end
        >
          <template #skeleton>
            <StudioAssetGrid :list="isList" loading />
          </template>
          <template #error>
            <StudioEmpty compact :title="t('加载失败，请稍后重试')">
              <button type="button" class="plan-btn" @click="reload()">{{ t('重试') }}</button>
            </StudioEmpty>
          </template>
          <template #empty>
            <div class="media-empty">
              <div class="empty-illustration" aria-hidden="true">
                <span><UIcon name="i-lucide-video" /></span><span><UIcon name="i-lucide-audio-lines" /></span>
                <span><UIcon :name="filtered ? 'i-lucide-search' : 'i-lucide-image'" /></span>
              </div>
              <template v-if="filtered">
                <h2>{{ t('assets.library.noResults') }}</h2>
                <button type="button" @click="resetFilters">{{ t('assets.library.clear') }}</button>
              </template>
              <template v-else-if="libraryOpen">
                <h2>{{ t('assets.library.emptySaved') }}</h2>
                <p>{{ t('assets.library.emptyHint') }}</p>
                <div class="media-empty__sources">
                  <NuxtLink :to="localePath({ path: '/assets', query: { source: 'generated' } })">{{ t('common.shared.generationHistory') }}</NuxtLink>
                  <NuxtLink :to="localePath({ path: '/assets', query: { source: 'upload' } })">{{ t('assets.library.uploads') }}</NuxtLink>
                </div>
              </template>
              <template v-else-if="sourceFilter === 'generated'">
                <h2>{{ t('assets.library.noGenerated') }}</h2>
                <NuxtLink :to="localePath('/canvas')">{{ t('assets.library.create') }}</NuxtLink>
              </template>
              <template v-else>
                <h2>{{ t('assets.library.empty') }}</h2>
                <p v-if="canGenerate">{{ t('assets.library.dropHint') }}</p>
              </template>
            </div>
          </template>
          <StudioAssetGrid :list="isList">
            <StudioAssetCard
              v-for="item in assets" :key="item.id"
              :item="item" :mine="mine(item)" :list="isList" :remove-label="canGenerate ? removeLabel : ''" :removing="removing || savingBatch"
              :project="projectName(item)" :status="statusLabel(item)" :date="formatDate(item.created_at)"
              :selected="picked.includes(item.id)" :selecting="!!picked.length"
              @preview="preview = item" @select="togglePicked(item.id)"
              @library="saveTarget = item" @quick-save="saveToLibrary([item])"
              @use="useAsset(item)" @download="download([item])" @rename="rename(item)"
              @subject="openSubject([item])" @style="makeStyle(item)" @publish="openPublish(item)"
              @refs="openRefs(item)" @remove="removeAssets([item])"
            />
          </StudioAssetGrid>
        </StudioPaging>

        <StudioAssetSaveModal
          v-if="saveTarget" :asset-id="saveTarget.id" :expected-url="saveTarget.url"
          @close="saveTarget = null" @changed="refreshAssets"
        />
        <StudioSelectionBar
          :count="picked.length" :all-selected="allPicked" :select-all-title="t('assets.library.selectAll')"
          @toggle-all="toggleAllPicked" @clear="clearPicked"
        >
          <button
            v-if="!libraryOpen && canGenerate && allMine && unsaved.length" type="button" :disabled="savingBatch || removing"
            :aria-label="batchSaveLabel" :title="batchSaveLabel" @click="saveToLibrary(unsaved)"
          >
            <UIcon :name="savingBatch ? 'i-lucide-loader-circle' : 'i-lucide-bookmark-plus'" :class="{ 'animate-spin': savingBatch }" class="size-4" />
            <span class="selection-text">{{ batchSaveLabel }}</span>
          </button>
          <button type="button" :disabled="downloading" :aria-label="t('下载')" :title="t('下载')" @click="download(selected)">
            <UIcon name="i-lucide-download" class="size-4" /><span :class="{ 'selection-text': !downloading }">{{ downloading ? progress : t('下载') }}</span>
          </button>
          <button v-if="allMine && canGroupSubject(selected)" type="button" :aria-label="t('存为主体')" :title="t('存为主体')" @click="openSubject(selected)">
            <UIcon name="i-lucide-scan-face" class="size-4" /><span class="selection-text">{{ t('存为主体') }}</span>
          </button>
          <button
            v-if="allMine && canGenerate && removeLabel" type="button" class="remove"
            :disabled="removing || savingBatch || allInTrash" :aria-label="selectionRemovalLabel" :title="selectionRemovalLabel" @click="removeAssets(selected)"
          >
            <UIcon :name="allInTrash ? 'i-lucide-lock' : libraryOpen ? 'i-lucide-bookmark-minus' : 'i-lucide-trash'" class="size-4" />
            <span class="selection-text">{{ selectionRemovalLabel }}</span>
          </button>
        </StudioSelectionBar>
      </div>
      <div v-if="dragDepth && canUpload" class="drop-overlay">
        <UIcon name="i-lucide-cloud-upload" class="size-10" />
        <strong>{{ uploadCategory ? uploadLabel : t(libraryOpen ? 'assets.library.dropSave' : 'assets.library.drop') }}</strong>
        <span>{{ uploadProjectId ? uploadProjectLabel : t('assets.library.unassigned') }}</span>
      </div>

      <div v-if="subjectAsset" class="studio-modal-mask" @click.self="closeSubject">
        <div class="studio-modal subject-modal" role="dialog" aria-modal="true" aria-labelledby="asset-subject-title">
          <h2 id="asset-subject-title">{{ t('存为主体') }}</h2>
          <p class="subject-modal__lead">{{ subjectSelection.length > 1 ? t('assets.library.groupHint') : t('用这张图片建一个可复用的主体，之后在画布里一键引用。') }}</p>
          <div class="subject-images">
            <img v-for="item in subjectSelection" :key="item.id" :src="assetUrl(item)" :alt="item.name">
          </div>
          <label class="publish-field">
            <span>{{ t('名称') }}</span>
            <input v-model="subjectForm.name" maxlength="30" :disabled="subjectSaving" :placeholder="t('例如：橘猫阿橘')">
          </label>
          <label class="publish-field">
            <span>{{ t('类型') }}</span>
            <div class="publish-tags">
              <button
                v-for="k in SUBJECT_KINDS"
                :key="k.value"
                type="button"
                :class="{ 'is-on': subjectForm.kind === k.value }"
                :disabled="subjectSaving"
                @click="subjectForm.kind = k.value"
              >
                {{ k.label }}
              </button>
            </div>
          </label>
          <label class="publish-field">
            <span>{{ t('外观描述') }}<small class="ml-1 opacity-60">{{ t('选填') }}</small></span>
            <textarea v-model="subjectForm.look" rows="3" maxlength="500" :disabled="subjectSaving" :placeholder="t('外貌、服装、材质与配色，用于文生图')" />
          </label>
          <p v-if="subjectError" class="publish-error">{{ subjectError }}</p>
          <div class="subject-modal__actions">
            <button type="button" class="plan-btn plan-btn--ghost" :disabled="subjectSaving" @click="closeSubject">{{ t('取消') }}</button>
            <button type="button" class="plan-btn plan-btn--solid" :disabled="subjectSaving" @click="saveSubject">{{ subjectSaving ? t('保存中…') : t('保存') }}</button>
          </div>
        </div>
      </div>

      <div v-if="refsAsset" class="studio-modal-mask" @click.self="closeRefs">
        <div class="studio-modal asset-refs-modal" role="dialog" aria-modal="true" aria-labelledby="asset-refs-title">
          <h2 id="asset-refs-title">{{ t('account.asset.refsTitle') }}</h2>
          <p class="subject-modal__lead">{{ refsAsset.name }} · {{ t('account.asset.refsLead') }}</p>
          <p v-if="refsBusy" class="asset-refs__empty">{{ t('加载中…') }}</p>
          <p v-else-if="refsFailed" class="asset-refs__empty">
            {{ t('加载失败，请稍后重试') }}
            <button type="button" class="plan-btn plan-btn--ghost" @click="openRefs(refsAsset)">{{ t('重试') }}</button>
          </p>
          <p v-else-if="!refs.length" class="asset-refs__empty">{{ t('account.asset.refsEmpty') }}</p>
          <ul v-else class="asset-refs">
            <li v-for="(ref, index) in refs" :key="`${ref.type}-${ref.id}-${index}`">
              <NuxtLink v-if="ref.id && ['canvas', 'timeline', 'work', 'subject'].includes(ref.type)" :to="refHref(ref)" @click="closeRefs">{{ refLabel(ref) }}</NuxtLink>
              <span v-else>{{ refLabel(ref) }}</span>
            </li>
          </ul>
          <div class="subject-modal__actions">
            <button type="button" class="plan-btn plan-btn--ghost" @click="closeRefs">{{ t('关闭') }}</button>
          </div>
        </div>
      </div>

      <div v-if="renaming" class="studio-modal-mask" @click.self="!renameBusy && (renaming = null)">
        <form class="studio-modal subject-modal" role="dialog" aria-modal="true" aria-labelledby="rename-title" @submit.prevent="saveName">
          <h2 id="rename-title">{{ t('重命名') }}</h2>
          <label class="publish-field">
            <span>{{ t('名称') }}</span>
            <input ref="renameInput" v-model="newName" :disabled="renameBusy" maxlength="200" required>
          </label>
          <div class="subject-modal__actions">
            <button type="button" class="plan-btn plan-btn--ghost" :disabled="renameBusy" @click="renaming = null">{{ t('取消') }}</button>
            <button type="submit" class="plan-btn plan-btn--solid" :disabled="renameBusy || !newName.trim()">{{ renameBusy ? t('保存中…') : t('保存') }}</button>
          </div>
        </form>
      </div>

      <StudioAssetDetail
        v-if="preview" :asset="preview" :mine="mine(preview)" :project-name="projectName(preview)" :status="statusLabel(preview, true)"
        :prev="previewIndex > 0" :next="previewIndex + 1 < assets.length"
        @previous="movePreview(-1)" @next="movePreview(1)" @close="preview = null"
        @use="useAsset(preview)" @download="download([preview])" @rename="rename(preview)"
        @refs="openRefs(preview)" @subject="openSubject([preview])" @publish="openPublish(preview)"
      />
      <CanvasStyleEditModal :open="!!stylePreset" :preset="stylePreset" @close="stylePreset = null" @saved="stylePreset = null" />

      <StudioPublishModal
        :open="!!publishAsset"
        :asset="publishAsset"
        :project-id="publishAsset?.project_id"
        @close="publishAsset = null"
      />
    </div>
  </section>
</template>
<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';

/* 筛选浮层由 Nuxt UI 挂载到 body。 */
.asset-filter-popup[data-slot="content"] {
  z-index: 420; width: min(178px, calc(100vw - 24px)); max-height: min(340px, var(--reka-combobox-content-available-height, 60dvh));
  border: 1px solid var(--st-chip-border); border-radius: 13px; background: var(--st-pop); color: var(--st-text);
  box-shadow: var(--st-shadow);
}
.asset-filter-popup.asset-project-popup { width: min(280px, calc(100vw - 24px)); }
.asset-filter-popup [data-slot="viewport"] { scrollbar-width: thin; scrollbar-color: var(--st-scroll) transparent; }
.asset-filter-popup [data-slot="input"] { border-color: var(--st-border); }
.asset-filter-popup [data-slot="item"] { color: var(--st-text-soft); }
.asset-filter-popup [data-slot="item"]:is([data-highlighted],[aria-selected="true"]) {
  background: var(--st-hover); color: var(--st-text);
}
.asset-filter-popup [aria-selected="true"] { font-weight: 600; }
.asset-filter-popup [data-slot="item"]::before { display: none; }
</style>

<style scoped>
.asset-library { min-height: 100%; }
.asset-library .projects-stick { margin-bottom: 8px; }
.media-tools, .media-kinds, .media-display, .media-views, .upload-retry, .subject-images {
  display: flex; align-items: center; min-width: 0;
}
.media-tools { container: media-tools / inline-size; justify-content: space-between; margin-top: 12px; gap: 8px; }
.media-kinds { flex: none; flex-wrap: nowrap; }
.media-kinds button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; max-width: 110px; }
.media-display { gap: 6px; }
.media-control { flex: none; }
.media-views button, .media-control, .media-empty :is(button,a), .upload-retry button {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 34px;
  border-radius: 9px; padding: 0 12px; font-size: 13px; font-weight: 500; white-space: nowrap;
  cursor: pointer; color: var(--st-text-soft); transition: color .16s, background .16s;
}
.media-views button:hover, .media-control:hover, .upload-retry button:hover {
  color: var(--st-text); background: var(--st-hover);
}
.media-total { color: var(--st-muted); font-size: 12px; margin-left: 10px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.media-display :deep(.asset-filter-trigger) {
  min-width: 0; max-width: 210px; height: 34px; padding-inline: 32px 29px;
  background: transparent; color: var(--st-text-soft); border-radius: 9px; cursor: pointer;
  font-size: 13px; font-weight: 500;
}
.media-display :deep(.asset-filter-trigger:is(:hover,.filtered,[data-state=open])) {
  color: var(--st-text); background: var(--st-hover);
}
.media-display :deep(.asset-filter-trigger:focus-visible) { outline: 2px solid var(--st-text-soft); outline-offset: 1px; }
.media-views { flex: none; gap: 2px; background: var(--st-hover); padding: 3px; border-radius: 10px; margin-left: 5px; }
.media-views button { width: 31px; height: 28px; padding: 0; color: var(--st-muted); border-radius: 7px; }
.media-views button[aria-pressed=true] { background: var(--st-elevated); color: var(--st-text); box-shadow: 0 1px 4px rgba(0,0,0,.09); }
.media-empty {
  display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
  min-height: clamp(300px, 52vh, 560px); padding: 36px 16px; gap: 8px;
}
.media-empty__sources { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.media-empty h2 { font-size: 18px; font-weight: 600; letter-spacing: -.02em; }
.media-empty p { font-size: 14px; color: var(--st-text-soft); }
.media-empty :is(button,a) { height: 38px; padding: 0 16px; margin-top: 14px; color: var(--st-on-text); background: var(--st-on); }
.media-empty :is(button,a):hover { opacity: .86; }
.empty-illustration { position: relative; height: 76px; width: 150px; margin-bottom: 15px; }
.empty-illustration > * {
  position: absolute; display: grid; width: 62px; height: 70px; place-content: center; left: 44px;
  background: var(--st-card); box-shadow: var(--st-shadow-soft); border: 1px solid var(--st-border);
  border-radius: 12px; font-size: 26px; color: var(--st-muted);
}
.empty-illustration > :first-child { transform: translate(-35px,7px) rotate(-15deg); }
.empty-illustration > :nth-child(2) { transform: translate(35px,7px) rotate(15deg); }
.empty-illustration > :last-child { color: var(--st-text); transform: translateY(-5px); }
.upload-retry { gap: 8px; padding: 6px 10px; margin-bottom: 14px; border-radius: 10px; background: var(--st-hover); font-size: 13px; }
.upload-retry .truncate { flex: 1; }
.upload-retry button { padding: 0 6px; }
.drop-overlay {
  position: fixed; inset: 12px; z-index: 100; display: flex; flex-direction: column; align-items: center;
  padding: 16px; text-align: center; overflow-wrap: anywhere;
  justify-content: center; gap: 12px; background: var(--st-float); backdrop-filter: blur(10px);
  border: 2px dashed var(--st-text-soft); border-radius: 22px; pointer-events: none;
}
.drop-overlay strong { font-size: 22px; }
.drop-overlay span { font-size: 14px; color: var(--st-text-soft); }
.subject-images { gap: 8px; margin: 12px 0; }
.subject-images img { width: min(14%,60px); aspect-ratio: 1; border-radius: 8px; object-fit: cover; }
.subject-images img:first-child { outline: 1px solid var(--st-text); outline-offset: 2px; }
@media (max-width: 760px) {
  .asset-library .projects-stick { margin-inline: 0; padding-inline: 0; position: static; }
}
@container media-tools (max-width: 1040px) {
  .media-kinds, .media-display { gap: 2px; }
  .media-kinds button { gap: 4px; padding-inline: 6px; max-width: 9cqi; }
  .media-control { width: 34px; padding: 0; }
  .media-control > span:last-child { display: none; }
}
@container media-tools (max-width: 880px) {
  .media-kinds button { padding-inline: 5px; }
  .media-total { margin-left: 4px; }
  .media-display :deep(.asset-filter-trigger) { padding-inline: 30px 8px; }
  .media-display :deep([data-slot="trailing"]) { display: none; }
  .media-display :deep(.media-sort) { flex: none; width: 34px; padding: 0; }
  .media-display :deep(.media-sort [data-slot="value"]) { display: none; }
  .media-display :deep(.media-sort [data-slot="leading"]) { inset: 0; padding: 0; justify-content: center; }
}
@container media-tools (max-width: 710px) {
  .media-total { display: none; }
}
@container media-tools (max-width: 650px) {
  .media-kinds button { width: 34px; padding: 0; }
  .media-kinds button > span:last-child { display: none; }
}
@container media-tools (max-width: 510px) {
  .media-kinds, .media-display { gap: 0; }
  .media-kinds button, .media-control, .media-display :deep(.asset-filter-trigger) {
    flex: none; width: min(36px, 10cqi); max-width: none; padding: 0;
  }
  .media-display :deep(.asset-filter-trigger [data-slot="value"]),
  .media-display :deep(.asset-filter-trigger [data-slot="placeholder"]) { display: none; }
  .media-display :deep(.asset-filter-trigger [data-slot="leading"]) { inset: 0; padding: 0; justify-content: center; }
  .media-views { margin-left: 0; }
}
@container media-tools (max-width: 370px) {
  .media-views button[aria-pressed="true"] { display: none; }
}
</style>
