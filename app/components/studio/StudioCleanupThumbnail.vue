<script setup lang="ts">
import { useElementVisibility } from '@vueuse/core'
import type { CleanupItem } from '~/api/asset'
import { resolveMediaUrl } from '~/utils/media'
import StudioCoverImage from './StudioCoverImage.vue'

const props = defineProps<{ item: CleanupItem }>()
const coverFailed = ref(false)
const videoFailed = ref(false)
const cover = computed(() => {
  if (coverFailed.value) return ''
  if (props.item.type === 'image') return resolveMediaUrl(props.item.url)
  if (props.item.type === 'video') return resolveMediaUrl(props.item.cover_url)
  return ''
})
// 仅在无可用封面的视频进入视口时读取画面。
const video = useTemplateRef('video')
const visible = useElementVisibility(video)
const clip = computed(() => props.item.type === 'video' && !videoFailed.value && resolveMediaUrl(props.item.url))
const fallback = {
  image: 'i-lucide-image-off', video: 'i-lucide-video-off', audio: 'i-lucide-audio-lines',
  text: 'i-lucide-file-text', other: 'i-lucide-file',
}
</script>

<template>
  <span
    aria-hidden="true"
    class="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted sm:h-16 sm:w-20"
  >
    <StudioCoverImage v-if="cover" :src="cover" alt="" class="size-full object-contain" @error="coverFailed = true" />
    <video
      v-else-if="clip"
      ref="video" :src="visible ? clip + '#t=0.001' : undefined"
      class="pointer-events-none size-full object-contain" preload="metadata" muted playsinline
      @error="videoFailed = true"
    />
    <UIcon v-else :name="fallback[item.type]" class="size-5" />
    <span v-if="item.type === 'video' && (cover || clip)" class="absolute right-1 bottom-1 grid size-4 place-items-center rounded-full bg-black/65 text-white">
      <UIcon name="i-lucide-play" class="size-2.5" />
    </span>
  </span>
</template>
