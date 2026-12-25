<script setup lang="ts">
import { resolveMediaUrl } from '~/utils/media'

import { AUTH_SESSION_COOKIE } from '~/utils/auth-session-cookie'
import { WORKSPACE_STORAGE_KEY } from '~/utils/workspace'
import { useStudioNavigation } from '~/composables/useStudioNavigation'

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { displayRoute, navigate: navigateWithFeedback } = useStudioNavigation()
const onProjects = computed(() => {
  const path = localePath('/projects')
  return route.path === path || route.path.startsWith(`${path}/`)
})
const { resourceLinks } = useStudioNav()
const { requireLogin } = useRequireLogin()
const { isLoggedIn, user } = useAuth()
const { openSettings } = useSettingsModal()
const { teams, teamsFailed, teamsSettled, isTeam, currentTeam, spaceHint, loadTeams, switchTo } = useWorkspace()
const sessionCookie = useCookie(AUTH_SESSION_COOKIE)
const repoUrl = String(useRuntimeConfig().public.repoUrl || '').trim()
const showUser = computed(() => isLoggedIn.value || String(sessionCookie.value ?? '') === '1')
const switcherOpen = ref(false)
const nickname = computed(() => String(user.value?.nickname || user.value?.username || t('创作者')))
const avatar = computed(() => resolveMediaUrl(String(user.value?.avatar || '')))
const initial = computed(() => nickname.value.trim().slice(0, 1).toUpperCase() || 'E')
const spaceName = computed(() => isTeam.value ? (currentTeam.value?.name || t('团队空间')) : t('个人空间'))

const PERMISSION_LABEL: Record<string, string> = {
  admin: t('管理员'),
  editor: t('编辑者'),
  viewer: t('查看者'),
}

function teamRoleText(item: { role: string, permission: string }) {
  return item.role === 'owner' ? t('负责人') : (PERMISSION_LABEL[item.permission] || '')
}

function onSwitch(id: number) {
  switcherOpen.value = false
  switchTo(id)
}

const collapsed = useState('studio-sidebar-collapsed', () => false)
const mobileNavOpen = useState('studio-mobile-nav', () => false)
const isNarrow = ref(false)
const navRef = ref<HTMLElement | null>(null)
const indicatorOn = ref(false)
const indicatorInstant = ref(true)
const indicatorStyle = ref({
  width: '0px',
  height: '0px',
  transform: 'translate3d(0, 0, 0)',
})

let indicatorTimer = 0
let navObserver: ResizeObserver | null = null

function matchesPath(path: string) {
  const resolved = localePath(path)
  return displayRoute.value.path === resolved || displayRoute.value.path.startsWith(`${resolved}/`)
}

function isActive(item: { to: string, match: readonly string[] }) {
  // 首页是 /，前缀匹配会把所有语言页都算成首页
  if (item.to === '/')
    return displayRoute.value.path === localePath('/')
  if (item.match.some(matchesPath))
    return true
  if (item.to === '/studio')
    return displayRoute.value.path === localePath('/studio')
  return matchesPath(item.to)
}

const activeKey = computed(() => resourceLinks.find(item => isActive(item))?.to ?? '')

/** 选中底跟着当前项平移；收起侧栏或尺寸变化时直接对齐，避免从角落滑出来 */
function syncIndicator(animate: boolean) {
  const active = navRef.value?.querySelector<HTMLElement>('a.is-active')
  if (!active) {
    indicatorOn.value = false
    return
  }
  const canSlide = animate && indicatorOn.value
  indicatorInstant.value = !canSlide
  indicatorOn.value = true
  indicatorStyle.value = {
    width: `${active.offsetWidth}px`,
    height: `${active.offsetHeight}px`,
    transform: `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`,
  }
  if (canSlide)
    return
  window.clearTimeout(indicatorTimer)
  indicatorTimer = window.setTimeout(() => {
    indicatorInstant.value = false
  }, 60)
}

/** 需登录的入口：未登录时拦下跳转并弹登录框，登录成功后回到目标页 */
function gotoNav(event: MouseEvent, item: typeof resourceLinks[number], navigate: (event?: MouseEvent) => unknown) {
  if (item.auth && !requireLogin(localePath(item.to))) {
    event.preventDefault()
    return
  }
  void navigateWithFeedback(event, localePath(item.to), navigate)
}

function toggleCollapsed() {
  if (isNarrow.value) {
    mobileNavOpen.value = false
    return
  }
  collapsed.value = !collapsed.value
}

watch(activeKey, (_key, previous) => {
  syncIndicator(previous != null)
}, { flush: 'post' })

watch(collapsed, () => {
  syncIndicator(false)
}, { flush: 'post' })

watch(isNarrow, () => {
  syncIndicator(false)
}, { flush: 'post' })

watch(() => route.fullPath, () => {
  mobileNavOpen.value = false
})

watch(isLoggedIn, (on) => {
  if (on)
    void loadTeams()
})

