<script setup lang="ts">
import type { Asset } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { formatAssetDuration, formatAssetSize } from '~/utils/asset-format'
import { assetCategories } from '~/utils/asset-library'

const props = defineProps<{
  item: Asset
  mine: boolean
  list: boolean
  selected: boolean
  selecting: boolean
  saving: boolean
  removing: boolean
  removeLabel: string
  project: string
  date: string
}>()
const emit = defineEmits<{
  preview: []
  select: []
  favorite: []
  library: []
  use: []
  download: []
  rename: []
  subject: []
  style: []
  publish: []
  refs: []
  remove: []
}>()
const { t } = useI18n()
const { teamId, canGenerate } = useWorkspace()
const opened = ref(false)
const menuReady = ref(false)
const broken = ref(false)

async function prepareMenu(open = false) {
  menuReady.value = true
  if (!open)
    return
  await nextTick()
  opened.value = true
}
const cover = computed(() => resolveMediaUrl(props.item.type === 'video' ? props.item.cover_url : props.item.url))
watch(cover, () => { broken.value = false })
const icon = computed(() => ({
  image: 'i-lucide-image', video: 'i-lucide-play', audio: 'i-lucide-audio-lines',
  text: 'i-lucide-file-text', other: 'i-lucide-file',
}[props.item.type]))
const media = computed(() => ['audio', 'video', 'image'].includes(props.item.type))
const kind = computed(() => ({
  image: t('图片'), video: t('视频'), audio: t('音频'), text: t('文本'), other: t('文件'),
}[props.item.type]))
const source = computed(() => {
  const category = assetCategories.find(item => item.value === props.item.library_category)
  if (category) return t(category.label)
  if (props.item.source === 'media' || props.item.purpose === 'project') return t('assets.library.processing')
  if (props.item.source === 'compose') return t('assets.detail.exported')
  if (props.item.source === 'import') return t('assets.detail.imported')
  if (props.item.source === 'upload') return t('assets.library.uploads')
  return t('assets.detail.generated')
})
const duration = computed(() => formatAssetDuration(props.item.duration))
const size = computed(() => formatAssetSize(props.item.size))
const favoriteLabel = computed(() => props.item.favorited ? t('assets.library.unstar') : t('assets.library.star'))
const actions = computed(() => {
  const common = [
    ...(media.value ? [{ label: t('assets.detail.use'), icon: 'i-lucide-panels-top-left', onSelect: () => emit('use') }] : []),
    { label: t('下载'), icon: 'i-lucide-download', onSelect: () => emit('download') },
    { label: favoriteLabel.value, icon: 'i-lucide-star', disabled: props.saving, onSelect: () => emit('favorite') },
  ]
  if (!props.mine) return [common]
  const manage = [
    ...(canGenerate.value ? [{
      label: props.item.library_category ? t('assets.library.manageSaved') : teamId.value ? t('assets.library.saveTeam') : t('assets.library.savePersonal'),
      icon: props.item.library_category ? 'i-lucide-bookmark-check' : 'i-lucide-bookmark-plus',
      onSelect: () => emit('library'),
    }] : []),
    { label: t('重命名'), icon: 'i-lucide-pencil', onSelect: () => emit('rename') },
    { label: t('account.asset.refsTitle'), icon: 'i-lucide-link', onSelect: () => emit('refs') },
  ]
  if (props.item.type === 'image') {
    manage.push({ label: t('存为主体'), icon: 'i-lucide-scan-face', onSelect: () => emit('subject') },
      { label: t('assets.library.saveStyle'), icon: 'i-lucide-palette', onSelect: () => emit('style') })
  }
  if (props.item.type === 'video')
    manage.push({ label: t('发布为作品'), icon: 'i-lucide-send', onSelect: () => emit('publish') })
  if (!props.removeLabel) return [common, manage]
  return [common, manage, [{
    label: props.removeLabel, icon: 'i-lucide-trash', color: 'error' as const,
    disabled: props.removing, onSelect: () => emit('remove'),
  }]]
})
</script>

