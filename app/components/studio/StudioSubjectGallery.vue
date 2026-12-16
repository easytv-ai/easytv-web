<script setup lang="ts">
import assetApi from '~/api/asset'
import type { Asset, SubjectRef } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'

const props = defineProps<{ editing: boolean, busy: boolean }>()
const images = defineModel<SubjectRef[]>({ required: true })
const selected = defineModel<number>('selected', { required: true })
const uploading = defineModel<boolean>('uploading', { required: true })
const emit = defineEmits<{ pick: [replace: boolean], preview: [url: string] }>()
const { t } = useI18n()
const toast = useToast()
const input = ref<HTMLInputElement>()
const current = computed(() => images.value[selected.value])
const dragging = ref<number>()
const dropping = ref(false)
const canAdd = computed(() => props.editing && !props.busy && images.value.length < 6)

function warn(message: string) {
  toast.add({ title: message, color: 'error' })
}

function insert(assets: Asset[], replace = false) {
  const index = replace ? selected.value : images.value.length
  const refs = images.value.slice()
  if (replace)
    refs.splice(index, 1)
  if (refs.length + assets.length > 6)
    return warn(t('assets.subject.refsLimit'))
  const ids = [...refs.map(r => r.asset_id), ...assets.map(a => a.id)]
  if (new Set(ids).size !== ids.length)
    return warn(t('该参考图已添加'))
  refs.splice(index, 0, ...assets.map(a => ({
    asset_id: a.id, url: a.url, label: replace ? current.value?.label ?? '' : '',
  })))
  images.value = refs
  selected.value = index
  return true
}
defineExpose({ insert })

async function upload(files: FileList | null) {
  if (!files?.length || !props.editing || props.busy)
    return
  const queue = Array.from(files)
  if (images.value.length + queue.length > 6)
    return warn(t('assets.subject.refsLimit'))
  if (queue.some(file => !file.type.startsWith('image/')))
    return warn(t('请选择图片'))
  uploading.value = true
  try {
    // 保留选择顺序，后续上传失败时已成功的图片仍可使用。
    for (const file of queue) {
      const res = await assetApi.upload(file)
      if (!res.success || !res.data)
        return warn(res.message || t('上传失败'))
      insert([res.data])
    }
  }
  catch {
    warn(t('上传失败'))
  }
  finally {
    uploading.value = false
  }
}

function pickFiles() {
  if (input.value) {
    void upload(input.value.files)
    input.value.value = ''
  }
}

function move(to: number, from = selected.value) {
  if (!props.editing || props.busy || !images.value[from] || !images.value[to])
    return
  const refs = images.value.slice()
  refs.splice(to, 0, ...refs.splice(from, 1))
  images.value = refs
  selected.value = to
}

function drop(event: DragEvent) {
  dropping.value = false
  if (dragging.value != null) {
    const node = (event.target as HTMLElement).closest<HTMLElement>('[data-index]')
    if (node)
      move(Number(node.dataset.index), dragging.value)
    dragging.value = undefined
  }
  else {
    void upload(event.dataTransfer?.files ?? null)
  }
}

function remove() {
  images.value = images.value.filter((_, i) => i !== selected.value)
  selected.value = Math.max(0, Math.min(images.value.length - 1, selected.value))
}
</script>

