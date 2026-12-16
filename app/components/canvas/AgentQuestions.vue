<script setup lang="ts">
import { groupAnswer, type QuestionGroup } from '~/utils/canvas-agent-draft'
import type { AgentAsk } from '~/utils/canvas-assist'

const props = defineProps<{ ask: AgentAsk, group: QuestionGroup, disabled: boolean }>()
const emit = defineEmits<{ save: [], submit: [text: string], skip: [] }>()
const { t } = useI18n()
const questions = computed(() => [props.ask, ...props.ask.more || []])
const current = computed(() => questions.value[props.group.page]!)
const answer = computed(() => props.group.answers[props.group.page]!)
const last = computed(() => props.group.page === questions.value.length - 1)
function move(index: number) {
  const group = props.group
  group.page = index
  emit('save')
}
function pick(index: number) {
  const row = answer.value
  if (!current.value.multiple) {
    row.picks = [index]
    row.note = ''
    if (!last.value)
      return move(props.group.page + 1)
  }
  else {
    row.picks = row.picks.includes(index) ? row.picks.filter(i => i !== index) : [...row.picks, index]
  }
  emit('save')
}
function write(event: Event) {
  answer.value.note = (event.target as HTMLInputElement).value
  if (!current.value.multiple)
    answer.value.picks = []
}
function next() {
  if (!last.value)
    return move(props.group.page + 1)
  const missing = props.group.answers.findIndex(a => !a.picks.length && !a.note.trim())
  if (missing >= 0)
    return move(missing)
  emit('submit', groupAnswer(props.ask, props.group))
}
</script>

<template>
  <fieldset class="canvas-chat__ask" :disabled="disabled">
    <header class="flex items-start gap-2 justify-between">
      <strong>{{ current.question }} {{ current.multiple ? t('canvas.chat.draft.multi') : '' }}</strong>
      <span class="shrink-0 tabular-nums">{{ group.page + 1 }} / {{ questions.length }}</span>
    </header>
    <div class="canvas-chat__ask-list">
      <button v-for="(choice, i) in current.options" :key="choice" type="button" class="canvas-chat__ask-opt"
        :aria-pressed="answer.picks.includes(i)" :class="{ 'is-on': answer.picks.includes(i) }" @click="pick(i)">
        <i :class="{ 'is-on': answer.picks.includes(i) }">{{ answer.picks.includes(i) ? '✓' : String.fromCharCode(65 + i) }}</i>
        <span>{{ choice }}</span>
      </button>
      <div class="canvas-chat__ask-opt canvas-chat__ask-free">
        <input class="canvas-chat__ask-free-input" :value="answer.note" maxlength="120" :placeholder="t('canvas.chat.askOtherPlaceholder')" @input="write" @change="emit('save')" @keydown.enter.prevent="next">
      </div>
    </div>
    <div class="flex justify-end gap-2 mt-2">
      <button type="button" class="canvas-chat__ask-skip" @click="emit('skip')">{{ t('canvas.chat.ignore') }}</button>
      <button v-if="group.page" type="button" class="canvas-chat__ask-skip" @click="move(group.page - 1)">{{ t('canvas.chat.draft.prev') }}</button>
      <button type="button" class="canvas-chat__ask-go" :disabled="!answer.picks.length && !answer.note.trim()" @click="next">{{ last ? t('canvas.chat.draft.submit') : t('继续') }}</button>
    </div>
  </fieldset>
</template>
