<script setup lang="ts">
import { skillVersions, type SkillVersions } from '~/utils/skill-versions'
import skillApi from '~/api/skill'
import type { SkillReviewStatus } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'

const { t } = useI18n()

export type AgentSkill = {
  id?: number
  title: string
  desc: string
  author: string
  uses: string
  stars?: string
  tag: string
  cover: string
  /** 技能指令。详情里默认折起，对话激活后由服务端注入 */
  guide?: string
  /** 试一试例句 */
  example?: string
  /** 旧提示词模板。没有指令时才展示 */
  prompt?: string
  videoUrl?: string
  favorited?: boolean
  /** 自己创建的私有 Skill：可编辑 / 删除 */
  mine?: boolean
  /** 上架审核状态（API.md 8.3），仅 mine 有意义 */
  reviewStatus?: SkillReviewStatus
  versions?: SkillVersions
  reviewRemark?: string
  /** 同团队成员共享过来的（API.md 10.10）：只能使用，改 / 删 / 上架后端都会拒绝 */
  teamShared?: boolean
  /** teamShared 时的共享者昵称 */
  sharedAuthor?: string
  scene?: string
  howto?: string
  output?: string
}

const props = defineProps<{
  skill: AgentSkill | null
}>()

const emit = defineEmits<{
  close: []
  /** 收藏 / 取消收藏状态变化，父组件同步列表 */
  favorite: [id: number, favorited: boolean, stars: number]
  edit: [id: number]
  /** 提交上架 / 撤回成功，父组件刷新「我的」列表 */
  review: [id: number, status: SkillReviewStatus]
  /** 试一试：跟卡片一样走 offerSkill */
  try: []
}>()

const toast = useToast()
const skillChange = useSkillChanges()
const localePath = useLocalePath()
const { requireLogin } = useRequireLogin()
const { confirm } = useConfirm()
const { growth, load: loadAppConfig } = useStudioAppConfig()
const reviewing = ref(false)

/** 上架状态文案与样式（0 私有 1 待审 2 已上架 3 驳回） */
const REVIEW_LABEL: Record<SkillReviewStatus, { label: string, cls: string }> = {
  0: { label: t('私有'), cls: 'is-private' },
  1: { label: t('审核中'), cls: 'is-pending' },
  2: { label: t('已上架'), cls: 'is-published' },
  3: { label: t('已驳回'), cls: 'is-rejected' },
}
const reviewStatus = computed<SkillReviewStatus>(() => props.skill?.reviewStatus ?? 0)
/** 自己的技能才给编辑 / 上架入口；别人共享过来的只读（API.md 10.10） */
const canManage = computed(() => Boolean(props.skill?.mine && props.skill?.id && !props.skill?.teamShared))
const reviewBadge = computed(() => REVIEW_LABEL[reviewStatus.value] ?? REVIEW_LABEL[0])
const version = computed(() => skillVersions(props.skill?.versions ?? { review_status: reviewStatus.value }))
const sharePct = computed(() => Math.round((growth.value?.skill_author_share ?? 0) * 100))
const saved = ref(false)
const starsCount = ref(0)
const favoriting = ref(false)

const instruction = computed(() => props.skill?.guide?.trim() || '')
const exampleText = computed(() => props.skill?.example?.trim() || '')
const legacyPrompt = computed(() => (!instruction.value && props.skill?.mine) ? (props.skill?.prompt?.trim() || '') : '')
const fieldOrEmpty = (value?: string) => (value || '').trim() || t('studio.skillEditor.emptyField')
const videoSrc = computed(() => props.skill?.videoUrl ? resolveMediaUrl(props.skill.videoUrl) : '')
const coverSrc = computed(() => {
  const cover = props.skill?.cover?.trim() || ''
  if (!cover || cover.endsWith('/images/work-cover.svg'))
    return ''
  return cover
})
type MediaSlide = { kind: 'video' | 'image', src: string }
const mediaSlides = computed<MediaSlide[]>(() => {
  const slides: MediaSlide[] = []
  if (videoSrc.value)
    slides.push({ kind: 'video', src: videoSrc.value })
  if (coverSrc.value)
    slides.push({ kind: 'image', src: coverSrc.value })
  return slides
})
const mediaIndex = ref(0)
const mediaSlide = computed(() => mediaSlides.value[mediaIndex.value] || null)
const stageVideo = ref<HTMLVideoElement | null>(null)
const guideView = ref<'preview' | 'source'>('preview')
const stars = computed(() => starsCount.value ? String(starsCount.value) : (props.skill?.stars || '0'))

function pauseStageVideo() {
  const video = stageVideo.value
  if (!video)
    return
  video.pause()
}

