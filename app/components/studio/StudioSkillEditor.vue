<script setup lang="ts">
import { skillVersions } from '~/utils/skill-versions'
import skillApi, { type MySkillPayload } from '~/api/skill'
import assetApi from '~/api/asset'
import type { Asset, Skill } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { fillSkillFacing, isGenericSkillHowto, isGenericSkillOutput, isGenericSkillScene, parseSkillMarkdown, stripSkillFrontmatter } from '~/utils/skill-markdown'

const { t } = useI18n()

/**
 * 封面、名称、一句话介绍、技能内容、使用场景 / 如何使用 / 输出结果。
 * 不选类型。保存不必封面；发布到技能广场时需要封面。
 */
const props = defineProps<{
  open: boolean
  skill: Skill | null
  preset?: { title?: string, description?: string, prompt?: string, guide?: string, category?: string, scene?: string, howto?: string, output?: string, cover_url?: string, video_url?: string, cover_asset_id?: number, video_asset_id?: number } | null
  canvasId?: number
  canvasNodes?: number
  /** 对话写完手册后仍展示完整表单，标题用「基础信息」 */
  metaOnly?: boolean
}>()

const emit = defineEmits<{
  close: []
  saved: [skill: Skill | null]
}>()

const toast = useToast()
const skillChange = useSkillChanges()
const submitting = ref(false)
const submittingPlaza = ref(false)
const error = ref('')
const pickerOpen = ref(false)
const pickerAuto = ref(false)
const mediaUploading = ref(false)
const localPreview = ref('')
const coverDragging = ref(false)
const COVER_MAX_BYTES = 500 * 1024 * 1024
const markdown = ref('')
const mdView = ref<'preview' | 'code'>('code')
const mdFileRef = ref<HTMLInputElement | null>(null)
const mdOptimizing = ref(false)
const form = reactive({
  title: '',
  description: '',
  category: '',
  scene: '',
  howto: '',
  output: '',
  cover_url: '',
  video_url: '',
  cover_asset_id: undefined as number | undefined,
  video_asset_id: undefined as number | undefined,
  shared: false,
})
const hasCover = computed(() => Boolean(form.cover_url.trim() || form.video_url.trim()))
const coverIsVideo = computed(() => Boolean(form.video_url && !form.cover_url))
const coverBusy = computed(() => mediaUploading.value)
const clearLegacyPrompt = ref(false)
const createdId = ref(0)
const version = computed(() => skillVersions(props.skill))
const canSubmitPlaza = computed(() => version.value.canSubmit)
const withTemplate = computed(() => !props.skill && !!props.canvasId)

watch(() => props.open, (open) => {
  if (!open)
    return
  error.value = ''
  createdId.value = 0
  mediaUploading.value = false
  coverDragging.value = false
  mdView.value = 'code'
  dropLocalPreview()
  const src = props.skill ?? props.preset ?? {}
  const storedGuide = props.skill?.guide?.trim() || props.preset?.guide?.trim() || ''
  const legacyPrompt = (props.skill?.prompt || props.preset?.prompt || '').trim()
  clearLegacyPrompt.value = Boolean(props.skill && !storedGuide && legacyPrompt)
  Object.assign(form, {
    title: src.title ?? '',
    description: src.description ?? '',
    category: src.category ?? '',
    scene: props.skill?.scene ?? props.preset?.scene ?? '',
    howto: props.skill?.howto ?? props.preset?.howto ?? '',
    output: props.skill?.output ?? props.preset?.output ?? '',
    cover_asset_id: src.cover_asset_id,
    video_asset_id: src.video_asset_id,
    cover_url: src.cover_url ?? '',
    video_url: props.skill?.video_url ?? props.preset?.video_url ?? '',
    shared: props.skill?.shared === 1,
  })
  applyMarkdown(storedGuide || legacyPrompt)
})

function applyMarkdown(raw: string) {
  const draft = fillSkillFacing(parseSkillMarkdown(raw))
  if (draft.title && !form.title.trim())
    form.title = draft.title
  if (draft.description && !form.description.trim())
    form.description = draft.description
  if (draft.category)
    form.category = draft.category
  if (draft.scene && !form.scene.trim() && !isGenericSkillScene(draft.scene, draft.title || form.title))
    form.scene = draft.scene
  if (draft.howto && !form.howto.trim() && !isGenericSkillHowto(draft.howto))
    form.howto = draft.howto
  if (draft.output && !form.output.trim() && !isGenericSkillOutput(draft.output))
    form.output = draft.output
  markdown.value = stripSkillFrontmatter(raw)
}

