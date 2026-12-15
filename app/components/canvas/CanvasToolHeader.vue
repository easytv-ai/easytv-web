<script setup lang="ts">
const { t } = useI18n()

defineProps<{
  titleId: string
  icon: string
  title: string
  subtitle?: string
  closeLabel?: string
  closeHint?: string
  searchHint?: string
}>()

const query = defineModel<string>('query', { default: '' })
defineEmits<{ close: [] }>()
</script>

<template>
  <header class="canvas-tool-head">
    <span class="canvas-tool-head__mark" aria-hidden="true"><UIcon :name="icon" class="size-5" /></span>
    <div class="canvas-tool-head__title">
      <h2 :id="titleId">{{ title }}</h2>
      <p v-if="subtitle">{{ subtitle }}</p>
    </div>
    <label v-if="searchHint" class="canvas-tool-head__search">
      <UIcon name="i-lucide-search" class="size-4" />
      <input v-model="query" type="search" :aria-label="searchHint" :placeholder="searchHint" @keydown.stop>
    </label>
    <button type="button" class="trash-modal__close" :aria-label="closeLabel || t('关闭')" :title="closeHint" @click="$emit('close')">
      <UIcon name="i-lucide-x" class="size-4" />
    </button>
  </header>
</template>

<style scoped>
.canvas-tool-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 18px 16px 22px;
  border-bottom: 1px solid var(--st-border);
  color: var(--st-text);
}

.canvas-tool-head__mark {
  flex: none;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background: var(--st-hover);
}

.canvas-tool-head__title {
  min-width: 0;
  flex: 1;
}

.canvas-tool-head h2 {
  font-size: 17px;
  font-weight: 650;
  line-height: 1.35;
  margin: 0;
}

.canvas-tool-head p {
  font-size: 12px;
  line-height: 1.55;
  color: var(--st-text-soft);
  margin: 4px 0 0;
}

.canvas-tool-head .trash-modal__close {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  flex: none;
}

.canvas-tool-head__search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  height: 36px;
  width: min(42%, 230px);
  background: var(--st-hover);
  border: 1px solid transparent;
  border-radius: 10px;
  color: var(--st-text-soft);
}

.canvas-tool-head__search:focus-within {
  border-color: var(--st-text-soft);
}

.canvas-tool-head__search input {
  flex: 1;
  min-width: 0;
  background: transparent;
  font-size: 13px;
  outline: none;
  color: var(--st-text);
}

@media (max-width: 540px) {
  .canvas-tool-head { flex-wrap: wrap; padding: 12px 14px; gap: 10px; }
  .canvas-tool-head__search { order: 1; width: 100%; }
  .canvas-tool-head__search input { font-size: 16px; }
}
</style>
