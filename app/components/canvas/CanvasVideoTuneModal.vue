<script setup lang="ts">
import taskApi from '~/api/task'
import type { GenerationModel } from '~/types/creative'
import { buildCanvasTuningMessages, canvasTuningMode, flattenTuningMessages, introducedReferenceTokens, isWanVideoModel, type CanvasTuningDomain, type CanvasTuningMode } from '~/utils/canvas-video-tune'
import { canvasRefSupport } from '~/utils/canvas-reference-support'
import { prettyModelSlug } from '~/utils/model-name'
import StudioSelect from '~/components/studio/StudioSelect.vue'
import { loadKnowledge, parseTuningResult } from '~/utils/wan-tuner/wan-tuner-core.js'

const props = defineProps<{
  open: boolean
  prompt: string
  targetModel: string
  videoMode: string
  params?: Record<string, unknown>
  media?: Array<{ id: string, kind: 'image' | 'video' | 'audio', role: string, url?: string, name?: string, assetId?: number }>
  confirmSpend?: (model: string) => Promise<boolean>
}>()

const emit = defineEmits<{
  close: []
  apply: [prompt: string]
}>()

const { t, locale } = useI18n()
const generationModels = useState<GenerationModel[]>('generation-models', () => [])
const { displayName: modelDisplayName } = useModelDisplayName()
const { resolveVisionTextModel } = useCanvasCatalog()
const { load: loadModelDetail } = useGenerationModelDetail()

const draft = ref(props.prompt)
const domain = ref<CanvasTuningDomain>('general')
const mode = ref<CanvasTuningMode>(canvasTuningMode(props.videoMode))
const output = ref<'quick' | 'full' | 'diagnose'>('quick')
const analyze = ref(true)
const issue = ref('')
const modelId = ref('')
const busy = ref(false)
const error = ref('')
const suggestion = ref('')
const analysis = ref('')
let seq = 0

const textModels = computed(() => {
  const text = generationModels.value.filter(item => item.type === 'text' && item.priced && !/tts|audio|transcribe|realtime|embedding/i.test(item.model))
  return text.length ? text : generationModels.value.filter(item => item.type === 'text')
})
const domainOptions = computed(() => [
  { value: 'general', label: t('通用') },
  { value: 'drama', label: t('common.shared.shortDrama') },
  { value: 'ecommerce', label: t('canvas.videoTune.domainEcommerce') },
])
const modeOptions = computed(() => [
  { value: 'text-to-video', label: t('canvas.shared.textToVideo') },
  { value: 'first-frame', label: t('首帧') },
  { value: 'first-last-frame', label: t('首尾帧') },
  { value: 'reference', label: t('参考素材') },
  { value: 'v2v', label: t('canvas.videoTune.modeV2v') },
])
const outputOptions = computed(() => [
  { value: 'quick', label: t('canvas.videoTune.outputQuick') },
  { value: 'full', label: t('canvas.videoTune.outputFull') },
  { value: 'diagnose', label: t('canvas.videoTune.outputDiagnose') },
])
const modelOptions = computed(() => {
  if (!textModels.value.length)
    return [{ value: '', label: t('canvas.videoTune.noTextModel'), disabled: true }]
  return textModels.value.map(item => ({
    value: item.model,
    label: prettyModelSlug(item.model) || item.model,
  }))
})
const readyMedia = computed(() => (props.media || []).filter(item => item.url))

watch(() => props.open, (open) => {
  if (!open)
    return
  draft.value = props.prompt
  mode.value = canvasTuningMode(props.videoMode)
  suggestion.value = ''
  analysis.value = ''
  error.value = ''
  if (modelId.value)
    return
  void resolveVisionTextModel().then((vision) => {
    if (!props.open || modelId.value)
      return
    modelId.value = vision || textModels.value[0]?.model || ''
  })
})

