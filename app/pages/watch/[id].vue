<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import workApi from '~/api/work'
import type { Work, WorkProcess } from '~/types/creative'
import { createPageMediaUrls, formatCount } from '~/utils/media'
import { getUserId } from '~/utils/auth-user'
import { AUTH_SESSION_COOKIE, hasAuthSessionMarker } from '~/utils/auth-session-cookie'
import { workFeedLang } from '~/utils/work-lang'
import { workPreviewUrl } from '~/utils/work-playback'
import { createWorkPlayer, qualityName, type WorkQuality } from '~/utils/work-player'
import { classifyPublicWorkResponse } from '~/utils/watch-load'
import { useTrack } from '~/composables/useTrack'
import { createWatchProgress } from '~/utils/watch-progress'

const { t, locale } = useI18n()

/** 播放页匿名可看（GET /work/:id 走 TryUserAuth）；点赞 / 评论 / 举报等动作前用 requireLogin 拦截 */
definePageMeta({
  layout: 'studio',
  immersive: true,
  pageTransition: false,
  // 同一播放页换 id 不重建组件，底部推荐条才不会先空掉、把上面的画面撑高
  key: 'watch-player',
})

const localePath = useLocalePath()
const { siteUrl, resolveMediaUrl, absolute } = createPageMediaUrls(useRuntimeConfig().public)
const route = useRoute()
const router = useRouter()
const toast = useToast()
const { isLoggedIn, requireLogin } = useRequireLogin()
const sessionMarker = hasAuthSessionMarker(useCookie(AUTH_SESSION_COOKIE).value)
const { openLogin } = useLoginModal()
const { track } = useTrack()
// 作品过程里的节点只存模型标识；打开「提示词 / 模型」时再拉模型清单换展示名
const { ensure: ensureModelNames, displayName: modelDisplayName } = useModelDisplayName()

const workId = computed(() => Number(Array.isArray(route.params.id) ? route.params.id[0] : route.params.id) || 0)

const { data: watchLoad, status, refresh: refreshWork } = await useAsyncData(
  () => `watch-work-${workId.value}`,
  async () => {
    if (!workId.value)
      return classifyPublicWorkResponse<Work>({ success: false, message: '无效的作品 ID' })
    const res = await workApi.detail(workId.value)
    return classifyPublicWorkResponse(res)
  },
  // 保留直达时的服务端详情，站内跳转先展示播放器布局。响应式 key 已负责换片。
  { lazy: true },
)

const loading = computed(() => status.value === 'idle' || status.value === 'pending')
/** 换片期间保留预览，失败时卸载播放器，避免视频和播放键盖住重试。 */
const shown = ref<Work | null>(null)
const watchError = computed(() => {
  if (loading.value)
    return ''
  if (watchLoad.value?.state === 'error')
    return watchLoad.value.message || t('作品加载失败')
  return status.value === 'error' ? t('作品加载失败') : ''
})
watch([watchLoad, watchError], ([load, error]) => {
  if (error)
    shown.value = null
  else if (load?.state === 'ok' && load.work.id === workId.value)
    shown.value = load.work
}, { immediate: true })
const current = computed(() => shown.value)
const showSkeleton = computed(() => !current.value && !watchError.value)

const { rail, change, updateMetrics } = useWorkChanges()

useHead({
  title: computed(() => current.value?.title || t('成片')),
})
useSeoMeta({
  description: computed(() => current.value?.description || (current.value
    ? t('{author} 在 EasyTV 创作的 AI 视频《{title}》', {
        author: current.value.author?.nickname || t('创作者'),
        title: current.value.title,
      })
    : t('EasyTV 精选成片'))),
  ogType: 'video.other',
  ogTitle: computed(() => current.value?.title || t('成片')),
  twitterTitle: computed(() => current.value?.title || t('成片')),
  ogDescription: computed(() => current.value?.description || ''),
  ogImage: computed(() => current.value?.cover_url ? absolute(current.value.cover_url) : `${siteUrl}/images/og-image.png`),
  ogUrl: computed(() => current.value ? `${siteUrl}${localePath(`/watch/${current.value.id}`)}` : siteUrl),
  twitterCard: 'summary_large_image',
})

/** 视频结构化数据：搜索结果里的视频卡片需要名称、封面、发布时间三项齐全才生效 */
const videoJsonLd = computed(() => {
  const work = current.value
  if (!work || !work.cover_url || !work.published_at)
    return ''
  const author = work.author?.nickname || t('创作者')
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    'name': work.title,
    'description': work.description || t('{author} 在 EasyTV 创作的 AI 视频《{title}》', { author, title: work.title }),
    'thumbnailUrl': absolute(work.cover_url),
    'uploadDate': new Date(work.published_at * 1000).toISOString(),
    // 视频地址可能带时效签名，这里只给播放页地址
    'embedUrl': `${siteUrl}${localePath(`/watch/${work.id}`)}`,
    'author': {
      '@type': 'Person',
      'name': author,
      ...(work.author?.id ? { url: `${siteUrl}${localePath(`/author/${work.author.id}`)}` } : {}),
    },
    'interactionStatistic': {
      '@type': 'InteractionCounter',
      'interactionType': { '@type': 'WatchAction' },
      'userInteractionCount': work.view_count || 0,
    },
  }
  if (work.duration > 0)
    data.duration = `PT${Math.round(work.duration)}S`
  return JSON.stringify(data)
})
useHead({
  script: computed(() => videoJsonLd.value ? [{ type: 'application/ld+json', innerHTML: videoJsonLd.value }] : []),
})

