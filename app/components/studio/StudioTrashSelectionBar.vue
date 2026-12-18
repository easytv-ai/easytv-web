<script setup lang="ts">
defineProps<{
  count: number
  allSelected: boolean
  selectAllTitle: string
  restoring: boolean
}>()
const emit = defineEmits<{
  toggleAll: []
  clear: []
  restore: []
}>()
const { t } = useI18n()
</script>

<template>
  <StudioSelectionBar
    :count="count" :all-selected="allSelected" :select-all-title="selectAllTitle"
    :disabled="restoring" @toggle-all="emit('toggleAll')" @clear="emit('clear')"
  >
    <button type="button" :disabled="restoring" @click="emit('restore')">
      <UIcon name="i-lucide-undo-2" class="selection-icon size-4" />
      {{ restoring ? t('恢复中…') : t('恢复') }}
    </button>
  </StudioSelectionBar>
</template>
