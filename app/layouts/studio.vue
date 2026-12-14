<script setup lang="ts">
const { hydrate, isLoggedIn } = useAuth()
const { restorePricingAfterLogin } = usePricingModal()
const { load: loadAppConfig } = useStudioAppConfig()
const { settingsMounted } = useSettingsModal()
const mobileNavOpen = useState('studio-mobile-nav', () => false)
const route = useRoute()
const localePath = useLocalePath()
const { exploreTabs, libraryTabs } = useStudioNav()
const nuxtApp = useNuxtApp()

function onPath(path: string) {
  const resolved = localePath(path)
  return route.path === resolved || route.path.startsWith(`${resolved}/`)
}

/** 切换空间的遮罩必须是当前页的加载态。写死成项目页时，会先闪到项目再回到原来的页面。 */
const spaceVeil = computed(() => {
  if (onPath('/projects'))
    return 'projects'
  if (route.path === localePath('/'))
    return 'home'
  if (onPath('/explore') || onPath('/following') || onPath('/rank'))
    return 'explore'
  if (onPath('/assets') || onPath('/subjects') || onPath('/prompts'))
    return 'library'
  if (onPath('/skills'))
    return 'skills'
  return 'plain'
})
/**
 * 画布等全屏页：侧栏还在 DOM 里，只是藏起来，回首页不用重新挂菜单。
 * 不能跟着路由或 page:finish 马上加上。内容区一切 overflow:hidden，浏览器会把滚动清零，
 * 而全屏页还没挂上时旧的项目列表还在，看起来就是先弹回顶部再进去。
 */
const immersive = ref(Boolean(route.meta.immersive))
let immersiveToken = 0

function immersiveRootReady() {
  return Boolean(document.querySelector('.studio-content .canvas-editor, .studio-content .director-page, .studio-content .watch-page, .studio-content .share-page'))
}

watch(() => route.meta.immersive, (on) => {
  if (!on) {
    immersiveToken += 1
    immersive.value = false
  }
})

nuxtApp.hook('page:finish', () => {
  const token = ++immersiveToken
  if (!route.meta.immersive) {
    immersive.value = false
    return
  }
  let frames = 0
  const apply = () => {
    if (token !== immersiveToken || !route.meta.immersive)
      return
    if (immersiveRootReady()) {
      immersive.value = true
      return
    }
    if (++frames < 90)
      requestAnimationFrame(apply)
  }
  requestAnimationFrame(apply)
})

watch(immersive, (on) => {
  if (on)
    mobileNavOpen.value = false
}, { immediate: true })

onMounted(() => {
  hydrate()
  void loadAppConfig()
  if (isLoggedIn.value)
    restorePricingAfterLogin()
})
</script>

<template>
  <div class="studio-shell" :class="{ 'is-immersive': immersive }">
    <StudioSidebar :inert="immersive" />
    <button
      v-if="mobileNavOpen"
      type="button"
      class="studio-nav-mask"
      :aria-label="$t('收起菜单')"
      @click="mobileNavOpen = false"
    />
    <div class="studio-main">
      <StudioPromoBanner :inert="immersive" />
      <StudioHeader :inert="immersive" />
      <main class="studio-content">
        <slot />
        <div class="space-switch-veil" aria-hidden="true" inert>
          <div class="show-page__inner">
            <div v-if="spaceVeil === 'home'" class="home-boards__row">
              <div v-for="n in 3" :key="n" class="home-board home-board--skel" />
            </div>
            <div v-else class="projects-stick">
              <header class="projects-toolbar">
                <div class="projects-toolbar__left">
                  <nav v-if="spaceVeil === 'projects'" class="section-tabs" :aria-label="$t('项目')">
                    <span class="section-tabs__item is-on">{{ $t('项目') }}</span>
                    <span class="section-tabs__item">{{ $t('回收站') }}</span>
                  </nav>
                  <StudioSectionTabs v-else-if="spaceVeil === 'explore'" :items="exploreTabs" :label="$t('探索')" />
                  <StudioSectionTabs v-else-if="spaceVeil === 'library'" :items="libraryTabs" :label="$t('资产')" />
                  <nav v-else-if="spaceVeil === 'skills'" class="section-tabs" :aria-label="$t('技能库')">
                    <span class="section-tabs__item is-on">{{ $t('技能广场') }}</span>
                    <span class="section-tabs__item">{{ $t('canvas.shared.myFavorites') }}</span>
                    <span class="section-tabs__item">{{ $t('我创建的') }}</span>
                  </nav>
                  <span v-else class="space-switch-veil__bar" />
                </div>
                <div v-if="spaceVeil === 'projects'" class="projects-toolbar__right">
                  <label class="projects-search">
                    <UIcon name="i-lucide-search" class="size-4" />
                    <input type="search" tabindex="-1" readonly :placeholder="$t('搜索项目')">
                  </label>
                </div>
              </header>
            </div>
            <div v-if="spaceVeil === 'home'" class="space-switch-veil__feed">
              <span class="space-switch-veil__bar" />
              <div>
                <span v-for="n in 6" :key="n" />
              </div>
            </div>
            <div v-else class="projects-grid">
              <article v-for="n in 8" :key="n" class="projects-card projects-card--skeleton">
                <USkeleton class="projects-card__thumb" />
                <div class="projects-card__meta">
                  <div class="projects-card__text">
                    <USkeleton class="h-3.5 w-3/5" />
                    <USkeleton class="mt-1.5 h-3 w-2/5" />
                  </div>
                </div>
              </article>
            </div>
          </div>
        </div>
      </main>
    </div>
    <StudioInbox />
    <StudioWalletPanel />
    <StudioPricingModal />
    <ClientOnly>
      <LazyStudioSettingsModal v-if="settingsMounted" />
    </ClientOnly>
    <ClientOnly>
      <StudioGrowthTasks />
    </ClientOnly>
  </div>
</template>

<style>
@import '~/assets/css/studio-parts/layout.css';
@import '~/assets/css/studio-parts/growth.css';
@import '~/assets/css/studio-parts/shell.css';
</style>
