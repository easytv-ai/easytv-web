<script setup lang="ts">
import styleApi from '~/api/style'
import type { GenerationModel, Style } from '~/types/creative'
import { styleStatusLabel } from '~/utils/canvas-style-extract'
import { shortModelName } from '~/utils/model-name'
import { STYLE_CATEGORIES, styleMatchesModel } from '~/utils/style-library'

const { t } = useI18n()
const { isLoggedIn, requireLogin } = useRequireLogin()
const { confirm } = useConfirm()
const toast = useToast()
const { ensure, displayName } = useModelDisplayName()
const generationModels = useState<import('~/types/creative').GenerationModel[]>('generation-models', () => [])

const props = defineProps<{
  open: boolean
  /** 当前节点已套用的风格 id，0 / undefined 表示没选 */
  value?: number
  /** 还没有 id 时，用名字对上已选风格（对话栏旧数据） */
  selectedName?: string
  /** 当前节点的图片模型。打开时用来预选模型筛选，空表示不限 */
  model?: string
  /** 节点类型：只列 kinds 为空或包含该类型的风格 */
  kind?: 'image' | 'video'
  /** 当前节点的图（「从当前图定风格」的来源）；没有则该按钮置灰 */
  sourceImage?: { url: string, assetId?: number } | null
  /** 「从当前图定风格」进行中（工作区在跑文本任务） */
  extracting?: boolean
  /** 上层还叠着编辑弹窗：忽略 Esc 与蒙层点击 */
  locked?: boolean
  /** 工作区保存 / 编辑我的风格后递增，触发重拉「我的」 */
  mineVersion?: number
}>()

const emit = defineEmits<{
  close: []
  pick: [style: Style]
  clear: []
  /** 「我的」页签：新建 / 编辑 / 从当前图定风格，弹窗由工作区托管 */
  create: []
  edit: [style: Style]
  extract: []
}>()

/** 一次拉全（风格库量级几十条），关键词与分类在本地筛 */
const PAGE_SIZE = 200
/** 我的风格每人上限 100 条（API.md 34.5），一页拉完 */
const MINE_PAGE_SIZE = 100
const ALL = 'all'
const FAV = 'fav'
const MINE = 'mine'
const RECENT = 'recent'

const keyword = ref('')
const shelf = ref(ALL)
const scene = ref('')
const modelId = ref('')
const modelMenu = ref(false)
const modelQuery = ref('')
const list = ref<Style[]>([])
const loading = ref(false)
const failed = ref(false)
const mine = ref<Style[]>([])
const mineLoading = ref(false)
const mineFailed = ref(false)
const recent = ref<Style[]>([])
const recentLoading = ref(false)
const recentFailed = ref(false)
const fav = ref<Style[]>([])
const favLoading = ref(false)
const favFailed = ref(false)
/** 正在投稿 / 撤回 / 删除的那条 */
const busyId = ref(0)
let seq = 0
let mineSeq = 0
let recentSeq = 0
let favSeq = 0

const tabs = computed(() => [
  { id: ALL, label: t('canvas.styleLibrary.allStyles') },
  { id: FAV, label: t('canvas.shared.myFavorites') },
  { id: RECENT, label: t('canvas.styleLibrary.recent') },
  { id: MINE, label: t('canvas.styleLibrary.myStyles') },
])

const imageModels = computed(() => generationModels.value.filter(item => item.type === 'image'))

const modelChoices = computed(() => {
  const q = modelQuery.value.trim().toLowerCase()
  return imageModels.value.filter((item) => {
    if (!q)
      return true
    const name = shortModelName(item).toLowerCase()
    return name.includes(q) || item.model.toLowerCase().includes(q) || String(item.label || '').toLowerCase().includes(q)
  })
})

const modelLabel = computed(() => modelId.value ? displayName(modelId.value) : t('canvas.styleLibrary.allModels'))
const currentModel = computed(() => imageModels.value.find(item => item.model === modelId.value) || null)

function closeModelMenu() {
  modelMenu.value = false
}

const onMine = computed(() => shelf.value === MINE)
const onRecent = computed(() => shelf.value === RECENT)
const onFav = computed(() => shelf.value === FAV)

