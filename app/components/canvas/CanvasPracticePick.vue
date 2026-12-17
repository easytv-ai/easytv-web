<script setup lang="ts">
import { PRACTICE_LEVELS, PRACTICE_SCRIPTS } from '~/utils/canvas-practice'

defineProps<{
  /** 画布内选课是退出跟练；菜单里只是关掉弹窗 */
  exit?: boolean
}>()

const emit = defineEmits<{
  pick: [id: string]
  close: []
}>()

const { t } = useI18n()
const groups = PRACTICE_LEVELS.map(level => ({
  ...level,
  lessons: PRACTICE_SCRIPTS.filter(item => item.level === level.id),
})).filter(group => group.lessons.length)
const selectedId = ref(groups[0]!.lessons[0]!.id)
const lessonOptions = computed(() => groups.flatMap(group => group.lessons.map(item => ({
  value: item.id,
  label: `${t(group.label)} · ${t(item.name)}`,
}))))
const lesson = computed(() => PRACTICE_SCRIPTS.find(item => item.id === selectedId.value)!)
const level = computed(() => groups.find(group => group.id === lesson.value.level)!)
const intro = computed(() => lesson.value.id === 'image-video-basics')
const previewing = ref(false)

watch(selectedId, () => { previewing.value = false })

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || document.querySelector('.canvas-practice-pick .studio-select.is-open'))
    return
  event.preventDefault()
  event.stopPropagation()
  if (previewing.value)
    previewing.value = false
  else
    emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))
onUnmounted(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<template>
  <div
    class="studio-modal-mask canvas-practice-pick"
    role="dialog"
    aria-modal="true"
    aria-labelledby="canvas-practice-pick-title"
    @click.self="emit('close')"
    @pointerdown.stop
    @keydown.stop
  >
    <div class="studio-modal canvas-practice-pick__modal">
      <CanvasToolHeader
        title-id="canvas-practice-pick-title"
        icon="i-lucide-graduation-cap"
        :title="t('新手跟练')"
        :subtitle="t('canvas.practice.kicker')"
        :close-label="exit ? t('退出跟练') : t('关闭')"
        :close-hint="exit ? t('退出并还原画布') : t('关闭')"
        @close="emit('close')"
      />
      <div class="canvas-practice-pick__body">
        <nav class="canvas-practice-pick__catalog" :aria-label="t('canvas.rail.outline')">
          <section v-for="group in groups" :key="group.id">
            <h3>{{ t(group.label) }}</h3>
            <button
              v-for="item in group.lessons"
              :key="item.id"
              type="button"
              class="canvas-practice-pick__card"
              :aria-label="t('跟练场景：{name}', { name: t(item.name) })"
              :aria-pressed="selectedId === item.id"
              @click="selectedId = item.id"
            >
              <UIcon :name="item.icon" class="size-[17px] shrink-0" />
              <span class="canvas-practice-pick__name">{{ t(item.name) }}</span>
              <small v-if="item.level === 'starter'">{{ t('canvas.practice.recommended') }}</small>
              <UIcon v-else-if="selectedId === item.id" name="i-lucide-chevron-right" class="size-4 shrink-0" />
            </button>
          </section>
        </nav>
        <div class="canvas-practice-pick__select">
          <UIcon :name="lesson.icon" class="size-4 shrink-0" />
          <StudioSelect
            v-model="selectedId"
            :options="lessonOptions"
            :sr-label="t('canvas.rail.outline')"
            placement="auto"
          />
        </div>

        <div :key="lesson.id" class="canvas-practice-pick__detail">
          <div class="canvas-practice-pick__hero">
            <video
              v-if="previewing"
              :aria-label="t('canvas.rail.preview')"
              src="/images/tutorial/clip.mp4"
              poster="/images/tutorial/frame.jpg"
              controls
              muted
              autoplay
              playsinline
              @ended="previewing = false"
            />
            <template v-else>
              <img v-if="intro" src="/images/tutorial/frame.jpg" alt="">
              <div v-else class="canvas-practice-pick__art" aria-hidden="true">
                <UIcon :name="lesson.icon" class="size-12" />
              </div>
              <div class="canvas-practice-pick__caption" aria-live="polite">
                <h3>{{ t(lesson.name) }}</h3>
                <p>{{ t(lesson.hint) }}</p>
              </div>
              <button v-if="intro" type="button" class="canvas-practice-pick__preview" @click="previewing = true">
                <UIcon name="i-lucide-play" class="size-3.5" />
                {{ t('canvas.rail.preview') }}
              </button>
            </template>
          </div>
          <div class="canvas-practice-pick__meta">
            <strong>{{ t('跟练步骤清单') }}</strong>
            <span>{{ t('canvas.practice.meta', { level: t(level.label), n: lesson.steps.length }) }}</span>
          </div>
          <ol class="canvas-practice-pick__steps">
            <li v-for="(step, index) in lesson.steps" :key="step.id">
              <span>{{ String(index + 1).padStart(2, '0') }}</span>
              <b>{{ t(step.title) }}</b>
              <small>{{ t(step.summary) }}</small>
            </li>
          </ol>
        </div>
        <footer class="canvas-practice-pick__foot">
          <p>{{ t('canvas.practice.lead') }}</p>
          <button type="button" class="canvas-practice-pick__start" @click="emit('pick', lesson.id)">
            {{ t('canvas.rail.startLesson') }}
            <UIcon name="i-lucide-arrow-right" class="size-4 shrink-0" />
          </button>
        </footer>
      </div>
    </div>
  </div>
</template>