function syncNarrow(matches: boolean) {
  isNarrow.value = matches
  if (!matches)
    mobileNavOpen.value = false
}

let narrowQuery: MediaQueryList | null = null
function onNarrowChange(event: MediaQueryListEvent) {
  syncNarrow(event.matches)
}

/** 刷新时首屏在服务端画。团队 id 只在 localStorage，脚本在绘制前打上标记，骨架才能出现；个人空间不加这个标记。 */
useHead({
  script: [{
    key: 'team-space-boot',
    innerHTML: `(function(){try{var r=localStorage.getItem(${JSON.stringify(WORKSPACE_STORAGE_KEY)})||'';if(/^team:\\d+$/.test(r))document.documentElement.classList.add('has-team-space')}catch(e){}})()`,
    tagPosition: 'head',
  }],
})

onMounted(() => {
  if (isLoggedIn.value)
    void loadTeams()
  narrowQuery = window.matchMedia('(max-width: 860px)')
  syncNarrow(narrowQuery.matches)
  narrowQuery.addEventListener('change', onNarrowChange)
  syncIndicator(false)
  if (typeof ResizeObserver === 'undefined' || !navRef.value)
    return
  navObserver = new ResizeObserver(() => syncIndicator(false))
  navObserver.observe(navRef.value)
  navRef.value.querySelectorAll('a').forEach(link => navObserver?.observe(link))
})

onBeforeUnmount(() => {
  window.clearTimeout(indicatorTimer)
  navObserver?.disconnect()
  narrowQuery?.removeEventListener('change', onNarrowChange)
  narrowQuery = null
})
</script>

