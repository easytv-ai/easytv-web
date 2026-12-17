<script setup lang="ts">
import { Handle, Position, useVueFlow } from '@vue-flow/core'
import type { NodeProps } from '@vue-flow/core'
import type { CanvasFlowData } from '~/utils/canvas-group'
import type { CanvasNodeData, CanvasNodeKind } from '~/utils/canvas-node-kinds'
import { canvasFitMediaSize, canvasMediaSizeClose, canvasNodeIcon, videoPlayerCrop } from '~/utils/canvas-node-kinds'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'
import CanvasAudioPlayer from '~/components/canvas/CanvasAudioPlayer.vue'
import CanvasVideoPlayer from '~/components/canvas/CanvasVideoPlayer.vue'

const { t } = useI18n()
const { findNode, updateNode } = useVueFlow()

/** 成片像素出来后按编辑器同一套长边对齐改卡片，9:16 不再停在 16:9 占位上 */
function fitToPixels(width: number, height: number) {
  if (!width || !height || data.value.kind === 'group')
    return
  const kind = node.value?.kind
  if (kind !== 'image' && kind !== 'video' && kind !== 'panorama')
    return
  const crop = kind === 'video' ? node.value?.cropRect : null
  const pixels = crop?.width && crop?.height ? { width: crop.width, height: crop.height } : { width, height }
  const next = canvasFitMediaSize(pixels.width, pixels.height)
  const current = findNode(props.id)
  const box = {
    w: Number(current?.dimensions?.width) || Number(current?.width) || 0,
    h: Number(current?.dimensions?.height) || Number(current?.height) || 0,
  }
  if (box.w > 0 && box.h > 0 && canvasMediaSizeClose(next, box))
    return
  updateNode(props.id, {
    width: next.w,
    height: next.h,
    style: { ...(current?.style as Record<string, string> | undefined), width: `${next.w}px`, height: `${next.h}px` },
  })
}

function onImageLoad(event: Event) {
  const img = event.target as HTMLImageElement
  measuredSize.value = `${img.naturalWidth} × ${img.naturalHeight}`
  fitToPixels(img.naturalWidth, img.naturalHeight)
}

function onVideoLoaded(event: Event) {
  const video = event.target as HTMLVideoElement
  if (video.videoWidth && video.videoHeight)
    measuredSize.value = `${video.videoWidth} × ${video.videoHeight}`
}

/** 分享页只读节点：卡片本身不叠文案，图/视频/音频都能直接看、播。 */
const props = defineProps<NodeProps<CanvasFlowData> & {
  processView?: boolean
  inspected?: boolean
  previewMode?: 'off' | 'hover' | 'selected'
}>()
const emit = defineEmits<{ inspect: [], hoverVideo: [on: boolean] }>()
const measuredSize = ref('')

function inspectNode() {
  if (props.processView)
    emit('inspect')
}

const data = computed(() => props.data)
const isGroup = computed(() => data.value.kind === 'group')
const node = computed(() => isGroup.value ? null : data.value as CanvasNodeData & { sizeLabel?: string, generated?: boolean })
const kind = computed(() => node.value?.kind || 'text')

const imageSrc = computed(() => {
  const d = node.value
  if (!d)
    return ''
  const raw = ((d.kind === 'director' ? d.previewUrl : d.content) || '').trim()
  if ((d.kind !== 'image' && d.kind !== 'panorama' && d.kind !== 'director') || !raw || !isMediaUrl(raw))
    return ''
  return resolveMediaUrl(raw)
})

const markInkSrc = computed(() => {
  const url = node.value?.markInkUrl?.trim() || ''
  if ((kind.value !== 'image' && kind.value !== 'panorama') || !imageSrc.value || !url || !isMediaUrl(url))
    return ''
  return resolveMediaUrl(url)
})

const videoSrc = computed(() => {
  const d = node.value
  if (!d || d.kind !== 'video')
    return ''
  const raw = (d.content || '').trim()
  return raw && isMediaUrl(raw) ? resolveMediaUrl(raw) : ''
})

const audioSrc = computed(() => {
  const d = node.value
  if (!d || d.kind !== 'audio')
    return ''
  const raw = (d.content || '').trim()
  return raw && isMediaUrl(raw) ? resolveMediaUrl(raw) : ''
})

