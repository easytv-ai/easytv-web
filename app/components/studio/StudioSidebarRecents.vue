<script setup lang="ts">
import projectApi from '~/api/project'
import type { Project } from '~/types/creative'
import { AUTH_SESSION_COOKIE } from '~/utils/auth-session-cookie'
import { resolveMediaUrl } from '~/utils/media'

/** 侧栏「我的项目」：默认 6 条，更多再往下接。点项目进画布，悬停在右侧弹出封面和名称。 */
const PAGE = 6
type Snap = { items: Project[], total: number, page: number }

const { t } = useI18n()
const toast = useToast()
const localePath = useLocalePath()
const route = useRoute()
const { confirm } = useConfirm()
const { isLoggedIn, user } = useAuth()
const { openProject, openNewProject } = useStudioNav()
const { isTeam, teams, loadTeams } = useWorkspace()
const sessionCookie = useCookie(AUTH_SESSION_COOKIE)
const snap = useState<Snap | null>('studio-my-projects', () => null)
/** 这份列表是谁的。退出登录、换账号都是站内跳转，不刷新页面，缓存要跟着账号走 */
const snapOwner = useState('studio-my-projects-owner', () => '')
const accountKey = computed(() => isLoggedIn.value ? String(user.value?.id ?? user.value?.username ?? '') : '')
const projectsRev = useState('studio-projects-rev', () => 0)
/** 画布首次保存新建了项目时加一。侧栏一直挂着，不能只靠进站那一次请求 */
const sidebarProjectsRev = useState('studio-sidebar-projects-rev', () => 0)
const projects = computed(() => snap.value?.items ?? [])
const hasMore = computed(() => {
  const data = snap.value
  return !!data && data.items.length < data.total
})
const shown = computed(() => isLoggedIn.value || String(sessionCookie.value ?? '') === '1')
const onProjects = computed(() => {
  const path = localePath('/projects')
  return route.path === path || route.path.startsWith(`${path}/`)
})
const loading = ref(snap.value == null)
const loadingMore = ref(false)
const menuFor = ref<number | null>(null)
const preview = ref<Project | null>(null)
const previewPos = ref({ top: 0, left: 0 })
let hideTimer = 0
const movingId = ref(0)
const renameOpen = ref(false)
const renameTarget = ref<Project | null>(null)
const renameName = ref('')
const renaming = ref(false)
const renameInput = ref<HTMLInputElement | null>(null)
const canRename = computed(() => !!renameName.value.trim() && !renaming.value)
const skelWidths = ['62%', '78%', '48%', '70%', '56%', '84%']
let started = false
let fetchGen = 0

function isCanvasPath(path: string) {
  return /\/canvas(?:\/|$)/.test(path)
}

/** 账号变了就丢掉上一个账号的列表，返回是否丢过 */
function dropStaleSnap() {
  if (snapOwner.value === accountKey.value)
    return false
  snapOwner.value = accountKey.value
  snap.value = null
  fetchGen += 1
  started = false
  menuFor.value = null
  preview.value = null
  return true
}

function applyFirstPage(data: { items: Project[], total: number }) {
  const current = snap.value
  if (!current || current.items.length <= data.items.length) {
    snap.value = { items: data.items.slice(), total: data.total, page: 1 }
    return
  }
  const freshIds = new Set(data.items.map(item => item.id))
  const rest = current.items.filter(item => !freshIds.has(item.id))
  snap.value = {
    items: data.items.concat(rest),
    total: data.total,
    page: current.page,
  }
}

