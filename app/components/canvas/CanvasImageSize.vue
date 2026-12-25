<script setup lang="ts">
import { imageSizeParts, type CanvasImageField } from '~/utils/canvas-image-spec'

const props = defineProps<{ field: CanvasImageField, value: string, invalid: boolean }>()
const emit = defineEmits<{ change: [value: string], input: [value: string] }>()
const { t } = useI18n()
const dimensions = computed(() => imageSizeParts(props.value))
const spec = computed(() => props.field.sizeSpec)
const limits = computed(() => {
  const s = spec.value
  if (!s)
    return ''
  const range = (label: string, min?: number, max?: number) => {
    if (min != null && max != null)
      return label + ' ' + min + '–' + max
    if (min != null)
      return label + ' ≥ ' + min
    if (max != null)
      return label + ' ≤ ' + max
    return ''
  }
  return [
    range('W', s.min_width, s.max_width), range('H', s.min_height, s.max_height),
    range('W × H', s.min_pixels, s.max_pixels), range('W/H', s.min_ratio, s.max_ratio),
    s.multiple_of ? t('canvas.inspector.sizeMultiple', { n: s.multiple_of }) : '',
  ].filter(Boolean).join(' · ')
})

function iconSize(option: string) {
  const { width, height } = imageSizeParts(option)
  const scale = Math.min(24 / Number(width), 17 / Number(height))
  return { width: Number(width) * scale + 'px', height: Number(height) * scale + 'px' }
}

function edit(axis: 'width' | 'height', event: Event) {
  const raw = (event.target as HTMLInputElement).value
  const width = axis === 'width' ? raw : dimensions.value.width
  const height = axis === 'height' ? raw : dimensions.value.height
  const separator = spec.value?.separator === '*' ? '*' : 'x'
  emit('input', width || height ? width + separator + height : '')
}
</script>

<template>
  <section>
    <h4>{{ t(field.label) }}</h4>
    <div v-if="field.options.length" class="canvas-inspector__ratios image-sizes">
      <button
        v-for="item in field.options"
        :key="item"
        type="button"
        :aria-pressed="value === item"
        :class="{ 'is-on': value === item }"
        @click="emit('change', item)"
      >
        <i v-if="imageSizeParts(item).width" :style="iconSize(item)" />
        {{ item === 'auto' ? t('canvas.timeline.auto') : item.replace(/(\d)[xX*](\d)/, '$1×$2') }}
      </button>
    </div>
    <template v-if="spec?.allow_custom">
      <div class="custom-size">
        <span>{{ t('canvas.inspector.customSize') }}</span>
        <input
          class="canvas-inspector__text" type="number" inputmode="numeric" placeholder="W" aria-label="W"
          :value="dimensions.width" :min="spec.min_width || 1" :max="spec.max_width" :aria-invalid="invalid"
          @input="edit('width', $event)" @change="emit('change', value)"
        >
        <span>×</span>
        <input
          class="canvas-inspector__text" type="number" inputmode="numeric" placeholder="H" aria-label="H"
          :value="dimensions.height" :min="spec.min_height || 1" :max="spec.max_height" :aria-invalid="invalid"
          @input="edit('height', $event)" @change="emit('change', value)"
        >
      </div>
      <p v-if="limits" class="canvas-inspector__note">{{ limits }}</p>
      <p v-if="invalid" class="size-error" role="alert">{{ t('canvas.inspector.invalidSize') }}</p>
    </template>
  </section>
</template>

<style scoped>
.canvas-inspector__ratios.image-sizes {
  grid-template-columns: repeat(auto-fit, minmax(78px, 1fr));
}
.image-sizes button {
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.custom-size {
  display: grid;
  grid-template-columns: minmax(88px, 1.2fr) minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.custom-size input {
  width: 100%;
  min-width: 0;
}
.custom-size input[aria-invalid="true"] {
  border-color: var(--st-danger, #d34343);
}
.size-error {
  margin: 0;
  color: var(--st-danger, #d34343);
  font-size: 12px;
}
</style>
