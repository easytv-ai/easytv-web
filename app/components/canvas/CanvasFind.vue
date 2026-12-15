<script setup lang="ts">
import { useElementSize, useEventListener } from '@vueuse/core'
import { matchesFindItem, stepFindableIndex, type CanvasFindItem } from '~/utils/canvas-find'
import { canvasNodeIcon, type CanvasNodeKind } from '~/utils/canvas-node-kinds'
import { processDirectory } from '~/utils/process-directory'
import { ossImageDisplayUrl } from '~/utils/canvas-video-frame'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'

type DirectoryItem = CanvasFindItem & { parent_id?: string, content: string }

const props = defineProps<{
  items: DirectoryItem[]
  pinned: boolean
  activeId?: string
}>()
const query = defineModel<string>('query', { required: true })
const emit = defineEmits<{
  close: []
  pin: [value: boolean]
  pick: [id: string, inset: number]
}>()
const { t } = useI18n()
const panel = ref<HTMLElement>()
const input = ref<HTMLInputElement>()
const list = ref<HTMLElement>()
const grid = ref(false)
const kind = ref('')
const folded = ref(new Set<string>())
const kinds = computed(() => {
  const options = new Map<string, string>()
  for (const item of props.items) {
    if (item.kind)
      options.set(item.kind, item.kindLabel || item.kind)
  }
  return options
})
const typeRoot = ref<HTMLElement | null>(null)
const typeTrigger = ref<HTMLButtonElement | null>(null)
const typeList = ref<HTMLElement | null>(null)
const typeOpen = ref(false)
const typeListId = useId()
const typeOptions = computed(() => [
  { value: '', label: t('canvas.find.types'), icon: 'i-lucide-list-filter' },
  ...Array.from(kinds.value, ([value, label]) => ({
    value,
    label,
    icon: value === 'group' ? 'i-lucide-folder' : canvasNodeIcon(value as CanvasNodeKind),
  })),
])
const typeSelect = useSelectListbox({
  items: () => typeOptions.value,
  modelValue: () => kind.value,
  open: typeOpen,
  trigger: typeTrigger,
  list: typeList,
  commit: (value) => { kind.value = value },
})

// 菜单留在查找面板内，移入选项不触发外层悬停关闭，Esc 由列表优先处理。
watch(typeOpen, (open) => {
  if (open) {
    emit('pin', true)
    typeTrigger.value?.focus({ preventScroll: true })
  }
})
useEventListener('pointerdown', (event) => {
  if (typeOpen.value && !typeRoot.value?.contains(event.target as Node))
    typeOpen.value = false
}, { capture: true })
const groups = computed(() => props.items.filter(item => item.kind === 'group'))
const directory = computed(() => processDirectory(props.items, kind.value, query.value, folded.value, matchesFindItem))
// 搜索时上级目录提供位置上下文，回车和 F3 直接定位命中的节点。
const matches = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if ((!keyword && !kind.value) || kind.value === 'group')
    return directory.value
  return directory.value.filter(({ node }) => node.kind !== 'group' || (!kind.value && matchesFindItem(node, keyword)))
})
const rows = computed(() => grid.value ? matches.value : directory.value)
const hits = computed(() => matches.value.map(row => row.node))
const activeIndex = computed(() => hits.value.findIndex(node => node.id === props.activeId))
const pinTitle = computed(() => t(props.pinned ? 'canvas.find.unpin' : 'canvas.find.pin'))
const foldTitle = computed(() => t(folded.value.size ? 'watch.process.expandAll' : 'watch.process.collapseAll'))

// 固定行高，列表和三列宫格共用同一个滚动容器，只给视口附近的节点加载缩略图。
const { height } = useElementSize(list)
const scrollTop = ref(0)
const columns = computed(() => grid.value ? 3 : 1)
const rowHeight = computed(() => grid.value ? 96 : 56)
const totalHeight = computed(() => Math.ceil(rows.value.length / columns.value) * rowHeight.value)
const firstRow = computed(() => Math.max(0, Math.floor(scrollTop.value / rowHeight.value) - 3))
const visible = computed(() => {
  const start = firstRow.value * columns.value
  const count = (Math.ceil(height.value / rowHeight.value) + 7) * columns.value
  return rows.value.slice(start, start + count).map(({ node, depth }) => {
    const image = ['image', 'panorama', 'director'].includes(node.kind) && isMediaUrl(node.content)
    return {
      node,
      depth: Math.min(depth, 4),
      thumb: image ? { kind: 'image', content: ossImageDisplayUrl(resolveMediaUrl(node.content), 160) } : node,
    }
  })
})

