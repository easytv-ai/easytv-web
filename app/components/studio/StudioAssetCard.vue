<script setup lang="ts">
import type { Asset } from '~/types/creative'
import { vMediaHover } from '~/utils/media-hover'
import { mediaStem, versionTag } from '~/utils/canvas-media-name'
import { resolveMediaUrl } from '~/utils/media'
import { formatAssetDuration, formatAssetSize } from '~/utils/asset-format'
import { assetCategories, assetInProjectTrash } from '~/utils/asset-library'

const props = defineProps<{
  item: Asset
  mine: boolean
  list: boolean
  selected: boolean
  selecting: boolean
  removing: boolean
  removeLabel: string
  project: string
  date: string
  status?: string
}>()
const emit = defineEmits<{
  preview: []
  select: []
  library: []
  quickSave: []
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
const expired = computed(() => props.item.retention_status === 'expired')
const canQuickSave = computed(() => props.item.retention_status === 'expiring' && !props.item.library_category
  && props.mine && canGenerate.value && !props.selecting && !assetInProjectTrash(props.item))
const saveLabel = computed(() => teamId.value ? t('assets.library.saveTeam') : t('assets.library.savePersonal'))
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
const actions = computed(() => {
  const common = [
    ...(media.value ? [{ label: t('assets.detail.use'), icon: 'i-lucide-panels-top-left', onSelect: () => emit('use') }] : []),
    { label: t('下载'), icon: 'i-lucide-download', onSelect: () => emit('download') },
  ]
  if (!props.mine) return [common]
  const manage = [
    ...(canGenerate.value ? [{
      label: props.item.library_category ? t('assets.library.manageSaved') : saveLabel.value,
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
  const protectedByTrash = assetInProjectTrash(props.item)
  return [common, manage, [{
    label: protectedByTrash ? t('assets.removal.recovering') : props.removeLabel,
    icon: protectedByTrash ? 'i-lucide-lock' : 'i-lucide-trash', color: 'error' as const,
    disabled: props.removing || protectedByTrash, onSelect: () => emit('remove'),
  }]]
})
</script>

<template>
  <article class="asset-tile" :class="{ 'as-row': list, 'is-picked': selected, 'show-pick': selecting, 'is-open': opened }">
    <div v-media-hover="!expired && item.type === 'video' ? resolveMediaUrl(item.url) : ''" class="asset-art">
      <span v-if="expired" class="asset-fallback"><UIcon name="i-lucide-clock-alert" class="size-7" /></span>
      <button v-else type="button" class="asset-open" :aria-label="item.name" :aria-pressed="selecting ? selected : undefined" @click="selecting ? emit('select') : emit('preview')">
        <img v-if="!broken && cover && (item.type === 'image' || item.type === 'video')" :src="cover" loading="lazy" decoding="async" alt="" @error="broken = true">
        <video v-else-if="item.type === 'video'" :src="resolveMediaUrl(item.url)" preload="none" muted playsinline />
        <span v-else class="asset-fallback" :class="{ audio: item.type === 'audio' }">
          <UIcon :name="item.type === 'image' ? 'i-lucide-image-off' : icon" class="size-9" />
        </span>
        <span v-if="!list" class="asset-mark" :title="kind">
          <span v-if="item.node_version">{{ versionTag(item.node_version) }}</span>
          <UIcon :name="icon" class="size-3.5" />
          <span v-if="duration">{{ duration }}</span>
          <span v-else-if="item.width && item.height">{{ item.width }} × {{ item.height }}</span>
          <span v-else>{{ kind }}</span>
        </span>
      </button>
      <div v-if="!expired && !list && !selecting" class="asset-quick">
        <button v-if="media" type="button" :aria-label="t('assets.detail.use')" :title="t('assets.detail.use')" @click="emit('use')"><UIcon name="i-lucide-panels-top-left" /></button>
        <button type="button" :aria-label="t('下载')" :title="t('下载')" @click="emit('download')"><UIcon name="i-lucide-download" /></button>
      </div>
    </div>
    <button v-if="!expired" type="button" class="asset-select" :aria-label="t('account.asset.select') + ' ' + item.name" :aria-pressed="selected" @click="emit('select')">
      <UIcon v-if="selected" name="i-lucide-check" />
    </button>
    <div class="asset-info">
      <span v-if="expired" class="asset-name">{{ item.name }}</span>
      <button v-else class="asset-name" type="button" :title="[item.name, item.original_name].filter(Boolean).join(' · ')" :aria-pressed="selecting ? selected : undefined" @click="selecting ? emit('select') : emit('preview')">{{ mediaStem(item.name) }}</button>
      <p>
        <span v-if="status" :class="{ 'text-warning': item.retention_status === 'expiring' }">
          {{ status }}
          <button
            v-if="canQuickSave" type="button" class="asset-save" :disabled="removing"
            :title="saveLabel" :aria-label="saveLabel + ' · ' + item.name" @click="emit('quickSave')"
          >
            <UIcon name="i-lucide-bookmark-plus" class="size-3.5" />{{ t('assets.library.quickSave') }}
          </button>
        </span>
        <span v-else>{{ source }}</span>
        <span v-if="!list && size">{{ size }}</span>
        <span v-if="list">{{ kind }} {{ duration }}</span>
        <time v-else>{{ date }}</time>
      </p>
      <div class="asset-project" :title="project">
        <UIcon :name="item.project_recovering || item.project_state === 'trashed' ? 'i-lucide-trash-2' : item.project_state === 'deleted' ? 'i-lucide-folder-x' : 'i-lucide-folder'" class="size-3.5 shrink-0" />
        <span class="truncate">{{ project }}</span>
      </div>
    </div>
    <template v-if="list">
      <span class="row-project" :title="project">{{ project || '—' }}</span>
      <span class="row-size">{{ size || '—' }}</span>
      <time>{{ date }}</time>
    </template>
    <span v-if="expired" />
    <button
      v-else-if="!menuReady"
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
  border-radius: 13px; aspect-ratio: var(--asset-ratio); width: 100%; background: var(--st-hover);
}
.asset-art::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; border: 1px solid var(--st-border); }
.asset-open, .asset-open img, .asset-open video, .asset-fallback { display: block; width: 100%; height: 100%; object-fit: cover; }
.asset-open:focus-visible { outline-offset: -7px; outline-color: white; border-radius: inherit; }
@media (prefers-reduced-motion: no-preference) {
  .asset-tile:not(.show-pick) .asset-art:hover :is(img,video) { transform: scale(1.04); transition: transform var(--st-motion-slow) ease; }
}
.asset-fallback { display: grid; place-items: center; color: var(--st-muted); background: var(--st-card); }
.asset-fallback.audio { background: radial-gradient(ellipse at 25% 100%,#444470,transparent 80%), #20212e; color: #e5e5fc; }
.asset-mark,.asset-quick button,.asset-more,.asset-select {
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 8px; width: 30px; height: 30px; font-size: 16px;
}
.asset-mark,.asset-quick button { background: #08090ce8; color: white; }
.asset-tile:is(:hover,:focus-within,.is-open) :is(.asset-mark,.asset-quick button) { backdrop-filter: blur(12px); }
.asset-mark { position: absolute; bottom: 10px; left: 10px; width: auto; height: 23px; font-size: 11px; gap: 5px; padding: 0 7px; border-radius: 6px; }
.asset-quick, .asset-select { position: absolute; opacity: 0; transition: opacity var(--st-motion-fast) ease; }
.asset-select { left: 12px; top: 13px; width: 21px; height: 21px; border: 1.6px solid white; border-radius: 6px; background: #15151555; box-shadow: 0 1px 6px #0003; }
.asset-select::before { content: ''; position: absolute; inset: -6px; }
.asset-quick { bottom: 9px; right: 9px; display: flex; gap: 5px; }
.asset-quick button:hover { background: #08090ce0; }
.asset-tile:is(:hover,:focus-within,.is-open) :is(.asset-select,.asset-quick), .show-pick .asset-select { opacity: 1; }
/* content-visibility 会裁掉缩略图外侧的描边，选中框画在封面内。 */
.asset-tile.is-picked:not(.as-row) .asset-art::after {
  border: 2px solid var(--st-on);
  box-shadow: inset 0 0 0 2px var(--st-bg);
}
.asset-tile.is-picked .asset-select { color: var(--st-on-text); background: var(--st-on); border-color: var(--st-on); opacity: 1; }
.asset-tile.is-picked:not(.as-row) .asset-select { box-shadow: 0 0 0 1px color-mix(in srgb, var(--st-on-text) 32%, transparent), 0 1px 6px #0003; }
.asset-info { min-width: 0; }
.asset-project { display: flex; align-items: center; gap: 5px; margin-top: 3px; color: var(--st-text-soft); font-size: 12px; }
.as-row .asset-project { display: none; }
.asset-name, .row-project { display: block; max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: left; }
.asset-name { font-size: 14px; font-weight: 550; line-height: 20px; }
.asset-info p { display: flex; flex-wrap: wrap; gap: 0 6px; align-items: center; margin-top: 3px; font-size: 12px; line-height: 18px; color: color-mix(in srgb, var(--st-text) 26%, var(--st-muted)); }
.asset-info p > * + *::before { content: '·'; margin-right: 6px; }
.asset-save {
  display: inline-flex; align-items: center; gap: 3px; vertical-align: middle; white-space: nowrap;
  min-height: 28px; padding: 0 6px; border-radius: 7px; font-weight: 600;
  color: var(--st-text); background: var(--st-hover);
}
.asset-save:hover { background: var(--st-on); color: var(--st-on-text); }
.asset-save:disabled { opacity: .55; cursor: wait; }
.asset-more { color: var(--st-muted); margin-top: -4px; }
.asset-more:hover, .is-open .asset-more { color: var(--st-text); background: var(--st-hover); }
.as-row {
  grid-template-columns: var(--asset-row-columns);
  padding: 11px 8px; gap: var(--asset-row-gap); align-items: center; border-bottom: 1px solid var(--st-border);
}
.as-row:hover { background: var(--st-hover); }
.as-row.is-picked { background: color-mix(in srgb, var(--st-on) 10%, transparent); }
.as-row .asset-art { grid-column: 2; grid-row: 1; border-radius: 7px; }
.as-row .asset-select { grid-column: 1; grid-row: 1; position: relative; inset: auto; opacity: 1; width: 18px; height: 18px; background: transparent; box-shadow: none; border-color: var(--st-muted); }
.as-row .asset-info { grid-column: 3; }
.as-row .asset-more { margin: 0; }
.as-row > :is(time,.row-project,.row-size) { font-size: 13px; color: var(--st-text-soft); }
@container assets (max-width: 780px) {
  .as-row .row-project, .as-row > time { display: none; }
  .as-row .asset-project { display: flex; }
}
@container assets (max-width: 520px) {
  .as-row .row-size { display: none; }
  .asset-info p > time { white-space: nowrap; }
  .asset-mark { bottom: 7px; left: 7px; font-size: 10px; }
  .asset-select { left: 8px; top: 10px; }
  .asset-info p { font-size: 11px; }
  .asset-info p > span:nth-child(2) { display: none; }
  .asset-name { font-size: 13px; }
  .asset-quick { display: none; }
}
@media (hover: none) {
  .asset-select { opacity: 1; }
  .asset-quick { display: none; }
}
</style>
