<script setup lang="ts">
import { slowTaskCount } from '~/utils/task-wait'
import { LOGIN_MODAL_REQUIRED, OPEN_LOGIN_COOKIE, type LoginModalTab } from '~/utils/login-modal'
import { useOverflowTitles } from '~/composables/useOverflowTitles'

useOverflowTitles()

const { t } = useI18n()
const config = useRuntimeConfig()
const route = useRoute()
const pendingLocale = usePendingLocaleCode()
const { hydrate, isLoggedIn } = useAuth()
const { open, openLogin } = useLoginModal()
const openLoginCookie = useCookie<string | null>(OPEN_LOGIN_COOKIE, { path: '/', maxAge: 60 })
const loginRequiredPath = useState(LOGIN_MODAL_REQUIRED, () => '')

function routeNeedsAuth() {
  const middleware = route.meta.middleware
  const list = Array.isArray(middleware) ? middleware : middleware ? [middleware] : []
  return list.some(item => item === 'auth')
}

/** 受保护页面和旧登录地址都在当前页弹出登录框。 */
function syncLoginModal() {
  if (!import.meta.client)
    return
  hydrate()
  const tabCookie = String(openLoginCookie.value ?? '')
  if (isLoggedIn.value) {
    if (tabCookie)
      openLoginCookie.value = null
    return
  }
  if (tabCookie === 'login' || tabCookie === 'register' || tabCookie === 'forgot') {
    openLoginCookie.value = null
    openLogin({ tab: tabCookie as LoginModalTab, redirect: route.fullPath })
    return
  }
  if (!open.value && (routeNeedsAuth() || loginRequiredPath.value === route.fullPath))
    openLogin({ redirect: route.fullPath })
}

const { load: refreshConfig } = useStudioAppConfig()
function refreshVisibleConfig() {
  if (document.visibilityState === 'visible')
    void refreshConfig(true)
}
onMounted(() => {
  syncLoginModal()
  document.addEventListener('visibilitychange', refreshVisibleConfig)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', refreshVisibleConfig))
watch(() => route.path, () => { void refreshConfig() })
watch(() => route.fullPath, () => syncLoginModal())

/** 创作台内部切页：内容区淡入，侧栏和顶栏不动。登录 / 画布等自己关过渡。 */
const tabSwitch = useState('studio-tab-switch', () => false)
/** 上一页 layout。无壳页（播放页）回来再套 studio-page 淡入会先露出骨架。 */
const fromLayout = useState<unknown>('studio-from-layout', () => 'studio')
const fromImmersive = useState('studio-from-immersive', () => false)
const router = useRouter()
const getRouteBaseName = useRouteBaseName()
// NuxtPage 的 KeepAlive 按语言隔离，避免返回旧语言时激活到错误的父组件。
// 使用已提交的路由后缀，语言包加载期间继续保留当前页面。
const pageCacheLocale = computed(() => {
  const current = router.currentRoute.value
  const routeName = String(current.name ?? '')
  const baseName = String(getRouteBaseName(current) ?? '')
  return routeName.slice(baseName.length)
})

// 导航确认后再一起更新来源和目标，避免在离开前给当前页增删 Transition，导致它重新挂载。
router.afterEach((_to, from, failure) => {
  if (failure)
    return
  fromLayout.value = from.matched.length ? (from.meta.layout ?? false) : 'studio'
  fromImmersive.value = Boolean(from.meta.immersive)
})
const pageTransition = computed(() => {
  // 与 NuxtPage 同步使用目标路由。useRoute 要等页面挂载才更新，届时再切换过渡会把新页面卸载重挂。
  const meta = router.currentRoute.value.meta
  // 缓存页再套淡入，语言切换会把 KeepAlive 的页面卸掉，父组件上没有 deactivate。
  if (meta.keepalive || tabSwitch.value || meta.pageTransition === false || meta.immersive || fromImmersive.value)
    return false
  if (meta.layout === 'studio' && fromLayout.value === 'studio')
    return { name: 'studio-page' }
  return false
})

const siteName = config.public.siteName as string
const siteUrl = String(config.public.siteUrl ?? '').replace(/\/$/, '')

const description = computed(() => t('meta.description'))
const keywords = computed(() => t('meta.keywords'))

/** canonical + hreflang alternate + og:locale，htmlAttrs.lang 也由 i18n 接管 */
const i18nHead = useLocaleHead({ lang: true, dir: false, seo: true })

useHead({
  titleTemplate: (titleChunk) => {
    return titleChunk ? `${titleChunk} · ${siteName}` : siteName
  },
  htmlAttrs: {
    lang: computed(() => i18nHead.value.htmlAttrs?.lang ?? 'zh'),
  },
  meta: computed(() => [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' },
    { name: 'description', content: description.value },
    { name: 'keywords', content: keywords.value },
    ...(i18nHead.value.meta ?? []),
  ]),
  link: computed(() => [
    { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
    ...(i18nHead.value.link ?? []),
  ]),
})

useSeoMeta({
  // 需要登录的页面对访客只渲染外壳，不让搜索引擎收录
  robots: () => routeNeedsAuth() ? 'noindex, nofollow' : undefined,
  ogSiteName: siteName,
  ogType: 'website',
  ogDescription: description,
  ogImage: `${siteUrl}/images/og-image.png`,
  twitterCard: 'summary_large_image',
  twitterDescription: description,
  twitterImage: `${siteUrl}/images/og-image.png`,
})
</script>

<template>
  <UApp :toaster="{ position: 'top-center', progress: false, duration: 2500, class: 'ea-compact-toaster' }">
    <NuxtLoadingIndicator v-show="pendingLocale === null || route.meta.layout !== 'studio'" :throttle="0" :height="2" />
    <div class="sr-only" aria-hidden="true">
      <UIcon name="i-lucide-circle-check" />
      <UIcon name="i-lucide-circle-alert" />
      <UIcon name="i-lucide-triangle-alert" />
      <UIcon name="i-lucide-info" />
    </div>
    <AuthWechatOAuthHandler />
    <AssetUploadProgress />
    <div v-if="slowTaskCount" class="pointer-events-none fixed top-16 left-1/2 z-[1000] max-w-[90vw] -translate-x-1/2 rounded-xl bg-[#2c2c30] px-4 py-3 text-sm text-white shadow-xl" role="status">
      {{ t('assets.library.stillProcessing') }}
    </div>
    <StudioConfirmModal />
    <AuthLoginModal />
    <NuxtLayout>
      <NuxtPage :key="pageCacheLocale" :transition="pageTransition" />
    </NuxtLayout>
  </UApp>
</template>
