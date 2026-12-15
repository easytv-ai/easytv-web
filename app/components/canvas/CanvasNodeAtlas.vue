<script setup lang="ts">
import { useVirtualList } from '@vueuse/core'
import CanvasAtlasMark from './CanvasAtlasMark.vue'
import { atlasPaths, atlasRelations, projectAtlas } from '~/utils/canvas-atlas'
import { matchingNodes, stepFindableIndex, type CanvasFindItem } from '~/utils/canvas-find'
import { isContentNode, nodeSize, type CanvasFlowNode } from '~/utils/canvas-group'
import { canvasNodeIcon, type CanvasNodeKind } from '~/utils/canvas-node-kinds'
import { ossImageDisplayUrl, videoCoverUrl } from '~/utils/canvas-video-frame'
import { canvasAbsBoxes } from '~/utils/canvas-viewport-cull'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'

type AtlasItem = CanvasFindItem & { node: CanvasFlowNode }

const props = defineProps<{
  items: AtlasItem[]
  edges: { source: string, target: string }[]
  activeId?: string
}>()

const emit = defineEmits<{
  close: []
  add: []
  pick: [id: string, inset: number]
}>()

const { t } = useI18n()
const panel = ref<HTMLElement>()
const search = ref<HTMLInputElement>()
const query = defineModel<string>('query', { required: true })
const kind = ref('')
const related = ref(false)
const hoverId = ref('')
const byId = computed(() => new Map(props.items.map(item => [item.id, item])))

// 与舞台使用同一套父组坐标换算。折叠组里的节点也要能找到。
const graph = computed(() => {
  const boxes = canvasAbsBoxes(props.items.map(({ node }) => ({
    id: node.id,
    parentId: node.parentNode,
    x: node.position.x,
    y: node.position.y,
    ...nodeSize(node),
  })))
  return projectAtlas(boxes.map(box => ({
    id: box.id,
    x: box.x + box.w / 2,
    y: box.y + box.h / 2,
  })), props.edges)
})
const relations = computed(() => atlasRelations(graph.value.links, props.activeId))
function relationLabel(id: string) {
  switch (relations.value.get(id)) {
    case 'current': return t('canvas.atlas.current')
    case 'upstream': return t('canvas.atlas.upstream')
    case 'downstream': return t('canvas.atlas.downstream')
    default: return ''
  }
}

const dense = computed(() => graph.value.points.length > 36)
const highlight = computed(() => hoverId.value || props.activeId)
const scope = computed(() => related.value ? props.items.filter(item => relations.value.has(item.id)) : props.items)
const kinds = computed(() => {
  const counts = new Map<string, { kind: string, label: string, count: number }>()
  for (const item of scope.value) {
    const entry = counts.get(item.kind)
    if (entry)
      entry.count++
    else
      counts.set(item.kind, { kind: item.kind, label: item.kindLabel || item.kind, count: 1 })
  }
  return [...counts.values()]
})
const rows = computed(() => {
  const filtered = kind.value ? scope.value.filter(item => item.kind === kind.value) : scope.value
  return matchingNodes(filtered, query.value)
})
const visibleIds = computed(() => new Set(rows.value.map(item => item.id)))
const paths = computed(() => atlasPaths(graph.value.links, visibleIds.value, graph.value.points))
const litPaths = computed(() => paths.value.incident.get(highlight.value || '') || [])
const rowHeight = 56
const { list, containerProps, wrapperProps, scrollTo } = useVirtualList(rows, { itemHeight: rowHeight, overscan: 5 })
const visibleRows = computed(() => list.value.map(({ data }) => ({ ...data, thumb: thumbnail(data.node) })))

function icon(type: string) {
  return type === 'group' ? 'i-lucide-folder' : canvasNodeIcon(type as CanvasNodeKind)
}

function thumbnail(node: CanvasFlowNode) {
  if (!isContentNode(node))
    return ''
  const { kind, content, previewUrl } = node.data
  const raw = kind === 'director' ? previewUrl : content
  if (!isMediaUrl(raw))
    return ''
  if (kind === 'video')
    return videoCoverUrl(resolveMediaUrl(raw), '', 0.04, 120)
  return ['image', 'panorama', 'director'].includes(kind) ? ossImageDisplayUrl(resolveMediaUrl(raw), 120) : ''
}

function pick(id: string) {
  if (!panel.value || !visibleIds.value.has(id))
    return
  emit('pick', id, panel.value.offsetLeft + panel.value.offsetWidth)
}

function reset() {
  query.value = ''
  kind.value = ''
  related.value = false
}

function toggleRelated() {
  kind.value = ''
  related.value = !related.value
}

