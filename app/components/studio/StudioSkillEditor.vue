<script setup lang="ts">
import { skillVersions } from '~/utils/skill-versions'
import skillApi, { type MySkillPayload } from '~/api/skill'
import type { Asset, Skill } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'

const { t } = useI18n()

/**
 * 我的技能编辑器（POST / PUT /user/skill）。
 * 一份技能是给 Agent 的手册：名称、何时使用、Markdown 指令、示例视频。
 */
const props = defineProps<{
  open: boolean
  /** 传入表示编辑，否则新建 */
  skill: Skill | null
  /** 新建时的预填（从画布「存为 Skill」、蒸馏、导入） */
  preset?: { title?: string, description?: string, prompt?: string, guide?: string, category?: string, cover_url?: string, video_url?: string, cover_asset_id?: number, video_asset_id?: number } | null
  /** 新建时把该画布作为模板一起保存 */
  canvasId?: number
  /** 画布节点数，仅展示用 */
  canvasNodes?: number
}>()

const emit = defineEmits<{
  close: []
  saved: [skill: Skill | null]
}>()

const toast = useToast()
const { names: categories, load: loadCategories } = useContentCategories('skill')
const submitting = ref(false)
const submittingPlaza = ref(false)
const error = ref('')
const pickerOpen = ref(false)
const pickerKind = ref<'image' | 'video'>('image')
const pickerAuto = ref(false)
const mediaUploading = ref(false)
const localPreview = ref('')
const form = reactive({ title: '', description: '', category: '', cover_url: '', video_url: '', cover_asset_id: undefined as number | undefined, video_asset_id: undefined as number | undefined, guide: '', shared: false })
const coverBusy = computed(() => mediaUploading.value && pickerKind.value === 'image')
const videoBusy = computed(() => mediaUploading.value && pickerKind.value === 'video')
/** 这份技能原先只有提示词模板、没有指令。保存时清掉模板，避免对话里再贴一遍。 */
const clearLegacyPrompt = ref(false)
/** 本次弹窗里刚创建出的 id。保存失败后再点「提交到广场」走更新，避免重复建一条。 */
const createdId = ref(0)
const version = computed(() => skillVersions(props.skill))
const canSubmitPlaza = computed(() => version.value.canEdit && !version.value.pending)

watch(() => props.open, (open) => {
  if (!open)
    return
  void loadCategories()
  error.value = ''
  createdId.value = 0
  mediaUploading.value = false
  dropLocalPreview()
  const src = props.skill ?? props.preset ?? {}
  const storedGuide = props.skill?.guide?.trim() || props.preset?.guide?.trim() || ''
  const legacyPrompt = (props.skill?.prompt || props.preset?.prompt || '').trim()
  clearLegacyPrompt.value = Boolean(props.skill && !storedGuide && legacyPrompt)
  Object.assign(form, {
    title: src.title ?? '',
    description: src.description ?? '',
    category: src.category ?? '',
    cover_asset_id: src.cover_asset_id,
    video_asset_id: src.video_asset_id,
    cover_url: src.cover_url ?? '',
    video_url: props.skill?.video_url ?? props.preset?.video_url ?? '',
    guide: storedGuide || legacyPrompt,
    shared: props.skill?.shared === 1,
  })
})

const withTemplate = computed(() => !props.skill && !!props.canvasId)

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !props.open || submitting.value || mediaUploading.value || pickerOpen.value)
    return
  event.stopPropagation()
  emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, true)
  dropLocalPreview()
})

function dropLocalPreview() {
  if (localPreview.value) {
    URL.revokeObjectURL(localPreview.value)
    localPreview.value = ''
  }
}

function openPicker(kind: 'image' | 'video', auto = false) {
  if (mediaUploading.value || submitting.value)
    return
  pickerKind.value = kind
  pickerAuto.value = auto
  pickerOpen.value = true
}

