<script setup lang="ts">
import { TIMELINE_KEY, type TimelineResource } from '~/composables/useCanvasTimeline'
import StudioSelect from '../studio/StudioSelect.vue'
import { clipLight, captionLayers, scorePlan, timelineMedia, transitionDuration, transitions, type EditClip, type EditLayer, type CaptionStyle, type Transition, type ShotStats } from '~/utils/canvas-timeline'
import type { ScoreMood } from '~/utils/canvas-agent-score'
import { resolveMediaUrl } from '~/utils/media'
import { newClipId } from '~/utils/timeline'
import { vMediaHover } from '~/utils/media-hover'
import { versionTag } from '~/utils/canvas-media-name'
import { nodeCandidateDuration, nodeCandidateTime } from '~/utils/canvas-node-history'

const props = defineProps<{
  id: string
  busy: boolean
  clips: EditClip[]
  stats: WeakMap<EditClip, ShotStats>
  layers: EditLayer[]
  index: number
  time: number
  total: number
  offset: number
}>()
const emit = defineEmits<{ select: [id: string], seek: [at: number], pause: [], dragMedia: [resource?: TimelineResource] }>()
const panel = defineModel<string>('panel', { required: true })
const { t } = useI18n()
const editor = inject(TIMELINE_KEY)!
const showTimeline = ref(false)
const trackMedia = computed(() => timelineMedia(props.clips, props.layers).map(({ asset, nodeId }) => ({
  nodeId, asset: { ...asset, name: editor.names.clip({ ...asset, assetId: asset.id }) },
})))
const used = computed(() => new Set(trackMedia.value.map(r => r.asset.id || r.asset.url)))
const filter = ref('')
const query = ref('')
const sorted = ref(false)
const searching = ref(false)
const searchBox = ref<HTMLInputElement>()
const types = computed(() => [
  { value: '', label: t('canvas.timeline.any') }, { value: 'video', label: t('视频') },
  { value: 'image', label: t('图片') }, { value: 'audio', label: t('音频') },
])
const resources = computed(() => {
  const list: TimelineResource[] = showTimeline.value ? trackMedia.value : editor.resources.value
  const q = query.value.trim().toLowerCase()
  const items = list.map((resource) => {
    const { asset, nodeId } = resource
    const info = editor.names.cache.get(asset.id || 0)
    const data = nodeId && editor.names.byNode.value.get(nodeId)
    const version = versionTag(info?.node_version)
    const suffix = ' · ' + version
    const label = version && asset.name.endsWith(suffix) ? asset.name.slice(0, -suffix.length) : asset.name
    const active = asset.id && editor.names.index.value.unique.has(asset.id)
    const status = [
      active && version ? t('canvas.candidates.current') : '',
      !showTimeline.value && used.value.has(asset.id || asset.url) ? t('canvas.naming.used') : '',
    ].filter(Boolean).join(' · ') || nodeCandidateTime(info?.created_at || 0)
    const search = q && [asset.name, info?.original_name, info?.name, info?.node_name, data && data.label, data && data.model, data && data.prompt].join(' ').toLowerCase()
    return { ...resource, label, version, status, search, duration: nodeCandidateDuration(info?.duration || 0), cover: info?.cover_url }
  }).filter(({ asset, search }) => (!filter.value || filter.value === asset.type) && (!q || search.includes(q)))
  return sorted.value ? items.sort((a, b) => a.asset.name.localeCompare(b.asset.name, undefined, { numeric: true })) : items
})
function toggleSearch() {
  searching.value = !searching.value
  query.value = ''
  nextTick(() => searchBox.value?.focus())
}
watch([panel, () => trackMedia.value.length], ([tool, count]) => {
  if (tool !== 'media' || !count)
    showTimeline.value = false
})
const tools = [
  { key: 'media', icon: 'i-lucide-folder-open' },
  { key: 'caption', icon: 'i-lucide-captions' },
  { key: 'music', icon: 'i-lucide-audio-lines' },
  { key: 'transition', icon: 'i-lucide-between-horizontal-start' },
  { key: 'light', icon: 'i-lucide-blend' },
  { key: 'title', icon: 'i-lucide-type' },
]
function toolName(key: string) {
  return key === 'title' ? t('文本') : t(`canvas.timeline.${key === 'media' ? 'resources' : key}`)
}
const autoLight = computed(() => Math.max(0.7, Math.min(1.5, 0.48 / (props.stats.get(current.value!)?.light || 0.01))))
function grade(brightness: number) {
  editor.change(props.id, props.clips.map((item, i) => i === props.index ? { ...item, brightness } : item))
}
const text = ref('')
const style = ref<CaptionStyle>('classic')
const styles = ['classic', 'boxed', 'gold'] as const
const mood = ref<ScoreMood>()
const scope = ref('all')
const effectLength = ref(0.6)
const boundary = computed(() => Math.min(props.index, props.clips.length - 2))
watch(() => props.clips[boundary.value]?.transition?.duration, value => {
  if (value) effectLength.value = value
}, { immediate: true })
const current = computed(() => props.clips[props.index])
const plan = computed(() => {
  const clips = scope.value === 'clip' && current.value ? [current.value] : props.clips
  return scorePlan(clips, mood.value, clips.map(c => props.stats.get(c)).filter((s): s is ShotStats => !!s))
})
const seconds = computed(() => plan.value.lengths.reduce((a, b) => a + b, 0))
const at = computed(() => props.time >= props.total - 0.1 ? 0 : props.time)

