<script setup lang="ts">
import { useEventListener, useResizeObserver } from '@vueuse/core'
import type { GenerationModel } from '~/types/creative'
import { shortModelName } from '~/utils/model-name'

const props = defineProps<{
  kind: 'add' | 'genmodel' | 'model' | 'auto'
  root: HTMLElement | null
  home?: boolean
  /** 首页 / 技能页选模型：贴在按钮右侧并垂直居中，和技能面板同一侧。 */
  beside?: boolean
  rows: GenerationModel[]
  price: (model: GenerationModel) => string
  loading: boolean
  media: 'image' | 'video'
  selected: string
  smartMatch: boolean
  autoGenerate: boolean
}>()
const emit = defineEmits<{
  close: []
  upload: []
  library: []
  media: [type: 'image' | 'video']
  smart: []
  automaticText: []
  select: [item: GenerationModel]
  generate: [auto: boolean]
  retry: []
}>()

const { t } = useI18n()
const menu = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const search = ref<HTMLInputElement | null>(null)
const query = ref('')
const heading = computed(() => ({
  add: t('canvas.chat.addAttachment'),
  genmodel: t('canvas.chat.picker.media'),
  model: t('canvas.chat.picker.text'),
  auto: t('canvas.chat.picker.mode'),
})[props.kind])
const tabs = ['video', 'image'] as const
const options = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return props.rows.filter(item => !keyword || [shortModelName(item), item.model].some(value => value.toLowerCase().includes(keyword)))
})

// 优先贴着输入框上缘，保留草稿。软键盘挤压可用高度时才退到工具行上方。
let trigger: HTMLElement | null = null
const toolbar = ref<HTMLElement | null>(null)
function placeBeside() {
  const panel = menu.value
  if (!panel || !trigger)
    return
  const hit = trigger.getBoundingClientRect()
  const view = window.visualViewport
  const left = view?.offsetLeft ?? 0
  const top = view?.offsetTop ?? 0
  const viewportWidth = view?.width ?? window.innerWidth
  const viewportHeight = view?.height ?? window.innerHeight
  const pad = 12
  const gap = 10
  const width = Math.min(384, viewportWidth - pad * 2)
  panel.style.width = `${Math.round(width)}px`
  panel.style.maxHeight = `${Math.floor(viewportHeight - pad * 2)}px`
  panel.style.bottom = 'auto'
  const height = Math.min(panel.offsetHeight || 448, viewportHeight - pad * 2)
  let viewLeft = hit.right + gap
  const maxLeft = Math.max(left + pad, left + viewportWidth - width - pad)
  if (viewLeft > maxLeft)
    viewLeft = maxLeft
  if (viewLeft < left + pad)
    viewLeft = left + pad
  const maxTop = Math.max(top + pad, top + viewportHeight - height - pad)
  let viewTop = hit.top + hit.height / 2 - height / 2
  viewTop = Math.min(Math.max(top + pad, viewTop), maxTop)
  panel.style.left = `${Math.round(viewLeft)}px`
  panel.style.top = `${Math.round(viewTop)}px`
}

function place() {
  const panel = menu.value
  if (!panel || !trigger)
    return
  if (props.beside) {
    placeBeside()
    return
  }
  const box = toolbar.value?.closest('.canvas-chat__input')?.getBoundingClientRect()
  if (!box)
    return
  const hit = trigger.getBoundingClientRect()
  const view = window.visualViewport
  const left = view?.offsetLeft ?? 0
  const top = view?.offsetTop ?? 0
  const viewportWidth = view?.width ?? window.innerWidth
  const width = Math.min(box.width, viewportWidth - 16, 384)
  const x = Math.max(box.left, Math.min(hit.left - 10, box.right - width))
  const minRoom = props.kind === 'add' || props.kind === 'auto' ? 230 : 288
  const anchor = box.top - top >= minRoom ? box.top : hit.top
  const edge = Math.min(anchor - 10, top + (view?.height ?? window.innerHeight) - 8)
  panel.style.width = Math.round(width) + 'px'
  panel.style.left = Math.round(Math.max(left + 8, Math.min(x, left + viewportWidth - width - 8))) + 'px'
  if (props.home) {
    // 首页在页面上方，还会随作品流滚动。选空间更大的一侧，列表在面板内滚动。
    const bottom = top + (view?.height ?? window.innerHeight)
    const below = bottom - hit.bottom - 18
    const above = hit.top - top - 18
    const down = below >= above
    const height = Math.min(bottom - top - 16, Math.max(minRoom, above, below))
    panel.style.maxHeight = Math.floor(height) + 'px'
    panel.style.top = down ? Math.round(Math.min(hit.bottom + 10, bottom - height - 8)) + 'px' : 'auto'
    panel.style.bottom = down ? 'auto' : Math.round(window.innerHeight - Math.max(hit.top - 10, top + height + 8)) + 'px'
    return
  }
  panel.style.bottom = Math.round(window.innerHeight - edge) + 'px'
  panel.style.maxHeight = Math.max(0, Math.floor(edge - top - 8)) + 'px'
}