function stepMedia(delta: number) {
  const total = mediaSlides.value.length
  if (total < 2)
    return
  pauseStageVideo()
  mediaIndex.value = (mediaIndex.value + delta + total) % total
}

watch(() => props.skill, (skill) => {
  saved.value = Boolean(skill?.favorited)
  starsCount.value = 0
  guideView.value = 'preview'
  mediaIndex.value = 0
  if (!import.meta.client)
    return
  document.body.style.overflow = skill ? 'hidden' : ''
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.skill)
    emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  void loadAppConfig()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  if (import.meta.client)
    document.body.style.overflow = ''
})

function notify(title: string, color: 'neutral' | 'error' | 'success' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

/** 分享：复制 Agent 页带 skill 参数的链接，打开即弹出本 Skill */
function onShare() {
  const url = new URL(window.location.href)
  url.pathname = localePath('/')
  url.search = props.skill?.id ? `?skill=${props.skill.id}` : ''
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(url.toString())
    notify(t('链接已复制'), 'success')
    return
  }
  notify(t('当前浏览器不支持复制'), 'error')
}

async function onSave() {
  if (!props.skill?.id || favoriting.value)
    return
  if (!requireLogin())
    return
  const id = props.skill.id
  favoriting.value = true
  try {
    const res = await skillApi.favorite(id)
    if (!res?.success || !res.data) {
      notify(res?.message || t('操作失败'), 'error')
      return
    }
    skillChange.value = { kind: 'favorite', id, favorited: res.data.favorited, stars: res.data.stars }
    if (props.skill?.id !== id) return
    saved.value = res.data.favorited
    starsCount.value = res.data.stars
    emit('favorite', props.skill.id, res.data.favorited, res.data.stars)
    notify(
      res.data.favorited ? t('studio.skill.addedToLibrary') : t('skill.library.removed'),
      'success',
    )
  }
  finally {
    favoriting.value = false
  }
}

/** 提交上架（API.md 8.3）：私有 / 驳回可提交，审核通过后进入公开市场并按比例分成 */
async function onSubmitReview() {
  if (!props.skill?.id || !canManage.value || !version.value.canSubmit || reviewing.value || !requireLogin())
    return
  const id = props.skill.id
  if (!coverSrc.value && !videoSrc.value) {
    notify(t('studio.skillEditor.uploadBeforeListing'), 'error')
    emit('edit', props.skill.id)
    return
  }
  if (!(await confirm({
    title: t('提交上架'),
    message: t('上架后所有人都能使用这个 Skill，他人调用时你按 {rate}% 分成，审核通过后自动上架。', { rate: sharePct.value }),
    confirmText: t('提交上架'),
  })))
    return
  reviewing.value = true
  try {
    const res = await skillApi.submit(id)
    if (!res?.success) {
      notify(res?.message || t('操作失败'), 'error')
      return
    }
    notify(t('已提交审核，通过后自动上架'), 'success')
    skillChange.value = { kind: 'review', id }
    emit('review', id, 1)
  }
  finally {
    reviewing.value = false
  }
}

async function onWithdrawReview(unpublish: boolean) {
  if (!props.skill?.id || !canManage.value || reviewing.value || !requireLogin())
    return
  const id = props.skill.id
  const live = version.value.published
  const pendingId = props.skill.versions?.pending_version_id
  const versionId = unpublish ? props.skill.versions?.published_version_id : pendingId
  if (!(await confirm({
    title: unpublish ? t('studio.skillEditor.removeFromPlaza') : t('studio.skillEditor.withdrawReview'),
    message: unpublish ? t('studio.skillEditor.unpublishHint') : live ? t('studio.skillEditor.keepLive') : t('撤回后取消本次审核，可随时重新提交。'),
    confirmText: unpublish ? t('studio.skillEditor.removeFromPlaza') : t('studio.skillEditor.withdrawReview'),
    danger: true,
  })))
    return
  reviewing.value = true
  try {
    const res = await skillApi.withdraw(id, unpublish ? 'published' : 'pending', versionId, pendingId)
    if (!res?.success) {
      notify(res?.message || t('操作失败'), 'error')
      return
    }
    notify(t('已撤回'), 'success')
    skillChange.value = { kind: 'review', id }
    emit('review', id, live && !unpublish ? 2 : 0)
  }
  finally {
    reviewing.value = false
  }
}

/** 试一试：底栏展开并预填例句，不弹专用表单、不空跳画布 */
function onTry() {
  if (!props.skill?.id)
    return
  emit('try')
  emit('close')
}

