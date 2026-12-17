<script setup lang="ts">
import type { GenerationModel } from '~/types/creative'
import type { ProductionBridge } from '~/utils/canvas-agent-run'
import type { AssistChange } from '~/utils/canvas-assist'
import { shortModelName } from '~/utils/model-name'
import { activeDraftItems, draftBudget, draftImageOverflow, draftModels, draftOptions, draftPrice, draftSpecs, fitDraftReferences, selectDraftModel, supportsDraftInputs, type AgentDraft } from '~/utils/canvas-agent-draft'

const props = defineProps<{
  draft: AgentDraft
  changes: AssistChange[]
  models: GenerationModel[]
  disabled: boolean
  estimate?: ProductionBridge['estimate']
  reviewPrice?: number
}>()
const emit = defineEmits<{ save: [], apply: [run: boolean] }>()
const { t } = useI18n()
const tr = (key: string, data: Record<string, number | string> = {}) => t(`canvas.chat.draft.${key}`, data)
const { peek, prefetch } = useGenerationModelDetail()
const items = computed(() => activeDraftItems(props.draft, props.changes))
// 保存原索引，候选参考图进出列表时仍停留在同一镜头。
const currentPage = computed(() => {
  const row = props.draft.items[props.draft.page]
  return row ? Math.max(0, items.value.indexOf(row)) : items.value.length
})
const active = computed(() => items.value[currentPage.value])
const catalog = computed(() => active.value ? draftModels(props.models, active.value) : [])
const model = computed(() => catalog.value.find(m => m.model === active.value?.model))
const options = computed(() => draftOptions(model.value, model.value ? peek(model.value.model) : null))
const pageOptions = computed(() => items.value.map((row, i) => ({ value: i, label: `${i + 1} · ${row.label}` })))
const modelOptions = computed(() => {
  const choices = catalog.value.map(m => ({ value: m.model, label: shortModelName(m) }))
  if (model.value || !active.value)
    return choices
  const value = active.value.model
  return [{ value, label: value || tr('unpriced'), disabled: true }, ...choices]
})
const ratioOptions = computed(() => [
  { value: '', label: tr('default'), disabled: true },
  ...options.value.ratios.map(value => ({ value, label: value })),
])
const duration = computed(() => Number(active.value?.params.duration) || 0)
const durationOptions = computed(() => {
  const choices = options.value.durations.map(value => ({ value, label: `${value}s` }))
  if (options.value.durations.includes(duration.value))
    return choices
  const label = duration.value ? `${duration.value}s · ${tr('invalid')}` : tr('invalid')
  return [{ value: duration.value, label, disabled: true }, ...choices]
})
const loading = ref(false)
watch(() => props.draft.items.map(r => r.model), async (names, previous, invalidate) => {
  let alive = true
  invalidate(() => { alive = false })
  loading.value = true
  try {
    await prefetch(props.draft.items.filter(row => row.kind === 'video' || (row.kind === 'image' && row.inputs.length)).map(row => row.model))
    if (!alive)
      return
    props.draft.items.forEach((row, i) => {
      if (row.kind !== 'image' || !row.inputs.length || previous?.[i] === names[i])
        return
      const detail = peek(row.model)
      const mode = props.models.find(m => m.model === row.model)?.image_input
      if (previous || draftImageOverflow(row, detail, mode))
        fitDraftReferences(row, detail, mode)
    })
  }
  finally {
    if (alive)
      loading.value = false
  }
}, { immediate: true })

