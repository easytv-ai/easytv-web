<script setup lang="ts">
import { skillVersions } from '~/utils/skill-versions'
import skillApi, { type MySkillPayload } from '~/api/skill'
import type { Asset, Skill, SkillExampleAsset } from '~/types/creative'
import { resolveMediaUrl } from '~/utils/media'
import { skillExampleAssets } from '~/utils/skill-example'
import { composeSkillMarkdown, parseSkillMarkdown, patchSkillFrontmatter } from '~/utils/skill-markdown'

const { t } = useI18n()

/**
 * OiiOii 式技能包编辑器：作者维护 SKILL.md，资源附件另开一页。
 * 简介 / 准备 / 产出 / 试一试例句保存时由 Agent 从正文抽出。
 */
const props = defineProps<{
  open: boolean
  /** 传入表示编辑，否则新建 */
  skill: Skill | null
  /** 新建时的预填（从画布「存为 Skill」、蒸馏、导入） */
  preset?: { title?: string, description?: string, prompt?: string, guide?: string, howto?: string, output?: string, example?: string, example_assets?: SkillExampleAsset[], category?: string, cover_url?: string, video_url?: string, cover_asset_id?: number, video_asset_id?: number } | null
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
const pickerTarget = ref<'cover' | 'video' | 'example'>('cover')
const pickerAuto = ref(false)
const mediaUploading = ref(false)
const localPreview = ref('')
const form = reactive({
  title: '',
  description: '',
  category: '',
  cover_url: '',
  video_url: '',
  cover_asset_id: undefined as number | undefined,
  video_asset_id: undefined as number | undefined,
  guide: '',
  howto: '',
  output: '',
  example: '',
  example_assets: [] as SkillExampleAsset[],
  shared: false,
})
const pickerKind = computed(() => pickerTarget.value === 'video' ? 'video' as const : 'image' as const)
const coverBusy = computed(() => mediaUploading.value && pickerTarget.value === 'cover')
const videoBusy = computed(() => mediaUploading.value && pickerTarget.value === 'video')
const exampleBusy = computed(() => mediaUploading.value && pickerTarget.value === 'example')
const exampleRemaining = computed(() => Math.max(0, 5 - form.example_assets.length))
/** 这份技能原先只有提示词模板、没有指令。保存时清掉模板，避免对话里再贴一遍。 */
const clearLegacyPrompt = ref(false)
/** 本次弹窗里刚创建出的 id。保存失败后再点「提交到广场」走更新，避免重复建一条。 */
const createdId = ref(0)
const packTab = ref<'md' | 'assets'>('md')
const markdown = ref('')
const parsed = computed(() => parseSkillMarkdown(markdown.value))
const version = computed(() => skillVersions(props.skill))
const canSubmitPlaza = computed(() => version.value.canEdit && !version.value.pending)

function blankMarkdown() {
  return composeSkillMarkdown({
    title: t('studio.skillEditor.untitled'),
    guide: t('studio.skillEditor.mdBody'),
  })
}

watch(() => props.open, (open) => {
  if (!open)
    return
  void loadCategories()
  error.value = ''
  createdId.value = 0
  packTab.value = 'md'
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
    howto: props.skill?.howto ?? props.preset?.howto ?? '',
    output: props.skill?.output ?? props.preset?.output ?? '',
    example: props.skill?.example ?? props.preset?.example ?? '',
    example_assets: skillExampleAssets(props.skill?.example_assets ?? props.preset?.example_assets).slice(0, 5),
    guide: storedGuide || legacyPrompt,
    shared: props.skill?.shared === 1,
  })
  markdown.value = (props.skill || props.preset)
    ? composeSkillMarkdown({
        title: form.title,
        description: form.description,
        category: form.category,
        guide: form.guide,
      })
    : blankMarkdown()
})

function setCategory(name: string) {
  const next = form.category === name ? '' : name
  form.category = next
  markdown.value = patchSkillFrontmatter(markdown.value, { category: next })
}

const withTemplate = computed(() => !props.skill && !!props.canvasId)
const hasDraft = computed(() => {
  const src = props.skill ?? props.preset
  if (!src)
    return false
  const title = (src.title || '').trim()
  const guide = (src.guide || src.prompt || '').trim()
  return Boolean(guide || (title && title !== t('studio.skillEditor.untitled')))
})

function applyAgentMarkdown(next: string) {
  markdown.value = next
  const draft = parseSkillMarkdown(next)
  if (draft.title)
    form.title = draft.title
  if (draft.description)
    form.description = draft.description
  if (draft.category)
    form.category = draft.category
  if (draft.guide)
    form.guide = draft.guide
  packTab.value = 'md'
}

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