function revealActive() {
  const index = rows.value.findIndex(item => item.id === props.activeId)
  const el = containerProps.ref.value
  if (index < 0 || !el)
    return
  const top = index * rowHeight
  if (top < el.scrollTop || top + rowHeight > el.scrollTop + el.clientHeight)
    scrollTo(Math.max(0, index - 2))
}

watch(relations, (value) => {
  if (value.size < 2)
    related.value = false
})
watch(kinds, (options) => {
  if (!options.some(option => option.kind === kind.value))
    kind.value = ''
})
watch([query, kind, related], () => {
  hoverId.value = ''
  scrollTo(0)
}, { flush: 'post' })
watch(() => props.activeId, revealActive, { flush: 'post' })
onMounted(revealActive)

function focusSearch() {
  search.value?.focus({ preventScroll: true })
  search.value?.select()
}

function step(delta: number) {
  const next = stepFindableIndex(rows.value, props.activeId, delta)
  const item = rows.value[next]
  if (item)
    pick(item.id)
}

defineExpose({ focusSearch, step })

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing)
    return
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  }
  else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    focusSearch()
  }
  else if (event.key === 'F3') {
    event.preventDefault()
    step(event.shiftKey ? -1 : 1)
  }
  else if (event.target === search.value && rows.value.length) {
    if (event.key === 'Enter') {
      event.preventDefault()
      const index = rows.value.findIndex(item => item.id === props.activeId)
      pick(rows.value[Math.max(0, index)]!.id)
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      step(event.key === 'ArrowDown' ? 1 : -1)
    }
  }
}
</script>

<template>
  <aside
    ref="panel"
    class="atlas nowheel"
    :class="{ 'is-empty': !items.length }"
    :aria-label="t('canvas.atlas.title')"
    @pointerdown.stop
    @dblclick.stop
    @contextmenu.stop
    @wheel.stop
    @keydown.stop="onKeydown"
    @paste.stop
  >
    <header>
      <h2>{{ t('canvas.atlas.title') }}</h2>
      <span>{{ t('canvas.atlas.connections', { n: graph.links.length }) }}</span>
      <button type="button" :aria-label="t('关闭')" @click="emit('close')">
        <UIcon name="i-lucide-x" class="size-4" />
      </button>
    </header>
    <div v-if="!items.length" class="atlas-empty">
      <CanvasAtlasMark class="atlas-mark" />
      <p>{{ t('canvas.atlas.empty') }}</p>
      <button type="button" @click="emit('add')">
        <UIcon name="i-lucide-plus" class="size-4" />{{ t('添加节点') }}
      </button>
    </div>
    <template v-else>
      <div class="atlas-map" :class="{ 'is-dense': dense }" @mouseleave="hoverId = ''">
        <svg viewBox="0 0 280 112" aria-hidden="true">
          <path v-if="paths.muted" :d="paths.muted" class="is-muted" />
          <path v-if="paths.base" :d="paths.base" :class="{ 'is-busy': paths.count > 60, 'is-backdrop': litPaths.length }" />
          <path v-if="litPaths.length" :d="litPaths.join('')" class="is-lit" :class="{ 'is-busy': litPaths.length > 10 }" />
          <g
            v-for="point in graph.points"
            :key="point.id"
            :transform="`translate(${point.x} ${point.y})`"
            :data-kind="byId.get(point.id)?.kind"
            :class="{ 'is-dim': !visibleIds.has(point.id), 'is-lit': highlight === point.id }"
            @mouseenter="hoverId = point.id"
            @mouseleave="hoverId = ''"
            @click="pick(point.id)"
          >
            <title>{{ byId.get(point.id)?.label }}</title>
            <circle :r="dense ? 4 : 10" fill="transparent" />
            <circle v-if="point.id === activeId" :r="dense ? 5 : 9" fill="none" stroke="currentColor" pointer-events="none" />
            <circle :r="dense ? 2.4 : point.id === highlight ? 5 : 3.6" fill="currentColor" pointer-events="none" />
          </g>
        </svg>
      </div>
      <div class="atlas-actions">
        <label>
          <UIcon name="i-lucide-search" class="size-4" />
          <input ref="search" v-model="query" type="search" :aria-label="t('canvas.find.placeholder')" :placeholder="t('canvas.find.title')">
        </label>
        <button
          v-if="relations.size > 1"
          type="button"
          :aria-pressed="related"
          :title="t('canvas.atlas.related')"
          @click="toggleRelated"
        >
          <UIcon name="i-lucide-git-fork" class="size-4" />
          <span>{{ t('canvas.atlas.related') }}</span>
        </button>
      </div>
      <div class="atlas-filters">
        <button type="button" :aria-pressed="!kind" @click="kind = ''">{{ t('全部') }} {{ scope.length }}</button>
        <button
          v-for="item in kinds"
          :key="item.kind"
          type="button"
          :data-kind="item.kind"
          :aria-pressed="kind === item.kind"
          :aria-label="`${item.label} ${item.count}`"
          :title="item.label"
          @click="kind = kind === item.kind ? '' : item.kind"
        >
          <UIcon :name="icon(item.kind)" class="size-3.5" />{{ item.count }}
        </button>
      </div>
      <div v-if="!rows.length" class="atlas-empty">
        <p>{{ t('canvas.find.empty') }}</p>
        <button type="button" @click="reset">{{ t('canvas.atlas.reset') }}</button>
      </div>
      <div v-show="rows.length" v-bind="containerProps" class="atlas-list" @mouseleave="hoverId = ''">
        <div v-bind="wrapperProps">
          <div v-for="item in visibleRows" :key="item.id" :style="{ height: rowHeight + 'px' }">
            <button
              type="button"
              :data-kind="item.kind"
              :class="{ 'is-lit': hoverId === item.id }"
              :aria-current="activeId === item.id ? 'true' : undefined"
              :aria-label="t('定位到节点') + ' ' + item.label"
              :title="item.label"
              @mouseenter="hoverId = item.id"
              @mouseleave="hoverId = ''"
              @click="pick(item.id)"
            >
              <span class="atlas-thumb">
                <UIcon :name="icon(item.kind)" class="size-[18px]" />
                <img
                  v-if="item.thumb"
                  :key="item.thumb"
                  :src="item.thumb"
                  alt=""
                  draggable="false"
                  @error="($event.target as HTMLImageElement).hidden = true"
                >
              </span>
              <span class="atlas-text">
                <strong>{{ item.label }}</strong>
                <small>{{ item.prompt || byId.get(item.node.parentNode || '')?.label || item.kindLabel }}</small>
              </span>
              <small v-if="related && relations.has(item.id)" class="atlas-relation">{{ relationLabel(item.id) }}</small>
              <UIcon v-else-if="activeId === item.id || hoverId === item.id" name="i-lucide-locate-fixed" class="size-4" />
            </button>
          </div>
        </div>
      </div>
    </template>
  </aside>
