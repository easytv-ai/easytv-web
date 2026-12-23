<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import { ALL_TAG } from './work-feed-view'

const { t } = useI18n()
const props = defineProps<{ tags: string[] }>()
const activeTag = defineModel<string>({ required: true })
const modes = useTemplateRef('modes')

function revealCategory() {
  const strip = modes.value
  const active = strip?.querySelector<HTMLElement>('[aria-pressed=true]')
  if (!strip || !active || strip.scrollWidth <= strip.clientWidth)
    return
  // 已经可见的按钮留在手指下，只补齐被左右边缘截断的部分。
  const left = active.offsetLeft
  const right = left + active.offsetWidth
  if (left < strip.scrollLeft)
    strip.scrollLeft = left
  else if (right > strip.scrollLeft + strip.clientWidth)
    strip.scrollLeft = right - strip.clientWidth
}
useResizeObserver(modes, revealCategory)
watch([activeTag, () => props.tags], revealCategory, { flush: 'post' })
</script>

<template>
  <div ref="modes" class="home-tabs show-tags show-tags--filters" :aria-label="t('分类')" role="group">
    <button
      v-for="tag in tags"
      :key="tag"
      type="button"
      :class="{ 'is-on': activeTag === tag }"
      :aria-pressed="activeTag === tag"
      @click="activeTag = tag"
    >
      {{ tag === ALL_TAG ? t('home.recommended') : t(tag) }}
    </button>
  </div>
</template>

<style scoped>
.home-tabs {
  position: relative;
}
</style>