const videoRef = ref<HTMLVideoElement | null>(null)
/** 播过之后才出进度条和清晰度。封面不盖在视频上，直接看成片。 */
const played = ref(false)
const railRef = ref<HTMLElement | null>(null)
const playing = ref(false)
const currentTime = ref(0)
const duration = ref(0)
const buffered = ref(0)
const muted = ref(false)
const liked = ref(false)
const liking = ref(false)
const hover = ref(false)

const authorName = computed(() => current.value?.author?.nickname || t('创作者'))
const authorAvatar = computed(() => resolveMediaUrl(current.value?.author?.avatar || ''))

// ---- 关注作者（API.md 9.2）：只在客户端补一次作者档案拿 is_following / followers ----
const authorFollowing = ref(false)
const authorFollowers = ref(0)
const isMine = computed(() => !!current.value?.user_id && String(current.value.user_id) === getUserId())
const canFollowAuthor = computed(() => !!current.value?.user_id && !isMine.value)

async function loadAuthorFollow(userId: number) {
  const res = await workApi.author(userId)
  if (current.value?.user_id !== userId || !res?.success || !res.data)
    return
  if (res.data.mine)
    return
  authorFollowing.value = !!res.data.is_following
  authorFollowers.value = Number(res.data.followers ?? 0)
}

function onAuthorFollowChange(following: boolean, followers: number) {
  authorFollowing.value = following
  authorFollowers.value = followers
}

watch(() => current.value?.user_id, (userId) => {
  authorFollowing.value = false
  authorFollowers.value = 0
  if (!import.meta.client || !userId || String(userId) === getUserId())
    return
  void loadAuthorFollow(userId)
}, { immediate: true })
const videoSrc = computed(() => resolveMediaUrl(workPreviewUrl(current.value)))
const playlist = computed(() => resolveMediaUrl(current.value?.hls_url))
const quality = ref<WorkQuality>({ options: [], selected: 0 })
const qualityRoot = ref<HTMLElement>()
const qualityButton = ref<HTMLButtonElement>()
const qualityOpen = ref(false)
const activeSize = ref(0)
const qualityOptions = computed(() => {
  const sizes = quality.value.options
  const highest = sizes.at(-1) ?? 0
  return [{ size: 0, label: t('自动') }, ...sizes.map((size) => {
    const name = qualityName(size, highest)
    return { size, label: name ? `${size}p ${t(`watch.player.${name}`)}` : `${size}p` }
  })]
})
const qualityLabel = computed(() => qualityOptions.value.find(item => item.size === quality.value.selected)?.label)
onClickOutside(qualityRoot, () => { qualityOpen.value = false })

function updateActiveSize() {
  const video = videoRef.value
  activeSize.value = video ? Math.min(video.videoWidth, video.videoHeight) : 0
}

function closeQuality() {
  qualityOpen.value = false
  qualityButton.value?.focus({ preventScroll: true })
}

function chooseQuality(size: number) {
  player?.setQuality(size)
  closeQuality()
}

let player: ReturnType<typeof createWorkPlayer> | undefined
watch(videoRef, (video, _, onCleanup) => {
  if (!video)
    return
  player = createWorkPlayer(video, playlist.value, videoSrc.value, () => {
    playing.value = false
    played.value = false
    notify(t('watch.video.playbackFailed'), 'error')
  }, (state) => {
    quality.value = state
    if (state.options.length < 2)
      qualityOpen.value = false
  })
  void startPlayback()
  onCleanup(() => {
    player?.destroy()
    player = undefined
    qualityOpen.value = false
    activeSize.value = 0
    quality.value = { options: [], selected: 0 }
  })
}, { flush: 'post' })

