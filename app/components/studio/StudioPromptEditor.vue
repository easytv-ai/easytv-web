<script setup lang="ts">
import promptApi from '~/api/prompt'
import { preparePromptImage, promptImageFields, type PromptImages } from '~/utils/prompt-image'
import { resolveMediaUrl } from '~/utils/media'
import type { Prompt } from '~/types/creative'

const props = defineProps<{ item?: Prompt, editing: boolean, initialContent?: string }>()
const emit = defineEmits<{ close: [], changed: [deleted: boolean] }>()
const { t } = useI18n()
const dialog = useTemplateRef('dialog')
const title = ref(props.item?.title || '')
const content = ref(props.item?.content || props.initialContent || '')
const category = ref(props.item?.category || '')
const images = reactive<PromptImages>({ cover_url: props.item?.cover_url || '', result_url: props.item?.result_url || '' })
const slots = [
  { key: 'cover_url', label: 'studio.prompts.cover' },
  { key: 'result_url', label: 'studio.prompts.result' },
] as const
const preparing = ref<keyof PromptImages>()
const tagInput = ref(props.item?.tags.join(', ') || '')
const tags = computed(() => [...new Set(tagInput.value.split(/[,，]/).map(tag => tag.trim()).filter(Boolean))])
const titleLength = computed(() => [...title.value.trim()].length)
const contentLength = computed(() => [...content.value.trim()].length)
const tooLong = computed(() => titleLength.value > 200 || contentLength.value > 8000)
const invalidTags = computed(() => tags.value.some(tag => [...tag].length > 30) || [...tags.value.join(',')].length > 255)
const busy = ref(false)
const confirming = ref(false)
const error = ref('')
const heading = computed(() => props.editing ? t('studio.prompts.edit') : props.item ? t('studio.prompts.saveAs') : t('studio.prompts.create'))

async function chooseImage(event: Event, key: keyof PromptImages) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || busy.value || preparing.value)
    return
  error.value = ''
  preparing.value = key
  try {
    images[key] = await preparePromptImage(file)
  }
  catch {
    error.value = t('studio.prompts.invalidImage')
  }
  finally {
    preparing.value = undefined
  }
}

function cancel() {
  if (busy.value)
    return
  if (confirming.value) {
    confirming.value = false
    error.value = ''
  }
  else {
    emit('close')
  }
}

async function submit() {
  if (busy.value || preparing.value)
    return
  const deleting = confirming.value
  const id = props.editing ? props.item?.id : undefined
  if (deleting && !id)
    return
  const draft = {
    title: title.value.trim(),
    content: content.value.trim(),
    tags: tags.value,
    category: category.value.trim(),
    ...promptImageFields(props.item, props.editing, images),
  }
  if (!deleting && (!draft.title || !draft.content || tooLong.value || invalidTags.value))
    return
  busy.value = true
  error.value = ''
  const fallback = deleting ? t('删除失败') : t('保存失败')
  try {
    const res = deleting && id ? await promptApi.remove(id) : await promptApi.save(draft, id)
    if (res?.success)
      emit('changed', deleting)
    else
      error.value = res?.message || fallback
  }
  catch {
    error.value = fallback
  }
  finally {
    busy.value = false
  }
}

onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="prompt-editor" aria-labelledby="prompt-editor-heading" @cancel.prevent="cancel" @keydown.stop>
      <form @submit.prevent="submit">
        <h2 id="prompt-editor-heading">{{ confirming ? t('studio.prompts.confirm', { title: item?.title }) : heading }}</h2>
        <template v-if="!confirming">
          <label>
            {{ t('标题') }}
            <input v-model="title" maxlength="200" required autofocus>
          </label>
          <label>
            {{ t('提示词') }}
            <textarea v-model="content" rows="5" maxlength="8000" required dir="auto" />
          </label>
          <div class="fields">
            <label>
              {{ t('分类') }}
              <input v-model="category" maxlength="50">
            </label>
            <label>
              {{ t('标签') }}
              <input v-model="tagInput" :placeholder="t('studio.prompts.tagHint')" :aria-invalid="invalidTags">
            </label>
          </div>
          <div class="images">
            <div v-for="slot in slots" :key="slot.key" class="image-field">
              <div class="image-heading">
                <span>{{ t(slot.label) }}</span>
                <button v-if="images[slot.key]" type="button" :aria-label="t('studio.prompts.removeImage', { name: t(slot.label) })" :disabled="busy || !!preparing" @click="images[slot.key] = ''">
                  <UIcon name="i-lucide-x" class="size-4" />
                </button>
              </div>
              <label class="image-picker">
                <input type="file" class="sr-only" accept="image/jpeg,image/png,image/webp" :aria-label="t(slot.label)" :disabled="busy || !!preparing" @change="chooseImage($event, slot.key)">
                <img v-if="images[slot.key]" :src="resolveMediaUrl(images[slot.key])" alt="" referrerpolicy="no-referrer">
                <span :class="{ replace: images[slot.key] }">
                  <UIcon v-if="preparing === slot.key" name="i-lucide-loader-circle" class="size-4 animate-spin" />
                  <UIcon v-else :name="images[slot.key] ? 'i-lucide-refresh-cw' : 'i-lucide-image-plus'" class="size-4" />
                  {{ images[slot.key] ? t('studio.prompts.replace') : t('studio.prompts.upload') }}
                </span>
              </label>
            </div>
          </div>
          <small>{{ t('studio.prompts.imageHint') }}</small>
          <p v-if="tooLong" role="alert">{{ titleLength }} / 200 · {{ contentLength }} / 8000</p>
          <p v-if="invalidTags" role="alert">{{ t('studio.prompts.tagLimit') }}</p>
        </template>
        <p v-if="error" role="alert">{{ error }}</p>
        <footer>
          <button v-if="editing && !confirming" type="button" class="plan-btn plan-btn--ghost danger" :disabled="busy || !!preparing" @click="confirming = true; error = ''">
            {{ t('删除') }}
          </button>
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="busy" @click="cancel">{{ t('取消') }}</button>
          <button type="submit" class="plan-btn" :class="confirming ? 'danger' : 'plan-btn--solid'" :disabled="busy || !!preparing || (!confirming && (!title.trim() || !content.trim() || tooLong || invalidTags))">
            <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-4 animate-spin" />
            {{ confirming ? t('删除') : t('保存') }}
          </button>
        </footer>
      </form>
    </dialog>
  </Teleport>
</template>

<style scoped>
.prompt-editor {
  margin: auto;
  width: min(580px, 94vw);
  overflow-y: auto;
  max-height: 92dvh;
  border: 0;
  border-radius: var(--ea-radius-2xl);
  background: var(--st-elevated);
  color: var(--st-text);
  box-shadow: var(--st-shadow);
  padding: clamp(16px, 4vw, 28px);
  overflow-wrap: anywhere;
}
.prompt-editor::backdrop { background: color-mix(in srgb, var(--color-black) 55%, transparent); }
form, label { display: grid; gap: 16px; min-width: 0; }
label { gap: 6px; font-size: 14px; font-weight: 500; }
h2 { font-weight: 650; font-size: 20px; }
input:not([type="file"]), textarea {
  width: 100%;
  min-width: 0;
  background: var(--st-hover);
  padding: 10px 12px;
  border: 1px solid var(--st-border);
  border-radius: var(--ea-radius-md);
  font-weight: 400;
  resize: vertical;
}
input:focus, textarea:focus { outline: 2px solid var(--st-plan); }
.fields, .images { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.fields { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
.image-heading { display: flex; min-height: 26px; align-items: center; justify-content: space-between; font-size: 14px; font-weight: 500; }
.image-heading button { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; cursor: pointer; }
.image-heading button:hover { background: var(--st-hover); }
.image-picker {
  position: relative;
  display: grid;
  place-items: center;
  margin-top: 4px;
  overflow: hidden;
  height: clamp(96px, 15dvh, 146px);
  border: 1px dashed var(--st-border);
  border-radius: var(--ea-radius-md);
  background: var(--st-hover);
  cursor: pointer;
}
.image-picker:hover { border-color: var(--st-muted); }
.image-picker:focus-within { outline: 2px solid var(--st-text); outline-offset: 2px; }
.image-picker img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.image-picker span { display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; }
.image-picker .replace { position: absolute; bottom: 8px; padding: 4px 10px; border-radius: 20px; background: rgb(0 0 0 / 68%); color: white; }
small { margin-top: -7px; color: var(--st-muted); font-size: 12px; line-height: 1.5; }
@media (max-width: 440px) {
  .fields { grid-template-columns: minmax(0, 1fr); }
}
footer .plan-btn { width: auto; min-height: 36px; gap: 6px; }
footer { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
button:disabled { opacity: .5; }
.danger, [role="alert"] { color: var(--ui-error); }
.danger:first-child { margin-right: auto; }
</style>
