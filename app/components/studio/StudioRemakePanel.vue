<script setup lang="ts">
import assetApi from '~/api/asset'
import { useCanvasReferenceImages } from '~/composables/useCanvasReferenceImages'
import type { Asset, GenerationModelDetail } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { estimateRemakePoints } from '~/utils/remake-price'
import { fetchRemakeVideo, isRemakeFile, type RemakeEntry, type RemakeOptions } from '~/utils/remake-source'
import { pickViralModel, viralEffectiveResolution, viralModels, viralParamOptions } from '~/utils/canvas-viral'
import { isVisionTextModel, pickVisionTextModel } from '~/utils/image-input'
import { shortModelName } from '~/utils/model-name'

type Media = { url: string, name: string, file?: File, asset?: Asset, duration?: number }
type Picture = 'role' | 'scene'
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const localePath = useLocalePath()
const { requireLogin } = useRequireLogin()
const { models, growth, ensureModels } = useCanvasCatalog()
const { isMember } = useWallet()
const { load } = useGenerationModelDetail()
const entry = useState<RemakeEntry | null>('home-remake-entry', () => null)
const panel = useTemplateRef('panel')
const input = useTemplateRef('input')
const picInput = useTemplateRef('picInput')
const linkInput = useTemplateRef('linkInput')
const clip = ref<Media>()
const preview = useTemplateRef('preview')
const previewTarget = ref<'video' | Picture>()
const pictures = ref<Partial<Record<Picture, Media>>>({})
const previewUrl = computed(() => {
  const target = previewTarget.value
  return target === 'video' ? clip.value?.url : target && pictures.value[target]?.url
})
const kinds = ['role', 'scene'] as const
const pictureLabels = computed(() => ({ role: t('角色'), scene: t('场景') }))
const pictureKind = ref<Picture>('role')
const picker = ref<'video' | 'image'>()
const linkMode = ref(false)
const link = ref('')
const dragging = ref<'video' | Picture>()
const busy = ref(false)
const error = ref('')
const versions = ref(1)
const editing = ref<Picture | 'settings'>()
const editorPopup = useTemplateRef('editorPopup')
let editTrigger: HTMLElement | undefined
const direction = ref(t('home.hero.remakeGuide'))
const descriptions = reactive({ role: '', scene: '' })
const videoModel = ref('')
const visionModel = ref('')
const resolution = ref('')
const detail = shallowRef<GenerationModelDetail | null>(null)
const loadingDetail = ref(false)
const { issues: imageIssues, warning: imageWarning, pending: checkingImages } = useCanvasReferenceImages(
  () => detail.value,
  () => kinds.filter(key => pictures.value[key]).map(key => ({ key, url: pictures.value[key]?.url })),
  t,
)
const videoModels = computed(() => viralModels(models.value))
const visionModels = computed(() => models.value.filter(m => m.type === 'text' && (m.model === growth.value?.vision_text_model || (m.priced && isVisionTextModel(m)))))
const currentModel = computed(() => videoModels.value.find(m => m.model === videoModel.value))
const params = computed(() => viralParamOptions(detail.value, currentModel.value))
const quality = computed(() => viralEffectiveResolution(resolution.value, params.value, currentModel.value?.resolutions))
const estimate = computed(() => loadingDetail.value ? null : estimateRemakePoints({
  duration: clip.value?.duration || 0,
  versions: versions.value,
  video: currentModel.value,
  vision: visionModels.value.find(m => m.model === visionModel.value),
  detail: detail.value,
  resolution: quality.value,
  hasPictures: kinds.some(kind => pictures.value[kind]),
  isMember: isMember.value,
}))
const priceHint = computed(() => estimate.value
  ? t('home.hero.remakeEstimate', estimate.value) + ' ' + t('home.hero.remakeConfirm')
  : t('home.hero.remakeConfirm'))
let disposed = false
let controller: AbortController | undefined
const downloaded = ref('')

onMounted(async () => {
  document.addEventListener('pointerdown', dismissEditor)
  panel.value?.focus({ preventScroll: true })
  await ensureModels()
  videoModel.value = pickViralModel(models.value, { configModel: growth.value?.compose_video_model })?.model || ''
  visionModel.value = pickVisionTextModel(visionModels.value, growth.value?.vision_text_model)
})
watch(videoModel, async (id) => {
  resolution.value = ''
  detail.value = null
  loadingDetail.value = Boolean(id)
  if (id) {
    const row = await load(id)
    if (videoModel.value === id) {
      detail.value = row
      loadingDetail.value = false
    }
  }
})

