<script setup lang="ts">
import { VueFlow } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import type { Edge, Node, NodeMouseEvent, VueFlowStore } from '@vue-flow/core'
import '@vue-flow/core/dist/style.css'
import ShareCanvasNode from '~/components/share/ShareCanvasNode.vue'
import CanvasMediaPreview from '~/components/canvas/CanvasMediaPreview.vue'
import { canvasPublicMediaSize, canvasStageSize, type CanvasNodeData, type CanvasNodeKind } from '~/utils/canvas-node-kinds'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'
import type { WorkProcess } from '~/types/creative'
import ProcessNodePreview from '~/components/process/ProcessNodePreview.vue'
import { processDockSpace } from '~/utils/process-preview'
import { useEventListener } from '@vueuse/core'
import { canvasViewportAtFlowPoint, canvasWheelZoomDelta, clampCanvasZoom } from '~/utils/canvas-wheel-zoom'

/**
 * 分享页点媒体直接放大，创作过程单击查看生成详情，放大由节点工具按钮触发。
 * 画布分享页（/share/:token）与作品创作过程（/process/:id）共用。
 */
const props = defineProps<{
  graph: { nodes: any[], edges: any[] }
  process?: WorkProcess
  active?: boolean
  directoryClosed?: boolean
}>()
const emit = defineEmits<{ directory: [] }>()
const hoveredVideo = ref('')

const flow = shallowRef<VueFlowStore>()
const hideEdges = ref(false)
const processView = computed(() => Boolean(props.process))
const selected = defineModel<string>('selected', { default: '' })
const detail = computed(() => props.active && props.process?.nodes.find(n => n.id === selected.value && n.kind !== 'group'))
const minZoom = 0.03

// 普通滚动交给 Vue Flow 平移。组合键和触控板捏合按指针位置缩放，覆盖节点表面的 nowheel 区域。
function onWheel(event: WheelEvent) {
  const view = flow.value
  if (!props.process || !props.active || !view || document.fullscreenElement || !(event.ctrlKey || event.metaKey))
    return
  event.preventDefault()
  event.stopPropagation()
  const current = view.viewport.value
  const delta = canvasWheelZoomDelta(event, /Mac/.test(navigator.platform))
  const zoom = clampCanvasZoom(current.zoom * 2 ** delta, minZoom)
  const point = view.screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  void view.setViewport(canvasViewportAtFlowPoint(current, point, zoom))
}
useEventListener(() => flow.value?.vueFlowRef.value, 'wheel', onWheel, { capture: true, passive: false })

watch(() => props.active, (active) => {
  if (!active) {
    hoveredVideo.value = ''
    flow.value?.vueFlowRef.value?.querySelectorAll<HTMLMediaElement>('audio,video').forEach(el => el.pause())
  }
})

let focusRequest = 0
async function focusNode(id: string) {
  const view = flow.value
  const node = view?.findNode(id)
  if (!view || !node)
    return
  const request = ++focusRequest
  selected.value = ''
  // 预留节点名称、详情和底栏，避免竖视频定位后标题被顶栏裁掉。
  const reserved = (node.data.kind === 'video' ? 244 : 216) + processDockSpace + 42
  const available = view.dimensions.value.height - reserved
  const maxZoom = available >= 100 && node.type !== 'group'
    ? Math.min(1.25, available / Math.max(1, node.dimensions.height))
    : 1.25
  await view.fitView({ nodes: [id], padding: 0.18, maxZoom, duration: 240 })
  if (props.active && request === focusRequest && !selected.value && node.type !== 'group')
    selected.value = id
}
defineExpose({ focusNode })

const { preview: mediaPreview, open: openShareMedia, close: closeShareMedia } = useShareMediaPreview()
onBeforeUnmount(closeShareMedia)
useEventListener('keydown', (event) => {
  if (props.active && event.key === 'Escape' && !mediaPreview.value.open && !document.fullscreenElement
    && !(event.target as HTMLElement)?.closest('.process-directory')) {
    focusRequest++
    selected.value = ''
  }
}, { capture: true })

function nodeMediaSrc(data: CanvasNodeData, kind: 'image' | 'video' | 'audio') {
  const raw = (kind === 'image' && data.kind === 'director' ? data.previewUrl : data.content) || ''
  const value = String(raw).trim()
  return value && isMediaUrl(value) ? resolveMediaUrl(value) : ''
}

