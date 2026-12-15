<script lang="ts">
export const CREATE_MAX_INPUT = 8000
export const CREATE_SECONDS = [15, 30, 60] as const
export const CREATE_STYLE_PRESETS = ['电影感', '动画', '写实', '国风', '赛博'] as const
</script>

<script setup lang="ts">
import type { StudioSelectOption } from '~/components/studio/StudioSelect.vue'
import { holdNumberWheel } from '~/utils/hold-number-wheel'

const { t } = useI18n()
const localePath = useLocalePath()
const { confirm } = useConfirm()

const input = defineModel<string>('input', { required: true })
const targetSeconds = defineModel<number>('targetSeconds', { required: true })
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

const emit = defineEmits<{
  submit: []
}>()

const STYLE_IMAGES: Record<(typeof CREATE_STYLE_PRESETS)[number], string> = {
  电影感: 'https://tv-oss.easyapi.com/easytv/2026/12/15/1797317909705xrrEw5.jpg',
  动画: '/images/skills/animation.jpg',
  写实: 'https://tv-oss.easyapi.com/easytv/2026/12/15/1797317909427jLLi3O.jpg',
  国风: '/images/skills/guofeng.jpg',
  赛博: '/images/skills/cyber.jpg',
}

type Idea = { key: string, style: (typeof CREATE_STYLE_PRESETS)[number] }
const IDEAS: Idea[] = [
  { key: 'suspense', style: '电影感' },
  { key: 'healing', style: '动画' },
  { key: 'scifi', style: '赛博' },
  { key: 'wuxia', style: '国风' },
  { key: 'family', style: '写实' },
  { key: 'ad', style: '电影感' },
]

const inputRef = ref<HTMLTextAreaElement | null>(null)
const inputCount = computed(() => input.value.length)
const canSubmit = computed(() => !props.submitting && Boolean(input.value.trim()))

/** 选中预设后再点一次取消；自定义描述与预设互斥 */
function toggleStyle(preset: string) {
  style.value = style.value.trim() === preset ? '' : preset
}

const isCustomStyle = computed(() => {
  const v = style.value.trim()
  return Boolean(v) && !(CREATE_STYLE_PRESETS as readonly string[]).includes(v)
})

function submit() {
  if (canSubmit.value)
    emit('submit')
}

async function useIdea(idea: Idea) {
  const text = t(`create.input.ideas.${idea.key}.text`)
  const current = input.value.trim()
  if (current && current !== text) {
    const ok = await confirm({
      title: t('create.input.replaceTitle'),
      message: t('create.input.replaceMessage'),
      confirmText: t('create.input.replaceConfirm'),
      cancelText: t('取消'),
    })
    if (!ok)
      return
  }
  input.value = text
  style.value = idea.style
  inputRef.value?.focus()
}
</script>

<template>
  <div class="create-start">
    <div class="create-composer" :class="{ 'is-error': Boolean(error) }">
      <div class="create-composer__head">
        <label class="create-composer__label" for="create-input">{{ t('一句话或剧本') }}</label>
        <small class="create-counter" :class="{ 'is-over': inputCount > CREATE_MAX_INPUT }">
          {{ inputCount }} / {{ CREATE_MAX_INPUT }}
        </small>
      </div>
      <textarea
        id="create-input"
        ref="inputRef"
        v-model="input"
        class="create-composer__input"
        rows="5"
        required
        :maxlength="CREATE_MAX_INPUT"
        :placeholder="t('例如：一只橘猫在雨夜的东京街头寻找回家的路')"
        @keydown.ctrl.enter.prevent="submit"
        @keydown.meta.enter.prevent="submit"
      />
      <p v-if="error" class="publish-error create-composer__error" role="alert">{{ error }}</p>
      <div class="create-composer__foot">
        <div class="create-composer__opts">
          <div class="create-seg" role="radiogroup" :aria-label="t('目标时长')">
            <span class="create-seg__label">{{ t('目标时长') }}</span>
            <button
              v-for="s in CREATE_SECONDS"
              :key="s"
              type="button"
              role="radio"
              :aria-checked="targetSeconds === s"
              :class="{ 'is-on': targetSeconds === s }"
              @click="targetSeconds = s"
            >
              {{ s }} {{ t('秒') }}
            </button>
          </div>
          <div v-if="loggedIn && projectOptions.length > 1" class="create-field">
            <span class="create-field__label">{{ t('项目') }}<small>{{ t('选填') }}</small></span>
            <StudioSelect
              v-model="projectId"
              size="compact"
              :options="projectOptions"
              :sr-label="t('项目')"
            />
          </div>
        </div>
        <button
          type="button"
          class="create-composer__submit"
          :disabled="!canSubmit"
          :title="t('create.input.shortcut')"
          @click="submit"
        >
          <UIcon :name="submitting ? 'i-lucide-loader-circle' : 'i-lucide-arrow-right'" class="size-4" :class="{ 'animate-spin': submitting }" />
          <span>{{ submitting ? t('生成中…') : t('生成策划案') }}</span>
        </button>
      </div>
      <div v-if="loggedIn && projectId" class="create-composer__bible">
        <label class="create-foot__opt">
          <input v-model="useBible" type="checkbox">
          <span>{{ t('沿用本项目的剧集设定（人物 / 关系 / 道具 / 线索）') }}</span>
        </label>
        <label class="bible-no">
          <span>{{ t('集号') }}</span>
          <input v-model="episodeNo" type="number" min="1" max="999" :placeholder="t('自动')" @wheel="holdNumberWheel">
          <span>{{ t('留空 = 自动排到下一集') }}</span>
        </label>
        <NuxtLink :to="localePath(`/bible?project=${projectId}`)" class="studio-chip">
          <UIcon name="i-lucide-book-open" class="size-4" />
          {{ t('剧集设定') }}
        </NuxtLink>
      </div>
    </div>

    <section class="create-block">
      <header class="create-block__head">
        <h2>{{ t('风格') }}<small>{{ t('选填') }}</small></h2>
        <input
          v-model="style"
          class="create-style"
          :class="{ 'is-custom': isCustomStyle }"
          maxlength="60"
          :placeholder="t('也可以自己描述风格')"
          :aria-label="t('也可以自己描述风格')"
        >
      </header>
      <div class="create-styles" role="group" :aria-label="t('风格')">
        <button
          v-for="p in CREATE_STYLE_PRESETS"
          :key="p"
          type="button"
          class="create-style-tile"
          :class="{ 'is-on': style.trim() === p }"
          :aria-pressed="style.trim() === p"
          @click="toggleStyle(p)"
        >
          <img class="create-style-tile__image" :src="STYLE_IMAGES[p]" alt="" loading="lazy">
          <span class="create-style-tile__caption">{{ t(p) }}</span>
          <UIcon v-if="style.trim() === p" name="i-lucide-check" class="create-style-tile__check" />
        </button>
      </div>
    </section>

    <section class="create-block">
      <header class="create-block__head">
        <h2>{{ t('create.input.ideasTitle') }}</h2>
        <small>{{ t('create.input.ideasHint') }}</small>
      </header>
      <div class="create-ideas">
        <button v-for="idea in IDEAS" :key="idea.key" type="button" class="create-idea" @click="useIdea(idea)">
          <span class="create-idea__tag">{{ t(`create.input.ideas.${idea.key}.tag`) }}</span>
          <p>{{ t(`create.input.ideas.${idea.key}.text`) }}</p>
          <span class="create-idea__use">
            {{ t('create.input.use') }}
            <UIcon name="i-lucide-arrow-up-left" class="size-3.5" />
          </span>
        </button>
      </div>
    </section>
  </div>
</template>