function toggleEditor(target: Picture | 'settings', event: MouseEvent) {
  editTrigger = event.currentTarget as HTMLElement
  editing.value = editing.value === target ? undefined : target
  if (editing.value) {
    nextTick(() => {
      if (target !== 'settings')
        editorPopup.value?.querySelector('input')?.focus()
      else
        editorPopup.value?.focus({ preventScroll: true })
      editorPopup.value?.scrollIntoView({ block: 'nearest' })
    })
  }
}
function finishEditing() {
  editing.value = undefined
  editTrigger?.focus({ preventScroll: true })
}
function dismissEditor(event: PointerEvent) {
  const target = event.target
  // StudioSelect 的选项通过 Teleport 挂在 body 上。
  if (!editing.value || !(target instanceof Element) || target.closest('.studio-select__menu')
    || editorPopup.value?.contains(target) || editTrigger?.contains(target))
    return
  editing.value = undefined
}
function release(media?: Media) {
  if (media?.file)
    URL.revokeObjectURL(media.url)
}
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', dismissEditor)
  disposed = true
  controller?.abort()
  release(clip.value)
  Object.values(pictures.value).forEach(release)
})

function remove(message = '') {
  previewTarget.value = undefined
  editing.value = undefined
  release(clip.value)
  clip.value = undefined
  error.value = message
}
function checkVideo(event: Event) {
  const video = event.currentTarget as HTMLVideoElement
  if (!clip.value || video !== preview.value)
    return
  if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0)
    remove(t('home.hero.remakeUnavailable'))
  else if (video.duration > 60)
    remove(t('canvas.chat.attach.videoTooLong'))
  else
    clip.value.duration = video.duration
}
function addFiles(files: File[]) {
  dragging.value = undefined
  if (!files.length)
    return
  const file = files[0]!
  if (clip.value || files.length !== 1 || !isRemakeFile(file)) {
    error.value = t('home.hero.remakeFormat')
    return
  }
  error.value = ''
  clip.value = { url: URL.createObjectURL(file), name: file.name, file }
  linkMode.value = false
}
function chooseVideo(event: Event) {
  const field = event.target as HTMLInputElement
  addFiles(Array.from(field.files || []))
  field.value = ''
}
function setPicture(kind: Picture, media?: Media) {
  editing.value = undefined
  release(pictures.value[kind])
  pictures.value[kind] = media
  error.value = ''
}
function addPicture(kind: Picture, files: FileList | null | undefined) {
  dragging.value = undefined
  const file = files?.[0]
  if (busy.value || !file)
    return
  if (files.length !== 1 || !/^image\/(jpeg|png|webp)$/.test(file.type)) {
    editing.value = undefined
    error.value = t('home.hero.remakeImageHint')
    return
  }
  setPicture(kind, { url: URL.createObjectURL(file), name: file.name, file })
}
function choosePicture(event: Event) {
  const field = event.target as HTMLInputElement
  addPicture(pictureKind.value, field.files)
  field.value = ''
}
function browsePicture(kind: Picture) {
  pictureKind.value = kind
  picInput.value?.click()
}
function pickPicture(kind: Picture) {
  pictureKind.value = kind
  editing.value = undefined
  openPicker('image')
}
function openPicker(kind: 'video' | 'image') {
  if (requireLogin())
    picker.value = kind
}
function pickAssets(assets: Asset[]) {
  const type = picker.value
  picker.value = undefined
  const [asset] = assets
  if (!asset?.url || asset.type !== type)
    return
  const media = { url: resolveMediaUrl(asset.url), name: asset.name, asset }
  error.value = ''
  if (type === 'image')
    setPicture(pictureKind.value, media)
  else if (!clip.value && assets.length === 1) {
    clip.value = media
  }
  else {
    error.value = t('home.hero.remakeFormat')
  }
}
function showLink() {
  linkMode.value = true
  error.value = ''
  nextTick(() => linkInput.value?.focus())
}
async function addLink() {
  if (!link.value.trim() || busy.value)
    return
  busy.value = true
  error.value = ''
  controller = new AbortController()
  const current = controller
  downloaded.value = '0 MB'
  const timer = setTimeout(() => current.abort(new DOMException('Download timeout', 'TimeoutError')), 600_000)
  try {
    const file = await fetchRemakeVideo(link.value, current.signal, (loaded, total) => {
      downloaded.value = total && loaded <= total
        ? Math.floor(loaded / total * 100) + '%'
        : (loaded / 1024 / 1024).toFixed(1) + ' MB'
    })
    if (!disposed && linkMode.value) {
      addFiles([file])
      link.value = ''
    }
  }
  catch {
    if (linkMode.value)
      error.value = current.signal.reason?.name === 'TimeoutError'
        ? t('assets.library.downloadTimeout')
        : t('home.hero.remakeLinkError')
  }
  finally {
    clearTimeout(timer)
    downloaded.value = ''
    controller = undefined
    busy.value = false
  }
}