/** 次要：打开新画布并激活这个技能 */
function onAdd() {
  if (!props.skill?.id)
    return
  if (!requireLogin())
    return
  emit('close')
  void navigateTo(localePath({ path: '/canvas', query: { skill: String(props.skill.id) } }))
}
</script>

<template>
  <ClientOnly>
    <Teleport to="body">
      <div
        v-if="skill"
        class="studio-modal-mask skill-modal-mask"
        @click.self="emit('close')"
      >
        <section class="skill-modal" role="dialog" aria-modal="true" aria-labelledby="skill-modal-title">
          <div class="skill-modal__top">
            <header class="skill-modal__head">
              <div>
                <h2 id="skill-modal-title">{{ skill.title }}</h2>
                <div class="skill-modal__meta">
                  <span class="skill-modal__author">
                    <i>{{ skill.author.slice(0, 1) }}</i>
                    {{ skill.author }}
                  </span>
                  <span class="skill-modal__dot">·</span>
                  <span>{{ skill.teamShared ? t('团队共享') : skill.mine ? t('我的 Skill') : t(skill.tag) }}</span>
                  <i v-if="skill.teamShared" class="skill-review-badge is-team">
                    <UIcon name="i-lucide-users" class="size-3" />
                    {{ skill.sharedAuthor || t('团队成员') }}
                  </i>
                  <i
                    v-if="canManage"
                    class="skill-review-badge"
                    :class="reviewBadge.cls"
                    :title="reviewStatus === 3 && skill.reviewRemark ? skill.reviewRemark : undefined"
                  >
                    {{ reviewBadge.label }}
                    <UIcon v-if="reviewStatus === 3 && skill.reviewRemark" name="i-lucide-info" class="size-3" />
                  </i>
                  <span>
                    <UIcon name="i-lucide-users" class="size-3.5" />
                    {{ skill.uses }}
                  </span>
                  <span>
                    <UIcon name="i-lucide-star" class="size-3.5" />
                    {{ stars }}
                  </span>
                </div>
              </div>
              <div class="skill-modal__actions">
                <button v-if="canManage && version.canEdit && skill.id" type="button" class="studio-icon-btn" :disabled="reviewing" :aria-label="t('编辑')" @click="emit('edit', skill.id)">
                  <UIcon name="i-lucide-pencil" class="size-4" />
                  <span class="canvas-tip canvas-tip--down">{{ t('编辑') }}</span>
                </button>
                <button type="button" class="studio-icon-btn" :aria-label="t('分享')" @click="onShare">
                  <UIcon name="i-lucide-share-2" class="size-4" />
                  <span class="canvas-tip canvas-tip--down">{{ t('分享') }}</span>
                </button>
                <button
                  type="button"
                  class="studio-icon-btn"
                  :class="{ 'is-on': saved }"
                  :aria-label="saved ? t('skill.library.leave') : t('skill.library.add')"
                  :disabled="favoriting"
                  @click="onSave"
                >
                  <UIcon :name="saved ? 'i-lucide-check' : 'i-lucide-plus'" class="size-4" />
                  <span class="canvas-tip canvas-tip--down">{{ saved ? t('skill.library.leave') : t('skill.library.add') }}</span>
                </button>
                <button
                  v-if="canManage && version.canSubmit"
                  type="button"
                  class="skill-modal__add skill-modal__add--plaza"
                  :disabled="reviewing"
                  @click="onSubmitReview"
                >
                  {{ reviewing ? t('studio.skillEditor.submittingPlaza') : t('studio.skillEditor.publishToPlaza') }}
                </button>
                <button
                  v-else-if="canManage && (version.pending || version.published)"
                  type="button"
                  class="skill-modal__add skill-modal__add--plaza"
                  :disabled="reviewing"
                  @click="onWithdrawReview(!version.pending)"
                >
                  {{ reviewing ? t('studio.skillEditor.processing') : (version.pending ? t('studio.skillEditor.withdrawReview') : t('studio.skillEditor.removeFromPlaza')) }}
                </button>
                <button type="button" class="skill-modal__add skill-modal__add--plaza" @click="onAdd">
                  {{ t('加入创作台') }}
                </button>
                <button type="button" class="skill-modal__add" @click="onTry">
                  {{ t('skill.entry.tryIt') }}
                </button>
                <button type="button" class="skill-modal__close" :aria-label="t('关闭')" @click="emit('close')">
                  <UIcon name="i-lucide-x" class="size-4" />
                </button>
              </div>
            </header>
          </div>

          <div class="skill-modal__body">
            <div v-if="mediaSlide" class="skill-modal__stage">
              <video
                v-if="mediaSlide.kind === 'video'"
                :key="mediaSlide.src"
                ref="stageVideo"
                :src="mediaSlide.src"
                controls
                playsinline
                preload="metadata"
              />
              <img v-else :src="mediaSlide.src" :alt="skill.title">
              <div v-if="mediaSlides.length > 1" class="skill-modal__media-nav">
                <button type="button" :aria-label="t('上一张')" @click.stop="stepMedia(-1)">
                  <UIcon name="i-lucide-chevron-left" class="size-4" />
                </button>
                <span>{{ mediaIndex + 1 }}/{{ mediaSlides.length }}</span>
                <button type="button" :aria-label="t('下一张')" @click.stop="stepMedia(1)">
                  <UIcon name="i-lucide-chevron-right" class="size-4" />
                </button>
              </div>
            </div>

            <div class="skill-modal__intro" :class="{ 'is-bare': !mediaSlide }">
              <section v-if="canManage && (version.published || version.pending || version.hasDraft)" class="skill-modal__block">
                <h3 v-if="version.published">{{ skill.versions?.published_version_id ? t('studio.skillEditor.liveVersion', { id: skill.versions.published_version_id }) : t('已上架') }}</h3>
                <p v-if="skill.versions?.pending_version_id">{{ t('studio.skillEditor.pendingVersion', { id: skill.versions.pending_version_id }) }}</p>
                <p v-if="version.hasDraft">{{ t('studio.skillEditor.hasDraft') }}</p>
                <p v-if="!version.canEdit">{{ t('studio.skillEditor.locked') }}</p>
                <button v-if="version.published && (version.pending || version.canSubmit)" type="button" class="text-xs underline" :disabled="reviewing" @click="onWithdrawReview(true)">{{ t('studio.skillEditor.removeFromPlaza') }}</button>
              </section>
              <section class="skill-modal__brief">
                <h3>{{ t('studio.skillEditor.briefLabel') }}</h3>
                <dl class="skill-modal__dl">
                  <div class="skill-modal__row">
                    <dt>{{ t('studio.skillEditor.introLabel') }}</dt>
                    <dd>{{ fieldOrEmpty(skill.desc) }}</dd>
                  </div>
                  <div class="skill-modal__row">
                    <dt>{{ t('studio.skillEditor.sceneLabel') }}</dt>
                    <dd>{{ fieldOrEmpty(skill.scene) }}</dd>
                  </div>
                  <div class="skill-modal__row">
                    <dt>{{ t('studio.skillEditor.howtoLabel') }}</dt>
                    <dd>
                      <p>{{ fieldOrEmpty(skill.howto) }}</p>
                      <blockquote v-if="exampleText">{{ t('studio.skillEditor.exampleLabel') }}：{{ exampleText }}</blockquote>
                    </dd>
                  </div>
                  <div class="skill-modal__row">
                    <dt>{{ t('studio.skillEditor.outputLabel') }}</dt>
                    <dd>{{ fieldOrEmpty(skill.output) }}</dd>
                  </div>
                </dl>
              </section>
              <section class="skill-modal__skill">
                <div class="skill-modal__skill-head">
                  <h3>{{ t('studio.skillEditor.contentLabel') }}</h3>
                  <div class="skill-modal__skill-meta">
                    <span>{{ t('studio.skillEditor.mdFiles', { n: 1 }) }}</span>
                    <em>{{ t('studio.skillEditor.mdFile') }}</em>
                    <div class="skill-modal__view" role="tablist">
                      <button type="button" role="tab" :class="{ 'is-on': guideView === 'preview' }" :aria-selected="guideView === 'preview'" @click="guideView = 'preview'">
                        {{ t('studio.skillEditor.mdPreview') }}
                      </button>
                      <button type="button" role="tab" :class="{ 'is-on': guideView === 'source' }" :aria-selected="guideView === 'source'" @click="guideView = 'source'">
                        {{ t('studio.skillEditor.mdCode') }}
                      </button>
                    </div>
                  </div>
                </div>
                <StudioSkillMarkdown
                  :model-value="instruction || legacyPrompt"
                  :view="guideView === 'source' ? 'code' : 'preview'"
                  :placeholder="t('studio.skillEditor.emptyField')"
                  readonly
                  :tree="false"
                />
              </section>
              <section v-if="canManage && reviewStatus === 3 && skill.reviewRemark" class="skill-modal__block">
                <h3>{{ t('驳回原因') }}</h3>
                <p class="skill-modal__remark">{{ skill.reviewRemark }}</p>
              </section>
            </div>
          </div>
        </section>
      </div>
    </Teleport>
  </ClientOnly>
</template>
