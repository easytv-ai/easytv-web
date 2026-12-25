<script setup lang="ts">
import campaignApi from '~/api/campaign'
import assetApi from '~/api/asset'
import StudioWorkVisibility from '~/components/studio/StudioWorkVisibility.vue'
import workApi from '~/api/work'
import type { Asset, Work } from '~/types/creative'
import { useCampaign } from '~/composables/useCampaign'
import { resolveMediaUrl } from '~/utils/media'
import { workVisibilityFields, type WorkVisibility } from '~/utils/work-visibility'
import { WORK_REGIONS, workFeedLang, workRegionCode } from '~/utils/work-lang'

const { t, locale } = useI18n()

type PublishVideo = { id: number, name: string, url: string, cover_url?: string }

/**
 * 从视频资产发布作品（POST /user/work）。
 * 入口：画布顶栏「发布作品」（弹窗内上传或从资产库选视频）、资产页「发布为作品」、创作台成片。
 */
const props = defineProps<{
  open: boolean
  asset: PublishVideo | null
  projectId?: number
  /** 从画布发布时传入。仅明确公开过程或开放做同款时，观众才可查看画布。 */
  canvasId?: number
}>()

const emit = defineEmits<{
  close: []
  published: [work: Work]
}>()

const toast = useToast()
const localePath = useLocalePath()
const { openSettings } = useSettingsModal()
const submitting = ref(false)
const uploading = ref(false)
const uploadPercent = ref(0)
const finalizing = ref(false)
const dragging = ref(false)
const pickerOpen = ref(false)
const videoPickerOpen = ref(false)
const videoInput = ref<HTMLInputElement | null>(null)
const video = ref<PublishVideo | null>(null)
/** 画布顶栏打开时没有预选成片，弹窗里上传或从资产库选视频 */
const allowPickVideo = computed(() => !props.asset)
const busy = computed(() => submitting.value || uploading.value)
const { names: categories, load: loadCategories } = useContentCategories('work')
const form = reactive({ title: '', description: '', category: '', cover: '', coverId: undefined as number | undefined, visibility: 'video' as WorkVisibility, region: workFeedLang(locale.value) })
const error = ref('')
const coverFrame = ref<{ width: number, height: number } | null>(null)
const { running: runningCampaign, loadList: loadCampaigns } = useCampaign()

function titleFromName(name: string) {
  const base = name.replace(/\.[a-z0-9]+$/i, '')
  return base && !/^GT\d+/.test(base) ? base : ''
}

function isVideoFile(file: File) {
  return file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name)
}

function setVideo(asset: PublishVideo) {
  video.value = { id: asset.id, name: asset.name, url: asset.url, cover_url: asset.cover_url }
  if (!form.title.trim())
    form.title = titleFromName(asset.name || '')
}

/** 封面框跟着原图比例走，最长边 220，避免竖图被塞进横框裁掉两边 */
function onCoverLoad(event: Event) {
  const img = event.target as HTMLImageElement
  const width = img.naturalWidth
  const height = img.naturalHeight
  if (!width || !height)
    return
  const max = 220
  const ratio = width / height
  coverFrame.value = ratio >= 1
    ? { width: max, height: Math.max(96, Math.round(max / ratio)) }
    : { width: Math.max(96, Math.round(max * ratio)), height: max }
}

watch(() => props.open, async (open, _previous, onCleanup) => {
  if (!open)
    return
  let closed = false
  onCleanup(() => { closed = true })
  video.value = props.asset ? { ...props.asset } : null
  uploading.value = false
  uploadPercent.value = 0
  dragging.value = false
  form.title = titleFromName(props.asset?.name || '')
  form.description = ''
  form.category = ''
  form.cover = ''
  coverFrame.value = null
  form.coverId = undefined
  form.visibility = 'video'
  form.region = workFeedLang(locale.value)
  error.value = ''
  // 发布成功后要给「投稿到活动」入口，提前把活动列表拉好（无活动就不出现）
  void loadCampaigns()
  // 先等后台启用的分类替换内置兜底，避免提交界面上没有的默认分类。
  await loadCategories()
  if (!closed)
    form.category = categories.value[0] ?? ''
}, { immediate: true })

/** 一键把刚发布的作品投进进行中的活动（POST /user/work/:id/enter，API.md 8.6） */
async function enterCampaign(work: Work) {
  const campaign = runningCampaign.value
  if (!campaign)
    return
  const res = await campaignApi.enter(work.id, campaign.id)
  if (!res?.success) {
    toast.add({ title: res?.message || t('投稿失败，请稍后重试'), color: 'error', close: false, progress: false, orientation: 'horizontal' })
    return
  }
  toast.add({
    title: t('投稿成功，审核通过后出现在投稿墙'),
    description: campaign.title,
    color: 'success',
    close: false,
    progress: false,
    orientation: 'horizontal',
    actions: [{ label: t('查看活动'), onClick: () => void navigateTo(localePath(`/campaign/${campaign.slug}`)) }],
  })
}

