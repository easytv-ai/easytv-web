<script setup lang="ts">
import { onClickOutside, useElementSize } from '@vueuse/core'
import StudioSelect from '../studio/StudioSelect.vue'
import { newClipId } from '~/utils/timeline'
import CanvasTimelinePanel from './CanvasTimelinePanel.vue'
import CanvasTimelineLayer from './CanvasTimelineLayer.vue'
import CanvasTimelineStrip from './CanvasTimelineStrip.vue'
import { TIMELINE_KEY, type TimelineMediaSource, type TimelineResource } from '~/composables/useCanvasTimeline'
import { arrangeClips, clipLight, timelineClock as clock, stepTimeline, frameMarks, roughCut, cutClip, rulerMarks, trimClip, layerRows, previewRuns, transitionDuration, type CaptionStyle, type EditLayer, type EditClip, type ShotStats } from '~/utils/canvas-timeline'
import { SPLIT_MIN_PART } from '~/utils/canvas-video-merge'
import { resolveMediaUrl } from '~/utils/media'
import type { TimelinePlayback } from '~/utils/canvas-timeline-playback'

const props = defineProps<{ id: string, label: string, clips: EditClip[], layers: EditLayer[] }>()
const { t } = useI18n()
const editor = inject(TIMELINE_KEY)!
const { host, running, canUndo, canRedo } = editor
const active = computed(() => editor.active.value === props.id)
const output = ref<HTMLElement>()
const waiting = ref(false)
const nextReady = ref(false)
const nextFailed = ref(false)
const still = ref<HTMLCanvasElement>()
const holding = ref(false)
const loadingPicture = ref(true)
const playing = ref(false)
const live = ref(false)
const liveFrame = ref<HTMLCanvasElement>()
const liveNext = ref<HTMLCanvasElement>()
const liveTransition = ref(false)
const muted = ref(false)
const expanded = ref(false)
const analyzing = ref(false)
const busy = computed(() => analyzing.value || editor.loading.value === props.id)
const time = ref(0)
const dock = ref<HTMLElement>()
const screen = ref<HTMLElement>()
const zoom = ref(1)
const extraHeight = ref(0)
const hover = ref<number>()
const track = computed(() => arrangeClips(props.clips))
const current = computed(() => track.value.items.find(item => item.until > time.value) ?? track.value.items.at(-1))
const clip = computed(() => current.value?.clip)
const preview = computed(() => hover.value === undefined ? current.value
  : track.value.items.find(item => item.until > hover.value!) ?? current.value)
const picture = computed(() => preview.value?.clip)
const runs = computed(() => previewRuns(props.clips))
const run = computed(() => preview.value && runs.value[preview.value.index])
const upcoming = computed(() => {
  if (!run.value || !active.value || (hover.value !== undefined && !picture.value?.transition)) return
  return track.value.items[run.value.after]
})
const shots = computed(() => live.value ? [] : upcoming.value ? [preview.value!, upcoming.value] : preview.value ? [preview.value] : [])
const cuts = computed(() => clip.value?.kind === 'video' && current.value && cutClip(clip.value, [time.value - current.value.offset]))
const dragging = ref<number>()
const draggedResource = shallowRef<TimelineResource>()
const dropOver = ref(false)
const rail = ref<HTMLElement>()
const head = ref<HTMLElement>()
const { width } = useElementSize(rail)
const fit = ref(0)
const monitor = ref<HTMLElement>()
const snap = ref(true)
const skimming = ref(true)
const linked = ref(false)
const exporting = ref(false)
const span = computed(() => track.value.total || (expanded.value ? 2 : 1))
const marks = computed(() => expanded.value ? frameMarks(span.value, width.value) : rulerMarks(track.value.total, width.value))
const markers = computed(() => track.value.items.flatMap(({ clip, offset }) =>
  (clip.markers || []).filter(n => n >= clip.start && n < clip.end).map(n => offset + n - clip.start)))
const allMuted = computed(() => !!clip.value && props.clips.every(c => c.muted))
const allHidden = computed(() => !!clip.value && props.clips.every(c => c.hidden))
function flipTrack(key: 'muted' | 'hidden') {
  if (!props.clips.length) return
  const value = !props.clips.every(c => c[key])
  editor.change(props.id, props.clips.map(c => ({ ...c, [key]: value })))
}
function mark() {
  const item = current.value
  if (!item) return
  const source = Math.min(item.clip.end - 0.001, time.value - item.offset + item.clip.start)
  const old = item.clip.markers || []
  const rest = old.filter(n => Math.abs(n - source) > 1 / 60)
  replace([{ ...item.clip, markers: rest.length < old.length ? rest : [...old, source] }], time.value)
}
function align(value: number, length = 0) {
  if (!expanded.value || !snap.value || !width.value) return value
  const tolerance = 7 * track.value.total / width.value
  for (const point of [0, ...markers.value, ...track.value.items.map(i => i.until)]) {
    if (Math.abs(value - point) < tolerance) return point
    if (length && Math.abs(value + length - point) < tolerance) return point - length
  }
  return value
}
async function fullPreview() {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await monitor.value?.requestFullscreen()
}
async function detach() {
  const item = current.value
  if (!item || item.clip.kind !== 'video' || busy.value) return
  pause()
  analyzing.value = true
  try {
    const { hasTimelineAudio } = await import('~/utils/canvas-video-merge.ffmpeg')
    const hasAudio = await hasTimelineAudio(resolveMediaUrl(item.clip.url))
    if (current.value !== item || !active.value) return
    if (!hasAudio) return editor.notify(t('canvas.timeline.noAudio'))
    const { start, end, url, assetId, name, volume } = item.clip
    const layer: EditLayer = {
      kind: 'sound', id: newClipId(), at: item.offset, start, duration: end - start, length: end - start,
      source: { url, assetId, sourceNodeId: item.clip.sourceNodeId }, name, volume: volume ?? 1,
    }
    editor.change(props.id, props.clips.map((c, i) => i === item.index ? { ...c, volume: 0 } : c), [...props.layers, layer])
  }
  catch {
    editor.notify(t('canvas.timeline.analysisFailed'), 'error')
  }
  finally {
    analyzing.value = false
  }
}
const railSize = computed(() => ({
  minWidth: props.clips.length * 80 + 'px',
  width: (expanded.value ? zoom.value : 1) * 100 + '%',
}))
const scrubTime = (event: MouseEvent) => {
  const rect = rail.value!.getBoundingClientRect()
  return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) * track.value.total
}
const trimDrag = ref<{
  index: number
  edge: 'start' | 'end'
  x: number
  scale: number
  original: EditClip
  draft: EditClip
}>()
// 缩放前记录播放头在视口中的位置，避免放大后需要重新寻找剪辑点。
watch(zoom, async () => {
  const el = rail.value
  const scroll = el?.parentElement
  if (!el || !scroll || !expanded.value || !track.value.total) return
  const ratio = time.value / track.value.total
  const x = el.offsetLeft + el.clientWidth * ratio - scroll.scrollLeft
  const anchor = x >= el.offsetLeft && x <= scroll.clientWidth ? x : scroll.clientWidth / 2
  await nextTick()
  scroll.scrollLeft = el.offsetLeft + el.clientWidth * ratio - anchor
})

const panel = ref('media')
const mediaSource = ref<TimelineMediaSource>('canvas')

async function openLibrary() {
  if (!active.value) {
    editor.open(props.id)
    await nextTick()
  }
  if (!active.value) return
  panel.value = 'media'
  mediaSource.value = 'library'
  if (!expanded.value) setExpanded(true)
}
const stats = shallowReactive(new WeakMap<EditClip, ShotStats>())
const visibleLayers = computed(() => props.layers.filter(layer => layer.kind !== 'caption'
  || (shownTime.value >= layer.at && shownTime.value < layer.at + layer.length)))
const selection = ref('')
const selected = computed(() => props.layers.find(layer => layer.id === selection.value))
const rows = computed(() => layerRows(props.layers, track.value.total))
const layerDrag = ref<{ id: string, x: number, at: number, start: number, length: number }>()
const shownTime = computed(() => hover.value ?? time.value)
const incoming = computed(() => {
  const item = preview.value
  if (!item?.clip.transition || !(live.value ? liveTransition.value : nextReady.value)) return
  const next = track.value.items[item.index + 1]?.clip
  const duration = transitionDuration(item.clip, next)
  if (!duration || !next || shownTime.value < item.until - duration) return
  const p = Math.max(0, Math.min(1, 1 - (item.until - shownTime.value) / duration))
  const type = item.clip.transition.type
  const inset = (1 - p) * 100 + '%'
  const masks = {
    wipeleft: '0 0 0 ' + inset, wiperight: '0 ' + inset + ' 0 0',
    wipeup: inset + ' 0 0 0', wipedown: '0 0 ' + inset + ' 0',
  }
  const flash = type === 'fadeblack' || type === 'fadewhite'
  return {
    opacity: flash ? Math.min(1, p * 2) : type === 'fade' ? p : 1,
    clipPath: type in masks ? 'inset(' + masks[type as keyof typeof masks] + ')' : '',
    background: type === 'fadewhite' ? 'white' : 'black',
    inner: flash ? Math.max(0, 2 * p - 1) : 1,
  }
})