function add(layers: EditLayer[]) {
  if (!layers.length) {
    editor.notify(t('canvas.timeline.invalidSrt'), 'error')
    return
  }
  editor.change(props.id, props.clips, [...props.layers, ...layers])
  emit('select', layers[0]!.id)
  emit('seek', layers[0]!.at)
}

function caption() {
  if (!text.value.trim() || !props.total) return
  const available = panel.value === 'caption' && scope.value === 'clip' && current.value ? current.value.end - current.value.start + props.offset - at.value : props.total - at.value
  add([{ id: newClipId(), kind: 'caption', title: panel.value === 'title', text: text.value.trim(), style: style.value, at: at.value, length: Math.min(3, available) }])
  text.value = ''
}

async function importFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file)
    importNode(await file.text())
}

function importNode(content: string) {
  const clip = current.value
  if (clip && scope.value === 'clip') {
    const offset = props.offset - clip.start
    add(captionLayers(content, style.value, props.total, offset, offset + clip.end, props.offset))
  }
  else add(captionLayers(content, style.value, props.total))
}

function music() {
  if (!seconds.value || seconds.value > 180) return
  add([{
    id: newClipId(), kind: 'sound', at: scope.value === 'clip' ? props.offset : 0,
    duration: seconds.value, length: seconds.value, source: plan.value, volume: 0.45,
    name: t(`canvas.timeline.${plan.value.mood}`),
  }])
}

function transition(type?: Transition, all = false) {
  if (boundary.value < 0) return
  const clips = props.clips.map((clip, i) => {
    if (i === props.clips.length - 1 || (!all && i !== boundary.value))
      return clip
    return { ...clip, transition: type ? { type, duration: effectLength.value } : undefined }
  })
  editor.change(props.id, clips)
  const prev = clips[boundary.value]!
  const duration = transitionDuration(prev, clips[boundary.value + 1])
  const until = props.index === boundary.value ? props.offset + prev.end - prev.start : props.offset
  emit('seek', Math.max(0, until - Math.max(0.01, duration / 2)))
}
</script>