</template>

<style scoped>
.atlas {
  --tone: var(--st-text);
  position: absolute;
  z-index: 17;
  left: 80px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  width: min(320px, 100% - 92px);
  height: min(600px, 100% - 132px);
  color: var(--st-text);
  background: var(--st-pop);
  border: 1px solid var(--st-border);
  border-radius: var(--ea-radius-2xl);
  box-shadow: var(--st-shadow);
  overflow: hidden;
  font-size: 12px;
}

.atlas.is-empty {
  max-height: 252px;
}

.atlas-mark {
  width: 78px;
  height: auto;
  color: var(--canvas-atlas-mark);
}

.atlas-map [data-kind='image'], .atlas-map [data-kind='panorama'] {
  --tone: color-mix(in srgb, var(--canvas-atlas-mark) 76%, var(--color-indigo-400));
}
.atlas-map [data-kind='video'], .atlas-map [data-kind='director'] {
  --tone: color-mix(in srgb, var(--canvas-atlas-mark) 74%, var(--st-text));
}
.atlas-map [data-kind='audio'], .atlas-map [data-kind='group'] {
  --tone: color-mix(in srgb, var(--canvas-atlas-mark) 80%, var(--color-purple-500));
}

header, button, .atlas-actions, label, .atlas-filters {
  display: flex;
  align-items: center;
  gap: 6px;
}

button {
  justify-content: center;
  cursor: pointer;
  border-radius: var(--ea-radius-md);
  white-space: nowrap;
}

button:hover, button.is-lit {
  background: var(--st-hover);
}

button:focus-visible, label:focus-within {
  outline: 2px solid var(--canvas-atlas-mark);
  outline-offset: -2px;
}

header {
  padding: 12px 12px 0 16px;
  gap: 10px;
  color: var(--st-text-soft);
}

h2 {
  font-size: 15px;
  font-weight: 600;
  color: var(--st-text);
}

header span {
  font-size: 11px;
}

header button {
  margin-left: auto;
  width: 28px;
  height: 28px;
}

.atlas-map {
  --tone: var(--canvas-atlas-mark);
  margin: 4px 12px 8px;
  background: radial-gradient(var(--st-float-border) .8px, transparent 1px) center / 12px 12px;
}

.atlas-map svg {
  display: block;
  width: 100%;
  height: clamp(78px, 14dvh, 116px);
}

path {
  fill: none;
  stroke: var(--canvas-atlas-mark);
  stroke-width: 1.4;
  opacity: .46;
  pointer-events: none;
}

