<script lang="ts">
// 剧照按两列三行排在同一张图里。输入区与灵感列表共用这组取景位置。
export const STORY_IDEAS = [
  { key: 'healing', style: '动画', frame: '0% 0%' },
  { key: 'suspense', style: '电影感', frame: '100% 0%' },
  { key: 'scifi', style: '赛博', frame: '0% 50%' },
  { key: 'wuxia', style: '国风', frame: '100% 50%' },
  { key: 'family', style: '写实', frame: '0% 100%' },
  { key: 'ad', style: '电影感', frame: '100% 100%' },
] as const

export type StoryIdea = typeof STORY_IDEAS[number]
</script>

<script setup lang="ts">
const props = defineProps<{ input: string, disabled: boolean }>()
const emit = defineEmits<{ apply: [idea: StoryIdea, text: string] }>()
const { t } = useI18n()
const { confirm } = useConfirm()
const offset = ref(0)

async function select(idea: StoryIdea) {
  const text = t(`create.input.ideas.${idea.key}.text`)
  const current = props.input.trim()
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
  if (!props.disabled)
    emit('apply', idea, text)
}
</script>

<template>
  <section class="inspiration" :aria-label="t('create.studio.inspiration')">
    <header>
      <h2>{{ t('create.studio.inspiration') }}</h2>
      <button type="button" @click="offset = (offset + 3) % STORY_IDEAS.length">
        <UIcon name="i-lucide-shuffle" class="size-4" />
        {{ t('create.studio.next') }}
      </button>
    </header>
    <ul aria-live="polite">
      <li v-for="idea in STORY_IDEAS.slice(offset, offset + 3)" :key="idea.key">
        <button type="button" :disabled="disabled" :title="t(`create.input.ideas.${idea.key}.text`)" @click="select(idea)">
          <span class="still" aria-hidden="true" :style="{ backgroundPosition: idea.frame }" />
          <small>{{ t(`create.input.ideas.${idea.key}.tag`) }}</small>
          <strong>{{ t(`create.studio.titles.${idea.key}`) }}</strong>
          <span class="logline">{{ t(`create.input.ideas.${idea.key}.text`) }}</span>
          <UIcon name="i-lucide-arrow-up-left" class="apply-icon size-5" />
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.inspiration {
  margin-top: 24px;
}

header,
header button {
  display: flex;
  align-items: center;
  gap: 8px;
}

header {
  justify-content: space-between;
  margin-bottom: 12px;
}

h2 {
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -.025em;
}

button {
  color: var(--st-text-soft);
  cursor: pointer;
  min-height: 36px;
  font-size: 13px;
}

header button:enabled:hover {
  color: var(--st-text);
}

ul {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(12px, 1.6cqw, 20px);
  padding: 0;
  list-style: none;
}

li button {
  position: relative;
  isolation: isolate;
  width: 100%;
  height: 100%;
  min-height: 136px;
  aspect-ratio: 2.23;
  text-align: left;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-end;
  padding: clamp(14px, 1.9cqw, 24px);
  border-radius: var(--ea-radius-xl);
  color: var(--color-white);
  background: var(--color-neutral-900);
}

/* 一张 2×3 的宽幅剧照合集，略微出血，避免子像素露出相邻画面。 */
.still,
li button::before {
  position: absolute;
  inset: -1.5%;
  z-index: -2;
}

.still {
  background-image: url('/images/create/stories.webp');
  background-size: 200% 300%;
  transition: transform .55s cubic-bezier(.22, .61, .36, 1);
}

li button::before {
  z-index: -1;
  content: '';
  background: linear-gradient(0deg, color-mix(in srgb, var(--color-black) 82%, transparent), transparent 73%),
    linear-gradient(60deg, color-mix(in srgb, var(--color-black) 28%, transparent), transparent 70%);
}

small {
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: .08em;
  opacity: .9;
  margin-bottom: 4px;
}

strong {
  font-size: clamp(18px, 1.95cqw, 24px);
  font-weight: 600;
  letter-spacing: -.02em;
  line-height: 1.3;
  max-width: calc(100% - 26px);
  text-wrap: balance;
}

.logline {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  line-height: 1.55;
  max-height: 0;
  opacity: 0;
  transition: max-height .25s, opacity .25s, margin .25s;
}

.apply-icon {
  position: absolute;
  bottom: clamp(17px, 2.2cqw, 28px);
  right: clamp(14px, 1.9cqw, 24px);
}

li button:is(:focus-visible, :enabled:hover) .still {
  transform: scale(1.055);
}

li button:is(:focus-visible, :enabled:hover)::before {
  background: linear-gradient(0deg, var(--color-black), color-mix(in srgb, var(--color-black) 32%, transparent));
}

li button:is(:focus-visible, :enabled:hover) .logline {
  opacity: .94;
  max-height: 4.65em;
  margin-top: 8px;
}

li button:is(:focus-visible, :enabled:hover) .apply-icon {
  display: none;
}

@media (max-height: 810px) {
  .inspiration {
    margin-top: 14px;
  }

  header {
    margin-bottom: 8px;
  }

  li button {
    aspect-ratio: 2.46;
  }
}

@container story (max-width: 880px) {
  li button {
    min-height: 0;
  }

  li button:is(:focus-visible, :enabled:hover) .logline {
    display: none;
  }

  li button:is(:focus-visible, :enabled:hover) .apply-icon {
    display: block;
  }
}

@container story (max-width: 620px) {
  ul {
    grid-template-columns: minmax(0, 1fr);
  }

  li button {
    padding: 16px;
    aspect-ratio: 2.23;
  }

  .inspiration {
    margin-top: 16px;
  }

  h2 {
    font-size: 18px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .logline,
  .still {
    transition: none;
  }
}
</style>