function onMarkdownBlur() {
  applyMarkdown(markdown.value)
}

function pickMarkdown() {
  mdFileRef.value?.click()
}

async function optimizeMarkdown() {
  if (mdOptimizing.value || submitting.value || mediaUploading.value)
    return
  const body = markdown.value.trim()
  if (!body) {
    error.value = t('studio.skillEditor.mdOptimizeNeed')
    return
  }
  mdOptimizing.value = true
  error.value = ''
  try {
    const res = await skillApi.author({
      message: '请直接优化这份 SKILL.md：结构更清楚、约束更可执行。输出完整手册，不要提问。',
      markdown: markdown.value,
    })
    if (!res?.success) {
      error.value = res?.message || t('操作失败')
      return
    }
    const next = res.data?.markdown?.trim() || ''
    if (!next) {
      error.value = res.data?.reply || t('studio.skillEditor.mdOptimizeNeed')
      return
    }
    applyMarkdown(next)
    mdView.value = 'code'
    toast.add({
      title: t('studio.skillEditor.mdOptimizeDone'),
      color: 'success',
      close: false,
      progress: false,
      orientation: 'horizontal',
    })
  }
  catch {
    error.value = t('操作失败')
  }
  finally {
    mdOptimizing.value = false
  }
}

function onMarkdownFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file)
    return
  if (!/\.(md|markdown|txt)$/i.test(file.name)) {
    error.value = t('studio.skillEditor.mdUploadTypes')
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    markdown.value = String(reader.result || '')
    mdView.value = 'code'
    onMarkdownBlur()
  }
  reader.readAsText(file)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !props.open || submitting.value || mediaUploading.value || mdOptimizing.value || pickerOpen.value)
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

function openPicker(auto = false) {
  if (mediaUploading.value || submitting.value)
    return
  pickerAuto.value = auto
  pickerOpen.value = true
}

function clearCover() {
  if (mediaUploading.value)
    return
  form.cover_url = ''
  form.cover_asset_id = undefined
  form.video_url = ''
  form.video_asset_id = undefined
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

function applyCoverAsset(asset: Asset) {
  if (!asset.url)
    return
  const video = asset.type === 'video'
  if (video) {
    form.video_url = asset.url
    form.video_asset_id = asset.id
    form.cover_url = ''
    form.cover_asset_id = undefined
  }
  else {
    form.cover_url = asset.url
    form.cover_asset_id = asset.id
    form.video_url = ''
    form.video_asset_id = undefined
  }
  toast.add({
    title: video ? t('studio.skillEditor.videoUploaded') : t('studio.skillEditor.coverUploaded'),
    color: 'success',
    close: false,
    progress: false,
    orientation: 'horizontal',
  })
}

function onPicked(assets: Asset[]) {
  pickerOpen.value = false
  mediaUploading.value = false
  dropLocalPreview()
  const asset = assets[0]
  if (asset)
    applyCoverAsset(asset)
}

function coverFileOk(file: File) {
  const video = file.type.startsWith('video/') || /\.(mp4|mov)$/i.test(file.name)
  const image = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)
  if (!video && !image) {
    error.value = t('studio.skillEditor.coverTypes')
    return false
  }
  if (file.size > COVER_MAX_BYTES) {
    error.value = t('studio.skillEditor.coverTooLarge')
    return false
  }
  return true
}

async function uploadCoverFile(file: File) {
  if (mediaUploading.value || !coverFileOk(file))
    return
  const video = file.type.startsWith('video/') || /\.(mp4|mov)$/i.test(file.name)
  onUploadStart(file)
  try {
    const res = await assetApi.upload(file, undefined, video ? 'skill_video' : 'cover')
    if (!res?.success || !res.data) {
      onUploadFail()
      error.value = res?.message || t('上传失败')
      return
    }
    applyCoverAsset(res.data)
    mediaUploading.value = false
    dropLocalPreview()
    error.value = ''
  }
  catch {
    onUploadFail()
  }
}

function onCoverDrop(event: DragEvent) {
  coverDragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file)
    void uploadCoverFile(file)
}