function revealSelection() {
  const el = list.value
  if (!el)
    return
  const active = el.querySelector<HTMLElement>('[aria-pressed="true"]')
  // 默认从第一行开始，仅在选中项超出首屏时滚到能完整显示它的位置。
  el.scrollTop = active ? Math.max(0, active.offsetTop + active.offsetHeight - el.clientHeight) : 0
}
watch(() => props.media, () => {
  query.value = ''
  nextTick(revealSelection)
})
watch(() => [props.loading, props.selected], () => nextTick(revealSelection))
watch(query, (value) => {
  if (!value)
    nextTick(revealSelection)
  else if (list.value)
    list.value.scrollTop = 0
})

onMounted(() => {
  toolbar.value = props.root?.querySelector<HTMLElement>('.canvas-chat__input-bar') ?? null
  trigger = toolbar.value?.querySelector<HTMLElement>('.canvas-chat__pop-trigger.is-on') ?? null
  place()
  revealSelection()
  if (trigger?.matches(':focus-visible'))
    (search.value || menu.value)?.focus({ preventScroll: true })
})
useResizeObserver(() => [toolbar.value, props.root], place)
useEventListener(() => props.home || props.beside ? window : toolbar.value, 'scroll', (event) => {
  if (event.target instanceof Node && menu.value?.contains(event.target))
    return
  place()
}, { capture: true, passive: true })
useEventListener('resize', place)
useEventListener(() => window.visualViewport, ['resize', 'scroll'], place)

onBeforeUnmount(() => {
  if (menu.value?.contains(document.activeElement))
    trigger?.focus({ preventScroll: true })
})

function moveFocus(event: KeyboardEvent) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
    return
  const buttons = Array.from(menu.value?.querySelectorAll<HTMLButtonElement>('[data-option]') || [])
  if (!buttons.length)
    return
  event.preventDefault()
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  const down = event.key === 'ArrowDown'
  const next = index < 0 ? (down ? 0 : buttons.length - 1) : (index + (down ? 1 : -1) + buttons.length) % buttons.length
  buttons[next]?.focus()
}
</script>

