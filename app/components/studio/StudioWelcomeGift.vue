<script setup lang="ts">
import { type WelcomeGift, welcomeGiftShownKey } from '~/utils/welcome-gift'

const { t } = useI18n()
const { user } = useAuth()
const gift = useState<WelcomeGift | null>('signup-gift', () => null)
const dock = useGrowthDock()
const open = ref(false)
const points = computed(() => gift.value?.points ?? 0)
const validDays = computed(() => gift.value?.validDays ?? 0)

watch([gift, () => user.value?.id], ([value, id]) => {
  open.value = false
  if (!import.meta.client || !value || value.userId !== String(id))
    return
  const key = welcomeGiftShownKey(value.userId)
  try {
    if (localStorage.getItem(key) === '1')
      return
    localStorage.setItem(key, '1')
  }
  catch {
    // 隐私模式仍可在当前会话中查看。
  }
  open.value = true
}, { immediate: true })

function close() {
  gift.value = null
  open.value = false
}

function goTasks() {
  close()
  dock.value = true
}
</script>

<template>
  <ClientOnly>
    <Transition name="welcome-gift">
      <aside v-if="open" class="welcome-gift" role="dialog" :aria-label="t('新人红包')">
        <button type="button" class="welcome-gift__close" :aria-label="t('关闭')" @click="close">
          <UIcon name="i-lucide-x" class="size-4" />
        </button>
        <div class="welcome-gift__glow" aria-hidden="true" />
        <div class="welcome-gift__icon" aria-hidden="true">
          <UIcon name="i-lucide-gift" class="size-6" />
        </div>
        <h3>{{ t('新人红包') }}</h3>
        <p class="welcome-gift__amount">
          <strong>{{ points.toLocaleString() }}</strong>
          <span>{{ t('积分') }}</span>
        </p>
        <p class="welcome-gift__sub">
          {{ t('已发放到你的积分钱包') }}<template v-if="validDays">，{{ t('{n} 天内有效', { n: validDays }) }}</template>
        </p>
        <div class="welcome-gift__actions">
          <button type="button" class="welcome-gift__btn" @click="goTasks">{{ t('去完成新手任务') }}</button>
          <button type="button" class="welcome-gift__ghost" @click="close">{{ t('稍后再说') }}</button>
        </div>
      </aside>
    </Transition>
  </ClientOnly>
</template>
