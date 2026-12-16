<script setup lang="ts">
import assetApi from '~/api/asset'
import { useCanvasReferenceImages } from '~/composables/useCanvasReferenceImages'
import type { Asset, GenerationModelDetail } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { fetchRemakeVideo, isRemakeFile, type RemakeEntry, type RemakeOptions } from '~/utils/remake-source'
import { pickViralModel, viralEffectiveResolution, viralModels, viralParamOptions } from '~/utils/canvas-viral'
import { isVisionTextModel, pickVisionTextModel } from '~/utils/image-input'
import { shortModelName } from '~/utils/model-name'

type Media = { url: string, name: string, file?: File, asset?: Asset, ready?: boolean }
type Picture = 'role' | 'scene'
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const localePath = useLocalePath()
const { requireLogin } = useRequireLogin()
const { models, growth, ensureModels } = useCanvasCatalog()
const { load } = useGenerationModelDetail()
const entry = useState<RemakeEntry | null>('home-remake-entry', () => null)
const panel = useTemplateRef('panel')
const input = useTemplateRef('input')
const picInput = useTemplateRef('picInput')
const linkInput = useTemplateRef('linkInput')
const clip = ref<Media>()
const preview = useTemplateRef('preview')
const pictures = ref<Partial<Record<Picture, Media>>>({})
const kinds = ['role', 'scene'] as const
const pictureKind = ref<Picture>('role')
const picker = ref<'video' | 'image'>()
const linkMode = ref(false)
const link = ref('')
const dragging = ref(false)
const busy = ref(false)
const error = ref('')
const versions = ref(1)
const direction = ref(t('home.hero.remakeGuide'))
const role = ref('')
const scene = ref('')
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
let disposed = false
let controller: AbortController | undefined

