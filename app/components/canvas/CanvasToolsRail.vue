<script setup lang="ts">
import CanvasAtlasMark from './CanvasAtlasMark.vue'

const { t } = useI18n()

defineProps<{
  readonly?: boolean
  isMac?: boolean
  atlasOpen: boolean
  nodeCount: number
  menuFromAdd?: boolean
  pickerOpen?: boolean
  timelineOpen?: boolean
  toolMenu?: boolean
  workflowOpen?: boolean
  /** 一稿多版矩阵面板开着没有 */
  matrixOpen?: boolean
  /** 运行队列面板开着没有 */
  queueOpen?: boolean
  /** 这幅画布进行中的任务数（运行队列入口上的角标） */
  queueActive?: number
  /** 角标数字（超过 99 显示 99+，直接显示传进来的字符串） */
  queueBadge?: string
  canvasTool: 'select' | 'pan'
  showHelp?: boolean
}>()

const emit = defineEmits<{
  atlas: []
  add: [event: MouseEvent]
  assets: []
  timeline: []
  workflow: []
  /** 一稿多版矩阵（平台规格 × 多语言派生） */
  matrix: []
  /** 运行队列（这幅画布正在跑 / 刚跑完的任务） */
  queue: []
  practice: []
  'toggle-tool': []
  'set-tool': [tool: 'select' | 'pan']
  history: []
  shortcuts: []
  help: []
}>()
</script>

