<script setup lang="ts">
defineProps<{
  placeholder: string
}>()
const keyword = defineModel<string>({ required: true })
const { libraryTabs } = useStudioNav()
const { t } = useI18n()
const { teamId } = useWorkspace()
const tabs = computed(() => libraryTabs.map(tab => tab.label === 'assets.library.personal' && teamId.value
  ? { ...tab, label: 'assets.library.team' }
  : tab))
</script>

<template>
  <header class="library-head">
    <div class="library-title">
      <h1>{{ t('资产') }}</h1>
    </div>
    <div class="library-actions">
      <label class="library-search">
        <UIcon name="i-lucide-search" class="size-4" />
        <input v-model="keyword" :placeholder="placeholder" :aria-label="placeholder" type="search" autocomplete="off">
      </label>
      <slot />
    </div>
    <StudioSectionTabs :items="tabs" :label="t('资产')" />
  </header>
</template>

<style scoped>
.library-head, .library-title, .library-actions, .library-search {
  display: flex;
  align-items: center;
  min-width: 0;
}
.library-head { justify-content: space-between; flex-wrap: wrap; gap: 16px; }
.library-title { gap: 20px; }
.library-title h1 { font-weight: 650; font-size: 25px; letter-spacing: -.04em; line-height: 36px; }
.library-actions { gap: 9px; }
.library-search {
  border: 1px solid var(--st-chip-border); background: var(--st-chip-bg); border-radius: 10px;
  height: 38px; gap: 8px; padding: 0 12px; font-size: 13px; color: var(--st-text-soft);
  width: clamp(215px, 21vw, 300px);
}
.library-search input { min-width: 0; flex: 1; background: transparent; outline: none; color: var(--st-text); }
.library-search input::placeholder { color: var(--st-muted); }
.library-search:focus-within { border-color: var(--st-text-soft); }
.library-head :deep(.library-primary) {
  display: inline-flex; align-items: center; gap: 7px; height: 38px; border-radius: 10px; padding: 0 16px;
  font-size: 13px; background: var(--st-on); color: var(--st-on-text); font-weight: 600; cursor: pointer; white-space: nowrap;
}
.library-head :deep(.library-primary:hover) { opacity: .85; }
.library-head :deep(.library-primary:disabled) { opacity: .6; cursor: not-allowed; }
.library-head :deep(.library-primary[aria-busy="true"]) { cursor: wait; }
.library-head .section-tabs { flex: 1 0 100%; }
@media (max-width: 1160px) {
  .library-head .section-tabs { gap: 15px; }
  .library-head :deep(.section-tabs__item) { font-size: 14px; }
}
@media(max-width: 900px) {
  .library-head { gap: 10px; }
  .library-title { justify-content: space-between; flex: 1 0 100%; }
  .library-title h1 { font-size: 22px; }
  .library-actions { width: 100%; gap: 7px; flex-wrap: wrap; }
  .library-search { flex: 1 1 190px; }
  .library-head :deep(.library-primary) { padding: 0 12px; }
}
@media (max-width: 520px) {
  .library-search { flex-basis: 100%; }
  .library-head :deep(.library-primary) { height: auto; min-height: 38px; white-space: normal; }
}
</style>
