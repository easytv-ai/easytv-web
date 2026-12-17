<script setup lang="ts">
defineProps<{ src: string, alt: string }>()
const loaded = ref('')
const failed = ref('')
const emit = defineEmits<{ error: [] }>()
</script>

<template>
  <img
    v-if="failed !== src"
    :key="src"
    :src="src"
    :alt="alt"
    :class="{ 'cover-pending': loaded !== src }"
    loading="lazy"
    decoding="async"
    @load="loaded = src"
    @error="failed = src; emit('error')"
  >
  <UIcon v-else name="i-lucide-image-off" class="size-5" />
</template>

<style scoped>
.cover-pending { opacity: 0; }
</style>