onMounted(async () => {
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

function release(media?: Media) {
  if (media?.file)
    URL.revokeObjectURL(media.url)
}
onBeforeUnmount(() => {
  disposed = true
  controller?.abort()
  release(clip.value)
  Object.values(pictures.value).forEach(release)
})

function remove(message = '') {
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
    clip.value.ready = true
}
function addFiles(files: File[]) {
  dragging.value = false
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
function choosePicture(event: Event) {
  const field = event.target as HTMLInputElement
  const file = field.files?.[0]
  field.value = ''
  if (!file)
    return
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    error.value = t('请选择图片')
    return
  }
  release(pictures.value[pictureKind.value])
  pictures.value[pictureKind.value] = { url: URL.createObjectURL(file), name: file.name, file }
  error.value = ''
}
function openPicker(kind: 'video' | 'image') {
  preview.value?.pause()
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
  if (type === 'image') {
    release(pictures.value[pictureKind.value])
    pictures.value[pictureKind.value] = media
  }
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
  const timer = setTimeout(() => controller?.abort(), 60000)
  try {
    const file = await fetchRemakeVideo(link.value, controller.signal)
    if (!disposed && linkMode.value) {
      addFiles([file])
      link.value = ''
    }
  }
  catch {
    if (linkMode.value)
      error.value = t('home.hero.remakeLinkError')
  }
  finally {
    clearTimeout(timer)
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
  preview.value?.pause()
  if (!clip.value?.ready || busy.value || loadingDetail.value || checkingImages.value || imageWarning.value || !requireLogin())
    return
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
    const note = [direction.value.trim(), role.value.trim() && t('home.hero.remakeRole') + ' ' + role.value.trim(), scene.value.trim() && t('home.hero.remakeScene') + ' ' + scene.value.trim()].filter(Boolean).join('\n')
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
    ref="panel" class="remake" :class="{ dragging }" tabindex="-1" :aria-label="t('home.hero.remake')"
    @keydown.esc.stop="close" @dragover.prevent="dragging = true" @dragleave="dragging = false"
    @drop.prevent="!busy && addFiles(Array.from($event.dataTransfer?.files || []))"
  >
    <input ref="input" type="file" accept=".mp4,.mov,.webm" hidden @change="chooseVideo">
    <input ref="picInput" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="choosePicture">
    <button class="close" :aria-label="t('关闭')" :disabled="busy && !linkMode" @click="close"><UIcon name="i-lucide-x" class="size-5" /></button>
    <div v-if="!clip" class="start">
      <div class="stack" aria-hidden="true"><i /><i /><i /></div>
      <div class="actions">
        <form v-if="linkMode" @submit.prevent="addLink">
          <input ref="linkInput" v-model="link" type="url" required :placeholder="t('home.hero.remakeLinkHint')" :aria-label="t('home.hero.remakeLinkHint')">
          <button class="primary" :disabled="busy || !link.trim()">
            <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-4 animate-spin" />{{ t('home.hero.remakeLink') }}
          </button>
        </form>
        <div v-else class="row">
          <button class="primary" @click="input?.click()"><UIcon name="i-lucide-upload" class="size-4" />{{ t('home.hero.remakeDrop') }}</button>
          <button @click="showLink"><UIcon name="i-lucide-link" class="size-4" />{{ t('home.hero.remakeLink') }}</button>
        </div>
        <p>{{ t('home.hero.remakeHintLine') }}</p>
        <button v-if="!linkMode" class="library" @click="openPicker('video')"><UIcon name="i-lucide-folder-open" class="size-4" />{{ t('从资产库选择') }}</button>
        <button v-else class="library" @click="close">{{ t('返回') }}</button>
      </div>
    </div>

    <div v-else class="work">
      <div class="preview">
        <video
          ref="preview" :src="clip.url"
          controls playsinline preload="metadata" :aria-label="clip.name"
          @loadedmetadata="checkVideo" @error="!busy && remove(t('home.hero.remakeUnavailable'))"
        />
        <div class="film-top">
          <button :disabled="busy" :aria-label="t('移除')" @click="remove()"><UIcon name="i-lucide-trash-2" class="size-4" /></button>
        </div>
        <div class="film-label">{{ t('canvas.workspace.refVideo') }}</div>
      </div>
      <fieldset class="editor" :disabled="busy">
        <div class="materials">
          <template v-for="kind in kinds" :key="kind">
            <button v-if="pictures[kind]" class="thumb relative" :title="imageIssues[kind] || t('移除')" @click="release(pictures[kind]); delete pictures[kind]">
              <img :src="pictures[kind]?.url" :alt="t(kind === 'role' ? '角色' : '场景')">
              <i v-if="imageIssues[kind]" class="canvas-ref-invalid" aria-hidden="true">×</i>
              <UIcon v-else name="i-lucide-x" />
            </button>
            <div v-else class="picture">
              <button @click="pictureKind = kind; picInput?.click()">
                <UIcon name="i-lucide-plus" />{{ t(kind === 'role' ? '角色' : '场景') }}
              </button>
              <button class="folder" :aria-label="t('从资产库选择') + t(kind === 'role' ? '角色' : '场景')" :title="t('从资产库选择')" @click="pictureKind = kind; openPicker('image')">
                <UIcon name="i-lucide-folder-open" />
              </button>
            </div>
          </template>
          <label class="count"><span>{{ t('home.hero.remakeCount') }}</span><StudioSelect v-model="versions" :options="[1, 2, 3].map(n => ({ label: String(n), value: n }))" size="compact" :sr-label="t('home.hero.remakeCount')" /></label>
        </div>
        <div class="brief">
          <input v-model="direction" :aria-label="t('home.hero.remake')" :placeholder="t('home.hero.remakeGuide')" maxlength="120">
          <label>{{ t('home.hero.remakeRole') }}<input v-model="role" maxlength="65"></label>
          <label>{{ t('home.hero.remakeScene') }}<input v-model="scene" maxlength="65"></label>
        </div>
        <div class="toolbar">
          <UIcon name="i-lucide-video" class="size-4" />
          <StudioSelect v-if="videoModels.length" v-model="videoModel" size="compact" :sr-label="t('模型')" :options="videoModels.map(m => ({ label: shortModelName(m), value: m.model }))" />
          <StudioSelect v-if="params.resolutions.length" :model-value="quality" size="compact" :sr-label="t('清晰度')" :options="params.resolutions.map(value => ({ value, label: value }))" @update:model-value="resolution = String($event)" />
          <div class="spacer" />
          <UIcon v-if="visionModels.length" name="i-lucide-sparkles" class="size-4" />
          <StudioSelect v-if="visionModels.length" v-model="visionModel" size="compact" :sr-label="t('home.hero.remakeVision')" :options="visionModels.map(m => ({ label: shortModelName(m), value: m.model }))" />
          <button class="send" :aria-label="t('home.hero.remakeContinue')" :title="imageWarning || t('home.hero.remakeContinue') + ' · ' + t('home.hero.remakeConfirm')" aria-describedby="remake-confirm" :disabled="!clip?.ready || busy || loadingDetail || checkingImages || Boolean(imageWarning)" @click="proceed">
            <UIcon :name="busy ? 'i-lucide-loader-circle' : 'i-lucide-arrow-up'" class="size-5" :class="{ 'animate-spin': busy }" />
          </button>
        </div>
      </fieldset>
    </div>
    <p v-if="clip" id="remake-confirm" class="sr-only">{{ t('home.hero.remakeConfirm') }}</p>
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
