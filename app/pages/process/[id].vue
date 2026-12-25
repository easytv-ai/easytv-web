<script setup lang="ts">
import { useMediaQuery, useResizeObserver } from '@vueuse/core'
import workApi from '~/api/work'
import type { WorkProcess } from '~/types/creative'

const ShareCanvasViewer = defineAsyncComponent(() => import('~/components/share/ShareCanvasViewer.vue'))

const { t } = useI18n()

/**
 * 作品制作过程：/process/:id，匿名可看（GET /work/:id/process）。
 * 按作者画布原样只读展示节点与连线，不能编辑、保存或生成。
 */
definePageMeta({
  layout: 'studio',
  immersive: true,
  pageTransition: false,
})

const route = useRoute()
const router = useRouter()
const localePath = useLocalePath()

const workId = computed(() => Number(Array.isArray(route.params.id) ? route.params.id[0] : route.params.id) || 0)
const loading = ref(true)
const error = ref('')
const data = ref<WorkProcess | null>(null)

/** 接口给的是精简节点。组内坐标已换成画布绝对坐标，组框带上宽高，避免打组后叠在一起。 */
const graph = computed(() => ({
  nodes: (data.value?.nodes ?? []).map((n) => {
    const group = n.kind === 'group'
    const width = n.w && n.w > 0 ? n.w : undefined
    const height = n.h && n.h > 0 ? n.h : undefined
    return {
      id: n.id,
      type: group ? 'group' : 'easytv',
      position: { x: n.x, y: n.y },
      width,
      height,
      style: width && height ? { width, height } : undefined,
      zIndex: group ? 0 : 1,
      data: {
        kind: n.kind,
        label: n.label,
        prompt: n.prompt,
        content: n.content,
        model: n.model,
        refUrl: n.ref_url,
        sizeLabel: n.media?.width && n.media.height ? `${n.media.width} × ${n.media.height}` : n.size?.replace(/x/i, ' × '),
        generated: n.media?.generated,
        params: {
          ...(n.ratio ? { ratio: n.ratio } : {}),
          ...(n.size ? { size: n.size } : {}),
        },
        cropRect: n.crop_w && n.crop_h ? { x: 0, y: 0, w: 0, h: 0, width: n.crop_w, height: n.crop_h } : undefined,
      },
    }
  }),
  edges: (data.value?.edges ?? []).map(e => ({ source: e.source, target: e.target })),
}))

const storyboard = ref(false)
const selected = ref('')
let previousNode = ''
function switchView(board: boolean) {
  if (board === storyboard.value)
    return
  storyboard.value = board
  if (board) {
    previousNode = selected.value
  }
  else if (selected.value && selected.value !== previousNode) {
    void nextTick(() => viewer.value?.focusNode(selected.value))
  }
}
// 首次布局完成再让 Vue Flow 计算 fitView，后续切换故事板保留已加载的画布。
const stage = ref<HTMLElement>()
const stageReady = ref(false)
const { stop } = useResizeObserver(stage, ([entry]) => {
  if (entry && entry.contentRect.width > 0 && entry.contentRect.height > 0) {
    stageReady.value = true
    stop()
  }
})
const compact = useMediaQuery('(max-width: 760px)')
const sidebarOpen = ref(!compact.value)
watch(compact, narrow => { sidebarOpen.value = !narrow })
const viewer = ref<{ focusNode: (id: string) => void }>()
const { cloning, clonePreviewOpen, clonePreviewLoading, clonePreview, onClone, confirmClone } = useWorkClone(() => data.value?.work)

function locate(id: string) {
  if (compact.value)
    sidebarOpen.value = false
  viewer.value?.focusNode(id)
}

useHead({
  title: computed(() => data.value ? `${data.value.work.title} · ${t('查看创作过程')}` : t('查看创作过程')),
})
useSeoMeta({ robots: 'noindex' })

const { track } = useTrack()
async function load() {
  if (!workId.value) {
    error.value = t('制作过程暂不可用')
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    const res = await workApi.process(workId.value)
    if (!res?.success || !res.data) {
      error.value = res?.message || t('制作过程暂不可用')
      return
    }
    data.value = res.data
    track('work_process', { work_id: res.data.work.id })
  }
  catch {
    error.value = t('制作过程暂不可用')
  }
  finally {
    loading.value = false
  }
}