async function submit(toPlaza = false) {
  if (submitting.value || mediaUploading.value || mdOptimizing.value)
    return
  if (!version.value.canEdit) {
    error.value = t('studio.skillEditor.locked')
    return
  }
  onMarkdownBlur()
  const draft = parseSkillMarkdown(markdown.value)
  const title = (form.title.trim() || draft.title).trim()
  const description = (form.description.trim() || draft.description).trim()
  const guide = stripSkillFrontmatter(markdown.value)
  const scene = form.scene.trim()
  const howto = form.howto.trim()
  const output = form.output.trim()
  if (!title) {
    error.value = t('studio.skillEditor.nameRequired')
    return
  }
  if (!description) {
    error.value = t('studio.skillEditor.descRequired')
    return
  }
  if (!guide) {
    error.value = t('studio.skillEditor.instructionRequired')
    return
  }
  if (!scene) {
    error.value = t('studio.skillEditor.sceneRequired')
    return
  }
  if (!howto) {
    error.value = t('studio.skillEditor.howtoRequired')
    return
  }
  if (!output) {
    error.value = t('studio.skillEditor.outputRequired')
    return
  }
  if (toPlaza && !hasCover.value) {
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
      category: form.category || draft.category,
      cover_url: form.cover_url.trim(),
      cover_asset_id: form.cover_asset_id,
      video_url: form.video_url.trim(),
      video_asset_id: form.video_asset_id,
      guide,
      scene,
      howto,
      output,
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
    const saved = (skillId ? { ...props.skill, ...payload, id: skillId } : res.data) as Skill | null
    const id = skillId || saved?.id || 0
    if (!skillId && id)
      createdId.value = id
    if (toPlaza && id) {
      const submitted = await skillApi.submit(id)
      if (!submitted?.success) {
        error.value = submitted?.message || t('操作失败')
        skillChange.value = { kind: 'save', id }
        emit('saved', saved)
        return
      }
      toast.add({ title: t('已提交审核，通过后自动上架'), color: 'success', close: false, progress: false, orientation: 'horizontal' })
    }
    else {
      toast.add({ title: props.skill || skillId ? t('Skill 已更新') : t('Skill 已创建'), color: 'success', close: false, progress: false, orientation: 'horizontal' })
    }
    skillChange.value = { kind: 'save', id }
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
        <div v-if="open" class="studio-modal-mask" @click.self="!submitting && !mediaUploading && !mdOptimizing && emit('close')">
      <div class="studio-modal publish-modal skill-editor" role="dialog" aria-modal="true" aria-labelledby="skill-editor-title">
        <header class="asset-picker__head">
          <div>
            <h2 id="skill-editor-title">{{ skill ? t('studio.skillEditor.editTitle') : (metaOnly ? t('studio.skillEditor.finishTitle') : t('studio.skillEditor.createTitle')) }}</h2>
            <p v-if="withTemplate">{{ t('studio.skillEditor.canvasSaveHint', { n: canvasNodes ?? 0 }) }}</p>
            <p v-else>{{ metaOnly ? t('studio.skillEditor.metaIntro') : t('studio.skillEditor.instructionIntro') }}</p>
            <p v-if="version.saveAsDraft" class="skill-editor__plaza-hint">{{ version.pending ? t('studio.skillEditor.pendingDraft') : t('studio.skillEditor.liveDraft') }}</p>
            <p v-else-if="canSubmitPlaza" class="skill-editor__plaza-hint">{{ t('studio.skillEditor.plazaHint') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" :disabled="submitting || mediaUploading || mdOptimizing" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <div class="publish-modal__form skill-editor__form">
          <label class="publish-field">
            <span>{{ t('studio.skillEditor.coverLabel') }} <i v-if="canSubmitPlaza">*</i></span>
            <div
              class="skill-editor__cover"
              :class="{ 'is-drag': coverDragging, 'is-filled': hasCover || coverBusy }"
              @click="!coverBusy && openPicker(true)"
              @dragenter.prevent="coverDragging = true"
              @dragover.prevent="coverDragging = true"
              @dragleave.prevent="coverDragging = false"
              @drop.prevent="onCoverDrop"
            >
              <div v-if="coverBusy" class="skill-editor__upload" aria-live="polite">
                <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
                <em>{{ t('上传中…') }}</em>
              </div>
              <video v-else-if="coverIsVideo" :src="resolveMediaUrl(form.video_url)" muted playsinline preload="metadata" />
              <img v-else-if="form.cover_url" :src="resolveMediaUrl(form.cover_url)" alt="">
              <span v-else class="skill-editor__cover-empty">
                <UIcon name="i-lucide-upload" class="size-6" />
                <em>{{ t('studio.skillEditor.coverTypes') }}</em>
                <small>{{ t('studio.skillEditor.coverDrop') }}</small>
              </span>
              <button
                v-if="hasCover && !coverBusy"
                type="button"
                class="skill-editor__preview-x"
                :aria-label="t('清除')"
                @click.stop="clearCover"
              >
                <UIcon name="i-lucide-x" class="size-3.5" />
              </button>
            </div>
            <small>{{ t('studio.skillEditor.coverHintPlaza') }}</small>
          </label>
          <label class="publish-field">
            <span>{{ t('studio.skillEditor.nameLabel') }} <i>*</i></span>
            <input v-model="form.title" maxlength="80" :placeholder="t('studio.skillEditor.namePlaceholder')">
          </label>
          <label class="publish-field">
            <span>{{ t('studio.skillEditor.descLabel') }} <i>*</i></span>
            <textarea v-model="form.description" rows="2" maxlength="500" :placeholder="t('studio.skillEditor.descPlaceholder')" />
          </label>
          <div class="publish-field">
            <div class="skill-editor__md-head">
              <span>{{ t('studio.skillEditor.contentLabel') }} <i>*</i></span>
              <div class="skill-editor__md-view" role="tablist">
                <button type="button" role="tab" :class="{ 'is-on': mdView === 'preview' }" :aria-selected="mdView === 'preview'" @click="mdView = 'preview'">
                  {{ t('studio.skillEditor.mdPreview') }}
                </button>
                <button type="button" role="tab" :class="{ 'is-on': mdView === 'code' }" :aria-selected="mdView === 'code'" @click="mdView = 'code'">
                  {{ t('studio.skillEditor.mdCode') }}
                </button>
                <button type="button" @click="pickMarkdown">{{ t('studio.skillEditor.mdUpload') }}</button>
                <button type="button" class="skill-editor__md-opt" :disabled="mdOptimizing || submitting || mediaUploading" @click="optimizeMarkdown">
                  {{ mdOptimizing ? t('studio.skillEditor.mdOptimizing') : t('studio.skillEditor.mdOptimize') }}
                </button>
              </div>
            </div>
            <StudioSkillMarkdown
              v-model="markdown"
              :view="mdView"
              :placeholder="t('studio.skillEditor.mdPlaceholder')"
              @blur="onMarkdownBlur"
            />
            <input ref="mdFileRef" type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" hidden @change="onMarkdownFile">
          </div>
          <label class="publish-field">
            <span>{{ t('studio.skillEditor.sceneLabel') }} <i>*</i></span>
            <textarea v-model="form.scene" rows="2" maxlength="200" :placeholder="t('studio.skillEditor.scenePlaceholder')" />
          </label>
          <label class="publish-field">
            <span>{{ t('studio.skillEditor.howtoLabel') }} <i>*</i></span>
            <textarea v-model="form.howto" rows="2" maxlength="500" :placeholder="t('studio.skillEditor.howtoPlaceholder')" />
          </label>
          <label class="publish-field">
            <span>{{ t('studio.skillEditor.outputLabel') }} <i>*</i></span>
            <textarea v-model="form.output" rows="2" maxlength="500" :placeholder="t('studio.skillEditor.outputPlaceholder')" />
          </label>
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
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="submitting || mediaUploading || mdOptimizing" @click="emit('close')">{{ t('取消') }}</button>
          <button
            type="button"
            class="plan-btn"
            :class="canSubmitPlaza ? 'plan-btn--ghost' : 'plan-btn--solid'"
            :disabled="submitting || mediaUploading || mdOptimizing"
            @click="submit(false)"
          >
            {{ submitting && !submittingPlaza ? t('保存中…') : t('保存') }}
          </button>
          <button
            v-if="canSubmitPlaza"
            type="button"
            class="plan-btn plan-btn--solid"
            :disabled="submitting || mediaUploading || mdOptimizing"
            @click="submit(true)"
          >
            {{ submitting && submittingPlaza ? t('studio.skillEditor.submittingPlaza') : t('studio.skillEditor.submitPlaza') }}
          </button>
        </footer>
      </div>
    </div>
    <CanvasAssetPicker
      :open="pickerOpen"
      :title="t('选择封面')"
      :accept="['image', 'video']"
      :auto-upload="pickerAuto"
      upload-source="cover"
      single
      @close="pickerOpen = false"
      @pick="onPicked"
      @uploading="onPickerUploading"
      @upload-start="onUploadStart"
      @upload-fail="onUploadFail"
    />
  </Teleport>
</template>