<template>
  <nav class="cut-tabs">
    <button v-for="tool in tools" :key="tool.key" type="button" :data-tool="tool.key" :aria-pressed="panel === tool.key" :title="toolName(tool.key)" @click="panel = tool.key; emit('pause')">
      <i><UIcon :name="tool.icon" /></i><span>{{ toolName(tool.key) }}</span>
    </button>
    <button type="button" class="settings" :title="t('canvas.timeline.settings')" :aria-pressed="panel === 'settings'" @click="panel = 'settings'">
      <i><UIcon name="i-lucide-sliders-horizontal" /></i>
    </button>
  </nav>
  <aside class="cut-panel">
    <header>
      <div v-if="panel === 'media'" class="source-switch">
        <button type="button" :aria-pressed="!showTimeline" @click="showTimeline = false">{{ t('canvas.timeline.media') }}</button>
        <button type="button" :disabled="busy" @click="editor.pick(id)">{{ t('canvas.timeline.library') }}</button>
        <button v-if="trackMedia.length" type="button" :aria-pressed="showTimeline" @click="showTimeline = true">{{ t('canvas.timeline.trackMedia') }}</button>
      </div>
      <strong v-else>{{ toolName(panel) }}</strong>
    </header>
    <template v-if="panel === 'media'">
      <div class="source-tools">
        <StudioSelect v-if="!searching" v-model="filter" class="bare" size="compact" placement="auto" menu-class="cut-menu" :sr-label="t('canvas.timeline.resources')" :options="types" />
        <input v-else ref="searchBox" v-model="query" :placeholder="t('canvas.timeline.search')" @keydown.esc.stop="toggleSearch">
        <button type="button" :title="t('canvas.timeline.search')" @click="toggleSearch"><UIcon :name="searching ? 'i-lucide-x' : 'i-lucide-search'" /></button>
        <button type="button" :title="t('canvas.timeline.sort')" :aria-pressed="sorted" @click="sorted = !sorted"><UIcon name="i-lucide-sliders-horizontal" /></button>
      </div>
      <div v-if="resources.length" class="cut-grid">
        <div v-for="resource in resources" :key="resource.nodeId || resource.asset.id || resource.asset.url">
          <button
            v-media-hover="resource.asset.type === 'video' ? resolveMediaUrl(resource.asset.url) : ''"
            type="button" :disabled="busy || (!total && resource.asset.type === 'audio')"
            draggable="true" @dragstart="emit('dragMedia', resource)" @dragend="emit('dragMedia')"
            :title="t('canvas.timeline.add') + ' · ' + resource.asset.name"
            @click="editor.append(id, [resource], resource.asset.type === 'audio' ? at : undefined)"
          >
            <span class="thumb" draggable="false">
              <img v-if="resource.asset.type === 'video' && resource.cover" :src="resolveMediaUrl(resource.cover)" alt="" loading="lazy">
              <video v-else-if="resource.asset.type === 'video'" :src="resolveMediaUrl(resource.asset.url) + '#t=0.01'" muted playsinline preload="metadata" />
              <UIcon v-else-if="resource.asset.type === 'audio'" name="i-lucide-music" class="music-icon" />
              <img v-else :src="resolveMediaUrl(resource.asset.url)" alt="" loading="lazy">
              <i v-if="resource.asset.type === 'video'" class="play-icon" aria-hidden="true" />
              <UIcon name="i-lucide-circle-plus" class="add-icon" />
              <span v-if="resource.version" class="version">{{ resource.version }}</span>
              <span v-if="resource.duration" class="duration">{{ resource.duration }}</span>
            </span>
            <span class="filename">{{ resource.label }}</span>
            <span v-if="resource.status" class="media-status">{{ resource.status }}</span>
          </button>
          <button v-if="resource.asset.type !== 'audio' && total" type="button" class="overlay-add" :title="t('canvas.timeline.overlay')" :disabled="busy" @click="editor.append(id, [resource], at)">
            <UIcon name="i-lucide-picture-in-picture-2" />
          </button>
        </div>
      </div>
      <div v-else class="empty-media">
        <UIcon name="i-lucide-folder-open" />
        <p>{{ t(query || filter ? 'canvas.timeline.noMatch' : 'canvas.timeline.noMedia') }}</p>
        <button type="button" :disabled="busy" @click="editor.pick(id)"><UIcon name="i-lucide-plus" />{{ t('canvas.timeline.add') }}</button>
      </div>
    </template>
    <slot v-else-if="panel === 'settings'" />
    <p v-else-if="!total">{{ t('canvas.timeline.hint') }}</p>
    <template v-else>
      <div v-if="panel === 'music' || panel === 'caption'" class="scope-row">
        {{ t('canvas.timeline.scope') }}
        <StudioSelect v-model="scope" size="compact" placement="auto" menu-class="cut-menu" :sr-label="t('canvas.timeline.scope')" :options="['all', 'clip'].map(value => ({ value, label: t(value === 'all' ? 'canvas.timeline.all' : 'canvas.timeline.current') }))" />
      </div>
      <template v-if="panel === 'light' && current">
        <label>
          {{ t('canvas.timeline.brightness') }}
          <input type="range" min="50" max="150" step="1" :value="Math.round(clipLight(current) * 100)" @change="grade(($event.target as HTMLInputElement).valueAsNumber / 100)">
          {{ Math.round(clipLight(current) * 100) }}%
        </label>
        <button type="button" class="primary" :disabled="!stats.get(current)" @click="grade(autoLight)"><UIcon name="i-lucide-sparkles" />{{ t('canvas.timeline.auto') }}</button>
        <button type="button" @click="grade(1)">{{ t('canvas.timeline.reset') }}</button>
      </template>
      <template v-else-if="panel === 'caption' || panel === 'title'">
        <div class="style-grid">
          <button v-for="s in styles" :key="s" type="button" :class="s" :aria-pressed="s === style" @click="style = s">
            <b>Aa</b>{{ t(`canvas.timeline.${s}`) }}
          </button>
        </div>
        <textarea v-model="text" rows="3" maxlength="75" :placeholder="toolName(panel)" />
        <button type="button" class="primary" :disabled="!text.trim()" @click="caption">
          <UIcon name="i-lucide-plus" />{{ panel === 'title' ? t('canvas.timeline.addTitle') : t('canvas.timeline.addCaption') }}
        </button>
        <template v-if="panel === 'caption'">
          <label class="import">{{ t('canvas.timeline.importSrt') }}<input type="file" accept=".srt" @change="importFile"></label>
          <button v-if="current?.kind === 'video'" type="button" @click="emit('pause'); scope = 'clip'; editor.transcribe(id, index)">
            <UIcon name="i-lucide-mic" />{{ t('语音转字幕') }}
          </button>
          <p>{{ t('canvas.timeline.subtitleHint') }}</p>
          <button v-for="sub in editor.subtitles()" :key="sub.id" type="button" @click="importNode(sub.content)">
            <UIcon name="i-lucide-file-plus" />{{ sub.label }}
          </button>
        </template>
      </template>
      <template v-else-if="panel === 'music'">
        <div class="moods">
          <button v-for="key in (['auto', 'calm', 'pulse', 'cinema'] as const)" :key="key" type="button" :aria-pressed="(mood || 'auto') === key" @click="mood = key === 'auto' ? undefined : key">
            <UIcon :name="key === 'auto' ? 'i-lucide-sparkles' : 'i-lucide-music-2'" />
            {{ t(`canvas.timeline.${key}`) }}
          </button>
        </div>
        <p>{{ t('canvas.timeline.musicHint') }}</p>
        <strong>{{ t(`canvas.timeline.${plan.mood}`) }} · {{ seconds.toFixed(1) }}s</strong>
        <button type="button" class="primary" :disabled="seconds > 180" @click="music">{{ t('canvas.timeline.generate') }}</button>
        <p v-if="seconds > 180">{{ t('canvas.timeline.maxMusic') }}</p>
        <button type="button" :disabled="busy" @click="editor.pick(id, true, at)">
          <UIcon name="i-lucide-folder-open" />{{ t('canvas.timeline.audio') }}
        </button>
      </template>
      <template v-else-if="panel === 'transition'">
        <p v-if="clips.length < 2">{{ t('canvas.timeline.needTwo') }}</p>
        <template v-else>
          <strong>{{ t('canvas.timeline.transition') }} · {{ boundary + 1 }} → {{ boundary + 2 }}</strong>
          <label>
            {{ t('canvas.timeline.duration') }}
            <input v-model.number="effectLength" type="range" min="0.1" max="3" step="0.1" @change="transition(clips[boundary]?.transition?.type)">
            {{ effectLength.toFixed(1) }}
          </label>
          <div class="fx-grid">
            <button v-for="fx in transitions" :key="fx" type="button" :data-fx="fx" :aria-pressed="clips[boundary]?.transition?.type === fx" @click="transition(fx)">
              <i :class="fx" />{{ t(`canvas.timeline.${fx}`) }}
            </button>
          </div>
          <button type="button" :disabled="!clips[boundary]?.transition" @click="transition(clips[boundary]?.transition?.type, true)">{{ t('canvas.timeline.applyAll') }}</button>
          <button type="button" :disabled="!clips[boundary]?.transition" @click="transition()">{{ t('canvas.timeline.removeFx') }}</button>
        </template>
      </template>
    </template>
  </aside>
