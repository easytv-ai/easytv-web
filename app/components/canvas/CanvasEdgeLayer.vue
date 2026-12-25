<script setup lang="ts">
import { useVueFlow } from '@vue-flow/core'
import { useTimeoutFn } from '@vueuse/core'
import { CANVAS_WHEEL_IDLE_MS } from '~/utils/canvas-wheel-zoom'
import { absPosition, nodeSize, type CanvasFlowNode } from '~/utils/canvas-group'
import {
  bindCanvasEdgeDrawer,
  canvasEdgeCamera as editorCamera,
  canvasEdgeFrame,
  canReuseEdgeFrame,
  publishCanvasEdgeCamera,
  type CanvasEdgeCamera,
} from '~/utils/canvas-edge-camera'
import {
  CANVAS_EDGE_THICKNESS,
  CANVAS_EDGE_FLOW_CELLS,
  CANVAS_EDGE_FLOW_CELL_ALPHAS,
  CANVAS_EDGE_FLOW_CELL_SCALE,
  canvasEdgeLineColors,
  CANVAS_EDGE_FLOW_COUNT,
  CANVAS_EDGE_FLOW_LAYERS,
  CANVAS_EDGE_FLOW_PERIOD,
  canvasEdgeFlowDash,
} from '~/utils/canvas-edge-flow'
import {
  buildCanvasEdgeGeoms,
  canvasEdgeCubicPoint,
  canvasEdgeInView,
  canvasEdgeScreenWidth,
  pickCanvasEdge,
  type CanvasEdgeGeom,
  type CanvasEdgeHandle,
  type CanvasEdgeNodeBox,
} from '~/utils/canvas-edge-geometry'

const props = defineProps<{
  nodes: CanvasFlowNode[]
  edges: Array<{ id: string, source: string, target: string, sourceHandle?: string | null, targetHandle?: string | null }>
  hideEdges: boolean
  canCut: boolean
  viewer?: boolean
}>()
const emit = defineEmits<{ cut: [id: string] }>()

const { t } = useI18n()
// 只读预览挂在自己的 Vue Flow 变换层内，不接管编辑器的全局相机和绘制回调。
const { viewport, viewportRef, paneDragging } = useVueFlow(props.viewer ? undefined : 'easytv-canvas')
const moving = ref(false)
const canvasEdgeCamera = props.viewer
  ? computed(() => ({ ...viewport.value, moving: moving.value || paneDragging.value }))
  : editorCamera

type MeasuredNode = CanvasFlowNode & {
  dragging?: boolean
  computedPosition?: { x: number, y: number }
  handleBounds?: { source?: CanvasEdgeHandle[], target?: CanvasEdgeHandle[] }
}

const ready = ref(false)
const baseRef = ref<HTMLCanvasElement | null>(null)
const flowRef = ref<HTMLCanvasElement | null>(null)
const wrapRef = ref<HTMLElement | null>(null)
const cut = reactive({ show: false, x: 0, y: 0, id: '' })

let geoms: CanvasEdgeGeom[] = []
let frame: ReturnType<typeof canvasEdgeFrame> | null = null
let flowEdges: CanvasEdgeGeom[] = []
let flowPainted = false
let colors = palette()
let hoverId = ''
let flowRaf = 0
let hitRaf = 0
let hitEvent: PointerEvent | null = null
let leaveTimer = 0
let cutTimer = 0
let resizeObserver: ResizeObserver | null = null
let themeObserver: MutationObserver | null = null
let viewportEl: HTMLElement | null = null
let placedKey = ''
let wrapSize = ''
let wrapTransform = ''

const HIT_PX = 12
const dash = canvasEdgeFlowDash()
const dashParts = dash.wrap.split(' ').map(Number)
const dashSlug = dashParts[0] || 0
const dashGap = dashParts[1] || 0
const reducedMotion = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function boxSize(node: CanvasFlowNode) {
  const dim = (node as { dimensions?: { width?: number, height?: number } }).dimensions
  const styleW = Number.parseFloat(String(node.style?.width ?? ''))
  const styleH = Number.parseFloat(String(node.style?.height ?? ''))
  const w = node.width || (Number.isFinite(styleW) ? styleW : 0) || dim?.width || 0
  const h = node.height || (Number.isFinite(styleH) ? styleH : 0) || dim?.height || 0
  if (w > 0 && h > 0)
    return { w, h }
  return nodeSize(node)
}

