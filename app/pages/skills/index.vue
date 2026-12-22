<script lang="ts">
/** 这次打开站点后量到的封面宽高比。再次进入时骨架就是最终高度，图片淡入不再把瀑布流顶开。 */
export const skillCoverRatioMemory = new Map<number, number>()
</script>

<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import { skillVersions } from '~/utils/skill-versions'
import skillApi, { type SkillDraft } from '~/api/skill'
import type { AgentSkill } from '~/components/studio/StudioSkillModal.vue'
import type { Asset, Skill, SkillReviewStatus, Style } from '~/types/creative'
import { formatCount, resolveMediaUrl } from '~/utils/media'
import { skillExampleAssets } from '~/utils/skill-example'

const { t } = useI18n()

/**
 * 技能库：技能广场（GET /skill，匿名可看）/ 我的收藏（?source=favorites，GET /user/skill/favorites）/
 * 我创建的（?source=mine，GET /user/skill）。后两个需要登录；加入、新建、编辑、删除也要登录。
 */
definePageMeta({
  layout: 'studio',
  // 列表页缓存实例：从详情页返回时保留已加载的数据与滚动位置
  keepalive: true,
})

useHead(() => ({ title: t('技能库') }))

const toast = useToast()
const { confirm } = useConfirm()
const route = useRoute()
const router = useRouter()
const { isLoggedIn, requireLogin } = useRequireLogin()
const { user } = useAuth()
const { skillTabs } = useStudioNav()
const { growth, load: loadAppConfig } = useStudioAppConfig()
const sharePct = computed(() => Math.round((growth.value?.skill_author_share ?? 0) * 100))
const publishing = ref<number | null>(null)

type SkillCard = AgentSkill & { id: number, raw: Skill }
type Tab = 'plaza' | 'fav' | 'mine'

function parseSkillTab(source: unknown): Tab {
  const raw = Array.isArray(source) ? source[0] : source
  if (raw === 'favorites' || raw === 'fav')
    return 'fav'
  if (raw === 'mine')
    return 'mine'
  return 'plaza'
}

const activeTab = computed(() => parseSkillTab(route.query.source))

const ALL_TAG = '全部'
const PAGE_SIZE = 24

const selectedSkill = ref<SkillCard | null>(null)
const keyword = ref('')
const activeTag = ref(ALL_TAG)
const { names: baseTags, load: loadCategories } = useContentCategories('skill')
const favoriting = ref<number | null>(null)
const deleting = ref<number | null>(null)
let keywordTimer: number | undefined

/** GET /skill → 卡片模型（字段映射见 API.md skill 表） */
function toCard(item: Skill): SkillCard {
  return {
    id: item.id,
    raw: item,
    title: item.title,
    desc: item.description,
    // 团队共享的行 author_name 可能为空，退回共享者昵称，别显示成官方
    author: item.author_name || item.author_nickname || 'EasyTV',
    uses: formatCount(item.uses),
    stars: formatCount(item.stars),
    tag: item.category,
    cover: resolveMediaUrl(item.cover_url) || '/images/work-cover.svg',
    guide: item.guide || '',
    example: item.example || '',
    prompt: item.prompt,
    videoUrl: item.video_url || '',
    favorited: item.favorited,
    mine: item.user_id > 0 && item.user_id === user.value?.id,
    reviewStatus: skillVersions(item).status,
    versions: item,
    reviewRemark: item.review_remark || '',
    // 同团队成员共享过来的（API.md 10.10）：改 / 删 / 上架后端都会拒绝，只留使用入口
    teamShared: item.team_shared === true,
    sharedAuthor: item.author_nickname || '',
  }
}

/** 「我创建的」卡片上的上架状态角标（API.md 8.3） */
const REVIEW_BADGE: Record<SkillReviewStatus, { label: string, cls: string }> = {
  0: { label: t('私有'), cls: 'is-private' },
  1: { label: t('审核中'), cls: 'is-pending' },
  2: { label: t('已上架'), cls: 'is-published' },
  3: { label: t('已驳回'), cls: 'is-rejected' },
}

function reviewBadge(item: SkillCard) {
  return REVIEW_BADGE[item.reviewStatus ?? 0] ?? REVIEW_BADGE[0]
}

function ownCard(item: SkillCard) {
  return activeTab.value === 'mine' && item.mine && !item.teamShared
}

function canPublish(item: SkillCard) {
  return ownCard(item) && skillVersions(item.raw).canSubmit
}

function canRemove(item: SkillCard) {
  return ownCard(item) && skillVersions(item.raw).canRemove
}

type SkillList = {
  items: SkillCard[]
  page: number
  total: number
  loading: boolean
  loadingMore: boolean
  loaded: boolean
  failed: boolean
}

function emptyList(): SkillList {
  return { items: [], page: 1, total: 0, loading: false, loadingMore: false, loaded: false, failed: false }
}

const lists = reactive<Record<Tab, SkillList>>({
  plaza: emptyList(),
  fav: emptyList(),
  mine: emptyList(),
})
const fetchSeq: Record<Tab, number> = { plaza: 0, fav: 0, mine: 0 }
let pageActive = false

