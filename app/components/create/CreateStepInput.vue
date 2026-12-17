<script lang="ts">
export const CREATE_MAX_INPUT = 8000
export const CREATE_SECONDS = [15, 30, 60] as const
export const CREATE_ASPECTS = ['16:9', '9:16', '1:1'] as const
</script>

<script setup lang="ts">
import { STORY_IDEAS, type StoryIdea } from '~/components/create/CreateInspiration.vue'
import type { StudioSelectOption } from '~/components/studio/StudioSelect.vue'
import { holdNumberWheel } from '~/utils/hold-number-wheel'

const { t } = useI18n()
const localePath = useLocalePath()

const input = defineModel<string>('input', { required: true })
const targetSeconds = defineModel<number>('targetSeconds', { required: true })
const aspect = defineModel<string>('aspect', { required: true })
const style = defineModel<string>('style', { required: true })
const projectId = defineModel<number>('projectId', { required: true })
const useBible = defineModel<boolean>('useBible', { required: true })
const episodeNo = defineModel<string>('episodeNo', { required: true })

const props = defineProps<{
  loggedIn: boolean
  projectOptions: StudioSelectOption[]
  error: string
  submitting: boolean
}>()
const emit = defineEmits<{ submit: [] }>()

const inputRef = ref<HTMLTextAreaElement | null>(null)
const durations = computed(() => CREATE_SECONDS.map(s => ({ value: s, label: t('create.timeline.clip.seconds', { s }) })))
const ratios = computed(() => ['', ...CREATE_ASPECTS].map(value => ({ value, label: value || t('create.studio.auto') })))
const presets = ['电影感', '动画', '写实', '国风', '赛博']
const styleOpen = ref(false)
const customStyle = ref('')
watch(styleOpen, (open) => {
  if (open)
    customStyle.value = presets.includes(style.value) ? '' : style.value
})
const styleLabel = computed(() => {
  const value = style.value.trim()
  return presets.includes(value) ? t(value) : value || t('create.studio.style')
})
const canSubmit = computed(() => !props.submitting && !!input.value.trim() && input.value.length <= CREATE_MAX_INPUT)

function chooseStyle(value: string) {
  style.value = value
  styleOpen.value = false
}

function submit() {
  if (canSubmit.value)
    emit('submit')
}

// 在提示词上继续改写时保留所选题材，清空输入再回到默认封面。
const selectedIdea = ref(STORY_IDEAS.find(idea => input.value === t(`create.input.ideas.${idea.key}.text`)))
watch(input, (value) => {
  if (!value.trim())
    selectedIdea.value = undefined
})