function notify(title: string, color: 'neutral' | 'error' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

function hasMenu(item: Project) {
  return Boolean(item.can_edit || item.can_delete || item.can_move || !item.permission)
}
function canRenameProject(item: Project) {
  return !item.permission || item.permission === 'owner'
}
function canRemove(item: Project) {
  return item.can_delete ?? !item.team_shared
}

function closePreview() {
  window.clearTimeout(hideTimer)
  preview.value = null
}

function onMenu(id: number, open: boolean) {
  menuFor.value = open ? id : (menuFor.value === id ? null : menuFor.value)
  if (open)
    closePreview()
}

function placePreview(row: HTMLElement) {
  const rect = row.getBoundingClientRect()
  const sidebar = row.closest('.studio-sidebar')?.getBoundingClientRect()
  const card = document.querySelector('.studio-side-preview')
  const cardH = card?.getBoundingClientRect().height || 220
  let top = rect.top + rect.height / 2 - cardH / 2
  top = Math.max(12, Math.min(top, window.innerHeight - cardH - 12))
  previewPos.value = {
    top,
    left: (sidebar?.right ?? rect.right) + 8,
  }
}

function showPreview(item: Project, event: MouseEvent) {
  if (menuFor.value)
    return
  window.clearTimeout(hideTimer)
  const row = event.currentTarget as HTMLElement
  preview.value = item
  placePreview(row)
  nextTick(() => {
    if (preview.value?.id === item.id)
      placePreview(row)
  })
}

function hidePreview() {
  window.clearTimeout(hideTimer)
  hideTimer = window.setTimeout(() => {
    preview.value = null
  }, 80)
}

async function fetchPage(page: number) {
  const res = await projectApi.list({ page, page_size: PAGE })
  if (!res?.success || !res.data)
    return null
  return res.data
}

async function load() {
  dropStaleSnap()
  if (!isLoggedIn.value) {
    loading.value = false
    return
  }
  if (snap.value) {
    loading.value = false
    return
  }
  if (started)
    return
  started = true
  loading.value = true
  const gen = ++fetchGen
  try {
    const data = await fetchPage(1)
    if (data && gen === fetchGen)
      snap.value = { items: data.items.slice(), total: data.total, page: 1 }
  }
  catch {
    // 侧栏只是快捷入口，失败时收起骨架，不弹提示
  }
  finally {
    loading.value = false
    started = false
  }
}

/** 已有缓存时补拉第一页。新建的项目排在最前；已经点过「更多」的旧条目留在后面 */
async function refreshList() {
  if (dropStaleSnap()) {
    void load()
    return
  }
  if (!isLoggedIn.value)
    return
  const gen = ++fetchGen
  try {
    const data = await fetchPage(1)
    if (!data || gen !== fetchGen)
      return
    applyFirstPage(data)
  }
  catch {
    // 侧栏只是快捷入口，失败时留着上一份列表
  }
}

async function showMore() {
  const data = snap.value
  if (!data || loadingMore.value || data.items.length >= data.total)
    return
  loadingMore.value = true
  try {
    const nextPage = Math.floor(data.items.length / PAGE) + 1
    const next = await fetchPage(nextPage)
    if (!next)
      return
    const latest = snap.value
    if (!latest)
      return
    const seen = new Set(latest.items.map(item => item.id))
    const items = latest.items.concat(next.items.filter(item => !seen.has(item.id)))
    snap.value = {
      items,
      total: items.length === latest.items.length ? items.length : next.total,
      page: nextPage,
    }
  }
  catch {
    notify(t('加载失败，请稍后重试'), 'error')
  }
  finally {
    loadingMore.value = false
  }
}

function dropSide(id: number) {
  const data = snap.value
  if (!data)
    return
  snap.value = {
    ...data,
    items: data.items.filter(item => item.id !== id),
    total: Math.max(0, data.total - 1),
  }
  projectsRev.value += 1
}

function openComments(item: Project) {
  menuFor.value = null
  void navigateTo(localePath(`/projects?id=${item.id}&comment=1`))
}

function openBible(item: Project) {
  menuFor.value = null
  void navigateTo(localePath(`/bible?project=${item.id}`))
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
    projectsRev.value += 1
    renameOpen.value = false
    renameTarget.value = null
  }
  finally {
    renaming.value = false
  }
}