function openPicker(target: 'cover' | 'video' | 'example', auto = false) {
  if (mediaUploading.value || submitting.value)
    return
  if (target === 'example' && exampleRemaining.value <= 0)
    return
  pickerTarget.value = target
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
  pickerOpen.value = false
  mediaUploading.value = false
  dropLocalPreview()
  if (pickerTarget.value === 'example') {
    const next = assets.filter(item => item.type === 'image' && item.url)
    for (const asset of next) {
      if (form.example_assets.length >= 5)
        break
      if (form.example_assets.some(item => (item.id || item.asset_id) === asset.id || item.url === asset.url))
        continue
      form.example_assets.push({ id: asset.id, url: asset.url, name: asset.name || '' })
    }
    toast.add({
      title: t('studio.skillEditor.exampleUploaded'),
      color: 'success',
      close: false,
      progress: false,
      orientation: 'horizontal',
    })
    return
  }
  const asset = assets.find(item => item.type === pickerKind.value) || assets[0]
  if (!asset)
    return
  if (pickerTarget.value === 'video') {
    form.video_url = asset.url
    form.video_asset_id = asset.id
  }
  else {
    form.cover_url = asset.url
    form.cover_asset_id = asset.id
  }
  toast.add({
    title: pickerTarget.value === 'video' ? t('studio.skillEditor.videoUploaded') : t('studio.skillEditor.coverUploaded'),
    color: 'success',
    close: false,
    progress: false,
    orientation: 'horizontal',
  })
}

function removeExample(index: number) {
  form.example_assets.splice(index, 1)
}

