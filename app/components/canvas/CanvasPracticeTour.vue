<script setup lang="ts">
import type { PracticeSession } from '~/composables/useCanvasPractice'
import {
  findPracticeScript,
  practiceKindLabel,
  practiceProgress,
  practiceReadyItems,
  practiceReplayFor,
  practiceReplayTarget,
  practiceStepSatisfied,
  PRACTICE_REPLAY_FAIL_LABEL,
  type PracticeGraphView,
  type PracticeReadyItem,
} from '~/utils/canvas-practice'
import CanvasPracticeList from './CanvasPracticeList.vue'

const props = defineProps<{
  session: PracticeSession
  view: PracticeGraphView
  compact: boolean
}>()

const emit = defineEmits<{
  exit: []
  next: []
  goto: [index: number]
  minimize: []
  restore: []
  pickScript: [id: string]
  skip: []
  replay: []
}>()

const { t } = useI18n()
const { displayName: modelDisplayName } = useModelDisplayName()
const script = computed(() => findPracticeScript(props.session.scriptId))
const steps = computed(() => script.value?.steps ?? [])
const step = computed(() => steps.value[props.session.stepIndex])
const isLast = computed(() => props.session.stepIndex === steps.value.length - 1)
const doneIds = computed(() => new Set(props.session.done))
const progress = computed(() => practiceProgress(steps.value, props.view, props.session.stepIndex, doneIds.value))
const ready = computed(() => practiceReadyItems(step.value, props.session.applied))
const satisfied = computed(() => practiceStepSatisfied(step.value, props.view, doneIds.value))
const needsReplay = computed(() => step.value?.gate?.kind === 'result' && !satisfied.value)
const target = computed(() => practiceReplayTarget(step.value ?? null, props.view))
const failed = computed(() => {
  const node = target.value
  return node && props.session.replayFailed.includes(step.value?.id ?? '')
    && practiceReplayFor(step.value?.replay, node.kind, node.key)?.failOnce
})
const replayCount = computed(() => {
  const tracks = step.value?.replay?.byKey
  if (!tracks)
    return ''
  const total = Object.keys(tracks).length
  const completed = props.view.nodes.filter(node => node.key && tracks[node.key] && node.hasResult).length
  return ` ${Math.min(completed + 1, total)}/${total}`
})
const outlineOnly = ref(false)

watch(() => [props.session.stepIndex, props.session.scriptId, props.compact] as const, () => {
  outlineOnly.value = false
})

const basics: Record<string, string> = {
  'add-image': 'canvas.rail.basics1',
  'add-video': 'canvas.rail.basics2',
  'run-image': 'canvas.rail.basics3',
  'run-video': 'canvas.rail.lessonVideo',
  'done': 'canvas.rail.basics5',
}

const instruction = computed(() => {
  const current = step.value
  if (!current)
    return ''
  const copy = props.session.scriptId === 'image-video-basics' && basics[current.id]
  return t(copy || current.body)
})

const primaryLabel = computed(() => {
  if (props.session.replayBusy)
    return `${t('canvas.rail.replaying')} ${props.session.replayPercent}%`
  if (needsReplay.value)
    return (failed.value ? t('重试') : t('canvas.rail.simulation')) + replayCount.value
  return isLast.value ? t('canvas.rail.finish') : t('canvas.rail.next')
})

function go(index: number) {
  outlineOnly.value = false
  emit('goto', index)
}

function advance() {
  if (props.session.replayBusy)
    return
  if (needsReplay.value)
    emit('replay')
  else if (isLast.value)
    emit('exit')
  else
    emit('next')
}

/** 运镜 / 特效是用「 · 」拼起来的中文原文（即翻译键），逐段翻译后再拼回去 */
function translateParts(text: string) {
  return text.split(' · ').map(part => t(part)).join(' · ')
}

