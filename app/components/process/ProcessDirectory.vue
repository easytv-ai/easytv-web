<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import { CANVAS_NODE_ITEMS } from '~/utils/canvas-node-kinds'
import { processDirectory, type ProcessNode } from '~/utils/process-directory'

const props = defineProps<{ nodes: ProcessNode[], title: string, selected: string }>()
const emit = defineEmits<{ close: [], locate: [id: string] }>()
const { t } = useI18n()
const query = ref('')
const filter = ref('')
const filterOpen = ref(false)
const grid = ref(false)
const settings = ref<HTMLElement>()
const menuOpen = ref(false)
const searching = ref(false)
const searchBox = ref<HTMLInputElement>()
const list = ref<HTMLElement>()
const folded = ref(new Set<string>())
const items = computed(() => props.nodes.filter(n => n.kind !== 'group'))
const groups = computed(() => props.nodes.filter(n => n.kind === 'group'))
const filterItems = computed(() => {
  const kinds = new Set(items.value.map(n => n.kind))
  const options = [{ kind: '', label: '全部' }, ...CANVAS_NODE_ITEMS.filter(item => kinds.has(item.kind))]
  for (const kind of kinds) {
    if (!options.some(item => item.kind === kind))
      options.push({ kind, label: '其他' })
  }
  return options.map(({ kind, label }) => ({
    label: t(label),
    type: 'checkbox' as const,
    checked: filter.value === kind,
    onSelect: () => { filter.value = kind },
  }))
})
const filterTitle = computed(() => [t('watch.process.type'), filterItems.value.find(item => item.checked)?.label].join(' · '))
const rows = computed(() => processDirectory(props.nodes, filter.value, query.value, folded.value))
watch([query, filter], () => folded.value.clear())

function toggle(id: string) {
  if (folded.value.has(id))
    folded.value.delete(id)
  else
    folded.value.add(id)
}

onClickOutside(settings, () => { menuOpen.value = false })
function toggleSearch() {
  searching.value = !searching.value
  if (searching.value)
    void nextTick(() => searchBox.value?.focus())
  else
    query.value = ''
}
function escape() {
  if (filterOpen.value)
    filterOpen.value = false
  else if (menuOpen.value)
    menuOpen.value = false
  else if (searching.value)
    toggleSearch()
  else
    emit('close')
}
watch(() => props.selected, async (id) => {
  if (!id)
    return
  const parents = new Map(props.nodes.map(n => [n.id, n.parent_id]))
  const seen = new Set<string>()
  let parent = parents.get(id)
  while (parent && !seen.has(parent)) {
    seen.add(parent)
    folded.value.delete(parent)
    parent = parents.get(parent)
  }
  await nextTick()
  list.value?.querySelector('.is-on')?.scrollIntoView({ block: 'nearest' })
})

const width = ref(320)
function resize(event: PointerEvent) {
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  const start = width.value
  const move = (e: PointerEvent) => {
    width.value = Math.min(480, Math.max(220, start + e.clientX - event.clientX))
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), { once: true })
}
</script>

<template>
  <aside class="process-directory" :style="{ width: width + 'px' }" @keydown.esc.stop="escape">
    <h1 :title="title">{{ title }}</h1>
    <div class="process-options">
      <button type="button" :title="t('watch.process.search')" :aria-label="t('watch.process.search')" :aria-expanded="searching" @click="toggleSearch">
        <UIcon :name="searching ? 'i-lucide-x' : 'i-lucide-search'" />
      </button>
      <label v-if="searching" class="process-search">
        <input ref="searchBox" v-model="query" type="search" :placeholder="t('watch.process.search')" :aria-label="t('watch.process.search')">
      </label>
      <UDropdownMenu
        v-model:open="filterOpen" :items="filterItems" :modal="false" :portal="false"
        :content="{ align: searching ? 'end' : 'start', sideOffset: 4, loop: true }"
        :ui="{ content: 'process-filter-menu', group: 'p-1.5', item: 'h-9 items-center px-2 text-sm cursor-pointer before:hidden', itemTrailingIcon: 'size-4' }"
      >
        <button type="button" class="process-filter" :class="{ 'is-on': filter }" :title="filterTitle" :aria-label="filterTitle">
          <UIcon name="i-lucide-list-filter" />
        </button>
      </UDropdownMenu>
      <div ref="settings" class="process-display">
        <button type="button" :aria-expanded="menuOpen" :aria-label="t('watch.process.display')" :title="t('watch.process.display')" @click="menuOpen = !menuOpen">
          <UIcon :name="grid ? 'i-lucide-layout-grid' : 'i-lucide-list'" />
        </button>
        <div v-if="menuOpen" class="process-display-menu" @click="menuOpen = false">
          <button type="button" :aria-pressed="!grid" @click="grid = false">
            <UIcon name="i-lucide-list" />{{ t('列表') }}<UIcon v-if="!grid" name="i-lucide-check" />
          </button>
          <button type="button" :aria-pressed="grid" @click="grid = true">
            <UIcon name="i-lucide-layout-grid" />{{ t('宫格') }}<UIcon v-if="grid" name="i-lucide-check" />
          </button>
          <template v-if="groups.length">
            <button type="button" @click="folded.clear()"><UIcon name="i-lucide-chevrons-up-down" />{{ t('watch.process.expandAll') }}</button>
            <button type="button" @click="folded = new Set(groups.map(g => g.id))"><UIcon name="i-lucide-chevrons-down-up" />{{ t('watch.process.collapseAll') }}</button>
          </template>
        </div>
      </div>
    </div>
    <div ref="list" class="process-scroll">
      <div class="process-rows" :class="{ 'is-grid': grid }">
        <div v-for="{ node, depth } in rows" :key="node.id" class="process-row" :class="{ 'is-group': node.kind === 'group', 'is-on': selected === node.id }" :style="{ '--depth': Math.min(depth, 4) }">
          <button v-if="node.kind === 'group'" type="button" :aria-expanded="!folded.has(node.id)" :aria-label="node.label || t('节点')" @click="toggle(node.id)">
            <UIcon :name="folded.has(node.id) ? 'i-lucide-chevron-right' : 'i-lucide-chevron-down'" />
          </button>
          <button type="button" class="process-target" :title="node.label" :aria-label="t('定位到节点') + ' ' + (node.label || t('未命名'))" @click="emit('locate', node.id)">
            <ProcessThumb :node="node" />
            <span class="process-label">{{ node.label || t('未命名') }}</span>
            <UIcon v-if="!grid" name="i-lucide-navigation" class="process-locate" />
          </button>
        </div>
      </div>
      <p v-if="!rows.length" class="process-empty">{{ t('common.shared.noMatch') }}</p>
    </div>
    <footer>
      <button type="button" :aria-label="t('收起菜单')" :title="t('收起菜单')" @click="emit('close')"><UIcon name="i-lucide-panel-left-close" /></button>
      {{ t('{n} 个节点', { n: items.length }) }}
    </footer>
    <div class="process-resize" @pointerdown="resize" />
  </aside>
</template>
