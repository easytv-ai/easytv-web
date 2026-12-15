<script setup lang="ts">
import type { WorkProcess } from '~/types/creative'
import type { ProcessNode } from '~/utils/process-directory'
import { resolveCatalogModelId } from '~/utils/canvas-catalog-model'
import { processPromptParts, processReferences } from '~/utils/process-preview'
import CanvasModelIcon from '~/components/canvas/CanvasModelIcon.vue'

const props = defineProps<{ node: ProcessNode, graph: WorkProcess }>()
const { t } = useI18n()
const { open } = useShareMediaPreview()
const { models, ensure, displayName } = useModelDisplayName()
watch(() => props.node.model, (id) => {
  if (id)
    void ensure()
}, { immediate: true })
const modelIcon = computed(() => {
  const { kind, model } = props.node
  const type = kind === 'panorama' ? 'image' : kind === 'director' ? 'video' : kind
  const id = resolveCatalogModelId(model, models.value, { type })
  return models.value.find(item => item.model === id)?.icon
})
const references = computed(() => processReferences(props.node, props.graph))
const prompt = computed(() => (props.node.kind === 'text' ? props.node.content : props.node.prompt)?.trim() || '')
const parts = computed(() => processPromptParts(prompt.value, references.value))
const characters = computed(() => parts.value.reduce((n, part) => n + Array.from(part.text).length, 0))
const video = computed(() => props.node.kind === 'video')
const mode = computed(() => {
  switch (props.node.spec?.mode) {
    case 't2v': return t('canvas.shared.textToVideo')
    case 'i2v': return t('canvas.inspector.imageToVideo')
    case 'fl2v': return t('首尾帧')
    case 'imageRef': return t('canvas.inspector.imageRef')
    case 'reference': return t('全能参考')
    case 'extend': return t('canvas.inspector.videoExtend')
    case 'talking': return t('口播')
    default: return ''
  }
})
const specs = computed(() => {
  const { ratio, size, spec, kind } = props.node
  const aspect = ratio === 'adaptive' ? t('canvas.shared.adaptive') : ratio
  const resolution = spec?.resolution?.toUpperCase() || size?.replace(/x/i, '×')
  const parts = video.value ? [aspect, resolution] : [resolution, aspect]
  if (spec?.duration === -1)
    parts.push(t('watch.process.autoDuration'))
  else if (spec?.duration && spec.duration > 0)
    parts.push(spec.duration + 's')
  if (spec?.seed != null && spec.seed >= 0)
    parts.push(String(spec.seed))
  if (spec?.count && spec.count > 0)
    parts.push(kind === 'image' ? t('watch.process.images', { n: spec.count }) : t('watch.process.outputs', { n: spec.count }))
  return parts.filter(Boolean).join(' · ')
})
</script>

<template>
  <section class="process-preview" :aria-label="node.label || t('canvas.chat.media.prompt')">
    <div v-if="references.length" class="process-preview__refs">
      <button
        v-for="(ref, index) in references" :key="ref.content" type="button"
        :aria-label="t('参考素材') + ' ' + (index + 1)" @click="open(ref.kind, ref.content)"
      >
        <ProcessThumb :node="ref" />
        <span>{{ index + 1 }}</span>
      </button>
    </div>
    <div class="process-preview__body" :class="{ 'is-empty': !prompt }" tabindex="0">
      <template v-if="!prompt">{{ t('（无提示词）') }}</template>
      <template v-for="(part, index) in parts" :key="index">
        <button v-if="part.media" type="button" class="process-preview__token" @click="open(part.media.kind, part.media.content)">
          <ProcessThumb :node="part.media" />{{ part.text }}
        </button>
        <span v-else-if="part.token" class="process-preview__token">{{ part.text }}</span>
        <template v-else>{{ part.text }}</template>
      </template>
    </div>
    <div v-if="prompt" class="process-preview__count">{{ t('watch.process.characters', { n: characters }) }}</div>
    <footer v-if="node.model || mode || specs || node.spec?.audio != null">
      <span v-if="node.model" :title="node.model">
        <CanvasModelIcon :key="node.model" :icon="modelIcon" :fallback="displayName(node.model)" aria-hidden="true" />
        {{ displayName(node.model) }}
      </span>
      <span v-if="mode"><UIcon name="i-lucide-square-plus" />{{ mode }}</span>
      <span v-if="specs || node.spec?.audio != null" class="process-preview__spec">
        <UIcon v-if="specs" :name="node.ratio?.startsWith('9:') ? 'i-lucide-rectangle-vertical' : 'i-lucide-rectangle-horizontal'" />
        {{ specs }}
        <UIcon v-if="node.spec?.audio != null" :name="node.spec.audio ? 'i-lucide-volume-2' : 'i-lucide-volume-x'" :title="node.spec.audio ? t('canvas.inspector.generateAudio') : t('静音')" />
      </span>
    </footer>
  </section>