const prices = computed(() => items.value.map(row => draftPrice(items.value, row, props.estimate)))
const budget = computed(() => draftBudget(prices.value, items.value.map(row => row.kind === 'audio'), props.draft.review ? props.reviewPrice : 0, props.draft.review && props.draft.retry))
const invalid = computed(() => items.value.findIndex((row) => {
  const found = draftModels(props.models, row).find(m => m.model === row.model)
  if (!found)
    return true
  const detail = peek(row.model)
  if (!supportsDraftInputs(row, detail, found.image_input))
    return true
  if (row.kind !== 'video')
    return false
  const spec = draftOptions(found, detail)
  const { resolution, ratio, duration } = row.params
  return (!!spec.resolutions.length && !spec.resolutions.some(r => r.toLowerCase() === String(resolution).toLowerCase()))
    || (!!spec.durations.length && !spec.durations.includes(Number(duration))) || (!!ratio && !spec.ratios.includes(String(ratio)))
}))
const overflows = computed(() => items.value.map(row => draftImageOverflow(row, peek(row.model), props.models.find(m => m.model === row.model)?.image_input)))
const referenceChoices = computed(() => {
  const row = active.value
  if (!row || (!overflows.value[currentPage.value] && !row.inputs.some(input => input.excluded)))
    return []
  return row.inputs.filter(input => input.parent && input.role === 'reference_image').map(input => ({
    input,
    label: props.draft.items.find(parent => parent.index === row.index && parent.node === input.parent)?.label || input.parent,
  }))
})
function toggleReference(input: AgentDraft['items'][number]['inputs'][number]) {
  input.excluded = !input.excluded
  emit('save')
}
const points = (n?: number) => n == null ? tr('unpriced') : tr('points', { n })
function page(index: number) {
  const draft = props.draft
  const row = items.value[index]
  draft.page = row ? draft.items.indexOf(row) : draft.items.length
  emit('save')
}
function changeModel(value: string | number) {
  const choice = catalog.value.find(m => m.model === value)
  if (choice && active.value) {
    selectDraftModel(active.value, choice)
    emit('save')
  }
}
function patch(key: string, value: unknown) {
  if (!active.value)
    return
  active.value.params[key] = value
  if (key === 'audio')
    delete active.value.params.generate_audio
  emit('save')
}
function review(event: Event) {
  const draft = props.draft
  draft.review = (event.target as HTMLInputElement).checked
  draft.retry = false
  emit('save')
}
function retry(event: Event) {
  const draft = props.draft
  draft.retry = (event.target as HTMLInputElement).checked
  emit('save')
}
</script>

