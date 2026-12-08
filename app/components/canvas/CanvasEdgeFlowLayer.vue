<script setup lang="ts">
import { CANVAS_EDGE_FLOW_CELL_ALPHAS, CANVAS_EDGE_FLOW_CELL_SCALE, CANVAS_EDGE_FLOW_LAYERS, CANVAS_EDGE_FLOW_PERIOD, canvasEdgeFlowCellDash, canvasEdgeFlowCellDelay, canvasEdgeFlowDash } from '~/utils/canvas-edge-flow'
import { canvasEdgeFlowLivePaths } from '~/utils/canvas-edge-flow-live'

const paths = canvasEdgeFlowLivePaths()
const dash = canvasEdgeFlowDash()
const cellDash = canvasEdgeFlowCellDash()
const cellIndexes = CANVAS_EDGE_FLOW_CELL_ALPHAS.map((_, index) => index)
const ready = ref(false)

onMounted(() => {
  ready.value = true
})
</script>

<template>
  <Teleport v-if="ready" to=".canvas-flow .vue-flow__transformationpane">
    <svg v-show="paths.length" class="canvas-edge-flow-layer" aria-hidden="true" overflow="visible">
      <g
        class="canvas-edge__flow-g is-run"
        :style="{
          '--edge-cell': `${dash.thickness}px`,
          '--edge-cycle': String(dash.cycle),
          '--edge-period': `${CANVAS_EDGE_FLOW_PERIOD}s`,
        }"
      >
        <template v-for="item in paths" :key="item.id">
          <path
            v-for="(layer, index) in CANVAS_EDGE_FLOW_LAYERS"
            :key="`${item.id}-${index}`"
            class="canvas-edge__flow"
            :d="item.d"
            fill="none"
            pathLength="1"
            :stroke-dasharray="dash.wrap"
            :stroke-width="dash.thickness * layer.scale"
            :stroke-opacity="layer.alpha"
          />
          <path
            v-for="index in cellIndexes"
            :key="`${item.id}-cell-${index}`"
            class="canvas-edge__flow is-cell"
            :d="item.d"
            fill="none"
            pathLength="1"
            :stroke-dasharray="cellDash"
            :stroke-width="dash.thickness * CANVAS_EDGE_FLOW_CELL_SCALE"
            :stroke-opacity="CANVAS_EDGE_FLOW_CELL_ALPHAS[index]"
            :style="{ animationDelay: `${canvasEdgeFlowCellDelay(index)}s` }"
          />
        </template>
      </g>
    </svg>
  </Teleport>
</template>
