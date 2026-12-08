<script setup lang="ts">
import { CANVAS_EDGE_FLOW_CELL_ALPHAS, CANVAS_EDGE_FLOW_CELL_SCALE, CANVAS_EDGE_FLOW_LAYERS, CANVAS_EDGE_FLOW_PERIOD, canvasEdgeFlowCellDash, canvasEdgeFlowCellDelay, canvasEdgeFlowDash } from '~/utils/canvas-edge-flow'

defineProps<{
  d: string
}>()

const dash = canvasEdgeFlowDash()
const cellDash = canvasEdgeFlowCellDash()
const cellIndexes = CANVAS_EDGE_FLOW_CELL_ALPHAS.map((_, index) => index)
</script>

<template>
  <g
    class="canvas-edge__flow-g is-run"
    aria-hidden="true"
    :style="{
      '--edge-cell': `${dash.thickness}px`,
      '--edge-cycle': String(dash.cycle),
      '--edge-period': `${CANVAS_EDGE_FLOW_PERIOD}s`,
    }"
  >
    <path
      v-for="(layer, index) in CANVAS_EDGE_FLOW_LAYERS"
      :key="index"
      class="canvas-edge__flow"
      :d="d"
      fill="none"
      pathLength="1"
      :stroke-dasharray="dash.wrap"
      :stroke-width="dash.thickness * layer.scale"
      :stroke-opacity="layer.alpha"
    />
    <path
      v-for="index in cellIndexes"
      :key="`cell-${index}`"
      class="canvas-edge__flow is-cell"
      :d="d"
      fill="none"
      pathLength="1"
      :stroke-dasharray="cellDash"
      :stroke-width="dash.thickness * CANVAS_EDGE_FLOW_CELL_SCALE"
      :stroke-opacity="CANVAS_EDGE_FLOW_CELL_ALPHAS[index]"
      :style="{ animationDelay: `${canvasEdgeFlowCellDelay(index)}s` }"
    />
  </g>
</template>
