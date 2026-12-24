<script setup lang="ts">
import { emailSuggestions } from '~/utils/email-suffix'

const model = defineModel<string>({ required: true })
const { t } = useI18n()
const listId = useId()
const list = ref<HTMLUListElement>()
const open = ref(false)
const active = ref(0)
const items = computed(() => emailSuggestions(model.value))
const visible = computed(() => open.value && items.value.length > 0)

function show() {
  open.value = true
  active.value = 0
  if (list.value)
    list.value.scrollTop = 0
}

function pick(value: string) {
  model.value = value
  open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing || !items.value.length)
    return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const count = items.value.length
    const delta = event.key === 'ArrowDown' ? 1 : -1
    active.value = open.value ? (active.value + delta + count) % count : delta === 1 ? 0 : count - 1
    open.value = true
    nextTick(() => list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' }))
  }
  else if (visible.value && event.key === 'Enter') {
    event.preventDefault()
    const item = items.value[active.value]
    if (item)
      pick(item.value)
  }
  else if (visible.value && event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    open.value = false
  }
}
</script>

<template>
  <div class="xyq-field relative">
    <input
      v-model="model"
      type="email"
      class="xyq-input"
      autocomplete="email"
      :placeholder="t('请输入邮箱')"
      :aria-label="t('请输入邮箱')"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="visible"
      :aria-controls="visible ? listId : undefined"
      :aria-activedescendant="visible ? `${listId}-${active}` : undefined"
      @focus="show"
      @input="show"
      @blur="open = false"
      @keydown="onKeydown"
    >
    <ul
      v-if="visible"
      :id="listId"
      ref="list"
      role="listbox"
      :aria-label="t('auth.emailSuggestionsLabel')"
      class="email-options"
      @mousedown.prevent
    >
      <li
        v-for="(item, index) in items"
        :id="`${listId}-${index}`"
        :key="item.domain"
        role="option"
        :aria-selected="active === index"
        @mousemove="active = index"
        @click="pick(item.value)"
      >
        <span class="truncate">{{ item.local }}</span>@{{ item.domain }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
.email-options {
  position: absolute;
  inset: calc(100% + 4px) 0 auto;
  z-index: 10;
  max-height: min(288px, 32dvh);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 4px;
  border: 1px solid var(--st-border);
  border-radius: 12px;
  background: var(--st-elevated);
  box-shadow: 0 8px 24px rgb(0 0 0 / 15%);
  color: var(--st-text);
  font-size: 14px;
}

.email-options li {
  display: flex;
  align-items: center;
  height: 36px;
  padding: 0 10px;
  border-radius: 8px;
  cursor: pointer;
}

.email-options span {
  color: var(--st-muted);
}

.email-options [aria-selected="true"] {
  background: var(--st-chip-bg);
}

.xyq-form--login .email-options {
  max-height: min(220px, 32dvh);
}
</style>
