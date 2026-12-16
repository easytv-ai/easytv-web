<script setup lang="ts">
import type { AgentDirection, ProductionAction, ProductionBridge, ProductionStep } from '~/utils/canvas-agent-run'

const props = defineProps<{
  direction?: AgentDirection
  read?: ProductionBridge['read']
  steps: ProductionStep[]
  disabled: boolean
  running: boolean
}>()
const emit = defineEmits<{
  run: [action: ProductionAction, fix: boolean, target?: ProductionStep]
  stop: []
  locate: [id: string]
}>()
const { t } = useI18n()
const fix = ref(false)
const ready = computed(() => props.steps.some(row => row.state === 'ready'))
const visual = computed(() => props.steps.some(row => row.kind !== 'audio' && (row.state === 'ready' || row.state === 'done')))
const completed = computed(() => props.steps.filter(row => row.state === 'done' || row.state === 'passed').length)
function pendingSpecs(row: ProductionStep) {
  if (row.state !== 'ready' || props.running)
    return ''
  const node = props.read?.(row.id)
  if (!node)
    return ''
  const cost = node.priced === false ? t('canvas.chat.draft.unpriced') : t('canvas.chat.draft.points', { n: node.points })
  return [node.model, node.specs, cost].filter(Boolean).join(' · ')
}
</script>

<template>
  <section class="production">
    <header>
      <UIcon name="i-lucide-clapperboard" class="size-4" />
      <strong>{{ t('canvas.chat.production.title') }}</strong>
      <span v-if="steps.length" class="ml-auto tabular-nums" aria-live="polite">{{ completed }} / {{ steps.length }}</span>
    </header>
    <template v-if="direction">
      <p>{{ direction.concept }}</p>
      <ol v-if="direction.beats.length">
        <li v-for="(beat, index) in direction.beats" :key="index">{{ beat }}</li>
      </ol>
      <details v-if="direction.checks.length">
        <summary>{{ t('canvas.chat.production.criteria') }}</summary>
        <p v-for="check in direction.checks" :key="check">· {{ check }}</p>
      </details>
    </template>
    <div v-for="row in steps" :key="row.id" class="shot">
      <button type="button" class="status" :data-state="row.state" @click="emit('locate', row.id)">
        <UIcon :name="row.kind === 'video' ? 'i-lucide-film' : row.kind === 'image' ? 'i-lucide-image' : 'i-lucide-audio-lines'" class="size-4 shrink-0" />
        <span class="truncate">{{ row.label }}</span>
        <UIcon v-if="['generating', 'checking'].includes(row.state)" name="i-lucide-loader-circle" class="size-3.5 animate-spin shrink-0" />
        <span class="ml-auto">{{ t(`canvas.chat.production.${row.state}`) }}</span>
      </button>
      <small v-if="row.state === 'ready'">{{ pendingSpecs(row) }}</small>
      <details v-if="row.previousFinding">
        <summary>{{ t('canvas.chat.production.retried') }}</summary>
        <p>{{ row.previousFinding }}</p>
      </details>
      <p v-if="row.finding">{{ row.finding }}</p>
      <details v-if="row.correction">
        <summary>{{ t('canvas.chat.production.correction') }}</summary>
        <p>{{ row.correction }}</p>
      </details>
      <button v-if="row.state === 'revise' && row.attempts === 1 && row.correction" type="button" class="action" :disabled="disabled" @click="emit('run', 'repair', false, row)">
        {{ t('canvas.chat.production.repair') }}
      </button>
    </div>
    <footer v-if="running || ready || visual">
      <button v-if="running" type="button" class="action" @click="emit('stop')">{{ t('canvas.chat.production.stop') }}</button>
      <template v-else>
        <label v-if="visual">
          <input v-model="fix" type="checkbox" :disabled="disabled">
          {{ t('canvas.chat.production.allow') }}
        </label>
        <button v-if="visual" type="button" class="action primary" :disabled="disabled" @click="emit('run', ready ? 'generateReview' : 'review', fix)">
          {{ t(ready ? 'canvas.chat.production.start' : 'canvas.chat.production.review') }}
        </button>
        <button v-if="ready" type="button" class="action" :disabled="disabled" @click="emit('run', 'generate', false)">
          {{ t('canvas.chat.production.generate') }}
        </button>
      </template>
    </footer>
  </section>
</template>

<style scoped>
.production {
  border: 1px solid var(--st-border);
  border-radius: 14px;
  margin: 10px 0;
  padding: 14px;
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
header, .status, label {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
}
header { font-size: 14px; }
ol { list-style: decimal; padding-left: 20px; }
ol, p, details { margin: 6px 0; }
summary, button, label { cursor: pointer; }
summary, label { font-size: 12px; opacity: .82; }
.shot, footer { border-top: 1px solid var(--st-border); padding-top: 9px; margin-top: 9px; }
.status { text-align: left; }
.status span:last-child { font-size: 12px; flex-shrink: 0; max-width: 55%; }
[data-state="passed"] span:last-child { color: var(--ui-success); }
[data-state="revise"] span:last-child, [data-state="failed"] span:last-child { color: var(--ui-error); }
.action { width: 100%; margin-top: 6px; padding: 7px; border-radius: 8px; background: color-mix(in srgb, currentColor 6%, transparent); }
.primary { background: var(--ui-text); color: var(--ui-bg); }
button:hover { opacity: .8; }
button:disabled { cursor: default; opacity: .45; }
</style>
