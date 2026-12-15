<script setup lang="ts">
import { useVueFlow } from '@vue-flow/core'
import type { WorkProcess } from '~/types/creative'
import type { ProcessNode } from '~/utils/process-directory'
import { processDockSpace, processPreviewPosition } from '~/utils/process-preview'
import ProcessPrompt from './ProcessPrompt.vue'

const props = defineProps<{ node: ProcessNode, graph: WorkProcess }>()
const { viewport, dimensions, findNode, setViewport } = useVueFlow()
const video = computed(() => props.node.kind === 'video')

// 卡片在 Vue Flow 变换层外，随节点移动但不随缩放改变字号。
const cardHeight = computed(() => Math.max(0, Math.min(video.value ? 244 : 216, dimensions.value.height - processDockSpace - 8)))
const bounds = computed(() => {
  const target = findNode(props.node.id)
  if (!target)
    return
  const { zoom, x, y } = viewport.value
  return {
    x: x + target.position.x * zoom,
    y: y + target.position.y * zoom,
    width: target.dimensions.width * zoom,
    height: target.dimensions.height * zoom,
  }
})
// 首次选中时给卡片留出下方空间，之后用户平移、缩放时不再干预视口。
onMounted(() => {
  const rect = bounds.value
  if (!rect)
    return
  const area = dimensions.value
  const overflow = rect.y + rect.height + 3 + cardHeight.value + processDockSpace - area.height
  if (overflow > 0 && rect.y - overflow >= 8)
    void setViewport({ ...viewport.value, y: viewport.value.y - overflow })
})
const position = computed(() => {
  const rect = bounds.value
  if (!rect)
    return
  const area = dimensions.value
  if (rect.x + rect.width < 0 || rect.y + rect.height < 0 || rect.x > area.width || rect.y > area.height)
    return
  const height = cardHeight.value
  return { ...processPreviewPosition(rect, area, height), height: height + 'px' }
})
</script>

<template>
  <ProcessPrompt
    v-if="position" class="process-preview-floating nopan nodrag nowheel" :style="position"
    :graph="graph" :node="node"
    @pointerdown.stop @click.stop @dblclick.stop @wheel.stop
  />
</template>

<style>
.process-workspace .cnode.is-inspected .cnode__stage { outline: 2px solid #90bff2; }
.process-workspace .share-flow .cnode.is-stage .cnode-player__tools { opacity: 0; pointer-events: none; }
.process-workspace .share-flow .cnode:is(:hover, :focus-within) .cnode-player__tools { opacity: 1; pointer-events: auto; }
.process-preview-floating { position: absolute; z-index: 8; }
</style>