async function upload(item: Media, type: 'video' | 'image') {
  if (item.asset)
    return item.asset
  if (!item.file)
    throw new Error(t('上传失败，请稍后重试'))
  const result = await assetApi.upload(item.file)
  if (!result?.success || !result.data?.id || result.data.type !== type)
    throw new Error(result?.message || t('上传失败，请稍后重试'))
  item.asset = result.data
  return result.data
}
async function proceed() {
  if (!clip.value?.duration || busy.value || loadingDetail.value || checkingImages.value || imageWarning.value || !requireLogin())
    return
  editing.value = undefined
  busy.value = true
  error.value = ''
  const refs: RemakeOptions['pictures'] = {}
  try {
    const video = await upload(clip.value, 'video')
    if (disposed)
      return
    for (const kind of kinds) {
      const picture = pictures.value[kind]
      if (!picture)
        continue
      const asset = await upload(picture, 'image')
      if (disposed)
        return
      refs[kind] = { assetId: asset.id, assetName: asset.name, url: resolveMediaUrl(asset.url) }
    }
    const note = [
      direction.value.trim(),
      descriptions.role.trim() && t('home.hero.remakeRole') + ' ' + descriptions.role.trim(),
      descriptions.scene.trim() && t('home.hero.remakeScene') + ' ' + descriptions.scene.trim(),
    ].filter(Boolean).join('\n')
    entry.value = { assetId: video.id, versions: versions.value, options: {
      direction: note, pictures: refs, videoModel: videoModel.value,
      visionModel: visionModel.value, resolution: quality.value,
    } }
    await navigateTo(localePath({ path: '/canvas', query: { from: 'remake', asset: video.id } }))
  }
  catch (err) {
    error.value = err instanceof Error ? err.message : t('上传失败，请稍后重试')
  }
  finally {
    busy.value = false
  }
}
function close() {
  if (busy.value && !controller)
    return
  if (linkMode.value) {
    controller?.abort()
    linkMode.value = false
    error.value = ''
  }
  else {
    emit('close')
  }
}
</script>