function formatDate(ts: number) {
  if (!ts)
    return ''
  const d = new Date(ts * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function notify(title: string, color: 'neutral' | 'error' | 'success' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

let railRequest = 0
const railLoading = ref(true)
const showRailSkeleton = computed(() => railLoading.value && !rail.value.length)
async function loadRail() {
  const request = ++railRequest
  const lang = workFeedLang(locale.value)
  railLoading.value = true
  const res = await workApi.feed({ page: 1, page_size: 30, lang, feed: 'explore' }).catch(() => null)
  if (request !== railRequest || workFeedLang(locale.value) !== lang)
    return
  railLoading.value = false
  if (res?.success && res.data)
    rail.value = res.data.items ?? []
}

watch(current, (work, prev) => {
  liked.value = Boolean(work?.liked)
  if (!work || work.id === prev?.id)
    return
  playing.value = false
  played.value = false
  muted.value = false
  currentTime.value = 0
  duration.value = 0
  buffered.value = 0
}, { immediate: true })

async function retryWork() {
  if (loading.value)
    return
  await refreshWork()
}

function formatTime(value: number) {
  const total = Math.max(0, Math.floor(value || 0))
  const minutes = String(Math.floor(total / 60)).padStart(2, '0')
  const seconds = String(total % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

watch(videoRef, (video, _, onCleanup) => {
  const id = current.value?.id
  if (!video || !id)
    return
  const record = createWatchProgress(name => track(name, { work_id: id }))
  const sample = () => record(video.played, video.duration, document.hidden)
  video.addEventListener('timeupdate', sample)
  video.addEventListener('ended', sample)
  document.addEventListener('visibilitychange', sample)
  onCleanup(() => {
    video.removeEventListener('timeupdate', sample)
    video.removeEventListener('ended', sample)
    document.removeEventListener('visibilitychange', sample)
  })
})

function onTimeUpdate() {
  const video = videoRef.value
  if (!video)
    return
  currentTime.value = video.currentTime
  duration.value = video.duration || 0
  onBufferProgress()
}

const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2]
const playbackRate = ref(1)

function applyPlaybackRate(rate: number) {
  playbackRate.value = rate
  if (videoRef.value)
    videoRef.value.playbackRate = rate
}

function cyclePlaybackRate() {
  const index = PLAYBACK_RATES.indexOf(playbackRate.value)
  applyPlaybackRate(PLAYBACK_RATES[(index + 1) % PLAYBACK_RATES.length] ?? 1)
}

function seekBy(delta: number) {
  const video = videoRef.value
  if (!video || !duration.value)
    return
  video.currentTime = Math.min(duration.value, Math.max(0, video.currentTime + delta))
  currentTime.value = video.currentTime
}

function onLoaded() {
  const video = videoRef.value
  if (!video)
    return
  duration.value = video.duration || 0
  updateActiveSize()
  video.playbackRate = playbackRate.value
}

async function startPlayback() {
  const video = videoRef.value
  if (!video)
    return
  await player?.play()
  // 带声自动播放常被浏览器拦住。先静音再播，进度条出来后用户可以开声音。
  if (video.paused) {
    video.muted = true
    muted.value = true
    await player?.play()
  }
}

async function togglePlay() {
  const video = videoRef.value
  if (!video)
    return
  if (video.paused) {
    await startPlayback()
  }
  else {
    video.pause()
    playing.value = false
  }
}

// ---- 自定义进度条：点击 / 拖动跳转、缓冲段、悬停时间提示 ----
const progressRef = ref<HTMLElement | null>(null)
const scrubbing = ref(false)
const hoverRatio = ref<number | null>(null)

function ratioAt(clientX: number) {
  const rect = progressRef.value?.getBoundingClientRect()
  if (!rect?.width)
    return 0
  return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
}

function seekToRatio(ratio: number) {
  const video = videoRef.value
  if (!video || !duration.value)
    return
  video.currentTime = ratio * duration.value
  currentTime.value = video.currentTime
}

function onProgressDown(event: PointerEvent) {
  if (event.button !== 0 || !duration.value)
    return
  scrubbing.value = true
  seekToRatio(ratioAt(event.clientX))
  progressRef.value?.setPointerCapture(event.pointerId)
}

function onProgressMove(event: PointerEvent) {
  const ratio = ratioAt(event.clientX)
  hoverRatio.value = ratio
  if (scrubbing.value)
    seekToRatio(ratio)
}

function onProgressUp(event: PointerEvent) {
  if (!scrubbing.value)
    return
  scrubbing.value = false
  progressRef.value?.releasePointerCapture(event.pointerId)
}

function onProgressLeave() {
  if (!scrubbing.value)
    hoverRatio.value = null
}

function onBufferProgress() {
  const video = videoRef.value
  if (!video?.duration)
    return
  const ranges = video.buffered
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= video.currentTime && video.currentTime <= ranges.end(i)) {
      buffered.value = ranges.end(i) / video.duration
      return
    }
  }
  buffered.value = 0
}

function toggleMute() {
  const video = videoRef.value
  if (!video)
    return
  video.muted = !video.muted
  muted.value = video.muted
}

async function toggleFullscreen() {
  const video = videoRef.value
  if (!video)
    return
  if (document.fullscreenElement)
    await document.exitFullscreen()
  else if (video.parentElement?.requestFullscreen)
    await video.parentElement.requestFullscreen().catch(() => {})
  else
    (video as HTMLVideoElement & { webkitEnterFullscreen?: () => void }).webkitEnterFullscreen?.()
}

function openShow(id: number) {
  if (id === current.value?.id)
    return
  const cached = rail.value.find(item => item.id === id)
  if (cached) {
    played.value = false
    shown.value = cached
  }
  void router.replace(localePath(`/watch/${id}`))
}

function scrollRail(dir: -1 | 1) {
  const list = railRef.value
  list?.scrollBy({ left: dir * Math.max(280, list.clientWidth * 0.8), behavior: 'smooth' })
}

async function toggleLike() {
  if (!current.value || liking.value)
    return
  if (!requireLogin())
    return
  liking.value = true
  try {
    const work = current.value
    const res = await workApi.like(work.id)
    if (!res?.success || !res.data) {
      notify(res?.message || t('操作失败'), 'error')
      return
    }
    updateMetrics({ id: work.id, liked: res.data.liked, like_count: res.data.like_count })
    if (current.value?.id === work.id) {
      liked.value = res.data.liked
      Object.assign(current.value, res.data)
    }
  }
  finally {
    liking.value = false
  }
}

// ---- 做同款（POST /user/work/:id/clone，API.md 7.3）----
const isOpenSource = computed(() => {
  const work = current.value
  if (!work || work.open_source !== 1)
    return false
  return Boolean(work.source?.canvas_id || work.source_canvas_id)
})
const cloneCount = computed(() => Number(current.value?.source?.clone_count ?? current.value?.clone_count ?? 0) || 0)
const { cloning, clonePreviewOpen, clonePreviewLoading, clonePreview, onClone, confirmClone } = useWorkClone(() => current.value)

/** 开源作品：折叠的「提示词 / 模型」面板，展开时才拉 GET /work/:id/process */
const sourceOpen = ref(false)
const sourceLoading = ref(false)
const sourceError = ref('')
const sourceData = ref<WorkProcess | null>(null)
const sourceNodes = computed(() => {
  if (!sourceData.value)
    return []
  return [...sourceData.value.nodes]
    .filter(node => node.prompt || node.model)
    .sort((a, b) => a.x - b.x || a.y - b.y)
})

async function toggleSource() {
  sourceOpen.value = !sourceOpen.value
  if (!sourceOpen.value || sourceData.value || sourceLoading.value || !current.value)
    return
  sourceLoading.value = true
  sourceError.value = ''
  void ensureModelNames()
  try {
    const res = await workApi.process(current.value.id)
    if (!res?.success || !res.data) {
      sourceError.value = res?.message || t('制作过程暂不可用')
      return
    }
    sourceData.value = res.data
    track('work_process', { work_id: res.data.work.id })
  }
  finally {
    sourceLoading.value = false
  }
}

async function copyPrompt(text: string) {
  if (!text || !navigator.clipboard?.writeText)
    return
  await navigator.clipboard.writeText(text)
  notify(t('提示词已复制'), 'success')
}

watch(workId, () => {
  sourceOpen.value = false
  sourceData.value = null
  sourceError.value = ''
})

// ---- 右栏评论 ----
function onCommentCount(delta: number) {
  if (!current.value) return
  current.value.comment_count = Math.max(0, (current.value.comment_count || 0) + delta)
  updateMetrics({ id: current.value.id, comment_count: current.value.comment_count })
}

// ---- 举报（作品 POST /user/work/:id/report，评论 POST /user/comment/:id/report） ----
const REPORT_REASONS = ['违规内容', '侵权', '垃圾信息', '其他']
const reportOpen = ref(false)
const reporting = ref(false)
const reportForm = reactive({ reason: REPORT_REASONS[0] as string, content: '' })
const reportTarget = ref<{ type: 'work' | 'comment', id: number } | null>(null)

function openReport(target?: { type: 'work' | 'comment', id: number }) {
  if (!requireLogin())
    return
  reportTarget.value = target ?? (current.value ? { type: 'work', id: current.value.id } : null)
  if (!reportTarget.value)
    return
  reportForm.reason = REPORT_REASONS[0] as string
  reportForm.content = ''
  reportOpen.value = true
}

function onReportComment(commentId: number) {
  openReport({ type: 'comment', id: commentId })
}

async function submitReport() {
  const target = reportTarget.value
  if (!target || reporting.value)
    return
  reporting.value = true
  try {
    const payload = { reason: reportForm.reason, content: reportForm.content.trim() }
    const res = target.type === 'comment'
      ? await workApi.reportComment(target.id, payload)
      : await workApi.report(target.id, payload)
    if (!res?.success) {
      notify(res?.message || t('提交失败'), 'error')
      return
    }
    reportOpen.value = false
    notify(t('已收到举报，我们会尽快处理'))
  }
  finally {
    reporting.value = false
  }
}

// ---- 分享弹窗与分享回流（API.md 8.4）----
const shareOpen = ref(false)

function onShare() {
  if (!current.value)
    return
  shareOpen.value = true
}

/** 带 ?ref= 打开且访客不是作者本人：每次页面加载只上报一次 share_open，服务端给作者加积分 */
let shareOpenTracked = false
watch(current, (work) => {
  if (!import.meta.client || shareOpenTracked || !work)
    return
  const ref = String(Array.isArray(route.query.ref) ? route.query.ref[0] : route.query.ref ?? '').trim()
  if (!ref || String(work.user_id) === getUserId())
    return
  shareOpenTracked = true
  track('share_open', { work_id: work.id, ref })
}, { immediate: true })

const progress = computed(() => duration.value ? Math.min(1, currentTime.value / duration.value) : 0)

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null
  if (!el)
    return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

function playerOverlayOpen() {
  return clonePreviewOpen.value || shareOpen.value || reportOpen.value
}

/** 快捷键：Esc 返回；空格播放；←/→ 快进退；M 静音；F 全屏；L 点赞。弹层或输入中不触发。 */
function onGlobalKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey)
    return

  if (event.key === 'Escape') {
    if (qualityOpen.value) {
      closeQuality()
      return
    }
    if (document.fullscreenElement)
      return
    if (reportOpen.value) {
      if (!reporting.value)
        reportOpen.value = false
      return
    }
    if (clonePreviewOpen.value) {
      if (!cloning.value)
        clonePreviewOpen.value = false
      return
    }
    if (shareOpen.value)
      return
    if (isTypingTarget(event.target))
      return
    goBack()
    return
  }

  if (isTypingTarget(event.target) || (event.key === ' ' && event.target instanceof HTMLButtonElement))
    return

  if (playerOverlayOpen() || !current.value)
    return

  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  if (key === ' ' || key === 'k') {
    event.preventDefault()
    void togglePlay()
    return
  }
  if (key === 'ArrowLeft' || key === 'j') {
    event.preventDefault()
    seekBy(-5)
    return
  }
  if (key === 'ArrowRight') {
    event.preventDefault()
    seekBy(5)
    return
  }
  if (key === 'm') {
    event.preventDefault()
    toggleMute()
    return
  }
  if (key === 'f') {
    event.preventDefault()
    void toggleFullscreen()
    return
  }
  if (key === 'l') {
    event.preventDefault()
    void toggleLike()
    return
  }
  if (key === '>' || (key === '.' && event.shiftKey)) {
    event.preventDefault()
    cyclePlaybackRate()
  }
}

