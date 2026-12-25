<script setup lang="ts">
import type { Component } from 'vue'
import { loadVmdPreview } from '~/utils/v-md-preview'

defineOptions({ inheritAttrs: false })

const attrs = useAttrs()
const Preview = shallowRef<Component | null>(null)

onMounted(() => {
  void loadVmdPreview().then((comp) => {
    Preview.value = comp
  })
})
</script>

<template>
  <component :is="Preview" v-if="Preview" v-bind="attrs" />
  <div v-else :class="attrs.class" :style="attrs.style">{{ attrs.text }}</div>
</template>