function clearMedia(kind: 'image' | 'video') {
  if (mediaUploading.value)
    return
  if (kind === 'video') {
    form.video_url = ''
    form.video_asset_id = undefined
  }
  else {
    form.cover_url = ''
    form.cover_asset_id = undefined
  }
}

function onUploadStart(file: File) {
  mediaUploading.value = true
  dropLocalPreview()
  localPreview.value = URL.createObjectURL(file)
}

function onPickerUploading(value: boolean) {
  mediaUploading.value = value
}

function onUploadFail() {
  mediaUploading.value = false
  dropLocalPreview()
}

function onPicked(assets: Asset[]) {
  const asset = assets.find(item => item.type === pickerKind.value) || assets[0]
  if (!asset)
    return
  pickerOpen.value = false
  mediaUploading.value = false
  dropLocalPreview()
  if (pickerKind.value === 'video') {
    form.video_url = asset.url
    form.video_asset_id = asset.id
  }
  else {
    form.cover_url = asset.url
    form.cover_asset_id = asset.id
  }
  toast.add({
    title: pickerKind.value === 'video' ? t('studio.skillEditor.videoUploaded') : t('studio.skillEditor.coverUploaded'),
    color: 'success',
    close: false,
    progress: false,
    orientation: 'horizontal',
  })
}