<template>
  <Teleport to="body">
    <section
      ref="menu"
      class="canvas-chat__pop chat-menu"
      :class="'is-' + kind"
      role="dialog"
      :aria-label="heading"
      tabindex="-1"
      @keydown.stop="moveFocus"
      @wheel.stop
    >
      <header class="menu-head">
        <h3>{{ heading }}</h3>
        <button
          v-if="kind === 'genmodel'"
          type="button"
          class="matching"
          role="switch"
          :aria-checked="smartMatch"
          :title="t('canvas.chat.smartMatchDesc')"
          @click="emit('smart')"
        >
          <UIcon name="i-lucide-sparkles" class="size-3.5" />
          {{ t('canvas.chat.smartMatch') }}
          <span class="switch" aria-hidden="true" />
        </button>
        <button v-else type="button" class="icon-button" :aria-label="t('关闭')" @click="emit('close')">
          <UIcon name="i-lucide-x" class="size-4" />
        </button>
      </header>

      <div v-if="kind === 'add'" class="choices">
        <button type="button" data-option @click="emit('upload')">
          <span class="glyph"><UIcon name="i-lucide-upload" /></span>
          <span><strong>{{ t('common.shared.localUpload') }}</strong><small>{{ t('canvas.chat.picker.uploadHint') }}</small></span>
          <UIcon name="i-lucide-chevron-right" class="size-4" />
        </button>
        <button type="button" data-option @click="emit('library')">
          <span class="glyph"><UIcon name="i-lucide-folder-open" /></span>
          <span><strong>{{ t('canvas.chat.addFromLibrary') }}</strong><small>{{ t('canvas.chat.picker.libraryHint') }}</small></span>
          <UIcon name="i-lucide-chevron-right" class="size-4" />
        </button>
      </div>
      <div v-else-if="kind === 'auto'" class="choices">
        <button v-for="auto in [false, true]" :key="String(auto)" type="button" data-option :aria-pressed="autoGenerate === auto" @click="emit('generate', auto)">
          <span class="glyph"><UIcon :name="auto ? 'i-lucide-sparkles' : 'i-lucide-hand'" /></span>
          <span>
            <strong>{{ auto ? t('canvas.chat.autoGen') : t('canvas.chat.manualGen') }}</strong>
            <small>{{ auto ? t('canvas.chat.agentAutoSpend') : t('canvas.chat.agentAskFirst') }}</small>
          </span>
          <span class="radio" aria-hidden="true" />
        </button>
      </div>
      <template v-else>
        <div v-if="kind === 'genmodel'" class="media-tabs" role="group" :aria-label="t('canvas.chat.imageVideoModels')">
          <button v-for="type in tabs" :key="type" type="button" :aria-pressed="media === type" @click="emit('media', type)">
            <UIcon :name="type === 'video' ? 'i-lucide-video' : 'i-lucide-image'" class="size-4" />
            {{ type === 'video' ? t('视频') : t('图片') }}
          </button>
        </div>
        <div v-else class="choices text-auto">
          <button type="button" data-option :aria-pressed="!selected" @click="emit('automaticText')">
            <span class="glyph"><UIcon name="i-lucide-sparkles" /></span>
            <span><strong>{{ t('自动') }}</strong><small>{{ t('canvas.chat.smartMatchDesc') }}</small></span>
            <span class="radio" aria-hidden="true" />
          </button>
        </div>

        <div v-if="rows.length > 5" class="search">
          <UIcon name="i-lucide-search" class="size-4" />
          <input ref="search" v-model="query" :placeholder="t('canvas.chat.picker.search')" :aria-label="t('canvas.chat.picker.search')" autocomplete="off">
          <button v-if="query" type="button" class="icon-button" :aria-label="t('canvas.chat.picker.clearSearch')" @click="query = ''; search?.focus()">
            <UIcon name="i-lucide-x" class="size-3.5" />
          </button>
          <span v-else aria-hidden="true">{{ rows.length }}</span>
        </div>
        <div ref="list" class="model-list" :class="{ 'is-long': rows.length > 5 }" :aria-busy="loading">
          <div v-if="loading" class="status" role="status">
            <UIcon name="i-lucide-loader-circle" class="size-5 animate-spin" />
            {{ t('加载中…') }}
          </div>
          <div v-else-if="!options.length" class="status" role="status">
            <UIcon name="i-lucide-search" class="size-5" />
            {{ query ? t('canvas.styleLibrary.noModelMatch') : t('canvas.chat.model.emptyCategory') }}
            <button v-if="!query" type="button" @click="emit('retry')">{{ t('canvas.chat.picker.retry') }}</button>
          </div>
          <button
            v-for="row in options"
            v-else
            :key="row.model"
            type="button"
            data-option
            :aria-pressed="row.model === selected"
            class="model"
            @click="emit('select', row)"
          >
            <span class="mark">
              <CanvasModelIcon :icon="row.icon" :fallback="shortModelName(row)" />
              <span v-if="row.model === selected" class="check"><UIcon name="i-lucide-check" /></span>
            </span>
            <strong>{{ shortModelName(row) }}</strong>
            <small>{{ price(row) }}</small>
          </button>
        </div>
      </template>
    </section>
  </Teleport>
</template>

<style scoped>
.chat-menu {
  --tint: color-mix(in srgb, var(--st-text) 9%, transparent);
  --quiet: color-mix(in srgb, var(--st-text-soft) 52%, var(--st-muted));
  position: fixed;
  z-index: 80;
  left: -9999px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid color-mix(in srgb, var(--st-text) 14%, transparent);
  border-radius: 20px;
  background: var(--st-pop);
  box-shadow: 0 16px 48px rgb(0 0 0 / 22%), 0 3px 10px rgb(0 0 0 / 9%);
  color: var(--st-text);
  font-size: 13px;
  line-height: 1.45;
  text-align: start;
  scrollbar-width: thin;
}

.chat-menu button {
  cursor: pointer;
  color: inherit;
}

.chat-menu button:focus-visible {
  outline: 2px solid var(--st-text);
  outline-offset: -2px;
}

.menu-head, .matching, .media-tabs, .media-tabs button, .search {
  display: flex;
  align-items: center;
  gap: 8px;
}

.menu-head {
  justify-content: space-between;
  min-height: 28px;
  margin-inline: 5px 1px;
}