async function useIdea(idea: StoryIdea, text: string) {
  selectedIdea.value = idea
  input.value = text
  style.value = idea.style
  await nextTick()
  const editor = inputRef.value
  if (!editor)
    return
  // 从靠下的剧照选中故事后，让新封面和输入区一起回到视野。
  editor.closest('.studio-content')?.scrollTo({ top: 0 })
  editor.focus({ preventScroll: true })
  editor.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <div class="story-layout">
    <section class="story-cover">
      <div class="story-cover__backdrop" :class="{ 'has-idea': selectedIdea }" aria-hidden="true">
        <img src="/images/create/dusk.webp" width="2098" height="749" alt="" fetchpriority="high">
        <div v-if="selectedIdea" :key="selectedIdea.key" class="story-scene" :style="{ backgroundPosition: selectedIdea.frame }" />
      </div>
      <div class="story-heading">
        <div class="story-kicker">{{ selectedIdea ? t(`create.input.ideas.${selectedIdea.key}.tag`) : t('一句话成片') }}</div>
        <h1><label for="create-input">{{ selectedIdea ? t(`create.studio.titles.${selectedIdea.key}`) : t('create.studio.storyLabel') }}</label></h1>
        <p v-if="!loggedIn || (projectOptions.length <= 1 && !projectId)">{{ t('create.studio.planHint') }}</p>
        <div v-else class="story-project">
          <UIcon name="i-lucide-folder" class="size-4 shrink-0" />
          <StudioSelect
            v-model="projectId"
            size="compact"
            :options="projectOptions"
            :disabled="submitting"
            :sr-label="t('项目')"
          />
        </div>
      </div>
      <div v-if="loggedIn && projectId" class="story-series">
        <label>
          <input v-model="useBible" type="checkbox" :disabled="submitting">
          {{ t('沿用本项目的剧集设定（人物 / 关系 / 道具 / 线索）') }}
        </label>
        <label>
          {{ t('集号') }}
          <input v-model="episodeNo" type="number" min="1" max="999" :placeholder="t('自动')" :disabled="submitting" :title="t('留空 = 自动排到下一集')" @wheel="holdNumberWheel">
        </label>
        <NuxtLink :to="localePath(`/bible?project=${projectId}`)">
          <UIcon name="i-lucide-book-open" class="size-4" />
          {{ t('剧集设定') }}
        </NuxtLink>
      </div>
      <div class="story-desk" :aria-busy="submitting">
        <textarea
          id="create-input"
          :aria-label="t('create.studio.storyLabel')"
          ref="inputRef"
          v-model="input"
          :disabled="submitting"
          :maxlength="CREATE_MAX_INPUT"
          :placeholder="t('create.studio.storyPlaceholder')"
          rows="5"
          required
          @keydown.ctrl.enter.prevent="submit"
          @keydown.meta.enter.prevent="submit"
        />
        <small class="story-count num">{{ input.length }} / {{ CREATE_MAX_INPUT }}</small>
        <div class="story-tools">
          <div class="story-options">
            <div class="story-option" :title="t('目标时长')">
              <UIcon name="i-lucide-clock-3" class="size-4" />
              <StudioSelect v-model="targetSeconds" size="compact" :options="durations" :sr-label="t('目标时长')" :disabled="submitting" />
            </div>
            <div class="story-option" :title="t('create.studio.aspect')">
              <UIcon :name="aspect === '9:16' ? 'i-lucide-rectangle-vertical' : aspect === '1:1' ? 'i-lucide-square' : 'i-lucide-ratio'" class="size-4" />
              <StudioSelect v-model="aspect" size="compact" :options="ratios" :sr-label="t('create.studio.aspect')" :disabled="submitting" />
            </div>
            <UPopover v-model:open="styleOpen" :content="{ align: 'start', sideOffset: 8 }">
              <button type="button" class="story-option story-style" :disabled="submitting" :aria-label="style ? `${t('create.studio.style')} · ${styleLabel}` : styleLabel" :title="styleLabel">
                <UIcon name="i-lucide-palette" class="size-4" />
                <span>{{ styleLabel }}</span>
                <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0" />
              </button>
              <template #content>
                <div class="story-presets">
                  <h3>{{ t('create.studio.style') }}</h3>
                  <div role="group" :aria-label="t('create.studio.style')">
                    <button
                      v-for="item in ['', ...presets]"
                      :key="item"
                      type="button"
                      :aria-pressed="style.trim() === item"
                      @click="chooseStyle(item)"
                    >
                      {{ item ? t(item) : t('create.studio.auto') }}
                    </button>
                  </div>
                  <label for="custom-style">{{ t('create.studio.customStyle') }}</label>
                  <input
                    id="custom-style"
                    class="story-style-input"
                    v-model="customStyle"
                    maxlength="60"
                    :placeholder="t('例如：电影感 · 冷色调')"
                    @input="style = ($event.target as HTMLInputElement).value"
                    @keydown.enter.prevent="styleOpen = false"
                  >
                </div>
              </template>
            </UPopover>
          </div>
          <button
            type="button"
            class="story-submit"
            :disabled="!canSubmit"
            :title="t('create.input.shortcut')"
            aria-keyshortcuts="Control+Enter Meta+Enter"
            @click="submit"
          >
            {{ submitting ? t('生成中…') : t('create.studio.start') }}
            <UIcon :name="submitting ? 'i-lucide-loader-circle' : 'i-lucide-arrow-right'" class="size-4.5" :class="{ 'animate-spin': submitting }" />
          </button>
        </div>
      </div>
      <p v-if="error" class="publish-error" role="alert">{{ error }}</p>
    </section>
    <CreateInspiration :input="input" :disabled="submitting" @apply="useIdea" />
  </div>
</template>

<style scoped>
.story-layout {
  width: 100%;
  margin-bottom: 24px;
}

.story-cover {
  --opening: clamp(204px, 22.8cqw, 284px);
  --inset: clamp(24px, 3.6cqw, 48px);
  --ink: color-mix(in srgb, var(--color-neutral-900) 44%, var(--color-black));
  position: relative;
  isolation: isolate;
  color: var(--st-text);
  background: var(--ink);
  border-radius: var(--ea-radius-2xl);
  padding: 0 var(--inset) var(--inset);
}

.story-cover__backdrop {
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  overflow: hidden;
  pointer-events: none;
}

.story-cover__backdrop img {
  height: calc(var(--opening) * 1.56);
  width: 100%;
  object-fit: cover;
  object-position: 75% 33%;
  mask-image: linear-gradient(to bottom, var(--color-black) 55%, transparent 100%);
}

.story-cover__backdrop.has-idea img {
  visibility: hidden;
}

.story-scene {
  position: absolute;
  inset: -1% -1% auto;
  height: calc(var(--opening) * 1.75);
  background-image: url('/images/create/stories.webp');
  background-size: 200% 300%;
  mask-image: linear-gradient(to bottom, var(--color-black) 46%, transparent 96%);
}

.story-cover__backdrop.has-idea::after {
  background: linear-gradient(90deg, var(--ink), color-mix(in srgb, var(--ink) 78%, transparent) 26%, transparent 75%);
}

@media (prefers-reduced-motion: no-preference) {
  .story-scene {
    animation: scene-in .45s ease-out;
  }
}

@keyframes scene-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

.story-cover__backdrop::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, color-mix(in srgb, var(--color-black) 36%, transparent), transparent 70%);
}

