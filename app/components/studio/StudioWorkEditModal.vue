<script setup lang="ts">
import StudioWorkVisibility from '~/components/studio/StudioWorkVisibility.vue'
import workApi from '~/api/work'
import type { Asset, Work } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { workVisibility, workVisibilityFields, type WorkVisibility } from '~/utils/work-visibility'
import { WORK_REGIONS, workRegionCode } from '~/utils/work-lang'

const { t } = useI18n()

/** 作者编辑已发布作品：标题、简介、分类、封面、是否公开制作过程（PUT /user/work/:id）。 */
const props = defineProps<{
  open: boolean
  work: Work | null
}>()

const emit = defineEmits<{
  close: []
  saved: [work: Work]
}>()

const toast = useToast()
const { announce } = useWorkChanges()
const { names: categories, load: loadCategories } = useContentCategories('work')
const submitting = ref(false)
const error = ref('')
const refreshSnapshot = ref(false)
const pickerOpen = ref(false)
const coverFrame = ref<{ width: number, height: number } | null>(null)
const form = reactive({ title: '', description: '', category: '', cover: '', coverId: undefined as number | undefined, visibility: 'video' as WorkVisibility, region: 'zh' as string })

/** 封面框跟着原图比例走，最长边 220，避免竖图被塞进横框裁掉两边 */
function onCoverLoad(event: Event) {
  const img = event.target as HTMLImageElement
  const width = img.naturalWidth
  const height = img.naturalHeight
  if (!width || !height)
    return
  const max = 220
  const ratio = width / height
  coverFrame.value = ratio >= 1
    ? { width: max, height: Math.max(96, Math.round(max / ratio)) }
    : { width: Math.max(96, Math.round(max * ratio)), height: max }
}

watch(() => props.open, (open) => {
  if (!open || !props.work)
    return
  void loadCategories()
  refreshSnapshot.value = false
  error.value = ''
  coverFrame.value = null
  Object.assign(form, {
    title: props.work.title,
    description: props.work.description || '',
    category: props.work.category || '',
    cover: props.work.cover_url || '',
    coverId: props.work.cover_asset_id,
    visibility: workVisibility(props.work),
    region: workRegionCode(props.work.lang || 'zh'),
  })
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.open && !submitting.value && !pickerOpen.value) {
    event.stopPropagation()
    emit('close')
  }
}
onMounted(() => window.addEventListener('keydown', onKeydown, true))
onUnmounted(() => window.removeEventListener('keydown', onKeydown, true))

function onCoverPicked(assets: Asset[]) {
  const asset = assets.find(item => item.type === 'image') || assets[0]
  if (!asset)
    return
  pickerOpen.value = false
  coverFrame.value = null
  form.cover = asset.url
  form.coverId = asset.id
}