function matches(item: Style, q: string) {
  return item.name.toLowerCase().includes(q)
    || item.prompt.toLowerCase().includes(q)
    || item.tags.some(tag => tag.toLowerCase().includes(q))
    || (item.author || '').toLowerCase().includes(q)
}

const items = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  let out = onMine.value ? mine.value : onRecent.value ? recent.value : onFav.value ? fav.value : list.value
  if (shelf.value === ALL && scene.value)
    out = out.filter(item => item.category === scene.value)
  out = out.filter(item => styleMatchesModel(item.models, modelId.value))
  if (!q)
    return out
  return out.filter(item => matches(item, q))
})

function isPicked(item: Style) {
  if (props.value)
    return item.id === props.value
  const name = props.selectedName?.trim()
  return !!name && item.name === name
}

const current = computed(() =>
  list.value.find(isPicked)
  || mine.value.find(isPicked)
  || recent.value.find(isPicked)
  || fav.value.find(isPicked)
  || null,
)

const showLoading = computed(() => {
  if (onMine.value)
    return mineLoading.value && !mine.value.length
  if (onRecent.value)
    return recentLoading.value && !recent.value.length
  if (onFav.value)
    return favLoading.value && !fav.value.length
  return loading.value && !list.value.length
})

const emptyTitle = computed(() => {
  if (onMine.value) {
    if (!isLoggedIn.value)
      return t('登录后管理我的风格')
    if (mineFailed.value)
      return t('我的风格加载失败')
    if (keyword.value.trim() || modelId.value)
      return t('没有匹配的风格')
    return t('还没有自定义风格')
  }
  if (onRecent.value) {
    if (!isLoggedIn.value)
      return t('canvas.styleLibrary.loginForRecent')
    if (recentFailed.value)
      return t('canvas.styleLibrary.recentLoadFail')
    if (keyword.value.trim() || modelId.value)
      return t('没有匹配的风格')
    return t('canvas.styleLibrary.recentEmpty')
  }
  if (onFav.value) {
    if (!isLoggedIn.value)
      return t('canvas.styleLibrary.loginForFavorites')
    if (favFailed.value)
      return t('canvas.styleLibrary.favoritesLoadFail')
    if (keyword.value.trim() || modelId.value)
      return t('没有匹配的风格')
    return t('canvas.styleLibrary.favoritesEmpty')
  }
  if (failed.value)
    return t('风格库加载失败')
  if (keyword.value.trim() || scene.value || modelId.value)
    return t('没有匹配的风格')
  return t('暂无风格')
})

const emptyDesc = computed(() => {
  if (onMine.value) {
    if (!isLoggedIn.value)
      return t('canvas.styleLibrary.uploadRefsHint')
    if (mineFailed.value)
      return t('稍后再试')
    if (keyword.value.trim() || modelId.value)
      return t('canvas.styleLibrary.tryOtherKeyword')
    return t('新建一个，或从当前图定风格')
  }
  if (onRecent.value) {
    if (!isLoggedIn.value)
      return t('canvas.styleLibrary.recentEmptyHint')
    if (recentFailed.value)
      return t('稍后再试')
    return t('canvas.styleLibrary.recentEmptyHint')
  }
  if (onFav.value) {
    if (!isLoggedIn.value)
      return t('canvas.styleLibrary.favoritesEmptyHint')
    if (favFailed.value)
      return t('稍后再试')
    return t('canvas.styleLibrary.favoritesEmptyHint')
  }
  if (failed.value)
    return t('稍后再试')
  if (keyword.value.trim() || scene.value || modelId.value)
    return t('canvas.styleLibrary.tryOtherCategory')
  return t('运营还没有配置风格')
})

const extractTitle = computed(() => {
  if (props.extracting)
    return t('正在分析这张图的风格…')
  if (!props.sourceImage?.url)
    return t('当前节点没有图片，先生成或添加一张图')
  return t('让 AI 看图总结风格，再存成我的风格')
})

async function loadFavorites() {
  const mySeq = ++favSeq
  if (!isLoggedIn.value) {
    fav.value = []
    favFailed.value = false
    return
  }
  favLoading.value = true
  favFailed.value = false
  try {
    const res = await styleApi.favorites(props.kind)
    if (mySeq !== favSeq || !props.open)
      return
    if (!res?.success || !Array.isArray(res.data)) {
      favFailed.value = true
      fav.value = []
      return
    }
    fav.value = res.data
  }
  catch {
    if (mySeq === favSeq)
      favFailed.value = true
  }
  finally {
    if (mySeq === favSeq)
      favLoading.value = false
  }
}

