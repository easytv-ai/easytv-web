<script setup lang="ts">
import type { Asset } from '~/types/creative'
import { CREATE_MAX_INPUT, CREATE_STYLE_PRESETS } from '~/components/create/CreateStepInput.vue'
import type { ChatEntryDraft } from '~/utils/chat-entry'

const emit = defineEmits<{
  pickAsset: []
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const { requireLogin } = useRequireLogin()

type Ratio = NonNullable<ChatEntryDraft['createRatio']>

const RATIOS: Ratio[] = ['9:16', '16:9', '1:1', '3:4']
const CREATE_DRAFT_KEY = 'easytv-create-draft'

const rootEl = ref<HTMLElement | null>(null)
const boxEl = ref<HTMLTextAreaElement | null>(null)
const fileEl = ref<HTMLInputElement | null>(null)
const script = ref('')
const editing = ref(false)
const styleName = ref('')
const ratio = ref<Ratio>('9:16')
const menu = ref<'style' | 'ratio' | ''>('')
const note = ref('')
const assets = ref<Asset[]>([])

const text = computed(() => script.value.trim())
const showEditor = computed(() => editing.value || !!script.value)
const canStart = computed(() => !!text.value)

function toggleMenu(next: 'style' | 'ratio') {
  menu.value = menu.value === next ? '' : next
}

function beginPaste() {
  editing.value = true
  note.value = ''
  nextTick(() => boxEl.value?.focus())
}

function takeText(raw: string) {
  const trimmed = raw.replace(/^\uFEFF/, '')
  if (trimmed.length > CREATE_MAX_INPUT) {
    script.value = trimmed.slice(0, CREATE_MAX_INPUT)
    note.value = t('home.dramaTrimmed', { n: CREATE_MAX_INPUT })
  }
  else {
    script.value = trimmed
    note.value = ''
  }
  editing.value = true
}

async function readFile(file: File) {
  const name = file.name.toLowerCase()
  const textFile = file.type.startsWith('text/') || /\.(txt|md|markdown|text)$/.test(name)
  if (!textFile) {
    note.value = t('home.dramaFileType')
    return
  }
  takeText(await file.text())
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file)
    void readFile(file)
}

function onDrop(event: DragEvent) {
  const file = event.dataTransfer?.files?.[0]
  if (file)
    void readFile(file)
}

function useSkill(prompt: string) {
  const next = prompt.trim()
  if (!next)
    return
  takeText(text.value ? `${text.value}\n\n${next}` : next)
}

function addAssets(items: Asset[]) {
  const known = new Set(assets.value.map(item => item.id))
  assets.value = [...assets.value, ...items.filter(item => !known.has(item.id))]
}

function removeAsset(id: number) {
  assets.value = assets.value.filter(item => item.id !== id)
}

function styleLabel() {
  const name = styleName.value.trim()
  return [name, ratio.value].filter(Boolean).join(' ')
}

function startFilm() {
  if (!text.value) {
    note.value = t('home.dramaNeed')
    beginPaste()
    return
  }
  if (!requireLogin(localePath('/create')))
    return
  const style = styleLabel()
  try {
    sessionStorage.setItem(CREATE_DRAFT_KEY, JSON.stringify({
      input: text.value.slice(0, CREATE_MAX_INPUT),
      targetSeconds: 30,
      style,
    }))
  }
  catch {
    // 写不进去时，成片页打开后是空的，用户还能再贴一次
  }
  void navigateTo(localePath('/create'))
}

function submit() {
  menu.value = ''
  startFilm()
}

function onDocPointer(event: PointerEvent) {
  const target = event.target
  if (target instanceof Element && target.closest('.home-drama__pop-wrap'))
    return
  menu.value = ''
}

onMounted(() => document.addEventListener('pointerdown', onDocPointer))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointer))

defineExpose({ useSkill, addAssets })
</script>