function revealActive() {
  const index = rows.value.findIndex(row => row.node.id === props.activeId)
  const el = list.value
  if (index < 0 || !el)
    return
  const top = Math.floor(index / columns.value) * rowHeight.value
  if (top < el.scrollTop)
    el.scrollTop = top
  else if (top + rowHeight.value > el.scrollTop + el.clientHeight)
    el.scrollTop = top + rowHeight.value - el.clientHeight
  scrollTop.value = el.scrollTop
}

watch(kinds, (options) => {
  if (!options.has(kind.value))
    kind.value = ''
})
watch([query, kind], () => {
  folded.value.clear()
  if (list.value)
    list.value.scrollTop = 0
  scrollTop.value = 0
})
watch(() => props.activeId, (id) => {
  if (!id)
    return
  if (folded.value.size) {
    const parents = new Map(props.items.map(item => [item.id, item.parent_id]))
    const seen = new Set<string>()
    let parent = parents.get(id)
    while (parent && !seen.has(parent)) {
      folded.value.delete(parent)
      seen.add(parent)
      parent = parents.get(parent)
    }
  }
  void nextTick(revealActive)
})
watch(grid, revealActive, { flush: 'post' })
onMounted(revealActive)

function toggleGroup(id: string) {
  if (folded.value.has(id))
    folded.value.delete(id)
  else
    folded.value.add(id)
}

function focusSearch() {
  typeOpen.value = false
  input.value?.focus({ preventScroll: true })
  input.value?.select()
}

function pick(id: string) {
  if (panel.value)
    emit('pick', id, panel.value.offsetLeft + panel.value.offsetWidth)
}

function step(delta: number) {
  const index = stepFindableIndex(hits.value, props.activeId, delta)
  const node = hits.value[index]
  if (node)
    pick(node.id)
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing)
    return
  const key = event.key
  if (key === 'Escape')
    emit('close')
  else if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'f')
    focusSearch()
  else if (key === 'F3')
    step(event.shiftKey ? -1 : 1)
  else if (event.target === input.value && (key === 'ArrowDown' || key === 'ArrowUp'))
    step(key === 'ArrowDown' ? 1 : -1)
  else if (event.target === input.value && key === 'Enter' && hits.value.length)
    pick(hits.value[Math.max(0, activeIndex.value)]!.id)
  else
    return
  event.preventDefault()
}

defineExpose({ focusSearch, step })
</script>

