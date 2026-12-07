<script setup lang="ts">
import projectApi from '~/api/project'
import type { Project } from '~/types/creative'
import { AUTH_SESSION_COOKIE } from '~/utils/auth-session-cookie'
import { resolveMediaUrl } from '~/utils/media'

/** 侧栏最近项目：最多三条名字，点进画布。和首页大卡片共用同一份缓存。 */
const { t } = useI18n()
const { isLoggedIn } = useAuth()
const { openProject } = useStudioNav()
const sessionCookie = useCookie(AUTH_SESSION_COOKIE)
const snap = useState<{ items: Project[] } | null>('studio-recent-projects', () => null)
const projects = computed(() => (snap.value?.items ?? []).slice(0, 4))
const shown = computed(() => isLoggedIn.value || String(sessionCookie.value ?? '') === '1')

async function load() {
  if (!isLoggedIn.value || snap.value)
    return
  try {
    const res = await projectApi.list({ page: 1, page_size: 4 })
    if (res?.success && res.data)
      snap.value = { items: res.data.items.slice() }
  }
  catch {
    // 侧栏只是快捷入口，失败时留空，首页大卡片会再拉并提示
  }
}

onMounted(() => {
  if (isLoggedIn.value)
    void load()
})

watch(isLoggedIn, (on) => {
  if (on)
    void load()
})
</script>

<template>
  <section v-if="shown && projects.length" class="studio-side-recents" :aria-label="t('最近项目')">
    <p>{{ t('最近项目') }}</p>
    <button v-for="item in projects" :key="item.id" type="button" @click="openProject(item)">
      <img v-if="item.cover_url" :src="resolveMediaUrl(item.cover_url)" :alt="item.name">
      <span v-else class="studio-side-recents__ph" aria-hidden="true">
        <UIcon name="i-lucide-clapperboard" class="size-4" />
      </span>
      <span>{{ item.name }}</span>
    </button>
  </section>
</template>