.story-heading,
.story-series {
  --st-text: var(--color-white);
  --st-text-soft: color-mix(in srgb, var(--color-white) 84%, transparent);
  --st-muted: color-mix(in srgb, var(--color-white) 64%, transparent);
  --st-border: color-mix(in srgb, var(--color-white) 15%, transparent);
  --st-hover: color-mix(in srgb, var(--color-white) 8%, transparent);
  --st-card: var(--color-neutral-900);
  color: var(--st-text);
}

.story-heading {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  gap: clamp(12px, 1.5cqw, 18px);
  min-height: var(--opening);
  padding: 24px 0;
  max-width: 65%;
}

.story-kicker {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  font-weight: 550;
  color: color-mix(in srgb, var(--color-orange-300, var(--ea-mac-yellow)) 68%, var(--color-white));
  letter-spacing: .14em;
}

.story-kicker::before {
  content: '';
  width: 32px;
  height: 1px;
  background: currentColor;
}

.story-heading h1 {
  margin: 0;
  font-size: clamp(30px, 4.1cqw, 50px);
  font-weight: 650;
  letter-spacing: -.035em;
  line-height: 1.22;
  text-wrap: balance;
  text-shadow: 0 2px 12px color-mix(in srgb, var(--color-black) 24%, transparent);
}

.story-heading p {
  text-wrap: balance;
  font-size: 14px;
  line-height: 1.6;
  color: var(--st-text-soft);
}

.story-project,
.story-series,
.story-series label,
.story-series a,
.story-tools,
.story-options,
.story-option,
.story-submit {
  display: flex;
  align-items: center;
  gap: 8px;
}

.story-project {
  min-width: 0;
  max-width: min(240px, 100%);
  color: var(--st-text-soft);
}

.story-project :deep(.studio-select.is-compact .studio-select__trigger) {
  background: var(--st-hover);
  color: inherit;
  border-color: var(--st-border);
}

.story-series {
  flex-wrap: wrap;
  gap: 12px 20px;
  color: var(--st-text-soft);
  font-size: 13px;
  margin-bottom: 16px;
}

.story-series input[type="checkbox"] {
  accent-color: var(--st-on);
}

.story-series input[type="number"] {
  width: 76px;
  padding: 6px 8px;
  background: var(--st-card);
  border-radius: var(--ea-radius-md);
  border: 1px solid var(--st-border);
}

.story-desk {
  padding: 20px 22px 16px;
  background: var(--st-card);
  border: 1px solid var(--st-chip-border);
  border-radius: var(--ea-radius-xl);
  box-shadow: var(--st-shadow-soft);
  transition: border-color .18s, box-shadow .18s;
}

.story-desk:focus-within {
  border-color: color-mix(in srgb, var(--st-text) 58%, transparent);
  box-shadow: var(--st-shadow), 0 0 0 3px color-mix(in srgb, var(--st-text) 8%, transparent);
}

.story-desk textarea {
  display: block;
  width: 100%;
  padding: 0;
  min-height: 64px;
  height: clamp(78px, 9vh, 140px);
  resize: vertical;
  font: inherit;
  font-size: 17px;
  line-height: 1.85;
  outline: none;
  background: transparent;
  border: 0;
  color: var(--st-text);
}

.story-desk textarea::placeholder {
  color: var(--st-muted);
}

.story-count {
  display: block;
  margin-top: 2px;
  padding-bottom: 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--st-muted);
  text-align: right;
}

.story-tools {
  justify-content: space-between;
  border-top: 1px solid var(--st-border);
  padding-top: 12px;
  gap: 12px;
  flex-wrap: wrap;
}

.story-options {
  flex-wrap: wrap;
  min-width: 0;
}

.story-option {
  position: relative;
  font-size: 13px;
  font-weight: 500;
  max-width: 210px;
  min-width: 0;
}

