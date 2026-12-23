<script setup lang="ts">
import type { Work } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { workPreviewUrl } from '~/utils/work-playback'

const props = defineProps<{ work: Work }>()
const coverFailed = ref(false)
const videoFailed = ref(false)
const preview = ref(false)
const poster = computed(() => !coverFailed.value && resolveMediaUrl(props.work.cover_url))
const previewUrl = computed(() => workPreviewUrl(props.work))
const video = useTemplateRef('video')

function start(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || !previewUrl.value || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return
  preview.value = true
  nextTick(() => {
    if (preview.value)
      void video.value?.play().catch(() => {})
  })
}

function stop() {
  preview.value = false
  if (video.value) {
    video.value.pause()
    video.value.currentTime = 0
  }
}

onDeactivated(stop)
watch(() => [props.work.cover_url, previewUrl.value], () => {
  stop()
  coverFailed.value = false
  videoFailed.value = false
})
</script>

<template>
  <span class="work-cover" aria-hidden="true" @pointerenter="start" @pointerleave="stop">
    <StudioCoverImage v-if="poster" :src="poster" alt="" @error="coverFailed = true" />
    <UIcon v-else name="i-lucide-clapperboard" class="size-6" />
    <video
      v-if="previewUrl && !videoFailed && (preview || !poster)"
      ref="video"
      :src="resolveMediaUrl(previewUrl)"
      :poster="poster || undefined"
      preload="metadata"
      muted loop playsinline
      @error="videoFailed = true"
    />
  </span>
</template>

<style scoped>
.work-cover {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--st-muted);
  background: var(--st-skel);
}
.work-cover :is(img, video) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
}
</style>