// A playing or skimmed frame is not a selection. Only an explicitly picked item can be removed.
const picked = shallowRef<EditClip>()
const pickedIndex = computed(() => picked.value ? props.clips.indexOf(picked.value) : -1)
const hasSelection = computed(() => !!selected.value || pickedIndex.value >= 0)
const popup = ref<HTMLElement>()
const menu = ref<{ x: number, y: number }>()
const copied = shallowRef<EditClip>()
const nodeRail = ref<HTMLElement>()
const { width: nodeWidth } = useElementSize(nodeRail)
const nodeMarks = computed(() => rulerMarks(track.value.total || 4, nodeWidth.value))

function focusDock() {
  dock.value?.focus({ preventScroll: true })
}

function closeMenu() {
  menu.value = undefined
  focusDock()
}
onClickOutside(popup, () => { menu.value = undefined })

function pickClip(index: number, event?: MouseEvent) {
  const item = track.value.items[index]
  if (!item) return
  menu.value = undefined
  selection.value = ''
  picked.value = item.clip
  const at = event?.detail && rail.value ? scrubTime(event) : item.offset
  void seek(Math.max(item.offset, Math.min(at, item.until - 0.001)))
  focusDock()
}

async function openNodeTrack(index?: number, event?: MouseEvent) {
  if (!editor.editable(props.id)) return
  editor.open(props.id)
  await nextTick()
  if (index !== undefined) pickClip(index)
  else focusDock()
  if (event) await showMenu(event)
}

async function showMenu(event: MouseEvent) {
  pause()
  hover.value = undefined
  menu.value = { x: event.clientX, y: event.clientY }
  await nextTick()
  if (!popup.value || !menu.value) return
  const box = popup.value.getBoundingClientRect()
  menu.value.x = Math.max(6, Math.min(event.clientX, window.innerWidth - box.width - 6))
  const above = event.clientY + box.height + 6 > window.innerHeight
  menu.value.y = Math.max(6, above ? event.clientY - box.height : event.clientY)
  popup.value.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
}

function removePicked() {
  if (!hasSelection.value || busy.value) return
  closeMenu()
  pause()
  hover.value = undefined
  if (selected.value) {
    removeLayer()
    return
  }
  const index = pickedIndex.value
  const item = track.value.items[index]
  if (!item) return
  picked.value = undefined
  const clips = props.clips.slice()
  clips.splice(index, 1)
  editor.change(props.id, clips)
  void seek(item.offset)
}

function copyPicked(cut = false) {
  if (!picked.value || pickedIndex.value < 0 || busy.value) return
  copied.value = { ...picked.value }
  if (cut) removePicked()
  else closeMenu()
}

function pasteClip() {
  if (!copied.value || busy.value) return
  closeMenu()
  const clips = props.clips.slice()
  const index = (pickedIndex.value >= 0 ? pickedIndex.value : current.value?.index ?? -1) + 1
  clips.splice(index, 0, { ...copied.value })
  editor.change(props.id, clips)
  nextTick(() => pickClip(index))
}

function clearPick() {
  picked.value = undefined
  selection.value = ''
  menu.value = undefined
}

watch(active, clearPick)
watch(() => props.clips, () => {
  if (pickedIndex.value < 0) picked.value = undefined
  menu.value = undefined
})

function pictureStyle(source: EditClip) {
  return { visibility: source.hidden ? 'hidden' as const : undefined, filter: clipLight(source) === 1 ? undefined : 'brightness(' + clipLight(source) + ')' }
}

function selectLayer(id: string) {
  picked.value = undefined
  selection.value = id
  const layer = props.layers.find(item => item.id === id)
  if (layer) panel.value = 'settings'
}

function patchLayer(layer: EditLayer, patch: Partial<EditLayer>) {
  const next = { ...layer, ...patch } as EditLayer
  const max = next.kind === 'sound' ? next.duration : next.kind === 'overlay' && next.clip.kind === 'video'
    ? next.clip.end - next.clip.start : track.value.total
  next.at = Math.max(0, Math.min(next.at, track.value.total - 0.1))
  next.length = Math.min(Math.max(next.length, 0.1), max, track.value.total - next.at)
  editor.change(props.id, props.clips, props.layers.map(item => item.id === next.id ? next : item))
  if (patch.at !== undefined || time.value < next.at || time.value >= next.at + next.length)
    void seek(next.at)
}

function removeLayer() {
  editor.change(props.id, props.clips, props.layers.filter(layer => layer.id !== selection.value))
  selection.value = ''
}

function dragLayer(event: PointerEvent, layer: EditLayer) {
  if (event.type === 'pointerdown') {
    if (event.button !== 0) return
    const el = event.currentTarget as HTMLElement
    el.setPointerCapture(event.pointerId)
    selectLayer(layer.id)
    layerDrag.value = { id: layer.id, x: event.clientX, start: layer.at, at: layer.at, length: layer.length }
    void seek(Math.min(layer.at + layer.length - 0.001, Math.max(layer.at, scrubTime(event))))
    return
  }
  const drag = layerDrag.value
  if (!drag || drag.id !== layer.id) return
  if (event.type === 'pointermove') {
    const shift = (event.clientX - drag.x) / width.value * track.value.total
    drag.at = Math.max(0, Math.min(track.value.total - drag.length, align(Math.round((drag.start + shift) * 100) / 100, drag.length)))
  }
  else {
    if (event.type === 'pointerup' && Math.abs(drag.at - drag.start) > 0.005)
      patchLayer(layer, { at: drag.at })
    layerDrag.value = undefined
  }
}

function numberValue(event: Event, fallback: number) {
  const el = event.target as HTMLInputElement
  const value = el.valueAsNumber
  el.value = String(fallback)
  return Number.isFinite(value) ? value : fallback
}

function chooseBoundary(index: number, until: number) {
  clearPick()
  panel.value = 'transition'
  void seek(until - Math.max(0.001, transitionDuration(props.clips[index]!, props.clips[index + 1]) / 2))
}

watch(() => props.layers, (layers, before) => {
  const added = layers.find(layer => !before.some(old => old.id === layer.id))
  if (added && expanded.value && !(panel.value === 'media' && mediaSource.value === 'library'))
    selectLayer(layers.find(layer => layer.id === selection.value && !before.some(old => old.id === layer.id))?.id ?? added.id)
  if (!selected.value)
    selection.value = ''
})

let frame = 0
let lastTick = 0
let revision = 0
let playback: TimelinePlayback | undefined
let audio: AudioContext | undefined
let realtime: Promise<typeof import('~/utils/canvas-timeline-playback')> | undefined

function releasePlayback() {
  playback?.dispose()
  playback = undefined
}

function canPreview() {
  const item = current.value
  return active.value && item && time.value < track.value.total && runs.value[item.index]!.after < props.clips.length
    && props.clips.some(c => c.kind === 'video') && typeof VideoDecoder !== 'undefined'
    && typeof AudioDecoder !== 'undefined' && typeof AudioContext !== 'undefined'
}

async function preparePlayback(version: number) {
  if (playback || !canPreview()) return
  realtime ??= import('~/utils/canvas-timeline-playback')
  const { TimelinePlayback } = await realtime
  if (version !== revision || playback) return
  playback = new TimelinePlayback(props.clips.map(c => ({ ...c, url: resolveMediaUrl(c.url) })), time.value)
}

// Warm the current cut while the editor is idle. Avoid decoding each pointer move.
watch(() => active.value && !playing.value ? [current.value, time.value] : undefined, (position, before, cleanup) => {
  if (!position || !canPreview()) return
  const version = revision
  const timer = window.setTimeout(() => void preparePlayback(version).catch(releasePlayback), before ? 80 : 0)
  cleanup(() => window.clearTimeout(timer))
}, { immediate: true, flush: 'post' })

function closePlayback() {
  releasePlayback()
  void audio?.close()
  audio = undefined
}

function currentVideo() {
  return output.value?.querySelector<HTMLVideoElement>('.main-shot > video') ?? undefined
}

function pause(keepPrepared = false) {
  revision++
  if (!keepPrepared || playing.value) releasePlayback()
  playing.value = false
  waiting.value = false
  currentVideo()?.pause()
  cancelAnimationFrame(frame)
}

// Prefer a full, uncropped frame of the target cut. Keep the previous visible
// picture only until the new source has supplied its first frame.
function holdFrame(previous?: HTMLVideoElement) {
  const canvas = still.value
  const item = preview.value
  if (!canvas || item?.clip.kind !== 'video') return
  const clip = item.clip
  const target = clip.start + shownTime.value - item.offset
  const cached = editor.frames.nearest(resolveMediaUrl(clip.url), clip, target)
  const source = cached ?? (previous && previous.readyState >= 2 ? previous : undefined)
  if (!source) return
  const width = 'videoWidth' in source ? source.videoWidth : source.width
  const height = 'videoHeight' in source ? source.videoHeight : source.height
  if (!width || !height) return
  const scale = Math.min(1, 640 / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height)
  holding.value = true
}

watch(() => run.value?.key, () => {
  // During playback the incoming element already has its first frame.
  if (playing.value || live.value) {
    loadingPicture.value = holding.value = false
    return
  }
  loadingPicture.value = true
  if (picture.value?.kind === 'video') holdFrame(currentVideo())
  else holding.value = false
})

function stripReady(clip: EditClip) {
  if (loadingPicture.value && clip === picture.value) holdFrame()
}

function frameReady(player: HTMLVideoElement) {
  if (!player.seeking && player.readyState >= 2) {
    loadingPicture.value = false
    holding.value = false
  }
}