function onShareNodeClick(payload: NodeMouseEvent) {
  if (props.process) {
    if (payload.node.type === 'group')
      selected.value = ''
    return
  }
  const data = payload.node.data as CanvasNodeData | undefined
  if (!data)
    return
  const caption = String(data.talking?.script || data.prompt || '').trim()
  if (data.kind === 'audio') {
    openShareMedia('audio', nodeMediaSrc(data, 'audio'), caption)
    return
  }
  const el = payload.event.target as HTMLElement | null
  if (el?.closest('button, a, textarea, input, audio, video, .cnode-player, .cnode__preview'))
    return
  if (data.kind === 'image' || data.kind === 'panorama' || data.kind === 'director')
    openShareMedia('image', nodeMediaSrc(data, 'image'), caption)
}

const nodeTypes = { group: markRaw(ShareCanvasNode) }

function sizeOf(value: unknown) {
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''))
  return Number.isFinite(n) && n > 0 ? n : 0
}

const nodes = computed<Node[]>(() => {
  const list = (props.graph.nodes ?? []) as Array<Record<string, any>>
  return list.map((n) => {
    const kind = String(n.data?.kind || '') as CanvasNodeKind
    const stage = n.type === 'group' ? null : canvasStageSize(kind)
    const style = n.style && typeof n.style === 'object' ? n.style as Record<string, string | number> : {}
    const storedW = sizeOf(n.width) || sizeOf(style.width)
    const storedH = sizeOf(n.height) || sizeOf(style.height)
    const fitted = n.type === 'group' ? null : canvasPublicMediaSize(n.data, { w: storedW, h: storedH })
    const w = fitted?.w || storedW || stage?.w || 260
    const h = fitted?.h || storedH || stage?.h || 180
    return {
      id: String(n.id),
      type: n.type === 'group' ? 'group' : 'easytv',
      position: n.position ?? { x: 0, y: 0 },
      data: n.data ?? {},
      parentNode: n.parentNode,
      extent: n.extent,
      width: w,
      height: h,
      zIndex: typeof n.zIndex === 'number' ? n.zIndex : (n.type === 'group' ? 0 : 1),
      style: { ...style, width: `${w}px`, height: `${h}px` },
      class: processView.value ? 'nodrag' : 'nopan nodrag',
      draggable: false,
      selectable: false,
      connectable: false,
    }
  }) as Node[]
})

const edges = computed<Edge[]>(() => {
  if (hideEdges.value)
    return []
  const list = (props.graph.edges ?? []) as Array<Record<string, any>>
  return list.map(e => ({
    id: String(e.id ?? `${e.source}-${e.target}`),
    source: String(e.source),
    target: String(e.target),
    animated: false,
    selectable: false,
    style: processView.value
      ? { stroke: selected.value && [e.source, e.target].includes(selected.value) ? '#80b8ee' : 'var(--st-muted)', strokeWidth: 1.4, opacity: 0.55, vectorEffect: 'non-scaling-stroke' }
      : { stroke: '#c4c4c8', strokeWidth: 1 },
  }))
})
</script>

<template>
  <VueFlow
    :nodes="nodes"
    :edges="edges"
    :node-types="nodeTypes"
    :nodes-draggable="false"
    :nodes-connectable="false"
    :elements-selectable="false"
    :zoom-on-double-click="false"
    :zoom-on-scroll="!processView"
    :pan-on-scroll="processView"
    :zoom-on-pinch="true"
    :selection-key-code="processView ? null : 'Shift'"
    :pan-on-drag="true"
    :class="{ 'process-flow': processView }"
    no-pan-class-name="nopan"
    :min-zoom="processView ? minZoom : 0.2"
    :max-zoom="processView ? 8 : 2"
    fit-view-on-init
    :fit-view-options="processView ? { padding: 0.1, maxZoom: 1 } : { padding: 0.18 }"
    class="share-flow canvas-flow"
    @node-click="onShareNodeClick"
    @pane-click="focusRequest++; selected = ''"
    @init="flow = $event"
  >
    <template #node-easytv="nodeProps">
      <ShareCanvasNode
        v-bind="nodeProps"
        :process-view="processView"
        :inspected="selected === nodeProps.id"
        :preview-mode="!processView ? undefined : !active || mediaPreview.open ? 'off' : selected === nodeProps.id ? 'selected' : hoveredVideo === nodeProps.id ? 'hover' : 'off'"
        @hover-video="hoveredVideo = $event ? nodeProps.id : ''"
        @inspect="selected = nodeProps.id"
      />
    </template>
    <Background :gap="24" :size="1" />
    <ProcessDock
      v-if="processView" v-model:hide-edges="hideEdges" :active="active"
      :directory-closed="directoryClosed" @directory="emit('directory')"
    />
    <ProcessNodePreview v-if="process && detail" :key="detail.id" :node="detail" :graph="process" />
  </VueFlow>
  <CanvasMediaPreview
    :open="mediaPreview.open"
    :src="mediaPreview.src"
    :kind="mediaPreview.kind"
    :caption="mediaPreview.caption"
    @close="closeShareMedia"
  />
</template>