<template>
  <section
    class="subject-gallery" :class="{ dropping }"
    @dragover.prevent="dropping = canAdd && dragging == null"
    @dragleave="dropping = false" @drop.prevent="drop"
  >
    <div class="stage">
      <template v-if="current?.url">
        <button type="button" class="preview" :title="t('查看大图')" @click="emit('preview', resolveMediaUrl(current.url))">
          <img :src="resolveMediaUrl(current.url)" :alt="current.label || t('视图 {n}', { n: selected + 1 })" draggable="false">
          <span class="expand"><UIcon name="i-lucide-maximize-2" /></span>
        </button>
        <template v-if="images.length > 1">
          <button type="button" class="prev icon" :disabled="busy" :aria-label="t('上一张')" @click="selected = (selected || images.length) - 1">
            <UIcon name="i-lucide-chevron-left" />
          </button>
          <button type="button" class="next icon" :disabled="busy" :aria-label="t('下一张')" @click="selected = (selected + 1) % images.length">
            <UIcon name="i-lucide-chevron-right" />
          </button>
        </template>
      </template>
      <div v-else class="empty">
        <UIcon name="i-lucide-image-plus" class="size-9" />
        {{ editing ? t('assets.subject.emptyRefs') : t('暂无预览') }}
      </div>
    </div>
    <div v-if="images.length" class="thumbs">
      <button
        v-for="(image, index) in images" :key="image.asset_id" type="button"
        :aria-pressed="selected === index" :disabled="busy" :data-index="index"
        :draggable="editing && !busy" @dragstart="dragging = index" @dragend="dragging = undefined"
        @click="selected = index"
      >
        <img :src="resolveMediaUrl(image.url)" :alt="image.label || t('视图 {n}', { n: index + 1 })" draggable="false">
        <span v-if="!index" class="star"><UIcon name="i-lucide-star" /></span>
      </button>
    </div>
    <template v-if="editing">
      <div v-if="current" class="tools">
        <input v-model="current.label" :disabled="busy" maxlength="20" :placeholder="t('assets.subject.refLabel')" :aria-label="t('assets.subject.refLabel')">
        <button type="button" class="icon" :disabled="busy || !selected" :title="t('assets.subject.asCover')" @click="move(0)">
          <UIcon name="i-lucide-star" />
        </button>
        <button type="button" class="icon" :disabled="busy || !selected" :title="t('assets.subject.moveLeft')" @click="move(selected - 1)">
          <UIcon name="i-lucide-arrow-left" />
        </button>
        <button type="button" class="icon" :disabled="busy || selected === images.length - 1" :title="t('assets.subject.moveRight')" @click="move(selected + 1)">
          <UIcon name="i-lucide-arrow-right" />
        </button>
        <button type="button" class="icon" :disabled="busy" :title="t('替换图片')" @click="emit('pick', true)">
          <UIcon name="i-lucide-replace" />
        </button>
        <button type="button" class="icon danger" :disabled="busy" :title="t('移除')" @click="remove">
          <UIcon name="i-lucide-trash-2" />
        </button>
      </div>
      <div class="tools">
        <input ref="input" hidden type="file" multiple accept="image/*" @change="pickFiles">
        <button type="button" class="secondary" :disabled="!canAdd" @click="input?.click()">
          <UIcon :name="uploading ? 'i-lucide-loader-circle' : 'i-lucide-upload'" :class="{ 'animate-spin': uploading }" />
          {{ uploading ? t('上传中…') : t('从本地上传') }}
        </button>
        <button type="button" class="secondary" :disabled="!canAdd" @click="emit('pick', false)">
          <UIcon name="i-lucide-images" />{{ t('从资产库选择') }}
        </button>
        <span>{{ images.length }}/6</span>
      </div>
    </template>
    <div v-else-if="current" class="caption">
      {{ current.label || t('视图 {n}', { n: selected + 1 }) }} · {{ selected + 1 }}/{{ images.length }}
    </div>
    <small v-if="editing || images.length > 2">{{ t('assets.subject.refsHint') }}</small>
  </section>
</template>

<style scoped>
.subject-gallery { min-width: 0; display: flex; flex-direction: column; gap: 12px; padding: 20px; background: var(--st-bg); border-radius: var(--ea-radius-xl); }
.subject-gallery.dropping { outline: 2px dashed var(--st-plan); outline-offset: -5px; }
.stage { flex: 1; position: relative; min-height: 178px; display: grid; place-items: center; }
.stage .preview { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; cursor: zoom-in; overflow: hidden; border-radius: var(--ea-radius-lg); }
.preview img { width: 100%; height: 100%; object-fit: contain; }
.stage .icon, .expand, .star { position: absolute; border-radius: 50%; background: var(--st-pop); box-shadow: var(--st-shadow-soft); }
.stage .prev { left: 8px; }
.stage .next { right: 8px; }
.stage .expand { display: grid; place-items: center; right: 10px; top: 10px; width: 32px; height: 32px; color: var(--st-text); }
.empty { display: grid; place-items: center; gap: 14px; color: var(--st-muted); text-align: center; }
.thumbs { display: grid; grid-template-columns: repeat(6,minmax(0,1fr)); gap: 8px; justify-content: center; }
.thumbs button { border-radius: var(--ea-radius-md); aspect-ratio: 1; position: relative; overflow: hidden; padding: 0; }
.thumbs button[draggable="true"] { cursor: grab; }
.thumbs button[aria-pressed="true"] { outline: 2px solid var(--st-plan); outline-offset: 2px; }
.thumbs img { width: 100%; height: 100%; object-fit: cover; }
.thumbs .star { display: grid; place-items: center; top: 4px; left: 4px; width: 20px; height: 20px; color: var(--st-plan); }
.thumbs .star .iconify { font-size: 13px; }
.tools { display: flex; align-items: center; gap: 4px; }
.tools .secondary { flex: 1; }
.tools span, .caption, small { font-size: 12px; color: var(--st-muted); text-align: center; }
.tools span { margin-left: 6px; }
@media (max-width: 760px) {
  .subject-gallery { padding: 12px; }
  .stage { min-height: clamp(180px,30dvh,340px); }
  .thumbs { grid-template-columns: repeat(6,minmax(0,66px)); }
}
</style>
