<script setup lang="ts">
import assetApi from '~/api/asset'
import skillApi, { type SkillDraft } from '~/api/skill'
import type { Asset } from '~/types/creative'
import { probeMediaDuration } from '~/utils/canvas-video-frame'
import { resolveMediaUrl } from '~/utils/media'

const { t } = useI18n()

const MAX_VIDEOS = 5
const ACCEPT = 'video/mp4,video/quicktime,.mp4,.mov'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{
  close: []
  ready: [draft: SkillDraft]
}>()

type Clip = {
  id: string
  file?: File
  asset?: Asset
  preview: string
  name: string
  uploading: boolean
}

const clips = ref<Clip[]>([])
const dragging = ref(false)
const busy = ref(false)
const extracting = ref(false)
const error = ref('')
const pickerOpen = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
let clipSeq = 0
let dragDepth = 0

watch(() => props.open, (open) => {
  if (!open)
    return
  error.value = ''
  busy.value = false
  extracting.value = false
  dragging.value = false
  dragDepth = 0
})

onUnmounted(() => {
  for (const clip of clips.value)
    revoke(clip)
})

function revoke(clip: Clip) {
  if (clip.preview.startsWith('blob:'))
    URL.revokeObjectURL(clip.preview)
}

function notifyError(message: string) {
  error.value = message
}

function remaining() {
  return Math.max(0, MAX_VIDEOS - clips.value.length)
}

const currentStep = computed(() => busy.value ? 2 : 1)

function onDragEnter() {
  dragDepth += 1
  dragging.value = true
}

function onDragOver() {
  dragging.value = true
}

function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1)
  if (!dragDepth)
    dragging.value = false
}

function pickLocal() {
  if (!busy.value && remaining() > 0)
    fileInput.value?.click()
}

function onDropZoneClick(event: MouseEvent) {
  const target = event.target as HTMLElement
  if (target.closest('button, input, a, video'))
    return
  pickLocal()
}

function addFiles(files: FileList | File[]) {
  if (busy.value)
    return
  const room = remaining()
  const picked = [...files].filter(file => file.type.startsWith('video/') || /\.(mp4|mov)$/i.test(file.name))
  if (!picked.length)
    return
  if (picked.length > room) {
    notifyError(t('studio.skillCreate.tooMany', { n: MAX_VIDEOS }))
  }
  for (const file of picked.slice(0, room)) {
    clips.value.push({
      id: `local-${++clipSeq}`,
      file,
      preview: URL.createObjectURL(file),
      name: file.name,
      uploading: false,
    })
  }
}

function onDrop(event: DragEvent) {
  dragDepth = 0
  dragging.value = false
  if (event.dataTransfer?.files?.length)
    addFiles(event.dataTransfer.files)
}

function removeClip(id: string) {
  if (busy.value)
    return
  const index = clips.value.findIndex(item => item.id === id)
  if (index < 0)
    return
  const [clip] = clips.value.splice(index, 1)
  if (clip)
    revoke(clip)
}

function onPicked(assets: Asset[]) {
  pickerOpen.value = false
  const room = remaining()
  const videos = assets.filter(item => item.type === 'video')
  for (const asset of videos.slice(0, room)) {
    if (clips.value.some(clip => clip.asset?.id === asset.id))
      continue
    clips.value.push({
      id: `asset-${asset.id}`,
      asset,
      preview: resolveMediaUrl(asset.url),
      name: asset.name || t('视频'),
      uploading: false,
    })
  }
}

async function clipDuration(clip: Clip) {
  const known = Number(clip.asset?.duration) || 0
  if (known > 0)
    return known
  const src = clip.preview || resolveMediaUrl(clip.asset?.url)
  if (!src)
    return 0
  return probeMediaDuration(src)
}