<template>
  <fieldset class="draft" :disabled="disabled">
    <header>
      <strong>{{ tr(active ? 'title' : 'summary') }}</strong>
      <span>{{ currentPage + 1 }} / {{ items.length + 1 }}</span>
    </header>
    <template v-if="active">
      <StudioSelect
        class="wide" size="compact" placement="auto"
        :model-value="currentPage" :options="pageOptions" :sr-label="tr('title')" :disabled="disabled"
        @update:model-value="page(Number($event))"
      />
      <div class="field">
        <span>{{ tr('model') }}</span>
        <StudioSelect
          size="compact" placement="auto"
          :model-value="active.model" :options="modelOptions" :sr-label="tr('model')" :disabled="disabled || !catalog.length"
          @update:model-value="changeModel"
        />
      </div>
      <div v-if="active.kind !== 'audio'" class="field">
        <span>{{ tr('ratio') }}</span>
        <StudioSelect
          size="compact" placement="auto"
          :model-value="String(active.params.ratio || '')" :options="ratioOptions" :sr-label="tr('ratio')" :disabled="disabled"
          @update:model-value="patch('ratio', $event)"
        />
      </div>
      <template v-if="active.kind === 'video'">
        <div class="field">
          <span>{{ tr('duration') }}</span>
          <StudioSelect
            v-if="options.durations.length" size="compact" placement="auto"
            :model-value="duration" :options="durationOptions" :sr-label="tr('duration')" :disabled="disabled"
            @update:model-value="patch('duration', Number($event))"
          />
          <span v-else>{{ active.params.duration }}s</span>
        </div>
        <label v-if="options.audio" class="check">
          <input type="checkbox" :checked="Boolean(active.params.audio || active.params.generate_audio)" @change="patch('audio', ($event.target as HTMLInputElement).checked)">
          {{ tr('sound') }}
        </label>
        <p>{{ tr('quality') }}</p>
        <button
          v-for="resolution in options.resolutions" :key="resolution" type="button" class="choice"
          :aria-pressed="resolution.toLowerCase() === String(active.params.resolution).toLowerCase()"
          @click="patch('resolution', resolution)"
        >
          <span>{{ resolution }} {{ Number.parseInt(resolution) <= 540 ? tr('sample') : Number.parseInt(resolution) >= 1080 ? tr('final') : '' }}</span>
          <span>{{ points(draftPrice(items, active, estimate, resolution)) }}</span>
        </button>
        <p v-if="!options.resolutions.length">{{ active.params.resolution || tr('default') }}</p>
      </template>
      <template v-if="referenceChoices.length">
        <p>{{ t('canvas.styleEdit.refImages') }}</p>
        <label v-for="choice in referenceChoices" :key="choice.input.parent" class="check">
          <input type="checkbox" :checked="!choice.input.excluded" @change="toggleReference(choice.input)">
          {{ choice.label }}
        </label>
      </template>
      <p v-if="overflows[currentPage]" role="alert">{{ t('canvas.shared.agentImageOverflow', overflows[currentPage]!) }}</p>
      <p v-else-if="currentPage === invalid" role="alert">{{ tr('invalid') }}</p>
      <p v-else>{{ active.model }} · {{ points(prices[currentPage]) }}</p>
    </template>
    <template v-else>
      <button v-for="(row, i) in items" :key="i" type="button" class="choice" @click="page(i)">
        <span>{{ row.label }}<small>{{ draftSpecs(row) }}</small></span>
        <span>{{ i === invalid || overflows[i] ? tr('invalid') : points(prices[i]) }}</span>
      </button>
      <label v-if="items.some(row => row.kind !== 'audio')" class="check">
        <input type="checkbox" :checked="draft.review" :disabled="reviewPrice == null && !draft.review" @change="review">
        {{ t('canvas.chat.production.start') }} {{ draft.review ? points(budget?.audit) : '' }}
      </label>
      <label v-if="draft.review" class="check">
        <input type="checkbox" :checked="draft.retry" @change="retry">
        {{ t('canvas.chat.production.allow') }}
      </label>
      <p v-if="budget && draft.retry">{{ tr('extra', { first: budget.first, extra: budget.extra }) }}</p>
      <p>{{ tr('notice') }}</p>
    </template>
    <header aria-live="polite">
      <span>{{ tr(draft.retry ? 'maximum' : 'estimate') }}</span>
      <strong>{{ points(invalid < 0 ? budget?.total : undefined) }}</strong>
    </header>
    <footer v-if="active">
      <button v-if="currentPage" type="button" @click="page(currentPage - 1)">{{ tr('prev') }}</button>
      <button v-if="currentPage + 1 < items.length" type="button" @click="page(currentPage + 1)">{{ t('继续') }}</button>
      <button type="button" class="primary" @click="page(items.length)">{{ tr('summary') }}</button>
    </footer>
    <footer v-else>
      <button type="button" :disabled="loading || invalid >= 0" @click="emit('apply', false)">{{ tr('save') }}</button>
      <button type="button" class="primary" :disabled="loading || invalid >= 0 || !budget" @click="emit('apply', true)">{{ tr('approve') }}</button>
    </footer>
  </fieldset>
</template>

<style scoped>
.draft { min-width: 0; margin: 10px 0; padding: 12px; border-radius: 14px; border: 1px solid var(--st-border); font-size: 13px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
header, label, .field, footer, .choice { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
header, label, .field, p { margin: 8px 0; }
header:first-child { margin-top: 0; }
header strong { font-size: 14px; }
p, small { display: block; font-size: 12px; opacity: .82; }
[role="alert"] { color: var(--ui-error); }
button { color: inherit; background: color-mix(in srgb, currentColor 6%, transparent); border-radius: 8px; padding: 8px; cursor: pointer; }
.field .studio-select { width: 72%; min-width: 0; max-width: none; }
.draft .wide, .choice { width: 100%; min-width: 0; max-width: none; text-align: left; margin: 4px 0; }
.choice span:last-child { flex-shrink: 0; }
.choice[aria-pressed=true] { box-shadow: inset 0 0 0 1px currentColor; }
.choice[aria-pressed=true] span:first-child::before { content: '✓ '; }
.check { justify-content: flex-start; font-size: 12px; cursor: pointer; }
footer { margin-top: 10px; flex-wrap: wrap; }
footer button { flex: 1 0 auto; }
.primary { background: var(--ui-text); color: var(--ui-bg); }
button:disabled { cursor: default; opacity: .5; }
button:hover:not(:disabled) { opacity: .8; }
</style>