async function loadRecent() {
  const mySeq = ++recentSeq
  if (!isLoggedIn.value) {
    recent.value = []
    recentFailed.value = false
    return
  }
  recentLoading.value = true
  recentFailed.value = false
  try {
    const res = await styleApi.recent(props.kind)
    if (mySeq !== recentSeq || !props.open)
      return
    if (!res?.success || !Array.isArray(res.data)) {
      recentFailed.value = true
      recent.value = []
      return
    }
    recent.value = res.data
  }
  catch {
    if (mySeq === recentSeq)
      recentFailed.value = true
  }
  finally {
    if (mySeq === recentSeq)
      recentLoading.value = false
  }
}

async function loadMine() {
  const mySeq = ++mineSeq
  if (!isLoggedIn.value) {
    mine.value = []
    mineFailed.value = false
    return
  }
  mineLoading.value = true
  mineFailed.value = false
  try {
    const res = await styleApi.mine({ page: 1, page_size: MINE_PAGE_SIZE, kind: props.kind })
    if (mySeq !== mineSeq || !props.open)
      return
    if (!res?.success) {
      mineFailed.value = true
      return
    }
    mine.value = Array.isArray(res.data?.items) ? res.data.items : []
  }
  catch {
    if (mySeq === mineSeq)
      mineFailed.value = true
  }
  finally {
    if (mySeq === mineSeq)
      mineLoading.value = false
  }
}

async function load() {
  const mySeq = ++seq
  loading.value = true
  failed.value = false
  try {
    const [listRes] = await Promise.all([
      styleApi.list({ page: 1, page_size: PAGE_SIZE, kind: props.kind }),
      loadMine(),
      loadRecent(),
      loadFavorites(),
      ensure(),
    ])
    if (mySeq !== seq || !props.open)
      return
    if (!listRes?.success) {
      failed.value = true
      list.value = []
      return
    }
    list.value = Array.isArray(listRes.data?.items) ? listRes.data.items : []
    const wanted = String(props.model || '').trim()
    if (!modelId.value && imageModels.value.some(item => item.model === wanted))
      modelId.value = wanted
    if (props.value && !list.value.some(item => item.id === props.value) && mine.value.some(item => item.id === props.value))
      shelf.value = MINE
  }
  catch {
    if (mySeq === seq) {
      failed.value = true
      list.value = []
    }
  }
  finally {
    if (mySeq === seq)
      loading.value = false
  }
}

function selectTab(id: string) {
  shelf.value = id
}

function onCreate() {
  if (!requireLogin())
    return
  emit('create')
}

function onExtract() {
  if (!props.sourceImage?.url || props.extracting)
    return
  if (!requireLogin())
    return
  emit('extract')
}

function fail(message: string) {
  toast.add({ title: message, color: 'error', close: false, progress: false, orientation: 'horizontal' })
}

function patchMine(id: number, patch: Partial<Style>) {
  mine.value = mine.value.map(item => item.id === id ? { ...item, ...patch } : item)
}

async function onSubmit(item: Style) {
  if (busyId.value)
    return
  busyId.value = item.id
  try {
    const res = await styleApi.submit(item.id)
    if (!res?.success) {
      fail(res?.message || t('投稿失败'))
      return
    }
    patchMine(item.id, { ...(res.data && typeof res.data === 'object' ? res.data : {}), status: 3 })
    toast.add({ title: t('已投稿，等待运营审核'), color: 'success', close: false, progress: false, orientation: 'horizontal' })
  }
  catch (error) {
    fail(error instanceof Error ? error.message : t('投稿失败'))
  }
  finally {
    busyId.value = 0
  }
}

async function onWithdraw(item: Style) {
  if (busyId.value)
    return
  busyId.value = item.id
  try {
    const res = await styleApi.withdraw(item.id)
    if (!res?.success) {
      fail(res?.message || t('撤回失败'))
      return
    }
    patchMine(item.id, { ...(res.data && typeof res.data === 'object' ? res.data : {}), status: 1 })
    toast.add({ title: t('已撤回'), color: 'success', close: false, progress: false, orientation: 'horizontal' })
  }
  catch (error) {
    fail(error instanceof Error ? error.message : t('撤回失败'))
  }
  finally {
    busyId.value = 0
  }
}

