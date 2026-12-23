<script setup lang="ts">
import { useElementSize, useElementVisibility } from '@vueuse/core'
import { shotStats, type EditClip, type ShotStats } from '~/utils/canvas-timeline'
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{ clip: EditClip }>()
const emit = defineEmits<{ measured: [clip: EditClip, stats: ShotStats] }>()
const strip = ref<HTMLCanvasElement>()
const visible = useElementVisibility(strip)
const { width } = useElementSize(strip)
const count = computed(() => Math.max(1, Math.min(64, Math.round(width.value / 72))))

// Reuse the decoded strip. Cross-origin display-only media falls back to cut timing.
watch([visible, count, () => props.clip], ([shown, n, clip], _, onCleanup) => {
  if (!shown || !strip.value)
    return
  const canvas = strip.value
  const ctx = canvas.getContext('2d')
  if (!ctx)
    return
  const w = 144
  const h = 100
  let index = 0
  function draw(source: HTMLVideoElement | HTMLImageElement, sw: number, sh: number) {
    if (!ctx || !sw || !sh)
      return
    const scale = Math.max(w / sw, h / sh)
    if (!index) {
      canvas.width = w * n
      canvas.height = h
    }
    // Keep the whole strip populated while later frames decode.
    for (let i = index; i < (index ? index + 1 : n); i++)
      ctx.drawImage(source, (sw - w / scale) / 2, (sh - h / scale) / 2, w / scale, h / scale, w * i, 0, w, h)
    index++
    if (index === n || clip.kind === 'image') {
      const sample = document.createElement('canvas')
      sample.width = 8 * n
      sample.height = 8
      const small = sample.getContext('2d')
      if (!small) return
      small.drawImage(canvas, 0, 0, sample.width, 8)
      try {
        emit('measured', clip, shotStats(small.getImageData(0, 0, sample.width, 8).data, n))
      }
      catch { /* Cross-origin thumbnail. */ }
    }
  }
  const src = resolveMediaUrl(clip.url)
  if (clip.kind === 'image') {
    const img = new Image()
    img.onload = () => draw(img, img.naturalWidth, img.naturalHeight)
    img.src = src
    onCleanup(() => { img.onload = null })
    return
  }
  const player = document.createElement('video')
  player.muted = true
  player.playsInline = true
  function sample() {
    player.currentTime = clip.start + (index + 0.5) * (clip.end - clip.start) / n
  }
  function release() {
    player.onloadedmetadata = player.onseeked = player.onloadeddata = player.onerror = null
    player.removeAttribute('src')
    player.load()
  }
  // Wait for a decoded frame. Seeking at metadata time can leave the first cell transparent.
  player.onloadeddata = () => {
    player.onloadeddata = null
    sample()
  }
  player.onseeked = () => {
    if (!player.videoWidth || !player.videoHeight)
      return release()
    draw(player, player.videoWidth, player.videoHeight)
    if (index < n)
      sample()
    else
      release()
  }
  player.onerror = release
  const timer = window.setTimeout(() => { player.src = src }, 100)
  onCleanup(() => {
    window.clearTimeout(timer)
    release()
  })
})
</script>

<template>
  <canvas ref="strip" class="absolute inset-0 size-full pointer-events-none" aria-hidden="true" />
</template>
