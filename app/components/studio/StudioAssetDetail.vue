<script setup lang="ts">
import taskApi from '~/api/task'
import type { Asset, GenerationTask } from '~/types/creative'
import { formatAssetDuration, formatAssetSize } from '~/utils/asset-format'
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{
  asset: Asset
  prev: boolean
  next: boolean
  mine: boolean
  projectName: string
  status?: string
}>()

const emit = defineEmits<{
  close: []
  previous: []
  next: []
  download: []
  use: []
  subject: []
  publish: []
  refs: []
  rename: []
}>()

const { t, locale } = useI18n()
const localePath = useLocalePath()
const { ensure, displayName } = useModelDisplayName()
const dialog = ref<HTMLDialogElement>()
const info = ref<HTMLElement>()
const expanded = ref(false)
const mediaError = ref(false)
const retry = ref(0)
const src = computed(() => resolveMediaUrl(props.asset.url))
const canPreview = computed(() => ['image', 'video', 'audio'].includes(props.asset.type))
const task = shallowRef<GenerationTask>()
const taskFailed = ref(false)
const copyState = ref<'idle' | 'copied' | 'failed'>('idle')
let copyTimer: ReturnType<typeof setTimeout> | undefined

const typeName = computed(() => ({
  image: t('图片'),
  video: t('视频'),
  audio: t('音频'),
  text: t('文本'),
  other: t('文件'),
})[props.asset.type])

const fileInfo = computed(() => {
  const a = props.asset
  const sources: Record<string, string> = {
    upload: t('上传'),
    generated: t('assets.detail.generated'),
    compose: t('assets.detail.exported'),
    import: t('assets.detail.imported'),
  }
  const created = a.created_at && new Date(a.created_at * 1000).toLocaleString(locale.value, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
  return [
    [t('assets.detail.project'), props.projectName],
    [t('assets.lifecycle.status'), props.status],
    [t('assets.detail.source'), sources[a.source]],
    [t('assets.detail.created'), created],
    [t('assets.detail.format'), a.mime?.split('/')[1]?.split(';')[0]?.toUpperCase()],
    [t('分辨率'), a.width && a.height && `${a.width} × ${a.height}`],
    [t('时长'), formatAssetDuration(a.duration)],
    [t('assets.detail.size'), formatAssetSize(a.size)],
  ].filter(row => row[1])
})

const taskId = computed(() => props.mine && props.asset.source === 'generated' ? props.asset.task_id : 0)
const taskRetry = ref(0)
watch([taskId, taskRetry], async ([id], _, onCleanup) => {
  task.value = undefined
  taskFailed.value = false
  if (!id)
    return
  let expired = false
  onCleanup(() => { expired = true })
  try {
    const res = await taskApi.get(id)
    if (expired)
      return
    if (!res?.success || !res.data) {
      taskFailed.value = true
      return
    }
    task.value = res.data
    if (res.data.model)
      void ensure()
  }
  catch {
    if (!expired)
      taskFailed.value = true
  }
}, { immediate: true })

// 只显示明确面向创作者的参数，任务里还可能有网关和工作流字段。
const generationInfo = computed(() => {
  const item = task.value
  if (!item)
    return []
  const params = item.params ?? {}
  return [
    [t('模型'), displayName(item.model)],
    [t('画幅'), params.aspect_ratio ?? params.ratio],
    [t('分辨率'), params.resolution ?? params.image_size],
    [t('assets.detail.seed'), params.seed],
    [t('积分'), item.cost_points],
  ].filter(([, value]) => typeof value === 'number' || (typeof value === 'string' && value.trim()))
})

watch(() => props.asset.id, () => {
  mediaError.value = false
  copyState.value = 'idle'
  info.value?.scrollTo(0, 0)
})

async function copyPrompt() {
  const prompt = task.value?.prompt
  if (!prompt)
    return
  try {
    await navigator.clipboard.writeText(prompt)
    if (task.value?.prompt !== prompt)
      return
    copyState.value = 'copied'
  }
  catch {
    copyState.value = 'failed'
  }
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => { copyState.value = 'idle' }, 2400)
}

function onKeydown(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target instanceof HTMLMediaElement)
    return
  if (event.key === 'ArrowLeft' && props.prev)
    emit('previous')
  else if (event.key === 'ArrowRight' && props.next)
    emit('next')
  else
    return
  event.preventDefault()
}

