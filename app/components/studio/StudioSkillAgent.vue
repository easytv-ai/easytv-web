<script setup lang="ts">
import skillApi from '~/api/skill'

const props = defineProps<{
  open: boolean
  markdown: string
  hasDraft: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{
  apply: [markdown: string]
}>()

const { t } = useI18n()

type AgentMsg = {
  role: 'user' | 'assistant'
  content: string
  applied?: boolean
  error?: boolean
}

const messages = ref<AgentMsg[]>([])
const draft = ref('')
const chatting = ref(false)
const box = ref<HTMLElement | null>(null)

const chips = computed(() => [
  t('studio.skillEditor.agentChipWrite'),
  t('studio.skillEditor.agentChipSteps'),
  t('studio.skillEditor.agentChipCategory'),
])

function hello() {
  return props.hasDraft ? t('studio.skillEditor.agentHelloDraft') : t('studio.skillEditor.agentHello')
}

function reset() {
  chatting.value = false
  draft.value = ''
  messages.value = [{ role: 'assistant', content: hello() }]
}

function scroll() {
  const el = box.value
  if (el)
    el.scrollTop = el.scrollHeight
}

watch(() => props.open, (open) => {
  if (open)
    reset()
}, { immediate: true })

async function send(text?: string) {
  const message = (text ?? draft.value).trim()
  if (!message || chatting.value || props.disabled)
    return
  draft.value = ''
  messages.value.push({ role: 'user', content: message })
  chatting.value = true
  await nextTick()
  scroll()
  try {
    const history = messages.value
      .slice(1, -1)
      .filter(item => !item.error && item.content.trim())
      .slice(-8)
      .map(item => ({ role: item.role, content: item.content }))
    const res = await skillApi.author({ message, markdown: props.markdown, history })
    if (!res?.success) {
      messages.value.push({ role: 'assistant', content: res?.message || t('studio.skillEditor.agentFailed'), error: true })
      return
    }
    const reply = res.data?.reply?.trim() || t('studio.skillEditor.agentApplied')
    const md = res.data?.markdown?.trim() || ''
    messages.value.push({ role: 'assistant', content: reply, applied: Boolean(md) })
    if (md)
      emit('apply', md)
  }
  catch {
    messages.value.push({ role: 'assistant', content: t('studio.skillEditor.agentFailed'), error: true })
  }
  finally {
    chatting.value = false
    await nextTick()
    scroll()
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey)
    return
  event.preventDefault()
  void send()
}
</script>

<template>
  <aside class="skill-pack__agent" :aria-label="t('studio.skillEditor.agentTitle')">
    <div class="skill-pack__agent-head">
      <strong>{{ t('studio.skillEditor.agentTitle') }}</strong>
      <small>{{ t('studio.skillEditor.agentHint') }}</small>
    </div>
    <div ref="box" class="skill-pack__agent-msgs">
      <div
        v-for="(item, index) in messages"
        :key="`${item.role}-${index}`"
        class="skill-pack__agent-msg"
        :class="{ 'is-user': item.role === 'user', 'is-bot': item.role === 'assistant', 'is-error': item.error }"
      >
        {{ item.content }}
        <small v-if="item.applied" class="skill-pack__agent-applied">{{ t('studio.skillEditor.agentApplied') }}</small>
      </div>
      <div v-if="chatting" class="skill-pack__agent-think" aria-live="polite">
        <UIcon name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
        {{ t('studio.skillEditor.agentThinking') }}
      </div>
    </div>
    <div v-if="messages.length < 4 && !chatting" class="skill-pack__agent-chips">
      <button
        v-for="chip in chips"
        :key="chip"
        type="button"
        :disabled="disabled || chatting"
        @click="send(chip)"
      >
        {{ chip }}
      </button>
    </div>
    <div class="skill-pack__agent-input">
      <textarea
        v-model="draft"
        rows="2"
        maxlength="4000"
        :disabled="disabled || chatting"
        :placeholder="t('studio.skillEditor.agentPlaceholder')"
        @keydown="onKeydown"
      />
      <button
        type="button"
        class="plan-btn plan-btn--solid"
        :disabled="disabled || chatting || !draft.trim()"
        :aria-label="t('studio.skillEditor.agentSend')"
        @click="send()"
      >
        {{ t('studio.skillEditor.agentSend') }}
      </button>
    </div>
  </aside>
</template>
