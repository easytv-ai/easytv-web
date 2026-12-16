<script setup lang="ts">
type Choice = { label: string, value: string | number }

const props = defineProps<{
  items: Choice[]
  label: string
  icon?: string
  compact?: boolean
  disabled?: boolean
  searchable?: boolean
}>()
const model = defineModel<string | number>({ required: true })
const { t } = useI18n()
// 选项对象保留「全部」的空字符串和「新建画布」的 0，避免被识别成未选择。
const selected = computed(() => props.items.find(item => item.value === model.value))
function choose(item: Choice | null | undefined) {
  if (item)
    model.value = item.value
}
</script>

<template>
  <USelectMenu
    :model-value="selected" :items="items" by="value" :aria-label="label" :disabled="disabled"
    :icon="icon" trailing-icon="i-lucide-chevron-down"
    :variant="compact ? 'none' : 'outline'" :size="compact ? 'sm' : 'md'"
    :search-input="searchable ? { placeholder: label, icon: 'i-lucide-search', autocomplete: 'off' } : false"
    :content="{ align: compact ? 'end' : 'start', sideOffset: 6, collisionPadding: 12 }"
    :ui="{
      base: compact ? 'subject-select-filter' : 'w-full min-w-0',
      content: 'subject-select-popup',
      group: 'p-1.5',
      item: 'cursor-pointer rounded-lg px-2.5 py-2 text-[13px]',
      itemLabel: 'whitespace-normal wrap-anywhere',
      viewport: 'overscroll-contain',
      leadingIcon: 'size-4 text-current',
      trailingIcon: 'size-3.5 text-current transition-transform group-data-[state=open]:rotate-180',
    }"
    @update:model-value="choose"
  >
    <template #empty>{{ t('common.shared.noMatch') }}</template>
  </USelectMenu>
</template>

<style>
.subject-select-filter[data-slot="base"] {
  max-width: 180px; min-height: 34px; color: var(--st-text-soft); font-size: 13px;
  border-radius: var(--ea-radius-md); cursor: pointer;
}
.subject-select-filter:is(:hover,[data-state=open],.filtered) { background: var(--st-hover); color: var(--st-text); }
.subject-select-popup[data-slot="content"] {
  z-index: 420; min-width: min(178px, calc(100vw - 24px));
  max-width: calc(100vw - 24px); max-height: min(340px, var(--reka-combobox-content-available-height, 60dvh));
  border-radius: 13px; border: 1px solid var(--st-chip-border);
  background: var(--st-pop, var(--ui-bg)); color: var(--st-text, var(--ui-text)); box-shadow: var(--st-shadow);
}
.subject-select-popup [data-slot="item"]:is([data-highlighted],[aria-selected="true"]) { background: var(--st-hover); color: var(--st-text); }
.subject-select-popup [aria-selected="true"] { font-weight: 600; }
.subject-select-popup [data-slot="item"]::before { display: none; }
</style>