<template>
  <aside
    id="canvas-find"
    ref="panel"
    class="canvas-find nowheel"
    aria-labelledby="canvas-find-title"
    @pointerdown.stop
    @dblclick.stop
    @contextmenu.stop
    @keydown.stop="onKeydown"
    @paste.stop
    @wheel.stop
  >
    <header class="canvas-find__head">
      <h2 id="canvas-find-title">{{ t('canvas.find.title') }}</h2>
      <span class="canvas-find__index" aria-live="polite">{{ activeIndex >= 0 ? (activeIndex + 1) + ' / ' : '' }}{{ hits.length }}</span>
      <button type="button" :aria-label="pinTitle" :title="pinTitle" :aria-pressed="pinned" @click="emit('pin', !pinned)">
        <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
          <g transform="rotate(40 12 12)">
            <path d="M7 3h10l-2 3v5l4 4H5l4-4V6Z" :fill="pinned ? 'currentColor' : 'none'" />
            <path d="M12 15v7" />
          </g>
        </svg>
      </button>
      <button type="button" :aria-label="t('关闭')" @click="emit('close')">
        <UIcon name="i-lucide-x" class="size-4" />
      </button>
    </header>
    <label class="canvas-find__search">
      <UIcon name="i-lucide-search" class="size-4" />
      <input
        ref="input"
        v-model="query"
        type="search"
        :placeholder="t('canvas.find.placeholder')"
        :aria-label="t('canvas.find.placeholder')"
        @focus="emit('pin', true)"
      >
      <button v-if="query" type="button" :aria-label="t('清除')" @click="query = ''; focusSearch()">
        <UIcon name="i-lucide-x" class="size-3.5" />
      </button>
    </label>
    <div class="canvas-find__options">
      <div ref="typeRoot" class="canvas-find__types">
        <button
          ref="typeTrigger"
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          :aria-label="t('watch.process.type')"
          :aria-expanded="typeOpen"
          :aria-controls="typeOpen ? typeListId : undefined"
          :aria-activedescendant="typeSelect.activeId.value"
          @click="typeOpen = !typeOpen"
          @keydown="typeSelect.onTriggerKeydown"
        >
          <UIcon name="i-lucide-list-filter" class="size-4 shrink-0" />
          <span>{{ kinds.get(kind) || t('canvas.find.types') }}</span>
          <UIcon name="i-lucide-chevron-down" class="size-3.5 shrink-0" :class="{ 'rotate-180': typeOpen }" />
        </button>
        <ul
          v-if="typeOpen"
          :id="typeListId"
          ref="typeList"
          class="canvas-find__type-menu"
          role="listbox"
          :aria-label="t('watch.process.type')"
        >
          <li
            v-for="(option, index) in typeOptions"
            :id="typeSelect.optionId(index)"
            :key="option.value"
            role="option"
            :aria-selected="kind === option.value"
            :class="{ 'is-active': typeSelect.activeIndex.value === index }"
            @pointermove="typeSelect.activeIndex.value = index"
            @mousedown.prevent
            @click="typeSelect.onPick(option.value)"
          >
            <UIcon :name="option.icon" class="size-4 shrink-0" />
            <span>{{ option.label }}</span>
            <UIcon v-if="kind === option.value" name="i-lucide-check" class="size-4 shrink-0" />
          </li>
        </ul>
      </div>
      <button
        v-if="groups.length"
        type="button"
        :title="foldTitle"
        :aria-label="foldTitle"
        @click="folded = folded.size ? new Set() : new Set(groups.map(item => item.id))"
      >
        <UIcon :name="folded.size ? 'i-lucide-chevrons-up-down' : 'i-lucide-chevrons-down-up'" class="size-4" />
      </button>
      <div class="canvas-find__views" role="group" :aria-label="t('watch.process.display')">
        <button type="button" :aria-label="t('列表')" :title="t('列表')" :aria-pressed="!grid" @click="grid = false">
          <UIcon name="i-lucide-list" class="size-4" />
        </button>
        <button type="button" :aria-label="t('宫格')" :title="t('宫格')" :aria-pressed="grid" @click="grid = true">
          <UIcon name="i-lucide-layout-grid" class="size-4" />
        </button>
      </div>
    </div>
    <div ref="list" class="canvas-find__list" :class="{ 'is-grid': grid }" @scroll="scrollTop = list?.scrollTop || 0">
      <div v-if="!rows.length" class="canvas-find__empty">
        <UIcon name="i-lucide-search" class="size-6" />
        <p>{{ items.length ? t('canvas.find.empty') : t('{n} 个节点', { n: 0 }) }}</p>
        <button v-if="query || kind" type="button" @click="query = ''; kind = ''">{{ t('canvas.atlas.reset') }}</button>
      </div>
      <div v-else :style="{ height: totalHeight + 'px', paddingTop: firstRow * rowHeight + 'px' }">
        <div class="canvas-find__rows" :style="{ gridAutoRows: rowHeight + 'px' }">
          <div
            v-for="{ node, depth, thumb } in visible"
            :key="node.id"
            class="canvas-find__row"
            :class="{ 'is-on': activeId === node.id, 'is-group': node.kind === 'group' }"
            :style="{ '--depth': depth }"
          >
            <button
              v-if="node.kind === 'group'"
              type="button"
              class="canvas-find__fold"
              :aria-label="node.label"
              :aria-expanded="!folded.has(node.id)"
              @click="toggleGroup(node.id)"
            >
              <UIcon :name="folded.has(node.id) ? 'i-lucide-chevron-right' : 'i-lucide-chevron-down'" class="size-4" />
            </button>
            <button
              type="button"
              class="canvas-find__target"
              :aria-current="activeId === node.id ? 'true' : undefined"
              :aria-label="t('定位到节点') + ' ' + node.label"
              :title="node.label"
              @click="pick(node.id)"
            >
              <ProcessThumb :node="thumb" />
              <span class="canvas-find__copy">
                <strong>{{ node.label || node.id }}</strong>
                <small v-if="!grid">{{ node.prompt || node.kindLabel || node.kind }}</small>
              </span>
              <UIcon v-if="!grid" name="i-lucide-locate-fixed" class="canvas-find__locate size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
    <footer class="canvas-find__foot">
      <button v-if="!pinned" type="button" @click="emit('pin', true)">
        <UIcon name="i-lucide-panel-left" class="size-3.5" />{{ t('canvas.find.pin') }}
      </button>
      <template v-else>
        <span><kbd>↑</kbd><kbd>↓</kbd>{{ t('canvas.find.move') }}</span>
        <span><kbd>Enter</kbd>{{ t('canvas.find.locate') }}</span>
      </template>
      <span><kbd>Esc</kbd>{{ t('关闭') }}</span>
    </footer>
  </aside>