const currentState = computed(() => lists[activeTab.value])
const currentItems = computed(() => currentState.value.items)

/** 我的收藏 / 我创建的：匿名不打接口（需要 UserAuth），由标签链接引导登录 */
function needsAuth(tab: Tab) {
  return tab !== 'plaza'
}

/** 还没成功也还没失败：先出骨架，避免刷新时闪「暂无 Skill」。未登录的收藏 / 我的不打接口，别一直转骨架。换筛选时旧卡片还在，同样换成骨架，不在结果上面叠「加载中」。 */
const tabLoading = computed(() => {
  if (needsAuth(activeTab.value) && !isLoggedIn.value)
    return false
  const state = currentState.value
  if (state.loading && state.items.length > 0)
    return true
  return !state.failed && !state.loaded && state.items.length === 0
})
const tabHasMore = computed(() => currentState.value.loaded && currentItems.value.length < currentState.value.total)

// 只展示后台「内容分类」里的项。不要从当前页技能上补分类，否则未配置的分类会跟着筛选结果出现或消失。
const tags = computed(() => [ALL_TAG, ...baseTags.value])

const emptyTitle = computed(() => {
  if (keyword.value.trim())
    return t('common.shared.noMatch')
  if (activeTab.value === 'fav')
    return t('还没有收藏的 Skill')
  if (activeTab.value === 'mine')
    return t('你还没有自己的 Skill')
  return t('暂无 Skill')
})
const emptyDescription = computed(() => {
  if (keyword.value.trim())
    return t('换个关键词试试')
  if (activeTab.value === 'fav')
    return t('浏览推荐 Skill，收藏后会显示在这里。')
  if (activeTab.value === 'mine')
    return t('把常用的提示词保存成 Skill，提交上架后他人调用就有分成。')
  return t('换个分类或关键词试试。')
})

