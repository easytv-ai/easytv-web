<script setup lang="ts">
import promptApi from '~/api/prompt'
import { usePromptOwnerChange } from '~/composables/usePromptOwnerChange'
import { promptCover } from '~/utils/prompt-image'
import StudioPromptDetail from '~/components/studio/StudioPromptDetail.vue'
import { resolveMediaUrl } from '~/utils/media'
import type { Prompt, PromptSourceBrief } from '~/types/creative'

const { t } = useI18n()
const { exploreTabs } = useStudioNav()

/**
 * 提示词库（API.md 1.11）：公共库匿名可看，个人库按账号隔离。
 */
definePageMeta({
  layout: 'studio',
  keepalive: true,
})

usePageSeo('prompts')

const toast = useToast()

function notify(title: string, color: 'neutral' | 'error' | 'success' = 'neutral') {
  toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
}

const PAGE_SIZE = 24
const { requireLogin } = useRequireLogin()
const mine = ref(false)
const editor = ref<{ item?: Prompt, editing: boolean }>()

const keyword = ref('')
const activeTag = ref('')
const activeSource = ref(0)
const tags = ref<string[]>([])
const sources = ref<PromptSourceBrief[]>([])

const items = ref<Prompt[]>([])
const total = ref(0)
const page = ref(1)
const busy = ref(false)
const loadingMore = ref(false)
const loaded = ref(false)
const failed = ref(false)
const hasMore = computed(() => loaded.value && items.value.length < total.value)

/** 并发保护：筛选条件连点时只认最后一次请求的结果 */
let fetchSeq = 0

function restorePromptPage(reset: boolean, previousPage: number, message?: string) {
  page.value = reset ? previousPage : Math.max(1, page.value - 1)
  failed.value = items.value.length === 0
  notify(message || t('加载失败，请稍后重试'), 'error')
}

async function fetchList(reset = true) {
  const seq = ++fetchSeq
  const previousPage = page.value
  if (reset) {
    page.value = 1
    busy.value = true
    failed.value = false
  }
  else {
    loadingMore.value = true
  }
  try {
    const res = await promptApi.list({
      page: page.value,
      page_size: PAGE_SIZE,
      keyword: keyword.value.trim() || undefined,
      tag: activeTag.value || undefined,
      source_id: activeSource.value || undefined,
    }, mine.value)
    if (seq !== fetchSeq)
      return
    if (!res?.success || !res.data) {
      restorePromptPage(reset, previousPage, res?.message)
      return
    }
    total.value = res.data.total
    items.value = reset ? res.data.items : [...items.value, ...res.data.items]
    loaded.value = true
    failed.value = false
  }
  catch {
    if (seq !== fetchSeq)
      return
    restorePromptPage(reset, previousPage)
  }
  finally {
    if (seq === fetchSeq) {
      busy.value = false
      loadingMore.value = false
    }
  }
}

async function loadMore() {
  if (busy.value || loadingMore.value || !hasMore.value)
    return
  page.value += 1
  await fetchList(false)
}

let searchTimer: ReturnType<typeof setTimeout> | null = null
let resetting = false
watch(keyword, () => {
  if (searchTimer)
    clearTimeout(searchTimer)
  if (!resetting)
    searchTimer = setTimeout(() => void fetchList(), 300)
}, { flush: 'sync' })
watch([activeTag, activeSource], () => {
  if (!resetting)
    void fetchList()
}, { flush: 'sync' })

let metaSeq = 0
async function loadMeta() {
  const seq = ++metaSeq
  const [tagRes, sourceRes] = await Promise.all([promptApi.tags(mine.value), mine.value ? null : promptApi.sources()])
  if (seq !== metaSeq)
    return
  tags.value = tagRes?.success ? tagRes.data || [] : []
  sources.value = sourceRes?.success ? sourceRes.data || [] : []
}

function switchLibrary(personal: boolean) {
  if (personal && !requireLogin())
    return
  selectedId.value = undefined
  editor.value = undefined
  mine.value = personal
  resetting = true
  keyword.value = ''
  activeTag.value = ''
  activeSource.value = 0
  resetting = false
  tags.value = []
  sources.value = []
  items.value = []
  total.value = 0
  loaded.value = false
  void loadMeta()
  void fetchList()
}

function editPrompt(item?: Prompt) {
  selectedId.value = undefined
  if (requireLogin())
    editor.value = { item, editing: mine.value && Boolean(item) }
}

function onChanged(deleted: boolean) {
  notify(deleted ? t('已删除') : t('已保存'), 'success')
  switchLibrary(true)
}

