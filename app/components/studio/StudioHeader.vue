<script setup lang="ts">
import { AUTH_SESSION_COOKIE } from '~/utils/auth-session-cookie'
import { takeWorkspaceForbiddenNotice } from '~/utils/workspace'

defineProps<{ home?: boolean }>()

const { t } = useI18n()
const localePath = useLocalePath()
const { pricingOpen, pricingTab, gotoPricing } = usePricingModal()
const { isLoggedIn, hydrate } = useAuth()
const { wallet, formatBalance, refresh, walletOpen, openWallet } = useWallet()
const { openInbox, unreadCount, refreshUnread } = useStudioInbox()
const { requireLogin } = useRequireLogin()
const { openLogin } = useLoginModal()
const { checkinPending, loadCheckin } = useGrowth()
const { activeCount } = useTaskActivity()
const { isTeam, loadTeams } = useWorkspace()
const { openSettings } = useSettingsModal()
useTaskActivityPolling()

/**
 * 技能页等匿名可看的页面也用本布局：服务端只有登录标记 cookie，客户端才有 localStorage 会话。
 * 两者取并集决定出「钱包 / 消息」还是「登录」按钮，避免 SSR 与客户端首帧不一致。
 */
const sessionCookie = useCookie(AUTH_SESSION_COOKIE)
const showUser = computed(() => isLoggedIn.value || String(sessionCookie.value ?? '') === '1')
const mobileNavOpen = useState('studio-mobile-nav', () => false)

if (import.meta.client)
  hydrate()

function onInbox() {
  if (requireLogin())
    openInbox()
}

function onInvite() {
  if (requireLogin())
    openSettings('invite')
}

onMounted(() => {
  hydrate()
  const forbidden = takeWorkspaceForbiddenNotice()
  if (forbidden) {
    useToast().add({
      title: forbidden === '1' ? t('你已不在该团队，已切回个人空间') : `${forbidden}（${t('已切回个人空间')}）`,
      color: 'error',
      close: false,
      progress: false,
    })
  }
  if (isLoggedIn.value)
    void loadTeams()
  void refresh()
  void refreshUnread()
  void loadCheckin()
})
watch(isLoggedIn, (on) => {
  if (on) {
    void refresh()
    void refreshUnread()
    void loadCheckin()
  }
})
</script>

<template>
  <header class="studio-header">
    <button
      type="button"
      class="studio-header__menu"
      :aria-label="t('展开侧边栏')"
      :aria-expanded="mobileNavOpen"
      @click="mobileNavOpen = !mobileNavOpen"
    >
      <UIcon name="i-lucide-menu" class="size-5" />
    </button>
    <NuxtLink :to="localePath('/')" class="studio-header__brand">
      <img src="/images/logo.svg" alt="EasyTV" width="24" height="24" class="size-6">
      EasyTV
    </NuxtLink>
    <div class="studio-header__lead">
      <div v-if="home" class="studio-header__home" />
      <button v-if="showUser" type="button" class="studio-chip" :aria-label="t('studio.header.inviteReward')" @click="onInvite">
        <UIcon name="i-lucide-gift" class="size-4" />
        <span class="studio-chip__invite">{{ t('studio.header.inviteReward') }}</span>
      </button>
    </div>
    <button
      v-if="showUser"
      type="button"
      class="studio-chip"
      :class="{ 'is-on': walletOpen || (pricingOpen && pricingTab === 'points') }"
      @click="isLoggedIn ? openWallet() : gotoPricing('points')"
    >
      <span class="studio-chip__icon">
        <UIcon name="i-lucide-wallet" class="size-4" />
        <i v-if="checkinPending && !isTeam" class="studio-chip__dot" :title="t('今天还没签到')" />
      </span>
      <span class="studio-chip__wallet-label">{{ isTeam ? t('团队积分') : t('积分钱包') }}</span>
      <b v-if="wallet" class="studio-chip__num">{{ formatBalance() }}</b>
      <span
        v-if="isLoggedIn && activeCount"
        class="studio-chip__busy"
        :title="t('{n} 个任务生成中', { n: activeCount })"
        @click.stop="openWallet('tasks')"
      >
        <UIcon name="i-lucide-loader-circle" class="size-3 animate-spin" />
        {{ activeCount }}
      </span>
    </button>
    <button v-else type="button" class="studio-chip" @click="openLogin({ tab: 'login' })">
      <UIcon name="i-lucide-log-in" class="size-4" />
      {{ t('登录') }}
    </button>
    <button
      type="button"
      class="studio-chip studio-chip--gold"
      :class="{ 'is-on': pricingOpen && pricingTab === 'membership' }"
      @click="gotoPricing('membership')"
    >
      <UIcon name="i-lucide-crown" class="studio-chip__crown size-4" />
      <span class="studio-chip__membership">{{ wallet?.is_member ? t('{plan}会员', { plan: t(wallet.membership?.plan_name || '') }) : t('开通会员') }}</span>
    </button>
    <div class="studio-header__tools">
      <button
        v-if="showUser"
        type="button"
        class="ea-icon-btn"
        :aria-label="t('消息中心')"
        @click="onInbox"
      >
        <UIcon name="i-lucide-bell" class="size-[18px]" />
        <b v-if="unreadCount" class="studio-bell__dot">{{ unreadCount > 99 ? '99+' : unreadCount }}</b>
        <span class="canvas-tip canvas-tip--down">{{ t('消息中心') }}</span>
      </button>
      <!-- 头像菜单依赖客户端会话（localStorage），只在客户端渲染，服务端先占位避免水合不一致。
           未登录也要能打开：会员、跟练目录、推广和伙伴计划说明不需要账号。 -->
      <ClientOnly>
        <StudioUserMenu />
        <template #fallback>
          <span class="user-menu__trigger"><span class="user-menu__avatar user-menu__avatar--letter" /></span>
        </template>
      </ClientOnly>
    </div>
  </header>
</template>