function notify(title: string, color: 'neutral' | 'error' | 'success' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

function listQuery(tab: Tab, page: number) {
  const q = keyword.value.trim()
  return {
    page,
    page_size: PAGE_SIZE,
    keyword: q || undefined,
    category: activeTag.value !== ALL_TAG ? activeTag.value : undefined,
  }
}

async function gotoSkillTab(tab: Tab) {
  if (activeTab.value === tab)
    return
  const query = { ...route.query }
  if (tab === 'plaza')
    delete query.source
  else
    query.source = tab === 'fav' ? 'favorites' : 'mine'
  await router.replace({ path: route.path, query })
}

function selectTag(tag: string) {
  activeTag.value = tag
}

function failList(state: SkillList, reset: boolean, previousPage: number, message?: string) {
  state.page = reset ? previousPage : Math.max(1, state.page - 1)
  state.failed = state.items.length === 0
  // 缓存页面或旧实例的迟到错误不能盖在当前列表上。
  if (pageActive && state === currentState.value)
    notify(message || t('Skill 加载失败'), 'error')
}

async function loadList(tab: Tab, reset: boolean) {
  const state = lists[tab]
  if (needsAuth(tab) && !isLoggedIn.value)
    return
  const previousPage = state.page
  if (reset) {
    state.page = 1
    state.loading = true
    state.loadingMore = false
    state.failed = false
  }
  else {
    state.loadingMore = true
  }
  const seq = ++fetchSeq[tab]
  try {
    const query = listQuery(tab, state.page)
    const res = tab === 'plaza'
      ? await skillApi.list(query)
      : tab === 'fav'
        ? await skillApi.favorites(query)
        : await skillApi.mine(query)
    if (seq !== fetchSeq[tab])
      return
    if (!res?.success || !res.data) {
      failList(state, reset, previousPage, res?.message)
      return
    }
    const cards = (res.data.items ?? []).map(toCard)
    if (reset) {
      state.items = cards
    }
    else {
      const seen = new Set(state.items.map(item => item.id))
      state.items = [...state.items, ...cards.filter(item => !seen.has(item.id))]
    }
    state.total = !reset && !cards.length ? state.items.length : res.data.total
    state.loaded = true
    state.failed = false
  }
  catch {
    if (seq !== fetchSeq[tab])
      return
    failList(state, reset, previousPage)
  }
  finally {
    if (seq === fetchSeq[tab]) {
      state.loading = false
      state.loadingMore = false
    }
  }
}

async function loadMoreCurrent() {
  const tab = activeTab.value
  const state = lists[tab]
  if (!state.loaded || state.loading || state.loadingMore || state.items.length >= state.total)
    return
  state.page += 1
  await loadList(tab, false)
}

watch(activeTab, (tab) => {
  if (needsAuth(tab) && !isLoggedIn.value) {
    requireLogin(route.fullPath)
    return
  }
  if (!lists[tab].loaded)
    void loadList(tab, true)
})

watch(isLoggedIn, (ok) => {
  if (ok && !lists[activeTab.value].loaded)
    void loadList(activeTab.value, true)
})

watch(activeTag, () => {
  lists.plaza.loaded = false
  lists.fav.loaded = false
  lists.mine.loaded = false
  void loadList(activeTab.value, true)
})

/** 搜索词变了：只重拉当前标签，其他标签切过去时再拉 */
watch(keyword, () => {
  window.clearTimeout(keywordTimer)
  keywordTimer = window.setTimeout(() => {
    lists.plaza.loaded = false
    lists.fav.loaded = false
    lists.mine.loaded = false
    void loadList(activeTab.value, true)
  }, 320)
})

// ---- 收藏 / 取消收藏（POST /user/skill/:id/favorite，切换） ----
function patchCard(items: SkillCard[], id: number, favorited: boolean, stars: number) {
  const item = items.find(s => s.id === id)
  if (!item)
    return null
  item.favorited = favorited
  item.stars = formatCount(stars)
  item.raw.favorited = favorited
  item.raw.stars = stars
  return item
}

function onFavorite(id: number, favorited: boolean, stars: number) {
  const fromPlaza = patchCard(lists.plaza.items, id, favorited, stars)
  const fromMine = patchCard(lists.mine.items, id, favorited, stars)
  if (selectedSkill.value?.id === id) {
    selectedSkill.value.favorited = favorited
    selectedSkill.value.stars = formatCount(stars)
  }
  if (!favorited) {
    const before = lists.fav.items.length
    lists.fav.items = lists.fav.items.filter(s => s.id !== id)
    if (lists.fav.loaded && lists.fav.items.length < before)
      lists.fav.total = Math.max(0, lists.fav.total - 1)
    return
  }
  patchCard(lists.fav.items, id, favorited, stars)
  if (lists.fav.items.some(s => s.id === id))
    return
  const src = fromPlaza || fromMine
  if (!src)
    return
  lists.fav.items = [src, ...lists.fav.items]
  if (lists.fav.loaded)
    lists.fav.total += 1
}

async function toggleLibrary(item: SkillCard) {
  if (favoriting.value || !requireLogin())
    return
  favoriting.value = item.id
  try {
    const res = await skillApi.favorite(item.id)
    if (!res?.success || !res.data) {
      notify(res?.message || t('操作失败'), 'error')
      return
    }
    onFavorite(item.id, res.data.favorited, res.data.stars)
    notify(res.data.favorited ? t('skill.library.added') : t('skill.library.removed'), 'success')
  }
  catch {
    notify(t('操作失败'), 'error')
  }
  finally {
    favoriting.value = null
  }
}

// ---- 我创建的：新建 / 编辑 / 删除 ----
const editorOpen = ref(false)
const editing = ref<Skill | null>(null)
const editorPreset = ref<SkillDraft | null>(null)
const createMenuOpen = ref(false)
const distillOpen = ref(false)
const importOpen = ref(false)
const createWrap = ref<HTMLElement | null>(null)

async function openSkill(item: SkillCard) {
  // 广场只有线上内容。作者先取草稿，避免把线上版本覆盖回最新草稿。
  if (item.mine && activeTab.value !== 'mine' && !item.teamShared) {
    const mine = await skillApi.mineDetail(item.id).catch(() => null)
    selectedSkill.value = mine?.success && mine.data ? toCard(mine.data) : { ...item, mine: false }
    return
  }
  selectedSkill.value = item
}

function toggleCreateMenu() {
  if (!requireLogin())
    return
  createMenuOpen.value = !createMenuOpen.value
}

function openCreate() {
  if (!requireLogin())
    return
  createMenuOpen.value = false
  editing.value = null
  editorPreset.value = null
  editorOpen.value = true
}

function openDistill() {
  if (!requireLogin())
    return
  createMenuOpen.value = false
  distillOpen.value = true
}

function openImport() {
  if (!requireLogin())
    return
  createMenuOpen.value = false
  importOpen.value = true
}

function applyDraft(draft: SkillDraft) {
  editing.value = null
  editorPreset.value = draft
  editorOpen.value = true
}

function closeEditor() {
  editorOpen.value = false
  editorPreset.value = null
}

onClickOutside(createWrap, () => {
  createMenuOpen.value = false
})

type SkillDock = {
  offerSkill: (skill: {
    id: number
    title: string
    slug: string
    cover: string
    description: string
    category: string
    hasGuide: boolean
    prompt?: string
    example?: string
    exampleAssets?: Array<{ id?: number, asset_id?: number, url: string, name: string }>
  }) => void
  foldDock: () => void
  addAssetAttachments: (assets: Asset[]) => void
  applyStyle: (style: { id?: number, name?: string, prompt?: string, cover_url?: string } | null) => void
  activeStyleId?: number
  activeStyleName?: string
}

const pageEl = ref<HTMLElement | null>(null)
const entryChat = ref<SkillDock | null>(null)
const styleOpen = ref(false)
const styleEditOpen = ref(false)
const styleEditTarget = ref<Style | null>(null)
const styleMineVersion = ref(0)
const pickerOpen = ref(false)
let dockScroller: HTMLElement | null = null

function hasCover(item: SkillCard) {
  return Boolean(item.raw.cover_url)
}

function hasVideo(item: SkillCard) {
  return Boolean(item.raw.video_url || item.videoUrl)
}

const skillColCount = ref(4)
/** 已经写进布局的宽高比。图片揭开之后不再改，避免看着的卡片突然长高。 */
const coverRatios = reactive<Record<number, number>>({})
for (const [id, ratio] of skillCoverRatioMemory)
  coverRatios[id] = ratio
/** 封面已经可以给用户看。没好之前盖着骨架。 */
const coverReady = reactive<Record<number, boolean>>({})
/** 本地缓存里的图几乎立刻就好，不要再做一次淡入。 */
const coverInstant = reactive<Record<number, boolean>>({})
const coverBroken = reactive<Record<number, boolean>>({})
const previewingId = ref<number | null>(null)
let masonryObserver: ResizeObserver | null = null
const coverEl = new Map<number, HTMLImageElement>()
const coverMountAt = new Map<number, number>()
const coverSettling = new Set<number>()

/** 接口没有宽高。还没量到之前用稳定的占位比例，让瀑布流先占住位置。 */
const PLACEHOLDER_RATIOS = [16 / 9, 4 / 3, 1, 3 / 4, 16 / 9, 4 / 3] as const

function placeholderRatio(id: number) {
  return PLACEHOLDER_RATIOS[Math.abs(id) % PLACEHOLDER_RATIOS.length]!
}

function clampRatio(ratio: number) {
  if (!Number.isFinite(ratio) || ratio <= 0)
    return 0
  return Math.min(2.4, Math.max(0.56, Math.round(ratio * 1000) / 1000))
}

function sameRatio(a: number, b: number) {
  return Math.abs(a - b) < 0.03
}

function syncSkillCols() {
  const w = pageEl.value?.clientWidth || (import.meta.client ? window.innerWidth : 1280)
  skillColCount.value = w <= 560 ? 1 : w <= 800 ? 2 : w <= 1100 ? 3 : 4
}

function layoutRatio(item: SkillCard) {
  if (!hasCover(item) && !hasVideo(item))
    return 4 / 3
  return coverRatios[item.id] || placeholderRatio(item.id)
}

function coverStyle(item: SkillCard) {
  if (coverBroken[item.id] || (!hasCover(item) && !hasVideo(item)))
    return undefined
  return { '--cover-ratio': String(layoutRatio(item)) }
}

function isCoverReady(item: SkillCard) {
  if (coverBroken[item.id] || (!hasCover(item) && !hasVideo(item)))
    return true
  return coverReady[item.id] === true
}

function showCoverFallback(item: SkillCard) {
  const photo = hasCover(item) && !coverBroken[item.id]
  const videoUp = hasVideo(item) && (previewingId.value === item.id || !photo)
  return !photo && !videoUp
}

/**
 * 记下真实比例，并立刻用到布局上。
 * 占位比例和成片差一截时，锁住不改会让这一列又矮又空，旁边却堆满卡片。
 * 返回 true 表示这次改了占位。
 */
function learnRatio(id: number, raw: number) {
  const ratio = clampRatio(raw)
  if (!ratio)
    return false
  skillCoverRatioMemory.set(id, ratio)
  const shown = coverRatios[id] || placeholderRatio(id)
  if (sameRatio(shown, ratio))
    return false
  coverRatios[id] = ratio
  return true
}

function mediaBoxRatio(el: HTMLImageElement | HTMLVideoElement) {
  const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth
  const h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight
  if (w <= 0 || h <= 0)
    return 0
  return w / h
}

async function settleCover(id: number, el: HTMLImageElement | HTMLVideoElement) {
  if (coverReady[id] || coverSettling.has(id))
    return
  coverSettling.add(id)
  try {
    if (el instanceof HTMLImageElement && !el.complete && typeof el.decode === 'function') {
      // 解码卡住时也要揭开，不然这一格会一直是空白。
      await Promise.race([
        el.decode().catch(() => undefined),
        new Promise(resolve => window.setTimeout(resolve, 1500)),
      ])
    }
  }
  finally {
    coverSettling.delete(id)
  }
  const current = coverEl.get(id)
  if (!el.isConnected || (current && current !== el)) {
    if (current && current !== el && current.isConnected)
      void settleCover(id, current)
    return
  }
  const shifted = learnRatio(id, mediaBoxRatio(el))
  const elapsed = coverMountAt.has(id) ? performance.now() - coverMountAt.get(id)! : 400
  // 高度没变、而且图本来就在缓存里：直接显示，不再闪一层骨架。
  if (!shifted && elapsed < 120)
    coverInstant[id] = true
  coverReady[id] = true
}

function bindCover(id: number, el: unknown) {
  if (!(el instanceof HTMLImageElement)) {
    if (el == null)
      coverEl.delete(id)
    return
  }
  coverEl.set(id, el)
  if (!coverMountAt.has(id))
    coverMountAt.set(id, performance.now())
  // 列重排会换一个 img 节点。缓存图不会再触发 load，这里要补一次揭开。
  if (el.complete && el.naturalWidth > 0)
    void settleCover(id, el)
}

function onCoverLoad(id: number, event: Event) {
  const el = event.target
  if (el instanceof HTMLImageElement)
    void settleCover(id, el)
}

function onCoverError(id: number) {
  coverBroken[id] = true
  coverInstant[id] = true
  coverReady[id] = true
}

function onVideoReady(item: SkillCard, event: Event) {
  showVideoFrame(event)
  if (hasCover(item))
    return
  const el = event.target
  if (el instanceof HTMLVideoElement)
    void settleCover(item.id, el)
}

function distributeColumns<T>(items: readonly T[], ratioOf: (item: T) => number) {
  const n = Math.max(1, skillColCount.value)
  const cols = Array.from({ length: n }, () => ({ height: 0, items: [] as T[] }))
  for (const item of items) {
    const col = cols.reduce((a, b) => b.height < a.height ? b : a)
    col.items.push(item)
    col.height += 1 / ratioOf(item)
  }
  return cols.map(col => col.items)
}

/** 按当前真实比例重排。占位比例一锁死，短列下面会空出一大块。 */
const skillColumns = computed(() => distributeColumns(currentItems.value, layoutRatio))

/** 骨架也按列填，比例混排，避免网格把竖块撑出一行空白。 */
const SKEL_RATIOS = [3 / 4, 16 / 9, 1, 4 / 3, 9 / 16, 16 / 9, 4 / 3, 1, 3 / 4, 16 / 9, 1, 4 / 3]
const skillSkeletonColumns = computed(() => distributeColumns(SKEL_RATIOS, ratio => ratio))

function skillVideoSrc(item: SkillCard) {
  return resolveMediaUrl(item.raw.video_url || item.videoUrl || '')
}

/** 没封面时把视频停在开头附近，列表才能看到第一帧 */
function showVideoFrame(event: Event) {
  const video = event.target as HTMLVideoElement | null
  if (!video || video.poster || video.currentTime > 0)
    return
  try {
    video.currentTime = 0.1
  }
  catch {}
}

function playPreview(item: SkillCard) {
  if (hasVideo(item))
    previewingId.value = item.id
}

function stopPreview(event: Event) {
  const video = (event.currentTarget as HTMLElement | null)?.querySelector('video')
  previewingId.value = null
  if (!video)
    return
  video.pause()
}

function trySkill(item: SkillCard) {
  entryChat.value?.offerSkill({
    id: item.id,
    title: item.title,
    slug: item.raw.slug || `/skill/${item.id}`,
    cover: item.raw.cover_url ? item.cover : '',
    description: item.desc || '',
    category: item.tag || '',
    hasGuide: Boolean(item.guide || item.raw.output_format),
    prompt: item.prompt,
    example: item.raw.example || '',
    exampleAssets: skillExampleAssets(item.raw.example_assets),
  })
}

function onDockScroll() {
  entryChat.value?.foldDock()
}

function unbindDockScroll() {
  dockScroller?.removeEventListener('scroll', onDockScroll)
  dockScroller = null
}

function bindDockScroll() {
  const next = pageEl.value?.closest('.studio-content')
  if (!(next instanceof HTMLElement) || next === dockScroller)
    return
  unbindDockScroll()
  dockScroller = next
  dockScroller.addEventListener('scroll', onDockScroll, { passive: true })
}

function openAssets() {
  if (!requireLogin())
    return
  pickerOpen.value = true
}

function onStylePick(style: Style) {
  entryChat.value?.applyStyle({ id: style.id, name: style.name, prompt: style.prompt || style.name, cover_url: style.cover_url })
}

function onStyleCreate() {
  styleEditTarget.value = null
  styleEditOpen.value = true
}

function onStyleEdit(style: Style) {
  styleEditTarget.value = style
  styleEditOpen.value = true
}

function onStyleSaved() {
  styleMineVersion.value++
  styleEditOpen.value = false
}

function onAssetPicked(assets: Asset[]) {
  pickerOpen.value = false
  if (!assets?.length)
    return
  entryChat.value?.addAssetAttachments(assets)
}

function openEdit(id: number) {
  const item = selectedSkill.value?.id === id ? selectedSkill.value : lists.mine.items.find(s => s.id === id)
  // 共享来的技能只读，入口已隐藏，这里兜一层防止 URL / 弹窗路径漏进来
  if (!item || !item.mine || item.teamShared)
    return
  if (!skillVersions(item.raw).canEdit) {
    notify(t('studio.skillEditor.locked'), 'error')
    return
  }
  editing.value = item.raw
  selectedSkill.value = null
  editorOpen.value = true
}

async function onSaved() {
  lists.mine.loaded = false
  await gotoSkillTab('mine')
  await loadList('mine', true)
}

/** 弹窗里提交上架 / 撤回后：先本地同步状态，再刷新「我创建的」（拿 submitted_at / remark） */
async function publishMine(item: SkillCard) {
  if (!canPublish(item) || publishing.value)
    return
  if (!item.raw.cover_url) {
    notify(t('studio.skillEditor.uploadBeforeListing'), 'error')
    openEdit(item.id)
    return
  }
  if (!(await confirm({
    title: t('提交上架'),
    message: t('上架后所有人都能使用这个 Skill，他人调用时你按 {rate}% 分成，审核通过后自动上架。', { rate: sharePct.value }),
    confirmText: t('提交上架'),
  })))
    return
  publishing.value = item.id
  try {
    const res = await skillApi.submit(item.id)
    if (!res?.success) {
      notify(res?.message || t('操作失败'), 'error')
      return
    }
    notify(t('已提交审核，通过后自动上架'), 'success')
    await onReviewed(item.id)
  }
  catch {
    notify(t('操作失败'), 'error')
  }
  finally {
    publishing.value = null
  }
}

async function onReviewed(id: number) {
  if (selectedSkill.value?.id === id)
    selectedSkill.value = null
  // 送审、撤回只改变某个版本，广场不可用草稿替换。重新按各列表的读取权限取数。
  lists.plaza.loaded = lists.fav.loaded = lists.mine.loaded = false
  if (isLoggedIn.value)
    await loadList(activeTab.value, true)
}

async function removeMine(item: SkillCard) {
  if (!canRemove(item) || deleting.value)
    return
  const ok = await confirm({
    title: t('删除'),
    message: t('删除 Skill「{name}」？', { name: item.title }),
    confirmText: t('删除'),
    danger: true,
  })
  if (!ok || deleting.value || !canRemove(item))
    return
  deleting.value = item.id
  try {
    const res = await skillApi.remove(item.id)
    if (!res?.success) {
      notify(res?.message || t('删除失败'), 'error')
      return
    }
    const inFav = lists.fav.items.some(s => s.id === item.id)
    lists.mine.items = lists.mine.items.filter(s => s.id !== item.id)
    lists.fav.items = lists.fav.items.filter(s => s.id !== item.id)
    lists.plaza.items = lists.plaza.items.filter(s => s.id !== item.id)
    if (lists.mine.loaded)
      lists.mine.total = Math.max(0, lists.mine.total - 1)
    if (inFav && lists.fav.loaded)
      lists.fav.total = Math.max(0, lists.fav.total - 1)
    notify(t('Skill 已删除'), 'success')
  }
  catch {
    notify(t('删除失败'), 'error')
  }
  finally {
    deleting.value = null
  }
}

/** 榜单等页面通过 /skills?skill=:id 直接打开 Skill 详情 */
async function openSkillFromQuery() {
  const sid = Number(route.query.skill) || 0
  if (!sid)
    return
  const found = lists.plaza.items.find(s => s.id === sid)
  if (found) {
    openSkill(found)
    return
  }
  try {
    const mine = isLoggedIn.value ? await skillApi.mineDetail(sid).catch(() => null) : null
    const res = mine?.success && mine.data ? mine : await skillApi.get(sid)
    if (res?.success && res.data)
      selectedSkill.value = toCard(res.data)
    else
      notify(t('Skill 加载失败'), 'error')
  }
  catch {
    notify(t('Skill 加载失败'), 'error')
  }
}

void loadCategories()
void loadAppConfig()

onMounted(() => {
  pageActive = true
  // 列表是实例内状态，SSR 的请求结果不会复用，错误提示却会随 Nuxt 状态传到客户端。
  void loadList(activeTab.value, true)
  if (needsAuth(activeTab.value) && !isLoggedIn.value)
    requireLogin(route.fullPath)
  void openSkillFromQuery()
  bindDockScroll()
  syncSkillCols()
  masonryObserver = new ResizeObserver(syncSkillCols)
  if (pageEl.value)
    masonryObserver.observe(pageEl.value)
})

onActivated(() => {
  pageActive = true
  bindDockScroll()
  syncSkillCols()
})

onDeactivated(() => {
  pageActive = false
  unbindDockScroll()
})

watch(() => route.query.skill, () => {
  void openSkillFromQuery()
})

onBeforeUnmount(() => {
  pageActive = false
  window.clearTimeout(keywordTimer)
  masonryObserver?.disconnect()
  unbindDockScroll()
})
</script>

<template>
  <section ref="pageEl" class="skill-lib projects-page">
    <div class="show-page__inner">
      <div class="projects-stick">
        <header class="projects-toolbar">
          <div class="projects-toolbar__left">
            <h1 class="sr-only">{{ t('技能库') }}</h1>
            <StudioSectionTabs :items="skillTabs" :label="t('技能库')" />
          </div>
          <div class="projects-toolbar__right">
            <label class="projects-search">
              <UIcon name="i-lucide-search" class="size-4" />
              <input v-model="keyword" type="search" autocomplete="off" :placeholder="t('搜索 Skill')">
            </label>
            <div ref="createWrap" class="skill-create" :class="{ 'is-open': createMenuOpen }">
              <button type="button" class="projects-tool-btn projects-tool-btn--ink" :class="{ 'is-on': createMenuOpen }" :aria-expanded="createMenuOpen" :aria-haspopup="true" @click="toggleCreateMenu">
                <UIcon name="i-lucide-plus" class="size-4" />
                {{ t('新建 Skill') }}
              </button>
              <div v-if="createMenuOpen" class="skill-create__menu" role="menu" :aria-label="t('studio.skillCreate.menuAria')">
                <button type="button" role="menuitem" @click="openDistill">
                  <span class="skill-create__icon"><UIcon name="i-lucide-clapperboard" class="size-4" /></span>
                  <span>
                    <strong>{{ t('studio.skillCreate.distillTitle') }}</strong>
                    <small>{{ t('studio.skillCreate.distillDesc') }}</small>
                  </span>
                </button>
                <button type="button" role="menuitem" @click="openImport">
                  <span class="skill-create__icon"><UIcon name="i-lucide-folder-up" class="size-4" /></span>
                  <span>
                    <strong>{{ t('studio.skillCreate.importTitle') }}</strong>
                    <small>{{ t('studio.skillCreate.importDesc') }}</small>
                  </span>
                </button>
                <button type="button" role="menuitem" @click="openCreate">
                  <span class="skill-create__icon"><UIcon name="i-lucide-pen-line" class="size-4" /></span>
                  <span>
                    <strong>{{ t('studio.skillCreate.manualTitle') }}</strong>
                    <small>{{ t('studio.skillCreate.manualDesc') }}</small>
                  </span>
                </button>
              </div>
            </div>
          </div>
        </header>
        <div class="projects-toolbar projects-toolbar--filters">
          <div class="show-tags show-tags--scroll" role="group" :aria-label="t('技能分类')">
            <button
              v-for="tag in tags"
              :key="tag"
              type="button"
              :class="{ 'is-on': activeTag === tag }"
              :aria-pressed="activeTag === tag"
              @click="selectTag(tag)"
            >
              {{ t(tag) }}
            </button>
          </div>
          <span class="skill-lib__count" :class="{ invisible: !currentState.loaded }">{{ t('{n} 个', { n: currentState.total }) }}</span>
        </div>
      </div>

    <div class="skill-lib__body">
      <div class="skill-lib__main">

        <StudioPaging
          grid-class="skill-lib__masonry"
          :loading="tabLoading"
          :error="currentState.failed"
          :loading-more="currentState.loadingMore"
          :has-more="tabHasMore"
          :count="currentItems.length"
          :empty-title="emptyTitle"
          :empty-description="emptyDescription"
          :load-more="loadMoreCurrent"
        >
          <template #skeleton>
            <div v-for="(col, ci) in skillSkeletonColumns" :key="ci" class="skill-lib__col">
              <article
                v-for="(ratio, n) in col"
                :key="n"
                class="skill-lib-card skill-lib-card--skeleton"
                :style="{ '--skel-ratio': String(ratio) }"
                aria-hidden="true"
              >
                <USkeleton class="skill-lib-card__skel" />
              </article>
            </div>
          </template>
          <div class="skill-lib__masonry">
            <div v-for="(col, ci) in skillColumns" :key="ci" class="skill-lib__col">
            <article
              v-for="item in col"
              :key="item.id"
              class="skill-lib-card"
              role="button"
              tabindex="0"
              :aria-busy="isCoverReady(item) ? undefined : true"
              @click="openSkill(item)"
              @keydown.enter="openSkill(item)"
              @mouseenter="playPreview(item)"
              @mouseleave="stopPreview"
            >
              <div
                class="skill-lib-card__cover"
                :class="{
                  'has-photo': hasCover(item) && !coverBroken[item.id],
                  'is-plain': (!hasCover(item) || coverBroken[item.id]) && !hasVideo(item),
                  'is-ready': isCoverReady(item),
                  'is-instant': coverInstant[item.id],
                }"
                :style="coverStyle(item)"
              >
                <span
                  v-if="(hasCover(item) || hasVideo(item)) && !coverInstant[item.id] && !coverBroken[item.id]"
                  class="skill-lib-card__bone"
                  :class="{ 'is-gone': isCoverReady(item) }"
                  aria-hidden="true"
                />
                <img
                  v-if="hasCover(item) && !coverBroken[item.id]"
                  :ref="(el) => bindCover(item.id, el)"
                  :src="item.cover"
                  :alt="item.title"
                  loading="lazy"
                  decoding="async"
                  @load="onCoverLoad(item.id, $event)"
                  @error="onCoverError(item.id)"
                >
                <video
                  v-if="hasVideo(item) && (previewingId === item.id || !hasCover(item) || coverBroken[item.id])"
                  :src="skillVideoSrc(item)"
                  :poster="hasCover(item) && !coverBroken[item.id] ? item.cover : undefined"
                  muted
                  loop
                  playsinline
                  :preload="previewingId === item.id ? 'auto' : 'metadata'"
                  :autoplay="previewingId === item.id"
                  @loadeddata="onVideoReady(item, $event)"
                />
                <UIcon v-if="showCoverFallback(item)" name="i-lucide-clapperboard" class="size-7" />
                <em v-if="item.teamShared" class="skill-review-badge is-team">{{ t('团队共享 · {name}', { name: item.sharedAuthor || t('团队成员') }) }}</em>
                <em
                  v-else-if="activeTab === 'mine' && item.mine"
                  class="skill-review-badge"
                  :class="reviewBadge(item).cls"
                  :title="item.reviewStatus === 3 && item.reviewRemark ? item.reviewRemark : undefined"
                >{{ reviewBadge(item).label }}</em>
                <div v-if="ownCard(item) && skillVersions(item.raw).canEdit" class="skill-lib-card__tools">
                  <button type="button" class="skill-lib-card__star" :aria-label="t('编辑')" @click.stop="openEdit(item.id)">
                    <UIcon name="i-lucide-pencil" class="size-4" />
                  </button>
                  <button v-if="canRemove(item)" type="button" class="skill-lib-card__star is-danger" :disabled="deleting === item.id" :aria-label="deleting === item.id ? t('删除中…') : t('删除')" @click.stop="removeMine(item)">
                    <UIcon :name="deleting === item.id ? 'i-lucide-loader-circle' : 'i-lucide-trash-2'" class="size-4" :class="{ 'animate-spin': deleting === item.id }" />
                  </button>
                </div>
                <button
                  v-else-if="activeTab !== 'mine' || !item.mine || item.teamShared"
                  type="button"
                  class="skill-lib-card__star"
                  :class="{ 'is-on': item.favorited }"
                  :disabled="favoriting === item.id"
                  :aria-label="item.favorited ? t('skill.library.leave') : t('skill.library.add')"
                  @click.stop="toggleLibrary(item)"
                >
                  <UIcon :name="favoriting === item.id ? 'i-lucide-loader-circle' : 'i-lucide-star'" class="size-4" :class="{ 'animate-spin': favoriting === item.id }" />
                </button>
                <div class="skill-lib-card__shade">
                  <div class="skill-lib-card__copy">
                    <h3>{{ item.title }}</h3>
                    <p v-if="item.desc || item.prompt" class="skill-lib-card__desc">{{ item.desc || item.prompt }}</p>
                  </div>
                  <div class="skill-lib-card__btns">
                    <button
                      v-if="canPublish(item)"
                      type="button"
                      class="skill-lib-card__try is-plaza"
                      :disabled="publishing === item.id"
                      @click.stop="publishMine(item)"
                    >
                      {{ publishing === item.id ? t('studio.skillEditor.submittingPlaza') : t('studio.skillEditor.publishToPlaza') }}
                    </button>
                    <button type="button" class="skill-lib-card__try" @click.stop="trySkill(item)">
                      {{ t('skill.entry.tryIt') }}
                    </button>
                  </div>
                </div>
              </div>
            </article>
            </div>
          </div>
        </StudioPaging>
      </div>
    </div>
    </div>

    <StudioSkillModal :skill="selectedSkill" @close="selectedSkill = null" @favorite="onFavorite" @edit="openEdit" @review="onReviewed" @try="selectedSkill && trySkill(selectedSkill)" />
    <StudioSkillEditor :open="editorOpen" :skill="editing" :preset="editorPreset" @close="closeEditor" @saved="onSaved" />
    <StudioSkillDistillModal :open="distillOpen" @close="distillOpen = false" @ready="applyDraft" />
    <StudioSkillImportModal :open="importOpen" @close="importOpen = false" @ready="applyDraft" />
    <div class="skill-dock">
      <CanvasChat
        ref="entryChat"
        entry
        skill-dock
        :canvas-id="0"
        @open-style="styleOpen = true"
        @pick-asset="openAssets"
        @create-skill="openCreate"
      />
    </div>
    <ClientOnly>
      <CanvasAssetPicker
        :open="pickerOpen"
        :title="t('从资产库选择')"
        @close="pickerOpen = false"
        @pick="onAssetPicked"
      />
      <CanvasStyleLibrary
        v-if="styleOpen"
        :open="styleOpen"
        :value="entryChat?.activeStyleId || 0"
        :selected-name="entryChat?.activeStyleName || ''"
        :locked="styleEditOpen"
        :mine-version="styleMineVersion"
        @close="styleOpen = false"
        @pick="onStylePick"
        @clear="entryChat?.applyStyle(null)"
        @create="onStyleCreate"
        @edit="onStyleEdit"
      />
      <CanvasStyleEditModal
        v-if="styleEditOpen"
        :open="styleEditOpen"
        :editing="styleEditTarget"
        @close="styleEditOpen = false"
        @saved="onStyleSaved"
      />
    </ClientOnly>
  </section>
</template>

<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
@import '~/assets/css/studio-parts/canvas.css';
@import '~/assets/css/studio-parts/features.css';
</style>