/* 把底色直接混入笔色。即使浏览器分段抗锯齿，多次交叉也不会积成高亮色块。 */
path.is-busy {
  stroke: color-mix(in srgb, var(--canvas-atlas-mark) 32%, var(--st-pop));
  stroke-width: .85;
  opacity: .84;
}

path.is-backdrop, path.is-muted {
  stroke: color-mix(in srgb, var(--canvas-atlas-mark) 19%, var(--st-pop));
  opacity: .75;
}

path.is-muted { stroke-width: .8; opacity: .3; }
path.is-lit { stroke-width: 1.8; opacity: .95; }
path.is-lit.is-busy {
  stroke: color-mix(in srgb, var(--canvas-atlas-mark) 70%, var(--st-pop));
  stroke-width: 1;
  opacity: .85;
}

g {
  color: var(--tone);
  cursor: pointer;
}

g circle:last-child {
  stroke: color-mix(in srgb, currentColor 17%, transparent);
  stroke-width: 5;
  paint-order: stroke fill;
}

.is-dense g circle:last-child {
  stroke-width: 2;
}

g.is-lit {
  color: color-mix(in srgb, var(--canvas-atlas-mark) 60%, var(--st-text));
  filter: drop-shadow(0 0 4px var(--canvas-atlas-mark));
}

.is-dim {
  opacity: .16;
  pointer-events: none;
}

.atlas-actions {
  padding: 0 14px;
}

label, .atlas-actions button {
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--st-border);
  border-radius: var(--ea-radius-lg);
  color: var(--st-text-soft);
}

label {
  min-width: 0;
  flex: 1;
  background: var(--st-hover);
}

input {
  width: 0;
  flex: 1;
  outline: none;
  color: var(--st-text);
  user-select: text;
}

.atlas-actions button span:last-child {
  max-width: 8em;
  overflow: hidden;
  text-overflow: ellipsis;
}

.atlas-filters {
  flex: none;
  overflow-x: auto;
  scrollbar-width: thin;
  padding: 10px 14px;
  gap: 4px;
}

.atlas-filters button {
  flex: none;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  padding: 0 8px;
  height: 26px;
  color: var(--st-text-soft);
}

.atlas-filters button span {
  color: var(--tone);
}

.atlas-filters button:focus-visible {
  outline-color: var(--st-text);
}

.atlas-actions button[aria-pressed='true'], button[aria-current] {
  --tone: var(--canvas-atlas-mark);
}

button[aria-pressed='true'], button[aria-current] {
  background: color-mix(in srgb, var(--tone) 14%, transparent);
  color: var(--tone);
}

.atlas-list {
  min-height: 0;
  flex: 1;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--st-scroll) transparent;
  border-top: 1px solid var(--st-border);
  margin: 0 6px 10px;
}

.atlas-list button {
  width: 100%;
  height: 52px;
  padding: 0 10px;
  gap: 10px;
  border-radius: var(--ea-radius-lg);
  text-align: left;
}

.atlas-list button[aria-current] {
  box-shadow: inset 2px 0 var(--tone);
}

.atlas-list button[aria-current] strong {
  color: color-mix(in srgb, var(--tone) 76%, var(--st-text));
}

.atlas-thumb {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 36px;
  background: color-mix(in srgb, var(--tone) 12%, transparent);
  color: var(--tone);
  border-radius: var(--ea-radius-md);
  overflow: hidden;
}

img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.atlas-text {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

strong, small {
  overflow: hidden;
  text-overflow: ellipsis;
}

strong {
  color: var(--st-text);
  font-size: 13px;
  font-weight: 500;
}

small {
  font-size: 11px;
  color: var(--st-text-soft);
}

.atlas-relation {
  max-width: 34%;
  color: var(--tone);
}

.atlas-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 12px;
  text-align: center;
  gap: 12px;
  color: var(--st-text-soft);
}

.atlas-empty button {
  height: 32px;
  padding: 0 12px;
  background: var(--st-on);
  color: var(--st-on-text);
}

@media (max-height: 580px) {
  .atlas {
    left: 104px;
    width: min(320px, 100% - 116px);
    top: 60px;
    transform: none;
    height: calc(100% - 72px);
  }
}

@media (max-width: 860px) {
  .atlas {
    top: auto;
    bottom: 12px;
    transform: none;
    height: min(600px, 100% - 122px);
  }
}

@media (max-width: 540px) {
  .atlas {
    left: 10px;
    width: calc(100% - 20px);
  }
}

@media (max-height: 460px) {
  .atlas-map { display: none; }
  header { padding-block: 6px; }
}

@media (prefers-reduced-motion: no-preference) {
  .atlas { animation: atlas-in 180ms ease-out; }
  @keyframes atlas-in {
    from { opacity: 0; translate: -8px 0; }
  }
}
</style>
