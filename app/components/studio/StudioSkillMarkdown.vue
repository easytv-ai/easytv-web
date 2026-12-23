<script setup lang="ts">
const props = withDefaults(defineProps<{
  modelValue: string
  view?: 'preview' | 'code'
  readonly?: boolean
  placeholder?: string
  /** 编辑态左侧目录；详情只展示正文 */
  tree?: boolean
}>(), {
  view: 'code',
  readonly: false,
  placeholder: '',
  tree: true,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  blur: []
}>()

const { t } = useI18n()
const gutterEl = ref<HTMLElement | null>(null)
const areaEl = ref<HTMLElement | null>(null)
const measureEl = ref<HTMLElement | null>(null)
const gutterHeights = ref<number[]>([])

const lineCount = computed(() => {
  const text = props.modelValue.replace(/\s+$/, '')
  if (!text)
    return 0
  return text.split('\n').length
})

const sourceLines = computed(() => {
  const lines = (props.modelValue || '').split('\n')
  return lines.length ? lines : ['']
})

const gutterLines = computed(() => {
  const fallback = gutterHeights.value[0] || 20
  return sourceLines.value.map((_, i) => ({
    n: i + 1,
    height: gutterHeights.value[i] || fallback,
  }))
})

function measureGutter() {
  const measure = measureEl.value
  const area = areaEl.value
  if (!measure)
    return
  if (area) {
    const style = getComputedStyle(area)
    const pad = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
    measure.style.width = `${Math.max(0, area.clientWidth - pad)}px`
  }
  measure.replaceChildren()
  const frag = document.createDocumentFragment()
  for (const line of sourceLines.value) {
    const row = document.createElement('div')
    row.textContent = line.length ? line : ' '
    frag.appendChild(row)
  }
  measure.appendChild(frag)
  gutterHeights.value = Array.from(measure.children, el => Math.max((el as HTMLElement).offsetHeight, 1))
  measure.replaceChildren()
}

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
  nextTick(() => {
    measureGutter()
    onScroll()
  })
}

function onScroll() {
  if (gutterEl.value && areaEl.value)
    gutterEl.value.scrollTop = areaEl.value.scrollTop
}

let resizeObserver: ResizeObserver | undefined

onMounted(() => {
  resizeObserver = new ResizeObserver(() => measureGutter())
  nextTick(() => {
    measureGutter()
    if (areaEl.value)
      resizeObserver?.observe(areaEl.value)
  })
})

onUnmounted(() => {
  resizeObserver?.disconnect()
})

watch(() => props.modelValue, () => nextTick(measureGutter))

watch(() => [props.view, props.readonly], () => {
  nextTick(() => {
    measureGutter()
    if (!resizeObserver)
      return
    resizeObserver.disconnect()
    if (areaEl.value)
      resizeObserver.observe(areaEl.value)
  })
})
</script>

<template>
  <div class="skill-md" :class="{ 'is-tree': tree, 'is-readonly': readonly }">
    <aside v-if="tree" class="skill-md__tree">
      <div class="skill-md__tree-head">{{ t('studio.skillEditor.mdDir') }}</div>
      <div class="skill-md__file is-on">
        <UIcon name="i-lucide-file-text" class="size-3.5" />
        <span>{{ t('studio.skillEditor.mdFile') }}</span>
        <em v-if="lineCount">+{{ lineCount }}</em>
      </div>
    </aside>
    <div class="skill-md__main">
      <v-md-preview v-if="view === 'preview'" class="skill-md__preview" :text="modelValue || placeholder" />
      <div v-else class="skill-md__code">
        <div ref="gutterEl" class="skill-md__gutter" aria-hidden="true">
          <span v-for="line in gutterLines" :key="line.n" :style="{ height: `${line.height}px` }">{{ line.n }}</span>
        </div>
        <div class="skill-md__body">
          <div ref="measureEl" class="skill-md__measure" aria-hidden="true" />
          <textarea
            v-if="!readonly"
            ref="areaEl"
            :value="modelValue"
            :placeholder="placeholder"
            maxlength="30000"
            spellcheck="false"
            wrap="soft"
            @input="onInput"
            @scroll="onScroll"
            @blur="emit('blur')"
          />
          <pre v-else ref="areaEl" class="skill-md__source" @scroll="onScroll">{{ modelValue || placeholder }}</pre>
        </div>
      </div>
    </div>
  </div>
</template>
