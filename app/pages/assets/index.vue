<script setup lang="ts">
import { useAssetTrashPreview } from '~/composables/useAssetTrashPreview'
import assetApi, { type AssetSort } from '~/api/asset'
import projectApi from '~/api/project'
import CanvasStyleEditModal, { type StylePreset } from '~/components/canvas/CanvasStyleEditModal.vue'
import { assetCategories, assetFilters, assetTab, canGroupSubject, ownsAsset } from '~/utils/asset-library'
import { collectTrashIds, purgeTrashBatches } from '~/utils/asset-trash-purge'
import { useTrashPurgeScope } from '~/composables/useTrashPurgeScope'
import StudioAssetSaveModal from '~/components/studio/StudioAssetSaveModal.vue'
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
const { confirm } = useConfirm()
const { confirmTrash, previewing } = useAssetTrashPreview()

function notify(title: string, color: 'neutral' | 'error' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

const keyword = ref('')
const typeFilter = ref<AssetType | ''>('')
const { user } = useAuth()
const { teamId, canGenerate } = useWorkspace()
const sourceFilter = computed(() => assetTab(route.query.source))
const libraryOpen = computed(() => sourceFilter.value === 'library')
const saveTarget = ref<Asset | null>(null)
const category = ref<AssetLibraryCategory | ''>('')
const trashOpen = computed(() => route.query.trash === '1')
const stylesOpen = computed(() => !trashOpen.value && route.query.source === 'styles')
const showMedia = computed(() => !trashOpen.value && !stylesOpen.value)
const stylesKeyword = ref('')
const search = computed({
  get: () => stylesOpen.value ? stylesKeyword.value : keyword.value,
  set: value => {
    if (stylesOpen.value) stylesKeyword.value = value
    else keyword.value = value
  },
})
const isList = ref(false)
const project = ref<number>()
const sort = ref<AssetSort>('newest')
const projectOptions = ref<{ id: number, name: string }[]>([])
const loadingProjects = ref(false)
const projectFailed = ref(false)
const projectsById = computed(() => new Map(projectOptions.value.map(item => [item.id, item.name])))
function projectName(id: number) {
  return id ? projectsById.value.get(id) || '#' + id : t('assets.library.unassigned')
}
// “全部项目”不传 project_id，0 保留给未关联项目。
const projectChoice = computed({
  get: () => project.value ?? -1,
  set: (id: number) => { project.value = id === -1 ? undefined : id },
})
const projectItems = computed(() => {
  const counts = new Map<string, number>()
  for (const { name } of projectOptions.value)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  return [
    { value: -1, label: t('assets.library.projects') },
    { value: 0, label: t('assets.library.unassigned') },
    ...projectOptions.value.map(({ id, name }) => ({
      value: id,
      label: (counts.get(name) ?? 0) > 1 ? `${name} · #${id}` : name,
    })),
  ]
})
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
const filtered = computed(() => !!(typeFilter.value || keyword.value.trim() || project.value !== undefined || (libraryOpen.value && category.value)))

async function loadProjects() {
  if (loadingProjects.value) return
  loadingProjects.value = true
  projectFailed.value = false
  try {
    const rows: { id: number, name: string }[] = []
    for (let page = 1; ; page++) {
      const res = await projectApi.list({ page, page_size: 100 })
      if (!res?.success || !res.data) {
        projectFailed.value = true
        break
      }
      const batch = res.data.items ?? []
      rows.push(...batch.map(({ id, name }) => ({ id, name })))
      if (!batch.length || rows.length >= res.data.total) break
    }
    projectOptions.value = rows
  }
  finally {
    loadingProjects.value = false
  }
}

function mine(item: Asset) {
  return ownsAsset(item, Number(user.value?.id), teamId.value)
}

const title = computed(() => {
  if (trashOpen.value) return t('回收站')
  if (stylesOpen.value) return t('canvas.styleLibrary.myStyles')
  if (sourceFilter.value === 'upload') return t('assets.library.uploads')
  if (sourceFilter.value === 'generated') return t('common.shared.generationHistory')
  if (sourceFilter.value === 'favorites') return t('assets.library.favorites')
  return teamId.value ? t('assets.library.team') : t('assets.library.personal')
})
useHead({ title })
const usageVersion = ref(0)
const stylePreset = ref<StylePreset | null>(null)
const dragDepth = ref(0)
const failedUploads = shallowRef<File[]>([])
const retryProject = ref<number>()

const styles = ref<{ openEditor: () => void } | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const uploadProgress = ref({ done: 0, total: 0 })
const publishAsset = ref<Asset | null>(null)
const refsAsset = ref<Asset | null>(null)
const refs = ref<AssetRef[]>([])
const refsBusy = ref(false)
const refsFailed = ref(false)
const PAGE_SIZE = 24
const TRASH_PAGE_SIZE = 18
let keywordTimer: number | undefined

const {
  items: assets,
  total,
  loading,
  adopt,
  busy,
  failed,
  loadingMore,
  hasMore,
  reload,
  loadMore,
  removeById,
} = useStudioPaged<Asset>({
  pageSize: PAGE_SIZE,
  async fetch(page, pageSize) {
    const res = await assetApi.list({
      page,
      page_size: pageSize,
      ...assetFilters(sourceFilter.value, typeFilter.value, keyword.value, project.value, sort.value),
      category: libraryOpen.value && category.value ? category.value : undefined,
    })
    if (!res?.success || !res.data) {
      notify(res?.message || t('资产列表加载失败'), 'error')
      return null
    }
    return res.data
  },
})

type TrashAsset = Asset & { deleted_at: string }

const {
  items: trashItems,
  busy: trashBusy,
  failed: trashFailed,
  loadingMore: trashLoadingMore,
  hasMore: trashHasMore,
  reload: reloadTrash,
  loadMore: loadMoreTrash,
  removeById: removeTrashItem,
} = useStudioPaged<TrashAsset>({
  pageSize: TRASH_PAGE_SIZE,
  async fetch(page, pageSize) {
    const res = await assetApi.trash({ page, page_size: pageSize })
    if (!res?.success || !res.data) {
      notify(res?.message || t('回收站加载失败'), 'error')
      return null
    }
    return res.data
  },
})

// ---- 回收站 ----
const selectedTrash = ref<number[]>([])
const restoring = ref(false)
const purging = ref<'selected' | 'all' | ''>('')
const capturePurgeScope = useTrashPurgeScope(() => trashOpen.value)
const trashPending = computed(() => restoring.value || !!purging.value)
const allTrashSelected = computed(() => trashItems.value.length > 0 && selectedTrash.value.length === trashItems.value.length)

function toggleTrashItem(id: number) {
  selectedTrash.value = selectedTrash.value.includes(id)
    ? selectedTrash.value.filter(i => i !== id)
    : [...selectedTrash.value, id]
}

function toggleAllTrash() {
  selectedTrash.value = allTrashSelected.value ? [] : trashItems.value.map(i => i.id)
}

async function restoreTrash() {
  if (!selectedTrash.value.length || trashPending.value)
    return
  restoring.value = true
  try {
    const results = await Promise.all(selectedTrash.value.map(id => assetApi.restore(id)))
    const failed = results.filter(r => !r?.success).length
    const detail = results.find(r => !r?.success)?.message
    notify(failed ? [t('{n} 个恢复失败', { n: failed }), detail].filter(Boolean).join(' · ') : t('已恢复'), failed ? 'error' : 'neutral')
    selectedTrash.value = []
    usageVersion.value++
    await reloadTrash()
  }
  finally {
    restoring.value = false
  }
}

async function purgeTrash(mode: 'selected' | 'all') {
  if (trashPending.value || !canGenerate.value) return
  const { valid, owns } = capturePurgeScope()
  const all = mode === 'all'
  purging.value = mode
  try {
    const ids = all
      ? await collectTrashIds<TrashAsset>(async (page) => {
          if (!valid()) return null
          const res = await assetApi.trash({ page, page_size: 100 })
          return res?.success ? res.data ?? null : null
        }, owns).catch(() => null)
      : selectedTrash.value.slice()
    if (!valid() || !ids?.length || (!all && ids.some(id => !trashItems.value.some(row => row.id === id && owns(row))))) {
      if (active && trashOpen.value) notify(t('common.shared.purgeReload'), 'error')
      return
    }
    const only = ids.length === 1 ? trashItems.value.find(item => item.id === ids[0]) : null
    const question = all
      ? t('assets.page.emptyConfirm', { n: ids.length })
      : only ? t('common.shared.purgeConfirm', { name: only.name }) : t('assets.page.purgeConfirm', { n: ids.length })
    const ok = await confirm({
      title: t(all ? 'assets.page.emptyTrash' : 'common.shared.purge'),
      message: [question, t('assets.page.purgeHint')].join('\n'),
      confirmText: t('common.shared.purge'),
      danger: true,
    })
    if (!ok) return
    if (!valid()) {
      if (active && trashOpen.value) notify(t('common.shared.purgeReload'), 'error')
      return
    }
    const result = await purgeTrashBatches(ids, async batch => {
      if (!valid()) return null
      return ids.length === 1 ? assetApi.purge(batch[0]!) : assetApi.purgeMany(batch)
    })
    if (!valid()) return
    const details = [
      result.error,
      result.queued || result.retained ? t('assets.page.purgeStorage', { queued: result.queued, retained: result.retained }) : '',
      result.protected || result.missing || result.unresolved
        ? t('assets.page.purgeSkipped', { blocked: result.protected, missing: result.missing, unresolved: result.unresolved }) : '',
      result.unknown && !result.error ? t('assets.page.purgeUnknown', { n: result.unknown }) : '',
    ]
    toast.add({
      title: t('common.shared.purgeDone', { n: result.purged.length, total: ids.length }),
      description: details.filter(Boolean).join(' '),
      color: result.purged.length === ids.length ? 'success' : 'error',
    })
    selectedTrash.value = []
    for (const id of result.purged) removeTrashItem(id)
    usageVersion.value++
    await reloadTrash()
  }
  finally {
    purging.value = ''
  }
}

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
const removing = ref(false)
const allPicked = computed(() => assets.value.length > 0 && picked.value.length === assets.value.length)

watch(assets, (list) => {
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

function dropPicked(id: number) {
  removeById(id)
  picked.value = picked.value.filter(item => item !== id)
}

/** 按接口上限分批提交。返回还在使用的条目；请求失败时带上错误文案。 */
async function postTrash(ids: number[]) {
  const blocked = new Set<number>()
  let moved = 0
  let failed = 0
  let error = ''
  for (let index = 0; index < ids.length; index += 100) {
    const res = await assetApi.trashMany(ids.slice(index, index + 100))
    if (!res?.success || !res.data) {
      error = res?.message || t('删除失败')
      break
    }
    for (const id of res.data.trashed ?? []) {
      dropPicked(id)
      moved += 1
    }
    for (const id of res.data.missing ?? []) {
      picked.value = picked.value.filter(item => item !== id)
      failed += 1
    }
    for (const id of res.data.protected ?? [])
      blocked.add(id)
    for (const hit of res.data.in_use ?? [])
      blocked.add(hit.id)
  }
  return { blocked: blocked.size, moved, failed, error }
}

async function removePicked() {
  const items = assets.value.filter(item => picked.value.includes(item.id))
  if (!items.length || removing.value || !items.every(mine))
    return
  const ids = await confirmTrash(items)
  if (!ids.length)
    return
  removing.value = true
  try {
    const { blocked, moved, failed, error } = await postTrash(ids)
    if (error)
      notify(error, 'error')
    if (blocked)
      notify(t('account.asset.protectedCount', { n: blocked }), 'neutral')
    if (failed)
      notify(t('account.asset.bulkFailed', { n: failed }), 'error')
    if (moved) {
      usageVersion.value++
      notify(t('已移到回收站'))
    }
  }
  finally {
    removing.value = false
  }
}

const TYPE_TABS = computed(() => [
  { value: '', label: t('全部'), icon: 'i-lucide-layout-grid' },
  { value: 'image', label: t('图片'), icon: 'i-lucide-image' },
  { value: 'video', label: t('视频'), icon: 'i-lucide-video' },
  { value: 'audio', label: t('音频'), icon: 'i-lucide-audio-lines' },
] as const)

function resetFilters() {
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

let active = false
function scheduleLoad(delay = 0) {
  if (!active || !showMedia.value) return
  window.clearTimeout(keywordTimer)
  clearPicked()
  keywordTimer = window.setTimeout(() => {
    if (active && showMedia.value) {
      adopt([], 0)
      void reload()
    }
  }, delay)
}

watch(keyword, () => scheduleLoad(300))
watch([typeFilter, project, sort, category], () => scheduleLoad())
watch([sourceFilter, stylesOpen, trashOpen], () => {
  if (!active || !route.path.endsWith('/assets')) return
  category.value = ''
  saveTarget.value = null
  window.clearTimeout(keywordTimer)
  clearPicked()
  selectedTrash.value = []
  preview.value = null
  dragDepth.value = 0
  if (trashOpen.value) void reloadTrash()
  else if (showMedia.value) scheduleLoad()
})

function pickFiles() {
  fileInput.value?.click()
}

function onFilesChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  void uploadFiles(files, project.value)
}

function onDragEnter(event: DragEvent) {
  if (event.dataTransfer?.types.includes('Files') && showMedia.value && !uploading.value)
    dragDepth.value++
}

function onDrop(event: DragEvent) {
  dragDepth.value = 0
  if (showMedia.value && !uploading.value)
    void uploadFiles(Array.from(event.dataTransfer?.files ?? []), project.value)
}

async function uploadFiles(files: File[], projectId?: number) {
  if (!files.length || uploading.value) return
  const accepted = files.filter(f => /^(image|video|audio)\//.test(f.type))
  if (accepted.length !== files.length) notify(t('assets.library.fileTypes'), 'error')
  if (!accepted.length) return
  const failed: File[] = []
  uploading.value = true
  failedUploads.value = []
  retryProject.value = projectId
  uploadProgress.value = { done: 0, total: accepted.length }
  try {
    for (const file of accepted) {
      const res = await assetApi.upload(file, projectId).catch(() => null)
      if (!res?.success) {
        failed.push(file)
        if (failed.length === 1) notify(res?.message || t('上传失败'), 'error')
      }
      uploadProgress.value.done++
    }
    const n = accepted.length - failed.length
    if (n) {
      notify(t('已上传 {n} 个文件', { n }))
      usageVersion.value++
      if (!active || !showMedia.value) return
      keyword.value = ''
      typeFilter.value = ''
      sort.value = 'newest'
      project.value = projectId
      if (sourceFilter.value !== 'upload')
        await router.replace({ query: { source: 'upload' } })
      scheduleLoad()
      document.querySelector('.studio-content')?.scrollTo({ top: 0 })
    }
  }
  finally {
    failedUploads.value = failed
    uploading.value = false
  }
}

const savingStars = reactive(new Set<number>())
async function favorite(item: Asset) {
  if (savingStars.has(item.id)) return
  savingStars.add(item.id)
  try {
    const res = await assetApi.favorite(item.id)
    if (!res?.success || !res.data) {
      notify(res?.message || t('canvas.styleLibrary.favoriteFail'), 'error')
      return
    }
    const hit = assets.value.find(row => row.id === item.id)
    if (hit) hit.favorited = res.data.favorited
    if (sourceFilter.value === 'favorites' && !res.data.favorited)
      dropPicked(item.id)
  }
  finally { savingStars.delete(item.id) }
}

const selected = computed(() => {
  const byId = new Map(assets.value.map(item => [item.id, item]))
  return picked.value.map(id => byId.get(id)).filter((item): item is Asset => !!item)
})
const allMine = computed(() => selected.value.every(mine))
const allStarred = computed(() => selected.value.every(item => item.favorited))
const starLabel = computed(() => allStarred.value ? t('assets.library.unstar') : t('assets.library.star'))
const batchSaving = ref(false)
async function starSelection() {
  if (batchSaving.value) return
  const desired = !allStarred.value
  const items = selected.value.filter(item => !!item.favorited !== desired)
  batchSaving.value = true
  try {
    for (const item of items) await favorite(item)
  }
  finally { batchSaving.value = false }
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
    renaming.value = null
    if (keyword.value.trim()) scheduleLoad()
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
    default: return t('画布 #{id} 的成片时间线', { id: ref.id })
  }
}

async function removeAsset(item: Asset) {
  if (!mine(item)) return
  if (!(await confirmTrash([item])).length)
    return
  const res = await assetApi.remove(item.id)
  if (!res?.success) {
    const reason = res?.data?.reason
    notify(reason === 'asset_protected' || reason === 'in_use' ? t('account.asset.protectedCount', { n: 1 }) : (res?.message || t('删除失败')), 'error')
    return
  }
  dropPicked(item.id)
  usageVersion.value++
  notify(t('已移到回收站'))
}

const preview = ref<Asset | null>(null)
const previewIndex = computed(() => assets.value.findIndex(row => row.id === preview.value?.id))
function movePreview(step: number) {
  const item = assets.value[previewIndex.value + step]
  if (item) preview.value = item
}
watch(preview, (item) => {
  if (item && previewIndex.value >= assets.value.length - 2 && hasMore.value)
    void loadMore()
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
  else if (trashOpen.value) {
    if (!trashPending.value) selectedTrash.value = []
  }
  else if (!preview.value && !publishAsset.value && !stylePreset.value) clearPicked()
}

function activate() {
  if (active) return
  active = true
  window.addEventListener('keydown', onModalKeydown)
  if (trashOpen.value) void reloadTrash()
  else if (showMedia.value) {
    adopt([], 0)
    void reload()
  }
  void loadProjects()
}

function deactivate() {
  active = false
  saveTarget.value = null
  window.removeEventListener('keydown', onModalKeydown)
  window.clearTimeout(keywordTimer)
  dragDepth.value = 0
  preview.value = null
  clearPicked()
  selectedTrash.value = []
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
        <StudioLibraryHeader
          v-model="search" :trash="trashOpen" :refresh="usageVersion"
          :placeholder="stylesOpen ? t('assets.library.searchStyles') : t('assets.library.search')"
        >
          <button v-if="stylesOpen" type="button" class="library-primary" @click="styles?.openEditor()">
            <UIcon name="i-lucide-plus" class="size-4" />{{ t('新建风格') }}
          </button>
          <button v-else type="button" class="library-primary" :disabled="uploading" @click="pickFiles">
            <UIcon :name="uploading ? 'i-lucide-loader-circle' : 'i-lucide-upload'" class="size-4" :class="{ 'animate-spin': uploading }" />
            {{ uploading ? t('上传中') + ' ' + uploadProgress.done + '/' + uploadProgress.total : t('上传素材') }}
          </button>
        </StudioLibraryHeader>
        <input ref="fileInput" type="file" multiple accept="image/*,video/*,audio/*" hidden @change="onFilesChosen">
        <div v-if="trashOpen" class="projects-toolbar projects-toolbar--filters projects-trash__head">
          <p class="projects-trash__note">{{ t('assets.page.retention') }}</p>
          <div class="projects-toolbar__right">
            <button type="button" class="projects-trash__all" :disabled="!trashItems.length || trashPending" @click="toggleAllTrash">
              {{ allTrashSelected ? t('common.shared.deselectAll') : t('assets.library.selectAll') }}
            </button>
            <button
              v-if="canGenerate" type="button" class="projects-trash__all empty-trash"
              :disabled="!trashItems.length || trashPending" @click="purgeTrash('all')"
            >
              <UIcon name="i-lucide-trash-2" class="size-4" />
              {{ purging === 'all' ? t('common.shared.loading') : t('assets.page.emptyTrash') }}
            </button>
          </div>
        </div>
        <div v-else-if="showMedia" class="media-tools">
          <div v-if="libraryOpen" class="library-categories" role="group" :aria-label="t('assets.library.categories')">
            <button type="button" :aria-pressed="!category" @click="category = ''">{{ t('assets.library.categories') }}</button>
            <button v-for="option in assetCategories" :key="option.value" type="button" :aria-pressed="category === option.value" @click="category = option.value">
              <UIcon :name="option.icon" class="size-4" />{{ t(option.label) }}
            </button>
          </div>
          <div class="show-tags media-kinds" role="group" :aria-label="t('类型')">
            <button
              v-for="tab in TYPE_TABS" :key="tab.value" type="button"
              :class="{ 'is-on': typeFilter === tab.value }" :aria-pressed="typeFilter === tab.value" @click="typeFilter = tab.value"
            >
              <UIcon :name="tab.icon" class="size-4" />{{ tab.label }}
            </button>
            <span v-if="!busy && !loading && !failed" class="media-total">{{ t('assets.library.count', { n: total }) }}</span>
          </div>
          <div class="media-display">
            <button v-if="projectFailed" type="button" class="media-control" @click="loadProjects">
              <UIcon name="i-lucide-refresh-cw" class="size-4" />{{ t('assets.library.projectFailed') }}
            </button>
            <USelectMenu
              v-else
              v-model="projectChoice"
              :items="projectItems"
              value-key="value"
              :aria-label="t('assets.library.projects')"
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
              v-model="sort"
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

      <StudioMyStyles v-if="stylesOpen" ref="styles" v-model:keyword="stylesKeyword" hide-create />
      <div v-else-if="showMedia" class="media-body">
        <div v-if="failedUploads.length && !uploading" class="upload-retry" role="alert">
          <UIcon name="i-lucide-circle-alert" class="size-4" />
          <span class="truncate">{{ failedUploads.map(file => file.name).join(' · ') }}</span>
          <button type="button" @click="uploadFiles(failedUploads, retryProject)">{{ t('assets.library.retryUploads', { n: failedUploads.length }) }}</button>
          <button type="button" :aria-label="t('关闭')" @click="failedUploads = []"><UIcon name="i-lucide-x" /></button>
        </div>

        <StudioPaging
          :loading="busy || loading" :error="failed" :loading-more="loadingMore"
          :has-more="hasMore" :count="assets.length" :load-more="loadMore"
          grid-class="media-placeholder" hide-end
        >
          <template #skeleton>
            <div class="media-grid" :class="{ 'in-list': isList }">
              <div v-for="n in 8" :key="n" aria-hidden="true">
                <USkeleton :class="isList ? 'h-20 rounded-lg' : 'aspect-[1.62] rounded-xl'" />
                <template v-if="!isList">
                  <USkeleton class="mt-3 h-3.5 w-2/3" />
                  <USkeleton class="mt-2 h-3 w-2/5" />
                </template>
              </div>
            </div>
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
                <span><UIcon :name="filtered ? 'i-lucide-search' : sourceFilter === 'favorites' ? 'i-lucide-star' : 'i-lucide-image'" /></span>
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
              <template v-else-if="sourceFilter === 'favorites'">
                <h2>{{ t('assets.library.noFavorites') }}</h2>
                <p>{{ t('assets.library.starHint') }}</p>
                <NuxtLink :to="localePath('/assets')">{{ t(teamId ? 'assets.library.team' : 'assets.library.personal') }}</NuxtLink>
              </template>
              <template v-else-if="sourceFilter === 'generated'">
                <h2>{{ t('assets.library.noGenerated') }}</h2>
                <NuxtLink :to="localePath('/canvas')">{{ t('assets.library.create') }}</NuxtLink>
              </template>
              <template v-else>
                <h2>{{ t('assets.library.empty') }}</h2>
                <p>{{ t('assets.library.dropHint') }}</p>
                <button type="button" :disabled="uploading" @click="pickFiles"><UIcon name="i-lucide-plus" class="size-4" />{{ t('上传素材') }}</button>
              </template>
            </div>
          </template>
          <div class="media-grid" :class="{ 'in-list': isList }">
            <StudioAssetCard
              v-for="item in assets" :key="item.id"
              :item="item" :mine="mine(item)" :list="isList"
              :project="projectName(item.project_id)" :date="formatDate(item.created_at)"
              :selected="picked.includes(item.id)" :selecting="!!picked.length" :saving="savingStars.has(item.id)"
              @preview="preview = item" @select="togglePicked(item.id)" @favorite="favorite(item)"
              @library="saveTarget = item"
              @use="useAsset(item)" @download="download([item])" @rename="rename(item)"
              @subject="openSubject([item])" @style="makeStyle(item)" @publish="openPublish(item)"
              @refs="openRefs(item)" @remove="removeAsset(item)"
            />
          </div>
        </StudioPaging>

        <StudioAssetSaveModal
          v-if="saveTarget" :asset-id="saveTarget.id" :expected-url="saveTarget.url"
          @close="saveTarget = null" @changed="usageVersion++; scheduleLoad()"
        />
        <StudioSelectionBar
          :count="picked.length" :all-selected="allPicked" :select-all-title="t('assets.library.selectAll')"
          @toggle-all="toggleAllPicked" @clear="clearPicked"
        >
          <button type="button" :disabled="batchSaving" :aria-label="starLabel" :title="starLabel" @click="starSelection">
            <UIcon name="i-lucide-star" class="size-4" /><span class="selection-text">{{ starLabel }}</span>
          </button>
          <button type="button" :disabled="downloading" :aria-label="t('下载')" :title="t('下载')" @click="download(selected)">
            <UIcon name="i-lucide-download" class="size-4" /><span :class="{ 'selection-text': !downloading }">{{ downloading ? progress : t('下载') }}</span>
          </button>
          <button v-if="allMine && canGroupSubject(selected)" type="button" :aria-label="t('存为主体')" :title="t('存为主体')" @click="openSubject(selected)">
            <UIcon name="i-lucide-scan-face" class="size-4" /><span class="selection-text">{{ t('存为主体') }}</span>
          </button>
          <button v-if="allMine" type="button" class="remove" :disabled="removing || previewing" :aria-label="t('移到回收站')" :title="t('移到回收站')" @click="removePicked">
            <UIcon name="i-lucide-trash" class="size-4" />
          </button>
        </StudioSelectionBar>
      </div>
      <div v-if="dragDepth" class="drop-overlay">
        <UIcon name="i-lucide-cloud-upload" class="size-10" />
        <strong>{{ t('assets.library.drop') }}</strong>
        <span>{{ projectName(project || 0) }}</span>
      </div>

      <div v-if="trashOpen" class="projects-trash" :class="{ 'has-bar': selectedTrash.length }">
        <StudioPaging
          grid-class="projects-grid"
          hide-end
          :loading="trashBusy"
          :error="trashFailed"
          :loading-more="trashLoadingMore"
          :has-more="trashHasMore && !trashPending"
          :count="trashItems.length"
          :empty-title="t('回收站是空的')"
          :empty-description="t('common.shared.trashEmpty')"
          :load-more="loadMoreTrash"
        >
          <template #skeleton>
            <article v-for="n in 8" :key="n" class="projects-card projects-card--skeleton" aria-hidden="true">
              <USkeleton class="projects-card__thumb" />
              <div class="projects-card__meta">
                <div class="projects-card__text">
                  <USkeleton class="h-3.5 w-3/5" />
                  <USkeleton class="mt-1.5 h-3 w-2/5" />
                </div>
              </div>
            </article>
          </template>
          <div class="projects-grid">
            <article
              v-for="item in trashItems"
              :key="item.id"
              class="projects-card"
              :class="{ 'is-picked': selectedTrash.includes(item.id) }"
            >
              <button
                type="button"
                class="projects-card__thumb"
                :aria-label="item.name"
                :aria-pressed="selectedTrash.includes(item.id)"
                :disabled="trashPending"
                @click="toggleTrashItem(item.id)"
              >
                <img v-if="item.type === 'image'" :src="assetUrl(item)" :alt="item.name" loading="lazy" decoding="async">
                <img v-else-if="item.type === 'video' && item.cover_url" :src="resolveMediaUrl(item.cover_url)" :alt="item.name" loading="lazy" decoding="async">
                <video v-else-if="item.type === 'video'" :src="assetUrl(item)" muted preload="none" />
                <UIcon v-else :name="item.type === 'audio' ? 'i-lucide-music' : 'i-lucide-file'" class="projects-card__ph" />
                <span class="projects-trash__check" :class="{ 'is-on': selectedTrash.includes(item.id) }" />
              </button>
              <div class="projects-card__meta">
                <div class="projects-card__text">
                  <h2 class="projects-card__title" :title="item.name">{{ item.name }}</h2>
                  <p v-if="item.deleted_at" class="projects-card__sub">{{ t('common.shared.trashedAt', { date: formatDate(Date.parse(item.deleted_at) / 1000) }) }}</p>
                </div>
              </div>
            </article>
          </div>
        </StudioPaging>
        <StudioTrashSelectionBar
          :count="selectedTrash.length" :all-selected="allTrashSelected" :select-all-title="t('assets.library.selectAll')"
          :restoring="restoring" :purging="!!purging" :can-purge="canGenerate"
          @toggle-all="toggleAllTrash" @clear="selectedTrash = []" @restore="restoreTrash" @purge="purgeTrash('selected')"
        />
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
              <NuxtLink :to="refHref(ref)" @click="closeRefs">{{ refLabel(ref) }}</NuxtLink>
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
        v-if="preview" :asset="preview" :mine="mine(preview)" :project-name="projectName(preview.project_id)"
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
.projects-trash__head .projects-toolbar__right { flex-wrap: wrap; margin-left: auto; }
.projects-trash__head .empty-trash {
  display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 8px;
  color: #dc2626; border-radius: 8px;
}
.projects-trash__head .empty-trash:hover:not(:disabled) { color: #dc2626; background: #e74c5114; }
html.dark .projects-trash__head .empty-trash { color: #f87171; }
.asset-library .projects-stick { margin-bottom: 8px; }
.media-tools, .media-kinds, .media-display, .media-views, .upload-retry, .subject-images {
  display: flex; align-items: center; min-width: 0;
}
.media-tools { justify-content: space-between; flex-wrap: wrap; margin-top: 12px; gap: 12px; }
.library-categories { display: flex; gap: 6px; flex-basis: 100%; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.library-categories button {
  display: inline-flex; gap: 6px; align-items: center; white-space: nowrap; font-size: 13px;
  padding: 7px 12px; border-radius: 9px; color: var(--st-text-soft); cursor: pointer;
}
.library-categories button:hover { background: var(--ui-bg-elevated); }
.library-categories button[aria-pressed="true"] { color: var(--ui-text-inverted); background: var(--ui-bg-inverted); }
.media-kinds { flex-wrap: nowrap; align-items: center; }
.media-kinds button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; }
.media-display { gap: 6px; }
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
.media-body { container: assets / inline-size; }
.media-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(245px,100%), 1fr)); gap: 26px 18px; }
.media-body :deep(.media-placeholder) { --ui-bg-elevated: var(--st-skel); }
.media-grid.in-list { grid-template-columns: minmax(0,1fr); gap: 0; }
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
  justify-content: center; gap: 12px; background: var(--st-float); backdrop-filter: blur(10px);
  border: 2px dashed var(--st-text-soft); border-radius: 22px; pointer-events: none;
}
.drop-overlay strong { font-size: 22px; }
.drop-overlay span { font-size: 14px; color: var(--st-text-soft); }
.subject-images { gap: 8px; margin: 12px 0; }
.subject-images img { width: min(14%,60px); aspect-ratio: 1; border-radius: 8px; object-fit: cover; }
.subject-images img:first-child { outline: 1px solid var(--st-text); outline-offset: 2px; }
@container assets (max-width: 510px) {
  .media-grid:not(.in-list) { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 18px 12px; }
}
@media (max-width: 1060px) {
  .library-categories { gap: 3px; }
  .library-categories button { gap: 4px; padding-inline: 8px; font-size: 12px; }
  .media-display { gap: 0; }
  .media-tools { gap: 8px; }
  .media-total { display: none; }
}
@media (max-width: 760px) {
  .asset-library .projects-stick { margin-inline: 0; padding-inline: 0; position: static; }
  .media-display, .media-kinds { width: 100%; }
  .media-kinds { overflow-x: auto; scrollbar-width: none; }
  .media-kinds button { flex: 1; gap: 5px; padding-inline: 6px; }
  .media-display :deep(.asset-filter-trigger) { max-width: calc(100% - 176px); font-size: 12px; }
  .media-display :deep(.asset-filter-trigger:last-of-type) { flex-shrink: 0; max-width: 35%; }
  .media-views { margin-left: auto; }
}
</style>
