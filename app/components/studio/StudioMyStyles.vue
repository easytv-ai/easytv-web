<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import styleApi from '~/api/style'
import CanvasStyleEditModal from '~/components/canvas/CanvasStyleEditModal.vue'
import { useMyStyleActions } from '~/composables/useMyStyleActions'
import type { Style } from '~/types/creative'
import { styleStatusLabel } from '~/utils/canvas-style-extract'
import { writeChatEntry } from '~/utils/chat-entry'
import { resolveMediaUrl } from '~/utils/media'

defineProps<{ hideCreate?: boolean }>()
const keyword = defineModel<string>('keyword', { required: true })
const { t } = useI18n()
const localePath = useLocalePath()
const toast = useToast()
const mine = ref<Style[]>([])
const { busyId, fail, toggleSubmission, onRemove } = useMyStyleActions(mine)
const loading = ref(true)
const failed = ref(false)
const kind = ref<'image' | 'video' | ''>('')
const kinds = computed(() => [
  { value: '', label: t('全部') },
  { value: 'image', label: t('图片') },
  { value: 'video', label: t('视频') },
] as const)
const editing = ref<Style | null>(null)
const editorOpen = ref(false)
const preview = ref<Style | null>(null)
const photo = ref('')
const items = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  return mine.value.filter((item) => {
    if (kind.value && item.kinds?.length && !item.kinds.includes(kind.value))
      return false
    return !q || [item.name, item.prompt, item.category, ...(item.tags ?? [])].some(value => value?.toLowerCase().includes(q))
  })
})

function resetFilters() {
  kind.value = ''
  keyword.value = ''
}

async function load() {
  loading.value = true
  failed.value = false
  try {
    // 与画布风格库一致，每人最多 100 条，一次获取后本地筛选。
    const res = await styleApi.mine({ page: 1, page_size: 100 })
    if (res?.success && Array.isArray(res.data?.items))
      mine.value = res.data.items
    else
      failed.value = true
  }
  catch {
    failed.value = true
  }
  finally {
    loading.value = false
  }
}
onMounted(load)

function pictures(item: Style) {
  return [...new Set([item.cover_url, ...(item.ref_urls ?? [])].filter(Boolean).map(resolveMediaUrl))]
}

function openPreview(item: Style) {
  photo.value = pictures(item)[0] || ''
  preview.value = item
}

function openEditor(item: Style | null = null) {
  preview.value = null
  editing.value = item
  editorOpen.value = true
}

defineExpose({ openEditor })

function saved(item: Style) {
  if (!item.id || failed.value || loading.value) {
    resetFilters()
    void load()
    return
  }
  mine.value = [item, ...mine.value.filter(row => row.id !== item.id)]
  if (kind.value && item.kinds?.length && !item.kinds.includes(kind.value))
    kind.value = ''
  if (!items.value.some(row => row.id === item.id))
    keyword.value = ''
}

async function copyPrompt(item: Style) {
  try {
    await navigator.clipboard.writeText(item.prompt)
    toast.add({ title: t('已复制提示词'), color: 'success', progress: false })
  }
  catch {
    fail(t('复制失败，请手动选中文本'))
  }
}

function useOnCanvas(item: Style) {
  // 使用现有 Agent 草稿入口，保留用户的自动选模型设置，不触发生成。
  let agentAuto = false
  try {
    agentAuto = localStorage.getItem('easytv-chat-agent-auto-model') === 'true'
  }
  catch {}
  writeChatEntry({
    prompt: '', skill: null, agentAuto, model: '', attachments: [],
    styleId: item.id, styleName: item.name, stylePrompt: item.prompt, styleCover: item.cover_url,
  })
  preview.value = null
  void styleApi.use(item.id).catch(() => {})
  void navigateTo(localePath('/canvas?from=agent'))
}

function actions(item: Style): DropdownMenuItem[][] {
  const withdraw = item.status === 3 || item.status === 4
  return [
    [
      { label: t('编辑风格'), icon: 'i-lucide-pencil', onSelect: () => openEditor(item) },
      { label: t('复制提示词'), icon: 'i-lucide-copy', onSelect: () => copyPrompt(item) },
      {
        label: withdraw ? (item.status === 4 ? t('撤下已收录的风格') : t('撤回投稿')) : t('投稿到官方风格库'),
        icon: withdraw ? 'i-lucide-undo-2' : 'i-lucide-send',
        onSelect: () => toggleSubmission(item),
      },
    ],
    [{ label: t('删除'), icon: 'i-lucide-trash-2', color: 'error', onSelect: () => onRemove(item) }],
  ]
}
</script>

