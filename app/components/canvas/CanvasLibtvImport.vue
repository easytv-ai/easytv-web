<script setup lang="ts">
import canvasApi from '~/api/canvas'
import { LIBTV_EXTRACT_SNIPPET, parseLibtvPaste } from '~/utils/libtv-import'

const props = defineProps<{
  open: boolean
  beforeImport?: () => boolean | Promise<boolean>
}>()

const emit = defineEmits<{ close: [], imported: [id: number] }>()

const { t } = useI18n()
const text = ref('')
const busy = ref(false)
const copied = ref(false)
const errorKey = ref('')
const errorDetail = ref('')

const preview = computed(() => text.value.trim() ? parseLibtvPaste(text.value) : null)
const previewCounts = computed(() => {
  const parsed = preview.value
  return parsed?.ok ? { nodes: parsed.graph.nodes.length, edges: parsed.graph.edges.length } : null
})

watch(() => props.open, (open) => {
  if (!open)
    return
  copied.value = false
  errorKey.value = ''
  errorDetail.value = ''
})

function close() {
  if (!busy.value)
    emit('close')
}

async function copySnippet() {
  copied.value = false
  errorKey.value = ''
  errorDetail.value = ''
  try {
    await navigator.clipboard.writeText(LIBTV_EXTRACT_SNIPPET)
    copied.value = true
    return
  }
  catch {
    // 剪贴板权限被拦时，退回选中文本再复制
  }
  const area = document.createElement('textarea')
  area.value = LIBTV_EXTRACT_SNIPPET
  area.setAttribute('readonly', '')
  document.body.append(area)
  area.select()
  const ok = document.execCommand('copy')
  area.remove()
  if (ok)
    copied.value = true
  else
    errorKey.value = 'canvas.page.libtvCopyFailed'
}

async function submit() {
  const parsed = parseLibtvPaste(text.value)
  if (!parsed.ok) {
    errorKey.value = parsed.reason === 'empty'
      ? 'canvas.page.libtvEmpty'
      : parsed.reason === 'too-big'
        ? 'canvas.page.libtvTooBig'
        : 'canvas.page.libtvInvalid'
    errorDetail.value = ''
    return
  }
  if (props.beforeImport && !(await props.beforeImport()))
    return
  busy.value = true
  errorKey.value = ''
  errorDetail.value = ''
  try {
    const res = await canvasApi.create({ name: parsed.name, graph: parsed.graph })
    if (!res?.success || !res.data?.id)
      throw new Error(res?.message || '')
    text.value = ''
    emit('imported', res.data.id)
  }
  catch (error) {
    errorKey.value = 'canvas.page.libtvFailed'
    errorDetail.value = error instanceof Error ? error.message : ''
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="studio-modal-mask studio-confirm-mask"
      @click.self="close"
      @pointerdown.stop
    >
      <div class="studio-confirm canvas-libtv" role="dialog" aria-modal="true" aria-labelledby="canvas-libtv-title">
        <header class="studio-confirm__head">
          <h2 id="canvas-libtv-title">{{ t('canvas.page.libtvTitle') }}</h2>
          <button type="button" class="studio-confirm__close" :aria-label="t('关闭')" :disabled="busy" @click="close">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>
        <p>{{ t('canvas.page.libtvSteps') }}</p>
        <p class="canvas-libtv__note">{{ t('canvas.page.libtvLocal') }}</p>
        <div class="canvas-libtv__tools">
          <button type="button" class="studio-confirm__btn" :disabled="busy" @click="copySnippet">
            {{ t('canvas.page.libtvCopy') }}
          </button>
          <span v-if="copied">{{ t('canvas.page.libtvCopied') }}</span>
        </div>
        <textarea
          v-model="text"
          class="canvas-libtv__input"
          spellcheck="false"
          :placeholder="t('canvas.page.libtvPlaceholder')"
          :disabled="busy"
        />
        <p v-if="previewCounts" class="canvas-libtv__preview">
          {{ t('canvas.page.libtvPreview', previewCounts) }}
        </p>
        <p v-else-if="errorKey" class="canvas-libtv__error">{{ errorDetail || t(errorKey) }}</p>
        <div class="studio-confirm__actions">
          <button type="button" class="studio-confirm__btn" :disabled="busy" @click="close">{{ t('关闭') }}</button>
          <button type="button" class="studio-confirm__btn is-primary" :disabled="busy || !text.trim()" @click="submit">
            {{ busy ? t('canvas.page.libtvBusy') : t('canvas.page.libtvSubmit') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.canvas-libtv {
  width: min(520px, calc(100% - 40px));
}

.canvas-libtv__note,
.canvas-libtv__preview,
.canvas-libtv__error {
  margin-top: 8px;
  font-size: 12px;
}

.canvas-libtv__note,
.canvas-libtv__preview {
  color: var(--st-text-soft);
}

.canvas-libtv__error {
  color: #ef4444;
}

.canvas-libtv__tools {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
}

.canvas-libtv__tools span {
  color: var(--st-text-soft);
  font-size: 12px;
}

.canvas-libtv__input {
  display: block;
  width: 100%;
  min-height: 140px;
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid var(--st-border);
  border-radius: 12px;
  background: var(--st-bg);
  color: var(--st-text);
  font: inherit;
  font-size: 12px;
  line-height: 1.5;
  resize: vertical;
}
</style>
