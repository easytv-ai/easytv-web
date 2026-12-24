<script setup lang="ts">
import { useProjectCover } from '~/composables/useProjectCover'
import { useProjectMove } from '~/composables/useProjectMove'
import { useProjectPurge } from '~/composables/useProjectPurge'
import projectApi from '~/api/project'
import { useProjectTrash } from '~/composables/useProjectTrash'
import { useStudioRemovalScope } from '~/composables/useStudioRemovalScope'
import type { CanvasSummary, Project } from '~/types/creative'
import { authUserHeaders } from '~/utils/auth-user'
import { resolveAcceptLanguageHeader } from '~/utils/acceptLanguage'
import { startHiddenAwarePoll } from '~/utils/hidden-poll'
import { canManageTrash, projectTrashDays } from '~/utils/project-trash'
import { handleTeamForbidden } from '~/utils/workspace'

const { t } = useI18n()

definePageMeta({
  layout: 'studio',
  middleware: 'auth',
  // 列表页缓存实例：从详情页返回时保留已加载的数据与滚动位置
  keepalive: true,
})

useHead(() => ({ title: t('common.shared.myProjects') }))

const toast = useToast()
const localePath = useLocalePath()
const { openNewProject, openProject } = useStudioNav()

/** 剧集设定（API.md 27）：项目级的人物关系 / 道具 / 线索 / 每集记录 */
function openBible(item: Project) {
  menuFor.value = null
  void navigateTo(localePath(`/bible?project=${item.id}`))
}
const { canRemove, trashProject } = useProjectTrash()
const route = useRoute()
const { isTeam, teams, currentTeam, teamId, isTeamAdmin, canGenerate, loadTeams } = useWorkspace()