function onKey(event: KeyboardEvent) {
  if (!props.open || event.key !== 'Escape')
    return
  if (document.querySelector('.studio-select__menu'))
    return
  event.stopPropagation()
  emit('close')
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onUnmounted(() => window.removeEventListener('keydown', onKey, true))

async function waitText(taskId: number, current: number) {
  for (let i = 0; i < 60; i++) {
    await new Promise(resolve => setTimeout(resolve, 2000))
    if (current !== seq)
      throw new Error('cancelled')
    const res = await taskApi.get(taskId)
    const task = res?.data
    if (!res?.success || !task)
      continue
    if (task.status === 'succeeded')
      return String(task.result_text || '')
    if (task.status === 'failed' || task.status === 'cancelled')
      throw new Error(task.error_msg || t('canvas.videoTune.tuneFail'))
  }
  throw new Error(t('canvas.videoTune.timeout'))
}

async function run() {
  const prompt = draft.value.trim()
  if (!prompt || busy.value)
    return
  if (output.value === 'diagnose' && !issue.value.trim()) {
    error.value = t('canvas.videoTune.issueRequired')
    return
  }
  const model = modelId.value
  if (!model) {
    error.value = t('暂无可用的文本模型，请联系运营开通')
    return
  }
  if (props.confirmSpend && !await props.confirmSpend(model))
    return
  const current = ++seq
  busy.value = true
  error.value = ''
  suggestion.value = ''
  analysis.value = ''
  try {
    const knowledge = await loadKnowledge()
    const detail = props.targetModel ? await loadModelDetail(props.targetModel) : null
    const support = canvasRefSupport({ kind: 'video', detail: detail || undefined })
    const context = {
      domain: domain.value,
      mode: mode.value,
      output: output.value,
      prompt,
      targetModel: props.targetModel,
      params: props.params || {},
      media: analyze.value ? readyMedia.value.map(item => ({ ...item, ready: true })) : [],
      locale: locale.value || 'zh-CN',
      capabilities: {
        known: support.known,
        roles: [...support.roles],
        maxCount: support.maxCount,
      },
      ...(output.value === 'diagnose' ? { issue: { description: issue.value.trim() } } : {}),
    }
    const instruction = flattenTuningMessages(buildCanvasTuningMessages(context, knowledge))
    const inputs = analyze.value
      ? readyMedia.value.filter(item => item.kind === 'image' && item.assetId).map(item => ({ asset_id: item.assetId!, role: 'image' as const }))
      : []
    const res = await taskApi.create({
      type: 'text',
      model,
      prompt: instruction,
      params: { optimize: 'video-tune', output: output.value },
      inputs,
    })
    if (current !== seq)
      return
    if (!res?.success || !res.data)
      throw new Error(res?.message || t('提交失败'))
    const text = res.data.status === 'succeeded' ? String(res.data.result_text || '') : await waitText(res.data.id, current)
    if (current !== seq)
      return
    const wan = isWanVideoModel(props.targetModel)
    try {
      const parsed = parseTuningResult(text, { requireDiagnosis: output.value === 'diagnose', ...(wan ? { context } : {}) })
      const fresh = wan ? [] : introducedReferenceTokens(prompt, parsed.prompt)
      if (fresh.length)
        throw new Error(t('canvas.videoTune.badRefSyntax'))
      suggestion.value = parsed.prompt
      analysis.value = [parsed.analysis, ...parsed.changes, ...parsed.risks].filter(Boolean).join('\n')
    }
    catch (reason) {
      if (reason instanceof Error && reason.message === t('canvas.videoTune.badRefSyntax'))
        throw reason
      const raw = text.trim()
      if (!raw)
        throw new Error(t('模型没有返回内容'), { cause: reason })
      if (!wan && introducedReferenceTokens(prompt, raw).length)
        throw new Error(t('canvas.videoTune.badRefSyntax'), { cause: reason })
      suggestion.value = raw
    }
  }
  catch (reason) {
    if (current !== seq || (reason instanceof Error && reason.message === 'cancelled'))
      return
    error.value = reason instanceof Error ? reason.message : t('canvas.videoTune.tuneFail')
  }
  finally {
    if (current === seq)
      busy.value = false
  }
}

function apply() {
  const next = suggestion.value.trim()
  if (!next || busy.value)
    return
  emit('apply', next)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="studio-modal-mask" @click.self="emit('close')" @pointerdown.stop>
      <div class="studio-modal canvas-presets canvas-optimize is-tune" role="dialog" aria-modal="true">
        <header class="asset-picker__head">
          <div>
            <h2>{{ t('canvas.videoTune.title') }}</h2>
            <p>{{ targetModel ? modelDisplayName(targetModel) : t('canvas.videoTune.currentVideoModel') }} · {{ t('canvas.videoTune.subtitle') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <div class="canvas-tune">
          <label class="canvas-tune__field">
            <span>{{ t('canvas.videoTune.originalPrompt') }}</span>
            <textarea v-model="draft" rows="4" :disabled="busy" />
          </label>
          <div class="canvas-tune__grid">
            <label class="canvas-tune__field">
              <span>{{ t('canvas.videoTune.domain') }}</span>
              <StudioSelect v-model="domain" :options="domainOptions" :sr-label="t('canvas.videoTune.domain')" :disabled="busy" />
            </label>
            <label class="canvas-tune__field">
              <span>{{ t('canvas.videoTune.genMode') }}</span>
              <StudioSelect v-model="mode" :options="modeOptions" :sr-label="t('canvas.videoTune.genMode')" :disabled="busy" />
            </label>
            <label class="canvas-tune__field">
              <span>{{ t('canvas.videoTune.outputLabel') }}</span>
              <StudioSelect v-model="output" :options="outputOptions" :sr-label="t('canvas.videoTune.outputLabel')" :disabled="busy" />
            </label>
          </div>
          <label class="canvas-tune__field">
            <span>{{ t('canvas.videoTune.tuneModel') }}</span>
            <StudioSelect v-model="modelId" :options="modelOptions" :sr-label="t('canvas.videoTune.tuneModel')" :disabled="busy || !textModels.length" />
          </label>
          <label class="canvas-tune__check">
            <input v-model="analyze" type="checkbox" :disabled="busy">
            <span>{{ t('canvas.videoTune.analyzeHint') }}</span>
          </label>
          <p v-if="readyMedia.length" class="canvas-tune__media">
            <span v-for="item in readyMedia" :key="item.id">{{ item.name || item.role }}</span>
          </p>
          <label v-if="output === 'diagnose'" class="canvas-tune__field">
            <span>{{ t('canvas.videoTune.issueLabel') }}</span>
            <textarea v-model="issue" rows="3" :disabled="busy" :placeholder="t('canvas.videoTune.issuePlaceholder')" />
          </label>
          <p v-if="error" class="canvas-optimize__err">{{ error }}</p>
          <div v-if="busy || suggestion" class="canvas-optimize__cols">
            <section>
              <h3>{{ t('原文') }}</h3>
              <pre>{{ draft }}</pre>
            </section>
            <section :class="{ 'is-busy': busy }">
              <h3>{{ t('canvas.videoTune.result') }}</h3>
              <p v-if="busy" class="canvas-optimize__wait">
                <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
                {{ t('canvas.videoTune.busyHint') }}
              </p>
              <pre v-else>{{ suggestion }}</pre>
            </section>
          </div>
          <p v-if="analysis" class="canvas-tune__analysis">{{ analysis }}</p>
        </div>

        <div class="canvas-optimize__actions">
          <button type="button" class="canvas-optimize__ghost" @click="emit('close')">{{ t('关闭') }}</button>
          <button type="button" class="canvas-optimize__ghost" :disabled="busy || !draft.trim()" @click="run">
            {{ busy ? t('canvas.videoTune.tuning') : t('canvas.videoTune.start') }}
          </button>
          <button type="button" class="canvas-optimize__go" :disabled="busy || !suggestion.trim()" @click="apply">
            {{ t('canvas.videoTune.apply') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
