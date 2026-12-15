<script setup lang="ts">
import usageApi, { type UsageView } from '~/api/usage'
import { formatAssetSize } from '~/utils/asset-format'

const props = defineProps<{
  placeholder: string
  trash?: boolean
  refresh?: number
}>()
const keyword = defineModel<string>({ required: true })
const { libraryTabs } = useStudioNav()
const { t } = useI18n()
const localePath = useLocalePath()
const usage = ref<UsageView['storage']>()
const fill = computed(() => {
  const s = usage.value
  return s?.limit_bytes ? Math.min(100, s.used_bytes / s.limit_bytes * 100) : 0
})
async function loadUsage() {
  const res = await usageApi.mine()
  if (res?.success)
    usage.value = res.data?.storage
}
watch(() => props.refresh, loadUsage)
let active = false
function activate() {
  if (active) return
  active = true
  void loadUsage()
}
onMounted(activate)
onActivated(activate)
onDeactivated(() => { active = false })
</script>

<template>
  <header class="library-head">
    <div class="library-title">
      <h1>{{ trash ? t('回收站') : t('资产') }}</h1>
      <div v-if="usage?.limit_bytes" class="library-quota" :title="t('存储空间')" :aria-label="t('存储空间')">
        <UIcon name="i-lucide-cloud" class="size-4" />
        <span>{{ formatAssetSize(usage.used_bytes) || '0 B' }} / {{ formatAssetSize(usage.limit_bytes) }}</span>
        <span class="library-quota__bar"><i :style="{width: fill + '%'}" /></span>
      </div>
    </div>
    <div class="library-actions">
      <label v-if="!trash" class="library-search">
        <UIcon name="i-lucide-search" class="size-4" />
        <input v-model="keyword" :placeholder="placeholder" :aria-label="placeholder" type="search" autocomplete="off">
      </label>
      <NuxtLink v-if="!trash" class="library-bin" :to="localePath({ path: '/assets', query: { trash: '1' } })" :title="t('回收站')" :aria-label="t('回收站')">
        <UIcon name="i-lucide-trash" class="size-4" />
      </NuxtLink>
      <NuxtLink v-else class="library-return" :to="localePath('/assets')">
        <UIcon name="i-lucide-arrow-left" class="size-4" />{{ t('assets.library.back') }}
      </NuxtLink>
      <slot v-if="!trash" />
    </div>
    <StudioSectionTabs v-if="!trash" :items="libraryTabs" :label="t('资产')" />
  </header>
</template>

<style scoped>
.library-head, .library-title, .library-actions, .library-search, .library-bin, .library-return, .library-quota {
  display: flex;
  align-items: center;
  min-width: 0;
}
.library-head { justify-content: space-between; flex-wrap: wrap; gap: 16px; padding-top: 7px; }
.library-title { gap: 20px; }
.library-title h1 { font-weight: 650; font-size: 25px; letter-spacing: -.04em; line-height: 36px; }
.library-quota { font-size: 12px; font-variant-numeric: tabular-nums; color: var(--st-text-soft); gap: 7px; white-space: nowrap; }
.library-quota__bar { width: 64px; height: 4px; border-radius: 5px; background: var(--st-border); overflow: hidden; }
.library-quota__bar i { display: block; height: 100%; border-radius: inherit; background: var(--st-text-soft); }
.library-actions { gap: 9px; }
.library-bin, .library-search, .library-return {
  border: 1px solid var(--st-chip-border); background: var(--st-chip-bg); border-radius: 10px;
  height: 38px; gap: 8px; padding: 0 12px; font-size: 13px; color: var(--st-text-soft);
}
.library-bin { width: 38px; padding: 0; justify-content: center; flex: none; }
.library-search { width: clamp(215px, 21vw, 300px); }
.library-search input { min-width: 0; flex: 1; background: transparent; outline: none; color: var(--st-text); }
.library-search input::placeholder { color: var(--st-muted); }
.library-search:focus-within { border-color: var(--st-text-soft); }
.library-head :deep(.library-primary) {
  display: inline-flex; align-items: center; gap: 7px; height: 38px; border-radius: 10px; padding: 0 16px;
  font-size: 13px; background: var(--st-on); color: var(--st-on-text); font-weight: 600; cursor: pointer; white-space: nowrap;
}
.library-head :deep(.library-primary:hover) { opacity: .85; }
.library-head :deep(.library-primary:disabled) { opacity: .6; cursor: wait; }
.library-bin:hover, .library-return:hover { background: var(--st-hover); color: var(--st-text); }
.library-head :deep(.section-tabs) {
  flex: 1 0 100%; width: 100%; gap: 26px; border-bottom: 1px solid var(--st-border);
  overflow-x: auto; flex-wrap: nowrap; scrollbar-width: none; margin: 0;
}
.library-head :deep(.section-tabs__item:not(.is-on):not(:hover)) { color: color-mix(in srgb, var(--st-text) 32%, var(--st-muted)); }
.library-head :deep(.section-tabs__item) { flex: none; font-size: 15px; padding: 7px 0 14px; }
.library-head :deep(.section-tabs__item.is-on::after) { bottom: 0; }
@media(max-width: 1060px) { .library-quota__bar { display: none; } }
@media(max-width: 900px) {
  .library-head { gap: 10px; padding-top: 0; }
  .library-title { justify-content: space-between; flex: 1 0 100%; }
  .library-title h1 { font-size: 22px; }
  .library-actions { width: 100%; gap: 7px; }
  .library-search { flex: 1; }
  .library-head :deep(.section-tabs) { gap: 18px; }
  .library-head :deep(.section-tabs__item) { scroll-margin-inline: 10px; }
  .library-head :deep(.section-tabs__item) { font-size: 14px; padding-bottom: 11px; }
  .library-head :deep(.library-primary) { padding: 0 12px; }
}
@media (max-width: 460px) {
  .library-head :deep(.section-tabs) { gap: 10px; justify-content: space-between; }
  .library-head :deep(.section-tabs__item) { font-size: 13px; }
  .library-search { gap: 5px; padding-inline: 8px; font-size: 12px; }
}
</style>
