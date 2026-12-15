<script setup lang="ts">
import { canvasNodeIcon, type CanvasNodeKind } from '~/utils/canvas-node-kinds'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'
import { videoCoverUrl } from '~/utils/canvas-video-frame'
import type { ProcessNode } from '~/utils/process-directory'

const props = defineProps<{ node: Pick<ProcessNode, 'kind' | 'content'>, large?: boolean }>()
const src = computed(() => {
  const { content, kind } = props.node
  if (!isMediaUrl(content))
    return ''
  const url = resolveMediaUrl(content)
  if (kind === 'video')
    return videoCoverUrl(url, '', 0.04, props.large ? 400 : 120)
  return ['image', 'panorama'].includes(kind) ? url : ''
})
const broken = ref(false)
watch(src, () => { broken.value = false })
</script>

<template>
  <span class="process-thumb" aria-hidden="true">
    <img v-if="src && !broken" :src="src" loading="lazy" draggable="false" alt="" @error="broken = true">
    <video v-else-if="large && node.kind === 'video' && isMediaUrl(node.content)" :src="resolveMediaUrl(node.content)" muted playsinline preload="metadata" />
    <UIcon v-if="!src || broken || node.kind === 'video'" :name="node.kind === 'group' ? 'i-lucide-folder' : canvasNodeIcon(node.kind as CanvasNodeKind)" />
  </span>
</template>
