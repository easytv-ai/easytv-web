<script setup lang="ts">
import { viralAccentTimes } from '~/utils/canvas-viral-audio'
import { viralMappedEntities, viralShotEntities, viralUseSource, type ViralEntityKind, type ViralPlan, type ViralShot } from '~/utils/canvas-viral'
import { shortModelName } from '~/utils/model-name'

const { t } = useI18n()

export type ViralModelChoice = {
  id: string
  label: string
  icon?: string
  price: string
}

const props = withDefaults(defineProps<{
  background?: boolean
  open: boolean
  /** confirm 先拉片；review 替换素材后再按分镜生成 */
  stage?: 'confirm' | 'review'
  /** 这一步的预估积分。null 表示原片时长还在读，或清晰度还没从参数表读回来 */
  points?: number | null
  durationReady?: boolean
  /** 模型参数表已读完，生成键可以按当前档报价 */
  specReady?: boolean
  imageIssues?: Record<string, string>
  plan?: ViralPlan | null
  clipSeconds?: number[]
  sourceUrl?: string
  versions?: { index: number, count: number }
  picturesPending?: boolean
  picturesBusy?: boolean
  pictureError?: string
  audioBusy?: boolean
  transcribing?: boolean
  submitting?: boolean
  step?: string
  panelStyle?: Record<string, string> | null
  models?: ViralModelChoice[]
  modelId?: string
  ratio?: string
  ratios?: string[]
  resolution?: string
  resolutions?: string[]
}>(), {
  stage: 'confirm',
  points: null,
  durationReady: false,
  specReady: true,
  imageIssues: () => ({}),
  plan: null,
  clipSeconds: () => [],
  sourceUrl: '',
  audioBusy: false,
  transcribing: false,
  submitting: false,
  step: '',
  panelStyle: null,
  models: () => [],
  modelId: '',
  ratio: '',
  ratios: () => [],
  resolution: '',
  resolutions: () => [],
})

const emit = defineEmits<{
  close: []
  submit: []
  reset: []
  version: [index: number]
  relink: []
  retryPictures: []
  skipPictures: []
  pick: [id: string]
  clear: [id: string]
  source: [enabled: boolean]
  merge: [enabled: boolean]
  bind: [index: number, ids?: string[]]
  rhythm: []
  transcribe: []
  dialogue: [index: number, text: string]
  target: [id: string, text: string]
  extra: [text: string]
  shot: [index: number, text: string]
  commit: []
  'update:modelId': [id: string]
  'update:ratio': [value: string]
  'update:resolution': [value: string]
}>()

const root = ref<HTMLElement | null>(null)
const menu = ref<'' | 'model' | 'ratio' | 'resolution'>('')

const mapped = computed(() => viralMappedEntities(props.plan?.entities || []))
const category = ref<ViralEntityKind | 'all'>('all')
const categories = computed(() => {
  const kinds = new Set(props.plan?.entities.map(entity => entity.kind))
  return (['role', 'scene', 'element'] as const).filter(kind => kinds.has(kind))
})
const entities = computed(() => (props.plan?.entities || []).filter(entity =>
  category.value === 'all' || category.value === entity.kind,
))
const faithful = computed(() => props.plan && viralUseSource(props.plan))
const player = ref<HTMLVideoElement>()
const activeIndex = ref(0)
const activeShot = computed(() => props.plan?.shots[activeIndex.value])
const previewFailed = ref(false)

function seekShot(index: number, play = false) {
  activeIndex.value = index
  const video = player.value
  if (!video || !activeShot.value)
    return
  video.currentTime = activeShot.value.start
  if (play) {
    video.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    void video.play().catch(() => {})
  }
  else {
    video.pause()
  }
}

function stopAtCut() {
  const video = player.value
  if (video && activeShot.value && video.currentTime >= activeShot.value.end && !video.paused)
    video.pause()
}

