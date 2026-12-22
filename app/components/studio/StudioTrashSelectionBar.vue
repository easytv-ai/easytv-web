<script setup lang="ts">
defineProps<{
  count: number
  allSelected: boolean
  selectAllTitle: string
  restoring: boolean
  purging: boolean
}>()
const emit = defineEmits<{
  toggleAll: []
  clear: []
  restore: []
  purge: []
}>()
const { t } = useI18n()
</script>

<template>
  <StudioSelectionBar
    :count="count" :all-selected="allSelected" :select-all-title="selectAllTitle"
    :disabled="restoring || purging" @toggle-all="emit('toggleAll')" @clear="emit('clear')"
  >
    <button type="button" :disabled="restoring || purging" @click="emit('restore')">
      <UIcon name="i-lucide-undo-2" class="selection-icon size-4" />
      {{ restoring ? t('恢复中…') : t('恢复') }}
    </button>
    <button type="button" class="danger" :disabled="restoring || purging" @click="emit('purge')">
      <UIcon name="i-lucide-trash-2" class="selection-icon size-4" />
      {{ purging ? t('common.shared.loading') : t('common.shared.purge') }}
    </button>
  </StudioSelectionBar>
</template>