</template>

<style>
.canvas-find {
  container-type: size;
  position: absolute;
  z-index: 17;
  left: 88px;
  top: 50%;
  transform: translateY(-50%);
  width: min(342px, 100% - 104px);
  height: min(590px, 100% - 126px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--st-float-border);
  border-radius: 20px;
  background: var(--st-pop);
  box-shadow: var(--st-shadow);
  color: var(--st-text);
  font-size: 13px;
}

.canvas-find__head, .canvas-find__search, .canvas-find__options, .canvas-find__views,
.canvas-find__row, .canvas-find button, .canvas-find__foot, .canvas-find__foot span {
  display: flex;
  align-items: center;
  gap: 8px;
}

.canvas-find button {
  flex: none;
  justify-content: center;
  min-width: 30px;
  min-height: 30px;
  color: var(--st-text-soft);
  cursor: pointer;
  border-radius: 8px;
}

.canvas-find button:focus-visible {
  outline: 2px solid var(--st-text);
  outline-offset: -2px;
}

.canvas-find button:not(.canvas-find__target):hover,
.canvas-find__types button[aria-expanded="true"], .canvas-find__row:hover {
  background: var(--st-hover);
  color: var(--st-text);
}

.canvas-find button[aria-pressed="true"], .canvas-find__row.is-on {
  background: color-mix(in srgb, var(--st-text) 12%, transparent);
  color: var(--st-text);
}

.canvas-find__head { padding: 14px 12px 12px 18px; gap: 4px; }
.canvas-find__head h2 { font-size: 16px; font-weight: 650; }
.canvas-find__index { margin: 0 auto 0 6px; color: var(--st-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.canvas-find__search {
  flex: none;
  margin: 0 14px;
  height: 38px;
  padding: 0 4px 0 11px;
  border: 1px solid var(--st-border);
  border-radius: 11px;
  background: var(--st-hover);
  color: var(--st-muted);
}

.canvas-find__search:focus-within { border-color: color-mix(in srgb, var(--st-text) 42%, transparent); }
.canvas-find__search input { min-width: 0; flex: 1; color: var(--st-text); outline: none; user-select: text; }
.canvas-find__search input::-webkit-search-cancel-button { display: none; }
.canvas-find__options { padding: 10px 14px 10px 10px; }
.canvas-find__types {
  position: relative;
  margin-right: auto;
  min-width: 0;
}

.canvas-find__types button {
  max-width: 100%;
  padding: 6px 8px;
  font-size: 12px;
}

.canvas-find__types span:nth-child(2) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.canvas-find__type-menu {
  position: absolute;
  z-index: 2;
  top: calc(100% + 5px);
  left: 0;
  width: max(100%, 178px);
  max-height: min(300px, 100cqh - 154px);
  margin: 0;
  padding: 5px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--st-scroll) transparent;
  scroll-padding: 5px;
  border: 1px solid var(--st-float-border);
  border-radius: 13px;
  background: var(--st-pop);
  box-shadow: var(--st-shadow);
}

.canvas-find__type-menu li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  min-height: 36px;
  border-radius: 8px;
  color: var(--st-text-soft);
  font-size: 13px;
  cursor: pointer;
}
.canvas-find__type-menu li > span:nth-child(2) { flex: 1; }
.canvas-find__type-menu li.is-active { background: var(--st-hover); color: var(--st-text); }
.canvas-find__type-menu li[aria-selected="true"] { color: var(--st-text); font-weight: 600; }
@media (pointer: coarse) {
  .canvas-find__type-menu li { min-height: 44px; }
}
.canvas-find__views { gap: 2px; padding: 3px; border-radius: 10px; background: var(--st-hover); }
.canvas-find__views button { min-width: 32px; min-height: 24px; border-radius: 7px; }
.canvas-find__list {
  position: relative;
  min-height: 0;
  flex: 1;
  padding: 0 8px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--st-scroll) transparent;
  border-top: 1px solid var(--st-border);
}