async function onRemove(item: Style) {
  if (busyId.value)
    return
  const ok = await confirm({
    title: t('删除风格'),
    message: t('确定删除风格「{name}」？已套用该风格的节点不受影响。', { name: item.name }),
    confirmText: t('删除'),
    danger: true,
  })
  if (!ok)
    return
  busyId.value = item.id
  try {
    const res = await styleApi.remove(item.id)
    if (!res?.success) {
      fail(res?.message || t('删除失败'))
      return
    }
    mine.value = mine.value.filter(row => row.id !== item.id)
    toast.add({ title: t('已删除'), color: 'success', close: false, progress: false, orientation: 'horizontal' })
  }
  catch (error) {
    fail(error instanceof Error ? error.message : t('删除失败'))
  }
  finally {
    busyId.value = 0
  }
}

function modelDesc(item: GenerationModel) {
  const name = shortModelName(item)
  const label = String(item.label || '').trim()
  if (label && label !== name && label !== item.model)
    return label
  return item.provider || ''
}

function onCard(event: Event, item: Style) {
  if ((event.target as HTMLElement | null)?.closest('button'))
    return
  const picked = isPicked(item)
  emit('pick', item)
  // 新选中就关掉；再点已选项或「取消选择」只清掉，弹窗留着
  if (!picked)
    emit('close')
}

function pickModel(id: string) {
  modelId.value = id
  modelMenu.value = false
  modelQuery.value = ''
}

function patchFavorited(id: number, favorited: boolean) {
  const apply = (rows: Style[]) => rows.map(item => item.id === id ? { ...item, favorited } : item)
  list.value = apply(list.value)
  mine.value = apply(mine.value)
  recent.value = apply(recent.value)
  const source = [...list.value, ...mine.value, ...recent.value, ...fav.value].find(item => item.id === id)
  fav.value = favorited
    ? (fav.value.some(item => item.id === id) ? apply(fav.value) : (source ? [{ ...source, favorited: true }, ...fav.value] : fav.value))
    : fav.value.filter(item => item.id !== id)
}

async function onFavorite(item: Style) {
  if (!requireLogin() || busyId.value === item.id)
    return
  busyId.value = item.id
  const next = !item.favorited
  patchFavorited(item.id, next)
  try {
    const res = await styleApi.favorite(item.id)
    if (!res?.success || !res.data) {
      patchFavorited(item.id, !next)
      fail(res?.message || t('canvas.styleLibrary.favoriteFail'))
      return
    }
    patchFavorited(item.id, !!res.data.favorited)
  }
  catch (error) {
    patchFavorited(item.id, !next)
    fail(error instanceof Error ? error.message : t('canvas.styleLibrary.favoriteFail'))
  }
  finally {
    busyId.value = 0
  }
}

function onKey(event: KeyboardEvent) {
  if (!props.open || props.locked || event.key !== 'Escape')
    return
  if (modelMenu.value) {
    modelMenu.value = false
    event.stopPropagation()
    return
  }
  event.stopPropagation()
  emit('close')
}

function onMask() {
  if (!props.locked)
    emit('close')
}

/** 短名字用前两个字当占位图，没有封面时卡片也认得出来 */
function initials(name: string) {
  return Array.from(name.trim()).slice(0, 2).join('')
}

function statusLabel(item: Style) {
  return styleStatusLabel(item.status, t)
}

function authorOf(item: Style) {
  return item.author || (item.user_id ? '' : t('canvas.styleLibrary.official'))
}

watch(() => props.open, (open) => {
  if (!open)
    return
  keyword.value = ''
  shelf.value = ALL
  scene.value = ''
  modelId.value = ''
  modelMenu.value = false
  modelQuery.value = ''
  void load()
}, { immediate: true })

watch(() => props.mineVersion, () => {
  if (props.open)
    void loadMine()
})

