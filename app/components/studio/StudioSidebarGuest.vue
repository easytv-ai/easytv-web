<script setup lang="ts">
/**
 * 侧栏底部的游客入口：没登录时这里本来是空的，而不用账号也能看的东西
 * （跟练目录、创作指南、会员价格、伙伴计划、语言）都藏在右上角的头像菜单里，不点开不知道有。
 * 摆在这里让游客先了解产品，最后才是登录。
 */
const { t } = useI18n()
const languageLabel = useLocaleRowLabel()
const localePath = useLocalePath()
const { openLogin } = useLoginModal()
const { gotoPricing } = usePricingModal()
const { openSettings } = useSettingsModal()
/** 跟练目录的开关：弹层由头像菜单那边渲染，这里只负责打开 */
const practicePickOpen = useState('studio-practice-pick-open', () => false)
const repoUrl = String(useRuntimeConfig().public.repoUrl || '').trim()

const items = computed(() => [
  { key: 'guide', label: t('新手跟练'), icon: 'i-lucide-list', action: () => { practicePickOpen.value = true } },
  { key: 'guides', label: t('guides.name'), icon: 'i-lucide-book-open', action: () => { void navigateTo(localePath('/guides')) } },
  { key: 'pricing', label: t('studio.guest.pricing'), icon: 'i-lucide-crown', action: () => gotoPricing('membership') },
  { key: 'partner', label: t('创作伙伴计划'), icon: 'i-lucide-megaphone', action: () => openSettings('partner') },
])
</script>

<template>
  <section class="studio-guest" :aria-label="t('studio.guest.aria')">
    <nav class="studio-guest__list">
      <button v-for="item in items" :key="item.key" type="button" class="studio-guest__item" @click="item.action()">
        <UIcon :name="item.icon" class="size-4" />
        <span class="studio-guest__label">{{ item.label }}</span>
        <UIcon name="i-lucide-chevron-right" class="studio-guest__more size-3.5" />
        <span class="studio-sidebar__tip">{{ item.label }}</span>
      </button>
      <a
        v-if="repoUrl"
        class="studio-guest__item"
        :href="repoUrl"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="t('studio.sidebar.viewOnGithub')"
      >
        <UIcon name="i-lucide-github" class="size-4" />
        <span class="studio-guest__label">{{ t('开源') }}</span>
        <UIcon name="i-lucide-arrow-up-right" class="studio-guest__more size-3.5" />
        <span class="studio-sidebar__tip">{{ t('开源') }}</span>
      </a>
      <div class="studio-guest__item studio-guest__item--static">
        <UIcon name="i-lucide-languages" class="size-4" />
        <span class="studio-guest__label">{{ languageLabel }}</span>
        <SiteLocaleSwitcher variant="menu-row" />
      </div>
    </nav>
    <button type="button" class="studio-guest__login" :aria-label="t('studio.guest.login')" @click="openLogin({ tab: 'login' })">
      <UIcon name="i-lucide-log-in" class="size-4" />
      <span class="studio-guest__label">{{ t('studio.guest.login') }}</span>
      <span class="studio-sidebar__tip">{{ t('studio.guest.login') }}</span>
    </button>
  </section>
</template>