</template>

<style>
.process-preview {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: 8px 12px 12px;
  border: 1px solid #ffffff0d;
  border-radius: 20px;
  color: #f2f2f2;
  background: #202020;
  box-shadow: 0 4px 16px #0002;
  overflow: hidden;
  user-select: text;
  cursor: default;
  font-size: 14px;
  line-height: 1.8;
}
.process-preview__refs, .process-preview footer {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  flex: none;
}
.process-preview__refs { margin-bottom: 22px; }
.process-preview__refs button {
  flex: none;
  position: relative;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
}
.process-preview__refs .process-thumb {
  width: 48px;
  height: 48px;
  box-sizing: border-box;
  border-radius: 8px;
  border: 1px solid #ffffff40;
}
.process-preview__refs button:hover .process-thumb { border-color: #fff; }
.process-preview__refs button > span:last-child {
  position: absolute;
  top: 4px;
  left: 4px;
  background: #000a;
  color: white;
  border-radius: 10px;
  min-width: 14px;
  font-size: 10px;
  line-height: 14px;
}
.process-preview__body {
  flex: 1;
  min-height: 0;
  margin: 0 4px;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  line-height: 25px;
  cursor: text;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.process-preview > .process-preview__body:first-child { margin-top: 40px; }
.process-preview__count { color: #999; text-align: right; margin: 18px 8px 0; font-size: 12px; line-height: 22px; }
.process-preview__body.is-empty { display: flex; align-items: center; color: #828282; }
.process-preview__token {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  gap: 4px;
  margin: 0 3px;
  padding: 1px 6px;
  border: 1px solid #ffffff15;
  border-radius: 6px;
  background: #ffffff05;
  color: inherit;
  font-size: inherit;
  line-height: 18px;
}
button.process-preview__token { cursor: pointer; }
button.process-preview__token:hover { background: #ffffff15; }
.process-preview__token .process-thumb { width: 16px; height: 16px; border-radius: 3px; }
.process-preview footer { gap: 22px; margin: 14px 4px 0; font-size: 13px; line-height: 22px; }
.process-preview footer > span { display: inline-flex; align-items: center; gap: 5px; flex: none; white-space: nowrap; }
.process-preview .canvas-chat__model-logo { width: 18px; height: 18px; border-radius: 4px; }
.process-preview footer .iconify { font-size: 15px; }
.process-preview__spec:not(:first-child) { padding-left: 13px; border-left: 1px solid #ffffff38; margin-left: -9px; line-height: 14px; }
@media (max-width: 760px) {
  .process-preview footer { flex-wrap: wrap; gap: 4px 14px; font-size: 12px; max-height: 52px; }
  .process-preview__refs { margin-bottom: 10px; }
  .process-preview__count { margin-top: 6px; }
  .process-preview__spec:not(:first-child) { padding-left: 0; border: 0; margin: 0; }
}
@media (max-height: 300px) {
  .process-preview > .process-preview__body:first-child, .process-preview__count, .process-preview footer { margin-top: 2px; }
  .process-preview__refs { margin-bottom: 4px; }
  .process-preview { overflow: auto; }
  .process-preview__body { min-height: 50px; }
}
</style>