onMounted(() => window.addEventListener('keydown', onKey, true))
onUnmounted(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="studio-modal-mask camera-lib-mask style-lib-mask"
      @click.self="onMask"
      @pointerdown.stop
    >
      <div class="studio-modal camera-lib style-lib" role="dialog" aria-modal="true" aria-labelledby="style-lib-title" @pointerdown="closeModelMenu">
        <h2 id="style-lib-title" class="style-lib__title">{{ t('风格库') }}</h2>
        <header class="camera-lib__head style-lib__head">
          <div class="style-lib__tabs" role="tablist">
            <button
              v-for="item in tabs"
              :key="item.id"
              type="button"
              role="tab"
              :aria-selected="shelf === item.id"
              :class="{ 'is-on': shelf === item.id }"
              @click="selectTab(item.id)"
            >
              {{ item.label }}
            </button>
          </div>
          <label class="projects-search camera-lib__search">
            <UIcon name="i-lucide-search" class="size-3.5" />
            <input v-model="keyword" type="search" :placeholder="t('搜索风格')">
          </label>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-5" />
          </button>
        </header>

        <div class="style-lib__filters">
          <div class="style-lib__model" @pointerdown.stop>
            <button
              type="button"
              class="style-lib__model-btn"
              :class="{ 'is-on': modelMenu }"
              :aria-expanded="modelMenu"
              @click="modelMenu = !modelMenu"
            >
              <CanvasModelIcon v-if="currentModel" :icon="currentModel.icon" :fallback="modelLabel" />
              <UIcon v-else name="i-lucide-layout-grid" class="size-3.5" />
              <span>{{ modelLabel }}</span>
              <UIcon :name="modelMenu ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
            </button>
            <div v-if="modelMenu" class="style-lib__models nowheel" @wheel.stop>
              <label class="style-lib__model-search">
                <UIcon name="i-lucide-search" class="size-3.5" />
                <input v-model="modelQuery" type="search" :placeholder="t('canvas.styleLibrary.searchImageModel')">
              </label>
              <div class="style-lib__model-list">
                <p>{{ t('图片模型') }}</p>
                <button
                  v-for="item in modelChoices"
                  :key="item.model"
                  type="button"
                  :class="{ 'is-on': modelId === item.model }"
                  @click="pickModel(item.model)"
                >
                  <CanvasModelIcon :icon="item.icon" :fallback="shortModelName(item)" />
                  <span>
                    <strong>{{ shortModelName(item) }}</strong>
                    <em v-if="modelDesc(item)">{{ modelDesc(item) }}</em>
                  </span>
                  <UIcon v-if="modelId === item.model" name="i-lucide-check" class="size-4" />
                </button>
                <p v-if="!modelChoices.length" class="style-lib__model-empty">{{ t('canvas.styleLibrary.noModelMatch') }}</p>
              </div>
              <button type="button" class="style-lib__model-all" @click="pickModel('')">
                <UIcon name="i-lucide-layout-grid" class="size-3.5" />
                <span>{{ t('canvas.styleLibrary.allModels') }}</span>
              </button>
            </div>
          </div>
          <div v-if="shelf === ALL" class="style-lib__cats">
            <button type="button" :class="{ 'is-on': scene === '' }" @click="scene = ''">{{ t('canvas.styleLibrary.recommended') }}</button>
            <button
              v-for="item in STYLE_CATEGORIES"
              :key="item"
              type="button"
              :class="{ 'is-on': scene === item }"
              @click="scene = item"
            >
              {{ t(item) }}
            </button>
          </div>
          <button
            v-if="current"
            type="button"
            class="style-lib__clear"
            :title="current ? t('已选风格：{name}', { name: current.name }) : t('清除风格')"
            @click="emit('clear')"
          >
            {{ t('清除风格') }}
          </button>
        </div>

        <div v-if="onMine" class="style-lib__bar">
          <button type="button" class="style-lib__act" @click="onCreate">
            <UIcon name="i-lucide-plus" class="size-3.5" />
            {{ t('新建风格') }}
          </button>
          <button
            type="button"
            class="style-lib__act is-primary"
            :disabled="!sourceImage?.url || extracting"
            :title="extractTitle"
            @click="onExtract"
          >
            <UIcon :name="extracting ? 'i-lucide-loader-circle' : 'i-lucide-wand-sparkles'" class="size-3.5" :class="{ 'animate-spin': extracting }" />
            {{ extracting ? t('分析中…') : t('从当前图定风格') }}
          </button>
          <small v-if="isLoggedIn && mine.length" class="style-lib__count">{{ mine.length }} / 100</small>
        </div>

        <div class="camera-lib__body">
          <div v-if="showLoading" class="camera-lib__grid style-lib__skel" aria-busy="true" :aria-label="t('加载中…')">
            <USkeleton v-for="n in 9" :key="n" class="style-lib__skel-card" />
          </div>
          <div v-else-if="items.length === 0" class="asset-picker__empty camera-lib__empty">
            <span class="asset-picker__empty-mark">
              <UIcon :name="onMine ? 'i-lucide-user-round' : onRecent ? 'i-lucide-history' : onFav ? 'i-lucide-star' : 'i-lucide-palette'" class="size-8" />
            </span>
            <strong>{{ emptyTitle }}</strong>
            <p v-if="emptyDesc">{{ emptyDesc }}</p>
            <button v-if="(onMine || onRecent || onFav) && !isLoggedIn" type="button" class="style-lib__act is-primary" @click="requireLogin()">
              {{ t('去登录') }}
            </button>
          </div>
          <div v-else class="camera-lib__grid">
            <div
              v-for="item in items"
              :key="item.id"
              class="style-lib__card"
              :class="{ 'is-on': isPicked(item), 'is-text': !item.cover_url, 'style-lib__card--mine': onMine, 'is-busy': onMine && busyId === item.id }"
              role="button"
              tabindex="0"
              :title="item.prompt"
              @click="onCard($event, item)"
              @keydown.enter.self="onCard($event, item)"
            >
              <span class="style-lib__cover">
                <img
                  v-if="item.cover_url"
                  class="camera-lib__media is-ready"
                  :src="item.cover_url"
                  :alt="item.name"
                  loading="lazy"
                >
                <span v-else class="style-lib__text">
                  <strong>{{ initials(item.name) }}</strong>
                </span>
                <span v-if="isPicked(item)" class="style-lib__picked" />
                <span v-else class="style-lib__hover" aria-hidden="true">
                  <span class="style-lib__hover-label">{{ t('canvas.styleLibrary.select') }}</span>
                </span>
                <button
                  v-if="isPicked(item)"
                  type="button"
                  class="style-lib__picked-btn"
                  @pointerdown.stop
                  @click.stop="emit('clear')"
                >
                  <span class="style-lib__picked-hold">{{ t('canvas.styleLibrary.selected') }}</span>
                  <span class="style-lib__picked-clear">{{ t('canvas.styleLibrary.deselect') }}</span>
                </button>
                <button
                  type="button"
                  class="style-lib__star"
                  :class="{ 'is-on': item.favorited }"
                  :aria-label="item.favorited ? t('取消收藏') : t('收藏')"
                  :aria-pressed="!!item.favorited"
                  @pointerdown.stop
                  @click.stop="onFavorite(item)"
                >
                  <UIcon name="i-lucide-star" class="size-3.5" />
                </button>
                <span v-if="onMine && statusLabel(item)" class="style-lib__badge" :class="`is-${item.status}`">{{ statusLabel(item) }}</span>
                <span v-if="onMine" class="style-lib__tools" @click.stop>
                  <button type="button" :title="t('编辑')" :disabled="busyId === item.id" @click="emit('edit', item)">
                    <UIcon name="i-lucide-pencil" class="size-3.5" />
                  </button>
                  <button
                    v-if="item.status === 3 || item.status === 4"
                    type="button"
                    :title="item.status === 4 ? t('撤下已收录的风格') : t('撤回投稿')"
                    :disabled="busyId === item.id"
                    @click="onWithdraw(item)"
                  >
                    <UIcon name="i-lucide-undo-2" class="size-3.5" />
                  </button>
                  <button
                    v-else
                    type="button"
                    :title="t('投稿到官方风格库')"
                    :disabled="busyId === item.id"
                    @click="onSubmit(item)"
                  >
                    <UIcon name="i-lucide-send" class="size-3.5" />
                  </button>
                  <button type="button" class="is-danger" :title="t('删除')" :disabled="busyId === item.id" @click="onRemove(item)">
                    <UIcon name="i-lucide-trash-2" class="size-3.5" />
                  </button>
                </span>
              </span>
              <span class="style-lib__foot">
                <strong>{{ item.name }}</strong>
                <small v-if="authorOf(item)">{{ authorOf(item) }}</small>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