function prepareNext() {
  const media = output.value?.querySelector<HTMLVideoElement | HTMLImageElement>('.incoming > :is(video, img)')
  nextReady.value = false
  nextFailed.value = false
  if (!media || !upcoming.value) return
  if (media instanceof HTMLImageElement) {
    nextReady.value = media.complete && media.naturalWidth > 0
    nextFailed.value = media.complete && !media.naturalWidth
    return
  }
  nextFailed.value = !!media.error
  const target = upcoming.value.clip.start
  if (media.readyState >= 1 && Math.abs(media.currentTime - target) >= 0.001)
    media.currentTime = target
  nextReady.value = !media.seeking && media.readyState >= 2
}
// A backwards scrub can turn the previous main player into the standby.
watch(upcoming, prepareNext, { flush: 'post' })

function mediaReady(event: Event) {
  const player = currentVideo()
  if (player && player === event.target) {
    if (event.type === 'loadedmetadata') syncVideo()
    else frameReady(player)
  }
  else prepareNext()
}

function syncVideo() {
  const player = currentVideo()
  const item = preview.value
  if (!item || !player || player.readyState < 1)
    return
  const target = Math.min(item.clip.end - 0.001, item.clip.start + shownTime.value - item.offset)
  if (Math.abs(player.currentTime - target) < 0.001) {
    frameReady(player)
    return
  }
  player.currentTime = target
}

async function seek(seconds: number, play = false) {
  pause(play && playback?.start === seconds)
  hover.value = undefined
  const version = revision
  time.value = Math.max(0, Math.min(seconds, track.value.total))
  if (!play || !canPreview()) live.value = false
  if (play && canPreview()) {
    // Resume the device inside the user gesture, in parallel with fetching the first frames.
    playing.value = waiting.value = true
    try {
      audio ??= new AudioContext({ latencyHint: 'interactive' })
      await Promise.all([audio.resume(), preparePlayback(version)])
      if (version !== revision) return
      if (playback) {
        tickLive()
        return
      }
    }
    catch {
      if (version !== revision) return
      releasePlayback()
    }
    live.value = false
  }
  await nextTick()
  if (version !== revision || !current.value)
    return
  syncVideo()
  if (!play || !active.value)
    return
  playing.value = true
  waiting.value = false
  await playCurrent(version)
}

function tickLive() {
  if (!playing.value || !playback || !audio || !liveFrame.value || !liveNext.value) return
  try {
    const state = playback.tick(audio, muted.value, liveFrame.value, liveNext.value)
    if (!state) {
      void seek(track.value.total)
      return
    }
    waiting.value = state.waiting
    if (!state.waiting) {
      live.value = true
      holding.value = loadingPicture.value = false
      liveTransition.value = state.incoming
      time.value = state.time
      revealHead()
    }
    frame = requestAnimationFrame(tickLive)
  }
  catch {
    // Unsupported codec or unreadable cross-origin bytes: resume native playback
    // from the same timeline position, without silently advancing the next clip.
    const version = revision
    releasePlayback()
    live.value = false
    waiting.value = true
    nextTick(() => {
      if (version !== revision) return
      syncVideo()
      waiting.value = false
      void playCurrent(version)
    })
  }
}

async function playCurrent(version: number) {
  try {
    await currentVideo()?.play()
    if (version === revision) {
      lastTick = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }
  catch {
    if (version === revision)
      playbackError()
  }
}

function playbackError() {
  pause()
  if (active.value)
    editor.notify(t('canvas.timeline.readError'), 'error')
}

function tick(now: number) {
  const item = current.value
  if (!playing.value || !item)
    return
  const player = currentVideo()
  const next = player ? item.offset + player.currentTime - item.clip.start : time.value + (now - lastTick) / 1000
  lastTick = now
  const boundary = upcoming.value?.offset ?? track.value.total
  if (waiting.value || player?.ended || next >= boundary) {
    if (!upcoming.value) {
      void seek(track.value.total)
      return
    }
    player?.pause()
    if (nextFailed.value) return playbackError()
    if (!nextReady.value) {
      waiting.value = true
      frame = requestAnimationFrame(tick)
      return
    }
    waiting.value = false
    time.value = boundary
    const version = revision
    nextTick(() => {
      if (version === revision) void playCurrent(version)
    })
    return
  }
  time.value = Math.max(item.offset, next)
  revealHead()
  frame = requestAnimationFrame(tick)
}

function revealHead() {
  if (head.value && rail.value) {
    const scroll = rail.value.parentElement!
    const x = head.value.offsetLeft + rail.value.offsetLeft
    if (x < scroll.scrollLeft + rail.value.offsetLeft || x > scroll.scrollLeft + scroll.clientWidth - 20)
      scroll.scrollLeft = x - scroll.clientWidth / 3
  }
}

function navigate(seconds: number) {
  clearPick()
  void seek(seconds)
  nextTick(revealHead)
  focusDock()
}

function step(direction: -1 | 1, byCut = false) {
  navigate(stepTimeline(track.value, time.value, direction, byCut))
}

function split() {
  if (!cuts.value || busy.value) return
  clearPick()
  replace(cuts.value, time.value)
  focusDock()
}

function toggle() {
  if (playing.value)
    pause()
  else if (clip.value)
    void seek(time.value >= track.value.total ? 0 : time.value, true)
}

watch(() => props.clips, () => void seek(time.value))
watch(active, (open) => {
  expanded.value = false
  void seek(0)
  if (!open) closePlayback()
  if (open) nextTick(focusDock)
})
watch(hover, () => {
  if (!playing.value) {
    live.value = false
    nextTick(syncVideo)
  }
}, { flush: 'post' })

function setExpanded(value: boolean) {
  pause(true)
  hover.value = undefined
  clearPick()
  exporting.value = false
  expanded.value = value
  nextTick(() => {
    dock.value?.focus({ preventScroll: true })
    head.value?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}

function closeExport(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null))
    exporting.value = false
}

function exportVideo() {
  setExpanded(false)
  editor.render(props.id, props.clips)
}

function skim(event: PointerEvent) {
  if ((!expanded.value || skimming.value) && !playing.value && !event.buttons && event.pointerType === 'mouse' && !trimDrag.value && dragging.value === undefined)
    hover.value = scrubTime(event)
}

function resize(event: PointerEvent) {
  const el = event.currentTarget as HTMLElement
  if (event.type === 'pointerdown') {
    el.setPointerCapture(event.pointerId)
    return
  }
  if (el.hasPointerCapture(event.pointerId))
    extraHeight.value = Math.min(window.innerHeight * 0.3, Math.max(0, extraHeight.value + el.getBoundingClientRect().top - event.clientY))
}
onBeforeUnmount(() => {
  pause()
  closePlayback()
})

function scrub(event: PointerEvent) {
  const el = event.currentTarget as HTMLElement
  if (event.type === 'pointerdown')
    el.setPointerCapture(event.pointerId)
  if (!el.hasPointerCapture(event.pointerId))
    return
  clearPick()
  void seek(align(scrubTime(event)))
}

function replace(parts: EditClip[], at = current.value?.offset ?? 0) {
  const item = current.value
  if (!item)
    return
  const list = props.clips.slice()
  list.splice(item.index, 1, ...parts)
  editor.change(props.id, list)
  void seek(at)
}

function trim(edge: 'start' | 'end', event: Event) {
  const item = clip.value
  if (!item)
    return
  const input = event.target as HTMLInputElement
  const value = input.valueAsNumber
  input.value = String(item[edge])
  if (!Number.isFinite(value))
    return
  replace([trimClip(item, edge, value)])
}

function startTrim(event: PointerEvent, index: number, edge: 'start' | 'end') {
  clearPick()
  picked.value = props.clips[index]
  focusDock()
  const item = track.value.items[index]!
  const el = event.currentTarget as HTMLElement
  el.setPointerCapture(event.pointerId)
  void seek(item.offset)
  trimDrag.value = {
    index, edge, x: event.clientX, scale: rail.value!.getBoundingClientRect().width / track.value.total,
    original: item.clip, draft: item.clip,
  }
}

function dragTrim(event: PointerEvent) {
  const drag = trimDrag.value
  if (!drag)
    return
  const delta = (event.clientX - drag.x) / drag.scale
  const value = Math.round((drag.original[drag.edge] + delta) * 100) / 100
  drag.draft = trimClip(drag.original, drag.edge, value)
  const player = currentVideo()
  if (player && player.readyState >= 1)
    player.currentTime = Math.max(0, drag.draft[drag.edge] - (drag.edge === 'end' ? 0.001 : 0))
}

function finishTrim(commit: boolean) {
  const drag = trimDrag.value
  trimDrag.value = undefined
  if (commit && drag && props.clips[drag.index] === drag.original && drag.draft.end - drag.draft.start !== drag.original.end - drag.original.start) {
    const list = props.clips.slice()
    list[drag.index] = drag.draft
    editor.change(props.id, list)
    const item = arrangeClips(list).items[drag.index]!
    void seek(drag.edge === 'end' ? item.until - 0.001 : item.offset)
  }
  else syncVideo()
}

function clipStyle(item: ReturnType<typeof arrangeClips>['items'][number]) {
  const drag = trimDrag.value
  if (drag?.index !== item.index)
    return { width: item.length / track.value.total * 100 + '%' }
  const length = drag.draft.end - drag.draft.start
  return {
    width: length * drag.scale + 'px',
    marginLeft: drag.edge === 'start' ? (item.length - length) * drag.scale + 'px' : '',
  }
}

function move(from: number, to: number) {
  dragging.value = undefined
  if (to < 0 || to >= props.clips.length || from === to)
    return
  const list = props.clips.slice()
  list.splice(to, 0, ...list.splice(from, 1))
  const next = arrangeClips(list)
  const layers = expanded.value && linked.value ? props.layers.map(layer => {
    const owner = track.value.items.find(item => layer.at >= item.offset && layer.at + layer.length <= item.until + 0.001)
    const target = owner && next.items.find(item => item.clip === owner.clip)
    return owner && target ? { ...layer, at: target.offset + layer.at - owner.offset } : layer
  }) : undefined
  editor.change(props.id, list, layers)
  void seek(next.items[to]!.offset)
}

async function smartCut(rough = false) {
  const item = clip.value
  if (!item || item.kind !== 'video' || busy.value)
    return
  pause()
  analyzing.value = true
  try {
    const { detectTimelineCuts } = await import('~/utils/canvas-video-merge.ffmpeg')
    const times = await detectTimelineCuts({ ...item, url: resolveMediaUrl(item.url) })
    if (!active.value || item !== clip.value)
      return
    const parts = rough ? roughCut(item, times) : cutClip(item, times)
    if (parts)
      replace(parts)
    else
      editor.notify(t('canvas.timeline.noCuts'))
  }
  catch {
    editor.notify(t('canvas.timeline.analysisFailed'), 'error')
  }
  finally {
    analyzing.value = false
  }
}

function drop(event: DragEvent) {
  dropOver.value = false
  const resource = draggedResource.value
  if (resource) {
    draggedResource.value = undefined
    if (rail.value?.contains(event.target as Node))
      void editor.append(props.id, [resource], resource.asset.type === 'audio' ? scrubTime(event) : undefined)
    return
  }
  const files = Array.from(event.dataTransfer?.files || [])
  if (files.length)
    void editor.append(props.id, files)
}

function keydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return
  if (menu.value && event.key === 'Escape') {
    closeMenu()
    return
  }
  if (event.key === 'Escape') {
    if (exporting.value) {
      exporting.value = false
      return
    }
    if (trimDrag.value)
      finishTrim(false)
    else if (expanded.value)
      setExpanded(false)
    else
      editor.active.value = ''
    return
  }
  if (trimDrag.value || layerDrag.value || (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select, [role=listbox], [role=combobox]'))))
    return
  if (!event.ctrlKey && !event.metaKey && !event.altKey && !menu.value && clip.value) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      step(event.key === 'ArrowLeft' ? -1 : 1, event.shiftKey)
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      navigate(event.key === 'Home' ? 0 : track.value.total)
      return
    }
    if (event.key.toLowerCase() === 's' && !event.shiftKey) {
      event.preventDefault()
      if (!event.repeat) split()
      return
    }
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    if (!event.repeat) removePicked()
  }
  else if ((event.ctrlKey || event.metaKey) && ['c', 'x', 'v'].includes(event.key.toLowerCase())) {
    event.preventDefault()
    if (event.repeat) return
    if (event.key.toLowerCase() === 'v') pasteClip()
    else copyPicked(event.key.toLowerCase() === 'x')
  }
  else if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 's' && picked.value?.kind === 'video') {
    event.preventDefault()
    closeMenu()
    if (picked.value.volume !== 0 && picked.value === clip.value) void detach()
  }
  else if (event.code === 'Space') {
    event.preventDefault()
    toggle()
  }
  else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    if (event.shiftKey)
      editor.redo()
    else
      editor.undo()
  }
}
</script>

