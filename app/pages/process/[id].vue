<script setup lang="ts">
import workApi from '~/api/work'
import type { WorkProcess } from '~/types/creative'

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
const nodeCount = computed(() => (data.value?.nodes ?? []).filter(n => n.kind !== 'group').length)

useHead({
  title: computed(() => data.value ? `${data.value.work.title} · ${t('制作过程')}` : t('制作过程')),
})
useSeoMeta({ robots: 'noindex' })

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
    <header class="share-bar">
      <button type="button" class="share-brand share-bar__back" @click="gotoBack">
        <UIcon name="i-lucide-arrow-left" class="size-4" />
        {{ t('返回') }}
      </button>
      <div class="share-bar__title">
        <h1>{{ data?.work.title || t('制作过程') }}</h1>
        <p v-if="data">{{ t('来自画布「{name}」，共 {n} 个节点', { name: data.canvas.name, n: nodeCount }) }}</p>
        <p v-else>{{ t('作者在画布里的节点与提示词') }}</p>
      </div>
      <div class="share-bar__actions">
        <span class="share-bar__readonly">
          <UIcon name="i-lucide-eye" class="size-3.5" />
          {{ t('只读') }}
        </span>
      </div>
    </header>

    <div class="share-stage">
      <div v-if="!loading && error" class="share-state">
        <UIcon name="i-lucide-eye-off" class="size-8" />
        <p>{{ error }}</p>
      </div>
      <div v-else-if="!loading && !graph.nodes.length" class="share-state">
        <UIcon name="i-lucide-layout-grid" class="size-8" />
        <p>{{ t('画布里还没有节点') }}</p>
      </div>
      <ClientOnly v-else-if="!loading">
        <ShareCanvasViewer :graph="graph" />
      </ClientOnly>
    </div>
  </div>
</template>

<style>
@import '~/assets/css/studio-parts/panels.css';
@import '~/assets/css/studio.css';
</style>
