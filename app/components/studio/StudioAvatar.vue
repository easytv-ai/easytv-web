<script setup lang="ts">
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{
  src?: string
  name?: string
}>()

const url = computed(() => resolveMediaUrl(props.src))
const failed = ref(false)
watch(url, () => { failed.value = false })
const initial = computed(() => Array.from(props.name?.trim() || '?')[0])
</script>

<template>
  <img v-if="url && !failed" :key="url" :src="url" alt="" loading="lazy" decoding="async" @error="failed = true">
  <template v-else>{{ initial }}</template>
</template>

<style scoped>
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: inherit;
}
</style>
