<script setup lang="ts">
defineProps<{
  count: number
  allSelected: boolean
  selectAllTitle: string
  disabled?: boolean
}>()
const emit = defineEmits<{
  toggleAll: []
  clear: []
}>()
const { t } = useI18n()
</script>

<template>
  <div v-if="count" class="selection-anchor">
    <div class="selection-bar">
      <button
        type="button" :disabled="disabled" :aria-pressed="allSelected"
        :title="allSelected ? t('common.shared.deselectAll') : selectAllTitle"
        @click="emit('toggleAll')"
      >
        <UIcon :name="allSelected ? 'i-lucide-square-check' : 'i-lucide-square-minus'" class="size-4" />
        <span aria-live="polite">{{ t('已选择 {n} 项', { n: count }) }}</span>
      </button>
      <span class="selection-line" />
      <slot />
      <span class="selection-line" />
      <button type="button" :disabled="disabled" :aria-label="t('取消')" :title="t('取消')" @click="emit('clear')">
        <UIcon name="i-lucide-x" class="size-4" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.selection-anchor {
  position: sticky; bottom: max(22px, env(safe-area-inset-bottom)); z-index: 20;
  display: flex; justify-content: center; margin: 28px auto 0; pointer-events: none;
  container: selection / inline-size;
}
.selection-bar {
  display: flex; align-items: center; flex-wrap: wrap; justify-content: center; min-width: 0; gap: 3px; padding: 7px;
  border-radius: 15px; border: 1px solid var(--st-float-border); background: var(--st-float);
  box-shadow: var(--st-shadow); backdrop-filter: blur(16px); pointer-events: auto;
}
.selection-line { height: 16px; width: 1px; background: var(--st-border); margin: 0 4px; }
.selection-bar :deep(button) {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px;
  border-radius: 9px; padding: 0 10px; font-size: 13px; font-weight: 500; white-space: nowrap;
  cursor: pointer; color: var(--st-text); transition: color .16s, background .16s;
}
.selection-bar :deep(button:hover:not(:disabled)) { background: var(--st-hover); }
.selection-bar :deep(button:focus-visible) { outline: 2px solid var(--st-text-soft); outline-offset: 1px; }
.selection-bar :deep(button:disabled) { opacity: .5; cursor: wait; }
.selection-bar :deep(button.danger) { color: #dc2626; }
html.dark .selection-bar :deep(button.danger) { color: #f87171; }
.selection-bar :deep(button.remove:hover:not(:disabled)) { color: #e74c51; background: #e74c5114; }
.selection-bar :deep(button.danger:hover:not(:disabled)) { background: #e74c5114; }
@media (prefers-reduced-motion: no-preference) {
  .selection-bar { animation: selection-enter .16s ease-out; }
  @keyframes selection-enter {
    from { opacity: 0; transform: translateY(6px); }
  }
}
@container selection (max-width: 610px) {
  .selection-line, .selection-bar :deep(.selection-text) { display: none; }
  .selection-bar { gap: 1px; padding: 5px; }
  .selection-bar :deep(button) { padding: 0 9px; font-size: 12px; gap: 5px; }
}
@container selection (max-width: 510px) {
  .selection-bar :deep(button) { height: 38px; }
}
@container selection (max-width: 340px) {
  .selection-bar :deep(button) { padding-inline: 7px; }
  .selection-bar :deep(.selection-icon) { display: none; }
}
@media (max-width: 510px) {
  .selection-anchor { bottom: max(12px, env(safe-area-inset-bottom)); }
}
</style>
