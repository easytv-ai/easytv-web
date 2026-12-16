<script setup lang="ts">
import type { GenerationModel } from '~/types/creative'
import type { ProductionBridge } from '~/utils/canvas-agent-run'
import { draftBudget, draftModels, draftOptions, draftPrice, draftSpecs, selectDraftModel, supportsDraftInputs, type AgentDraft } from '~/utils/canvas-agent-draft'

const props = defineProps<{
  draft: AgentDraft
  models: GenerationModel[]
  disabled: boolean
  estimate?: ProductionBridge['estimate']
  reviewPrice?: number
}>()
const emit = defineEmits<{ save: [], apply: [run: boolean] }>()
const { t } = useI18n()
const tr = (key: string, data: Record<string, number | string> = {}) => t(`canvas.chat.draft.${key}`, data)
const { peek, load } = useGenerationModelDetail()
const items = computed(() => props.draft.items)
const active = computed(() => items.value[props.draft.page])
const catalog = computed(() => active.value ? draftModels(props.models, active.value) : [])
const model = computed(() => catalog.value.find(m => m.model === active.value?.model))
const options = computed(() => draftOptions(model.value, model.value ? peek(model.value.model) : null))
const loading = ref(false)
watch(() => items.value.map(r => r.model).join('|'), async (_, __, invalidate) => {
  let alive = true
  invalidate(() => { alive = false })
  loading.value = true
  try {
    await Promise.all([...new Set(items.value.filter(row => row.kind === 'video' && row.model).map(r => r.model))].map(id => load(id)))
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
  if (row.kind !== 'video')
    return false
  const detail = peek(row.model)
  if (!supportsDraftInputs(row, detail))
    return true
  const spec = draftOptions(found, detail)
  const { resolution, ratio, duration } = row.params
  return (!!spec.resolutions.length && !spec.resolutions.some(r => r.toLowerCase() === String(resolution).toLowerCase()))
    || (!!spec.durations.length && !spec.durations.includes(Number(duration))) || (!!ratio && !spec.ratios.includes(String(ratio)))
}))
const points = (n?: number) => n == null ? tr('unpriced') : tr('points', { n })
function page(index: number) {
  const draft = props.draft
  draft.page = index
  emit('save')
}
function changeModel(event: Event) {
  const choice = catalog.value.find(m => m.model === (event.target as HTMLSelectElement).value)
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
      <span>{{ draft.page + 1 }} / {{ items.length + 1 }}</span>
    </header>
    <template v-if="active">
      <select class="wide" :value="draft.page" :aria-label="tr('title')" @change="page(Number(($event.target as HTMLSelectElement).value))">
        <option v-for="(row, i) in items" :key="i" :value="i">{{ i + 1 }} · {{ row.label }}</option>
      </select>
      <label>{{ tr('model') }}
        <select :value="active.model" @change="changeModel">
          <option v-if="!model" disabled :value="active.model">{{ active.model || tr('unpriced') }}</option>
          <option v-for="m in catalog" :key="m.model" :value="m.model">{{ m.label || m.model }}</option>
        </select>
      </label>
      <template v-if="active.kind !== 'audio'">
        <label>{{ tr('ratio') }}
          <select :value="active.params.ratio || ''" @change="patch('ratio', ($event.target as HTMLSelectElement).value)">
            <option value="" disabled>{{ tr('default') }}</option>
            <option v-for="r in options.ratios" :key="r" :value="r">{{ r }}</option>
          </select>
        </label>
      </template>
      <template v-if="active.kind === 'video'">
        <label>{{ tr('duration') }}
          <select v-if="options.durations.length" :value="Number(active.params.duration)" @change="patch('duration', Number(($event.target as HTMLSelectElement).value))">
            <option v-if="!options.durations.includes(Number(active.params.duration))" disabled :value="Number(active.params.duration)">{{ active.params.duration }}s · {{ tr('invalid') }}</option>
            <option v-for="n in options.durations" :key="n" :value="n">{{ n }}s</option>
          </select>
          <span v-else>{{ active.params.duration }}s</span>
        </label>
        <label v-if="options.audio" class="check">
          <input type="checkbox" :checked="Boolean(active.params.audio || active.params.generate_audio)" @change="patch('audio', ($event.target as HTMLInputElement).checked)">
          {{ tr('sound') }}
        </label>
        <p>{{ tr('quality') }}</p>
        <button v-for="resolution in options.resolutions" :key="resolution" type="button" class="choice"
          :aria-pressed="resolution.toLowerCase() === String(active.params.resolution).toLowerCase()" @click="patch('resolution', resolution)">
          <span>{{ resolution }} {{ Number.parseInt(resolution) <= 540 ? tr('sample') : Number.parseInt(resolution) >= 1080 ? tr('final') : '' }}</span>
          <span>{{ points(draftPrice(items, active, estimate, resolution)) }}</span>
        </button>
        <p v-if="!options.resolutions.length">{{ active.params.resolution || tr('default') }}</p>
      </template>
      <p v-if="draft.page === invalid" role="alert">{{ tr('invalid') }}</p>
      <p v-else>{{ active.model }} · {{ points(prices[draft.page]) }}</p>
    </template>
    <template v-else>
      <button v-for="(row, i) in items" :key="i" type="button" class="choice" @click="page(i)">
        <span>{{ row.label }}<small>{{ draftSpecs(row) }}</small></span>
        <span>{{ i === invalid ? tr('invalid') : points(prices[i]) }}</span>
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
      <button v-if="draft.page" type="button" @click="page(draft.page - 1)">{{ tr('prev') }}</button>
      <button v-if="draft.page + 1 < items.length" type="button" @click="page(draft.page + 1)">{{ t('继续') }}</button>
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
header, label, footer, .choice { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
header, label, p { margin: 8px 0; }
header:first-child { margin-top: 0; }
header strong { font-size: 14px; }
p, small { display: block; font-size: 12px; opacity: .82; }
[role="alert"] { color: var(--ui-error); }
button, select { color: inherit; background: color-mix(in srgb, currentColor 6%, transparent); border-radius: 8px; padding: 8px; cursor: pointer; }
select { min-width: 0; max-width: 72%; text-overflow: ellipsis; }
option { background: var(--ui-bg); color: var(--ui-text); }
.wide, .choice { width: 100%; max-width: 100%; text-align: left; margin: 4px 0; }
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