<template>
  <section
    ref="panel" class="remake" :class="{ dragging: dragging === 'video' }" tabindex="-1" :aria-label="t('home.hero.remake')"
    @keydown.esc.stop="!$event.isComposing && (editing ? finishEditing() : close())"
    @dragover.prevent="!clip && !busy && (dragging = 'video')" @dragleave="dragging = undefined"
    @drop.prevent="!clip && !busy && addFiles(Array.from($event.dataTransfer?.files || []))"
  >
    <input ref="input" type="file" accept=".mp4,.mov,.webm" hidden @change="chooseVideo">
    <input ref="picInput" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="choosePicture">
    <button class="close" :aria-label="t('关闭')" :disabled="busy && !linkMode" @click="close"><UIcon name="i-lucide-x" class="size-5" /></button>
    <div v-if="!clip" class="start">
      <div class="stack" aria-hidden="true"><i /><i /><i /></div>
      <div class="actions">
        <h2>{{ t('home.hero.remakeStart') }}</h2>
        <form v-if="linkMode" @submit.prevent="addLink">
          <input ref="linkInput" v-model="link" type="url" required :placeholder="t('home.hero.remakeLinkHint')" :aria-label="t('home.hero.remakeLinkHint')">
          <button class="primary" :disabled="busy || !link.trim()">
            <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-4 animate-spin" />{{ t('home.hero.remakeLink') }}
          </button>
        </form>
        <div v-else class="row">
          <button class="primary" @click="input?.click()"><UIcon name="i-lucide-upload" class="size-4" />{{ t('home.hero.remakeDrop') }}</button>
          <button @click="showLink"><UIcon name="i-lucide-link" class="size-4" />{{ t('home.hero.remakePaste') }}</button>
        </div>
        <p v-if="linkMode && downloaded" role="status">{{ t('assets.library.downloadProgress', { amount: downloaded }) }}</p>
        <p v-else>{{ t('home.hero.remakeHintLine') }}</p>
        <button v-if="!linkMode" class="library" @click="openPicker('video')"><UIcon name="i-lucide-folder-open" class="size-4" />{{ t('从资产库选择') }}</button>
        <button v-else class="library" @click="close">{{ t('返回') }}</button>
      </div>
    </div>

    <div v-else class="work">
      <fieldset class="editor" :disabled="busy">
        <div class="intro">
          <h2>{{ t('home.hero.remake') }}</h2>
          <p>{{ t('home.hero.remakeEditHint') }}</p>
        </div>
        <div class="brief">
          <div class="preview">
            <button class="play" :aria-label="t('放大播放') + ' ' + clip.name" :title="clip.name" :disabled="!clip.duration" @click="previewTarget = 'video'">
              <video
                ref="preview" :src="clip.url" muted playsinline preload="metadata" aria-hidden="true"
                @loadedmetadata="checkVideo" @error="!busy && remove(t('home.hero.remakeUnavailable'))"
              />
              <span class="play-icon"><UIcon name="i-lucide-play" class="size-4" /></span>
            </button>
            <button class="remove" :aria-label="t('移除') + t('canvas.workspace.refVideo')" :title="t('移除')" @click="remove()"><UIcon name="i-lucide-x" /></button>
            <span class="media-label">{{ t('canvas.workspace.refVideo') }}</span>
            <span v-if="clip.duration" class="duration">{{ Math.ceil(clip.duration) }}s</span>
          </div>
          <div
            v-for="kind in kinds" :key="kind" class="replacement picture-frame"
            :class="[kind, { filled: pictures[kind], 'is-dragging': dragging === kind, 'has-issue': imageIssues[kind] }]"
            @dragover.prevent.stop="!busy && (dragging = kind)"
            @drop.prevent.stop="addPicture(kind, $event.dataTransfer?.files)"
          >
            <template v-if="pictures[kind]">
              <button
                class="enlarge" :aria-label="t('放大查看') + ' · ' + pictureLabels[kind]"
                :title="imageIssues[kind] || t('放大查看')" @click="previewTarget = kind"
              >
                <img class="backdrop" :src="pictures[kind]?.url" alt="" draggable="false">
                <img class="photo" :src="pictures[kind]?.url" :alt="pictures[kind]?.name" draggable="false">
                <span class="expand-icon"><UIcon name="i-lucide-maximize-2" class="size-4" /></span>
              </button>
              <button class="remove" :aria-label="t('移除') + ' · ' + pictureLabels[kind]" :title="t('移除')" @click="setPicture(kind)">
                <UIcon name="i-lucide-x" class="size-4" />
              </button>
              <span class="media-label">{{ pictureLabels[kind] }}</span>
            </template>
            <button
              v-else class="upload" :aria-label="t('canvas.chat.requestImage') + ' · ' + pictureLabels[kind]"
              :title="t('home.hero.remakeImageHint')" @click="browsePicture(kind)"
            >
              <span class="print" aria-hidden="true">
                <UIcon :name="kind === 'role' ? 'i-lucide-user-round' : 'i-lucide-mountain-snow'" />
                <span class="add-mark"><UIcon name="i-lucide-plus" class="size-4" /></span>
              </span>
              {{ t(kind === 'role' ? 'home.hero.remakeUploadRole' : 'home.hero.remakeUploadScene') }}
            </button>
            <div class="picture-actions">
              <button
                v-if="!pictures[kind]" class="folder" :aria-label="t('从资产库选择') + ' · ' + pictureLabels[kind]"
                :title="t('从资产库选择')" @click="pickPicture(kind)"
              >
                <UIcon name="i-lucide-folder-open" class="size-4" />
                <span class="action-text">{{ t('home.hero.remakeLibrary') }}</span>
              </button>
              <button
                class="edit" :aria-expanded="editing === kind"
                :aria-label="t(pictures[kind] ? 'home.hero.remakeEdit' : 'home.hero.remakeDescribe') + ' · ' + pictureLabels[kind]"
                :title="descriptions[kind] || t('home.hero.remakeDescribe')" @click="toggleEditor(kind, $event)"
              >
                <UIcon name="i-lucide-pencil-line" class="size-4" />
                <span class="action-text">{{ descriptions[kind].trim() || t(pictures[kind] ? 'home.hero.remakeEdit' : 'home.hero.remakeDescribe') }}</span>
              </button>
            </div>
          </div>
        </div>
        <div class="toolbar">
          <label class="count">
            <span>{{ t('home.hero.remakeCount') }}</span>
            <StudioSelect v-model="versions" :options="[1, 2, 3].map(n => ({ label: String(n), value: n }))" size="compact" placement="auto" :sr-label="t('home.hero.remakeCount')" />
          </label>
          <button
            class="settings-toggle" :aria-expanded="editing === 'settings'" :title="t('home.hero.remakeSettings')"
            :aria-label="t('home.hero.remakeSettings')" @click="toggleEditor('settings', $event)"
          >
            <UIcon name="i-lucide-sliders-horizontal" class="size-4" />
            <span class="action-text">{{ editing === 'settings' ? t('收起') : t('home.hero.remakeSettings') }}</span>
          </button>
          <span v-if="quality" class="quality">{{ quality }}</span>
          <div class="estimate" role="status" :title="priceHint">
            <span v-if="estimate">{{ t('canvas.chat.plan.points', { n: estimate.total }) }}</span>
            <span v-else>{{ loadingDetail || !clip.duration ? '…' : t('home.hero.remakePriceUnknown') }}</span>
            <small>{{ t('home.hero.remakeNoCharge') }}</small>
          </div>
          <button class="send" :aria-label="t('home.hero.remakeContinue')" :title="imageWarning || t('home.hero.remakeContinue') + ' · ' + t('home.hero.remakeConfirm')" aria-describedby="remake-confirm" :disabled="!clip.duration || busy || loadingDetail || checkingImages || Boolean(imageWarning)" @click="proceed">
            {{ t('home.hero.remakeContinue') }}
            <UIcon :name="busy ? 'i-lucide-loader-circle' : 'i-lucide-arrow-right'" class="size-4" :class="{ 'animate-spin': busy }" />
          </button>
        </div>
        <div v-if="editing === 'settings'" ref="editorPopup" class="popup settings" tabindex="-1">
          <label class="direction">
            {{ t('home.hero.remakeDirection') }}
            <input v-model="direction" :placeholder="t('home.hero.remakeGuide')" maxlength="120">
          </label>
          <label v-if="videoModels.length">
            {{ t('canvas.chat.crew.videoModel') }}
            <StudioSelect v-model="videoModel" size="compact" placement="auto" :sr-label="t('canvas.chat.crew.videoModel')" :options="videoModels.map(m => ({ label: shortModelName(m), value: m.model }))" />
          </label>
          <label v-if="params.resolutions.length">
            {{ t('清晰度') }}
            <StudioSelect :model-value="quality" size="compact" placement="auto" :sr-label="t('清晰度')" :options="params.resolutions.map(value => ({ value, label: value }))" @update:model-value="resolution = String($event)" />
          </label>
          <label v-if="visionModels.length">
            {{ t('home.hero.remakeVision') }}
            <StudioSelect v-model="visionModel" size="compact" placement="auto" :sr-label="t('home.hero.remakeVision')" :options="visionModels.map(m => ({ label: shortModelName(m), value: m.model }))" />
          </label>
        </div>
        <div v-else-if="editing" ref="editorPopup" class="popup details">
          <label class="description">
            {{ pictureLabels[editing] }}
            <input
              v-model="descriptions[editing]" maxlength="65"
              :placeholder="t(editing === 'role' ? 'home.hero.remakeRoleExample' : 'home.hero.remakeSceneExample')"
              @keydown.enter.prevent="!$event.isComposing && finishEditing()"
            >
          </label>
          <button class="replace" @click="browsePicture(editing)">
            <UIcon name="i-lucide-replace" class="size-4" />
            {{ pictures[editing] ? t('替换图片') : t('canvas.chat.requestImage') }}
          </button>
          <button class="folder" @click="pickPicture(editing)">
            <UIcon name="i-lucide-folder-open" class="size-4" />
            {{ t('home.hero.remakeLibrary') }}
          </button>
          <button class="primary" @click="finishEditing">{{ t('canvas.chat.settings.done') }}</button>
        </div>
      </fieldset>
      <CanvasMediaPreview
        :open="Boolean(previewUrl)" :src="previewUrl || ''" :kind="previewTarget === 'video' ? 'video' : 'image'"
        @close="previewTarget = undefined"
      />
    </div>
    <p v-if="clip" id="remake-confirm" class="sr-only">{{ priceHint }}</p>
    <div v-if="imageWarning" class="notice" role="alert">{{ imageWarning }}</div>
    <div v-else-if="error" class="notice" role="alert">
      <span>{{ error }}</span>
      <button :aria-label="t('关闭')" @click="error = ''"><UIcon name="i-lucide-x" /></button>
    </div>
    <CanvasAssetPicker
      v-if="picker" canvas single open :accept="[picker]"
      :title="picker === 'video' ? t('canvas.workspace.refVideo') : t('选择替换素材')" @close="picker = undefined" @pick="pickAssets"
    />
  </section>
</template>

<style scoped>
@import './home-remake.css';
</style>
