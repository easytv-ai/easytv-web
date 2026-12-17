<script setup lang="ts">
defineProps<{ label: string }>()
const keyword = defineModel<string>({ required: true })
const input = useTemplateRef('input')
const { t } = useI18n()

function clear() {
  keyword.value = ''
  input.value?.focus()
}
</script>

<template>
  <div class="projects-search">
    <UIcon name="i-lucide-search" class="size-4 shrink-0" />
    <input ref="input" v-model="keyword" type="search" autocomplete="off" :aria-label="label" :placeholder="label">
    <button v-if="keyword" type="button" :aria-label="t('canvas.chat.picker.clearSearch')" @click="clear">
      <UIcon name="i-lucide-x" class="size-4" />
    </button>
  </div>
</template>

<style scoped>
button {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  margin-right: -8px;
  border-radius: var(--ea-radius-md);
  cursor: pointer;
}
button:hover { color: var(--st-text); background: var(--st-hover); }
</style>