async function grabFromVideoEl(src: string, duration: number) {
  const { captureVideoFrame } = await import('~/utils/canvas-video-frame')
  const { spreadDistillFrameTimes } = await import('~/utils/canvas-video-merge.ffmpeg')
  const blobs: Blob[] = []
  for (const time of spreadDistillFrameTimes(duration, 2)) {
    try {
      blobs.push((await captureVideoFrame(src, time)).blob)
    }
    catch {}
  }
  return blobs
}

async function grabClipFrames(clip: Clip) {
  const duration = await clipDuration(clip)
  if (clip.file) {
    try {
      const { extractSpreadFrameBlobs } = await import('~/utils/canvas-video-merge.ffmpeg')
      return await extractSpreadFrameBlobs(clip.file, duration, 2)
    }
    catch {
      // wasm 抽帧失败时退回 canvas
    }
    if (clip.preview)
      return grabFromVideoEl(clip.preview, duration)
    return [] as Blob[]
  }
  const src = clip.preview || resolveMediaUrl(clip.asset?.url)
  if (!src)
    return [] as Blob[]
  const fromEl = await grabFromVideoEl(src, duration)
  if (fromEl.length)
    return fromEl
  try {
    const { extractSpreadFrameBlobs } = await import('~/utils/canvas-video-merge.ffmpeg')
    return await extractSpreadFrameBlobs(src, duration, 2)
  }
  catch {
    return [] as Blob[]
  }
}