async function submit() {
  if (submitting.value || !props.work)
    return
  const work = props.work
  const title = form.title.trim()
  if (!title) {
    error.value = t('请填写作品标题')
    return
  }
  submitting.value = true
  error.value = ''
  try {
    const payload = {
      title,
      description: form.description.trim(),
      category: form.category,
      // 仅修改文字时，不重新绑定历史封面或其他空间的素材。
      ...(form.cover !== (props.work.cover_url || '') || form.coverId !== props.work.cover_asset_id
        ? { cover_url: form.cover.trim(), cover_asset_id: form.coverId }
        : {}),
      // 未修改范围时保留旧作品原有的权限组合。
      ...(form.visibility !== workVisibility(props.work)
        ? workVisibilityFields(form.visibility, props.work.canvas_id, props.work.source_canvas_id)
        : {}),
      lang: workRegionCode(form.region),
    }
    const refresh = refreshSnapshot.value && form.visibility !== 'video' && form.visibility === workVisibility(props.work)
    const res = await workApi.update(work.id, refresh ? { ...payload, refresh_snapshot: true } : payload)
    if (!res?.success) {
      error.value = res?.message || t('保存失败')
      return
    }
    announce({ kind: 'update', id: work.id, status: work.status })
    toast.add({ title: t('作品已更新'), color: 'success', close: false, progress: false, orientation: 'horizontal' })
    emit('saved', { ...work, ...payload })
    emit('close')
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open && work" class="studio-modal-mask" @click.self="!submitting && emit('close')">
      <div class="studio-modal publish-modal work-edit" role="dialog" aria-modal="true" aria-labelledby="work-edit-title">
        <header class="asset-picker__head">
          <div>
            <h2 id="work-edit-title">{{ t('编辑作品') }}</h2>
            <p v-if="work.status === 1">{{ t('改动会立即体现在首页和播放页') }}</p>
            <p v-else-if="work.status === 3">{{ t('studio.publish.reviewHint') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" :disabled="submitting" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <div class="publish-modal__form work-edit__form">
          <label class="publish-field">
            <span>{{ t('标题') }} <i>*</i></span>
            <input v-model="form.title" maxlength="60" @keydown.enter.prevent="submit">
          </label>
          <div class="publish-field">
            <span>{{ t('分类') }}</span>
            <div class="publish-tags" role="group" :aria-label="t('分类')">
              <button
                v-for="c in categories"
                :key="c"
                type="button"
                :aria-label="t(c)"
                :aria-pressed="form.category === c"
                :class="{ 'is-on': form.category === c }"
                @click="form.category = c"
              >
                {{ t(c) }}
              </button>
            </div>
          </div>
          <div class="publish-field">
            <span>{{ t('studio.publish.region') }}</span>
            <div class="publish-tags" role="group" :aria-label="t('studio.publish.region')">
              <button
                v-for="item in WORK_REGIONS"
                :key="item.code"
                type="button"
                :aria-label="item.name"
                :aria-pressed="form.region === item.code"
                :class="{ 'is-on': form.region === item.code }"
                @click="form.region = item.code"
              >
                {{ item.name }}
              </button>
            </div>
          </div>
          <label class="publish-field">
            <span>{{ t('简介') }}</span>
            <textarea v-model="form.description" rows="3" maxlength="300" :placeholder="t('一句话介绍这部作品（选填）')" />
          </label>
          <label class="publish-field">
            <span class="publish-cover__head">
              {{ t('封面') }}
              <small>{{ t('选填，留空用视频首帧') }}</small>
            </span>
            <div class="publish-cover">
              <button
                type="button"
                class="publish-cover__shot"
                :style="coverFrame ? { width: `${coverFrame.width}px`, height: `${coverFrame.height}px` } : undefined"
                :aria-label="form.cover ? t('更换封面') : t('从资产库选择')"
                :disabled="submitting"
                @click="pickerOpen = true"
              >
                <img v-if="form.cover" :src="resolveMediaUrl(form.cover)" alt="" @load="onCoverLoad">
                <UIcon v-else name="i-lucide-plus" class="size-7" />
              </button>
              <button
                v-if="form.cover"
                type="button"
                class="publish-cover__x"
                :aria-label="t('清除')"
                :disabled="submitting"
                @click="form.cover = ''; form.coverId = undefined; coverFrame = null"
              >
                <UIcon name="i-lucide-x" class="size-3.5" />
              </button>
            </div>
          </label>
          <StudioWorkVisibility v-model="form.visibility" :canvas-id="work.canvas_id" :source-canvas-id="work.source_canvas_id" />
          <div v-if="form.visibility !== 'video' && (work.canvas_id || work.source_canvas_id)" class="publish-field">
            <p v-if="form.visibility !== workVisibility(work)" class="text-xs leading-relaxed opacity-75">{{ t('studio.publish.changeScope') }}</p>
            <template v-else>
              <span>{{ work.snapshot_id ? t('studio.publish.frozen', { id: work.snapshot_id }) : t('studio.publish.legacy') }}</span>
              <label class="flex items-start gap-2 text-xs leading-relaxed">
                <input v-model="refreshSnapshot" type="checkbox" :disabled="submitting" class="mt-0.5">
                {{ t('studio.publish.refresh') }}
              </label>
            </template>
          </div>
          <p v-if="error" class="publish-error">{{ error }}</p>
        </div>

        <footer class="plan-confirm__actions publish-modal__foot">
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="submitting" @click="emit('close')">{{ t('取消') }}</button>
          <button type="button" class="plan-btn plan-btn--solid" :disabled="submitting" @click="submit">
            {{ submitting ? t('保存中…') : t('保存') }}
          </button>
        </footer>
      </div>
    </div>
    <CanvasAssetPicker
      :open="pickerOpen"
      :project-id="work?.project_id"
      :title="t('选择封面')"
      upload-source="cover"
      single
      :accept="['image']"
      @close="pickerOpen = false"
      @pick="onCoverPicked"
    />
  </Teleport>
</template>