async function submit(toPlaza = false) {
  if (submitting.value || mediaUploading.value)
    return
  if (!version.value.canEdit || (toPlaza && !canSubmitPlaza.value)) {
    error.value = t('studio.skillEditor.locked')
    return
  }
  const title = form.title.trim()
  const description = form.description.trim()
  const guide = form.guide.trim()
  const cover = form.cover_url.trim()
  if (!title) {
    error.value = t('studio.skillEditor.nameRequired')
    return
  }
  if (!description) {
    error.value = t('studio.skillEditor.descRequired')
    return
  }
  if (!form.category) {
    error.value = t('studio.skillEditor.categoryRequired')
    return
  }
  if (!guide) {
    error.value = t('studio.skillEditor.instructionRequired')
    return
  }
  if (toPlaza && !cover) {
    error.value = t('studio.skillEditor.coverRequired')
    return
  }
  submitting.value = true
  submittingPlaza.value = toPlaza
  error.value = ''
  try {
    const payload: MySkillPayload = {
      ...(version.value.saveAsDraft ? { save_as_draft: true } : {}),
      title,
      description,
      category: form.category,
      ...(form.cover_url !== props.skill?.cover_url || form.cover_asset_id !== props.skill?.cover_asset_id
        ? { cover_url: cover, cover_asset_id: form.cover_asset_id }
        : {}),
      ...(form.video_url !== props.skill?.video_url || form.video_asset_id !== props.skill?.video_asset_id
        ? { video_url: form.video_url.trim(), video_asset_id: form.video_asset_id }
        : {}),
      guide,
      shared: form.shared,
      ...(clearLegacyPrompt.value ? { prompt: '' } : {}),
    }
    const skillId = props.skill?.id || createdId.value
    const res = skillId
      ? await skillApi.update(skillId, payload)
      : await skillApi.create({ ...payload, title, ...(props.canvasId ? { canvas_id: props.canvasId } : {}) })
    if (!res?.success) {
      error.value = res?.message || t('保存失败')
      return
    }
    const saved = (skillId ? props.skill : res.data) as Skill | null
    const id = skillId || saved?.id || 0
    if (!skillId && id)
      createdId.value = id
    if (toPlaza && id) {
      const submitted = await skillApi.submit(id)
      if (!submitted?.success) {
        error.value = submitted?.message || t('操作失败')
        emit('saved', saved)
        return
      }
      toast.add({ title: t('已提交审核，通过后自动上架'), color: 'success', close: false, progress: false, orientation: 'horizontal' })
    }
    else {
      toast.add({ title: props.skill || skillId ? t('Skill 已更新') : t('Skill 已创建'), color: 'success', close: false, progress: false, orientation: 'horizontal' })
    }
    emit('saved', saved)
    emit('close')
  }
  finally {
    submitting.value = false
    submittingPlaza.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="studio-modal-mask" @click.self="!submitting && !mediaUploading && emit('close')">
      <div class="studio-modal publish-modal skill-editor" role="dialog" aria-modal="true" aria-labelledby="skill-editor-title">
        <header class="asset-picker__head">
          <div>
            <h2 id="skill-editor-title">{{ skill ? t('studio.skillEditor.editTitle') : t('studio.skillEditor.createTitle') }}</h2>
            <p v-if="withTemplate">{{ t('studio.skillEditor.canvasSaveHint', { n: canvasNodes ?? 0 }) }}</p>
            <p v-else>{{ t('studio.skillEditor.instructionIntro') }}</p>
            <p v-if="version.saveAsDraft" class="skill-editor__plaza-hint">{{ version.pending ? t('studio.skillEditor.pendingDraft') : t('studio.skillEditor.liveDraft') }}</p>
            <p v-else-if="canSubmitPlaza" class="skill-editor__plaza-hint">{{ t('studio.skillEditor.plazaHint') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" :disabled="submitting || mediaUploading" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <div class="publish-modal__form skill-editor__form">
          <label class="publish-field">
            <span>{{ t('studio.skillEditor.nameLabel') }} <i>*</i></span>
            <input v-model="form.title" maxlength="80" :placeholder="t('studio.skillEditor.namePlaceholder')">
          </label>
          <label class="publish-field">
            <span>{{ t('技能分类') }} <i>*</i></span>
            <div class="publish-tags">
              <button
                v-for="c in categories"
                :key="c"
                type="button"
                :class="{ 'is-on': form.category === c }"
                @click="form.category = form.category === c ? '' : c"
              >
                {{ t(c) }}
              </button>
            </div>
          </label>
          <label class="publish-field">
            <span>{{ t('studio.shared.skillDesc') }} <i>*</i></span>
            <textarea v-model="form.description" rows="3" maxlength="500" :placeholder="t('studio.skillEditor.descPlaceholder')" />
          </label>
          <label class="publish-field">
            <span>{{ t('studio.shared.skillInstruction') }} <i>*</i></span>
            <textarea
              v-model="form.guide"
              rows="12"
              maxlength="30000"
              class="skill-editor__instruction"
              :placeholder="t('studio.skillEditor.instructionPlaceholder')"
            />
            <small class="skill-editor__hint">{{ t('studio.skillEditor.instructionHint') }}</small>
          </label>
          <small class="skill-editor__hint">{{ t('assets.library.attachmentHint') }}</small>
          <div class="skill-editor__media">
            <div class="skill-editor__slot">
              <span>{{ t('封面') }} <i v-if="canSubmitPlaza">*</i></span>
              <button v-if="!form.cover_url && !coverBusy" type="button" class="skill-editor__frame" @click="openPicker('image', true)">
                <span class="skill-editor__empty">
                  <UIcon name="i-lucide-image" class="size-5" />
                  <em>{{ t(canSubmitPlaza ? 'studio.skillEditor.coverHintPlaza' : 'studio.skillEditor.coverHint') }}</em>
                </span>
              </button>
              <div v-else class="skill-editor__frame is-filled">
                <img :src="coverBusy && localPreview ? localPreview : resolveMediaUrl(form.cover_url)" alt="">
                <div v-if="coverBusy" class="skill-editor__upload" aria-live="polite">
                  <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
                  <em>{{ t('上传中…') }}</em>
                </div>
                <button v-else type="button" class="skill-editor__preview-x" :aria-label="t('清除')" @click="clearMedia('image')">
                  <UIcon name="i-lucide-x" class="size-3.5" />
                </button>
              </div>
              <div class="skill-editor__acts">
                <button type="button" :disabled="mediaUploading" @click="openPicker('image', true)">
                  <UIcon name="i-lucide-upload" class="size-3.5" />
                  {{ coverBusy ? t('上传中…') : t('common.shared.localUpload') }}
                </button>
                <button type="button" :disabled="mediaUploading" @click="openPicker('image')">
                  <UIcon name="i-lucide-folder-input" class="size-3.5" />
                  {{ t('从资产选择') }}
                </button>
              </div>
            </div>
            <div class="skill-editor__slot">
              <span>{{ t('studio.shared.demoVideo') }}</span>
              <button v-if="!form.video_url && !videoBusy" type="button" class="skill-editor__frame" @click="openPicker('video', true)">
                <span class="skill-editor__empty">
                  <UIcon name="i-lucide-clapperboard" class="size-5" />
                  <em>{{ t('studio.skillEditor.videoHint') }}</em>
                </span>
              </button>
              <div v-else class="skill-editor__frame is-filled">
                <video :src="videoBusy && localPreview ? localPreview : resolveMediaUrl(form.video_url)" :controls="!videoBusy" muted playsinline preload="metadata" />
                <div v-if="videoBusy" class="skill-editor__upload" aria-live="polite">
                  <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
                  <em>{{ t('上传中…') }}</em>
                </div>
                <button v-else type="button" class="skill-editor__preview-x" :aria-label="t('清除')" @click="clearMedia('video')">
                  <UIcon name="i-lucide-x" class="size-3.5" />
                </button>
              </div>
              <div class="skill-editor__acts">
                <button type="button" :disabled="mediaUploading" @click="openPicker('video', true)">
                  <UIcon name="i-lucide-upload" class="size-3.5" />
                  {{ videoBusy ? t('上传中…') : t('common.shared.localUpload') }}
                </button>
                <button type="button" :disabled="mediaUploading" @click="openPicker('video')">
                  <UIcon name="i-lucide-folder-input" class="size-3.5" />
                  {{ t('从资产选择') }}
                </button>
              </div>
            </div>
          </div>
          <label class="publish-switch">
            <span class="pref-switch"><input v-model="form.shared" type="checkbox" :disabled="submitting"><i /></span>
            <span class="publish-switch__text">
              <strong>{{ t('共享给团队') }}</strong>
              <small>{{ t('同团队成员都能使用这个 Skill，但不能修改或删除') }}</small>
            </span>
          </label>
          <p v-if="error" class="publish-error">{{ error }}</p>
        </div>

        <footer class="plan-confirm__actions publish-modal__foot">
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="submitting || mediaUploading" @click="emit('close')">{{ t('取消') }}</button>
          <button
            type="button"
            class="plan-btn"
            :class="canSubmitPlaza ? 'plan-btn--ghost' : 'plan-btn--solid'"
            :disabled="submitting || mediaUploading"
            @click="submit(false)"
          >
            {{ submitting && !submittingPlaza ? t('保存中…') : version.saveAsDraft ? t('studio.skillEditor.saveDraft') : t('保存') }}
          </button>
          <button
            v-if="canSubmitPlaza"
            type="button"
            class="plan-btn plan-btn--solid"
            :disabled="submitting || mediaUploading"
            @click="submit(true)"
          >
            {{ submitting && submittingPlaza ? t('studio.skillEditor.submittingPlaza') : t('studio.skillEditor.submitPlaza') }}
          </button>
        </footer>
      </div>
    </div>
    <CanvasAssetPicker
      :open="pickerOpen"
      :title="pickerKind === 'video' ? t('studio.skillEditor.pickVideo') : t('选择封面')"
      :accept="pickerKind === 'video' ? ['video'] : ['image']"
      :auto-upload="pickerAuto"
      :upload-source="pickerKind === 'video' ? 'skill_video' : 'cover'"
      single
      @close="pickerOpen = false"
      @pick="onPicked"
      @uploading="onPickerUploading"
      @upload-start="onUploadStart"
      @upload-fail="onUploadFail"
    />
  </Teleport>
</template>
