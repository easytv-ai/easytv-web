<script setup lang="ts">
import projectApi from '~/api/project'
import type { Project } from '~/types/creative'
import { authUserHeaders } from '~/utils/auth-user'
import { AUTH_SESSION_COOKIE, hasAuthSessionMarker } from '~/utils/auth-session-cookie'
import { resolveAcceptLanguageHeader } from '~/utils/acceptLanguage'
import { resolveMediaUrl } from '~/utils/media'
import { handleTeamForbidden } from '~/utils/workspace'

type BoardPayload = {
  success?: boolean
  data?: { items?: Project[] }
} | null

/** 首页「画布创作」：没有画布时是一整块新建，有画布时是新建卡片 + 最近几张。 */
const LIMIT = 8

const { t } = useI18n()
const localePath = useLocalePath()
const toast = useToast()
const { confirm } = useConfirm()
const { isLoggedIn, user } = useAuth()
const { requireLogin } = useRequireLogin()
const { openNewProject, openProject } = useStudioNav()
const { isTeam, teams } = useWorkspace()
// Cookie 只用于服务端首屏占位。客户端退出后以当前会话为准。
const sessionMarker = import.meta.server && hasAuthSessionMarker(useCookie(AUTH_SESSION_COOKIE).value)
const accountKey = computed(() => isLoggedIn.value
  ? String(user.value?.id ?? user.value?.user_id ?? user.value?.username ?? '')
  : null)
const pendingLocale = usePendingLocaleCode()

function apiBase() {
  const raw = String(useRuntimeConfig().public.apiBaseUrl || '').trim().replace(/\/$/, '')
  if (!raw)
    return ''
  return /^https?:\/\//i.test(raw) ? raw : `http://${raw}`
}

function readItems(body: BoardPayload | undefined) {
  return body?.success && body.data?.items ? body.data.items : []
}

const { data, status, refresh, clear } = useFetch<BoardPayload>('/user/project', {
  key: 'home-boards',
  baseURL: apiBase(),
  query: { page: 1, page_size: LIMIT },
  server: false,
  lazy: true,
  immediate: false,
  timeout: 120000,
  onRequest({ options }) {
    options.headers = new Headers(authUserHeaders({ 'Accept-Language': resolveAcceptLanguageHeader() }))
  },
  onResponse({ response }) {
    const body = response._data as { success?: boolean } | null
    if (body && body.success === false)
      handleTeamForbidden(body)
  },
})

const projects = ref<Project[]>([])
const showSkeleton = computed(() => (sessionMarker || isLoggedIn.value) && (pendingLocale.value !== null
  || (!projects.value.length && (status.value === 'idle' || status.value === 'pending'))))
watch(data, (body) => {
  // 刷新还没回来时 data 会空一拍，不能把已经知道的项目清掉，否则又会闪回整块骨架
  if (!body || !isLoggedIn.value)
    return
  projects.value = readItems(body)
})

/** 侧栏删除、改名、移动，以及画布新建项目，都会把这两处加一 */
const projectsRev = useState('studio-projects-rev', () => 0)
const sidebarProjectsRev = useState('studio-sidebar-projects-rev', () => 0)
const menuFor = ref<number | null>(null)
const movingId = ref(0)
const renameOpen = ref(false)
const renameTarget = ref<Project | null>(null)
const renameName = ref('')
const renaming = ref(false)
const renameInput = ref<HTMLInputElement | null>(null)
const canRename = computed(() => !!renameName.value.trim() && !renaming.value)

function fmtEdited(ts: number) {
  if (!ts)
    return ''
  const diff = Math.floor(Date.now() / 1000) - ts
  if (diff < 60)
    return t('studio.homeCanvas.editedJustNow')
  if (diff < 3600)
    return t('studio.homeCanvas.editedMinutesAgo', { n: Math.floor(diff / 60) })
  if (diff < 86400)
    return t('studio.homeCanvas.editedHoursAgo', { n: Math.floor(diff / 3600) })
  const d = new Date(ts * 1000)
  const now = new Date()
  if (d.getFullYear() === now.getFullYear())
    return t('studio.homeCanvas.dateMonthDay', { m: d.getMonth() + 1, d: d.getDate() })
  return t('studio.homeCanvas.dateFull', { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() })
}

function createCanvas() {
  const to = localePath('/canvas')
  if (!requireLogin(to))
    return
  openNewProject()
}