<template>
  <article class="asset-tile" :class="{ 'as-row': list, 'is-picked': selected, 'show-pick': selecting, 'is-open': opened }">
    <div class="asset-art">
      <button type="button" class="asset-open" :aria-label="item.name" :aria-pressed="selecting ? selected : undefined" @click="selecting ? emit('select') : emit('preview')">
        <img v-if="!broken && cover && (item.type === 'image' || item.type === 'video')" :src="cover" loading="lazy" decoding="async" alt="" @error="broken = true">
        <video v-else-if="item.type === 'video'" :src="resolveMediaUrl(item.url)" preload="none" muted playsinline />
        <span v-else class="asset-fallback" :class="{ audio: item.type === 'audio' }">
          <UIcon :name="item.type === 'image' ? 'i-lucide-image-off' : icon" class="size-9" />
        </span>
        <span v-if="!list" class="asset-mark" :title="kind">
          <UIcon :name="icon" class="size-3.5" />
          <span v-if="duration">{{ duration }}</span>
          <span v-else-if="item.width && item.height">{{ item.width }} × {{ item.height }}</span>
          <span v-else>{{ kind }}</span>
        </span>
      </button>
      <div v-if="!list && !selecting" class="asset-quick">
        <button v-if="media" type="button" :aria-label="t('assets.detail.use')" :title="t('assets.detail.use')" @click="emit('use')"><UIcon name="i-lucide-panels-top-left" /></button>
        <button type="button" :aria-label="t('下载')" :title="t('下载')" @click="emit('download')"><UIcon name="i-lucide-download" /></button>
      </div>
    </div>
    <button type="button" class="asset-select" :aria-label="t('account.asset.select') + ' ' + item.name" :aria-pressed="selected" @click="emit('select')">
      <UIcon v-if="selected" name="i-lucide-check" />
    </button>
    <button type="button" class="asset-star" :class="{ active: item.favorited }" :aria-label="favoriteLabel" :title="favoriteLabel" :aria-pressed="!!item.favorited" :disabled="saving" @click="emit('favorite')">
      <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" :fill="item.favorited ? 'currentColor' : 'none'" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
        <path d="m12 2.4 3 6.1 6.8 1-4.9 4.8 1.2 6.8-6.1-3.2-6.1 3.2 1.2-6.8-4.9-4.8 6.8-1Z" />
      </svg>
    </button>
    <div class="asset-info">
      <button class="asset-name" type="button" :title="item.name" :aria-pressed="selecting ? selected : undefined" @click="selecting ? emit('select') : emit('preview')">{{ item.name }}</button>
      <p>
        <span>{{ source }}</span>
        <span v-if="!list && size">{{ size }}</span>
        <span v-if="list">{{ kind }} {{ duration }}</span>
        <time v-else>{{ date }}</time>
      </p>
    </div>
    <template v-if="list">
      <span class="row-project" :title="project">{{ project || '—' }}</span>
      <span class="row-size">{{ size || '—' }}</span>
      <time>{{ date }}</time>
    </template>
    <button
      v-if="!menuReady"
      type="button"
      class="asset-more"
      :aria-label="t('更多') + ' ' + item.name"
      :title="t('更多')"
      @pointerenter="prepareMenu()"
      @focus="prepareMenu()"
      @click="prepareMenu(true)"
    >
      <UIcon name="i-lucide-ellipsis" class="size-5" />
    </button>
    <UDropdownMenu
      v-else
      v-model:open="opened"
      :items="actions"
      :modal="false"
      :content="{ align: 'end', sideOffset: 4 }"
      :ui="{ content: 'min-w-44 rounded-xl', item: 'py-2 cursor-pointer' }"
    >
      <button type="button" class="asset-more" :aria-label="t('更多') + ' ' + item.name" :title="t('更多')">
        <UIcon name="i-lucide-ellipsis" class="size-5" />
      </button>
    </UDropdownMenu>
  </article>
</template>