async function removeProject(item: Project) {
  menuFor.value = null
  if (!(await confirm({
    title: t('移到回收站'),
    message: t('将「{name}」移到回收站？30 天内可恢复。', { name: item.name }),
    confirmText: t('移到回收站'),
    danger: true,
  })))
    return
  const res = await projectApi.remove(item.id)
  if (!res?.success) {
    notify(res?.message || t('删除失败'), 'error')
    return
  }
  dropSide(item.id)
  notify(t('已移到回收站'))
}

async function moveProject(item: Project) {
  menuFor.value = null
  if (movingId.value)
    return
  const toTeam = !isTeam.value
  const target = toTeam ? teams.value[0] : null
  if (toTeam && !target) {
    notify(t('你还不在团队里，先在头像菜单里创建或加入团队'), 'error')
    return
  }
  if (!(await confirm({
    title: toTeam ? t('移到团队') : t('移回个人空间'),
    message: toTeam
      ? t('把「{name}」移到团队「{team}」？队友将能按权限查看和编辑，之后在团队空间生成花团队积分。', { name: item.name, team: target!.name })
      : t('把「{name}」移回个人空间？队友将不再能看到它，之后生成花你自己的积分。', { name: item.name }),
    confirmText: toTeam ? t('移到团队') : t('移回个人空间'),
  })))
    return
  movingId.value = item.id
  try {
    const res = await projectApi.move(item.id, toTeam ? target!.id : 0)
    if (!res?.success) {
      notify(res?.message || t('移动失败'), 'error')
      return
    }
    dropSide(item.id)
    notify(toTeam ? t('已移到团队「{team}」，切到团队空间可以看到', { team: target!.name }) : t('已移回个人空间'))
  }
  finally {
    movingId.value = 0
  }
}

function onRenameKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !renameOpen.value)
    return
  event.preventDefault()
  event.stopPropagation()
  closeRename()
}

onMounted(() => {
  if (isLoggedIn.value) {
    void load()
    void loadTeams()
  }
  window.addEventListener('keydown', onRenameKeydown, true)
  document.addEventListener('visibilitychange', onPageVisible)
})

onBeforeUnmount(() => {
  window.clearTimeout(hideTimer)
  window.removeEventListener('keydown', onRenameKeydown, true)
  document.removeEventListener('visibilitychange', onPageVisible)
})

watch(accountKey, () => {
  // 退出登录时清掉；换了账号时清掉再拉新账号的
  void load()
})

watch([sidebarProjectsRev, projectsRev], () => {
  void refreshList()
})

watch(() => route.path, (path, prev) => {
  if (!prev || !isCanvasPath(prev) || isCanvasPath(path))
    return
  void refreshList()
})

function onPageVisible() {
  if (document.visibilityState === 'visible')
    void refreshList()
}
</script>