function onCoverPicked(assets: Asset[]) {
  const asset = assets.find(item => item.type === 'image') || assets[0]
  if (!asset)
    return
  pickerOpen.value = false
  coverFrame.value = null
  form.cover = asset.url
  form.coverId = asset.id
}

function onVideoPicked(assets: Asset[]) {
  const asset = assets.find(item => item.type === 'video')
  if (!asset) {
    error.value = t('只支持视频文件')
    return
  }
  videoPickerOpen.value = false
  error.value = ''
  setVideo(asset)
}

function pickVideoFile() {
  if (busy.value)
    return
  videoInput.value?.click()
}

function onVideoFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file)
    void uploadVideoFile(file)
}

function onVideoDrop(event: DragEvent) {
  dragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file)
    void uploadVideoFile(file)
}

async function uploadVideoFile(file: File) {
  if (busy.value)
    return
  if (!isVideoFile(file)) {
    error.value = t('只支持视频文件')
    return
  }
  finalizing.value = false
  uploading.value = true
  uploadPercent.value = 0
  error.value = ''
  try {
    const res = await assetApi.upload(
      file,
      props.canvasId ? { canvasId: props.canvasId } : undefined,
      'upload',
      undefined,
      (percent) => { uploadPercent.value = percent },
      undefined,
      { onFinalize: () => { finalizing.value = true } },
    )
    if (!res?.success || !res.data) {
      error.value = res?.message || t('上传失败，请稍后重试')
      return
    }
    if (res.data.type !== 'video') {
      error.value = t('只支持视频文件')
      return
    }
    setVideo(res.data)
  }
  catch {
    error.value = t('上传失败，请稍后重试')
  }
  finally {
    uploading.value = false
  }
}

