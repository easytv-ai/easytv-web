<script setup lang="ts">
import { useAssetCleanup } from '~/composables/useAssetCleanup'
import type { CleanupItem } from '~/api/asset'
import { formatAssetSize } from '~/utils/asset-format'
import StudioCleanupThumbnail from './StudioCleanupThumbnail.vue'

const emit = defineEmits<{ cleaned: [] }>()
const { t, locale } = useI18n()
const labels = computed(() => ({
  unassigned: t('assets.cleanup.unassigned'),
  archived: t('assets.cleanup.archived'),
  unused: t('assets.cleanup.unused'),
  unused_project: t('assets.cleanup.unused_project'),
}))
const {
  open, loading, saving, processed, cleanupBatchSize, failed, idleHint, counts, filters, chosen, matching,
  visible, limit, all, toggleAll, selected, bytes, review, preview, reset, check, submit,
} = useAssetCleanup(() => emit('cleaned'))
const items = computed(() => review.value ?? visible.value)
const date = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'short' }))
function sourceName(item: CleanupItem) {
  const project = item.origin_project_name || (item.project_id ? '#' + item.project_id : '')
  if (item.project_state === 'active') return [project, t('assets.lifecycle.active')].filter(Boolean).join(' · ')
  if (item.project_state === 'archived') return [project, t('assets.lifecycle.archived')].filter(Boolean).join(' · ')
  return t('assets.library.unassigned')
}
</script>

<template>
  <button type="button" class="cleanup-trigger" :title="t('assets.cleanup.title')" :aria-label="t('assets.cleanup.title')" :disabled="saving" @click="preview">
    <UIcon name="i-lucide-brush-cleaning" class="size-4" />
    <span>{{ t('assets.cleanup.title') }}</span>
  </button>
  <UModal
    :open="open" :dismissible="!saving" :close="!saving" :ui="{ content: 'max-w-lg' }"
    :title="t('assets.cleanup.title')" :description="t(review ? 'assets.removal.recordHint' : 'assets.cleanup.hint')"
    @update:open="!$event && !saving && reset()"
  >
    <template #body>
      <div v-if="loading" class="flex items-center justify-center gap-2 py-8 text-sm text-muted" role="status">
        <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />{{ t('assets.cleanup.scanning') }}
      </div>
      <p v-else-if="failed" role="alert" class="text-sm text-error">{{ t('assets.cleanup.failed') }}</p>
      <div v-else class="space-y-4 text-sm">
        <div v-if="!review" class="divide-y divide-default">
          <label v-for="{ key, count } in counts" :key="key" class="flex items-center gap-3 py-2.5" :class="count ? 'cursor-pointer' : 'text-muted'">
            <input v-model="filters" type="checkbox" :value="key" :disabled="!count" class="size-4 accent-current">
            <span class="flex-1">{{ labels[key] }}</span>
            <span class="tabular-nums text-muted">{{ t('assets.library.count', { n: count }) }}</span>
          </label>
          <p v-if="idleHint" class="pt-2 text-xs text-muted">{{ idleHint }}</p>
        </div>
        <div v-if="items.length">
          <p v-if="!review" class="mb-2 text-xs text-muted">{{ t('assets.cleanup.shown', { n: visible.length, total: matching.length }) }}</p>
          <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
            <strong class="font-medium">{{ t('已选择 {n} 项', { n: selected.length }) }} · {{ formatAssetSize(bytes) || '—' }}</strong>
            <UButton v-if="!review" variant="link" color="neutral" size="sm" @click="toggleAll">{{ t(all ? 'common.shared.deselectAll' : 'assets.cleanup.selectShown') }}</UButton>
          </div>
          <div :key="review ? 'review' : filters.join()" class="max-h-[min(34dvh,300px)] overflow-y-auto rounded-lg border border-default px-3">
            <label v-for="item in items" :key="item.id" class="flex items-center gap-2 py-2 sm:gap-3" :class="{ 'cursor-pointer': !review }">
              <input v-if="!review" v-model="chosen" type="checkbox" :value="item.id" class="size-4 shrink-0 accent-current">
              <StudioCleanupThumbnail :item="item" />
              <span class="min-w-0 flex-1">
                <span class="block truncate" :title="item.name">{{ item.name || t('未命名') }}</span>
                <span class="block break-words text-xs" :class="item.project_state === 'active' ? 'text-warning' : 'text-muted'">{{ sourceName(item) }}</span>
                <span class="block text-xs text-muted">
                  {{ t(['upload', 'import'].includes(item.source) ? 'assets.library.uploads' : 'common.shared.generationHistory') }}
                  <template v-if="item.created_at > 0"> · {{ date.format(item.created_at * 1000) }}</template>
                  · #{{ item.id }}
                </span>
              </span>
              <span class="shrink-0 text-xs tabular-nums text-muted">{{ formatAssetSize(item.size) || '—' }}</span>
            </label>
            <UButton v-if="!review && matching.length > limit" block color="neutral" variant="ghost" @click="() => { limit += 50 }">{{ t('assets.library.loadMore') }}</UButton>
          </div>
        </div>
        <p v-else-if="!counts.some(row => row.count)" role="status" class="text-muted">{{ t('assets.cleanup.empty') }}</p>
        <template v-if="review && review.length > cleanupBatchSize">
          <p v-if="!saving" class="text-xs text-muted">{{ t('assets.cleanup.batches', { n: cleanupBatchSize }) }}</p>
          <div v-else role="status" class="flex items-center gap-3 text-xs tabular-nums">
            <progress class="h-1.5 min-w-0 flex-1 accent-current" :value="processed" :max="review.length" aria-hidden="true" />
            {{ t('assets.cleanup.progress', { n: processed, total: review.length }) }}
          </div>
        </template>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-end gap-2">
        <UButton color="neutral" variant="outline" :disabled="saving" @click="review ? review = undefined : reset()">{{ t(review ? '上一步' : '取消') }}</UButton>
        <UButton v-if="failed" color="neutral" @click="preview">{{ t('assets.cleanup.retry') }}</UButton>
        <UButton v-else-if="review" color="error" :loading="saving" @click="submit">{{ t('assets.cleanup.confirm', { n: review.length }) }}</UButton>
        <UButton v-else color="neutral" :disabled="!selected.length" @click="check">{{ t('assets.cleanup.review') }}</UButton>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.cleanup-trigger {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  height: 38px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--st-chip-border);
  font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; color: var(--st-text-soft);
}
.cleanup-trigger:hover { background: var(--st-hover); color: var(--st-text); }
@media (max-width: 640px) {
  .cleanup-trigger { width: 38px; padding: 0; }
  .cleanup-trigger span:not(.size-4) { display: none; }
}
</style>
