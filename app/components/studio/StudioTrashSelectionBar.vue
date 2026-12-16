<script setup lang="ts">
const props = defineProps<{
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
const pending = computed(() => props.restoring || props.purging)
</script>

<template>
  <StudioSelectionBar
    :count="count" :all-selected="allSelected" :select-all-title="selectAllTitle"
    :disabled="pending" @toggle-all="emit('toggleAll')" @clear="emit('clear')"
  >
    <button type="button" :disabled="pending" @click="emit('restore')">
      <UIcon name="i-lucide-undo-2" class="selection-icon size-4" />
      {{ restoring ? t('恢复中…') : t('恢复') }}
    </button>
    <button type="button" class="danger" :disabled="pending" @click="emit('purge')">
      <UIcon name="i-lucide-trash" class="selection-icon size-4" />
      {{ purging ? t('删除中…') : t('common.shared.purge') }}
    </button>
  </StudioSelectionBar>
</template>