async function submit(toPlaza = false) {
  if (submitting.value || mediaUploading.value)
    return
  if (!version.value.canEdit || (toPlaza && !canSubmitPlaza.value)) {
    error.value = t('studio.skillEditor.locked')
    return
  }
  const draft = parseSkillMarkdown(markdown.value)
  form.title = draft.title
  form.description = draft.description || form.description
  form.category = draft.category || form.category
  form.guide = draft.guide
  if (draft.howto)
    form.howto = draft.howto
  if (draft.output)
    form.output = draft.output
  if (draft.example)
    form.example = draft.example
  const title = form.title.trim()
  const description = form.description.trim()
  const guide = form.guide.trim()
  const cover = form.cover_url.trim()
  if (!title || title === t('studio.skillEditor.untitled')) {
    error.value = t('studio.skillEditor.nameRequired')
    packTab.value = 'md'
    return
  }
  if (!form.category) {
    error.value = t('studio.skillEditor.categoryRequired')
    packTab.value = 'assets'
    return
  }
  if (!guide) {
    error.value = t('studio.skillEditor.instructionRequired')
    packTab.value = 'md'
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
      howto: form.howto.trim(),
      output: form.output.trim(),
      example: form.example.trim(),
      example_assets: skillExampleAssets(form.example_assets).slice(0, 5),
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
      <div class="studio-modal skill-editor skill-pack" role="dialog" aria-modal="true" aria-labelledby="skill-editor-title">
        <header class="skill-pack__head">
          <div class="skill-pack__identity">
            <strong id="skill-editor-title">{{ parsed.title || t('studio.skillEditor.untitled') }}</strong>
            <small v-if="withTemplate">{{ t('studio.skillEditor.canvasSaveHint', { n: canvasNodes ?? 0 }) }}</small>
            <small v-else-if="version.saveAsDraft">{{ version.pending ? t('studio.skillEditor.pendingDraft') : t('studio.skillEditor.liveDraft') }}</small>
            <small v-else>{{ t('studio.skillEditor.packHint') }}</small>
          </div>
          <div class="skill-pack__head-acts">
            <button type="button" class="plan-btn plan-btn--ghost" :disabled="submitting || mediaUploading" @click="emit('close')">{{ t('取消') }}</button>
            <button
              type="button"
              class="plan-btn"
              :class="canSubmitPlaza ? 'plan-btn--ghost' : 'plan-btn--solid'"
              :disabled="submitting || mediaUploading"
              @click="submit(false)"
            >
              {{ submitting && !submittingPlaza ? t('保存中…') : version.saveAsDraft ? t('studio.skillEditor.saveDraft') : t('studio.skillEditor.doneAction') }}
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
            <button type="button" class="trash-modal__close" :aria-label="t('关闭')" :disabled="submitting || mediaUploading" @click="emit('close')">
              <UIcon name="i-lucide-x" class="size-4" />
            </button>
          </div>
        </header>

        <div class="skill-pack__body">
          <StudioSkillAgent
            :open="open"
            :markdown="markdown"
            :has-draft="hasDraft"
            :disabled="submitting || !version.canEdit"
            @apply="applyAgentMarkdown"
          />
          <nav class="skill-pack__nav" :aria-label="t('studio.skillEditor.packNav')">
            <button type="button" :class="{ 'is-on': packTab === 'md' }" @click="packTab = 'md'">
              <UIcon name="i-lucide-file-text" class="size-4" />
              SKILL.md
            </button>
            <button type="button" :class="{ 'is-on': packTab === 'assets' }" @click="packTab = 'assets'">
              <UIcon name="i-lucide-paperclip" class="size-4" />
              {{ t('studio.skillEditor.assetsTab') }}
            </button>
          </nav>

          <div v-if="packTab === 'md'" class="skill-pack__file">
            <div class="skill-pack__filename">
              <UIcon name="i-lucide-file-code" class="size-3.5" />
              SKILL.md
              <small>{{ t('studio.skillEditor.skillMdHint') }}</small>
            </div>
            <textarea
              v-model="markdown"
              maxlength="30000"
              class="skill-pack__md"
              spellcheck="false"
              :placeholder="t('studio.skillEditor.instructionPlaceholder')"
            />
          </div>

          <div v-else class="skill-pack__file skill-pack__assets">
            <label class="publish-field">
              <span>{{ t('技能分类') }} <i>*</i></span>
              <div class="publish-tags">
                <button
                  v-for="c in categories"
                  :key="c"
                  type="button"
                  :class="{ 'is-on': parsed.category === c || form.category === c }"
                  @click="setCategory(c)"
                >
                  {{ t(c) }}
                </button>
              </div>
            </label>
            <div class="publish-field">
              <span>{{ t('studio.skillEditor.exampleAssetsLabel') }}</span>
              <div class="skill-editor__examples">
                <div v-for="(item, index) in form.example_assets" :key="`${item.id || item.asset_id}-${item.url}`" class="skill-editor__thumb is-filled">
                  <img :src="resolveMediaUrl(item.url)" :alt="item.name">
                  <button type="button" class="skill-editor__preview-x" :aria-label="t('清除')" @click="removeExample(index)">
                    <UIcon name="i-lucide-x" class="size-3.5" />
                  </button>
                </div>
                <button
                  v-if="exampleRemaining && !exampleBusy"
                  type="button"
                  class="skill-editor__thumb"
                  @click="openPicker('example', true)"
                >
                  <UIcon name="i-lucide-image-plus" class="size-5" />
                  <em>{{ t('studio.skillEditor.exampleAssetsHint', { n: exampleRemaining }) }}</em>
                </button>
                <div v-else-if="exampleBusy" class="skill-editor__thumb is-filled">
                  <div class="skill-editor__upload" aria-live="polite">
                    <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
                    <em>{{ t('上传中…') }}</em>
                  </div>
                </div>
              </div>
              <div v-if="exampleRemaining" class="skill-editor__acts">
                <button type="button" :disabled="mediaUploading" @click="openPicker('example', true)">
                  <UIcon name="i-lucide-upload" class="size-3.5" />
                  {{ exampleBusy ? t('上传中…') : t('common.shared.localUpload') }}
                </button>
                <button type="button" :disabled="mediaUploading" @click="openPicker('example')">
                  <UIcon name="i-lucide-folder-input" class="size-3.5" />
                  {{ t('从资产选择') }}
                </button>
              </div>
              <small class="skill-editor__hint">{{ t('assets.library.attachmentHint') }}</small>
            </div>
            <div class="skill-editor__media">
              <div class="skill-editor__slot">
                <span>{{ t('封面') }} <i v-if="canSubmitPlaza">*</i></span>
                <button v-if="!form.cover_url && !coverBusy" type="button" class="skill-editor__frame" @click="openPicker('cover', true)">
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
                  <button type="button" :disabled="mediaUploading" @click="openPicker('cover', true)">
                    <UIcon name="i-lucide-upload" class="size-3.5" />
                    {{ coverBusy ? t('上传中…') : t('common.shared.localUpload') }}
                  </button>
                  <button type="button" :disabled="mediaUploading" @click="openPicker('cover')">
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
          </div>
        </div>
        <p v-if="error" class="publish-error skill-pack__error">{{ error }}</p>
      </div>
    </div>
    <CanvasAssetPicker
      :open="pickerOpen"
      :title="pickerTarget === 'video' ? t('studio.skillEditor.pickVideo') : pickerTarget === 'example' ? t('studio.skillEditor.pickExample') : t('选择封面')"
      :accept="pickerKind === 'video' ? ['video'] : ['image']"
      :auto-upload="pickerAuto"
      :upload-source="pickerTarget === 'video' ? 'skill_video' : 'cover'"
      :single="pickerTarget !== 'example'"
      @close="pickerOpen = false"
      @pick="onPicked"
      @uploading="onPickerUploading"
      @upload-start="onUploadStart"
      @upload-fail="onUploadFail"
    />
  </Teleport>
</template>