/** 返回：有站内来路就走浏览器历史（列表页保留滚动位置），否则回首页 */
function goBack() {
  if (import.meta.client && window.history.state?.back)
    router.back()
  else
    void router.push(localePath('/'))
}

watch(change, (event) => {
  void loadRail()
  if (hiddenWorkId(event) === workId.value) {
    shown.value = null
    void router.replace(localePath('/studio'))
  }
  else if (event?.kind === 'update' && event.id === workId.value) {
    sourceData.value = null
    sourceOpen.value = false
    void refreshWork()
  }
})
onBeforeUnmount(() => { railRequest++ })

watch(locale, () => {
  void loadRail()
})

onMounted(() => {
  // 直达时 SSR 已经拿到结果，不能只等下一次请求变化。
  watch([loading, watchLoad], ([busy, load]) => {
    if (!busy && load?.state === 'missing') {
      notify(t('作品不存在或已下架'), 'error')
      void router.replace(localePath('/studio'))
    }
  }, { immediate: true })
  void loadRail()
  window.addEventListener('keydown', onGlobalKeydown)
})
onUnmounted(() => window.removeEventListener('keydown', onGlobalKeydown))
</script>

<template>
  <div class="watch-page">
    <!-- 登录态只在客户端有（localStorage），用 ClientOnly 避免 SSR 与客户端首帧不一致 -->
    <ClientOnly>
      <template #fallback>
        <div v-if="!sessionMarker" class="watch-bar" aria-hidden="true" />
      </template>
      <header v-if="!isLoggedIn" class="watch-bar">
        <div class="watch-bar__auth">
          <button type="button" class="watch-auth-link" @click="openLogin({ tab: 'login' })">{{ t('登录') }}</button>
          <span class="watch-bar__auth-split" aria-hidden="true">/</span>
          <button type="button" class="watch-auth-link is-solid" @click="openLogin({ tab: 'register' })">{{ t('注册') }}</button>
        </div>
      </header>
    </ClientOnly>

    <div class="watch-layout" :class="{ 'is-error': watchError }" :aria-busy="loading">
    <main class="watch-main">
    <div
      class="watch-stage"
      @mouseenter="hover = true"
      @mouseleave="hover = false"
    >
      <USkeleton v-if="showSkeleton" class="watch-stage__skeleton" role="status" :aria-label="t('加载中…')" />
      <div v-else-if="watchError" class="watch-fallback">
        <p>{{ watchError }}</p>
        <button type="button" class="watch-btn" @click="retryWork">{{ t('重试') }}</button>
      </div>

      <video
        v-if="current"
        :key="current.id"
        ref="videoRef"
        :src="playlist ? undefined : videoSrc || undefined"
        @playing="playing = played = true"
        @pause="playing = false"
        playsinline
        preload="auto"
        @click="togglePlay"
        @timeupdate="onTimeUpdate"
        @loadedmetadata="onLoaded"
        @resize="updateActiveSize"
        @progress="onBufferProgress"
        @ended="playing = false"
      />

      <div v-if="current && !playing" class="watch-hero">
        <button type="button" class="watch-play" :aria-label="t('播放')" @click="togglePlay">
          <UIcon name="i-lucide-play" class="size-7" />
        </button>
      </div>

      <div v-if="current && played" class="watch-controls" :class="{ 'is-on': hover || scrubbing || !playing || qualityOpen }">
        <div
          ref="progressRef"
          class="watch-progress"
          :class="{ 'is-scrubbing': scrubbing }"
          role="slider"
          tabindex="0"
          :aria-label="t('播放进度')"
          aria-valuemin="0"
          :aria-valuemax="Math.round(duration)"
          :aria-valuenow="Math.round(currentTime)"
          :aria-valuetext="`${formatTime(currentTime)} / ${formatTime(duration)}`"
          @pointerdown="onProgressDown"
          @pointermove="onProgressMove"
          @pointerup="onProgressUp"
          @pointercancel="onProgressUp"
          @pointerleave="onProgressLeave"
        >
          <div class="watch-progress__track">
            <span class="watch-progress__buffer" :style="{ transform: `scaleX(${buffered})` }" />
            <span v-if="hoverRatio !== null" class="watch-progress__hover" :style="{ transform: `scaleX(${hoverRatio})` }" />
            <span class="watch-progress__fill" :style="{ transform: `scaleX(${progress})` }" />
          </div>
          <span class="watch-progress__thumb" :style="{ left: `${progress * 100}%` }" />
          <span v-if="hoverRatio !== null && duration" class="watch-progress__tip" :style="{ left: `${hoverRatio * 100}%` }">
            {{ formatTime(hoverRatio * duration) }}
          </span>
        </div>
        <div class="watch-controls__row">
          <button type="button" :aria-label="t('播放或暂停')" @click="togglePlay">
            <UIcon :name="playing ? 'i-lucide-pause' : 'i-lucide-play'" class="size-4" />
          </button>
          <span class="watch-controls__time">{{ formatTime(currentTime) }} / {{ formatTime(duration) }}</span>
          <span class="watch-controls__spacer" />
          <div
            v-if="quality.options.length > 1"
            ref="qualityRoot"
            class="watch-quality"
            @focusout="$event.relatedTarget && !qualityRoot?.contains($event.relatedTarget as Node) && (qualityOpen = false)"
          >
            <button
              ref="qualityButton"
              type="button"
              class="watch-quality__toggle"
              :aria-label="`${t('清晰度')} · ${qualityLabel}`"
              :aria-expanded="qualityOpen"
              :title="t('清晰度')"
              @click="qualityOpen = !qualityOpen"
            >
              <span class="watch-quality__label">{{ qualityLabel }}</span>
              <span class="watch-quality__compact">{{ quality.selected ? `${quality.selected}p` : t('自动') }}</span>
              <span v-if="!quality.selected && activeSize" class="watch-quality__active">{{ activeSize }}p</span>
              <UIcon :name="qualityOpen ? 'i-lucide-chevron-down' : 'i-lucide-chevron-up'" class="size-3" />
            </button>
            <div v-if="qualityOpen" class="watch-quality__menu" role="group" :aria-label="t('清晰度')">
              <button
                v-for="{ size, label } in qualityOptions"
                :key="size"
                type="button"
                :aria-pressed="quality.selected === size"
                @click="chooseQuality(size)"
              >
                {{ label }}
                <UIcon v-if="quality.selected === size" name="i-lucide-check" class="size-4" />
              </button>
            </div>
          </div>
          <span v-else-if="quality.preview" class="watch-quality__status" :title="t('watch.player.previewHint')">
            {{ t('watch.player.preview') }}
          </span>
          <span v-else-if="quality.options.length === 1" class="watch-quality__status">
            {{ quality.options[0] }}p
          </span>
          <button type="button" class="watch-controls__rate" :aria-label="t('watch.player.rate', { n: playbackRate })" @click="cyclePlaybackRate">
            {{ t('watch.player.rate', { n: playbackRate }) }}
          </button>
          <button type="button" :aria-label="t('静音')" @click="toggleMute">
            <UIcon :name="muted ? 'i-lucide-volume-off' : 'i-lucide-volume-2'" class="size-4" />
          </button>
          <button type="button" :aria-label="t('全屏')" @click="toggleFullscreen">
            <UIcon name="i-lucide-maximize" class="size-4" />
          </button>
        </div>
      </div>

      <button type="button" class="watch-back" @click.stop="goBack">
        <UIcon name="i-lucide-chevron-left" class="size-4" />
        {{ t('返回') }}
      </button>
    </div>

    <div v-if="showSkeleton" class="watch-info" aria-hidden="true">
      <div class="watch-info__row">
        <USkeleton class="h-[27px] w-2/5" />
        <div class="watch-info__actions">
          <USkeleton class="h-9 w-16 rounded-full" />
          <USkeleton v-for="n in 2" :key="n" class="size-9 rounded-full" />
        </div>
      </div>
      <USkeleton class="h-10 w-full rounded-xl" />
    </div>
    <section v-else-if="current" class="watch-info">
      <div class="watch-info__row">
        <h1 :title="current.title">{{ current.title }}</h1>
        <div class="watch-info__actions">
          <button v-if="isOpenSource" type="button" class="watch-btn watch-btn--primary" :disabled="cloning" @click="onClone">
            <UIcon name="i-lucide-copy-plus" class="size-4" />
            {{ cloning ? t('复制中…') : t('做同款') }}
            <b v-if="cloneCount > 0" class="watch-btn__count">{{ cloneCount }}</b>
          </button>
          <NuxtLink v-if="(current.show_process && current.canvas_id) || isOpenSource" :to="localePath(`/process/${current.id}`)" class="watch-btn">
            <UIcon name="i-lucide-git-fork" class="size-4" />
            {{ t('查看创作过程') }}
          </NuxtLink>
          <button type="button" class="watch-btn" :class="{ 'is-liked': liked }" :aria-label="liked ? t('取消喜欢') : t('喜欢')" :disabled="liking" @click="toggleLike">
            <UIcon name="i-lucide-heart" class="size-4" />
            {{ formatCount(current.like_count || 0) }}
          </button>
          <button type="button" class="watch-btn watch-btn--icon" :aria-label="t('分享')" @click="onShare">
            <UIcon name="i-lucide-share-2" class="size-4" />
            <span class="canvas-tip canvas-tip--up">{{ t('分享') }}</span>
          </button>
          <button type="button" class="watch-btn watch-btn--icon" :aria-label="t('举报')" @click="openReport()">
            <UIcon name="i-lucide-flag" class="size-4" />
            <span class="canvas-tip canvas-tip--up">{{ t('举报') }}</span>
          </button>
        </div>
      </div>
      <div class="watch-info__desc">
        <p v-if="current.description">{{ current.description }}</p>
        <div class="watch-info__meta">
          <span>{{ t('更新时间') }} {{ formatDate(current.published_at || current.updated_at) }}</span>
          <span v-if="current.category" class="watch-info__tag">{{ t(current.category) }}</span>
          <span class="watch-info__ai">
            <UIcon name="i-lucide-sparkles" class="size-3.5" />
            {{ t('含 AI 生成内容') }}
          </span>
        </div>
      </div>
    </section>

    <section v-if="current && isOpenSource" class="watch-source" :class="{ 'is-open': sourceOpen }">
      <button type="button" class="watch-source__head" :aria-expanded="sourceOpen" @click="toggleSource">
        <span class="watch-source__badge">{{ t('开源') }}</span>
        <strong>{{ t('提示词 / 模型') }}</strong>
        <small>{{ t('作者已开源创作过程，可直接做同款') }}</small>
        <UIcon name="i-lucide-chevron-down" class="size-4 watch-source__arrow" />
      </button>
      <div v-if="sourceOpen" class="watch-source__body">
        <p v-if="sourceLoading" class="watch-source__empty">{{ t('加载中…') }}</p>
        <p v-else-if="sourceError" class="watch-source__empty">{{ sourceError }}</p>
        <p v-else-if="!sourceNodes.length" class="watch-source__empty">{{ t('这个作品没有可展示的提示词') }}</p>
        <ul v-else class="watch-source__list">
          <li v-for="node in sourceNodes" :key="node.id">
            <div class="watch-source__meta">
              <strong>{{ node.label || node.kind }}</strong>
              <span v-if="node.model" class="watch-source__model">{{ modelDisplayName(node.model) }}</span>
              <button v-if="node.prompt" type="button" class="watch-source__copy" @click="copyPrompt(node.prompt)">
                <UIcon name="i-lucide-copy" class="size-3.5" />
                {{ t('复制') }}
              </button>
            </div>
            <p v-if="node.prompt" class="watch-source__prompt">{{ node.prompt }}</p>
          </li>
        </ul>
      </div>
    </section>

    <section v-if="rail.length || showRailSkeleton" class="watch-rail" :aria-busy="showRailSkeleton">
      <header class="watch-rail__head">
        <h2>{{ t('精选推荐') }}</h2>
        <USkeleton v-if="showRailSkeleton" class="h-7 w-16 rounded-full" aria-hidden="true" />
        <div v-else class="watch-rail__nav">
          <button type="button" class="watch-rail__arrow" :aria-label="t('上一组')" @click="scrollRail(-1)">
            <UIcon name="i-lucide-chevron-left" class="size-4" />
          </button>
          <button type="button" class="watch-rail__arrow" :aria-label="t('下一组')" @click="scrollRail(1)">
            <UIcon name="i-lucide-chevron-right" class="size-4" />
          </button>
        </div>
      </header>
      <div v-if="showRailSkeleton" class="watch-rail__list" aria-hidden="true" inert>
        <USkeleton v-for="n in 12" :key="n" class="watch-thumb watch-thumb--skeleton" />
      </div>
      <div v-else ref="railRef" class="watch-rail__list">
        <button
          v-for="item in rail"
          :key="item.id"
          type="button"
          class="watch-thumb"
          :class="{ 'is-on': item.id === current?.id }"
          @mousedown.prevent
          @click="openShow(item.id)"
        >
          <img :src="resolveMediaUrl(item.cover_url)" :alt="item.title" loading="lazy">
          <span>{{ item.title }}</span>
        </button>
      </div>
    </section>
    </main>

    <aside v-if="!watchError" class="watch-side">
      <div v-if="showSkeleton" class="watch-side__author" aria-hidden="true">
        <div class="watch-author">
          <USkeleton class="size-10 rounded-full" />
          <USkeleton class="h-4 w-24" />
        </div>
        <USkeleton class="h-7 w-16 rounded-full" />
      </div>
      <div v-else class="watch-side__author">
        <NuxtLink v-if="current?.user_id" :to="localePath(`/author/${current.user_id}`)" class="watch-author">
          <span class="watch-avatar">
            <img v-if="authorAvatar" :src="authorAvatar" alt="">
            <template v-else>{{ authorName.slice(0, 1) }}</template>
          </span>
          <span class="watch-author__text">
            <strong>{{ authorName }}</strong>
            <small v-if="authorFollowers">{{ t('{n} 位粉丝', { n: formatCount(authorFollowers) }) }}</small>
          </span>
        </NuxtLink>
        <ClientOnly>
          <StudioFollowButton
            v-if="canFollowAuthor"
            :author-id="current?.user_id ?? 0"
            :work-id="current?.id ?? 0"
            :name="authorName"
            :following="authorFollowing"
            :followers="authorFollowers"
            size="compact"
            @change="onAuthorFollowChange"
          />
        </ClientOnly>
      </div>
      <div v-if="showSkeleton" class="watch-side__stats" aria-hidden="true">
        <div v-for="n in 3" :key="n"><USkeleton class="h-11 w-10" /></div>
      </div>
      <dl v-else-if="current" class="watch-side__stats">
        <div>
          <dt>{{ t('获赞') }}</dt>
          <dd>{{ formatCount(current.like_count || 0) }}</dd>
        </div>
        <div>
          <dt>{{ t('浏览') }}</dt>
          <dd>{{ formatCount(current.view_count || 0) }}</dd>
        </div>
        <div>
          <dt>{{ t('评论') }}</dt>
          <dd>{{ formatCount(current.comment_count || 0) }}</dd>
        </div>
      </dl>
      <WatchCommentsPanel
        inline
        :work-id="current?.id ?? 0"
        :owner-id="current?.user_id ?? 0"
        @count-change="onCommentCount"
        @report="onReportComment"
      />
    </aside>
    </div>

  <WatchClonePreview :open="clonePreviewOpen" :preview="clonePreview" :loading="clonePreviewLoading" :cloning="cloning" @close="clonePreviewOpen = false" @confirm="confirmClone" />
  <StudioShareModal :open="shareOpen" :work="current ?? null" @close="shareOpen = false" />
  <Teleport to="body">
    <div v-if="reportOpen" class="studio-modal-mask watch-report-mask" @click.self="!reporting && (reportOpen = false)">
      <div class="studio-modal publish-modal watch-report" role="dialog" aria-modal="true" aria-labelledby="report-title">
        <header class="asset-picker__head">
          <div>
            <h2 id="report-title">{{ reportTarget?.type === 'comment' ? t('举报评论') : t('举报作品') }}</h2>
            <p>{{ reportTarget?.type === 'comment' ? t('举报成立后评论会被隐藏，请如实填写') : t('举报成立后作品会被下架，请如实填写') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" :disabled="reporting" @click="reportOpen = false">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>
        <div class="publish-modal__form">
          <label class="publish-field">
            <span>{{ t('原因') }}</span>
            <div class="publish-tags">
              <button
                v-for="r in REPORT_REASONS"
                :key="r"
                type="button"
                :class="{ 'is-on': reportForm.reason === r }"
                @click="reportForm.reason = r"
              >
                {{ t(r) }}
              </button>
            </div>
          </label>
          <label class="publish-field">
            <span>{{ t('补充说明') }}</span>
            <textarea v-model="reportForm.content" rows="3" maxlength="500" :placeholder="t('选填，描述具体问题')" />
          </label>
        </div>
        <footer class="plan-confirm__actions publish-modal__foot">
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="reporting" @click="reportOpen = false">{{ t('取消') }}</button>
          <button type="button" class="plan-btn plan-btn--solid is-danger" :disabled="reporting" @click="submitReport">
            {{ reporting ? t('提交中…') : t('提交举报') }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
  </div>
</template>

<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
@import '~/assets/css/studio.css';
</style>