<template>
  <aside class="canvas-tools" data-guide="tools" :aria-label="t('工具')" @pointerdown.stop @dblclick.stop>
    <button
      type="button"
      class="canvas-tools__atlas"
      :aria-expanded="atlasOpen"
      :aria-label="t('canvas.atlas.title')"
      :title="`${t('canvas.atlas.title')} · ${t('canvas.find.title')} (${isMac ? '⌘F' : 'Ctrl+F'})`"
      :aria-keyshortcuts="isMac ? 'Meta+F' : 'Control+F'"
      @click="emit('atlas')"
    >
      <CanvasAtlasMark />
      <span>{{ nodeCount || t('canvas.atlas.entry') }}</span>
    </button>
    <div class="canvas-tools__group">
      <button
        type="button"
        class="canvas-tools__add"
        :aria-expanded="menuFromAdd"
        :class="{ 'is-open': menuFromAdd }"
        :aria-label="t('添加节点')"
        @click="emit('add', $event)"
      >
        <UIcon name="i-lucide-plus" class="size-[22px]" />
        <span class="canvas-tools__label" aria-hidden="true">{{ t('canvas.rail.add') }}</span>
        <span v-if="!menuFromAdd" class="canvas-tip">{{ t('添加节点') }}<kbd>Tab</kbd></span>
      </button>
      <button
        type="button"
        :class="{ 'is-on': pickerOpen }"
        :aria-label="t('资产管理')"
        @click="emit('assets')"
      >
        <UIcon name="i-lucide-images" class="size-[18px]" />
        <span class="canvas-tools__label" aria-hidden="true">{{ t('canvas.rail.assets') }}</span>
        <span class="canvas-tip">{{ t('资产管理') }}</span>
      </button>
      <button
        type="button"
        :class="{ 'is-on': timelineOpen }"
        :aria-label="t('canvas.timeline.editor')"
        :aria-pressed="timelineOpen"
        @click="emit('timeline')"
      >
        <UIcon name="i-lucide-clapperboard" class="size-[18px]" />
        <span class="canvas-tools__label" aria-hidden="true">{{ t('canvas.timeline.editor') }}</span>
        <span class="canvas-tip">{{ t('home.hero.edit') }}</span>
      </button>
      <button
        type="button"
        :class="{ 'is-on': workflowOpen }"
        :aria-label="t('工作流')"
        @click="emit('workflow')"
      >
        <UIcon name="i-lucide-workflow" class="size-[18px]" />
        <span class="canvas-tools__label" aria-hidden="true">{{ t('canvas.rail.flow') }}</span>
        <span class="canvas-tip">{{ t('工作流') }}</span>
      </button>
      <button
        type="button"
        :class="{ 'is-on': matrixOpen }"
        :aria-label="t('一稿多版')"
        @click="emit('matrix')"
      >
        <UIcon name="i-lucide-layout-grid" class="size-[18px]" />
        <span class="canvas-tools__label" aria-hidden="true">{{ t('canvas.rail.versions') }}</span>
        <span class="canvas-tip">{{ t('一稿多版') }}</span>
      </button>
      <button
        type="button"
        :class="{ 'is-on': queueOpen }"
        :aria-label="t('运行队列')"
        @click="emit('queue')"
      >
        <UIcon name="i-lucide-list-checks" class="size-[18px]" />
        <span class="canvas-tools__label" aria-hidden="true">{{ t('canvas.rail.queue') }}</span>
        <span v-if="queueActive" class="canvas-tools__badge">{{ queueBadge || queueActive }}</span>
        <span class="canvas-tip">{{ t('运行队列') }}</span>
      </button>
      <span class="canvas-tools__div" aria-hidden="true" />
      <div class="canvas-tools__item">
        <button
          type="button"
          :aria-label="t('工具')"
          class="canvas-tools__mode"
          :aria-expanded="toolMenu"
          @click="emit('toggle-tool')"
        >
          <UIcon :name="canvasTool === 'pan' ? 'i-lucide-hand' : 'i-lucide-mouse-pointer-2'" class="size-[18px]" />
          <span class="canvas-tools__label" aria-hidden="true">{{ t('canvas.rail.tools') }}</span>
          <span v-if="!toolMenu" class="canvas-tip">{{ canvasTool === 'pan' ? t('抓手工具') : t('移动') }}</span>
        </button>
        <div v-if="toolMenu" class="canvas-tool-pop" role="group" :aria-label="t('工具')" @pointerdown.stop>
          <button type="button" :aria-pressed="canvasTool === 'select'" @click="emit('set-tool', 'select')">
            <UIcon name="i-lucide-mouse-pointer-2" class="size-[18px]" />
            {{ t('移动') }}
            <kbd>V</kbd>
            <UIcon v-if="canvasTool === 'select'" name="i-lucide-check" class="size-4" />
          </button>
          <button type="button" :aria-pressed="canvasTool === 'pan'" @click="emit('set-tool', 'pan')">
            <UIcon name="i-lucide-hand" class="size-[18px]" />
            {{ t('抓手工具') }}
            <kbd>{{ t('空格') }}</kbd>
            <UIcon v-if="canvasTool === 'pan'" name="i-lucide-check" class="size-4" />
          </button>
        </div>
      </div>
      <button v-if="!readonly" type="button" :aria-label="t('历史')" @click="emit('history')">
        <UIcon name="i-lucide-history" class="size-[18px]" />
        <span class="canvas-tools__label" aria-hidden="true">{{ t('canvas.rail.history') }}</span>
        <span class="canvas-tip">{{ t('历史') }}</span>
      </button>
      <span class="canvas-tools__div" aria-hidden="true" />
      <button
        type="button"
        class="canvas-tools__learn"
        :aria-label="t('新手跟练')"
        @click="emit('practice')"
      >
        <UIcon name="i-lucide-graduation-cap" class="size-[18px]" />
        <span class="canvas-tools__label" aria-hidden="true">{{ t('canvas.rail.practice') }}</span>
        <span class="canvas-tip">{{ t('新手跟练') }}</span>
      </button>
      <div class="canvas-tools__foot">
        <button type="button" :aria-label="t('快捷键')" :class="{ 'is-on': showHelp }" @click="emit('shortcuts')">
          <UIcon name="i-lucide-keyboard" class="size-[18px]" />
          <span class="canvas-tip">{{ t('快捷键') }}<kbd>?</kbd></span>
        </button>
        <button type="button" :aria-label="t('帮助')" @click="emit('help')">
          <UIcon name="i-lucide-circle-help" class="size-[18px]" />
          <span class="canvas-tip">{{ t('帮助') }}</span>
        </button>
      </div>
    </div>
  </aside>
</template>