// 拖动只改变坐标。连接关系单独缓存，不让每帧的几何计算反复读取 Vue Flow 的响应式边和端口。
const endpoints = computed(() => props.edges.map(({ id, source, target, sourceHandle, targetHandle }) =>
  ({ id, source, target, sourceHandle, targetHandle }),
))

function copyHandles(handles?: CanvasEdgeHandle[]) {
  return handles?.map(({ id, x, y, width, height, position }) => ({ id, x, y, width, height, position }))
}

const model = computed(() => {
  const boxes: CanvasEdgeNodeBox[] = []
  const list = props.nodes
  let dragging = false
  for (const node of list) {
    const measured = node as MeasuredNode
    if (measured.dragging)
      dragging = true
    const size = boxSize(node)
    const pos = measured.computedPosition
    const origin = pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)
      ? pos
      : absPosition(node, list)
    boxes.push({
      id: node.id,
      x: origin.x,
      y: origin.y,
      w: size.w,
      h: size.h,
      hidden: node.hidden,
      selected: node.selected,
      source: copyHandles(measured.handleBounds?.source),
      target: copyHandles(measured.handleBounds?.target),
    })
  }
  return { ...buildCanvasEdgeGeoms(boxes, endpoints.value), dragging }
})

function palette() {
  const dark = import.meta.client && document.documentElement.classList.contains('dark')
  return {
    base: dark ? '#6e6e76' : '#c4c4c8',
    live: dark ? '#8a8a92' : '#a1a1aa',
    ...canvasEdgeLineColors(),
  }
}

function flowHost() {
  if (props.viewer)
    return viewportRef.value
  if (!import.meta.client)
    return null
  if (viewportEl?.isConnected)
    return viewportEl
  viewportEl = document.querySelector('.canvas-workspace .canvas-flow .vue-flow__viewport') as HTMLElement | null
  return viewportEl
}

/**
 * 画布盖住当前这一屏，挂在世界层里。
 * 父层再 scale 一次，所以位图像素按屏幕算，线宽按画布坐标算。
 */
function place(camera: CanvasEdgeCamera) {
  const host = flowHost()
  const wrap = wrapRef.value
  if (!host || !wrap)
    return null
  // 尺寸由 ResizeObserver 失效。节点刚写完位置时读布局会强制浏览器同步排版。
  const cached = resizeObserver && frame
  const viewW = cached?.width ?? host.clientWidth
  const viewH = cached?.height ?? host.clientHeight
  if (viewW < 2 || viewH < 2)
    return null
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const next = canvasEdgeFrame(camera, viewW, viewH, dpr, geoms.length >= 96)
  const width = next.view.right - next.view.left
  const height = next.view.bottom - next.view.top
  const size = `${width}px ${height}px`
  const transform = `translate(${next.flowLeft}px, ${next.flowTop}px)`
  if (wrapSize !== size) {
    wrapSize = size
    wrap.style.width = `${width}px`
    wrap.style.height = `${height}px`
  }
  if (wrapTransform !== transform) {
    wrapTransform = transform
    wrap.style.transform = transform
  }
  const key = `${viewW}x${viewH}@${dpr}`
  if (placedKey !== key) {
    placedKey = key
    const bw = Math.max(1, Math.round(viewW * dpr))
    const bh = Math.max(1, Math.round(viewH * dpr))
    for (const canvas of [baseRef.value, flowRef.value]) {
      if (!canvas)
        continue
      canvas.width = bw
      canvas.height = bh
    }
  }
  return next
}

function prepare(ctx: CanvasRenderingContext2D, frame: NonNullable<ReturnType<typeof place>>) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  const scale = frame.zoom * frame.dpr
  ctx.setTransform(scale, 0, 0, scale, -frame.flowLeft * scale, -frame.flowTop * scale)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.globalAlpha = 1
  ctx.setLineDash([])
}