<template>
  <Teleport v-if="active && host" :to="expanded ? 'body' : host">
    <section
      ref="dock"
      class="cut-dock nowheel"
      :class="{ 'is-over': dropOver, expanded }"
      :aria-label="label"
      tabindex="-1"
      @pointerdown.stop
      @dblclick.stop
      @contextmenu.stop.prevent
      @keydown.stop="keydown"
      @dragover.stop.prevent="dropOver = true"
      @dragleave.self="dropOver = false"
      @drop.stop.prevent="drop"
    >
      <div v-if="!expanded" class="cut-resize" @pointerdown="resize" @pointermove="resize" />
      <template v-else>
        <header class="cut-top">
          <img src="/images/logo.svg" alt="EasyTV" width="21" height="21"><strong>{{ label }}</strong>
          <div class="export-wrap" @focusout="closeExport">
            <button type="button" class="cut-export" :disabled="!clip || busy || running" :aria-expanded="exporting" @click="exporting = !exporting">
              {{ t('canvas.timeline.export') }}<UIcon name="i-lucide-chevron-down" />
            </button>
            <button v-if="exporting" type="button" class="export-choice" @click="exportVideo">
              <UIcon name="i-lucide-arrow-up-from-line" />MP4 · 720p · 30 fps
            </button>
          </div>
          <button type="button" :title="t('canvas.timeline.back')" @click="setExpanded(false)">
            <UIcon name="i-lucide-x" />
          </button>
        </header>
        <div class="cut-stage">
          <CanvasTimelinePanel
            :id="id" v-model:panel="panel" v-model:source="mediaSource" :busy="busy" :clips="clips" :layers="layers" :stats="stats"
            :index="current?.index ?? 0" :time="time" :total="track.total" :offset="current?.offset ?? 0"
            @pause="pause" @select="selection = $event" @seek="seek($event)"
            @drag-media="draggedResource = $event; dropOver = false"
          >
            <div v-if="selected" class="cut-details layer-details">
              <strong>{{ t(`canvas.timeline.${selected.kind}`) }}</strong>
              <template v-if="selected.kind === 'caption'">
                <input class="caption-text" type="text" maxlength="75" :aria-label="t('canvas.timeline.caption')" :value="selected.text" @change="patchLayer(selected, { text: ($event.target as HTMLInputElement).value.trim() || selected.text })">
                <StudioSelect
                  size="compact" menu-class="cut-menu" placement="auto" :model-value="selected.style" :sr-label="t('canvas.timeline.caption')"
                  :options="['classic', 'boxed', 'gold'].map(value => ({ value, label: t(`canvas.timeline.${value}`) }))"
                  @update:model-value="patchLayer(selected, { style: $event as CaptionStyle })"
                />
              </template>
              <label>{{ t('canvas.timeline.at') }}<input type="number" min="0" step="0.1" :value="+selected.at.toFixed(3)" @change="patchLayer(selected, { at: numberValue($event, selected.at) })"></label>
              <label>{{ t('canvas.timeline.duration') }}<input type="number" min="0.1" step="0.1" :value="+selected.length.toFixed(3)" @change="patchLayer(selected, { length: numberValue($event, selected.length) })"></label>
              <template v-if="selected.kind === 'overlay'">
                <label v-for="key in (['x', 'y', 'size'] as const)" :key="key">
                  {{ key === 'size' ? t('canvas.timeline.size') : key.toUpperCase() }}
                  <input type="range" :min="key === 'size' ? 0.1 : 0" max="1" step="0.01" :value="selected[key]" @change="patchLayer(selected, { [key]: numberValue($event, 0) })">
                </label>
              </template>
              <label v-if="selected.kind === 'sound' || (selected.kind === 'overlay' && selected.clip.kind === 'video')">
                {{ t('canvas.timeline.volume') }}<input type="range" min="0" max="1" step="0.01" :value="selected.volume" @change="patchLayer(selected, { volume: numberValue($event, selected.volume) })">
              </label>
              <button type="button" :aria-pressed="!!selected.disabled" :title="t('canvas.timeline.toggle')" @click="patchLayer(selected, { disabled: !selected.disabled })">
                <UIcon :name="selected.disabled ? 'i-lucide-eye-off' : 'i-lucide-eye'" />
              </button>
              <button type="button" :title="t('canvas.timeline.remove')" @click="removePicked"><UIcon name="i-lucide-trash-2" /></button>
            </div>
            <div v-else-if="clip" class="cut-details">
              <strong v-if="clip">{{ editor.names.clip(clip) }}</strong>
              <template v-if="current && clip">
                <label v-if="clip.kind === 'video'">
                  {{ t('canvas.timeline.in') }}
                  <input type="number" min="0" :max="clip.end - SPLIT_MIN_PART" step="0.1" :value="+clip.start.toFixed(3)" @change="trim('start', $event)">
                </label>
                <label>
                  {{ t(clip.kind === 'image' ? 'canvas.timeline.duration' : 'canvas.timeline.out') }}
                  <input type="number" :min="clip.start + SPLIT_MIN_PART" :max="clip.kind === 'image' ? undefined : clip.duration" step="0.1" :value="+clip.end.toFixed(3)" @change="trim('end', $event)">
                </label>
                <label v-if="clip.kind === 'video'">
                  {{ t('canvas.timeline.volume') }}<input type="range" min="0" max="1" step="0.01" :value="clip.volume ?? 1" @change="replace([{ ...clip, volume: numberValue($event, 1) }], time)">
                </label>
                <button type="button" :disabled="!current.index" :title="t('canvas.timeline.left')" @click="move(current.index, current.index - 1)">
                  <UIcon name="i-lucide-arrow-left" />
                </button>
                <button type="button" :disabled="current.index === clips.length - 1" :title="t('canvas.timeline.right')" @click="move(current.index, current.index + 1)">
                  <UIcon name="i-lucide-arrow-right" />
                </button>
                <button type="button" :title="t('canvas.timeline.remove')" @click="pickClip(current.index); removePicked()">
                  <UIcon name="i-lucide-trash-2" />
                </button>
              </template>
            </div>
            <p v-else>{{ t('canvas.timeline.hint') }}</p>
          </CanvasTimelinePanel>
          <div class="cut-monitor">
            <div ref="monitor" class="monitor-view" @dblclick="fullPreview">
              <div ref="screen" class="cut-screen" :style="{ transform: fit ? 'scale(' + fit + ')' : '' }" />
            </div>
            <div class="monitor-controls">
              <button type="button" :disabled="!clip" :title="t('canvas.timeline.markerHint')" @click="mark"><UIcon name="i-lucide-circle-plus" />{{ t('canvas.timeline.marker') }}</button>
              <StudioSelect v-model="fit" size="compact" class="bare" menu-class="cut-menu" placement="auto" :sr-label="t('canvas.timeline.fit')" :options="[0, 0.5, 0.75, 1.25, 1.5].map(value => ({ value, label: value ? value * 100 + '%' : t('canvas.timeline.fit') }))" />
              <button type="button" :title="t(muted ? 'canvas.timeline.unmute' : 'canvas.timeline.mute')" @click="muted = !muted">
                <UIcon :name="muted ? 'i-lucide-volume-x' : 'i-lucide-volume-2'" />
              </button>
              <button type="button" :title="t('canvas.timeline.fullscreen')" @click="fullPreview"><UIcon name="i-lucide-maximize" /></button>
            </div>
          </div>
        </div>
      </template>
      <div class="cut-controls">
        <div class="cut-actions">
          <strong v-if="!expanded" :title="label">{{ label }}</strong>
          <button type="button" :disabled="!canUndo" :title="t('canvas.timeline.undo')" @click="editor.undo()">
            <UIcon name="i-lucide-undo-2" />
          </button>
          <button type="button" :disabled="!canRedo" :title="t('canvas.timeline.redo')" @click="editor.redo()">
            <UIcon name="i-lucide-redo-2" />
          </button>
          <i />
          <button
            type="button" class="remove-clip" :disabled="busy || !hasSelection" :title="t('canvas.timeline.remove') + ' (Del)'"
            :aria-label="t('canvas.timeline.remove')" @click="removePicked"
          >
            <UIcon name="i-lucide-trash-2" />
          </button>
          <button type="button" :disabled="!cuts || busy" :title="t('canvas.timeline.split') + ' (S)'" aria-keyshortcuts="S" @click="split">
            <UIcon name="i-lucide-square-split-horizontal" />
          </button>
          <button type="button" :disabled="clip?.kind !== 'video' || busy" :title="t('canvas.timeline.smart')" @click="smartCut()">
            <UIcon :name="analyzing ? 'i-lucide-loader-circle' : 'i-lucide-scissors-line-dashed'" :class="{ 'animate-spin': analyzing }" />
            <span class="cut-caption">{{ t('canvas.timeline.smart') }}</span>
          </button>
          <template v-if="expanded">
            <button type="button" :title="t('canvas.timeline.detach')" :disabled="clip?.kind !== 'video' || clip.volume === 0 || busy" @click="detach">
              <UIcon name="i-lucide-audio-lines" /><span class="cut-caption">{{ t('canvas.timeline.detach') }}</span>
            </button>
            <button type="button" :title="t('canvas.timeline.roughHint')" :disabled="clip?.kind !== 'video' || busy || !!layers.length" @click="smartCut(true)">
              <UIcon name="i-lucide-clapperboard" /><span class="cut-caption">{{ t('canvas.timeline.rough') }}</span>
            </button>
          </template>
        </div>
        <div class="cut-transport">
          <time :class="{ skimming: hover !== undefined }">{{ clock(shownTime, true) }}</time>
          <button
            v-if="expanded" type="button" class="frame-step" :disabled="!clip || time <= 0"
            :title="t('canvas.timeline.previousFrame') + ' (←) · ' + t('canvas.timeline.previousCut') + ' (Shift + ←)'"
            aria-keyshortcuts="ArrowLeft Shift+ArrowLeft" @click="step(-1, $event.shiftKey)"
          ><UIcon name="i-lucide-step-back" /></button>
          <button type="button" :disabled="!clip" :title="t(playing ? 'canvas.timeline.pause' : '播放') + ' (Space)'" @click="toggle">
            <i v-if="expanded && !playing" class="play-triangle" aria-hidden="true" />
            <UIcon v-else :name="playing ? 'i-lucide-pause' : 'i-lucide-play'" />
          </button>
          <button
            v-if="expanded" type="button" class="frame-step" :disabled="!clip || time >= track.total"
            :title="t('canvas.timeline.nextFrame') + ' (→) · ' + t('canvas.timeline.nextCut') + ' (Shift + →)'"
            aria-keyshortcuts="ArrowRight Shift+ArrowRight" @click="step(1, $event.shiftKey)"
          ><UIcon name="i-lucide-step-forward" /></button>
          <span>{{ clock(track.total, true) }}</span>
        </div>
        <div class="cut-actions">
          <template v-if="expanded">
            <button type="button" class="mode" :aria-pressed="snap" :title="t('canvas.timeline.snap')" @click="snap = !snap"><UIcon name="i-lucide-magnet" /></button>
            <button type="button" class="mode" :aria-pressed="skimming" :title="t('canvas.timeline.skim')" @click="skimming = !skimming"><UIcon name="i-lucide-scan-line" /></button>
            <button type="button" class="mode" :aria-pressed="linked" :title="t('canvas.timeline.link')" @click="linked = !linked"><UIcon name="i-lucide-link" /></button>
            <i />
            <button type="button" :disabled="zoom <= 1" :title="t('canvas.timeline.zoom') + ' −'" @click="zoom = Math.max(1, zoom - 0.5)"><UIcon name="i-lucide-minus" /></button>
            <input v-model.number="zoom" type="range" min="1" max="8" step="0.25" :aria-label="t('canvas.timeline.zoom')">
            <button type="button" :disabled="zoom >= 8" :title="t('canvas.timeline.zoom') + ' +'" @click="zoom = Math.min(8, zoom + 0.5)"><UIcon name="i-lucide-plus" /></button>
            <i />
          </template>
          <button type="button" :aria-expanded="expanded" :title="t(expanded ? 'canvas.timeline.back' : 'canvas.timeline.more')" @click="setExpanded(!expanded)">
            <UIcon :name="expanded ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'" />
            <span v-if="!expanded" class="cut-caption">{{ t(expanded ? 'canvas.timeline.back' : 'canvas.timeline.more') }}</span>
          </button>
          <button v-if="!expanded" type="button" :title="t(muted ? 'canvas.timeline.unmute' : 'canvas.timeline.mute')" @click="muted = !muted">
            <UIcon :name="muted ? 'i-lucide-volume-x' : 'i-lucide-volume-2'" />
          </button>
          <i v-if="!expanded" />
          <button v-if="!expanded" type="button" :title="t('关闭')" @click="editor.active.value = ''">
            <UIcon name="i-lucide-x" />
          </button>
        </div>
      </div>
      <div class="cut-scroll">
        <div ref="rail" class="cut-rail" :style="railSize" @pointermove="skim" @pointerleave="hover = undefined">
          <div v-if="expanded" class="marker-line" @pointermove.stop>
            <button type="button" :disabled="!clip" :title="t('canvas.timeline.markerHint')" @click="mark"><UIcon name="i-lucide-circle-plus" /></button>
            <button v-for="n in markers" :key="n" type="button" class="flag" :style="{ left: n / span * 100 + '%' }" :title="clock(n, true)" @click="navigate(n)">
              <UIcon name="i-lucide-bookmark" />
            </button>
          </div>
          <div class="cut-ruler" :style="{ marginBottom: expanded ? '0' : 25 + extraHeight + 'px' }" @pointerdown="scrub" @pointermove="scrub">
            <span v-for="n in marks" :key="n" :style="{ left: n / span * 100 + '%' }">{{ Number.isInteger(n) ? clock(n) : Math.round(n * 30) % 30 + 'f' }}</span>
          </div>
          <div class="lane-stack" @contextmenu.self.prevent="copied && showMenu($event)">
            <template v-if="expanded">
              <div v-for="(row, r) in rows" :key="r" class="cut-lane">
                <button
                  v-for="layer in row" :key="layer.id" type="button" :class="[layer.kind, { off: layer.disabled }]"
                  :aria-pressed="selection === layer.id"
                  :style="{ left: (layerDrag?.id === layer.id ? layerDrag.at : layer.at) / track.total * 100 + '%', width: layer.length / track.total * 100 + '%' }"
                  @pointerdown.prevent.stop="dragLayer($event, layer)"
                  @pointermove.stop="dragLayer($event, layer)"
                  @pointerup.stop="dragLayer($event, layer)"
                  @pointercancel.stop="dragLayer($event, layer)"
                  @click.stop="selectLayer(layer.id); focusDock()"
                  @contextmenu.stop.prevent="selectLayer(layer.id); showMenu($event)"
                >
                  <UIcon :name="layer.kind === 'caption' ? 'i-lucide-captions' : layer.kind === 'overlay' ? 'i-lucide-layers' : 'i-lucide-music'" />
                  <span>{{ layer.kind === 'caption' ? layer.text : layer.kind === 'overlay' ? editor.names.clip(layer.clip) : 'url' in layer.source ? editor.names.clip({ ...layer.source, name: layer.name }) : layer.name }}</span>
                </button>
              </div>
            </template>
            <div v-if="expanded && clips.length > 1" class="seams">
              <button
                v-for="item in track.items.slice(0, -1)" :key="item.index" type="button"
                :title="t(`canvas.timeline.${item.clip.transition?.type || 'transition'}`)"
                :style="{ left: item.until / track.total * 100 + '%' }"
                :class="{ applied: item.clip.transition }"
                @click="chooseBoundary(item.index, item.until)"
              >
                <UIcon :name="item.clip.transition ? 'i-lucide-blend' : 'i-lucide-plus'" />
              </button>
            </div>
            <div class="main-lane">
              <div v-if="expanded" class="gutter" @pointermove.stop>
                <button type="button" :aria-pressed="allMuted" :title="t(allMuted ? 'canvas.timeline.unmute' : 'canvas.timeline.mute')" @click="flipTrack('muted')">
                  <UIcon :name="allMuted ? 'i-lucide-volume-x' : 'i-lucide-volume-2'" />
                </button>
                <button type="button" :aria-pressed="allHidden" :title="t('canvas.timeline.toggle')" @click="flipTrack('hidden')">
                  <UIcon :name="allHidden ? 'i-lucide-eye-off' : 'i-lucide-eye'" />
                </button>
              </div>
              <div v-if="clip" class="cut-track">
                <button
                  v-for="item in track.items"
                  :key="item.index"
                  type="button"
                  :draggable="!trimDrag"
                  :aria-pressed="pickedIndex === item.index"
                  :class="{ selected: pickedIndex === item.index }"
                  :style="clipStyle(item)"
                  :aria-label="editor.names.clip(item.clip)"
                  :title="editor.names.clip(item.clip) + ' · ' + clock(item.length, true)"
                  @dragstart="dragging = item.index"
                  @dragend="dragging = undefined; dropOver = false"
                  @drop.prevent="dragging !== undefined && move(dragging, item.index)"
                  @click="pickClip(item.index, $event)"
                  @contextmenu.stop.prevent="pickClip(item.index); showMenu($event)"
                  @dblclick="panel = 'settings'"
                >
                  <CanvasTimelineStrip :clip="item.clip" @ready="stripReady" @measured="(source, info) => stats.set(source, info)" />
                  <span v-if="trimDrag?.index === item.index" class="cut-duration">{{ (trimDrag.draft.end - trimDrag.draft.start).toFixed(2) }}s</span>
                  <span v-else-if="expanded && (pickedIndex === item.index || item.length * width / span >= 110)" class="cut-duration clip-info">
                    {{ clock(item.length, true) }} · {{ editor.names.clip(item.clip) }}
                  </span>
                  <span
                    v-for="edge in (['start', 'end'] as const)"
                    :key="edge"
                    class="cut-handle"
                    :class="edge"
                    :title="t(edge === 'start' ? 'canvas.timeline.in' : 'canvas.timeline.out')"
                    @pointerdown.prevent.stop="startTrim($event, item.index, edge)"
                    @pointermove.stop="dragTrim"
                    @pointerup.stop="finishTrim(true)"
                    @pointercancel="finishTrim(false)"
                    @click.stop
                    @dragstart.prevent.stop
                  />
                </button>
              </div>
              <button v-else type="button" class="cut-empty" :disabled="busy" @contextmenu.stop.prevent="copied && showMenu($event)" @click="openLibrary">
                <UIcon :name="busy ? 'i-lucide-loader-circle' : 'i-lucide-film'" :class="{ 'animate-spin': busy }" />
                {{ t(busy ? 'canvas.timeline.loading' : 'canvas.timeline.empty') }}
              </button>
            </div>
          </div>
          <div v-if="hover !== undefined && track.total" class="cut-hover" :style="{ left: hover / track.total * 100 + '%' }" />
          <div ref="head" class="cut-head" :style="{ left: (track.total ? time / track.total * 100 : 0) + '%' }" @pointerdown="scrub" @pointermove="scrub">
            <b :style="{ transform: time === 0 ? 'none' : time >= track.total ? 'translateX(-100%)' : undefined }">{{ clock(time, true) }}</b>
          </div>
        </div>
      </div>
    </section>
  </Teleport>
  <Teleport v-if="active && menu" to="body">
    <div
      ref="popup" role="menu" class="clip-popup nowheel nodrag" :aria-label="t('canvas.timeline.actions')"
      :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
      @pointerdown.stop @click.stop @contextmenu.stop.prevent @keydown.stop="keydown"
    >
      <template v-if="pickedIndex >= 0">
        <button type="button" role="menuitem" :disabled="busy" @click="copyPicked()">{{ t('canvas.timeline.copy') }}<kbd>Ctrl+C</kbd></button>
        <button type="button" role="menuitem" :disabled="busy" @click="copyPicked(true)">{{ t('canvas.timeline.cut') }}<kbd>Ctrl+X</kbd></button>
      </template>
      <button v-if="copied" type="button" role="menuitem" :disabled="busy" @click="pasteClip">{{ t('canvas.timeline.paste') }}<kbd>Ctrl+V</kbd></button>
      <button v-if="hasSelection" type="button" role="menuitem" :disabled="busy" @click="removePicked">{{ t('canvas.timeline.delete') }}<kbd>Del</kbd></button>
      <template v-if="pickedIndex >= 0 && picked?.kind === 'video'">
        <hr>
        <button type="button" role="menuitem" :disabled="busy || picked.volume === 0" @click="closeMenu(); detach()">{{ t('canvas.timeline.detach') }}<kbd>Ctrl+Shift+S</kbd></button>
        <button type="button" role="menuitem" :disabled="busy" @click="closeMenu(); smartCut()">{{ t('canvas.timeline.smart') }}</button>
      </template>
    </div>
  </Teleport>
  <div
    v-if="!active" ref="nodeRail" class="node-film nodrag nopan nowheel"
    @pointerdown.stop @click.stop="openNodeTrack()" @dblclick.stop
  >
    <div class="node-marks">
      <span v-for="n in nodeMarks" :key="n" :style="{ left: n / (track.total || 4) * 100 + '%' }">{{ clock(n) }}</span>
    </div>
    <div v-if="clips.length" class="node-reel">
      <button
        v-for="item in track.items" :key="item.index" type="button"
        :style="{ width: item.length / track.total * 100 + '%' }" :aria-label="editor.names.clip(item.clip)"
        @click.stop="openNodeTrack(item.index)" @contextmenu.stop.prevent="openNodeTrack(item.index, $event)"
      >
        <CanvasTimelineStrip :clip="item.clip" :node-fraction="item.length / track.total" @ready="stripReady" />
      </button>
    </div>
    <button v-else type="button" class="node-empty" @click.stop="openLibrary"><UIcon name="i-lucide-film" />{{ t('canvas.timeline.empty') }}</button>
  </div>
  <Teleport :disabled="!screen" :to="screen || 'body'">
    <div class="cut-preview" :class="{ filled: picture, 'with-film': !active, pending: picture?.kind === 'video' && loadingPicture && !holding }">
      <div v-if="picture" ref="output" class="output-frame">
        <canvas v-show="live" ref="liveFrame" width="1280" height="720" class="cut-still" :style="pictureStyle(picture)" />
        <div v-show="live && incoming && upcoming" class="live-transition" :style="{ opacity: incoming?.opacity, background: incoming?.background, clipPath: incoming?.clipPath }">
          <canvas ref="liveNext" width="1280" height="720" :style="{ ...(upcoming && pictureStyle(upcoming.clip)), opacity: incoming?.inner }" />
        </div>
        <canvas v-show="holding" ref="still" class="cut-still" :style="pictureStyle(picture)" aria-hidden="true" />
        <div
          v-for="(shot, i) in shots" :key="runs[shot.index]!.key"
          :class="i ? 'incoming' : 'main-shot'"
          :style="i ? { opacity: incoming?.opacity ?? 0, background: incoming?.background, clipPath: incoming?.clipPath } : { opacity: holding ? 0 : undefined }"
        >
          <video
            v-if="shot.clip.kind === 'video'"
            :src="resolveMediaUrl(shot.clip.url)" :muted="!!i || muted || !!shot.clip.muted" :volume="shot.clip.volume ?? 1"
            :style="{ ...pictureStyle(shot.clip), opacity: i ? incoming?.inner : undefined }"
            playsinline :preload="active ? 'auto' : 'metadata'" @loadedmetadata="mediaReady"
            @loadeddata="mediaReady" @seeked="mediaReady" @canplay="mediaReady" @playing="mediaReady" @error="i ? prepareNext() : playbackError()"
          />
          <img
            v-else :src="resolveMediaUrl(shot.clip.url)" :alt="editor.names.clip(shot.clip)" draggable="false"
            :style="{ ...pictureStyle(shot.clip), opacity: i ? incoming?.inner : undefined }"
            @load="i && prepareNext()" @error="i ? prepareNext() : playbackError()"
          >
        </div>
        <CanvasTimelineLayer
          v-for="layer in visibleLayers" :key="layer.id" :layer="layer" :playing="playing && !waiting" :muted="muted" :time="shownTime"
        />
      </div>
      <template v-else-if="!screen">
        <UIcon name="i-lucide-clapperboard" class="size-7" />
        <span>{{ t('canvas.timeline.hint') }}</span>
        <button v-if="editor.editable(id)" type="button" class="nodrag" @pointerdown.stop @click.stop="openLibrary">
          <UIcon name="i-lucide-plus" />{{ t('canvas.timeline.add') }}
        </button>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.clip-popup {
  position: fixed; z-index: 430; min-width: 200px; max-width: calc(100vw - 12px);
  max-height: calc(100dvh - 12px); overflow: auto; padding: 5px;
  background: #202020; color: #f5f5f5; border: 1px solid #353535; border-radius: 12px;
  box-shadow: 0 8px 24px #0005; font-size: 12px;
}
.clip-popup button { width: 100%; padding: 8px 9px; cursor: pointer; border-radius: 6px; display: flex; justify-content: space-between; gap: 20px; align-items: center; }
.clip-popup button:hover:enabled, .clip-popup button:focus-visible { background: #343434; outline: none; }
.clip-popup button:disabled { opacity: .42; cursor: default; }
.clip-popup kbd { color: #aaa; font: inherit; }
.clip-popup hr { border-color: #363636; margin: 3px; }
.node-film { position: absolute; inset: auto 0 0; height: 26%; padding: 0 10px 8px; background: var(--st-node); color: var(--st-muted); font-size: 10px; cursor: pointer; display: flex; flex-direction: column; }
.cut-preview.with-film { bottom: 26%; }
.node-marks { position: relative; height: 34%; margin-inline: 14px; display: flex; align-items: center; font-variant-numeric: tabular-nums; }
.node-marks span { position: absolute; transform: translateX(-50%); }
.node-reel, .node-empty { flex: 1; min-height: 0; display: flex; border-radius: 6px; overflow: hidden; }
.node-reel { background: var(--st-hover); }
.node-reel button { position: relative; background: transparent; cursor: pointer; overflow: hidden; }
.node-reel button:hover::after { content: ''; position: absolute; inset: 0; border: 2px solid #00ccec; border-radius: 5px; }
.node-empty { align-items: center; gap: 6px; width: 100%; border: 1px dashed var(--st-border); padding: 0 8px; text-align: left; cursor: pointer; }
.cut-dock .remove-clip { flex-shrink: 0; }
.cut-dock .cut-actions .remove-clip:hover:enabled { color: #ff7777; background: #f5535318; }
.cut-preview {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--st-muted);
  font-size: 12px;
}
.cut-preview.filled { background: var(--color-black); container-type: size; }
.cut-preview.pending { background: var(--st-hover); }
.cut-preview.pending .main-shot { opacity: 0; }
.output-frame { position: relative; width: min(100cqw, 177.77778cqh); aspect-ratio: 16/9; overflow: hidden; pointer-events: none; }
.cut-still { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: var(--color-black); }
.main-shot, .incoming, .live-transition { position: absolute; inset: 0; }
.live-transition canvas { width: 100%; height: 100%; }
.cut-lane { position: relative; height: 32px; background: var(--st-hover); border-radius: 6px; margin-bottom: 5px; }
.cut-lane button { position: absolute; height: 100%; color: #fff; justify-content: flex-start; border-radius: 5px; cursor: grab; overflow: hidden; touch-action: none; padding: 0 6px; }
.cut-lane button span { text-overflow: ellipsis; overflow: hidden; }
.cut-lane button.caption { background: #7850ae; }
.cut-lane button.sound { background: #097763; }
.cut-lane button.overlay { background: #2963a4; }
.cut-lane button[aria-pressed=true] { box-shadow: inset 0 0 0 2px #61e6ff; }
.cut-lane button.off { opacity: .45; }
.seams { position: relative; z-index: 1; }
.seams button { position: absolute; transform: translate(-50%, 19px); color: #fff; background: #24282d; border: 1px solid #ffffff66; height: 26px; width: 24px; }
.seams button.applied, .seams button:hover:enabled { background: #09758e; }
.cut-preview :is(video, img) { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
.cut-preview button, .cut-dock button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 8px;
  height: 30px;
  border-radius: 7px;
  color: var(--st-text);
  cursor: pointer;
}
.cut-preview button { padding: 0 12px; background: var(--st-hover); }
.cut-preview button:hover { background: var(--st-border); }
.cut-dock {
  container-type: inline-size;
  position: absolute;
  z-index: 16;
  bottom: 12px;
  left: max(84px, calc(var(--chat-inset-left, 0px) + 14px));
  right: calc(var(--chat-inset-right, 0px) + 20px);
  background: var(--st-elevated);
  border: 1px solid var(--st-border);
  box-shadow: var(--st-shadow-soft);
  border-radius: 18px;
  color: var(--st-text);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  outline: none;
  overflow: hidden;
}
.cut-dock.is-over { border-color: var(--st-accent); }
.cut-dock button:disabled { opacity: .38; cursor: default; }
.cut-dock :is(.cut-actions,.cut-transport,.cut-top,.cut-details) button:hover:enabled, .cut-dock button[aria-expanded=true] { background: var(--st-hover); }
.cut-controls, .cut-actions, .cut-transport, .cut-details, .cut-details label { display: flex; align-items: center; gap: 5px; }
.cut-controls { padding: 9px 14px; justify-content: space-between; border-bottom: 1px solid var(--st-border); }
.cut-actions { flex: 1; }
.cut-actions:last-child { justify-content: flex-end; }
.cut-actions strong { padding: 3px 7px; max-width: 106px; text-overflow: ellipsis; overflow: hidden; border-radius: 5px; background: var(--st-hover); color: var(--st-text-soft); }
.cut-actions i { height: 13px; width: 1px; background: var(--st-border); margin: 0 4px; }
.cut-dock :deep(.iconify) { font-size: 16px; flex-shrink: 0; }
.cut-transport { gap: 6px; font-size: 13px; font-weight: 600; }
.cut-transport time.skimming { color: var(--st-accent); }
.cut-transport button.frame-step { padding-inline: 5px; color: var(--st-text); }
.cut-transport button.frame-step :deep(.iconify) { font-size: 16px; }
.cut-dock button:focus-visible { outline: 2px solid var(--st-accent); outline-offset: -2px; }
.cut-transport > span { color: var(--st-muted); }
.cut-transport button :deep(.iconify) { color: inherit; font-size: 20px; }
.cut-resize { position: absolute; inset: 0 0 auto; height: 6px; cursor: ns-resize; touch-action: none; }
.cut-dock.expanded {
  --st-text: #f3f3f3;
  --st-elevated: #161616;
  --st-card: #101010;
  --st-border: #282828;
  --st-muted: #949494;
  --st-hover: #252525;
  --st-chip-bg: #292929;
  --st-chip-border: #525252;
  --gutter: 90px;
  position: fixed; inset: 0; z-index: 80; border: none; border-radius: 0;
  display: flex; flex-direction: column; background: #161616; color-scheme: dark;
  scrollbar-color: #474747 transparent;
}
.cut-dock.expanded.is-over { box-shadow: inset 0 0 0 2px #00c4de; }
.cut-top { display: flex; align-items: center; gap: 12px; padding: 0 10px; flex: none; height: 43px; background: #111; }
.cut-top img { filter: grayscale(1); }
.cut-top strong { font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
.export-wrap { position: relative; margin-left: auto; }
.cut-dock .cut-top .cut-export, .cut-dock .cut-top .cut-export:hover:enabled { height: 28px; background: #fafafa; color: #101010; padding: 0 14px; }
.cut-top .cut-export :deep(.iconify) { font-size: 12px; }
.cut-top .export-choice { position: absolute; right: 0; top: 34px; background: #292929; z-index: 4; border: 1px solid #444; padding: 0 14px; height: 40px; box-shadow: 0 8px 20px #0006; }
.cut-stage { display: flex; flex: 0 0 calc(61dvh - 43px); min-height: 0; border-block: 1px solid var(--st-border); border-radius: 16px 16px 0 0; overflow: hidden; }
.cut-monitor { flex: 1; position: relative; min-width: 0; }
.monitor-view { position: absolute; inset: 0 0 32px; container-type: size; display: grid; place-items: center; overflow: hidden; }
.cut-screen { position: relative; width: min(100cqw - 48px, (100cqh - 54px) * 16 / 9); aspect-ratio: 16/9; background: #000; }
.monitor-view:fullscreen .cut-screen { width: min(100cqw, 177.77778cqh); transform: none !important; }
.monitor-controls { display: flex; align-items: center; position: absolute; inset: auto 12px 0; gap: 8px; height: 48px; }
.monitor-controls > button:first-child { margin-right: auto; }
.monitor-controls button, .monitor-controls :deep(.studio-select__trigger) { color: var(--st-muted); }
.monitor-controls button:hover:enabled { color: white; background: var(--st-hover); }
.cut-dock.expanded .cut-controls { padding: 7px 12px; height: 48px; flex: none; }
.expanded .cut-actions { gap: 4px; min-width: 0; }
.expanded .cut-actions button { height: 32px; }
.expanded .cut-actions .mode, .expanded .cut-actions button[aria-expanded=true] { background: transparent; }
.expanded .cut-actions .mode[aria-pressed=true] { background: #2b2b2b; }
.expanded .cut-actions input { width: 82px; }
.play-triangle { width: 20px; height: 20px; background: currentColor; clip-path: polygon(16% 6%, 93% 50%, 16% 94%); }
.expanded .cut-scroll { flex: 1; min-height: 0; padding-inline: var(--gutter) 25px; overflow: auto; overscroll-behavior: contain; }
.expanded .cut-rail { padding: 0; min-height: 100%; display: flex; flex-direction: column; }
.marker-line { position: relative; height: 26px; flex: none; }
.marker-line::before { content: ''; position: absolute; inset: auto -25px 0 calc(-1 * var(--gutter)); background: var(--st-border); height: 1px; }
.marker-line button { position: sticky; left: 0; width: 23px; padding: 0; height: 25px; }
.marker-line button:disabled { opacity: 1; }
.marker-line button :deep(.iconify), .gutter button :deep(.iconify), .monitor-controls button :deep(.iconify) { font-size: 14px; }
.marker-line button.flag { position: absolute; transform: translateX(-50%); color: #49e8ff; width: 14px; }
.expanded .cut-ruler { background: none; border: none; height: 29px; padding-top: 6px; flex: none; }
.expanded .cut-ruler span:first-child { display: none; }
.expanded .cut-ruler span::before { content: ''; position: absolute; right: calc(100% + 14px); top: 6px; width: 2px; height: 2px; background: #454545; }
.expanded .cut-head { top: 30px; z-index: 2; }
.expanded .cut-head b { transform: translateX(-50%); line-height: 14px; }
.expanded .cut-hover { top: 28px; }
.expanded .lane-stack { margin: auto 0; padding: 12px 0 26px; }
.expanded .main-lane { margin-left: calc(-1 * var(--gutter)); display: flex; align-items: center; }
.gutter { flex: 0 0 var(--gutter); display: flex; position: sticky; left: calc(-1 * var(--gutter)); z-index: 3; align-self: stretch; align-items: center; justify-content: space-evenly; background: #161616; }
.gutter button[aria-pressed=true] { color: #00d9fa; }
.expanded .cut-track, .expanded .cut-empty { flex: 1; min-width: 0; }
.expanded .cut-track { height: 64px; }
.cut-dock.expanded .cut-empty { background: #222; color: #808080; height: 46px; padding-left: 13px; border-radius: 6px; }
.expanded .cut-empty :deep(.iconify) { font-size: 13px; }
.cut-details { display: flex; flex-wrap: wrap; gap: 10px; }
.cut-details strong { overflow: hidden; text-overflow: ellipsis; width: 100%; white-space: nowrap; }
.cut-details label { width: 100%; justify-content: space-between; }
.cut-details input { background: var(--st-hover); color: var(--st-text); border: 1px solid #353535; border-radius: 6px; padding: 6px; width: 82px; }
.cut-details input.caption-text { width: 100%; }
.cut-details input[type=number] { appearance: textfield; }
.cut-details input::-webkit-inner-spin-button, .cut-details input::-webkit-outer-spin-button { appearance: none; }
.expanded :deep(input[type=range]) { appearance: none; border: none; padding: 0; height: 18px; cursor: pointer; background: transparent; }
.expanded :deep(input[type=range]::-webkit-slider-runnable-track) { height: 2px; background: #616161; border-radius: 2px; }
.expanded :deep(input[type=range]::-webkit-slider-thumb) { appearance: none; width: 9px; height: 9px; margin-top: -3.5px; background: #fff; border-radius: 50%; }
.expanded :deep(input[type=range]::-moz-range-track) { height: 2px; background: #616161; }
.expanded :deep(input[type=range]::-moz-range-thumb) { width: 9px; height: 9px; border: 0; background: white; border-radius: 50%; }
.expanded :deep(.studio-select.is-compact) { min-width: 0; width: auto; max-width: 100%; }
.expanded :deep(.studio-select.is-compact .studio-select__trigger) { height: 30px; font-size: 12px; background: #252525; border: 1px solid #383838; border-radius: 7px; padding-inline: 10px; }
.expanded :deep(.studio-select.bare .studio-select__trigger) { background: transparent; border-color: transparent; padding-inline: 3px; gap: 4px; }
.expanded :deep(.studio-select .studio-select__chevron) { width: 12px; height: 12px; }
.expanded :deep(.studio-select .studio-select__trigger:focus-visible) { outline: 1px solid #00c4de; }
@container (max-width: 1220px) {
  .expanded .cut-caption { display: none; }
  .expanded .cut-actions { gap: 2px; }
}
@container (max-width: 950px) {
  .expanded .cut-actions button { padding-inline: 4px; }
  .expanded .cut-actions i { display: none; }
  .expanded .cut-actions input { width: 48px; }
  .cut-transport { gap: 5px; }
  .monitor-controls { gap: 2px; inset-inline: 3px; }
}
@media (max-width: 720px) {
  .cut-dock.expanded { --gutter: 52px; }
  .gutter button { padding: 4px; }
  .monitor-controls > button:first-child { font-size: 0; gap: 0; }
  .cut-dock.expanded .cut-controls { height: auto; padding: 4px; }
  .cut-screen { width: min(100cqw - 12px, (100cqh - 90px) * 16 / 9); }
}
.cut-hover { position: absolute; width: 1px; inset-block: 22px 0; background: #e8a646; pointer-events: none; }
.cut-scroll { position: relative; overflow-x: auto; padding-inline: 22px; scrollbar-width: thin; }
.cut-rail { position: relative; padding-bottom: 19px; }
.cut-ruler {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  height: 24px;
  padding-top: 2px;
  margin-bottom: 25px;
  color: var(--st-muted);
  border-bottom: 1px solid var(--st-border);
  background: repeating-linear-gradient(to right, var(--st-border) 0 1px, transparent 1px 2.5%) bottom / 100% 4px no-repeat;
  font-size: 10px;
  cursor: ew-resize;
  touch-action: none;
}
.cut-ruler span { position: absolute; transform: translateX(-50%); }
.cut-head { position: absolute; inset-block: 3px 0; pointer-events: none; width: 1px; background: var(--st-text); cursor: ew-resize; touch-action: none; }
.cut-head::before { pointer-events: none; content: ''; position: absolute; inset: 0 -4px; }
.cut-head b { pointer-events: auto; display: block; transform: translateX(-50%); width: max-content; padding: 2px 4px; font-size: 10px; background: var(--st-text); color: var(--st-card); border-radius: 4px; }
.cut-track, .cut-dock .cut-empty { display: flex; height: 50px; }
.cut-dock .cut-empty { width: 100%; background: var(--st-hover); justify-content: flex-start; color: var(--st-muted); padding-left: 16px; }
.cut-dock .cut-empty:hover:enabled { color: var(--st-text); }
.cut-track button {
  height: 100%;
  overflow: hidden;
  position: relative;
  justify-content: flex-start;
  padding: 0;
  border: 2px solid var(--st-elevated);
  background: var(--st-hover);
  cursor: grab;
}
.cut-track button { flex: none; min-width: 0; }
.cut-track button.selected { border-color: #00bddd; }
.cut-duration { position: absolute; top: 1px; left: 5px; max-width: min(75%, 220px); text-overflow: ellipsis; overflow: hidden; padding: 2px 6px; border-radius: 4px; font-size: 10px; background: #101218be; color: white; pointer-events: none; }
.clip-info { top: auto; bottom: 3px; left: 11px; max-width: calc(100% - 22px); }
.cut-handle { position: absolute; top: 0; bottom: 0; width: min(10px, 30%); cursor: ew-resize; touch-action: none; opacity: 0; background: #00bddd; }
.cut-handle::before { content: ''; position: absolute; top: 30%; bottom: 30%; left: 40%; width: 2px; border-radius: 2px; background: #07344c; }
.cut-handle.start { left: 0; }
.cut-handle.end { right: 0; }
.selected .cut-handle, .cut-track button:hover .cut-handle { opacity: 1; }
.expanded .cut-lane button { height: 100%; }
@media (max-height: 800px) {
  .expanded .lane-stack { padding: 3px 0; }
  .expanded .cut-track { height: 48px; }
  .expanded .seams button { transform: translate(-50%, 11px); }
  .expanded .cut-lane { height: 23px; margin-bottom: 3px; font-size: 11px; }
}
@container (max-width: 930px) {
  .cut-caption, .cut-actions strong { display: none; }
}
@container (max-width: 760px) {
  .cut-dock.expanded .cut-controls { height: auto; flex-wrap: wrap; gap: 0; }
  .expanded .cut-actions { flex: none; }
  .expanded .cut-transport { width: 100%; justify-content: center; order: -1; }
}
@container (max-width: 600px) {

  .cut-details strong { display: none; }
  .cut-actions input { width: 56px; }
  .cut-actions { gap: 0; }

  .cut-controls { flex-wrap: wrap; padding: 5px; gap: 0; }
  .cut-actions { gap: 0; flex: none; }
  .cut-actions i { display: none; }
  .cut-actions button { padding-inline: 6px; }
  .cut-transport { width: 100%; justify-content: center; order: -1; }
  .cut-dock .cut-empty { white-space: normal; text-align: left; }
}
@media (max-width: 640px) {
  .cut-dock { left: 8px; right: 8px; bottom: 8px; z-index: 61; }
}
</style>

<style>
.studio-select__menu.cut-menu {
  --st-text: #eee;
  --st-pop: #242424;
  --st-border: #393939;
  --st-hover: #343434;
  --st-scroll: #555;
  --st-shadow: 0 10px 30px #0006;
  border-radius: 10px;
  padding: 4px;
}
.studio-select__menu.cut-menu .studio-select__option { font-size: 12px; border-radius: 6px; }
.studio-select__menu.cut-menu .studio-select__option.is-on { color: #4de7f8; }
</style>
