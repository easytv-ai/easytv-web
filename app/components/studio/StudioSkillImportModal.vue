<script setup lang="ts">
import skillApi, { type SkillDraft } from '~/api/skill'

const { t } = useI18n()

const MAX_BYTES = 50 * 1024 * 1024

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{
  close: []
  ready: [draft: SkillDraft]
}>()

const file = ref<File | null>(null)
const dragging = ref(false)
const busy = ref(false)
const error = ref('')
const zipInput = ref<HTMLInputElement | null>(null)
const folderInput = ref<HTMLInputElement | null>(null)

watch(() => props.open, (open) => {
  if (!open)
    return
  file.value = null
  error.value = ''
  busy.value = false
  dragging.value = false
})

function isZipOrMd(name: string) {
  return /\.(zip|md|markdown)$/i.test(name)
}

function pickFromList(files: FileList | File[]) {
  const list = [...files]
  const skill = list.find(item => /(^|\/|\\)skill\.md$/i.test(item.webkitRelativePath || item.name) || /(^|\/|\\)skill\.markdown$/i.test(item.webkitRelativePath || item.name))
  const md = list.find(item => isZipOrMd(item.name) && !/\.zip$/i.test(item.name))
  const zip = list.find(item => /\.zip$/i.test(item.name))
  return skill || zip || md || null
}

function setFile(next: File | null) {
  error.value = ''
  if (!next) {
    file.value = null
    return
  }
  if (next.size > MAX_BYTES) {
    error.value = t('studio.skillCreate.tooLarge')
    return
  }
  if (!isZipOrMd(next.name) && !/skill\.md$/i.test(next.webkitRelativePath || next.name)) {
    error.value = t('studio.skillCreate.formatHint')
    return
  }
  file.value = next
}

function onDrop(event: DragEvent) {
  dragging.value = false
  if (event.dataTransfer?.files?.length)
    setFile(pickFromList(event.dataTransfer.files))
}

function onZipChange(event: Event) {
  const input = event.target as HTMLInputElement
  setFile(input.files?.[0] || null)
  input.value = ''
}

function onFolderChange(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = input.files?.length ? pickFromList(input.files) : null
  if (input.files?.length && !picked)
    error.value = t('studio.skillCreate.missingMarkdown')
  else
    setFile(picked)
  input.value = ''
}

async function confirm() {
  if (busy.value || !file.value)
    return
  busy.value = true
  error.value = ''
  try {
    const res = await skillApi.importPackage(file.value)
    if (!res?.success || !res.data) {
      error.value = res?.message || t('studio.skillCreate.importFailed')
      return
    }
    emit('ready', res.data)
    emit('close')
  }
  catch {
    error.value = t('studio.skillCreate.importFailed')
  }
  finally {
    busy.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !props.open || busy.value)
    return
  event.stopPropagation()
  emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, true)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="studio-modal-mask" @click.self="!busy && emit('close')">
      <div class="studio-modal publish-modal skill-import" role="dialog" aria-modal="true" aria-labelledby="skill-import-title">
        <header class="asset-picker__head">
          <div>
            <h2 id="skill-import-title">{{ t('studio.skillCreate.importModalTitle') }}</h2>
            <p>{{ t('studio.skillCreate.importHint') }}</p>
          </div>
          <button type="button" class="trash-modal__close" :aria-label="t('关闭')" :disabled="busy" @click="emit('close')">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </header>

        <div
          class="skill-distill__drop skill-import__drop"
          :class="{ 'is-on': dragging }"
          @dragenter.prevent="dragging = true"
          @dragover.prevent="dragging = true"
          @dragleave.prevent="dragging = false"
          @drop.prevent="onDrop"
        >
          <input ref="zipInput" type="file" hidden accept=".zip,.md,.markdown,application/zip,text/markdown" :disabled="busy" @change="onZipChange">
          <input ref="folderInput" type="file" hidden webkitdirectory :disabled="busy" @change="onFolderChange">
          <UIcon name="i-lucide-file-archive" class="size-8" />
          <p>{{ file ? file.name : t('studio.skillCreate.dropHint') }}</p>
          <div class="skill-distill__acts">
            <button type="button" :disabled="busy" @click="zipInput?.click()">
              <UIcon name="i-lucide-file-up" class="size-3.5" />
              {{ t('studio.skillCreate.chooseZip') }}
            </button>
            <button type="button" :disabled="busy" @click="folderInput?.click()">
              <UIcon name="i-lucide-folder-up" class="size-3.5" />
              {{ t('studio.skillCreate.chooseFolder') }}
            </button>
          </div>
          <small>{{ t('studio.skillCreate.formatHint') }}</small>
        </div>

        <p v-if="error" class="publish-error">{{ error }}</p>

        <footer class="plan-confirm__actions publish-modal__foot">
          <button type="button" class="plan-btn plan-btn--ghost" :disabled="busy" @click="emit('close')">{{ t('取消') }}</button>
          <button type="button" class="plan-btn plan-btn--solid" :disabled="busy || !file" @click="confirm">
            {{ busy ? t('studio.skillCreate.importing') : t('studio.skillCreate.confirmImport') }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
