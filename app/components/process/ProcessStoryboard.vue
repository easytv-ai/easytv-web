<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import type { WorkProcess } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { storyboardDuration, storyboardMedia, type BoardKind } from '~/utils/process-storyboard'
import ProcessPrompt from './ProcessPrompt.vue'

const props = defineProps<{ graph: WorkProcess }>()
const selected = defineModel<string>('selected', { required: true })
const { t } = useI18n()
const { open, preview } = useShareMediaPreview()
const media = computed(() => storyboardMedia(props.graph.nodes))
const current = computed(() => media.value.find(item => item.node.id === selected.value))
const search = ref('')
const searching = ref(false)
const searchBox = ref<HTMLInputElement>()
const filters = reactive<Record<BoardKind, string>>({ audio: '', image: '', video: '' })
const folded = reactive(new Set<BoardKind>())
const trail = ref(current.value ? ['', selected.value] : [''])
const index = ref(trail.value.length - 1)
const player = ref<HTMLMediaElement>()
const sections = computed(() => {
  const query = search.value.trim().toLowerCase()
  const matches = media.value.filter(item => !query || item.node.label?.toLowerCase().includes(query))
  const titles = { audio: t('音频'), image: t('图片'), video: t('视频') }
  const categories = {
    audio: {},
    image: { character: t('角色'), scene: t('场景'), object: t('watch.process.objects'), other: t('其他') },
    video: { clip: t('watch.process.clips'), final: t('成片') },
  }
  return (['audio', 'image', 'video'] as const).map((kind) => {
    const all = matches.filter(item => item.kind === kind)
    const items = all.filter(item => !filters[kind] || item.category === filters[kind])
    return { kind, title: titles[kind], categories: Object.entries(categories[kind]), count: all.length, items }
  }).filter(section => section.count)
})

function navigate(id: string) {
  if (id === selected.value)
    return
  trail.value.splice(index.value + 1, Infinity, id)
  go(1)
}
function go(step: number) {
  const next = index.value + step
  if (next < 0 || next >= trail.value.length)
    return
  index.value = next
  selected.value = trail.value[next] || ''
}
function toggleSearch() {
  searching.value = !searching.value
  if (searching.value)
    void nextTick(() => searchBox.value?.focus())
  else
    search.value = ''
}
watch(() => preview.value.open, (on) => {
  if (on)
    player.value?.pause()
})
useEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || preview.value.open || document.fullscreenElement)
    return
  if (searching.value)
    toggleSearch()
  else if (current.value)
    navigate('')
}, { capture: true })

function time(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
}
</script>

<template>
  <div class="process-assets">
    <header class="process-assets-bar">
      <button :disabled="index === 0" :aria-label="t('watch.process.back')" @click="go(-1)"><UIcon name="i-lucide-chevron-left" /></button>
      <button :disabled="index + 1 >= trail.length" :aria-label="t('watch.process.forward')" @click="go(1)"><UIcon name="i-lucide-chevron-right" /></button>
      <strong>{{ t('watch.process.assets') }}</strong>
      <input v-if="searching" ref="searchBox" v-model="search" type="search" :placeholder="t('watch.process.searchName')" :aria-label="t('watch.process.searchName')">
      <button :aria-label="t('watch.process.searchName')" :aria-expanded="searching" @click="toggleSearch">
        <UIcon :name="searching ? 'i-lucide-x' : 'i-lucide-search'" />
      </button>
    </header>
    <div class="process-browser" :class="{ 'has-detail': current }">
      <div class="process-board" :class="{ 'has-audio': !current && sections.length > 1 && sections[0]?.kind === 'audio' }">
        <section
          v-for="section in sections" :key="section.kind" :class="['process-' + section.kind, { 'is-folded': folded.has(section.kind) }]"
        >
          <header>
            <strong>{{ section.title }} <small>{{ section.count }}</small></strong>
            <div v-if="section.categories.length" class="process-categories">
              <button :aria-pressed="!filters[section.kind]" @click="filters[section.kind] = ''">{{ t('全部') }}</button>
              <button v-for="[key, label] in section.categories" :key="key" :aria-pressed="filters[section.kind] === key" @click="filters[section.kind] = key">{{ label }}</button>
            </div>
            <button :aria-label="section.title" :aria-expanded="!folded.has(section.kind)" @click="folded.has(section.kind) ? folded.delete(section.kind) : folded.add(section.kind)">
              <UIcon :name="folded.has(section.kind) ? 'i-lucide-chevron-right' : 'i-lucide-chevron-down'" />
            </button>
          </header>
          <div v-show="!folded.has(section.kind)" class="process-gallery">
            <button
              v-for="{ node } in section.items" :key="node.id" type="button" :aria-pressed="current?.node.id === node.id"
              :title="node.label" @click="navigate(node.id)"
            >
              <ProcessThumb :node="node" large />
              <span class="process-label">{{ node.label || t('未命名') }}</span>
              <small v-if="section.kind !== 'image' && storyboardDuration(node)">
                {{ section.kind === 'audio' ? time(storyboardDuration(node)) : t('watch.process.seconds', { n: storyboardDuration(node) }) }}
              </small>
            </button>
            <p v-if="!section.items.length" class="process-empty">{{ t('common.shared.noMatch') }}</p>
          </div>
        </section>
        <p v-if="!sections.length" class="process-empty">{{ search ? t('common.shared.noMatch') : t('watch.process.empty') }}</p>
      </div>
      <section v-if="current" :key="current.node.id" class="process-detail">
        <header>
          <strong class="process-label">{{ current.node.label || t('未命名') }}</strong>
          <button :aria-label="t('关闭')" @click="navigate('')"><UIcon name="i-lucide-x" /></button>
        </header>
        <button v-if="current.kind === 'image'" class="process-still" :aria-label="t('查看大图')" @click="open('image', resolveMediaUrl(current.node.content))">
          <img :src="resolveMediaUrl(current.node.content)" :alt="current.node.label">
        </button>
        <video v-else-if="current.kind === 'video'" ref="player" controls playsinline preload="metadata" :src="resolveMediaUrl(current.node.content)" />
        <audio v-else ref="player" controls :src="resolveMediaUrl(current.node.content)" />
        <ProcessPrompt :graph="graph" :node="current.node" />
      </section>
    </div>
  </div>
</template>