.menu-head h3 {
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.chat-menu .matching {
  gap: 6px;
  min-height: 30px;
  padding: 0 4px;
  border-radius: 8px;
  color: var(--st-text-soft);
  font-size: 12px;
  font-weight: 500;
}

.chat-menu .matching[aria-checked="true"] {
  color: var(--st-text);
}

.switch {
  display: flex;
  width: 32px;
  flex: none;
  margin-left: 3px;
  padding: 3px;
  border-radius: 12px;
  background: var(--st-switch);
}

.switch::before {
  content: "";
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: white;
  box-shadow: 0 1px 3px rgb(0 0 0 / 20%);
}

[aria-checked="true"] .switch {
  background: var(--st-on);
}

[aria-checked="true"] .switch::before {
  background: var(--st-on-text);
  transform: translateX(12px);
}

.icon-button, .glyph, .check {
  display: grid;
  place-items: center;
  flex: none;
}

.chat-menu .icon-button {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: var(--quiet);
}

.icon-button:hover, .matching:hover {
  background: var(--st-hover);
}

.media-tabs {
  padding: 3px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--st-text) 5%, transparent);
}

.media-tabs button {
  min-width: 0;
  flex: 1;
  min-height: 34px;
  justify-content: center;
  padding: 5px 8px;
  border-radius: 9px;
  color: var(--st-text-soft);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.media-tabs button[aria-pressed="true"] {
  color: var(--st-text);
  background: var(--st-elevated);
  box-shadow: inset 0 0 0 1px var(--st-border), 0 1px 4px rgb(0 0 0 / 9%);
  font-weight: 600;
}

.search {
  flex: none;
  height: 36px;
  gap: 8px;
  padding: 0 5px 0 10px;
  border: 1px solid var(--st-border);
  border-radius: 10px;
  color: var(--quiet);
}

.search:focus-within {
  border-color: color-mix(in srgb, var(--st-text) 45%, transparent);
  box-shadow: 0 0 0 2px var(--tint);
}

.search input {
  flex: 1;
  min-width: 0;
  height: 100%;
  outline: none;
  color: var(--st-text);
  background: transparent;
}

.search input::placeholder { color: var(--quiet); }
.search > span:last-child { padding-right: 6px; font-variant-numeric: tabular-nums; }

.choices {
  display: grid;
  gap: 6px;
}

.choices button, .model {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  width: 100%;
  align-items: center;
  gap: 11px;
  padding: 9px 10px;
  text-align: start;
  border-radius: 12px;
}

.choices button {
  min-height: 66px;
  padding: 12px;
  background: color-mix(in srgb, var(--st-text) 3.5%, transparent);
}

.choices button > .iconify { color: var(--quiet); }
.choices strong, .model strong { font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
.choices small, .model small { display: block; font-size: 12px; color: var(--quiet); }
.choices small { margin-top: 3px; }

.glyph {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background: var(--tint);
  color: var(--st-text);
  font-size: 18px;
}

.radio {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1.5px solid var(--st-muted);
}

[aria-pressed="true"] .radio { border: 5px solid var(--st-on); }

.model-list {
  position: relative;
  min-height: 76px;
  max-height: 320px;
  overflow: hidden auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--st-scroll) transparent;
  margin: -2px -5px -4px 0;
  padding-right: 5px;
}

.model-list.is-long { height: 288px; }

.model small {
  font-variant-numeric: tabular-nums;
  text-align: end;
  max-width: 9em;
  overflow-wrap: anywhere;
}

.mark {
  position: relative;
  display: flex;
}

.mark :deep(.canvas-chat__model-logo) {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  font-size: 14px;
}

.mark :deep(.is-mark) {
  background: var(--tint);
  color: var(--st-text-soft);
}

.check {
  position: absolute;
  right: -4px;
  bottom: -3px;
  width: 15px;
  height: 15px;
  border: 1px solid var(--st-pop);
  border-radius: 50%;
  color: var(--st-on-text);
  background: var(--st-on);
  font-size: 10px;
}

.choices button:hover, .model:hover, .media-tabs button[aria-pressed="false"]:hover {
  background: var(--st-hover);
  color: var(--st-text);
}

.choices button[aria-pressed="true"], .model[aria-pressed="true"] {
  background: var(--tint);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--st-text) 22%, transparent);
}

.model[aria-pressed="true"] small { color: var(--st-text); }

.status {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 8px;
  padding: 20px;
  color: var(--quiet);
}

.status button { color: var(--st-text); text-decoration: underline; text-underline-offset: 3px; }

@media (prefers-reduced-motion: no-preference) {
  .chat-menu { animation: chat-menu-open 145ms ease-out; }
  .switch::before { transition: transform 140ms ease; }
  .chat-menu button { transition: background-color 120ms ease, color 120ms ease; }
}

@keyframes chat-menu-open {
  from { opacity: 0; transform: translateY(5px); }
}

@media (max-width: 480px) {
  .search input { font-size: 16px; }
  .chat-menu { padding: 10px; }
  .model { gap: 8px; padding-inline: 7px; }
}
</style>