watch(useState('studio-prompt-rev', () => 0), () => {
  if (!mine.value) return
  void loadMeta()
  void fetchList()
})

usePromptOwnerChange(() => {
  if (mine.value || editor.value)
    switchLibrary(false)
})

onMounted(() => {
  void loadMeta()
  void fetchList()
})

// 公共详情统计使用次数，浏览过的条目复用正文。个人原图只在查看或编辑时保留。
const selectedId = ref<number>()
const detailIndex = computed(() => items.value.findIndex(row => row.id === selectedId.value))
const selectedItem = computed(() => items.value[detailIndex.value])
const privateDetail = shallowRef<Prompt>()
const detail = computed(() => privateDetail.value ?? selectedItem.value)
const detailLoading = ref(false)
const detailFailed = ref(false)
let detailSeq = 0

function openDetail(item: Prompt, event: Event) {
  // 原生 dialog 关闭时将焦点还给打开它的卡片，切换图片也保留入口。
  if (event.currentTarget instanceof HTMLElement)
    event.currentTarget.focus({ preventScroll: true })
  selectedId.value = item.id
}

async function loadDetail() {
  const seq = ++detailSeq
  privateDetail.value = undefined
  const item = selectedItem.value
  detailFailed.value = false
  detailLoading.value = false
  if (!item || item.content)
    return
  detailLoading.value = true
  try {
    const res = await promptApi.get(item.id, mine.value)
    if (seq !== detailSeq)
      return
    if (res?.success && res.data?.id === item.id) {
      if (mine.value)
        privateDetail.value = res.data
      else
        Object.assign(item, res.data)
    }
    else
      detailFailed.value = true
  }
  catch {
    if (seq === detailSeq)
      detailFailed.value = true
  }
  finally {
    if (seq === detailSeq)
      detailLoading.value = false
  }
}

watch(selectedItem, loadDetail, { flush: 'sync' })

async function moveDetail(delta: -1 | 1) {
  const current = selectedId.value
  const index = detailIndex.value + delta
  if (index === items.value.length && hasMore.value)
    await loadMore()
  if (current === selectedId.value && items.value[index])
    selectedId.value = items.value[index].id
}

onDeactivated(() => {
  selectedId.value = undefined
  editor.value = undefined
})
onUnmounted(() => {
  if (searchTimer)
    clearTimeout(searchTimer)
})
</script>