const isBlank = computed(() => {
  if (!node.value || node.value.kind === 'text')
    return false
  return !imageSrc.value && !videoSrc.value && !audioSrc.value
})

const hasText = computed(() => Boolean((node.value?.content || '').replace(/<[^>]+>/g, ' ').trim()))

const copyText = computed(() => {
  const d = node.value
  if (!d || d.kind === 'text')
    return ''
  return String(d.talking?.script || d.prompt || '').trim()
})

const textStyle = computed(() => {
  const d = node.value
  if (!d || d.kind !== 'text')
    return undefined
  return { fontSize: `${d.fontSize || 16}px` } as Record<string, string>
})

const stageTone = computed(() => {
  const d = node.value
  if (!d || d.kind !== 'text' || !d.color)
    return undefined
  return { background: d.color }
})

const tagText = computed(() => node.value?.label || t('节点'))
const tagIcon = computed(() => canvasNodeIcon(kind.value as CanvasNodeKind))

const { open: openShareMedia } = useShareMediaPreview()
const textPreviewOpen = ref(false)
const textModalBody = ref('')

function openImage() {
  openShareMedia('image', imageSrc.value, copyText.value)
}

function openAudio() {
  openShareMedia('audio', audioSrc.value, copyText.value)
}

function openCopy(text = '') {
  const body = String(text || '').trim()
  if (!body.replace(/<[^>]+>/g, ' ').trim())
    return
  textModalBody.value = body
  textPreviewOpen.value = true
}

function onTextPreviewKeydown(event: KeyboardEvent) {
  event.stopPropagation()
  if (event.key === 'Escape')
    textPreviewOpen.value = false
}

watch(textPreviewOpen, (on) => {
  if (!import.meta.client)
    return
  if (on)
    window.addEventListener('keydown', onTextPreviewKeydown, true)
  else
    window.removeEventListener('keydown', onTextPreviewKeydown, true)
})
onUnmounted(() => window.removeEventListener('keydown', onTextPreviewKeydown, true))
</script>