function leave() {
  if (expanded.value)
    expanded.value = false
  else
    emit('close')
}

onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => {
  clearTimeout(copyTimer)
  dialog.value?.close()
})
onDeactivated(() => {
  dialog.value?.close()
  emit('close')
})
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="asset-detail"
      :class="{ 'is-expanded': expanded }"
      :aria-label="asset.name"
      @keydown.stop="onKeydown"
      @cancel.prevent="leave"
      @click.self="leave"
    >
      <div class="detail-shell">
        <div class="stage">
          <div :key="`${asset.id}:${retry}`" class="stage-media">
            <div v-if="mediaError || !src" class="fallback">
              <UIcon name="i-lucide-file-warning" class="size-8" />
              <p>{{ t('assets.detail.mediaError') }}</p>
              <button v-if="src" type="button" class="text-action" @click="retry++; mediaError = false">{{ t('重试') }}</button>
            </div>
            <img v-else-if="asset.type === 'image'" :src="src" :alt="asset.name" @error="mediaError = true">
            <video
              v-else-if="asset.type === 'video'"
              :src="src"
              :poster="resolveMediaUrl(asset.cover_url) || undefined"
              :aria-label="asset.name"
              controls autoplay playsinline
              @error="mediaError = true"
            />
            <div v-else-if="asset.type === 'audio'" class="audio-preview">
              <div class="disc" aria-hidden="true"><UIcon name="i-lucide-audio-lines" /></div>
              <audio :src="src" :aria-label="asset.name" controls autoplay @error="mediaError = true" />
            </div>
            <div v-else class="fallback">
              <UIcon name="i-lucide-file" class="size-12" />
              <p>{{ asset.name }}</p>
              <button type="button" class="text-action" @click="emit('download')">{{ t('下载') }}</button>
            </div>
          </div>
          <button
            v-if="prev"
            class="round previous" type="button"
            :aria-label="t('assets.detail.previous')" @click="emit('previous')"
          >
            <UIcon name="i-lucide-chevron-left" class="size-5" />
          </button>
          <button
            v-if="next"
            class="round next" type="button"
            :aria-label="t('assets.detail.next')" @click="emit('next')"
          >
            <UIcon name="i-lucide-chevron-right" class="size-5" />
          </button>
          <div class="stage-tools">
            <button
              class="round" type="button"
              :aria-label="expanded ? t('assets.detail.collapse') : t('assets.detail.expand')"
              :title="expanded ? t('assets.detail.collapse') : t('assets.detail.expand')"
              @click="expanded = !expanded"
            >
              <UIcon :name="expanded ? 'i-lucide-minimize' : 'i-lucide-maximize'" class="size-4" />
            </button>
            <button class="round" type="button" :aria-label="t('关闭')" @click="emit('close')">
              <UIcon name="i-lucide-x" class="size-5" />
            </button>
          </div>
        </div>
        <aside v-show="!expanded" class="detail-panel">
          <div ref="info" class="detail-scroll">
            <div class="title-line">
              <h2 :title="asset.name">{{ asset.name }}</h2>
              <button v-if="mine" type="button" :aria-label="t('重命名')" :title="t('重命名')" class="tool" @click="emit('rename')">
                <UIcon name="i-lucide-pencil" class="size-4" />
              </button>
            </div>
            <div v-if="mine" class="actions">
              <button v-if="asset.type === 'image'" type="button" class="text-action" @click="emit('subject')">
                <UIcon name="i-lucide-user-round-plus" class="size-4" />{{ t('存为主体') }}
              </button>
              <button v-if="asset.type === 'video'" type="button" class="text-action" @click="emit('publish')">
                <UIcon name="i-lucide-send" class="size-4" />{{ t('发布为作品') }}
              </button>
              <button type="button" class="text-action" @click="emit('refs')">
                <UIcon name="i-lucide-link" class="size-4" />{{ t('account.asset.refsTitle') }}
              </button>
            </div>
            <section v-if="taskId">
              <div class="section-head">
                <h3>{{ t('assets.detail.generation') }}</h3>
                <NuxtLink
                  v-if="task?.canvas_id"
                  :to="localePath({ path: '/canvas', query: { id: String(task.canvas_id) } })"
                  class="text-action"
                >
                  {{ t('assets.detail.original') }}<UIcon name="i-lucide-arrow-up-right" class="size-4" />
                </NuxtLink>
              </div>
              <template v-if="task">
                <dl>
                  <div v-for="[label, value] in generationInfo" :key="String(label)">
                    <dt>{{ label }}</dt>
                    <dd>{{ value }}</dd>
                  </div>
                </dl>
                <div v-if="task.prompt" class="prompt">
                  <div class="section-head">
                    <h3>{{ t('提示词') }}</h3>
                    <button type="button" class="text-action" aria-live="polite" @click="copyPrompt">
                      <UIcon :name="copyState === 'copied' ? 'i-lucide-check' : 'i-lucide-copy'" class="size-4" />
                      {{ copyState === 'copied' ? t('已复制') : t('复制提示词') }}
                    </button>
                  </div>
                  <p v-if="copyState === 'failed'" role="alert">{{ t('复制失败，请手动选中文本') }}</p>
                  <p>{{ task.prompt }}</p>
                </div>
              </template>
              <div v-else-if="taskFailed" class="section-head">
                <span>{{ t('assets.detail.taskError') }}</span>
                <button type="button" class="text-action" @click="taskRetry++">{{ t('重试') }}</button>
              </div>
              <div v-else aria-busy="true">
                <USkeleton class="mb-2 h-4 w-4/5" />
                <USkeleton class="h-4 w-2/3" />
              </div>
            </section>
            <section>
              <h3>{{ typeName }} · {{ t('assets.detail.properties') }}</h3>
              <dl>
                <div v-for="[label, value] in fileInfo" :key="String(label)">
                  <dt>{{ label }}</dt>
                  <dd>{{ value }}</dd>
                </div>
              </dl>
            </section>
          </div>
          <footer>
            <button v-if="canPreview" class="plan-btn plan-btn--solid" type="button" @click="emit('use')">
              <UIcon name="i-lucide-panels-top-left" class="size-4" />{{ t('assets.detail.use') }}
            </button>
            <button class="plan-btn plan-btn--ghost" type="button" @click="emit('download')">
              <UIcon name="i-lucide-download" class="size-4" />{{ t('下载') }}
            </button>
          </footer>
        </aside>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.asset-detail {
  --gutter: clamp(18px, 2vw, 28px);
  --secondary: color-mix(in srgb, var(--st-text) 35%, var(--st-muted));
  width: min(1360px, 94vw);
  height: min(880px, 88dvh);
  max-width: 100vw;
  max-height: 100dvh;
  margin: auto;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 22px;
  background: var(--st-elevated);
  box-shadow: var(--st-shadow);
  color: var(--st-text);
  text-align: start;
  font-size: 13px;
}
.asset-detail::backdrop { background: rgb(6 7 10 / 64%); backdrop-filter: blur(8px); }
.detail-shell {
  display: grid;
  height: 100%;
  grid-template-columns: minmax(0, 1fr) clamp(340px, 30vw, 392px);
  grid-template-rows: minmax(0, 1fr);
}
.asset-detail.is-expanded { width: 100vw; height: 100dvh; border-radius: 0; }
.is-expanded .detail-shell { display: block; }
.asset-detail button { cursor: pointer; }
.asset-detail :is(a, button):focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.asset-detail :deep(.iconify) { flex: none; }
.stage {
  position: relative;
  height: 100%;
  min-width: 0;
  overflow: hidden;
  background: #101114;
  color: #fff;
  color-scheme: dark;
}
.stage-media, .stage-media > :is(img, video) { width: 100%; height: 100%; object-fit: contain; }
.stage-media { display: grid; place-items: center; grid-template: minmax(0, 1fr) / minmax(0, 1fr); }
.stage-media > :is(img, video) { display: block; min-height: 0; }
.stage-tools { position: absolute; inset: 16px 16px auto auto; display: flex; gap: 8px; }
.round, .tool {
  display: inline-grid;
  flex: none;
  width: 38px;
  height: 38px;
  place-items: center;
  border-radius: 50%;
}
.round {
  border: 1px solid rgb(255 255 255 / 18%);
  background: rgb(10 11 14 / 56%);
  backdrop-filter: blur(12px);
  color: white;
}
.round:hover { background: rgb(10 11 14 / 88%); }
.previous, .next { position: absolute; top: 50%; transform: translateY(-50%); }
.previous { left: 16px; }
.next { right: 16px; }
.audio-preview, .fallback { display: grid; width: 100%; height: 100%; place-items: center; align-content: center; gap: 24px; }
.audio-preview { background: radial-gradient(ellipse at 45% 30%, #31333a, #101114 75%); }
.audio-preview audio { width: min(430px, 78%); }
.disc {
  display: grid;
  width: min(240px, 42%, 36dvh);
  aspect-ratio: 1;
  place-items: center;
  border: 1px solid #404044;
  border-radius: 50%;
  background:
    repeating-radial-gradient(circle, transparent 0 2px, #0006 2px 3px),
    conic-gradient(#131419, #494951 20%, #131419 33%, #191a1f, #5a5a60 70%, #131419 81%);
  box-shadow: 0 20px 56px #0006;
}
.disc :deep(.iconify) { width: 20%; height: 20%; }
.fallback { padding: 0 64px; overflow-wrap: anywhere; text-align: center; }
.detail-panel, .detail-scroll { min-width: 0; min-height: 0; }
.detail-panel { display: flex; flex-direction: column; }
.detail-scroll {
  flex: 1;
  padding: var(--gutter);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
.title-line, .section-head, dl > div { display: flex; justify-content: space-between; gap: 12px; align-items: center; }
.title-line h2 {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -.02em;
  line-height: 1.45;
}
.tool { width: 34px; height: 34px; margin-right: -6px; color: var(--secondary); }
.tool:hover, .plan-btn--ghost:hover { background: var(--st-hover); }
.text-action {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  min-height: 32px;
  font-size: 12.5px;
  font-weight: 500;
  text-align: start;
}
.text-action:hover { text-decoration: underline; text-underline-offset: 3px; }
.actions { display: flex; flex-wrap: wrap; gap: 2px 20px; margin-top: 8px; color: var(--st-text-soft); }
section { margin-top: 20px; padding-top: 20px; border-top: 1px solid var(--st-border); }
section h3 { font-size: 14px; font-weight: 600; }
.section-head { flex-wrap: wrap; row-gap: 0; }
.section-head + div, dl { margin-top: 12px; }
dl { display: grid; gap: 10px; }
dl > div { align-items: start; }
dt { flex-shrink: 0; max-width: 48%; color: var(--secondary); }
dd { overflow-wrap: anywhere; text-align: end; font-variant-numeric: tabular-nums; }
.prompt { margin-top: 18px; }
.prompt p {
  margin-top: 8px;
  padding: 14px;
  overflow-wrap: anywhere;
  border-radius: 12px;
  background: var(--st-bg-deep);
  color: var(--st-text-soft);
  white-space: pre-wrap;
  line-height: 1.75;
  user-select: text;
}
footer {
  display: flex;
  gap: 8px;
  padding: 16px var(--gutter) max(16px, env(safe-area-inset-bottom));
  border-top: 1px solid var(--st-border);
}
footer .plan-btn { width: auto; min-width: 0; gap: 7px; padding: 6px 12px; border-radius: 12px; font-size: 13px; white-space: normal; }
footer .plan-btn--solid, footer .plan-btn:only-child { flex: 1; }
@media (max-width: 760px) {
  .asset-detail { width: 100vw; height: 100dvh; border-radius: 0; }
  .detail-shell { grid-template-columns: minmax(0, 1fr); grid-template-rows: 43% minmax(0, 1fr); }
  .stage-tools { top: max(12px, env(safe-area-inset-top)); right: 12px; }
  .previous { left: 12px; }
  .next { right: 12px; }
  .round { width: 40px; height: 40px; }
  .disc { width: min(125px, 40%, 20dvh); }
  .audio-preview audio { width: min(90%, 380px); }
  .title-line h2 { font-size: 16px; }
  .text-action { min-height: 36px; }
  section { margin-top: 14px; padding-top: 14px; }
}
@media (max-height: 510px) and (orientation: landscape) {
  .detail-shell { grid-template-columns: minmax(0, 1fr) min(48vw, 340px); grid-template-rows: minmax(0, 1fr); }
  .audio-preview { align-content: end; padding-bottom: 8px; }
  .disc { display: none; }
  footer { padding: 8px; }
  footer .plan-btn { padding: 6px; }
}
</style>