<template>
  <section
    v-if="shown"
    class="studio-side-recents"
    :aria-label="t('common.shared.myProjects')"
    :aria-busy="loading && !projects.length"
  >
    <NuxtLink
      :to="localePath('/projects')"
      class="studio-side-recents__head"
      :class="{ 'is-on': onProjects }"
    >
      <span>
        <UIcon name="i-lucide-folder" class="size-4" />
        {{ t('common.shared.myProjects') }}
      </span>
      <UIcon name="i-lucide-chevron-right" class="size-4" />
    </NuxtLink>
    <div class="studio-side-recents__list" @scroll="preview = null">
    <template v-if="loading && !projects.length">
      <div v-for="n in PAGE" :key="n" class="studio-side-recents__skel" aria-hidden="true">
        <USkeleton class="studio-side-recents__skel-cover" />
        <USkeleton class="studio-side-recents__skel-name" :style="{ width: skelWidths[n - 1] }" />
      </div>
    </template>
    <template v-else>
      <button
        v-if="!projects.length"
        type="button"
        class="studio-side-recents__create"
        @click="openNewProject"
      >
        <UIcon name="i-lucide-plus" class="size-4" />
        {{ t('新建项目') }}
      </button>
      <div
        v-for="item in projects"
        :key="item.id"
        class="studio-side-recents__row"
        @mouseenter="showPreview(item, $event)"
        @mouseleave="hidePreview"
      >
        <button type="button" class="studio-side-recents__open" @click="openProject(item)">
          <img v-if="item.cover_url" :src="resolveMediaUrl(item.cover_url)" :alt="item.name">
          <span v-else class="studio-side-recents__ph" aria-hidden="true">
            <UIcon name="i-lucide-clapperboard" class="size-4" />
          </span>
          <span>{{ item.name }}</span>
        </button>
        <div class="studio-side-recents__menu">
          <UPopover
            :open="menuFor === item.id"
            :content="{ align: 'end', side: 'bottom', sideOffset: 6 }"
            :ui="{ content: 'studio-side-menu-pop' }"
            @update:open="onMenu(item.id, $event)"
          >
            <button type="button" class="studio-side-recents__more" :aria-label="t('更多')" @click.stop="closePreview">
              <UIcon name="i-lucide-ellipsis" class="size-4" />
            </button>
          <template #content>
            <button type="button" @click="openProject(item); menuFor = null">
              <UIcon name="i-lucide-external-link" class="size-4" />
              {{ t('打开') }}
            </button>
            <button type="button" @click="openComments(item)">
              <UIcon name="i-lucide-message-square" class="size-4" />
              {{ t('批注') }}
            </button>
            <button type="button" @click="openBible(item)">
              <UIcon name="i-lucide-book-open" class="size-4" />
              {{ t('剧集设定') }}
            </button>
            <button v-if="canRenameProject(item)" type="button" @click="openRename(item)">
              <UIcon name="i-lucide-pencil" class="size-4" />
              {{ t('重命名') }}
            </button>
            <button v-if="hasMenu(item) && item.can_move && (isTeam || teams.length)" type="button" :disabled="movingId === item.id" @click="moveProject(item)">
              <UIcon :name="isTeam ? 'i-lucide-user-round' : 'i-lucide-users'" class="size-4" />
              {{ isTeam ? t('移回个人空间') : t('移到团队') }}
            </button>
            <button v-if="canRemove(item)" type="button" class="is-danger" @click="removeProject(item)">
              <UIcon name="i-lucide-trash-2" class="size-4" />
              {{ t('删除') }}
            </button>
          </template>
          </UPopover>
        </div>
      </div>
      <button v-if="hasMore" type="button" class="studio-side-recents__expand" :disabled="loadingMore" @click="showMore">
        {{ loadingMore ? t('加载中…') : t('更多') }}
      </button>
    </template>
    </div>

    <Teleport to="body">
      <div
        v-if="preview"
        class="studio-side-preview"
        :style="{ top: `${previewPos.top}px`, left: `${previewPos.left}px` }"
      >
        <img v-if="preview.cover_url" :src="resolveMediaUrl(preview.cover_url)" :alt="preview.name">
        <span v-else class="studio-side-preview__ph" aria-hidden="true">
          <UIcon name="i-lucide-clapperboard" class="size-6" />
        </span>
        <p>{{ preview.name }}</p>
      </div>
      <div
        v-if="renameOpen"
        class="studio-modal-mask studio-confirm-mask"
        @click.self="closeRename"
        @pointerdown.stop
      >
        <div class="studio-confirm" role="dialog" aria-modal="true" aria-labelledby="side-rename-title">
          <header class="studio-confirm__head">
            <span class="studio-confirm__icon" aria-hidden="true">
              <UIcon name="i-lucide-pencil" class="size-4" />
            </span>
            <h2 id="side-rename-title">{{ t('重命名') }}</h2>
            <button type="button" class="studio-confirm__close" :aria-label="t('关闭')" :disabled="renaming" @click="closeRename">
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
            <button type="button" class="studio-confirm__btn is-primary" :disabled="!canRename" @click="submitRename">
              {{ t('确定') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
