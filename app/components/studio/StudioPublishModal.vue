<script setup lang="ts">
import campaignApi from '~/api/campaign'
import StudioWorkVisibility from '~/components/studio/StudioWorkVisibility.vue'
import workApi from '~/api/work'
import type { Asset, Work } from '~/types/creative'
import { useCampaign } from '~/composables/useCampaign'
import { resolveMediaUrl } from '~/utils/media'
import { workVisibilityFields, type WorkVisibility } from '~/utils/work-visibility'
import { WORK_REGIONS, workFeedLang, workRegionCode } from '~/utils/work-lang'

const { t, locale } = useI18n()

/**
 * 从视频资产发布作品（POST /user/work）。入口：资产页「发布为作品」、画布视频节点右键「发布为作品」。
 */
const props = defineProps<{
  open: boolean
  asset: { id: number, name: string, url: string, cover_url?: string } | null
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
const pickerOpen = ref(false)
const { names: categories, load: loadCategories } = useContentCategories('work')
const form = reactive({ title: '', description: '', category: '', cover: '', coverId: undefined as number | undefined, visibility: 'video' as WorkVisibility, region: workFeedLang(locale.value) })
const error = ref('')
const coverFrame = ref<{ width: number, height: number } | null>(null)
const { running: runningCampaign, loadList: loadCampaigns } = useCampaign()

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
  const base = (props.asset?.name || '').replace(/\.[a-z0-9]+$/i, '')
  form.title = base && !/^GT\d+/.test(base) ? base : ''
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

async function submit() {
  if (submitting.value || !props.asset || !form.category)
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
      asset_id: props.asset.id,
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
    <div v-if="open && asset" class="studio-modal-mask" @pointerdown.stop @click.stop>
      <div class="studio-modal publish-modal publish-modal--fit" role="dialog" aria-modal="true" aria-labelledby="publish-title">
        <header class="asset-picker__head">
          <div>
            <h2 id="publish-title">{{ t('发布为作品') }}</h2>
            <p>{{ t('发布后出现在首页「精选成片」，可随时下架') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" :disabled="submitting" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <div class="publish-modal__body">
          <video class="publish-stage" :src="resolveMediaUrl(asset.url)" :poster="form.cover ? resolveMediaUrl(form.cover) : (asset.cover_url ? resolveMediaUrl(asset.cover_url) : undefined)" controls muted playsinline preload="metadata" />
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
                  :disabled="submitting"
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
                  :disabled="submitting"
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
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="submitting" @click="emit('close')">{{ t('取消') }}</button>
          <button type="button" class="plan-btn plan-btn--solid" :disabled="submitting || !form.category" @click="submit">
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
  </Teleport>
</template>