<style scoped>
.asset-tile {
  position: relative; display: grid; grid-template-columns: minmax(0,1fr) auto;
  gap: 10px 4px; align-items: start; min-width: 0; color: var(--st-text);
  font-variant-numeric: tabular-nums;
}
button { cursor: pointer; }
button:focus-visible { outline: 2px solid var(--st-text); outline-offset: 2px; }
.asset-art {
  grid-column: 1/-1; position: relative; overflow: hidden; isolation: isolate;
  border-radius: 13px; aspect-ratio: 1.62; width: 100%; background: var(--st-hover);
}
.asset-art::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; border: 1px solid var(--st-border); }
.asset-open, .asset-open img, .asset-open video, .asset-fallback { display: block; width: 100%; height: 100%; object-fit: cover; }
.asset-open:focus-visible { outline-offset: -7px; outline-color: white; border-radius: inherit; }
@media (prefers-reduced-motion: no-preference) {
  .asset-tile:not(.show-pick) .asset-art:hover :is(img,video) { transform: scale(1.04); transition: transform var(--st-motion-slow) ease; }
}
.asset-fallback { display: grid; place-items: center; color: var(--st-muted); background: var(--st-card); }
.asset-fallback.audio { background: radial-gradient(ellipse at 25% 100%,#444470,transparent 80%), #20212e; color: #e5e5fc; }
.asset-mark,.asset-star,.asset-quick button,.asset-more,.asset-select {
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 8px; width: 30px; height: 30px; font-size: 16px;
}
.asset-mark,.asset-star,.asset-quick button { background: #08090ce8; color: white; }
.asset-tile:is(:hover,:focus-within,.is-open) :is(.asset-mark,.asset-star,.asset-quick button) { backdrop-filter: blur(12px); }
.asset-mark { position: absolute; bottom: 10px; left: 10px; width: auto; height: 23px; font-size: 11px; gap: 5px; padding: 0 7px; border-radius: 6px; }
.asset-star, .asset-quick, .asset-select { position: absolute; opacity: 0; transition: opacity var(--st-motion-fast) ease; }
.asset-star { right: 10px; top: 10px; border-radius: 50%; }
.asset-star.active { opacity: 1; color: #ffd367; }
.asset-select { left: 12px; top: 13px; width: 21px; height: 21px; border: 1.6px solid white; border-radius: 6px; background: #15151555; box-shadow: 0 1px 6px #0003; }
.asset-select::before { content: ''; position: absolute; inset: -6px; }
.asset-quick { bottom: 9px; right: 9px; display: flex; gap: 5px; }
.asset-quick button:hover, .asset-star:hover { background: #08090ce0; }
.asset-tile:is(:hover,:focus-within,.is-open) :is(.asset-star,.asset-select,.asset-quick), .show-pick .asset-select { opacity: 1; }
/* content-visibility 会裁掉缩略图外侧的描边，选中框画在封面内。 */
.asset-tile.is-picked:not(.as-row) .asset-art::after {
  border: 2px solid var(--st-on);
  box-shadow: inset 0 0 0 2px var(--st-bg);
}
.asset-tile.is-picked .asset-select { color: var(--st-on-text); background: var(--st-on); border-color: var(--st-on); opacity: 1; }
.asset-tile.is-picked:not(.as-row) .asset-select { box-shadow: 0 0 0 1px color-mix(in srgb, var(--st-on-text) 32%, transparent), 0 1px 6px #0003; }
.asset-info { min-width: 0; }
.asset-name, .row-project { display: block; max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: left; }
.asset-name { font-size: 14px; font-weight: 550; line-height: 20px; }
.asset-info p { display: flex; flex-wrap: wrap; gap: 0 6px; align-items: center; margin-top: 3px; font-size: 12px; line-height: 18px; color: color-mix(in srgb, var(--st-text) 26%, var(--st-muted)); }
.asset-info p > * + *::before { content: '·'; margin-right: 6px; }
.asset-more { color: var(--st-muted); margin-top: -4px; }
.asset-more:hover, .is-open .asset-more { color: var(--st-text); background: var(--st-hover); }
.as-row {
  grid-template-columns: 22px 76px minmax(0, 1fr) minmax(0, 16%) 80px 95px 30px 30px;
  padding: 11px 8px; gap: 14px; align-items: center; border-bottom: 1px solid var(--st-border);
}
.as-row:hover { background: var(--st-hover); }
.as-row.is-picked { background: color-mix(in srgb, var(--st-on) 10%, transparent); }
.as-row .asset-art { grid-column: 2; grid-row: 1; border-radius: 7px; }
.as-row .asset-select { grid-column: 1; grid-row: 1; position: relative; inset: auto; opacity: 1; width: 18px; height: 18px; background: transparent; box-shadow: none; border-color: var(--st-muted); }
.as-row .asset-star { position: static; grid-column: -3; grid-row: 1; opacity: 1; color: var(--st-muted); background: transparent; }
.as-row .asset-star.active { color: #dfa018; }
.as-row .asset-more { margin: 0; }
.as-row > :is(time,.row-project,.row-size) { font-size: 13px; color: var(--st-text-soft); }
@container assets (max-width: 780px) {
  .as-row { grid-template-columns: 20px 60px minmax(0,1fr) 75px 30px 30px; gap: 8px; }
  .as-row .row-project, .as-row > time { display: none; }
}
@container assets (max-width: 520px) {
  .as-row { grid-template-columns: 18px 48px minmax(0,1fr) 28px 28px; gap: 6px; }
  .as-row .row-size { display: none; }
  .asset-art { aspect-ratio: 1.25; }
  .asset-info p > time { white-space: nowrap; }
  .asset-mark { bottom: 7px; left: 7px; font-size: 10px; }
  .asset-star { right: 6px; top: 6px; }
  .asset-select { left: 8px; top: 10px; }
  .asset-info p { font-size: 11px; }
  .asset-info p > span:nth-child(2) { display: none; }
  .asset-name { font-size: 13px; }
  .asset-quick { display: none; }
}
@media (hover: none) {
  .asset-star, .asset-select { opacity: 1; }
  .asset-quick { display: none; }
}
</style>
