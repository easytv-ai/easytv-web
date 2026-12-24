<script setup lang="ts">
import { useElementSize, useElementVisibility } from '@vueuse/core'
import { shotStats, type EditClip, type ShotStats } from '~/utils/canvas-timeline'
import { TIMELINE_KEY } from '~/composables/useCanvasTimeline'
import { FRAME_WIDTH, FRAME_HEIGHT } from '~/utils/canvas-timeline-frames'
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{ clip: EditClip, nodeFraction?: number }>()
const emit = defineEmits<{ measured: [clip: EditClip, stats: ShotStats], ready: [clip: EditClip] }>()
const strip = ref<HTMLCanvasElement>()
const visible = useElementVisibility(strip)
const { width } = useElementSize(strip)
const count = computed(() => width.value ? Math.max(1, Math.min(64, Math.round(width.value / 72))) : 0)

const { frames } = inject(TIMELINE_KEY)!
let measured: ShotStats | undefined

watch([() => visible.value, count, () => props.clip.kind, () => props.clip.url, () => props.clip.start, () => props.clip.end], ([shown, n], _, onCleanup) => {
  measured = undefined
  const canvas = strip.value
  if (!shown || !canvas || !n) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  canvas.width = FRAME_WIDTH * n
  canvas.height = FRAME_HEIGHT
  const painted: HTMLCanvasElement[] = []
  const src = resolveMediaUrl(props.clip.url)
  const stop = frames.subscribe(src, props.clip, n, (cells) => {
    if (!painted.length) emit('ready', props.clip)
    // The dock is wider than the node. Cover gaps with the nearest frame from this
    // cut while sampling the missing positions. Only measure the finished strip.
    let left = -1
    let right = cells.findIndex(Boolean)
    for (let i = 0; i < n; i++) {
      if (cells[i]) {
        left = i
        right = i + 1
        while (right < cells.length && !cells[right]) right++
      }
      const nearest = left < 0 || (right < cells.length && right - i < i - left) ? right : left
      const image = cells[props.nodeFraction && props.clip.kind === 'video' ? i : nearest]?.image
      if (!image || painted[i] === image) continue
      const scale = Math.max(FRAME_WIDTH / image.width, FRAME_HEIGHT / image.height)
      const w = FRAME_WIDTH / scale
      const h = FRAME_HEIGHT / scale
      ctx.drawImage(image, (image.width - w) / 2, (image.height - h) / 2, w, h, i * FRAME_WIDTH, 0, FRAME_WIDTH, FRAME_HEIGHT)
      painted[i] = image
    }
    if (cells.includes(undefined)) return
    painted.length = 0
    const sample = document.createElement('canvas')
    sample.width = 8 * n
    sample.height = 8
    const small = sample.getContext('2d')
    if (!small) return
    small.drawImage(canvas, 0, 0, sample.width, 8)
    try {
      measured = shotStats(small.getImageData(0, 0, sample.width, 8).data, n)
      emit('measured', props.clip, measured)
    }
    catch { /* Cross-origin thumbnails are display-only. */ }
  })
  if (stop) onCleanup(stop)
  // Queue the wider dock behind the visible node, using its existing decoder.
  if (props.nodeFraction && props.clip.kind === 'video') {
    const dockCount = Math.ceil(Math.min(32, window.innerWidth / 72) * props.nodeFraction)
    if (dockCount > n) {
      const cancel = frames.subscribe(src, props.clip, dockCount, () => {})
      if (cancel) onCleanup(cancel)
    }
  }
})

// A volume or marker edit replaces the clip object used as the parent's WeakMap key.
watch(() => props.clip, () => {
  if (measured) emit('measured', props.clip, measured)
})
</script>

<template>
  <canvas ref="strip" class="absolute inset-0 size-full pointer-events-none" aria-hidden="true" />
</template>
