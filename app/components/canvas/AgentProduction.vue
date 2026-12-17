<script setup lang="ts">
import type { AgentDirection, ProductionAction, ProductionBridge, ProductionStep } from '~/utils/canvas-agent-run'
import { AMBIENT_SCORE, canAssemble, planVideos, productionIssue } from '~/utils/canvas-agent-director'

const props = defineProps<{
  direction?: AgentDirection
  read?: ProductionBridge['read']
  audioSources?: ProductionBridge['audioSources']
  filmId?: string
  filmNote?: string
  steps: ProductionStep[]
  disabled: boolean
  running: boolean
}>()
const emit = defineEmits<{
  run: [action: ProductionAction, fix: boolean, target?: ProductionStep, musicId?: string]
  stop: []
  locate: [id: string]
}>()
const { t } = useI18n()
const fix = ref(false)
const inspect = ref(false)
const music = ref<string>()
const canCut = computed(() => canAssemble(planVideos(props.steps).length))
const tracks = computed(() => (props.audioSources?.() || []).filter((track) => {
  const live = props.read?.(track.id)
  return live?.ready && !live.stale && live.assetId === track.assetId
}))
const musicId = computed(() => music.value ?? tracks.value.find(track => track.preferred && props.steps.some(row => row.id === track.id))?.id ?? '')
const film = computed(() => props.filmId ? props.read?.(props.filmId) : null)
const assembling = computed(() => film.value?.taskStatus === 'running' || film.value?.taskStatus === 'pending')
const filmStatus = computed(() => {
  if (assembling.value)
    return t('canvas.chat.production.assembling')
  if (props.filmNote)
    return props.filmNote
  if (film.value?.taskStatus === 'failed')
    return film.value.error || t('canvas.chat.brief.composeFailed')
  return film.value?.ready ? t('canvas.chat.brief.composePlaced') : ''
})
const issues = computed(() => {
  const read = props.read
  if (!read || props.running)
    return {}
  return Object.fromEntries(props.steps.map(row => [row.id, productionIssue(row, read(row.id))]))
})
const ready = computed(() => props.steps.some(row => row.state === 'ready'))
const interrupted = computed(() => props.steps.some(row => ['failed', 'blocked', 'stopped'].includes(row.state)))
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
        <span class="ml-auto">{{ row.state === 'blocked' && row.waitingFor ? t('canvas.chat.production.waitingFor', { name: row.waitingFor }) : t(`canvas.chat.production.${row.state}`) }}</span>
      </button>
      <small v-if="row.state === 'ready'">{{ pendingSpecs(row) }}</small>
      <details v-if="row.previousFinding">
        <summary>{{ t('canvas.chat.production.retried') }}</summary>
        <p>{{ row.previousFinding }}</p>
      </details>
      <p v-if="row.finding">{{ row.finding }}</p>
      <p v-if="issues[row.id]" class="advice">{{ t(`canvas.chat.production.help.${issues[row.id]}`) }}</p>
      <button v-if="row.state === 'failed' && !running && issues[row.id] && !['inFlight', 'missing', 'locked'].includes(issues[row.id] || '')" type="button" class="action" :disabled="disabled" @click="emit('run', 'resume', false, row)">
        {{ t('canvas.chat.production.retryBranch') }}
      </button>
      <details v-if="row.correction">
        <summary>{{ t('canvas.chat.production.correction') }}</summary>
        <p>{{ row.correction }}</p>
      </details>
      <button v-if="row.state === 'revise' && row.attempts === 1 && row.correction" type="button" class="action" :disabled="disabled" @click="emit('run', 'repair', false, row)">
        {{ t('canvas.chat.production.repair') }}
      </button>
    </div>
    <footer v-if="running || ready || visual || interrupted || canCut">
      <button v-if="running && !assembling" type="button" class="action" @click="emit('stop')">{{ t('canvas.chat.production.stop') }}</button>
      <p v-else-if="assembling" role="status">{{ filmStatus }}</p>
      <template v-else>
        <label v-if="visual || canCut">
          <input v-model="fix" type="checkbox" :disabled="disabled">
          {{ t('canvas.chat.production.allow') }}
        </label>
        <button v-if="visual" type="button" class="action primary" :disabled="disabled" @click="emit('run', ready ? 'resumeReview' : 'review', fix)">
          {{ t(ready ? 'canvas.chat.production.start' : 'canvas.chat.production.review') }}
        </button>
        <button v-if="interrupted" type="button" class="action primary" :disabled="disabled" @click="emit('run', 'resume', false)">
          {{ t('canvas.chat.production.resume') }}
        </button>
        <button v-else-if="ready" type="button" class="action" :disabled="disabled" @click="emit('run', 'generate', false)">
          {{ t('canvas.chat.production.generate') }}
        </button>
        <div v-if="canCut" class="finish">
          <label>
            {{ t('canvas.compose.bgm') }}
            <select :value="musicId" :disabled="disabled" @change="music = ($event.target as HTMLSelectElement).value">
              <option value="">{{ t('canvas.compose.bgmNone') }}</option>
              <option :value="AMBIENT_SCORE">{{ t('canvas.chat.production.score') }}</option>
              <option v-for="track in tracks" :key="track.id" :value="track.id">{{ track.label }}</option>
            </select>
          </label>
          <label>
            <input v-model="inspect" type="checkbox" :disabled="disabled">
            {{ t('canvas.chat.production.inspectCut') }}
          </label>
          <button type="button" class="action primary" :disabled="disabled" @click="emit('run', inspect ? 'resumeReview' : 'resume', inspect && fix, undefined, musicId)">
            {{ t('canvas.chat.production.finish') }}
          </button>
          <p v-if="filmStatus" role="status">{{ filmStatus }}</p>
          <button v-if="filmId && film?.ready" type="button" class="action" @click="emit('locate', filmId)">
            {{ t('canvas.chat.production.locateFilm') }}
          </button>
        </div>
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
.advice { font-size: 12px; color: var(--st-text-soft); }
.finish { margin-top: 12px; display: grid; gap: 8px; }
.finish label { display: flex; align-items: center; gap: 8px; }
.finish select { flex: 1; min-width: 0; background: var(--st-card); color: var(--st-text); padding: 6px; border: 1px solid var(--st-border); border-radius: var(--ea-radius-md); }
.status { text-align: left; }
.status span:last-child { font-size: 12px; flex-shrink: 0; max-width: 55%; }
[data-state="passed"] span:last-child { color: var(--ui-success); }
[data-state="revise"] span:last-child, [data-state="failed"] span:last-child { color: var(--ui-error); }
.action { width: 100%; margin-top: 6px; padding: 7px; border-radius: 8px; background: color-mix(in srgb, currentColor 6%, transparent); }
.primary { background: var(--ui-text); color: var(--ui-bg); }
button:hover { opacity: .8; }
button:disabled { cursor: default; opacity: .45; }
</style>