.story-option > :first-child {
  z-index: 1;
  position: absolute;
  left: 12px;
  pointer-events: none;
}

.story-option :deep(.studio-select) {
  width: auto;
  min-width: 0;
}

.story-option :deep(.studio-select.is-compact .studio-select__trigger),
.story-style {
  width: auto;
  min-width: 0;
  background: var(--st-hover);
  color: var(--st-text);
  border: 0;
  height: 38px;
  gap: 8px;
  padding: 0 10px 0 35px;
  border-radius: var(--ea-radius-md);
  cursor: pointer;
  font-size: inherit;
}

.story-style > span:nth-child(2) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.story-style > :last-child {
  color: var(--st-muted);
}

.story-option:hover :deep(.studio-select.is-compact .studio-select__trigger),
.story-style:hover,
.story-style[aria-expanded="true"],
.story-presets button:hover {
  background: color-mix(in srgb, var(--st-text) 10%, transparent);
}

.story-submit {
  margin-left: auto;
  justify-content: center;
  height: 44px;
  padding-inline: 22px;
  text-align: center;
  gap: 12px;
  border-radius: var(--ea-radius-lg);
  background: var(--st-on);
  color: var(--st-on-text);
  font-weight: 600;
  font-size: 14px;
  cursor: pointer;
  transition: background-color .18s, opacity .18s;
}

.story-submit:enabled:hover {
  background: var(--ea-brand-hover);
}

.story-submit:disabled {
  opacity: .55;
  cursor: not-allowed;
}

.story-presets {
  background: var(--st-card);
  width: min(310px, calc(100vw - 32px));
  color: var(--st-text);
  padding: 16px;
}

.story-presets h3 {
  margin-bottom: 12px;
  font-size: 14px;
  font-weight: 600;
}

.story-presets > div {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.story-presets button,
.story-style-input {
  font-size: 13px;
  padding: 8px;
  overflow-wrap: anywhere;
  border-radius: var(--ea-radius-md);
  background: var(--st-hover);
  cursor: pointer;
}

.story-presets button[aria-pressed="true"] {
  background: var(--st-on);
  color: var(--st-on-text);
}

.story-presets label {
  display: block;
  margin: 16px 0 6px;
  color: var(--st-text-soft);
  font-size: 13px;
}

.story-style-input {
  width: 100%;
  cursor: text;
}

@media (max-height: 810px) and (min-width: 1050px) {
  .story-cover {
    --opening: clamp(188px, 20.5cqw, 232px);
    padding-bottom: 18px;
  }

  .story-desk textarea {
    height: 64px;
  }

  .story-desk {
    padding-block: 16px 12px;
  }
}

@container story (max-width: 640px) {
  .story-cover {
    --inset: 16px;
    --opening: clamp(178px, 40cqw, 208px);
  }

  .story-cover__backdrop img {
    object-position: 79% 40%;
  }

  .story-scene {
    width: max(104%, calc(var(--opening) * 3.7));
    left: 66%;
    transform: translateX(-64%);
  }

  .story-cover__backdrop::after {
    background: linear-gradient(90deg, color-mix(in srgb, var(--color-black) 60%, transparent), transparent 86%);
  }

  .story-heading {
    margin-left: 4px;
    max-width: 64%;
    padding-block: 22px;
  }

  .story-heading p {
    display: none;
  }

  .story-heading h1 {
    font-size: clamp(24px, 7.4cqw, 32px);
    line-height: 1.32;
  }

  .story-kicker {
    font-size: 12px;
  }

  .story-desk {
    padding: 14px;
  }

  .story-desk textarea {
    font-size: 16px;
    height: 100px;
  }

  .story-options {
    width: 100%;
    gap: 6px;
  }

  .story-option {
    flex: 1 1 0;
    max-width: none;
  }

  .story-option > :first-child {
    left: 8px;
  }

  .story-option :deep(.studio-select),
  .story-option :deep(.studio-select.is-compact .studio-select__trigger),
  .story-style {
    width: 100%;
    font-size: 12px;
    justify-content: center;
    gap: 4px;
  }

  .story-option :deep(.studio-select.is-compact .studio-select__trigger),
  .story-style {
    padding-inline: 27px 6px;
  }

  .story-style {
    flex-grow: 1.35;
  }

  .story-submit {
    width: 100%;
  }
}

@container story (max-width: 400px) {
  .story-option > :first-child {
    display: none;
  }

  .story-option :deep(.studio-select.is-compact .studio-select__trigger),
  .story-style {
    padding-inline: 6px;
  }
}
</style>