<template>
  <div v-if="isGroup" :class="processView ? 'cgroup' : 'share-group'">
    <span v-if="processView" class="cgroup__name" :title="data.label">
      <span class="process-label">{{ data.label }}</span>
    </span>
    <span v-else class="share-group__label">{{ data.label }}</span>
  </div>
  <div
    v-else
    class="cnode is-stage nodrag"
    @click="inspectNode"
    :class="{
      'is-on': inspected,
      'nopan': !processView,
      'is-text': kind === 'text',
      'is-image': kind === 'image' || kind === 'panorama',
      'is-panorama': kind === 'panorama',
      'is-video': kind === 'video',
      'is-audio': kind === 'audio',
      'is-director': kind === 'director',
      'has-prompt': (kind === 'text' && hasText) || Boolean(imageSrc || videoSrc || audioSrc),
      'is-blank': isBlank,
    }"
  >
    <p class="cnode__tag">
      <span class="cnode__tag-name">
        <UIcon :name="tagIcon" class="size-3.5" />
        <span v-if="processView" class="process-label" :title="tagText">{{ tagText }}</span>
        <template v-else>{{ tagText }}</template>
      </span>
      <span v-if="processView" class="process-node-size">{{ node?.sizeLabel || measuredSize }}</span>
      <button
        v-if="copyText && !processView"
        type="button"
        class="share-node__copy nodrag nopan nowheel"
        @pointerdown.stop
        @click.stop="openCopy(copyText)"
      >
        {{ t('文案') }}
      </button>
    </p>
    <Handle type="target" :position="Position.Left" :connectable="false" />
    <div class="cnode__stage" :style="stageTone">
      <span v-if="processView && node?.generated" class="process-generated">{{ t('watch.process.generated') }}</span>
      <template v-if="kind === 'text'">
        <ClientOnly v-if="hasText">
          <v-md-preview
            class="cnode__preview is-rich nowheel nodrag nopan"
            :style="textStyle"
            :text="node?.content || ''"
          />
          <template #fallback>
            <div class="cnode__preview nowheel nodrag nopan" :style="textStyle">{{ node?.content || '' }}</div>
          </template>
        </ClientOnly>
        <div v-else class="cnode__preview">{{ t('（空）') }}</div>
        <button
          v-if="hasText"
          type="button"
          class="cnode-player__full nodrag nopan nowheel"
          :aria-label="t('查看全文')"
          @pointerdown.stop
          @click.stop="openCopy(node?.content || '')"
        >
          <UIcon name="i-lucide-maximize-2" class="size-4" />
          <span class="canvas-tip canvas-tip--down">{{ t('查看全文') }}</span>
        </button>
      </template>
      <template v-else-if="imageSrc">
        <img
          class="cnode__media"
          :src="imageSrc"
          :alt="tagText"
          loading="lazy"
          draggable="false"
          @load="onImageLoad"
        >
        <img
          v-if="markInkSrc"
          class="cnode__mark-ink"
          :src="markInkSrc"
          alt=""
          draggable="false"
        >
        <button
          type="button"
          class="share-node__hit nodrag"
          :class="{ 'nopan nowheel': !processView }"
          :aria-label="processView ? t('canvas.chat.media.prompt') : t('查看大图')"
          :style="processView ? { cursor: 'pointer' } : undefined"
          @pointerdown.capture="!processView && $event.stopPropagation()"
          @click.stop="processView ? inspectNode() : openImage()"
        />
        <div class="cnode-player__tools nodrag nopan nowheel">
          <button
            type="button"
            class="cnode-player__full"
            :aria-label="t('查看大图')"
            @pointerdown.stop
            @click.stop="openImage"
          >
            <UIcon name="i-lucide-maximize-2" class="size-4" />
            <span class="canvas-tip canvas-tip--down">{{ t('查看大图') }}</span>
          </button>
        </div>
      </template>
      <div
        v-else-if="videoSrc"
        class="share-node__media-wrap nodrag"
        @loadedmetadata.capture="onVideoLoaded"
        @pointerenter="processView && $event.pointerType === 'mouse' && !$event.buttons && emit('hoverVideo', true)"
        @pointerleave="processView && emit('hoverVideo', false)"
        :class="{ 'nopan nowheel': !processView }"
        @pointerdown="!processView && $event.stopPropagation()"
      >
        <CanvasVideoPlayer
          :always-on="!processView" :preview-mode="previewMode" :src="videoSrc"
          :crop="videoPlayerCrop(node)" @meta="fitToPixels($event.width, $event.height)"
        />
      </div>
      <div
        v-else-if="audioSrc"
        class="share-node__media-wrap nodrag"
        :class="{ 'nopan nowheel': !processView }"
      >
        <CanvasAudioPlayer :src="audioSrc" />
        <button
          v-if="!processView"
          type="button"
          class="share-node__audio-hit nodrag nopan nowheel"
          :aria-label="t('播放音频')"
          @pointerdown.capture.stop
          @click.capture.stop="openAudio"
        />
      </div>
      <template v-else>
        <span class="cnode__glyph is-media">
          <UIcon :name="tagIcon" class="size-10" />
        </span>
        <span class="share-node__empty">{{ t('尚未生成') }}</span>
      </template>
    </div>
    <Handle type="source" :position="Position.Right" :connectable="false">
      <span v-if="processView" class="cnode__port" aria-hidden="true">
        <UIcon name="i-lucide-plus" class="size-3.5" />
      </span>
    </Handle>

    <Teleport to="body">
      <div
        v-if="textPreviewOpen && textModalBody"
        class="studio-modal-mask canvas-media-mask share-text-mask"
        role="dialog"
        aria-modal="true"
        :aria-label="t('查看全文')"
        @click.self="textPreviewOpen = false"
        @pointerdown.stop
      >
        <button
          type="button"
          class="canvas-media-mask__close"
          :aria-label="t('关闭')"
          @click="textPreviewOpen = false"
        >
          <UIcon name="i-lucide-x" class="size-5" />
        </button>
        <div class="share-text-mask__stage" @click.stop>
          <ClientOnly>
            <v-md-preview class="cnode__preview is-rich" :text="textModalBody" />
            <template #fallback>
              <div class="cnode__preview">{{ textModalBody }}</div>
            </template>
          </ClientOnly>
        </div>
      </div>
    </Teleport>
  </div>
</template>