<template>
  <aside
    class="studio-sidebar"
    :class="{ 'is-collapsed': collapsed && !isNarrow, 'is-mobile-open': mobileNavOpen }"
    :aria-hidden="isNarrow && !mobileNavOpen ? 'true' : undefined"
  >
    <div class="studio-sidebar__top">
      <NuxtLink
        v-if="!collapsed"
        :to="localePath('/')"
        class="studio-sidebar__brand"
      >
        <img src="/images/logo.svg" alt="EasyTV" width="28" height="28">
        <span>EasyTV</span>
      </NuxtLink>

      <button
        v-if="collapsed"
        type="button"
        class="studio-sidebar__logo-btn"
        :aria-label="t('展开侧边栏')"
        @click="toggleCollapsed"
      >
        <img src="/images/logo.svg" alt="EasyTV" width="28" height="28" class="studio-sidebar__logo-icon">
        <UIcon name="i-lucide-panel-left" class="studio-sidebar__expand-icon size-4" />
        <span class="studio-sidebar__tip">{{ t('展开侧边栏') }}</span>
      </button>

      <button
        v-else
        type="button"
        class="studio-sidebar__toggle"
        :aria-label="t('收起菜单')"
        @click="toggleCollapsed"
      >
        <UIcon name="i-lucide-panel-left" class="size-4" />
        <span class="canvas-tip">{{ t('收起菜单') }}</span>
      </button>
    </div>

    <nav ref="navRef" class="studio-nav">
      <span
        class="studio-nav__indicator"
        :class="{ 'is-on': indicatorOn, 'is-instant': indicatorInstant }"
        :style="indicatorStyle"
        aria-hidden="true"
      />
      <NuxtLink
        v-for="item in resourceLinks"
        :key="item.to"
        v-slot="{ href, navigate }"
        :to="localePath(item.to)"
        custom
      >
        <a
          :href="href"
          :class="{ 'is-active': isActive(item) }"
          @click="gotoNav($event, item, navigate)"
        >
          <UIcon :name="item.icon" class="size-4" />
          <span class="studio-nav__label-text">{{ t(item.label) }}</span>
          <span class="studio-sidebar__tip">{{ t(item.label) }}</span>
        </a>
      </NuxtLink>
    </nav>

    <!-- 空间切换放在全局导航下面：上面是与空间无关的入口，下面的项目列表跟着所选空间走 -->
    <div v-if="showUser" class="studio-space-zone">
      <!-- 切换目标已知：直接画出那个空间。冷刷新进团队、名字还不知道时才用骨架。 -->
      <div v-if="showUser && !teamsSettled && spaceHint" class="studio-space-live">
        <span class="studio-space">
          <img v-if="spaceHint.id === 0 && spaceHint.avatar" :src="resolveMediaUrl(spaceHint.avatar)" alt="" class="studio-space__mark">
          <span v-else class="studio-space__mark" :class="{ 'is-team': spaceHint.id > 0 }">{{ spaceHint.letter }}</span>
          <span class="studio-space__meta">
            <b>{{ spaceHint.name }}</b>
          </span>
          <UIcon name="i-lucide-chevron-down" class="studio-space__swap size-3.5" />
        </span>
        <NuxtLink
          :to="localePath('/projects')"
          class="studio-space__all"
          :class="{ 'is-on': onProjects }"
          :aria-label="t('common.shared.myProjects')"
        >
          <UIcon name="i-lucide-layout-grid" class="size-4" />
          <span class="studio-sidebar__tip">{{ t('common.shared.myProjects') }}</span>
        </NuxtLink>
      </div>
      <div v-else-if="showUser && !teamsSettled" class="studio-space studio-space--skeleton studio-space-boot" aria-hidden="true">
        <USkeleton class="studio-space__skel-mark" />
        <USkeleton class="studio-space__skel-name" />
      </div>
      <ClientOnly>
        <div v-show="!showUser || teamsSettled" class="studio-space-live">
        <UPopover
          v-if="showUser"
          v-model:open="switcherOpen"
          :content="{ align: 'start', side: 'bottom', sideOffset: 8 }"
          :ui="{ content: 'user-menu-pop space-switcher-pop' }"
        >
          <button type="button" class="studio-space" :aria-expanded="switcherOpen" :aria-label="t('切换空间')">
            <img v-if="isTeam ? false : avatar" :src="avatar" alt="" class="studio-space__mark">
            <span v-else class="studio-space__mark" :class="{ 'is-team': isTeam }">{{ isTeam ? spaceName.slice(0, 1) : initial }}</span>
            <span class="studio-space__meta">
              <b>{{ spaceName }}</b>
            </span>
            <UIcon name="i-lucide-chevron-down" class="studio-space__swap size-3.5" />
            <span class="studio-sidebar__tip">{{ spaceName }}</span>
          </button>
          <template #content>
            <div class="space-switcher">
              <p class="space-switcher__group">{{ t('个人空间') }}</p>
              <button type="button" class="space-switcher__item" :class="{ 'is-on': !isTeam }" @click="onSwitch(0)">
                <img v-if="avatar" :src="avatar" alt="" class="user-menu__avatar">
                <span v-else class="user-menu__avatar user-menu__avatar--letter">{{ initial }}</span>
                <span class="space-switcher__text">
                  <b>{{ nickname }}</b>
                </span>
                <UIcon v-if="!isTeam" name="i-lucide-check" class="size-4" />
              </button>
              <p class="space-switcher__group">{{ t('团队空间') }}</p>
              <button
                v-for="item in teams"
                :key="item.id"
                type="button"
                class="space-switcher__item"
                :class="{ 'is-on': isTeam && currentTeam?.id === item.id }"
                @click="onSwitch(item.id)"
              >
                <span class="user-menu__avatar user-menu__avatar--letter user-menu__avatar--team">{{ item.name.slice(0, 1) }}</span>
                <span class="space-switcher__text">
                  <b>{{ item.name }} <em>{{ teamRoleText(item) }}</em></b>
                  <small>{{ t('{n} 位成员', { n: item.member_count }) }}</small>
                </span>
                <UIcon v-if="isTeam && currentTeam?.id === item.id" name="i-lucide-check" class="size-4" />
              </button>
              <p v-if="teamsFailed && !teams.length" class="space-switcher__empty">{{ t('加载失败，请稍后重试') }}</p>
              <p v-else-if="!teams.length" class="space-switcher__empty">{{ t('还没有加入团队') }}</p>
              <button type="button" class="space-switcher__item space-switcher__create" @click="switcherOpen = false; openSettings('team')">
                <UIcon :name="teams.length ? 'i-lucide-settings-2' : 'i-lucide-plus'" class="size-4" />
                <span class="space-switcher__text"><b>{{ teams.length ? t('团队管理') : t('创建或加入团队') }}</b></span>
              </button>
            </div>
          </template>
        </UPopover>
        <!-- 全部项目的入口并到空间这一行：下面直接就是这个空间的项目，不再单独占一行表头 -->
        <NuxtLink
          v-if="showUser"
          :to="localePath('/projects')"
          class="studio-space__all"
          :class="{ 'is-on': onProjects }"
          :aria-label="t('common.shared.myProjects')"
        >
          <UIcon name="i-lucide-layout-grid" class="size-4" />
          <span class="studio-sidebar__tip">{{ t('common.shared.myProjects') }}</span>
        </NuxtLink>
        </div>
      </ClientOnly>
    </div>

    <StudioSidebarRecents />

    <!-- 没登录：底部放游客入口（开源链接也收在里面） -->
    <ClientOnly>
      <StudioSidebarGuest v-if="!showUser" />
    </ClientOnly>

    <a
      v-if="repoUrl && showUser"
      class="studio-sidebar__oss"
      :href="repoUrl"
      target="_blank"
      rel="noopener noreferrer"
      :aria-label="t('studio.sidebar.viewOnGithub')"
    >
      <svg class="studio-sidebar__oss-mark" viewBox="0 0 16 16" aria-hidden="true">
        <path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
      </svg>
      <span class="studio-sidebar__oss-label">{{ t('开源') }}</span>
      <UIcon name="i-lucide-arrow-up-right" class="studio-sidebar__oss-jump size-4" />
      <span class="studio-sidebar__tip">{{ t('开源') }}</span>
    </a>
  </aside>
</template>