<template>
  <section ref="rootEl" class="home-drama" :aria-label="t('短剧')">
    <div class="home-drama__card">
      <div class="home-drama__modes">
        <span class="is-on">
          <UIcon name="i-lucide-clapperboard" class="size-4" />
          {{ t('home.dramaFilm') }}
        </span>
      </div>

      <div
        class="home-drama__body"
        :class="{ 'is-editor': showEditor }"
        @dragover.prevent
        @drop.prevent="onDrop"
      >
        <div v-if="assets.length" class="home-drama__assets">
          <span v-for="item in assets" :key="item.id">
            {{ item.name }}
            <button type="button" :aria-label="t('移除')" @click="removeAsset(item.id)">
              <UIcon name="i-lucide-x" class="size-3" />
            </button>
          </span>
        </div>
        <textarea
          v-if="showEditor"
          ref="boxEl"
          v-model="script"
          :maxlength="CREATE_MAX_INPUT"
          :placeholder="t('home.dramaPlaceholder')"
          @input="note = ''"
        />
        <div v-else class="home-drama__drop">
          <div>
            <button type="button" @click="beginPaste">{{ t('home.dramaPaste') }}</button>
            <button type="button" @click="fileEl?.click()">{{ t('home.dramaUpload') }}</button>
          </div>
          <p>{{ t('home.dramaFileHint', { n: CREATE_MAX_INPUT }) }}</p>
        </div>
        <input ref="fileEl" type="file" accept=".txt,.md,.markdown,.text,text/plain" hidden @change="onFileChange">
      </div>
      <p v-if="note" class="home-drama__note">{{ note }}</p>

      <div class="home-drama__bar">
        <div class="home-drama__tools">
          <div class="home-drama__pop-wrap">
            <button type="button" :class="{ 'is-on': !!styleName }" @click="toggleMenu('style')">
              <UIcon name="i-lucide-palette" class="size-4" />
              {{ styleName ? t(styleName) : t('风格') }}
            </button>
            <div v-if="menu === 'style'" class="home-drama__pop" role="listbox" :aria-label="t('风格')">
              <button type="button" :class="{ 'is-on': !styleName }" @click="styleName = ''; menu = ''">{{ t('风格') }}</button>
              <button
                v-for="item in CREATE_STYLE_PRESETS"
                :key="item"
                type="button"
                :class="{ 'is-on': styleName === item }"
                @click="styleName = item; menu = ''"
              >
                {{ t(item) }}
              </button>
            </div>
          </div>
          <div class="home-drama__pop-wrap">
            <button type="button" @click="toggleMenu('ratio')">
              <UIcon name="i-lucide-rectangle-vertical" class="size-4" />
              {{ ratio }}
            </button>
            <div v-if="menu === 'ratio'" class="home-drama__pop home-drama__pop--row" role="listbox" :aria-label="t('比例')">
              <button
                v-for="item in RATIOS"
                :key="item"
                type="button"
                :class="{ 'is-on': ratio === item }"
                @click="ratio = item; menu = ''"
              >
                {{ item }}
              </button>
            </div>
          </div>
          <button type="button" @click="menu = ''; emit('pickAsset')">
            <UIcon name="i-lucide-images" class="size-4" />
            {{ t('资产') }}
            <small v-if="assets.length">{{ assets.length }}</small>
          </button>
        </div>
        <button type="button" class="home-drama__go" :disabled="!canStart" @click="submit">
          {{ t('开始创作') }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.home-drama {
  width: min(100%, 860px);
  margin: 22px auto 0;
  text-align: left;
}

.home-drama__card {
  padding: 10px 12px 12px;
  border: 1px solid var(--st-border);
  border-radius: 28px;
  background: var(--st-elevated);
  box-shadow: 0 1px 2px rgba(24, 24, 27, 0.04);
}

.home-drama__modes {
  display: flex;
  justify-content: center;
  gap: 4px;
}

.home-drama__modes span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  color: var(--st-muted);
  font-size: 14px;
}

.home-drama__modes span.is-on {
  background: var(--st-chip-bg);
  color: var(--st-text);
  font-weight: 600;
}

.home-drama__body {
  display: flex;
  min-height: 168px;
  margin-top: 8px;
  padding: 16px;
  flex-direction: column;
  border-radius: 18px;
  background: color-mix(in srgb, var(--st-text) 4%, transparent);
}

.home-drama__body.is-editor {
  min-height: 188px;
}

.home-drama__drop {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.home-drama__drop div {
  display: flex;
  gap: 8px;
}

.home-drama__drop button {
  height: 32px;
  padding: 0 14px;
  border: 1px solid var(--st-chip-border);
  border-radius: 999px;
  background: var(--st-elevated);
  color: var(--st-text);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.home-drama__drop p,
.home-drama__note {
  margin: 0;
  color: var(--st-muted);
  font-size: 12px;
  line-height: 1.5;
}

.home-drama__note {
  margin-top: 8px;
}

.home-drama__body textarea {
  flex: 1;
  width: 100%;
  min-height: 140px;
  resize: none;
  border: 0;
  background: transparent;
  color: var(--st-text);
  font: inherit;
  font-size: 14px;
  line-height: 1.6;
}

.home-drama__body textarea:focus {
  outline: none;
}

.home-drama__assets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}

.home-drama__assets span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 220px;
  height: 28px;
  padding: 0 6px 0 10px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--st-chip-bg);
  color: var(--st-text);
  font-size: 12px;
  white-space: nowrap;
}

.home-drama__assets button {
  display: inline-flex;
  width: 18px;
  height: 18px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--st-muted);
  cursor: pointer;
}

.home-drama__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 10px;
}

.home-drama__tools {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  gap: 8px;
}

.home-drama__pop-wrap {
  position: relative;
}

.home-drama__tools > button,
.home-drama__pop-wrap > button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--st-text-soft);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.home-drama__tools > button:hover,
.home-drama__pop-wrap > button:hover,
.home-drama__pop-wrap > button.is-on {
  background: var(--st-hover);
  color: var(--st-text);
}

.home-drama__tools small {
  color: var(--st-muted);
}

.home-drama__pop {
  position: absolute;
  z-index: 5;
  bottom: calc(100% + 8px);
  left: 0;
  display: flex;
  min-width: 148px;
  flex-direction: column;
  padding: 6px;
  border: 1px solid var(--st-border);
  border-radius: 14px;
  background: var(--st-elevated);
  box-shadow: 0 12px 32px rgba(24, 24, 27, 0.12);
}

.home-drama__pop--row {
  flex-direction: row;
  min-width: 0;
}

.home-drama__pop button {
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--st-text);
  font: inherit;
  font-size: 13px;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}

.home-drama__pop button.is-on,
.home-drama__pop button:hover {
  background: var(--st-hover);
}

.home-drama__go {
  height: 36px;
  padding: 0 16px;
  flex: none;
  border: 0;
  border-radius: 999px;
  background: var(--st-text);
  color: var(--st-elevated);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.home-drama__go:disabled {
  opacity: 0.4;
  cursor: default;
}
</style>
