<script setup lang="ts">
import { personalPromptEntry, type PersonalPromptEntry } from '~/utils/personal-prompt'
import type { Prompt } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{
  item: Prompt
  mine: boolean
  index: number
  total: number
  loading: boolean
  loadingMore: boolean
  failed: boolean
}>()

const emit = defineEmits<{
  close: []
  retry: []
  edit: []
  move: [delta: -1 | 1]
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const dialog = useTemplateRef('dialog')
const panel = useTemplateRef('panel')
const expanded = ref(false)
const imageFailed = ref(false)
const imageLoaded = ref(false)
const copyState = ref<'idle' | 'copied' | 'failed'>('idle')
let copyTimer: ReturnType<typeof setTimeout> | undefined

const image = computed(() => resolveMediaUrl(props.item.result_url || props.item.cover_url || props.item.thumbnail_url))
const text = computed(() => props.item.content?.trim() || '')
const original = computed(() => /^https?:\/\//i.test(props.item.source_url || '') ? props.item.source_url : '')

watch(image, () => {
  imageLoaded.value = false
  imageFailed.value = false
})

watch(() => props.item.id, () => {
  panel.value?.scrollTo(0, 0)
  copyState.value = 'idle'
  imageFailed.value = false
  if (!image.value)
    expanded.value = false
})

async function copyPrompt() {
  const id = props.item.id
  try {
    await navigator.clipboard.writeText(text.value)
    if (id !== props.item.id)
      return
    copyState.value = 'copied'
  }
  catch {
    if (id !== props.item.id)
      return
    copyState.value = 'failed'
  }
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => { copyState.value = 'idle' }, 2500)
}

const promptEntry = useState<PersonalPromptEntry | undefined>('personal-prompt-entry')

async function create() {
  if (props.mine) {
    // 仅在本次站内跳转中交接，避免把私人正文写进 URL。
    const entry = personalPromptEntry(text.value, t('studio.prompts.teamConfirm'))
    if (!entry)
      return
    promptEntry.value = entry
    emit('close')
    const failure = await navigateTo(localePath({ path: '/canvas', query: { from: 'personal-prompt' } }))
    if (failure)
      promptEntry.value = undefined
    return
  }
  emit('close')
  void navigateTo(localePath({ path: '/canvas', query: { prompt: text.value } }))
}

function leave() {
  if (expanded.value)
    expanded.value = false
  else
    emit('close')
}

function navigate(event: KeyboardEvent) {
  if (event.key === 'Escape' && expanded.value) {
    event.preventDefault()
    expanded.value = false
    return
  }
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || window.getSelection()?.toString())
    return
  if (event.key === 'ArrowLeft' && props.index > 0)
    emit('move', -1)
  else if (event.key === 'ArrowRight' && props.index + 1 < props.total && !props.loadingMore)
    emit('move', 1)
  else
    return
  event.preventDefault()
}

onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => {
  clearTimeout(copyTimer)
  dialog.value?.close()
})
onDeactivated(() => dialog.value?.close())
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="prompt-viewer"
      :class="{ 'is-expanded': expanded, 'has-image': image }"
      :aria-label="item.title"
      @keydown.stop="navigate"
      @cancel.prevent="leave"
      @click.self="leave"
    >
      <div class="viewer">
        <button class="close" type="button" :aria-label="t('关闭')" @click="emit('close')">
          <UIcon name="i-lucide-x" class="size-5" />
        </button>
        <div v-if="image" class="preview">
          <div v-if="imageFailed" class="placeholder">
            <UIcon name="i-lucide-image-off" class="size-8" />
            <p>{{ t('assets.detail.mediaError') }}</p>
            <button type="button" @click="imageFailed = false">{{ t('重试') }}</button>
          </div>
          <button
            v-else
            class="zoom"
            type="button"
            :aria-label="expanded ? t('assets.detail.collapse') : t('查看大图')"
            @click="expanded = !expanded"
          >
            <img v-if="imageLoaded" :src="image" alt="" aria-hidden="true" class="ambient">
            <UIcon v-else name="i-lucide-loader-circle" class="size-6 animate-spin" />
            <img :key="image" :src="image" :alt="item.title" class="picture" :class="{ pending: !imageLoaded }" @load="imageLoaded = true" @error="imageFailed = true">
            <span class="zoom-icon">
              <UIcon :name="expanded ? 'i-lucide-minimize' : 'i-lucide-maximize'" class="size-4" />
            </span>
          </button>
        </div>
        <div v-if="total > 1" class="pager">
          <button type="button" :aria-label="t('上一张')" :disabled="index === 0" @click="emit('move', -1)">
            <UIcon name="i-lucide-chevron-left" class="size-5" />
          </button>
          <span aria-live="polite">{{ index + 1 }} <span>/ {{ total }}</span></span>
          <button type="button" :aria-label="t('下一张')" :disabled="index + 1 >= total || loadingMore" @click="emit('move', 1)">
            <UIcon v-if="loadingMore" name="i-lucide-loader-circle" class="size-4 animate-spin" />
            <UIcon v-else name="i-lucide-chevron-right" class="size-5" />
          </button>
        </div>
        <div v-show="!expanded" ref="panel" class="content">
          <header>
            <h2>{{ item.title }}</h2>
            <div v-if="item.category || item.tags.length" class="tags">
              <span v-if="item.category">{{ item.category }}</span>
              <span v-for="tag in item.tags" :key="tag">#{{ tag }}</span>
            </div>
          </header>
          <section :aria-busy="loading">
            <h3><UIcon name="i-lucide-text-quote" class="size-4" />{{ t('提示词') }}</h3>
            <div v-if="loading" role="status" :aria-label="t('加载中…')" class="loading">
              <USkeleton v-for="n in 4" :key="n" class="h-3 last:w-2/3" />
            </div>
            <div v-else-if="failed" class="placeholder" role="alert">
              <p>{{ t('加载失败，请稍后重试') }}</p>
              <button type="button" @click="emit('retry')">{{ t('重试') }}</button>
            </div>
            <p v-else class="prompt-text" dir="auto">{{ text || t('（这条提示词没有正文）') }}</p>
          </section>
          <div v-if="item.source_name || original" class="source">
            <span v-if="item.source_name">{{ t('来源：{name}', { name: item.source_name }) }}</span>
            <a v-if="original" :href="original" target="_blank" rel="noopener noreferrer">
              {{ t('查看原文') }}<UIcon name="i-lucide-arrow-up-right" class="size-3.5" />
            </a>
          </div>
        </div>
        <footer v-show="!expanded">
          <button type="button" class="plan-btn plan-btn--ghost manage" :disabled="!text" @click="emit('edit')">
            <UIcon :name="mine ? 'i-lucide-pencil' : 'i-lucide-bookmark-plus'" class="size-4" />
            {{ mine ? t('studio.prompts.edit') : t('studio.prompts.saveAs') }}
          </button>
          <p v-if="copyState === 'failed'" role="alert">{{ t('复制失败，请手动选中文本') }}</p>
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="!text" aria-live="polite" @click="copyPrompt">
            <UIcon :name="copyState === 'copied' ? 'i-lucide-check' : 'i-lucide-copy'" class="size-4" />
            {{ copyState === 'copied' ? t('已复制') : t('复制提示词') }}
          </button>
          <button type="button" class="plan-btn plan-btn--solid" :disabled="!text" @click="create">
            <UIcon name="i-lucide-wand-sparkles" class="size-4" />
            {{ t('去画布创作') }}
          </button>
        </footer>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.prompt-viewer {
  --gutter: clamp(20px, 2.3vw, 32px);
  --secondary: color-mix(in srgb, var(--st-text) 30%, var(--st-muted));
  --glass: color-mix(in srgb, var(--color-black) 55%, transparent);
  margin: auto;
  padding: 0;
  border: 0;
  width: min(94vw, 1200px);
  height: min(86dvh, clamp(460px, 40vw, 572px));
  max-width: 100vw;
  max-height: 100dvh;
  overflow: hidden;
  border-radius: var(--ea-radius-3xl);
  color: var(--st-text);
  background: var(--st-elevated);
  box-shadow: var(--st-shadow);
  text-align: start;
  font-size: 14px;
}
.prompt-viewer::backdrop {
  background: var(--glass);
  backdrop-filter: blur(10px);
}
.viewer {
  display: grid;
  grid-template: "preview text" minmax(0, 1fr) "preview actions" auto / minmax(0, 1fr) clamp(354px, 33vw, 432px);
  height: 100%;
  position: relative;
}
button:not(:disabled) { cursor: pointer; }
button:disabled { opacity: .45; }
:is(a, button):focus-visible { outline: 2px solid currentColor; outline-offset: -3px; }
:deep(.iconify) { flex: none; }
.close, .zoom-icon, .pager button {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 50%;
}
.close {
  position: absolute;
  z-index: 1;
  top: 20px;
  right: 20px;
  background: var(--st-hover);
  color: var(--st-text-soft);
}
.close:hover { background: var(--st-border); }
.preview {
  grid-area: preview;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  position: relative;
  color: var(--color-white);
  background: var(--color-black);
}
.preview .placeholder { height: 100%; }
.preview .zoom {
  position: relative;
  width: 100%;
  height: 100%;
  display: block;
  cursor: zoom-in;
}
.zoom:focus-visible { outline: none; }
.zoom:focus-visible .zoom-icon { outline: 2px solid currentColor; }
.zoom img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.ambient { object-fit: cover; opacity: .55; filter: blur(28px); transform: scale(1.14); }
.picture { object-fit: contain; }
.picture.pending { visibility: hidden; }
.zoom-icon, .pager, .is-expanded .close {
  color: var(--color-white);
  background: var(--glass);
  backdrop-filter: blur(14px);
}
.zoom-icon { position: absolute; top: 20px; left: 20px; }
.pager {
  position: relative;
  grid-area: preview;
  align-self: end;
  justify-self: center;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 16px;
  padding: 2px;
  border-radius: 999px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pager span span { opacity: .7; }
.zoom:hover .zoom-icon, .is-expanded .close:hover, .pager button:not(:disabled):hover {
  background: color-mix(in srgb, var(--color-black) 76%, transparent);
}
.content {
  grid-area: text;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--st-scroll) transparent;
  padding: var(--gutter);
  overflow-wrap: anywhere;
}
h2 {
  padding-right: 40px;
  font-size: 23px;
  font-weight: 670;
  line-height: 1.35;
  letter-spacing: -.02em;
  text-wrap: balance;
}
.tags, .source { display: flex; flex-wrap: wrap; gap: 8px; color: var(--secondary); font-size: 13px; }
.tags { margin-top: 12px; }
.tags span { padding: 4px 10px; border-radius: var(--ea-radius-md); background: var(--st-hover); }
section {
  border-top: 1px solid var(--st-border);
  margin-top: 24px;
  padding-top: 24px;
}
h3, .source a { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
h3 { margin-bottom: 12px; }
.prompt-text {
  font-size: 15px;
  line-height: 1.85;
  color: var(--st-text-soft);
  white-space: pre-wrap;
  user-select: text;
}
.source { margin-top: 24px; align-items: center; justify-content: space-between; }
.source a:hover { color: var(--st-text); }
.loading, .placeholder { display: grid; gap: 12px; }
.placeholder { place-items: center; align-content: center; text-align: center; }
.placeholder button { padding: 8px 16px; text-decoration: underline; }
footer {
  grid-area: actions;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  gap: 12px;
  border-top: 1px solid var(--st-border);
  padding: 20px var(--gutter) max(20px, env(safe-area-inset-bottom));
}
footer p, footer .manage { grid-column: 1 / -1; }
footer .plan-btn {
  gap: 8px;
  min-height: 44px;
  padding: 8px;
  border-radius: var(--ea-radius-lg);
  white-space: normal;
}
footer .plan-btn--ghost:hover:not(:disabled) { background: var(--st-hover); }
.prompt-viewer:not(.has-image) { width: min(94vw, 620px); }
.prompt-viewer:not(.has-image) .viewer { grid-template: "preview" auto "text" minmax(0, 1fr) "actions" auto / 100%; }
.prompt-viewer:not(.has-image) .pager { margin: 16px auto 0 var(--gutter); }
.prompt-viewer.is-expanded { width: 100vw; height: 100dvh; border-radius: 0; }
.is-expanded .viewer { grid-template: "preview" 100% / 100%; }
.is-expanded .zoom { cursor: zoom-out; }
.is-expanded .ambient { display: none; }

@media (max-width: 569px), (max-width: 760px) and (min-height: 521px) {
  .prompt-viewer { width: 100vw; height: fit-content; margin-bottom: 0; border-radius: var(--ea-radius-2xl) var(--ea-radius-2xl) 0 0; }
  .prompt-viewer:not(.is-expanded) .viewer {
    --preview-height: min(36dvh, 380px);
    display: flex;
    flex-direction: column;
    height: auto;
    max-height: 96dvh;
  }
  .preview { flex: none; height: var(--preview-height); }
  .content { min-height: 0; }
  footer { flex: none; }
  .has-image:not(.is-expanded) .pager {
    position: absolute;
    top: calc(var(--preview-height) - 52px);
    left: 50%;
    transform: translateX(-50%);
  }
  .has-image .close { top: 12px; right: 12px; background: var(--glass); color: var(--color-white); backdrop-filter: blur(14px); }
  .zoom-icon { top: 12px; left: 12px; }
  .pager { margin-bottom: 12px; }
  .has-image h2 { padding: 0; }
  h2 { font-size: 20px; }
  section { margin-top: 16px; padding-top: 16px; }
  .prompt-text { font-size: 14px; }
  footer { gap: 8px; padding-top: 12px; padding-bottom: max(12px, env(safe-area-inset-bottom)); }
  footer .plan-btn { font-size: 13px; }
}
@media (max-height: 520px) and (min-width: 570px) {
  .prompt-viewer { width: 100vw; height: 100dvh; border-radius: 0; }
  .viewer { grid-template: "preview text" minmax(0, 1fr) "preview actions" auto / 44% 56%; }
  .has-image h2 { padding-right: 40px; }
}
</style>