async function generate() {
  if (busy.value)
    return
  if (!clips.value.length) {
    notifyError(t('studio.skillCreate.needVideo'))
    return
  }
  busy.value = true
  extracting.value = false
  error.value = ''
  try {
    const ids: number[] = []
    for (const clip of clips.value) {
      if (clip.asset?.id) {
        ids.push(clip.asset.id)
        continue
      }
      if (!clip.file)
        continue
      clip.uploading = true
      const res = await assetApi.upload(clip.file, undefined, 'skill_video')
      clip.uploading = false
      if (!res?.success || !res.data) {
        notifyError(res?.message || t('studio.skillCreate.uploadFailed'))
        return
      }
      clip.asset = res.data
      ids.push(res.data.id)
    }
    if (!ids.length) {
      notifyError(t('studio.skillCreate.needVideo'))
      return
    }
    extracting.value = true
    const frameIds: number[] = []
    for (const clip of clips.value) {
      const blobs = await grabClipFrames(clip)
      for (const blob of blobs) {
        const file = new File([blob], `skill-frame-${++clipSeq}.jpg`, { type: 'image/jpeg' })
        const res = await assetApi.upload(file, undefined, 'media')
        if (res?.success && res.data?.id)
          frameIds.push(res.data.id)
      }
    }
    if (!frameIds.length) {
      notifyError(t('studio.skillCreate.extractFailed'))
      return
    }
    extracting.value = false
    const res = await skillApi.distill(ids, frameIds)
    if (!res?.success || !res.data) {
      notifyError(res?.message || t('studio.skillCreate.distillFailed'))
      return
    }
    emit('ready', res.data)
    emit('close')
  }
  catch {
    notifyError(t('studio.skillCreate.distillFailed'))
  }
  finally {
    busy.value = false
    extracting.value = false
    for (const clip of clips.value)
      clip.uploading = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !props.open || busy.value)
    return
  event.stopPropagation()
  emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, true)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="studio-modal-mask" @click.self="!busy && emit('close')">
      <div class="studio-modal publish-modal skill-distill" role="dialog" aria-modal="true" aria-labelledby="skill-distill-title">
        <header class="asset-picker__head">
          <div>
            <p class="skill-distill__eyebrow">{{ t('studio.skillCreate.machineTitle') }}</p>
            <h2 id="skill-distill-title">{{ t('studio.skillCreate.machineHeadline') }}</h2>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" :disabled="busy" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <ol class="skill-distill__steps">
          <li :class="{ 'is-on': currentStep === 1, 'is-done': clips.length > 0 && currentStep > 1 }">
            <span>1</span>
            {{ t('studio.skillCreate.stepUpload') }}
          </li>
          <li :class="{ 'is-on': currentStep === 2 }">
            <span>2</span>
            {{ t('studio.skillCreate.stepGet') }}
          </li>
          <li>
            <span>3</span>
            {{ t('studio.skillCreate.stepCreate') }}
          </li>
        </ol>

        <div
          class="skill-distill__drop"
          :class="{ 'is-on': dragging, 'is-busy': busy, 'has-clips': clips.length > 0 }"
          @click="onDropZoneClick"
          @dragenter.prevent="onDragEnter"
          @dragover.prevent="onDragOver"
          @dragleave.prevent="onDragLeave"
          @drop.prevent="onDrop"
        >
          <input
            ref="fileInput"
            type="file"
            hidden
            multiple
            :accept="ACCEPT"
            :disabled="busy"
            @change="addFiles(($event.target as HTMLInputElement).files || []); ($event.target as HTMLInputElement).value = ''"
          >
          <template v-if="!clips.length">
            <span class="skill-distill__icon" aria-hidden="true">
              <UIcon name="i-lucide-clapperboard" class="size-7" />
            </span>
            <p>{{ dragging ? t('studio.skillCreate.dropToUpload') : t('studio.skillCreate.uploadHint') }}</p>
          </template>
          <ul v-else class="skill-distill__clips">
            <li v-for="clip in clips" :key="clip.id" :title="clip.name">
              <video :src="clip.preview" muted playsinline preload="metadata" />
              <button type="button" class="skill-editor__preview-x" :disabled="busy" :aria-label="t('studio.skillCreate.removeVideo')" @click="removeClip(clip.id)">
                <UIcon name="i-lucide-x" class="size-3.5" />
              </button>
              <em v-if="clip.uploading">{{ t('上传中…') }}</em>
            </li>
            <li v-if="remaining() > 0" class="is-add">
              <button type="button" class="skill-distill__add" :disabled="busy" @click="pickLocal">
                <UIcon name="i-lucide-plus" class="size-5" />
                <span>{{ t('studio.skillCreate.addClip') }}</span>
              </button>
            </li>
          </ul>
          <div class="skill-distill__acts">
            <button type="button" :disabled="busy || remaining() <= 0" @click="pickLocal">
              <UIcon name="i-lucide-upload" class="size-3.5" />
              {{ t('studio.skillCreate.uploadVideos') }}
            </button>
            <button type="button" :disabled="busy || remaining() <= 0" @click="pickerOpen = true">
              <UIcon name="i-lucide-folder-input" class="size-3.5" />
              {{ t('从资产选择') }}
            </button>
            <small class="skill-distill__count">{{ t('studio.skillCreate.clipCount', { n: clips.length, max: MAX_VIDEOS }) }}</small>
          </div>
          <small>{{ t('studio.skillCreate.uploadTip') }}</small>
          <div v-if="busy" class="skill-distill__busy">
            <UIcon name="i-lucide-loader-circle" class="size-5 animate-spin" />
            {{ extracting ? t('studio.skillCreate.extracting') : t('studio.skillCreate.generating') }}
          </div>
        </div>

        <p v-if="error" class="publish-error">{{ error }}</p>

        <footer class="plan-confirm__actions publish-modal__foot">
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="busy" @click="emit('close')">{{ t('取消') }}</button>
          <button type="button" class="plan-btn plan-btn--solid" :disabled="busy || !clips.length" :title="!clips.length ? t('studio.skillCreate.needVideo') : undefined" @click="generate">
            {{ busy ? (extracting ? t('studio.skillCreate.extracting') : t('studio.skillCreate.generating')) : t('studio.skillCreate.generate') }}
          </button>
        </footer>
      </div>
    </div>
    <CanvasAssetPicker
      :open="pickerOpen"
      :title="t('studio.skillEditor.pickVideo')"
      :accept="['video']"
      upload-source="skill_video"
      @close="pickerOpen = false"
      @pick="onPicked"
    />
  </Teleport>
</template>