/** ready 行的文案：一条 prepare 可能拆成多行（口播就是「台词 + 自动时长」两行），所以返回数组 */
function readyLines(item: PracticeReadyItem): string[] {
  switch (item.kind) {
    case 'subject':
      return [t('已引用主体：{name}', { name: t(item.name) })]
    case 'talking':
      return [t('已写好台词：{text}', { text: item.script }), t('自动 {n} 秒', { n: item.seconds })]
    case 'text':
      return [item.asScript ? t('已写好脚本：{text}', { text: item.text }) : t('已写好正文：{text}', { text: item.text })]
    case 'audio':
      return [t('已放好音频轨（{n} 秒）', { n: item.seconds })]
    case 'camera':
      return [t('已配好运镜：{moves}', { moves: translateParts(item.moves) })]
    case 'model': {
      // value 是「模型标识 · 参数…」拼串，只换第一段，参数原样保留
      const [model, ...params] = item.value.split(' · ')
      return [t('模型已选好：{value}', { value: [modelDisplayName(model || ''), ...params].filter(Boolean).join(' · ') })]
    }
    case 'connect':
      return [t('已放好{from} → {to} 的连线', { from: t(practiceKindLabel(item.fromKind)), to: t(practiceKindLabel(item.toKind)) })]
    case 'node':
      return [t('已放好一个{kind}节点', { kind: t(practiceKindLabel(item.nodeKind)) })]
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition :name="session.minimized ? 'practice-pill' : 'practice-pop'" mode="out-in">
      <button
        v-if="session.active && session.minimized"
        key="pill"
        type="button"
        class="canvas-practice-pill"
        @click="emit('restore')"
      >
        <UIcon name="i-lucide-graduation-cap" class="size-4" />
        {{ t('跟练中 · 展开') }}
        <em>{{ session.stepIndex + 1 }}/{{ steps.length }}</em>
      </button>
      <CanvasPracticePick
        v-else-if="session.active && !step"
        key="pick"
        exit
        @pick="emit('pickScript', $event)"
        @close="emit('exit')"
      />
      <aside
        v-else-if="session.active && script && step"
        key="lesson"
        class="lesson"
        :class="{ 'is-compact': compact }"
        :aria-label="t('新手跟练')"
        @pointerdown.stop
        @keydown.stop
        @wheel.stop
      >
        <header>
          <span class="lesson-mark"><UIcon name="i-lucide-graduation-cap" class="size-5" /></span>
          <div>
            <small>{{ t('canvas.rail.lessonMode') }} · {{ session.stepIndex + 1 }}/{{ steps.length }}</small>
            <h2>{{ t(script.name) }}</h2>
          </div>
          <button v-if="compact" type="button" :aria-expanded="outlineOnly" :aria-label="t('canvas.rail.steps')" @click="outlineOnly = !outlineOnly">
            <UIcon name="i-lucide-list-checks" class="size-4" />
          </button>
          <button type="button" :aria-label="t('收起')" :title="t('收起（跟练继续，随时能展开）')" @click="emit('minimize')">
            <UIcon name="i-lucide-minus" class="size-4" />
          </button>
          <button type="button" :aria-label="t('退出跟练')" :title="t('退出并还原画布')" @click="emit('exit')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>
        <div class="lesson-track" aria-hidden="true">
          <i v-for="item in progress.items" :key="item.id" :class="{ 'is-done': item.index <= session.stepIndex }" />
        </div>
        <CanvasPracticeList
          v-if="!compact || outlineOnly"
          :steps="steps"
          :progress="progress"
          :step-index="session.stepIndex"
          :disabled="session.replayBusy"
          @goto="go"
        />
        <div v-if="!outlineOnly" :key="step.id" class="lesson-step">
          <div class="lesson-number">
            <span>{{ t('canvas.rail.stepNum', { n: session.stepIndex + 1 }) }}</span>
            <button type="button" :disabled="session.replayBusy" :title="t('定位到节点')" :aria-label="t('定位到节点')" @click="go(session.stepIndex)">
              <UIcon name="i-lucide-locate-fixed" class="size-4" />
            </button>
          </div>
          <h3 aria-live="polite">{{ t(step.title) }}</h3>
          <p>{{ instruction }}</p>
          <video
            v-if="isLast && step.showcase"
            :src="step.showcase.url"
            :poster="step.showcase.url === '/images/tutorial/clip.mp4' ? '/images/tutorial/frame.jpg' : undefined"
            :aria-label="t('跟练成片')"
            controls
            playsinline
            preload="metadata"
          />
          <details v-if="ready.length && !isLast">
            <summary>
              <UIcon name="i-lucide-sliders-horizontal" class="size-4" />
              {{ t('canvas.rail.details') }}
              <UIcon name="i-lucide-chevron-down" class="size-4" />
            </summary>
            <template v-for="(item, i) in ready" :key="i">
              <p v-for="(line, j) in readyLines(item)" :key="j">{{ line }}</p>
            </template>
          </details>
          <p v-if="session.notice" role="status">{{ session.notice }}</p>
          <p v-if="step.gate?.kind === 'demo' && step.gateHint">{{ t(step.gateHint) }}</p>
          <p v-if="step.gate?.kind === 'result' && satisfied" class="lesson-confirm" role="status">
            <UIcon name="i-lucide-check" class="size-4" />{{ t('这一步做好了') }}
          </p>
          <p v-else-if="failed && !session.replayBusy" role="alert">{{ t(PRACTICE_REPLAY_FAIL_LABEL) }}</p>
        </div>
        <footer>
          <button v-if="outlineOnly" type="button" class="lesson-primary" @click="outlineOnly = false">{{ t('canvas.rail.returnStep') }}</button>
          <template v-else>
            <div class="lesson-info">
              <span>{{ t('canvas.rail.free') }}</span>
              <button v-if="needsReplay" type="button" :disabled="session.replayBusy" @click="emit('skip')">{{ t('跳过这一步') }}</button>
            </div>
            <div class="lesson-actions">
              <button type="button" :disabled="session.stepIndex === 0 || session.replayBusy" :aria-label="t('上一步')" :title="t('上一步')" @click="go(session.stepIndex - 1)">
                <UIcon name="i-lucide-chevron-left" class="size-4" />
              </button>
              <button
                type="button"
                class="lesson-primary"
                :class="{ 'is-busy': session.replayBusy }"
                :disabled="session.replayBusy || (needsReplay && !target)"
                :style="{ '--progress': session.replayPercent + '%' }"
                @click="advance"
              >
                <UIcon v-if="needsReplay && !session.replayBusy" name="i-lucide-play" class="size-4" />
                {{ primaryLabel }}
                <UIcon v-if="!isLast && !needsReplay" name="i-lucide-arrow-right" class="size-4" />
              </button>
            </div>
          </template>
        </footer>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.lesson {
  position: fixed;
  inset: 64px auto 14px 12px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: 332px;
  overflow: hidden;
  border: 1px solid var(--st-float-border);
  border-radius: 20px;
  background: var(--st-elevated);
  color: var(--st-text);
  box-shadow: var(--st-shadow-soft);
}

header,
.lesson-number,
.lesson-info,
.lesson-actions,
.lesson-confirm,
summary,
button,
.lesson-mark {
  display: flex;
  align-items: center;
  gap: 8px;
}

header { padding: 18px 12px 0 18px; gap: 2px; }
header > div { flex: 1; min-width: 0; }
.lesson-mark {
  margin-right: 10px;
  width: 38px;
  height: 38px;
  justify-content: center;
  background: var(--st-hover);
  border-radius: 12px;
}

small,
.lesson-number,
.lesson-info {
  display: flex;
  color: var(--st-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

h2 {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 16px;
  font-weight: 650;
}

button {
  flex: none;
  min-width: 32px;
  min-height: 32px;
  justify-content: center;
  border-radius: 9px;
  color: var(--st-text-soft);
  cursor: pointer;
  font: inherit;
  transition: background-color .15s ease, color .15s ease;
}

button:hover:enabled { background-color: var(--st-hover); color: var(--st-text); }
button:disabled { opacity: .4; cursor: default; }

.lesson-track {
  flex: none;
  display: flex;
  gap: 4px;
  margin: 18px;
}

.lesson-track i {
  height: 3px;
  border-radius: 3px;
  flex: 1;
  background: var(--st-hover);
}
.lesson-track .is-done { background: var(--st-on); }
.lesson-list { flex: 0 1 auto; max-height: 42%; }

.lesson-step {
  flex: 1 0 136px;
  margin-top: 16px;
  padding: 14px 20px;
  border-top: 1px solid var(--st-border);
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.lesson-number,
.lesson-info { justify-content: space-between; }
.lesson-number button { margin-right: -6px; }
h3 {
  margin: 4px 0 10px;
  font-size: 19px;
  font-weight: 650;
  line-height: 1.35;
}

p {
  color: var(--st-text-soft);
  font-size: 14px;
  line-height: 1.75;
  overflow-wrap: anywhere;
  white-space: pre-line;
}

video {
  width: 100%;
  max-height: 180px;
  margin-top: 14px;
  border-radius: 10px;
  background: #101012;
}

details {
  margin-top: 14px;
  padding: 0 12px;
  border-radius: 10px;
  background: var(--st-hover);
}

summary {
  padding: 10px 0;
  color: var(--st-text-soft);
  font-size: 13px;
  cursor: pointer;
  list-style: none;
}
summary::-webkit-details-marker { display: none; }
summary > :last-child { margin-left: auto; }
details[open] summary > :last-child { transform: rotate(180deg); }
details p { padding-bottom: 8px; font-size: 12px; }
p[role] { margin-top: 10px; color: var(--st-text); font-size: 13px; }

footer {
  padding: 0 18px 18px;
  flex: none;
  border-top: 1px solid var(--st-border);
}

.lesson-info { min-height: 40px; }
.lesson-info button { margin-right: -6px; padding: 0 6px; }
.lesson-actions button,
.lesson-primary {
  min-height: 42px;
  min-width: 42px;
  border-radius: 12px;
  background-color: var(--st-hover);
  font-size: 14px;
  font-weight: 600;
}

.lesson-actions button:first-child:hover:enabled { background-color: var(--st-float-border); }
button.lesson-primary {
  flex: 1;
  background-color: var(--st-on);
  color: var(--st-on-text);
}
button.lesson-primary:enabled:hover {
  color: var(--st-on-text);
  background-color: color-mix(in srgb, var(--st-on) 90%, var(--st-on-text));
}
button.is-busy {
  opacity: 1;
  cursor: progress;
  background-image: linear-gradient(to right, transparent var(--progress), #80808050 var(--progress));
}

.is-compact header { padding: 8px 10px 0 14px; }
.is-compact .lesson-mark,
.is-compact .lesson-number span { display: none; }
.is-compact header > div { display: flex; align-items: center; gap: 10px; }
.is-compact small { font-size: 11px; flex: none; }
.is-compact h2 { font-size: 13px; }
.is-compact .lesson-track { margin: 6px 14px; }
.is-compact .lesson-list { flex: 1; max-height: none; }
.is-compact .lesson-step { flex: 1; margin: 0; padding: 4px 16px; border: none; }
.is-compact .lesson-number { float: right; }
.is-compact h3 { font-size: 16px; margin: 4px 0; }
.is-compact p { font-size: 13px; line-height: 1.55; }
.is-compact details { margin-top: 8px; }
.is-compact footer { padding: 0 12px 10px; border: none; }
.is-compact .lesson-info { min-height: 30px; }
.is-compact footer > button { width: 100%; margin-top: 5px; }

/* 优先完整显示播放器和播放控件，长说明留在同一个滚动区。 */
.is-compact:has(video) .lesson-info { display: none; }
.is-compact:has(video) footer { padding-top: 6px; }
.is-compact .lesson-step:has(video) {
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-rows: 32px max(96px, calc(100% - 32px)) auto;
}
.is-compact .lesson-step:has(video) .lesson-number { grid-area: 1 / 2; }
.is-compact .lesson-step:has(video) p { grid-area: 3 / 1 / 4 / -1; padding-top: 8px; }
.is-compact video {
  grid-area: 2 / 1 / 3 / -1;
  min-height: 0;
  height: 100%;
  margin: 0;
}
@media (min-width: 600px) {
  .is-compact .lesson-step:has(video) {
    grid-template-columns: 44% 1fr auto;
    grid-template-rows: 32px 1fr;
    column-gap: 14px;
  }
  .is-compact .lesson-step:has(video) .lesson-number { grid-area: 1 / 3; }
  .is-compact .lesson-step:has(video) p { grid-area: 2 / 2 / 3 / -1; }
  .is-compact video { grid-area: 1 / 1 / 3 / 2; }
}

@media (min-width: 861px) and (max-height: 720px) {
  header { padding-top: 12px; }
  .lesson-track { margin: 12px 18px; }
  .lesson-step { padding-block: 6px; margin-top: 10px; }
  h3 { margin: 2px 0 6px; }
  details { margin-top: 8px; }
  footer { padding-bottom: 12px; }
}
@media (max-width: 860px) {
  .lesson {
    inset: auto 8px 8px;
    height: min(calc(48dvh - 12px), 292px);
    width: auto;
  }
}
@media (min-width: 861px) and (max-height: 609px) {
  .lesson { top: 58px; bottom: 8px; }
}
</style>