<template>
  <section class="projects-page prompt-page">
    <div class="show-page__inner">
      <div class="projects-stick">
      <header class="projects-toolbar">
        <div class="projects-toolbar__left">
          <h1 class="sr-only">{{ t('提示词库') }}</h1>
          <StudioSectionTabs :items="exploreTabs" :label="t('探索')" />
        </div>
        <div class="projects-toolbar__right">
          <StudioExploreSearch v-model="keyword" :label="t('搜索提示词')" />
          <button v-if="mine" type="button" class="projects-tool-btn projects-tool-btn--ink" aria-haspopup="dialog" @click="editPrompt()">
            <UIcon name="i-lucide-plus" class="size-4" />
            {{ t('studio.prompts.create') }}
          </button>
        </div>
      </header>

      <div class="projects-toolbar projects-toolbar--filters">
        <div class="show-tags show-tags--scroll" role="group" :aria-label="t('提示词库')">
          <button type="button" :aria-pressed="!mine" :class="{ 'is-on': !mine }" @click="mine && switchLibrary(false)">
            {{ t('studio.prompts.public') }}
          </button>
          <button type="button" :aria-pressed="mine" :class="{ 'is-on': mine }" @click="!mine && switchLibrary(true)">
            {{ t('studio.prompts.mine') }}
          </button>
        </div>
      </div>
      <div v-if="tags.length" class="projects-toolbar projects-toolbar--filters">
        <div class="show-tags show-tags--scroll" role="group" :aria-label="t('分类')">
          <button
            type="button"
            :aria-pressed="!activeTag"
            :class="{ 'is-on': !activeTag }"
            @click="activeTag = ''"
          >
            {{ t('全部') }}
          </button>
          <button
            v-for="tag in tags"
            :key="tag"
            type="button"
            :aria-pressed="activeTag === tag"
            :class="{ 'is-on': activeTag === tag }"
            @click="activeTag = activeTag === tag ? '' : tag"
          >
            {{ tag }}
          </button>
        </div>
      </div>
      <div v-if="sources.length" class="projects-toolbar projects-toolbar--filters">
        <div class="show-tags show-tags--scroll" role="group" :aria-label="t('assets.detail.source')">
          <button
            type="button"
            :aria-pressed="!activeSource"
            :class="{ 'is-on': !activeSource }"
            @click="activeSource = 0"
          >
            {{ t('全部') }}
          </button>
          <button
            v-for="src in sources"
            :key="src.id"
            type="button"
            :aria-pressed="activeSource === src.id"
            :class="{ 'is-on': activeSource === src.id }"
            @click="activeSource = activeSource === src.id ? 0 : src.id"
          >
            {{ src.name }}
          </button>
        </div>
      </div>
      </div>

      <p class="create-hint prompt-page__hint">{{ mine ? t('studio.prompts.hint') : t('这些提示词可直接复制使用，也能一键带进画布继续改。') }}</p>

      <StudioPaging
        grid-class="prompt-grid"
        :loading="busy"
        :error="failed"
        :loading-more="loadingMore"
        :has-more="hasMore"
        :count="items.length"
        :empty-title="keyword.trim() || activeTag || activeSource ? t('common.shared.noMatch') : mine ? t('studio.prompts.empty') : t('assets.library.promptEmpty')"
        :empty-description="keyword.trim() ? t('换个关键词试试') : ''"
        :load-more="loadMore"
      >
        <template #error>
          <StudioEmpty :title="t('加载失败，请稍后重试')">
            <button type="button" class="plan-btn plan-btn--solid" @click="fetchList()">{{ t('重试') }}</button>
          </StudioEmpty>
        </template>
        <template #skeleton>
          <article v-for="n in 6" :key="n" class="prompt-card prompt-card--skeleton" aria-hidden="true">
            <USkeleton class="prompt-card__thumb" />
            <div class="prompt-card__body">
              <USkeleton class="h-4 w-2/3" />
              <USkeleton class="h-3 w-1/3" />
            </div>
          </article>
        </template>

        <div class="prompt-grid" :class="{ 'personal-grid': mine }">
          <article
            v-for="item in items"
            :key="item.id"
            class="prompt-card"
            :class="{ 'is-text': mine && !promptCover(item) }"
            role="button"
            tabindex="0"
            aria-haspopup="dialog"
            @click="openDetail(item, $event)"
            @keydown.enter="openDetail(item, $event)"
            @keydown.space.prevent="openDetail(item, $event)"
          >
            <p v-if="mine && !promptCover(item)" class="prompt-preview" dir="auto">{{ item.preview }}</p>
            <div v-else class="prompt-card__thumb">
              <StudioCoverImage v-if="promptCover(item)" :src="resolveMediaUrl(promptCover(item))" :alt="item.title" />
              <UIcon v-else name="i-lucide-quote" class="size-5" />
            </div>
            <div class="prompt-card__body">
              <h3>{{ item.title }}</h3>
              <div class="prompt-card__meta">
                <span v-if="item.category">{{ item.category }}</span>
                <span v-for="tag in item.tags.slice(0, 3)" :key="tag">#{{ tag }}</span>
                <em v-if="item.source_name">{{ item.source_name }}</em>
              </div>
            </div>
          </article>
        </div>
      </StudioPaging>
    </div>

    <StudioPromptDetail
      v-if="detail"
      :item="detail"
      :mine="mine"
      :index="detailIndex"
      :total="total"
      :loading="detailLoading"
      :loading-more="loadingMore && detailIndex === items.length - 1"
      :failed="detailFailed"
      @close="selectedId = undefined"
      @edit="editPrompt(detail)"
      @move="moveDetail"
      @retry="loadDetail"
    />
    <StudioPromptEditor
      v-if="editor"
      :item="editor.item"
      :editing="editor.editing"
      @close="editor = undefined"
      @changed="onChanged"
    />
  </section>
</template>
<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio-parts/growth-pages.css';
</style>

<style scoped>
.personal-grid .prompt-card.is-text {
  display: flex;
  flex-direction: column-reverse;
  justify-content: flex-end;
  gap: 12px;
  padding: 18px;
  border: 1px solid var(--st-border);
}
.personal-grid .prompt-card.is-text:hover { background: var(--st-hover); }
.personal-grid .is-text .prompt-card__body { position: static; padding: 0; color: var(--st-text); background: none; }
.personal-grid .is-text .prompt-card__meta { color: var(--st-muted); }
.personal-grid .prompt-card__meta:empty { display: none; }
.prompt-preview {
  display: -webkit-box;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  font-size: 14px;
  line-height: 1.6;
  color: var(--st-text-soft);
}
@media (max-width: 540px) {
  .personal-grid .prompt-card.is-text { grid-column: 1 / -1; }
}
</style>