function gotoBack() {
  if (window.history.state?.back)
    router.back()
  else
    void navigateTo(localePath(`/watch/${workId.value}`))
}

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="share-page">
    <Transition name="canvas-boot">
      <div v-if="loading" class="canvas-boot" role="status" :aria-label="t('加载中…')">
        <div class="canvas-boot__body">
          <span class="canvas-boot__spin" aria-hidden="true" />
          <p class="canvas-boot__label">{{ t('加载中…') }}</p>
        </div>
      </div>
    </Transition>
    <div class="process-workspace">
      <ProcessDirectory
        v-if="data && graph.nodes.length"
        v-show="sidebarOpen && !storyboard"
        :nodes="data.nodes"
        :selected="selected"
        :title="data.work.title"
        @locate="locate"
        @close="sidebarOpen = false"
      />
      <button v-if="compact && sidebarOpen && !storyboard && data" class="process-shade" :aria-label="t('关闭')" @click="sidebarOpen = false" />
      <div class="process-main">
        <header class="process-top">
          <div class="process-title">
            <button
              v-if="compact && data && graph.nodes.length && !storyboard && !sidebarOpen"
              type="button" :aria-label="t('展开侧边栏')" :title="t('展开侧边栏')" @click="sidebarOpen = true"
            >
              <UIcon name="i-lucide-panel-left" />
            </button>
            <h1 v-if="storyboard || !sidebarOpen || !graph.nodes.length" :title="data?.work.title">{{ data?.work.title || t('查看创作过程') }}</h1>
          </div>
          <div v-if="graph.nodes.length" class="process-tabs">
            <button type="button" :aria-label="t('工作流')" :title="t('工作流')" :aria-pressed="!storyboard" @click="switchView(false)">
              <UIcon name="i-lucide-workflow" />
            </button>
            <button type="button" :aria-label="t('watch.process.storyboard')" :title="t('watch.process.storyboard')" :aria-pressed="storyboard" @click="switchView(true)">
              <UIcon name="i-lucide-gallery-horizontal-end" />
            </button>
          </div>
          <div class="process-actions">
            <span class="process-readonly" :title="t('只读')"><UIcon name="i-lucide-eye" /><span>{{ data?.work.can_clone ? t('watch.process.readOnly') : t('只读') }}</span></span>
            <button v-if="data?.work.can_clone" type="button" class="process-copy" :disabled="cloning" @click="onClone">
              <UIcon name="i-lucide-copy-plus" />{{ t('watch.process.copy') }}
            </button>
            <button type="button" :aria-label="t('关闭')" :title="t('返回')" @click="gotoBack">
              <UIcon name="i-lucide-x" />
            </button>
          </div>
        </header>
        <div v-if="!loading && error" class="share-state">
          <UIcon name="i-lucide-eye-off" class="size-8" />
          <p>{{ error }}</p>
        </div>
        <div v-else-if="!loading && !graph.nodes.length" class="share-state">
          <UIcon name="i-lucide-layout-grid" class="size-8" />
          <p>{{ t('画布里还没有节点') }}</p>
        </div>
        <ClientOnly v-else-if="data">
          <div v-show="!storyboard" ref="stage" class="share-stage">
            <ShareCanvasViewer
              v-if="stageReady" ref="viewer" v-model:selected="selected"
              :graph="graph" :process="data" :active="!storyboard"
              :directory-closed="!sidebarOpen && !compact" @directory="sidebarOpen = true"
            />
          </div>
          <ProcessStoryboard v-if="storyboard" v-model:selected="selected" :graph="data" />
        </ClientOnly>
      </div>
    </div>
    <WatchClonePreview :open="clonePreviewOpen" :preview="clonePreview" :loading="clonePreviewLoading" :cloning="cloning" @close="clonePreviewOpen = false" @confirm="confirmClone" />
  </div>
</template>

<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio.css';
@import '~/assets/css/studio-parts/process.css';
</style>