function toggleBinding(index: number, shot: ViralShot, id: string) {
  const ids = viralShotEntities(mapped.value, shot).map(item => item.id)
  emit('bind', index, ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id])
}

function refNumber(shot: ViralShot, id: string) {
  return viralShotEntities(mapped.value, shot).findIndex(item => item.id === id) + 1
}

watch(() => [props.sourceUrl, props.versions?.index] as const, () => {
  activeIndex.value = 0
  category.value = 'all'
  previewFailed.value = false
})

// 单独用一个静音播放器依次取每镜中点，避免拖动原片。只显示画面，不导出跨域像素。
const frameTimes = computed(() => props.plan?.shots.map(shot => (shot.start + shot.end) / 2) || [])
watch([root, () => props.sourceUrl, () => frameTimes.value.join(',')], ([element, url], _, onCleanup) => {
  const frames = element?.querySelectorAll<HTMLCanvasElement>('.canvas-viral__frame')
  if (!frames?.length)
    return
  frames.forEach(frame => frame.hidden = true)
  if (!url)
    return
  const times = frameTimes.value
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'metadata'
  let index = 0
  function dispose() {
    video.onloadedmetadata = video.onseeked = video.onerror = null
    video.removeAttribute('src')
    video.load()
  }
  function nextFrame() {
    const time = times[index]
    if (time === undefined || time >= video.duration)
      return dispose()
    video.currentTime = time
  }
  video.onloadedmetadata = nextFrame
  video.onerror = dispose
  video.onseeked = () => {
    const frame = frames[index++]
    const context = frame?.getContext('2d')
    if (frame && context && video.videoWidth && video.videoHeight) {
      const scale = Math.min(280 / video.videoWidth, 200 / video.videoHeight)
      frame.width = Math.round(video.videoWidth * scale)
      frame.height = Math.round(video.videoHeight * scale)
      context.drawImage(video, 0, 0, frame.width, frame.height)
      frame.hidden = false
    }
    nextFrame()
  }
  video.src = url
  onCleanup(dispose)
}, { flush: 'post' })

const currentModel = computed(() => props.models.find(item => item.id === props.modelId))
const modelLabel = computed(() => shortModelName({ model: props.modelId, label: currentModel.value?.label || '' }))

function ratioBox(value: string) {
  const [width, height] = value.split(':').map(Number)
  if (!width || !height || width < 0 || height < 0)
    return
  const scale = 100 / Math.max(width, height)
  return { width: `${width * scale}%`, height: `${height * scale}%` }
}

function toggleMenu(name: typeof menu.value) {
  if (props.submitting || !name)
    return
  menu.value = menu.value === name ? '' : name
  if (menu.value === 'model') {
    nextTick(() => root.value?.querySelector('.canvas-viral__menu-item.is-on')?.scrollIntoView({ block: 'nearest' }))
  }
}

function chooseModel(id: string) {
  menu.value = ''
  if (id && id !== props.modelId)
    emit('update:modelId', id)
}

function chooseRatio(value: string) {
  menu.value = ''
  emit('update:ratio', value)
}

function chooseResolution(value: string) {
  menu.value = ''
  emit('update:resolution', value)
}

function onDocPointer(event: PointerEvent) {
  const el = root.value
  if (!el || (event.target instanceof Element && el.contains(event.target) && event.target.closest('.canvas-viral__field')))
    return
  menu.value = ''
}

onMounted(() => document.addEventListener('pointerdown', onDocPointer, true))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointer, true))

const KIND_LABEL: Record<ViralEntityKind, string> = {
  role: '角色',
  scene: '场景',
  element: '元素',
}

const sendDisabled = computed(() => {
  if (props.submitting)
    return true
  if (props.stage === 'confirm')
    return !props.durationReady
  return props.picturesPending || (faithful.value && !!props.plan?.sourceKey && !props.sourceUrl) || props.transcribing || props.audioBusy || !props.clipSeconds.length || !props.plan?.shots.length || !props.specReady || Object.keys(props.imageIssues).length > 0
})