</template>
<style scoped>
.cut-tabs, .cut-panel { border-right: 1px solid var(--st-border); overflow: auto; scrollbar-width: thin; }
.cut-tabs { flex: 0 0 48px; padding: 9px 2px; display: flex; flex-direction: column; gap: 9px; scrollbar-width: none; }
.cut-panel { flex: 0 0 clamp(240px,28vw,350px); padding: 0 12px 14px; display: flex; flex-direction: column; gap: 12px; white-space: normal; }
.cut-tabs button, .cut-panel button, .import { display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 7px; padding: 7px; min-width: 0; cursor: pointer; background: var(--st-hover); }
.cut-tabs button { flex-direction: column; width: 100%; gap: 3px; padding: 0; background: transparent; font-size: 10px; line-height: 16px; }
.cut-tabs button span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.cut-tabs i { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 10px; }
.cut-tabs .settings { margin-top: auto; }
.cut-tabs button i :deep(.iconify) { font-size: 18px; }
.cut-tabs button:hover i { background: var(--st-hover); }
.cut-tabs button[aria-pressed=true] i { background: #00dffc10; color: #00dffc; }
.cut-panel button:hover:enabled, .import:hover { background: #353535; }
.cut-panel button[aria-pressed=true] { background: #00bcdb15; box-shadow: inset 0 0 0 1px #00b5d2; }
.cut-panel button:disabled { opacity: .45; cursor: default; }
.cut-panel header, .cut-panel label, .scope-row, .source-tools { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.cut-panel header { min-height: 43px; padding: 0 16px; margin: 0 -12px; border-bottom: 1px solid var(--st-border); }
.source-switch { display: flex; gap: 16px; overflow: auto; scrollbar-width: none; white-space: nowrap; }
.cut-panel .source-switch button { min-width: max-content; background: transparent; border-radius: 0; padding: 0; height: 43px; border-bottom: 1px solid transparent; box-shadow: none; font-size: 13px; color: #bbb; }
.cut-panel .source-switch button:hover:enabled { background: transparent; color: white; }
.cut-panel .source-switch button[aria-pressed=true] { border-color: white; color: white; }
.source-tools { gap: 0; }
.source-tools input { background: #222; border-radius: 6px; padding: 6px 9px; }
.source-tools button { background: transparent; color: var(--st-muted); }
.source-tools button :deep(.iconify) { font-size: 14px; }
.source-tools .bare { margin-right: auto; }
.cut-panel p { line-height: 1.65; color: var(--st-muted); }
.cut-panel input { min-width: 0; flex: 1; }
.cut-panel .import { justify-content: center; }
.import input { display: none; }
.cut-panel textarea { padding: 9px; border: 1px solid #383838; border-radius: 8px; background: #222; min-height: 78px; resize: vertical; }
.cut-panel .primary, .cut-panel .primary:hover:enabled { color: var(--st-elevated); background: var(--st-text); font-weight: 600; }
.empty-media { display: grid; justify-items: center; text-align: center; gap: 12px; margin: auto 0; padding-bottom: 54px; }
.empty-media > :deep(.iconify) { color: #666; font-size: 28px; }
.style-grid, .moods, .fx-grid, .cut-grid { display: grid; gap: 9px; grid-template-columns: repeat(2,minmax(0,1fr)); }
.style-grid { grid-template-columns: repeat(3,minmax(0,1fr)); }
.style-grid button, .fx-grid button { flex-direction: column; }
.style-grid b { font-size: 20px; }
.boxed b { background: #17191e; color: white; padding-inline: 6px; }
.gold b { color: #ffce40; text-shadow: 0 1px 2px #201c15; }
.fx-grid i { width: 100%; aspect-ratio: 2; background: linear-gradient(140deg,#2e455f,#8dc4e9); border-radius: 4px; position: relative; overflow: hidden; }
.fx-grid i::after { content: ''; position: absolute; inset: 0; background: linear-gradient(45deg,#ed9461,#ffdc91); transform: translateX(50%); }
.fx-grid .wipeleft::after { transform: translateX(50%); }
.fx-grid .wiperight::after { transform: translateX(-50%); }
.fx-grid .wipeup::after { transform: translateY(50%); }
.fx-grid .wipedown::after { transform: translateY(-50%); }
.fx-grid .fade::after { mask-image: linear-gradient(to right,transparent,#000); transform: none; }
.fx-grid .fadeblack::after, .fx-grid .fadewhite::after { transform: none; background: linear-gradient(to right,transparent,black,#efad77); }
.fx-grid .fadewhite::after { background: linear-gradient(to right,transparent,white,#efad77); }
.cut-grid { grid-template-columns: repeat(3,minmax(0,1fr)); gap: 16px 12px; }
.cut-grid > div { position: relative; min-width: 0; }
.cut-grid button { width: 100%; display: grid; grid-template-columns: minmax(0,1fr); padding: 0; background: none; text-align: left; gap: 9px; }
.cut-grid button:hover:enabled { background: none; }
.thumb { display: grid; place-items: center; position: relative; width: 100%; aspect-ratio: 1; border-radius: 14px; overflow: hidden; background: #262626; }
.thumb :is(img,video) { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
.thumb :deep(.iconify) { color: white; filter: drop-shadow(0 1px 3px #000a); }
.thumb .play-icon { position: relative; border-left: 11px solid white; border-block: 7px solid transparent; filter: drop-shadow(0 1px 3px #0009); }
.thumb .music-icon { font-size: 26px; }
.filename { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding: 0 4px; font-weight: 500; }
.cut-grid .overlay-add, .thumb .add-icon { position: absolute; top: 5px; right: 5px; opacity: 0; }
.cut-grid button.overlay-add { display: flex; right: auto; top: auto; bottom: calc(100% - 100cqi + 6px); left: 5px; width: 26px; height: 26px; background: #111b; }
.cut-grid > div { container-type: inline-size; }
.thumb .version, .thumb .duration { position:absolute; padding:2px 5px; background:#090b10bf; color:white; font:500 11px/1.3 system-ui; border-radius:5px; font-variant-numeric:tabular-nums; }
.thumb .version { top:6px; left:6px; }
.thumb .duration { bottom:6px; right:6px; }
.media-status { color:var(--st-muted); font-size:11px; margin:-6px 4px 0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
[data-skimming] .play-icon { visibility:hidden; }
.thumb .add-icon { font-size: 22px; }
.cut-grid > div:is(:hover,:focus-within) :is(.add-icon,.overlay-add) { opacity: 1; }
.cut-grid > div:is(:hover,:focus-within) .thumb::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px #ffffff70; }
@media (hover: none) { .cut-grid button.overlay-add { opacity: 1; } }
@media (max-height: 800px) {
  .cut-tabs { gap: 5px; padding-block: 3px; }
  .cut-tabs i { width: 32px; height: 32px; }
  .cut-tabs button { gap: 0; }
}
@media (max-width: 960px) {
  .cut-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .cut-panel header, .cut-panel label, .scope-row { flex-wrap: wrap; }
  .source-switch { gap: 10px; }
}
@media (max-width: 720px) {
  .cut-tabs { flex-basis: 46px; }
  .cut-panel { flex-basis: 36%; min-width: 138px; }
  .style-grid, .fx-grid, .moods { grid-template-columns: 1fr; }
  .source-tools { flex-wrap: wrap; }
  .cut-grid { gap: 8px; }
}
</style>