function strokeBundle(ctx: CanvasRenderingContext2D, list: CanvasEdgeGeom[], color: string, width: number) {
  if (!list.length)
    return
  ctx.beginPath()
  for (const geom of list) {
    ctx.moveTo(geom.x0, geom.y0)
    ctx.bezierCurveTo(geom.c1x, geom.c1y, geom.c2x, geom.c2y, geom.x1, geom.y1)
  }
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function paintBase(camera = canvasEdgeCamera.value) {
  frame = place(camera)
  flowEdges = []
  const canvas = baseRef.value
  if (!frame || !canvas)
    return
  const ctx = canvas.getContext('2d')
  if (!ctx)
    return
  prepare(ctx, frame)
  const plain: CanvasEdgeGeom[] = []
  const live: CanvasEdgeGeom[] = []
  let hover: CanvasEdgeGeom | null = null
  const hidden = props.hideEdges
  for (const geom of geoms) {
    if ((hidden && !geom.live) || !canvasEdgeInView(geom, frame.view))
      continue
    if (geom.flow && geom.length > 0)
      flowEdges.push(geom)
    if (geom.id === hoverId)
      hover = geom
    else if (geom.live)
      live.push(geom)
    else
      plain.push(geom)
  }
  // 同层只描一次，线多时降低底线对比度，鼠标指向的线始终清晰。
  const density = Math.min(1, Math.max(0, (plain.length - 48) / 220))
  const width = canvasEdgeScreenWidth(frame.zoom)
  ctx.globalAlpha = 1 - density * 0.56
  strokeBundle(ctx, plain, colors.base, canvasEdgeScreenWidth(frame.zoom, 1.25, 1 - density * 0.25))
  ctx.globalAlpha = live.length > 16 ? 0.75 : 1
  strokeBundle(ctx, live, colors.live, width)
  ctx.globalAlpha = 1
  if (hover)
    strokeBundle(ctx, [hover], colors.hover, width * 1.5)
}

/** 大量连线同时高亮时，按曲线位置合并描出短光迹，避免每条线反复计算虚线。 */
function paintDenseFlow(ctx: CanvasRenderingContext2D, phase: number) {
  ctx.strokeStyle = colors.flow
  ctx.lineWidth = CANVAS_EDGE_THICKNESS
  ctx.globalAlpha = 0.78
  ctx.beginPath()
  for (const geom of flowEdges) {
    for (let i = 0; i < CANVAS_EDGE_FLOW_COUNT; i++) {
      const t = (phase + i / CANVAS_EDGE_FLOW_COUNT) % 1
      const from = canvasEdgeCubicPoint(geom, t)
      const mid = canvasEdgeCubicPoint(geom, Math.min(1, t + 0.025))
      const end = canvasEdgeCubicPoint(geom, Math.min(1, t + 0.05))
      ctx.moveTo(from.x, from.y)
      ctx.lineTo(mid.x, mid.y)
      ctx.lineTo(end.x, end.y)
    }
  }
  ctx.stroke()
}

function paintFlow(now: number) {
  const canvas = flowRef.value
  if (!frame || !canvas)
    return
  const ctx = canvas.getContext('2d')
  if (!ctx)
    return
  prepare(ctx, frame)
  flowPainted = true
  const phase = ((now / 1000) % CANVAS_EDGE_FLOW_PERIOD) / CANVAS_EDGE_FLOW_PERIOD
  if (flowEdges.length > 12) {
    paintDenseFlow(ctx, phase)
    return
  }
  for (const geom of flowEdges) {
    ctx.beginPath()
    ctx.moveTo(geom.x0, geom.y0)
    ctx.bezierCurveTo(geom.c1x, geom.c1y, geom.c2x, geom.c2y, geom.x1, geom.y1)
    ctx.lineCap = 'round'
    ctx.setLineDash([dashSlug * geom.length, dashGap * geom.length])
    ctx.lineDashOffset = -phase * geom.length
    ctx.strokeStyle = colors.flow
    for (const layer of CANVAS_EDGE_FLOW_LAYERS) {
      ctx.globalAlpha = layer.alpha
      ctx.lineWidth = CANVAS_EDGE_THICKNESS * layer.scale
      ctx.stroke()
    }
    const cellLen = (dashSlug * geom.length) / CANVAS_EDGE_FLOW_CELLS
    const period = geom.length / CANVAS_EDGE_FLOW_COUNT
    ctx.lineCap = 'butt'
    ctx.strokeStyle = colors.flow
    ctx.lineWidth = CANVAS_EDGE_THICKNESS * CANVAS_EDGE_FLOW_CELL_SCALE
    ctx.setLineDash([cellLen, Math.max(period - cellLen, 0.001)])
    for (let index = 0; index < CANVAS_EDGE_FLOW_CELLS; index++) {
      ctx.lineDashOffset = -phase * geom.length - index * cellLen
      ctx.globalAlpha = CANVAS_EDGE_FLOW_CELL_ALPHAS[index] ?? 0.92
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1
  ctx.setLineDash([])
}

function stopFlow() {
  if (!flowRaf)
    return
  cancelAnimationFrame(flowRaf)
  flowRaf = 0
}

function clearFlow() {
  if (!flowPainted)
    return
  flowPainted = false
  const canvas = flowRef.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx)
    return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
}

function ensureFlow() {
  if (reducedMotion || canvasEdgeCamera.value.moving || model.value.dragging || !flowEdges.length) {
    stopFlow()
    clearFlow()
    return
  }
  if (flowRaf)
    return
  const loop = (now: number) => {
    if (canvasEdgeCamera.value.moving || !flowEdges.length) {
      flowRaf = 0
      clearFlow()
      return
    }
    paintFlow(now)
    flowRaf = requestAnimationFrame(loop)
  }
  flowRaf = requestAnimationFrame(loop)
}

function paintAll(camera: CanvasEdgeCamera) {
  if (camera.moving && hoverId)
    hideCut(false)
  paintBase(camera)
  ensureFlow()
}

// 只有相机在动且画面仍在缓存范围内才复用。节点、连线、尺寸、主题变化始终重绘。
function paintCamera(camera: CanvasEdgeCamera) {
  if (frame && canReuseEdgeFrame(frame, camera))
    return
  paintAll(camera)
}

function hideCut(repaint = true) {
  window.clearTimeout(cutTimer)
  window.clearTimeout(leaveTimer)
  cut.show = false
  cut.id = ''
  if (hoverId) {
    hoverId = ''
    if (repaint)
      paintBase()
  }
}

function applyHit(event: PointerEvent) {
  if (!props.canCut || canvasEdgeCamera.value.moving) {
    hideCut()
    return
  }
  const target = event.target
  if (!(target instanceof Element) || target.closest('.vue-flow__node, .canvas-edge__cut, button, a, input, textarea, select')) {
    scheduleLeave()
    return
  }
  const host = flowHost()
  if (!host)
    return
  const camera = canvasEdgeCamera.value
  const zoom = camera.zoom || 1
  const rect = host.getBoundingClientRect()
  const x = (event.clientX - rect.left - camera.x) / zoom
  const y = (event.clientY - rect.top - camera.y) / zoom
  const pool = props.hideEdges ? geoms.filter(geom => geom.live) : geoms
  const hit = pickCanvasEdge(pool, x, y, HIT_PX / zoom)
  if (!hit) {
    scheduleLeave()
    return
  }
  window.clearTimeout(leaveTimer)
  const workspace = host.closest('.canvas-workspace') as HTMLElement | null
  const origin = workspace?.getBoundingClientRect()
  cut.x = event.clientX - (origin?.left || 0) + (hit.x - x) * zoom
  cut.y = event.clientY - (origin?.top || 0) + (hit.y - y) * zoom
  if (hoverId !== hit.geom.id) {
    hoverId = hit.geom.id
    cut.show = false
    window.clearTimeout(cutTimer)
    cutTimer = window.setTimeout(() => {
      if (hoverId === hit.geom.id)
        cut.show = true
    }, 650)
    paintBase()
  }
  cut.id = hit.geom.id
}

function scheduleLeave() {
  window.clearTimeout(cutTimer)
  if (!hoverId && !cut.show)
    return
  window.clearTimeout(leaveTimer)
  leaveTimer = window.setTimeout(() => {
    leaveTimer = 0
    const had = hoverId
    hoverId = ''
    cut.show = false
    cut.id = ''
    if (had)
      paintBase()
  }, 100)
}

function onPointerMove(event: PointerEvent) {
  if (event.buttons || !props.canCut || canvasEdgeCamera.value.moving) {
    if (hoverId)
      hideCut()
    return
  }
  hitEvent = event
  if (hitRaf)
    return
  hitRaf = requestAnimationFrame(() => {
    hitRaf = 0
    const next = hitEvent
    hitEvent = null
    if (next)
      applyHit(next)
  })
}

function keepCut() {
  window.clearTimeout(leaveTimer)
  window.clearTimeout(cutTimer)
  leaveTimer = 0
  cut.show = true
}

function onCut(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  if (!props.canCut || !cut.id)
    return
  emit('cut', cut.id)
  hideCut()
}

if (props.viewer) {
  const idle = useTimeoutFn(() => { moving.value = false }, CANVAS_WHEEL_IDLE_MS, { immediate: false })
  watch(viewport, () => {
    moving.value = true
    idle.start()
  }, { deep: true })
  watch(canvasEdgeCamera, paintCamera, { flush: 'post' })
}

watch(model, (next) => {
  geoms = next.geoms
  if (hoverId && !geoms.some(geom => geom.id === hoverId))
    hideCut(false)
  paintAll(canvasEdgeCamera.value)
}, { flush: 'post' })

watch(() => props.hideEdges, () => {
  paintAll(canvasEdgeCamera.value)
})

onMounted(() => {
  ready.value = true
  if (!props.viewer) {
    if (!canvasEdgeCamera.value.moving)
      publishCanvasEdgeCamera(viewport.value, false)
    bindCanvasEdgeDrawer(paintCamera)
  }
  nextTick(() => {
    geoms = model.value.geoms
    const host = flowHost()
    if (host && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        frame = null
        paintAll(canvasEdgeCamera.value)
      })
      resizeObserver.observe(host)
    }
    let dark = document.documentElement.classList.contains('dark')
    themeObserver = new MutationObserver(() => {
      const next = document.documentElement.classList.contains('dark')
      if (dark === next)
        return
      dark = next
      colors = palette()
      paintAll(canvasEdgeCamera.value)
    })
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    if (!props.viewer)
      host?.addEventListener('pointermove', onPointerMove)
    paintAll(canvasEdgeCamera.value)
  })
})