<template>
  <section class="my-styles" :aria-label="t('canvas.styleLibrary.myStyles')">
    <div class="my-styles__bar">
      <div class="my-styles__filters">
        <button v-for="option in kinds" :key="option.value" type="button" :aria-pressed="option.value === kind" @click="kind = option.value">
          {{ option.label }}
        </button>
      </div>
      <button v-if="!hideCreate" type="button" class="my-styles__primary" :disabled="loading" @click="openEditor()">
        <UIcon name="i-lucide-plus" class="size-4" />
        {{ t('新建风格') }}
      </button>
    </div>

    <div v-if="loading" class="my-styles__grid" aria-busy="true">
      <div v-for="n in 6" :key="n">
        <USkeleton class="aspect-[8/5] w-full rounded-2xl" />
        <USkeleton class="mt-3 h-4 w-3/5" />
      </div>
    </div>
    <StudioEmpty v-else-if="failed" compact :title="t('我的风格加载失败')" :description="t('稍后再试')">
      <button type="button" class="projects-tool-btn" @click="load">{{ t('重试') }}</button>
    </StudioEmpty>
    <StudioEmpty v-else-if="!items.length && (keyword.trim() || kind)" compact :title="t('没有匹配的风格')">
      <button type="button" class="projects-tool-btn" @click="resetFilters">{{ t('重置') }}</button>
    </StudioEmpty>
    <div v-else-if="!mine.length" class="my-styles__empty">
      <div class="my-styles__samples" aria-hidden="true">
        <img v-for="name in ['guofeng', 'animation', 'cyber']" :key="name" :src="`/images/skills/${name}.jpg`" alt="">
      </div>
      <strong>{{ t('还没有自定义风格') }}</strong>
      <p>{{ t('assets.myStyles.empty') }}</p>
      <button type="button" class="my-styles__primary" @click="openEditor()">
        <UIcon name="i-lucide-plus" class="size-4" />{{ t('新建风格') }}
      </button>
    </div>
    <div v-else class="my-styles__grid">
      <article v-for="item in items" :key="item.id" class="style-tile">
        <button type="button" class="style-tile__preview" :aria-label="item.name" @click="openPreview(item)">
          <img v-for="url in pictures(item).slice(0, 3)" :key="url" :src="url" loading="lazy" alt="">
          <span v-if="!item.cover_url && !item.ref_urls?.length" class="style-tile__quote">
            <UIcon name="i-lucide-quote" class="size-5" />
            <span>{{ item.prompt }}</span>
          </span>
          <span v-if="item.status === 3 || item.status === 4" class="style-tile__status">{{ styleStatusLabel(item.status, t) }}</span>
          <span v-if="item.ref_urls?.length" class="style-tile__count">
            <UIcon name="i-lucide-images" class="size-3.5" />
            {{ item.ref_urls.length }}
          </span>
        </button>
        <div class="style-tile__row">
          <button type="button" class="style-tile__caption" @click="openPreview(item)">
            <strong :title="item.name">{{ item.name }}</strong>
            <small>{{ item.category ? t(item.category) : t('canvas.styleLibrary.myStyles') }} · {{ item.kinds?.length === 1 ? (item.kinds[0] === 'image' ? t('仅图片') : t('仅视频')) : t('assets.myStyles.both') }}</small>
          </button>
          <button type="button" class="style-tile__icon" :title="t('assets.myStyles.use')" :aria-label="t('assets.myStyles.use')" @click="useOnCanvas(item)">
            <UIcon name="i-lucide-arrow-up-right" class="size-4" />
          </button>
          <UDropdownMenu :items="actions(item)" :content="{ align: 'end', sideOffset: 4 }" :ui="{ content: 'z-50 min-w-44', item: 'cursor-pointer py-2' }">
            <button type="button" class="style-tile__icon" :aria-label="t('更多')" :disabled="!!busyId">
              <UIcon :name="busyId === item.id ? 'i-lucide-loader-circle' : 'i-lucide-ellipsis'" :class="{ 'motion-safe:animate-spin': busyId === item.id }" class="size-4" />
            </button>
          </UDropdownMenu>
        </div>
      </article>
    </div>

    <UModal
      v-if="preview" :open="true" :title="preview.name" :description="styleStatusLabel(preview.status, t) || t('私有')"
      :ui="{ content: 'sm:max-w-4xl', title: 'break-all', body: 'p-4 sm:p-5', footer: 'flex-wrap justify-end' }"
      @update:open="preview = null"
    >
      <template #body>
        <div class="style-detail" :class="{ 'has-photo': photo }">
          <div v-if="photo" class="style-detail__gallery">
            <img class="style-detail__hero" :src="photo" :alt="preview.name">
            <div v-if="pictures(preview).length > 1" class="style-detail__thumbs">
              <button v-for="(url, i) in pictures(preview)" :key="url" type="button" :aria-pressed="photo === url" @click="photo = url">
                <img :src="url" :alt="`${preview.name} ${i + 1}`">
              </button>
            </div>
          </div>
          <div class="style-detail__copy">
            <div class="style-tile__row">
              <strong>{{ t('提示词') }}</strong>
              <button type="button" class="style-tile__icon" :title="t('复制提示词')" :aria-label="t('复制提示词')" @click="preview && copyPrompt(preview)">
                <UIcon name="i-lucide-copy" class="size-4" />
              </button>
            </div>
            <p>{{ preview.prompt }}</p>
            <template v-if="preview.negative">
              <strong>{{ t('负向提示词') }}</strong>
              <p>{{ preview.negative }}</p>
            </template>
            <small v-if="preview.tags?.length">{{ preview.tags.map(tag => '#' + tag).join('  ') }}</small>
          </div>
        </div>
      </template>
      <template #footer>
        <button type="button" class="projects-tool-btn" @click="openEditor(preview)">
          <UIcon name="i-lucide-pencil" class="size-4" />{{ t('编辑风格') }}
        </button>
        <button type="button" class="my-styles__primary" @click="preview && useOnCanvas(preview)">
          <UIcon name="i-lucide-arrow-up-right" class="size-4" />{{ t('assets.myStyles.use') }}
        </button>
      </template>
    </UModal>
    <CanvasStyleEditModal v-if="editorOpen" :open="editorOpen" :editing="editing" @saved="saved" @close="editorOpen = false" />
  </section>