.canvas-find__rows { display: grid; grid-template-columns: minmax(0,1fr); }
.canvas-find__row {
  position: relative;
  min-width: 0;
  gap: 0;
  margin-block: 2px;
  padding-left: calc(var(--depth) * 14px);
  border-radius: 11px;
}

.canvas-find__row.is-on { box-shadow: inset 2px 0 var(--st-text); }
.canvas-find button.canvas-find__target {
  flex: 1;
  height: 100%;
  min-width: 0;
  padding: 6px 10px;
  gap: 11px;
  text-align: start;
  border-radius: inherit;
}
.canvas-find__row.is-group .canvas-find__target { padding-left: 0; }
.canvas-find .process-thumb {
  display: grid;
  position: relative;
  place-items: center;
  flex: none;
  width: 48px;
  height: 38px;
  overflow: hidden;
  border-radius: 8px;
  background: var(--st-hover);
  color: var(--st-text-soft);
  font-size: 18px;
}
.canvas-find .process-thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.canvas-find .process-thumb img + .iconify { position: relative; color: white; filter: drop-shadow(0 1px 2px #000); }
.canvas-find__copy { display: grid; flex: 1; min-width: 0; gap: 3px; }
.canvas-find__copy > * { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
.canvas-find__copy strong { font-size: 13px; font-weight: 550; color: var(--st-text); }
.canvas-find__copy small { font-size: 12px; color: var(--st-muted); }
.canvas-find__locate { opacity: 0; }
.canvas-find__row:is(.is-on, :hover, :focus-within) .canvas-find__locate { opacity: 1; }

.canvas-find__list.is-grid .canvas-find__rows { grid-template-columns: repeat(3, minmax(0,1fr)); column-gap: 4px; }
.canvas-find__list.is-grid .canvas-find__row { padding: 0; }
.canvas-find__list.is-grid .canvas-find__target { display: grid; grid-template-rows: 1fr auto; padding: 5px; gap: 4px; justify-content: stretch; }
.canvas-find__list.is-grid .process-thumb { width: 100%; height: 100%; }
.canvas-find__list.is-grid .canvas-find__copy strong { font-size: 12px; padding-inline: 3px; }
.canvas-find__list.is-grid .canvas-find__fold { position: absolute; z-index: 1; left: 5px; top: 5px; }
.canvas-find__list.is-grid .is-on { box-shadow: inset 0 0 0 1px var(--st-text); }

.canvas-find__empty {
  padding: 40px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--st-text-soft);
}

.canvas-find__empty { display: grid; place-content: center; justify-items: center; height: 100%; gap: 10px; }
.canvas-find__empty button { padding: 0 12px; background: var(--st-hover); }
.canvas-find__foot {
  border-top: 1px solid var(--st-border);
  padding: 10px 16px;
  gap: 14px;
  color: var(--st-muted);
  font-size: 11px;
}
.canvas-find__foot button { min-height: 22px; padding-inline: 5px; }
.canvas-find__foot span { gap: 5px; }
.canvas-find__foot span:last-child { margin-left: auto; }
@media (max-height: 580px) {
  .canvas-find { left: 100px; top: 60px; bottom: 12px; height: auto; transform: none; }
}
/* 窄屏顶栏分成两排，给第二排的操作按钮留出空间。 */
@media (max-width: 860px) {
  .canvas-find { height: min(590px, 100% - 122px); top: auto; bottom: 12px; transform: none; }
}
@media (max-width: 540px) {
  .canvas-find { left: 10px; width: calc(100% - 20px); }
}
@media (max-height: 400px) {
  .canvas-find__head { padding-block: 6px; }
  .canvas-find__options { padding-block: 5px; }
  .canvas-find__type-menu { max-height: calc(100cqh - 135px); }
}
/* 矮横屏在按钮右侧展开，避免下方只够放一项。 */
@container (height < 290px) {
  .canvas-find__types { position: static; max-width: 112px; }
  .canvas-find__type-menu {
    inset: 8px 8px auto auto;
    width: min(178px, 100% - 136px);
    max-height: calc(100% - 16px);
  }
}
@media (pointer: coarse), (max-height: 480px) {
  .canvas-find__foot { display: none; }
  .canvas-find__search input { font-size: 16px; }
}
@media (prefers-reduced-motion: no-preference) {
  .canvas-find { animation: find-enter 140ms ease-out; }
  @keyframes find-enter {
    from { opacity: 0; translate: -5px 0; }
  }
}
</style>