async function submit() {
  if (busy.value || !video.value || !form.category)
    return
  const title = form.title.trim()
  if (!title) {
    error.value = t('请填写作品标题')
    return
  }
  submitting.value = true
  error.value = ''
  try {
    const res = await workApi.publish({
      title,
      description: form.description.trim(),
      category: form.category,
      asset_id: video.value.id,
      project_id: props.projectId || undefined,
      canvas_id: props.canvasId || undefined,
      cover_url: form.cover.trim() || undefined,
      cover_asset_id: form.coverId,
      ...workVisibilityFields(form.visibility, props.canvasId),
      // 投放地区：默认当前界面，作者可在弹窗里改
      lang: workRegionCode(form.region),
    })
    if (!res?.success || !res.data) {
      error.value = res?.message || t('发布失败，请稍后重试')
      return
    }
    const work = res.data
    if (work.status !== 1 || (work.playback_status && work.playback_status !== 'ready')) {
      const failed = work.playback_status === 'failed'
      toast.add({
        title: failed ? t('watch.video.failed') : t('watch.video.progressHint'),
        description: work.title,
        color: failed ? 'error' : 'neutral',
        actions: [{ label: t('我的作品'), onClick: () => openSettings('works') }],
      })
      emit('close')
      return
    }
    toast.add({
      title: t('作品已发布到首页'),
      description: work.title,
      color: 'success',
      close: false,
      progress: false,
      orientation: 'horizontal',
      actions: [{ label: t('查看'), onClick: () => void navigateTo(localePath(`/watch/${work.id}`)) }],
    })
    // 活动投稿引导（API.md 8.6）：有进行中的活动才出现，非阻塞
    if (runningCampaign.value) {
      toast.add({
        title: t('有进行中的活动，投稿参赛可冲榜领奖'),
        description: runningCampaign.value.title,
        color: 'neutral',
        close: true,
        progress: false,
        orientation: 'horizontal',
        actions: [{ label: t('投稿到活动'), onClick: () => void enterCampaign(work) }],
      })
    }
    // 站外投稿引导（API.md 8.5）：非阻塞，第二条 toast 带去创作伙伴计划的入口
    toast.add({
      title: t('发到抖音 / 小红书后，来创作伙伴计划领积分'),
      color: 'neutral',
      close: true,
      progress: false,
      orientation: 'horizontal',
      actions: [{ label: t('去投稿'), onClick: () => openSettings('partner') }],
    })
    emit('published', work)
    emit('close')
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <!-- 只允许右上角叉号和「取消」关闭。点遮罩、按 Esc、在里面按下再滑出去松手，都会误关正在填的表单 -->
    <div v-if="open" class="studio-modal-mask" @pointerdown.stop @click.stop>
      <div class="studio-modal publish-modal publish-modal--fit" role="dialog" aria-modal="true" aria-labelledby="publish-title">
        <header class="asset-picker__head">
          <div>
            <h2 id="publish-title">{{ t('发布作品') }}</h2>
            <p>{{ t('发布后出现在首页「精选成片」，可随时下架') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" :disabled="busy" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <div class="publish-modal__body">
          <div v-if="video" class="publish-stage-wrap">
            <video class="publish-stage" :src="resolveMediaUrl(video.url)" :poster="form.cover ? resolveMediaUrl(form.cover) : (video.cover_url ? resolveMediaUrl(video.cover_url) : undefined)" controls muted playsinline preload="metadata" />
            <button
              v-if="allowPickVideo"
              type="button"
              class="publish-stage-replace"
              :disabled="busy"
              @click="pickVideoFile"
            >
              {{ t('更换视频') }}
            </button>
          </div>
          <div
            v-else
            class="publish-drop"
            :class="{ 'is-drag': dragging, 'is-busy': uploading }"
            role="button"
            tabindex="0"
            :aria-label="t('点击或拖入成片视频')"
            @click="pickVideoFile"
            @keydown.enter.prevent="pickVideoFile"
            @dragenter.prevent="dragging = true"
            @dragover.prevent="dragging = true"
            @dragleave.prevent="dragging = false"
            @drop.prevent="onVideoDrop"
          >
            <UIcon :name="uploading ? 'i-lucide-loader-circle' : 'i-lucide-upload'" class="size-7" :class="{ 'animate-spin': uploading }" />
            <em v-if="uploading && finalizing">{{ t('assets.videoFinalizing') }}</em>
            <em v-else>{{ uploading ? t('上传中…') : t('点击或拖入成片视频') }}</em>
            <small v-if="uploading && !finalizing && uploadPercent">{{ uploadPercent }}%</small>
            <button
              v-else
              type="button"
              class="publish-drop__lib"
              :disabled="busy"
              @click.stop="videoPickerOpen = true"
            >
              {{ t('从资产库选择') }}
            </button>
          </div>
          <input ref="videoInput" type="file" accept="video/*" hidden @change="onVideoFile">
          <div class="publish-modal__form">
            <label class="publish-field">
              <span>{{ t('标题') }} <i>*</i></span>
              <input v-model="form.title" maxlength="60" :placeholder="t('给作品起个名字')" @keydown.enter.prevent="submit">
            </label>
            <div class="publish-field">
              <span>{{ t('分类') }}</span>
              <span v-if="!form.category" role="status">{{ t('加载中…') }}</span>
              <div v-else class="publish-tags" role="group" :aria-label="t('分类')">
                <button
                  v-for="c in categories"
                  :key="c"
                  type="button"
                  :aria-label="t(c)"
                  :aria-pressed="form.category === c"
                  :class="{ 'is-on': form.category === c }"
                  @click="form.category = c"
                >
                  {{ t(c) }}
                </button>
              </div>
            </div>
            <div class="publish-field">
              <span>{{ t('studio.publish.region') }}</span>
              <div class="publish-tags" role="group" :aria-label="t('studio.publish.region')">
                <button
                  v-for="item in WORK_REGIONS"
                  :key="item.code"
                  type="button"
                  :aria-label="item.name"
                  :aria-pressed="form.region === item.code"
                  :class="{ 'is-on': form.region === item.code }"
                  @click="form.region = item.code"
                >
                  {{ item.name }}
                </button>
              </div>
            </div>
            <label class="publish-field">
              <span>{{ t('简介') }}</span>
              <textarea v-model="form.description" rows="3" maxlength="300" :placeholder="t('一句话介绍这部作品（选填）')" />
            </label>
            <label class="publish-field">
              <span class="publish-cover__head">
                {{ t('封面') }}
                <small>{{ t('选填，留空用视频首帧') }}</small>
              </span>
              <div class="publish-cover">
                <button
                  type="button"
                  class="publish-cover__shot"
                  :style="coverFrame ? { width: `${coverFrame.width}px`, height: `${coverFrame.height}px` } : undefined"
                  :aria-label="form.cover ? t('更换封面') : t('从资产库选择')"
                  :disabled="busy"
                  @click="pickerOpen = true"
                >
                  <img v-if="form.cover" :src="resolveMediaUrl(form.cover)" alt="" @load="onCoverLoad">
                  <UIcon v-else name="i-lucide-plus" class="size-7" />
                </button>
                <button
                  v-if="form.cover"
                  type="button"
                  class="publish-cover__x"
                  :aria-label="t('清除')"
                  :disabled="busy"
                  @click="form.cover = ''; form.coverId = undefined; coverFrame = null"
                >
                  <UIcon name="i-lucide-x" class="size-3.5" />
                </button>
              </div>
            </label>
            <StudioWorkVisibility v-model="form.visibility" :canvas-id="canvasId" />
            <p v-if="error" class="publish-error">{{ error }}</p>
          </div>
        </div>

        <footer class="publish-modal__foot">
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="busy" @click="emit('close')">{{ t('取消') }}</button>
          <button type="button" class="plan-btn plan-btn--solid" :disabled="busy || !form.category || !video" @click="submit">
            {{ submitting ? t('发布中…') : t('发布') }}
          </button>
        </footer>
      </div>
    </div>
    <CanvasAssetPicker
      :open="pickerOpen"
      :project-id="projectId"
      :title="t('选择封面')"
      upload-source="cover"
      single
      :accept="['image']"
      @close="pickerOpen = false"
      @pick="onCoverPicked"
    />
    <CanvasAssetPicker
      :open="videoPickerOpen"
      :title="t('选择视频')"
      :canvas="Boolean(canvasId)"
      upload-source="upload"
      single
      :accept="['video']"
      @close="videoPickerOpen = false"
      @pick="onVideoPicked"
    />
  </Teleport>
</template>