function notify(title: string, color: 'neutral' | 'error' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

const keyword = ref('')
const menuFor = ref<number | null>(null)
const PAGE_SIZE = 24
const projectListQuery = { page: 1, page_size: PAGE_SIZE }
const TRASH_PAGE_SIZE = 18
let keywordTimer: number | undefined

const {
  items: projects,
  total: projectTotal,
  page: projectsPage,
  loading: projectsLoading,
  busy,
  failed,
  loaded: projectsLoaded,
  loadingMore,
  hasMore,
  replacing,
  reload,
  loadMore,
  adopt,
  fail: failProjects,
} = useStudioPaged<Project>({
  pageSize: PAGE_SIZE,
  cacheKey: 'projects',
  query: () => keyword.value.trim(),
  async fetch(page, pageSize) {
    const q = keyword.value.trim()
    const res = await projectApi.list({
      page,
      page_size: pageSize,
      keyword: q || undefined,
    })
    if (!res?.success || !res.data) {
      notify(res?.message || t('项目列表加载失败'), 'error')
      return null
    }
    return res.data
  },
})

/** 批注抽屉：卡片角标与站内信深链（/projects?id=&comment=1）都从这里进 */
const commentOpen = ref(false)
const commentTarget = ref<Project | null>(null)

function openComments(item: Project) {
  menuFor.value = null
  commentTarget.value = item
  commentOpen.value = true
}

function closeComments() {
  commentOpen.value = false
}

/**
 * 抽屉里发表 / 解决 / 删除批注后同步卡片角标。
 * 目标项目可能已经不在当前 tab 的列表里（比如从站内信深链进来），找不到就只更新抽屉里的那份。
 */
function onOpenCountChange(projectId: number, delta: number) {
  const apply = (row: Project) => {
    row.open_comments = Math.max(0, (row.open_comments || 0) + delta)
  }
  const row = projects.value.find(item => item.id === projectId)
  if (row)
    apply(row)
  else if (commentTarget.value?.id === projectId)
    apply(commentTarget.value)
}

const {
  items: trashItems,
  busy: trashBusy,
  failed: trashFailed,
  loadingMore: trashLoadingMore,
  hasMore: trashHasMore,
  reload: reloadTrash,
  loadMore: loadMoreTrash,
  removeById: removeTrashItem,
} = useStudioPaged<Project>({
  pageSize: TRASH_PAGE_SIZE,
  async fetch(page, pageSize) {
    const res = await projectApi.trash({ page, page_size: pageSize, include_managed: isTeamAdmin.value || undefined })
    if (!res?.success || !res.data) {
      notify(res?.message || t('回收站加载失败'), 'error')
      return null
    }
    return res.data
  },
})

const renameOpen = ref(false)
const renameTarget = ref<Project | null>(null)
const renameName = ref('')
const renaming = ref(false)
const renameInput = ref<HTMLInputElement | null>(null)
const canRename = computed(() => !!renameName.value.trim() && !renaming.value)

const tab = ref<'list' | 'trash'>('list')
const selectedTrash = ref<number[]>([])
const restoring = ref(false)
const pageActive = ref(true)
const captureRestore = useStudioRemovalScope(() => pageActive.value && tab.value === 'trash')
const trashNow = ref(Date.now())
const {
  clearingAll, progress: purgeProgress, filesPaused,
  pending: purging, rows: purgeRows, ready: purgeReady, skipped: purgeSkipped, unused: purgeUnused,
  allowPartial, removeUnused, saving: deleting, canConfirm: canPurge, reset: closePurge, check: previewPurge, submit: confirmPurge,
} = useProjectPurge({
  active: () => pageActive.value && tab.value === 'trash' && !restoring.value,
  selected: selectedTrash,
  items: trashItems,
  remove: removeTrashItem,
  reload: reloadTrash,
})
const trashPending = computed(() => restoring.value || purging.value)

watch(() => pageActive.value && tab.value === 'trash', (visible, _, onCleanup) => {
  if (!visible)
    return
  const tick = () => { trashNow.value = Date.now() }
  tick()
  onCleanup(startHiddenAwarePoll(tick, 60_000))
})

function trashStatus(item: Project) {
  const days = projectTrashDays(item.trash_expires_at, trashNow.value)
  if (days === null)
    return t('projects.page.trashUnscheduled')
  if (!days)
    return t('projects.page.trashExpired')
  if (days === 1)
    return t('projects.page.trashLastDay')
  return t('剩余 {n} 天', { n: days })
}

/** 侧栏「我的项目」和这里共用一份列表，改名、删除、移动后马上对上 */
const sideSnap = useState<{ items: Project[], total: number, page: number } | null>('studio-my-projects', () => null)
const projectsRev = useState('studio-projects-rev', () => 0)

function patchSide(id: number, next: Project | null) {
  const snap = sideSnap.value
  if (!snap)
    return
  const items = next
    ? snap.items.map(item => item.id === id ? { ...item, ...next } : item)
    : snap.items.filter(item => item.id !== id)
  sideSnap.value = {
    ...snap,
    items,
    total: next ? snap.total : Math.max(0, snap.total - 1),
  }
  projectsRev.value += 1
}

const ownTrash = computed(() => trashItems.value.filter(item => !item.team_shared && item.can_delete !== false))
const allTrashSelected = computed(() => !!ownTrash.value.length && ownTrash.value.every(item => selectedTrash.value.includes(item.id)))

/** 团队空间里查看者不能新建；个人空间都能建 */
const canCreate = computed(() => canGenerate.value)
/** 多画布项目的查看者也需要从菜单选择画布。 */
function hasMenu(item: Project) {
  return (item.canvas_count ?? 0) > 1 || Boolean(item.can_edit || item.can_delete || item.can_move || !item.permission)
}
/** 改名只给作者（后端 PUT /user/project/:id 按作者校验） */
function canRenameProject(item: Project) {
  return !item.permission || item.permission === 'owner'
}
const { coverTarget, canChangeCover, saveCover } = useProjectCover(projects)
const { movingId, moveWithPreview } = useProjectMove()

/** 个人空间：移到团队；团队空间：移回个人空间（仅作者，API.md 20.4） */
async function moveProject(item: Project) {
  menuFor.value = null
  if (!(await moveWithPreview(item)))
    return
  patchSide(item.id, null)
  await reload()
}

function formatDate(ts: number) {
  if (!ts)
    return ''
  const d = new Date(ts * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function toggleMenu(id: number) {
  menuFor.value = menuFor.value === id ? null : id
}

async function openRename(item: Project) {
  menuFor.value = null
  renameTarget.value = item
  renameName.value = item.name
  renameOpen.value = true
  await nextTick()
  renameInput.value?.focus()
  renameInput.value?.select()
}

function closeRename() {
  if (renaming.value)
    return
  renameOpen.value = false
  renameTarget.value = null
}

async function submitRename() {
  const item = renameTarget.value
  if (!item || renaming.value)
    return
  const name = renameName.value.trim()
  if (!name)
    return
  if (name === item.name) {
    closeRename()
    return
  }
  renaming.value = true
  try {
    const res = await projectApi.update(item.id, { name })
    if (!res?.success) {
      notify(res?.message || t('重命名失败'), 'error')
      return
    }
    item.name = name
    patchSide(item.id, { ...item, name })
    renameOpen.value = false
    renameTarget.value = null
  }
  finally {
    renaming.value = false
  }
}

async function removeProject(item: Project) {
  menuFor.value = null
  if (!(await trashProject(item)))
    return
  patchSide(item.id, null)
  await reload()
  notify(t('已移到回收站'))
}

async function showTrash() {
  tab.value = 'trash'
  selectedTrash.value = []
  await reloadTrash()
}

function toggleTrashItem(id: number) {
  if (selectedTrash.value.includes(id))
    selectedTrash.value = selectedTrash.value.filter(item => item !== id)
  else
    selectedTrash.value = [...selectedTrash.value, id]
}

function toggleAllTrash() {
  const mine = new Set(ownTrash.value.map(item => item.id))
  selectedTrash.value = allTrashSelected.value
    ? selectedTrash.value.filter(id => !mine.has(id))
    : [...new Set([...selectedTrash.value, ...mine])]
}

const canvasPicker = shallowRef<{ project: Project, canvases?: CanvasSummary[] }>()
async function chooseCanvas(project: Project) {
  menuFor.value = null
  const request = { project }
  canvasPicker.value = request
  const res = await projectApi.get(project.id).catch(() => null)
  if (canvasPicker.value !== request)
    return
  if (!res?.success || !res.data?.canvases.length || res.data.project.id !== project.id
    || (res.data.project.team_id ?? 0) !== teamId.value) {
    canvasPicker.value = undefined
    notify(res?.message || t('加载失败'), 'error')
    return
  }
  canvasPicker.value = { project, canvases: res.data.canvases }
}

function openCanvas(canvas: CanvasSummary) {
  canvasPicker.value = undefined
  openProject({ id: canvas.project_id, canvas_id: canvas.id, name: canvas.name })
}

const legacyProject = ref<Project>()
watch([teamId, tab, pageActive, isTeamAdmin, canGenerate], () => {
  canvasPicker.value = undefined
  legacyProject.value = undefined
}, { flush: 'sync' })
onDeactivated(() => {
  pageActive.value = false
})
watch([teamId, isTeamAdmin, canGenerate], () => {
  selectedTrash.value = []
  if (pageActive.value && tab.value === 'trash') void reloadTrash()
}, { flush: 'sync' })

async function restoreTrash() {
  if (!selectedTrash.value.length || trashPending.value)
    return
  const { valid, owns } = captureRestore()
  const selected = new Set(selectedTrash.value)
  const targets = trashItems.value.filter(item => selected.has(item.id))
  if (!valid() || targets.length !== selected.size || !targets.every(item => canManageTrash(item, teamId.value, isTeamAdmin.value, owns, true))) {
    notify(t('common.shared.purgeReload'), 'error')
    return
  }
  restoring.value = true
  try {
    let restored = 0
    let count = 0
    for (const { id } of targets) {
      const res = await projectApi.restore(id)
      if (!valid())
        return
      if (!res?.success) {
        notify(res?.message || t('恢复失败'), 'error')
        continue
      }
      count++
      restored += res.data?.restored ?? 0
      selectedTrash.value = selectedTrash.value.filter(v => v !== id)
    }
    if (!count)
      return
    notify(t('projects.page.restoredCounts', { projects: count, canvases: restored }))
    await reloadTrash()
    projectsRev.value += 1
  }
  finally {
    restoring.value = false
  }
}

function onDocumentClick(event: MouseEvent) {
  if (!(event.target as HTMLElement).closest('.projects-card__menu, .projects-card__more'))
    menuFor.value = null
}

function onRenameKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape')
    return
  if (renameOpen.value) {
    event.preventDefault()
    event.stopPropagation()
    closeRename()
  }
}

const seenProjectsRev = ref(projectsRev.value)

watch(projectsRev, () => {
  seenProjectsRev.value = projectsRev.value
  void reload()
})

/**
 * 站内信「项目收到新批注」跳回来时带 ?id=&comment=1。
 * 队友的项目不在「我的项目」列表里，列表找不到就单独拉一次详情，避免深链落空。
 */
async function openCommentsFromQuery() {
  if (route.query.comment !== '1')
    return
  const id = Number(route.query.id)
  if (!Number.isFinite(id) || id <= 0)
    return
  const row = projects.value.find(item => item.id === id)
  if (row) {
    openComments(row)
    return
  }
  const res = await projectApi.get(id)
  if (res?.success && res.data?.project)
    openComments(res.data.project)
}

type ProjectListBody = {
  success?: boolean
  data?: { items?: Project[], total?: number }
} | null

/** useFetch 在卡片渲染前把第一页交过来。页签不在这次等待里。 */
function adoptProjectPage(body: unknown) {
  const page = body as ProjectListBody
  const data = page?.success ? page.data : null
  if (!data) {
    failProjects()
    return
  }
  adopt(data.items ?? [], Number(data.total ?? data.items?.length ?? 0))
}

function apiBase() {
  const raw = String(useRuntimeConfig().public.apiBaseUrl || '').trim().replace(/\/$/, '')
  if (!raw)
    return ''
  return /^https?:\/\//i.test(raw) ? raw : `http://${raw}`
}

const projectHeaders = computed(() => authUserHeaders({
  'Accept-Language': resolveAcceptLanguageHeader(),
}))

const { data: projectPage, status: projectStatus, execute: executeProjects } = useFetch<ProjectListBody>('/user/project', {
  key: 'projects-page',
  baseURL: apiBase(),
  query: projectListQuery,
  headers: projectHeaders,
  server: false,
  lazy: true,
  immediate: false,
  timeout: 120000,
  getCachedData() {
    // 团队首屏重挂时，快照只负责先展示，仍要向服务端确认队友的变更。
    if (!projectsLoaded.value || (isTeam.value && projectsPage.value === 1))
      return
    return {
      success: true,
      data: { items: projects.value, total: projectTotal.value },
    }
  },
  onResponse({ response }) {
    const body = response._data as { success?: boolean } | null
    if (body && body.success === false)
      handleTeamForbidden(body)
  },
})

watch(projectPage, (body) => {
  if (projectStatus.value === 'success')
    adoptProjectPage(body)
})

watch(projectStatus, (value) => {
  if (value === 'error' && !projectsLoaded.value)
    failProjects()
})

if (import.meta.client)
  void executeProjects()

let firstActivation = true
onActivated(() => {
  pageActive.value = true
  if (!firstActivation && tab.value === 'trash')
    void showTrash()
  // 队友的变更不会触发本地 projectsRev。仅刷新团队首屏，保留已翻页的列表与滚动位置。
  const refreshTeam = !firstActivation && isTeam.value && tab.value === 'list' && projectsPage.value === 1
    && !projectsLoading.value && !loadingMore.value && projectStatus.value !== 'pending' && keywordTimer === undefined
  firstActivation = false
  if (!refreshTeam && projectsRev.value === seenProjectsRev.value)
    return
  seenProjectsRev.value = projectsRev.value
  void reload()
})

onMounted(() => {
  void loadTeams()
  document.addEventListener('click', onDocumentClick)
  window.addEventListener('keydown', onRenameKeydown, true)
  if (projectsLoaded.value)
    void openCommentsFromQuery()
})

watch(projectsLoaded, (on) => {
  if (on)
    void openCommentsFromQuery()
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  window.removeEventListener('keydown', onRenameKeydown, true)
  window.clearTimeout(keywordTimer)
})

watch(keyword, () => {
  window.clearTimeout(keywordTimer)
  keywordTimer = window.setTimeout(() => {
    keywordTimer = undefined
    void reload()
  }, 320)
})
</script>

<template>
  <section class="projects-page">
    <div class="show-page__inner">
      <div class="projects-stick">
      <header class="projects-toolbar">
      <div class="projects-toolbar__left">
        <h1 class="sr-only">{{ t('common.shared.myProjects') }}</h1>
        <nav class="section-tabs" :aria-label="t('项目')">
          <button
            type="button"
            class="section-tabs__item"
            :class="{ 'is-on': tab === 'list' }"
            :aria-current="tab === 'list' ? 'page' : undefined"
            @click="tab = 'list'"
          >
            {{ t('项目') }}
          </button>
          <button
            type="button"
            class="section-tabs__item"
            :class="{ 'is-on': tab === 'trash' }"
            :aria-current="tab === 'trash' ? 'page' : undefined"
            @click="showTrash"
          >
            {{ t('回收站') }}
          </button>
        </nav>
        <ClientOnly>
          <span v-if="isTeam" class="projects-space">
            <UIcon name="i-lucide-users" class="size-3.5" />
            {{ currentTeam?.name || t('团队空间') }}
          </span>
        </ClientOnly>
      </div>
      <div v-if="tab === 'list'" class="projects-toolbar__right">
        <label class="projects-search">
          <UIcon name="i-lucide-search" class="size-4" />
          <input
            v-model="keyword"
            type="search"
            autocomplete="off"
            :placeholder="t('搜索项目')"
          >
        </label>
      </div>
    </header>
      </div>

    <StudioProjectsGridSkeleton v-if="tab === 'list' && !projectsLoaded && projectStatus !== 'error'" />
    <StudioPaging
      v-else-if="tab === 'list'"
      grid-class="projects-grid"
      :loading="busy || replacing"
      :error="failed"
      :loading-more="loadingMore"
      :has-more="hasMore"
      :count="projects.length"
      :empty-title="keyword.trim() ? t('common.shared.noMatch') : (isTeam ? t('团队里还没有项目') : t('暂无项目'))"
      :empty-description="keyword.trim()
        ? t('换个关键词试试')
        : (isTeam
          ? t('新建项目，或在个人空间的项目菜单里「移到团队」。')
          : t('还没有项目。点击「新建」开始第一个创作。'))"
      :load-more="loadMore"
    >
      <template #skeleton>
        <article v-for="n in 8" :key="n" class="projects-card projects-card--skeleton">
          <USkeleton class="projects-card__thumb" />
          <div class="projects-card__meta">
            <div class="projects-card__text">
              <USkeleton class="h-3.5 w-3/5" />
              <USkeleton class="mt-1.5 h-3 w-2/5" />
            </div>
          </div>
        </article>
      </template>
      <template #empty>
        <div v-if="canCreate && !keyword.trim()" class="projects-grid">
          <button type="button" class="projects-card projects-card--create" @click="openNewProject">
            <span class="projects-card__thumb">
              <span class="projects-card__plus">
                <UIcon name="i-lucide-plus" class="size-7" />
              </span>
            </span>
            <span class="projects-card__meta">
              <span class="projects-card__title">{{ t('新建画布') }}</span>
            </span>
          </button>
        </div>
        <StudioEmpty
          v-else
          compact
          :title="keyword.trim() ? t('common.shared.noMatch') : (isTeam ? t('团队里还没有项目') : t('暂无项目'))"
          :description="keyword.trim()
            ? t('换个关键词试试')
            : (isTeam
              ? t('新建项目，或在个人空间的项目菜单里「移到团队」。')
              : t('还没有项目。点击「新建」开始第一个创作。'))"
        />
      </template>
      <div class="projects-grid">
        <button v-if="canCreate" type="button" class="projects-card projects-card--create" @click="openNewProject">
          <span class="projects-card__thumb">
            <span class="projects-card__plus">
              <UIcon name="i-lucide-plus" class="size-7" />
            </span>
          </span>
          <span class="projects-card__meta">
            <span class="projects-card__title">{{ t('新建画布') }}</span>
          </span>
        </button>

        <article v-for="item in projects" :key="item.id" class="projects-card">
          <button type="button" class="projects-card__thumb" @click="openProject(item)">
            <img v-if="item.cover_url" :src="resolveMediaUrl(item.cover_url)" :alt="item.name">
            <UIcon v-else name="i-lucide-workflow" class="projects-card__ph" />
          </button>
          <span v-if="item.team_shared" class="projects-card__owner">
            <UIcon name="i-lucide-users" class="size-3" />
            {{ item.owner_nickname || t('队友') }}
          </span>
          <button
            v-if="item.open_comments > 0"
            type="button"
            class="projects-card__flag"
            :aria-label="t('查看批注')"
            @click.stop="openComments(item)"
          >
            <UIcon name="i-lucide-message-square" class="size-3" />
            {{ item.open_comments }}
          </button>
          <div class="projects-card__meta">
            <div class="projects-card__text">
              <h2 class="projects-card__title">{{ item.name }}</h2>
              <p class="projects-card__sub">{{ formatDate(item.updated_at) }}</p>
            </div>
            <!-- 单画布项目的查看者只留批注入口 -->
            <button
              v-if="!hasMenu(item)"
              type="button"
              class="projects-card__more"
              :aria-label="t('批注')"
              @click.stop="openComments(item)"
            >
              <UIcon name="i-lucide-message-square" class="size-4" />
              <span class="canvas-tip canvas-tip--up">{{ t('批注') }}</span>
            </button>
            <button v-else type="button" class="projects-card__more" :class="{ 'is-on': menuFor === item.id }" :aria-label="t('更多')" @click.stop="toggleMenu(item.id)">
              <UIcon name="i-lucide-ellipsis" class="size-4" />
              <span class="canvas-tip canvas-tip--up">{{ t('更多') }}</span>
            </button>
          </div>
          <div v-if="hasMenu(item) && menuFor === item.id" class="projects-card__menu" @click.stop>
            <button type="button" @click="openProject(item)">
              <UIcon name="i-lucide-external-link" class="size-4" />
              {{ t('打开') }}
            </button>
            <button v-if="(item.canvas_count ?? 0) > 1" type="button" @click="chooseCanvas(item)">
              <UIcon name="i-lucide-layers" class="size-4" />
              {{ t('assets.subject.chooseCanvas') }} ({{ item.canvas_count }})
            </button>
            <button type="button" @click="openComments(item)">
              <UIcon name="i-lucide-message-square" class="size-4" />
              {{ t('批注') }}
            </button>
            <button v-if="item.permission !== 'viewer'" type="button" @click="openBible(item)">
              <UIcon name="i-lucide-book-open" class="size-4" />
              {{ t('剧集设定') }}
            </button>
            <button
              v-if="item.legacy_canvases && canGenerate && canRenameProject(item)"
              type="button" @click="legacyProject = item; menuFor = null"
            >
              <UIcon name="i-lucide-history" class="size-4" />
              {{ t('projects.page.recoverLegacy', { n: item.legacy_canvases }) }}
            </button>
            <button v-if="canChangeCover(item)" type="button" @click="coverTarget = item; menuFor = null">
              <UIcon name="i-lucide-image" class="size-4" />
              {{ t('更换封面') }}
            </button>
            <button v-if="canRenameProject(item)" type="button" @click="openRename(item)">
              <UIcon name="i-lucide-pencil" class="size-4" />
              {{ t('重命名') }}
            </button>
            <button v-if="item.can_move && (isTeam || teams.length)" type="button" :disabled="movingId === item.id" @click="moveProject(item)">
              <UIcon :name="isTeam ? 'i-lucide-user-round' : 'i-lucide-users'" class="size-4" />
              {{ isTeam ? t('移回个人空间') : t('移到团队') }}
            </button>
            <button v-if="canRemove(item)" type="button" class="is-danger" @click="removeProject(item)">
              <UIcon name="i-lucide-trash-2" class="size-4" />
              {{ t('删除') }}
            </button>
          </div>
        </article>
      </div>
    </StudioPaging>

    <LazyProjectCoverPicker
      v-if="coverTarget"
      :project-id="coverTarget.id"
      :name="coverTarget.name"
      :save="saveCover"
      @close="coverTarget = null"
    />

    <ProjectCommentPanel
      :open="commentOpen"
      :project="commentTarget"
      @close="closeComments"
      @open-count-change="onOpenCountChange"
    />

    <Teleport to="body">
      <div
        v-if="renameOpen"
        class="studio-modal-mask studio-confirm-mask"
        @click.self="closeRename"
        @pointerdown.stop
      >
        <div
          class="studio-confirm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-title"
        >
          <header class="studio-confirm__head">
            <span class="studio-confirm__icon" aria-hidden="true">
              <UIcon name="i-lucide-pencil" class="size-4" />
            </span>
            <h2 id="rename-title">{{ t('重命名') }}</h2>
            <button
              type="button"
              class="studio-confirm__close"
              :aria-label="t('关闭')"
              :disabled="renaming"
              @click="closeRename"
            >
              <UIcon name="i-lucide-x" class="size-4" />
            </button>
          </header>
          <label class="publish-field">
            <span>{{ t('项目名称') }}</span>
            <input
              ref="renameInput"
              v-model="renameName"
              type="text"
              maxlength="60"
              :placeholder="t('项目名称')"
              :disabled="renaming"
              @keydown.enter.prevent="submitRename"
            >
          </label>
          <div class="studio-confirm__actions">
            <button type="button" class="studio-confirm__btn" :disabled="renaming" @click="closeRename">
              {{ t('取消') }}
            </button>
            <button
              type="button"
              class="studio-confirm__btn is-primary"
              :disabled="!canRename"
              @click="submitRename"
            >
              {{ t('确定') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <div
      v-if="tab === 'trash'" class="projects-trash" :class="{ 'has-bar': selectedTrash.length }"
      @keydown.esc="!trashPending && (selectedTrash = [])"
    >
      <div class="projects-trash__head flex-wrap">
        <p class="projects-trash__note flex-1 basis-64">{{ t('projects.page.trashHint') }}</p>
        <button
          v-if="ownTrash.length && canGenerate"
          type="button"
          class="projects-trash__all shrink-0"
          :disabled="trashPending"
          @click="toggleAllTrash"
        >
          {{ allTrashSelected ? t('common.shared.deselectAll') : t(isTeamAdmin ? 'projects.trash.selectMine' : 'common.shared.selectAll') }}
        </button>
        <button
          v-if="trashItems.length && canGenerate && !selectedTrash.length"
          type="button" class="projects-trash__all shrink-0"
          :disabled="trashPending" @click="previewPurge(true)"
        >
          {{ t(isTeamAdmin ? 'projects.trash.clearMine' : 'projects.trash.clear') }}
        </button>
      </div>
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
              :aria-describedby="`trash-status-${item.id}`"
              :aria-pressed="selectedTrash.includes(item.id)"
              :disabled="trashPending || !canGenerate || item.can_delete === false"
              @click="toggleTrashItem(item.id)"
            >
              <img v-if="item.cover_url" :src="resolveMediaUrl(item.cover_url)" :alt="item.name">
              <UIcon v-else name="i-lucide-workflow" class="projects-card__ph" />
              <span v-if="canGenerate && item.can_delete !== false" class="projects-trash__check" :class="{ 'is-on': selectedTrash.includes(item.id) }" />
            </button>
            <div class="projects-card__meta">
              <div class="projects-card__text">
                <h2 class="projects-card__title">{{ item.name }}</h2>
                <p
                  :id="`trash-status-${item.id}`" class="projects-card__sub"
                  :title="item.trash_expires_at ? t('projects.page.trashDeadline', { date: formatDate(item.trash_expires_at) }) : undefined"
                >
                  <template v-if="item.deleted_at">{{ formatDate(Date.parse(item.deleted_at) / 1000).slice(0, 10) }} · </template>
                  <template v-if="item.team_shared">{{ item.owner_nickname || '#' + item.user_id }} · </template>
                  {{ trashStatus(item) }}
                  <template v-if="item.trash_assets"> · {{ t('projects.trash.included') }}</template>
                </p>
              </div>
            </div>
          </article>
        </div>
      </StudioPaging>
      <StudioTrashSelectionBar
        v-if="canGenerate"
        :count="selectedTrash.length" :all-selected="allTrashSelected" :select-all-title="t(isTeamAdmin ? 'projects.trash.selectMine' : 'common.shared.selectAll')"
        :restoring="restoring" :purging="purging"
        @toggle-all="toggleAllTrash" @clear="selectedTrash = []" @restore="restoreTrash" @purge="previewPurge"
      />
    </div>
    </div>
    <UModal
      :open="purging" :title="clearingAll ? t(isTeamAdmin ? 'projects.trash.clearMine' : 'projects.trash.clear') : t('common.shared.purge')" :description="t('projects.page.purgeHint')"
      :dismissible="!deleting" :close="!deleting" @update:open="!$event && !deleting && closePurge()"
    >
      <template #body>
        <p v-if="!purgeRows.length" role="status" class="text-sm text-muted">{{ t('common.shared.loading') }} {{ purgeProgress }}</p>
        <ul v-else class="max-h-[38vh] space-y-4 overflow-y-auto text-sm">
          <li v-for="row in purgeRows" :key="row.id">
            <strong class="break-words">{{ row.name }}</strong>
            <template v-if="row.info">
              <p class="mt-1 text-muted">{{ t('assets.lifecycle.preview', { ...row.info }) }}</p>
              <p v-if="row.info.screenplays" class="mt-1">{{ t('projects.purge.screenplays', { n: row.info.screenplays }) }}</p>
            </template>
            <p v-else class="mt-1 text-error">{{ row.error }}</p>
          </li>
        </ul>
        <div v-if="purgeReady.length" class="mt-5 space-y-3 text-sm">
          <label v-if="purgeSkipped" class="flex items-start gap-2">
            <input v-model="allowPartial" type="checkbox" class="mt-1 shrink-0" :disabled="deleting">
            {{ t('projects.purge.partial', { n: purgeReady.length, skipped: purgeSkipped }) }}
          </label>
          <label v-if="purgeUnused" class="flex items-start gap-2">
            <input v-model="removeUnused" type="checkbox" class="mt-1 shrink-0" :disabled="deleting" aria-describedby="project-purge-assets">
            {{ t('assets.lifecycle.cleanUnused', { n: purgeUnused }) }}
          </label>
          <p id="project-purge-assets" role="status" class="text-muted">
            {{ removeUnused ? t('assets.lifecycle.verifyCleanup') : t('projects.trash.afterPurge') }}
            <span v-if="removeUnused && filesPaused" class="mt-1 block font-medium text-default">{{ t('assets.lifecycle.filesPaused') }}</span>
          </p>
          <p class="text-error">{{ t('projects.page.purgeConfirm', { n: purgeReady.length }) }}</p>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full flex-wrap items-center justify-end gap-2">
          <UButton v-if="purgeRows.length" class="mr-auto" color="neutral" variant="ghost" :disabled="deleting" @click="previewPurge()">
            {{ t('projects.purge.recheck') }}
          </UButton>
          <UButton color="neutral" variant="outline" :disabled="deleting" @click="closePurge">{{ t('取消') }}</UButton>
          <UButton v-if="purgeReady.length" color="error" :disabled="!canPurge" :loading="deleting" @click="confirmPurge">
            {{ t('common.shared.purge') }}
          </UButton>
        </div>
      </template>
    </UModal>
    <UModal
      :open="!!canvasPicker" :title="t('assets.subject.chooseCanvas')" :description="canvasPicker?.project.name"
      @update:open="!$event && (canvasPicker = undefined)"
    >
      <template #body>
        <p v-if="!canvasPicker?.canvases" role="status">{{ t('common.shared.loading') }}</p>
        <div v-else class="max-h-[50vh] overflow-auto">
          <button
            v-for="canvas in canvasPicker.canvases" :key="canvas.id" type="button"
            class="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-muted" @click="openCanvas(canvas)"
          >
            <span class="min-w-0 truncate">{{ canvas.name }}</span>
            <small class="ml-auto shrink-0 text-muted">#{{ canvas.id }} · {{ formatDate(canvas.updated_at) }}</small>
          </button>
        </div>
      </template>
    </UModal>
    <StudioLegacyCanvasRecovery
      v-if="legacyProject && tab === 'list'" :project="legacyProject"
      @close="legacyProject = undefined" @restored="projectsRev++"
    />
  </section>
</template>
<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
</style>
