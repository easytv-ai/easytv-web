<script setup lang="ts">
import promptApi from '~/api/prompt'
import type { Prompt } from '~/types/creative'

const props = defineProps<{ item?: Prompt, editing: boolean, initialContent?: string }>()
const emit = defineEmits<{ close: [], changed: [deleted: boolean] }>()
const { t } = useI18n()
const dialog = useTemplateRef('dialog')
const title = ref(props.item?.title || '')
const content = ref(props.item?.content || props.initialContent || '')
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
  if (busy.value)
    return
  const deleting = confirming.value
  const id = props.editing ? props.item?.id : undefined
  if (deleting && !id)
    return
  const draft = { title: title.value.trim(), content: content.value.trim(), tags: tags.value }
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
            <textarea v-model="content" rows="7" maxlength="8000" required dir="auto" />
          </label>
          <label>
            {{ t('标签') }}
            <input v-model="tagInput" :placeholder="t('studio.prompts.tagHint')" :aria-invalid="invalidTags">
          </label>
          <p v-if="tooLong" role="alert">{{ titleLength }} / 200 · {{ contentLength }} / 8000</p>
          <p v-if="invalidTags" role="alert">{{ t('studio.prompts.tagLimit') }}</p>
        </template>
        <p v-if="error" role="alert">{{ error }}</p>
        <footer>
          <button v-if="editing && !confirming" type="button" class="plan-btn plan-btn--ghost danger" :disabled="busy" @click="confirming = true; error = ''">
            {{ t('删除') }}
          </button>
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="busy" @click="cancel">{{ t('取消') }}</button>
          <button type="submit" class="plan-btn" :class="confirming ? 'danger' : 'plan-btn--solid'" :disabled="busy || (!confirming && (!title.trim() || !content.trim() || tooLong || invalidTags))">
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
  width: min(540px, 94vw);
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
input, textarea {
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
footer { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
button:disabled { opacity: .5; }
.danger, [role="alert"] { color: var(--ui-error); }
.danger:first-child { margin-right: auto; }
</style>
