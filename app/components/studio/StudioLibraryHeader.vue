<script setup lang="ts">
import assetApi, { type AssetStorageSummary } from '~/api/asset'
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
const { teamId } = useWorkspace()
const tabs = computed(() => libraryTabs.map(tab => tab.label === 'assets.library.personal' && teamId.value
  ? { ...tab, label: 'assets.library.team' }
  : tab))
const { user } = useAuth()
const expanded = ref(false)
const summary = ref<AssetStorageSummary>()
const pending = ref(false)
let revision = 0
const bytes = (value: number) => formatAssetSize(value) || '0 B'
const fill = computed(() => {
  const s = usage.value
  return s?.limit_bytes ? Math.min(100, s.used_bytes / s.limit_bytes * 100) : 0
})
async function loadUsage() {
  const current = ++revision
  if (expanded.value)
    void loadSummary(current)
  else
    pending.value = false
  const res = await usageApi.mine()
  if (current === revision && res?.success)
    usage.value = res.data?.storage
}
async function loadSummary(current: number) {
  pending.value = true
  const res = await assetApi.storageSummary().catch(() => null)
  if (current !== revision)
    return
  summary.value = res?.success && res.data ? res.data : undefined
  pending.value = false
}
function toggleSummary() {
  expanded.value = !expanded.value
  if (expanded.value && !pending.value)
    void loadSummary(revision)
}
watch(() => props.refresh, loadUsage)
watch([teamId, () => user.value?.id], () => {
  expanded.value = false
  pending.value = false
  usage.value = undefined
  summary.value = undefined
  void loadUsage()
})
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
      <button type="button" class="library-quota" :aria-expanded="expanded" @click="toggleSummary" :title="t('存储空间')" :aria-label="t('存储空间')">
        <UIcon name="i-lucide-cloud" class="size-4" />
        <span v-if="usage?.limit_bytes">{{ formatAssetSize(usage.used_bytes) || '0 B' }} / {{ formatAssetSize(usage.limit_bytes) }}</span>
        <span v-else>{{ t('存储空间') }}</span>
        <span v-if="usage?.limit_bytes" class="library-quota__bar"><i :style="{width: fill + '%'}" /></span>
        <UIcon :name="expanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
      </button>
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
    <section v-if="expanded" class="library-storage" aria-live="polite">
      <p v-if="pending">{{ t('加载中…') }}</p>
      <template v-else-if="summary">
        <dl>
          <div v-if="summary.billable_bytes != null"><dt>{{ t('assets.library.billable') }}</dt><dd>{{ bytes(summary.billable_bytes) }}</dd></div>
          <div v-else><dt>{{ t('account.asset.legacy') }}</dt><dd>{{ bytes(summary.legacy_bytes) }}</dd></div>
          <div v-if="summary.project_bytes != null"><dt>{{ t('assets.library.processingBytes') }}</dt><dd>{{ bytes(summary.project_bytes) }}</dd></div>
          <div v-if="summary.auxiliary_bytes != null"><dt>{{ t('assets.library.auxiliaryBytes') }}</dt><dd>{{ bytes(summary.auxiliary_bytes) }}</dd></div>
          <div><dt>{{ t('account.asset.tracked') }}</dt><dd>{{ bytes(summary.tracked_bytes) }}</dd></div>
          <div><dt>{{ t('account.asset.trashed') }}</dt><dd>{{ bytes(summary.trash_bytes) }}</dd></div>
          <div><dt>{{ t('account.asset.protected') }}</dt><dd>{{ summary.protected_count }}</dd></div>
        </dl>
        <p>{{ t(summary.billable_bytes == null ? 'account.asset.capacityHint' : 'assets.library.capacityHint') }} {{ t('account.asset.unresolved', { n: summary.unresolved_count }) }}</p>
      </template>
      <p v-else>{{ t('account.asset.noSummary') }} <button type="button" class="underline" @click="loadSummary(revision)">{{ t('重试') }}</button></p>
    </section>
    <StudioSectionTabs v-if="!trash" :items="tabs" :label="t('资产')" />
  </header>
</template>

<style scoped>
.library-head, .library-title, .library-actions, .library-search, .library-bin, .library-return, .library-quota {
  display: flex;
  align-items: center;
  min-width: 0;
}
.library-head { justify-content: space-between; flex-wrap: wrap; gap: 16px; }
.library-title { gap: 20px; }
.library-title h1 { font-weight: 650; font-size: 25px; letter-spacing: -.04em; line-height: 36px; }
.library-storage { flex: 1 0 100%; padding: 14px 16px; border-radius: 10px; border: 1px solid var(--st-border); font-size: 12px; color: var(--st-text-soft); }
.library-storage dl { display: grid; grid-template-columns: repeat(auto-fit,minmax(144px,1fr)); gap: 12px; margin-bottom: 10px; }
.library-storage dd { color: var(--st-text); font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
.library-quota { cursor: pointer; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--st-text-soft); gap: 7px; white-space: nowrap; }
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
.library-head .section-tabs { flex: 1 0 100%; }
@media (max-width: 1160px) {
  .library-head .section-tabs { gap: 15px; }
  .library-head :deep(.section-tabs__item) { font-size: 14px; }
}
@media(max-width: 1060px) { .library-quota__bar { display: none; } }
@media(max-width: 900px) {
  .library-head { gap: 10px; }
  .library-title { justify-content: space-between; flex: 1 0 100%; }
  .library-title h1 { font-size: 22px; }
  .library-actions { width: 100%; gap: 7px; }
  .library-search { flex: 1; }
  .library-head :deep(.library-primary) { padding: 0 12px; }
}
@media (max-width: 460px) {
  .library-search { gap: 5px; padding-inline: 8px; font-size: 12px; }
}
</style>
