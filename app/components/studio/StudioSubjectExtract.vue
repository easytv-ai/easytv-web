<script setup lang="ts">
import assetApi from '~/api/asset'
import subjectApi, { type SubjectQuote } from '~/api/subject'
import type { Asset } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { candidatePayload, reviewCandidates, sampleSubjectFrames } from '~/utils/subject-extraction'

const props = defineProps<{ mode: 'video' | 'script', folder: string }>()
const emit = defineEmits<{ close: [], saved: [] }>()
const { t } = useI18n()
const toast = useToast()
const { refresh } = useWallet()
const { teamId, canGenerate } = useWorkspace()
const scope = teamId.value
const isVideo = props.mode === 'video'
const kinds = computed(() => [
  { value: 'character', label: t('角色') },
  { value: 'scene', label: t('场景') },
  { value: 'prop', label: t('道具') },
])
const fileInput = ref<HTMLInputElement>()
const picker = ref(false)
const folder = ref(props.folder)
const script = ref('')
const videoName = ref('')
type Frame = { src: string, file: File, asset?: Asset, selected: boolean }
const frames = ref<Frame[]>([])
const included = computed(() => frames.value.filter(frame => frame.selected))
const rows = ref<ReturnType<typeof reviewCandidates>>([])
const pending = computed(() => rows.value.filter(item => item.selected && !item.saved))
const quote = ref<SubjectQuote>()
const busy = ref(false)
const sampling = ref(false)
const error = ref('')
const ready = computed(() => quote.value && (isVideo ? included.value.length > 0 : !!script.value.trim()))
let active = true
function valid() {
  return active && scope === teamId.value && canGenerate.value
}
function resetFrames() {
  frames.value.forEach(frame => URL.revokeObjectURL(frame.src))
  frames.value = []
}
onBeforeUnmount(() => {
  active = false
  resetFrames()
})
async function loadQuote() {
  quote.value = undefined
  const res = await subjectApi.describeQuote(!isVideo)
  if (res?.success && res.data)
    quote.value = res.data
  else
    error.value = res?.message || t('assets.subject.genQuoteFail')
}
onMounted(loadQuote)
async function sample(source: File | Asset) {
  if (busy.value || sampling.value)
    return
  picker.value = false
  sampling.value = true
  error.value = ''
  resetFrames()
  videoName.value = source.name
  const src = source instanceof File ? URL.createObjectURL(source) : resolveMediaUrl(source.url)
  try {
    const blobs = await sampleSubjectFrames(src, source instanceof File ? source : undefined)
    if (!blobs.length)
      throw new Error()
    if (valid()) {
      frames.value = blobs.slice(0, 6).map((blob, i) => ({
        src: URL.createObjectURL(blob),
        file: new File([blob], `frame-${i + 1}.${blob.type === 'image/png' ? 'png' : 'jpg'}`, { type: blob.type || 'image/jpeg' }),
        selected: true,
      }))
    }
  }
  catch {
    error.value = t('assets.subject.sampleError')
  }
  finally {
    sampling.value = false
    if (source instanceof File)
      URL.revokeObjectURL(src)
  }
}
async function readFile() {
  const input = fileInput.value
  const file = input?.files?.[0]
  if (!input || !file)
    return
  input.value = ''
  if (isVideo)
    return sample(file)
  error.value = ''
  try {
    if (file.size > 80000)
      throw new Error()
    const text = await file.text()
    if (!text.trim() || text.length > 20000)
      throw new Error()
    script.value = text
  }
  catch {
    error.value = t('assets.subject.textError')
  }
}
async function analyze() {
  if (!valid() || busy.value || !ready.value || !quote.value)
    return
  const { model, points } = quote.value
  busy.value = true
  error.value = ''
  try {
    const ids: number[] = []
    for (const frame of included.value) {
      if (!valid())
        return
      if (!frame.asset) {
        const res = await assetApi.upload(frame.file, undefined, 'media')
        if (!res?.success || !res.data)
          throw new Error(res?.message || t('上传失败'))
        frame.asset = res.data
      }
      ids.push(frame.asset.id)
    }
    if (!valid())
      return
    const res = await subjectApi.extract({
      model, expected_points: points, ...(isVideo ? { frame_ids: ids } : { script: script.value.trim() }),
    })
    if (!valid())
      return
    if (!res?.success || !res.data?.items.length)
      throw new Error(res?.message || t('加载失败'))
    rows.value = reviewCandidates(res.data.items)
    void refresh()
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : t('加载失败')
    if (valid())
      void loadQuote()
  }
  finally {
    busy.value = false
  }
}
function toggle(indices: number[], index: number) {
  const pos = indices.indexOf(index)
  if (pos >= 0)
    indices.splice(pos, 1)
  else
    indices.push(index)
}
async function save() {
  if (!valid() || busy.value || !pending.value.length)
    return
  busy.value = true
  error.value = ''
  let count = 0
  let failed = false
  try {
    const assets = included.value.map(frame => frame.asset!)
    for (const row of pending.value) {
      if (!valid())
        return
      const res = await subjectApi.create(candidatePayload(row, assets, folder.value))
      if (!res?.success) {
        row.error = res?.message || t('保存失败')
        failed = true
        continue
      }
      row.saved = true
      row.selected = false
      row.error = ''
      count++
    }
    if (count && valid()) {
      toast.add({ title: t('assets.subject.createdCount', { n: count }), color: 'success' })
      emit('saved')
    }
    if (failed)
      error.value = t('assets.subject.partial')
    else
      emit('close')
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal
    v-if="!picker" :open="true" :dismissible="!busy" :close="!busy" :ui="{ content: 'max-w-3xl' }"
    :title="isVideo ? t('assets.subject.fromVideo') : t('assets.subject.fromScript')"
    :description="rows.length ? t('assets.subject.reviewHint') : isVideo ? t('assets.subject.videoHint') : t('assets.subject.scriptHint')"
    @update:open="!$event && !busy && emit('close')"
  >
    <template #body>
      <div v-if="!rows.length" class="grid gap-4">
        <input ref="fileInput" type="file" hidden :accept="isVideo ? 'video/*' : '.txt,.md'" @change="readFile">
        <div class="flex flex-wrap items-center gap-2">
          <UButton color="neutral" variant="outline" icon="i-lucide-upload" :disabled="sampling || busy" @click="fileInput?.click()">
            {{ isVideo ? t('assets.subject.chooseVideo') : t('assets.subject.importText') }}
          </UButton>
          <UButton v-if="isVideo" color="neutral" variant="ghost" icon="i-lucide-folder-open" :disabled="sampling || busy" @click="() => { picker = true }">
            {{ t('从资产库选择') }}
          </UButton>
          <span class="text-sm text-muted truncate">{{ isVideo ? videoName : script.length + ' / 20000' }}</span>
        </div>
        <textarea v-if="!isVideo" v-model="script" :disabled="busy" rows="10" maxlength="20000" :placeholder="t('assets.subject.scriptHint')" />
        <div v-else-if="sampling" class="flex items-center gap-2 py-8 justify-center text-muted">
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />{{ t('assets.subject.sampling') }}
        </div>
        <div v-else-if="frames.length" class="samples">
          <button v-for="(frame, i) in frames" :key="frame.src" :disabled="busy" :aria-pressed="frame.selected" @click="frame.selected = !frame.selected">
            <img :src="frame.src" :alt="String(i + 1)">
            <UIcon v-if="frame.selected" name="i-lucide-check" />
          </button>
        </div>
      </div>
      <div v-else class="grid gap-4">
        <label class="flex flex-wrap items-center gap-3 text-sm">
          {{ t('assets.subject.saveAs') }}<input v-model="folder" :disabled="busy" type="text" maxlength="50" class="flex-1">
        </label>
        <fieldset v-for="(row, i) in rows" :key="i" :disabled="busy || row.saved" :class="{ 'opacity-60': !row.selected }">
          <div class="identity">
            <input v-model="row.selected" type="checkbox" :aria-label="row.name">
            <StudioSubjectSelect v-model="row.kind" :label="t('类型')" :items="kinds" :disabled="busy || row.saved" />
            <input v-model="row.name" type="text" :aria-label="t('名称')" maxlength="50">
          </div>
          <p v-if="row.saved" class="text-success">{{ t('已保存') }}</p>
          <p v-else-if="row.matched_id" class="text-muted">{{ t('assets.subject.matched') }} #{{ row.matched_id }}</p>
          <textarea v-model="row.look" rows="2" maxlength="1000" :aria-label="t('assets.subject.detail')" />
          <div v-if="isVideo" class="samples">
            <button
              v-for="(frame, j) in included" :key="frame.src" :aria-pressed="row.frames.includes(j + 1)"
              @click="toggle(row.frames, j + 1)"
            >
              <img :src="frame.src" :alt="String(j + 1)">
              <span v-if="row.frames.includes(j + 1)">{{ row.frames.indexOf(j + 1) + 1 }}</span>
            </button>
          </div>
          <p v-if="row.error" class="text-error">{{ row.error }}</p>
        </fieldset>
      </div>
      <p v-if="error" class="mt-3 text-sm text-error" role="alert">{{ error }}</p>
    </template>
    <template #footer>
      <template v-if="!rows.length">
        <span v-if="quote" class="text-sm text-muted">{{ quote.model }} · {{ t('assets.subject.genCost', { n: quote.points }) }}</span>
        <UButton v-else-if="error" color="neutral" variant="link" @click="loadQuote">{{ t('重试') }}</UButton>
        <UButton class="ml-auto" color="neutral" :loading="busy" :disabled="!ready || sampling" @click="analyze">
          {{ busy ? t('assets.subject.analyzing') : t('assets.subject.analyze') }}
        </UButton>
      </template>
      <UButton v-else class="ml-auto" color="neutral" :loading="busy" :disabled="!pending.length || pending.some(r => !r.name.trim())" @click="save">
        {{ t('assets.subject.importCount', { n: pending.length }) }}
      </UButton>
    </template>
  </UModal>
  <CanvasAssetPicker
    :open="picker" :title="t('studio.skillEditor.pickVideo')" :accept="['video']"
    @close="picker = false" @pick="assets => assets[0] && sample(assets[0])"
  />
</template>

<style scoped>
textarea, input[type=text] { border: 1px solid var(--ui-border); background: var(--ui-bg); font-size: 14px; padding: 9px 12px; min-width: 0; border-radius: 9px; }
textarea { line-height: 1.65; resize: vertical; }
input[type=checkbox] { width: 17px; height: 17px; accent-color: var(--ui-primary); }
fieldset { min-width: 0; display: grid; gap: 10px; font-size: 13px; border-top: 1px solid var(--ui-border); padding-top: 16px; }
.identity { display: grid; grid-template-columns: auto minmax(85px, 22%) 1fr; gap: 10px; align-items: center; }
.samples { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; }
fieldset .samples { grid-template-columns: repeat(6,minmax(0,1fr)); }
.samples button { position: relative; border-radius: 8px; overflow: hidden; border: 2px solid transparent; opacity: .6; }
.samples button[aria-pressed=true] { border-color: var(--ui-primary); opacity: 1; }
.samples img { width: 100%; aspect-ratio: 16/10; background: black; object-fit: contain; }
.samples span, .samples :deep(.iconify) { position: absolute; top: 3px; right: 3px; background: var(--ui-primary); color: var(--ui-bg); border-radius: 50%; font-size: 12px; width: 18px; height: 18px; }
@media(max-width: 580px) { fieldset .samples { grid-template-columns: repeat(3,minmax(0,1fr)); } }
</style>