function notify(title: string, color: 'neutral' | 'error' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

function canRenameProject(item: Project) {
  return !item.permission || item.permission === 'owner'
}

function canRemove(item: Project) {
  return item.can_delete ?? !item.team_shared
}

function onMenu(id: number, open: boolean) {
  menuFor.value = open ? id : (menuFor.value === id ? null : menuFor.value)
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
  projects.value = projects.value.filter(row => row.id !== item.id)
  projectsRev.value += 1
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
    projects.value = projects.value.filter(row => row.id !== item.id)
    projectsRev.value += 1
    notify(toTeam ? t('已移到团队「{team}」，切到团队空间可以看到', { team: target!.name }) : t('已移回个人空间'))
  }
  finally {
    movingId.value = 0
  }
}

function refreshBoards() {
  if (isLoggedIn.value)
    void refresh()
}

if (import.meta.client) {
  watch(accountKey, () => {
    // 首页会被 KeepAlive 复用，切换账号时同时取消旧请求、清空列表和项目操作。
    clear()
    projects.value = []
    menuFor.value = null
    renameOpen.value = false
    renameTarget.value = null
    renameName.value = ''
    refreshBoards()
  }, { immediate: true })
}

function onPageVisible() {
  if (document.visibilityState === 'visible')
    refreshBoards()
}

onMounted(() => {
  document.addEventListener('visibilitychange', onPageVisible)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onPageVisible)
})

watch([projectsRev, sidebarProjectsRev], () => {
  refreshBoards()
})

let activated = false
onActivated(() => {
  if (!activated) {
    activated = true
    return
  }
  refreshBoards()
})
</script>

<template>
  <div class="home-boards">
    <div v-if="projects.length && !showSkeleton" class="home-boards__head">
      <NuxtLink :to="localePath('/projects')" class="home-boards__all">
        {{ t('查看全部') }}
        <UIcon name="i-lucide-chevron-right" class="size-3.5" />
      </NuxtLink>
    </div>

    <div v-if="showSkeleton" class="home-boards__row" aria-hidden="true">
      <div v-for="n in 3" :key="n" class="home-board home-board--skel" />
    </div>

    <div v-else-if="projects.length" class="home-boards__row">
      <button type="button" class="home-board home-board--new" @click="createCanvas">
        <span class="home-board__plus" aria-hidden="true">
          <UIcon name="i-lucide-plus" class="size-5" />
        </span>
        <span class="home-board__label">{{ t('studio.homeCanvas.newCanvas') }}</span>
      </button>
      <div v-for="item in projects" :key="item.id" class="home-board home-board--item">
        <button type="button" class="home-board__open" @click="openProject(item)">
          <img v-if="item.cover_url" :src="resolveMediaUrl(item.cover_url)" :alt="item.name || t('未命名')">
          <span v-else class="home-board__ph" aria-hidden="true">
            <UIcon name="i-lucide-waypoints" class="size-6" />
          </span>
          <span class="home-board__cap">
            <b>{{ item.name || t('未命名') }}</b>
            <small>{{ fmtEdited(item.updated_at) }}</small>
          </span>
        </button>
        <div class="home-board__menu">
        <UPopover
          :open="menuFor === item.id"
          :content="{ align: 'end', side: 'top', sideOffset: 6 }"
          :ui="{ content: 'studio-side-menu-pop' }"
          @update:open="onMenu(item.id, $event)"
        >
          <button
            type="button"
            class="home-board__more"
            :class="{ 'is-on': menuFor === item.id }"
            :aria-label="t('更多')"
            @click.stop
          >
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
            <button v-if="item.can_move && (isTeam || teams.length)" type="button" :disabled="movingId === item.id" @click="moveProject(item)">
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
    </div>

    <button v-else type="button" class="home-board home-board--empty" @click="createCanvas">
      <span class="home-board__plus" aria-hidden="true">
        <UIcon name="i-lucide-plus" class="size-5" />
      </span>
      <span class="home-board__label">{{ t('studio.homeCanvas.newCanvas') }}</span>
    </button>
    <Teleport to="body">
      <div
        v-if="renameOpen"
        class="studio-modal-mask studio-confirm-mask"
        @click.self="closeRename"
        @pointerdown.stop
      >
        <div class="studio-confirm" role="dialog" aria-modal="true" aria-labelledby="home-rename-title">
          <header class="studio-confirm__head">
            <span class="studio-confirm__icon" aria-hidden="true">
              <UIcon name="i-lucide-pencil" class="size-4" />
            </span>
            <h2 id="home-rename-title">{{ t('重命名') }}</h2>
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
  </div>
</template>