</template>

<style scoped>
.my-styles,
.style-detail { color: var(--st-text); }
.my-styles button,
.style-detail button { cursor: pointer; }
.my-styles button:disabled { cursor: wait; opacity: .6; }
.my-styles button:focus-visible,
.style-detail button:focus-visible { outline: 2px solid var(--st-plan); outline-offset: 2px; }
.my-styles__bar,
.my-styles__filters,
.style-tile__row,
.my-styles__primary,
.style-tile__icon,
.style-detail__thumbs { display: flex; align-items: center; }
.my-styles__bar { justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 20px; }
.my-styles__filters { gap: 4px; flex-wrap: wrap; }
.my-styles__filters button,
.my-styles__primary {
  min-height: 36px;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 10px;
  color: var(--st-text-soft);
  font-size: 13px;
  line-height: 1.4;
}
.my-styles__filters button:hover,
.style-tile__icon:is(:hover, [aria-expanded="true"]) { background: var(--st-hover); color: var(--st-text); }
.my-styles__filters button[aria-pressed="true"] { background: var(--st-hover); color: var(--st-text); font-weight: 600; }
.my-styles__primary { background: var(--st-on); color: var(--st-on-text); font-weight: 600; cursor: pointer; }
.my-styles__primary:hover { filter: brightness(.94); }
.my-styles__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 244px), 1fr));
  gap: 24px 18px;
}
.style-tile { min-width: 0; }
.style-tile__preview {
  position: relative;
  display: grid;
  width: 100%;
  aspect-ratio: 8 / 5;
  grid-template-rows: repeat(2, minmax(0, 1fr));
  grid-template-columns: minmax(0, 1fr);
  gap: 2px;
  overflow: hidden;
  background: var(--st-card);
  border-radius: 15px;
  box-shadow: inset 0 0 0 1px var(--st-border);
}
.style-tile__preview:has(img:nth-child(2)) { grid-template-columns: 3fr 2fr; }
.style-tile__preview:has(img:nth-child(3)) { grid-template-columns: 2fr 1fr; }
.style-tile__preview > img { width: 100%; height: 100%; min-height: 0; min-width: 0; object-fit: cover; }
.style-tile__preview > :first-child,
.style-tile__preview:not(:has(img:nth-child(3))) > img:nth-child(2) { grid-row: span 2; }
.style-tile__quote { display: grid; gap: 12px; align-content: center; padding: 9%; text-align: left; color: var(--st-muted); }
.style-tile__quote > span:last-child {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  color: var(--st-text-soft);
  line-height: 1.65;
  font-size: 14px;
  overflow-wrap: anywhere;
}
.style-tile__count,
.style-tile__status {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: rgb(0 0 0 / .62);
  color: #fff;
  font-size: 12px;
  line-height: 1.4;
  backdrop-filter: blur(10px);
  padding: 4px 8px;
  border-radius: 7px;
}
.style-tile__count { right: 10px; bottom: 10px; }
.style-tile__status { top: 10px; left: 10px; }
.style-tile__row { gap: 4px; justify-content: space-between; }
.style-tile__caption { text-align: start; min-width: 0; flex: 1; padding: 11px 0 0; }
.style-tile__caption :is(strong, small) { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.style-tile__caption strong { font-weight: 600; font-size: 14px; }
.style-tile__caption small,
.style-detail__copy small { margin-top: 3px; font-size: 12px; color: var(--st-text-soft); }
.style-tile__icon { justify-content: center; width: 34px; height: 34px; flex: none; border-radius: 10px; color: var(--st-text-soft); }
.style-tile > .style-tile__row .style-tile__icon { margin-top: 8px; }
.my-styles__empty { display: grid; justify-items: center; gap: 8px; padding: 11vh 0 48px; text-align: center; }
.my-styles__empty p { max-width: 36ch; font-size: 14px; line-height: 1.6; color: var(--st-text-soft); }
.my-styles__empty button { margin-top: 12px; }
.my-styles__samples { display: flex; align-items: center; margin: 0 0 24px; }
.my-styles__samples img { width: 84px; height: 104px; border-radius: 14px; border: 3px solid var(--st-elevated); object-fit: cover; box-shadow: var(--st-shadow-soft); }
.my-styles__samples img:first-child { transform: rotate(-14deg) translateY(8px); }
.my-styles__samples img:last-child { transform: rotate(14deg) translateY(8px); }
.my-styles__samples img:nth-child(2) { z-index: 1; margin: 0 -20px; transform: translateY(-6px); }
.style-detail.has-photo { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 24px; }
.style-detail__hero { width: 100%; height: min(42vh, 420px); object-fit: contain; border-radius: 12px; background: var(--st-bg-deep); }
.style-detail__thumbs { overflow: auto; gap: 6px; padding: 10px 3px; }
.style-detail__thumbs button { flex: none; padding: 2px; border: 2px solid transparent; border-radius: 10px; }
.style-detail__thumbs button[aria-pressed="true"] { border-color: var(--st-on); }
.style-detail__thumbs img { width: 46px; height: 46px; border-radius: 6px; object-fit: cover; }
.style-detail__copy { font-size: 14px; overflow-wrap: anywhere; }
.style-detail__copy p { margin: 8px 0 18px; white-space: pre-wrap; font-size: 14px; line-height: 1.75; color: var(--st-text-soft); }
@media (prefers-reduced-motion: no-preference) and (hover: hover) {
  .style-tile__preview { transition: transform .2s ease, box-shadow .2s ease; }
  .style-tile__preview:hover { transform: translateY(-2px); box-shadow: var(--st-shadow-soft); }
}
@media (max-width: 700px) {
  .style-detail.has-photo { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .style-detail__hero { height: min(36vh, 320px); }
  .my-styles__bar { gap: 8px; margin-bottom: 14px; }
  .my-styles__filters button { padding-inline: 9px; }
  .my-styles__grid { gap: 20px 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 195px), 1fr)); }
  .style-tile__icon { width: 38px; height: 38px; }
}
</style>
