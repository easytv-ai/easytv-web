<script setup lang="ts">
import projectApi from '~/api/project'
import type { Project } from '~/types/creative'
import { AUTH_SESSION_COOKIE, hasAuthSessionMarker } from '~/utils/auth-session-cookie'
import { resolveMediaUrl } from '~/utils/media'

/** 首页「画布创作」：没有画布时是一整块新建，有画布时是新建卡片 + 最近几张。 */
const LIMIT = 8

const { t } = useI18n()
const localePath = useLocalePath()
const { isLoggedIn } = useAuth()
const { requireLogin } = useRequireLogin()
const { openNewProject, openProject } = useStudioNav()

const projects = ref<Project[]>([])
const loaded = ref(false)
const sessionCookie = useCookie(AUTH_SESSION_COOKIE)

const awaiting = computed(() => !loaded.value && (isLoggedIn.value || hasAuthSessionMarker(sessionCookie.value)))

function fmtEdited(ts: number) {
  if (!ts)
    return ''
  const diff = Math.floor(Date.now() / 1000) - ts
  if (diff < 60)
    return t('刚刚编辑')
  if (diff < 3600)
    return t('{n}分钟前编辑', { n: Math.floor(diff / 60) })
  if (diff < 86400)
    return t('{n}小时前编辑', { n: Math.floor(diff / 3600) })
  const d = new Date(ts * 1000)
  const now = new Date()
  if (d.getFullYear() === now.getFullYear())
    return t('{m}月{d}日', { m: d.getMonth() + 1, d: d.getDate() })
  return t('{y}年{m}月{d}日', { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() })
}

async function load() {
  if (!isLoggedIn.value) {
    projects.value = []
    loaded.value = true
    return
  }
  try {
    const res = await projectApi.list({ page: 1, page_size: LIMIT })
    projects.value = res?.success && res.data ? res.data.items : []
  }
  catch {
    projects.value = []
  }
  finally {
    loaded.value = true
  }
}

function createCanvas() {
  const to = localePath('/canvas')
  if (!requireLogin(to))
    return
  openNewProject()
}

onMounted(() => {
  if (isLoggedIn.value || hasAuthSessionMarker(sessionCookie.value))
    void load()
  else
    loaded.value = true
})

watch(isLoggedIn, (on) => {
  if (on) {
    loaded.value = false
    void load()
  }
  else {
    projects.value = []
    loaded.value = true
  }
})

onActivated(() => {
  if (isLoggedIn.value)
    void load()
})
</script>

<template>
  <div class="home-boards">
    <div v-if="projects.length" class="home-boards__head">
      <NuxtLink :to="localePath('/projects')" class="home-boards__all">
        {{ t('查看全部') }}
        <UIcon name="i-lucide-chevron-right" class="size-3.5" />
      </NuxtLink>
    </div>

    <div v-if="awaiting" class="home-boards__row" aria-hidden="true">
      <span v-for="n in 3" :key="n" class="home-board home-board--skel" />
    </div>

    <div v-else-if="projects.length" class="home-boards__row">
      <button type="button" class="home-board home-board--new" @click="createCanvas">
        <span class="home-board__plus" aria-hidden="true">
          <UIcon name="i-lucide-plus" class="size-5" />
        </span>
        <span class="home-board__label">{{ t('新建画布创作') }}</span>
      </button>
      <button
        v-for="item in projects"
        :key="item.id"
        type="button"
        class="home-board home-board--item"
        @click="openProject(item)"
      >
        <img v-if="item.cover_url" :src="resolveMediaUrl(item.cover_url)" :alt="item.name || t('未命名')">
        <span class="home-board__cap">
          <b>{{ item.name || t('未命名') }}</b>
          <small>{{ fmtEdited(item.updated_at) }}</small>
        </span>
      </button>
    </div>

    <button v-else type="button" class="home-board home-board--empty" @click="createCanvas">
      <span class="home-board__plus" aria-hidden="true">
        <UIcon name="i-lucide-plus" class="size-5" />
      </span>
      <span class="home-board__label">{{ t('新建画布创作') }}</span>
    </button>
  </div>
</template>
