<script setup lang="ts">
import { drawCaption, type EditLayer } from '~/utils/canvas-timeline'
import { renderScore } from '~/utils/canvas-agent-score'
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{ layer: EditLayer, time: number, playing: boolean, muted: boolean }>()
const media = ref<HTMLMediaElement>()
const canvas = ref<HTMLCanvasElement>()
const url = ref('')

watchEffect((cleanup) => {
  const layer = props.layer
  if (layer.kind === 'caption') {
    if (canvas.value)
      drawCaption(canvas.value, layer)
    return
  }
  if (layer.kind === 'overlay')
    url.value = resolveMediaUrl(layer.clip.url)
  else if ('url' in layer.source)
    url.value = resolveMediaUrl(layer.source.url)
  else {
    const wav = renderScore(layer.source.lengths, layer.source.mood)
    if (wav) {
      const src = URL.createObjectURL(wav)
      url.value = src
      cleanup(() => URL.revokeObjectURL(src))
    }
  }
})

function sync() {
  const el = media.value
  const layer = props.layer
  if (!el || layer.kind === 'caption')
    return
  const elapsed = props.time - layer.at
  const running = props.playing && elapsed >= 0 && elapsed < layer.length && !layer.disabled
  if (!running && !el.paused)
    el.pause()
  if (elapsed < 0 || elapsed >= layer.length || el.readyState < 1)
    return
  const expected = elapsed + (layer.kind === 'overlay' ? layer.clip.start : layer.start ?? 0)
  if (Math.abs(el.currentTime - expected) > (running && !el.paused ? 0.16 : 0.015))
    el.currentTime = expected
  el.volume = Math.max(0, Math.min(1, layer.volume))
  if (running && el.paused && !el.ended)
    void el.play().catch(() => {})
}
watchEffect(sync, { flush: 'post' })
onBeforeUnmount(() => media.value?.pause())
</script>

<template>
  <div
    v-show="!layer.disabled && time >= layer.at && time < layer.at + layer.length"
    class="edit-layer"
    :style="layer.kind === 'overlay' ? {
      width: layer.size * 100 + '%', height: layer.size * 100 + '%',
      left: layer.x * (1 - layer.size) * 100 + '%', top: layer.y * (1 - layer.size) * 100 + '%',
    } : undefined"
  >
    <canvas v-if="layer.kind === 'caption'" ref="canvas" :style="{ bottom: layer.title ? '40.83333%' : '0' }" />
    <audio v-else-if="layer.kind === 'sound'" ref="media" :src="url" :muted="muted" preload="metadata" @loadedmetadata="sync" />
    <img v-else-if="layer.clip.kind === 'image'" :src="url" alt="">
    <video v-else ref="media" :src="url" :muted="muted" playsinline preload="metadata" @loadedmetadata="sync" />
  </div>
</template>

<style scoped>
.edit-layer { position: absolute; inset: 0; pointer-events: none; }
.edit-layer:has(canvas) { z-index: 2; }
.edit-layer canvas { position: absolute; bottom: 0; left: 0; width: 100%; }
.edit-layer video, .edit-layer img { width: 100%; height: 100%; object-fit: contain; background: black; }
</style>
