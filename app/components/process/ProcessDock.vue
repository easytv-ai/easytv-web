<script setup lang="ts">
import { useVueFlow } from '@vue-flow/core'
import { onClickOutside, useEventListener } from '@vueuse/core'
import { canvasMinimapBox, canvasViewRect } from '~/utils/canvas-viewport'
import type { CanvasFlowNode } from '~/utils/canvas-group'

const props = defineProps<{ active?: boolean, directoryClosed?: boolean }>()
const emit = defineEmits<{ directory: [] }>()
const { t } = useI18n()
const hideEdges = defineModel<boolean>('hideEdges', { required: true })
const { viewport, dimensions, getNodes, fitView, setCenter, setViewport, zoomIn, zoomOut, zoomTo } = useVueFlow()
const showMap = ref(false)
const zoomMenu = ref(false)
const zoomDraft = ref('')
const dock = ref<ComponentPublicInstance>()
const zoomCmd = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'
const { preview } = useShareMediaPreview()
const zoomPct = computed(() => Math.round(viewport.value.zoom * 100))
const rect = computed(() => canvasViewRect(viewport.value, dimensions.value))
const mapNodes = computed<CanvasFlowNode[]>(() => showMap.value
  ? getNodes.value.map(n => ({
      id: n.id, position: n.position, data: n.data,
      width: n.dimensions.width, height: n.dimensions.height,
    }))
  : [])
const mini = computed(() => canvasMinimapBox(mapNodes.value.map(n => ({
  ...n.position, w: n.width || 0, h: n.height || 0,
})), rect.value))

// 侧栏伸缩或屏幕旋转时，保留正在查看的画布中心。故事板隐藏画布时忽略零尺寸。
let lastSize: { width: number, height: number } | undefined
watch(() => [dimensions.value.width, dimensions.value.height] as const, ([width, height]) => {
  if (!width || !height)
    return
  if (lastSize && (lastSize.width !== width || lastSize.height !== height)) {
    const { x, y, zoom } = viewport.value
    void setViewport({ x: x + (width - lastSize.width) / 2, y: y + (height - lastSize.height) / 2, zoom })
  }
  lastSize = { width, height }
}, { immediate: true })

// 仅点到工具条以外时提交手动输入，菜单内的预设按钮自行处理缩放。
onClickOutside(dock, () => {
  if (zoomMenu.value && zoomDraft.value !== String(zoomPct.value))
    applyZoom(Number(zoomDraft.value))
  zoomMenu.value = false
})

function toggleZoom() {
  zoomDraft.value = String(zoomPct.value)
  zoomMenu.value = !zoomMenu.value
}

function applyZoom(percent: number) {
  zoomMenu.value = false
  if (Number.isFinite(percent) && percent > 0)
    void zoomTo(percent / 100)
}

function changeZoom(action: 'in' | 'out' | 'fit') {
  zoomMenu.value = false
  if (action === 'fit')
    void fitView({ padding: 0.1, maxZoom: 1, duration: 200 })
  else
    void (action === 'in' ? zoomIn : zoomOut)({ duration: 120 })
}

useEventListener('keydown', (event) => {
  if (!props.active || preview.value.open || document.fullscreenElement)
    return
  if (event.key === 'Escape')
    zoomMenu.value = false
  if ((event.target as HTMLElement)?.closest('input,textarea,select,[contenteditable],.process-preview__body,.process-directory,video,audio'))
    return
  const mod = event.ctrlKey || event.metaKey
  if (!event.altKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    const { x, y, zoom } = viewport.value
    const step = mod ? 64 : 16
    const dx = event.key === 'ArrowLeft' ? step : event.key === 'ArrowRight' ? -step : 0
    const dy = event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0
    event.preventDefault()
    void setViewport({ x: x + dx, y: y + dy, zoom })
    return
  }
  if (!mod)
    return
  const action = event.key === '0' ? 'fit' : event.key === '-' ? 'out' : ['+', '='].includes(event.key) ? 'in' : null
  if (action) {
    event.preventDefault()
    changeZoom(action)
  }
})

function panMap(event: PointerEvent) {
  const el = event.currentTarget as HTMLElement
  const matrix = el.querySelector('svg')?.getScreenCTM()?.inverse()
  if (!matrix)
    return
  const move = (e: PointerEvent) => {
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix)
    void setCenter(point.x, point.y, { zoom: viewport.value.zoom })
  }
  el.setPointerCapture(event.pointerId)
  move(event)
  el.addEventListener('pointermove', move)
  el.addEventListener('lostpointercapture', () => el.removeEventListener('pointermove', move), { once: true })
}
</script>

<template>
  <CanvasDock
    ref="dock"
    class="nopan nowheel process-dock"
    viewer
    :nodes="mapNodes"
    :mini="mini"
    :view-rect="rect"
    :show-minimap="showMap"
    :hide-edges="hideEdges"
    :zoom-menu="zoomMenu"
    :zoom-pct="zoomPct"
    :zoom-cmd="zoomCmd"
    v-model:zoom-draft="zoomDraft"
    @toggle-minimap="showMap = !showMap"
    @toggle-edges="hideEdges = !hideEdges"
    @toggle-zoom="toggleZoom"
    @zoom-in="changeZoom('in')"
    @zoom-out="changeZoom('out')"
    @fit="changeZoom('fit')"
    @apply-zoom="applyZoom"
    @apply-zoom-draft="applyZoom(Number(zoomDraft))"
    @minimap-pointer="panMap"
  >
    <template #leading>
      <button v-if="directoryClosed" type="button" class="process-directory-toggle" @click="emit('directory')">
        <UIcon name="i-lucide-panel-left" />{{ t('资产管理') }}
      </button>
    </template>
  </CanvasDock>
</template>

<style>
.process-dock .canvas-dock__bar { overflow: visible; }
.process-dock .canvas-dock__group .process-directory-toggle { width: auto; padding: 0 8px; gap: 4px; font-size: 12px; }
</style>