onUnmounted(() => {
  if (!props.viewer)
    bindCanvasEdgeDrawer(null)
  stopFlow()
  resizeObserver?.disconnect()
  themeObserver?.disconnect()
  flowHost()?.removeEventListener('pointermove', onPointerMove)
  window.clearTimeout(leaveTimer)
  window.clearTimeout(cutTimer)
  if (hitRaf)
    cancelAnimationFrame(hitRaf)
})
</script>

<template>
  <Teleport v-if="ready" :disabled="viewer" to=".canvas-workspace .vue-flow__transformationpane">
    <div ref="wrapRef" class="canvas-edge-bitmaps">
      <canvas ref="baseRef" class="canvas-edge-bitmap" />
      <canvas ref="flowRef" class="canvas-edge-bitmap canvas-edge-bitmap--flow" />
    </div>
  </Teleport>
  <div
    v-if="!viewer"
    v-show="cut.show"
    class="canvas-edge__cut is-layer"
    :style="{ transform: `translate(${cut.x}px, ${cut.y}px) translate(-50%, -50%)` }"
    @mouseenter="keepCut"
    @mouseleave="scheduleLeave"
  >
    <button type="button" :aria-label="t('断开连线')" @click="onCut" @pointerdown.stop>
      <UIcon name="i-lucide-scissors" class="size-3.5" />
    </button>
  </div>
</template>