const pointsText = computed(() => props.points === null ? '…' : String(props.points))

/** 拉片用后台默认看图模型，不吃这条视频模型和画幅、清晰度。出片阶段才显示。 */
const showGenerateParams = computed(() => props.stage === 'review')

watch(showGenerateParams, (review) => {
  menu.value = ''
  if (review)
    nextTick(() => root.value?.focus({ preventScroll: true }))
}, { immediate: true })

function onEscape() {
  if (menu.value) {
    root.value?.querySelector<HTMLButtonElement>('.canvas-viral__field-btn.is-on')?.focus()
    menu.value = ''
  }
  else {
    emit('close')
  }
}

function onTab(event: KeyboardEvent) {
  if (!showGenerateParams.value || !root.value)
    return
  const controls = root.value.querySelectorAll<HTMLElement>('button:enabled, textarea:enabled, input:enabled')
  const first = controls[0]
  const last = controls[controls.length - 1]
  if (!first || !last)
    return
  if (event.shiftKey ? event.target === first || event.target === root.value : event.target === last) {
    event.preventDefault()
    const target = event.shiftKey ? last : first
    target.focus()
  }
}

function onSubmit() {
  if (sendDisabled.value)
    return
  menu.value = ''
  emit('submit')
}
</script>

<template>
  <Teleport to="body" :disabled="!showGenerateParams">
    <div
      v-if="open && (showGenerateParams ? plan : panelStyle)"
      :class="showGenerateParams ? 'studio-modal-mask canvas-viral-mask' : 'contents'"
      @pointerdown.stop
      @click.self="emit('close')"
      @dblclick.stop
    >
      <div
        ref="root"
        class="canvas-viral nodrag nopan nowheel"
        :class="{ 'is-review': showGenerateParams }"
        :style="showGenerateParams ? undefined : panelStyle"
        :role="showGenerateParams ? 'dialog' : undefined"
        :aria-modal="showGenerateParams || undefined"
        :aria-label="t('爆款复刻')"
        tabindex="-1"
        @keydown.stop
        @keydown.tab="onTab"
        @keydown.esc.prevent="onEscape"
      >
        <template v-if="showGenerateParams && plan">
          <header class="canvas-viral__head">
            <UIcon name="i-lucide-clapperboard" class="size-5" />
            <strong>{{ t('爆款复刻') }}</strong>
            <div class="canvas-viral__options">
              <div v-if="versions" class="canvas-viral__modes">
                <button
                  v-for="n in versions.count" :key="n" type="button"
                  :aria-pressed="versions.index === n - 1" :disabled="submitting || audioBusy || transcribing"
                  @click="emit('version', n - 1)"
                >V{{ n }}</button>
              </div>
              <div class="canvas-viral__modes">
                <button type="button" :disabled="submitting" :aria-pressed="!!faithful" @click="emit('source', true)">
                  {{ t('canvas.remix.faithful') }}
                </button>
                <button type="button" :disabled="submitting" :aria-pressed="!faithful" @click="emit('source', false)">
                  {{ t('canvas.remix.creative') }}
                </button>
              </div>
              <span>{{ faithful ? t(plan.sourceKey ? 'home.hero.remakeOriginalHint' : 'canvas.remix.faithfulHint') : t('canvas.remix.creativeHint') }}</span>
            </div>
            <button type="button" class="canvas-viral__reset" :disabled="submitting || audioBusy || transcribing || (!!plan.sourceKey && !sourceUrl)" @click="emit('reset')">
              <UIcon name="i-lucide-rotate-ccw" class="size-3.5" />
              {{ t('重新拉片') }}
            </button>
            <button type="button" class="canvas-viral__x" :aria-label="t('关闭')" @click="emit('close')">
              <UIcon name="i-lucide-x" class="size-4" />
            </button>
          </header>
          <div class="canvas-viral__review">
            <section class="canvas-viral__materials">
              <div class="canvas-viral__original">
                <video
                  v-if="sourceUrl && !previewFailed"
                  ref="player"
                  :src="sourceUrl"
                  preload="metadata"
                  controls
                  playsinline
                  :aria-label="t('canvas.remix.original')"
                  @loadedmetadata="seekShot(activeIndex)"
                  @timeupdate="stopAtCut"
                  @error="previewFailed = true"
                />
                <button v-else-if="plan.sourceKey" type="button" class="canvas-viral__reset" @click="emit('relink')">
                  {{ t('home.hero.remakeRelink') }}
                </button>
                <span v-else>{{ t('canvas.shared.videoReadFail') }}</span>
                <div v-if="activeShot" class="canvas-viral__comparison">
                  <strong>{{ t('canvas.remix.original') }} · {{ t('镜头 {n}', { n: activeIndex + 1 }) }}</strong>
                  <p>{{ activeShot.source || activeShot.text }}</p>
                </div>
              </div>
              <div class="canvas-viral__audio">
                <button type="button" :disabled="submitting || audioBusy || transcribing || (!!plan.sourceKey && !sourceUrl)" @click="emit('rhythm')">
                  <UIcon :name="audioBusy ? 'i-lucide-loader-circle' : 'i-lucide-audio-lines'" class="size-4" :class="{ 'animate-spin': audioBusy }" />
                  {{ plan.accents ? t('canvas.remix.accents', { n: plan.accents.length }) : t('canvas.remix.rhythm') }}
                </button>
                <button type="button" :disabled="submitting || audioBusy || transcribing || (!!plan.sourceKey && !sourceUrl)" @click="emit('transcribe')">
                  <UIcon name="i-lucide-captions" class="size-4" />
                  {{ transcribing ? t('canvas.remix.transcribing') : t('语音转字幕') }}
                </button>
              </div>
              <div class="canvas-viral__library">
                <h3>{{ t('替换素材') }}<span>{{ plan.entities.length }}</span></h3>
                <div v-if="categories.length > 1" class="canvas-viral__filters" role="group" :aria-label="t('替换素材')">
                  <button type="button" :aria-pressed="category === 'all'" @click="category = 'all'">{{ t('全部') }}</button>
                  <button v-for="kind in categories" :key="kind" type="button" :aria-pressed="category === kind" @click="category = kind">
                    {{ t(KIND_LABEL[kind]) }}
                  </button>
                </div>
              </div>
              <div v-if="picturesPending" class="canvas-viral__audio" role="status">
                <span v-if="picturesBusy">{{ t('home.hero.remakePreparing') }}</span>
                <template v-else>
                  <button v-if="pictureError" type="button" :title="pictureError" @click="emit('retryPictures')">{{ t('home.hero.remakeRetryUpload') }}</button>
                  <button type="button" @click="emit('skipPictures')">{{ t('home.hero.remakeSkipPicture') }}</button>
                </template>
              </div>
              <div v-if="plan.entities.length" :key="category" class="canvas-viral__entities">
                <div v-for="entity in entities" :key="entity.id" class="canvas-viral__entity" :class="{ 'is-picked': entity.assetId }">
                  <button type="button" class="canvas-viral__entity-main" :disabled="submitting" :title="imageIssues[entity.id] || t('换素材')" @click="emit('pick', entity.id)">
                    <span v-if="entity.url" class="canvas-viral__thumb relative">
                      <img :src="entity.url" alt="" class="canvas-viral__thumb">
                      <i v-if="imageIssues[entity.id]" class="canvas-ref-invalid" aria-hidden="true">×</i>
                    </span>
                    <span class="canvas-viral__entity-copy">
                      <span class="canvas-viral__entity-name">{{ entity.name }}</span>
                      <span v-if="imageIssues[entity.id]" class="block text-xs text-red-400" role="alert">{{ imageIssues[entity.id] }}</span>
                      <span v-else class="canvas-viral__entity-note" :title="entity.assetName || entity.note">{{ entity.assetName || entity.note || t('换素材') }}</span>
                    </span>
                    <span v-if="category === 'all'" class="canvas-viral__kind">{{ t(KIND_LABEL[entity.kind]) }}</span>
                    <span v-if="!entity.assetId" class="canvas-viral__add"><UIcon name="i-lucide-plus" class="size-4" /></span>
                  </button>
                  <button
                    v-if="entity.assetId"
                    type="button"
                    class="canvas-viral__x"
                    :aria-label="t('清除替换')"
                    :title="t('清除替换')"
                    :disabled="submitting"
                    @click="emit('clear', entity.id)"
                  >
                    <UIcon name="i-lucide-x" class="size-3.5" />
                  </button>
                  <input
                    v-if="entity.assetId"
                    class="canvas-viral__target"
                    :value="entity.target || ''"
                    :placeholder="t('描述要把主体替换成什么')"
                    :aria-label="entity.name + ' · ' + t('描述要把主体替换成什么')"
                    maxlength="80"
                    :disabled="submitting"
                    @input="emit('target', entity.id, ($event.target as HTMLInputElement).value)"
                    @change="emit('commit')"
                  >
                </div>
              </div>
              <p v-else class="canvas-viral__hint">{{ t('这次拉片没有标出可替换对象，可以直接按分镜生成') }}</p>
            </section>
            <section class="canvas-viral__script">
              <h3>
                {{ t('分镜脚本') }}<span>{{ plan.shots.length }}</span>
                <span v-if="clipSeconds.length">{{ t('canvas.imageEdit.remakePreview', { n: clipSeconds.length, seconds: clipSeconds.reduce((sum, n) => sum + n, 0) }) }}</span>
                <label v-if="clipSeconds.length > 1" class="canvas-viral__auto">
                  <input type="checkbox" :disabled="submitting" :checked="plan.autoMerge !== false" @change="emit('merge', ($event.target as HTMLInputElement).checked)">
                  {{ background ? t('canvas.remix.mergeBackground') : t('canvas.remix.autoMerge') }}
                </label>
              </h3>
              <ol class="canvas-viral__shots">
                <li v-for="(shot, index) in plan.shots" :key="index" :class="{ 'is-active': index === activeIndex }">
                  <button
                    type="button" class="canvas-viral__timing"
                    :aria-label="(sourceUrl && !previewFailed ? t('播放') + ' · ' : '') + t('镜头 {n}', { n: index + 1 })"
                    :aria-current="index === activeIndex || undefined"
                    @click="seekShot(index, true)"
                  >
                    <span v-if="sourceUrl && !previewFailed" class="canvas-viral__poster">
                      <canvas class="canvas-viral__frame" hidden aria-hidden="true" />
                      <span class="canvas-viral__play"><UIcon name="i-lucide-play" class="size-3.5" /></span>
                    </span>
                    <span class="canvas-viral__time">{{ shot.start }} – {{ shot.end }}s</span>
                  </button>
                  <div class="canvas-viral__body">
                    <label class="canvas-viral__description">
                      <strong>
                        {{ t('镜头 {n}', { n: index + 1 }) }}
                        <UIcon name="i-lucide-pencil" class="size-3.5" />
                      </strong>
                      <textarea
                        :value="shot.text"
                        rows="2"
                        maxlength="400"
                        :disabled="submitting"
                        :aria-label="t('镜头 {n}', { n: index + 1 })"
                        @focus="seekShot(index)"
                        @input="emit('shot', index, ($event.target as HTMLTextAreaElement).value)"
                        @change="emit('commit')"
                      />
                    </label>
                    <label v-if="shot.dialogue !== undefined" class="canvas-viral__speech">
                      {{ t('canvas.remix.speech') }}
                      <textarea
                        :value="shot.dialogue"
                        rows="1"
                        maxlength="400"
                        :disabled="submitting"
                        @focus="seekShot(index)"
                        @input="emit('dialogue', index, ($event.target as HTMLTextAreaElement).value)"
                        @change="emit('commit')"
                      />
                    </label>
                    <small v-if="viralAccentTimes(plan.accents, shot).length" class="canvas-viral__beats">
                      {{ t('canvas.remix.hits') }} · {{ viralAccentTimes(plan.accents, shot).join('s · ') }}s
                    </small>
                    <div v-if="mapped.length" class="canvas-viral__bindings">
                      <button type="button" :disabled="submitting" :aria-pressed="!shot.entityIds" @click="emit('bind', index)">
                        <UIcon :name="shot.entityIds ? 'i-lucide-layers' : 'i-lucide-check'" class="size-3.5 shrink-0" />
                        {{ t('canvas.remix.inherit') }}
                      </button>
                      <button
                        v-for="entity in mapped" :key="entity.id" type="button"
                        :aria-pressed="!!refNumber(shot, entity.id)" :disabled="submitting"
                        :title="entity.assetName || entity.name" @click="toggleBinding(index, shot, entity.id)"
                      >
                        <img v-if="entity.url" :src="entity.url" alt="">
                        <span>{{ entity.name }}</span>
                        <small v-if="refNumber(shot, entity.id)">{{ t('canvas.shared.refNumber', { n: refNumber(shot, entity.id) }) }}</small>
                      </button>
                    </div>
                  </div>
                </li>
              </ol>
            </section>
          </div>
          <label class="canvas-viral__extra">
            <span>{{ t('额外要求') }}</span>
            <textarea
              :value="plan.extra"
              rows="1"
              maxlength="300"
              :disabled="submitting"
              :placeholder="t('可选，例如改成黄昏、换成另一套衣服')"
              @input="emit('extra', ($event.target as HTMLTextAreaElement).value)"
              @change="emit('commit')"
            />
          </label>
        </template>
        <div class="canvas-viral__pill">
          <template v-if="!showGenerateParams">
            <button type="button" class="canvas-viral__x" :aria-label="t('关闭')" @click="emit('close')">
              <UIcon name="i-lucide-x" class="size-4" />
            </button>
            <span class="canvas-viral__title">{{ t('home.hero.remake') }}</span>
            <button type="button" class="canvas-viral__info" :aria-label="t('功能说明')">
              <UIcon name="i-lucide-info" class="size-4" />
              <span class="canvas-tip canvas-tip--up">{{ t('先拉片，再替换角色、场景和元素，最后按分镜生成') }}</span>
            </button>
          </template>
          <div v-else class="canvas-viral__params">
            <div v-if="models.length" class="canvas-viral__field">
              <button
                type="button"
                class="canvas-viral__field-btn"
                :class="{ 'is-on': menu === 'model' }"
                :aria-expanded="menu === 'model'"
                :disabled="submitting"
                :aria-label="t('模型') + ' · ' + modelLabel"
                :title="modelLabel"
                @click="toggleMenu('model')"
              >
                <CanvasModelIcon :key="modelId" :icon="currentModel?.icon" :fallback="modelLabel" />
                <span class="canvas-viral__field-name">{{ modelLabel }}</span>
                <UIcon name="i-lucide-chevron-down" class="size-3.5 shrink-0" />
              </button>
              <div v-if="menu === 'model'" class="canvas-viral__menu canvas-viral__menu--models" role="group" :aria-label="t('视频模型')">
                <div class="canvas-viral__menu-head">
                  {{ t('视频模型') }}
                  <span v-if="models.some(item => item.price)">{{ t('单价') }}</span>
                </div>
                <button
                  v-for="item in models"
                  :key="item.id"
                  type="button"
                  class="canvas-viral__menu-item"
                  :class="{ 'is-on': item.id === modelId }"
                  :aria-pressed="item.id === modelId"
                  @click="chooseModel(item.id)"
                >
                  <CanvasModelIcon :icon="item.icon" :fallback="item.label" />
                  <span class="canvas-viral__menu-name">{{ item.label }}</span>
                  <UIcon v-if="item.id === modelId" name="i-lucide-check" class="size-4 shrink-0" />
                  <span v-if="item.price" class="canvas-viral__menu-price">{{ item.price }}</span>
                </button>
              </div>
            </div>
            <div v-if="ratio" class="canvas-viral__field">
              <button
                type="button"
                class="canvas-viral__field-btn"
                :class="{ 'is-on': menu === 'ratio' }"
                :aria-expanded="menu === 'ratio'"
                :disabled="submitting || !ratios.length"
                :aria-label="t('画幅') + ' · ' + ratio"
                @click="toggleMenu('ratio')"
              >
                <span class="canvas-viral__aspect" aria-hidden="true">
                  <i v-if="ratioBox(ratio)" :style="ratioBox(ratio)" />
                  <UIcon v-else name="i-lucide-proportions" class="size-4" />
                </span>
                {{ ratio }}
                <UIcon name="i-lucide-chevron-down" class="size-3.5 shrink-0" />
              </button>
              <div v-if="menu === 'ratio'" class="canvas-viral__menu canvas-viral__menu--ratios">
                <div class="canvas-viral__menu-head">{{ t('画幅') }}</div>
                <div class="canvas-viral__picks">
                  <button
                    v-for="item in ratios"
                    :key="item"
                    type="button"
                    :class="{ 'is-on': item === ratio }"
                    :aria-pressed="item === ratio"
                    @click="chooseRatio(item)"
                  >
                    <span class="canvas-viral__aspect" aria-hidden="true">
                      <i v-if="ratioBox(item)" :style="ratioBox(item)" />
                      <UIcon v-else name="i-lucide-proportions" class="size-5" />
                    </span>
                    {{ item }}
                  </button>
                </div>
              </div>
            </div>
            <div v-if="resolutions.length || !specReady" class="canvas-viral__field">
              <button
                type="button"
                class="canvas-viral__field-btn"
                :class="{ 'is-on': menu === 'resolution' }"
                :aria-expanded="menu === 'resolution'"
                :disabled="submitting || !resolutions.length"
                :aria-label="t('清晰度') + ' · ' + resolution"
                @click="toggleMenu('resolution')"
              >
                <UIcon name="i-lucide-scan-line" class="size-4 shrink-0" />
                {{ resolution || '…' }}
                <UIcon name="i-lucide-chevron-down" class="size-3.5 shrink-0" />
              </button>
              <div v-if="menu === 'resolution'" class="canvas-viral__menu canvas-viral__menu--quality">
                <div class="canvas-viral__menu-head">{{ t('清晰度') }}</div>
                <button
                  v-for="item in resolutions"
                  :key="item"
                  type="button"
                  class="canvas-viral__menu-item"
                  :class="{ 'is-on': item === resolution }"
                  :aria-pressed="item === resolution"
                  @click="chooseResolution(item)"
                >
                  {{ item }}
                  <UIcon v-if="item === resolution" name="i-lucide-check" class="size-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
          <span v-if="step" class="canvas-viral__step" role="status">{{ step }}</span>
          <span v-if="showGenerateParams" class="canvas-viral__cost" :title="t('积分')">
            <UIcon name="i-lucide-sparkles" class="size-4" />
            {{ t('{n} 积分', { n: pointsText }) }}
          </span>
          <button
            type="button"
            class="canvas-viral__send"
            :disabled="sendDisabled"
            @click="onSubmit"
          >
            <UIcon
              v-if="submitting"
              name="i-lucide-loader-circle"
              class="size-4 animate-spin"
            />
            <span>{{ showGenerateParams ? t('按分镜生成') : t('home.hero.remakeContinue', { n: pointsText }) }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
